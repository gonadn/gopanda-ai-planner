import type { Media, MediaKind, UploadTicket } from "../api/types";

/**
 * Persistent media upload queue. Each item walks:
 *   queued → (upload-url) → ticketed → (PUT to the SAS URL) → uploaded → (complete + metadata) → done
 * Every transition is saved, so an app restart or network loss resumes at the last finished step:
 *  - a ticket about to expire (or rejected with 403 by storage) is replaced by a new one; the stale PENDING_UPLOAD
 *    media row is deleted best effort,
 *  - after a successful PUT the file is never sent again; only `complete` is retried,
 *  - transient failures (network, timeout, 408, 429, 5xx) back off exponentially; permanent ones
 *    (upload_too_large, unsupported_media_type, validation_failed, media limit …) stop with state "failed".
 * One PUT per file (Azure Put Blob; the server's limits keep files far below its maximum). Block-level resume
 * (Put Block / Put Block List) can be added in `UploadTransport` without changing the queue.
 */
export type UploadState = "queued" | "ticketed" | "uploaded" | "done" | "failed";

export interface UploadItem {
  localId: string;
  projectId: string;
  roomId: string | null;
  kind: MediaKind;
  fileUri: string;
  contentType: string;
  bytes: number;
  description: string | null;
  shareWithProviders: boolean;
  state: UploadState;
  mediaId: string | null;
  ticket: Pick<UploadTicket, "uploadUrl" | "headers" | "expiresAt"> | null;
  attempts: number;
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: number;
  media: Media | null;
}

export interface UploadApi {
  mediaUploadUrl(projectId: string, body: { kind: MediaKind; contentType: string; bytes: number; roomId?: string | null }): Promise<UploadTicket>;
  completeMedia(mediaId: string): Promise<Media>;
  updateMedia(mediaId: string, fields: { description?: string | null; shareWithProviders?: boolean }): Promise<Media>;
  deleteMedia(mediaId: string): Promise<void>;
}

/** PUT the local file to the SAS URL. Resolves with the HTTP status; rejects only on network failure. */
export type UploadTransport = (url: string, fileUri: string, headers: Record<string, string>) => Promise<number>;

export interface UploadStorage {
  load(): Promise<UploadItem[]>;
  save(items: UploadItem[]): Promise<void>;
}

export interface UploadDeps {
  api: UploadApi;
  transport: UploadTransport;
  storage: UploadStorage;
  now?: () => number;
  newId?: () => string;
  onChange?: (items: UploadItem[]) => void;
}

const PERMANENT = new Set([
  "upload_too_large", "unsupported_media_type", "validation_failed", "not_found", "media_limit_reached",
  "media_not_clean", "planner_disabled", "not_installed", "forbidden",
]);
const TICKET_MARGIN_MS = 60_000;
export const MAX_BACKOFF_MS = 5 * 60_000;

/** 2 s, 4 s, 8 s … capped at 5 min. */
export function backoffMs(attempts: number): number {
  return Math.min(MAX_BACKOFF_MS, 2_000 * 2 ** Math.max(0, attempts - 1));
}

type ErrorLike = { code?: string; status?: number | null; isNetwork?: boolean; retryable?: boolean };

export function isPermanentError(error: unknown): boolean {
  const e = error as ErrorLike | null;
  if (!e) return false;
  if (e.code && PERMANENT.has(e.code)) return true;
  if (typeof e.retryable === "boolean") return !e.retryable && e.status !== 401;
  return false;
}

export function createUploadQueue(deps: UploadDeps) {
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? (() => `${now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  let items: UploadItem[] = [];
  let loaded = false;
  let running: Promise<void> | null = null;

  const emit = () => deps.onChange?.(items.map((i) => ({ ...i })));
  const persist = async () => {
    await deps.storage.save(items);
    emit();
  };
  const ensureLoaded = async () => {
    if (loaded) return;
    items = (await deps.storage.load().catch(() => [])) ?? [];
    loaded = true;
  };
  const update = async (item: UploadItem, patch: Partial<UploadItem>) => {
    Object.assign(item, patch);
    await persist();
  };

  async function fail(item: UploadItem, error: unknown) {
    const code = (error as ErrorLike)?.code ?? (error instanceof Error ? error.message : "upload_failed");
    const attempts = item.attempts + 1;
    if (isPermanentError(error)) await update(item, { state: "failed", attempts, lastError: code });
    else await update(item, { attempts, lastError: code, nextAttemptAt: now() + backoffMs(attempts) });
  }

  async function step(item: UploadItem): Promise<void> {
    if (item.state === "queued" || (item.state === "ticketed" && (!item.ticket || Date.parse(item.ticket.expiresAt) - now() < TICKET_MARGIN_MS))) {
      if (item.mediaId && item.state === "ticketed") await deps.api.deleteMedia(item.mediaId).catch(() => undefined);
      const t = await deps.api.mediaUploadUrl(item.projectId, { kind: item.kind, contentType: item.contentType, bytes: item.bytes, roomId: item.roomId });
      await update(item, { state: "ticketed", mediaId: t.mediaId, ticket: { uploadUrl: t.uploadUrl, headers: t.headers, expiresAt: t.expiresAt } });
    }
    if (item.state === "ticketed" && item.ticket) {
      const status = await deps.transport(item.ticket.uploadUrl, item.fileUri, { ...item.ticket.headers });
      if (status === 403 || status === 404) {
        // SAS expired or revoked: get a new ticket next round.
        await update(item, { ticket: null, attempts: item.attempts + 1, lastError: `storage_${status}`, nextAttemptAt: now() + backoffMs(1) });
        return;
      }
      if (status < 200 || status >= 300) throw Object.assign(new Error(`storage_${status}`), { code: `storage_${status}`, status, retryable: status >= 500 || status === 408 || status === 429 });
      await update(item, { state: "uploaded", ticket: null });
    }
    if (item.state === "uploaded" && item.mediaId) {
      let media = await deps.api.completeMedia(item.mediaId);
      if (item.description || item.shareWithProviders) {
        media = await deps.api.updateMedia(item.mediaId, { description: item.description, shareWithProviders: item.shareWithProviders });
      }
      await update(item, { state: "done", media, lastError: null });
    }
  }

  async function runOnce(): Promise<void> {
    await ensureLoaded();
    for (const item of items) {
      if (item.state === "done" || item.state === "failed" || item.nextAttemptAt > now()) continue;
      try {
        await step(item);
      } catch (error) {
        await fail(item, error);
      }
    }
  }

  return {
    async items(): Promise<UploadItem[]> {
      await ensureLoaded();
      return items.map((i) => ({ ...i }));
    },
    async enqueue(input: Pick<UploadItem, "projectId" | "roomId" | "kind" | "fileUri" | "contentType" | "bytes"> & { description?: string | null; shareWithProviders?: boolean }): Promise<UploadItem> {
      await ensureLoaded();
      const item: UploadItem = {
        ...input, localId: newId(), description: input.description ?? null, shareWithProviders: input.shareWithProviders ?? false,
        state: "queued", mediaId: null, ticket: null, attempts: 0, nextAttemptAt: 0, lastError: null, createdAt: now(), media: null,
      };
      items.push(item);
      await persist();
      return { ...item };
    },
    /** Process every due item once; concurrent calls share the run. */
    run(): Promise<void> {
      if (running) return running;
      running = runOnce().finally(() => { running = null; });
      return running;
    },
    /** Retry now: clears the back-off (and a permanent failure) of one item. */
    async retry(localId: string): Promise<void> {
      await ensureLoaded();
      const item = items.find((i) => i.localId === localId);
      if (!item) return;
      await update(item, { nextAttemptAt: 0, state: item.state === "failed" ? (item.mediaId && !item.ticket ? "uploaded" : "queued") : item.state });
    },
    async remove(localId: string): Promise<void> {
      await ensureLoaded();
      const item = items.find((i) => i.localId === localId);
      if (item?.mediaId && item.state !== "done") await deps.api.deleteMedia(item.mediaId).catch(() => undefined);
      items = items.filter((i) => i.localId !== localId);
      await persist();
    },
    /** Forget finished items older than `maxAgeMs`. */
    async prune(maxAgeMs = 24 * 3600_000): Promise<void> {
      await ensureLoaded();
      const before = items.length;
      items = items.filter((i) => i.state !== "done" || now() - i.createdAt < maxAgeMs);
      if (items.length !== before) await persist();
    },
    pendingCount(): number {
      return items.filter((i) => i.state !== "done" && i.state !== "failed").length;
    },
  };
}

export type UploadQueue = ReturnType<typeof createUploadQueue>;

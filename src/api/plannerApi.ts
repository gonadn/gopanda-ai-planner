import type { PlanGeometry } from "../geometry/types";
import type {
  AssistantAction, AssistantMessage, CaptureFileName, CaptureTicket, Design, Estimate, GalleryItem, LayoutResponse, Media, MediaKind,
  Measurement, ModelResponse, PlanImportResult, PlannerConfig, Project, ProjectFields, ProjectSummary, PublishResult, Room, Trade,
  UploadTicket,
} from "./types";

/**
 * Client for joserver /api/planner (docs/planner-api-contract.md). Transport-agnostic: `fetch` and the token getter
 * are injected, so the same client runs in the app, in tests and (later) on web. Every route lives in this file.
 */
export interface PlannerApiOptions {
  /** API root ending in /api (e.g. https://host/api). */
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Accept-Language for server texts (AI replies, errors). */
  language?: () => string;
}

/** `{ error: { code, message } }` from the API, or a client-side code (network_error, timeout, unauthorized). */
export class PlannerApiError extends Error {
  constructor(public readonly code: string, message: string, public readonly status: number | null) {
    super(message || code);
    this.name = "PlannerApiError";
  }
  get isNetwork(): boolean {
    return this.code === "network_error" || this.code === "timeout";
  }
  /** Worth retrying later: no response, 408, 429, 5xx (except a disabled planner). */
  get retryable(): boolean {
    if (this.isNetwork) return true;
    if (this.code === "planner_disabled" || this.code === "not_installed") return false;
    return this.status === 408 || this.status === 429 || (this.status !== null && this.status >= 500);
  }
}

export async function parseError(response: { status: number; json: () => Promise<unknown> }): Promise<PlannerApiError> {
  let code = `http_${response.status}`;
  let message = "";
  try {
    const body = (await response.json()) as { error?: { code?: unknown; message?: unknown } } | null;
    if (body?.error && typeof body.error.code === "string" && /^[a-z0-9_]{1,80}$/i.test(body.error.code)) code = body.error.code;
    if (body?.error && typeof body.error.message === "string") message = body.error.message.slice(0, 500);
  } catch {
    /* non-JSON error body */
  }
  if (response.status === 401 && code === "http_401") code = "unauthorized";
  // A 404 without a planner error code means the /api/planner routes are not deployed on this server
  // (a missing project answers with its own code). Show "not switched on yet", not a generic error.
  if (response.status === 404 && code === "http_404") code = "not_installed";
  return new PlannerApiError(code, message, response.status);
}

export function normaliseBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) throw new PlannerApiError("api_not_configured", "EXPO_PUBLIC_API_URL is missing", null);
  return /\/api$/i.test(trimmed) ? trimmed : `${trimmed}/api`;
}

export function createPlannerApi(options: PlannerApiOptions) {
  const base = `${normaliseBaseUrl(options.baseUrl)}/planner`;
  const doFetch = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 30_000;

  async function request<T>(method: string, path: string, body?: unknown, timeout = timeoutMs): Promise<T> {
    const token = await options.getAccessToken();
    if (!token) throw new PlannerApiError("unauthorized", "Not signed in", 401);
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;
    let response: Response;
    try {
      response = await doFetch(`${base}${path}`, {
        method,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
          ...(options.language ? { "Accept-Language": options.language() } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller?.signal,
      });
    } catch (error) {
      const aborted = (error as { name?: string })?.name === "AbortError";
      throw new PlannerApiError(aborted ? "timeout" : "network_error", aborted ? "Request timed out" : "Network error", null);
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!response.ok) throw await parseError(response);
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  const id = (value: string) => encodeURIComponent(value);

  return {
    config: () => request<PlannerConfig>("GET", "/config"),

    listProjects: async () => (await request<{ items: ProjectSummary[] }>("GET", "/projects")).items ?? [],
    // The server answers the Project; an older server wrapped it as { created, project }. Accept both.
    createProject: async (fields: ProjectFields & { clientRequestId: string }) => {
      const out = await request<Project | { created?: boolean; project: Project }>("POST", "/projects", fields);
      return "project" in out && out.project ? out.project : (out as Project);
    },
    getProject: (projectId: string) => request<Project>("GET", `/projects/${id(projectId)}`),
    updateProject: (projectId: string, rowVersion: Project["rowVersion"], fields: Partial<ProjectFields>) =>
      request<Project>("PATCH", `/projects/${id(projectId)}`, { rowVersion, ...fields }),
    deleteProject: (projectId: string) => request<void>("DELETE", `/projects/${id(projectId)}`),

    createRoom: (projectId: string, room: { name: string; floor?: number | null; roomType?: string | null }) =>
      request<Room>("POST", `/projects/${id(projectId)}/rooms`, room),
    updateRoom: (roomId: string, fields: { name?: string; floor?: number | null; roomType?: string | null }) =>
      request<Room>("PATCH", `/rooms/${id(roomId)}`, fields),
    deleteRoom: (roomId: string) => request<void>("DELETE", `/rooms/${id(roomId)}`),
    addMeasurement: (roomId: string, m: { kind: Measurement["kind"]; valueMm?: number | null; widthMm?: number | null; heightMm?: number | null; label?: string | null }) =>
      request<Room>("POST", `/rooms/${id(roomId)}/measurements`, m),
    confirmMeasurement: (measurementId: string) => request<Room | Measurement>("POST", `/measurements/${id(measurementId)}/confirm`, {}),
    deleteMeasurement: (measurementId: string) => request<void>("DELETE", `/measurements/${id(measurementId)}`),

    mediaUploadUrl: (projectId: string, body: { kind: MediaKind; contentType: string; bytes: number; roomId?: string | null }) =>
      request<UploadTicket>("POST", `/projects/${id(projectId)}/media/upload-url`, body),
    completeMedia: (mediaId: string) => request<Media>("POST", `/media/${id(mediaId)}/complete`, {}),
    updateMedia: (mediaId: string, fields: { description?: string | null; shareWithProviders?: boolean; markup?: unknown }) =>
      request<Media>("PATCH", `/media/${id(mediaId)}`, fields),
    deleteMedia: (mediaId: string) => request<void>("DELETE", `/media/${id(mediaId)}`),

    getAssistant: (projectId: string) =>
      request<{ conversationId: string | null; messages: AssistantMessage[] }>("GET", `/projects/${id(projectId)}/assistant`),
    sendAssistant: (projectId: string, text: string, mediaIds?: string[]) =>
      request<{ reply: AssistantMessage; actions: AssistantAction[] }>("POST", `/projects/${id(projectId)}/assistant`, { text, ...(mediaIds?.length ? { mediaIds } : {}) }, 90_000),

    addTrade: (projectId: string, serviceCode: string) => request<Trade>("POST", `/projects/${id(projectId)}/trades`, { serviceCode }),
    acceptTrades: (projectId: string, serviceCodes: string[]) =>
      request<Trade[] | { items: Trade[] } | Project>("POST", `/projects/${id(projectId)}/trades/accept`, { serviceCodes }),
    updateTrade: (tradeId: string, fields: { selected?: boolean; title?: string; description?: string; answers?: unknown; mediaIds?: string[] }) =>
      request<Trade>("PATCH", `/trades/${id(tradeId)}`, fields),
    deleteTrade: (tradeId: string) => request<void>("DELETE", `/trades/${id(tradeId)}`),

    estimate: (projectId: string) => request<Estimate>("GET", `/projects/${id(projectId)}/estimate`),
    /** Publishing needs the customer's explicit confirmation: `acknowledged` is the literal `true`. */
    publish: (projectId: string, body: { tradeIds: string[]; clientRequestId: string; acknowledged: true }) =>
      request<PublishResult>("POST", `/projects/${id(projectId)}/publish`, body, 60_000),

    captureUploadUrl: (roomId: string, body: { method: PlanGeometry["source"]; files: { name: CaptureFileName; contentType: string; bytes: number }[] }) =>
      request<CaptureTicket>("POST", `/rooms/${id(roomId)}/captures/upload-url`, body),
    completeCapture: (captureId: string, geometry: PlanGeometry) => request<Room>("POST", `/captures/${id(captureId)}/complete`, { geometry }),
    model: (projectId: string) => request<ModelResponse>("GET", `/projects/${id(projectId)}/model`),

    // Design studio (AI room redesign). Generation is asynchronous: poll getDesign until DONE / FAILED / BLOCKED.
    gallery: async (filter: { style?: string | null; roomType?: string | null } = {}) => {
      const q: string[] = [];
      if (filter.style) q.push(`style=${encodeURIComponent(filter.style)}`);
      if (filter.roomType) q.push(`roomType=${encodeURIComponent(filter.roomType)}`);
      return (await request<{ items: GalleryItem[] }>("GET", `/design/gallery${q.length ? `?${q.join("&")}` : ""}`)).items ?? [];
    },
    listDesigns: async (projectId: string) => (await request<{ items: Design[] }>("GET", `/projects/${id(projectId)}/designs`)).items ?? [],
    /** Body from buildDesignRequest (src/design/styles.ts); idempotent on clientRequestId. */
    createDesign: (projectId: string, body: Record<string, unknown>) => request<Design>("POST", `/projects/${id(projectId)}/designs`, body, 60_000),
    getDesign: (designId: string) => request<Design>("GET", `/designs/${id(designId)}`),
    regenerateDesign: (designId: string, clientRequestId: string) => request<Design>("POST", `/designs/${id(designId)}/regenerate`, { clientRequestId }, 60_000),
    updateDesign: (designId: string, fields: { favourite?: boolean }) => request<Design>("PATCH", `/designs/${id(designId)}`, fields),
    deleteDesign: (designId: string) => request<void>("DELETE", `/designs/${id(designId)}`),

    // Furnishing layout (furniture, wall paint, floor material). Optimistic concurrency on rowVersion.
    getLayout: (projectId: string) => request<LayoutResponse>("GET", `/projects/${id(projectId)}/layout`),
    saveLayout: (projectId: string, layout: unknown, rowVersion: LayoutResponse["rowVersion"]) =>
      request<LayoutResponse>("PUT", `/projects/${id(projectId)}/layout`, { layout, rowVersion }),

    // AI floor-plan import: rooms read from a CLEAN plan photo, returned as suggestions only.
    importPlan: (projectId: string, mediaId: string) => request<PlanImportResult>("POST", `/projects/${id(projectId)}/plan-import`, { mediaId }, 90_000),
  };
}

export type PlannerApi = ReturnType<typeof createPlannerApi>;

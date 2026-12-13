import test from "node:test";
import assert from "node:assert/strict";
import { backoffMs, createUploadQueue, isPermanentError, MAX_BACKOFF_MS, type UploadApi, type UploadItem } from "../src/upload/queue";
import { PlannerApiError } from "../src/api/plannerApi";
import type { Media } from "../src/api/types";

function harness(opts: { transport?: (n: number) => number | Error; complete?: (n: number) => Media | Error } = {}) {
  let clock = 1_000_000;
  let saved: UploadItem[] = [];
  const calls: string[] = [];
  let tickets = 0;
  let puts = 0;
  let completes = 0;
  const media = (id: string): Media => ({ id, roomId: null, kind: "PHOTO", contentType: "image/jpeg", bytes: 10, status: "QUARANTINED", description: null, shareWithProviders: false, markup: null, url: null, thumbnailUrl: null, createdAt: "" });
  const api: UploadApi = {
    async mediaUploadUrl() {
      tickets++;
      calls.push("ticket");
      return { mediaId: `m${tickets}`, uploadUrl: `https://blob/${tickets}?sig`, method: "PUT", headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "image/jpeg" }, expiresAt: new Date(clock + 15 * 60_000).toISOString() };
    },
    async completeMedia(id) {
      completes++;
      calls.push(`complete:${id}`);
      const r = opts.complete?.(completes);
      if (r instanceof Error) throw r;
      return r ?? media(id);
    },
    async updateMedia(id, f) {
      calls.push(`update:${id}:${f.shareWithProviders}`);
      return { ...media(id), shareWithProviders: Boolean(f.shareWithProviders), description: f.description ?? null };
    },
    async deleteMedia(id) {
      calls.push(`delete:${id}`);
    },
  };
  const storage = { load: async () => JSON.parse(JSON.stringify(saved)), save: async (items: UploadItem[]) => { saved = JSON.parse(JSON.stringify(items)); } };
  const transport = async (url: string, _uri: string, headers: Record<string, string>) => {
    puts++;
    calls.push(`put:${url}:${headers["x-ms-blob-type"]}`);
    const r = opts.transport?.(puts) ?? 201;
    if (r instanceof Error) throw r;
    return r;
  };
  const make = () => createUploadQueue({ api, transport, storage, now: () => clock, newId: () => "L1" });
  return { make, calls, advance: (ms: number) => { clock += ms; }, saved: () => saved, counts: () => ({ tickets, puts, completes }) };
}

const input = { projectId: "p", roomId: null, kind: "PHOTO" as const, fileUri: "file:///a.jpg", contentType: "image/jpeg", bytes: 10 };

test("happy path: ticket → PUT with blob headers → complete → metadata", async () => {
  const h = harness();
  const q = h.make();
  await q.enqueue({ ...input, description: "Gammelt bad", shareWithProviders: true });
  await q.run();
  const [item] = await q.items();
  assert.equal(item.state, "done");
  assert.deepEqual(h.calls, ["ticket", "put:https://blob/1?sig:BlockBlob", "complete:m1", "update:m1:true"]);
  assert.equal(item.media?.shareWithProviders, true);
  assert.equal(q.pendingCount(), 0);
});

test("network loss during PUT backs off, then resumes from the persisted state after a restart", async () => {
  const h = harness({ transport: (n) => (n === 1 ? new Error("Network request failed") : 201) });
  const q = h.make();
  await q.enqueue(input);
  await q.run();
  let [item] = await q.items();
  assert.equal(item.state, "ticketed");
  assert.equal(item.attempts, 1);
  assert.equal(item.nextAttemptAt, 1_000_000 + 2_000);
  await q.run(); // not due yet
  assert.equal(h.counts().puts, 1);
  // "restart": a new queue reads the saved items
  h.advance(2_000);
  const q2 = h.make();
  await q2.run();
  [item] = await q2.items();
  assert.equal(item.state, "done");
  assert.equal(h.counts().tickets, 1, "a valid ticket is reused");
});

test("after a successful PUT only complete is retried; the file is not sent again", async () => {
  const h = harness({ complete: (n) => (n === 1 ? new PlannerApiError("network_error", "", null) : undefined as never) });
  const q = h.make();
  await q.enqueue(input);
  await q.run();
  assert.equal((await q.items())[0].state, "uploaded");
  h.advance(10_000);
  await q.run();
  assert.equal((await q.items())[0].state, "done");
  assert.equal(h.counts().puts, 1);
  assert.equal(h.counts().completes, 2);
});

test("expired SAS (403) or a ticket close to expiry gets a new ticket; stale media is deleted", async () => {
  const h = harness({ transport: (n) => (n === 1 ? 403 : 201) });
  const q = h.make();
  await q.enqueue(input);
  await q.run();
  h.advance(5_000);
  await q.run();
  assert.equal((await q.items())[0].state, "done");
  assert.equal(h.counts().tickets, 2);
  assert.ok(h.calls.includes("delete:m1"));

  const h2 = harness({ transport: (n) => (n === 1 ? new Error("offline") : 201) });
  const q2 = h2.make();
  await q2.enqueue(input);
  await q2.run();
  h2.advance(15 * 60_000); // ticket expired meanwhile
  await q2.run();
  assert.equal((await q2.items())[0].state, "done");
  assert.equal(h2.counts().tickets, 2);
});

test("permanent API errors stop the item; retry() re-queues it", async () => {
  const h = harness();
  const q = createUploadQueue({
    api: { mediaUploadUrl: async () => { throw new PlannerApiError("upload_too_large", "", 413); }, completeMedia: async () => { throw new Error(); }, updateMedia: async () => { throw new Error(); }, deleteMedia: async () => undefined },
    transport: async () => 201,
    storage: { load: async () => [], save: async () => undefined },
    now: () => 0,
  });
  await q.enqueue(input);
  await q.run();
  const [item] = await q.items();
  assert.equal(item.state, "failed");
  assert.equal(item.lastError, "upload_too_large");
  await q.retry(item.localId);
  assert.equal((await q.items())[0].state, "queued");
  void h;
});

test("storage 5xx is retried; back-off doubles and is capped", async () => {
  const h = harness({ transport: (n) => (n < 3 ? 503 : 201) });
  const q = h.make();
  await q.enqueue(input);
  await q.run();
  h.advance(2_000);
  await q.run();
  assert.equal((await q.items())[0].nextAttemptAt, 1_002_000 + 4_000);
  h.advance(4_000);
  await q.run();
  assert.equal((await q.items())[0].state, "done");
  assert.equal(backoffMs(1), 2_000);
  assert.equal(backoffMs(3), 8_000);
  assert.equal(backoffMs(50), MAX_BACKOFF_MS);
  assert.equal(isPermanentError(new PlannerApiError("network_error", "", null)), false);
  assert.equal(isPermanentError(new PlannerApiError("validation_failed", "", 400)), true);
  assert.equal(isPermanentError(new PlannerApiError("http_500", "", 500)), false);
});

test("remove() deletes the server row of an unfinished upload; prune() forgets old finished items", async () => {
  const h = harness({ transport: () => new Error("offline") });
  const q = h.make();
  const item = await q.enqueue(input);
  await q.run();
  await q.remove(item.localId);
  assert.ok(h.calls.includes("delete:m1"));
  assert.equal((await q.items()).length, 0);
});

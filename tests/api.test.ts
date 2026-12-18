import test from "node:test";
import assert from "node:assert/strict";
import { createPlannerApi, normaliseBaseUrl, parseError, PlannerApiError } from "../src/api/plannerApi";

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: (call: Call) => { status: number; body?: unknown } | Error) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    const call = { url, init };
    calls.push(call);
    const r = respond(call);
    if (r instanceof Error) throw r;
    const text = r.body === undefined ? "" : JSON.stringify(r.body);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => text, json: async () => JSON.parse(text) } as Response;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

test("base URL: with or without /api", () => {
  assert.equal(normaliseBaseUrl("https://x.test/"), "https://x.test/api");
  assert.equal(normaliseBaseUrl("https://x.test/api/"), "https://x.test/api");
  assert.throws(() => normaliseBaseUrl(" "), /EXPO_PUBLIC_API_URL/);
});

test("requests carry the bearer token and JSON body; routes follow the contract", async () => {
  const f = fakeFetch(() => ({ status: 200, body: { items: [{ id: "p1" }] } }));
  const api = createPlannerApi({ baseUrl: "https://x.test/api", getAccessToken: async () => "tok", fetchImpl: f.impl, language: () => "nb" });
  const items = await api.listProjects();
  assert.deepEqual(items, [{ id: "p1" }]);
  assert.equal(f.calls[0].url, "https://x.test/api/planner/projects");
  const headers = f.calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer tok");
  assert.equal(headers["Accept-Language"], "nb");
  await api.publish("p 1", { tradeIds: ["t1"], clientRequestId: "c1", acknowledged: true });
  assert.equal(f.calls[1].url, "https://x.test/api/planner/projects/p%201/publish");
  assert.equal(f.calls[1].init.method, "POST");
  assert.deepEqual(JSON.parse(String(f.calls[1].init.body)), { tradeIds: ["t1"], clientRequestId: "c1", acknowledged: true });
  await api.addMeasurement("r1", { kind: "DOOR", widthMm: 900, heightMm: 2100 });
  assert.equal(f.calls[2].url, "https://x.test/api/planner/rooms/r1/measurements");
  await api.updateProject("p1", 7, { title: "Nytt bad" });
  assert.deepEqual(JSON.parse(String(f.calls[3].init.body)), { rowVersion: 7, title: "Nytt bad" });
  await api.captureUploadUrl("r1", { method: "ROOMPLAN", files: [{ name: "room.usdz", contentType: "model/vnd.usdz+zip", bytes: 5 }] });
  assert.equal(f.calls[4].url, "https://x.test/api/planner/rooms/r1/captures/upload-url");
});

test("errors: contract error body → code; network → retryable; disabled planner is not retryable", async () => {
  const conflict = fakeFetch(() => ({ status: 409, body: { error: { code: "version_conflict", message: "Changed" } } }));
  const api = createPlannerApi({ baseUrl: "https://x.test", getAccessToken: async () => "t", fetchImpl: conflict.impl });
  await assert.rejects(api.getProject("p"), (e: PlannerApiError) => e.code === "version_conflict" && e.status === 409 && !e.retryable);
  const down = fakeFetch(() => new TypeError("Network request failed"));
  const api2 = createPlannerApi({ baseUrl: "https://x.test", getAccessToken: async () => "t", fetchImpl: down.impl });
  await assert.rejects(api2.config(), (e: PlannerApiError) => e.code === "network_error" && e.retryable);
  const disabled = fakeFetch(() => ({ status: 503, body: { error: { code: "planner_disabled", message: "" } } }));
  const api3 = createPlannerApi({ baseUrl: "https://x.test", getAccessToken: async () => "t", fetchImpl: disabled.impl });
  await assert.rejects(api3.config(), (e: PlannerApiError) => e.code === "planner_disabled" && !e.retryable);
  const html = fakeFetch(() => ({ status: 502 }));
  const api4 = createPlannerApi({ baseUrl: "https://x.test", getAccessToken: async () => "t", fetchImpl: html.impl });
  await assert.rejects(api4.config(), (e: PlannerApiError) => e.code === "http_502" && e.retryable);
});

test("no token → unauthorized without a request", async () => {
  const f = fakeFetch(() => ({ status: 200, body: {} }));
  const api = createPlannerApi({ baseUrl: "https://x.test", getAccessToken: async () => null, fetchImpl: f.impl });
  await assert.rejects(api.config(), (e: PlannerApiError) => e.code === "unauthorized");
  assert.equal(f.calls.length, 0);
});

test("parseError: a bare 404 means the planner routes are not deployed (not_installed); a coded 404 keeps its code", async () => {
  const bare = await parseError({ status: 404, json: async () => { throw new Error("not json"); } });
  assert.equal(bare.code, "not_installed");
  const coded = await parseError({ status: 404, json: async () => ({ error: { code: "project_not_found" } }) });
  assert.equal(coded.code, "project_not_found");
});

test("createProject returns the Project for both server shapes (plain and { created, project })", async () => {
  const project = { id: "7", title: "Bad" };
  for (const body of [project, { created: true, project }]) {
    const api = createPlannerApi({
      baseUrl: "https://example.test/api",
      getAccessToken: async () => "token",
      fetchImpl: (async () => new Response(JSON.stringify(body), { status: 201, headers: { "Content-Type": "application/json" } })) as typeof fetch,
    });
    const out = await api.createProject({ clientRequestId: "c1", title: "Bad" } as never);
    assert.equal(out.id, "7");
  }
});

test("design, layout and plan-import routes follow the contract", async () => {
  const f = fakeFetch((c) => ({ status: 200, body: c.url.includes("gallery") || c.url.endsWith("/designs") ? { items: [] } : { id: "d1" } }));
  const api = createPlannerApi({ baseUrl: "https://x.test/api", getAccessToken: async () => "tok", fetchImpl: f.impl });
  await api.gallery({ style: "MODERN", roomType: "LIVING_ROOM" });
  assert.equal(f.calls[0].url, "https://x.test/api/planner/design/gallery?style=MODERN&roomType=LIVING_ROOM");
  await api.gallery();
  assert.equal(f.calls[1].url, "https://x.test/api/planner/design/gallery");
  await api.createDesign("p1", { clientRequestId: "c", mode: "PROMPT", prompt: "x" });
  assert.equal(f.calls[2].url, "https://x.test/api/planner/projects/p1/designs");
  assert.equal(f.calls[2].init.method, "POST");
  await api.listDesigns("p1");
  assert.equal(f.calls[3].init.method, "GET");
  await api.regenerateDesign("d 1", "c2");
  assert.equal(f.calls[4].url, "https://x.test/api/planner/designs/d%201/regenerate");
  assert.deepEqual(JSON.parse(String(f.calls[4].init.body)), { clientRequestId: "c2" });
  await api.updateDesign("d1", { favourite: true });
  assert.equal(f.calls[5].init.method, "PATCH");
  await api.saveLayout("p1", { version: 1, items: [], finishes: {} }, 3);
  assert.equal(f.calls[6].url, "https://x.test/api/planner/projects/p1/layout");
  assert.equal(f.calls[6].init.method, "PUT");
  assert.deepEqual(JSON.parse(String(f.calls[6].init.body)), { layout: { version: 1, items: [], finishes: {} }, rowVersion: 3 });
  await api.importPlan("p1", "m1");
  assert.equal(f.calls[7].url, "https://x.test/api/planner/projects/p1/plan-import");
  assert.deepEqual(JSON.parse(String(f.calls[7].init.body)), { mediaId: "m1" });
});

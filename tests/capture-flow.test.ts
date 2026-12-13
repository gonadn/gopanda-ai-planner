import test from "node:test";
import assert from "node:assert/strict";
import { captureOptions } from "../src/capture/methods";
import { parseGuidedCapture } from "../src/capture/parseGuided";
import { submitCapture, type SubmitCaptureDeps } from "../src/capture/submitCapture";
import { buildManualRoom, manualGeometry, signedArea } from "../src/geometry";

test("capture options: best method first, manual always available", () => {
  assert.deepEqual(captureOptions({ platform: "ios", roomPlanSupported: true, arcoreAvailability: "UNAVAILABLE" }).map((o) => o.method), ["ROOMPLAN", "MANUAL"]);
  assert.deepEqual(captureOptions({ platform: "ios", roomPlanSupported: false, arcoreAvailability: "UNAVAILABLE" }).map((o) => o.method), ["MANUAL"]);
  assert.deepEqual(captureOptions({ platform: "android", roomPlanSupported: false, arcoreAvailability: "SUPPORTED_INSTALLED" })[0], { method: "ARCORE_GUIDED", ready: true, needsInstall: false });
  assert.deepEqual(captureOptions({ platform: "android", roomPlanSupported: false, arcoreAvailability: "SUPPORTED_NOT_INSTALLED" })[0], { method: "ARCORE_GUIDED", ready: false, needsInstall: true });
  assert.deepEqual(captureOptions({ platform: "android", roomPlanSupported: false, arcoreAvailability: "UNSUPPORTED_DEVICE_NOT_CAPABLE" }).map((o) => o.method), ["MANUAL"]);
  assert.deepEqual(captureOptions({ platform: "web", roomPlanSupported: true, arcoreAvailability: "SUPPORTED_INSTALLED" }).map((o) => o.method), ["MANUAL"]);
});

test("ARCore result parser accepts the activity JSON and rejects garbage", () => {
  const json = JSON.stringify({ roomName: "Bad", floorY: -1.2, corners: [[0, -1.2, 0], [2, -1.2, 0], [2, -1.2, 2]], ceilingHeight: 2.4, ceilingMeasured: false, depthUsed: true, openings: [{ type: "DOOR", a: [0.2, -1.2, 0], b: [1, -1.2, 0], height: 2 }, { type: "X", a: [0, 0, 0], b: [0, 0, 0], height: 1 }] });
  const c = parseGuidedCapture(json);
  assert.equal(c.corners.length, 3);
  assert.equal(c.openings.length, 1);
  assert.equal(c.depthUsed, true);
  assert.throws(() => parseGuidedCapture("{"), /arcore_result_invalid/);
  assert.throws(() => parseGuidedCapture(JSON.stringify({ corners: [[0, 0]], floorY: 0, ceilingHeight: 2 })), /arcore_result_invalid/);
});

function fakeDeps(status = 201) {
  const calls: string[] = [];
  let body: unknown = null;
  let completed: unknown = null;
  const deps: SubmitCaptureDeps = {
    async captureUploadUrl(roomId, b) {
      body = b;
      calls.push(`ticket:${roomId}`);
      return { captureId: "c1", uploads: b.files.map((f) => ({ name: f.name, uploadUrl: `https://blob/${f.name}`, headers: { "x-ms-blob-type": "BlockBlob" } })) };
    },
    async completeCapture(id, g) {
      completed = g;
      calls.push(`complete:${id}`);
      return { id: "r1", name: "Bad", floor: 0, roomType: null, measurements: [], floorAreaM2: 12, wallAreaM2: 31.91, openingsAreaM2: 3.09 };
    },
    async put(url) {
      calls.push(`put:${url}`);
      return status;
    },
    async writeTemp(name, text) {
      return { uri: `file:///tmp/${name}`, bytes: text.length };
    },
  };
  return { deps, calls, body: () => body, completed: () => completed };
}

const geometry = () => {
  const room = buildManualRoom({ id: "r1", name: "Bad", lengthMm: 4000, widthMm: 3000, heightMm: 2500 }).room;
  return manualGeometry([{ ...room, floorPolygon: [...room.floorPolygon].reverse() }], { model: "x", os: "y", appVersion: "1.0.0" }, "2026-12-13T00:00:00Z");
};

test("submit capture: validates + normalises, uploads every file, then completes", async () => {
  const f = fakeDeps();
  const room = await submitCapture(f.deps, "r1", geometry(), [{ name: "room.usdz", uri: "file:///x.usdz", contentType: "model/vnd.usdz+zip", bytes: 10 }]);
  assert.equal(room.floorAreaM2, 12);
  assert.deepEqual(f.calls, ["ticket:r1", "put:https://blob/geometry.json", "put:https://blob/room.usdz", "complete:c1"]);
  assert.equal((f.body() as { method: string }).method, "MANUAL");
  const sent = f.completed() as ReturnType<typeof geometry>;
  assert.ok(signedArea(sent.rooms[0].floorPolygon) > 0, "clockwise polygon was normalised before sending");
});

test("submit capture: invalid geometry never reaches the server; storage error stops before complete", async () => {
  const f = fakeDeps();
  const bad = geometry();
  bad.rooms[0].floorPolygon = [[0, 0], [4, 3], [4, 0], [0, 3]];
  await assert.rejects(submitCapture(f.deps, "r1", bad), /geometry_invalid/);
  assert.deepEqual(f.calls, []);
  const g = fakeDeps(500);
  await assert.rejects(submitCapture(g.deps, "r1", geometry()), /storage_500/);
  assert.ok(!g.calls.some((c) => c.startsWith("complete")));
});

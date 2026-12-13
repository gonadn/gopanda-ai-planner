import test from "node:test";
import assert from "node:assert/strict";
import { guidedGeometry, guidedRoom, type GuidedCapture } from "../src/geometry/arcore";
import { flattenTransform, normalizeRoomPlanRoom, roomPlanToGeometry, type RoomPlanSurface } from "../src/geometry/roomplan";
import { roomAreas, signedArea, validatePlanGeometry, wallLength, type Vec3 } from "../src/geometry";

const device = { model: "iPhone16,1", os: "iOS 18.2", appVersion: "1.0.0" };

/** Column-major transform: rotation θ about y, translation t. */
function transform(theta: number, t: Vec3): number[] {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  // columns: x axis, y axis, z axis, translation
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, t[0], t[1], t[2], 1];
}

/** A 4 × 3 m room, walls 2.5 m high, world floor at y = −1.4 (ARKit origin at the phone), offset in x/z. */
function capturedRoom(extra: Partial<{ doors: RoomPlanSurface[]; windows: RoomPlanSurface[] }> = {}) {
  const fy = -1.4;
  const h = 2.5;
  const ox = 10;
  const oz = -5;
  const wall = (id: string, theta: number, cx: number, cz: number, w: number): RoomPlanSurface => ({
    id, category: "wall", dimensions: [w, h, 0], transform: transform(theta, [ox + cx, fy + h / 2, oz + cz]), parentId: null, confidence: "high",
  });
  return {
    id: "room-A",
    story: 0,
    walls: [
      wall("w0", 0, 2, 0, 4), // along +x at z=0
      wall("w1", -Math.PI / 2, 4, 1.5, 3), // along +z at x=4 (θ=−90° → x axis (0,0,1))
      wall("w2", Math.PI, 2, 3, 4),
      wall("w3", Math.PI / 2, 0, 1.5, 3),
    ],
    doors: extra.doors ?? [
      { id: "d0", category: "door", dimensions: [0.9, 2.1, 0], transform: transform(0, [ox + 1.0, fy + 1.05, oz]), parentId: "w0", confidence: "medium", isOpen: false },
    ],
    windows: extra.windows ?? [
      { id: "win0", category: "window", dimensions: [1.2, 1.0, 0], transform: transform(Math.PI, [ox + 2, fy + 1.4, oz + 3]), parentId: "w2", confidence: "high" },
    ],
    openings: [],
    objects: [
      { id: "o0", category: "bathtub", dimensions: [1.7, 0.6, 0.75] as Vec3, transform: transform(0, [ox + 3, fy + 0.3, oz + 2]), confidence: "high" as const },
    ],
  };
}

test("RoomPlan: rectangle converts to PlanGeometry with correct lengths, areas and floor at 0", () => {
  const g = roomPlanToGeometry({ rooms: [capturedRoom()] }, { device, names: ["Bad"], capturedAt: "2026-12-13T10:00:00Z" });
  const v = validatePlanGeometry(g);
  assert.equal(v.ok, true, v.errors.join(","));
  const r = g.rooms[0];
  assert.equal(g.source, "ROOMPLAN");
  assert.equal(r.name, "Bad");
  assert.deepEqual(r.walls.map((w) => Math.round(wallLength(w) * 1000)), [4000, 3000, 4000, 3000]);
  assert.equal(r.ceilingHeight, 2.5);
  assert.ok(signedArea(r.floorPolygon) > 0);
  const a = roomAreas(r);
  assert.equal(a.floorAreaM2, 12);
  assert.equal(a.openingsAreaM2, 3.09);
  assert.equal(a.wallAreaM2, 31.91);
  // plan translated to origin
  assert.equal(Math.min(...r.floorPolygon.map((p) => p[0])), 0);
  assert.equal(Math.min(...r.floorPolygon.map((p) => p[1])), 0);
  const door = r.openings.find((o) => o.type === "DOOR")!;
  assert.equal(door.wallId, "w0");
  assert.equal(door.sillHeight, 0);
  assert.equal(door.height, 2.1);
  assert.ok(Math.abs(door.offset - 0.55) < 1e-9, `door offset ${door.offset}`);
  const win = r.openings.find((o) => o.type === "WINDOW")!;
  assert.equal(win.sillHeight, 0.9);
  assert.equal(win.width, 1.2);
  // wall w2 runs from (4,3) to (0,3): window centre x=2 → offset 1.4 from start
  assert.ok(Math.abs(win.offset - 1.4) < 1e-9, `window offset ${win.offset}`);
  const tub = r.objects[0];
  assert.deepEqual(tub.position, [3, 0.3, 2]);
  assert.equal(tub.category, "bathtub");
  assert.equal(r.confidence, "MEDIUM");
});

test("RoomPlan: opening without parent goes to the nearest wall; oversized opening is clamped into the wall", () => {
  const g = roomPlanToGeometry({
    rooms: [capturedRoom({
      doors: [{ id: "d", category: "door", dimensions: [5, 2.1, 0], transform: transform(0, [10 + 2, -1.4 + 1.05, -5]), parentId: null, confidence: "high" }],
      windows: [],
    })],
  }, { device });
  const r = g.rooms[0];
  assert.equal(r.openings[0].wallId, "w0");
  assert.equal(r.openings[0].width, 4);
  assert.equal(validatePlanGeometry(g).ok, true);
});

test("RoomPlan: Apple Codable JSON shape is accepted (enum objects, nested columns, identifiers)", () => {
  const raw = {
    identifier: "X",
    story: 1,
    walls: [{ identifier: "w", category: { wall: {} }, confidence: { high: {} }, dimensions: [3, 2.4, 0], transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 1.2, 0, 1]] }],
    doors: [{ identifier: "d", parentIdentifier: "w", category: { door: { isOpen: true } }, confidence: { low: {} }, dimensions: [0.8, 2, 0], transform: Array.from(transform(0, [0, 1, 0])) }],
    windows: [], openings: [],
    objects: [{ identifier: "o", category: { toilet: {} }, confidence: { medium: {} }, dimensions: [0.4, 0.8, 0.6], transform: transform(0, [0, 0.4, 0]) }],
  };
  const n = normalizeRoomPlanRoom(raw);
  assert.equal(n.id, "X");
  assert.equal(n.story, 1);
  assert.equal(n.walls[0].category, "wall");
  assert.equal(n.walls[0].confidence, "high");
  assert.equal(n.doors[0].parentId, "w");
  assert.equal(n.doors[0].isOpen, true);
  assert.equal(n.objects[0].category, "toilet");
  assert.equal(flattenTransform([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]])![12], 13);
  assert.equal(flattenTransform([1, 2]), null);
});

test("RoomPlan: several rooms keep their relative position; no walls → error", () => {
  const a = capturedRoom();
  const b = { ...capturedRoom(), id: "room-B", walls: capturedRoom().walls.map((w) => ({ ...w, id: `b${w.id}`, transform: w.transform.map((v, i) => (i === 12 ? v + 4 : v)) })), doors: [], windows: [], objects: [] };
  const g = roomPlanToGeometry({ rooms: [a, b] }, { device });
  assert.equal(g.rooms.length, 2);
  const minX = (i: number) => Math.min(...g.rooms[i].floorPolygon.map((p) => p[0]));
  assert.equal(minX(0), 0);
  assert.equal(minX(1), 4);
  assert.throws(() => roomPlanToGeometry({ rooms: [{ walls: [] }] }, { device }), /roomplan_no_walls/);
});

const guided = (): GuidedCapture => ({
  roomName: "Stue",
  floorY: -1.3,
  // clockwise in [x,z] on purpose: the converter must normalise
  corners: [[1, -1.3, 1], [1, -1.3, 4], [6, -1.3, 4], [6, -1.3, 1]],
  ceilingHeight: 2.45,
  ceilingMeasured: true,
  depthUsed: true,
  openings: [
    { type: "DOOR", a: [2, -1.3, 1.01], b: [2.9, -1.3, 0.99], height: 2.05 },
    { type: "WINDOW", a: [6.02, -0.4, 2], b: [5.98, -0.4, 3.2], height: 1.1 },
  ],
});

test("ARCore guided: corners → CCW polygon, walls, openings on nearest wall with sill from tap height", () => {
  const g = guidedGeometry(guided(), "room-1", { model: "Pixel 9", os: "Android 16", appVersion: "1.0.0" }, "2026-12-13T00:00:00Z");
  const v = validatePlanGeometry(g);
  assert.equal(v.ok, true, v.errors.join(","));
  const r = g.rooms[0];
  assert.equal(g.source, "ARCORE_GUIDED");
  assert.equal(r.name, "Stue");
  assert.ok(signedArea(r.floorPolygon) > 0);
  const a = roomAreas(r);
  assert.equal(a.floorAreaM2, 15);
  assert.equal(r.ceilingHeight, 2.45);
  const door = r.openings.find((o) => o.type === "DOOR")!;
  assert.ok(Math.abs(door.width - 0.9) < 0.002);
  assert.equal(door.sillHeight, 0);
  const win = r.openings.find((o) => o.type === "WINDOW")!;
  assert.ok(Math.abs(win.width - 1.2) < 0.002);
  assert.ok(Math.abs(win.sillHeight - 0.9) < 1e-9);
  assert.equal(r.confidence, "MEDIUM");
  assert.equal(guidedRoom({ ...guided(), depthUsed: false }, "x", "x").confidence, "LOW");
});

test("ARCore guided: too few corners, missing height or crossing outline are rejected", () => {
  assert.throws(() => guidedRoom({ ...guided(), corners: guided().corners.slice(0, 2) }, "x", "x"), /three_corners/);
  assert.throws(() => guidedRoom({ ...guided(), ceilingHeight: 0 }, "x", "x"), /ceiling_height/);
  const c = guided().corners;
  assert.throws(() => guidedRoom({ ...guided(), corners: [c[0], c[2], c[1], c[3]] }, "x", "x"), /self_intersecting/);
});

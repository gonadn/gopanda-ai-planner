import test from "node:test";
import assert from "node:assert/strict";
import { buildManualRoom, buildModel, toFloorPlan, wallPieces, wallRotationY, type PlanGeometry } from "../src/geometry";

const geometry = (): PlanGeometry => ({
  version: 1, units: "m", source: "MANUAL", capturedAt: "2026-12-13T00:00:00Z", device: { model: "", os: "", appVersion: "" },
  rooms: [buildManualRoom({ id: "r", name: "Bad", lengthMm: 4000, widthMm: 3000, heightMm: 2500, doors: [{ widthMm: 900, heightMm: 2100 }], windows: [{ widthMm: 1200, heightMm: 1000 }] }).room],
});

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("wall pieces: a door leaves a lintel, a window leaves sill + lintel; total wall area = gross − openings", () => {
  const pieces = wallPieces(4, 2.5, [{ offset: 0.2, width: 0.9, sillHeight: 0, height: 2.1 }, { offset: 2, width: 1.2, sillHeight: 0.9, height: 1 }]);
  const area = pieces.reduce((s, p) => s + (p.b - p.a) * (p.y1 - p.y0), 0);
  close(area, 4 * 2.5 - 0.9 * 2.1 - 1.2 * 1);
  assert.equal(pieces.filter((p) => p.y0 === 0 && p.y1 === 2.5).length, 3); // left, middle, right
  assert.ok(pieces.some((p) => p.y0 === 2.1 && p.y1 === 2.5)); // door lintel
  assert.ok(pieces.some((p) => p.y0 === 0 && p.y1 === 0.9)); // window sill
  assert.deepEqual(wallPieces(3, 2.4, []), [{ a: 0, b: 3, y0: 0, y1: 2.4 }]);
});

test("rotation: local +x of a rotated box points along the wall", () => {
  for (const [s, e] of [[[0, 0], [4, 0]], [[4, 0], [4, 3]], [[4, 3], [0, 3]], [[0, 3], [0, 0]], [[1, 1], [2, 3]]] as [[number, number], [number, number]][]) {
    const t = wallRotationY(s, e);
    const len = Math.hypot(e[0] - s[0], e[1] - s[1]);
    close(Math.cos(t), (e[0] - s[0]) / len);
    close(-Math.sin(t), (e[1] - s[1]) / len);
  }
});

test("model: wall boxes reproduce the wall lengths and net wall area; labels per wall", () => {
  const g = geometry();
  const model = buildModel(g);
  const walls = model.boxes.filter((b) => b.kind === "wall");
  const area = walls.reduce((s, b) => s + b.size[0] * b.size[1], 0);
  close(area, 31.91, 1e-9);
  assert.equal(model.boxes.filter((b) => b.kind === "door").length, 1);
  assert.equal(model.boxes.filter((b) => b.kind === "window").length, 1);
  assert.deepEqual(model.labels.map((l) => l.text), ["4,00 m", "3,00 m", "4,00 m", "3,00 m"]);
  assert.equal(model.floors.length, 1);
  assert.deepEqual(model.bounds.min, [0, 0, 0]);
  close(model.bounds.max[1], 2.5);
  assert.ok(model.bounds.radius > 2);
  // every wall box lies on its wall line (centre within the room outline)
  for (const b of walls) assert.ok(b.position[0] >= -1e-9 && b.position[0] <= 4 + 1e-9 && b.position[2] >= -1e-9 && b.position[2] <= 3 + 1e-9);
});

test("model: storeys are stacked by tallest ceiling + gap", () => {
  const g = geometry();
  const upper = { ...g.rooms[0], id: "u", floorIndex: 1, walls: g.rooms[0].walls.map((w) => ({ ...w, id: `u${w.id}` })), openings: [] };
  const model = buildModel({ ...g, rooms: [g.rooms[0], upper] }, { storeyGap: 0.3 });
  assert.equal(model.floors.find((f) => f.roomId === "u")!.y, 2.8);
});

test("floor plan: fits the viewport, labels outside the walls, opening lines on their walls", () => {
  const plan = toFloorPlan(geometry().rooms, { width: 400, height: 300, padding: 20 });
  assert.equal(plan.walls.length, 4);
  for (const w of plan.walls) for (const v of [w.x1, w.x2]) assert.ok(v >= 20 - 1e-9 && v <= 380 + 1e-9);
  // bottom wall (z = 0, top of the screen) label goes above it (smaller y)
  const first = plan.walls[0];
  assert.ok(first.labelY < first.y1);
  assert.equal(first.label, "4,00 m");
  assert.equal(plan.openings.length, 2);
  assert.match(plan.rooms[0].label, /Bad · 12,00 m²/);
  assert.ok(Math.abs(plan.walls[2].labelAngle) <= 90);
  assert.deepEqual(toFloorPlan([], { width: 1, height: 1 }).walls, []);
});

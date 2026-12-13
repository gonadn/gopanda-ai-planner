import test from "node:test";
import assert from "node:assert/strict";
import {
  areasFromMeasurements, buildManualRoom, ensureCounterClockwise, isSelfIntersecting, roomAreas, roundHalfAway, round2,
  signedArea, toMm, validatePlanGeometry, type PlanGeometry, type PlanRoom, type Vec2,
} from "../src/geometry";
import { deriveMeasurements, mustBeCheckedOnSite, rectangleSides } from "../src/geometry/derive";
import { formatMetres, formatSquareMetres, parseLengthToMm } from "../src/geometry/format";
import { convexHull, outlineFromWalls } from "../src/geometry/polygon";

const device = { model: "test", os: "test", appVersion: "1.0.0" };
const geometryOf = (rooms: PlanRoom[]): PlanGeometry => ({ version: 1, units: "m", source: "MANUAL", capturedAt: "2026-12-13T00:00:00Z", device, rooms });

// 4.0 × 3.0 × 2.5 m with one 0.9 × 2.1 door and one 1.2 × 1.0 window.
const reference = () => buildManualRoom({
  id: "r1", name: "Bad", lengthMm: 4000, widthMm: 3000, heightMm: 2500,
  doors: [{ widthMm: 900, heightMm: 2100 }], windows: [{ widthMm: 1200, heightMm: 1000 }],
}).room;

test("rounding: half away from zero, binary noise tolerated", () => {
  assert.equal(round2(2.345), 2.35);
  assert.equal(round2(-2.345), -2.35);
  assert.equal(round2(1.005), 1.01);
  assert.equal(round2(2.344999), 2.34);
  assert.equal(roundHalfAway(0.5), 1);
  assert.equal(roundHalfAway(-0.5), -1);
  assert.equal(roundHalfAway(2.5), 3);
  assert.equal(toMm(1.2345), 1235);
  assert.equal(toMm(-0.0005), -1);
  assert.equal(toMm(2.4999), 2500);
  assert.ok(Number.isInteger(toMm(3.14159)));
});

test("shoelace: counter-clockwise is positive over [x,z]; clockwise input is normalised", () => {
  const ccw: Vec2[] = [[0, 0], [4, 0], [4, 3], [0, 3]];
  assert.equal(signedArea(ccw), 12);
  const cw = [...ccw].reverse();
  assert.equal(signedArea(cw), -12);
  const fixed = ensureCounterClockwise(cw);
  assert.equal(signedArea(fixed), 12);
  const room = { ...reference(), floorPolygon: cw };
  const v = validatePlanGeometry(geometryOf([room]));
  assert.equal(v.ok, true, v.errors.join(","));
  assert.ok(signedArea(v.geometry!.rooms[0].floorPolygon) > 0);
});

test("self-intersecting polygon is rejected", () => {
  const bowtie: Vec2[] = [[0, 0], [4, 3], [4, 0], [0, 3]];
  assert.equal(isSelfIntersecting(bowtie), true);
  assert.equal(isSelfIntersecting([[0, 0], [4, 0], [4, 3], [0, 3]]), false);
  // L-shape (concave) is valid
  assert.equal(isSelfIntersecting([[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]), false);
  const v = validatePlanGeometry(geometryOf([{ ...reference(), floorPolygon: bowtie }]));
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => e.endsWith("floorPolygon_self_intersecting")));
});

test("opening span [offset, offset+width] must lie inside the wall", () => {
  const room = reference();
  const door = room.openings[0];
  const ok = validatePlanGeometry(geometryOf([room]));
  assert.equal(ok.ok, true, ok.errors.join(","));
  // Exactly at the end of a 4 m wall: allowed.
  const atEnd = { ...room, openings: [{ ...door, offset: 3.1, width: 0.9 }] };
  assert.equal(validatePlanGeometry(geometryOf([atEnd])).ok, true);
  const past = { ...room, openings: [{ ...door, offset: 3.2, width: 0.9 }] };
  const r1 = validatePlanGeometry(geometryOf([past]));
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => e.endsWith("outside_wall")));
  const negative = { ...room, openings: [{ ...door, offset: -0.05 }] };
  assert.equal(validatePlanGeometry(geometryOf([negative])).ok, false);
  const unknownWall = { ...room, openings: [{ ...door, wallId: "nope" }] };
  assert.equal(validatePlanGeometry(geometryOf([unknownWall])).ok, false);
});

test("geometry areas: floor = |shoelace|, net wall = Σ len×h − Σ w×h", () => {
  const a = roomAreas(reference());
  assert.equal(a.floorAreaM2, 12);
  assert.equal(a.grossWallAreaM2, 35); // 2 × (4 + 3) × 2.5
  assert.equal(a.openingsAreaM2, 3.09); // 0.9×2.1 + 1.2×1.0
  assert.equal(a.wallAreaM2, 31.91);
  assert.equal(a.perimeterM, 14);
  assert.equal(a.ceilingHeightM, 2.5);
});

test("manual measurements give the same numbers as the geometry built from them", () => {
  const measured = areasFromMeasurements([
    { kind: "LENGTH", valueMm: 4000, widthMm: null, heightMm: null },
    { kind: "WIDTH", valueMm: 3000, widthMm: null, heightMm: null },
    { kind: "HEIGHT", valueMm: 2500, widthMm: null, heightMm: null },
    { kind: "DOOR", valueMm: null, widthMm: 900, heightMm: 2100 },
    { kind: "WINDOW", valueMm: null, widthMm: 1200, heightMm: 1000 },
  ]);
  const geo = roomAreas(reference());
  assert.deepEqual(measured, { floorAreaM2: geo.floorAreaM2, wallAreaM2: geo.wallAreaM2, openingsAreaM2: geo.openingsAreaM2 });
});

test("manual areas: newest value wins, missing data gives null, odd mm values round at the end only", () => {
  const r = areasFromMeasurements([
    { kind: "LENGTH", valueMm: 1000, widthMm: null, heightMm: null, createdAt: "2026-01-01" },
    { kind: "LENGTH", valueMm: 3333, widthMm: null, heightMm: null, createdAt: "2026-02-01" },
    { kind: "WIDTH", valueMm: 2777, widthMm: null, heightMm: null },
  ]);
  // 3.333 × 2.777 = 9.255741 → 9.26
  assert.equal(r.floorAreaM2, 9.26);
  assert.equal(r.wallAreaM2, null);
  assert.equal(r.openingsAreaM2, 0);
  assert.deepEqual(areasFromMeasurements([]), { floorAreaM2: null, wallAreaM2: null, openingsAreaM2: 0 });
  // 2 × (3.333 + 2.777) × 2.405 = 29.3891 → 29.39 (no intermediate rounding)
  const w = areasFromMeasurements([
    { kind: "LENGTH", valueMm: 3333, widthMm: null, heightMm: null },
    { kind: "WIDTH", valueMm: 2777, widthMm: null, heightMm: null },
    { kind: "HEIGHT", valueMm: 2405, widthMm: null, heightMm: null },
  ]);
  assert.equal(w.wallAreaM2, 29.39);
});

test("L-shaped room area", () => {
  const poly: Vec2[] = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  const walls = poly.map((p, i) => ({ id: `w${i}`, start: p, end: poly[(i + 1) % poly.length], height: 2.4, thickness: 0.1 }));
  const room: PlanRoom = { id: "l", name: "L", floorIndex: 0, ceilingHeight: 2.4, floorPolygon: poly, walls, openings: [], objects: [], confidence: "HIGH" };
  const a = roomAreas(room);
  assert.equal(a.floorAreaM2, 12);
  assert.equal(a.perimeterM, 16);
  assert.equal(a.wallAreaM2, 38.4);
});

test("manual room builder: rectangle CCW, openings fit their walls, unplaceable openings reported", () => {
  const { room, unplaced } = buildManualRoom({
    id: "r", name: "Kjøkken", lengthMm: 2000, widthMm: 1500, heightMm: 2400,
    doors: [{ widthMm: 900, heightMm: 2100 }, { widthMm: 5000, heightMm: 2100 }],
    windows: [{ widthMm: 800, heightMm: 1200, sillMm: 1000 }],
  });
  assert.ok(signedArea(room.floorPolygon) > 0);
  assert.equal(room.walls.length, 4);
  assert.equal(unplaced.length, 1);
  assert.equal(unplaced[0].widthMm, 5000);
  const v = validatePlanGeometry(geometryOf([room]));
  assert.equal(v.ok, true, v.errors.join(","));
  const win = room.openings.find((o) => o.type === "WINDOW")!;
  assert.equal(win.sillHeight, 1);
  assert.equal(win.height, 1.2);
  assert.throws(() => buildManualRoom({ id: "x", name: "x", lengthMm: 0, widthMm: 1, heightMm: 1 }), /dimensions_required/);
});

test("derived measurements: rectangle gives LENGTH/WIDTH/HEIGHT/DOOR/WINDOW in integer mm", () => {
  const d = deriveMeasurements(reference(), "ROOMPLAN");
  const byKind = (k: string) => d.filter((m) => m.kind === k);
  assert.equal(byKind("LENGTH")[0].valueMm, 4000);
  assert.equal(byKind("WIDTH")[0].valueMm, 3000);
  assert.equal(byKind("HEIGHT")[0].valueMm, 2500);
  assert.deepEqual([byKind("DOOR")[0].widthMm, byKind("DOOR")[0].heightMm], [900, 2100]);
  assert.ok(d.every((m) => m.critical), "scanned values are all flagged for on-site check");
  assert.ok(d.every((m) => m.source === "ROOMPLAN"));
  const manual = deriveMeasurements(reference(), "MANUAL");
  assert.equal(manual.find((m) => m.kind === "LENGTH")!.critical, false);
  assert.equal(manual.find((m) => m.kind === "DOOR")!.critical, true);
  assert.deepEqual(rectangleSides(reference()), { length: 4, width: 3 });
});

test("must-be-checked-on-site rule", () => {
  assert.equal(mustBeCheckedOnSite("LENGTH", "ROOMPLAN", "UNCONFIRMED"), true);
  assert.equal(mustBeCheckedOnSite("LENGTH", "ROOMPLAN", "CUSTOMER_CONFIRMED"), true, "a customer confirming a scan does not verify it");
  assert.equal(mustBeCheckedOnSite("DOOR", "CUSTOMER", "CUSTOMER_CONFIRMED"), true);
  assert.equal(mustBeCheckedOnSite("LENGTH", "CUSTOMER", "UNCONFIRMED"), false);
  assert.equal(mustBeCheckedOnSite("DOOR", "PROVIDER", "PRO_VERIFIED"), false);
  assert.equal(mustBeCheckedOnSite("LENGTH", "AI_SUGGESTED", "UNCONFIRMED"), true);
});

test("outline from walls: chains unordered/flipped walls; hull fallback", () => {
  const walls = [
    { start: [0, 0] as Vec2, end: [4, 0] as Vec2 },
    { start: [0, 3] as Vec2, end: [4, 3] as Vec2 }, // flipped
    { start: [4, 0.02] as Vec2, end: [4, 3] as Vec2 },
    { start: [0, 3] as Vec2, end: [0, 0] as Vec2 },
  ];
  const { polygon, closed } = outlineFromWalls(walls);
  assert.equal(closed, true);
  assert.equal(polygon.length, 4);
  assert.ok(Math.abs(signedArea(polygon) - 12) < 0.05);
  const open = outlineFromWalls([walls[0], walls[2], { start: [10, 10], end: [11, 10] }]);
  assert.equal(open.closed, false);
  assert.ok(signedArea(open.polygon) > 0);
  assert.equal(convexHull([[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]]).length, 4);
});

test("formatting and parsing", () => {
  assert.equal(formatMetres(3.425), "3,43 m");
  assert.equal(formatMetres(3.425, "en"), "3.43 m");
  assert.equal(formatSquareMetres(12), "12,00 m²");
  assert.equal(formatSquareMetres(null), "–");
  assert.equal(parseLengthToMm("2450"), 2450);
  assert.equal(parseLengthToMm("2,45 m"), 2450);
  assert.equal(parseLengthToMm("245 cm"), 2450);
  assert.equal(parseLengthToMm("abc"), null);
  assert.equal(parseLengthToMm("0"), null);
});

import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBoardStore, filterItems, type Board, type BoardItem } from "../src/design/boards";
import { addCorner, closeShape, drawnArea, drawnRoomGeometry, emptyDraw, rectangleDraw, snapToAxis, undoCorner } from "../src/design/drawRoom";
import {
  addFurniture, duplicateItem, emptyLayout, fitsInRoom, footprint, furnitureBoxes, moveItem, normaliseAngle, parseLayout, pointInPolygon,
  polygonCentroid, pruneLayout, recolorItem, rotateItem, scaleItem, setFinish, MAX_SIZE, MIN_SIZE,
} from "../src/design/furniture";
import { buildDesignRequest, clampMask, guessRoomType, STYLE_PRESETS } from "../src/design/styles";
import { buildManualRoom, buildModel, manualGeometry, planToScreen, screenToPlan, signedArea, toFloorPlan, type PlanRoom } from "../src/geometry";
import { buildScene } from "../src/three/buildScene";

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const device = { model: "test", os: "test", appVersion: "1" };
const room = (): PlanRoom => buildManualRoom({ id: "r", name: "Stue", lengthMm: 4000, widthMm: 3000, heightMm: 2500, doors: [{ widthMm: 900, heightMm: 2100 }] }).room;
// L-shape: 4 × 4 with the top-right 2 × 2 quadrant missing. Its vertex mean (1.67, 1.67) is inside; the bbox centre (2, 2) is a corner.
const lRoom = (): PlanRoom => ({ ...room(), id: "L", floorPolygon: [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]], walls: [], openings: [] });

test("design request: each mode requires its inputs and sends only its fields", () => {
  assert.deepEqual(buildDesignRequest({ mode: "RESTYLE", style: "MODERN" }, "c"), { ok: false, error: "design.needPhoto" });
  assert.deepEqual(buildDesignRequest({ mode: "RESTYLE", sourceMediaId: "m" }, "c"), { ok: false, error: "design.needStyle" });
  const restyle = buildDesignRequest({ mode: "RESTYLE", sourceMediaId: "m", style: "SCANDINAVIAN", roomType: "BATHROOM", referenceMediaId: "ignored", variants: 9 }, "c1");
  assert.deepEqual(restyle, { ok: true, body: { clientRequestId: "c1", mode: "RESTYLE", variants: 4, roomType: "BATHROOM", sourceMediaId: "m", style: "SCANDINAVIAN" } });
  assert.deepEqual(buildDesignRequest({ mode: "REPLACE_OBJECT", sourceMediaId: "m", prompt: "  " }, "c"), { ok: false, error: "design.needPrompt" });
  const replace = buildDesignRequest({ mode: "REPLACE_OBJECT", sourceMediaId: "m", prompt: " replace the table with an aquarium ", mask: { x: 0.8, y: -1, w: 0.5, h: 2 } }, "c");
  assert.ok(replace.ok);
  if (replace.ok) {
    assert.equal(replace.body.prompt, "replace the table with an aquarium");
    assert.deepEqual(replace.body.mask, { x: 0.8, y: 0, w: 0.19999999999999996, h: 1 });
  }
  assert.deepEqual(buildDesignRequest({ mode: "MATCH_REFERENCE", sourceMediaId: "m" }, "c"), { ok: false, error: "design.needReference" });
  const match = buildDesignRequest({ mode: "MATCH_REFERENCE", sourceMediaId: "m", galleryItemId: "g1" }, "c");
  assert.ok(match.ok && match.body.galleryItemId === "g1" && !("referenceMediaId" in match.body));
  const prompt = buildDesignRequest({ mode: "PROMPT", prompt: "Cosy reading room", variants: 0 }, "c");
  assert.deepEqual(prompt, { ok: true, body: { clientRequestId: "c", mode: "PROMPT", variants: 1, prompt: "Cosy reading room" } });
  assert.deepEqual(buildDesignRequest({ mode: "PROMPT", prompt: "x".repeat(501) }, "c"), { ok: false, error: "design.promptTooLong" });
});

test("style presets and room types", () => {
  assert.equal(new Set(STYLE_PRESETS.map((s) => s.id)).size, STYLE_PRESETS.length);
  for (const s of STYLE_PRESETS) assert.ok(s.palette.every((c) => /^#[0-9a-f]{6}$/i.test(c)), s.id);
  assert.equal(guessRoomType({ name: "Nytt bad i 2. etasje" }), "BATHROOM");
  assert.equal(guessRoomType({ name: "Kjøkken" }), "KITCHEN");
  assert.equal(guessRoomType({ name: "Soverom 2" }), "BEDROOM");
  assert.equal(guessRoomType({ roomType: "OFFICE", name: "Bad" }), "OFFICE");
  assert.equal(guessRoomType({ name: "Loft" }), null);
  assert.deepEqual(clampMask({ x: Number.NaN, y: 0.5, w: 2, h: 0.2 }), { x: 0, y: 0.5, w: 1, h: 0.2 });
});

function memoryBoards() {
  let saved: Board[] = [];
  let n = 0;
  const store = createBoardStore({ storage: { load: async () => saved, save: async (b) => { saved = JSON.parse(JSON.stringify(b)); } }, now: () => `2026-12-14T00:00:0${n}Z`, newId: () => `id${n++}` });
  return { store, saved: () => saved };
}

const item = (over: Partial<BoardItem> = {}): Omit<BoardItem, "id" | "addedAt"> => ({
  designId: "d1", galleryItemId: null, imageId: "i1", imageUrl: "https://x/1", beforeUrl: null, projectId: "p1", projectTitle: "Bad",
  roomName: "Bad", roomType: "BATHROOM", style: "MODERN", note: null, ...over,
});

test("boards: create, add (no duplicates), filter, remove, forget a deleted design; persisted", async () => {
  const { store, saved } = memoryBoards();
  await assert.rejects(store.create("  "), /board_name_required/);
  const b = await store.create("Bad – lyst", "ROOM");
  assert.equal((await store.addItem(b.id, item())).added, true);
  assert.equal((await store.addItem(b.id, item({ imageUrl: "https://x/other-sas" }))).added, false, "same design image, new URL");
  assert.equal((await store.addItem(b.id, item({ imageId: "i2" }))).added, true);
  assert.equal((await store.addItem(b.id, item({ designId: null, imageId: null, galleryItemId: "g1", style: "LUXURY", roomType: "KITCHEN" }))).added, true);
  const list = await store.list();
  assert.equal(list[0].items.length, 3);
  assert.equal(filterItems(list[0].items, { style: "LUXURY" }).length, 1);
  assert.equal(filterItems(list[0].items, { roomType: "BATHROOM", projectId: "p1" }).length, 2);
  await store.forgetDesign("d1");
  assert.equal((await store.list())[0].items.length, 1);
  await store.rename(b.id, "Kjøkken");
  assert.equal(saved()[0].name, "Kjøkken");
  await store.remove(b.id);
  assert.deepEqual(saved(), []);
  await assert.rejects(store.addItem("nope", item()), /board_not_found/);
});

test("furniture: placed inside the room (also an L-shape), footprint follows rotation", () => {
  let layout = addFurniture(emptyLayout(), room(), "sofa", "s1");
  const sofa = layout.items[0];
  assert.deepEqual(sofa.position, [2, 1.5]);
  assert.deepEqual(sofa.size, [2.2, 0.85, 0.95]);
  assert.ok(fitsInRoom(sofa, room()));
  const l = lRoom();
  const c = polygonCentroid(l.floorPolygon);
  assert.ok(pointInPolygon(c, l.floorPolygon));
  layout = addFurniture(layout, l, "plant", "p1");
  assert.ok(pointInPolygon(layout.items[1].position, l.floorPolygon));
  assert.equal(pointInPolygon([3, 3], l.floorPolygon), false);
  assert.equal(pointInPolygon([4, 1], l.floorPolygon), true, "boundary counts as inside");
  // 90° about +y: width (local x) now runs along −z, depth along +x
  const fp = footprint({ position: [0, 0], rotationY: Math.PI / 2, size: [2, 1, 1] });
  const xs = fp.map((p) => p[0]);
  const zs = fp.map((p) => p[1]);
  close(Math.max(...xs) - Math.min(...xs), 1);
  close(Math.max(...zs) - Math.min(...zs), 2);
  assert.ok(Math.abs(signedArea(footprint({ position: [0, 0], rotationY: 0.3, size: [2, 1, 1] }))) - 2 < 1e-9);
  assert.throws(() => addFurniture(emptyLayout(), room(), "spaceship", "x"), /unknown_furniture_category/);
});

test("furniture: move clamps to the room, rotate normalises, duplicate offsets, scale and colour are bounded", () => {
  let layout = addFurniture(emptyLayout(), room(), "armchair", "a");
  layout = moveItem(layout, "a", [10, -3], room());
  assert.deepEqual(layout.items[0].position, [4, 0]);
  assert.equal(fitsInRoom(layout.items[0], room()), false);
  layout = rotateItem(layout, "a", (3 * Math.PI) / 2);
  close(layout.items[0].rotationY, -Math.PI / 2);
  close(normaliseAngle(-Math.PI), Math.PI);
  layout = duplicateItem(layout, "a", "b", room());
  assert.deepEqual(layout.items[1].position, [4, 0.3]);
  assert.notEqual(layout.items[1].size, layout.items[0].size, "size array copied");
  layout = scaleItem(layout, "b", 100);
  assert.deepEqual(layout.items[1].size, [MAX_SIZE, 0.9, MAX_SIZE]);
  layout = scaleItem(layout, "b", 0.0001, true);
  assert.deepEqual(layout.items[1].size, [MIN_SIZE, MIN_SIZE, MIN_SIZE]);
  assert.equal(recolorItem(layout, "a", "red").items[0].color, layout.items[0].color);
  assert.equal(recolorItem(layout, "a", "#ABCDEF").items[0].color, "#abcdef");
  layout = setFinish(layout, "r", { wallPaint: "SAGE" });
  layout = setFinish(layout, "r", { floorMaterial: "WALNUT" });
  assert.deepEqual(layout.finishes.r, { wallPaint: "SAGE", floorMaterial: "WALNUT" });
  assert.deepEqual(pruneLayout(layout, ["other"]), { version: 1, items: [], finishes: {} });
});

test("furniture: untrusted layouts are parsed defensively", () => {
  const parsed = parseLayout({
    version: 1,
    items: [
      { id: "ok", roomId: "r", category: "sofa", position: [1, 2], elevation: -5, rotationY: 7, size: [100, 1, 1], color: "#FFFFFF" },
      { id: "bad-pos", roomId: "r", category: "sofa", position: [1], size: [1, 1, 1] },
      { id: "bad-size", roomId: "r", category: "sofa", position: [1, 1], size: [0, 1, 1] },
      { id: "c", roomId: "r", category: "chair", position: [0, 0], size: [1, 1, 1], color: "javascript:alert(1)" },
    ],
    finishes: { r: { wallPaint: "SAGE", floorMaterial: "LAVA" }, x: { wallPaint: "NOPE" } },
  });
  assert.deepEqual(parsed.items.map((i) => i.id), ["ok", "c"]);
  assert.equal(parsed.items[0].elevation, 0);
  assert.equal(parsed.items[0].size[0], MAX_SIZE);
  close(parsed.items[0].rotationY, 7 - 2 * Math.PI);
  assert.equal(parsed.items[1].color, "#b9a58a");
  assert.deepEqual(parsed.finishes, { r: { wallPaint: "SAGE", floorMaterial: null } });
  assert.deepEqual(parseLayout(null), emptyLayout());
});

test("draw room: grid + axis snapping, close on first corner, undo", () => {
  let d = emptyDraw();
  d = addCorner(d, [0.04, 0.02]);
  d = addCorner(d, [3.02, 0.13]); // 2.5° off horizontal → snapped flat
  assert.deepEqual(d.points, [[0, 0], [3, 0]]);
  d = addCorner(d, [3, 0.01]);
  assert.equal(d.points.length, 2, "same corner twice ignored");
  d = addCorner(d, [3.1, 2.5]);
  assert.deepEqual(d.points[2], [3, 2.5], "nearly vertical → snapped");
  d = addCorner(d, [0, 2.5]);
  d = addCorner(d, [0.1, 0.1]);
  assert.equal(d.closed, true);
  assert.equal(d.points.length, 4);
  close(drawnArea(d.points), 7.5);
  assert.equal(addCorner(d, [9, 9]), d, "closed shape takes no more corners");
  assert.equal(undoCorner(d).closed, false);
  assert.deepEqual(snapToAxis([0, 0], [1, 1]), [1, 1], "diagonal walls stay diagonal");
  const bow = { points: [[0, 0], [2, 2], [2, 0], [0, 2]] as [number, number][], closed: false };
  assert.equal(closeShape(bow).closed, false, "self-intersecting shape cannot close");
});

test("draw room: geometry is valid MANUAL PlanGeometry with counter-clockwise floor and centred openings", () => {
  // Drawn clockwise on screen (z down): normalised to counter-clockwise over [x, z].
  const pts: [number, number][] = [[0, 0], [0, 3], [4, 3], [4, 0]];
  const r = drawnRoomGeometry({ id: "r1", name: "Bad", floorIndex: 1, points: pts, ceilingHeightMm: 2400, openings: [{ wallIndex: 1, type: "DOOR", widthMm: 900, heightMm: 2100 }, { wallIndex: 3, type: "WINDOW", widthMm: 1000, heightMm: 1200, offsetMm: 500 }] }, device, "2026-12-14T00:00:00Z");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.geometry.source, "MANUAL");
  assert.ok(signedArea(r.room.floorPolygon) > 0);
  assert.equal(r.room.floorIndex, 1);
  const door = r.room.openings[0];
  assert.equal(door.wallId, "r1-w1");
  close(door.offset, (4 - 0.9) / 2);
  assert.equal(door.sillHeight, 0);
  assert.equal(r.room.openings[1].sillHeight, 0.9);
  close(r.room.openings[1].offset, 0.5);
  assert.deepEqual(drawnRoomGeometry({ id: "r", name: "", points: pts.slice(0, 2), ceilingHeightMm: 2400 }, device), { ok: false, error: "draw.tooFewCorners" });
  assert.deepEqual(drawnRoomGeometry({ id: "r", name: "", points: pts, ceilingHeightMm: 900 }, device), { ok: false, error: "draw.heightInvalid" });
  assert.deepEqual(drawnRoomGeometry({ id: "r", name: "", points: pts, ceilingHeightMm: 2400, openings: [{ wallIndex: 0, type: "DOOR", widthMm: 3500, heightMm: 2000 }] }, device), { ok: false, error: "draw.openingDoesNotFit" });
  assert.deepEqual(drawnRoomGeometry({ id: "r", name: "", points: rectangleDraw(4, 3).points, ceilingHeightMm: 2400, openings: [{ wallIndex: 9, type: "DOOR", widthMm: 900, heightMm: 2000 }] }, device), { ok: false, error: "draw.openingDoesNotFit" });
});

test("model options: dollhouse cap, single storey, furniture on its storey", () => {
  const base = room();
  const upper: PlanRoom = { ...base, id: "u", floorIndex: 1, walls: base.walls.map((w) => ({ ...w, id: `u${w.id}` })), openings: [] };
  const g = manualGeometry([base, upper], device);
  let layout = addFurniture(emptyLayout(), upper, "double_bed", "bed");
  layout = addFurniture(layout, base, "pendant", "lamp");
  const full = buildModel(g, { extras: furnitureBoxes(layout) });
  const bed = full.boxes.find((b) => b.id === "bed")!;
  assert.equal(bed.kind, "furniture");
  close(bed.position[1], 2.5 + 0.3 + 0.55 / 2); // upper storey base + half the bed height
  close(full.boxes.find((b) => b.id === "lamp")!.position[1], 1.9 + 0.15);
  const cut = buildModel(g, { wallCap: 1.1 });
  for (const b of cut.boxes.filter((x) => x.kind === "wall" && x.roomId === "r")) assert.ok(b.position[1] + b.size[1] / 2 <= 1.1 + 1e-9);
  const door = cut.boxes.find((b) => b.kind === "door")!;
  close(door.size[1], 1.1);
  const ground = buildModel(g, { floorIndices: [0], extras: furnitureBoxes(layout) });
  assert.deepEqual(ground.floors.map((f) => f.roomId), ["r"]);
  assert.equal(ground.boxes.some((b) => b.id === "bed"), false, "furniture of hidden storeys is left out");
});

test("scene: wall paint, floor finish and furniture colours; selected item highlighted", () => {
  const g = manualGeometry([room()], device);
  const layout = addFurniture(emptyLayout(), room(), "sofa", "s");
  const group = buildScene(buildModel(g, { extras: furnitureBoxes(recolorItem(layout, "s", "#112233")) }), { finishes: { r: { wall: "#a9bccb", floor: "#6f4e37" } }, selectedId: "s" });
  const mat = (name: string) => ((group.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial);
  assert.equal(mat("wall:r-w0#0").color.getHex(), 0xa9bccb);
  assert.equal(mat("furniture:s").color.getHex(), 0x112233);
  assert.ok(mat("furniture:s").emissiveIntensity > 0);
  const floor = group.children.find((c) => (c as THREE.Mesh).isMesh && !c.name) as THREE.Mesh;
  assert.equal((floor.material as THREE.MeshStandardMaterial).color.getHex(), 0x6f4e37);
  // walls share one material per colour
  assert.equal(mat("wall:r-w0#0"), mat("wall:r-w1#0"));
});

test("floor plan transform: screen ↔ plan round trip", () => {
  const plan = toFloorPlan([room()], { width: 400, height: 300, padding: 20 });
  const [sx, sy] = planToScreen(plan.transform, 4, 3);
  close(sx, plan.walls[1].x1);
  close(sy, plan.walls[1].y2);
  const back = screenToPlan(plan.transform, sx, sy);
  close(back[0], 4);
  close(back[1], 3);
});

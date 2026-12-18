import { wallLength } from "./math";
import type { PlanGeometry, PlanRoom, Vec2, Vec3 } from "./types";
import { formatMetres } from "./format";

/**
 * PlanGeometry → renderer-neutral mesh description (boxes, floor polygons, labels). The three.js adapter
 * (src/three/buildScene.ts) and a future web viewer turn these into meshes, so every client draws the same model.
 *
 * Walls are boxes centred on the wall line. Openings are cut out by splitting the wall along its length:
 * full-height pieces between openings, a piece below each opening (sill) and a piece above it (lintel).
 * A box is axis-aligned in its local frame (size = [along wall, height, thickness]) and rotated about y by rotationY:
 * rotating local +x by θ about +y gives (cos θ, 0, −sin θ), so θ = atan2(−dz, dx) aligns it with the wall (dx, dz).
 */
export type BoxKind = "wall" | "door" | "window" | "opening" | "object" | "furniture";

export interface BoxSpec {
  id: string;
  roomId: string;
  kind: BoxKind;
  /** Centre of the box. */
  position: Vec3;
  rotationY: number;
  size: Vec3;
  category?: string;
  /** Own colour (#rrggbb) for furniture; other kinds use the scene's material per kind. */
  color?: string;
}

/** Furniture (src/design/furniture.ts) or any other box placed on a room's floor: plan centre + elevation. */
export interface ExtraBox {
  id: string;
  roomId: string;
  position: Vec2;
  elevation: number;
  rotationY: number;
  size: Vec3;
  color: string;
  category: string;
}

export interface FloorSpec {
  roomId: string;
  y: number;
  polygon: Vec2[];
}

export interface LabelSpec {
  id: string;
  text: string;
  position: Vec3;
}

export interface ModelSpec {
  boxes: BoxSpec[];
  floors: FloorSpec[];
  labels: LabelSpec[];
  bounds: { min: Vec3; max: Vec3; center: Vec3; radius: number };
}

export interface BuildOptions {
  /** Vertical gap added between storeys (metres). */
  storeyGap?: number;
  locale?: string;
  /** Thickness factor of door/window panes relative to the wall. */
  paneFactor?: number;
  /** Dollhouse cutaway: walls (and openings) are drawn no higher than this many metres above their floor. */
  wallCap?: number | null;
  /** Only these storeys (floorIndex); all when omitted or empty. Stacking heights still use every storey. */
  floorIndices?: readonly number[] | null;
  /** Furniture boxes; those of rooms that are not drawn are left out. */
  extras?: readonly ExtraBox[];
}

const EPS = 0.001;

export const wallRotationY = (start: Vec2, end: Vec2): number => Math.atan2(-(end[1] - start[1]), end[0] - start[0]);

/** Pieces [a, b] × [y0, y1] (metres along the wall / above the floor) that remain after cutting the openings. */
export function wallPieces(length: number, height: number, openings: { offset: number; width: number; sillHeight: number; height: number }[]): { a: number; b: number; y0: number; y1: number }[] {
  const pieces: { a: number; b: number; y0: number; y1: number }[] = [];
  const sorted = [...openings].sort((p, q) => p.offset - q.offset);
  let cursor = 0;
  for (const o of sorted) {
    const a = Math.max(cursor, Math.max(0, o.offset));
    const b = Math.min(length, o.offset + o.width);
    if (a > cursor + EPS) pieces.push({ a: cursor, b: a, y0: 0, y1: height });
    if (b > a + EPS) {
      const sill = Math.max(0, o.sillHeight);
      const top = Math.min(height, sill + o.height);
      if (sill > EPS) pieces.push({ a, b, y0: 0, y1: sill });
      if (height - top > EPS) pieces.push({ a, b, y0: top, y1: height });
    }
    cursor = Math.max(cursor, b);
  }
  if (length - cursor > EPS) pieces.push({ a: cursor, b: length, y0: 0, y1: height });
  return pieces;
}

export function storeyHeights(geometry: PlanGeometry, gap: number): Map<number, number> {
  const tallest = new Map<number, number>();
  for (const r of geometry.rooms) tallest.set(r.floorIndex, Math.max(tallest.get(r.floorIndex) ?? 0, r.ceilingHeight));
  const indices = [...tallest.keys()].sort((a, b) => a - b);
  const base = new Map<number, number>();
  let y = 0;
  for (const i of indices) {
    base.set(i, y);
    y += (tallest.get(i) ?? 0) + gap;
  }
  return base;
}

function roomBoxes(room: PlanRoom, yBase: number, paneFactor: number, locale: string, cap: number, boxes: BoxSpec[], labels: LabelSpec[]) {
  for (const wall of room.walls) {
    const len = wallLength(wall);
    if (len <= 0) continue;
    const dir: Vec2 = [(wall.end[0] - wall.start[0]) / len, (wall.end[1] - wall.start[1]) / len];
    const rot = wallRotationY(wall.start, wall.end);
    const at = (t: number): Vec2 => [wall.start[0] + dir[0] * t, wall.start[1] + dir[1] * t];
    const openings = room.openings.filter((o) => o.wallId === wall.id);
    const top = Math.min(wall.height, cap);
    wallPieces(len, wall.height, openings).forEach((p, i) => {
      const y1 = Math.min(p.y1, top);
      if (y1 - p.y0 <= EPS) return;
      p = { ...p, y1 };
      const c = at((p.a + p.b) / 2);
      boxes.push({ id: `${wall.id}#${i}`, roomId: room.id, kind: "wall", position: [c[0], yBase + (p.y0 + p.y1) / 2, c[1]], rotationY: rot, size: [p.b - p.a, p.y1 - p.y0, wall.thickness] });
    });
    for (const o of openings) {
      const c = at(o.offset + o.width / 2);
      const kind = o.type === "DOOR" ? "door" : o.type === "WINDOW" ? "window" : "opening";
      if (kind === "opening") continue; // an opening is a hole, nothing to draw
      const oTop = Math.min(o.sillHeight + o.height, top);
      if (oTop - o.sillHeight <= EPS) continue; // cut away entirely
      const h = oTop - o.sillHeight;
      boxes.push({ id: o.id, roomId: room.id, kind, position: [c[0], yBase + o.sillHeight + h / 2, c[1]], rotationY: rot, size: [o.width, h, Math.max(0.01, wall.thickness * paneFactor)] });
    }
    const mid = at(len / 2);
    labels.push({ id: `${wall.id}:len`, text: formatMetres(len, locale), position: [mid[0], yBase + top + 0.15, mid[1]] });
  }
  for (const o of room.objects) {
    boxes.push({ id: o.id, roomId: room.id, kind: "object", category: o.category, position: [o.position[0], yBase + o.position[1], o.position[2]], rotationY: o.rotationY, size: o.size });
  }
}

export function buildModel(geometry: PlanGeometry, options: BuildOptions = {}): ModelSpec {
  const gap = options.storeyGap ?? 0.3;
  const locale = options.locale ?? "nb";
  const paneFactor = options.paneFactor ?? 0.4;
  const bases = storeyHeights(geometry, gap);
  const cap = options.wallCap && options.wallCap > 0 ? options.wallCap : Infinity;
  const only = options.floorIndices?.length ? new Set(options.floorIndices) : null;
  const boxes: BoxSpec[] = [];
  const floors: FloorSpec[] = [];
  const labels: LabelSpec[] = [];
  const drawn = new Map<string, number>();
  for (const room of geometry.rooms) {
    if (only && !only.has(room.floorIndex)) continue;
    const yBase = bases.get(room.floorIndex) ?? 0;
    drawn.set(room.id, yBase);
    floors.push({ roomId: room.id, y: yBase, polygon: room.floorPolygon.map((p) => [p[0], p[1]] as Vec2) });
    roomBoxes(room, yBase, paneFactor, locale, cap, boxes, labels);
  }
  for (const e of options.extras ?? []) {
    const yBase = drawn.get(e.roomId);
    if (yBase === undefined) continue;
    boxes.push({ id: e.id, roomId: e.roomId, kind: "furniture", category: e.category, color: e.color, position: [e.position[0], yBase + e.elevation + e.size[1] / 2, e.position[1]], rotationY: e.rotationY, size: [e.size[0], e.size[1], e.size[2]] });
  }
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const add = (x: number, y: number, z: number) => {
    min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y); min[2] = Math.min(min[2], z);
    max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y); max[2] = Math.max(max[2], z);
  };
  for (const f of floors) for (const p of f.polygon) add(p[0], f.y, p[1]);
  for (const b of boxes) add(b.position[0], b.position[1] + b.size[1] / 2, b.position[2]);
  if (!Number.isFinite(min[0])) { min.fill(0); max.fill(0); }
  const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const radius = Math.max(1, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
  return { boxes, floors, labels, bounds: { min, max, center, radius } };
}

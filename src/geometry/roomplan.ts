import { roundHalfAway, wallLength } from "./math";
import { outlineFromWalls, pointToSegment, projectAlong } from "./polygon";
import type { Confidence, OpeningType, PlanGeometry, PlanObject, PlanOpening, PlanRoom, PlanWall, Vec2, Vec3 } from "./types";

/**
 * Apple RoomPlan CapturedRoom → PlanGeometry v1 (source ROOMPLAN).
 *
 * Input: the JSON the native module modules/roomplan returns (`RoomPlanExport`: one entry per captured room, all in the
 * same ARSession world frame because the session is continued between rooms). The module writes a flat, explicit
 * shape; `normalizeRoomPlanRoom` also accepts Apple's own Codable encoding of CapturedRoom (category {"wall":{}},
 * confidence {"high":{}}, transform as 16 floats or 4 columns) so an archived capturedRoom.json can be re-converted.
 *
 * RoomPlan conventions (ARKit world frame): metres, right-handed, y up. A surface's transform is column-major; column 0
 * is the surface's local x axis (along the wall), column 3 the centre. dimensions = [width, height, depth]; walls have
 * depth 0. A door/window/opening's parent is the wall it sits in.
 *
 * Output: floor at y = 0 per storey, plan translated so the smallest x and z over ALL rooms are 0 (rooms stay aligned),
 * coordinates rounded to millimetres.
 */
export type RoomPlanCategory = "wall" | "door" | "window" | "opening" | "floor";
export type RoomPlanConfidence = "high" | "medium" | "low";

export interface RoomPlanSurface {
  id: string;
  category: RoomPlanCategory;
  dimensions: Vec3;
  /** 4×4, column-major, 16 numbers. */
  transform: number[];
  parentId: string | null;
  confidence: RoomPlanConfidence;
  isOpen?: boolean;
}

export interface RoomPlanObjectItem {
  id: string;
  category: string;
  dimensions: Vec3;
  transform: number[];
  confidence: RoomPlanConfidence;
}

export interface RoomPlanRoom {
  id: string;
  story: number;
  walls: RoomPlanSurface[];
  doors: RoomPlanSurface[];
  windows: RoomPlanSurface[];
  openings: RoomPlanSurface[];
  objects: RoomPlanObjectItem[];
}

export interface RoomPlanExport {
  rooms: RoomPlanRoom[];
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Single-key enum objects ({"high":{}}) or strings → lower-case key. */
function enumKey(value: unknown): string | null {
  if (typeof value === "string") return value.toLowerCase();
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length >= 1) return keys[0].toLowerCase();
  }
  return null;
}

/** 16 numbers (column-major) from a flat array or 4 columns of 4. */
export function flattenTransform(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 16 && value.every(isNum)) return value as number[];
  if (value.length === 4 && value.every((c) => Array.isArray(c) && c.length === 4 && c.every(isNum))) return (value as number[][]).flat();
  return null;
}

function vec3Of(value: unknown): Vec3 | null {
  if (Array.isArray(value) && value.length >= 3 && value.slice(0, 3).every(isNum)) return [value[0], value[1], value[2]];
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (isNum(v.x) && isNum(v.y) && isNum(v.z)) return [v.x, v.y, v.z];
  }
  return null;
}

function confidenceOf(value: unknown): RoomPlanConfidence {
  const k = enumKey(value);
  return k === "high" || k === "medium" ? k : "low";
}

function surfaceOf(raw: unknown, fallback: RoomPlanCategory): RoomPlanSurface | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const transform = flattenTransform(r.transform);
  const dimensions = vec3Of(r.dimensions);
  if (!transform || !dimensions) return null;
  const cat = enumKey(r.category);
  const category = (cat === "wall" || cat === "door" || cat === "window" || cat === "opening" || cat === "floor" ? cat : fallback) as RoomPlanCategory;
  const doorInfo = r.category && typeof r.category === "object" ? (r.category as Record<string, unknown>).door : undefined;
  return {
    id: String(r.id ?? r.identifier ?? ""),
    category,
    dimensions,
    transform,
    parentId: typeof r.parentId === "string" ? r.parentId : typeof r.parentIdentifier === "string" ? r.parentIdentifier : null,
    confidence: confidenceOf(r.confidence),
    isOpen: typeof r.isOpen === "boolean" ? r.isOpen : doorInfo && typeof doorInfo === "object" ? Boolean((doorInfo as Record<string, unknown>).isOpen) : undefined,
  };
}

/** Accepts the module's flat export or Apple's Codable CapturedRoom JSON. Invalid items are dropped. */
export function normalizeRoomPlanRoom(raw: unknown, index = 0): RoomPlanRoom {
  const r = (raw ?? {}) as Record<string, unknown>;
  const list = (key: string, cat: RoomPlanCategory) =>
    (Array.isArray(r[key]) ? (r[key] as unknown[]) : []).map((s) => surfaceOf(s, cat)).filter((s): s is RoomPlanSurface => s !== null);
  const objects = (Array.isArray(r.objects) ? (r.objects as unknown[]) : [])
    .map((o): RoomPlanObjectItem | null => {
      const x = (o ?? {}) as Record<string, unknown>;
      const transform = flattenTransform(x.transform);
      const dimensions = vec3Of(x.dimensions);
      if (!transform || !dimensions) return null;
      return { id: String(x.id ?? x.identifier ?? ""), category: enumKey(x.category) ?? "object", dimensions, transform, confidence: confidenceOf(x.confidence) };
    })
    .filter((o): o is RoomPlanObjectItem => o !== null);
  return {
    id: String(r.id ?? r.identifier ?? `room-${index}`),
    story: isNum(r.story) ? Math.trunc(r.story) : 0,
    walls: list("walls", "wall"),
    doors: list("doors", "door"),
    windows: list("windows", "window"),
    openings: list("openings", "opening"),
    objects,
  };
}

const mm = (v: number) => roundHalfAway(v, 3);
const centre = (t: number[]): Vec3 => [t[12], t[13], t[14]];
/** Unit x axis of the transform projected on the floor plane [x, z]. */
function planAxis(t: number[]): Vec2 {
  const len = Math.hypot(t[0], t[2]) || 1;
  return [t[0] / len, t[2] / len];
}

const CONFIDENCE_RANK: Record<RoomPlanConfidence, number> = { low: 0, medium: 1, high: 2 };
function roomConfidence(surfaces: RoomPlanSurface[]): Confidence {
  if (!surfaces.length) return "LOW";
  const min = Math.min(...surfaces.map((s) => CONFIDENCE_RANK[s.confidence]));
  return min === 2 ? "HIGH" : min === 1 ? "MEDIUM" : "LOW";
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return 0;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export interface RoomPlanConvertOptions {
  names?: string[];
  capturedAt?: string;
  device: PlanGeometry["device"];
  defaultCeilingHeight?: number;
}

const OPENING_TYPE: Record<string, OpeningType> = { door: "DOOR", window: "WINDOW", opening: "OPENING" };

export function roomPlanToGeometry(input: RoomPlanExport | { rooms: unknown[] }, options: RoomPlanConvertOptions): PlanGeometry {
  const rooms = (input.rooms ?? []).map((r, i) => normalizeRoomPlanRoom(r, i)).filter((r) => r.walls.length > 0);
  if (!rooms.length) throw new Error("roomplan_no_walls");

  // Storey floor level: lowest wall bottom over every room on that storey.
  const floorY = new Map<number, number>();
  for (const r of rooms) {
    const bottom = Math.min(...r.walls.map((w) => w.transform[13] - w.dimensions[1] / 2));
    floorY.set(r.story, Math.min(floorY.get(r.story) ?? Infinity, bottom));
  }
  // Common plan origin over all rooms (keeps rooms aligned with each other).
  let minX = Infinity;
  let minZ = Infinity;
  const rawWalls = new Map<RoomPlanRoom, { s: RoomPlanSurface; start: Vec2; end: Vec2 }[]>();
  for (const r of rooms) {
    const segs = r.walls.map((s) => {
      const c = centre(s.transform);
      const a = planAxis(s.transform);
      const half = s.dimensions[0] / 2;
      const start: Vec2 = [c[0] - a[0] * half, c[2] - a[1] * half];
      const end: Vec2 = [c[0] + a[0] * half, c[2] + a[1] * half];
      minX = Math.min(minX, start[0], end[0]);
      minZ = Math.min(minZ, start[1], end[1]);
      return { s, start, end };
    });
    rawWalls.set(r, segs);
  }
  const shift = (p: Vec2): Vec2 => [mm(p[0] - minX), mm(p[1] - minZ)];

  const planRooms: PlanRoom[] = rooms.map((r, ri) => {
    const fy = floorY.get(r.story) ?? 0;
    const walls: PlanWall[] = rawWalls.get(r)!.map(({ s, start, end }, wi) => ({
      id: s.id || `${r.id}-w${wi}`,
      start: shift(start),
      end: shift(end),
      height: mm(s.dimensions[1]),
      thickness: s.dimensions[2] > 0.01 ? mm(s.dimensions[2]) : 0.1,
    }));
    const byId = new Map(walls.map((w) => [w.id, w]));
    const openings: PlanOpening[] = [];
    for (const s of [...r.doors, ...r.windows, ...r.openings]) {
      const c = centre(s.transform);
      const p: Vec2 = [c[0] - minX, c[2] - minZ];
      let wall = s.parentId ? byId.get(s.parentId) : undefined;
      if (!wall) {
        let best = Infinity;
        for (const w of walls) {
          const d = pointToSegment(p, w.start, w.end).distance;
          if (d < best) { best = d; wall = w; }
        }
      }
      if (!wall) continue;
      const len = wallLength(wall);
      const width = Math.min(s.dimensions[0], len);
      const along = projectAlong(p, wall.start, wall.end);
      const offset = Math.min(Math.max(0, along - width / 2), len - width);
      const type = OPENING_TYPE[s.category] ?? "OPENING";
      const bottom = Math.max(0, c[1] - s.dimensions[1] / 2 - fy);
      const sill = type === "DOOR" ? 0 : bottom;
      const height = Math.min(type === "DOOR" ? s.dimensions[1] + bottom : s.dimensions[1], wall.height - sill);
      if (width <= 0 || height <= 0) continue;
      // Rounding to mm must keep the span inside the wall: floor the offset/width, never round them outward.
      const o = Math.floor(offset * 1000) / 1000;
      const w = Math.floor(Math.min(width, len - o) * 1000) / 1000;
      openings.push({ id: s.id || `${r.id}-o${openings.length}`, wallId: wall.id, type, offset: o, width: w, height: mm(height), sillHeight: mm(sill) });
    }
    const objects: PlanObject[] = r.objects.map((o, oi) => {
      const c = centre(o.transform);
      return {
        id: o.id || `${r.id}-x${oi}`,
        category: o.category,
        position: [mm(c[0] - minX), mm(c[1] - fy), mm(c[2] - minZ)],
        rotationY: roundHalfAway(Math.atan2(-o.transform[2], o.transform[0]), 4),
        size: [mm(o.dimensions[0]), mm(o.dimensions[1]), mm(o.dimensions[2])],
      };
    });
    const { polygon } = outlineFromWalls(walls);
    const heights = walls.map((w) => w.height).filter((h) => h > 0);
    return {
      id: r.id,
      name: options.names?.[ri] ?? `Rom ${ri + 1}`,
      floorIndex: r.story,
      ceilingHeight: mm(heights.length ? median(heights) : options.defaultCeilingHeight ?? 2.4),
      floorPolygon: polygon.map((p) => [mm(p[0]), mm(p[1])] as Vec2),
      walls,
      openings,
      objects,
      confidence: roomConfidence([...r.walls, ...r.doors, ...r.windows]),
    };
  });

  return { version: 1, units: "m", source: "ROOMPLAN", capturedAt: options.capturedAt ?? new Date().toISOString(), device: options.device, rooms: planRooms };
}

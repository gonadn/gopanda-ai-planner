import { ensureCounterClockwise, isSelfIntersecting, wallLength } from "./math";
import type { PlanGeometry, PlanRoom, Vec2, Vec3 } from "./types";

/** Sanity limits for residential rooms (metres). Values outside are rejected, never silently "fixed". */
export const LIMITS = { maxWall: 60, maxHeight: 10, minHeight: 1.2, maxRooms: 50, maxWalls: 200, maxObjects: 300 } as const;
/** Tolerance (metres) when checking that an opening fits inside its wall: 1 mm of float noise. */
export const FIT_TOLERANCE = 0.001;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const vec2 = (v: unknown): v is Vec2 => Array.isArray(v) && v.length === 2 && v.every(finite);
const vec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(finite);

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  /** Normalised copy (counter-clockwise polygon) when ok. */
  geometry: PlanGeometry | null;
}

/**
 * Validates untrusted PlanGeometry (from a native module, a file or the API) with the server's rules
 * (contract "Geometry definitions"): a clockwise polygon is reversed, a self-intersecting one is rejected, every
 * opening's span [offset, offset + width] must lie inside its wall.
 */
export function validatePlanGeometry(input: unknown): ValidationResult {
  const errors: string[] = [];
  const g = input as Partial<PlanGeometry> | null;
  if (!g || typeof g !== "object") return { ok: false, errors: ["not_an_object"], geometry: null };
  if (g.version !== 1) errors.push("version_must_be_1");
  if (g.units !== "m") errors.push("units_must_be_m");
  if (g.source !== "ROOMPLAN" && g.source !== "ARCORE_GUIDED" && g.source !== "MANUAL") errors.push("source_invalid");
  if (!Array.isArray(g.rooms) || g.rooms.length === 0) errors.push("rooms_missing");
  else if (g.rooms.length > LIMITS.maxRooms) errors.push("too_many_rooms");
  const rooms: PlanRoom[] = [];
  (Array.isArray(g.rooms) ? g.rooms : []).forEach((room, r) => {
    const p = `rooms[${r}]`;
    const before = errors.length;
    if (!room || typeof room !== "object") return void errors.push(`${p}.invalid`);
    if (typeof room.id !== "string" || !room.id) errors.push(`${p}.id_missing`);
    if (!finite(room.ceilingHeight) || room.ceilingHeight < LIMITS.minHeight || room.ceilingHeight > LIMITS.maxHeight)
      errors.push(`${p}.ceilingHeight_out_of_range`);
    if (!Array.isArray(room.floorPolygon) || room.floorPolygon.length < 3 || !room.floorPolygon.every(vec2))
      errors.push(`${p}.floorPolygon_invalid`);
    else if (isSelfIntersecting(room.floorPolygon)) errors.push(`${p}.floorPolygon_self_intersecting`);
    if (!Array.isArray(room.walls) || room.walls.length > LIMITS.maxWalls) errors.push(`${p}.walls_invalid`);
    const walls = Array.isArray(room.walls) ? room.walls : [];
    walls.forEach((w, i) => {
      const len = vec2(w?.start) && vec2(w?.end) ? wallLength(w) : NaN;
      if (typeof w?.id !== "string" || !w.id) errors.push(`${p}.walls[${i}].id_missing`);
      if (!finite(len) || len <= 0 || len > LIMITS.maxWall) errors.push(`${p}.walls[${i}].length_out_of_range`);
      if (!finite(w?.height) || w.height <= 0 || w.height > LIMITS.maxHeight) errors.push(`${p}.walls[${i}].height_out_of_range`);
      if (!finite(w?.thickness) || w.thickness < 0 || w.thickness > 1) errors.push(`${p}.walls[${i}].thickness_out_of_range`);
    });
    const byId = new Map(walls.map((w) => [w?.id, w]));
    const openings = Array.isArray(room.openings) ? room.openings : [];
    openings.forEach((o, i) => {
      const wall = byId.get(o?.wallId);
      if (!wall) return void errors.push(`${p}.openings[${i}].wall_unknown`);
      if (o.type !== "DOOR" && o.type !== "WINDOW" && o.type !== "OPENING") errors.push(`${p}.openings[${i}].type_invalid`);
      if (![o.offset, o.width, o.height, o.sillHeight].every(finite) || o.width <= 0 || o.height <= 0 || o.sillHeight < 0)
        return void errors.push(`${p}.openings[${i}].size_invalid`);
      const len = vec2(wall.start) && vec2(wall.end) ? wallLength(wall) : NaN;
      if (o.offset < -FIT_TOLERANCE || o.offset + o.width > len + FIT_TOLERANCE) errors.push(`${p}.openings[${i}].outside_wall`);
    });
    const objects = Array.isArray(room.objects) ? room.objects : [];
    if (objects.length > LIMITS.maxObjects) errors.push(`${p}.too_many_objects`);
    objects.forEach((o, i) => {
      if (!vec3(o?.position) || !vec3(o?.size) || !finite(o?.rotationY)) errors.push(`${p}.objects[${i}].invalid`);
    });
    if (errors.length > before) return;
    rooms.push({
      id: room.id,
      name: typeof room.name === "string" ? room.name : "",
      floorIndex: finite(room.floorIndex) ? Math.trunc(room.floorIndex) : 0,
      ceilingHeight: room.ceilingHeight,
      floorPolygon: ensureCounterClockwise(room.floorPolygon),
      walls: walls.map((w) => ({ id: w.id, start: [w.start[0], w.start[1]], end: [w.end[0], w.end[1]], height: w.height, thickness: w.thickness })),
      openings: openings.map((o) => ({ id: o.id, wallId: o.wallId, type: o.type, offset: o.offset, width: o.width, height: o.height, sillHeight: o.sillHeight })),
      objects: objects.map((o) => ({ id: o.id, category: String(o.category ?? "object"), position: [...o.position] as Vec3, rotationY: o.rotationY, size: [...o.size] as Vec3 })),
      confidence: room.confidence === "HIGH" || room.confidence === "MEDIUM" ? room.confidence : "LOW",
    });
  });
  if (errors.length) return { ok: false, errors, geometry: null };
  return {
    ok: true,
    errors,
    geometry: {
      version: 1,
      units: "m",
      source: g.source!,
      capturedAt: typeof g.capturedAt === "string" ? g.capturedAt : new Date(0).toISOString(),
      device: { model: String(g.device?.model ?? ""), os: String(g.device?.os ?? ""), appVersion: String(g.device?.appVersion ?? "") },
      rooms,
    },
  };
}

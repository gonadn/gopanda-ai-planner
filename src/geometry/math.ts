import type { PlanRoom, PlanWall, Vec2 } from "./types";

/**
 * Area formulas: docs/planner-api-contract.md, "Geometry definitions" (binding for backend and every client).
 *
 *  - floorAreaM2     = |shoelace area of floorPolygon|
 *  - grossWallAreaM2 = Σ (wall length × wall height)
 *  - openingsAreaM2  = Σ (opening width × opening height)
 *  - wallAreaM2      = gross − openings   (net wall area)
 *  - manual rooms (no geometry): floor = L × W; walls gross = 2 (L + W) × H; openings = Σ DOOR/WINDOW w × h
 *
 * Compute in full precision; round to 2 decimals only in the final result. Millimetre values are integers rounded
 * half away from zero.
 */

/** Round half away from zero to `decimals` (2.345 → 2.35, −2.345 → −2.35). Tolerates binary noise (1.005 → 1.01). */
export function roundHalfAway(value: number, decimals = 0): number {
  const f = 10 ** decimals;
  const scaled = Math.abs(value) * f;
  // Nudge by a relative epsilon so 1.005 * 100 = 100.49999999999999 rounds to 101 like the decimal it represents.
  const rounded = Math.round(scaled + scaled * Number.EPSILON * 4) / f;
  return value < 0 ? -rounded : rounded;
}

export const round2 = (value: number): number => roundHalfAway(value, 2);

/** Metres → integer millimetres, half away from zero. */
export function toMm(metres: number): number {
  return roundHalfAway(metres * 1000, 0);
}

export function signedArea(polygon: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x1, z1] = polygon[i];
    const [x2, z2] = polygon[(i + 1) % polygon.length];
    sum += x1 * z2 - x2 * z1;
  }
  return sum / 2;
}

export function isCounterClockwise(polygon: readonly Vec2[]): boolean {
  return signedArea(polygon) > 0;
}

/** Copy of the polygon in counter-clockwise order (positive signed shoelace area over [x, z]). */
export function ensureCounterClockwise(polygon: readonly Vec2[]): Vec2[] {
  const copy = polygon.map((p) => [p[0], p[1]] as Vec2);
  return isCounterClockwise(copy) ? copy : copy.reverse();
}

const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function onSegment(p: Vec2, q: Vec2, r: Vec2): boolean {
  return Math.min(p[0], r[0]) <= q[0] && q[0] <= Math.max(p[0], r[0]) && Math.min(p[1], r[1]) <= q[1] && q[1] <= Math.max(p[1], r[1]);
}

/** Do the closed segments p1-p2 and p3-p4 touch or cross? */
export function segmentsIntersect(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2, eps = 1e-12): boolean {
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) return true;
  if (Math.abs(d1) <= eps && onSegment(p3, p1, p4)) return true;
  if (Math.abs(d2) <= eps && onSegment(p3, p2, p4)) return true;
  if (Math.abs(d3) <= eps && onSegment(p1, p3, p2)) return true;
  if (Math.abs(d4) <= eps && onSegment(p1, p4, p2)) return true;
  return false;
}

/** True when two non-adjacent edges of the closed polygon touch or cross (the server rejects such a polygon). */
export function isSelfIntersecting(polygon: readonly Vec2[]): boolean {
  const n = polygon.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // adjacent edges share a vertex
      if (segmentsIntersect(polygon[i], polygon[(i + 1) % n], polygon[j], polygon[(j + 1) % n])) return true;
    }
  }
  return false;
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function wallLength(wall: Pick<PlanWall, "start" | "end">): number {
  return distance(wall.start, wall.end);
}

export function perimeter(polygon: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) sum += distance(polygon[i], polygon[(i + 1) % polygon.length]);
  return sum;
}

export interface RoomAreas {
  floorAreaM2: number;
  grossWallAreaM2: number;
  openingsAreaM2: number;
  wallAreaM2: number;
  perimeterM: number;
  ceilingHeightM: number;
}

/** Areas of a geometry room, full precision inside, rounded to 2 decimals in the result. */
export function roomAreas(room: PlanRoom): RoomAreas {
  const floor = Math.abs(signedArea(room.floorPolygon));
  const gross = room.walls.reduce((sum, w) => sum + wallLength(w) * w.height, 0);
  const openings = room.openings.reduce((sum, o) => sum + o.width * o.height, 0);
  return {
    floorAreaM2: round2(floor),
    grossWallAreaM2: round2(gross),
    openingsAreaM2: round2(openings),
    wallAreaM2: round2(gross - openings),
    perimeterM: round2(perimeter(room.floorPolygon)),
    ceilingHeightM: round2(room.ceilingHeight),
  };
}

/** Measurements as the API returns them (integer millimetres). */
export interface MeasurementLike {
  kind: string;
  valueMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  createdAt?: string;
}

export interface MeasuredAreas {
  floorAreaM2: number | null;
  wallAreaM2: number | null;
  openingsAreaM2: number | null;
}

/**
 * Areas of a manual room without geometry. The newest LENGTH, WIDTH and HEIGHT are used; every DOOR and WINDOW with
 * width and height counts as an opening. floor = L × W; walls net = 2 (L + W) × H − Σ w × h.
 * Missing L or W → no floor area; missing L, W or H → no wall area; no openings → openings area 0.
 * Integer mm / mm² arithmetic is exact; converted to m² once, then rounded.
 */
export function areasFromMeasurements(measurements: readonly MeasurementLike[]): MeasuredAreas {
  const newest = (kind: string): number | null => {
    const list = measurements
      .filter((m) => m.kind === kind && typeof m.valueMm === "number" && m.valueMm > 0)
      .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
    return list.length ? (list[list.length - 1].valueMm as number) : null;
  };
  const L = newest("LENGTH");
  const W = newest("WIDTH");
  const H = newest("HEIGHT");
  const openingsMm2 = measurements
    .filter((m) => (m.kind === "DOOR" || m.kind === "WINDOW") && (m.widthMm ?? 0) > 0 && (m.heightMm ?? 0) > 0)
    .reduce((sum, m) => sum + (m.widthMm as number) * (m.heightMm as number), 0);
  const floor = L !== null && W !== null ? L * W : null;
  const walls = L !== null && W !== null && H !== null ? 2 * (L + W) * H - openingsMm2 : null;
  return {
    floorAreaM2: floor === null ? null : round2(floor / 1e6),
    wallAreaM2: walls === null ? null : round2(walls / 1e6),
    openingsAreaM2: round2(openingsMm2 / 1e6),
  };
}

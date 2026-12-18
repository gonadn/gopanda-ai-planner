import { DEFAULT_WALL_THICKNESS } from "../geometry/manual";
import { ensureCounterClockwise, isSelfIntersecting, roomAreas, roundHalfAway } from "../geometry/math";
import type { PlanGeometry, PlanOpening, PlanRoom, PlanWall, Vec2 } from "../geometry/types";
import { validatePlanGeometry } from "../geometry/validate";

/**
 * Draw a room by hand: tap the corners on a grid (any shape: L, T, angled walls), then add doors and windows on a
 * chosen wall. The result is PlanGeometry v1 with source MANUAL, sent through the normal capture upload
 * (submitCapture), so the server derives the same UNCONFIRMED measurements as for a scan.
 */
export interface DrawState {
  points: Vec2[];
  closed: boolean;
}

export const emptyDraw = (): DrawState => ({ points: [], closed: false });

export const DEFAULT_GRID = 0.1;
/** Degrees within which a new wall snaps to horizontal / vertical. */
export const AXIS_SNAP_DEG = 7;
/** Metres: a tap this close to the first corner closes the room. */
export const CLOSE_TOLERANCE = 0.25;

export const snapToGrid = (p: Vec2, grid = DEFAULT_GRID): Vec2 => [roundHalfAway(p[0] / grid) * grid, roundHalfAway(p[1] / grid) * grid].map((v) => Math.round(v * 1000) / 1000) as Vec2;

/** Snaps p so the wall from `prev` is exactly axis-aligned when it is nearly so. */
export function snapToAxis(prev: Vec2, p: Vec2, deg = AXIS_SNAP_DEG): Vec2 {
  const dx = p[0] - prev[0];
  const dz = p[1] - prev[1];
  if (Math.hypot(dx, dz) < 1e-9) return p;
  const angle = Math.abs((Math.atan2(dz, dx) * 180) / Math.PI);
  if (angle <= deg || angle >= 180 - deg) return [p[0], prev[1]];
  if (Math.abs(angle - 90) <= deg) return [prev[0], p[1]];
  return p;
}

/** Adds a corner (grid + axis snapped); a tap near the first corner with ≥ 3 corners closes the room instead. */
export function addCorner(state: DrawState, raw: Vec2, options: { grid?: number; closeTolerance?: number } = {}): DrawState {
  if (state.closed) return state;
  const grid = options.grid ?? DEFAULT_GRID;
  const tol = options.closeTolerance ?? CLOSE_TOLERANCE;
  if (state.points.length >= 3) {
    const first = state.points[0];
    if (Math.hypot(raw[0] - first[0], raw[1] - first[1]) <= tol) return closeShape(state);
  }
  const prev = state.points[state.points.length - 1];
  let p = snapToGrid(raw, grid);
  if (prev) p = snapToAxis(prev, p);
  if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < grid / 2) return state; // same corner twice
  return { points: [...state.points, p], closed: false };
}

export function closeShape(state: DrawState): DrawState {
  if (state.points.length < 3 || isSelfIntersecting(state.points)) return state;
  return { ...state, closed: true };
}

export function undoCorner(state: DrawState): DrawState {
  if (state.closed) return { ...state, closed: false };
  return { points: state.points.slice(0, -1), closed: false };
}

export function moveCorner(state: DrawState, index: number, raw: Vec2, grid = DEFAULT_GRID): DrawState {
  if (index < 0 || index >= state.points.length) return state;
  const points = state.points.map((p, i) => (i === index ? snapToGrid(raw, grid) : p));
  return { ...state, points };
}

/** Starts from a W × L rectangle (metres) so most rooms need only a drag of one corner. */
export const rectangleDraw = (width: number, length: number): DrawState => ({ points: [[0, 0], [width, 0], [width, length], [0, length]], closed: true });

export function segmentLengths(points: readonly Vec2[], closed: boolean): number[] {
  const n = points.length;
  const out: number[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    out.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return out;
}

export interface DrawnOpening {
  /** Index of the wall: from corner i to corner i + 1, in the order the customer drew them. */
  wallIndex: number;
  type: "DOOR" | "WINDOW";
  widthMm: number;
  heightMm: number;
  sillMm?: number;
  /** Distance from the wall's start to the near edge; centred when omitted. */
  offsetMm?: number;
}

export interface DrawnRoomInput {
  id: string;
  name: string;
  floorIndex?: number;
  points: Vec2[];
  ceilingHeightMm: number;
  openings?: DrawnOpening[];
}

export type DrawError = "draw.tooFewCorners" | "draw.selfIntersecting" | "draw.heightInvalid" | "draw.openingDoesNotFit" | "draw.invalid";

/**
 * Corners + openings → PlanGeometry (MANUAL), validated with the server's rules. Walls keep the drawing order
 * (wall i = corner i → corner i + 1) so opening wall indices stay meaningful; the floor polygon is normalised to
 * counter-clockwise as the contract requires.
 */
export function drawnRoomGeometry(input: DrawnRoomInput, device: PlanGeometry["device"], capturedAt = new Date().toISOString()): { ok: true; geometry: PlanGeometry; room: PlanRoom } | { ok: false; error: DrawError } {
  const pts = input.points;
  if (pts.length < 3) return { ok: false, error: "draw.tooFewCorners" };
  if (isSelfIntersecting(pts)) return { ok: false, error: "draw.selfIntersecting" };
  const H = input.ceilingHeightMm / 1000;
  if (!(H >= 1.2 && H <= 10)) return { ok: false, error: "draw.heightInvalid" };
  const walls: PlanWall[] = pts.map((start, i) => ({ id: `${input.id}-w${i}`, start: [start[0], start[1]], end: [pts[(i + 1) % pts.length][0], pts[(i + 1) % pts.length][1]], height: H, thickness: DEFAULT_WALL_THICKNESS }));
  const lengths = segmentLengths(pts, true);
  const openings: PlanOpening[] = [];
  for (const [n, o] of (input.openings ?? []).entries()) {
    const len = lengths[o.wallIndex];
    const width = o.widthMm / 1000;
    const sill = o.type === "DOOR" ? 0 : (o.sillMm ?? 900) / 1000;
    const height = o.heightMm / 1000;
    if (len === undefined || !(width > 0) || !(height > 0) || width > len + 1e-9 || sill + height > H + 1e-9) return { ok: false, error: "draw.openingDoesNotFit" };
    const offset = o.offsetMm !== undefined ? o.offsetMm / 1000 : (len - width) / 2;
    if (offset < -1e-9 || offset + width > len + 1e-9) return { ok: false, error: "draw.openingDoesNotFit" };
    openings.push({ id: `${input.id}-o${n}`, wallId: walls[o.wallIndex].id, type: o.type, offset, width, height, sillHeight: sill });
  }
  const room: PlanRoom = {
    id: input.id, name: input.name, floorIndex: input.floorIndex ?? 0, ceilingHeight: H,
    floorPolygon: ensureCounterClockwise(pts), walls: walls.filter((_, i) => lengths[i] > 1e-6), openings, objects: [], confidence: "MEDIUM",
  };
  const geometry: PlanGeometry = { version: 1, units: "m", source: "MANUAL", capturedAt, device, rooms: [room] };
  const checked = validatePlanGeometry(geometry);
  if (!checked.ok || !checked.geometry) return { ok: false, error: "draw.invalid" };
  return { ok: true, geometry: checked.geometry, room: checked.geometry.rooms[0] };
}

/** Live floor area (m²) of the shape being drawn (0 until it has 3 corners). */
export function drawnArea(points: readonly Vec2[]): number {
  if (points.length < 3) return 0;
  return roomAreas({ id: "", name: "", floorIndex: 0, ceilingHeight: 2.4, floorPolygon: [...points], walls: [], openings: [], objects: [], confidence: "LOW" }).floorAreaM2;
}

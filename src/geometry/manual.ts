import { roundHalfAway } from "./math";
import type { PlanGeometry, PlanOpening, PlanRoom, PlanWall, Vec2 } from "./types";

/**
 * Manual measurements → PlanGeometry (source MANUAL). A typed room is a rectangle L × W × H:
 *   floorPolygon (0,0) (L,0) (L,W) (0,W)   (counter-clockwise, positive shoelace over [x,z])
 *   wall 0: (0,0)→(L,0)  wall 1: (L,0)→(L,W)  wall 2: (L,W)→(0,W)  wall 3: (0,W)→(0,0)
 * Doors are placed from wall 0, windows from wall 2, left to right with margins, purely for the 3D picture: the
 * customer typed sizes, not positions. Areas stay exactly those of the contract's manual formula.
 */
export interface ManualOpeningInput {
  widthMm: number;
  heightMm: number;
  /** Windows: height of the bottom edge above the floor. Default 900 mm. */
  sillMm?: number;
}

export interface ManualRoomInput {
  id: string;
  name: string;
  floorIndex?: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  doors?: ManualOpeningInput[];
  windows?: ManualOpeningInput[];
}

export const DEFAULT_WALL_THICKNESS = 0.1;
export const DEFAULT_WINDOW_SILL_MM = 900;
const MARGIN = 0.2;

const m = (mm: number) => roundHalfAway(mm, 0) / 1000;

export function rectangleWalls(roomId: string, L: number, W: number, H: number): { polygon: Vec2[]; walls: PlanWall[] } {
  const polygon: Vec2[] = [[0, 0], [L, 0], [L, W], [0, W]];
  const walls = polygon.map((start, i) => ({
    id: `${roomId}-w${i}`,
    start: [start[0], start[1]] as Vec2,
    end: [polygon[(i + 1) % 4][0], polygon[(i + 1) % 4][1]] as Vec2,
    height: H,
    thickness: DEFAULT_WALL_THICKNESS,
  }));
  return { polygon, walls };
}

export interface ManualRoomResult {
  room: PlanRoom;
  /** Openings that did not fit on any wall (shown in the list, left out of the 3D picture). */
  unplaced: { type: "DOOR" | "WINDOW"; widthMm: number; heightMm: number }[];
}

export function buildManualRoom(input: ManualRoomInput): ManualRoomResult {
  const L = m(input.lengthMm);
  const W = m(input.widthMm);
  const H = m(input.heightMm);
  if (!(L > 0 && W > 0 && H > 0)) throw new Error("manual_room_dimensions_required");
  const { polygon, walls } = rectangleWalls(input.id, L, W, H);
  const lengths = [L, W, L, W];
  const cursor = [MARGIN, MARGIN, MARGIN, MARGIN];
  const openings: PlanOpening[] = [];
  const unplaced: ManualRoomResult["unplaced"] = [];
  const place = (type: "DOOR" | "WINDOW", o: ManualOpeningInput, order: number[]) => {
    const width = m(o.widthMm);
    const sill = type === "DOOR" ? 0 : m(o.sillMm ?? DEFAULT_WINDOW_SILL_MM);
    const height = Math.min(m(o.heightMm), H - sill);
    if (!(width > 0 && height > 0)) return void unplaced.push({ type, widthMm: o.widthMm, heightMm: o.heightMm });
    for (const wi of order) {
      if (cursor[wi] + width + MARGIN <= lengths[wi] + 1e-9) {
        openings.push({ id: `${input.id}-o${openings.length}`, wallId: walls[wi].id, type, offset: cursor[wi], width, height, sillHeight: sill });
        cursor[wi] += width + MARGIN;
        return;
      }
    }
    unplaced.push({ type, widthMm: o.widthMm, heightMm: o.heightMm });
  };
  (input.doors ?? []).forEach((d) => place("DOOR", d, [0, 1, 3, 2]));
  (input.windows ?? []).forEach((w) => place("WINDOW", w, [2, 1, 3, 0]));
  return {
    room: {
      id: input.id,
      name: input.name,
      floorIndex: input.floorIndex ?? 0,
      ceilingHeight: H,
      floorPolygon: polygon,
      walls,
      openings,
      objects: [],
      confidence: "MEDIUM",
    },
    unplaced,
  };
}

export function manualGeometry(rooms: PlanRoom[], device: PlanGeometry["device"], capturedAt = new Date().toISOString()): PlanGeometry {
  return { version: 1, units: "m", source: "MANUAL", capturedAt, device, rooms };
}

/** API measurement shape (subset) used to draw a room that has no captured geometry. */
export interface ApiMeasurementLike {
  kind: string;
  valueMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  createdAt?: string;
}

/** A room from its typed measurements (newest L/W/H, every door/window), or null when L, W or H is missing. */
export function roomFromMeasurements(id: string, name: string, measurements: readonly ApiMeasurementLike[], floorIndex = 0): ManualRoomResult | null {
  const newest = (kind: string) => {
    const list = measurements
      .filter((x) => x.kind === kind && (x.valueMm ?? 0) > 0)
      .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
    return list.length ? (list[list.length - 1].valueMm as number) : null;
  };
  const L = newest("LENGTH");
  const W = newest("WIDTH");
  const H = newest("HEIGHT");
  if (L === null || W === null || H === null) return null;
  const openings = (kind: string) =>
    measurements
      .filter((x) => x.kind === kind && (x.widthMm ?? 0) > 0 && (x.heightMm ?? 0) > 0)
      .map((x) => ({ widthMm: x.widthMm as number, heightMm: x.heightMm as number }));
  return buildManualRoom({ id, name, floorIndex, lengthMm: L, widthMm: W, heightMm: H, doors: openings("DOOR"), windows: openings("WINDOW") });
}

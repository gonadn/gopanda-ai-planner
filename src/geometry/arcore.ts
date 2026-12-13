import { ensureCounterClockwise, isSelfIntersecting, roundHalfAway, wallLength } from "./math";
import { pointToSegment, projectAlong } from "./polygon";
import type { PlanGeometry, PlanOpening, PlanRoom, PlanWall, Vec2, Vec3 } from "./types";

/**
 * ARCore guided capture (modules/arcore-room) → PlanGeometry v1 (source ARCORE_GUIDED).
 *
 * The Kotlin module records raw world points (ARCore world frame: metres, right-handed, y up, like PlanGeometry):
 *  - corners: each wall-floor corner in walking order (the reticle ray hits the detected floor plane y = floorY,
 *    snapped to a Depth API point within 15 cm when depth is supported),
 *  - ceilingHeight: measured (depth / wall hit at the ceiling corner) or typed by the customer,
 *  - openings: two points at the bottom corners of each door/window plus the typed height (and sill for windows).
 * This pure function builds walls between consecutive corners and places each opening on the nearest wall.
 */
export interface GuidedOpening {
  type: "DOOR" | "WINDOW" | "OPENING";
  a: Vec3;
  b: Vec3;
  height: number;
  sillHeight?: number;
}

export interface GuidedCapture {
  roomName?: string;
  floorY: number;
  corners: Vec3[];
  ceilingHeight: number;
  ceilingMeasured: boolean;
  openings: GuidedOpening[];
  depthUsed: boolean;
}

const mm = (v: number) => roundHalfAway(v, 3);

export function guidedRoom(capture: GuidedCapture, id: string, name: string, floorIndex = 0): PlanRoom {
  if (!Array.isArray(capture.corners) || capture.corners.length < 3) throw new Error("arcore_needs_three_corners");
  if (!(capture.ceilingHeight > 0)) throw new Error("arcore_ceiling_height_required");
  const minX = Math.min(...capture.corners.map((c) => c[0]));
  const minZ = Math.min(...capture.corners.map((c) => c[2]));
  const raw: Vec2[] = capture.corners.map((c) => [mm(c[0] - minX), mm(c[2] - minZ)]);
  if (isSelfIntersecting(raw)) throw new Error("arcore_outline_self_intersecting");
  const polygon = ensureCounterClockwise(raw);
  const H = mm(capture.ceilingHeight);
  const walls: PlanWall[] = polygon.map((start, i) => ({
    id: `${id}-w${i}`,
    start: [start[0], start[1]],
    end: [polygon[(i + 1) % polygon.length][0], polygon[(i + 1) % polygon.length][1]],
    height: H,
    thickness: 0.1,
  }));
  const openings: PlanOpening[] = [];
  for (const o of capture.openings ?? []) {
    const a: Vec2 = [o.a[0] - minX, o.a[2] - minZ];
    const b: Vec2 = [o.b[0] - minX, o.b[2] - minZ];
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let wall: PlanWall | undefined;
    let best = Infinity;
    for (const w of walls) {
      const d = pointToSegment(mid, w.start, w.end).distance;
      if (d < best) { best = d; wall = w; }
    }
    if (!wall) continue;
    const len = wallLength(wall);
    const t1 = projectAlong(a, wall.start, wall.end);
    const t2 = projectAlong(b, wall.start, wall.end);
    const lo = Math.max(0, Math.min(t1, t2));
    const hi = Math.min(len, Math.max(t1, t2));
    const width = Math.floor((hi - lo) * 1000) / 1000;
    const offset = Math.floor(lo * 1000) / 1000;
    if (width <= 0) continue;
    const sill = o.type === "DOOR" ? 0 : Math.max(0, o.sillHeight ?? Math.min(o.a[1], o.b[1]) - capture.floorY);
    const height = Math.min(o.height, H - sill);
    if (height <= 0) continue;
    openings.push({ id: `${id}-o${openings.length}`, wallId: wall.id, type: o.type, offset, width, height: mm(height), sillHeight: mm(sill) });
  }
  return {
    id,
    name,
    floorIndex,
    ceilingHeight: H,
    floorPolygon: polygon,
    walls,
    openings,
    objects: [],
    // Depth-snapped corners are better than plane-only taps, but neither is verified: never HIGH.
    confidence: capture.depthUsed ? "MEDIUM" : "LOW",
  };
}

export function guidedGeometry(capture: GuidedCapture, id: string, device: PlanGeometry["device"], capturedAt = new Date().toISOString()): PlanGeometry {
  return {
    version: 1,
    units: "m",
    source: "ARCORE_GUIDED",
    capturedAt,
    device,
    rooms: [guidedRoom(capture, id, capture.roomName || "Rom 1")],
  };
}

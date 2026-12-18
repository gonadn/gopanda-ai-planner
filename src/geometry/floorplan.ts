import { formatMetres, formatSquareMetres } from "./format";
import { roomAreas, wallLength } from "./math";
import type { OpeningType, PlanRoom } from "./types";

/**
 * 2D floor plan (top view) in screen units for react-native-svg (or any SVG). Plan x → screen x, plan z → screen y.
 * Wall-length labels sit outside each wall: the polygon is counter-clockwise over [x, z], so the interior is on the
 * left of each wall direction (dx, dz) and the outward normal is (dz, −dx).
 */
export interface PlanViewport {
  width: number;
  height: number;
  padding?: number;
  locale?: string;
}

export interface PlanWallLine {
  id: string;
  x1: number; y1: number; x2: number; y2: number;
  label: string;
  labelX: number; labelY: number;
  /** Text rotation in degrees, kept within [−90, 90] so text is never upside down. */
  labelAngle: number;
  thickness: number;
}

export interface PlanOpeningLine {
  id: string;
  type: OpeningType;
  x1: number; y1: number; x2: number; y2: number;
}

/** Plan [x, z] ↔ screen: sx = offX + (x − minX) · scale, sy = offY + (z − minZ) · scale. */
export interface PlanTransform {
  scale: number;
  offX: number;
  offY: number;
  minX: number;
  minZ: number;
}

export const planToScreen = (t: PlanTransform, x: number, z: number): [number, number] => [t.offX + (x - t.minX) * t.scale, t.offY + (z - t.minZ) * t.scale];
export const screenToPlan = (t: PlanTransform, sx: number, sy: number): [number, number] => [t.minX + (sx - t.offX) / t.scale, t.minZ + (sy - t.offY) / t.scale];

export interface FloorPlan {
  scale: number;
  transform: PlanTransform;
  rooms: { id: string; path: string; label: string; labelX: number; labelY: number }[];
  walls: PlanWallLine[];
  openings: PlanOpeningLine[];
}

export function toFloorPlan(rooms: readonly PlanRoom[], viewport: PlanViewport): FloorPlan {
  const pad = viewport.padding ?? 32;
  const locale = viewport.locale ?? "nb";
  const pts = rooms.flatMap((r) => [...r.floorPolygon, ...r.walls.flatMap((w) => [w.start, w.end])]);
  if (!pts.length) return { scale: 1, transform: { scale: 1, offX: pad, offY: pad, minX: 0, minZ: 0 }, rooms: [], walls: [], openings: [] };
  const minX = Math.min(...pts.map((p) => p[0]));
  const maxX = Math.max(...pts.map((p) => p[0]));
  const minZ = Math.min(...pts.map((p) => p[1]));
  const maxZ = Math.max(...pts.map((p) => p[1]));
  const spanX = Math.max(maxX - minX, 0.1);
  const spanZ = Math.max(maxZ - minZ, 0.1);
  const scale = Math.min((viewport.width - 2 * pad) / spanX, (viewport.height - 2 * pad) / spanZ);
  const offX = pad + ((viewport.width - 2 * pad) - spanX * scale) / 2;
  const offY = pad + ((viewport.height - 2 * pad) - spanZ * scale) / 2;
  const sx = (x: number) => offX + (x - minX) * scale;
  const sy = (z: number) => offY + (z - minZ) * scale;

  const out: FloorPlan = { scale, transform: { scale, offX, offY, minX, minZ }, rooms: [], walls: [], openings: [] };
  for (const room of rooms) {
    const path = room.floorPolygon.map((p, i) => `${i ? "L" : "M"}${sx(p[0]).toFixed(1)} ${sy(p[1]).toFixed(1)}`).join(" ") + " Z";
    const cx = room.floorPolygon.reduce((s, p) => s + p[0], 0) / room.floorPolygon.length;
    const cz = room.floorPolygon.reduce((s, p) => s + p[1], 0) / room.floorPolygon.length;
    out.rooms.push({ id: room.id, path, label: `${room.name} · ${formatSquareMetres(roomAreas(room).floorAreaM2, locale)}`, labelX: sx(cx), labelY: sy(cz) });
    for (const w of room.walls) {
      const len = wallLength(w);
      if (len <= 0) continue;
      const dx = (w.end[0] - w.start[0]) / len;
      const dz = (w.end[1] - w.start[1]) / len;
      const mx = (w.start[0] + w.end[0]) / 2;
      const mz = (w.start[1] + w.end[1]) / 2;
      let angle = (Math.atan2(dz, dx) * 180) / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      out.walls.push({
        id: w.id,
        x1: sx(w.start[0]), y1: sy(w.start[1]), x2: sx(w.end[0]), y2: sy(w.end[1]),
        label: formatMetres(len, locale),
        labelX: sx(mx) + dz * 14,
        labelY: sy(mz) - dx * 14,
        labelAngle: angle,
        thickness: Math.max(2, w.thickness * scale),
      });
      for (const o of room.openings.filter((x) => x.wallId === w.id)) {
        const a = [w.start[0] + dx * o.offset, w.start[1] + dz * o.offset];
        const b = [w.start[0] + dx * (o.offset + o.width), w.start[1] + dz * (o.offset + o.width)];
        out.openings.push({ id: o.id, type: o.type, x1: sx(a[0]), y1: sy(a[1]), x2: sx(b[0]), y2: sy(b[1]) });
      }
    }
  }
  return out;
}

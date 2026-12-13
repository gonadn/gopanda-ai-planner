import { toMm, wallLength } from "./math";
import type { CaptureMethod, MeasurementKind, PlanRoom } from "./types";

/**
 * Derived measurements from geometry, as the server creates them after a capture (source = capture method, status
 * UNCONFIRMED). The app shows them as a preview before upload; the server's copy is authoritative.
 */
export interface DerivedMeasurement {
  kind: MeasurementKind;
  valueMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  label: string;
  source: CaptureMethod;
  uncertaintyMm: number;
  /** Must be checked on site before ordering or pricing ("må kontrollmåles"). */
  critical: boolean;
}

/**
 * Planning ESTIMATES of each method's typical error, not measured accuracy. Replace them with the results of our own
 * field tests against a laser meter (README, "Field-testing accuracy").
 */
export const UNCERTAINTY_MM: Record<CaptureMethod | "LASER", number> = {
  LASER: 2,
  MANUAL: 10,
  ROOMPLAN: 30,
  ARCORE_GUIDED: 60,
};

/** Kinds that drive product orders or prices: door and window sizes, ceiling height. */
export const CRITICAL_KINDS: ReadonlySet<string> = new Set(["DOOR", "WINDOW", "HEIGHT"]);

/** Is a measurement critical and not yet verified by a professional? Then the UI shows "må kontrollmåles". */
export function mustBeCheckedOnSite(kind: string, source: string, status: string): boolean {
  if (status === "PRO_VERIFIED") return false;
  if (source === "LASER" && status === "CUSTOMER_CONFIRMED") return false;
  return CRITICAL_KINDS.has(kind) || source === "ROOMPLAN" || source === "ARCORE_GUIDED" || source === "AI_SUGGESTED";
}

/** Is the room (close to) a rectangle: 4 walls, opposite walls equal within tolerance (metres)? */
export function rectangleSides(room: PlanRoom, tolerance = 0.1): { length: number; width: number } | null {
  if (room.walls.length !== 4) return null;
  const l = room.walls.map(wallLength);
  if (Math.abs(l[0] - l[2]) > tolerance || Math.abs(l[1] - l[3]) > tolerance) return null;
  const a = (l[0] + l[2]) / 2;
  const b = (l[1] + l[3]) / 2;
  return { length: Math.max(a, b), width: Math.min(a, b) };
}

export function deriveMeasurements(room: PlanRoom, source: CaptureMethod): DerivedMeasurement[] {
  const u = UNCERTAINTY_MM[source];
  const scanned = source !== "MANUAL";
  const make = (kind: MeasurementKind, label: string, valueMm: number | null, widthMm: number | null = null, heightMm: number | null = null): DerivedMeasurement => ({
    kind, valueMm, widthMm, heightMm, label, source, uncertaintyMm: u, critical: scanned || CRITICAL_KINDS.has(kind),
  });
  const out: DerivedMeasurement[] = [];
  const rect = rectangleSides(room);
  if (rect) {
    out.push(make("LENGTH", "Lengde", toMm(rect.length)));
    out.push(make("WIDTH", "Bredde", toMm(rect.width)));
  } else {
    room.walls.forEach((w, i) => out.push(make("LENGTH", `Vegg ${i + 1}`, toMm(wallLength(w)))));
  }
  out.push(make("HEIGHT", "Takhøyde", toMm(room.ceilingHeight)));
  let doors = 0;
  let windows = 0;
  for (const o of room.openings) {
    if (o.type === "DOOR") out.push(make("DOOR", `Dør ${++doors}`, null, toMm(o.width), toMm(o.height)));
    else if (o.type === "WINDOW") out.push(make("WINDOW", `Vindu ${++windows}`, null, toMm(o.width), toMm(o.height)));
  }
  return out;
}

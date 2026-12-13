import type { GuidedCapture } from "../geometry/arcore";

/** Parses the ARCore activity's JSON result; throws arcore_result_invalid on anything unexpected. */
export function parseGuidedCapture(json: string): GuidedCapture {
  let value: Partial<GuidedCapture>;
  try {
    value = JSON.parse(json) as Partial<GuidedCapture>;
  } catch {
    throw new Error("arcore_result_invalid");
  }
  const point = (p: unknown) => Array.isArray(p) && p.length === 3 && p.every((n) => typeof n === "number" && Number.isFinite(n));
  if (!value || !Array.isArray(value.corners) || !value.corners.every(point) || typeof value.floorY !== "number" || typeof value.ceilingHeight !== "number") {
    throw new Error("arcore_result_invalid");
  }
  const openings = (Array.isArray(value.openings) ? value.openings : []).filter(
    (o) => o && (o.type === "DOOR" || o.type === "WINDOW" || o.type === "OPENING") && point(o.a) && point(o.b) && typeof o.height === "number",
  );
  return {
    roomName: typeof value.roomName === "string" ? value.roomName : "",
    floorY: value.floorY,
    corners: value.corners,
    ceilingHeight: value.ceilingHeight,
    ceilingMeasured: Boolean(value.ceilingMeasured),
    openings,
    depthUsed: Boolean(value.depthUsed),
  };
}

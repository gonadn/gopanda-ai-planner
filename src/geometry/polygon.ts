import { distance, ensureCounterClockwise, isSelfIntersecting } from "./math";
import type { Vec2 } from "./types";

/** Convex hull (Andrew's monotone chain), counter-clockwise. Fallback outline when walls do not chain. */
export function convexHull(points: readonly Vec2[]): Vec2[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]] as Vec2);
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1)).map((p) => [p[0], p[1]] as Vec2);
}

/**
 * Floor outline from wall segments: walk from wall to wall through the nearest free endpoint (within `joinTolerance`
 * metres); each corner is the midpoint of the two joined endpoints. Falls back to the convex hull when the walls do not
 * form one closed loop or the loop crosses itself. Result is counter-clockwise.
 */
export function outlineFromWalls(segments: readonly { start: Vec2; end: Vec2 }[], joinTolerance = 0.35): { polygon: Vec2[]; closed: boolean } {
  const all = segments.flatMap((s) => [s.start, s.end]);
  if (segments.length < 3) return { polygon: ensureCounterClockwise(convexHull(all)), closed: false };
  const used = new Set<number>([0]);
  const first = segments[0];
  const corners: Vec2[] = [];
  let current: Vec2 = first.end;
  while (used.size < segments.length) {
    let best = -1;
    let bestFlip = false;
    let bestDist = Infinity;
    segments.forEach((s, i) => {
      if (used.has(i)) return;
      const ds = distance(current, s.start);
      const de = distance(current, s.end);
      if (ds < bestDist) { best = i; bestFlip = false; bestDist = ds; }
      if (de < bestDist) { best = i; bestFlip = true; bestDist = de; }
    });
    if (best < 0 || bestDist > joinTolerance) break;
    const s = segments[best];
    const near = bestFlip ? s.end : s.start;
    corners.push([(current[0] + near[0]) / 2, (current[1] + near[1]) / 2]);
    current = bestFlip ? s.start : s.end;
    used.add(best);
  }
  const closes = used.size === segments.length && distance(current, first.start) <= joinTolerance;
  if (closes) {
    corners.unshift([(current[0] + first.start[0]) / 2, (current[1] + first.start[1]) / 2]);
    if (!isSelfIntersecting(corners)) return { polygon: ensureCounterClockwise(corners), closed: true };
  }
  return { polygon: ensureCounterClockwise(convexHull(all)), closed: false };
}

/** Distance from point p to segment a-b, and the parameter t (metres along a→b, clamped). */
export function pointToSegment(p: Vec2, a: Vec2, b: Vec2): { distance: number; along: number } {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len === 0) return { distance: distance(p, a), along: 0 };
  const t = Math.min(len, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len));
  const q: Vec2 = [a[0] + (dx / len) * t, a[1] + (dz / len) * t];
  return { distance: distance(p, q), along: t };
}

/** Unclamped projection of p onto the line a→b, in metres from a. */
export function projectAlong(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  return len === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len;
}

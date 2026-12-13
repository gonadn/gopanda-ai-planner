import * as THREE from "three";
import type { LabelSpec, ModelSpec } from "../geometry/mesh";
import type { Vec3 } from "../geometry/types";

/** Orbit camera state: spherical coordinates around `target` (y up). Pure; gestures update it. */
export interface Orbit {
  theta: number; // around y
  phi: number; // from +y (0 = straight down view from above), clamped
  radius: number;
  target: Vec3;
}

export const PHI_MIN = 0.15;
export const PHI_MAX = Math.PI / 2 - 0.05;

export function initialOrbit(model: ModelSpec): Orbit {
  return { theta: Math.PI / 4, phi: 0.9, radius: model.bounds.radius * 2.6, target: model.bounds.center };
}

export function orbitPosition(o: Orbit): Vec3 {
  const s = Math.sin(o.phi);
  return [o.target[0] + o.radius * s * Math.sin(o.theta), o.target[1] + o.radius * Math.cos(o.phi), o.target[2] + o.radius * s * Math.cos(o.theta)];
}

/** Drag (pixels) rotates; pinch scale zooms. Limits keep the camera above the floor and outside the model. */
export function rotateOrbit(o: Orbit, dx: number, dy: number, viewport = 400): Orbit {
  const k = Math.PI / viewport;
  return { ...o, theta: o.theta - dx * k, phi: Math.min(PHI_MAX, Math.max(PHI_MIN, o.phi - dy * k)) };
}

export function zoomOrbit(o: Orbit, scale: number, minRadius = 1, maxRadius = 80): Orbit {
  if (!(scale > 0)) return o;
  return { ...o, radius: Math.min(maxRadius, Math.max(minRadius, o.radius / scale)) };
}

export function applyOrbit(camera: THREE.PerspectiveCamera, o: Orbit): void {
  const p = orbitPosition(o);
  camera.position.set(p[0], p[1], p[2]);
  camera.up.set(0, 1, 0);
  camera.lookAt(o.target[0], o.target[1], o.target[2]);
  camera.updateMatrixWorld();
}

/** Screen positions (pixels, origin top-left) of dimension labels for the overlay; labels behind the camera are dropped. */
export function projectLabels(labels: LabelSpec[], o: Orbit, width: number, height: number, fov = 50): { id: string; text: string; x: number; y: number }[] {
  if (width <= 0 || height <= 0) return [];
  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.05, 500);
  applyOrbit(camera, o);
  camera.updateProjectionMatrix();
  const v = new THREE.Vector3();
  const out: { id: string; text: string; x: number; y: number }[] = [];
  for (const l of labels) {
    v.set(l.position[0], l.position[1], l.position[2]).project(camera);
    if (v.z < -1 || v.z > 1) continue;
    out.push({ id: l.id, text: l.text, x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height });
  }
  return out;
}

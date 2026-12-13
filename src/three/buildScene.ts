import * as THREE from "three";
import type { BoxSpec, ModelSpec } from "../geometry/mesh";

/**
 * ModelSpec (src/geometry/mesh.ts) → three.js objects. The only three-specific step; every number (positions, sizes,
 * rotations) comes from the shared, unit-tested builder. Works in Node too (no WebGL needed to build the graph).
 */
export const MATERIAL_COLORS = {
  wall: 0xe9ebf2,
  door: 0x9c6b3f,
  window: 0x7fb4e8,
  opening: 0xffffff,
  object: 0x5b7bd5,
  floor: 0xd9c7a7,
  edge: 0x3a3f55,
} as const;

function boxMesh(b: BoxSpec, materials: Record<BoxSpec["kind"], THREE.Material>, edgeMaterial: THREE.LineBasicMaterial): THREE.Object3D {
  const geometry = new THREE.BoxGeometry(b.size[0], b.size[1], b.size[2]);
  const mesh = new THREE.Mesh(geometry, materials[b.kind]);
  mesh.position.set(b.position[0], b.position[1], b.position[2]);
  mesh.rotation.y = b.rotationY;
  mesh.name = `${b.kind}:${b.id}`;
  mesh.userData = { kind: b.kind, roomId: b.roomId, category: b.category ?? null };
  if (b.kind === "wall" || b.kind === "object") {
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial);
    mesh.add(edges);
  }
  return mesh;
}

/** Floor polygon [x, z] → mesh in the y = level plane. Shape (x, −z) rotated −90° about x maps back to (x, 0, z). */
export function floorMesh(polygon: [number, number][], y: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape(polygon.map(([x, z]) => new THREE.Vector2(x, -z)));
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

export function buildScene(model: ModelSpec): THREE.Group {
  const group = new THREE.Group();
  group.name = "plan";
  const materials: Record<BoxSpec["kind"], THREE.Material> = {
    wall: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.wall, roughness: 0.9 }),
    door: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.door, roughness: 0.7 }),
    window: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.window, transparent: true, opacity: 0.45 }),
    opening: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.opening, transparent: true, opacity: 0.1 }),
    object: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.object, transparent: true, opacity: 0.75 }),
  };
  const edgeMaterial = new THREE.LineBasicMaterial({ color: MATERIAL_COLORS.edge });
  const floorMaterial = new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.floor, side: THREE.DoubleSide, roughness: 1 });
  for (const f of model.floors) group.add(floorMesh(f.polygon, f.y, floorMaterial));
  for (const b of model.boxes) group.add(boxMesh(b, materials, edgeMaterial));
  return group;
}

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
  furniture: 0xb9a58a,
  floor: 0xd9c7a7,
  edge: 0x3a3f55,
  selected: 0x001c9c,
} as const;

export interface SceneOptions {
  /** Per room: wall paint and floor colour (#rrggbb) from the furnishing layout; defaults otherwise. */
  finishes?: Record<string, { wall?: string | null; floor?: string | null }>;
  /** Furniture id drawn highlighted. */
  selectedId?: string | null;
}

const EDGED: ReadonlySet<BoxSpec["kind"]> = new Set(["wall", "object", "furniture"]);

function boxMesh(b: BoxSpec, material: THREE.Material, edgeMaterial: THREE.LineBasicMaterial): THREE.Object3D {
  const geometry = new THREE.BoxGeometry(b.size[0], b.size[1], b.size[2]);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(b.position[0], b.position[1], b.position[2]);
  mesh.rotation.y = b.rotationY;
  mesh.name = `${b.kind}:${b.id}`;
  mesh.userData = { kind: b.kind, roomId: b.roomId, category: b.category ?? null, id: b.id };
  if (EDGED.has(b.kind)) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial));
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

const HEX = /^#[0-9a-f]{6}$/i;
export const hexColor = (value: string | null | undefined, fallback: number): number => (value && HEX.test(value) ? parseInt(value.slice(1), 16) : fallback);

export function buildScene(model: ModelSpec, options: SceneOptions = {}): THREE.Group {
  const group = new THREE.Group();
  group.name = "plan";
  const shared: Record<Exclude<BoxSpec["kind"], "wall" | "furniture">, THREE.Material> = {
    door: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.door, roughness: 0.7 }),
    window: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.window, transparent: true, opacity: 0.45 }),
    opening: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.opening, transparent: true, opacity: 0.1 }),
    object: new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS.object, transparent: true, opacity: 0.75 }),
  };
  // One material per colour, so a room with 40 chairs still has a handful of materials.
  const cache = new Map<string, THREE.Material>();
  const material = (key: string, make: () => THREE.Material) => {
    let m = cache.get(key);
    if (!m) cache.set(key, (m = make()));
    return m;
  };
  const edgeMaterial = new THREE.LineBasicMaterial({ color: MATERIAL_COLORS.edge });
  const selectedEdge = new THREE.LineBasicMaterial({ color: MATERIAL_COLORS.selected });
  const finishes = options.finishes ?? {};

  for (const f of model.floors) {
    const color = hexColor(finishes[f.roomId]?.floor, MATERIAL_COLORS.floor);
    group.add(floorMesh(f.polygon, f.y, material(`floor:${color}`, () => new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 1 }))));
  }
  for (const b of model.boxes) {
    let m: THREE.Material;
    if (b.kind === "wall") {
      const color = hexColor(finishes[b.roomId]?.wall, MATERIAL_COLORS.wall);
      m = material(`wall:${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
    } else if (b.kind === "furniture") {
      const color = hexColor(b.color, MATERIAL_COLORS.furniture);
      const selected = b.id === options.selectedId;
      m = material(`furn:${color}:${selected}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: selected ? MATERIAL_COLORS.selected : 0x000000, emissiveIntensity: selected ? 0.35 : 0 }));
    } else m = shared[b.kind];
    group.add(boxMesh(b, m, b.kind === "furniture" && b.id === options.selectedId ? selectedEdge : edgeMaterial));
  }
  return group;
}

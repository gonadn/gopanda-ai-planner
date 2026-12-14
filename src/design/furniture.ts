import { signedArea } from "../geometry/math";
import type { PlanRoom, Vec2, Vec3 } from "../geometry/types";

/**
 * Furnishing layout: furniture placed in the measured rooms, plus wall paint and floor material per room. A design
 * layer on top of PlanGeometry: it never changes measured geometry, areas or measurements. Pure TypeScript; the 2D
 * editor, the 3D view and the server (PUT /projects/:id/layout) all use this shape.
 *
 * Plan coordinates are the room geometry's [x, z] in metres. rotationY follows src/geometry/mesh.ts: local +x
 * (the item's width) points along (cos θ, −sin θ) in [x, z]; local +z (its depth) along (sin θ, cos θ).
 */
export type FurnitureGroup = "SEATING" | "TABLES" | "BEDS" | "STORAGE" | "KITCHEN" | "BATH" | "DECOR" | "LIGHTING";
export const FURNITURE_GROUPS: FurnitureGroup[] = ["SEATING", "TABLES", "BEDS", "STORAGE", "KITCHEN", "BATH", "DECOR", "LIGHTING"];

export interface CatalogEntry {
  category: string;
  group: FurnitureGroup;
  name: { nb: string; en: string };
  /** Default [width, height, depth] in metres. */
  size: Vec3;
  color: string;
  /** Height of the bottom above the floor (wall cabinets, pendant lamps). */
  elevation?: number;
}

export const FURNITURE_CATALOG: CatalogEntry[] = [
  { category: "sofa", group: "SEATING", name: { nb: "Sofa (3-seter)", en: "Sofa (3-seat)" }, size: [2.2, 0.85, 0.95], color: "#8a9bb0" },
  { category: "corner_sofa", group: "SEATING", name: { nb: "Hjørnesofa", en: "Corner sofa" }, size: [2.8, 0.85, 1.8], color: "#9a948a" },
  { category: "armchair", group: "SEATING", name: { nb: "Lenestol", en: "Armchair" }, size: [0.85, 0.9, 0.85], color: "#c9b79c" },
  { category: "chair", group: "SEATING", name: { nb: "Stol", en: "Chair" }, size: [0.45, 0.85, 0.5], color: "#b9a58a" },
  { category: "stool", group: "SEATING", name: { nb: "Barkrakk", en: "Bar stool" }, size: [0.4, 0.75, 0.4], color: "#2d2d2d" },
  { category: "coffee_table", group: "TABLES", name: { nb: "Salongbord", en: "Coffee table" }, size: [1.2, 0.45, 0.6], color: "#b9a58a" },
  { category: "dining_table", group: "TABLES", name: { nb: "Spisebord", en: "Dining table" }, size: [1.8, 0.75, 0.9], color: "#9c7a54" },
  { category: "round_table", group: "TABLES", name: { nb: "Rundt bord", en: "Round table" }, size: [1.1, 0.75, 1.1], color: "#d8c3a0" },
  { category: "desk", group: "TABLES", name: { nb: "Skrivebord", en: "Desk" }, size: [1.4, 0.75, 0.7], color: "#e7e2da" },
  { category: "side_table", group: "TABLES", name: { nb: "Sidebord", en: "Side table" }, size: [0.45, 0.55, 0.45], color: "#6b4a33" },
  { category: "double_bed", group: "BEDS", name: { nb: "Dobbeltseng", en: "Double bed" }, size: [1.6, 0.55, 2.1], color: "#e6ddd0" },
  { category: "single_bed", group: "BEDS", name: { nb: "Enkeltseng", en: "Single bed" }, size: [0.9, 0.5, 2.0], color: "#e6ddd0" },
  { category: "bunk_bed", group: "BEDS", name: { nb: "Køyeseng", en: "Bunk bed" }, size: [1.0, 1.6, 2.0], color: "#d8c3a0" },
  { category: "crib", group: "BEDS", name: { nb: "Barneseng", en: "Crib" }, size: [0.7, 0.9, 1.3], color: "#fbfaf7" },
  { category: "nightstand", group: "BEDS", name: { nb: "Nattbord", en: "Nightstand" }, size: [0.45, 0.5, 0.4], color: "#b9a58a" },
  { category: "wardrobe", group: "STORAGE", name: { nb: "Garderobeskap", en: "Wardrobe" }, size: [1.0, 2.1, 0.6], color: "#fbfaf7" },
  { category: "bookshelf", group: "STORAGE", name: { nb: "Bokhylle", en: "Bookshelf" }, size: [0.8, 2.0, 0.35], color: "#9c7a54" },
  { category: "sideboard", group: "STORAGE", name: { nb: "Skjenk", en: "Sideboard" }, size: [1.6, 0.8, 0.45], color: "#6b4a33" },
  { category: "tv_unit", group: "STORAGE", name: { nb: "TV-benk", en: "TV unit" }, size: [1.8, 0.5, 0.4], color: "#2d2d2d" },
  { category: "dresser", group: "STORAGE", name: { nb: "Kommode", en: "Dresser" }, size: [0.8, 0.9, 0.48], color: "#e7e2da" },
  { category: "base_cabinet", group: "KITCHEN", name: { nb: "Benkeskap", en: "Base cabinet" }, size: [0.6, 0.9, 0.6], color: "#f2f2f0" },
  { category: "wall_cabinet", group: "KITCHEN", name: { nb: "Overskap", en: "Wall cabinet" }, size: [0.6, 0.7, 0.35], color: "#f2f2f0", elevation: 1.45 },
  { category: "tall_cabinet", group: "KITCHEN", name: { nb: "Høyskap", en: "Tall cabinet" }, size: [0.6, 2.1, 0.6], color: "#f2f2f0" },
  { category: "kitchen_island", group: "KITCHEN", name: { nb: "Kjøkkenøy", en: "Kitchen island" }, size: [1.8, 0.9, 0.9], color: "#3f4a3c" },
  { category: "fridge", group: "KITCHEN", name: { nb: "Kjøleskap", en: "Fridge" }, size: [0.6, 1.85, 0.65], color: "#cfcac2" },
  { category: "stove", group: "KITCHEN", name: { nb: "Komfyr", en: "Stove" }, size: [0.6, 0.9, 0.6], color: "#2d2d2d" },
  { category: "bathtub", group: "BATH", name: { nb: "Badekar", en: "Bathtub" }, size: [1.7, 0.6, 0.75], color: "#ffffff" },
  { category: "shower", group: "BATH", name: { nb: "Dusjhjørne", en: "Shower" }, size: [0.9, 2.0, 0.9], color: "#cfe0ea" },
  { category: "toilet", group: "BATH", name: { nb: "Toalett", en: "Toilet" }, size: [0.38, 0.8, 0.65], color: "#ffffff" },
  { category: "vanity", group: "BATH", name: { nb: "Servantskap", en: "Vanity" }, size: [0.8, 0.85, 0.46], color: "#d8c3a0" },
  { category: "washing_machine", group: "BATH", name: { nb: "Vaskemaskin", en: "Washing machine" }, size: [0.6, 0.85, 0.6], color: "#f2f2f0" },
  { category: "rug", group: "DECOR", name: { nb: "Teppe", en: "Rug" }, size: [2.0, 0.01, 1.4], color: "#c4572f" },
  { category: "plant", group: "DECOR", name: { nb: "Plante", en: "Plant" }, size: [0.5, 1.2, 0.5], color: "#4f7a5a" },
  { category: "fireplace", group: "DECOR", name: { nb: "Peis", en: "Fireplace" }, size: [1.2, 1.1, 0.45], color: "#8c8c88" },
  { category: "piano", group: "DECOR", name: { nb: "Piano", en: "Piano" }, size: [1.5, 1.25, 0.6], color: "#1c1c1c" },
  { category: "floor_lamp", group: "LIGHTING", name: { nb: "Gulvlampe", en: "Floor lamp" }, size: [0.4, 1.6, 0.4], color: "#c8a55b" },
  { category: "pendant", group: "LIGHTING", name: { nb: "Taklampe", en: "Pendant lamp" }, size: [0.5, 0.3, 0.5], color: "#c8a55b", elevation: 1.9 },
];

export const CATALOG_BY_CATEGORY: Record<string, CatalogEntry> = Object.fromEntries(FURNITURE_CATALOG.map((c) => [c.category, c]));

/** Furniture colours offered in the toolbar. */
export const FURNITURE_COLORS = ["#ffffff", "#e6ddd0", "#c9b79c", "#b9a58a", "#9c7a54", "#6b4a33", "#2d2d2d", "#8a9bb0", "#2f3b4c", "#4f7a5a", "#c4572f", "#c8a55b"];

export interface FinishOption { id: string; name: { nb: string; en: string }; color: string }

export const WALL_PAINTS: FinishOption[] = [
  { id: "PURE_WHITE", name: { nb: "Ren hvit", en: "Pure white" }, color: "#f7f7f5" },
  { id: "WARM_WHITE", name: { nb: "Varm hvit", en: "Warm white" }, color: "#f3eee3" },
  { id: "GREIGE", name: { nb: "Greige", en: "Greige" }, color: "#d9d2c5" },
  { id: "SAND", name: { nb: "Sand", en: "Sand" }, color: "#e2d4bc" },
  { id: "SAGE", name: { nb: "Salviegrønn", en: "Sage green" }, color: "#b7c2a8" },
  { id: "DUSTY_BLUE", name: { nb: "Støvblå", en: "Dusty blue" }, color: "#a9bccb" },
  { id: "TERRACOTTA", name: { nb: "Terrakotta", en: "Terracotta" }, color: "#d39a7d" },
  { id: "CHARCOAL", name: { nb: "Koksgrå", en: "Charcoal" }, color: "#5b5d61" },
  { id: "NAVY", name: { nb: "Marineblå", en: "Navy" }, color: "#34425a" },
  { id: "FOREST", name: { nb: "Skoggrønn", en: "Forest green" }, color: "#4c5e4a" },
];

export const FLOOR_MATERIALS: FinishOption[] = [
  { id: "OAK_LIGHT", name: { nb: "Lys eik", en: "Light oak" }, color: "#d8c3a0" },
  { id: "OAK_NATURAL", name: { nb: "Natureik", en: "Natural oak" }, color: "#c19a6b" },
  { id: "WALNUT", name: { nb: "Valnøtt", en: "Walnut" }, color: "#6f4e37" },
  { id: "WHITE_TILE", name: { nb: "Hvite fliser", en: "White tiles" }, color: "#eeeeea" },
  { id: "GREY_TILE", name: { nb: "Grå fliser", en: "Grey tiles" }, color: "#a7a9ac" },
  { id: "CONCRETE", name: { nb: "Betong", en: "Concrete" }, color: "#9b9b97" },
  { id: "MARBLE", name: { nb: "Marmor", en: "Marble" }, color: "#ece8e1" },
  { id: "TERRAZZO", name: { nb: "Terrazzo", en: "Terrazzo" }, color: "#ddd6cb" },
  { id: "CARPET_GREY", name: { nb: "Teppegulv grått", en: "Grey carpet" }, color: "#8f8f8c" },
];

export interface FurnitureItem {
  id: string;
  roomId: string;
  category: string;
  /** Footprint centre [x, z]. */
  position: Vec2;
  elevation: number;
  rotationY: number;
  size: Vec3;
  color: string;
}

export interface RoomFinish {
  wallPaint?: string | null;
  floorMaterial?: string | null;
}

export interface FurnishingLayout {
  version: 1;
  items: FurnitureItem[];
  finishes: Record<string, RoomFinish>;
}

export const emptyLayout = (): FurnishingLayout => ({ version: 1, items: [], finishes: {} });

export const MIN_SIZE = 0.05;
export const MAX_SIZE = 8;
export const MAX_ITEMS = 300;
export const DUPLICATE_OFFSET = 0.3;
const HEX = /^#[0-9a-f]{6}$/i;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Angle in (−π, π]. */
export function normaliseAngle(a: number): number {
  let r = a % (2 * Math.PI);
  if (r <= -Math.PI) r += 2 * Math.PI;
  if (r > Math.PI) r -= 2 * Math.PI;
  return r;
}

/** Area centroid of a simple polygon (falls back to the vertex mean for a degenerate one). */
export function polygonCentroid(polygon: readonly Vec2[]): Vec2 {
  const a = signedArea(polygon);
  if (Math.abs(a) < 1e-9) {
    const n = polygon.length || 1;
    return [polygon.reduce((s, p) => s + p[0], 0) / n, polygon.reduce((s, p) => s + p[1], 0) / n];
  }
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x1, z1] = polygon[i];
    const [x2, z2] = polygon[(i + 1) % polygon.length];
    const f = x1 * z2 - x2 * z1;
    cx += (x1 + x2) * f;
    cz += (z1 + z2) * f;
  }
  return [cx / (6 * a), cz / (6 * a)];
}

/** Ray casting; points on the boundary count as inside. */
export function pointInPolygon(p: Vec2, polygon: readonly Vec2[], eps = 1e-9): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    const cross = (p[0] - xi) * (zj - zi) - (p[1] - zi) * (xj - xi);
    if (Math.abs(cross) < eps && p[0] >= Math.min(xi, xj) - eps && p[0] <= Math.max(xi, xj) + eps && p[1] >= Math.min(zi, zj) - eps && p[1] <= Math.max(zi, zj) + eps) return true;
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Footprint corners [x, z] of an item (counter-clockwise when rotationY = 0). */
export function footprint(item: Pick<FurnitureItem, "position" | "rotationY" | "size">): Vec2[] {
  const c = Math.cos(item.rotationY);
  const s = Math.sin(item.rotationY);
  const hw = item.size[0] / 2;
  const hd = item.size[2] / 2;
  return ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as Vec2[]).map(([lx, lz]) => [item.position[0] + lx * c + lz * s, item.position[1] - lx * s + lz * c]);
}

/** True when the whole footprint lies inside the room's floor polygon. */
export const fitsInRoom = (item: FurnitureItem, room: Pick<PlanRoom, "floorPolygon">) => footprint(item).every((p) => pointInPolygon(p, room.floorPolygon, 1e-6));

function bbox(polygon: readonly Vec2[]) {
  return {
    minX: Math.min(...polygon.map((p) => p[0])), maxX: Math.max(...polygon.map((p) => p[0])),
    minZ: Math.min(...polygon.map((p) => p[1])), maxZ: Math.max(...polygon.map((p) => p[1])),
  };
}

/** Keeps an item's centre inside the room's bounding box so it can never be dragged out of reach. */
export function clampToRoom(position: Vec2, room: Pick<PlanRoom, "floorPolygon">): Vec2 {
  if (!room.floorPolygon.length) return position;
  const b = bbox(room.floorPolygon);
  return [clamp(position[0], b.minX, b.maxX), clamp(position[1], b.minZ, b.maxZ)];
}

const mapItem = (layout: FurnishingLayout, id: string, fn: (i: FurnitureItem) => FurnitureItem): FurnishingLayout => ({ ...layout, items: layout.items.map((i) => (i.id === id ? fn(i) : i)) });

/** New item of `category` at the room's centre (its centroid, or the nearest polygon vertex mean if that is outside). */
export function addFurniture(layout: FurnishingLayout, room: PlanRoom, category: string, id: string): FurnishingLayout {
  const entry = CATALOG_BY_CATEGORY[category];
  if (!entry) throw new Error("unknown_furniture_category");
  if (layout.items.length >= MAX_ITEMS) throw Object.assign(new Error("layout_full"), { code: "layout_full" });
  let centre = polygonCentroid(room.floorPolygon);
  if (room.floorPolygon.length >= 3 && !pointInPolygon(centre, room.floorPolygon)) {
    const b = bbox(room.floorPolygon);
    centre = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
    if (!pointInPolygon(centre, room.floorPolygon)) {
      const [p0, p1, p2] = room.floorPolygon;
      centre = [(p0[0] + p1[0] + p2[0]) / 3, (p0[1] + p1[1] + p2[1]) / 3];
    }
  }
  const item: FurnitureItem = { id, roomId: room.id, category, position: centre, elevation: entry.elevation ?? 0, rotationY: 0, size: [...entry.size] as Vec3, color: entry.color };
  return { ...layout, items: [...layout.items, item] };
}

export function moveItem(layout: FurnishingLayout, id: string, position: Vec2, room?: Pick<PlanRoom, "floorPolygon">): FurnishingLayout {
  if (!finite(position[0]) || !finite(position[1])) return layout;
  return mapItem(layout, id, (i) => ({ ...i, position: room ? clampToRoom(position, room) : [position[0], position[1]] }));
}

export function nudgeItem(layout: FurnishingLayout, id: string, dx: number, dz: number, room?: Pick<PlanRoom, "floorPolygon">): FurnishingLayout {
  const item = layout.items.find((i) => i.id === id);
  return item ? moveItem(layout, id, [item.position[0] + dx, item.position[1] + dz], room) : layout;
}

export function rotateItem(layout: FurnishingLayout, id: string, delta: number): FurnishingLayout {
  return mapItem(layout, id, (i) => ({ ...i, rotationY: normaliseAngle(i.rotationY + delta) }));
}

/** Copies the item next to the original (offset along +x and +z); unchanged when the layout is full. */
export function duplicateItem(layout: FurnishingLayout, id: string, newId: string, room?: Pick<PlanRoom, "floorPolygon">): FurnishingLayout {
  const item = layout.items.find((i) => i.id === id);
  if (!item || layout.items.length >= MAX_ITEMS) return layout;
  const raw: Vec2 = [item.position[0] + DUPLICATE_OFFSET, item.position[1] + DUPLICATE_OFFSET];
  const copy: FurnitureItem = { ...item, id: newId, position: room ? clampToRoom(raw, room) : raw, size: [...item.size] as Vec3 };
  return { ...layout, items: [...layout.items, copy] };
}

export function removeItem(layout: FurnishingLayout, id: string): FurnishingLayout {
  return { ...layout, items: layout.items.filter((i) => i.id !== id) };
}

export function recolorItem(layout: FurnishingLayout, id: string, color: string): FurnishingLayout {
  return HEX.test(color) ? mapItem(layout, id, (i) => ({ ...i, color: color.toLowerCase() })) : layout;
}

/** Scales width and depth (and height if `includeHeight`) by `factor`, each kept within [MIN_SIZE, MAX_SIZE]. */
export function scaleItem(layout: FurnishingLayout, id: string, factor: number, includeHeight = false): FurnishingLayout {
  if (!(factor > 0)) return layout;
  const s = (v: number) => clamp(v * factor, MIN_SIZE, MAX_SIZE);
  return mapItem(layout, id, (i) => ({ ...i, size: [s(i.size[0]), includeHeight ? s(i.size[1]) : i.size[1], s(i.size[2])] }));
}

export function setItemSize(layout: FurnishingLayout, id: string, size: Partial<{ width: number; height: number; depth: number }>): FurnishingLayout {
  const v = (n: number | undefined, d: number) => (finite(n) ? clamp(n, MIN_SIZE, MAX_SIZE) : d);
  return mapItem(layout, id, (i) => ({ ...i, size: [v(size.width, i.size[0]), v(size.height, i.size[1]), v(size.depth, i.size[2])] }));
}

export function setFinish(layout: FurnishingLayout, roomId: string, patch: RoomFinish): FurnishingLayout {
  return { ...layout, finishes: { ...layout.finishes, [roomId]: { ...layout.finishes[roomId], ...patch } } };
}

/** Removes items and finishes of rooms that no longer exist (a room was deleted or re-scanned with a new id). */
export function pruneLayout(layout: FurnishingLayout, roomIds: readonly string[]): FurnishingLayout {
  const keep = new Set(roomIds);
  return { version: 1, items: layout.items.filter((i) => keep.has(i.roomId)), finishes: Object.fromEntries(Object.entries(layout.finishes).filter(([k]) => keep.has(k))) };
}

export const finishColor = (list: FinishOption[], id: string | null | undefined): string | null => list.find((f) => f.id === id)?.color ?? null;

/** Untrusted JSON (server or device storage) → a valid layout; invalid items are dropped, never "fixed". */
export function parseLayout(input: unknown): FurnishingLayout {
  const raw = input as Partial<FurnishingLayout> | null;
  if (!raw || typeof raw !== "object") return emptyLayout();
  const items: FurnitureItem[] = [];
  for (const i of Array.isArray(raw.items) ? raw.items.slice(0, MAX_ITEMS) : []) {
    if (!i || typeof i.id !== "string" || typeof i.roomId !== "string" || typeof i.category !== "string") continue;
    if (!Array.isArray(i.position) || i.position.length !== 2 || !i.position.every(finite)) continue;
    if (!Array.isArray(i.size) || i.size.length !== 3 || !i.size.every((v) => finite(v) && v > 0)) continue;
    items.push({
      id: i.id, roomId: i.roomId, category: i.category,
      position: [i.position[0], i.position[1]],
      elevation: finite(i.elevation) ? clamp(i.elevation, 0, 10) : 0,
      rotationY: finite(i.rotationY) ? normaliseAngle(i.rotationY) : 0,
      size: i.size.map((v) => clamp(v, MIN_SIZE, MAX_SIZE)) as Vec3,
      color: typeof i.color === "string" && HEX.test(i.color) ? i.color.toLowerCase() : CATALOG_BY_CATEGORY[i.category]?.color ?? "#b9a58a",
    });
  }
  const finishes: Record<string, RoomFinish> = {};
  if (raw.finishes && typeof raw.finishes === "object") {
    for (const [roomId, f] of Object.entries(raw.finishes as Record<string, RoomFinish>)) {
      if (!f || typeof f !== "object") continue;
      const wallPaint = WALL_PAINTS.some((p) => p.id === f.wallPaint) ? f.wallPaint : null;
      const floorMaterial = FLOOR_MATERIALS.some((p) => p.id === f.floorMaterial) ? f.floorMaterial : null;
      if (wallPaint || floorMaterial) finishes[roomId] = { wallPaint, floorMaterial };
    }
  }
  return { version: 1, items, finishes };
}

/** Items as extra boxes for buildModel (src/geometry/mesh.ts): centre y = elevation + height / 2 above the storey. */
export function furnitureBoxes(layout: FurnishingLayout): { id: string; roomId: string; position: Vec2; elevation: number; rotationY: number; size: Vec3; color: string; category: string }[] {
  return layout.items.map((i) => ({ id: i.id, roomId: i.roomId, position: i.position, elevation: i.elevation, rotationY: i.rotationY, size: i.size, color: i.color, category: i.category }));
}

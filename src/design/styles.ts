/**
 * AI design studio vocabulary: style presets, room types and generation modes. Pure TypeScript (no React), shared by
 * the design tab, design boards and tests. Style ids and room types are sent to the server as-is
 * (docs/planner-api-contract.md "Design studio"); names are UI text.
 */
export type DesignMode = "RESTYLE" | "REPLACE_OBJECT" | "MATCH_REFERENCE" | "PROMPT";
export const DESIGN_MODES: DesignMode[] = ["RESTYLE", "REPLACE_OBJECT", "MATCH_REFERENCE", "PROMPT"];

export type StyleId =
  | "MODERN" | "SCANDINAVIAN" | "MINIMALIST" | "INDUSTRIAL" | "VINTAGE" | "LUXURY"
  | "JAPANDI" | "BOHEMIAN" | "COASTAL" | "FARMHOUSE" | "MIDCENTURY" | "CLASSIC";

export interface StylePreset {
  id: StyleId;
  name: { nb: string; en: string };
  /** Four swatches (hex) shown on the style card: walls, floor, accent, textile. */
  palette: [string, string, string, string];
  /** Hints the server may add to its image prompt (the server owns the final prompt). */
  keywords: string[];
}

export const STYLE_PRESETS: StylePreset[] = [
  { id: "MODERN", name: { nb: "Moderne", en: "Modern" }, palette: ["#f2f2f0", "#b9a58a", "#2d2d2d", "#8a9bb0"], keywords: ["clean lines", "neutral palette", "statement lighting"] },
  { id: "SCANDINAVIAN", name: { nb: "Skandinavisk", en: "Scandinavian" }, palette: ["#fbfaf7", "#d8c3a0", "#6f8f72", "#e6ddd0"], keywords: ["light oak", "white walls", "wool textiles", "hygge"] },
  { id: "MINIMALIST", name: { nb: "Minimalistisk", en: "Minimalist" }, palette: ["#ffffff", "#e7e2da", "#1f1f1f", "#cfcac2"], keywords: ["few objects", "hidden storage", "monochrome"] },
  { id: "INDUSTRIAL", name: { nb: "Industriell", en: "Industrial" }, palette: ["#8c8c88", "#5a4636", "#1c1c1c", "#b0623a"], keywords: ["exposed brick", "black steel", "concrete", "leather"] },
  { id: "VINTAGE", name: { nb: "Vintage", en: "Vintage" }, palette: ["#efe4cf", "#8b5e3c", "#5d7a6b", "#c78b6e"], keywords: ["antique furniture", "patterned rugs", "warm wood"] },
  { id: "LUXURY", name: { nb: "Luksus", en: "Luxury" }, palette: ["#f4efe7", "#3b2f2a", "#c8a55b", "#2f3b4c"], keywords: ["marble", "brass", "velvet", "chandelier"] },
  { id: "JAPANDI", name: { nb: "Japandi", en: "Japandi" }, palette: ["#f1ece4", "#c2a27c", "#3a3a35", "#a3a68d"], keywords: ["low furniture", "natural materials", "calm"] },
  { id: "BOHEMIAN", name: { nb: "Boho", en: "Bohemian" }, palette: ["#f3e6d3", "#a8794e", "#c4572f", "#4f7a5a"], keywords: ["rattan", "plants", "layered textiles"] },
  { id: "COASTAL", name: { nb: "Kystlig", en: "Coastal" }, palette: ["#fbfbf8", "#e2d4bc", "#4f7fa6", "#cfe0ea"], keywords: ["light blue", "linen", "whitewashed wood"] },
  { id: "FARMHOUSE", name: { nb: "Landlig", en: "Farmhouse" }, palette: ["#f6f2ea", "#9c7a54", "#3f4a3c", "#d9cbb5"], keywords: ["shiplap", "rustic wood", "vintage fixtures"] },
  { id: "MIDCENTURY", name: { nb: "Midcentury", en: "Mid-century" }, palette: ["#f2ebe0", "#8a5a36", "#d99a2b", "#2f6f73"], keywords: ["teak", "tapered legs", "retro colours"] },
  { id: "CLASSIC", name: { nb: "Klassisk", en: "Classic" }, palette: ["#f5f1ea", "#6b4a33", "#2b3a55", "#c9b79c"], keywords: ["mouldings", "symmetry", "traditional furniture"] },
];

export const STYLE_BY_ID: Record<StyleId, StylePreset> = Object.fromEntries(STYLE_PRESETS.map((s) => [s.id, s])) as Record<StyleId, StylePreset>;

export type RoomType = "LIVING_ROOM" | "BEDROOM" | "KITCHEN" | "BATHROOM" | "DINING_ROOM" | "OFFICE" | "KIDS_ROOM" | "HALLWAY" | "LAUNDRY" | "OUTDOOR";
export const ROOM_TYPES: RoomType[] = ["LIVING_ROOM", "BEDROOM", "KITCHEN", "BATHROOM", "DINING_ROOM", "OFFICE", "KIDS_ROOM", "HALLWAY", "LAUNDRY", "OUTDOOR"];

export const ROOM_TYPE_NAMES: Record<RoomType, { nb: string; en: string }> = {
  LIVING_ROOM: { nb: "Stue", en: "Living room" },
  BEDROOM: { nb: "Soverom", en: "Bedroom" },
  KITCHEN: { nb: "Kjøkken", en: "Kitchen" },
  BATHROOM: { nb: "Bad", en: "Bathroom" },
  DINING_ROOM: { nb: "Spisestue", en: "Dining room" },
  OFFICE: { nb: "Kontor", en: "Office" },
  KIDS_ROOM: { nb: "Barnerom", en: "Kids' room" },
  HALLWAY: { nb: "Gang", en: "Hallway" },
  LAUNDRY: { nb: "Vaskerom", en: "Laundry" },
  OUTDOOR: { nb: "Uteplass", en: "Outdoor" },
};

const ROOM_NAME_HINTS: [RegExp, RoomType][] = [
  [/bad|bath|wc|toalett|dusj/i, "BATHROOM"],
  [/kjøkken|kjokken|kitchen/i, "KITCHEN"],
  [/sove|bed/i, "BEDROOM"],
  [/barne|kids|child/i, "KIDS_ROOM"],
  [/stue|living|lounge/i, "LIVING_ROOM"],
  [/spise|dining/i, "DINING_ROOM"],
  [/kontor|office|study/i, "OFFICE"],
  [/gang|hall|entré|entre/i, "HALLWAY"],
  [/vask|laundry/i, "LAUNDRY"],
  [/terrasse|balkong|uteplass|patio|garden|hage/i, "OUTDOOR"],
];

/** Best guess of a room type from a stored roomType or the room's name ("Nytt bad" → BATHROOM); null if unknown. */
export function guessRoomType(room: { roomType?: string | null; name?: string | null }): RoomType | null {
  if (room.roomType && (ROOM_TYPES as string[]).includes(room.roomType)) return room.roomType as RoomType;
  for (const [re, type] of ROOM_NAME_HINTS) if (re.test(room.name ?? "")) return type;
  return null;
}

export const localName = (n: { nb: string; en: string }, locale: string) => (locale.startsWith("en") ? n.en : n.nb);

export const MAX_PROMPT_LENGTH = 500;
export const MAX_VARIANTS = 4;

/** 0..1 rectangle on the source photo marking what to replace (REPLACE_OBJECT). */
export interface MaskRect { x: number; y: number; w: number; h: number }

export interface DesignInput {
  mode: DesignMode;
  roomId?: string | null;
  sourceMediaId?: string | null;
  referenceMediaId?: string | null;
  galleryItemId?: string | null;
  style?: StyleId | null;
  roomType?: RoomType | null;
  prompt?: string | null;
  mask?: MaskRect | null;
  variants?: number;
}

export type DesignInputError =
  | "design.needPhoto" | "design.needStyle" | "design.needPrompt" | "design.needReference" | "design.promptTooLong";

/** Body for POST /projects/:id/designs, or the first problem the customer must fix. Only fields of the mode are sent. */
export function buildDesignRequest(input: DesignInput, clientRequestId: string): { ok: true; body: Record<string, unknown> } | { ok: false; error: DesignInputError } {
  const prompt = (input.prompt ?? "").trim();
  if (prompt.length > MAX_PROMPT_LENGTH) return { ok: false, error: "design.promptTooLong" };
  const variants = Math.min(MAX_VARIANTS, Math.max(1, Math.trunc(input.variants ?? 2)));
  const body: Record<string, unknown> = { clientRequestId, mode: input.mode, variants };
  if (input.roomId) body.roomId = input.roomId;
  if (input.roomType) body.roomType = input.roomType;
  switch (input.mode) {
    case "RESTYLE":
      if (!input.sourceMediaId) return { ok: false, error: "design.needPhoto" };
      if (!input.style) return { ok: false, error: "design.needStyle" };
      body.sourceMediaId = input.sourceMediaId;
      body.style = input.style;
      if (prompt) body.prompt = prompt;
      break;
    case "REPLACE_OBJECT":
      if (!input.sourceMediaId) return { ok: false, error: "design.needPhoto" };
      if (!prompt) return { ok: false, error: "design.needPrompt" };
      body.sourceMediaId = input.sourceMediaId;
      body.prompt = prompt;
      if (input.mask) body.mask = clampMask(input.mask);
      break;
    case "MATCH_REFERENCE":
      if (!input.sourceMediaId) return { ok: false, error: "design.needPhoto" };
      if (!input.referenceMediaId && !input.galleryItemId) return { ok: false, error: "design.needReference" };
      body.sourceMediaId = input.sourceMediaId;
      if (input.referenceMediaId) body.referenceMediaId = input.referenceMediaId;
      else body.galleryItemId = input.galleryItemId;
      if (prompt) body.prompt = prompt;
      break;
    case "PROMPT":
      if (!prompt) return { ok: false, error: "design.needPrompt" };
      body.prompt = prompt;
      if (input.sourceMediaId) body.sourceMediaId = input.sourceMediaId;
      if (input.style) body.style = input.style;
      break;
  }
  return { ok: true, body };
}

export function clampMask(m: MaskRect): MaskRect {
  const c = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
  const x = c(m.x);
  const y = c(m.y);
  return { x, y, w: Math.min(1 - x, c(m.w)), h: Math.min(1 - y, c(m.h)) };
}

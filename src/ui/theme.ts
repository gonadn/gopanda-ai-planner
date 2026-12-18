/**
 * GoPanda colours (shared branding blue #001c9c), light and dark. Pure data (no React Native), so it is testable.
 * In dark mode the brand blue is too dark to read on a dark background: `brand` stays the fill colour of primary
 * buttons and active tabs, while `accent` is the readable blue for text, icons, spinners and outlines.
 */
export type Scheme = "light" | "dark";
/** What the customer picked: follow the phone, or force light / dark. */
export type ThemeMode = "system" | "light" | "dark";

export interface Palette {
  brand: string;
  /** Text on brand-filled surfaces. */
  onBrand: string;
  /** Brand blue that reads well on bg/card (text, spinners, outlines). */
  accent: string;
  brandSoft: string;
  bg: string;
  card: string;
  input: string;
  text: string;
  muted: string;
  border: string;
  ok: string;
  okSoft: string;
  warn: string;
  warnSoft: string;
  danger: string;
  /** Fill of danger buttons (onBrand text on it). */
  dangerFill: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  neutralSoft: string;
  /** 3D view background (number for three.js clear colour) and the label chips drawn over it. */
  scene: number;
  sceneCss: string;
  labelBg: string;
  /** Floor plan: doors and windows. */
  door: string;
  window: string;
}

export const lightColors: Palette = {
  brand: "#001c9c",
  onBrand: "#ffffff",
  accent: "#001c9c",
  brandSoft: "#e6e9f7",
  bg: "#f6f7fb",
  card: "#ffffff",
  input: "#ffffff",
  text: "#14182b",
  muted: "#5c6278",
  border: "#d8dbe8",
  ok: "#18753a",
  okSoft: "#e3f4e8",
  warn: "#9a5b00",
  warnSoft: "#fff3dc",
  danger: "#b3261e",
  dangerFill: "#b3261e",
  dangerSoft: "#fde7e5",
  info: "#0b5cad",
  infoSoft: "#e4effb",
  neutralSoft: "#eef0f5",
  scene: 0xf3f4f8,
  sceneCss: "#f3f4f8",
  labelBg: "rgba(255,255,255,0.85)",
  door: "#9c6b3f",
  window: "#3a8ee6",
};

export const darkColors: Palette = {
  brand: "#2b4fd8",
  onBrand: "#ffffff",
  accent: "#9db0ff",
  brandSoft: "#1d2547",
  bg: "#0e1120",
  card: "#171b2e",
  input: "#1f2438",
  text: "#e8eaf3",
  muted: "#a0a6bd",
  border: "#2e3450",
  ok: "#6fd391",
  okSoft: "#14301f",
  warn: "#f2bc5c",
  warnSoft: "#33270f",
  danger: "#ff8a80",
  dangerFill: "#c62f25",
  dangerSoft: "#3b1715",
  info: "#8cc2ff",
  infoSoft: "#142a44",
  neutralSoft: "#252a40",
  scene: 0x1a1e30,
  sceneCss: "#1a1e30",
  labelBg: "rgba(23,27,46,0.88)",
  door: "#d19a66",
  window: "#6fb3ff",
};

export type Tone = "ok" | "warn" | "danger" | "info" | "neutral";

export function toneColorsFor(c: Palette): Record<Tone, { fg: string; bg: string }> {
  return {
    ok: { fg: c.ok, bg: c.okSoft },
    warn: { fg: c.warn, bg: c.warnSoft },
    danger: { fg: c.danger, bg: c.dangerSoft },
    info: { fg: c.info, bg: c.infoSoft },
    neutral: { fg: c.muted, bg: c.neutralSoft },
  };
}

/** The scheme to draw: the customer's choice, or the phone's setting (light when the phone reports none). */
export function resolveScheme(mode: ThemeMode, system: string | null | undefined): Scheme {
  if (mode === "light" || mode === "dark") return mode;
  return system === "dark" ? "dark" : "light";
}

export function paletteFor(scheme: Scheme): Palette {
  return scheme === "dark" ? darkColors : lightColors;
}

export function parseThemeMode(value: string | null | undefined): ThemeMode {
  return value === "light" || value === "dark" ? value : "system";
}

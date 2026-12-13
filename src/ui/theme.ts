/** GoPanda colours (shared branding blue #001c9c). */
export const colors = {
  brand: "#001c9c",
  brandSoft: "#e6e9f7",
  bg: "#f6f7fb",
  card: "#ffffff",
  text: "#14182b",
  muted: "#5c6278",
  border: "#d8dbe8",
  ok: "#1b7f3b",
  okSoft: "#e3f4e8",
  warn: "#9a5b00",
  warnSoft: "#fff3dc",
  danger: "#b3261e",
  dangerSoft: "#fde7e5",
  info: "#0b5cad",
  infoSoft: "#e4effb",
} as const;

export type Tone = "ok" | "warn" | "danger" | "info" | "neutral";

export const toneColors: Record<Tone, { fg: string; bg: string }> = {
  ok: { fg: colors.ok, bg: colors.okSoft },
  warn: { fg: colors.warn, bg: colors.warnSoft },
  danger: { fg: colors.danger, bg: colors.dangerSoft },
  info: { fg: colors.info, bg: colors.infoSoft },
  neutral: { fg: colors.muted, bg: "#eef0f5" },
};

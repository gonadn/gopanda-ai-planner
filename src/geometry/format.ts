import { round2 } from "./math";

/** "3,42 m" (nb) / "3.42 m" (en). Display only; the API stores integer millimetres. */
export function formatMetres(metres: number, locale = "nb"): string {
  const v = round2(metres).toFixed(2);
  return `${locale.startsWith("nb") || locale.startsWith("no") ? v.replace(".", ",") : v} m`;
}

export function formatSquareMetres(m2: number | null | undefined, locale = "nb"): string {
  if (m2 === null || m2 === undefined || !Number.isFinite(m2)) return "–";
  const v = round2(m2).toFixed(2);
  return `${locale.startsWith("nb") || locale.startsWith("no") ? v.replace(".", ",") : v} m²`;
}

/** 2450 → "2450 mm"; width × height → "900 × 2100 mm". */
export function formatMm(valueMm: number | null | undefined, heightMm?: number | null): string {
  if (valueMm === null || valueMm === undefined) return "–";
  return heightMm ? `${valueMm} × ${heightMm} mm` : `${valueMm} mm`;
}

/** Parse a typed length in mm, cm or m ("245", "2,45 m", "245 cm") → integer mm, or null. Bare numbers are mm. */
export function parseLengthToMm(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "").replace(",", ".");
  const match = /^(\d+(?:\.\d+)?)(mm|cm|m)?$/.exec(t);
  if (!match) return null;
  const n = Number(match[1]);
  const unit = match[2] ?? "mm";
  const mm = unit === "m" ? n * 1000 : unit === "cm" ? n * 10 : n;
  const r = Math.round(mm);
  return r > 0 && r <= 100_000 ? r : null;
}

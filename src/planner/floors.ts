import type { StringKey } from "../i18n/strings";

/** Storey name: floorIndex 0 = "1. etasje", 1 = "2. etasje", negative = basement. */
export function floorName(t: (k: StringKey, v?: Record<string, string | number>) => string, index: number): string {
  return index < 0 ? t("floor.basement") : t("floor.label", { n: index + 1 });
}

/** Choices offered when adding a room. */
export const FLOOR_CHOICES = [-1, 0, 1, 2] as const;

import type { Estimate, Media, Measurement, PlannerConfig, Project, Trade } from "../api/types";
import { mustBeCheckedOnSite } from "../geometry/derive";
import { areasFromMeasurements } from "../geometry/math";
import type { Tone } from "../ui/theme";

/**
 * Pure view logic (no React): what a badge says, what providers will see when the customer publishes, how an
 * estimate is presented. Unit-tested in tests/present.test.ts.
 */

export interface MeasurementBadges {
  sourceKey: `source.${Measurement["source"]}`;
  statusKey: `mstatus.${Measurement["status"]}`;
  statusTone: Tone;
  mustCheck: boolean;
  /** Customer may confirm an UNCONFIRMED value (the server keeps AI_SUGGESTED / scans UNCONFIRMED until then). */
  canConfirm: boolean;
}

export function measurementBadges(m: Pick<Measurement, "kind" | "source" | "status">): MeasurementBadges {
  return {
    sourceKey: `source.${m.source}`,
    statusKey: `mstatus.${m.status}`,
    // Nothing scanned is ever shown as verified: only PRO_VERIFIED is green.
    statusTone: m.status === "PRO_VERIFIED" ? "ok" : m.status === "CUSTOMER_CONFIRMED" ? "info" : "warn",
    mustCheck: mustBeCheckedOnSite(m.kind, m.source, m.status),
    canConfirm: m.status === "UNCONFIRMED",
  };
}

export function mediaStatusTone(status: Media["status"]): Tone {
  switch (status) {
    case "CLEAN": return "ok";
    case "BLOCKED":
    case "FAILED": return "danger";
    case "QUARANTINED":
    case "PENDING_UPLOAD": return "warn";
    default: return "neutral";
  }
}

/** Areas for a room: the server's values when present, otherwise the same contract formula computed locally. */
export function roomAreasForDisplay(room: Project["rooms"][number]) {
  if (room.floorAreaM2 !== null || room.wallAreaM2 !== null) {
    return { floorAreaM2: room.floorAreaM2, wallAreaM2: room.wallAreaM2, openingsAreaM2: room.openingsAreaM2, local: false };
  }
  return { ...areasFromMeasurements(room.measurements), local: true };
}

export interface PublishPreview {
  trades: { id: string; title: string; description: string; requiresAuthorisedProfessional: boolean; alreadyPublished: boolean }[];
  rooms: { id: string; name: string; floorAreaM2: number | null; wallAreaM2: number | null; measurements: { id: string; kind: string; label: string | null; valueMm: number | null; widthMm: number | null; heightMm: number | null; status: string; source: string; mustCheck: boolean }[] }[];
  /** Only CLEAN + shared media ever reach providers. */
  sharedMedia: Media[];
  /** Media the customer chose to share that is not (yet) CLEAN: it will NOT be shown. */
  sharedButNotClean: Media[];
  hasUnconfirmed: boolean;
  /** Fields providers never see before selection. */
  hidden: ("addressLine" | "budget" | "unsharedMedia")[];
  /** Selected trade ids that can be published (not already published, title present). */
  publishableTradeIds: string[];
}

export function publishPreview(project: Project, selectedTradeIds: readonly string[]): PublishPreview {
  const chosen = project.trades.filter((t) => selectedTradeIds.includes(t.id));
  const rooms = project.rooms.map((r) => {
    const areas = roomAreasForDisplay(r);
    return {
      id: r.id,
      name: r.name,
      floorAreaM2: areas.floorAreaM2,
      wallAreaM2: areas.wallAreaM2,
      measurements: r.measurements.map((m) => ({
        id: m.id, kind: m.kind, label: m.label, valueMm: m.valueMm, widthMm: m.widthMm, heightMm: m.heightMm,
        status: m.status, source: m.source, mustCheck: mustBeCheckedOnSite(m.kind, m.source, m.status),
      })),
    };
  });
  const shared = project.media.filter((m) => m.shareWithProviders);
  return {
    trades: chosen.map((t) => ({ id: t.id, title: t.title, description: t.description, requiresAuthorisedProfessional: t.requiresAuthorisedProfessional, alreadyPublished: Boolean(t.requestId) })),
    rooms,
    sharedMedia: shared.filter((m) => m.status === "CLEAN"),
    sharedButNotClean: shared.filter((m) => m.status !== "CLEAN"),
    hasUnconfirmed: project.rooms.some((r) => r.measurements.some((m) => m.status === "UNCONFIRMED")),
    hidden: ["addressLine", "budget", "unsharedMedia"],
    publishableTradeIds: chosen.filter((t) => !t.requestId && t.title.trim().length > 0).map((t) => t.id),
  };
}

export interface EstimateView {
  hasPrice: boolean;
  totalText: string | null;
  lines: { serviceCode: string; text: string; basis: string }[];
  uncertainty: Estimate["uncertainty"];
  missingData: string[];
  assumptions: string[];
}

export function formatNok(n: number, locale = "nb"): string {
  const s = Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, locale.startsWith("en") ? "," : " ");
  return locale.startsWith("en") ? `NOK ${s}` : `kr ${s}`;
}

const range = (from: number | null, to: number | null, locale: string): string | null => {
  if (from === null && to === null) return null;
  if (from !== null && to !== null) return from === to ? formatNok(from, locale) : `${formatNok(from, locale)} – ${formatNok(to, locale)}`;
  return formatNok((from ?? to) as number, locale);
};

/** Estimates are indicative ranges only; no data → no price (the UI explains why). */
export function estimateView(estimate: Estimate | null, locale = "nb"): EstimateView | null {
  if (!estimate) return null;
  const total = range(estimate.totalFrom, estimate.totalTo, locale);
  return {
    hasPrice: total !== null,
    totalText: total,
    lines: estimate.ranges.map((r) => ({ serviceCode: r.serviceCode, text: range(r.from, r.to, locale) ?? "–", basis: r.basis })),
    uncertainty: estimate.uncertainty,
    missingData: estimate.missingData ?? [],
    assumptions: estimate.assumptions ?? [],
  };
}

/** Services the customer can add: enabled categories only (TOTAL_CONTRACTOR stays disabled until approved). */
export function availableServices(config: PlannerConfig | null): { code: string; name: string; categoryName: string }[] {
  if (!config) return [];
  return config.categories
    .filter((c) => c.enabled)
    .flatMap((c) => c.services.map((s) => ({ code: s.code, name: s.name, categoryName: c.name })));
}

export function tradeStatusTone(t: Pick<Trade, "requestId" | "requestStatus">): Tone {
  if (!t.requestId) return "neutral";
  const s = (t.requestStatus ?? "").toUpperCase();
  if (/CANCEL|EXPIRED|CLOSED/.test(s)) return "danger";
  if (/ACCEPT|AGREE|COMPLETED|SELECTED/.test(s)) return "ok";
  return "info";
}

/** Media limits from /config, checked before an upload is queued. */
export function checkMediaLimits(config: PlannerConfig | null, kind: "PHOTO" | "VIDEO", bytes: number, existingCount: number): "ok" | "media.tooLarge" | "media.limit" {
  if (!config) return "ok";
  if (existingCount >= config.maxMediaPerProject) return "media.limit";
  const max = kind === "VIDEO" ? config.maxVideoBytes : config.maxPhotoBytes;
  if (max > 0 && bytes > max) return "media.tooLarge";
  return "ok";
}

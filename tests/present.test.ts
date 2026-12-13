import test from "node:test";
import assert from "node:assert/strict";
import type { Media, Measurement, PlannerConfig, Project, Trade } from "../src/api/types";
import { availableServices, checkMediaLimits, estimateView, formatNok, measurementBadges, mediaStatusTone, publishPreview, roomAreasForDisplay, tradeStatusTone } from "../src/planner/present";
import { STRINGS, translate } from "../src/i18n/strings";

const m = (over: Partial<Measurement>): Measurement => ({ id: "m", kind: "LENGTH", valueMm: 4000, widthMm: null, heightMm: null, label: null, source: "CUSTOMER", status: "UNCONFIRMED", createdAt: "2026-01-01", ...over });
const media = (over: Partial<Media>): Media => ({ id: "x", roomId: null, kind: "PHOTO", contentType: "image/jpeg", bytes: 1, status: "CLEAN", description: null, shareWithProviders: true, markup: null, url: null, thumbnailUrl: null, createdAt: "", ...over });
const trade = (over: Partial<Trade>): Trade => ({ id: "t1", serviceCode: "plumber", categoryCode: "c", title: "Rørlegger", description: "Flytte sluk", answers: null, mediaIds: [], source: "AI", selected: true, requiresAuthorisedProfessional: true, requestId: null, requestStatus: null, createdAt: "", ...over });

const project = (): Project => ({
  id: "p", reference: "PA-1", title: "Bad", description: null, postcode: "0150", city: "Oslo", addressLine: "Gate 1", budgetFromNok: 100000, budgetToNok: 200000,
  desiredStart: null, standard: "STANDARD", status: "PLANNING", rowVersion: 1, createdAt: "", updatedAt: "",
  rooms: [{ id: "r", name: "Bad", floor: 0, roomType: null, floorAreaM2: null, wallAreaM2: null, openingsAreaM2: null, measurements: [
    m({ id: "a", kind: "LENGTH", valueMm: 4000 }), m({ id: "b", kind: "WIDTH", valueMm: 3000 }), m({ id: "c", kind: "HEIGHT", valueMm: 2500, status: "CUSTOMER_CONFIRMED" }),
    m({ id: "d", kind: "DOOR", valueMm: null, widthMm: 900, heightMm: 2100, source: "ROOMPLAN" }),
  ] }],
  media: [media({ id: "clean" }), media({ id: "quarantined", status: "QUARANTINED" }), media({ id: "private", shareWithProviders: false })],
  trades: [trade({}), trade({ id: "t2", title: "Elektriker", requestId: "R1", requestStatus: "OPEN" }), trade({ id: "t3", title: "  " })],
  estimate: null,
});

test("badges: scans are never green; only PRO_VERIFIED is ok; critical values must be checked", () => {
  assert.equal(measurementBadges(m({ source: "ROOMPLAN", status: "CUSTOMER_CONFIRMED" })).statusTone, "info");
  assert.equal(measurementBadges(m({ source: "ROOMPLAN", status: "CUSTOMER_CONFIRMED" })).mustCheck, true);
  assert.equal(measurementBadges(m({ source: "PROVIDER", status: "PRO_VERIFIED" })).statusTone, "ok");
  assert.equal(measurementBadges(m({ source: "AI_SUGGESTED" })).canConfirm, true);
  assert.equal(measurementBadges(m({ source: "AI_SUGGESTED" })).statusKey, "mstatus.UNCONFIRMED");
  assert.equal(measurementBadges(m({})).mustCheck, false);
  assert.equal(mediaStatusTone("BLOCKED"), "danger");
  assert.equal(mediaStatusTone("QUARANTINED"), "warn");
  assert.equal(mediaStatusTone("CLEAN"), "ok");
});

test("room areas fall back to the contract formula when the server has none yet", () => {
  const a = roomAreasForDisplay(project().rooms[0]);
  assert.deepEqual(a, { floorAreaM2: 12, wallAreaM2: 33.11, openingsAreaM2: 1.89, local: true });
  const server = roomAreasForDisplay({ ...project().rooms[0], floorAreaM2: 11.9, wallAreaM2: 30 });
  assert.equal(server.floorAreaM2, 11.9);
  assert.equal(server.local, false);
});

test("publish preview: providers see only chosen trades, CLEAN shared media; address and budget hidden", () => {
  const p = publishPreview(project(), ["t1", "t2", "t3"]);
  assert.deepEqual(p.trades.map((t) => t.title), ["Rørlegger", "Elektriker", "  "]);
  assert.deepEqual(p.publishableTradeIds, ["t1"], "already published and untitled trades are not sent again");
  assert.deepEqual(p.sharedMedia.map((x) => x.id), ["clean"]);
  assert.deepEqual(p.sharedButNotClean.map((x) => x.id), ["quarantined"]);
  assert.ok(!JSON.stringify(p).includes("Gate 1"));
  assert.ok(!JSON.stringify(p).includes("200000"));
  assert.deepEqual(p.hidden, ["addressLine", "budget", "unsharedMedia"]);
  assert.equal(p.hasUnconfirmed, true);
  assert.equal(p.rooms[0].measurements.find((x) => x.id === "d")!.mustCheck, true);
});

test("estimate view: indicative ranges, no data → no price", () => {
  const v = estimateView({ currency: "NOK", ranges: [{ serviceCode: "plumber", from: 20000, to: 45000, basis: "per job" }, { serviceCode: "x", from: null, to: null, basis: "" }], totalFrom: 20000, totalTo: 45000, assumptions: ["a"], uncertainty: "HIGH", missingData: ["m"], indicative: true })!;
  assert.equal(v.hasPrice, true);
  assert.equal(v.totalText, "kr 20 000 – kr 45 000");
  assert.equal(v.lines[1].text, "–");
  const none = estimateView({ currency: "NOK", ranges: [], totalFrom: null, totalTo: null, assumptions: [], uncertainty: "HIGH", missingData: ["rom"], indicative: true })!;
  assert.equal(none.hasPrice, false);
  assert.equal(estimateView(null), null);
  assert.equal(formatNok(1234567, "en"), "NOK 1,234,567");
});

test("config: disabled categories hidden, media limits enforced; trade status tones", () => {
  const config: PlannerConfig = { enabled: true, imageAnalysisEnabled: false, maxPhotoBytes: 100, maxVideoBytes: 1000, maxMediaPerProject: 2, mediaRetentionDays: 90, categories: [
    { code: "BATH", name: "Bad", enabled: true, services: [{ code: "plumber", name: "Rørlegger", estimate: null }] },
    { code: "TOTAL_CONTRACTOR", name: "Totalentreprise", enabled: false, services: [{ code: "total", name: "Total", estimate: null }] },
  ] };
  assert.deepEqual(availableServices(config).map((s) => s.code), ["plumber"]);
  assert.equal(checkMediaLimits(config, "PHOTO", 101, 0), "media.tooLarge");
  assert.equal(checkMediaLimits(config, "VIDEO", 101, 0), "ok");
  assert.equal(checkMediaLimits(config, "PHOTO", 1, 2), "media.limit");
  assert.equal(tradeStatusTone({ requestId: null, requestStatus: null }), "neutral");
  assert.equal(tradeStatusTone({ requestId: "r", requestStatus: "CANCELLED" }), "danger");
  assert.equal(tradeStatusTone({ requestId: "r", requestStatus: "OPEN" }), "info");
});

test("i18n: English has every Norwegian key; estimate text says indicative", () => {
  assert.deepEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS.nb).sort());
  assert.match(translate("nb", "estimate.indicative"), /Veiledende/);
  assert.match(translate("en", "estimate.indicative"), /Indicative/);
  assert.match(translate("nb", "measure.mustCheck"), /kontrollmåles/);
});

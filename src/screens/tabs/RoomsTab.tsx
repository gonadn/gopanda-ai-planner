import { useMemo, useState } from "react";
import { View } from "react-native";
import type { Measurement, Room } from "../../api/types";
import { deviceCaptureOptions, captureArcore, captureRoomPlan, requestArcoreInstall } from "../../capture/runCapture";
import { formatMm, formatSquareMetres, parseLengthToMm } from "../../geometry/format";
import type { MeasurementKind } from "../../geometry/types";
import { useI18n } from "../../i18n/I18nProvider";
import { errorKey } from "../../planner/errors";
import { measurementBadges, roomAreasForDisplay } from "../../planner/present";
import { FLOOR_CHOICES, floorName } from "../../planner/floors";
import { usePlanner } from "../../state/PlannerProvider";
import { Badge, Body, Button, Card, Chips, Field, Heading, Loading, Notice, Row, Screen, Segmented } from "../../ui/components";
import { DrawRoomEditor } from "../rooms/DrawRoomEditor";
import { PlanImport } from "../rooms/PlanImport";
import type { TabProps } from "../ProjectWorkspace";

const KINDS: MeasurementKind[] = ["LENGTH", "WIDTH", "HEIGHT", "DOOR", "WINDOW"];

function MeasurementRow({ m, onConfirm, onDelete }: { m: Measurement; onConfirm: () => void; onDelete: () => void }) {
  const { t } = useI18n();
  const b = measurementBadges(m);
  const value = m.kind === "DOOR" || m.kind === "WINDOW" ? formatMm(m.widthMm, m.heightMm) : formatMm(m.valueMm);
  return (
    <View style={{ gap: 4, paddingVertical: 6 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Body style={{ fontWeight: "600" }}>{`${m.label || t(`measure.${m.kind}`)}: ${value}${m.uncertaintyMm ? ` ±${m.uncertaintyMm} mm` : ""}`}</Body>
      </Row>
      <Row>
        <Badge text={t(b.sourceKey)} tone="neutral" />
        <Badge text={t(b.statusKey)} tone={b.statusTone} />
        {b.mustCheck ? <Badge text={t("measure.mustCheck")} tone="warn" /> : null}
      </Row>
      <Row>
        {b.canConfirm ? <Button small kind="secondary" title={t("rooms.confirm")} onPress={onConfirm} /> : null}
        <Button small kind="ghost" title={t("common.delete")} onPress={onDelete} />
      </Row>
    </View>
  );
}

function ManualForm({ room, onSaved }: { room: Room; onSaved: (r: Room) => void }) {
  const { api } = usePlanner();
  const { t } = useI18n();
  const [kind, setKind] = useState<MeasurementKind>("LENGTH");
  const [value, setValue] = useState("");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opening = kind === "DOOR" || kind === "WINDOW";

  const save = async () => {
    const v = opening ? null : parseLengthToMm(value);
    const w = opening ? parseLengthToMm(width) : null;
    const h = opening ? parseLengthToMm(height) : null;
    if (opening ? w === null || h === null : v === null) return setError(t("measure.invalid"));
    setError(null);
    setBusy(true);
    try {
      onSaved(await api.addMeasurement(room.id, { kind, valueMm: v, widthMm: w, heightMm: h }));
      setValue(""); setWidth(""); setHeight("");
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <Segmented<MeasurementKind> value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: t(`measure.${k}`) }))} />
      {opening ? (
        <Row>
          <Field label={`${t("measure.width")} (mm)`} value={width} onChangeText={setWidth} keyboardType="decimal-pad" style={{ minWidth: 120 }} />
          <Field label={`${t("measure.height")} (mm)`} value={height} onChangeText={setHeight} keyboardType="decimal-pad" style={{ minWidth: 120 }} />
        </Row>
      ) : (
        <Field label={t("measure.value")} value={value} onChangeText={setValue} keyboardType="decimal-pad" placeholder="2450" />
      )}
      {error ? <Notice tone="danger" text={error} /> : null}
      <Button title={t("measure.add")} onPress={save} busy={busy} />
    </View>
  );
}

/** Rooms, measurements with source/status badges, areas, and the capture choice per device. */
export function RoomsTab({ project, reload }: TabProps) {
  const { api } = usePlanner();
  const { t, locale } = useI18n();
  const [name, setName] = useState("");
  const [open, setOpen] = useState<{ roomId: string; mode: "menu" | "manual" | "draw" } | null>(null);
  const [floor, setFloor] = useState<number>(0);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "danger" | "info" } | null>(null);
  const options = useMemo(() => deviceCaptureOptions(), []);

  const run = async (label: string, task: () => Promise<unknown>) => {
    setBusy(label);
    setNotice(null);
    try {
      const r = await task();
      await reload();
      return r;
    } catch (e) {
      setNotice({ text: t(errorKey(e)), tone: "danger" });
      return undefined;
    } finally {
      setBusy(null);
    }
  };

  const capture = async (room: Room, method: "ROOMPLAN" | "ROOMPLAN_MULTI" | "ARCORE_GUIDED" | "ARCORE_INSTALL") => {
    setBusy("capture");
    setNotice({ text: t("rooms.uploadingCapture"), tone: "info" });
    try {
      let result: Room | null = null;
      if (method === "ROOMPLAN" || method === "ROOMPLAN_MULTI") result = await captureRoomPlan(api, room, { multiRoom: method === "ROOMPLAN_MULTI", locale });
      else if (method === "ARCORE_INSTALL") { await requestArcoreInstall(); setNotice(null); return; }
      else result = await captureArcore(api, room, locale);
      setNotice(result ? { text: t("rooms.captureSaved"), tone: "ok" } : null);
      setOpen(null);
      await reload();
    } catch (e) {
      // Known causes get their own text; otherwise show the safe error code so a failure can be traced.
      const key = errorKey(e);
      const raw = (e as { code?: unknown } | null)?.code;
      const code = typeof raw === "string" && /^[a-z0-9_]{1,60}$/i.test(raw) ? raw : null;
      setNotice({ text: key !== "common.error" ? t(key) : `${t("rooms.captureFailed")}${code ? ` (${code})` : ""}`, tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Notice tone="warn" text={t("rooms.scanNote")} />
      {notice ? <Notice tone={notice.tone} text={notice.text} /> : null}
      {busy === "capture" ? <Loading text={t("rooms.uploadingCapture")} /> : null}
      {importing ? <PlanImport project={project} onChanged={reload} onClose={() => setImporting(false)} /> : <Button kind="secondary" title={t("import.button")} onPress={() => setImporting(true)} />}
      {project.rooms.length === 0 ? <Body muted>{t("rooms.empty")}</Body> : null}
      {project.rooms.map((room) => {
        const areas = roomAreasForDisplay(room);
        const isOpen = open?.roomId === room.id;
        return (
          <Card key={room.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <Row>
                <Heading>{room.name}</Heading>
                {room.floor !== null && room.floor !== 0 ? <Badge text={floorName(t, room.floor)} /> : null}
              </Row>
              <Button small kind="ghost" title={t("common.delete")} onPress={() => run("room", () => api.deleteRoom(room.id))} />
            </Row>
            <Row>
              <Badge text={`${t("rooms.floorArea")}: ${formatSquareMetres(areas.floorAreaM2, locale)}`} tone="info" />
              <Badge text={`${t("rooms.wallArea")}: ${formatSquareMetres(areas.wallAreaM2, locale)}`} tone="info" />
              <Badge text={`${t("rooms.openingsArea")}: ${formatSquareMetres(areas.openingsAreaM2, locale)}`} tone="neutral" />
            </Row>
            {room.measurements.map((m) => (
              <MeasurementRow key={m.id} m={m} onConfirm={() => run("m", () => api.confirmMeasurement(m.id))} onDelete={() => run("m", () => api.deleteMeasurement(m.id))} />
            ))}
            {!isOpen ? <Button kind="secondary" title={t("rooms.measure")} onPress={() => setOpen({ roomId: room.id, mode: "menu" })} /> : null}
            {isOpen && open.mode === "menu" ? (
              <View style={{ gap: 8 }}>
                {options.map((o) => {
                  if (o.method === "ROOMPLAN") return (
                    <View key="rp" style={{ gap: 8 }}>
                      <Button title={t("rooms.scanRoomPlan")} onPress={() => capture(room, "ROOMPLAN")} disabled={busy !== null} />
                      <Button kind="secondary" title={t("rooms.scanRoomPlanMulti")} onPress={() => capture(room, "ROOMPLAN_MULTI")} disabled={busy !== null} />
                    </View>
                  );
                  if (o.method === "ARCORE_GUIDED") return o.ready
                    ? <Button key="ar" title={t("rooms.scanArcore")} onPress={() => capture(room, "ARCORE_GUIDED")} disabled={busy !== null} />
                    : <Button key="ar" kind="secondary" title={t("rooms.installArcore")} onPress={() => capture(room, "ARCORE_INSTALL")} disabled={busy !== null} />;
                  return <Button key="man" kind="secondary" title={t("rooms.manual")} onPress={() => setOpen({ roomId: room.id, mode: "manual" })} />;
                })}
                <Button kind="secondary" title={t("rooms.draw")} onPress={() => setOpen({ roomId: room.id, mode: "draw" })} disabled={busy !== null} />
                <Button small kind="ghost" title={t("common.cancel")} onPress={() => setOpen(null)} />
              </View>
            ) : null}
            {isOpen && open.mode === "draw" ? (
              <DrawRoomEditor room={room} onCancel={() => setOpen(null)} onSaved={() => { setOpen(null); setNotice({ text: t("draw.saved"), tone: "ok" }); void reload(); }} />
            ) : null}
            {isOpen && open.mode === "manual" ? (
              <View style={{ gap: 8 }}>
                <ManualForm room={room} onSaved={() => void reload()} />
                <Button small kind="ghost" title={t("common.cancel")} onPress={() => setOpen(null)} />
              </View>
            ) : null}
          </Card>
        );
      })}
      <Card>
        <Field label={t("rooms.name")} value={name} onChangeText={setName} placeholder="Bad" />
        <Body muted>{t("rooms.floor")}</Body>
        <Chips<number> value={floor} onChange={(v) => v !== null && setFloor(v)} options={FLOOR_CHOICES.map((f) => ({ value: f, label: floorName(t, f) }))} />
        <Button title={t("rooms.add")} disabled={!name.trim()} busy={busy === "add"} onPress={() => run("add", async () => { await api.createRoom(project.id, { name: name.trim(), floor }); setName(""); })} />
      </Card>
    </Screen>
  );
}

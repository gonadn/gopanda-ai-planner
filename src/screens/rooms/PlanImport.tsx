import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import type { PlanImportResult, Project } from "../../api/types";
import { formatMm } from "../../geometry/format";
import { useI18n } from "../../i18n/I18nProvider";
import { errorKey } from "../../planner/errors";
import { floorName } from "../../planner/floors";
import { usePlanner } from "../../state/PlannerProvider";
import { Badge, Body, Button, Card, Heading, Notice, Row } from "../../ui/components";
import { useTheme } from "../../ui/ThemeProvider";

/**
 * "From plan to reality": the AI reads a photo of a floor plan and suggests rooms with sizes. Nothing is created until
 * the customer adds a room; its sizes go in as unconfirmed measurements labelled as AI suggestions.
 */
export function PlanImport({ project, onChanged, onClose }: { project: Project; onChanged: () => Promise<void>; onClose: () => void }) {
  const { colors } = useTheme();
  const { api, config } = usePlanner();
  const { t } = useI18n();
  const photos = useMemo(() => project.media.filter((m) => m.kind === "PHOTO" && m.status === "CLEAN" && (m.thumbnailUrl || m.url)), [project.media]);
  const [mediaId, setMediaId] = useState<string | null>(photos[photos.length - 1]?.id ?? null);
  const [result, setResult] = useState<PlanImportResult | null>(null);
  const [added, setAdded] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const disabled = config ? config.planImportEnabled !== true : false;

  const read = async () => {
    if (!mediaId) return;
    setBusy("read");
    setError(null);
    try {
      setResult(await api.importPlan(project.id, mediaId));
      setAdded({});
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const accept = async (index: number) => {
    const r = result?.rooms[index];
    if (!r) return;
    setBusy(`add${index}`);
    setError(null);
    try {
      const room = await api.createRoom(project.id, { name: r.name.slice(0, 80) || `Rom ${index + 1}`, floor: r.floor, roomType: r.roomType });
      const label = t("source.AI_SUGGESTED");
      for (const [kind, value] of [["LENGTH", r.lengthMm], ["WIDTH", r.widthMm], ["HEIGHT", r.heightMm]] as const) {
        if (value && value > 0) await api.addMeasurement(room.id, { kind, valueMm: Math.round(value), label });
      }
      setAdded((a) => ({ ...a, [index]: true }));
      await onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <Heading>{t("import.button")}</Heading>
      <Body muted>{t("import.lead")}</Body>
      {disabled ? <Notice tone="warn" text={t("import.disabled")} /> : null}
      {photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {photos.map((m) => (
            <Pressable key={m.id} onPress={() => setMediaId(m.id)} accessibilityRole="button" accessibilityState={{ selected: mediaId === m.id }}>
              <Image source={{ uri: (m.thumbnailUrl || m.url)! }} style={{ width: 96, height: 72, borderRadius: 8, borderWidth: 2, borderColor: mediaId === m.id ? colors.brand : "transparent" }} />
            </Pressable>
          ))}
        </ScrollView>
      ) : <Body muted>{t("import.noPhotos")}</Body>}
      <Button title={busy === "read" ? t("import.reading") : t("import.run")} onPress={read} busy={busy === "read"} disabled={!mediaId || disabled} />
      {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
      {result ? (
        <View style={{ gap: 8 }}>
          <Heading>{t("import.results")}</Heading>
          <Notice tone="warn" text={t("import.note")} />
          {!result.rooms.length ? <Body muted>{t("import.none")}</Body> : null}
          {result.notes.map((n, i) => <Body key={i} muted>{n}</Body>)}
          {result.rooms.map((r, i) => (
            <View key={i} style={{ gap: 4, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Body style={{ fontWeight: "700" }}>{r.name}</Body>
                {r.floor !== null ? <Badge text={floorName(t, r.floor)} /> : null}
              </Row>
              <Body muted>{[r.lengthMm ? `${t("measure.LENGTH")} ${formatMm(r.lengthMm)}` : null, r.widthMm ? `${t("measure.WIDTH")} ${formatMm(r.widthMm)}` : null, r.areaM2 ? `${r.areaM2} m²` : null].filter(Boolean).join(" · ")}</Body>
              <Row>
                <Badge text={t("source.AI_SUGGESTED")} />
                <Badge text={t("mstatus.UNCONFIRMED")} tone="warn" />
              </Row>
              {added[i] ? <Badge text={t("import.added")} tone="ok" /> : <Button small kind="secondary" title={t("import.accept")} busy={busy === `add${i}`} disabled={busy !== null} onPress={() => void accept(i)} />}
            </View>
          ))}
        </View>
      ) : null}
      <Button small kind="ghost" title={t("common.cancel")} onPress={onClose} />
    </Card>
  );
}

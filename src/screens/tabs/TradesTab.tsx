import * as Crypto from "expo-crypto";
import { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import type { Trade } from "../../api/types";
import { formatMm, formatSquareMetres } from "../../geometry/format";
import { useI18n } from "../../i18n/I18nProvider";
import { errorKey } from "../../planner/errors";
import { availableServices, publishPreview, tradeStatusTone } from "../../planner/present";
import { usePlanner } from "../../state/PlannerProvider";
import { Badge, Body, Button, Card, Field, Heading, Notice, Row, Screen, Toggle, Title } from "../../ui/components";
import type { TabProps } from "../ProjectWorkspace";

function TradeCard({ trade, onChanged }: { trade: Trade; onChanged: () => void }) {
  const { api } = usePlanner();
  const { t } = useI18n();
  const [title, setTitle] = useState(trade.title);
  const [description, setDescription] = useState(trade.description);
  const [error, setError] = useState<unknown>(null);
  const locked = Boolean(trade.requestId);
  const save = async (fields: Partial<Pick<Trade, "title" | "description" | "selected">>) => {
    try {
      await api.updateTrade(trade.id, fields);
      onChanged();
    } catch (e) {
      setError(e);
    }
  };
  return (
    <Card>
      <Row style={{ justifyContent: "space-between" }}>
        <Badge text={trade.source === "AI" ? t("source.AI_SUGGESTED") : t("source.CUSTOMER")} />
        {trade.requiresAuthorisedProfessional ? <Badge text={t("ai.authorised")} tone="warn" /> : null}
      </Row>
      {locked ? (
        <>
          <Heading>{trade.title}</Heading>
          <Body>{trade.description}</Body>
          <Row>
            <Badge text={`${t("trades.request")}: ${trade.requestId}`} tone="info" />
            <Badge text={`${t("trades.requestStatus")}: ${trade.requestStatus ?? "–"}`} tone={tradeStatusTone(trade)} />
          </Row>
        </>
      ) : (
        <>
          <Field label={t("trades.titleLabel")} value={title} onChangeText={setTitle} onEndEditing={() => title !== trade.title && void save({ title })} />
          <Field label={t("trades.descriptionLabel")} value={description} onChangeText={setDescription} multiline onEndEditing={() => description !== trade.description && void save({ description })} />
          <Toggle label={t("trades.select")} value={trade.selected} onChange={(selected) => void save({ selected })} />
          <Button small kind="ghost" title={t("common.delete")} onPress={async () => { try { await api.deleteTrade(trade.id); onChanged(); } catch (e) { setError(e); } }} />
        </>
      )}
      {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
    </Card>
  );
}

/** Trades: edit, select, then an explicit confirmation listing exactly what providers will see. Publishing is free. */
export function TradesTab({ project, setProject, reload }: TabProps) {
  const { api, config } = usePlanner();
  const { t, locale } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const clientRequestId = useRef<string | null>(null);
  const selectedIds = project.trades.filter((x) => x.selected && !x.requestId).map((x) => x.id);
  const preview = useMemo(() => publishPreview(project, selectedIds), [project, selectedIds.join(",")]);
  const services = availableServices(config).filter((s) => !project.trades.some((x) => x.serviceCode === s.code));

  const publish = async () => {
    if (!ack || preview.publishableTradeIds.length === 0) return;
    setBusy(true);
    setError(null);
    // One id per confirmation: a retry after a lost response does not publish twice.
    clientRequestId.current ??= Crypto.randomUUID();
    try {
      const r = await api.publish(project.id, { tradeIds: preview.publishableTradeIds, clientRequestId: clientRequestId.current, acknowledged: true });
      setProject(r.project);
      setDone(true);
      setConfirming(false);
      setAck(false);
      clientRequestId.current = null;
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  if (confirming) {
    return (
      <Screen>
        <Title>{t("publish.title")}</Title>
        <Body>{t("publish.lead")}</Body>
        {preview.trades.map((tr) => (
          <Card key={tr.id}>
            <Heading>{tr.title}</Heading>
            <Body>{tr.description || "–"}</Body>
            {tr.requiresAuthorisedProfessional ? <Badge text={t("ai.authorised")} tone="warn" /> : null}
          </Card>
        ))}
        <Card>
          <Heading>{t("publish.rooms")}</Heading>
          {preview.rooms.map((r) => (
            <View key={r.id} style={{ gap: 4 }}>
              <Body style={{ fontWeight: "700" }}>{`${r.name} · ${formatSquareMetres(r.floorAreaM2, locale)}`}</Body>
              {r.measurements.map((m) => (
                <Row key={m.id}>
                  <Body>{`${m.label || t(`measure.${m.kind}` as never)}: ${m.kind === "DOOR" || m.kind === "WINDOW" ? formatMm(m.widthMm, m.heightMm) : formatMm(m.valueMm)}`}</Body>
                  <Badge text={t(`mstatus.${m.status}` as never)} tone={m.status === "PRO_VERIFIED" ? "ok" : "warn"} />
                  {m.mustCheck ? <Badge text={t("measure.mustCheck")} tone="warn" /> : null}
                </Row>
              ))}
            </View>
          ))}
        </Card>
        <Card>
          <Heading>{t("publish.media")}</Heading>
          <Body>{String(preview.sharedMedia.length)}</Body>
        </Card>
        {preview.hasUnconfirmed ? <Notice tone="warn" text={t("publish.unconfirmedWarning")} /> : null}
        <Notice tone="info" text={t("publish.hidden")} />
        <Notice tone="ok" text={t("trades.free")} />
        <Toggle label={t("publish.ack")} value={ack} onChange={setAck} />
        {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
        <Button title={t("publish.confirm")} onPress={publish} busy={busy} disabled={!ack || preview.publishableTradeIds.length === 0} />
        <Button kind="ghost" title={t("common.back")} onPress={() => setConfirming(false)} />
      </Screen>
    );
  }

  return (
    <Screen>
      {done ? <Notice tone="ok" text={t("publish.done")} /> : null}
      {project.trades.length === 0 ? <Body muted>{t("trades.empty")}</Body> : null}
      {project.trades.map((tr) => <TradeCard key={`${tr.id}:${tr.title}:${tr.description}`} trade={tr} onChanged={() => void reload()} />)}
      {adding ? (
        <Card>
          {services.map((s) => (
            <Button key={s.code} small kind="secondary" title={`${s.name} (${s.categoryName})`} onPress={async () => { try { await api.addTrade(project.id, s.code); setAdding(false); await reload(); } catch (e) { setError(e); } }} />
          ))}
          <Button small kind="ghost" title={t("common.cancel")} onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button kind="secondary" title={t("trades.add")} onPress={() => setAdding(true)} disabled={services.length === 0} />
      )}
      {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
      <Body muted>{t("trades.free")}</Body>
      <Button title={t("trades.publish")} onPress={() => { setDone(false); setConfirming(true); }} disabled={selectedIds.length === 0} />
      {selectedIds.length === 0 && project.trades.length > 0 ? <Body muted>{t("trades.noneSelected")}</Body> : null}
    </Screen>
  );
}

import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import type { AssistantAction, AssistantMessage, Estimate } from "../../api/types";
import { useI18n } from "../../i18n/I18nProvider";
import { errorKey } from "../../planner/errors";
import { usePlanner } from "../../state/PlannerProvider";
import { Badge, Body, Button, Card, Field, Heading, Notice, Row, useUiStyles } from "../../ui/components";
import { useTheme } from "../../ui/ThemeProvider";
import type { TabProps } from "../ProjectWorkspace";
import { EstimateCard } from "./EstimateCard";

/**
 * AI chat with action cards. The AI suggests; the customer decides: every card needs a tap, accepting calls the
 * normal endpoints, ignoring only hides the card on this device.
 */
export function PlanningTab({ project, setProject, reload }: TabProps) {
  const { api } = usePlanner();
  const { t } = useI18n();
  const styles = useUiStyles();
  const { colors } = useTheme();
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [handled, setHandled] = useState<Record<string, "accepted" | "ignored">>({});
  const [estimate, setEstimate] = useState<Estimate | null>(project.estimate);

  const load = useCallback(async () => {
    try {
      const r = await api.getAssistant(project.id);
      setMessages(r.messages ?? []);
    } catch (e) {
      setError(e);
    }
  }, [api, project.id]);
  useEffect(() => { void load(); }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError(null);
    const optimistic: AssistantMessage = { id: `local-${Date.now()}`, role: "user", text: body, actions: [], createdAt: new Date().toISOString() };
    setMessages((m) => [...m, optimistic]);
    setText("");
    try {
      const r = await api.sendAssistant(project.id, body);
      setMessages((m) => [...m, { ...r.reply, actions: r.reply.actions?.length ? r.reply.actions : r.actions ?? [] }]);
    } catch (e) {
      setError(e);
      setText(body);
      setMessages((m) => m.filter((x) => x.id !== optimistic.id));
    } finally {
      setBusy(false);
    }
  };

  const act = async (key: string, task: () => Promise<unknown>) => {
    try {
      await task();
      setHandled((h) => ({ ...h, [key]: "accepted" }));
      await reload();
    } catch (e) {
      setError(e);
      if ((e as { code?: string }).code === "version_conflict") await reload();
    }
  };
  const ignore = (key: string) => setHandled((h) => ({ ...h, [key]: "ignored" }));

  const singleRoomId = project.rooms.length === 1 ? project.rooms[0].id : null;

  const renderAction = (a: AssistantAction, key: string) => {
    if (handled[key] === "ignored") return null;
    const done = handled[key] === "accepted";
    switch (a.kind) {
      case "ask":
        return (
          <Card key={key} style={{ backgroundColor: colors.infoSoft }}>
            <Heading>{t("ai.questions")}</Heading>
            {a.questions.map((q, i) => <Button key={i} small kind="ghost" title={q} onPress={() => setText((cur) => (cur ? `${cur}\n${q} ` : `${q} `))} />)}
          </Card>
        );
      case "propose_trades":
        return (
          <Card key={key}>
            <Heading>{t("ai.proposedTrades")}</Heading>
            {a.trades.map((tr, i) => {
              const k = `${key}:${i}`;
              if (handled[k] === "ignored") return null;
              const exists = project.trades.some((x) => x.serviceCode === tr.serviceCode);
              return (
                <View key={k} style={{ gap: 4, paddingVertical: 6 }}>
                  <Row>
                    <Body style={{ fontWeight: "700" }}>{tr.title}</Body>
                    {tr.requiresAuthorisedProfessional ? <Badge text={t("ai.authorised")} tone="warn" /> : null}
                  </Row>
                  <Body muted>{tr.reason}</Body>
                  {exists || handled[k] === "accepted" ? <Badge text={t("ai.accepted")} tone="ok" /> : (
                    <Row>
                      <Button small title={t("ai.accept")} onPress={() => act(k, () => api.acceptTrades(project.id, [tr.serviceCode]))} />
                      <Button small kind="secondary" title={t("ai.ignore")} onPress={() => ignore(k)} />
                    </Row>
                  )}
                </View>
              );
            })}
          </Card>
        );
      case "draft_description":
        return (
          <Card key={key}>
            <Heading>{t("ai.draft")}</Heading>
            <Body>{a.text}</Body>
            {done ? <Badge text={t("ai.accepted")} tone="ok" /> : (
              <Row>
                <Button small title={t("ai.useDraft")} onPress={() => act(key, () => (a.tradeId ? api.updateTrade(a.tradeId, { description: a.text }) : api.updateProject(project.id, project.rowVersion, { description: a.text }).then(setProject)))} />
                <Button small kind="secondary" title={t("ai.ignore")} onPress={() => ignore(key)} />
              </Row>
            )}
          </Card>
        );
      case "suggest_measurement": {
        const roomId = a.roomId ?? singleRoomId;
        const mm = a.measurement;
        const value = mm.valueMm ? `${mm.valueMm} mm` : `${mm.widthMm ?? "?"} × ${mm.heightMm ?? "?"} mm`;
        return (
          <Card key={key}>
            <Heading>{t("ai.suggestedMeasurement")}</Heading>
            <Row>
              <Body>{`${t(`measure.${mm.kind}`)}: ${value}`}</Body>
              <Badge text={t("source.AI_SUGGESTED")} tone="neutral" />
              <Badge text={t("mstatus.UNCONFIRMED")} tone="warn" />
            </Row>
            <Body muted>{a.reason}</Body>
            {done ? <Badge text={t("ai.accepted")} tone="ok" /> : (
              <Row>
                <Button small disabled={!roomId} title={t("ai.addAsUnconfirmed")} onPress={() => roomId && act(key, () => api.addMeasurement(roomId, { kind: mm.kind, valueMm: mm.valueMm ?? null, widthMm: mm.widthMm ?? null, heightMm: mm.heightMm ?? null, label: t("source.AI_SUGGESTED") }))} />
                <Button small kind="secondary" title={t("ai.ignore")} onPress={() => ignore(key)} />
              </Row>
            )}
          </Card>
        );
      }
      case "estimate":
        return <EstimateCard key={key} estimate={a.estimate} />;
      default:
        return null;
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={120}>
      <ScrollView style={styles.screenScroll} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <Notice tone="info" text={t("ai.disclaimer")} />
        {messages.length === 0 ? <Body muted>{t("ai.intro")}</Body> : null}
        {messages.map((m) => (
          <View key={m.id} style={{ gap: 8 }}>
            <Card style={m.role === "user" ? { backgroundColor: colors.brandSoft, alignSelf: "flex-end", maxWidth: "90%" } : { maxWidth: "95%" }}>
              <Body>{m.text}</Body>
            </Card>
            {(m.actions ?? []).map((a, i) => renderAction(a, `${m.id}:${i}`))}
          </View>
        ))}
        {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
        <EstimateCard estimate={estimate} />
        <Button kind="secondary" title={t("estimate.title")} onPress={async () => { try { setEstimate(await api.estimate(project.id)); } catch (e) { setError(e); } }} />
      </ScrollView>
      <View style={{ padding: 12, gap: 8, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Field label="" placeholder={t("ai.placeholder")} value={text} onChangeText={setText} multiline style={{ minHeight: 48 }} />
        <Button title={t("ai.send")} onPress={send} busy={busy} disabled={!text.trim()} />
      </View>
    </KeyboardAvoidingView>
  );
}

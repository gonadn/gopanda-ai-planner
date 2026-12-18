import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import type { ProjectSummary } from "../api/types";
import { useCustomerAuth } from "../auth/CustomerAuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { errorKey } from "../planner/errors";
import { usePlanner } from "../state/PlannerProvider";
import { Badge, Body, Button, Card, Heading, Loading, Notice, Row, Title, useUiStyles } from "../ui/components";
import { Preferences } from "../ui/Preferences";
import { useTheme } from "../ui/ThemeProvider";

export function ProjectsScreen({ onOpen, onNew, onBoards }: { onOpen: (id: string) => void; onNew: () => void; onBoards: () => void }) {
  const { api, config, configError, reloadConfig } = usePlanner();
  const { signout, session } = useCustomerAuth();
  const { t } = useI18n();
  const styles = useUiStyles();
  const { colors } = useTheme();
  const [items, setItems] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await api.listProjects());
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [api]);

  useEffect(() => { void load(); }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), reloadConfig()]);
    setRefreshing(false);
  };

  const disabled = config ? !config.enabled : Boolean(configError && ["planner_disabled", "not_installed"].includes((configError as { code?: string }).code ?? ""));

  return (
    <ScrollView style={styles.screenScroll} contentContainerStyle={styles.screen} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.brand]} progressBackgroundColor={colors.card} />}>
      <Row style={{ justifyContent: "space-between" }}>
        <Title>{t("projects.title")}</Title>
        <Row>
          <Preferences />
          <Button small kind="secondary" title={t("common.signout")} onPress={() => void signout()} />
        </Row>
      </Row>
      {session?.displayName ? <Body muted>{session.displayName}</Body> : null}
      {disabled ? <Notice tone="warn" text={t(configError ? errorKey(configError) : "common.disabled")} /> : null}
      {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
      <Button title={t("projects.new")} onPress={onNew} disabled={disabled} />
      <Button kind="secondary" title={t("boards.open")} onPress={onBoards} />
      {items === null && !error ? <Loading text={t("common.loading")} /> : null}
      {items?.length === 0 ? <Body muted>{t("projects.empty")}</Body> : null}
      {items?.map((p) => (
        <Pressable key={p.id} onPress={() => onOpen(p.id)} accessibilityRole="button">
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1 }}>
                <Heading>{p.title}</Heading>
                <Body muted>{p.reference}</Body>
              </View>
              <Badge text={t(`status.${p.status}` as never)} tone={p.status === "PUBLISHED" || p.status === "IN_PROGRESS" ? "info" : "neutral"} />
            </Row>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

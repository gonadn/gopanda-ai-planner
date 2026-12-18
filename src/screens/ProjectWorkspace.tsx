import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Project } from "../api/types";
import { useI18n } from "../i18n/I18nProvider";
import { errorKey } from "../planner/errors";
import { usePlanner } from "../state/PlannerProvider";
import { Badge, Body, Button, Loading, Notice, Row, Title } from "../ui/components";
import type { Palette } from "../ui/theme";
import { useTheme, useThemedStyles } from "../ui/ThemeProvider";
import { DesignTab } from "./tabs/DesignTab";
import { FurnishTab } from "./tabs/FurnishTab";
import { MediaTab } from "./tabs/MediaTab";
import { ModelTab } from "./tabs/ModelTab";
import { PlanningTab } from "./tabs/PlanningTab";
import { RoomsTab } from "./tabs/RoomsTab";
import { TradesTab } from "./tabs/TradesTab";

export type TabKey = "planning" | "rooms" | "design" | "furnish" | "media" | "model" | "trades";
const TABS: TabKey[] = ["planning", "rooms", "design", "furnish", "model", "media", "trades"];

export interface TabProps {
  project: Project;
  setProject: (p: Project) => void;
  reload: () => Promise<void>;
}

export function ProjectWorkspace({ projectId, onBack }: { projectId: string; onBack: () => void }) {
  const { api, uploadsDoneTick } = usePlanner();
  const { t } = useI18n();
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<TabKey>("planning");

  const reload = useCallback(async () => {
    try {
      setProject(await api.getProject(projectId));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [api, projectId]);

  useEffect(() => { void reload(); }, [reload, uploadsDoneTick]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={s.header}>
        <Row style={{ justifyContent: "space-between" }}>
          <Button small kind="ghost" title={`‹ ${t("common.back")}`} onPress={onBack} />
          {project ? <Badge text={t(`status.${project.status}` as never)} tone="info" /> : null}
        </Row>
        {project ? <Title>{project.title}</Title> : null}
        {project ? <Body muted>{project.reference}</Body> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
          {TABS.map((k) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabActive]} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
              <Text style={[s.tabText, tab === k && s.tabTextActive]}>{t(`tab.${k}`)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {error ? <View style={{ padding: 16, gap: 8 }}><Notice tone="danger" text={t(errorKey(error))} /><Button title={t("common.retry")} onPress={reload} /></View> : null}
      {!project && !error ? <Loading text={t("common.loading")} /> : null}
      {project ? (
        <View style={{ flex: 1 }}>
          {tab === "planning" ? <PlanningTab project={project} setProject={setProject} reload={reload} /> : null}
          {tab === "rooms" ? <RoomsTab project={project} setProject={setProject} reload={reload} /> : null}
          {tab === "design" ? <DesignTab project={project} setProject={setProject} reload={reload} /> : null}
          {tab === "furnish" ? <FurnishTab project={project} setProject={setProject} reload={reload} /> : null}
          {tab === "media" ? <MediaTab project={project} setProject={setProject} reload={reload} /> : null}
          {tab === "model" ? <ModelTab project={project} setProject={setProject} reload={reload} /> : null}
          {tab === "trades" ? <TradesTab project={project} setProject={setProject} reload={reload} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    header: { paddingHorizontal: 16, paddingTop: 8, gap: 4, backgroundColor: c.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
    tabs: { gap: 6, paddingVertical: 10 },
    tab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: c.brandSoft },
    tabActive: { backgroundColor: c.brand },
    tabText: { color: c.accent, fontWeight: "600" },
    tabTextActive: { color: c.onBrand },
  });

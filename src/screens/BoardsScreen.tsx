import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { filterItems, type Board, type BoardItem } from "../design/boards";
import { localName, ROOM_TYPE_NAMES, STYLE_BY_ID, type RoomType, type StyleId } from "../design/styles";
import { useI18n } from "../i18n/I18nProvider";
import { errorKey } from "../planner/errors";
import { useBoards } from "../state/BoardsProvider";
import { usePlanner } from "../state/PlannerProvider";
import { Badge, Body, Button, Card, Chips, Field, Heading, Notice, Row, Screen, Title } from "../ui/components";
import type { Palette } from "../ui/theme";
import { useTheme, useThemedStyles } from "../ui/ThemeProvider";
import { BeforeAfter } from "./design/BeforeAfter";

/** Design image URLs are short-lived read links: fetch fresh ones for the designs on screen (stored URL as fallback). */
function useFreshUrls(items: readonly BoardItem[]) {
  const { api } = usePlanner();
  const [urls, setUrls] = useState<Record<string, { url: string; before: string | null }>>({});
  const designIds = [...new Set(items.map((i) => i.designId).filter((x): x is string => Boolean(x)))].join(",");
  useEffect(() => {
    let alive = true;
    for (const id of designIds ? designIds.split(",") : []) {
      api.getDesign(id).then((d) => {
        if (!alive) return;
        setUrls((u) => {
          const next = { ...u };
          for (const img of d.images) if (img.url) next[`${id}:${img.id}`] = { url: img.url, before: d.sourceUrl };
          return next;
        });
      }, () => undefined);
    }
    return () => { alive = false; };
  }, [api, designIds]);
  return (i: BoardItem) => (i.designId && urls[`${i.designId}:${i.imageId}`]) || { url: i.imageUrl, before: i.beforeUrl };
}

function BoardView({ board, onBack }: { board: Board; onBack: () => void }) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const { store, refresh } = useBoards();
  const { t, locale } = useI18n();
  const [style, setStyle] = useState<StyleId | null>(null);
  const [roomType, setRoomType] = useState<RoomType | null>(null);
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<unknown>(null);
  const resolve = useFreshUrls(board.items);
  const items = filterItems(board.items, { style, roomType });
  const styles = [...new Set(board.items.map((i) => i.style).filter((x): x is StyleId => Boolean(x)))];
  const rooms = [...new Set(board.items.map((i) => i.roomType).filter((x): x is RoomType => Boolean(x)))];
  const pair = picked.map((id) => board.items.find((i) => i.id === id)).filter((i): i is BoardItem => Boolean(i));

  const caption = (i: BoardItem) => [i.style ? localName(STYLE_BY_ID[i.style]?.name ?? { nb: i.style, en: i.style }, locale) : null, i.roomName ?? (i.roomType ? localName(ROOM_TYPE_NAMES[i.roomType], locale) : null), i.projectTitle].filter(Boolean).join(" · ");
  const run = async (task: () => Promise<unknown>) => { try { await task(); await refresh(); } catch (e) { setError(e); } };

  return (
    <Screen>
      <Button small kind="ghost" title={`‹ ${t("boards.title")}`} onPress={onBack} />
      <Title>{board.name}</Title>
      <Body muted>{t("boards.items", { n: board.items.length })}</Body>
      {styles.length > 1 ? <Chips clearable value={style} onChange={setStyle} options={styles.map((s) => ({ value: s, label: localName(STYLE_BY_ID[s].name, locale) }))} /> : null}
      {rooms.length > 1 ? <Chips clearable value={roomType} onChange={setRoomType} options={rooms.map((r) => ({ value: r, label: localName(ROOM_TYPE_NAMES[r], locale) }))} /> : null}
      <Row>
        <Button small kind={comparing ? "primary" : "secondary"} title={comparing ? t("boards.compareClose") : t("boards.compare")} disabled={board.items.length < 2} onPress={() => { setComparing((c) => !c); setPicked([]); }} />
        <Button small kind="danger" title={t("boards.delete")} onPress={() => run(async () => { await store.remove(board.id); onBack(); })} />
      </Row>
      {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
      {comparing ? <Notice tone="info" text={t("boards.compareHint")} /> : null}
      {comparing && pair.length === 2 ? (
        <View style={s.compare}>
          {pair.map((i) => (
            <View key={i.id} style={{ flex: 1, gap: 4 }}>
              <Image source={{ uri: resolve(i).url }} style={s.compareImage} resizeMode="cover" />
              <Text style={s.caption} numberOfLines={2}>{caption(i)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {!board.items.length ? <Body muted>{t("boards.emptyBoard")}</Body> : null}
      {items.map((i) => {
        const r = resolve(i);
        const isPicked = picked.includes(i.id);
        return (
          <Pressable key={i.id} disabled={!comparing} onPress={() => setPicked((p) => (isPicked ? p.filter((x) => x !== i.id) : [...p.slice(-1), i.id]))}>
            <Card style={isPicked ? { borderColor: colors.brand, borderWidth: 2 } : undefined}>
              {comparing ? <Image source={{ uri: r.url }} style={s.compareImage} resizeMode="cover" /> : <BeforeAfter before={r.before} after={r.url} beforeLabel={t("design.before")} afterLabel={t("design.after")} height={220} />}
              <Body muted>{caption(i)}</Body>
              {i.designId ? <Body muted style={{ fontSize: 12 }}>{t("design.disclaimer")}</Body> : null}
              {!comparing ? <Button small kind="ghost" title={t("boards.remove")} onPress={() => run(() => store.removeItem(board.id, i.id))} /> : null}
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}

/** Design boards: the customer's collections of designs and inspiration across projects (stored on the device). */
export function BoardsScreen({ onBack }: { onBack: () => void }) {
  const s = useThemedStyles(makeStyles);
  const { boards, store, refresh } = useBoards();
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const open = useMemo(() => boards.find((b) => b.id === openId) ?? null, [boards, openId]);
  useEffect(() => { void refresh(); }, [refresh]);
  if (open) return <BoardView board={open} onBack={() => setOpenId(null)} />;
  return (
    <Screen>
      <Button small kind="ghost" title={`‹ ${t("common.back")}`} onPress={onBack} />
      <Title>{t("boards.title")}</Title>
      <Body muted>{t("boards.lead")}</Body>
      <Card>
        <Field label={t("boards.name")} value={name} onChangeText={setName} placeholder={t("boards.namePlaceholder")} />
        <Button title={t("boards.create")} disabled={!name.trim()} onPress={async () => {
          try { await store.create(name); setName(""); setError(null); await refresh(); } catch (e) { setError(e); }
        }} />
        {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
      </Card>
      {!boards.length ? <Body muted>{t("boards.empty")}</Body> : null}
      {boards.map((b) => (
        <Pressable key={b.id} onPress={() => setOpenId(b.id)} accessibilityRole="button">
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <Heading>{b.name}</Heading>
              <Badge text={t("boards.items", { n: b.items.length })} tone="info" />
            </Row>
            {b.items.length ? (
              <Row>
                {b.items.slice(0, 4).map((i) => <Image key={i.id} source={{ uri: i.imageUrl }} style={s.cover} />)}
              </Row>
            ) : null}
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    compare: { flexDirection: "row", gap: 8 },
    compareImage: { width: "100%", height: 200, borderRadius: 10, backgroundColor: "#e8e9ef" },
    caption: { fontSize: 12, color: c.muted },
    cover: { width: 64, height: 48, borderRadius: 6, backgroundColor: "#e8e9ef" },
  });

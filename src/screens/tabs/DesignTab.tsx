import * as Crypto from "expo-crypto";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import type { Design, GalleryItem, Media } from "../../api/types";
import {
  buildDesignRequest, DESIGN_MODES, guessRoomType, localName, MAX_VARIANTS, ROOM_TYPE_NAMES, ROOM_TYPES, STYLE_BY_ID, STYLE_PRESETS,
  type DesignMode, type MaskRect, type RoomType, type StyleId,
} from "../../design/styles";
import { useI18n } from "../../i18n/I18nProvider";
import type { StringKey } from "../../i18n/strings";
import { fileSize } from "../../native/io";
import { errorKey } from "../../planner/errors";
import { checkMediaLimits } from "../../planner/present";
import { useBoards } from "../../state/BoardsProvider";
import { usePlanner } from "../../state/PlannerProvider";
import { Badge, Body, Button, Card, Chips, Field, Heading, Notice, Row, Screen, Segmented } from "../../ui/components";
import type { Palette, Tone } from "../../ui/theme";
import { useThemedStyles } from "../../ui/ThemeProvider";
import { BeforeAfter } from "../design/BeforeAfter";
import { MaskPicker } from "../design/MaskPicker";
import { SaveToBoard } from "../design/SaveToBoard";
import type { TabProps } from "../ProjectWorkspace";

const POLL_MS = 3000;
const pending = (d: Design) => d.status === "QUEUED" || d.status === "RUNNING";
const statusTone = (d: Design): Tone => (d.status === "DONE" ? "ok" : d.status === "FAILED" || d.status === "BLOCKED" ? "danger" : "warn");
const photoUrl = (m: Media) => m.thumbnailUrl || m.url;

function PhotoStrip({ photos, selected, onSelect }: { photos: Media[]; selected: string | null; onSelect: (m: Media) => void }) {
  const s = useThemedStyles(makeStyles);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {photos.map((m) => (
        <Pressable key={m.id} onPress={() => onSelect(m)} accessibilityRole="button" accessibilityState={{ selected: selected === m.id }}>
          <Image source={{ uri: photoUrl(m)! }} style={[s.thumb, selected === m.id && s.thumbSelected]} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

function StyleGrid({ value, onChange, locale }: { value: StyleId | null; onChange: (v: StyleId) => void; locale: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.grid}>
      {STYLE_PRESETS.map((p) => (
        <Pressable key={p.id} onPress={() => onChange(p.id)} style={[s.styleCard, value === p.id && s.styleCardActive]} accessibilityRole="button" accessibilityState={{ selected: value === p.id }}>
          <View style={s.palette}>{p.palette.map((c, i) => <View key={i} style={[s.paletteCell, { backgroundColor: c }]} />)}</View>
          <Text style={s.styleName} numberOfLines={1}>{localName(p.name, locale)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function DesignCard({ design, project, onChanged, onRemoved, onRegenerated }: { design: Design; project: TabProps["project"]; onChanged: (d: Design) => void; onRemoved: (id: string) => void; onRegenerated: (d: Design) => void }) {
  const s = useThemedStyles(makeStyles);
  const { api } = usePlanner();
  const { store, refresh } = useBoards();
  const { t, locale } = useI18n();
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const images = design.images.filter((i) => i.url);
  const image = images[Math.min(index, images.length - 1)];
  const room = project.rooms.find((r) => r.id === design.roomId);
  const style = design.style ? STYLE_BY_ID[design.style] : null;

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await task(); } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <Card>
      <Row style={{ justifyContent: "space-between" }}>
        <Row>
          <Badge text={t(`design.mode.${design.mode}` as StringKey)} tone="info" />
          {style ? <Badge text={localName(style.name, locale)} /> : null}
          {room ? <Badge text={room.name} /> : null}
        </Row>
        <Badge text={t(`design.status.${design.status}` as StringKey)} tone={statusTone(design)} />
      </Row>
      {design.prompt ? <Body muted>{`«${design.prompt}»`}</Body> : null}
      {pending(design) ? <Body muted>{t("design.generating")}</Body> : null}
      {design.status === "BLOCKED" ? <Notice tone="danger" text={t("design.blocked")} /> : null}
      {design.status === "FAILED" ? <Notice tone="danger" text={t(design.errorCode ? errorKey({ code: design.errorCode }) : "design.failed")} /> : null}
      {image?.url ? <BeforeAfter before={design.sourceUrl} after={image.url} beforeLabel={t("design.before")} afterLabel={t("design.after")} /> : null}
      {images.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {images.map((img, i) => (
            <Pressable key={img.id} onPress={() => setIndex(i)} accessibilityRole="button" accessibilityState={{ selected: i === index }}>
              <Image source={{ uri: (img.thumbnailUrl || img.url)! }} style={[s.thumbSmall, i === index && s.thumbSelected]} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {image?.url ? <Body muted style={{ fontSize: 12 }}>{t("design.disclaimer")}</Body> : null}
      {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
      <Row>
        {design.status === "DONE" ? (
          <Button small kind="secondary" title={t(design.favourite ? "design.unfavourite" : "design.favourite")} disabled={busy}
            onPress={() => run(async () => onChanged(await api.updateDesign(design.id, { favourite: !design.favourite })))} />
        ) : null}
        {!pending(design) ? (
          <Button small kind="secondary" title={t("design.regenerate")} disabled={busy}
            onPress={() => run(async () => onRegenerated(await api.regenerateDesign(design.id, Crypto.randomUUID())))} />
        ) : null}
        {image?.url ? <Button small kind="secondary" title={t("design.saveToBoard")} onPress={() => setSaving((v) => !v)} /> : null}
        {image?.url ? <Button small kind="ghost" title={t("design.share")} onPress={() => void Share.share({ message: `${t("design.disclaimer")}\n${image.url}`, url: image.url! }).catch(() => undefined)} /> : null}
        <Button small kind="ghost" title={t("common.delete")} disabled={busy} onPress={() => run(async () => {
          await api.deleteDesign(design.id);
          await store.forgetDesign(design.id);
          await refresh();
          onRemoved(design.id);
        })} />
      </Row>
      {saving && image?.url ? (
        <SaveToBoard
          suggestedName={room?.name ?? (style ? localName(style.name, locale) : project.title)}
          item={{ designId: design.id, galleryItemId: null, imageId: image.id, imageUrl: image.url, beforeUrl: design.sourceUrl, projectId: project.id, projectTitle: project.title, roomName: room?.name ?? null, roomType: design.roomType, style: design.style, note: null }}
          onDone={() => setSaving(false)}
        />
      ) : null}
    </Card>
  );
}

function Gallery({ project, onUse }: { project: TabProps["project"]; onUse: (item: GalleryItem) => void }) {
  const s = useThemedStyles(makeStyles);
  const { api } = usePlanner();
  const { t, locale } = useI18n();
  const [style, setStyle] = useState<StyleId | null>(null);
  const [roomType, setRoomType] = useState<RoomType | null>(null);
  const [items, setItems] = useState<GalleryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setItems(null);
    api.gallery({ style, roomType }).then((r) => { if (alive) { setItems(r); setFailed(false); } }, () => { if (alive) { setItems([]); setFailed(true); } });
    return () => { alive = false; };
  }, [api, style, roomType]);
  return (
    <Card>
      <Heading>{t("gallery.title")}</Heading>
      <Body muted>{t("gallery.lead")}</Body>
      <Chips clearable value={style} onChange={setStyle} options={STYLE_PRESETS.map((p) => ({ value: p.id, label: localName(p.name, locale) }))} />
      <Chips clearable value={roomType} onChange={setRoomType} options={ROOM_TYPES.map((r) => ({ value: r, label: localName(ROOM_TYPE_NAMES[r], locale) }))} />
      {failed ? <Notice tone="info" text={t("gallery.unavailable")} /> : null}
      {items && !items.length && !failed ? <Body muted>{t("gallery.empty")}</Body> : null}
      <View style={s.grid}>
        {(items ?? []).map((g) => (
          <Pressable key={g.id} onPress={() => setOpen(open === g.id ? null : g.id)} style={s.galleryCell} accessibilityRole="button">
            <Image source={{ uri: g.thumbnailUrl || g.imageUrl }} style={s.galleryImage} />
            <Text style={s.galleryLabel} numberOfLines={1}>{`${localName(STYLE_BY_ID[g.style]?.name ?? { nb: g.style, en: g.style }, locale)} · ${localName(ROOM_TYPE_NAMES[g.roomType] ?? { nb: "", en: "" }, locale)}`}</Text>
          </Pressable>
        ))}
      </View>
      {(items ?? []).filter((g) => g.id === open).map((g) => (
        <View key={g.id} style={{ gap: 8 }}>
          <Image source={{ uri: g.imageUrl }} style={{ width: "100%", height: 220, borderRadius: 12 }} resizeMode="cover" />
          <Row>
            <Button small title={t("gallery.useAsReference")} onPress={() => onUse(g)} />
            <Button small kind="secondary" title={t("design.saveToBoard")} onPress={() => setSaving(saving === g.id ? null : g.id)} />
          </Row>
          {saving === g.id ? (
            <SaveToBoard
              suggestedName={localName(STYLE_BY_ID[g.style]?.name ?? { nb: "", en: "" }, locale)}
              item={{ designId: null, galleryItemId: g.id, imageId: null, imageUrl: g.imageUrl, beforeUrl: null, projectId: project.id, projectTitle: project.title, roomName: null, roomType: g.roomType, style: g.style, note: null }}
              onDone={() => setSaving(null)}
            />
          ) : null}
        </View>
      ))}
    </Card>
  );
}

/**
 * AI design studio: restyle a room photo, replace an object, match a reference look, or generate from a free prompt.
 * Generation runs on the server; the tab polls until each design is done. Results compare before/after, can be
 * regenerated, favourited, saved to design boards and shared.
 */
export function DesignTab({ project }: TabProps) {
  const s = useThemedStyles(makeStyles);
  const { api, config, queue, uploads } = usePlanner();
  const { t, locale } = useI18n();
  const disabled = config ? config.designEnabled !== true : false;
  const [mode, setMode] = useState<DesignMode>("RESTYLE");
  const [roomId, setRoomId] = useState<string | null>(project.rooms[0]?.id ?? null);
  const [roomType, setRoomType] = useState<RoomType | null>(() => (project.rooms[0] ? guessRoomType(project.rooms[0]) : null));
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const [galleryRef, setGalleryRef] = useState<GalleryItem | null>(null);
  const [style, setStyle] = useState<StyleId | null>("SCANDINAVIAN");
  const [prompt, setPrompt] = useState("");
  const [mask, setMask] = useState<MaskRect | null>(null);
  const [variants, setVariants] = useState(2);
  const [designs, setDesigns] = useState<Design[]>([]);
  const [notice, setNotice] = useState<{ text: string; tone: Tone } | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef<string>(Crypto.randomUUID());

  const photos = useMemo(() => project.media.filter((m) => m.kind === "PHOTO" && m.status === "CLEAN" && photoUrl(m)), [project.media]);
  const uploading = uploads.some((u) => u.projectId === project.id && u.kind === "PHOTO" && u.state !== "done" && u.state !== "failed");
  const source = photos.find((m) => m.id === sourceId) ?? null;

  useEffect(() => {
    if (!sourceId && photos.length) setSourceId(photos[0].id);
  }, [photos, sourceId]);

  const load = useCallback(async () => {
    try { setDesigns(await api.listDesigns(project.id)); } catch { /* the design list is optional on older servers */ }
  }, [api, project.id]);
  useEffect(() => { void load(); }, [load]);

  // Poll designs that are still being generated.
  const pendingIds = designs.filter(pending).map((d) => d.id).join(",");
  useEffect(() => {
    if (!pendingIds) return;
    const timer = setInterval(async () => {
      for (const id of pendingIds.split(",")) {
        try {
          const fresh = await api.getDesign(id);
          setDesigns((list) => list.map((d) => (d.id === id ? fresh : d)));
        } catch { /* try again next tick */ }
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [api, pendingIds]);

  const addPhoto = async (from: "camera" | "library") => {
    setNotice(null);
    const perm = from === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return setNotice({ text: t("media.permission"), tone: "warn" });
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.85, exif: false };
    const result = from === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const bytes = asset.fileSize ?? (await fileSize(asset.uri));
    const limit = checkMediaLimits(config, "PHOTO", bytes, project.media.length);
    if (limit !== "ok") return setNotice({ text: t(limit), tone: "warn" });
    await queue.enqueue({ projectId: project.id, roomId, kind: "PHOTO", fileUri: asset.uri, contentType: asset.mimeType ?? "image/jpeg", bytes });
    void queue.run();
    setNotice({ text: t("design.uploading"), tone: "info" });
  };

  const chooseRoom = (id: string | null) => {
    setRoomId(id);
    const room = project.rooms.find((r) => r.id === id);
    if (room) setRoomType(guessRoomType(room) ?? roomType);
  };

  const generate = async () => {
    const built = buildDesignRequest(
      { mode, roomId, roomType, sourceMediaId: sourceId, referenceMediaId: galleryRef ? null : referenceId, galleryItemId: galleryRef?.id ?? null, style, prompt, mask, variants },
      requestId.current,
    );
    if (!built.ok) return setNotice({ text: t(built.error), tone: "warn" });
    setBusy(true);
    setNotice(null);
    try {
      const d = await api.createDesign(project.id, built.body);
      setDesigns((list) => [d, ...list.filter((x) => x.id !== d.id)]);
      requestId.current = Crypto.randomUUID();
    } catch (e) {
      setNotice({ text: t(errorKey(e)), tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const needsPhoto = mode !== "PROMPT";
  return (
    <Screen>
      <Body>{t("design.intro")}</Body>
      {disabled ? <Notice tone="warn" text={t("design.disabled")} /> : null}
      <Card>
        <Segmented value={mode} onChange={(m) => { setMode(m); setNotice(null); }} options={DESIGN_MODES.map((m) => ({ value: m, label: t(`design.mode.${m}` as StringKey) }))} />
        <Body muted>{t(`design.help.${mode}` as StringKey)}</Body>

        {project.rooms.length ? (
          <>
            <Heading>{t("furnish.room")}</Heading>
            <Chips clearable value={roomId} onChange={chooseRoom} options={project.rooms.map((r) => ({ value: r.id, label: r.name }))} />
          </>
        ) : null}
        <Heading>{t("design.roomType")}</Heading>
        <Chips clearable value={roomType} onChange={setRoomType} options={ROOM_TYPES.map((r) => ({ value: r, label: localName(ROOM_TYPE_NAMES[r], locale) }))} />

        <Heading>{t(needsPhoto ? "design.photo" : "design.photoOptional")}</Heading>
        {photos.length ? <PhotoStrip photos={photos} selected={sourceId} onSelect={(m) => { setSourceId(sourceId === m.id && !needsPhoto ? null : m.id); setMask(null); }} /> : <Body muted>{t("design.noPhotos")}</Body>}
        <Row>
          <Button small kind="secondary" title={t("design.takePhoto")} onPress={() => void addPhoto("camera")} />
          <Button small kind="secondary" title={t("design.pickPhoto")} onPress={() => void addPhoto("library")} />
        </Row>
        {uploading ? <Body muted>{t("design.uploading")}</Body> : null}

        {mode === "REPLACE_OBJECT" && source ? (
          <>
            <Heading>{t("design.mask")}</Heading>
            <Body muted>{t("design.maskHint")}</Body>
            <MaskPicker uri={(source.url || source.thumbnailUrl)!} mask={mask} onChange={setMask} />
            {mask ? <Button small kind="ghost" title={t("design.maskClear")} onPress={() => setMask(null)} /> : null}
          </>
        ) : null}

        {mode === "MATCH_REFERENCE" ? (
          <>
            <Heading>{t("design.reference")}</Heading>
            {galleryRef ? (
              <View style={{ gap: 6 }}>
                <Image source={{ uri: galleryRef.thumbnailUrl || galleryRef.imageUrl }} style={s.thumbLarge} />
                <Row><Badge text={t("design.referenceGallery")} tone="info" /><Button small kind="ghost" title={t("common.delete")} onPress={() => setGalleryRef(null)} /></Row>
              </View>
            ) : photos.filter((m) => m.id !== sourceId).length ? (
              <PhotoStrip photos={photos.filter((m) => m.id !== sourceId)} selected={referenceId} onSelect={(m) => setReferenceId(m.id)} />
            ) : <Body muted>{t("design.noPhotos")}</Body>}
          </>
        ) : null}

        {mode === "RESTYLE" || mode === "PROMPT" ? (
          <>
            <Heading>{t("design.style")}</Heading>
            <StyleGrid value={style} onChange={(v) => setStyle(mode === "PROMPT" && v === style ? null : v)} locale={locale} />
          </>
        ) : null}

        <Field label={t("design.prompt")} value={prompt} onChangeText={setPrompt} placeholder={t(`design.placeholder.${mode}` as StringKey)} multiline maxLength={500} />
        <Body muted>{t("design.variants")}</Body>
        <Segmented value={String(variants)} onChange={(v) => setVariants(Number(v))} options={Array.from({ length: MAX_VARIANTS }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
        {notice ? <Notice tone={notice.tone} text={notice.text} /> : null}
        <Button title={t("design.generate")} onPress={generate} busy={busy} disabled={disabled} />
        <Body muted style={{ fontSize: 12 }}>{t("design.disclaimer")}</Body>
      </Card>

      <Heading>{t("design.results")}</Heading>
      {!designs.length ? <Body muted>{t("design.empty")}</Body> : null}
      {designs.map((d) => (
        <DesignCard key={d.id} design={d} project={project}
          onChanged={(n) => setDesigns((l) => l.map((x) => (x.id === n.id ? n : x)))}
          onRemoved={(id) => setDesigns((l) => l.filter((x) => x.id !== id))}
          onRegenerated={(n) => setDesigns((l) => [n, ...l.filter((x) => x.id !== n.id)])} />
      ))}

      <Gallery project={project} onUse={(g) => { setGalleryRef(g); setMode("MATCH_REFERENCE"); setNotice(null); }} />
      <View style={{ height: 24 }} />
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    thumb: { width: 96, height: 72, borderRadius: 8, borderWidth: 2, borderColor: "transparent" },
    thumbSmall: { width: 64, height: 48, borderRadius: 6, borderWidth: 2, borderColor: "transparent" },
    thumbLarge: { width: 160, height: 110, borderRadius: 8 },
    thumbSelected: { borderColor: c.brand },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    styleCard: { width: "31%", minWidth: 96, borderRadius: 10, borderWidth: 2, borderColor: c.border, backgroundColor: c.card, overflow: "hidden" },
    styleCardActive: { borderColor: c.brand },
    palette: { flexDirection: "row", height: 34 },
    paletteCell: { flex: 1 },
    styleName: { fontSize: 12, fontWeight: "700", color: c.text, padding: 6, textAlign: "center" },
    galleryCell: { width: "48%", gap: 4 },
    galleryImage: { width: "100%", height: 110, borderRadius: 8, backgroundColor: "#e8e9ef" },
    galleryLabel: { fontSize: 12, color: c.muted },
  });

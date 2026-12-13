import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Image, View } from "react-native";
import type { Media } from "../../api/types";
import { useI18n } from "../../i18n/I18nProvider";
import { fileSize } from "../../native/io";
import { errorKey } from "../../planner/errors";
import { checkMediaLimits, mediaStatusTone } from "../../planner/present";
import { usePlanner } from "../../state/PlannerProvider";
import { Badge, Body, Button, Card, Field, Notice, Row, Screen, Toggle } from "../../ui/components";
import type { TabProps } from "../ProjectWorkspace";

function MediaCard({ media, onChanged }: { media: Media; onChanged: () => void }) {
  const { api } = usePlanner();
  const { t } = useI18n();
  const [description, setDescription] = useState(media.description ?? "");
  const [error, setError] = useState<unknown>(null);
  const update = async (fields: { description?: string; shareWithProviders?: boolean }) => {
    try {
      await api.updateMedia(media.id, fields);
      onChanged();
    } catch (e) {
      setError(e);
    }
  };
  return (
    <Card>
      <Row style={{ justifyContent: "space-between" }}>
        <Badge text={media.kind === "VIDEO" ? "Video" : "Foto"} />
        <Badge text={t(`mediastatus.${media.status}`)} tone={mediaStatusTone(media.status)} />
      </Row>
      {media.status === "CLEAN" && (media.thumbnailUrl || (media.kind === "PHOTO" && media.url)) ? (
        <Image source={{ uri: (media.thumbnailUrl || media.url)! }} style={{ width: "100%", height: 180, borderRadius: 8 }} resizeMode="cover" />
      ) : null}
      <Field label={t("media.description")} value={description} onChangeText={setDescription} onEndEditing={() => description !== (media.description ?? "") && void update({ description })} />
      <Toggle label={t("media.share")} value={media.shareWithProviders} onChange={(v) => void update({ shareWithProviders: v })} />
      {error ? <Notice tone="danger" text={t(errorKey(error))} /> : null}
      <Button small kind="ghost" title={t("common.delete")} onPress={async () => { try { await api.deleteMedia(media.id); onChanged(); } catch (e) { setError(e); } }} />
    </Card>
  );
}

/** Photos and video: camera or library → persistent SAS upload queue → QUARANTINED → CLEAN / BLOCKED. */
export function MediaTab({ project, reload }: TabProps) {
  const { queue, uploads, config } = usePlanner();
  const { t } = useI18n();
  const [notice, setNotice] = useState<string | null>(null);
  const pending = uploads.filter((u) => u.projectId === project.id && u.state !== "done");

  const add = async (source: "camera" | "library") => {
    setNotice(null);
    const perm = source === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return setNotice(t("media.permission"));
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images", "videos"], quality: 0.85, exif: false, allowsMultipleSelection: source === "library", videoMaxDuration: 120 };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled) return;
    let count = project.media.length + pending.length;
    for (const asset of result.assets) {
      const kind = asset.type === "video" ? "VIDEO" : "PHOTO";
      const bytes = asset.fileSize ?? (await fileSize(asset.uri));
      const limit = checkMediaLimits(config, kind, bytes, count);
      if (limit !== "ok") { setNotice(t(limit)); continue; }
      count++;
      await queue.enqueue({ projectId: project.id, roomId: null, kind, fileUri: asset.uri, contentType: asset.mimeType ?? (kind === "VIDEO" ? "video/mp4" : "image/jpeg"), bytes });
    }
    void queue.run();
  };

  return (
    <Screen>
      <Notice tone="info" text={t("media.shareNote")} />
      <Row>
        <Button title={t("media.camera")} onPress={() => void add("camera")} />
        <Button kind="secondary" title={t("media.library")} onPress={() => void add("library")} />
      </Row>
      {notice ? <Notice tone="warn" text={notice} /> : null}
      {pending.map((u) => (
        <Card key={u.localId}>
          <Row style={{ justifyContent: "space-between" }}>
            <Body>{`${u.kind === "VIDEO" ? "Video" : "Foto"} · ${Math.max(1, Math.round(u.bytes / 1024))} kB`}</Body>
            <Badge text={u.state === "failed" ? t("mediastatus.FAILED") : t("media.queue")} tone={u.state === "failed" ? "danger" : "warn"} />
          </Row>
          {u.lastError ? <Body muted>{t(errorKey({ code: u.lastError }))}</Body> : null}
          <Row>
            <Button small kind="secondary" title={t("common.retry")} onPress={async () => { await queue.retry(u.localId); void queue.run(); }} />
            <Button small kind="ghost" title={t("common.delete")} onPress={() => void queue.remove(u.localId)} />
          </Row>
        </Card>
      ))}
      {project.media.length === 0 && pending.length === 0 ? <Body muted>{t("media.empty")}</Body> : null}
      {project.media.map((m) => (
        <MediaCard key={m.id} media={m} onChanged={() => void reload()} />
      ))}
      <View style={{ height: 24 }} />
    </Screen>
  );
}

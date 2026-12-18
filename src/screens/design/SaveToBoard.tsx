import { useState } from "react";
import { View } from "react-native";
import type { BoardItem } from "../../design/boards";
import { useI18n } from "../../i18n/I18nProvider";
import { errorKey } from "../../planner/errors";
import { useBoards } from "../../state/BoardsProvider";
import { Body, Button, Chips, Field, Notice, Row } from "../../ui/components";

/** Inline "save to board": pick an existing board or create one, then add the picture (duplicates are ignored). */
export function SaveToBoard({ item, suggestedName, onDone }: { item: Omit<BoardItem, "id" | "addedAt">; suggestedName: string; onDone: () => void }) {
  const { boards, store, refresh } = useBoards();
  const { t } = useI18n();
  const [name, setName] = useState(suggestedName);
  const [boardId, setBoardId] = useState<string | null>(boards[0]?.id ?? null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "info" | "danger" } | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (targetId: string, targetName: string) => {
    const r = await store.addItem(targetId, item);
    await refresh();
    setMessage({ text: t(r.added ? "boards.saved" : "boards.already", { name: targetName }), tone: r.added ? "ok" : "info" });
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try { await task(); } catch (e) { setMessage({ text: t(errorKey(e)), tone: "danger" }); } finally { setBusy(false); }
  };

  return (
    <View style={{ gap: 8 }}>
      {boards.length ? (
        <>
          <Body muted>{t("boards.choose")}</Body>
          <Chips value={boardId} onChange={setBoardId} options={boards.map((b) => ({ value: b.id, label: b.name }))} />
          <Button small title={t("design.saveToBoard")} disabled={!boardId} busy={busy} onPress={() => run(async () => {
            const b = boards.find((x) => x.id === boardId);
            if (b) await add(b.id, b.name);
          })} />
        </>
      ) : null}
      <Row style={{ alignItems: "flex-end" }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Field label={t("boards.new")} value={name} onChangeText={setName} placeholder={t("boards.namePlaceholder")} />
        </View>
        <Button small kind="secondary" title={t("boards.create")} busy={busy} onPress={() => run(async () => {
          const b = await store.create(name, item.style ? "STYLE" : item.roomType ? "ROOM" : "CUSTOM");
          setBoardId(b.id);
          await add(b.id, b.name);
        })} />
      </Row>
      {message ? <Notice tone={message.tone} text={message.text} /> : null}
      <Button small kind="ghost" title={t("common.cancel")} onPress={onDone} />
    </View>
  );
}

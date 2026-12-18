import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import {
  addFurniture, CATALOG_BY_CATEGORY, duplicateItem, finishColor, fitsInRoom, FLOOR_MATERIALS, FURNITURE_CATALOG, FURNITURE_COLORS, FURNITURE_GROUPS,
  furnitureBoxes, moveItem, nudgeItem, recolorItem, removeItem, rotateItem, scaleItem, setFinish, WALL_PAINTS, type FurnitureGroup,
} from "../../design/furniture";
import { localName } from "../../design/styles";
import { formatMetres } from "../../geometry/format";
import { buildModel } from "../../geometry/mesh";
import type { PlanRoom } from "../../geometry/types";
import { useI18n } from "../../i18n/I18nProvider";
import type { StringKey } from "../../i18n/strings";
import { errorKey } from "../../planner/errors";
import { floorName } from "../../planner/floors";
import { useLayout, useProjectGeometry } from "../../state/projectModel";
import { FurnishPlanView } from "../../three/FurnishPlanView";
import { ModelViewer } from "../../three/ModelViewer";
import { Badge, Body, Button, Card, Chips, Heading, Loading, Notice, Row, Screen, Segmented, Swatch, Toggle } from "../../ui/components";
import type { Tone } from "../../ui/theme";
import type { TabProps } from "../ProjectWorkspace";

const DEG = Math.PI / 180;
const NUDGE = 0.1;
const newId = () => `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const SYNC_TONE: Record<string, Tone> = { saved: "ok", dirty: "warn", saving: "info", local: "warn", conflict: "danger", loading: "neutral" };

/**
 * Furnishing: place furniture from the catalogue in the measured rooms, move it in the 2D plan (drag) or with the
 * arrows, rotate, resize, recolour, duplicate and delete; choose wall paint and floor per room; see it all in 3D
 * (dollhouse cutaway). Saved to the server with a device draft as fallback (src/state/projectModel.ts).
 */
export function FurnishTab({ project }: TabProps) {
  const { t, locale } = useI18n();
  const { geometry } = useProjectGeometry(project);
  const roomIds = useMemo(() => geometry?.rooms.map((r) => r.id) ?? [], [geometry]);
  const { layout, setLayout, sync, error, save, reloadFromServer } = useLayout(project.id, roomIds);
  const floors = useMemo(() => [...new Set(geometry?.rooms.map((r) => r.floorIndex) ?? [])].sort((a, b) => a - b), [geometry]);
  const [floor, setFloor] = useState<number | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [dollhouse, setDollhouse] = useState(true);
  const [group, setGroup] = useState<FurnitureGroup>("SEATING");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const currentFloor = floor ?? floors[0] ?? 0;
  const rooms: PlanRoom[] = useMemo(() => geometry?.rooms.filter((r) => r.floorIndex === currentFloor) ?? [], [geometry, currentFloor]);
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0] ?? null;
  useEffect(() => { if (room && room.id !== roomId) setRoomId(room.id); }, [room, roomId]);

  const roomById = useMemo(() => new Map((geometry?.rooms ?? []).map((r) => [r.id, r])), [geometry]);
  const items = useMemo(() => layout.items.filter((i) => rooms.some((r) => r.id === i.roomId)), [layout.items, rooms]);
  const selected = layout.items.find((i) => i.id === selectedId) ?? null;
  const selectedRoom = selected ? roomById.get(selected.roomId) : undefined;
  const outsideIds = useMemo(() => new Set(items.filter((i) => { const r = roomById.get(i.roomId); return r ? !fitsInRoom(i, r) : false; }).map((i) => i.id)), [items, roomById]);
  const labels = useMemo(() => Object.fromEntries(items.map((i) => [i.id, CATALOG_BY_CATEGORY[i.category] ? localName(CATALOG_BY_CATEGORY[i.category].name, locale) : i.category])), [items, locale]);
  const floorColors = useMemo(() => Object.fromEntries(rooms.map((r) => [r.id, finishColor(FLOOR_MATERIALS, layout.finishes[r.id]?.floorMaterial)])), [rooms, layout.finishes]);

  const model = useMemo(
    () => (geometry && view === "3d" ? buildModel(geometry, { locale, floorIndices: [currentFloor], wallCap: dollhouse ? 1.1 : null, extras: furnitureBoxes(layout) }) : null),
    [geometry, view, locale, currentFloor, dollhouse, layout],
  );
  const sceneOptions = useMemo(() => ({
    selectedId,
    finishes: Object.fromEntries(Object.entries(layout.finishes).map(([id, f]) => [id, { wall: finishColor(WALL_PAINTS, f.wallPaint), floor: finishColor(FLOOR_MATERIALS, f.floorMaterial) }])),
  }), [layout.finishes, selectedId]);

  if (geometry === undefined) return <Loading text={t("common.loading")} />;
  if (!geometry || !geometry.rooms.length) return <Screen><Notice tone="info" text={t("furnish.note")} /><Body muted>{t("furnish.empty")}</Body></Screen>;

  const add = (category: string) => {
    if (!room) return;
    setNotice(null);
    const id = newId();
    try {
      setLayout((l) => addFurniture(l, room, category, id));
      setSelectedId(id);
    } catch (e) {
      setNotice(t(errorKey(e)));
    }
  };
  const edit = (fn: (id: string) => void) => selected && fn(selected.id);
  const finish = room ? layout.finishes[room.id] ?? {} : {};

  return (
    <Screen>
      <Notice tone="info" text={t("furnish.note")} />
      {floors.length > 1 ? <Chips value={currentFloor} onChange={(v) => { setFloor(v); setSelectedId(null); }} options={floors.map((f) => ({ value: f, label: floorName(t, f) }))} /> : null}
      <Chips value={room?.id ?? null} onChange={(v) => v && setRoomId(v)} options={rooms.map((r) => ({ value: r.id, label: r.name }))} />
      <Segmented value={view} onChange={setView} options={[{ value: "2d", label: t("model.view2d") }, { value: "3d", label: t("model.view3d") }]} />
      {view === "2d" ? (
        <>
          <FurnishPlanView rooms={rooms} items={items} selectedId={selectedId} floorColors={floorColors} outsideIds={outsideIds} labels={labels} locale={locale}
            onSelect={setSelectedId}
            onMove={(id, p) => setLayout((l) => moveItem(l, id, p, roomById.get(l.items.find((i) => i.id === id)?.roomId ?? "")))} />
          <Body muted>{t("furnish.hint")}</Body>
        </>
      ) : model ? (
        <>
          <ModelViewer model={model} sceneOptions={sceneOptions} cameraKey={`${project.id}:${currentFloor}:${dollhouse}`} />
          <Toggle label={t("model.dollhouse")} value={dollhouse} onChange={setDollhouse} />
        </>
      ) : null}

      <Row style={{ justifyContent: "space-between" }}>
        <Badge text={t(`furnish.sync.${sync}` as StringKey)} tone={SYNC_TONE[sync]} />
        <Row>
          {sync === "conflict" ? <Button small kind="secondary" title={t("furnish.useServer")} onPress={() => void reloadFromServer()} /> : null}
          <Button small title={t("furnish.save")} busy={sync === "saving"} disabled={sync === "saved" || sync === "loading"} onPress={() => void save()} />
        </Row>
      </Row>
      {error && sync !== "saved" ? <Body muted>{t(errorKey(error))}</Body> : null}
      {notice ? <Notice tone="warn" text={notice} /> : null}

      {selected ? (
        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <Heading>{labels[selected.id] ?? selected.category}</Heading>
            <Badge text={t("furnish.selected")} tone="info" />
          </Row>
          <Body muted>{`${t("furnish.size")}: ${formatMetres(selected.size[0], locale)} × ${formatMetres(selected.size[2], locale)} × ${formatMetres(selected.size[1], locale)}`}</Body>
          {outsideIds.has(selected.id) ? <Notice tone="warn" text={t("furnish.outside")} /> : null}
          <Row>
            <Button small kind="secondary" title="⟲ 90°" onPress={() => edit((id) => setLayout((l) => rotateItem(l, id, 90 * DEG)))} />
            <Button small kind="secondary" title="⟲ 15°" onPress={() => edit((id) => setLayout((l) => rotateItem(l, id, 15 * DEG)))} />
            <Button small kind="secondary" title="15° ⟳" onPress={() => edit((id) => setLayout((l) => rotateItem(l, id, -15 * DEG)))} />
            <Button small kind="secondary" title="90° ⟳" onPress={() => edit((id) => setLayout((l) => rotateItem(l, id, -90 * DEG)))} />
          </Row>
          <Row>
            {([["←", -NUDGE, 0], ["↑", 0, -NUDGE], ["↓", 0, NUDGE], ["→", NUDGE, 0]] as const).map(([label, dx, dz]) => (
              <Button key={label} small kind="secondary" title={label} onPress={() => edit((id) => setLayout((l) => nudgeItem(l, id, dx, dz, selectedRoom)))} />
            ))}
            <Button small kind="secondary" title={t("furnish.smaller")} onPress={() => edit((id) => setLayout((l) => scaleItem(l, id, 0.9)))} />
            <Button small kind="secondary" title={t("furnish.bigger")} onPress={() => edit((id) => setLayout((l) => scaleItem(l, id, 1.1)))} />
          </Row>
          <Body muted>{t("furnish.color")}</Body>
          <Row>
            {FURNITURE_COLORS.map((c) => <Swatch key={c} color={c} label={c} selected={selected.color === c} onPress={() => edit((id) => setLayout((l) => recolorItem(l, id, c)))} />)}
          </Row>
          <Row>
            <Button small kind="secondary" title={t("furnish.duplicate")} onPress={() => edit((id) => {
              const copy = newId();
              setLayout((l) => duplicateItem(l, id, copy, selectedRoom));
              setSelectedId(copy);
            })} />
            <Button small kind="danger" title={t("furnish.delete")} onPress={() => edit((id) => { setLayout((l) => removeItem(l, id)); setSelectedId(null); })} />
          </Row>
        </Card>
      ) : null}

      <Card>
        <Heading>{t("furnish.add")}</Heading>
        <Chips value={group} onChange={(g) => g && setGroup(g)} options={FURNITURE_GROUPS.map((g) => ({ value: g, label: t(`furnish.group.${g}` as StringKey) }))} />
        <View style={{ gap: 6 }}>
          {FURNITURE_CATALOG.filter((c) => c.group === group).map((c) => (
            <Button key={c.category} small kind="secondary" disabled={!room}
              title={`${localName(c.name, locale)} · ${Math.round(c.size[0] * 100)}×${Math.round(c.size[2] * 100)} cm`} onPress={() => add(c.category)} />
          ))}
        </View>
      </Card>

      {room ? (
        <Card>
          <Heading>{`${room.name}: ${t("furnish.walls")}`}</Heading>
          <Row>
            <Swatch color="#e9ebf2" label={t("furnish.default")} selected={!finish.wallPaint} onPress={() => setLayout((l) => setFinish(l, room.id, { wallPaint: null }))} />
            {WALL_PAINTS.map((p) => <Swatch key={p.id} color={p.color} label={localName(p.name, locale)} selected={finish.wallPaint === p.id} onPress={() => setLayout((l) => setFinish(l, room.id, { wallPaint: p.id }))} />)}
          </Row>
          {finish.wallPaint ? <Body muted>{localName(WALL_PAINTS.find((p) => p.id === finish.wallPaint)!.name, locale)}</Body> : null}
          <Heading>{`${room.name}: ${t("furnish.floor")}`}</Heading>
          <Row>
            <Swatch color="#d9c7a7" label={t("furnish.default")} selected={!finish.floorMaterial} onPress={() => setLayout((l) => setFinish(l, room.id, { floorMaterial: null }))} />
            {FLOOR_MATERIALS.map((p) => <Swatch key={p.id} color={p.color} label={localName(p.name, locale)} selected={finish.floorMaterial === p.id} onPress={() => setLayout((l) => setFinish(l, room.id, { floorMaterial: p.id }))} />)}
          </Row>
          {finish.floorMaterial ? <Body muted>{localName(FLOOR_MATERIALS.find((p) => p.id === finish.floorMaterial)!.name, locale)}</Body> : null}
        </Card>
      ) : null}
      <View style={{ height: 24 }} />
    </Screen>
  );
}

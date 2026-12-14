import { useMemo, useState } from "react";
import { finishColor, FLOOR_MATERIALS, furnitureBoxes, WALL_PAINTS } from "../../design/furniture";
import { formatSquareMetres } from "../../geometry/format";
import { roomAreas } from "../../geometry/math";
import { buildModel } from "../../geometry/mesh";
import { useI18n } from "../../i18n/I18nProvider";
import { errorKey } from "../../planner/errors";
import { floorName } from "../../planner/floors";
import { useLayout, useProjectGeometry } from "../../state/projectModel";
import { FloorPlanView } from "../../three/FloorPlanView";
import { ModelViewer } from "../../three/ModelViewer";
import { Badge, Body, Card, Chips, Heading, Loading, Notice, Row, Screen, Segmented, Toggle } from "../../ui/components";
import type { TabProps } from "../ProjectWorkspace";

/**
 * 3D model (three.js via expo-gl) and 2D floor plan, both from the same PlanGeometry v1. Several storeys are stacked;
 * the customer can show one floor at a time, cut the walls down (dollhouse) and show the furnishing layout.
 */
export function ModelTab({ project }: TabProps) {
  const { t, locale } = useI18n();
  const { geometry, fromServer, error } = useProjectGeometry(project);
  const roomIds = useMemo(() => geometry?.rooms.map((r) => r.id) ?? [], [geometry]);
  const { layout } = useLayout(project.id, roomIds);
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [floor, setFloor] = useState<number | null>(null);
  const [dollhouse, setDollhouse] = useState(false);
  const [furniture, setFurniture] = useState(true);
  const floors = useMemo(() => [...new Set(geometry?.rooms.map((r) => r.floorIndex) ?? [])].sort((a, b) => a - b), [geometry]);
  const shownFloor = floor !== null && floors.includes(floor) ? floor : null;

  const model = useMemo(
    () => (geometry ? buildModel(geometry, { locale, floorIndices: shownFloor === null ? null : [shownFloor], wallCap: dollhouse ? 1.1 : null, extras: furniture ? furnitureBoxes(layout) : [] }) : null),
    [geometry, locale, shownFloor, dollhouse, furniture, layout],
  );
  const sceneOptions = useMemo(() => ({
    finishes: Object.fromEntries(Object.entries(layout.finishes).map(([id, f]) => [id, { wall: finishColor(WALL_PAINTS, f.wallPaint), floor: finishColor(FLOOR_MATERIALS, f.floorMaterial) }])),
  }), [layout.finishes]);
  const planRooms = useMemo(() => {
    const all = geometry?.rooms ?? [];
    const f = shownFloor ?? floors[0];
    return floors.length > 1 ? all.filter((r) => r.floorIndex === f) : all;
  }, [geometry, shownFloor, floors]);

  if (geometry === undefined) return <Loading text={t("common.loading")} />;
  return (
    <Screen>
      {error ? <Notice tone="warn" text={t(errorKey(error))} /> : null}
      {!geometry || !model ? <Body muted>{t("model.empty")}</Body> : (
        <>
          <Segmented value={view} onChange={setView} options={[{ value: "3d", label: t("model.view3d") }, { value: "2d", label: t("model.view2d") }]} />
          {floors.length > 1 ? (
            <Chips<number> value={view === "2d" ? shownFloor ?? floors[0] : shownFloor ?? -999}
              onChange={(v) => setFloor(v === -999 ? null : v)}
              options={[...(view === "3d" ? [{ value: -999, label: t("floor.all") }] : []), ...floors.map((f) => ({ value: f, label: floorName(t, f) }))]} />
          ) : null}
          {view === "3d" ? <ModelViewer model={model} sceneOptions={sceneOptions} cameraKey={`${shownFloor}:${dollhouse}:${geometry.rooms.length}`} /> : <FloorPlanView rooms={planRooms} locale={locale} />}
          {view === "3d" ? (
            <>
              <Body muted>{t("model.hint")}</Body>
              <Toggle label={t("model.dollhouse")} value={dollhouse} onChange={setDollhouse} />
              {layout.items.length ? <Toggle label={t("model.furniture")} value={furniture} onChange={setFurniture} /> : null}
            </>
          ) : null}
          {!fromServer ? <Notice tone="info" text={t("model.fromMeasurements")} /> : null}
          {geometry.rooms.map((r) => {
            const a = roomAreas(r);
            return (
              <Card key={r.id}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Heading>{r.name}</Heading>
                  <Row>
                    {floors.length > 1 ? <Badge text={floorName(t, r.floorIndex)} /> : null}
                    <Badge text={t(`source.${geometry.source}`)} />
                  </Row>
                </Row>
                <Body>{`${t("rooms.floorArea")}: ${formatSquareMetres(a.floorAreaM2, locale)} · ${t("rooms.wallArea")}: ${formatSquareMetres(a.wallAreaM2, locale)}`}</Body>
                {geometry.source !== "MANUAL" ? <Badge text={t("measure.mustCheck")} tone="warn" /> : null}
              </Card>
            );
          })}
        </>
      )}
    </Screen>
  );
}

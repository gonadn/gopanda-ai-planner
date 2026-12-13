import { useEffect, useMemo, useState } from "react";
import type { Project } from "../../api/types";
import { buildModel } from "../../geometry/mesh";
import { manualGeometry, roomFromMeasurements } from "../../geometry/manual";
import { roomAreas } from "../../geometry/math";
import { formatSquareMetres } from "../../geometry/format";
import type { PlanGeometry } from "../../geometry/types";
import { validatePlanGeometry } from "../../geometry/validate";
import { useI18n } from "../../i18n/I18nProvider";
import { errorKey } from "../../planner/errors";
import { usePlanner } from "../../state/PlannerProvider";
import { FloorPlanView } from "../../three/FloorPlanView";
import { ModelViewer } from "../../three/ModelViewer";
import { Badge, Body, Card, Heading, Loading, Notice, Row, Screen, Segmented } from "../../ui/components";
import type { TabProps } from "../ProjectWorkspace";

/** Rooms without captured geometry are drawn from their typed measurements (rectangle). */
function fallbackGeometry(project: Project): PlanGeometry | null {
  const rooms = project.rooms.map((r) => roomFromMeasurements(r.id, r.name, r.measurements, r.floor ?? 0)?.room).filter((r) => r !== undefined);
  return rooms.length ? manualGeometry(rooms, { model: "", os: "", appVersion: "" }) : null;
}

/** 3D model (three.js via expo-gl) and 2D floor plan, both from the same PlanGeometry v1. */
export function ModelTab({ project }: TabProps) {
  const { api } = usePlanner();
  const { t, locale } = useI18n();
  const [server, setServer] = useState<PlanGeometry | null | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [view, setView] = useState<"3d" | "2d">("3d");

  useEffect(() => {
    let alive = true;
    api.model(project.id).then(
      (r) => { if (alive) setServer(r.geometry ? validatePlanGeometry(r.geometry).geometry : null); },
      (e) => { if (alive) { setError(e); setServer(null); } },
    );
    return () => { alive = false; };
  }, [api, project.id, project.updatedAt]);

  const fallback = useMemo(() => fallbackGeometry(project), [project]);
  const geometry = server ?? fallback;
  const model = useMemo(() => (geometry ? buildModel(geometry, { locale }) : null), [geometry, locale]);

  if (server === undefined) return <Loading text={t("common.loading")} />;
  return (
    <Screen>
      {error ? <Notice tone="warn" text={t(errorKey(error))} /> : null}
      {!geometry || !model ? <Body muted>{t("model.empty")}</Body> : (
        <>
          <Segmented value={view} onChange={setView} options={[{ value: "3d", label: t("model.view3d") }, { value: "2d", label: t("model.view2d") }]} />
          {view === "3d" ? <ModelViewer model={model} /> : <FloorPlanView rooms={geometry.rooms} locale={locale} />}
          {view === "3d" ? <Body muted>{t("model.hint")}</Body> : null}
          {!server ? <Notice tone="info" text={t("model.fromMeasurements")} /> : null}
          {geometry.rooms.map((r) => {
            const a = roomAreas(r);
            return (
              <Card key={r.id}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Heading>{r.name}</Heading>
                  <Badge text={t(`source.${geometry.source}`)} />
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

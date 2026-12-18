import { useMemo, useRef, useState } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from "react-native-svg";
import type { Room } from "../../api/types";
import { deviceInfo, submitDrawnRoom } from "../../capture/runCapture";
import {
  addCorner, closeShape, drawnArea, drawnRoomGeometry, emptyDraw, moveCorner, rectangleDraw, segmentLengths, undoCorner,
  type DrawnOpening, type DrawState,
} from "../../design/drawRoom";
import { formatMetres, formatSquareMetres, parseLengthToMm } from "../../geometry/format";
import type { Vec2 } from "../../geometry/types";
import { useI18n } from "../../i18n/I18nProvider";
import { errorKey } from "../../planner/errors";
import { usePlanner } from "../../state/PlannerProvider";
import { Body, Button, Chips, Field, Heading, Notice, Row } from "../../ui/components";
import { useTheme } from "../../ui/ThemeProvider";

interface Window { minX: number; minZ: number; span: number }
const HIT_PX = 24;
const TAP_PX = 8;

function fit(points: readonly Vec2[]): Window {
  if (!points.length) return { minX: -1, minZ: -1, span: 8 };
  const xs = points.map((p) => p[0]);
  const zs = points.map((p) => p[1]);
  const span = Math.max(5, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 2;
  return { minX: (Math.min(...xs) + Math.max(...xs)) / 2 - span / 2, minZ: (Math.min(...zs) + Math.max(...zs)) / 2 - span / 2, span };
}

/**
 * Draw a room on a 10 cm grid: tap corners (walls snap to straight when nearly so), tap the first corner to close,
 * drag a corner to move it, then add doors and windows per wall. Saved as MANUAL PlanGeometry through the normal
 * capture upload, so the server derives UNCONFIRMED measurements like for a scan.
 */
export function DrawRoomEditor({ room, onSaved, onCancel }: { room: Room; onSaved: (r: Room) => void; onCancel: () => void }) {
  const { colors } = useTheme();
  const { api } = usePlanner();
  const { t, locale } = useI18n();
  const [draw, setDraw] = useState<DrawState>(() => rectangleDraw(4, 3));
  const [win, setWin] = useState<Window>(() => fit(rectangleDraw(4, 3).points));
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState("2400");
  const [rectW, setRectW] = useState("4");
  const [rectL, setRectL] = useState("3");
  const [openings, setOpenings] = useState<(DrawnOpening & { key: string })[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const size = Math.min(width, 380);
  const scale = size > 0 ? size / win.span : 1;
  const live = useRef({ draw, win, scale });
  live.current = { draw, win, scale };
  const gesture = useRef<{ corner: number | null; x: number; y: number; moved: boolean }>({ corner: null, x: 0, y: 0, moved: false });
  const toPlan = (sx: number, sy: number, w: Window, s: number): Vec2 => [w.minX + sx / s, w.minZ + sy / s];
  const toScreen = (p: Vec2): [number, number] => [(p[0] - win.minX) * scale, (p[1] - win.minZ) * scale];

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { draw: d, win: w, scale: s } = live.current;
          const x = e.nativeEvent.locationX;
          const y = e.nativeEvent.locationY;
          const corner = d.points.findIndex((p) => Math.hypot((p[0] - w.minX) * s - x, (p[1] - w.minZ) * s - y) <= HIT_PX);
          // The first corner of an open shape closes it on tap, so it is only dragged once the room is closed.
          gesture.current = { corner: corner >= 0 && (d.closed || corner > 0 || d.points.length < 3) ? corner : null, x, y, moved: false };
        },
        onPanResponderMove: (_e, g) => {
          const { win: w, scale: s } = live.current;
          if (Math.hypot(g.dx, g.dy) > TAP_PX) gesture.current.moved = true;
          const c = gesture.current.corner;
          if (c === null || !gesture.current.moved) return;
          setDraw((d) => moveCorner(d, c, toPlan(gesture.current.x + g.dx, gesture.current.y + g.dy, w, s)));
        },
        onPanResponderRelease: () => {
          const { win: w, scale: s } = live.current;
          const g = gesture.current;
          if (g.moved) return;
          setDraw((d) => addCorner(d, toPlan(g.x, g.y, w, s)));
        },
      }),
    [],
  );

  const pts = draw.points.map(toScreen);
  const lengths = segmentLengths(draw.points, draw.closed);
  const wallCount = draw.closed ? draw.points.length : 0;
  const grid: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
  if (size > 0) {
    for (let v = Math.ceil(win.minX * 2) / 2; v <= win.minX + win.span; v += 0.5) grid.push({ x1: (v - win.minX) * scale, y1: 0, x2: (v - win.minX) * scale, y2: size, major: Math.abs(v - Math.round(v)) < 1e-6 });
    for (let v = Math.ceil(win.minZ * 2) / 2; v <= win.minZ + win.span; v += 0.5) grid.push({ x1: 0, y1: (v - win.minZ) * scale, x2: size, y2: (v - win.minZ) * scale, major: Math.abs(v - Math.round(v)) < 1e-6 });
  }

  const startRect = () => {
    const w = parseLengthToMm(`${rectW} m`);
    const l = parseLengthToMm(`${rectL} m`);
    if (!w || !l) return setError(t("measure.invalid"));
    const d = rectangleDraw(w / 1000, l / 1000);
    setDraw(d);
    setWin(fit(d.points));
    setOpenings([]);
    setError(null);
  };

  const save = async () => {
    const h = parseLengthToMm(height);
    if (!h) return setError(t("draw.heightInvalid"));
    const result = drawnRoomGeometry({ id: room.id, name: room.name, floorIndex: room.floor ?? 0, points: draw.points, ceilingHeightMm: h, openings }, deviceInfo());
    if (!result.ok) return setError(t(result.error));
    setError(null);
    setBusy(true);
    try {
      onSaved(await submitDrawnRoom(api, room.id, result.geometry));
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const openingLine = (o: DrawnOpening) => {
    const a = draw.points[o.wallIndex];
    const b = draw.points[(o.wallIndex + 1) % draw.points.length];
    const len = lengths[o.wallIndex];
    if (!a || !b || !len) return null;
    const w = Math.min(len, o.widthMm / 1000);
    const off = o.offsetMm !== undefined ? o.offsetMm / 1000 : (len - w) / 2;
    const d: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    return [toScreen([a[0] + d[0] * off, a[1] + d[1] * off]), toScreen([a[0] + d[0] * (off + w), a[1] + d[1] * (off + w)])];
  };

  return (
    <View style={{ gap: 8 }}>
      <Body muted>{t("draw.hint")}</Body>
      <View style={{ height: size || 300, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} {...responder.panHandlers}>
        {size > 0 ? (
          <Svg width={size} height={size}>
            {grid.map((g, i) => <Line key={i} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke={g.major ? "#d0d4e2" : "#eceef4"} strokeWidth={1} />)}
            {draw.closed && pts.length >= 3 ? <Polygon points={pts.map((p) => p.join(",")).join(" ")} fill={colors.brandSoft} stroke={colors.text} strokeWidth={3} /> : null}
            {!draw.closed && pts.length >= 2 ? <Polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={colors.text} strokeWidth={3} /> : null}
            {openings.map((o) => {
              const l = openingLine(o);
              return l ? <Line key={o.key} x1={l[0][0]} y1={l[0][1]} x2={l[1][0]} y2={l[1][1]} stroke={o.type === "DOOR" ? "#9c6b3f" : "#3a8ee6"} strokeWidth={6} /> : null;
            })}
            {lengths.map((len, i) => {
              const a = pts[i];
              const b = pts[(i + 1) % pts.length];
              return <SvgText key={`l${i}`} x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2 - 6} fontSize={11} fontWeight="700" fill={colors.brand} textAnchor="middle">{`${draw.closed ? `${i + 1}: ` : ""}${formatMetres(len, locale)}`}</SvgText>;
            })}
            {pts.map((p, i) => <Circle key={`c${i}`} cx={p[0]} cy={p[1]} r={i === 0 && !draw.closed ? 9 : 6} fill={i === 0 ? colors.brand : "#fff"} stroke={colors.brand} strokeWidth={2} />)}
          </Svg>
        ) : null}
      </View>
      <Row>
        <Button small kind="secondary" title={t("draw.undo")} disabled={!draw.points.length} onPress={() => setDraw(undoCorner)} />
        {!draw.closed ? <Button small kind="secondary" title={t("draw.close")} disabled={draw.points.length < 3} onPress={() => setDraw(closeShape)} /> : null}
        <Button small kind="secondary" title={t("draw.reset")} onPress={() => { setDraw(emptyDraw()); setOpenings([]); }} />
        <Button small kind="ghost" title={t("draw.zoomOut")} onPress={() => setWin((w) => ({ minX: w.minX - w.span * 0.15, minZ: w.minZ - w.span * 0.15, span: Math.min(60, w.span * 1.3) }))} />
        <Button small kind="ghost" title={t("draw.zoomIn")} onPress={() => setWin((w) => ({ minX: w.minX + w.span * 0.1, minZ: w.minZ + w.span * 0.1, span: Math.max(2, w.span * 0.8) }))} />
      </Row>
      <Row style={{ alignItems: "flex-end" }}>
        <Field label={t("draw.rectWidth")} value={rectW} onChangeText={setRectW} keyboardType="decimal-pad" style={{ minWidth: 80 }} />
        <Field label={t("draw.rectLength")} value={rectL} onChangeText={setRectL} keyboardType="decimal-pad" style={{ minWidth: 80 }} />
        <Button small kind="secondary" title={t("draw.rect")} onPress={startRect} />
      </Row>
      <Body>{`${t("draw.area")}: ${formatSquareMetres(drawnArea(draw.points), locale)}`}</Body>
      <Field label={t("draw.height")} value={height} onChangeText={setHeight} keyboardType="decimal-pad" />

      {wallCount ? (
        <View style={{ gap: 8 }}>
          <Heading>{t("draw.openings")}</Heading>
          {openings.map((o) => (
            <View key={o.key} style={{ gap: 6 }}>
              <Body style={{ fontWeight: "600" }}>{t(o.type === "DOOR" ? "measure.DOOR" : "measure.WINDOW")}</Body>
              <Chips value={o.wallIndex} onChange={(v) => v !== null && setOpenings((l) => l.map((x) => (x.key === o.key ? { ...x, wallIndex: v } : x)))}
                options={Array.from({ length: wallCount }, (_, i) => ({ value: i, label: t("draw.wall", { n: i + 1 }) }))} />
              <Row>
                <Field label={`${t("measure.width")} (mm)`} defaultValue={String(o.widthMm)} keyboardType="decimal-pad" style={{ minWidth: 100 }}
                  onEndEditing={(e) => { const v = parseLengthToMm(e.nativeEvent.text); if (v) setOpenings((l) => l.map((x) => (x.key === o.key ? { ...x, widthMm: v } : x))); }} />
                <Field label={`${t("measure.height")} (mm)`} defaultValue={String(o.heightMm)} keyboardType="decimal-pad" style={{ minWidth: 100 }}
                  onEndEditing={(e) => { const v = parseLengthToMm(e.nativeEvent.text); if (v) setOpenings((l) => l.map((x) => (x.key === o.key ? { ...x, heightMm: v } : x))); }} />
                <Button small kind="ghost" title={t("common.delete")} onPress={() => setOpenings((l) => l.filter((x) => x.key !== o.key))} />
              </Row>
            </View>
          ))}
          <Row>
            <Button small kind="secondary" title={t("draw.addDoor")} onPress={() => setOpenings((l) => [...l, { key: `${Date.now()}d`, wallIndex: 0, type: "DOOR", widthMm: 900, heightMm: 2100 }])} />
            <Button small kind="secondary" title={t("draw.addWindow")} onPress={() => setOpenings((l) => [...l, { key: `${Date.now()}w`, wallIndex: Math.min(2, wallCount - 1), type: "WINDOW", widthMm: 1200, heightMm: 1200, sillMm: 900 }])} />
          </Row>
        </View>
      ) : null}
      {error ? <Notice tone="danger" text={error} /> : null}
      <Button title={t("draw.save")} onPress={save} busy={busy} disabled={!draw.closed} />
      <Button small kind="ghost" title={t("common.cancel")} onPress={onCancel} />
    </View>
  );
}

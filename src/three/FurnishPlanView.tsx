import { Fragment, useMemo, useRef, useState } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import Svg, { Line, Path, Polygon, Text as SvgText } from "react-native-svg";
import { footprint, pointInPolygon, type FurnitureItem } from "../design/furniture";
import { planToScreen, screenToPlan, toFloorPlan, type PlanTransform } from "../geometry/floorplan";
import type { PlanRoom, Vec2 } from "../geometry/types";
import { useTheme } from "../ui/ThemeProvider";

/**
 * Top-view furnishing editor on the shared 2D floor plan. Tap a piece to select it, drag it to move it; tap empty
 * floor to deselect. Plan x → screen x and plan z → screen y share one scale, so a drag of d pixels is d / scale
 * metres. Rooms are filled with their floor finish.
 */
export function FurnishPlanView({ rooms, items, selectedId, floorColors, outsideIds, labels, onSelect, onMove, locale, height = 380 }: {
  rooms: PlanRoom[];
  items: FurnitureItem[];
  selectedId: string | null;
  floorColors: Record<string, string | null>;
  outsideIds: ReadonlySet<string>;
  labels: Record<string, string>;
  onSelect: (id: string | null) => void;
  onMove: (id: string, position: Vec2) => void;
  locale: string;
  height?: number;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const plan = useMemo(() => (width > 0 ? toFloorPlan(rooms, { width, height, padding: 28, locale }) : null), [rooms, width, height, locale]);
  const live = useRef<{ t: PlanTransform | null; items: FurnitureItem[]; onSelect: typeof onSelect; onMove: typeof onMove }>({ t: null, items, onSelect, onMove });
  live.current = { t: plan?.transform ?? null, items, onSelect, onMove };
  const drag = useRef<{ id: string; start: Vec2 } | null>(null);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { t, items: list, onSelect: select } = live.current;
          if (!t) return;
          const p = screenToPlan(t, e.nativeEvent.locationX, e.nativeEvent.locationY);
          // Topmost first (drawn last), and a small item wins over a rug it stands on.
          const hit = [...list].reverse().find((i) => pointInPolygon(p, footprint(i)));
          drag.current = hit ? { id: hit.id, start: [hit.position[0], hit.position[1]] } : null;
          select(hit?.id ?? null);
        },
        onPanResponderMove: (_e, g) => {
          const { t, onMove: move } = live.current;
          const d = drag.current;
          if (!t || !d) return;
          move(d.id, [d.start[0] + g.dx / t.scale, d.start[1] + g.dy / t.scale]);
        },
        onPanResponderRelease: () => { drag.current = null; },
      }),
    [],
  );

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const t = plan?.transform;
  return (
    <View style={{ height, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border }} onLayout={onLayout} {...responder.panHandlers}>
      {plan && t ? (
        <Svg width={width} height={height}>
          {plan.rooms.map((r) => <Path key={r.id} d={r.path} fill={floorColors[r.id] ?? colors.brandSoft} stroke="none" />)}
          {plan.walls.map((w) => <Line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={colors.text} strokeWidth={w.thickness} strokeLinecap="square" />)}
          {plan.openings.map((o) => (
            <Line key={o.id} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.type === "DOOR" ? "#9c6b3f" : o.type === "WINDOW" ? "#3a8ee6" : "#ffffff"} strokeWidth={5} />
          ))}
          {items.map((i) => {
            const pts = footprint(i).map(([x, z]) => planToScreen(t, x, z));
            const selected = i.id === selectedId;
            const outside = outsideIds.has(i.id);
            const [cx, cy] = planToScreen(t, i.position[0], i.position[1]);
            const big = Math.min(i.size[0], i.size[2]) * t.scale > 26;
            return (
              <Fragment key={i.id}>
                <Polygon points={pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ")} fill={i.color} fillOpacity={i.size[1] < 0.05 ? 0.55 : 0.9}
                  stroke={selected ? colors.brand : outside ? colors.danger : "#3a3f55"} strokeWidth={selected ? 3 : 1} strokeDasharray={outside && !selected ? "4 3" : undefined} />
                {big ? <SvgText x={cx} y={cy + 4} fontSize={10} fontWeight="700" fill={colors.text} textAnchor="middle">{labels[i.id] ?? ""}</SvgText> : null}
              </Fragment>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}


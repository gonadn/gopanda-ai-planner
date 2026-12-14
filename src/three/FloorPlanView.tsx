import { useMemo, useState } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import Svg, { G, Line, Path, Text as SvgText } from "react-native-svg";
import { toFloorPlan } from "../geometry/floorplan";
import type { PlanRoom } from "../geometry/types";
import { useTheme } from "../ui/ThemeProvider";

/** 2D floor plan (top view) with wall lengths, doors (brown) and windows (blue). Same geometry as the 3D view. */
export function FloorPlanView({ rooms, locale, height = 360 }: { rooms: PlanRoom[]; locale: string; height?: number }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const plan = useMemo(() => (width > 0 ? toFloorPlan(rooms, { width, height, padding: 36, locale }) : null), [rooms, width, height, locale]);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  return (
    <View style={{ height, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border }} onLayout={onLayout}>
      {plan ? (
        <Svg width={width} height={height}>
          {plan.rooms.map((r) => (
            <Path key={r.id} d={r.path} fill={colors.brandSoft} stroke="none" />
          ))}
          {plan.walls.map((w) => (
            <Line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={colors.text} strokeWidth={w.thickness} strokeLinecap="square" />
          ))}
          {plan.openings.map((o) => (
            <Line key={o.id} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.type === "DOOR" ? colors.door : o.type === "WINDOW" ? colors.window : colors.card} strokeWidth={5} />
          ))}
          {plan.walls.map((w) => (
            <G key={`${w.id}-label`} transform={`rotate(${w.labelAngle.toFixed(1)} ${w.labelX.toFixed(1)} ${w.labelY.toFixed(1)})`}>
              <SvgText x={w.labelX} y={w.labelY + 4} fontSize={11} fontWeight="700" fill={colors.text} textAnchor="middle">{w.label}</SvgText>
            </G>
          ))}
          {plan.rooms.map((r) => (
            <SvgText key={`${r.id}-name`} x={r.labelX} y={r.labelY} fontSize={12} fill={colors.accent} textAnchor="middle">{r.label}</SvgText>
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

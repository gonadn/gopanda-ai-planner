import { useMemo, useRef, useState } from "react";
import { Image, PanResponder, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { clampMask, type MaskRect } from "../../design/styles";
import type { Palette } from "../../ui/theme";
import { useThemedStyles } from "../../ui/ThemeProvider";

/** Photo with a drag-to-mark rectangle (0..1 of the photo) telling the AI what to replace. */
export function MaskPicker({ uri, mask, onChange, height = 240 }: { uri: string; mask: MaskRect | null; onChange: (m: MaskRect | null) => void; height?: number }) {
  const s = useThemedStyles(makeStyles);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const sizeRef = useRef(size);
  const start = useRef<{ x: number; y: number } | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { w, h } = sizeRef.current;
          if (w > 0 && h > 0) start.current = { x: e.nativeEvent.locationX / w, y: e.nativeEvent.locationY / h };
        },
        onPanResponderMove: (_e, g) => {
          const { w, h } = sizeRef.current;
          const a = start.current;
          if (!a || w <= 0 || h <= 0) return;
          const bx = a.x + g.dx / w;
          const by = a.y + g.dy / h;
          onChangeRef.current(clampMask({ x: Math.min(a.x, bx), y: Math.min(a.y, by), w: Math.abs(bx - a.x), h: Math.abs(by - a.y) }));
        },
        onPanResponderRelease: () => { start.current = null; },
      }),
    [],
  );
  const onLayout = (e: LayoutChangeEvent) => {
    sizeRef.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
    setSize(sizeRef.current);
  };
  return (
    <View style={[s.wrap, { height }]} onLayout={onLayout} {...responder.panHandlers}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
      {mask && mask.w > 0.01 && mask.h > 0.01 ? (
        <View pointerEvents="none" style={[s.rect, { left: mask.x * size.w, top: mask.y * size.h, width: mask.w * size.w, height: mask.h * size.h }]} />
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { borderRadius: 12, overflow: "hidden", backgroundColor: "#e8e9ef" },
    rect: { position: "absolute", borderWidth: 2, borderColor: c.brand, backgroundColor: "rgba(0,28,156,0.18)" },
  });

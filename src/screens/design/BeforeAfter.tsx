import { useMemo, useRef, useState } from "react";
import { Image, PanResponder, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import type { Palette } from "../../ui/theme";
import { useThemedStyles } from "../../ui/ThemeProvider";

/**
 * Before/after comparison: the "after" picture fills the frame, the "before" picture is revealed from the left up to
 * a handle the customer drags. With no "before" it simply shows the "after" picture.
 */
export function BeforeAfter({ before, after, beforeLabel, afterLabel, height = 260 }: { before: string | null; after: string; beforeLabel: string; afterLabel: string; height?: number }) {
  const s = useThemedStyles(makeStyles);
  const [width, setWidth] = useState(0);
  const [split, setSplit] = useState(0.5);
  const widthRef = useRef(0);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => widthRef.current > 0 && setSplit(Math.min(1, Math.max(0, e.nativeEvent.locationX / widthRef.current))),
        onPanResponderMove: (e) => widthRef.current > 0 && setSplit(Math.min(1, Math.max(0, e.nativeEvent.locationX / widthRef.current))),
      }),
    [],
  );
  const onLayout = (e: LayoutChangeEvent) => {
    widthRef.current = e.nativeEvent.layout.width;
    setWidth(e.nativeEvent.layout.width);
  };
  return (
    <View style={[s.wrap, { height }]} onLayout={onLayout} {...(before ? responder.panHandlers : {})}>
      <Image source={{ uri: after }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      {before && width > 0 ? (
        <>
          <View pointerEvents="none" style={[s.clip, { width: width * split }]}>
            <Image source={{ uri: before }} style={{ width, height }} resizeMode="cover" />
          </View>
          <View pointerEvents="none" style={[s.handle, { left: width * split - 1 }]}>
            <View style={s.knob} />
          </View>
          <Text style={[s.tag, { left: 8 }]}>{beforeLabel}</Text>
          <Text style={[s.tag, { right: 8 }]}>{afterLabel}</Text>
        </>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { borderRadius: 12, overflow: "hidden", backgroundColor: "#e8e9ef" },
    clip: { position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden" },
    handle: { position: "absolute", top: 0, bottom: 0, width: 2, backgroundColor: c.card, alignItems: "center", justifyContent: "center" },
    knob: { width: 28, height: 28, borderRadius: 14, backgroundColor: c.card, borderWidth: 2, borderColor: c.brand },
    tag: { position: "absolute", bottom: 8, backgroundColor: "rgba(0,0,0,0.55)", color: "#fff", fontSize: 12, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  });

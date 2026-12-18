import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import { Canvas, useFrame, useThree } from "@react-three/fiber/native";
import type * as THREE from "three";
import type { ModelSpec } from "../geometry/mesh";
import { buildScene } from "./buildScene";
import { applyOrbit, initialOrbit, projectLabels, rotateOrbit, zoomOrbit, type Orbit } from "./orbit";
import type { Palette } from "../ui/theme";
import { useTheme, useThemedStyles } from "../ui/ThemeProvider";

/** The 3D background follows the theme, also when it changes while the view is open. */
function Background({ color }: { color: number }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => { gl.setClearColor(color); }, [gl, color]);
  return null;
}

const FOV = 50;

/** Keeps the r3f camera on the orbit state (camera control lives outside the canvas, in React state). */
function CameraRig({ orbit }: { orbit: Orbit }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useFrame(() => applyOrbit(camera, orbit));
  return null;
}

function Scene({ model }: { model: ModelSpec }) {
  const group = useMemo(() => buildScene(model), [model]);
  useEffect(() => () => {
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose?.();
    });
  }, [group]);
  return <primitive object={group} />;
}

const distance = (e: GestureResponderEvent) => {
  const t = e.nativeEvent.touches;
  if (t.length < 2) return 0;
  return Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
};

/**
 * 3D model from PlanGeometry: expo-gl + @react-three/fiber/native. One finger orbits, two fingers zoom. Wall lengths
 * are drawn as native text projected with the same camera maths (src/three/orbit.ts), so labels stay crisp.
 */
export function ModelViewer({ model, height = 380 }: { model: ModelSpec; height?: number }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [orbit, setOrbit] = useState<Orbit>(() => initialOrbit(model));
  const [size, setSize] = useState({ width: 0, height: 0 });
  const start = useRef<{ orbit: Orbit; pinch: number }>({ orbit, pinch: 0 });
  useEffect(() => setOrbit(initialOrbit(model)), [model]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          setOrbit((o) => {
            start.current = { orbit: o, pinch: distance(e) };
            return o;
          });
        },
        onPanResponderMove: (e, g) => {
          const pinch = distance(e);
          if (pinch > 0) {
            if (start.current.pinch === 0) start.current = { ...start.current, pinch };
            setOrbit(zoomOrbit(start.current.orbit, pinch / start.current.pinch));
          } else {
            setOrbit(rotateOrbit(start.current.orbit, g.dx, g.dy));
          }
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );

  const labels = useMemo(() => projectLabels(model.labels, orbit, size.width, size.height, FOV), [model, orbit, size]);
  const onLayout = (e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });

  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout} {...responder.panHandlers}>
      <Canvas camera={{ fov: FOV, near: 0.05, far: 500 }}>
        <Background color={colors.scene} />
        <ambientLight intensity={0.75} />
        <directionalLight position={[6, 10, 4]} intensity={0.9} />
        <hemisphereLight args={[0xffffff, 0xd9c7a7, 0.35]} />
        <CameraRig orbit={orbit} />
        <Scene model={model} />
      </Canvas>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {labels.map((l) => (
          <Text key={l.id} style={[styles.label, { left: l.x - 32, top: l.y - 10 }]}>{l.text}</Text>
        ))}
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) => StyleSheet.create({
  wrap: { borderRadius: 12, overflow: "hidden", backgroundColor: c.sceneCss, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  label: { position: "absolute", width: 64, textAlign: "center", fontSize: 11, fontWeight: "700", color: c.text, backgroundColor: c.labelBg, borderRadius: 4, overflow: "hidden" },
});

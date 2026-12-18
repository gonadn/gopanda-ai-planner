import React from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import type { Palette, Tone } from "./theme";
import { useTheme, useThemedStyles } from "./ThemeProvider";

export function Screen({ children, scroll = true, style }: { children: React.ReactNode; scroll?: boolean; style?: ViewStyle }) {
  const styles = useUiStyles();
  if (!scroll) return <View style={[styles.screen, style]}>{children}</View>;
  return (
    <ScrollView style={styles.screenScroll} contentContainerStyle={[styles.screen, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={useUiStyles().title}>{children}</Text>;
}

export function Heading({ children }: { children: React.ReactNode }) {
  return <Text style={useUiStyles().heading}>{children}</Text>;
}

export function Body({ children, muted, style }: { children: React.ReactNode; muted?: boolean; style?: object }) {
  const styles = useUiStyles();
  return <Text style={[styles.body, muted && styles.muted, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[useUiStyles().card, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = "primary", disabled, busy, small }: { title: string; onPress: () => void; kind?: "primary" | "secondary" | "danger" | "ghost"; disabled?: boolean; busy?: boolean; small?: boolean }) {
  const styles = useUiStyles();
  const { colors } = useTheme();
  const palette = kind === "primary" ? styles.btnPrimary : kind === "danger" ? styles.btnDanger : kind === "ghost" ? styles.btnGhost : styles.btnSecondary;
  const filled = kind === "primary" || kind === "danger";
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [styles.btn, small && styles.btnSmall, palette, (disabled || busy) && styles.disabled, pressed && styles.pressed]}>
      {busy ? <ActivityIndicator color={filled ? colors.onBrand : colors.accent} /> : <Text style={[styles.btnText, filled ? styles.btnTextLight : styles.btnTextDark]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string | null }) {
  const styles = useUiStyles();
  const { colors, scheme } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} keyboardAppearance={scheme} selectionColor={colors.accent} {...props} style={[styles.input, props.multiline && styles.inputMulti, props.style]} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const styles = useUiStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.toggle}>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.brand, false: colors.border }} />
    </View>
  );
}

export function Badge({ text, tone = "neutral" }: { text: string; tone?: Tone }) {
  const styles = useUiStyles();
  const c = useTheme().tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      <Text style={[styles.badgeText, { color: c.fg }]}>{text}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[useUiStyles().row, style]}>{children}</View>;
}

export function Notice({ text, tone = "info" }: { text: string; tone?: Tone }) {
  const styles = useUiStyles();
  const c = useTheme().tones[tone];
  return (
    <View style={[styles.notice, { backgroundColor: c.bg, borderColor: c.fg }]}>
      <Text style={[styles.body, { color: c.fg }]}>{text}</Text>
    </View>
  );
}

export function Loading({ text }: { text?: string }) {
  const styles = useUiStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.accent} />
      {text ? <Text style={styles.muted}>{text}</Text> : null}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const styles = useUiStyles();
  return (
    <View style={styles.segmented}>
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} style={[styles.segment, o.value === value && styles.segmentActive]} accessibilityRole="button" accessibilityState={{ selected: o.value === value }}>
          <Text style={[styles.segmentText, o.value === value && styles.segmentTextActive]} numberOfLines={1}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screenScroll: { flex: 1, backgroundColor: c.bg },
    screen: { padding: 16, gap: 12, backgroundColor: c.bg, flexGrow: 1 },
    title: { fontSize: 24, fontWeight: "700", color: c.text },
    heading: { fontSize: 17, fontWeight: "700", color: c.text },
    body: { fontSize: 15, color: c.text, lineHeight: 21 },
    muted: { color: c.muted },
    card: { backgroundColor: c.card, borderRadius: 12, padding: 14, gap: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
    btn: { minHeight: 46, borderRadius: 10, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
    btnSmall: { minHeight: 36, paddingHorizontal: 12 },
    btnPrimary: { backgroundColor: c.brand },
    btnSecondary: { backgroundColor: c.brandSoft },
    btnDanger: { backgroundColor: c.dangerFill },
    btnGhost: { backgroundColor: "transparent" },
    btnText: { fontSize: 15, fontWeight: "600" },
    btnTextLight: { color: c.onBrand },
    btnTextDark: { color: c.accent },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.8 },
    field: { gap: 4 },
    label: { fontSize: 13, fontWeight: "600", color: c.muted },
    input: { backgroundColor: c.input, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: c.text },
    inputMulti: { minHeight: 96, textAlignVertical: "top" },
    error: { color: c.danger, fontSize: 13 },
    toggle: { flexDirection: "row", alignItems: "center", gap: 8 },
    badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
    badgeText: { fontSize: 12, fontWeight: "600" },
    row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
    notice: { borderLeftWidth: 4, borderRadius: 8, padding: 10 },
    loading: { padding: 24, alignItems: "center", gap: 8 },
    segmented: { flexDirection: "row", backgroundColor: c.brandSoft, borderRadius: 10, padding: 3 },
    segment: { flex: 1, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 8, alignItems: "center" },
    segmentActive: { backgroundColor: c.card },
    segmentText: { fontSize: 13, color: c.accent },
    segmentTextActive: { fontWeight: "700" },
    chips: { gap: 6, paddingVertical: 2 },
    chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
    chipActive: { backgroundColor: c.brand, borderColor: c.brand },
    chipText: { fontSize: 13, color: c.text, fontWeight: "600" },
    chipTextActive: { color: c.onBrand },
    swatch: { borderWidth: 1, borderColor: c.border },
    swatchSelected: { borderWidth: 3, borderColor: c.brand },
  });

/** The shared styles for the current theme (screens use screenScroll / screen for their own ScrollViews). */
export function useUiStyles() {
  return useThemedStyles(makeStyles);
}

/** Horizontally scrolling pill choices; tap the selected one again to clear it when `clearable`. */
export function Chips<T extends string | number>({ options, value, onChange, clearable }: { options: { value: T; label: string }[]; value: T | null; onChange: (v: T | null) => void; clearable?: boolean }) {
  const styles = useUiStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={String(o.value)} onPress={() => onChange(active && clearable ? null : o.value)} style={[styles.chip, active && styles.chipActive]} accessibilityRole="button" accessibilityState={{ selected: active }}>
            <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Colour dot; ringed when selected. */
export function Swatch({ color, selected, onPress, label, size = 32 }: { color: string; selected?: boolean; onPress: () => void; label: string; size?: number }) {
  const styles = useUiStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: Boolean(selected) }}
      style={[styles.swatch, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }, selected && styles.swatchSelected]} />
  );
}


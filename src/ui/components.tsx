import React from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { colors, toneColors, type Tone } from "./theme";

export function Screen({ children, scroll = true, style }: { children: React.ReactNode; scroll?: boolean; style?: ViewStyle }) {
  if (!scroll) return <View style={[styles.screen, style]}>{children}</View>;
  return (
    <ScrollView style={styles.screenScroll} contentContainerStyle={[styles.screen, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Heading({ children }: { children: React.ReactNode }) {
  return <Text style={styles.heading}>{children}</Text>;
}

export function Body({ children, muted, style }: { children: React.ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[styles.body, muted && styles.muted, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = "primary", disabled, busy, small }: { title: string; onPress: () => void; kind?: "primary" | "secondary" | "danger" | "ghost"; disabled?: boolean; busy?: boolean; small?: boolean }) {
  const palette = kind === "primary" ? styles.btnPrimary : kind === "danger" ? styles.btnDanger : kind === "ghost" ? styles.btnGhost : styles.btnSecondary;
  const text = kind === "primary" || kind === "danger" ? styles.btnTextLight : styles.btnTextDark;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [styles.btn, small && styles.btnSmall, palette, (disabled || busy) && styles.disabled, pressed && styles.pressed]}>
      {busy ? <ActivityIndicator color={kind === "primary" ? "#fff" : colors.brand} /> : <Text style={[styles.btnText, text]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string | null }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.multiline && styles.inputMulti, props.style]} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.brand, false: colors.border }} />
    </View>
  );
}

export function Badge({ text, tone = "neutral" }: { text: string; tone?: Tone }) {
  const c = toneColors[tone];
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      <Text style={[styles.badgeText, { color: c.fg }]}>{text}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Notice({ text, tone = "info" }: { text: string; tone?: Tone }) {
  const c = toneColors[tone];
  return (
    <View style={[styles.notice, { backgroundColor: c.bg, borderColor: c.fg }]}>
      <Text style={[styles.body, { color: c.fg }]}>{text}</Text>
    </View>
  );
}

export function Loading({ text }: { text?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.brand} />
      {text ? <Text style={styles.muted}>{text}</Text> : null}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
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

/** Horizontally scrolling pill choices; tap the selected one again to clear it when `clearable`. */
export function Chips<T extends string | number>({ options, value, onChange, clearable }: { options: { value: T; label: string }[]; value: T | null; onChange: (v: T | null) => void; clearable?: boolean }) {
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
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: Boolean(selected) }}
      style={[styles.swatch, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }, selected && styles.swatchSelected]} />
  );
}

export const styles = StyleSheet.create({
  screenScroll: { flex: 1, backgroundColor: colors.bg },
  screen: { padding: 16, gap: 12, backgroundColor: colors.bg, flexGrow: 1 },
  title: { fontSize: 24, fontWeight: "700", color: colors.text },
  heading: { fontSize: 17, fontWeight: "700", color: colors.text },
  body: { fontSize: 15, color: colors.text, lineHeight: 21 },
  muted: { color: colors.muted },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, gap: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  btn: { minHeight: 46, borderRadius: 10, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  btnSmall: { minHeight: 36, paddingHorizontal: 12 },
  btnPrimary: { backgroundColor: colors.brand },
  btnSecondary: { backgroundColor: colors.brandSoft },
  btnDanger: { backgroundColor: colors.danger },
  btnGhost: { backgroundColor: "transparent" },
  btnText: { fontSize: 15, fontWeight: "600" },
  btnTextLight: { color: "#fff" },
  btnTextDark: { color: colors.brand },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  field: { gap: 4 },
  label: { fontSize: 13, fontWeight: "600", color: colors.muted },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text },
  inputMulti: { minHeight: 96, textAlignVertical: "top" },
  error: { color: colors.danger, fontSize: 13 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
  badgeText: { fontSize: 12, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  notice: { borderLeftWidth: 4, borderRadius: 8, padding: 10 },
  loading: { padding: 24, alignItems: "center", gap: 8 },
  segmented: { flexDirection: "row", backgroundColor: colors.brandSoft, borderRadius: 10, padding: 3 },
  segment: { flex: 1, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 8, alignItems: "center" },
  segmentActive: { backgroundColor: colors.card },
  segmentText: { fontSize: 13, color: colors.brand },
  segmentTextActive: { fontWeight: "700" },
  chips: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 13, color: colors.text, fontWeight: "600" },
  chipTextActive: { color: "#fff" },
  swatch: { borderWidth: 1, borderColor: colors.border },
  swatchSelected: { borderWidth: 3, borderColor: colors.brand },
});

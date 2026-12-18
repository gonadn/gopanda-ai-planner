// Language and theme pickers, same design as gopanda-mobile src/components/CustomerPreferences (2026-12-13):
// a "🇳🇴 Norsk ⌄" pill and a theme icon pill, each opening a small menu (Lys / Mørk / System).
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../i18n/I18nProvider";
import type { Locale } from "../i18n/strings";
import type { Palette, ThemeMode } from "./theme";
import { useTheme, useThemedStyles } from "./ThemeProvider";

export function Preferences() {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { colors, mode, setMode } = useTheme();
  const { t, locale, setLocale } = useI18n();
  const [menu, setMenu] = useState<"language" | "theme" | null>(null);
  const rows: { value: string; label: string }[] = menu === "language"
    ? [{ value: "nb", label: "🇳🇴 Norsk bokmål" }, { value: "en", label: "🇬🇧 English" }]
    : [{ value: "light", label: t("theme.light") }, { value: "dark", label: t("theme.dark") }, { value: "system", label: t("theme.system") }];
  const current = menu === "language" ? locale : mode;
  const themeIcon = mode === "dark" ? "moon-outline" : mode === "light" ? "sunny-outline" : "phone-portrait-outline";
  return (
    <>
      <View style={styles.row}>
        <Pressable style={styles.button} onPress={() => setMenu("language")} accessibilityRole="button" accessibilityLabel={t("prefs.language")} accessibilityState={{ expanded: menu === "language" }}>
          <Text style={styles.label}>{locale === "nb" ? "🇳🇴 Norsk" : "🇬🇧 English"}</Text>
          <Ionicons name="chevron-down" size={14} color={colors.muted} />
        </Pressable>
        <Pressable style={styles.button} onPress={() => setMenu("theme")} accessibilityRole="button" accessibilityLabel={t("prefs.theme")} accessibilityState={{ expanded: menu === "theme" }}>
          <Ionicons name={themeIcon} size={19} color={colors.text} />
          <Ionicons name="chevron-down" size={14} color={colors.muted} />
        </Pressable>
      </View>
      <Modal visible={menu !== null} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable style={[styles.backdrop, { paddingTop: insets.top + 66 }]} onPress={() => setMenu(null)} accessibilityLabel={t("prefs.close")}>
          <Pressable style={styles.menu} onPress={(e) => e.stopPropagation()} accessibilityViewIsModal>
            <Text style={styles.title}>{t(menu === "language" ? "prefs.language" : "prefs.theme")}</Text>
            {rows.map((row) => {
              const selected = row.value === current;
              return (
                <Pressable key={row.value} style={[styles.option, selected && styles.selected]} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => {
                  if (menu === "language") setLocale(row.value as Locale);
                  else setMode(row.value as ThemeMode);
                  setMenu(null);
                }}>
                  <Text style={styles.optionText}>{row.label}</Text>
                  {selected ? <Ionicons name="checkmark-circle" size={21} color={colors.accent} /> : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { flexDirection: "row", gap: 8, alignItems: "center" },
    button: { minHeight: 42, borderRadius: 21, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: c.card, borderColor: c.border, borderWidth: 1 },
    label: { color: c.text, fontSize: 13, fontWeight: "700" },
    backdrop: { flex: 1, backgroundColor: "#00000055", alignItems: "flex-end", paddingHorizontal: 16 },
    menu: { width: 270, maxWidth: "100%", backgroundColor: c.card, borderRadius: 20, borderWidth: 1, borderColor: c.border, padding: 10, elevation: 8, shadowColor: "#000000", shadowOpacity: 0.15, shadowOffset: { width: 0, height: 5 }, shadowRadius: 16 },
    title: { fontWeight: "800", fontSize: 15, color: c.text, padding: 12 },
    option: { minHeight: 52, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 12 },
    selected: { backgroundColor: c.neutralSoft },
    optionText: { color: c.text, flex: 1, fontWeight: "600", fontSize: 15 },
  });

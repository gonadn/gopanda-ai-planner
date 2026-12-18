import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { getPreference, setPreference } from "../auth/customerStorage";
import { paletteFor, parseThemeMode, resolveScheme, toneColorsFor, type Palette, type Scheme, type ThemeMode, type Tone } from "./theme";

interface Theme {
  /** What is drawn now. */
  scheme: Scheme;
  colors: Palette;
  tones: Record<Tone, { fg: string; bg: string }>;
  /** The customer's choice (system = follow the phone). */
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

const Context = createContext<Theme | null>(null);

/** Light or dark: follows the phone unless the customer picked one (remembered on the device, like the language). */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("system");
  useEffect(() => {
    void getPreference("theme").then((v) => setModeState(parseThemeMode(v))).catch(() => undefined);
  }, []);
  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void setPreference("theme", next).catch(() => undefined);
  }, []);
  const value = useMemo<Theme>(() => {
    const scheme = resolveScheme(mode, system);
    const colors = paletteFor(scheme);
    return { scheme, colors, tones: toneColorsFor(colors), mode, setMode };
  }, [mode, system, setMode]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useTheme(): Theme {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("ThemeProvider is required");
  return ctx;
}

/** Styles that depend on the palette: built once per palette, not on every render. */
export function useThemedStyles<T>(make: (c: Palette) => T): T {
  const { colors } = useTheme();
  return useMemo(() => make(colors), [colors, make]);
}

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getPreference, setPreference } from "../auth/customerStorage";
import { translate, type Locale, type StringKey } from "./strings";

interface I18n {
  locale: Locale;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
  setLocale: (locale: Locale) => void;
}

const Context = createContext<I18n | null>(null);

/** Norwegian by default; the customer can switch to English (remembered on the device). */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("nb");
  useEffect(() => {
    void getPreference("locale").then((v) => { if (v === "en" || v === "nb") setLocaleState(v); }).catch(() => undefined);
  }, []);
  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    void setPreference("locale", next).catch(() => undefined);
  }, []);
  const value = useMemo<I18n>(() => ({ locale, setLocale, t: (key, vars) => translate(locale, key, vars) }), [locale, setLocale]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("I18nProvider is required");
  return ctx;
}

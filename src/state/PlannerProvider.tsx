import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { createPlannerApi, type PlannerApi } from "../api/plannerApi";
import type { PlannerConfig } from "../api/types";
import { useCustomerAuth } from "../auth/CustomerAuthProvider";
import { appConfig } from "../config";
import { useI18n } from "../i18n/I18nProvider";
import { putFile, queueStorage } from "../native/io";
import { createUploadQueue, type UploadItem, type UploadQueue } from "../upload/queue";

interface PlannerState {
  api: PlannerApi;
  config: PlannerConfig | null;
  configError: unknown;
  reloadConfig: () => Promise<void>;
  uploads: UploadItem[];
  queue: UploadQueue;
  /** Bumped whenever an upload finishes, so screens can reload the project. */
  uploadsDoneTick: number;
}

const Context = createContext<PlannerState | null>(null);

/** API client, /config and the persistent upload queue for the signed-in customer. */
export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const { getAccessToken } = useCustomerAuth();
  const { locale } = useI18n();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const api = useMemo(() => createPlannerApi({ baseUrl: appConfig.apiBaseUrl || "http://localhost", getAccessToken, language: () => localeRef.current }), [getAccessToken]);
  const [config, setConfig] = useState<PlannerConfig | null>(null);
  const [configError, setConfigError] = useState<unknown>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [uploadsDoneTick, setTick] = useState(0);
  const doneCount = useRef(0);

  const queue = useMemo(
    () =>
      createUploadQueue({
        api,
        transport: putFile,
        storage: queueStorage,
        onChange: (items) => {
          setUploads(items);
          const done = items.filter((i) => i.state === "done").length;
          if (done !== doneCount.current) {
            doneCount.current = done;
            setTick((t) => t + 1);
          }
        },
      }),
    [api],
  );

  const reloadConfig = useCallback(async () => {
    try {
      setConfig(await api.config());
      setConfigError(null);
    } catch (e) {
      setConfigError(e);
    }
  }, [api]);

  useEffect(() => {
    void reloadConfig();
    void queue.items().then(setUploads);
    void queue.prune().then(() => queue.run());
    const timer = setInterval(() => void queue.run(), 10_000);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") void queue.run(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [queue, reloadConfig]);

  const value = useMemo(() => ({ api, config, configError, reloadConfig, uploads, queue, uploadsDoneTick }), [api, config, configError, reloadConfig, uploads, queue, uploadsDoneTick]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePlanner(): PlannerState {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("PlannerProvider is required");
  return ctx;
}

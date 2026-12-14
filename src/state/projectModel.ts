import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Project } from "../api/types";
import { emptyLayout, parseLayout, pruneLayout, type FurnishingLayout } from "../design/furniture";
import { manualGeometry, roomFromMeasurements } from "../geometry/manual";
import type { PlanGeometry } from "../geometry/types";
import { validatePlanGeometry } from "../geometry/validate";
import { usePlanner } from "./PlannerProvider";

/** Rooms without captured geometry are drawn from their typed measurements (rectangle). */
export function fallbackGeometry(project: Project): PlanGeometry | null {
  const rooms = project.rooms.map((r) => roomFromMeasurements(r.id, r.name, r.measurements, r.floor ?? 0)?.room).filter((r) => r !== undefined);
  return rooms.length ? manualGeometry(rooms, { model: "", os: "", appVersion: "" }) : null;
}

/**
 * The project's PlanGeometry: the server model (latest capture per room), plus a rectangle for every room that has
 * typed measurements but no capture. `undefined` while loading.
 */
export function useProjectGeometry(project: Project) {
  const { api } = usePlanner();
  const [server, setServer] = useState<PlanGeometry | null | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let alive = true;
    api.model(project.id).then(
      (r) => { if (alive) { setServer(r.geometry ? validatePlanGeometry(r.geometry).geometry : null); setError(null); } },
      (e) => { if (alive) { setError(e); setServer(null); } },
    );
    return () => { alive = false; };
  }, [api, project.id, project.updatedAt]);
  const fallback = useMemo(() => fallbackGeometry(project), [project]);
  const geometry = useMemo(() => {
    if (server === undefined) return undefined;
    if (!server) return fallback;
    if (!fallback) return server;
    const have = new Set(server.rooms.map((r) => r.id));
    const extra = fallback.rooms.filter((r) => !have.has(r.id));
    return extra.length ? { ...server, rooms: [...server.rooms, ...extra] } : server;
  }, [server, fallback]);
  return { geometry, fromServer: Boolean(server), error };
}

const draftKey = (projectId: string) => `gopanda.aiplanner.layout.v1.${projectId}`;

export type LayoutSync = "loading" | "saved" | "dirty" | "saving" | "local" | "conflict";

/**
 * Furnishing layout of a project: loaded from the server, edited locally, saved explicitly. Every change is also kept
 * as a device draft, so nothing is lost offline or when the server has no layout route yet ("local").
 */
export function useLayout(projectId: string, roomIds: readonly string[]) {
  const { api } = usePlanner();
  const [layout, setLayoutState] = useState<FurnishingLayout>(emptyLayout);
  const [sync, setSync] = useState<LayoutSync>("loading");
  const [error, setError] = useState<unknown>(null);
  const rowVersion = useRef<string | number | null>(null);
  const roomKey = roomIds.join("|");

  useEffect(() => {
    let alive = true;
    (async () => {
      const draftRaw = await AsyncStorage.getItem(draftKey(projectId)).catch(() => null);
      const draft = draftRaw ? (JSON.parse(draftRaw) as { layout: unknown; dirty: boolean }) : null;
      try {
        const r = await api.getLayout(projectId);
        if (!alive) return;
        rowVersion.current = r.rowVersion;
        if (draft?.dirty) { setLayoutState(parseLayout(draft.layout)); setSync("dirty"); }
        else { setLayoutState(parseLayout(r.layout)); setSync("saved"); }
      } catch (e) {
        if (!alive) return;
        setError(e);
        setLayoutState(parseLayout(draft?.layout));
        setSync("local");
      }
    })();
    return () => { alive = false; };
  }, [api, projectId]);

  // Rooms that were deleted take their furniture with them.
  useEffect(() => {
    if (!roomKey) return;
    setLayoutState((l) => {
      const pruned = pruneLayout(l, roomKey.split("|"));
      return pruned.items.length === l.items.length && Object.keys(pruned.finishes).length === Object.keys(l.finishes).length ? l : pruned;
    });
  }, [roomKey]);

  const setLayout = useCallback((next: FurnishingLayout | ((l: FurnishingLayout) => FurnishingLayout)) => {
    setLayoutState((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      void AsyncStorage.setItem(draftKey(projectId), JSON.stringify({ layout: value, dirty: true })).catch(() => undefined);
      return value;
    });
    setSync((s) => (s === "local" ? "local" : "dirty"));
  }, [projectId]);

  const save = useCallback(async () => {
    setSync("saving");
    setError(null);
    try {
      const r = await api.saveLayout(projectId, layout, rowVersion.current);
      rowVersion.current = r.rowVersion;
      await AsyncStorage.setItem(draftKey(projectId), JSON.stringify({ layout, dirty: false })).catch(() => undefined);
      setSync("saved");
    } catch (e) {
      setError(e);
      setSync((e as { code?: string })?.code === "version_conflict" ? "conflict" : "local");
    }
  }, [api, projectId, layout]);

  /** After a conflict: take the server's layout (the local draft is dropped). */
  const reloadFromServer = useCallback(async () => {
    try {
      const r = await api.getLayout(projectId);
      rowVersion.current = r.rowVersion;
      setLayoutState(parseLayout(r.layout));
      await AsyncStorage.setItem(draftKey(projectId), JSON.stringify({ layout: r.layout, dirty: false })).catch(() => undefined);
      setSync("saved");
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [api, projectId]);

  return { layout, setLayout, sync, error, save, reloadFromServer };
}

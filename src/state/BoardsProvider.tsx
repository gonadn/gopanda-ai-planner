import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useCustomerAuth } from "../auth/CustomerAuthProvider";
import { createBoardStore, type Board, type BoardStore } from "../design/boards";

interface BoardsState {
  boards: Board[];
  store: BoardStore;
  /** Re-read after a change made through `store`. */
  refresh: () => Promise<void>;
}

const Context = createContext<BoardsState | null>(null);

/** Design boards on this device, one set per signed-in customer (key includes the user id, never the e-mail). */
export function BoardsProvider({ children }: { children: React.ReactNode }) {
  const { session } = useCustomerAuth();
  const key = `gopanda.aiplanner.boards.v1.${session?.userId ?? "anon"}`;
  const store = useMemo(
    () =>
      createBoardStore({
        storage: {
          load: async () => {
            const raw = await AsyncStorage.getItem(key);
            const parsed = raw ? (JSON.parse(raw) as unknown) : [];
            return Array.isArray(parsed) ? (parsed as Board[]) : [];
          },
          save: (boards) => AsyncStorage.setItem(key, JSON.stringify(boards)),
        },
      }),
    [key],
  );
  const [boards, setBoards] = useState<Board[]>([]);
  const refresh = useCallback(async () => setBoards(await store.list()), [store]);
  useEffect(() => { void refresh(); }, [refresh]);
  const value = useMemo(() => ({ boards, store, refresh }), [boards, store, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useBoards(): BoardsState {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("BoardsProvider is required");
  return ctx;
}

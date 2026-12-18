import type { RoomType, StyleId } from "./styles";

/**
 * Design boards: the customer's own collections of AI designs (and gallery pictures) grouped by room, style or
 * project, for mood boards, renovation shortlists and side-by-side comparison. Kept on the device (storage injected),
 * so they work offline and across projects; the pictures themselves stay on the server.
 */
export interface BoardItem {
  id: string;
  /** Design id (server) or gallery item id; with imageId identifies the picture. */
  designId: string | null;
  galleryItemId: string | null;
  imageId: string | null;
  imageUrl: string;
  beforeUrl: string | null;
  projectId: string | null;
  projectTitle: string | null;
  roomName: string | null;
  roomType: RoomType | null;
  style: StyleId | null;
  note: string | null;
  addedAt: string;
}

export interface Board {
  id: string;
  name: string;
  kind: "ROOM" | "STYLE" | "PROJECT" | "CUSTOM";
  items: BoardItem[];
  createdAt: string;
  updatedAt: string;
}

export interface BoardStorage {
  load(): Promise<Board[]>;
  save(boards: Board[]): Promise<void>;
}

export interface BoardFilter {
  projectId?: string | null;
  roomType?: RoomType | null;
  style?: StyleId | null;
}

export const MAX_BOARDS = 100;
export const MAX_ITEMS_PER_BOARD = 200;

/** Same picture = same design image or same gallery item (or the same URL when neither id is known). */
export const samePicture = (a: Pick<BoardItem, "designId" | "imageId" | "galleryItemId" | "imageUrl">, b: Pick<BoardItem, "designId" | "imageId" | "galleryItemId" | "imageUrl">) =>
  (a.designId && a.designId === b.designId && a.imageId === b.imageId) ||
  (a.galleryItemId && a.galleryItemId === b.galleryItemId) ||
  (!a.designId && !a.galleryItemId && !b.designId && !b.galleryItemId && a.imageUrl === b.imageUrl);

export function filterItems(items: readonly BoardItem[], f: BoardFilter): BoardItem[] {
  return items.filter((i) => (!f.projectId || i.projectId === f.projectId) && (!f.roomType || i.roomType === f.roomType) && (!f.style || i.style === f.style));
}

export function createBoardStore(deps: { storage: BoardStorage; now?: () => string; newId?: () => string }) {
  const now = deps.now ?? (() => new Date().toISOString());
  let seq = 0;
  const newId = deps.newId ?? (() => `${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`);
  let boards: Board[] | null = null;

  const load = async (): Promise<Board[]> => {
    if (boards) return boards;
    const raw = await deps.storage.load().catch(() => []);
    boards = Array.isArray(raw) ? raw.filter((b) => b && typeof b.id === "string" && Array.isArray(b.items)) : [];
    return boards;
  };
  const commit = async (next: Board[]) => {
    boards = next;
    await deps.storage.save(next);
    return next.map((b) => ({ ...b, items: [...b.items] }));
  };
  const touch = (b: Board, items: BoardItem[]): Board => ({ ...b, items, updatedAt: now() });

  return {
    async list(): Promise<Board[]> {
      return (await load()).map((b) => ({ ...b, items: [...b.items] }));
    },
    async create(name: string, kind: Board["kind"] = "CUSTOM"): Promise<Board> {
      const list = await load();
      const trimmed = name.trim().slice(0, 60);
      if (!trimmed) throw Object.assign(new Error("board_name_required"), { code: "board_name_required" });
      if (list.length >= MAX_BOARDS) throw Object.assign(new Error("board_limit"), { code: "board_limit" });
      const t = now();
      const board: Board = { id: newId(), name: trimmed, kind, items: [], createdAt: t, updatedAt: t };
      await commit([board, ...list]);
      return board;
    },
    async rename(boardId: string, name: string): Promise<Board[]> {
      const trimmed = name.trim().slice(0, 60);
      if (!trimmed) throw Object.assign(new Error("board_name_required"), { code: "board_name_required" });
      return commit((await load()).map((b) => (b.id === boardId ? { ...b, name: trimmed, updatedAt: now() } : b)));
    },
    async remove(boardId: string): Promise<Board[]> {
      return commit((await load()).filter((b) => b.id !== boardId));
    },
    /** Adds the picture unless the board already has it (then nothing changes). Newest first. */
    async addItem(boardId: string, item: Omit<BoardItem, "id" | "addedAt">): Promise<{ added: boolean; boards: Board[] }> {
      const list = await load();
      const board = list.find((b) => b.id === boardId);
      if (!board) throw Object.assign(new Error("board_not_found"), { code: "board_not_found" });
      if (board.items.some((i) => samePicture(i, item))) return { added: false, boards: list.map((b) => ({ ...b })) };
      if (board.items.length >= MAX_ITEMS_PER_BOARD) throw Object.assign(new Error("board_full"), { code: "board_full" });
      const full: BoardItem = { ...item, id: newId(), addedAt: now() };
      return { added: true, boards: await commit(list.map((b) => (b.id === boardId ? touch(b, [full, ...b.items]) : b))) };
    },
    async removeItem(boardId: string, itemId: string): Promise<Board[]> {
      return commit((await load()).map((b) => (b.id === boardId ? touch(b, b.items.filter((i) => i.id !== itemId)) : b)));
    },
    async setNote(boardId: string, itemId: string, note: string): Promise<Board[]> {
      const value = note.trim().slice(0, 300) || null;
      return commit((await load()).map((b) => (b.id === boardId ? touch(b, b.items.map((i) => (i.id === itemId ? { ...i, note: value } : i))) : b)));
    },
    /** Drops every item that points at a design the server no longer has (e.g. after deleting it). */
    async forgetDesign(designId: string): Promise<Board[]> {
      return commit((await load()).map((b) => (b.items.some((i) => i.designId === designId) ? touch(b, b.items.filter((i) => i.designId !== designId)) : b)));
    },
  };
}

export type BoardStore = ReturnType<typeof createBoardStore>;

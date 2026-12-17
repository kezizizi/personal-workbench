/** 新建日程弹窗的草稿：存在 localStorage，读写都包 try/catch（无痕、禁用存储时静默失效）。 */
export const ENTRY_DRAFT_KEY = "workbench.calendar.entryDraft";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const defaultStore = (): Store | null => { try { return window.localStorage; } catch { return null; } };

export function loadEntryDraft<T extends object = Record<string, unknown>>(store: Store | null = defaultStore()): T | null {
  try {
    const raw = store?.getItem(ENTRY_DRAFT_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    return value && typeof value === "object" && !Array.isArray(value) ? value as T : null;
  } catch { return null; }
}

export function saveEntryDraft(draft: object, store: Store | null = defaultStore()): void {
  try { store?.setItem(ENTRY_DRAFT_KEY, JSON.stringify(draft)); } catch { /* 存不了就算了 */ }
}

export function clearEntryDraft(store: Store | null = defaultStore()): void {
  try { store?.removeItem(ENTRY_DRAFT_KEY); } catch { /* 同上 */ }
}

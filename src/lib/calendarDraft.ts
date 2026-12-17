import { shiftDate } from "./calendarWeek.ts";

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

const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * 恢复草稿时，开始日期早于今天就换成弹窗当前默认的那一天，结束日期（有的话）按同样的天数平移，时长不变；
 * 其余内容原样保留。
 */
export function freshenDraftDates<T extends { startDate?: unknown; endDate?: unknown }>(draft: T, today: string, defaultDate: string): T {
  const { startDate, endDate } = draft;
  if (typeof startDate !== "string" || !startDate || !today || !defaultDate || startDate >= today) return draft;
  const delta = dayDiff(startDate, defaultDate);
  return { ...draft, startDate: defaultDate, ...(typeof endDate === "string" && endDate ? { endDate: shiftDate(endDate, delta) } : {}) };
}

export interface DraftDefaults { day: string; startTime: string }

/** 任一字段偏离新建弹窗的默认值，就算「填过」，值得留草稿。 */
export function draftDiffersFromDefault(d: Record<string, unknown>, defaults: DraftDefaults): boolean {
  const blank = (value: unknown) => value === undefined || value === "" || (typeof value === "string" && !value.trim());
  const weekdays = Array.isArray(d.weekdays) ? d.weekdays : [];
  return (d.kind !== undefined && d.kind !== "event") || !blank(d.title) || !blank(d.category) || d.allDay === true
    || (!blank(d.startDate) && d.startDate !== defaults.day) || (d.startTime !== undefined && d.startTime !== defaults.startTime)
    || !blank(d.endDate) || !blank(d.endTime) || (!blank(d.due) && d.due !== defaults.day) || !blank(d.dueTime)
    || (d.frequency !== undefined && d.frequency !== "none") || weekdays.length > 0 || !blank(d.monthDay) || !blank(d.until)
    || !blank(d.location) || !blank(d.notes);
}

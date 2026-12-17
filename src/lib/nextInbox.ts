/** 新版收件箱的纯函数：大白话文案、采集进度与时间格式。无副作用，由 nextInbox.test.mjs 覆盖。 */

import type { CandidateItem, InboxResult, Landing, LandingAction } from "./apiTypes.ts";
import { scheduleDateTime } from "./model.ts";

export const COLLECT_STAGE_ORDER = [
  "prepare", "discover", "history", "archive", "attachments", "isolated", "binding", "watermark", "analysis", "brief",
] as const;

/** 当前阶段一句话里用的名字；不向用户展示内部的「绑定附件」「水位线」。 */
const stageSentenceNames: Record<string, string> = {
  prepare: "准备", discover: "发现会话", history: "读取历史消息", archive: "写入归档", attachments: "处理附件",
  isolated: "整理归档", binding: "整理附件", watermark: "记录采集进度", analysis: "分析提案", brief: "生成简报",
};

export const collectStateNames: Record<string, string> = {
  running: "运行中", stalled: "进展停滞", success: "成功", partial: "部分完成", failed: "失败", interrupted: "已中断", skipped: "已跳过",
};

export const sourceLabel = (source?: string) => !source ? "手动" : source === "wechat" ? "微信" : source;

const toolNames: Record<string, string> = {
  update_card: "修改行动卡", upsert_schedule: "日程", create_calendar_entry: "新建日程", create_entry: "新建日程",
  save_memory: "记为偏好 / 档案", refresh_brief: "刷新简报", collect_wechat: "微信采集", start_dispatch: "派单",
  inbox_batch: "整理收件箱", propose_collection_scope: "微信采集范围", save_identity_profile: "身份档案",
};
/** 助手提议的动作名；没登记的一律写「助手建议」，不外露工具名。 */
export const toolLabel = (tool: string) => toolNames[tool] || "助手建议";

const pad = (value: number) => String(value).padStart(2, "0");

/** 24 小时制 HH:MM:SS（本机时区）；无法解析时返回空字符串。 */
export function formatClock(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** YYYY-MM-DD HH:MM；带时区的时间按工作台时区换算（没有指定时才用浏览器时区），不带时区的只做截断。 */
export function formatMoment(value?: string | null, timeZone?: string | null): string {
  if (!value) return "";
  return scheduleDateTime(value, timeZone).replace("T", " ");
}

/** 后端的英文错误换成中文；没登记的原样返回。 */
export function friendlyWechatError(text: string): string {
  if (!text) return text;
  if (/restricted/i.test(text)) return "该归档位于受保护子树，工作台无法分析。";
  if (/not found/i.test(text)) return "找不到这份归档，可能已被移动或删除。";
  return text;
}

export const fileNameOf = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() || path;

export type RunLike = {
  state: string; stage: string; error?: string | null; error_code?: string | null; error_detail?: string | null; elapsed_seconds: number;
  progress?: { completed: number; total: number } | null;
  stages: { stage: string; state: string; error_detail?: string | null }[];
  started_at?: string | null; finished_at?: string | null; last_progress_at?: string | null;
};

/** 总体进度 0–100：已完成的阶段数加上当前阶段的子进度，除以 10。 */
export function overallPercent(run: RunLike): number {
  const index = Math.max(0, COLLECT_STAGE_ORDER.indexOf(run.stage as (typeof COLLECT_STAGE_ORDER)[number]));
  const sub = run.progress && run.progress.total > 0 ? Math.min(1, run.progress.completed / run.progress.total) : 0;
  return Math.min(100, Math.round(((index + sub) / COLLECT_STAGE_ORDER.length) * 100));
}

export const currentStageSentence = (run: RunLike) => `当前阶段：${stageSentenceNames[run.stage] || "处理中"}`;

/** 失败时写清失败在哪一阶段和原因（只写一次）。 */
export function failureSentence(run: RunLike): string {
  const failed = run.stages.find(row => row.state === "failed" || row.state === "interrupted")
    || run.stages.find(row => row.state === "partial");
  const stage = failed?.stage || run.stage;
  const reason = failed?.error_detail || run.error_detail || run.error || "原因未记录";
  return `在「${stageSentenceNames[stage] || "采集"}」阶段${run.state === "interrupted" ? "中断" : "失败"}：${reason}`;
}

/** 顶部一行状态：上次采集时间与结果（耗时收进列表行的详情）。 */
export function lastRunLine(run?: RunLike, timeZone?: string | null): string {
  if (!run) return "还没有采集记录";
  const when = formatMoment(run.finished_at || run.started_at, timeZone);
  return `上次采集${when ? ` ${when}` : ""} · ${runStateName(run)}`;
}

/** 用户自己取消的采集：不算失败，不推进采集进度。 */
export const isCancelledRun = (run?: { error_code?: string | null }) => run?.error_code === "wechat_collect_cancelled";

export const runStateName = (run: { state: string; error_code?: string | null }) =>
  isCancelledRun(run) ? "已取消" : collectStateNames[run.state] || run.state;

/** 停滞时的提示：几分钟没有进展，以及去哪里排查。 */
export function stalledHint(run: RunLike, now = Date.now()): string {
  const last = run.last_progress_at ? new Date(run.last_progress_at).getTime() : NaN;
  const minutes = Number.isFinite(last) ? Math.max(1, Math.round((now - last) / 60000)) : undefined;
  return `${minutes ? `已 ${minutes} 分钟没有进展，` : "进展停滞，"}可以到「设置 → 诊断」里查看这一轮的记录。`;
}

/** 采集结束后的一句话结果。 */
export function collectionResultLine(result: {
  status?: string; total_messages?: number; watermark_advanced?: boolean; error?: string; message?: string;
  analysis?: { status: string; pending_count: number; error?: string };
} | undefined): string {
  if (!result) return "采集已结束，请查看近期采集轮次。";
  if (result.status === "cancelled") return "已取消采集，采集进度没有前移。";
  const count = typeof result.total_messages === "number" ? `已归档 ${result.total_messages} 条消息` : "";
  const progress = result.watermark_advanced === true ? "采集进度已前移" : result.watermark_advanced === false ? "采集进度没有前移" : "";
  const chain = result.analysis ? [
    result.analysis.status === "failed" ? `分析失败：${result.analysis.error || "未知原因"}` : "",
    result.analysis.pending_count ? `${result.analysis.pending_count} 条候选待审` : "",
  ].filter(Boolean).join("，") : "";
  return [[count, progress].filter(Boolean).join("，"), chain, result.error || result.message].filter(Boolean).join("。") || "采集已结束，请查看近期采集轮次。";
}

/** 要显示的类型筛选：待处理里数量为 0 的隐藏；已处理里只留有记录的类型；当前选中的始终保留。 */
export function visibleTypes<T extends { type: string; count: number }>(
  types: T[], state: "pending" | "handled", handledTypes: string[], selected: string,
): T[] {
  return types.filter(row => row.type === selected
    || (state === "pending" ? row.count > 0 : handledTypes.includes(row.type)));
}

const instant = (value?: string | null) => {
  if (!value) return NaN;
  return new Date(value.replace(" ", "T")).getTime();
};

export type MergeableRun = RunLike & { run_id: string; outcomes?: { messages: number; watermark_before: string | null; watermark_after: string | null } | null };
export type MergeableLog = { md_path: string; mtime: string; window?: { end?: string } | null };
export type CollectRow<R, L> = { key: string; time: number; run?: R; log?: L };

/**
 * 把「采集轮次」和「归档」合成一个按时间倒序的列表：同一次采集产生的归档放在同一行。
 * 配对依据：归档的时间窗结束时间等于该轮的采集进度终点；否则归档生成时间落在该轮起止（后延 2 分钟）之内。
 * 没有配对的轮次、没有配对的归档各自成行。
 */
export function mergeCollectRows<R extends MergeableRun, L extends MergeableLog>(runs: R[], logs: L[]): CollectRow<R, L>[] {
  const taken = new Set<string>();
  const rows: CollectRow<R, L>[] = [];
  const runTime = (run: R) => instant(run.finished_at || run.started_at);
  const logTime = (log: L) => instant(log.window?.end || log.mtime);
  // 归档 mtime 只有分钟精度（后端 %Y-%m-%d %H:%M，本机时间，向下取整），所以起点留 60 秒余量、终点留 120 秒。
  const inWindow = (run: R, made: number) => {
    const from = instant(run.started_at) - 60000;
    const to = (Number.isFinite(instant(run.finished_at)) ? instant(run.finished_at) : instant(run.started_at)) + 120000;
    return Number.isFinite(made) && Number.isFinite(from) && Number.isFinite(to) && made >= from && made <= to;
  };
  const match = (log: L): R | undefined => {
    const end = instant(log.window?.end);
    const made = instant(log.mtime);
    const free = runs.filter(run => !taken.has(run.run_id));
    // 只有成功且读到消息的轮次才会产出归档并前移进度；不前移/0 条/失败的轮次与别的轮次共享同一进度终点，不参与按进度配对。
    const byMark = Number.isFinite(end)
      ? free.filter(run => run.state === "success" && (run.outcomes?.messages ?? 0) > 0 && instant(run.outcomes?.watermark_after) === end)
      : [];
    return byMark.find(run => inWindow(run, made)) || byMark[0] || free.find(run => inWindow(run, made));
  };
  for (const log of logs) {
    const run = match(log);
    if (run) taken.add(run.run_id);
    rows.push({ key: log.md_path, time: run ? runTime(run) : logTime(log), run, log });
  }
  for (const run of runs) if (!taken.has(run.run_id)) rows.push({ key: run.run_id, time: runTime(run), run });
  return rows.sort((a, b) => (Number.isFinite(b.time) ? b.time : -Infinity) - (Number.isFinite(a.time) ? a.time : -Infinity));
}

export const landingNames: Record<LandingAction, string> = { entry: "建为日程", append: "追加到某张卡" };
export const resultNames: Record<LandingAction, string> = { entry: "已建为日程", append: "已追加到行动卡" };
export const openStatuses = ["pending", "in_progress", "blocked", "needs_verification"];
export const backfillStages: Record<string, string> = {
  preparing: "准备请求", sending: "已发送，等待模型", thinking: "模型正在思考", writing: "模型正在作答", reviewing: "核对原文证据",
};
export const scopeChoices = [["archive_only", "保留仅归档"], ["collect", "采集并分析"], ["exclude", "今后不采集"]] as const;

export type Draft = { revision?: number; action: LandingAction | ""; cardId: string; fields: Record<string, string>; progress?: string; sourceText?: string; dropped: string[] };

export function initialDraft(item: CandidateItem): Draft {
  const suggestion = item.suggestion;
  return { action: suggestion?.action || "", cardId: suggestion?.card_id || "", fields: {}, dropped: [] };
}

export function landingOf(item: CandidateItem, draft: Draft): Landing | undefined {
  if (!draft.action) return undefined;
  const landing: Landing = { action: draft.action };
  if (Object.keys(draft.fields).length) landing.fields = draft.fields;
  if (draft.action === "append") {
    landing.card_id = draft.cardId;
    if (draft.progress !== undefined) landing.progress = draft.progress;
  }
  if (draft.dropped.length) landing.attachments = item.candidate.attachments.filter(path => !draft.dropped.includes(path));
  return landing;
}

const CARD_NAME_LIMIT = 12;
const truncated = (text: string) => [...text].length > CARD_NAME_LIMIT ? `${[...text].slice(0, CARD_NAME_LIMIT).join("")}…` : text;

/** 确认按钮的文字：写出落地方式；追加时写出目标卡名（太长截断）。 */
export function confirmButtonLabel(draft: Draft, cardName?: string): string {
  if (!draft.action) return "确认";
  if (draft.action === "append" && draft.cardId && cardName) return `确认：追加到「${truncated(cardName)}」`;
  return `确认：${landingNames[draft.action]}`;
}

export type ReceiptLink = { kind: "entry" | "card"; id: string } | { kind: "handled" };

/** 全部失败时只报失败：只有一项就带原因，多项请看各条目。 */
export function batchFailureLine(results: InboxResult[]): string {
  const failed = results.filter(result => !result.ok);
  return failed.length === 1 && failed[0].error ? `1 项未处理：${failed[0].error}` : `${failed.length} 项未处理，原因见各条目`;
}

/** 确认后的回执：只确认了一项时写明去向并给「查看」；批量时写数量并指向「已处理」。 */
export function confirmReceipt(results: InboxResult[], lookup: { titleOf: (id: string) => string; cardNameOf: (id: string) => string | undefined }): { text: string; link?: ReceiptLink } {
  const done = results.filter(result => result.ok);
  const failed = results.length - done.length;
  const single = results.length === 1 ? done[0]?.result : undefined;
  if (single) {
    if (single.kind === "entry") {
      const title = lookup.titleOf(done[0].id);
      return { text: title ? `已建为日程「${title}」` : "已建为日程", link: { kind: "entry", id: single.id } };
    }
    const name = lookup.cardNameOf(single.id);
    return { text: name ? `已追加到「${name}」` : "已追加到行动卡", link: { kind: "card", id: single.id } };
  }
  if (!done.length) return { text: batchFailureLine(results) };
  return { text: `已确认 ${done.length} 项${failed ? `，${failed} 项未处理` : ""}`, link: { kind: "handled" } };
}

/** 候选的编辑草稿里有没有用户改过的内容（落地方式和目标卡是建议值，不算）。 */
export const draftHasEdits = (draft: Draft) => Object.keys(draft.fields).length > 0 || draft.progress !== undefined || draft.dropped.length > 0;

/** 读到最新候选后核对草稿：版本对不上的整份丢弃（并记下是哪些），目标卡已不存在的只丢目标卡。 */
export function reconcileDrafts(drafts: Record<string, Draft>, candidates: { id: string; revision: number }[], cardIds: string[]):
  { drafts: Record<string, Draft>; stale: string[] } {
  const next: Record<string, Draft> = { ...drafts };
  const stale: string[] = [];
  for (const { id, revision } of candidates) {
    const draft = next[id];
    if (!draft) continue;
    if (draft.revision !== undefined && draft.revision !== revision) { delete next[id]; stale.push(id); continue; }
    if (draft.cardId && !cardIds.includes(draft.cardId)) next[id] = { ...draft, cardId: "" };
  }
  return { drafts: next, stale };
}

/** 本机草稿只留还在待处理里的条目。 */
export const pruneDrafts = (drafts: Record<string, Draft>, keep: string[]) =>
  Object.fromEntries(Object.entries(drafts).filter(([id]) => keep.includes(id)));

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string");

/** 读本机存的草稿：坏数据一律丢弃，只留形状正确的条目。 */
export function parseStoredDrafts(raw: string | null): Record<string, Draft> {
  if (!raw) return {};
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return {}; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const drafts: Record<string, Draft> = {};
  for (const [id, row] of Object.entries(data as Record<string, unknown>)) {
    if (!row || typeof row !== "object") continue;
    const draft = row as Partial<Draft>;
    const fields = draft.fields;
    const validFields = !!fields && typeof fields === "object" && !Array.isArray(fields) && Object.values(fields).every(value => typeof value === "string");
    if (!(draft.action === "" || draft.action === "entry" || draft.action === "append") || typeof draft.cardId !== "string" || !validFields || !isStringList(draft.dropped)) continue;
    if (draft.progress !== undefined && typeof draft.progress !== "string") continue;
    if (draft.revision !== undefined && typeof draft.revision !== "number") continue;
    drafts[id] = { ...(draft.revision !== undefined ? { revision: draft.revision } : {}), action: draft.action, cardId: draft.cardId, fields: fields as Record<string, string>, dropped: draft.dropped,
      ...(draft.progress !== undefined ? { progress: draft.progress } : {}) };
  }
  return drafts;
}

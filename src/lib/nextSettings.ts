import type { PreferenceScope } from "./apiTypes.ts";

/** 新版设置页的纯逻辑：分组导航、旧数据迁移条件、迁移条目的可读化、24 小时制时间（与界面分离，便于单测）。 */

export type SettingsTab = { id: string; label: string };
export type SettingsGroup = { id: string; label: string; tabs: SettingsTab[] };

/** 八个标签按用户 2026-12-11 的决定分成四组（旧版及界面版本开关已于最终验收后移除）。 */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  { id: "messages-collect", label: "消息与采集", tabs: [{ id: "messages", label: "消息来源" }] },
  { id: "models-assistants", label: "模型与助手", tabs: [
    { id: "models", label: "模型" }, { id: "assistants", label: "助手" }, { id: "preferences", label: "派单偏好" }] },
  { id: "me", label: "我", tabs: [{ id: "identity", label: "身份档案" }] },
  { id: "system", label: "系统", tabs: [
    { id: "time", label: "时区与更新" },
    { id: "legacy", label: "旧数据迁移" }, { id: "diagnostics", label: "诊断" }] },
];

export const kindNames: Record<PreferenceScope["kind"], string> = {
  global: "全局",
  category: "分类",
  task_type: "任务类型",
  agent: "执行助手",
};
export const taskTypeOptions = ["工程实现", "文案与统筹", "检索与取证", "整理与批处理", "审校与第二意见"];
export const scopeLabel = (scope: PreferenceScope) => kindNames[scope.kind] + (scope.value ? `·${scope.value}` : "");

export const stageNames = {
  prepare: "准备", discover: "发现会话", history: "读取历史", archive: "写入归档", attachments: "处理附件",
  isolated: "隔离归档", binding: "绑定附件", watermark: "推进水位线", analysis: "分析提案", brief: "生成简报",
};
export const runStates: Record<string, string> = {
  running: "运行中", stalled: "进展停滞", success: "成功", partial: "部分完成", failed: "失败", interrupted: "已中断", skipped: "跳过",
};

/** 「旧数据迁移」标签页与「前往旧数据迁移」按钮共用这一个条件（疑点 9）。 */
export const legacyTabVisible = (googleCredentialPresent: boolean, hasMigration: boolean) => googleCredentialPresent || hasMigration;

export function settingsTabs(showLegacy = true): SettingsTab[] {
  return SETTINGS_GROUPS.flatMap(group => group.tabs).filter(tab => showLegacy || tab.id !== "legacy");
}

export function groupOfTab(id: string): string | undefined {
  return SETTINGS_GROUPS.find(group => group.tabs.some(tab => tab.id === id))?.id;
}

export function resolveSettingsTab(requested: string | undefined, showLegacy: boolean): string {
  return settingsTabs(showLegacy).some(tab => tab.id === requested) ? requested as string : "messages";
}

const fileName = (value: unknown) => typeof value === "string" ? value.split(/[\\/]/).filter(Boolean).pop() ?? "" : "";

const kindLabels: [RegExp, string][] = [
  [/merge/i, "合并配置"], [/copy/i, "复制"], [/write|create/i, "写入"], [/import/i, "导入"],
];
const kindLabel = (action: unknown) => typeof action === "string" ? kindLabels.find(([pattern]) => pattern.test(action))?.[1] : undefined;

/** 迁移预览条目：「类型：文件名」。只取已知字段，不显示路径，也不把未知结构原样转成 JSON。 */
export function formatMigrationAction(item: unknown): string {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return "迁移项";
  const record = item as Record<string, unknown>;
  const kind = kindLabel(record.action);
  const file = fileName(record.target) || fileName(record.source);
  if (kind && file) return `${kind}：${file}`;
  return kind || file || "迁移项";
}

export function formatMigrationFailure(item: unknown): string {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return "迁移失败";
  const record = item as Record<string, unknown>;
  const base = formatMigrationAction({ action: record.action, source: record.source });
  return typeof record.error === "string" && record.error ? `${base} 失败（${record.error}）` : `${base} 失败`;
}

const two = (value: number) => String(value).padStart(2, "0");

/** 统一的 24 小时制中文时间：「2026-12-05 22:46」。无法识别时写「未知」。 */
export function formatDateTime(value: string | number | Date | undefined | null, unit: "ms" | "seconds" = "ms"): string {
  if (value === undefined || value === null || value === "") return "未知";
  const date = value instanceof Date ? value : new Date(typeof value === "number" && unit === "seconds" ? value * 1000 : value);
  if (Number.isNaN(date.getTime())) return "未知";
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** 内容比较用的键：setup 轮询每次都生成新数组，只有内容真的变了才重置未保存的编辑。 */
export const contentKey = (value: unknown): string => JSON.stringify(value ?? null);

type SetupLike = { time_zone?: string; settings?: Record<string, unknown> } | undefined;

/** 消息来源表单的默认值：setup 还没到达时用安全默认，到达后由调用方再填一次。 */
export function messagesDefaults(setup: SetupLike) {
  const s = (setup?.settings ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const mode: string = s.wechat_schedule_mode ||
    (s.frequency === "custom" ? (s.custom_mode === "fixed" ? "fixed_times" : "interval") : s.frequency === "manual" || !s.frequency ? "manual" : "interval");
  const fixed: string[] = s.fixed_times?.length ? s.fixed_times
    : s.custom_times?.length ? s.custom_times.map((h: number) => `${String(h).padStart(2, "0")}:00`) : ["09:00", "21:00"];
  return { wechat: !!s.wechat, scheduleMode: mode, intervalHours: String(s.interval_hours || s.custom_hours || 2), fixedTimes: fixed };
}

export function timeDefaults(setup: SetupLike) {
  const s = (setup?.settings ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return { timezone: (s.time_zone || setup?.time_zone || "auto") as string, briefMode: (s.brief_mode || "daily") as string, briefTime: (s.brief_time || "09:00") as string };
}

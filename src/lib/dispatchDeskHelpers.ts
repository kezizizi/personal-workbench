import type { AgentEvent, AgentRun, RunState } from "./apiTypes.ts";
import { closedCardStates, type Project } from "./model.ts";

export const runStateLabels: Record<RunState, string> = {
  queued: "排队中",
  running: "运行中",
  done: "已完成",
  failed: "失败",
  interrupted: "已中断",
};

export type DispatchWorkspace = {
  id: string;
  name: string;
  card?: Project;
  runs: AgentRun[];
  archived: boolean;
};

/** 主导在前、它启动的分工紧随其后，单助手的运行保持原顺序。 */
export function orderRuns(runs: AgentRun[]): AgentRun[] {
  const ids = new Set(runs.map((run) => run.id));
  const children = (parent: string) =>
    runs
      .filter((run) => run.role === "assignment" && run.parent_run_id === parent)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  return runs
    .filter((run) => !(run.role === "assignment" && run.parent_run_id && ids.has(run.parent_run_id)))
    .flatMap((run) => [run, ...children(run.id)]);
}

/** 按行动卡聚合运行记录，用于派单工作台左侧工作区列表。 */
export function groupWorkspaces(projects: Project[], runs: AgentRun[]): Map<string, DispatchWorkspace> {
  const workspaces = new Map<string, DispatchWorkspace>(
    projects.map((card) => [
      card.id,
      {
        id: card.id,
        name: card.name,
        card,
        runs: [],
        archived: closedCardStates.includes(card.status),
      },
    ]),
  );
  for (const run of runs) {
    const workspace = workspaces.get(run.card_id) ?? {
      id: run.card_id,
      name: "已删除的行动卡",
      runs: [],
      archived: true,
    };
    workspaces.set(run.card_id, workspace);
    workspace.runs.push(run);
  }
  return workspaces;
}

/** 仅保留已派过单且归属当前视图（活跃或已归档）的工作区。 */
export function filterDispatchedWorkspaces(
  workspaces: Map<string, DispatchWorkspace>,
  archive: boolean,
): DispatchWorkspace[] {
  return [...workspaces.values()].filter(
    (workspace) => workspace.archived === archive && workspace.runs.length > 0,
  );
}

/** 判断时间线中的首条派单提示词是否与子分工顶部的分工指令完全重复。 */
export function isDuplicateAssignmentPrompt(
  run: Pick<AgentRun, "role" | "instruction">,
  event: Pick<AgentEvent, "kind" | "prompt" | "text">,
): boolean {
  if (run.role !== "assignment" || !run.instruction) return false;
  if (event.kind !== "user_message" || !event.prompt) return false;
  return (event.text || "").trim() === run.instruction.trim();
}

export type PendingRunAction = "send" | "interrupt" | "resume" | null;

const pendingActionLabels: Record<Exclude<PendingRunAction, null>, string> = {
  send: "正在发送…",
  interrupt: "正在中断…",
  resume: "正在恢复…",
};

/** 返回追加消息发送按钮的禁用原因；可用时返回空字符串。 */
export function disabledSendReason(
  pendingAction: PendingRunAction | boolean,
  draft: string,
  run: Pick<AgentRun, "state">,
  canResume: boolean,
): string {
  if (pendingAction === true) return "正在发送…";
  if (pendingAction) return pendingActionLabels[pendingAction];
  if (run.state === "queued") return "排队中，开始运行后可发送";
  if (run.state !== "running" && !canResume) return "当前运行已结束且不支持继续";
  if (!draft.trim()) return "输入内容后可发送";
  return "";
}

/** 合并同一回合里连续的流式文本/思考分片，避免逐块断行并保证完整渲染 Markdown。 */
export function mergeTimelineEvents(events: AgentEvent[]): AgentEvent[] {
  const merged: AgentEvent[] = [];
  for (const event of events) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      (event.kind === "message" || event.kind === "thinking") &&
      prev.kind === event.kind &&
      prev.turn === event.turn
    ) {
      merged[merged.length - 1] = {
        ...prev,
        text: `${prev.text || ""}${event.text || ""}`,
      };
      continue;
    }
    merged.push(event);
  }
  return merged;
}

/** 把事件里的步骤编号换成步骤文字；找不到（步骤已删除）的写「已删除的步骤」，编号留给「详情」。 */
export function stepLabels(card: Pick<Project, "action_graph"> | undefined, ids: string[]): { id: string; label: string }[] {
  const nodes = card?.action_graph?.nodes || [];
  return ids.map((id) => ({ id, label: nodes.find((node) => node.id === id)?.text?.trim() || "已删除的步骤" }));
}

/** 对话式时间线：事件原样保留，或把连续的「思考 / 工具调用」收成一组过程。 */
export type TimelineItem =
  | { type: "event"; event: AgentEvent }
  | { type: "process"; key: number; events: AgentEvent[]; settled: boolean };

const processKinds = new Set(["thinking", "tool_call", "tool_result", "file_change", "test"]);

function showsInTimeline(event: AgentEvent): boolean {
  if (event.kind === "tool_result") return event.ok === false;
  if (event.kind === "tool_call") return Boolean(event.summary || event.tool);
  return true;
}

/**
 * 把思考、工具调用、改文件、测试事件收成过程块。已结束的一轮：该轮在两个用户发言 / 轮次边界之间的全部过程事件
 * 合成一块，放在第一条过程事件的位置（中间的助手回答留在块外）。运行中的当前一轮保持按时间顺序、只合并相邻事件。
 * 一块「已结束」：运行不在进行中，或这一轮已经有 turn_ended。最终回答、提问、系统事件不进块。
 */
export function groupTimeline(events: AgentEvent[], runActive: boolean): TimelineItem[] {
  const endedTurns = new Set(events.filter((event) => event.kind === "turn_ended").map((event) => event.turn));
  const items: TimelineItem[] = [];
  let segment: (TimelineItem & { type: "process" }) | null = null;
  let segmentTurn: number | undefined;
  for (const event of events) {
    if (event.kind === "user_message" || event.kind === "turn_ended" || event.turn !== segmentTurn) segment = null;
    segmentTurn = event.turn;
    if (!processKinds.has(event.kind)) {
      items.push({ type: "event", event });
      continue;
    }
    if (!showsInTimeline(event)) continue;
    const settled = !runActive || endedTurns.has(event.turn);
    const last = items[items.length - 1];
    const target = settled ? segment : last?.type === "process" && last === segment ? segment : null;
    if (target) {
      target.events.push(event);
      continue;
    }
    segment = { type: "process", key: event.seq, events: [event], settled };
    items.push(segment);
  }
  return items;
}

/**
 * 还没回答的助手提问：事件里最后一个提问之后用户没再说过话。事件没读到时退回运行记录里的 `open_question`
 * （后端在回答或再来一轮时会清掉它，运行结束并不会清）。
 */
export function pendingQuestion(run: Pick<AgentRun, "open_question">, events?: AgentEvent[]): string {
  if (events?.length) {
    for (let index = events.length - 1; index >= 0; index--) {
      if (events[index].kind === "user_message") return "";
      if (events[index].kind === "question") return events[index].text || "";
    }
  }
  return run.open_question || "";
}

type QuestionRun = Pick<AgentRun, "state" | "open_question"> & Partial<Pick<AgentRun, "parent_run_id" | "role">>;

/** 分工子运行：提问和核验都归主导运行管，不单独提示「等你回答」。 */
export const isSubRun = (run: Partial<Pick<AgentRun, "parent_run_id" | "role">>) => Boolean(run.parent_run_id) || run.role === "assignment";

/** 运行已经结束（done、失败或中断），但最后还有一个没回答的提问；分工子运行不算（与卡片页提示条一致）。 */
export function awaitingAnswer(run: QuestionRun, events?: AgentEvent[]): boolean {
  return run.state !== "running" && run.state !== "queued" && !isSubRun(run) && Boolean(pendingQuestion(run, events));
}

/** 运行状态的显示文字：有未回答的提问时写「等你回答」，失败或中断的运行保留这条信息；其余照常。 */
export function runStateLabel(run: QuestionRun, events?: AgentEvent[]): string {
  if (!awaitingAnswer(run, events)) return runStateLabels[run.state] || "状态未知";
  return run.state === "done" ? "等你回答" : `等你回答 · ${runStateLabels[run.state]}`;
}

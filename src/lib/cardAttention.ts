import type { AgentRun, InboxItem, VerificationItem } from "./apiTypes.ts";

/** 主运行：分工（子运行）的提问由主导助手汇总，不算卡片自己的提问。 */
export const isMainRun = (run: { parent_run_id?: string; role?: string }) => !run.parent_run_id && run.role !== "assignment";

export type CardAttention = { question: boolean; pending: number };

/**
 * 卡片页要提醒的两件事：本卡最近一次运行有没有没回答的提问，本卡有几条待核验的回写。
 * 提问看运行记录的 open_question：`_finish` 只清 awaiting_answer、不清它，回答（或下一轮开始）时才清，
 * 所以运行显示「已完成」时它仍然在。
 */
export function cardAttention(runs: Pick<AgentRun, "card_id" | "updated_at" | "open_question" | "parent_run_id" | "role">[], items: InboxItem[], cardId: string): CardAttention {
  const latest = runs.filter(run => run.card_id === cardId && isMainRun(run)).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const pending = items.filter((item): item is VerificationItem =>
    item.type === "verification" && item.card?.id === cardId && item.verification.state === "pending");
  return { question: !!latest?.open_question?.trim(), pending: pending.length };
}

import { useEffect, useRef, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { api } from "@/lib/api";
import type { VerificationItem } from "@/lib/apiTypes";
import { useAction } from "./shared";
import { NextButton, NextNotice } from "./next-ui";

type Settled = { item: VerificationItem; command: "confirm" | "return" };

/**
 * 助手回写的待核验进展：列出、确认、退回（`POST /api/inbox/verifications`）。命令面板（SHELL-04.07）和派单时间线末尾共用。
 * `match` 决定列哪些；`refreshKey` 变化时重新读；确认和退回的结果留在 `settled` 里，供就地显示。
 */
export function useVerificationQueue({ match, refreshKey, refresh, onSettled }: {
  match: (item: VerificationItem) => boolean;
  refreshKey: string;
  refresh: () => Promise<void>;
  onSettled?: (command: "confirm" | "return", left: number) => void;
}) {
  const [pending, setPending] = useState<VerificationItem[]>([]);
  const [settled, setSettled] = useState<Settled[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const action = useAction();
  const matchRef = useRef(match);
  matchRef.current = match;

  useEffect(() => {
    let cancelled = false;
    api.inbox("pending", "verification").then(({ items }) => {
      if (!cancelled) setPending((items as VerificationItem[]).filter(item => matchRef.current(item)));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [refreshKey]);

  const settle = (item: VerificationItem, command: "confirm" | "return") => action.run(async () => {
    const reason = reasons[item.id]?.trim() || undefined;
    const [result] = (await api.inboxVerifications({ action: command, items: [
      { id: item.id, expected_revision: item.verification.revision, ...(command === "return" ? { reason } : {}) }] })).results;
    if (!result.ok) throw new Error(result.error || "处理失败");
    const left = pending.filter(row => row.id !== item.id);
    setPending(left);
    setSettled(current => [...current, { item, command }]);
    await refresh();
    onSettled?.(command, left.length);
  });

  return {
    pending, settled, busy: action.busy, error: action.error,
    reason: (id: string) => reasons[id] ?? "",
    setReason: (id: string, text: string) => setReasons(current => ({ ...current, [id]: text })),
    settle,
  };
}

export type VerificationQueue = ReturnType<typeof useVerificationQueue>;

/** 待核验列表：每条带退回原因、「退回」「确认」；确认后原地换成「已应用到行动卡」，给了 `onView` 就附「查看」。 */
export function NextVerificationRows({ queue, onView, hideSettled }: { queue: VerificationQueue; onView?: () => void; hideSettled?: boolean }) {
  const { pending } = queue;
  const settled = hideSettled ? [] : queue.settled;
  if (!pending.length && !settled.length) return null;
  return <div className="next-verify-list">
    {queue.error && <NextNotice tone="danger">{queue.error}</NextNotice>}
    {pending.length > 0 && <span className="next-verify-hint">待核验进展（{pending.length}）：助手回写的内容确认后才会写进卡片</span>}
    {pending.map(item => <div key={item.id} className="next-verify-item">
      <p className="next-verify-text">{item.title}</p>
      <textarea rows={1} aria-label="退回原因" className="next-field-textarea" value={queue.reason(item.id)} placeholder="退回时写明原因（可不填）"
        onChange={event => queue.setReason(item.id, event.target.value)} />
      <div className="next-verify-row is-end">
        <NextButton size="sm" variant="ghost" disabled={queue.busy} onClick={() => void queue.settle(item, "return")}>退回</NextButton>
        <NextButton size="sm" variant="primary" disabled={queue.busy} onClick={() => void queue.settle(item, "confirm")}>确认</NextButton>
      </div>
    </div>)}
    {settled.map(({ item, command }) => <div key={item.id} className="next-verify-item" role="status">
      <p className="next-verify-text">{item.title}</p>
      {command === "confirm"
        ? <div className="next-verify-row is-ok"><BadgeCheck className="size-4" aria-hidden="true" /><span>已应用到行动卡</span>
          {onView && <>· <NextButton size="sm" variant="ghost" disabled={queue.busy} onClick={onView}>查看</NextButton></>}</div>
        : <p className="next-verify-hint">已退回，原因已记下。</p>}
    </div>)}
  </div>;
}

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { ActivityEntry } from "@/lib/apiTypes";
import { mergeActivity } from "@/lib/cardActivity";
import { Notice } from "./shared";
import { NextEmpty } from "./next-ui";

/** 卡片动态列表（CARD-06.02）：同一秒内、同一来源、内容相同的记录合并显示，标「×N」。 */
export function NextCardActivityList({
  cardId,
  revision,
  onCountChange,
}: {
  cardId: string;
  revision: number;
  onCountChange?: (count: number) => void;
}) {
  const [entries, setEntries] = useState<ActivityEntry[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api
      .cardActivity(cardId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setEntries(result.items);
        onCountChange?.(result.items.length);
        setError("");
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => controller.abort();
  }, [cardId, revision]);

  return (
    <>
      {error && <Notice error>{error}</Notice>}
      {!entries && !error && <NextEmpty>正在读取动态…</NextEmpty>}
      {entries && !entries.length && <NextEmpty>还没有动态。</NextEmpty>}
      {!!entries?.length && (
        <ol className="grid gap-2">
          {mergeActivity(entries).map(({ entry, view, count }) => {
            return (
              <li key={entry.id} data-activity-kind={entry.actor.kind} className="next-list-row">
                <div className="min-w-0 flex-1 grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-xs">{view.who}</span>
                    {view.reason && <span className="next-muted-xs">{view.reason}</span>}
                  </div>
                  <p className="break-words text-sm">{view.what}{count > 1 && <span className="next-muted-xs ml-1.5 tabular-nums" aria-label={`合并了 ${count} 条相同记录`}>×{count}</span>}</p>
                  {view.source && <p className="next-muted-xs">来源：{view.source}</p>}
                </div>
                <time className="next-muted-xs shrink-0 tabular-nums" dateTime={entry.at}>
                  {entry.at.slice(0, 16).replace("T", " ")}
                </time>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

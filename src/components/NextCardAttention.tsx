import { useEffect, useMemo, useState } from "react";
import { CircleHelp, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { cardAttention } from "@/lib/cardAttention";
import { useRuns } from "@/hooks/useRuns";
import type { InboxItem } from "@/lib/apiTypes";

const POLL_MS = 5000;

/** 本卡的待核验回写：回写走接口登记，没有专门的推送，所以按页面可见时轮询，并随卡片/派单变化重读。 */
function usePendingVerifications(revision: number) {
  const [items, setItems] = useState<InboxItem[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try { setItems((await api.inbox("pending", "verification", controller.signal)).items); } catch { /* 下一轮再读 */ }
      if (!controller.signal.aborted) timer = setTimeout(() => void tick(), POLL_MS);
    };
    void tick();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [revision]);
  return items;
}

/**
 * 卡片页标题行旁的提示条（CARD-08.01）：助手提问还没回答、有回写等你核验时才出现，什么都没有就什么都不显示。
 * 点击打开命令面板里现成的「派单进展」，在那里回答或确认。
 */
export function NextCardAttention({ cardId, revision, openPalette }: { cardId: string; revision: number; openPalette?: () => void }) {
  const { runs } = useRuns("");
  const items = usePendingVerifications(revision);
  const { question, pending } = useMemo(() => cardAttention(runs, items, cardId), [runs, items, cardId]);
  if (!openPalette || (!question && !pending)) return null;
  return (
    <div className="next-card-attention" data-feature="CARD-08.01" role="group" aria-label="待你处理">
      {question && (
        <button type="button" className="next-card-attention-chip" onClick={openPalette}>
          <CircleHelp className="size-3.5" aria-hidden="true" />助手提问待回答
        </button>
      )}
      {pending > 0 && (
        <button type="button" className="next-card-attention-chip" onClick={openPalette}>
          <ShieldCheck className="size-3.5" aria-hidden="true" />{pending} 条回写待核验
        </button>
      )}
    </div>
  );
}

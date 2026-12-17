import { useEffect } from "react";
import { getDispatchDraft, updateDispatchDraft } from "@/lib/dispatchDrafts";
import { replaceWorkdirLine } from "@/lib/dispatchPromptSync";

/**
 * 本机运行只改了执行目录时，不作废已生成的指令，只替换提示词里「执行目录：」那一行；
 * 用户删掉那一行就不再替换。草稿里的 `workdir` 记着提示词当前对应的目录，旧草稿没有记录时只补记、不动提示词。
 */
export function useWorkdirLineSync(cardId: string, dir: string, enabled: boolean, prompt: string) {
  useEffect(() => {
    if (!enabled || !prompt) return;
    const latest = getDispatchDraft(cardId);
    if (latest.workdir === dir) return;
    if (latest.workdir === undefined) { updateDispatchDraft(cardId, { workdir: dir }); return; }
    updateDispatchDraft(cardId, {
      workdir: dir,
      prompt: replaceWorkdirLine(latest.prompt, dir),
      generatedPrompt: latest.generatedPrompt && replaceWorkdirLine(latest.generatedPrompt, dir),
    });
  }, [cardId, dir, enabled, prompt]);
}

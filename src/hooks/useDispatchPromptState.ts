import { useEffect } from "react";
import { getDispatchDraft, updateDispatchDraft, type DispatchDraft } from "@/lib/dispatchDrafts";
import { promptHandEdited, replaceWorkdirLine, restoreUndoSnapshot } from "@/lib/dispatchPromptSync";

/**
 * 派单面板里提示词的状态：是否被手改过、「撤回」快照、本机运行只改执行目录时只替换提示词里那一行。
 * 草稿的 `workdir` 记着提示词当前对应的目录，旧草稿没有记录时只补记、不动提示词；用户删掉那一行就不再替换。
 */
export function useDispatchPromptState({ cardId, draft, orca, dir, goal, criteria }: {
  cardId: string;
  draft: DispatchDraft;
  orca: boolean;
  dir: string;
  goal: string;
  criteria: string;
}) {
  const { prompt } = draft;
  const handEdited = promptHandEdited({
    prompt, generatedPrompt: draft.generatedPrompt, goal, completionCriteria: criteria, dir: orca ? undefined : dir,
  });
  useEffect(() => {
    if (orca || !prompt) return;
    const latest = getDispatchDraft(cardId);
    if (latest.workdir === dir) return;
    if (latest.workdir === undefined) { updateDispatchDraft(cardId, { workdir: dir }); return; }
    updateDispatchDraft(cardId, {
      workdir: dir,
      prompt: replaceWorkdirLine(latest.prompt, dir),
      generatedPrompt: latest.generatedPrompt && replaceWorkdirLine(latest.generatedPrompt, dir),
    });
  }, [cardId, dir, orca, prompt]);
  return {
    handEdited,
    hasUndo: Boolean(draft.undoSnapshot),
    /** 重新生成成功时写进草稿的字段：记下生成时的目录，并在手改过时留一份撤回快照。 */
    onGenerated: (): Partial<DispatchDraft> => ({
      workdir: dir,
      undoSnapshot: handEdited ? { prompt, generatedPrompt: draft.generatedPrompt } : undefined,
    }),
    undo: () => {
      if (!draft.undoSnapshot) return;
      updateDispatchDraft(cardId, { ...restoreUndoSnapshot(draft.undoSnapshot, orca ? undefined : dir), workdir: dir, undoSnapshot: undefined });
    },
  };
}

import { NextButton } from "./next-ui";

/**
 * 提示词下方的说明（DISPATCH-06.03）：条件变了要重新生成时，先说清会不会冲掉手改的提示词；
 * 重新生成之后，如果冲掉了手改的版本，给一次「撤回」。
 */
export function NextDispatchPromptNotes({ hasPrompt, conditionsChanged, handEdited, undoPrompt, onUndo }: {
  hasPrompt: boolean;
  conditionsChanged: boolean;
  handEdited: boolean;
  undoPrompt?: string;
  onUndo: () => void;
}) {
  const showWarning = hasPrompt && (conditionsChanged || handEdited);
  if (!showWarning && !undoPrompt) return null;
  return (
    <div data-feature="DISPATCH-06.03" className="next-dp-notes">
      {hasPrompt && conditionsChanged && (
        <div className="next-dp-notice-info">
          派单条件已变更，点击「生成指令」更新提示词。{handEdited && "重新生成会覆盖你对提示词的修改。"}
        </div>
      )}
      {hasPrompt && !conditionsChanged && handEdited && (
        <div className="next-dp-notice-info">你改过提示词；重新生成会覆盖你对提示词的修改。</div>
      )}
      {undoPrompt && (
        <div className="next-dp-notice-info" role="status">
          已重新生成，你手改的提示词被替换了。
          <NextButton variant="ghost" size="sm" onClick={onUndo}>撤回，恢复我改的版本</NextButton>
        </div>
      )}
    </div>
  );
}

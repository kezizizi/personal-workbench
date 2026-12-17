/** 「追加一句话」的输入草稿：按运行 id 存本机，刷新后还在，发送成功后清掉（做法同 dispatchDrafts.ts）。 */
const key = (runId: string) => `workbench.runReplyDraft.v1.${runId}`;

export function readRunReplyDraft(runId: string): string {
  try { return localStorage.getItem(key(runId)) ?? ""; } catch { return ""; }
}

export function saveRunReplyDraft(runId: string, text: string) {
  try {
    if (text) localStorage.setItem(key(runId), text);
    else localStorage.removeItem(key(runId));
  } catch { /* 存不了也不影响输入框本身 */ }
}

export function clearRunReplyDraft(runId: string) {
  saveRunReplyDraft(runId, "");
}

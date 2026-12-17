import { syncBriefFieldsInPrompt } from "./dispatchDrafts.ts";

const WORKDIR_LINE = /^([ \t]*(?:[-*][ \t]*)?执行目录[：:][ \t]*)[^\r\n]*$/m;

/**
 * 只替换提示词里「执行目录：」那一行的内容；用户删掉了这一行就原样返回，不再补回。
 * 目录为空时写「未设置」，与后端生成的提示词一致。
 */
export function replaceWorkdirLine(prompt: string, dir: string): string {
  const value = dir.trim() || "未设置";
  return prompt.replace(WORKDIR_LINE, (_, head: string) => `${head}${value}`);
}

/**
 * 提示词是不是被用户手改过：与「刚生成的稿子套上当前的目标、完成标准、执行目录」比较，
 * 这三处是系统会自动同步的，不算手改。没有生成稿可比（旧草稿）时按未改处理。
 * `dir` 为 undefined 表示这条通道不同步执行目录（交给 Orca：目录一变就整体重新生成）。
 */
export function promptHandEdited(input: {
  prompt: string;
  generatedPrompt?: string;
  goal: string;
  completionCriteria: string;
  dir?: string;
}): boolean {
  const { prompt, generatedPrompt, goal, completionCriteria, dir } = input;
  if (!prompt.trim() || !generatedPrompt) return false;
  let expected = syncBriefFieldsInPrompt(generatedPrompt, goal, completionCriteria);
  if (dir !== undefined) expected = replaceWorkdirLine(expected, dir);
  return prompt.trimEnd() !== expected.trimEnd();
}

/** 撤回：恢复重新生成前被冲掉的手改提示词（和当时的生成稿），目录行按当前卡片的执行目录再替换一次。`dir` 为 undefined（Orca）不替换。 */
export function restoreUndoSnapshot(
  snapshot: { prompt: string; generatedPrompt?: string },
  dir?: string,
): { prompt: string; generatedPrompt?: string } {
  if (dir === undefined) return { prompt: snapshot.prompt, generatedPrompt: snapshot.generatedPrompt };
  return {
    prompt: replaceWorkdirLine(snapshot.prompt, dir),
    generatedPrompt: snapshot.generatedPrompt === undefined ? undefined : replaceWorkdirLine(snapshot.generatedPrompt, dir),
  };
}

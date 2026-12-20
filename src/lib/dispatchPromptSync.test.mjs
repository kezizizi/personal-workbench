import assert from "node:assert/strict";
import test from "node:test";
import { promptHandEdited, replaceWorkdirLine } from "./dispatchPromptSync.ts";

const prompt = [
  "一、核心目标",
  "- 目标：写路线图",
  "- 完成标准：一页",
  "- 截止时间：无",
  "",
  "四、执行目录、工具与回写、权限",
  "- 执行目录：未设置",
  "- 权限：默认",
].join("\n");

test("replaceWorkdirLine replaces only the workdir line", () => {
  const next = replaceWorkdirLine(prompt, "C:\work\$1 proj");
  assert.ok(next.includes("- 执行目录：C:\work\$1 proj\n- 权限：默认"));
  assert.equal(next.replace("C:\work\$1 proj", "未设置"), prompt);
});

test("replaceWorkdirLine leaves the prompt alone when the user deleted the line", () => {
  const edited = prompt.replace("- 执行目录：未设置\n", "");
  assert.equal(replaceWorkdirLine(edited, "D:/x"), edited);
});

test("replaceWorkdirLine writes 未设置 for an empty directory", () => {
  assert.ok(replaceWorkdirLine(replaceWorkdirLine(prompt, "D:/x"), "  ").includes("- 执行目录：未设置"));
});

test("promptHandEdited ignores automatic goal and directory sync but sees manual edits", () => {
  const input = { prompt, generatedPrompt: prompt, goal: "写路线图", completionCriteria: "一页", dir: "" };
  assert.equal(promptHandEdited(input), false);
  const synced = replaceWorkdirLine(prompt, "D:/x").replace("目标：写路线图", "目标：新目标");
  assert.equal(promptHandEdited({ ...input, prompt: synced, goal: "新目标", dir: "D:/x" }), false);
  assert.equal(promptHandEdited({ ...input, prompt: `${prompt}\n我手改的一句` }), true);
  assert.equal(promptHandEdited({ ...input, generatedPrompt: undefined, prompt: "随便" }), false);
  assert.equal(promptHandEdited({ ...input, dir: undefined, prompt }), false);
});

import { restoreUndoSnapshot } from "./dispatchPromptSync.ts";

test("restoreUndoSnapshot re-applies the current directory to the restored hand-edited prompt", () => {
  const handEdited = `${prompt}\n我手改的一句`;
  const restored = restoreUndoSnapshot({ prompt: handEdited, generatedPrompt: prompt }, "D:/now");
  assert.ok(restored.prompt.includes("- 执行目录：D:/now\n"));
  assert.ok(restored.prompt.endsWith("我手改的一句"));
  assert.ok(restored.generatedPrompt.includes("- 执行目录：D:/now"));
  // 没有生成稿、或 Orca（不同步目录）时原样返回
  assert.equal(restoreUndoSnapshot({ prompt: handEdited }, "D:/now").generatedPrompt, undefined);
  assert.equal(restoreUndoSnapshot({ prompt: handEdited, generatedPrompt: prompt }).prompt, handEdited);
});

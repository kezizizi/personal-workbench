import assert from "node:assert/strict";
import test from "node:test";
import {
  disabledSendReason,
  filterDispatchedWorkspaces,
  groupWorkspaces,
  groupTimeline,
  isDuplicateAssignmentPrompt,
  orderRuns,
} from "./dispatchDeskHelpers.ts";

test("orderRuns places lead runs before their assignment children", () => {
  const runs = [
    { id: "run-assign-2", role: "assignment", parent_run_id: "run-lead", created_at: "2026-12-11T10:02:00Z" },
    { id: "run-solo", role: "solo", created_at: "2026-12-11T10:00:00Z" },
    { id: "run-lead", role: "lead", created_at: "2026-12-11T10:01:00Z" },
    { id: "run-assign-1", role: "assignment", parent_run_id: "run-lead", created_at: "2026-12-11T10:01:30Z" },
  ];
  const ordered = orderRuns(runs);
  assert.deepEqual(
    ordered.map((r) => r.id),
    ["run-solo", "run-lead", "run-assign-1", "run-assign-2"],
  );
});

test("filterDispatchedWorkspaces excludes cards without runs", () => {
  const projects = [
    { id: "CARD-1", name: "已派单卡", status: "in_progress" },
    { id: "CARD-2", name: "未派单卡", status: "pending" },
    { id: "CARD-3", name: "已归档已派单", status: "done" },
    { id: "CARD-4", name: "已归档未派单", status: "archived" },
  ];
  const runs = [
    { id: "run-1", card_id: "CARD-1", created_at: "2026-12-11T10:00:00Z" },
    { id: "run-2", card_id: "CARD-3", created_at: "2026-12-11T09:00:00Z" },
    { id: "run-deleted", card_id: "CARD-MISSING", created_at: "2026-12-11T08:00:00Z" },
  ];
  const grouped = groupWorkspaces(projects, runs);
  const active = filterDispatchedWorkspaces(grouped, false);
  const archived = filterDispatchedWorkspaces(grouped, true);

  assert.deepEqual(active.map((w) => w.id), ["CARD-1"]);
  assert.deepEqual(archived.map((w) => w.id), ["CARD-3", "CARD-MISSING"]);
});

test("isDuplicateAssignmentPrompt detects duplicate prompt on assignment sub-run", () => {
  const assignmentRun = { role: "assignment", instruction: "  请检查测试结果  " };
  const soloRun = { role: "solo", instruction: "请检查测试结果" };

  assert.equal(
    isDuplicateAssignmentPrompt(assignmentRun, { kind: "user_message", prompt: true, text: "请检查测试结果" }),
    true,
  );
  assert.equal(
    isDuplicateAssignmentPrompt(assignmentRun, { kind: "user_message", prompt: false, text: "请检查测试结果" }),
    false,
  );
  assert.equal(
    isDuplicateAssignmentPrompt(soloRun, { kind: "user_message", prompt: true, text: "请检查测试结果" }),
    false,
  );
});

test("groupWorkspaces uses safe placeholder name for deleted cards", () => {
  const grouped = groupWorkspaces([], [{ id: "run-del", card_id: "CARD-DELETED-99", created_at: "2026-12-11T10:00:00Z" }]);
  const ws = grouped.get("CARD-DELETED-99");
  assert.equal(ws?.name, "已删除的行动卡");
  assert.equal(ws?.archived, true);
});

test("disabledSendReason explains why send is disabled", () => {
  assert.equal(disabledSendReason("send", "hello", { state: "running" }, false), "正在发送…");
  assert.equal(disabledSendReason("interrupt", "hello", { state: "running" }, false), "正在中断…");
  assert.equal(disabledSendReason("resume", "hello", { state: "done" }, true), "正在恢复…");
  assert.equal(disabledSendReason(false, "hello", { state: "queued" }, false), "排队中，开始运行后可发送");
  assert.equal(disabledSendReason(false, "hello", { state: "done" }, false), "当前运行已结束且不支持继续");
  assert.equal(disabledSendReason(false, "   ", { state: "running" }, true), "输入内容后可发送");
  assert.equal(disabledSendReason(false, "继续", { state: "running" }, false), "");
  assert.equal(disabledSendReason(false, "继续", { state: "done" }, true), "");
});

test("stepLabels shows step text and keeps ids for the details fold", async () => {
  const { stepLabels } = await import("./dispatchDeskHelpers.ts");
  const card = { action_graph: { version: 1, nodes: [{ id: "s_4fbd16d4", text: "实现三层精简卡片" }], edges: [] } };
  assert.deepEqual(stepLabels(card, ["s_4fbd16d4", "s_gone"]), [
    { id: "s_4fbd16d4", label: "实现三层精简卡片" },
    { id: "s_gone", label: "已删除的步骤" },
  ]);
  assert.deepEqual(stepLabels(undefined, ["s_1"]), [{ id: "s_1", label: "已删除的步骤" }]);
});

test("mergeTimelineEvents coalesces adjacent stream chunks per turn without merging across tools", async () => {
  const { mergeTimelineEvents } = await import("./dispatchDeskHelpers.ts");
  const merged = mergeTimelineEvents([
    { seq: 1, turn: 1, kind: "message", text: "## 标题\n" },
    { seq: 2, turn: 1, kind: "message", text: "- 第一条" },
    { seq: 3, turn: 1, kind: "tool_call", tool: "read" },
    { seq: 4, turn: 1, kind: "message", text: "后续" },
    { seq: 5, turn: 2, kind: "message", text: "下一轮" },
    { seq: 6, turn: 2, kind: "thinking", text: "思考1" },
    { seq: 7, turn: 2, kind: "thinking", text: "思考2" },
  ]);
  assert.equal(merged.length, 5);
  assert.equal(merged[0].text, "## 标题\n- 第一条");
  assert.equal(merged[2].text, "后续");
  assert.equal(merged[3].text, "下一轮");
  assert.equal(merged[4].text, "思考1思考2");
});

test("groupTimeline folds finished turns and keeps the running turn open", () => {
  const events = [
    { seq: 1, kind: "user_message", turn: 1, text: "做" },
    { seq: 2, kind: "thinking", turn: 1, text: "想" },
    { seq: 3, kind: "tool_call", turn: 1, tool: "Read", summary: "a.py" },
    { seq: 4, kind: "tool_result", turn: 1, ok: true },
    { seq: 5, kind: "message", turn: 1, text: "答" },
    { seq: 6, kind: "turn_ended", turn: 1, ok: true },
    { seq: 7, kind: "thinking", turn: 2, text: "再想" },
  ];
  const running = groupTimeline(events, true);
  assert.deepEqual(running.map((item) => item.type), ["event", "process", "event", "event", "process"]);
  assert.equal(running[1].settled, true);
  assert.equal(running[1].events.length, 2);
  assert.equal(running[4].settled, false);
  assert.equal(groupTimeline(events, false)[4].settled, true);
});

test("groupTimeline merges a finished turn's process events into one block, keeping answers outside", () => {
  const events = [
    { seq: 1, kind: "user_message", turn: 1, text: "做" },
    { seq: 2, kind: "thinking", turn: 1, text: "想" },
    { seq: 3, kind: "message", turn: 1, text: "先说一句" },
    { seq: 4, kind: "tool_call", turn: 1, tool: "Read", summary: "a.py" },
    { seq: 5, kind: "message", turn: 1, text: "再说一句" },
    { seq: 6, kind: "tool_call", turn: 1, tool: "Edit", summary: "b.py" },
    { seq: 7, kind: "turn_ended", turn: 1, ok: true },
  ];
  const done = groupTimeline(events, false);
  assert.deepEqual(done.map((item) => item.type), ["event", "process", "event", "event", "event"]);
  assert.equal(done[1].events.length, 3);
  // 运行中的当前一轮保持时间顺序，不跨回答合并
  const live = groupTimeline(events.slice(0, 6), true);
  assert.deepEqual(live.map((item) => item.type), ["event", "process", "event", "process", "event", "process"]);
  assert.ok(live.every((item) => item.type === "event" || item.settled === false));
});

import { awaitingAnswer, pendingQuestion, runStateLabel } from "./dispatchDeskHelpers.ts";

test("pendingQuestion reads the last question that has no user message after it", () => {
  const events = [
    { seq: 1, kind: "question", text: "用哪个分支？" },
    { seq: 2, kind: "turn_ended", text: "" },
  ];
  assert.equal(pendingQuestion({ open_question: "" }, events), "用哪个分支？");
  assert.equal(pendingQuestion({ open_question: "用哪个分支？" }, [...events, { seq: 3, kind: "user_message", text: "main" }]), "");
});

test("pendingQuestion falls back to the run's open_question when no events are loaded", () => {
  assert.equal(pendingQuestion({ open_question: "还有问题" }), "还有问题");
  assert.equal(pendingQuestion({ open_question: "还有问题" }, []), "还有问题");
  assert.equal(pendingQuestion({}), "");
});

test("a finished run with an unanswered question shows 等你回答 instead of 已完成", () => {
  const asked = { state: "done", open_question: "用哪个分支？" };
  assert.equal(awaitingAnswer(asked), true);
  assert.equal(runStateLabel(asked), "等你回答");
  assert.equal(runStateLabel({ state: "done", open_question: "" }), "已完成");
  assert.equal(runStateLabel({ state: "running", open_question: "x" }), "运行中");
  assert.equal(runStateLabel({ state: "failed", open_question: "x" }), "等你回答 · 失败");
});

test("sub-runs never show 等你回答, and failed or interrupted runs with a question keep their state", () => {
  const asked = { open_question: "用哪个分支？" };
  assert.equal(awaitingAnswer({ ...asked, state: "done", role: "assignment" }), false);
  assert.equal(awaitingAnswer({ ...asked, state: "done", parent_run_id: "run-lead" }), false);
  assert.equal(runStateLabel({ ...asked, state: "done", role: "assignment" }), "已完成");
  assert.equal(runStateLabel({ ...asked, state: "failed", role: "lead" }), "等你回答 · 失败");
  assert.equal(runStateLabel({ ...asked, state: "interrupted" }), "等你回答 · 已中断");
  assert.equal(runStateLabel({ ...asked, state: "queued" }), "排队中");
  assert.equal(runStateLabel({ state: "failed", open_question: "" }), "失败");
});

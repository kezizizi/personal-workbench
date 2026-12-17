import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collectionResultLine, currentStageSentence, mergeCollectRows, failureSentence, formatMoment, friendlyWechatError, lastRunLine, overallPercent,
  sourceLabel, stalledHint, toolLabel, visibleTypes, confirmButtonLabel, confirmReceipt, draftHasEdits, parseStoredDrafts, pruneDrafts, reconcileDrafts,
} from "./nextInbox.ts";

const run = (patch = {}) => ({ state: "running", stage: "history", elapsed_seconds: 12, stages: [], ...patch });

test("内部词换成大白话", () => {
  assert.equal(sourceLabel("wechat"), "微信");
  assert.equal(sourceLabel(""), "手动");
  assert.equal(toolLabel("create_calendar_entry"), "新建日程");
  assert.equal(toolLabel("some_internal_tool"), "助手建议");
});

test("总体进度按阶段推算，不展示逐阶段列表", () => {
  assert.equal(overallPercent(run({ stage: "prepare" })), 0);
  assert.equal(overallPercent(run({ stage: "history" })), 20);
  assert.equal(overallPercent(run({ stage: "history", progress: { completed: 1, total: 2 } })), 25);
  assert.equal(overallPercent(run({ stage: "brief" })), 90);
  assert.equal(currentStageSentence(run({ stage: "binding" })), "当前阶段：整理附件");
  assert.ok(!currentStageSentence(run({ stage: "binding" })).includes("绑定"));
});

test("失败只写一次失败阶段与原因", () => {
  const failed = run({ state: "failed", stage: "history", stages: [
    { stage: "discover", state: "success" }, { stage: "history", state: "failed", error_detail: "读取超时" }] });
  assert.equal(failureSentence(failed), "在「读取历史消息」阶段失败：读取超时");
});

test("顶部一行状态与停滞提示", () => {
  assert.equal(lastRunLine(undefined), "还没有采集记录");
  assert.equal(lastRunLine(run({ state: "success", started_at: "2026-12-11T09:30:00", elapsed_seconds: 42 })), "上次采集 2026-12-11 09:30 · 成功");
  const now = Date.parse("2026-12-11T10:10:00Z");
  assert.match(stalledHint(run({ last_progress_at: "2026-12-11T10:00:00Z" }), now), /已 10 分钟没有进展.*设置 → 诊断/);
});

test("时间一律 24 小时制", () => {
  assert.equal(formatMoment("2026-12-11T09:30:00"), "2026-12-11 09:30");
});

test("采集结果一句话", () => {
  assert.equal(collectionResultLine({ total_messages: 5, watermark_advanced: false }), "已归档 5 条消息，采集进度没有前移");
  assert.ok(!collectionResultLine({ total_messages: 5, watermark_advanced: true }).includes("水位线"));
});

test("类型筛选：待处理隐藏 0 项，已处理只留有记录的", () => {
  const types = [{ type: "candidate", count: 2 }, { type: "review", count: 0 }, { type: "proposal", count: 0 }];
  assert.deepEqual(visibleTypes(types, "pending", [], "").map(row => row.type), ["candidate"]);
  assert.deepEqual(visibleTypes(types, "pending", [], "review").map(row => row.type), ["candidate", "review"]);
  assert.deepEqual(visibleTypes(types, "handled", ["proposal"], "").map(row => row.type), ["proposal"]);
});

test("带时区的时间按工作台时区换算，不跟浏览器时区", () => {
  const browser = process.env.TZ;
  assert.equal(formatMoment("2026-12-11T01:30:00Z", "Asia/Shanghai"), "2026-12-11 09:30");
  assert.equal(formatMoment("2026-12-11T01:30:00Z", "America/New_York"), "2026-12-10 20:30");
  assert.equal(lastRunLine(run({ state: "success", finished_at: "2026-12-11T01:30:00Z", elapsed_seconds: 1 }), "Asia/Shanghai"), "上次采集 2026-12-11 09:30 · 成功");
  assert.ok(browser === undefined || typeof browser === "string");
});

test("后端英文错误换成中文", () => {
  assert.equal(friendlyWechatError("wechat log not found or restricted"), "该归档位于受保护子树，工作台无法分析。");
  assert.equal(friendlyWechatError("模型超时"), "模型超时");
});

test("轮次与归档合成一个倒序列表，配对的放同一行", () => {
  const r = (id, finished, after) => run({ run_id: id, started_at: finished.replace(":30:", ":29:"), finished_at: finished, outcomes: { messages: 3, watermark_before: null, watermark_after: after } });
  const runs = [r("a", "2026-12-11T09:30:00", "2026-12-11T09:30:00"), r("b", "2026-12-12T09:30:00", null)];
  const logs = [
    { md_path: "l1", mtime: "2026-12-11 09:31", window: { end: "2026-12-11T09:30:00" } },
    { md_path: "l2", mtime: "2026-12-10 08:00", window: { end: "2026-12-10T08:00:00" } },
  ];
  const rows = mergeCollectRows(runs, logs);
  assert.deepEqual(rows.map(row => [row.run?.run_id, row.log?.md_path]), [["b", undefined], ["a", "l1"], [undefined, "l2"]]);
});

test("配对：共享进度的无归档轮次不抢归档；同分钟短轮次与 0 条轮次", () => {
  const mk = (id, state, started, finished, messages, after) => run({ run_id: id, state, started_at: started, finished_at: finished, outcomes: { messages, watermark_before: null, watermark_after: after } });
  const mark = "2026-12-11T09:30:00";
  const runs = [
    mk("new-empty", "success", "2026-12-11T10:00:00", "2026-12-11T10:00:30", 0, mark),
    mk("new-fail", "failed", "2026-12-11T09:45:00", "2026-12-11T09:45:30", 0, mark),
    mk("old-ok", "success", "2026-12-11T09:30:10", "2026-12-11T09:30:40", 3, mark),
  ];
  const logs = [{ md_path: "l", mtime: "2026-12-11 09:30", window: { end: mark } }];
  assert.deepEqual(mergeCollectRows(runs, logs).map(row => [row.run?.run_id, row.log?.md_path]),
    [["new-empty", undefined], ["new-fail", undefined], ["old-ok", "l"]]);
  // mtime 向下取整到分钟：比起点早 30 秒也能配上（不依赖进度）
  const short = [mk("s", "success", "2026-12-11T09:31:20", "2026-12-11T09:31:30", 1, null)];
  assert.equal(mergeCollectRows(short, [{ md_path: "m", mtime: "2026-12-11 09:31", window: null }])[0].run?.run_id, "s");
  // 多个同进度成功轮次：优先时间窗含 mtime 的
  const two = [mk("a", "success", "2026-12-11T11:00:00", "2026-12-11T11:00:30", 2, mark), mk("b", "success", "2026-12-11T09:30:10", "2026-12-11T09:30:40", 2, mark)];
  assert.equal(mergeCollectRows(two, logs).find(row => row.log)?.run?.run_id, "b");
  // 没有轮次数据时归档仍然成行
  assert.equal(mergeCollectRows([], logs).length, 1);
});

const blankDraft = (patch = {}) => ({ action: "", cardId: "", fields: {}, dropped: [], ...patch });

test("确认按钮写出落地方式和目标卡名，卡名太长就截断", () => {
  assert.equal(confirmButtonLabel(blankDraft()), "确认");
  assert.equal(confirmButtonLabel(blankDraft({ action: "entry" })), "确认：建为日程");
  assert.equal(confirmButtonLabel(blankDraft({ action: "append" })), "确认：追加到某张卡");
  assert.equal(confirmButtonLabel(blankDraft({ action: "append", cardId: "p1" }), "整理季度产品路线图"), "确认：追加到「整理季度产品路线图」");
  assert.equal(confirmButtonLabel(blankDraft({ action: "append", cardId: "p1" }), "把全部年度规划材料整理成一份汇总报告"), "确认：追加到「把全部年度规划材料整理成…」");
});

test("确认后的回执写明去向并带链接", () => {
  const ok = (id, kind, target) => ({ id, ok: true, result: { kind, id: target, card_id: target } });
  assert.deepEqual(confirmReceipt([ok("c1", "entry", "e1")], { titleOf: () => "周五组会", cardNameOf: () => undefined }),
    { text: "已建为日程「周五组会」", link: { kind: "entry", id: "e1" } });
  assert.deepEqual(confirmReceipt([ok("c2", "append", "p1")], { titleOf: () => "补充说明", cardNameOf: id => id === "p1" ? "整理季度产品路线图" : undefined }),
    { text: "已追加到「整理季度产品路线图」", link: { kind: "card", id: "p1" } });
  assert.deepEqual(confirmReceipt([ok("c1", "entry", "e1"), ok("c2", "append", "p1")], { titleOf: () => "", cardNameOf: () => undefined }),
    { text: "已确认 2 项", link: { kind: "handled" } });
  const failed = confirmReceipt([ok("c1", "entry", "e1"), { id: "c2", ok: false, error: "已被处理" }], { titleOf: () => "", cardNameOf: () => undefined });
  assert.equal(failed.text, "已确认 1 项，1 项未处理");
  assert.deepEqual(failed.link, { kind: "handled" });
  assert.deepEqual(confirmReceipt([{ id: "c1", ok: false, error: "x" }], { titleOf: () => "", cardNameOf: () => undefined }),
    { text: "1 项未处理：x" });
  assert.equal(confirmReceipt([{ id: "c1", ok: false }, { id: "c2", ok: false }], { titleOf: () => "", cardNameOf: () => undefined }).text,
    "2 项未处理，原因见各条目");
});

test("候选编辑草稿：只有改过字段才算有改动，存取时丢弃坏数据与已不在待处理里的条目", () => {
  assert.equal(draftHasEdits(blankDraft({ action: "entry" })), false);
  assert.equal(draftHasEdits(blankDraft({ fields: { title: "新标题" } })), true);
  assert.equal(draftHasEdits(blankDraft({ progress: "补充" })), true);
  assert.equal(draftHasEdits(blankDraft({ dropped: ["a.txt"] })), true);
  assert.deepEqual(parseStoredDrafts("不是 JSON"), {});
  assert.deepEqual(parseStoredDrafts(null), {});
  assert.deepEqual(parseStoredDrafts(JSON.stringify({ c1: { action: "entry", cardId: "", fields: { title: "改" }, dropped: [] }, c2: "坏", c3: { action: "x" } })),
    { c1: { action: "entry", cardId: "", fields: { title: "改" }, dropped: [] } });
  const drafts = { c1: blankDraft({ fields: { title: "a" } }), c2: blankDraft({ fields: { title: "b" } }), c3: blankDraft() };
  assert.deepEqual(Object.keys(pruneDrafts(drafts, ["c2"])), ["c2"]);
});

test("草稿带候选版本：版本变了整份丢弃，目标卡没了只丢目标卡", () => {
  const drafts = {
    a: blankDraft({ revision: 1, fields: { title: "改" } }),
    b: blankDraft({ revision: 2, action: "append", cardId: "gone", progress: "补充" }),
    c: blankDraft({ fields: { title: "旧草稿无版本" } }),
  };
  const result = reconcileDrafts(drafts, [{ id: "a", revision: 2 }, { id: "b", revision: 2 }, { id: "c", revision: 5 }], ["p1"]);
  assert.deepEqual(Object.keys(result.drafts).sort(), ["b", "c"]);
  assert.deepEqual(result.stale, ["a"]);
  assert.equal(result.drafts.b.cardId, "");
  assert.equal(result.drafts.b.progress, "补充");
  assert.equal(parseStoredDrafts(JSON.stringify({ a: { revision: 3, action: "", cardId: "", fields: {}, dropped: [] } })).a.revision, 3);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { cardAttention, isMainRun } from "./cardAttention.ts";

const run = (over) => ({ card_id: "c1", updated_at: "2026-12-17T10:00:00", open_question: "", ...over });
const verification = (cardId, state = "pending") => ({ type: "verification", id: `v-${cardId}-${state}`, card: { id: cardId }, verification: { state } });

test("nothing to show when there is no open question and no pending write-back", () => {
  assert.deepEqual(cardAttention([run({})], [], "c1"), { question: false, pending: 0 });
  assert.deepEqual(cardAttention([], [], "c1"), { question: false, pending: 0 });
});

test("only the latest run of this card decides whether a question is open", () => {
  const runs = [run({ updated_at: "2026-12-17T09:00:00", open_question: "旧问题" }), run({ updated_at: "2026-12-17T11:00:00" }),
    run({ card_id: "c2", updated_at: "2026-12-17T12:00:00", open_question: "别的卡" })];
  assert.equal(cardAttention(runs, [], "c1").question, false);
  assert.equal(cardAttention([run({ open_question: "用哪个版本？" })], [], "c1").question, true);
});

test("counts only pending verifications that belong to this card", () => {
  const items = [verification("c1"), verification("c1"), verification("c1", "confirmed"), verification("c2"), { type: "candidate", id: "x" }];
  assert.equal(cardAttention([], items, "c1").pending, 2);
});

test("assignment (sub) runs never decide the card's open question; only the main run does", () => {
  const main = run({ updated_at: "2026-12-17T09:00:00", open_question: "" });
  const child = run({ updated_at: "2026-12-17T10:00:00", open_question: "分工的提问", parent_run_id: "run-main", role: "assignment" });
  assert.equal(cardAttention([main, child], [], "c1").question, false);
  assert.equal(cardAttention([run({ open_question: "主运行的提问" }), child], [], "c1").question, true);
  assert.equal(isMainRun({ role: "lead" }), true);
  assert.equal(isMainRun({ parent_run_id: "run-main" }), false);
});

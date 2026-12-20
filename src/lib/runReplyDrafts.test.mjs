import assert from "node:assert/strict";
import test from "node:test";
import { clearRunReplyDraft, readRunReplyDraft, saveRunReplyDraft } from "./runReplyDrafts.ts";

const saved = new Map();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) },
});

test("reply drafts are kept per run and cleared after sending", () => {
  saveRunReplyDraft("run-a", "写到一半");
  saveRunReplyDraft("run-b", "另一条");
  assert.equal(readRunReplyDraft("run-a"), "写到一半");
  clearRunReplyDraft("run-a");
  assert.equal(readRunReplyDraft("run-a"), "");
  assert.equal(readRunReplyDraft("run-b"), "另一条");
  saveRunReplyDraft("run-b", "");
  assert.equal(saved.size, 0);
});

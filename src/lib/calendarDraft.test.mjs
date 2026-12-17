import assert from "node:assert/strict";
import { test } from "node:test";
import { clearEntryDraft, loadEntryDraft, saveEntryDraft, ENTRY_DRAFT_KEY } from "./calendarDraft.ts";

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { data, getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; } };
}
const draft = { title: "周会", location: "3 号会议室" };

test("a saved draft comes back, clearing removes it", () => {
  const s = fakeStorage();
  saveEntryDraft(draft, s);
  assert.deepEqual(loadEntryDraft(s), draft);
  clearEntryDraft(s);
  assert.equal(loadEntryDraft(s), null);
});

test("corrupt or non-object storage content reads as no draft", () => {
  assert.equal(loadEntryDraft(fakeStorage({ [ENTRY_DRAFT_KEY]: "{oops" })), null);
  assert.equal(loadEntryDraft(fakeStorage({ [ENTRY_DRAFT_KEY]: "[1]" })), null);
  assert.equal(loadEntryDraft(fakeStorage({ [ENTRY_DRAFT_KEY]: "\"x\"" })), null);
});

test("blocked storage never throws", () => {
  const boom = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.equal(loadEntryDraft(boom), null);
  assert.doesNotThrow(() => saveEntryDraft(draft, boom));
  assert.doesNotThrow(() => clearEntryDraft(boom));
});

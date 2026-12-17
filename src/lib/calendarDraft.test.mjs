import assert from "node:assert/strict";
import { test } from "node:test";
import { freshenDraftDates, draftDiffersFromDefault, clearEntryDraft, loadEntryDraft, saveEntryDraft, ENTRY_DRAFT_KEY } from "./calendarDraft.ts";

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

test("a draft whose start date is before today moves to the default day, the end date shifts with it", () => {
  const stale = { title: "周会", startDate: "2031-05-01", startTime: "10:00", endDate: "2031-05-03", endTime: "11:00", location: "三号会议室" };
  assert.deepEqual(freshenDraftDates(stale, "2031-05-08", "2031-05-08"),
    { ...stale, startDate: "2031-05-08", endDate: "2031-05-10" });
  // no end date stays empty; content is untouched
  assert.deepEqual(freshenDraftDates({ ...stale, endDate: "" }, "2031-05-08", "2031-05-09"),
    { ...stale, startDate: "2031-05-09", endDate: "" });
});

test("a draft starting today or later keeps its dates", () => {
  const draft = { title: "周会", startDate: "2031-05-08", endDate: "2031-05-09" };
  assert.deepEqual(freshenDraftDates(draft, "2031-05-08", "2031-05-08"), draft);
  assert.deepEqual(freshenDraftDates({ ...draft, startDate: "2031-06-01" }, "2031-05-08", "2031-05-08").startDate, "2031-06-01");
  assert.deepEqual(freshenDraftDates({ title: "x" }, "2031-05-08", "2031-05-08"), { title: "x" });
});

test("any field off its default counts as worth keeping", () => {
  const defaults = { day: "2031-05-08", startTime: "09:00" };
  const blank = { kind: "event", title: "", category: "", allDay: false, startDate: "2031-05-08", startTime: "09:00", endDate: "", endTime: "",
    due: "2031-05-08", dueTime: "", frequency: "none", weekdays: [], monthDay: "", until: "", location: "", notes: "" };
  assert.equal(draftDiffersFromDefault(blank, defaults), false);
  for (const change of [{ title: "x" }, { category: "c" }, { startTime: "10:00" }, { startDate: "2031-05-09" }, { endTime: "11:00" }, { allDay: true },
    { kind: "todo" }, { frequency: "daily" }, { weekdays: [1] }, { notes: "n" }, { location: "l" }, { dueTime: "08:00" }, { until: "2031-06-01" }]) {
    assert.equal(draftDiffersFromDefault({ ...blank, ...change }, defaults), true, JSON.stringify(change));
  }
  assert.equal(draftDiffersFromDefault({ ...blank, title: "   " }, defaults), false);
});

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Check, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, ApiError } from "@/lib/api";
import { shiftDate, type CalendarEntry, type CalendarWrite, type Recurrence } from "@/lib/calendarWeek";
import { scheduleDateTime, type Category, type Project } from "@/lib/model";
import { addMinutesLocal, endsBeforeStart, joinDateTime, shiftEndWithStart, splitDateTime, weekdayIndex } from "@/lib/nextCalendar";
import { clearEntryDraft, draftDiffersFromDefault, freshenDraftDates, loadEntryDraft, saveEntryDraft } from "@/lib/calendarDraft";
import { NextButton, NextCheckbox, NextDialog, NextDisabledReason, NextSelect, NextTimePicker } from "./next-ui";

const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const END_OFFSETS = [
  { label: "+30 分钟", minutes: 30 },
  { label: "+1 小时", minutes: 60 },
  { label: "+2 小时", minutes: 120 },
];

type Frequency = Recurrence["frequency"] | "none";

/** 新建弹窗里会留草稿的字段（不含关联的行动卡：卡可能已被删）。 */
interface EntryDraft {
  kind: "event" | "todo"; title: string; category: string; allDay: boolean; startDate: string; startTime: string;
  endDate: string; endTime: string; due: string; dueTime: string; frequency: Frequency; weekdays: number[];
  monthDay: string; until: string; location: string; notes: string;
}
const text = (value: unknown, fallback: string) => typeof value === "string" ? value : fallback;

function draftFrequency(value: unknown): Frequency {
  return value === "daily" || value === "weekly" || value === "monthly" ? value : "none";
}

/** 新版日程弹窗：功能与旧版 CalendarEntryDialog 一一对应（CAL-06.02 … CAL-06.05），控件换成共享组件。 */
export function NextCalendarEntryDialog({ entry, occurrence, initial, day, today, categories, cards, zone, openCard, close, changed, linked }: {
  entry?: CalendarEntry;
  occurrence?: CalendarEntry;
  initial?: { start: string; end: string };
  day: string;
  /** 今天；用来判断恢复出来的草稿开始日期是否已过期。 */
  today?: string;
  categories: Category[];
  cards?: Project[];
  zone?: string;
  openCard?: (id: string) => void;
  close: () => void;
  changed: () => void;
  linked?: () => void;
}) {
  const startLocal = scheduleDateTime(entry?.start_at, zone);
  const endLocal = scheduleDateTime(entry?.end_at, zone);
  const dueLocal = scheduleDateTime(entry?.due_at, zone);
  const allDayEnd = entry?.all_day && endLocal > startLocal ? shiftDate(endLocal, -1) : endLocal;
  const firstStart = splitDateTime(startLocal || initial?.start || day + "T09:00");
  const firstEnd = splitDateTime(entry ? allDayEnd : initial?.end || "");
  // 只有「新建日程」按钮打开的空白弹窗留草稿；拖拽新建带着预填时间、编辑已有日程都不留。
  const draftEnabled = !entry && !initial;
  const [draft] = useState(() => {
    const saved = draftEnabled ? loadEntryDraft<Partial<EntryDraft>>() : null;
    return saved ? freshenDraftDates(saved, today ?? day, day) : null;
  });
  const [kind, setKind] = useState<"event" | "todo">(entry?.kind ?? (draft?.kind === "todo" ? "todo" : "event"));
  const [title, setTitle] = useState(entry?.title ?? text(draft?.title, ""));
  const [category, setCategory] = useState(entry?.category ?? text(draft?.category, ""));
  const [cardId, setCardId] = useState(entry?.card_id ?? "");
  const [allDay, setAllDay] = useState(entry?.all_day ?? draft?.allDay === true);
  const [startDate, setStartDate] = useState(text(draft?.startDate, "") || firstStart.date);
  const [startTime, setStartTime] = useState(entry?.all_day ? "" : draft ? text(draft.startTime, "") : firstStart.time);
  // 同一天时结束日期留空（沿用「默认同一天」），开始日期改了结束日期不会被甩在旧日期上
  const [endDate, setEndDate] = useState(draft ? text(draft.endDate, "") : entry?.all_day || firstEnd.date !== firstStart.date ? firstEnd.date : "");
  const [endTime, setEndTime] = useState(entry?.all_day ? "" : draft ? text(draft.endTime, "") : firstEnd.time);
  const [due, setDue] = useState(entry ? dueLocal.slice(0, 10) : draft ? text(draft.due, "") : day);
  const [dueTime, setDueTime] = useState(draft ? text(draft.dueTime, "") : dueLocal.slice(11));
  const [done, setDone] = useState(entry?.status === "done");
  const [frequency, setFrequency] = useState<Frequency>(entry?.recurrence?.frequency ?? draftFrequency(draft?.frequency));
  const [weekdays, setWeekdays] = useState<number[]>(entry?.recurrence?.frequency === "weekly" ? entry.recurrence.weekdays
    : Array.isArray(draft?.weekdays) ? draft.weekdays.filter(item => Number.isInteger(item) && item >= 0 && item <= 6) : []);
  const [monthDay, setMonthDay] = useState(entry?.recurrence?.frequency === "monthly" ? String(entry.recurrence.month_day) : text(draft?.monthDay, ""));
  const [until, setUntil] = useState(entry?.recurrence?.until ?? text(draft?.until, ""));
  const [location, setLocation] = useState(entry?.location ?? text(draft?.location, ""));
  const [notes, setNotes] = useState(entry?.notes ?? text(draft?.notes, ""));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // 设为行动卡后弹窗不关闭：用返回的日程版本继续编辑，下拉框里补上新卡。
  const [revision, setRevision] = useState(entry?.revision ?? 0);
  const [linkedId, setLinkedId] = useState(entry?.card_id ?? "");
  const [created, setCreated] = useState<{ id: string; name: string }>();
  // 新建时「保存并设为行动卡」第一步成功后，弹窗继续留着，后面按已有日程处理。
  const [savedId, setSavedId] = useState("");
  const entryId = entry?.id ?? savedId;
  const draftDone = useRef(false);
  const ids = { title: useId(), kind: useId(), category: useId(), startDate: useId(), endDate: useId(), due: useId(),
    frequency: useId(), monthDay: useId(), until: useId(), location: useId(), notes: useId(), card: useId(),
    saveReason: useId(), kindReason: useId(), cardReason: useId(), endReason: useId() };
  const occurrenceDay = occurrence?.occurrence_date;
  const occurrenceDone = occurrenceDay && entry?.completed_occurrence_dates?.includes(occurrenceDay);
  const recurring = frequency !== "none";
  const missingTitle = !title.trim();
  const startStamp = joinDateTime(startDate, allDay ? "" : startTime);
  const badRange = kind === "event" && endsBeforeStart({ allDay, startDate, startTime, endDate, endTime });
  const blocked = missingTitle || badRange;
  // 「设为行动卡」「保存并设为行动卡」被禁用的原因，写在按钮下面；两个按钮共用。
  const cardNote = cardId || linkedId ? "" : missingTitle ? "先填写名称，才能设为行动卡。" : badRange ? "结束时间不能早于开始时间，改好后才能设为行动卡。" : "";
  const cardButton = { size: "sm" as const, disabled: busy || blocked, "aria-describedby": cardNote ? ids.cardReason : undefined,
    onClick: () => void makeCard() };

  useEffect(() => {
    if (!draftEnabled || draftDone.current) return;
    const fields = { kind, title, category, allDay, startDate, startTime, endDate, endTime, due, dueTime, frequency, weekdays,
      monthDay, until, location, notes } satisfies EntryDraft;
    // 所有字段都还是默认值时不留草稿，也顺手清掉旧的；任一字段改过就留。
    if (!draftDiffersFromDefault(fields, { day, startTime: "09:00" })) { clearEntryDraft(); return; }
    saveEntryDraft(fields);
  }, [draftEnabled, day, kind, title, category, allDay, startDate, startTime, endDate, endTime, due, dueTime, frequency, weekdays,
    monthDay, until, location, notes]);

  function discardDraft() {
    const blank = splitDateTime(day + "T09:00");
    clearEntryDraft();
    setKind("event"); setTitle(""); setCategory(""); setCardId(""); setAllDay(false);
    setStartDate(blank.date); setStartTime(blank.time); setEndDate(""); setEndTime("");
    setDue(day); setDueTime(""); setDone(false); setFrequency("none"); setWeekdays([]); setMonthDay(""); setUntil("");
    setLocation(""); setNotes(""); setError("");
  }

  /** 开始日期/时间改了，结束跟着平移，时长不变；全天和待办不涉及。 */
  function changeStart(nextDate: string, nextTime: string) {
    if (kind === "event" && !allDay && startDate && startTime && endTime) {
      const end = `${endDate || startDate}T${endTime}`;
      const shifted = shiftEndWithStart(`${startDate}T${startTime}`, joinDateTime(nextDate, nextTime), end);
      if (shifted !== end) {
        setEndDate(shifted.slice(0, 10) === nextDate ? "" : shifted.slice(0, 10));
        setEndTime(shifted.slice(11, 16));
      }
    }
    setStartDate(nextDate);
    setStartTime(nextTime);
  }

  async function write(body: CalendarWrite) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.writeCalendarEntry(body);
      if (body.op === "create") { draftDone.current = true; clearEntryDraft(); }
      changed();
    } catch (reason) {
      if (reason instanceof ApiError && (reason.status === 409 || reason.status === 404)) {
        setError("日程已在别处修改或删除，请关闭后重新打开。");
      } else {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      setBusy(false);
    }
  }

  function buildFields(withCard: boolean) {
    let startAt = startStamp;
    let endAt = "";
    if (kind === "event") {
      if (!startDate) { setError("请填写开始日期。"); return null; }
      if (!allDay && !startTime) { setError("请填写开始时间。"); return null; }
      if (allDay) {
        endAt = endDate ? shiftDate(endDate, 1) : "";
        if (endDate && endDate < startDate) { setError("结束时间不能早于开始时间。"); return null; }
      } else {
        if (endDate && endDate !== startDate && !endTime) { setError("请填写结束时间。"); return null; }
        endAt = endTime ? `${endDate || startDate}T${endTime}` : "";
        if (endAt && endAt < startAt) { setError("结束时间不能早于开始时间。"); return null; }
      }
    }
    const dueAt = due && (dueTime ? `${due}T${dueTime}` : due);
    if (frequency === "weekly" && !weekdays.length) {
      setError("请至少选择一个重复星期。");
      return null;
    }
    const ending = until ? { until } : {};
    let recurrence: Recurrence | null = null;
    if (frequency === "daily") recurrence = { frequency, ...ending };
    if (frequency === "weekly") recurrence = { frequency, weekdays, ...ending };
    if (frequency === "monthly") recurrence = { frequency, month_day: Number(monthDay), ...ending };
    startAt = kind === "event" ? startAt : "";
    return {
      kind,
      title: title.trim(),
      ...(category !== entry?.category ? { category } : {}),
      ...(withCard && (cardId !== linkedId || (entry?.card_deleted && !created)) ? { card_id: cardId } : {}),
      notes,
      ...(recurrence || entry?.recurrence ? { recurrence } : {}),
      ...(kind === "event" ? {
        start_at: entry && startAt === startLocal ? entry.start_at : startAt,
        end_at: entry && endAt === endLocal ? entry.end_at : endAt,
        location,
      } : {
        due_at: entry && dueAt === dueLocal ? entry.due_at : dueAt,
        ...(!recurring ? { status: done ? "done" as const : "open" as const } : {}),
      }),
    };
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked) return;
    const fields = buildFields(true);
    if (fields) void write(entryId ? { op: "update", id: entryId, expected_revision: revision, fields } : { op: "create", fields });
  }

  // 以表单当前内容为准：未保存的修改和日程一起保存，再建卡并关联，后端一个事务完成。
  // 新建时先调 create 存日程，再走同一条 create_card；两步各自成败要告诉用户。
  async function makeCard() {
    if (busy || blocked) return;
    const fields = buildFields(false);
    if (!fields) return;
    setBusy(true);
    setError("");
    let id = entryId;
    let rev = revision;
    let savedNow = false;
    try {
      if (!id) {
        const { item: saved } = await api.writeCalendarEntry({ op: "create", fields });
        if (!saved) throw new Error("没有收到保存后的日程。");
        id = saved.id;
        rev = saved.revision;
        savedNow = true;
        draftDone.current = true;
        clearEntryDraft();
        setSavedId(saved.id);
        setRevision(saved.revision);
        linked?.();
      }
      const { item } = await api.writeCalendarEntry({ op: "create_card", id, expected_revision: rev, fields });
      if (item?.card_id) {
        setRevision(item.revision);
        setLinkedId(item.card_id);
        setCardId(item.card_id);
        setCreated({ id: item.card_id, name: item.title });
        linked?.();
      } else {
        setError(savedNow ? "日程已保存，但行动卡没有创建成功，可以再点「设为行动卡」重试。" : "创建行动卡失败，请稍后重试。");
      }
    } catch (reason) {
      const conflict = reason instanceof ApiError && (reason.status === 409 || reason.status === 404);
      const detail = conflict ? "日程已在别处修改或删除，请关闭后重新打开。" : reason instanceof Error ? reason.message : String(reason);
      if (savedNow) setError(`日程已保存，但行动卡没有创建成功：${detail}${/[。.]$/.test(detail) ? "" : "。"}可以再点「设为行动卡」重试。`);
      else if (!id) setError(`日程没有保存，行动卡也没有创建：${detail}`);
      else setError(detail);
    } finally {
      setBusy(false);
    }
  }

  function toggleAllDay(value: boolean) {
    setAllDay(value);
    if (value) return;
    setStartTime(current => current || "09:00");
    const begin = startTime || "09:00";
    // 全天时改过开始日期会让「最后一天」落在开始之前；切回定时就别带着这个残留去误报。
    const keptEnd = endDate && startDate && endDate < startDate ? "" : endDate;
    if (keptEnd !== endDate) setEndDate(keptEnd);
    setEndTime(current => current || (keptEnd ? addMinutesLocal(`${startDate || day}T${begin}`, 60).slice(11, 16) : ""));
  }

  function changeFrequency(value: Frequency) {
    setFrequency(value);
    // 切到「每周」时默认勾选当天，避免空选保存失败（巡检第 13 条）。
    if (value === "weekly" && !weekdays.length) {
      const base = kind === "event" ? startDate : due;
      if (base) setWeekdays([weekdayIndex(base)]);
    }
  }

  const onClose = () => { if (!busy) close(); };

  if (entry && confirmDelete) return <NextDialog title="删除日程" busy={busy} onClose={onClose}>
    <p className="ncal-hint" style={{ fontSize: "var(--next-text-base)", color: "var(--next-text-primary)" }}>
      确定删除「{entry.title}」{entry.recurrence ? "的整个重复系列" : ""}？
    </p>
    {error && <div role="alert" className="next-alert-danger">{error}</div>}
    <div className="ncal-foot">
      <NextButton disabled={busy} onClick={() => { setError(""); setConfirmDelete(false); }}>返回</NextButton>
      <NextButton variant="danger-solid" data-feature="CAL-06.05" disabled={busy}
        onClick={() => void write({ op: "delete", id: entry.id, expected_revision: revision })}>
        {busy ? "正在删除…" : "确认删除"}
      </NextButton>
    </div>
  </NextDialog>;

  const dateTimeRow = (opts: { dateId: string; dateLabel: string; date: string; setDate: (v: string) => void; time?: string;
    setTime?: (v: string) => void; timeLabel?: string; required?: boolean; extra?: React.ReactNode }) => (
    <div className="next-field-group">
      <label className="next-field-label" htmlFor={opts.dateId}>{opts.dateLabel}</label>
      <div className="ncal-when-row">
        <input id={opts.dateId} type="date" className="next-field-input" value={opts.date} required={opts.required}
          onChange={event => opts.setDate(event.target.value)} />
        {opts.setTime && <NextTimePicker label={opts.timeLabel || "时间"} value={opts.time || ""} onChange={opts.setTime} disabled={busy} />}
      </div>
      {opts.extra}
    </div>
  );

  return <NextDialog wide busy={busy} title={entry ? "编辑日程" : "新建日程"} onClose={onClose}>
    <form className="ncal-dialog-form" onSubmit={save}>
      {entry?.recurrence && <div className="ncal-occurrence-bar">
        <span>{occurrenceDay ? `本次发生于 ${occurrenceDay}，保存将更新整个系列。` : "保存将更新整个重复系列。"}</span>
        {entry.kind === "todo" && occurrenceDay && <NextButton data-feature="CAL-06.03" size="sm" disabled={busy}
          onClick={() => void write({ op: "update", id: entry.id, expected_revision: revision,
            fields: { occurrence_completion: { date: occurrenceDay, done: !occurrenceDone } } })}>
          {occurrenceDone ? "撤销本次完成" : "完成本次"}
        </NextButton>}
      </div>}
      <fieldset data-feature="CAL-06.02" disabled={busy} className="ncal-fieldset">
        <div className="next-field-group">
          <label className="next-field-label" htmlFor={ids.title}>名称</label>
          <input id={ids.title} className="next-field-input" value={title} required autoFocus={!entry}
            onChange={event => setTitle(event.target.value)} />
        </div>
        <div className="next-field-row-2">
          <div className="next-field-group">
            <label className="next-field-label" htmlFor={ids.kind}>类型</label>
            <NextSelect id={ids.kind} value={kind} disabled={!!entry} aria-describedby={entry ? ids.kindReason : undefined}
              onChange={event => setKind(event.target.value === "todo" ? "todo" : "event")}>
              <option value="event">活动</option><option value="todo">待办</option>
            </NextSelect>
            {entry && <NextDisabledReason id={ids.kindReason} className="ncal-hint">创建后不能改类型</NextDisabledReason>}
          </div>
          <div className="next-field-group">
            <label className="next-field-label" htmlFor={ids.category}>分类</label>
            <NextSelect id={ids.category} value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">未分类</option>
              {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              {category && !categories.some(item => item.id === category) && <option value={category}>原分类已移除</option>}
            </NextSelect>
          </div>
        </div>
        {kind === "event" ? <>
          <NextCheckbox label="全天" checked={allDay} onCheckedChange={toggleAllDay} disabled={busy} />
          {dateTimeRow({ dateId: ids.startDate, dateLabel: allDay ? "开始日期" : "开始", date: startDate, setDate: value => changeStart(value, startTime), required: true,
            ...(allDay ? {} : { time: startTime, setTime: value => changeStart(startDate, value), timeLabel: "开始时间" }) })}
          {dateTimeRow({ dateId: ids.endDate, dateLabel: allDay ? "最后一天（可选）" : "结束（可选，默认同一天）", date: endDate, setDate: setEndDate,
            ...(allDay ? {} : { time: endTime, setTime: setEndTime, timeLabel: "结束时间" }),
            extra: <>{badRange && <NextDisabledReason id={ids.endReason} className="ncal-hint">结束时间不能早于开始时间</NextDisabledReason>}
            {!allDay && <div className="ncal-offsets" role="group" aria-label="结束时间偏移">
              {END_OFFSETS.map(offset => <NextButton key={offset.label} size="sm" disabled={busy || !startStamp.includes("T")}
                onClick={() => {
                  const next = addMinutesLocal(startStamp, offset.minutes);
                  if (!next) return;
                  setEndDate(next.slice(0, 10) === startDate ? "" : next.slice(0, 10));
                  setEndTime(next.slice(11, 16));
                }}>{offset.label}</NextButton>)}
            </div>}</> })}
          <div className="next-field-group">
            <label className="next-field-label" htmlFor={ids.location}>地点</label>
            <input id={ids.location} className="next-field-input" value={location} onChange={event => setLocation(event.target.value)} />
          </div>
        </> : <>
          <div className="ncal-due-row">
            <div className="next-field-group">
              <label className="next-field-label" htmlFor={ids.due}>{recurring ? "截止日期" : "截止日期（可选）"}</label>
              <input id={ids.due} type="date" className="next-field-input" value={due} required={recurring}
                onChange={event => setDue(event.target.value)} />
            </div>
            {due && <div className="next-field-group">
              <span className="next-field-label">截止时间（可选）</span>
              <NextTimePicker label="截止时间" value={dueTime} onChange={setDueTime} disabled={busy} />
            </div>}
          </div>
        </>}
        <div data-feature="CAL-06.04" className="next-field-group">
          <div className="ncal-link-row">
            <label className="next-field-label" htmlFor={ids.card}>关联行动卡</label>
            {!cardId && !linkedId && (entryId
              ? <NextButton {...cardButton}>设为行动卡</NextButton>
              : <NextButton {...cardButton} data-feature="CAL-06.06">保存并设为行动卡</NextButton>)}
            {cardId && (created?.id === cardId || cards?.some(item => item.id === cardId)) && openCard && (
              <NextButton size="sm" variant="ghost" onClick={() => { close(); openCard(cardId); }}>查看行动卡</NextButton>
            )}
          </div>
          <NextSelect id={ids.card} value={cardId} onChange={event => setCardId(event.target.value)}>
            <option value="">不关联</option>
            {(cards || []).filter(item => item.status !== "archived" || item.id === cardId)
              .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            {created && !cards?.some(item => item.id === created.id) && <option value={created.id}>{created.name}</option>}
            {cardId && created?.id !== cardId && !cards?.some(item => item.id === cardId) && <option value={cardId}>原行动卡已删除</option>}
          </NextSelect>
          {cardNote && <NextDisabledReason id={ids.cardReason} className="ncal-hint">{cardNote}</NextDisabledReason>}
          {created?.id === cardId && <p className="ncal-hint" role="status">已创建并关联行动卡</p>}
          {entry?.card_deleted && !created && !cardId && <p className="ncal-hint">原关联的行动卡已删除，此日程已失去关联。</p>}
        </div>
        <div data-feature="CAL-06.03" className="next-field-group">
          <label className="next-field-label" htmlFor={ids.frequency}>重复</label>
          <NextSelect id={ids.frequency} value={frequency} disabled={busy} style={{ maxWidth: "12rem" }} onChange={event => {
            const { value } = event.target;
            if (value === "none" || value === "daily" || value === "weekly" || value === "monthly") changeFrequency(value);
          }}>
            <option value="none">不重复</option><option value="daily">每天</option>
            <option value="weekly">每周</option><option value="monthly">每月</option>
          </NextSelect>
        </div>
        {frequency === "weekly" && <div role="group" aria-label="每周重复日期" className="ncal-weekdays">
          {WEEKDAYS.map((label, index) => <NextCheckbox key={label} label={label} checked={weekdays.includes(index)} disabled={busy}
            onCheckedChange={checked => setWeekdays(current => checked ? [...current, index] : current.filter(item => item !== index))} />)}
        </div>}
        {frequency === "monthly" && <div className="next-field-group">
          <label className="next-field-label" htmlFor={ids.monthDay}>每月几日</label>
          <input id={ids.monthDay} type="number" min={1} max={31} step={1} required className="next-field-input" value={monthDay}
            style={{ maxWidth: "8rem" }} onChange={event => setMonthDay(event.target.value)} />
        </div>}
        {recurring && <div className="next-field-group">
          <label className="next-field-label" htmlFor={ids.until}>重复结束日期（可选）</label>
          <input id={ids.until} type="date" className="next-field-input" value={until} style={{ maxWidth: "12rem" }}
            onChange={event => setUntil(event.target.value)} />
        </div>}
        <div className="next-field-group">
          <label className="next-field-label" htmlFor={ids.notes}>备注</label>
          <textarea id={ids.notes} className="next-field-textarea" rows={2} value={notes} onChange={event => setNotes(event.target.value)} />
        </div>
      </fieldset>
      {error && <div role="alert" className="next-alert-danger">{error}</div>}
      <div className="ncal-foot">
        {entry && <NextButton data-feature="CAL-06.05" variant="danger-outline" className="ncal-foot-start" disabled={busy}
          onClick={() => { setError(""); setConfirmDelete(true); }}>删除</NextButton>}
        {draftEnabled && !savedId && <NextButton data-feature="CAL-06.07" variant="ghost" className="ncal-foot-start" disabled={busy}
          onClick={discardDraft}>清空</NextButton>}
        {(missingTitle || badRange) && <NextDisabledReason id={ids.saveReason}>{missingTitle ? "请先填写名称" : "结束时间不能早于开始时间"}</NextDisabledReason>}
        {kind === "todo" && !recurring && <button type="button" aria-pressed={done} disabled={busy}
          className={cn("ncal-done-btn", done && "is-done")} onClick={() => setDone(value => !value)}>
          {done ? <Check aria-hidden="true" className="size-4" strokeWidth={3} /> : <Circle aria-hidden="true" className="size-4" />}
          已完成
        </button>}
        <NextButton data-feature="CAL-06.02" type="submit" variant="primary" disabled={busy || blocked}
          aria-describedby={blocked ? ids.saveReason : undefined}>{busy ? "正在保存…" : "保存"}</NextButton>
      </div>
    </form>
  </NextDialog>;
}

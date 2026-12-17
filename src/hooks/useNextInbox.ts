import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AssistantProposal, BackfillStatus, CandidateItem, CollectionScopeItem, InboxAction, InboxItem, InboxResult, InboxTypeCount,
  PreferenceItem, PreferenceScope, ProposalItem, ScopeDecision, SuggestionAction, SuggestionItem, VerificationItem, VerificationResult,
} from "@/lib/apiTypes";
import { api } from "@/lib/api";
import { publishInboxSelection } from "@/lib/paletteContext";
import { batchFailureLine, confirmReceipt, draftHasEdits, initialDraft, landingOf, openStatuses, parseStoredDrafts, pruneDrafts, reconcileDrafts, type Draft, type ReceiptLink } from "@/lib/nextInbox";
import { useAction } from "@/components/shared";
import type { Overview } from "@/lib/model";

export type InboxState = "pending" | "handled";

const DRAFT_KEY = "workbench-inbox-drafts";
const readDrafts = (): Record<string, Draft> => {
  try { return parseStoredDrafts(localStorage.getItem(DRAFT_KEY)); } catch { return {}; }
};

/** 新版收件箱的数据与动作：沿用旧版的接口、轮询与回执逻辑，界面由 NextInbox 负责。 */
export function useNextInbox(overview: Overview | undefined, initialMessage: string, refresh: () => Promise<void>) {
  const overviewRef = useRef(overview);
  overviewRef.current = overview;
  const [state, setState] = useState<InboxState>("pending");
  const [type, setType] = useState("");
  const [items, setItems] = useState<InboxItem[]>();
  const [types, setTypes] = useState<InboxTypeCount[]>([]);
  const [handledTypes, setHandledTypes] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(readDrafts);
  const [selected, setSelected] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [staleDrafts, setStaleDrafts] = useState<string[]>([]);
  const [receiptState, setReceiptState] = useState<{ text: string; link?: ReceiptLink }>({ text: initialMessage });
  const setReceipt = useCallback((text: string, link?: ReceiptLink) => setReceiptState({ text, link }), []);
  const [agentNames, setAgentNames] = useState<string[]>([]);
  const [loadError, setLoadError] = useState("");
  const [backfill, setBackfill] = useState<BackfillStatus>();
  const action = useAction();

  useEffect(() => { api.setup().then(setup => setAgentNames(Object.keys(setup.assistants_catalog || {}))).catch(() => undefined); }, []);
  useEffect(() => { if (initialMessage) setReceipt(initialMessage); }, [initialMessage]);

  const reload = useCallback(async (signal?: AbortSignal) => {
    const response = await api.inbox(state, type, signal);
    if (signal?.aborted) return;
    setTypes(response.types);
    setItems(response.items);
    setBackfill(response.backfill);
    if (state === "handled" && !type) setHandledTypes([...new Set(response.items.map(item => item.type))]);
    setSelected(current => current.filter(id => response.items.some(item => item.id === id)));
    if (state === "pending") { // 草稿对照最新的待处理候选：已不在的清掉，版本变了的丢弃，目标卡没了的去掉目标卡
      const pending = type && type !== "candidate" ? (await api.inbox("pending", "candidate", signal)).items : response.items;
      if (signal?.aborted) return;
      const candidates = pending.filter((item): item is CandidateItem => item.type === "candidate");
      const cardIds = (overviewRef.current?.projects || []).map(card => card.id);
      setDrafts(current => {
        const { drafts: next, stale } = reconcileDrafts(pruneDrafts(current, candidates.map(item => item.id)), candidates.map(item => ({ id: item.id, revision: item.candidate.revision })), cardIds);
        if (stale.length) setStaleDrafts(list => [...new Set([...list, ...stale])]);
        return next;
      });
    }
  }, [state, type]);

  const retry = useCallback(() => {
    setLoadError("");
    void reload().catch(error => setLoadError(error instanceof Error ? error.message : "无法读取收件箱"));
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError("");
    void reload(controller.signal).catch(error => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "无法读取收件箱");
    });
    return () => controller.abort();
  }, [reload]);

  const backfillRunning = backfill?.job?.state === "running";
  useEffect(() => { // 补分析在后台跑：运行期间每 2 秒刷新进度，结束后停下
    if (!backfillRunning) return;
    const timer = window.setInterval(() => { void reload().catch(() => undefined); }, 2000);
    return () => window.clearInterval(timer);
  }, [backfillRunning, reload]);

  useEffect(() => { // 候选里改过的字段存在本机：切页、刷新后回来还在，确认或忽略后清掉
    try {
      const kept = Object.fromEntries(Object.entries(drafts).filter(([, draft]) => draftHasEdits(draft)));
      if (Object.keys(kept).length) localStorage.setItem(DRAFT_KEY, JSON.stringify(kept));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* 本机存储不可用时只是不保留草稿 */ }
  }, [drafts]);

  useEffect(() => { // 命令面板提问时附带收件箱里选中的条目
    publishInboxSelection(selected);
    return () => publishInboxSelection(undefined);
  }, [selected]);

  const categories = overview?.categories || [];
  const cards = useMemo(() => (overview?.projects || []).filter(card => openStatuses.includes(card.status)), [overview?.projects]);
  const draftOf = (item: CandidateItem) => drafts[item.id] || initialDraft(item);
  const change = (item: CandidateItem, patch: Partial<Draft>) => {
    setStaleDrafts(list => list.filter(id => id !== item.id));
    setDrafts(current => ({ ...current, [item.id]: { ...draftOf(item), ...patch, revision: item.candidate.revision } }));
  };
  const setField = (item: CandidateItem, key: string, value: string) => change(item, { fields: { ...draftOf(item).fields, [key]: value } });
  const setSelection = (id: string, checked: boolean) => setSelected(current => checked ? [...current.filter(item => item !== id), id] : current.filter(item => item !== id));

  const dropDrafts = (ids: string[]) => setDrafts(current => pruneDrafts(current, Object.keys(current).filter(id => !ids.includes(id))));
  const noteResult = (id: string, result: { ok: boolean; error?: string }) =>
    setErrors(current => ({ ...current, [id]: result.ok ? "" : result.error || "处理失败" }));
  const finish = async (alsoRefresh = true) => { await reload(); if (alsoRefresh) await refresh(); };

  async function answerProposal(command: "apply" | "dismiss", item: ProposalItem, args?: Record<string, unknown>) {
    await action.run(async () => {
      const { results } = await api.inboxProposals({ action: command, items: [
        { id: item.id, expected_revision: (item.proposal as AssistantProposal).revision, ...(args ? { arguments: args } : {}) }] });
      noteResult(item.id, results[0]);
      if (results[0].ok) setReceipt(command === "apply" ? `已应用「${item.title}」` : `已拒绝「${item.title}」`);
      await finish();
    });
  }
  async function startReview() {
    await action.run(async () => {
      const result = await api.reviewDispatches();
      setReceipt(result.created ? `回顾完成，给出 ${result.created} 条派单偏好建议，请在下方处理` : "回顾完成，这批派单里没有发现值得记录的习惯");
      await finish();
    });
  }
  async function startLearningReview() {
    await action.run(async () => {
      const result = await api.reviewLearning();
      setReceipt(result.created ? `分析完成，给出 ${result.created} 条学习建议，请在下方处理` : "分析完成，暂时没有值得修改的地方");
      await finish();
    });
  }
  async function answerSuggestion(command: "accept" | "dismiss", item: SuggestionItem, change?: SuggestionAction["change"]) {
    await action.run(async () => {
      const { results } = await api.inboxSuggestions({ action: command, items: [
        { id: item.id, expected_revision: item.suggestion.revision, ...(command === "accept" && change ? { change } : {}) }] });
      noteResult(item.id, results[0]);
      if (results[0].ok) setReceipt(command === "accept" ? "已采用，已写入你的档案或采集规则" : "已拒绝，不会再提议这一条");
      await finish();
    });
  }
  async function answerPreference(command: "accept" | "dismiss", item: PreferenceItem, edit?: { scope: PreferenceScope; content: string }) {
    await action.run(async () => {
      const { results } = await api.inboxPreferences({ action: command, items: [
        { id: item.id, expected_revision: item.preference.revision, ...(command === "accept" ? edit : {}) }] });
      noteResult(item.id, results[0]);
      if (results[0].ok) setReceipt(command === "accept" ? "已加入派单偏好，下一次派单就会用上" : "已拒绝，不会再提议这一条");
      await finish(false);
    });
  }
  async function submitVerification(command: "confirm" | "return", item: VerificationItem, reason: string): Promise<boolean> {
    let ok = false;
    await action.run(async () => {
      const { results } = await api.inboxVerifications({ action: command, items: [
        { id: item.id, expected_revision: item.verification.revision, ...(command === "return" ? { reason: reason.trim() } : {}) }] });
      const result: VerificationResult = results[0];
      noteResult(item.id, result);
      ok = result.ok;
      if (result.ok) setReceipt(command === "confirm" ? `已确认「${item.title}」，已应用到行动卡` : `已退回「${item.title}」，行动卡保持不变`);
      await finish();
    });
    return ok;
  }
  async function submit(command: "confirm" | "ignore" | "restore", targets: CandidateItem[], ignoreReasons: Record<string, string> = {}) {
    const body: InboxAction[] = targets.map(item => ({
      id: item.id, expected_revision: item.candidate.revision,
      ...(command === "confirm" ? { landing: landingOf(item, draftOf(item)) } : {}),
      ...(command === "ignore" && ignoreReasons[item.id]?.trim() ? { reason: ignoreReasons[item.id].trim() } : {}),
    }));
    await action.run(async () => {
      const { results } = await api.inboxCandidates({ action: command, items: body });
      const failed = results.filter((result: InboxResult) => !result.ok);
      setErrors(current => {
        const next = { ...current };
        for (const result of results) { if (result.ok) delete next[result.id]; else next[result.id] = result.error || "处理失败"; }
        return next;
      });
      if (command !== "restore") dropDrafts(results.filter(result => result.ok).map(result => result.id));
      if (command === "confirm") {
        const receipt = confirmReceipt(results, {
          titleOf: id => { const target = targets.find(item => item.id === id); return target ? draftOf(target).fields.title || target.candidate.summary : ""; },
          cardNameOf: id => overview?.projects.find(card => card.id === id)?.name,
        });
        setReceipt(receipt.text, receipt.link);
      } else {
        const verb = command === "ignore" ? "已忽略" : "已恢复";
        setReceipt(failed.length === results.length ? batchFailureLine(results) : `${verb} ${results.length - failed.length} 项${failed.length ? `，${failed.length} 项未处理` : ""}`);
      }
      await finish();
    });
  }
  async function decideScopes(decisions: ScopeDecision[], names: string) {
    await action.run(async () => {
      await api.saveMessages({ scope_decision: decisions.length === 1 ? decisions[0] : decisions });
      setReceipt(`已保存${names}的采集设置`);
      setSelected(current => current.filter(id => !decisions.some(decision => decision.id === id)));
      await finish();
    });
  }
  async function backfillCommand(command: "start" | "dismiss") {
    await action.run(async () => { await api.wechatBackfill(command); await reload(); });
  }

  const scopeItems = (items || []).filter((item): item is CollectionScopeItem => item.type === "collection_scope" && item.state === "pending");
  const pickable = (items || []).filter((item): item is CandidateItem => item.type === "candidate" && item.state === "pending");
  return {
    state, setState: (next: InboxState) => { setState(next); setType(""); setItems(undefined); setSelected([]); },
    type, setType, items, types, handledTypes, selected, setSelected, setSelection, errors, receipt: receiptState.text, receiptLink: receiptState.link, setReceipt, agentNames,
    loadError, backfill, staleDrafts, action, retry, categories, cards, draftOf, change, setField,
    answerProposal, startReview, startLearningReview, answerSuggestion, answerPreference, submitVerification, submit, decideScopes, backfillCommand,
    scopeItems, pickable, picked: pickable.filter(item => selected.includes(item.id)),
    scopePicked: scopeItems.filter(item => selected.includes(item.id)),
  };
}

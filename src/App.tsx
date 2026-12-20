import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { cardStates, closedCardStates as closedStates, type Project } from "@/lib/model";
import type { Overlay } from "@/lib/overlays";
import { LeaveGuardContext, type LeaveGuardConfig } from "@/lib/leaveGuard";
import { parseRoute, routeHash, type CardOpenOptions, type Region } from "@/lib/routes";
import { WorkbenchOverlays } from "@/components/WorkbenchOverlays";
import { useWorkbench } from "@/hooks/useWorkbench";
import { DragOverlay, useBoardDrag } from "@/components/BoardDrag";
import { NextShell } from "@/components/NextShell";
import { NextBoardPage } from "@/components/NextBoard";
import { NextDispatchDesk } from "@/components/NextDispatchDesk";
import { NextCardPage } from "@/components/NextCardPage";
import { NextSettings } from "@/components/NextSettings";
import { NextCalendarPage } from "@/components/NextCalendar";
import { NextInboxPage } from "@/components/NextInbox";
import { NextButton, useToast } from "@/components/next-ui";
import { Notice } from "@/components/shared";

const regionTitles: Record<Region, string> = {
  board: "看板",
  calendar: "日历",
  inbox: "收件箱",
  dispatch: "派单",
  settings: "设置",
};

function useLocalOrder(key: string) {
  const [order, setOrder] = useState<string[]>(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
    } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(order)); } catch { /* Storage can be disabled. */ } }, [key, order]);
  return [order, setOrder] as const;
}

export function App() {
  const data = useWorkbench();
  const { overview, setup, refresh, refreshDispatch } = data;
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  // 每次带着 ?highlight 到达就加一：同一张卡上连续两次「看结果」也各触发一次。
  const [highlightSeq, setHighlightSeq] = useState(() => (parseRoute(location.hash) as { highlight?: string }).highlight ? 1 : 0);
  const [overlay, setOverlay] = useState<Overlay>();
  const [candidateMessage, setCandidateMessage] = useState("");
  const [locatedSource, setLocatedSource] = useState("");
  const [creatingEntry, setCreatingEntry] = useState(false);
  const [category, setCategory] = useState("@all");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [storedPins, setPins] = useLocalOrder("workbench.view.pins");
  const [ordering, setOrdering] = useLocalOrder("workbench.view.schedule");
  const [ongoingOrdering, setOngoingOrdering] = useLocalOrder("workbench.view.ongoing");
  const toast = useToast();
  const [setupSeen, setSetupSeen] = useState(false);
  const pendingCalendarCreateRef = useRef(false);
  const [cardHeaderSlot, setCardHeaderSlot] = useState<HTMLDivElement | null>(null);
  const [inboxHeaderSlot, setInboxHeaderSlot] = useState<HTMLDivElement | null>(null);
  const guardRef = useRef<LeaveGuardConfig | null>(null);
  const bypassGuardRef = useRef(false);
  const lastSafeHashRef = useRef(location.hash);
  const pendingLeaveActionRef = useRef<(() => void) | null>(null);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const leaveDialogRef = useRef<HTMLDialogElement>(null);
  const overlayRef = useRef<Overlay | undefined>(undefined);
  overlayRef.current = overlay;
  const cardId = route.region === "board" ? route.cardId : undefined;
  // 切换页面时立即重读总览：在别的页处理完收件箱条目后回到看板，摘要和侧栏徽标马上对上。
  const lastRegion = useRef(route.region);
  useEffect(() => {
    const previous = lastRegion.current;
    lastRegion.current = route.region;
    if (previous !== route.region && (route.region === "board" || route.region === "inbox")) void refresh({ quiet: true });
  }, [route.region, refresh]);
  const card = cardId ? overview?.projects.find(item => item.id === cardId) : undefined;
  const pins = overview ? storedPins.filter(id => overview.projects.some(item => item.id === id && !closedStates.includes(item.status))) : storedPins;
  const statusOptions = Object.entries(cardStates).filter(([value]) => closedStates.includes(value) === (category === "@done"));
  const boardStatus = statusOptions.some(([value]) => value === status) ? status : "";

  const setGuard = useCallback((config: LeaveGuardConfig | null) => {
    guardRef.current = config;
  }, []);

  const requestNavigate = useCallback((action: () => void) => {
    if (!guardRef.current?.isDirty || bypassGuardRef.current) {
      action();
      return;
    }
    pendingLeaveActionRef.current = action;
    setLeaveError("");
    setLeaveDialogOpen(true);
  }, []);

  const leaveGuardValue = useMemo(() => ({ setGuard, requestNavigate }), [setGuard, requestNavigate]);

  useEffect(() => {
    const el = leaveDialogRef.current;
    if (!el) return;
    if (leaveDialogOpen && !el.open) {
      el.showModal();
    } else if (!leaveDialogOpen && el.open) {
      el.close();
    }
  }, [leaveDialogOpen]);

  useEffect(() => {
    const navigate = () => {
      if (guardRef.current?.isDirty && !bypassGuardRef.current && location.hash !== lastSafeHashRef.current) {
        const targetHash = location.hash;
        history.pushState(null, "", lastSafeHashRef.current || "#/");
        requestNavigate(() => {
          bypassGuardRef.current = true;
          location.hash = targetHash;
        });
        return;
      }
      bypassGuardRef.current = false;
      lastSafeHashRef.current = location.hash;
      const next = parseRoute(location.hash);
      if ("highlight" in next && next.highlight) setHighlightSeq(seq => seq + 1);
      setRoute(next);
      setCreatingEntry(pendingCalendarCreateRef.current);
      pendingCalendarCreateRef.current = false;
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [requestNavigate]);

  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      if (!guardRef.current?.isDirty || bypassGuardRef.current) return;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a[href^='#']");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href === location.hash) return;
      event.preventDefault();
      requestNavigate(() => {
        bypassGuardRef.current = true;
        location.hash = href;
      });
    };
    document.addEventListener("click", onDocumentClick, true);
    return () => document.removeEventListener("click", onDocumentClick, true);
  }, [requestNavigate]);

  useEffect(() => { // 全局快捷键：任何页面 Ctrl/⌘+K 唤出或收起命令面板
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      // 已有弹窗或抽屉打开时不再叠出命令面板（命令面板自己打开时仍可用它收起）。
      if (overlayRef.current !== "palette" && document.querySelector("dialog[open]")) return;
      setOverlay(current => current === "palette" ? undefined : "palette");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!setup || setupSeen || cardId || setup.settings.complete || overlay || !overview) return;
    setSetupSeen(true);
    if (!overview.projects.length) setOverlay("setup");
  }, [setup, overview, setupSeen, overlay, cardId]);

  function close() {
    setOverlay(undefined);
  }
  function go(hash: string) { setOverlay(undefined); location.hash = hash; }
  function openCard(id: string, { dispatch = false, highlight }: CardOpenOptions = {}) { go(routeHash({ region: "board", cardId: id, dispatch, highlight })); }
  function openDesk(id = "", runId = "") { go(routeHash({ region: "dispatch", cardId: id, runId })); }
  async function changed() { await refresh(); close(); }
  function openCreate() { setOverlay("create"); }
  function pinCard(id: string) {
    if (pins.includes(id)) { toast("该行动卡已在此刻聚焦", "info"); return; }
    if (pins.length >= 3) { toast("此刻聚焦最多置顶 3 张卡片，请先取消一张", "error"); return; }
    setPins(current => [id, ...current.filter(item => item !== id)]);
    toast("已置顶到此刻聚焦");
  }
  function unpinCard(id: string) {
    setPins(current => current.filter(pin => pin !== id));
    toast("已取消置顶", "info");
  }
  async function completeCard(targetCard: Project) {
    try {
      await api.saveProject({ action: "update", id: targetCard.id, status: "done" });
      setPins(current => current.filter(pin => pin !== targetCard.id));
      await refresh();
      toast("已标记完成");
    } catch (reason) {
      toast(reason instanceof Error ? reason.message : String(reason), "error");
    }
  }
  function reorder(type: "pins" | "schedule" | "ongoing", ids: string[], from: number, to: number) {
    if (to < 0 || to >= ids.length || from === to) return;
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    const updater = (current: string[]) => [...next, ...current.filter(id => !next.includes(id))];
    if (type === "pins") setPins(updater);
    else if (type === "schedule") setOrdering(updater);
    else setOngoingOrdering(updater);
  }
  const boardDrag = useBoardDrag({ onPinCard: pinCard, onMoveCard: reorder });

  function headerActions(): ReactNode {
    if (cardId) return <div ref={setCardHeaderSlot} className="ui-card-next-header" />;
    if (route.region === "board") {
      return <div className="ui-board-next-actions">
        <search>
          <label htmlFor="next-board-search" className="sr-only">搜索行动卡</label>
          <div className="next-search-wrap">
            <Search className="next-search-icon size-4" aria-hidden="true" />
            <input id="next-board-search" type="search" data-feature="BOARD-02.01" className="next-field-input next-search-input"
              value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索行动卡…" />
          </div>
        </search>
        <label htmlFor="next-board-status" className="sr-only">行动卡状态</label>
        <select id="next-board-status" data-feature="BOARD-02.02" className="next-field-select next-status-select"
          value={boardStatus} onChange={event => setStatus(event.target.value)}>
          <option value="">全部状态</option>
          {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button type="button" data-feature="BOARD-03.01" className="next-btn next-btn-secondary next-btn-sm"
          disabled={!overview} aria-describedby={!overview ? "next-header-create-disabled" : undefined}
          onClick={() => openCreate()}>
          <Plus className="size-4" aria-hidden="true" /><span>新建</span>
        </button>
        {!overview && <span id="next-header-create-disabled" className="sr-only">工作台加载完成后可新建</span>}
      </div>;
    }
    if (route.region === "inbox") return <div ref={setInboxHeaderSlot} className="ui-inbox-next-actions" />;
    if (route.region === "calendar") return <NextButton data-feature="CAL-06.01" variant="primary" size="sm" disabled={!overview}
      onClick={() => { setOverlay(undefined); setCreatingEntry(true); }}>
      <Plus className="size-4" aria-hidden="true" /><span>新建日程</span>
    </NextButton>;
    return undefined;
  }

  function page(): ReactNode {
    if (!overview) return null;
    if (cardId) {
      return <NextCardPage card={card} overview={overview} openDesk={openDesk}
        selectedAssistantKeys={setup?.settings.tools} dispatchFirst={route.region === "board" && route.dispatch}
        highlightSeq={highlightSeq} openPalette={() => setOverlay("palette")}
        calendarRevision={data.calendarRevision} dispatchRevision={data.dispatchRevision}
        openCalendarEntry={entryId => { setLocatedSource(entryId); go(routeHash({ region: "calendar" })); }}
        refresh={refresh} refreshDispatch={refreshDispatch} close={() => go("#/")} pinned={card ? pins.includes(card.id) : false}
        pinDisabled={!card || pins.length >= 3 || closedStates.includes(card.status)}
        onPin={checked => { if (card) setPins(checked ? [...pins, card.id] : pins.filter(id => id !== card.id)); }}
        headerSlot={cardHeaderSlot} />;
    }
    switch (route.region) {
      case "board":
        return <NextBoardPage overview={overview} pins={pins} ordering={ordering} ongoingOrdering={ongoingOrdering}
          category={category} setCategory={setCategory} status={boardStatus} search={search} openCard={openCard}
          pinCard={pinCard} unpinCard={unpinCard} completeCard={card => void completeCard(card)}
          openCreate={openCreate} openCategoryOverlay={() => setOverlay("category")}
          activeDrag={boardDrag.active} beginDrag={boardDrag.beginDrag} onMoveCard={reorder} />;
      case "calendar":
        return <NextCalendarPage categories={overview.categories} cards={overview.projects} zone={overview.time_zone}
          revision={data.calendarRevision} creating={creatingEntry} closeCreate={() => setCreatingEntry(false)}
          locate={locatedSource} clearLocation={() => setLocatedSource("")} openCard={id => openCard(id)}
          categoryDeleted={async () => { setCategory("@all"); await refresh(); }} />;
      case "inbox":
        return <NextInboxPage overview={overview} setup={setup} candidateMessage={candidateMessage}
          setCandidateMessage={setCandidateMessage} refresh={refresh} openCard={openCard}
          openEntry={id => { setLocatedSource(id); go(routeHash({ region: "calendar" })); }}
          openSettings={() => go(routeHash({ region: "settings", tab: "messages" }))} headerSlot={inboxHeaderSlot} />;
      case "dispatch":
        return <NextDispatchDesk projects={overview.projects} agents={overview.agent_catalog} cardId={route.cardId || ""} runId={route.runId || ""}
          open={openDesk} openCard={openCard} refresh={() => refresh()} />;
      case "settings":
        return <NextSettings setup={setup} refresh={refresh} tab={route.tab} />;
    }
  }

  const closeLeaveDialog = () => {
    pendingLeaveActionRef.current = null;
    setLeaveError("");
    setLeaveDialogOpen(false);
  };

  const runLeaveAction = () => {
    const act = pendingLeaveActionRef.current;
    pendingLeaveActionRef.current = null;
    setLeaveError("");
    setLeaveDialogOpen(false);
    if (act) {
      bypassGuardRef.current = true;
      act();
    }
  };

  return <LeaveGuardContext.Provider value={leaveGuardValue}>
    <NextShell title={regionTitles[route.region]} back={!!cardId} headerActions={headerActions()}
      activeRegion={route.region} cardId={cardId} candidateCount={overview?.candidate_count}
      openTool={setOverlay} error={data.error} loading={!overview} refresh={refresh}>
      {page()}
    </NextShell>
    <DragOverlay active={boardDrag.active} />
    <WorkbenchOverlays overlay={overlay} close={close} overview={overview} setup={setup}
      category={category} refresh={refresh}
      changed={changed}
      openCard={openCard} openCreate={openCreate}
      openCalendarCreate={() => {
        pendingCalendarCreateRef.current = true;
        setOverlay(undefined);
        location.hash = routeHash({ region: "calendar" });
      }}
      routeTab={route.region === "settings" ? route.tab : undefined}
      setCategory={setCategory} view={route.region} cardId={cardId} />
    {leaveDialogOpen && <dialog
      ref={leaveDialogRef}
      data-feature="CARD-01.03"
      className="next-modal-dialog"
      aria-labelledby="next-leave-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!leaveSaving) closeLeaveDialog();
      }}
    >
      <div className="next-dialog-header">
        <h1 id="next-leave-dialog-title" className="next-dialog-title">离开前是否保存修改？</h1>
      </div>
      <div className="next-dialog-body">
        <p className="next-muted-xs mb-4">当前行动卡有未保存的修改，直接离开将丢失本次编辑。</p>
        {leaveError && <Notice error>{leaveError}</Notice>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className="next-btn next-btn-secondary" disabled={leaveSaving} onClick={() => {
            guardRef.current?.onDiscard?.();
            runLeaveAction();
          }}>
            不保存，离开
          </button>
          <button type="button" className="next-btn next-btn-secondary" autoFocus disabled={leaveSaving} onClick={closeLeaveDialog}>
            留在这里
          </button>
          <button
            type="button"
            className="next-btn next-btn-primary"
            disabled={leaveSaving}
            onClick={() => {
              const saveFn = guardRef.current?.onSaveAndLeave;
              if (!saveFn) {
                runLeaveAction();
                return;
              }
              setLeaveSaving(true);
              setLeaveError("");
              void saveFn().then((ok) => {
                setLeaveSaving(false);
                if (ok) runLeaveAction();
                else setLeaveError("保存失败，请检查标题等必填项后重试。");
              });
            }}
          >
            {leaveSaving ? "保存中…" : "保存并离开"}
          </button>
        </div>
      </div>
    </dialog>}
  </LeaveGuardContext.Provider>;
}

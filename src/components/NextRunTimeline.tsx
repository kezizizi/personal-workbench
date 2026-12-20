import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { CardOpenOptions } from "@/lib/routes";
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  Brain,
  CircleHelp,
  FileEdit,
  FlaskConical,
  GitBranch,
  Play,
  RotateCcw,
  Send,
  Square,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import type { AgentEvent, AgentRun } from "@/lib/apiTypes";
import { assistantQuotaText } from "@/lib/assistantQuota";
import {
  disabledSendReason,
  groupTimeline,
  isDuplicateAssignmentPrompt,
  mergeTimelineEvents,
  awaitingAnswer,
  isSubRun,
  runStateLabel,
  stepLabels,
  type PendingRunAction,
} from "@/lib/dispatchDeskHelpers";
import type { Agent, Project } from "@/lib/model";
import { hasAssistantStatus, useAssistantStatus } from "@/hooks/useAssistantStatus";
import { matchAssistantIcon } from "./NextBoardStatus";
import { NextMarkdown } from "./NextOverlays";
import { clearRunReplyDraft, readRunReplyDraft, saveRunReplyDraft } from "@/lib/runReplyDrafts";
import { Notice, useAction } from "./shared";
import { NextVerificationRows, useVerificationQueue } from "./NextVerificationList";
import { NextButton, NextDisabledReason, NextDisclosure, NextSelect } from "./next-ui";

const fileActions: Record<string, string> = {
  write: "新建/覆盖",
  edit: "修改",
  add: "新增",
  update: "修改",
  delete: "删除",
};

const assignmentStates: Record<string, string> = {
  queued: "排队中",
  done: "已完成",
  failed: "失败",
  interrupted: "已中断",
  running: "运行中",
};

function ToggleDetails({
  closedLabel,
  openLabel,
  className,
  children,
}: {
  closedLabel: string;
  openLabel: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <NextDisclosure
      compact
      className={className}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      title={open ? openLabel : closedLabel}
    >
      {children}
    </NextDisclosure>
  );
}

function EventRow({
  icon,
  label,
  tone,
  isQuestion,
  children,
  event,
}: {
  icon: ReactNode;
  label: string;
  tone?: "success" | "danger" | "attention" | "question";
  isQuestion?: boolean;
  children?: ReactNode;
  event: AgentEvent;
}) {
  return (
    <li
      data-kind={event.kind}
      className={`next-dispatch-event-row${isQuestion ? " is-question" : ""}`}
    >
      <span
        className={`next-dispatch-event-icon${tone ? ` is-${tone}` : ""}`}
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <span className="next-dispatch-event-label">{label}</span>
        {children}
      </div>
    </li>
  );
}

/** 对话气泡：用户的话靠右，助手的回答靠左；思考、工具、系统事件不走这里。 */
function BubbleRow({
  side,
  label,
  event,
  children,
}: {
  side: "user" | "assistant";
  label: string;
  event: AgentEvent;
  children: ReactNode;
}) {
  return (
    <li data-kind={event.kind} data-side={side} className={`next-dispatch-bubble-row is-${side}`}>
      <div className="next-dispatch-bubble">
        <span className="next-dispatch-bubble-label">{label}</span>
        {children}
      </div>
    </li>
  );
}

/** 一轮里的思考与工具调用：已结束的一轮默认折叠成一块，运行中的当前一轮保持展开，用户点开合后以用户为准。 */
function ProcessGroup({
  events,
  settled,
  openRun,
  card,
}: {
  events: AgentEvent[];
  settled: boolean;
  openRun?: (runId: string) => void;
  card?: Project;
}) {
  const [manual, setManual] = useState<boolean | null>(null);
  const open = manual ?? !settled;
  return (
    <li data-kind="process" className="next-dispatch-process">
      <NextDisclosure
        compact
        className="next-dispatch-process-details"
        open={open}
        // 只记用户亲手点的：DOM 状态与受控值不一致才是用户操作；程序因轮次结束改 open 属性时两者一致。
        onToggle={(event) => {
          if (event.currentTarget.open !== open) setManual(event.currentTarget.open);
        }}
        title={`思考与工具调用 · ${events.length} 步`}
      >
        <ol className="next-dispatch-process-list">
          {events.map((event) => (
            <NextEventItem key={event.seq} event={event} openRun={openRun} card={card} />
          ))}
        </ol>
      </NextDisclosure>
    </li>
  );
}

function NextEventItem({
  event,
  openRun,
  card,
}: {
  event: AgentEvent;
  openRun?: (runId: string) => void;
  card?: Project;
}) {
  const size = 16;
  const openAssignment =
    event.run_id && openRun ? (
      <div className="next-dispatch-event-action">
        <NextButton
          variant="secondary" size="sm"
          onClick={() => openRun(event.run_id!)}
        >
          查看分工时间线
        </NextButton>
      </div>
    ) : null;

  switch (event.kind) {
    case "assignment_started":
      return (
        <EventRow
          event={event}
          icon={<GitBranch size={size} />}
          label={`启动分工 · ${event.agent || "助手"}`}
        >
          <p className="next-dispatch-event-text">{event.instruction}</p>
          {!!event.step_ids?.length && (
            <>
              <p className="next-dispatch-event-code">
                相关步骤：{stepLabels(card, event.step_ids).map((step) => step.label).join("、")}
              </p>
              <ToggleDetails closedLabel="详情" openLabel="收起详情" className="next-dispatch-event-details">
                <p className="next-dispatch-event-code">步骤编号：{event.step_ids.join("、")}</p>
              </ToggleDetails>
            </>
          )}
          {openAssignment}
        </EventRow>
      );
    case "assignment_ended":
      return (
        <EventRow
          event={event}
          icon={<GitBranch size={size} />}
          tone={
            event.state === "done"
              ? "success"
              : event.state === "failed"
                ? "danger"
                : "attention"
          }
          label={`分工${assignmentStates[event.state || ""] || "结束"} · ${event.agent || "助手"}`}
        >
          {event.text && (
            <div className="next-dispatch-event-md">
              <NextMarkdown content={event.text ?? ""} />
            </div>
          )}
          {openAssignment}
        </EventRow>
      );
    case "assignments_stopped":
      return (
        <EventRow
          event={event}
          icon={<Square size={size} />}
          tone="attention"
          label="分工已自动停止"
        >
          <p className="next-dispatch-event-text">{event.text}</p>
        </EventRow>
      );
    case "user_message":
      return (
        <BubbleRow
          event={event}
          side="user"
          label={event.prompt ? "派单提示词" : event.queued ? "你追加的话 · 排队中" : "你"}
        >
          {event.prompt ? (
            <ToggleDetails
              closedLabel="展开提示词"
              openLabel="收起提示词"
              className="next-dispatch-event-details"
            >
              <p className="next-dispatch-event-text">{event.text}</p>
            </ToggleDetails>
          ) : (
            <p className="next-dispatch-event-text">{event.text}</p>
          )}
        </BubbleRow>
      );
    case "thinking": {
      const preview = (event.text || "").trim().slice(0, 48);
      return (
        <EventRow event={event} icon={<Brain size={size} />} label="思考">
          <ToggleDetails
            closedLabel={preview ? `展开思考 · ${preview}` : "展开思考"}
            openLabel="收起思考"
            className="next-dispatch-event-details"
          >
            <div className="next-dispatch-event-md">
              <NextMarkdown content={event.text ?? ""} />
            </div>
          </ToggleDetails>
        </EventRow>
      );
    }
    case "message":
      return (
        <BubbleRow event={event} side="assistant" label="助手">
          <div className="next-dispatch-event-md">
            <NextMarkdown content={event.text ?? ""} />
          </div>
        </BubbleRow>
      );
    case "tool_call":
      return event.summary || event.tool ? (
        <EventRow
          event={event}
          icon={<Wrench size={size} />}
          label={`调用工具 · ${event.tool || ""}`}
        >
          {event.summary && (
            <code className="next-dispatch-event-code" title={event.summary}>
              {event.summary}
            </code>
          )}
        </EventRow>
      ) : null;
    case "tool_result":
      return event.ok === false ? (
        <EventRow
          event={event}
          icon={<AlertTriangle size={size} />}
          tone="danger"
          label="工具返回失败"
        >
          <p className="next-dispatch-event-text">{event.text}</p>
        </EventRow>
      ) : null;
    case "file_change":
      return (
        <EventRow
          event={event}
          icon={<FileEdit size={size} />}
          label={`改动文件 · ${fileActions[event.action || ""] || event.action || "修改"}`}
        >
          <ul className="m-0 grid list-none gap-0.5 p-0">
            {(event.paths || []).map((path) => (
              <li key={path}>
                <code className="next-dispatch-event-code" title={path}>
                  {path}
                </code>
              </li>
            ))}
          </ul>
        </EventRow>
      );
    case "test":
      return (
        <EventRow
          event={event}
          icon={<FlaskConical size={size} />}
          tone={event.ok ? "success" : "danger"}
          label={`测试${event.ok ? "通过" : "未通过"}`}
        >
          {event.command && (
            <code className="next-dispatch-event-code" title={event.command}>
              {event.command}
            </code>
          )}
          {event.text && (
            <ToggleDetails
              closedLabel="展开输出"
              openLabel="收起输出"
              className="next-dispatch-event-details"
            >
              <pre className="next-dispatch-event-pre">{event.text}</pre>
            </ToggleDetails>
          )}
        </EventRow>
      );
    case "question":
      return (
        <EventRow
          event={event}
          icon={<CircleHelp size={size} />}
          tone="question"
          isQuestion
          label="助手向你提问"
        >
          <div className="next-dispatch-event-md">
            <NextMarkdown content={event.text ?? ""} />
          </div>
        </EventRow>
      );
    case "turn_ended":
      return (
        <EventRow
          event={event}
          icon={<BadgeCheck size={size} />}
          tone={event.interrupted ? "attention" : event.ok ? "success" : "danger"}
          label={event.interrupted ? "已中断" : event.ok ? "结论" : "本轮失败"}
        >
          {event.text && (
            event.ok && !event.interrupted ? (
              <div className="next-dispatch-event-md">
                <NextMarkdown content={event.text ?? ""} />
              </div>
            ) : (
              <p className="next-dispatch-event-text">{event.text}</p>
            )
          )}
        </EventRow>
      );
    case "queued":
      return (
        <EventRow
          event={event}
          icon={<AlertTriangle size={size} />}
          tone="attention"
          label="排队中"
        >
          <p className="next-dispatch-event-text">{event.text}</p>
        </EventRow>
      );
    case "error":
      return (
        <EventRow
          event={event}
          icon={<AlertTriangle size={size} />}
          tone="danger"
          label="错误"
        >
          <p className="next-dispatch-event-text">{event.text}</p>
        </EventRow>
      );
    default:
      return null;
  }
}

export function NextRunTimeline({
  run,
  card,
  agents,
  archive,
  events,
  reload,
  refresh,
  openRun,
  openCard,
}: {
  run: AgentRun;
  card?: Project;
  agents?: Agent[];
  archive: boolean;
  events: AgentEvent[];
  reload: () => Promise<void>;
  /** 刷新总览：确认回写后行动卡里的进展要跟着更新。 */
  refresh: () => Promise<void>;
  openRun?: (runId: string) => void;
  openCard: (cardId: string, options?: CardOpenOptions) => void;
}) {
  const [draft, setDraftState] = useState(() => readRunReplyDraft(run.id));
  const setDraft = (text: string) => { setDraftState(text); saveRunReplyDraft(run.id, text); };
  const [sendError, setSendError] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [pendingAction, setPendingAction] = useState<PendingRunAction>(null);
  const action = useAction();
  const listRef = useRef<HTMLOListElement>(null);
  // 打开即在底部；用户往上翻看就不再跟随，回到底部附近后继续跟随。
  const followTail = useRef(true);
  const composing = useRef(false);
  const opened = useRef(false);
  const sendReasonId = useId();
  const busyReasonId = useId();
  const modelReasonId = useId();
  const [pick, setPick] = useState<{ model?: string; effort?: string }>({});

  const waitingForYou = awaitingAnswer(run, events);
  const stateLabel = runStateLabel(run, events);
  const queue = useVerificationQueue({
    // 分工子运行只列与自己匹配的；它的 dispatch_id 可能和主导运行相同，不能拿来匹配。
    match: (item) => item.verification.dispatch_id === run.id || (!isSubRun(run) && !!run.dispatch_id && item.verification.dispatch_id === run.dispatch_id),
    refreshKey: `${run.id}|${run.updated_at}|${run.state}`,
    refresh,
  });
  // 运行结束时还有没回答的提问：把光标直接放进回答框。
  useEffect(() => {
    if (waitingForYou) composerRef.current?.focus({ preventScroll: true });
  }, [waitingForYou]);
  const canResume =
    run.state !== "running" &&
    run.state !== "queued" &&
    (!!run.native_session_id || !run.turn_index);
  const effectivePending = action.busy ? pendingAction || "send" : null;
  const sendReason = disabledSendReason(effectivePending, draft, run, canResume);
  const sendDisabled = Boolean(sendReason);
  const avatar = matchAssistantIcon(run.agent);

  const visibleEvents = mergeTimelineEvents(
    events.filter((event) => !isDuplicateAssignmentPrompt(run, event)),
  );
  const items = groupTimeline(visibleEvents, run.state === "running" || run.state === "queued");
  const lastEvent = visibleEvents[visibleEvents.length - 1];
  const settledGroups = items.filter((item) => item.type === "process" && item.settled).length;
  const followKey = `${visibleEvents.length}|${lastEvent?.seq}|${(lastEvent?.text || "").length}|${settledGroups}|${run.state}|${queue.pending.length}|${queue.settled.length}`;

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (followTail.current) list.scrollTop = list.scrollHeight;
    // 打开运行时（事件第一次到齐）也把列表底部带进页面可视区，手机上页面本身需要往下滚；之后的新事件不再动页面。
    if (!opened.current && events.length) {
      opened.current = true;
      list.scrollIntoView?.({ block: "nearest" });
    }
  }, [followKey]);

  const onListScroll = () => {
    const list = listRef.current;
    if (list) followTail.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  };

  // 模型、推理强度与额度：数据取法与派单面板一致（/api/assistant-accounts + 助手目录）。
  const catalog = agents?.find((item) => item.name === run.agent);
  const provider = hasAssistantStatus(run.agent);
  const { statuses, loading: statusLoading } = useAssistantStatus([run.agent]);
  const status = statuses[run.agent];
  const model = pick.model ?? run.model ?? "";
  const effort = pick.effort ?? run.effort ?? "";
  const providerModels = Object.keys(status?.models || {});
  const modelChoices = provider && providerModels.length ? providerModels : catalog?.models || [];
  const effortsFor = (name: string) =>
    provider ? status?.models?.[name] || [] : catalog?.model_efforts?.[name] ?? catalog?.efforts ?? [];
  const effortChoices = effortsFor(model);
  const switchReason = !catalog
    ? "读不到助手目录，暂时不能换模型"
    : catalog.structured_model_supported !== true
      ? `${run.agent} 暂不支持在运行中换模型，下一轮沿用当前设置`
      : run.state === "running" || run.state === "queued"
        ? "当前一轮结束后可换模型和推理强度"
        : "";
  const nextOptions = {
    ...(pick.model !== undefined && pick.model !== (run.model ?? "") ? { model: pick.model } : {}),
    ...(pick.effort !== undefined && pick.effort !== (run.effort ?? "") ? { effort: pick.effort } : {}),
  };

  const runAction = (kind: Exclude<PendingRunAction, null>, task: () => Promise<void>) => {
    setPendingAction(kind);
    void action.run(async () => {
      try {
        await task();
      } finally {
        setPendingAction(null);
      }
    });
  };

  const send = () =>
    runAction("send", async () => {
      const text = draft.trim();
      if (!text) return;
      setSendError("");
      try {
        await api.messageRun(run.id, text, nextOptions);
      } catch (reason) {
        // 发送失败：错误放在输入框旁边，输入保留，由「重试」再发。
        setSendError(reason instanceof Error ? reason.message : String(reason));
        return;
      }
      setDraftState("");
      clearRunReplyDraft(run.id);
      setPick({});
      followTail.current = true;
      await reload();
    });

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    // 输入法选词时的回车不能发送（isComposing / keyCode 229 / 组合事件标记，三道都看）。
    if (event.nativeEvent.isComposing || event.keyCode === 229 || composing.current) return;
    event.preventDefault();
    if (!sendDisabled) void send();
  };

  return (
    <section
      className="next-dispatch-timeline-panel"
      aria-label={`${run.agent} 运行时间线`}
    >
      <header className="next-dispatch-timeline-head">
        <div className="next-dispatch-timeline-meta">
          {avatar && (
            <span className="next-dispatch-avatar" aria-hidden="true">
              <img
                src={avatar.src}
                alt=""
                className={avatar.boosted ? "is-boosted" : undefined}
              />
            </span>
          )}
          <h2 className="next-dispatch-run-title">{run.agent} · 本机运行</h2>
          <span className={`next-run-pill is-${waitingForYou ? "awaiting" : run.state}`}>
            {stateLabel}
            {run.state === "queued" && run.queue_position
              ? ` · 第 ${run.queue_position} 位`
              : ""}
          </span>
          {run.isolated && <span className="next-dispatch-tag">隔离工作区</span>}
          {run.plan_mode && <span className="next-dispatch-tag">先出方案</span>}
          {run.role === "lead" && (
            <span className="next-dispatch-tag">
              主导 · {(run.team || []).join("、")}
            </span>
          )}
          {run.role === "assignment" && (
            <span className="next-dispatch-tag">分工</span>
          )}
        </div>

        <div className="next-dispatch-timeline-actions">
          {card && (
            <NextButton
              data-feature="DISPATCH-05.01"
              variant="secondary" size="sm"
              onClick={() => openCard(card.id, { dispatch: !archive })}
            >
              <span>{archive ? "打开行动卡" : "回行动卡派单"}</span>
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </NextButton>
          )}
          {(run.state === "running" || run.state === "queued") && (
            <NextButton
              data-feature="DISPATCH-05.04"
              variant="secondary" size="sm"
              disabled={action.busy}
              aria-describedby={action.busy ? busyReasonId : undefined}
              onClick={() =>
                runAction("interrupt", async () => {
                  await api.interruptRun(run.id);
                  await reload();
                })
              }
            >
              <Square className="size-3.5" aria-hidden="true" />
              <span>{run.state === "queued" ? "取消排队" : "中断"}</span>
            </NextButton>
          )}
          {canResume && (
            <NextButton
              data-feature="DISPATCH-05.04"
              variant="secondary" size="sm"
              disabled={action.busy}
              aria-describedby={action.busy ? busyReasonId : undefined}
              onClick={() =>
                runAction("resume", async () => {
                  await api.resumeRun(run.id, "", nextOptions);
                  setPick({});
                  followTail.current = true;
                  await reload();
                })
              }
            >
              {run.state === "interrupted" ? (
                <Play className="size-3.5" aria-hidden="true" />
              ) : (
                <RotateCcw className="size-3.5" aria-hidden="true" />
              )}
              <span>
                {run.state === "interrupted"
                  ? run.restart_interrupted
                    ? "恢复会话"
                    : "继续"
                  : "再来一轮"}
              </span>
            </NextButton>
          )}
          {action.busy && (
            <NextDisabledReason id={busyReasonId}>
              {pendingAction === "interrupt"
                ? "正在中断…"
                : pendingAction === "resume"
                  ? "正在恢复…"
                  : "正在发送…"}
            </NextDisabledReason>
          )}
        </div>
      </header>

      {run.role === "assignment" && (
        <div className="next-dispatch-assignment-banner">
          <p className="next-dispatch-assignment-label">来自主导助手的分工指令</p>
          <p className="next-dispatch-event-text">{run.instruction}</p>
          {run.parent_run_id && openRun && (
            <NextButton
              data-feature="DISPATCH-05.05"
              variant="secondary" size="sm"
              onClick={() => openRun(run.parent_run_id!)}
            >
              回到主导助手的时间线
            </NextButton>
          )}
        </div>
      )}

      <ToggleDetails
        closedLabel="展开详情"
        openLabel="收起详情"
        className="next-dispatch-details"
      >
        <div className="next-dispatch-details-grid">
          <div className="next-dispatch-details-row">
            <span className="next-dispatch-details-key">派单编号</span>
            <span className="next-dispatch-details-val">
              {run.dispatch_id || run.id}
            </span>
          </div>
          <div className="next-dispatch-details-row">
            <span className="next-dispatch-details-key">工作目录</span>
            <span className="next-dispatch-details-val" title={run.workspace_dir}>
              {run.workspace_dir}
            </span>
          </div>
          {run.native_session_id && (
            <div className="next-dispatch-details-row">
              <span className="next-dispatch-details-key">会话标识</span>
              <span className="next-dispatch-details-val">
                {run.native_session_id}
              </span>
            </div>
          )}
        </div>
      </ToggleDetails>

      {run.error && run.state !== "running" && <Notice error>{run.error}</Notice>}
      {action.error && <Notice error>{action.error}</Notice>}

      <ol
        ref={listRef}
        tabIndex={0}
        data-feature="DISPATCH-05.05"
        aria-label="事件时间线"
        className="next-dispatch-events"
        onScroll={onListScroll}
      >
        {items.map((item) =>
          item.type === "process" ? (
            <ProcessGroup
              key={`p${item.key}`}
              events={item.events}
              settled={item.settled}
              openRun={openRun}
              card={card}
            />
          ) : (
            <NextEventItem key={item.event.seq} event={item.event} openRun={openRun} card={card} />
          ),
        )}
        {!events.length && (
          <li className="py-3 text-sm text-ink-muted">等待助手的第一条事件…</li>
        )}
        {(queue.pending.length > 0 || queue.settled.length > 0) && (
          <li data-feature="DISPATCH-06.02" className="next-dispatch-verify">
            <NextVerificationRows
              queue={queue}
              onView={card ? () => openCard(card.id, { highlight: "progress" }) : undefined}
            />
          </li>
        )}
      </ol>

      <form
        data-feature="DISPATCH-05.06"
        className="next-dispatch-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {(run.awaiting_answer || waitingForYou) && (
          <p data-feature="DISPATCH-06.05" className="next-dispatch-awaiting">
            助手在等你回答，回答后它会继续。
          </p>
        )}
        {run.pending_count > 0 && (
          <p className="next-dispatch-pending-note">
            有 {run.pending_count} 句话在排队，当前一轮结束后送达。
          </p>
        )}
        <div className="next-dispatch-model-bar" aria-label="本次运行的模型与额度">
          <p className="next-dispatch-model-info">
            <span>{run.agent}</span>
            <span>模型 {run.model || "助手默认"}</span>
            <span>强度 {run.effort || "默认"}</span>
            {provider && <span data-testid="run-quota">{assistantQuotaText(status, statusLoading)}</span>}
          </p>
          <div className="next-dispatch-model-switch">
            <NextSelect
              variant="field"
              className="next-dispatch-model-select"
              aria-label="下一轮模型"
              aria-describedby={switchReason ? modelReasonId : undefined}
              value={model}
              disabled={!!switchReason || action.busy}
              onChange={(event) => {
                // 换模型时保留当前强度；新模型不支持这档强度才清掉。
                const next = event.target.value;
                setPick({ model: next, effort: effortsFor(next).includes(effort) ? effort : "" });
              }}
            >
              <option value="">助手默认模型</option>
              {model && !modelChoices.includes(model) && <option value={model}>{model}</option>}
              {modelChoices.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </NextSelect>
            {(effortChoices.length > 0 || !!effort) && (
              <NextSelect
                variant="field"
                className="next-dispatch-model-select"
                aria-label="下一轮推理强度"
                aria-describedby={switchReason ? modelReasonId : undefined}
                value={effort}
                disabled={!!switchReason || action.busy}
                onChange={(event) => setPick({ ...pick, effort: event.target.value })}
              >
                <option value="">默认强度</option>
                {effort && !effortChoices.includes(effort) && <option value={effort}>{effort}</option>}
                {effortChoices.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </NextSelect>
            )}
          </div>
          {switchReason ? (
            <NextDisabledReason id={modelReasonId}>{switchReason}</NextDisabledReason>
          ) : (
            <p className="next-dispatch-pending-note">换了之后从下一轮开始生效，当前这一轮不受影响。</p>
          )}
        </div>
        <textarea
          rows={2}
          ref={composerRef}
          aria-label="追加一句话"
          className="next-dispatch-textarea"
          value={draft}
          onChange={(event) => { setDraft(event.target.value); if (sendError) setSendError(""); }}
          onKeyDown={onComposerKeyDown}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          placeholder={
            run.awaiting_answer || waitingForYou
              ? "回答助手的提问"
              : run.state === "running"
                ? "给运行中的助手补一句话"
                : "发一句话让助手接着做"
          }
        />
        {sendError && (
          <div data-feature="DISPATCH-06.04" role="alert" className="next-dispatch-send-error">
            <span>{sendError}</span>
            <NextButton type="button" size="sm" variant="secondary" disabled={sendDisabled} onClick={() => void send()}>
              重试
            </NextButton>
          </div>
        )}
        <div className="next-dispatch-composer-footer">
          <span className="next-dispatch-pending-note">Enter 发送，Shift+Enter 换行</span>
          {sendDisabled && (
            <NextDisabledReason id={sendReasonId}>
              {sendReason}
            </NextDisabledReason>
          )}
          <NextButton
            type="submit"
            variant="primary"
            disabled={sendDisabled}
            aria-describedby={sendDisabled ? sendReasonId : undefined}
          >
            <Send className="size-4" aria-hidden="true" />
            <span>{pendingAction === "send" && action.busy ? "发送中…" : "发送"}</span>
          </NextButton>
        </div>
      </form>
    </section>
  );
}

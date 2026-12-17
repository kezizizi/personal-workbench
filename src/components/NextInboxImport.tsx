import { useEffect, useId, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import type { ArchiveDetail, Log, Run } from "@/lib/apiTypes";
import type { Overview, Setup } from "@/lib/model";
import { wechatPrerequisite } from "@/lib/setup";
import {
  currentStageSentence, failureSentence, fileNameOf, formatMoment, friendlyWechatError, isCancelledRun, lastRunLine, mergeCollectRows, overallPercent, runStateName, stalledHint,
  type CollectRow,
} from "@/lib/nextInbox";
import { InboxTag } from "./NextInboxParts";
import { analysisStageText, useNextWechat } from "@/hooks/useNextWechat";
import { NextButton, NextCheckbox, NextDisabledReason, NextDisclosure, NextEmpty, NextNotice, NextProgress, NextTabs } from "./next-ui";

const windowLine = (window: { start?: string; end?: string; hours?: number | null } | null | undefined, tz?: string) =>
  !window?.end ? "没有写明时间范围" : `${window.start ? formatMoment(window.start, tz) : "未记录"} → ${formatMoment(window.end, tz)}${typeof window.hours === "number" ? `（${window.hours} 小时）` : ""}`;

const failedState = (run?: Run) => !!run && !isCancelledRun(run) && (run.state === "failed" || run.state === "interrupted" || run.state === "partial");

/** 滚入可见位置；尊重「减少动态效果」。 */
function revealElement(element: Element | null | undefined) {
  if (!element) return;
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
}

/** 归档要点：分析得到的提案；时间范围、文件路径等细节放在行的「详情」里。 */
function ArchiveSummary({ detail, overview }: { detail: ArchiveDetail; overview?: Overview }) {
  const { analysis } = detail;
  return <div className="next-inbox-archive-detail" data-reveal="detail">
    {analysis ? (analysis.proposals.length
      ? <ul className="next-inbox-changes" aria-label="分析得到的提案">{analysis.proposals.map((proposal, index) => <li key={index}>
        {proposal.summary}
        <span className="next-inbox-meta"> · {proposal.kind === "event" ? "活动" : proposal.kind === "task" ? "待办" : "类型待确认"} · {overview?.categories.find(category => category.id === proposal.category)?.name || "未指定分类"}{proposal.mode === "append" ? " · 追加进展" : ""}</span>
      </li>)}</ul>
      : <p className="next-inbox-meta">这一轮没有提出候选卡片。</p>)
      : <p className="next-inbox-meta">还没有分析结果。</p>}
  </div>;
}

function ArchiveDetails({ detail, overview }: { detail: ArchiveDetail; overview?: Overview }) {
  const tz = overview?.time_zone;
  const { archive, analysis } = detail;
  return <>
    <p className="next-inbox-meta">时间范围：{windowLine(archive.window, tz)}</p>
    <p className="next-inbox-meta next-inbox-path">完整路径：{archive.md_path}</p>
    {!!archive.chats.length && <p className="next-inbox-meta">会话分布：{archive.chats.slice(0, 8).map(row => `${row.chat} ${row.count}`).join(" · ")}{archive.chats.length > 8 ? ` 等 ${archive.chats.length} 个` : ""}</p>}
    {archive.attachments && <p className="next-inbox-meta">另有附件归档。</p>}
    {analysis && <>
      <p className="next-inbox-meta">归档正文 {analysis.archive_chars} 字{analysis.excluded_sessions ? `，按「仅归档」规则跳过 ${analysis.excluded_sessions} 个会话后` : ""}本轮读了 {analysis.analyzed_chars} 字。{analysis.generated_at ? `分析时间 ${formatMoment(analysis.generated_at, tz)}。` : ""}</p>
      {analysis.truncated && <p className="next-inbox-meta">只读了其中一部分：输入上限 {analysis.input_chars} 字。</p>}
      {!!analysis.unresolved_off_model_rules && <p className="next-inbox-meta">另有 {analysis.unresolved_off_model_rules} 条按会话 ID 或关键词写的规则在归档这一层判断不了，没有生效。</p>}
    </>}
  </>;
}

/** 一行 = 一次采集轮次 + 它产生的归档（任一缺失也能单独显示）。 */
function CollectRowView({ row, detail, busy, analyzing, openingPath, previewingPath, open, analyze, overview, hideReason }: {
  row: CollectRow<Run, Log>; detail?: ArchiveDetail; busy: boolean; analyzing: boolean; openingPath?: string; previewingPath?: string;
  open: (path: string) => void; analyze: (path: string) => void; overview?: Overview; hideReason: boolean;
}) {
  const { run, log } = row;
  const tz = overview?.time_zone;
  const bad = failedState(run);
  const when = formatMoment(run ? run.finished_at || run.started_at : log?.window?.end || log?.mtime, tz);
  const count = run?.outcomes ? run.outcomes.messages : log?.messages;
  const meta = [
    typeof count === "number" ? `${count} 条消息` : log ? "消息数未记录" : "",
    log?.chats_count ? `${log.chats_count} 个会话` : "",
    log ? (log.analyzed ? "已分析" : "未分析") : "",
  ].filter(Boolean).join(" · ");
  const tone = !run ? "muted" : run.state === "success" ? "success" : bad ? "danger" : "attention";
  const opened = !!log && detail?.archive.md_path === log.md_path;
  return <div className="next-inbox-log">
    <div className="next-inbox-item-head">
      <span className="next-inbox-item-title">{when}</span>
      <InboxTag tone={tone}>{run ? runStateName(run) : "已归档"}</InboxTag>
    </div>
    {meta && <p className="next-inbox-meta">{meta}</p>}
    {run && isCancelledRun(run) && <p className="next-inbox-meta">已取消，采集进度未前移{log ? "；已读到的消息仍保存在本机归档" : ""}。</p>}
    {bad && run && !hideReason && <p className="next-inbox-meta">{failureSentence(run)}</p>}
    {log && <div className="next-inbox-actions">
      <NextButton size="sm" variant="ghost" disabled={busy} onClick={() => open(log.md_path)}>{openingPath === log.md_path ? "读取中…" : "查看分析结果"}</NextButton>
      <NextButton size="sm" disabled={analyzing || busy} onClick={() => analyze(log.md_path)}>{previewingPath === log.md_path ? "读取中…" : "分析"}</NextButton>
    </div>}
    {opened && detail && <ArchiveSummary detail={detail} overview={overview} />}
    <NextDisclosure compact title="详情">
      {run && <p className="next-inbox-meta">耗时 {run.elapsed_seconds} 秒{run.outcomes ? ` · 采集进度 ${run.outcomes.watermark_before ?? "未建立"} → ${run.outcomes.watermark_after ?? "未建立"}` : ""}</p>}
      {run && <p className="next-inbox-meta next-inbox-path">采集轮次编号：{run.run_id}</p>}
      {log && <p className="next-inbox-meta">文件：{fileNameOf(log.filename)}</p>}
      {opened && detail && <ArchiveDetails detail={detail} overview={overview} />}
    </NextDisclosure>
  </div>;
}

export function NextInboxImport({ open, overview, setup, refresh, openSettings, openCandidates, notify }: {
  open: boolean; overview?: Overview; setup?: Setup; refresh: () => Promise<void>; openSettings: () => void; openCandidates: (message?: string) => void; notify?: (message: string) => void;
}) {
  const [tab, setTab] = useState("text");
  const wechat = useNextWechat(open && tab === "wechat", refresh, openCandidates, notify);
  const textReason = useId();
  const collectReason = useId();
  const confirmReason = useId();
  const keepReason = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const wantDetail = useRef(false);
  const { runs, text, preview } = wechat;
  const enabled = !!setup?.settings.wechat || (!!overview?.messages_mode && overview.messages_mode !== "manual");
  const prerequisite = wechatPrerequisite(setup);
  const activeRun = runs?.active_runs[0];
  const lastRun = runs?.recent_runs[0];
  const lastFailed = failedState(lastRun);
  const collectBlock = !enabled ? "微信采集未开启，请先到设置里开启" : prerequisite === "not_installed" ? "未检测到采集工具，请先到设置里检测" : wechat.collecting ? "正在采集，请等待完成" : "";
  const progress = runs?.watermark;
  const progressText = wechat.runError ? "暂时无法读取" : progress?.end ? formatMoment(progress.end, overview?.time_zone) : (progress ? "尚未建立" : runs ? "重启工作台后可读取" : "读取中…");
  const previewBlock = !preview?.model_scope?.sessions.length ? "本轮没有可发送的会话消息" : !preview.model_scope.model_label ? "请先在设置里配置模型" : wechat.analyzing ? "正在分析" : "";
  const analysisLine = wechat.analysis?.progress
    ? `正在分析 · ${wechat.analysis.progress.total > 1 ? `第 ${Math.min(wechat.analysis.progress.completed + 1, wechat.analysis.progress.total)}/${wechat.analysis.progress.total} 批 · ` : ""}${analysisStageText(wechat.analysis.stage)}`
    : "正在准备分析…";
  const errorText = wechat.collectionStart.error || wechat.archiveList.error || wechat.analysisStart.error || wechat.jobError || wechat.collectionCancel.error || wechat.progressUndo.error || wechat.detailLoad.error || wechat.previewLoad.error;
  const rows = mergeCollectRows(runs?.recent_runs ?? [], wechat.logs ?? []);
  const analysisFailed = wechat.analysis?.state === "finished" && wechat.analysis.result?.ok === false && wechat.analysis.result.status !== "cancelled";
  const retryPath = wechat.analysis?.archive;
  const reveal = (selector: string) => requestAnimationFrame(() => revealElement(rootRef.current?.querySelector(selector)));

  // 自动跟随：用户刚点的动作产生的新内容（确认面板、进度、结果）滚入可见位置。
  useEffect(() => { if (preview) reveal('[data-reveal="preview"]'); }, [preview?.archive.md_path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wechat.collecting || wechat.analyzing) reveal('[data-reveal="live"]'); }, [wechat.collecting, wechat.analyzing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wechat.message || wechat.analysisMessage) reveal('[data-reveal="result"]'); }, [wechat.message, wechat.analysisMessage]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wantDetail.current && wechat.detail) { wantDetail.current = false; reveal('[data-reveal="detail"]'); } }, [wechat.detail]); // eslint-disable-line react-hooks/exhaustive-deps
  // 进行中的进度推进时：只有进度区本来就在可视范围内（或用户停在底部附近）才继续跟随；用户往上翻看时不抢滚动。
  useEffect(() => {
    const live = rootRef.current?.querySelector('[data-reveal="live"]');
    const scroller = live?.closest(".next-drawer-body");
    if (!live || !scroller) return;
    const box = live.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    const visible = box.bottom > view.top && box.top < view.bottom;
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
    if (visible || nearBottom) revealElement(live);
  }, [activeRun?.stage, activeRun?.progress?.completed, wechat.analysis?.stage, wechat.analysis?.progress?.completed]);

  function openResult(path: string) { wantDetail.current = true; wechat.openDetail(path); }

  return <div className="next-inbox-import" ref={rootRef}>
    <NextTabs aria-label="导入方式" value={tab} onValueChange={next => { if (wechat.textAction.busy) return;
      wechat.resetNotices();
      setTab(next); }}
      tabs={[{ id: "text", label: "文本提案", panelId: "next-import-text" }, { id: "wechat", label: "微信采集", panelId: "next-import-wechat" }]} />
    {tab === "text" ? <section id="next-import-text" role="tabpanel" aria-labelledby="next-tab-text" className="next-inbox-stack">
      {wechat.textAction.error && <NextNotice tone="danger">{friendlyWechatError(wechat.textAction.error)}</NextNotice>}
      {wechat.message && <NextNotice>{wechat.message}</NextNotice>}
      <textarea rows={8} aria-label="待解析文本" className="next-field-textarea" placeholder="粘贴待整理的消息、会议纪要或笔记…" value={text}
        onChange={event => wechat.setText(event.target.value)} />
      <div className="next-inbox-actions">
        <NextButton data-feature="INBOX-06.01" variant="primary" disabled={wechat.textAction.busy || !text.trim()} aria-describedby={!text.trim() ? textReason : undefined}
          onClick={() => void wechat.parseText()}>{wechat.textAction.busy ? "解析中…" : "解析提案"}</NextButton>
        {!text.trim() && <NextDisabledReason id={textReason}>请先粘贴文本</NextDisabledReason>}
      </div>
    </section> : <section id="next-import-wechat" role="tabpanel" aria-labelledby="next-tab-wechat" className="next-inbox-stack">
      {!enabled && prerequisite === "not_installed" && <NextNotice data-feature="INBOX-07.01" aria-label="微信采集前置条件" tone="attention"
        action={<NextButton size="sm" onClick={openSettings}>前往安装采集工具</NextButton>}>
        <strong>手动模式，尚未安装采集工具。</strong> 请先在「设置 → 消息来源」安装并开启微信采集；也可以在「文本提案」粘贴聊天内容。
      </NextNotice>}
      {enabled && prerequisite === "not_installed" && <NextNotice data-feature="INBOX-07.01" aria-label="微信采集前置条件" tone="attention"
        action={<NextButton size="sm" onClick={openSettings}>前往检测采集工具</NextButton>}>
        <strong>本机未检测到采集工具。</strong> 请在「设置 → 消息来源」重新安装或检测。
      </NextNotice>}
      {!enabled && prerequisite !== "not_installed" && <NextNotice data-feature="INBOX-07.01" aria-label="微信采集前置条件"
        action={<NextButton size="sm" onClick={openSettings}>前往设置</NextButton>}>微信采集未开启。</NextNotice>}

      <div className="next-inbox-statusline" aria-label="采集状态">
        {(wechat.runError || (!activeRun && !lastFailed)) && <p className="next-inbox-body">{wechat.runError ? wechat.runError : runs ? lastRunLine(lastRun, overview?.time_zone) : "读取采集状态中…"}</p>}
        <div className="next-inbox-actions">
          {wechat.collectionId
            ? <NextButton data-feature="INBOX-07.06" disabled={wechat.collectionCancel.busy} onClick={() => wechat.cancelCollect(wechat.collectionId!)}>
              <Square className="size-4" aria-hidden="true" />{wechat.collectionCancel.busy ? "正在取消…" : "取消采集"}</NextButton>
            : <NextButton data-feature="INBOX-07.03" variant="primary" disabled={!!collectBlock} aria-describedby={collectBlock ? collectReason : undefined}
              onClick={() => void wechat.startCollect()}><Play className="size-4" aria-hidden="true" />{wechat.collecting ? "采集中…" : "采集新消息"}</NextButton>}
          {collectBlock && !wechat.collectionId && <NextDisabledReason id={collectReason}>{collectBlock}</NextDisabledReason>}
        </div>
      </div>

      {errorText && <NextNotice tone="danger">{friendlyWechatError(errorText)}</NextNotice>}
      {(wechat.message || wechat.analysisMessage || analysisFailed) && <div className="next-inbox-stack" data-reveal="result">
        {wechat.message && <NextNotice>{wechat.message}</NextNotice>}
        {wechat.analysisMessage && <NextNotice tone={wechat.analysis?.result?.ok === false ? "danger" : "info"}
          action={analysisFailed && retryPath ? <NextButton size="sm" disabled={wechat.analyzing || wechat.previewLoad.busy} onClick={() => wechat.previewAnalysis(retryPath)}>重试分析</NextButton> : undefined}>
          {wechat.analysisMessage}</NextNotice>}
      </div>}
      {!wechat.collecting && lastRun && lastFailed &&
        <NextNotice tone="danger" aria-label="上次采集失败"
          action={<NextButton size="sm" disabled={!!collectBlock} onClick={() => void wechat.startCollect()}>重新采集</NextButton>}>上次采集{failureSentence(lastRun)}</NextNotice>}
      {(wechat.collecting || wechat.analyzing) && <div className="next-inbox-running" data-reveal="live">
        {wechat.collectionId && !activeRun && <p role="status" className="next-inbox-meta">正在确认采集任务状态…</p>}
        {activeRun && <div className="next-inbox-running" aria-label="采集进行中">
          <NextProgress aria-label="采集总体进度" value={overallPercent(activeRun)} max={100} />
          <p role="status" className="next-inbox-meta">{currentStageSentence(activeRun)} · 已用 {activeRun.elapsed_seconds} 秒</p>
          {activeRun.state === "stalled" && <NextNotice tone="attention">{stalledHint(activeRun)}</NextNotice>}
        </div>}
        {wechat.analyzing && <div className="next-inbox-actions" data-feature="INBOX-07.05">
          <p role="status" className="next-inbox-meta">{analysisLine}{wechat.analysis ? ` · 已用 ${wechat.analysis.elapsed_seconds} 秒` : ""}</p>
          {wechat.analysisId && <NextButton size="sm" disabled={wechat.cancelRequest.busy} onClick={() => wechat.cancelAnalysis(wechat.analysisId!)}>
            {wechat.cancelRequest.busy ? "正在取消…" : "取消分析"}</NextButton>}
        </div>}
      </div>}
      {archiveSummaryButton(wechat)}

      {preview && <section aria-label="确认发送范围" className="next-inbox-preview" data-reveal="preview">
        <h3 className="next-inbox-subtitle">确认发送范围</h3>
        <p className="next-inbox-meta">模型：{preview.model_scope?.model_label || "未配置"}</p>
        {preview.model_scope?.sessions.length ? <>
          <p className="next-inbox-meta">将发送这些会话的消息，以及相关卡片、日程和待确认提案：</p>
          <ul className="next-inbox-list next-inbox-scroll">{preview.model_scope.sessions.map(name => <li key={name}>{name}</li>)}</ul>
        </> : <NextNotice>本轮没有可发送的会话消息。</NextNotice>}
        <div className="next-inbox-actions" data-feature="INBOX-07.05">
          <NextButton size="sm" variant="primary" disabled={!!previewBlock} aria-describedby={previewBlock ? confirmReason : undefined}
            onClick={() => void wechat.analyze(preview.archive.md_path)}>确认分析</NextButton>
          <NextButton size="sm" variant="ghost" onClick={() => wechat.setPreview(undefined)}>取消</NextButton>
          {previewBlock && <NextDisabledReason id={confirmReason}>{previewBlock}</NextDisabledReason>}
        </div>
      </section>}

      <section aria-label="近期采集" className="next-inbox-stack" data-feature="INBOX-07.04">
        <div className="next-inbox-item-head">
          <h3 className="next-inbox-subtitle">近期采集</h3>
          <NextButton size="sm" variant="ghost" disabled={wechat.archiveList.busy} onClick={() => void wechat.loadLogs()}>{wechat.archiveList.busy ? "刷新中…" : "刷新"}</NextButton>
        </div>
        {!rows.length && (runs || wechat.logs) && <NextEmpty>暂无采集记录。</NextEmpty>}
        {rows.map(row => <CollectRowView key={row.key} row={row} detail={wechat.detail} busy={wechat.detailLoad.busy || wechat.previewLoad.busy} analyzing={wechat.analyzing}
          openingPath={wechat.detailLoad.operation} previewingPath={wechat.previewLoad.operation} open={openResult} analyze={wechat.previewAnalysis}
          overview={overview} hideReason={row.run?.run_id === lastRun?.run_id && !wechat.collecting} />)}
      </section>

      <NextDisclosure data-feature="INBOX-07.02" title="更多选项" summary={<span className="next-inbox-meta">{wechat.keepProgress ? "不前移进度" : ""}</span>}>
        <p className="next-inbox-meta">当前采集进度：{progressText}{!wechat.runError && progress && !progress.end ? "（首次采集最近 3 天）" : ""}</p>
        {enabled && progress && <div className="next-inbox-actions">
          <NextCheckbox checked={wechat.keepProgress} onCheckedChange={wechat.setKeepProgress} disabled={wechat.collecting}
            aria-describedby={wechat.collecting ? keepReason : undefined} label="这次采集后不前移进度" />
          {wechat.collecting && <NextDisabledReason id={keepReason}>采集中，结束后可改</NextDisabledReason>}
        </div>}
        {!!progress?.undo_run_id && !wechat.collecting && <div className="next-inbox-stack">
          {wechat.confirmUndo && <p className="next-inbox-meta">撤销后进度回到 {wechat.confirmUndo.end}，下次会重新读取这段时间；已归档的内容保留。</p>}
          <div className="next-inbox-actions">
            <NextButton size="sm" variant={wechat.confirmUndo ? "danger-outline" : "secondary"} disabled={wechat.progressUndo.busy} onClick={wechat.undoProgress}>
              {wechat.confirmUndo ? "确认撤销" : "撤销上次采集进度"}</NextButton>
            {wechat.confirmUndo && <NextButton size="sm" variant="ghost" onClick={() => wechat.setConfirmUndo(undefined)}>取消</NextButton>}
          </div>
        </div>}
        <p className="next-inbox-meta">分析所用的模型在<a href="#/settings/models">设置</a>里更改。</p>
      </NextDisclosure>
    </section>}
  </div>;
}

function archiveSummaryButton(wechat: ReturnType<typeof useNextWechat>) {
  if (!wechat.archive) return null;
  return <div className="next-inbox-actions">
    <NextButton disabled={wechat.analyzing || wechat.previewLoad.busy} onClick={() => wechat.previewAnalysis(wechat.archive)}>
      {wechat.analysisId && wechat.analysis?.archive === wechat.archive ? "分析中…" : "分析本轮提案"}</NextButton>
  </div>;
}

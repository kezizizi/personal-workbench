---
status: accepted
---

# 52. A manual WeChat collection can be cancelled

Issue #175 (2026-12-17). Until now a started collection could only finish, fail or hit the 30-minute deadline.

## Decision

- **Entry.** `POST /api/wechat/collect/cancel` with the `job_id` of the manual collection job. `202` when the stop was requested, `404` when no such job exists, `409` when the job has already finished or the run has reached the watermark stage.
- **Mechanism.** Cancellation is a timeout that the user triggers: `collect_deadline.CollectionCancelled` is a subclass of `CollectionTimeout`, raised from the same checkpoints and bounded waits, so every stage and every child process tree unwinds exactly as on a deadline. The cancel signal is a `ContextVar` Event set only in the collection job thread; other callers are unaffected. Recording the run's final state is exempt from the signal.
- **Which stages.** Any stage before `watermark` (prepare, discover, history, archive, attachments, isolated, binding). From `watermark` onward (watermark, analysis, brief) the progress may already be written and cannot be taken back, so cancel is refused with `409`.
- **Watermark.** A cancelled run never advances the watermark. Archive files already written stay on disk; the next collection reads from the old watermark again, and archive de-duplication keeps messages from being doubled.
- **Terminal state.** The run is recorded as `interrupted` with `error_code` `wechat_collect_cancelled`; the job result is `status: "cancelled"`, `watermark_advanced: false`. The collector exits with code 130 (`EXIT_CANCELLED`; the deadline uses 124, `EXIT_TIMEOUT`), both defined once in `collect_deadline.py`. The Inbox shows a cancelled run as "已取消", not as a failure.

## Consequences

- A cancel arriving at the instant the run enters `watermark` loses the race and returns `409`; the user sees the error and the collection finishes normally.
- Scheduled and CLI collections have no cancel entry; they still end only by finishing or the deadline.

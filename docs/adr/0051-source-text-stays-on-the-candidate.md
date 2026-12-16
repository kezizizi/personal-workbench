---
status: accepted
---

# 51. Source text stays on the Candidate; cards get detailed summaries, not chat lines

Amends [ADR 0042](0042-requests-from-others-are-kept-verbatim-on-the-card.md).

ADR 0042 put the archive rows behind a matter into the card: an `原文：` section in a new card's background and a calendar entry's notes, and a `> ` quote block under appended progress. In use (2026-12-16) the user found the cards cluttered by pasted chat, and asked that progress and similar fields no longer carry chat records — while keeping the same level of detail, e.g. "Zhang provided slides A.pptx and B.pptx; Li discussed the split (10 people from our branch, 3 from theirs, aiming for 10); Wang said the brochures arrived and the user will bring them along", never a vague "discussed the event".

## Decision

- **Landing.** `Store.confirm_candidate` no longer appends source text to progress, background or notes. What lands is the model's (or the user's edited) summary fields only. A `landing.source_text` sent by an older client is still validated but ignored.
- **Prompt.** The analysis prompt drops the "quote others' words verbatim in background/goal/progress" rule. Instead those fields are written in the model's own words, without pasted messages, timestamps or quote blocks, but with full concrete detail: who, what was asked or done, file names, numbers, head counts, the split of work, time and place, and decisions made. A request from someone else lists every requirement point, not "revise as asked". The prompt carries one example with invented names.
- **Source text is kept for checking.** The model still returns `source_text`; it is still resolved against the archive and stored on the Candidate. The Inbox shows it read-only ("仅供核对，不写入卡片") so the user can check a summary against the messages before confirming.
- **Scope.** Existing cards are not rewritten; new confirmations take effect.

## Consequences

- The Dispatch Brief no longer contains the other person's exact words; it relies on the detailed summary. If an assistant needs the exact wording it has to be added to the card by hand. This is the trade-off the user chose.
- Whether the model keeps the requested level of detail cannot be proven by tests (test mode makes no model calls); tests only prove the prompt wording and that nothing from source text lands.
- `background_with_source` and `progress_with_source` were removed from `evidence_lines.py`; `clip_source_text` stays.

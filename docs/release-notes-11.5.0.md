# dsh-workplan v11.5.0 (Cumulative 11.1.0 → 11.5.0)

> **Chinese Summary (61 characters)**: Automatically splits complex tasks into small parallel steps, saving effort and tokens by difficulty; resumes in place on rate limits without starting over; auto-verifies to prevent omissions and duplicates; even beginners can reliably get high-quality deliverables.
>
> **English Summary (77 chars)**: Splits big tasks in parallel, saves tokens, resumes limits, verifies outputs.

---

## Core Upgrade Highlights (Plain-English Version · v11.1.0 → v11.5.0)

- **11.5.0 — No lost work, no fake completion, no double-stacked assembly**:
  - On a `429` rate limit or brief network flap, `continueChild` **hot-resumes the same child session in place** to finish (and restores the real error code from the child session's `turn/end` via `readChildLastTurnError`). Reusing existing context saves tokens and lets the sub-agent end normally, completely eliminating `⊖` false-completion orphans;
  - Adds **automatic DAG terminal-lane detection**, an **HTML title/body overlap dedup guard**, and a 0-Token `detectDeliverableCorruption` corruption detector to prevent multiple page structures from being stacked;
  - Cross-lane support for **semantic refinement equivalence** (e.g. `"002555"` and `"002555 37 Interactive Entertainment"` do not falsely report a deadlock); real conflicts go through the merge repair channel and then final review;
  - **Strict monotonic auto-reconciliation contract**: after an intervention, only a deliverable that is truly rewritten and passes the health check and all acceptance checks may close the plan.
- **11.4.0 — Data-flow anti-race and fresh-start isolation**:
  - Automatically compiles read/write path dependencies to prevent final drafts from racing ahead; supports a "start from scratch" physically isolated sandbox and `tools.guard` to prevent peeking at old files; a full-chain fresh-artifact fingerprint ledger + stratified whole-document sampled conservation final review ensures long reports do not omit mid- and late-section details.
- **11.3.0 — File-grounded review, 0-Token cross-format binding, and DSH 0.3.0-rc.1 closed loop**:
  - Reads actual HTML/JSON/CSV/Markdown content from disk before review; `.csv`/`.tsv`/`.md` are auto-transcoded and merged into `.json` at zero tokens; monotonic incremental watermark accounting aligns with the real child-session ledger.
- **11.2.0 — Active submission verification, tool-surface slimming, and accurate difficulty-based tier selection**:
  - Subtasks actively call `dsh_workplan_report` for on-the-spot verification and hot-context completion; irrelevant tools are trimmed by a minimal whitelist based on the task profile; each subtask's reasoning tier is selected independently by its actual difficulty, with AIMD backoff replacing blind escalation.
- **11.1.0 — Understand first, then adaptively decompose**:
  - Abandons rigid segmentation; first fully understands the requirements, then splits them by real structure into `1–16` adaptive work packages and parallel lanes, completing planning in one pass with direct on-disk machine review by the plugin.

## What's Improved (v11.1.0 → v11.5.0)

- **429 Hot-Resume & No False Done (11.5.0)**: Resumes interrupted child sessions in place via `continueChild` (recovering `turn/end` diagnostics via `readChildLastTurnError`), preserving KV cache and preventing orphan error completions from being marked done.
- **DAG Terminal-Sink Assembly & Corruption Guard (11.5.0)**: Skips consumed intermediate lanes, deduplicates overlapping HTML headings/sections, and validates outputs with `detectDeliverableCorruption`.
- **Subsumption Fact Check & Strict Reconciliation (11.5.0)**: Recognizes refinement equivalence (with token-boundary safety), routes real conflicts to repair + judge, and rejects host auto-reconciliation without verified post-failure rewrites.
- **Dataflow Compiler, Fresh-Start Sandbox & ArtifactManifest (11.4.0)**: Auto-wires RAW dependencies, isolates fresh-start runs via DSH `tools.guard`, and tracks structured manifests into stratified final review.
- **0-Token Cross-Format Assembly & DSH Lifecycle Sync (11.3.0 / 11.2.0 / 11.1.0)**: Adaptive 1–16 package planning, per-subtask reasoning effort selection, active `dsh_workplan_report` verification, dynamic tool slimming, and monotonic incremental token accounting.

## Verification

- `npm run check`: 27 files layer-checked (0 cycles/violations), `tsc --noEmit` 0 errors.
- `npm test`: **95 / 95** automated tests passing (including `I1`–`I8`).

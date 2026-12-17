# Changelog

## 11.5.0 — 2026-12-13

### General hardening rewrite of six underlying mechanisms (eliminates false completion, crash pass-through, and double-assembly corruption)

1. **Full-chain 429 / network-flap "in-place hot-resume wrap-up" (`scheduler.ts`)**:
   - When a regular leaf node (`runLeaf`) or the merge repair channel (`runMergeRepairPass`) hits `429` or a transient interruption and the child session is still resumable, it backs off with AIMD and then directly **wakes the same child session** via `continueChild` (DSH `subagents.sendMessage`) to reuse KV Cache, complete self-check, and submit. This saves tokens and moves the official DSH status from `⊖` to a green check `✓`.
   - Fully closes the loophole where `runMergeRepairPass` ignored a crashed subagent and judged `done` from disk alone: a `fatal`, an unrecovered exception, or any non-`completed` finish is always treated as a failure.
2. **DAG terminal-lane assembly + HTML section-overlap dedup guard + corruption self-check (`assemble.ts` / `scheduler.ts`)**:
   - Automatically detects intermediate slices already consumed by downstream lanes (`dependsOn` / `inputs`) within a package, so merge **assembles only terminal lanes**; meanwhile, HTML fragment injection performs `<h1>–<h3>` heading and body overlap detection (skip at `>= 60%`), completely eliminating duplicated content.
   - Adds a 0-Token `detectDeliverableCorruption` that directly intercepts multiple `<html>` wrappers, multiple duplicate main-heading HTML blocks, and broken JSON.
3. **Cross-lane semantic fact refinement containment + repairable conflicts (`merge.ts` / `scheduler.ts`)**:
   - Supports cross-lane token prefix/substring refinement equivalence (e.g., `"002555"` $\subset$ `"002555 37 Interactive Entertainment"`, `"2026-12-11"` $\subset$ `"2026-12-11 close"`), avoiding false `M4` deadlocks; genuine numeric/date/entity conflicts are routed to the merge repair channel for arbitration and unification before final review.
4. **Strict monotonic auto-reconciliation contract (`service.ts` / `types.ts`)**:
   - Distinguishes real file writes/edits in the main chat from `present`-only display: a plan that was once `blocked` / `verify=false` may only be auto-closed when, after the failure, the main chat **actually overwrites and produces a healthy, undamaged file**; node `verify.passed` and `report.status` are refreshed in sync, completely eliminating split-brain state.
5. **Lane rename keeps acceptance paths in sync (`plan.ts`)**:
   - For lanes renamed by `materializeLanes` via automatic naming or `dedupeLaneDeliverable`, the matching `acceptance[].check.path` is switched to the real new path as well.
6. **Unified version bump to `11.5.0`** (the existing browser dashboard UI is left untouched).

## 11.4.0 — 2026-12-13

### Five general innovation rewrites (eliminates final-output omissions, out-of-order fan-in, and stale-file contamination)

1. **Automatic dataflow topology compiler (`plan.ts` / `planner.ts`)**:
   - Automatically parses read/write (RAW) path dependencies between work packages and lanes, fills in `dependsOn` and `dependsOnLanes`, and wires isolated upstream results to the final aggregation node; eliminates final-node preemption caused by the LLM omitting `dependsOn`.
   - Automatically rolls up parallel lanes' `covers` to the parent work package, removing meaningless empty plain-text checks piled onto the final package.
2. **Physically isolated sandbox + DSH native `tools.guard` monotonic anti-peeking gate (`plan.ts` / `service.ts` / `host.ts` / `verify.ts`)**:
   - When the user asks to "start completely from scratch / do not reference old historical files", `freshStart` isolation mode is enabled automatically: intermediate artifacts are atomically moved into `.workplan-runs/<planId>/`, while final external deliverables stay at their originally expected paths along with input files the user explicitly named.
   - A monotonic gate registered via DSH `0.3.0-rc.1` `ctx.tools.guard` intercepts subagents' attempts to peek at, traverse, or shell-scan old historical files; the verifier also checks the fresh modification time (`mtimeMs`) of target deliverables.
3. **Full-chain fresh-artifact fingerprint ledger (`manifest.ts` / `types.ts` / `scheduler.ts` / `service.ts`)**:
   - When a node finishes, a structured `ArtifactManifest` is extracted from disk artifacts at 0 Token (covering HTML sections and metrics, JSON top-level keys/counts/dates, CSV data rows, Markdown sections, code export symbols and import dependencies, etc., 100% domain-agnostic).
   - The fresh upstream artifact list for the current round is precisely injected into downstream subtask briefs and the final judge, avoiding blind searches, misreads, or omissions.
4. **Layered whole-document sampling + cross-artifact information-conservation final review + in-place hot repair (`manifest.ts` / `judge.ts` / `scheduler.ts`)**:
   - Replaces the blind "read only first/last 1,650 characters" truncation: layered extraction across the whole structure via normalized-template dedup and information-entropy weighting (6,000-character budget) ensures the middle/late parts of long documents, code modules, and the newest date events are all visible.
   - The final delivery aggregation node must pass a cross-artifact information-conservation judge that checks for omissions and numeric/contract consistency, with at most 2 rounds of in-place hot repair reusing KV Cache.
5. **Acceptance anti-false-rejection and 0-Token smart merge refinement (`verify.ts` / `assemble.ts` / `scheduler.ts`)**:
   - Automatically corrects subagent-reported byte-count deviations using actual disk bytes, removing false rejections; `writeAssembled` deterministically fills in metadata when `sources` / `as_of` are required; fixes the leftover failure prefix in `runMergeRepairPass` success notices.

## 11.3.0 — 2026-12-13

### Seven innovation refactors (eliminates real execution defects and zombie states)

1. **DSH `0.3.0-rc.1` native lifecycle closed-loop reconciliation (`service.ts` / `host.ts` / `host-types.ts`)**:
   - Subscribes to `tools/result` (recognizing the main agent's `present` and file-write deliveries), `agent/turn-stopping` (auto-reconciling completion against disk artifacts and acceptance checks at turn end), and `agent/disposed` (immediately releasing background execution state when a session exits).
   - On load and list queries, ghost `running` states with no active executor are corrected automatically; API responses include `sessionOnline` / `runningLive` / `reconciledByHost` in real time.
   - Adds `archive` and `cleanup_stale` actions, so offline plans can also be archived and cleaned up at any time.
2. **Evidence-based judge with its eyes open (`judge.ts`)**:
   - Before judging, safely reads `deliverable` and `artifacts` files and extracts high-density structured skeletons and head/tail excerpts for HTML / JSON / CSV / Markdown (total capped at 4,500 characters), eliminating "misjudgment because the finished content cannot be seen" and the resulting chain of wasted rework.
3. **General cross-format 0-Token assembler & true clearing of merge-repair gaps (`assemble.ts` / `scheduler.ts`)**:
   - When the target is `.json` but a lane produces `.csv`/`.tsv`/`.md`, a built-in RFC-4180-grade table parser and structured transcoder deterministically generates valid `.json` at zero Token cost.
   - Fixes the fatal deadlock where `runMergeRepairPass` did not include `assembled.gaps` in the clearable list, and adds a direct `.json` final-output syntax check.
4. **Monotonic incremental watermark metering + dual-track elastic budget + permanent 0-Token merge exemption (`executor.ts` / `ledger.ts` / `plan.ts` / `scheduler.ts`)**:
   - Hot continuation of a child session via `continueChild` uses `billedWatermarkByChild` to charge strictly only the new delta, completely eliminating double-counted tokens.
   - `cacheReadTokens` billing weight is adjusted to `0.02x`; plan budgets scale adaptively with the real executable node count; `merge` nodes are estimated at `0` and are never stopped by budget or `maxRequests` during scheduling.
5. **Synchronous pre-flight safety checks + replan memory inheritance + anti-wander workspace compass (`service.ts` / `evidence.ts`)**:
   - `control(action="budget")` validates the safety floor and supports `autoResume`; `control(action="resume")` synchronously pre-checks budget and returns an accurate suggested amount; `control(action="replan")` fully inherits confirmed specifications, never showing a second pop-up asking again.
   - Shared context and subtask briefs are injected with lightweight directory reconnaissance and anti-wander discipline, suppressing pointless loops by lightweight/free models.
6. **Unified real progress across the whole chain (`plan.ts` / `store.ts` / `service.ts` / `scheduler.ts` / `client.ts`)**:
   - Adds `actionableNodes` and `planProgress` with unified semantics (small tasks + merge nodes), eliminating "3/3 (100%) yet displayed as paused".
7. **Precision enhancements to the web dashboard (`client.ts`)**:
   - Preserves the original warm cute style and the understated dual themes; adds collapsed offline groups for "In Progress" and "Stalled / Historically Incomplete", a one-click "Clean Up" per group, a primary "Archive" button on offline cards, reconciliation completion notices, and a one-click "Raise Budget and Continue" action.

## 11.2.0 — 2026-12-13

### Six core innovation rewrites

1. **Subordinates proactively report in + on-the-spot in-place hot rework (`dsh_workplan_report`)**:
   - After finishing a subtask, the subordinate proactively calls `dsh_workplan_report(action="done", ...)` to formally report to the plugin.
   - The plugin runs machine verification on the spot inside the tool; if a gap is found, the work is sent back in place, using the hot context (KV Cache hits) to fill it in and resubmit, avoiding cold-start reruns and saving substantial tokens.
   - Retains the `dsh_workplan_subtask` compatibility alias (automatically hidden from subagents on hosts that support tool trimming).
2. **Dynamic tool-surface slimming (`restrictChildTools`)**:
   - Via DSH native `tools.restrict` at `agent/created` and before execution, strips the 5 main plan tools plus 30+ unrelated tools such as `send_message` / `wait_agent` / `subagent` / `workflow` / `goal` / `schedule`.
   - Read-only nodes additionally have `write` / `edit` / `apply_patch` stripped, cutting tool-definition tokens by about 70% per step.
3. **Zero-idle synchronous waiting + one-shot delivery of the full artifacts bill (`dsh_workplan_run`)**:
   - When the main agent calls `dsh_workplan_run(mode="wait")` and a question card appears first, then after it is answered, all nodes run to completion within the same tool call before a structured full artifacts bill (`deliverables` + real usage) is returned in one shot.
   - Concurrent `wait` requests reuse the in-flight execution Promise, completely eliminating main-agent busy-wait loops and end-of-run rate-limit truncation.
4. **Adaptive refined decomposition and parallel-lane self-healing (`planner.ts` / `plan.ts`)**:
   - Static `PLANNER_PROMPT` is placed at the top to hit KV Cache.
   - When a lane lacks `deliverable` or `acceptance`, these are derived and filled in automatically instead of silently dropping parallel lanes; fixes the bug that discarded everything when there were more than 8 lanes; automatically removes ghost steps when no lanes exist.
5. **Semantic-precision effort grading + AIMD congestion controller (`effort.ts` / `scheduler.ts`)**:
   - Retires the keyword regex that easily misfired on "trading day / stock analysis", raising the risk floor only for genuinely irreversible destruction/core changes.
   - Completely separates `429` rate limiting/network failures from content-quality gaps: on rate limiting, concurrency is reduced multiplicatively with exponential backoff, never wrongly charging quality rework counts or wrongly raising the reasoning effort tier.
6. **Full-chain real token ledger and strict TypeScript architecture (`executor.ts` / `ledger.ts` / `store.ts`)**:
   - Extracts real four-bucket tokens and step counts directly from the DSH child session event stream; `cacheReadTokens` is counted toward the billing budget at `0.1x`.
   - Dual-compatible with DSH `0.2.3-alpha.4` flat `startActivation` and the newer nested arguments; no `as never` forced type escapes; atomic writes with monotonic sequence numbers to prevent concurrency races.

### Compatibility

- `SCHEMA_VERSION` remains `11`; `/dsh-workplan/v11/plans`, `/control`, `/artifact` routes, and the frontend dashboard remain fully compatible.

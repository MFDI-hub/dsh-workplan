# dsh-workplan 11.5.0

> Understand first, then decompose; recover from 429 rate limits by hot-resuming in place to finish; terminal-lane anti-duplicate assembly; strict verification reconciliation; fresh-start isolation; ultra token-efficient.

`dsh-workplan` is a general adaptive execution plugin for DeepSeek Harness that handles complex tasks. Whether it is software development, deep research, data analysis, or document generation, it intelligently decomposes the task by its real structure into "deep understanding → requirements checklist → data-flow topology → fresh-start isolated sandbox → active submission and 429 in-place hot resume → terminal-lane dedup merge → cross-artifact information-conservation final review → strict verification reconciliation", with the LLM independently choosing the most suitable reasoning tier for each subtask.

## Six Core Hardening Improvements in 11.5.0 (generally applicable to any complex task)

1. **429 / network-flap full-chain in-place hot-resume finish**: Both ordinary nodes and the merge/repair channel preferentially wake the same child session through `continueChild` to reuse its KV Cache and finish normally. A crash is never skipped with an immediate completion verdict, eliminating the `⊖` false-completion ghosts in the DSH list.
2. **DAG terminal-lane filtering + HTML overlap dedup guard**: Within the same package, intermediate lanes already absorbed downstream are not stacked again, and multiple `<html>` shells, duplicate main-title corruption, and bad JSON are automatically intercepted by zero-cost self-checks.
3. **Semantic refinement fact equivalence + repairable conflicts**: For example, `"002555"` and `"002555 37 Interactive Entertainment"` are automatically recognized as consistent refinements; real contradictions go through the merge repair channel before final review.
4. **Strict monotonic auto-reconciliation contract**: A previously stuck plan is auto-reconciled (`verify/report`) and closed only after a failure in the main conversation is genuinely fixed by a rewrite and the structure is healthy. It is never whitewashed by merely `present`-ing a broken file.
5. **Renaming a duplicate lane also updates its acceptance paths**: Prevents double-write rework when a dedup/rename leaves acceptance checks staring at the old path.
6. **All 11.4.0 general capabilities fully retained**: RAW auto-wiring anti-race, the `.workplan-runs/<planId>/` physical sandbox + `tools.guard`, the 0-Token upstream artifact ledger, stratified whole-document sampled final review, and the warm dashboard all remain unchanged.

1. **DSH native lifecycle closed-loop reconciliation**: Listens to `tools/result` (`present`/file writes), `agent/turn-stopping`, and `agent/disposed`; once the main conversation delivers its artifacts, it automatically reconciles against on-disk evidence and closes the plan. Old plans left behind by offline sessions or process restarts have their state auto-corrected and are folded/archived, with one-click cleanup of stale plans.
2. **"File-Grounded Judge"**: Before review, it safely reads the finished deliverables directly from disk (HTML / JSON / CSV / Markdown) and feeds the judge a high-density outline plus head/tail excerpts by file type, fully curing "blindfolded fail" verdicts.
3. **"Universal cross-format 0-Token binder" + true gap clearing**: Built-in RFC-4180 CSV/TSV and Markdown parsers losslessly transcode and merge tables/text from different lanes into valid JSON; after a repair is written to disk, the old binder gaps are completely cleared.
4. **"Monotonic incremental watermark accounting" + "dual-track elastic budget"**: Hot resumes count only newly added increments, fully eliminating duplicate billing; the `cacheRead` weight drops to `0.02x`, the total budget scales dynamically with node count, and 0-Token local merges are never stopped by the budget.
5. **Pre-flight synchronous safety check + replan memory inheritance + anti-wandering workspace compass**: Budget validation floors were adjusted, feasibility is checked synchronously before `resume`, `replan` inherits already-confirmed decisions without asking twice, and subtasks carry directory-reconnaissance notes so they avoid scanning irrelevant files.
6. **Unified real progress across the entire chain (including merge stages)**: The index, details, notice bar, and web dashboard all include "small tasks + merge steps" in progress.
7. **Precise web dashboard interaction upgrade**: Keeps the warm, cute style and dual themes, and adds one-click flows for "online/offline collapsible grouping, one-click stale-plan cleanup, archive sweep, and raise budget and continue".

## Installation and usage

```bash
dsh plugin add dsh-workplan
```

## Tool reference

| Tool | Purpose |
| --- | --- |
| `dsh_workplan_plan` | Understand the task, extract requirements, adaptively split packages and parallel lanes, and set a tier per task |
| `dsh_workplan_run` | Execute and wait synchronously for all work to finish, returning the complete artifact ledger |
| `dsh_workplan_status` | Read-only view of progress, next steps, and recent decisions |
| `dsh_workplan_control` | run / hold / resume / cancel / budget / replan / decide / archive |
| `dsh_workplan_report` | Subtask active submission and in-place hot repair (includes the `dsh_workplan_subtask` compatible alias) |
| `dsh_workplan_learn` | View historical gaps and retrospectives |

## Development and verification

```bash
npm install
npm run check      # layered checks + strict TypeScript check
npm run build      # TypeScript → lib/, UI → client.js
npm test           # build + full automated test suite
```

MIT License.

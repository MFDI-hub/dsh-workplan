# dsh-workplan v3.4.2 — Full-process high-quality delivery and ultimate Token-saving version

## Introduction to plugin (original introduction + latest capability summary)

Equip **DeepSeek Harness (DSH)** with the ability to "arrange task decompositionplan first → really send departmentsubagent to do it → watch the progress in real time on the left column" (including self-learning closed loop, five-step acceptance and ISO/IEC 15408:2026 Structural open security self-assessment, zero third party runtimedependency). **The latest version of the core upgrade**: Sharing prefixes across subtask makes the hit rate of KV cache reach 90%+, default single session runs directly skipping redundant rounds and 71% useless tool instructions, re-control the budget according to the real spending power, system-level anchor compression without amnesia, 1-step elegant handover grace window + Automatic results salvage (99% completion will never be in vain), and instant wake-up main agent when subtasks are completed, say goodbye to waiting.

This version focuses on two core goals: **Extremely high task delivery quality** and **Extremely low real Token overhead**, and has made comprehensive bottom-level transformations for real machine running tests (full diagnostics logs such as `T7` / `T7R` / `T7D`) and DeepSeek Harness `0.2.3-alpha.2` operating mechanism.

## 1. Ultimate Token-saving full-link transformation (default `costProfile: 'balanced'`)

- **Three levels of cost mode (`DSH_WORKPLAN_COST_PROFILE`: `balanced` | `ultra-lean` | `full`)**: default `balanced` completely eliminates invalid overhead without reducing the depth of difficult task reasoning and strict acceptance threshold; `ultra-lean` provides a more compact step count and budget upper limit; `full` retains the complete three-layer process of the old version.
- **Cross session KV Prefix Cache shared anchor**: `buildChildSystemAnchor` + `registerPlanSystemAnchor` ensures that the parallel subtask within the same plan is strictly consistent from the Node-0 system prompt to the Static-First user first package, and the measured cross-session prefix hit rate is increased to 90%+.
- **`leader-direct` Single session pass-through and tool surface load reduction**: default skips the redundant Leader Phase-0 secondary construction session and 0-round start preview step, and starts from Step 1 Hide `dsh_workplan_delegate` / `dsh_workplan_instruct` (tool text volume is reduced by 71%).
- **Static chat without heartbeat refresh**: Silent 45 seconds chat heartbeat message prevents the main session from triggering context compression prematurely (the sidebar progress panel is still updated in real time).
- **Accurate budget control of billing weight**: Accurately calculate the real bill consumption (`computeWeightedTokens`) according to `input×1 + cacheRead×0.1 + cacheWrite×1.25 + output×5`, dynamically scale the budget according to the subtask quantity, and relax the original cumulative token upper limit (`balanced`: 6 million, `ultra-lean`: 200 million), it not only accurately stops the high-output infinite loop, but also never accidentally kills 90%+ high-quality targets with high hits.
- **Pure concept Q&A and fast track for clear and small changes**: Read-only Q&A 0 Sub-session direct answer, simple and clear task straight for the fast track.

## 2. High-quality delivery and prevention of abandonment/prevention of stupidity and other fundamental repairs

- **Post-Abort Salvage**: If child session or expert has written out the compliant `WORKPLAN_EVIDENCE` evidence block but subsequent steps are aborted by budget/scheduling, `executeSubtask` / `settleContinuation` / `delegateTool` Will automatically salvage from the session record and settle directly (fixes `T7R` `d3d69363`).
- **1-step grace window for graceful submission of budget + full tool lock**: Give 1-step graceful submission window before triggering the budget upper limit (`budgetGraceToolGuardReason` locks all tool calls in the grace step, if the model mis-adjusts tool, it will intercept 0ms and then give 1-step plain text output) to avoid `T7D` waiting in `BUILD OK` will be cut off immediately after 99% completion.
- **Zqx2qzx report top-level fields are automatically reset**: `adjudicateExpertReport` automatically returns the top-level `execution` / `verification` to `phases`, eliminating false rejections caused by legal structures but lack of outer packages (`T7D` expert `866b2c37`).
- **Accurate notification of live person in charge and emptying of Phase-0 in-transit expert**: Dynamically read the current person in charge `childId` in `record.plan.subtasks`, completely eliminating the "sending completion notification to the old session that has ended Phase-0, causing the new person in charge to wait" and the Phase-0→Phase-1 handover race.
- **Replan (Replan) pre-registration and `directMode` persistent replay**: `replanPlan` reuses `applyBalancedDirectPreRegistration` and flushes `flushPendingWorkplanUpdates` immediately after completion, and restores `directMode` synchronously when restarting, which fundamentally solves the problem of replan task being stuck by `FIRST_STEP_MUST_BE_TIME_NOTICE` and panel status delay.
- **The background completes active wake-up and prevention of `wait_agent` waiting**: Added `workplan-wake` inbox wake-up mechanism (incorporated into `PLAN_CONTINUATION_KINDS`) and `waitAgentGuardReason` guard, intercepting main agent and blinding dispatch in the background `wait_agent` 15 Wait for minutes, subtask will automatically advance as soon as it is completed.
- **DSH 0.2.3-alpha.2 compatibility and interface purification**: `runPlanner` multi-round repair carries the complete `model` source to prevent `replayState` from crashing; isolate `abortBudget` and `abortDispatch` to fix the unexpected disappearance of the left task progress card; clean up OK sexual errors and UI Stack noise; strengthen anti-redundant test scripts and anti-large-scale `ls -R reports` discipline.

## install and upgrade

```bash
dsh plugin --profile web add dsh-workplan@3.4.2
```

- tag: `v3.4.2`
- date: `2026-11-28`
- npm: https://www.npmjs.com/package/dsh-workplan/v/3.4.2

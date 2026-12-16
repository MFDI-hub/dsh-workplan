# dsh-workplan collaboration mechanism review (T2)

- review object: `plugins/dsh-workplan` @ 1.6.0 (workspace contains uncommitted changes, see T1 inventory)
- Range of review: task decomposition → dispatch → departmentsubagent execution → result return → full link of main agent integration
- review method: static reading source code (`src/host.ts` / `src/runtime.ts` / `src/plan.ts`) + documentation comparison + test coverage check
- evidence level: **[Code]**= Implementation read directly; **[documentation]**= documentation/Commitment in comments; **[Inference]**= Risk derived from code structure, no verification is run
- Conclusion caliber: This report only describes "what the current implementation is and where it was discontinued" and does not evaluate the value of the product; behaviors that have not been run will be marked as "unverified"

---

## 1. Description of the current status of the collaboration mechanism (data flow)

### 1.1 full link (including code placement)

```
User messages
  │ agent/pre-step (step===1, root session only)
  ▼
[L0 trigger filtering] runtime.ts:1736 maybePlan
  │ isSocialMessage / isVagueContinuation / isStatusQuestion Directly release without building plan (plan.ts:182/228/274)
  │ existing.dispatchPromise || phase==='executing' → No repeated planning
  ▼
[L1 Planning] runtime.ts:205 runPlanner → ctx.llm.stream (PLANNER_TIMEOUT_MS=120s)
  │ plan.ts:675 buildPlannerPrompt (12 department, ≤6 phase, ≤15 subtask)
  │  plan.ts:649 extractJson → plan.ts:607 validatePlan → plan.ts:523 checkPlanGraph
  ▼
[L2 plan landing] plan.ts:804 buildPlanMessage → runtime.ts:1863 enterDecision
  │ With user/message (kind=workplan) injection, the user and main agent are visible at the same time
  │ plan mode: additional injection notice, prohibiting dispatch (host.ts:273-283 tools.guard)
  ▼
[L3 dispatch entrance] host.ts:189 dsh_workplan_dispatch → runtime.ts:1453 dispatchTool
  │ Guards: root session, planId matching, plan mode rejection, dispatchPromise deduplication, canResumePlan
  │ Reconstruction: When memory has no record, runtime.ts:1030 reconstructFromSession plays back from the session log
  ▼
[L4 Scheduling] runtime.ts:672 dispatchPlan
  │ readySubtasks(plan, statuses) (plan.ts:1503, only dependsOn whether done)
  │  runWithConcurrency(ready, MAX_CONCURRENT=5)（runtime.ts:739；plan.ts:15）
  │ Failed cascade markDependentsBlocked (plan.ts:1514)
  ▼
[L5 subtask execution] runtime.ts:573 runSubtask → runtime.ts:375 executeSubtask
  │ ctx.subagents.startActivation({ provider:'spawn', parent:main agent, maxDepth:1, delivery:'caller' })
  │ buildChildPrompt (plan.ts:1638): global task/deliverable/main contradiction/phase/subtask/dependency results/execution constraints
  │ Watchdog: idle 300s / hard 900s (runtime.ts:65-67); stalled retry 1 time
  ▼
[L6 dependency return] Only return dependsOn {id, title, status, summary} (runtime.ts:404-415), summary ≤3000 words
  ▼
[L7 drop status] writeSubtaskStatus → record.statuses (runtime.ts:363)
  │ subagent outputs the first line `BLOCKED:` → blocked (runtime.ts:485); otherwise it is done
  ▼
[L8 Summary Postback] runtime.ts:655 buildRoundResult → plan.ts:863 buildResultMessage
  │ append user/message (kind=workplan-result) + dispatch tool return value (including statuses/stats)
  ▼
[L9 main agent integration] host.ts:38-47 System prompt: Check the facts/evidence/acceptance, if not qualified, use dsh_workplan_update to change the judgment
  │ runtime.ts:1323 updateStatus (can be used by main agent to complete or downgrade)
  ▼
[L10 externally visible] GET /dsh-workplan/plans（runtime.ts:1625 route)
     client.ts:1344 fetch + client.ts:1376 setInterval 4000ms polling
```

### 1.2 Design intent (confirmable parts from the code and prompts)

| intention | implementation position | Whether it really takes effect |
|---|---|---|
| main agent only does "checking and integration", and the specific work is delegated to department | host.ts:38-47 | Take effect (soft constraints, rely on prompts) |
| subagent shall not be changed to dispatch/Cancel/plan | `isRootSession` check for runtime.ts:1326/1456/1376 | Take effect (hard constraints) |
| subagent shall not serve restart/install dependency/derive Agent | plan.ts:1685 only writes prompt | **Verbal Restraint Only** |
| dependency driver, parallelizable | plan.ts:1503 readySubtasks+runtime.ts:739 Concurrency 5 | Take effect |
| phase Thresholds and Checkpoints | plan.ts:689-690, 746 only prompts and UI (client.ts:1456) | **Not effective** (The scheduler ignores the phase boundary, plan.ts:1499-1501 annotation recognizes "stage is only a grouping label") |
| You can continue running if you are blocked, but you will not have to run again if you have completed the run. | plan.ts:1589 canResumePlan、1560 resetBlockedStatuses | Effective (limit 4 times, can be configuration 0-5) |
| The status does not flip after refreshing | runtime.ts:911 serialisePlan ＋ 1030 reconstructFromSession | Most of them take effect, except C10 |
| department is the "organizational unit" | plan.ts:28-43 DEPARTMENTS (12) | **Just a copywriting label**: No participation in scheduling, no person in charge, no intra-department queue |

### 1.3 The true form of collaboration links

- **Star instead of mesh**: main agent is the only hub; there are no direct channels between departmentsubagent (no messages, no shared blackboards, no questions to each other).
- **One-way transmission**: upstream → downstream only transmits the `status + summary` text; downstream cannot ask upstream, nor can it tell "what is missing from your product".
- **Synchronous blocking**: Once `dsh_workplan_dispatch` covers the entire round of execution, main agent cannot see any intermediate results before returning (only panel can see the heartbeat).
- **Replay is the truth**: Result messages are the only persistent source of truth (plan.ts:993 applyResultStatuses), memory `state.records` is just cache (runtime.ts:1263, single slot per session).

---

## 2. Collaboration and risk point list

> No. C1–C17. Each item is given: phenomenon / code or documentation source / impact / review method.
> "Review methods" are read-only commands that anyone can execute under `plugins/dsh-workplan`.

### During C1 dispatch, main agent is a black box waiting [code]

- Phenomenon: `dispatchTool` synchronizes `await record.dispatchPromise` and does not return until Allsubtask ends or the total budget (default 20 minutes) is exhausted; subtask progress only writes `record.heartbeatAt` (runtime.ts:455) without generating any intermediate conversation messages. The tool timeout is set to "total budget + 20s" (host.ts:225), which means host also allows it to block for 20 minutes.
- Source: runtime.ts:672-800 (while loop), 1566-1617 (await + append); host.ts:225.
- Impact: Users ask "what are they doing" midway, and there is no answer; a slow call will cause the entire round to be "silent" for more than ten minutes, which directly conflicts with the demand for "close contact with each party".
- Review: `grep -n "await record.dispatchPromise\|timeoutMs:" src/runtime.ts src/host.ts`

### There is no lateral communication between C2 department [code]

- Phenomenon: The dependency segment of `buildChildPrompt` is only the `{id,title,status,summary}` of `dependsOn`, and the summary has been `truncate(output, 3000)` when written; the existence, target, and product of the parallel sibling tasks are completely invisible.
- Source: runtime.ts:404-415; plan.ts:1638-1693; runtime.ts:490-500.
- Impact: When the cross-department product format does not match, you can only wait for downstream to fail and then main agent takes over; there is no "pairing/countersigning/mutual evaluation" support.
- Review: `grep -n "dependencyResults" src/runtime.ts src/plan.ts`

### C3 conversation background is frozen at the planned time and double truncated [code]

- Phenomenon: `conversationContext` is calculated by `recentConversation(session, 7000)` in step 1 and stored in record (used by runtime.ts:1568), and then `truncate(..., 5000)` (plan.ts:1654) in subagent prompt. Any information added by the user later will not enter the subtask of the already built plan; `reconstructFromSession` does not return this field (runtime.ts:1030-1200), and the background of restart/subagent after the continuation is empty.
- Source: runtime.ts:124-146, 1568; plan.ts:1654; runtime.ts:1030.
- Impact: department got the "old intention", and it becomes easier to deviate in the later stages; the deviation is the largest in the continuation scenario.
- Review: `grep -n "conversationContext" src/runtime.ts src/plan.ts`

### C4 returns no structure, and the completion judgment is too wide (risk of false completion) [code + inference]

- Phenomenon: The only machine-readable failure signal is whether the first line of the subagent's output matches `/^\s*BLOCKED\s*[::]/i` (runtime.ts:485); any other non-empty text is recorded as `done`. The summary retains only 3000 characters of free text and has no structured fields for "evidence/command output/file path/acceptance item checked one by one". The `acceptance` array is not checked item by item, and review depends entirely on the main agent acting on its own (host.ts:43-46 is a soft prompt).
- Source: runtime.ts:485-520; plan.ts:1638-1693 (execution requirement section); plan.ts:416-448 (acceptance only verifies that it is not empty).
- Impact: Writing "Hindered:..." instead of `BLOCKED:` will be marked as completed; main agent lacks a machine-readable check handle when subagent claims completion without evidence.
- Review: `grep -n "BLOCKED" src/runtime.ts src/plan.ts`; `grep -rn "acceptance" src/runtime.ts`

### C5 dependency only looks at "status=done" and does not look at "product available" [code]

- Phenomenon: `readySubtasks` only determines `dependsOn.every(status==='done')`; does not check whether outputs really exist. `markDependentsBlocked` just writes "upstreamsubtask blocked: T1, T2" and does not carry the missing product/failure reason.
- Source: plan.ts:1503-1512, 1514-1540.
- Impact: When upstream "finishes but does not hand over usable items", downstream starts running as usual, and the error is postponed to a more expensive link; downstream cannot be remedied in a targeted manner.
- Review: `sed -n '1503,1540p' src/plan.ts`

### C6 phase checkpoint is just for display, the scheduler ignores phase boundary [code + documentation]

- Phenomenon: The planner is required to write `checkpoint` and set the phase threshold for each phase (plan.ts:689-690, 746), but `readySubtasks` is ready for the whole image after flattening, and can be directly parallelized across phase; checkpoint is only rendered in UI (client.ts:1456).
- Source: plan.ts:1499-1501 (note: "A stage is only a grouping label"), 1503; client.ts:1456.
- Impact: The collaboration commitment of "entering the next phase after phase is accepted" is not established; later phase may start construction before the upstream checkpoint expires.
- Review: `grep -n "checkpoint" src/*.ts`

### C7 main agent double-writes the same state table with the scheduler (no lock) [code]

- Phenomenon: `dsh_workplan_update` directly changes `record.statuses` (runtime.ts:1323-1370) without checking** `record.dispatchPromise`; and `dispatchTool` has `alreadyRunning` protection for duplicate dispatch. There is no version number or "the subtask is executing" protection on both sides. The later writer will overwrite the earlier writer.
- Source: runtime.ts:1323-1370 (updateStatus) vs. runtime.ts:1500-1520 (dispatch lock).
- Impact: main agent is changed during distribution → overwritten when subtask ends; or the subtask completion result overwrites the manual correction of main agent. Boundaries of responsibility do not exist at the code level.
- Review: `sed -n '1323,1345p' src/runtime.ts`; `grep -rn "update.*dispatch\|also" tests/*.ts` (without this coverage)

### C8 tool description promises "repeated calls to idempotence", inconsistent implementation [code]

- Phenomenon: host.ts:189-195 describes "repeated calls are idempotent"; but concurrent and repeated calls to alreadyRunning branch return `{ok:true, alreadyRunning:true, phase, startedAt}`, **not including statuses/stats** (runtime.ts:1520).
- Source: host.ts:195; runtime.ts:1500-1520.
- Impact: The second call of the model cannot get any result details, and it may be misjudged as "successful but no results", and then repeat the answer or repeat dispatch.
- Review: `sed -n '1493,1520p' src/runtime.ts`

### C9 uses constants for the continuation quota copywriting, runtime can be configuration → the number will be wrong [code]

- Phenomenon: `buildResultMessage` uses `MAX_PLAN_RESUMES = 4` to calculate the "remaining quota" (plan.ts:900-901, 1548), but runtime uses `limits.maxResumes` (0–5, runtime.ts:1268-1280, 1543). When configuration `maxResumes≠4`, the quota number returned to main agent does not match the actual available quota.
- Source: plan.ts:900-901, 1548; runtime.ts:1268-1280, 1543.
- Impact: The judgment that directly determines "should retry take over directly after being blocked" is a collaborative decision-making information error.
- Review: `grep -n "MAX_PLAN_RESUMES" src/plan.ts src/runtime.ts`

### C10 was not dispatchplan by memorymarkerCancel, but the order was not placed → real-time/playback inconsistency [code]

- Phenomenon: In the new round of step 1, if the previous plan has never been dispatch, `maybePlan` directly sets memory `phase='cancelled'` and only writes `record.errors` (runtime.ts:1758-1765), **no append Cancel message**; then the new plan covers the single slot record. Replay only recognizes the `workplan-cancel` marker message (plan.ts:975-992), so the old plan returns to pending/stale after the refresh.
- Source: runtime.ts:1749-1765; plan.ts:950-992; runtime.ts:1030-1200.
- Impact: The conclusions before and after refreshing are different, which violates the "real-time and playback same source" invariant declared by plugin itself in 1.6.0 (runtime.ts:957 comment).
- Review: `sed -n '1749,1770p' src/runtime.ts`; `grep -n "parseCancelMessage" src/runtime.ts`

### There is no collaboration carrier between C11 and plan or session [code]

- Phenomenon: `state.records` has only one record per session (runtime.ts:1263); panel only lists root sessions and up to 20 records (MAX_LIVE_SESSIONS, runtime.ts:83, 1218-1240). After a complex plan is split into multiple rounds of plans, there are no plans, references or summary views between plans; `finished[]` can only be retrieved within the same session and requires an explicit planId.
- Source: runtime.ts:1030-1200 (finished snapshot), 1218-1240, 1262.
- Impact: The "persistent and close connection" required by users is not implemented on the "multiple plan/multiple rounds" scale; after restarting, the old plan can only be awakened one by one by planId.
- Review: `grep -n "MAX_LIVE_SESSIONS\|state.records" src/runtime.ts`

### C12 subagent Half of the ability boundary depends on prompt and half on code [code]

- Phenomenon: There are only three `isRootSession` rejections of hard constraints (update/cancel/dispatch, runtime.ts:1326, 1376, 1456); "Cannot serve restart, cannot install/upgrade, do not derive Agent" is only written in prompt(plan.ts:1685), `maxDepth:1` only limits the derivation depth (runtime.ts:421). There are no department-level guardrails for file writing and command execution; `tools.guard` only blocks dispatch in plan mode (host.ts:273-283).
- Source: plan.ts:1685; runtime.ts:421; host.ts:273-283.
- Impact: Override actions can be executed and will not be discovered by the scheduler; after an incident, the summary can only be read afterwards.
- Review: `grep -n "maxDepth\|tools.guard" src/runtime.ts src/host.ts`

### C13 If the planning exceeds the limit, it will be downgraded, and there is no "re-decomposition" [code]

- Phenomenon: `MAX_STAGES=6`, `MAX_SUBTASKS=15`, `MAX_PLAN_JSON_CHARS=60000` (plan.ts:13-16); verification fails or LLM times out/output is not JSON degraded (plan.ts:819-853; runtime.ts:1290-1330), only "Please explain to the user and ask if", and does not automatically reduce the scope or prioritize planning.
- Source: plan.ts:13-16, 523-605, 607-628, 819-853; runtime.ts:1290-1330.
- Impact: The more complex task is, the easier it is to hit the upper limit. However, at this time, the whole line is stopped and manual retry is required.
- Review: `sed -n '11,16p' src/plan.ts`; `sed -n '819,853p' src/plan.ts`

### C14 failed retry only covers "stagnation", and there is no failure experience feedback [code]

- Phenomenon: `executeSubtask` attempts at most 2 times, only `CHILD_STALLED` triggers retry (runtime.ts:516-523); timeout, non-completed, and empty output are directly blocked. Resume again and rerun with the same prompt (buildChildPrompt does not read the last error), and the maximum number of continuations is 4 times.
- Source: runtime.ts:390-535, 573-620; plan.ts:1589-1630.
- Impact: The same pit may be filled up 4 times repeatedly; the reason for failure is not fed back to the next attempt.
- Review: `grep -n "CHILD_STALLED\|attempt < 2" src/runtime.ts`

### C15 plan There is no verification between scale and time budget [code + documentation]

- Phenomenon: The planner is required to "complete a single subtask within 10 minutes" (plan.ts:704), the upper limit of the runtimedefault subtask is 15 minutes, the total budget is 20 minutes, and the concurrency is 5 (runtime.ts:65-79; plan.ts:15). The planner does not know the budget and does not verify whether "15 subtask × 10 minutes" can be completed in 20 minutes.
- Source: plan.ts:704, 15; runtime.ts:65-79.
- Impact: Legal but too large plan will inevitably hit the total budget → paused → multiple rounds of continuation are required, and the user's perception is "Why can't it be finished?"
- Review: `grep -n "TOTAL_TIMEOUT_MS\|CHILD_TIMEOUT_MS" src/runtime.ts`

### C16 documentation layer: documentation is designed without collaboration mechanism, the line number reference has drifted [documentation]

- Phenomenon: 20 copies of Markdown documentationAll under `docs/` revolve around visualization/counting/phase semantics, **none of which describes the collaborative design of "task→department→subtask→postback"**. And the line number reference has expired: `docs/status-grouping-ia.md:61` uses `src/runtime.ts:884` to refer to departments, the actual line 884 is `sessionTurnState`, and departments are aggregated at line 1007. There are a total of 265 `src/*.ts:NNN` formal references in these 20 documents, and they have not been verified one by one.
- Source: docs/status-grouping-ia.md:61; src/runtime.ts:884, 1023.
- Impact: Subsequent Agent/maintainers will read the wrong code according to documentation positioning, which is the source of the risk of "poor code readability leading to misjudgment" in task.
- Review: `sed -n '61p' docs/status-grouping-ia.md`; `sed -n '884p;1007p' src/runtime.ts`; `grep -rho "src/[a-z]*\.ts:[0-9]\+" docs/*.md | wc -l`

### C17 Human-machine-department three-party synchronization only relies on 4 seconds polling [code]

- Phenomenon: the panel calls `fetch /dsh-workplan/plans` (client.ts:1344, 1376) with no push; this panel is the user's only real-time view of department progress, yet the main Agent polls only every 4s and does not even read this interface (it does not return during dispatch).
- Source: client.ts:1344, 1376; runtime.ts:1625 route.
- Impact: The user can see the progress, but main agent cannot; the integration conclusion of main agent may be out of sync with the picture the user sees at the moment.
- Review: `grep -n "setInterval\|/dsh-workplan/plans" src/client.ts`

---

## 3. Risk classification (sorted by “whether it directly damages the closed loop of collaboration”)

| Level | breakpoint | Reason |
|---|---|---|
| high | C1、C4、C5、C7 | Directly causing "main agent lost contact/false completion/downstream empty running/double write coverage", the collaborative closed loop will be broken |
| high | C9、C8 | The decision-making information returned to main agent is wrong, which will lead to wrong actions (misjudgment of amount, misjudgment of power, etc.) |
| in | C2、C3、C6、C12、C14 | Impairs the quality of collaboration, but does not necessarily immediately manifest as failure |
| in | C10、C11、C13、C15 | State consistency and complex task carrying capacity issues |
| low | C16、C17 | Maintainability/experience issues, do not change execution results |

---

## 4. Guardrails that have been proven effective in the existing mechanism (to avoid accidental deletion during optimization)

1. subagent cannot update/cancel/dispatch (`isRootSession`, runtime.ts:1326 / 1376 / 1456) - hard constraints, code layer is established; but `grep -rn "NOT_ROOT" tests/` has no hit, that is, **no test coverage** these three rejected paths.
2. Each subtask has an independent deadline, and the timeout must be settled (`Promise.race`, runtime.ts:573-629). A slow subtask will not drag down the entire DAG.
3. Budget exhaustion is recorded as `paused` instead of `blocked`, and unfinished items are retained as `pending` for continued running (runtime.ts:790-850), including regressiontest (`tests/workplan-budget-pause.test.ts`).
4. Result messages are persistent sources of truth and are played back by `applyResultStatuses` after refresh (plan.ts:993-1015), with test (`tests/runtime-replay.test.ts`).
5. Plan mode only blocks dispatch and does not freeze other tool (host.ts:273-283), so there will be no deadlock.
6. `stale pending` is no longer silently canceled (runtime.ts:1180).

---

## 5. Factual constraints for subsequent optimization (T3 and later)

1. Any new mechanism for "direct communication across department" must solve the **synchronous blocking** premise of C1, otherwise it will just move the waiting to another place.
2. Any "main agent midway intervention/change of judgment" design must also solve C7's **double write competition** (requiring lock or version number), otherwise it will create a new state flip.
3. Any "phase threshold" design must change `readySubtasks` (plan.ts:1503), because the current scheduler does not read stages at all.
4. When modifying the return field, three changes must be made simultaneously: `writeSubtaskStatus` (runtime.ts:363), `buildResultMessage` (plan.ts:863), `applyResultStatuses` (plan.ts:993), otherwise real-time/playback will fork again.
5. "Limitable values" such as quota and timeout can only be taken once in `limits` (runtime.ts:1268-1280), and it is forbidden to write constants in `plan.ts` (C9 is a counterexample).

---

## 6. Limitations of this report

- plugin has not been run, and the real dispatch has not been executed; all "influences" are static inferences, and the places marked [Inference] have not been verified.
- The interaction details of `src/client.ts` are not covered (T2 only cares about cooperation and state links), and the client only checks the polling and department rendering points.
- The impact of the batch of uncommitted changes after 1.6.0 on the collaboration link has not been evaluated (T1 has recorded that workspace is not clean); if the batch of changes involves `runtime.ts`/`plan.ts`, the line numbers in this report need to be rechecked.
- The test coverage only made a "yes or no" judgment and did not evaluate the assertion strength.

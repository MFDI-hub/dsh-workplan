# dsh-workplan collaboration contract (only entrance)

> This documentation answers four questions: **Who writes what to whom, when is it completed, who takes over after failure, and what parts must be changed together when changing the code. **
>
> Applicable to version: **2.0.2**. Every capability in the article has been included in the code and test; the ones marked "unprocessed" are areas that are clearly not to be implemented and will be left for subsequent versions, so do not take them as the status quo.
>
<!-- [D-45] This article's version has been aligned with the implementation caliber 2.0.2; check items: permission 7, present only root session, downstream readable artifacts, three phaseevidencegate, review permanent memory. -->

> ## 3.2.3 status correction (subject to source code, this section takes precedence over 2.0.2 description below)
>
> The following §1–§11 is the historical contract of 2.0.2, many entries are outdated. The actual mechanism of 3.2.3:
>
> - **Three-layer execution tree**: main agent (depth 0) → department lead (depth 1) → expert (depth 2, leaf), the world's top in related fields. `maxDepth: 2`, the fourth layer derivation is hard rejected by host; each round can have up to 5 people in charge in parallel, and the entire session tree is also subject to the 8 concurrency bit limit of hostdefault.
> - **department lead really exists**: `dsh_workplan_delegate` is called by the person in charge; the persons in charge are not directly connected, and there is no sibling information in experttask brief.
> - **Message channel**: subagent **There is no tool** that directly sends messages to each other, but the platform will transfer the notification to the brothers through the root Agent (each message is ≤320 words, and each person in charge can have at most one message per plan); `delegate(action="status")` will return up to 12 brothers index.
> - **Sharing constraints**: All subagent share the same working directory and the same copy of planledger; `dependsOn` gate, product/verification gate, and the prohibition of reassignment during the pending instructions are still in effect. Starting from 3.2.3, subtask with overlapping `inputs`/`outputs` absolute path is mutually exclusive on the scheduling side; task without overlap is still executed concurrently as before.
> - **Sequential chain constraints**: If subtask itself is a chain that requires continuous reasoning such as "first...and then / step by step / based on the conclusion of the previous step", the platform in `planDelegations` will refuse to split it to multiple independent expert (`DELEGATE_SEQUENTIAL_CHAIN_SPLIT`); it will only accept the person in charge to execute it personally or one expert to complete it at once. The person in charge is not allowed to use the low file when executing chain tasks in person: the complexity must be self-evaluated first, and then the self-evaluation complex file `reasoningEffort` (qwen: medium/xhigh; non-qwen: high/max) is submitted through `action="direct"`. If it is missing or low, it will be hard rejected by `DELEGATE_DIRECT_CHAIN_EFFORT_REQUIRED` / `DELEGATE_DIRECT_CHAIN_EFFORT_INVALID`, and the platform will continue to execute according to the self-evaluation file.
> - **Saving money mechanism**: plan JSON only puts durable, sub-session system prompts masking, `compactBackground`, verify's checks are automatically generated, and 3.2.3's "reuse and do not rerun the planner unless the anchor point is changed" (switch `DSH_WORKPLAN_REUSE_UNSENT_PLAN=0` Available Off).
>
> The lower text is retained for historical files; in the event of conflict with the above entries, this section and the `src/` source code shall prevail.

> Convention: This article only uses "file + symbol name" to locate the code (such as `src/plan.ts#buildChildPrompt`), **does not write line numbers**, to avoid documentation drift after code changes. See §11 for verification commands.

---

## 1. Roles and Responsibilities

| role | Who bears the responsibility | can do | can't do |
|---|---|---|---|
| User | people | Mention task, add information, make a decision, say "continue" | — |
| Planner | host LLM (`ctx.llm.stream`, `src/runtime.ts#runPlanner`) | Read the latest conversation, output plan JSON | No execution, no dispatch, no status written |
| main agent | The main model for the current session | Display plan; call `dsh_workplan_dispatch` / `update` / `cancel`; check evidence; report to the user | Cannot bypass "dispatch first, answer later"; cannot fabricate results for subagent |
| scheduler | plugin process (`src/runtime.ts#dispatchPlan`) | Calculate readiness, run subtask concurrently, write status, write result message, retry/continue running | Do not make product judgments; do not guess business conclusions |
| department executes Agent | hostsubagent (one for each subtask, `maxDepth: 1`) | Only do this subtask; read and write workspace; run necessary commands | **Cannot** dispatch/update/cancel; cannot fork Agent; cannot restart or install services |
| panel | Browser side (`src/client.ts`) | Read-only display `GET /dsh-workplan/plans` | Do not write any status |

Key points:

- **department is the responsibility label, not the organization architecture. ** The `src/plan.ts#DEPARTMENTS` (12) of 1.12.0 is only used to generate prompt and interface grouping (unknown values ​​are classified into the "unknown department" bucket, and the original text is not echoed); **There is no department lead, department queue, or intra-department serial**. Whether parallelism is determined only by `dependsOn` and global concurrency 5.
- **main agent is the only hub. ** There is no message channel between subagent; messages across department can only be conveyed through main agent (see §5, §7).
- **permission of subagent has two layers of "code hard constraints + prompt soft constraints". ** There are **7 places where `NOT_ROOT` is rejected** in the code layer: dispatch / update / replan / cancel / instruct / handoff / followup; `present` also has an independent guard, and directly returns `NOT_ROOT` for non-root session (from 1.11.0, see §5.2.1). However, "delivered file write protection" only takes effect for the **root session** (`presentedWriteDenialReason` directly returns `undefined` for the child session), and the child session can still rewrite the delivered file (§7.2 L13); "Don't restart service, don't install/upgradedependency" is still only in the `buildChildPrompt` text, **there is no tool layer guardrail** (see §7.2 L11).

---

## 2. End-to-end process (1.12.0 actual behavior)

```
User messages
  │ agent/pre-step (step===1, only root session)
  ▼
[Trigger filtering] src/runtime.ts#maybePlan
  │ Pure greetings/thank you/farewell, separate "continue/what next", status questions → Not recommended plan
  │ Existing dispatchPromise or phase==='executing' → No duplication of planning
  ▼
[Planning] src/runtime.ts#runPlanner → src/plan.ts#buildPlannerPrompt
  │ Timeout PLANNER_TIMEOUT_MS; output via extractJson → validatePlan → checkPlanGraph
  │ Failure → buildDegradedMessage (not automatically re-decomposed)
  ▼
[plan implementation] src/plan.ts#buildPlanMessage → to user/message (kind=workplan)injection
  │ User and main agent are visible at the same time; in plan mode, only display and reject dispatch
  ▼
[dispatch] main agent tune dsh_workplan_dispatch → src/runtime.ts#dispatchTool
  │ Guard: root / planId / plan mode / deduplication during operation / continuation quota
  │ memory no record → reconstructFromSession playback from session log
  ▼
[Scheduling] src/runtime.ts#dispatchPlan
  │ readySubtasks: only depends on whether dependsOn is done (does not look at the product or stage)
  │ runWithConcurrency(ready, MAX_CONCURRENT=5)
  │ Failure cascade markDependentsBlocked
  ▼
[Execute] src/runtime.ts#runSubtask → #executeSubtask
  │ subagent input: buildChildPrompt (global task/deliverable/main contradiction/phase/dependency results/execution requirements)
  │ Observation: Record event serial number and progress; no single/idle/no-ack/full round execution deadline, explicit Cancel can still be aborted
  ▼
[Fall status] src/runtime.ts#writeSubtaskStatus → applyStatus
  │ subagent Output the end of the work planevidence block + first line BLOCKED → adjudicateResult eight situations
  ▼
[Summary] src/runtime.ts#buildRoundResult → src/plan.ts#buildResultMessage
  │ Append user/message (kind=workplan-result) and use it as dispatch return value
  ▼
[Integration] main agent Check according to system prompts; use dsh_workplan_update to change the judgment
  ▼
[Display] GET /dsh-workplan/plans → derivePlanSnapshot → client 4s polling
```

**dispatch There are two kinds of mode. ** default `mode: "wait"` will wait until the current round actually ends, during which you can use `dsh_workplan_status` to read-only query the progress; `mode: "async"` will return `running: true` immediately, and the results will still be automatically written into session when the current round ends. tool does not declare `timeoutMs`, and the leader and expert do not have full-round or single execution deadlines. If `wait` bumps into dispatch that is already running, it will **merge** to the same Promise and return the complete snapshot (`joined: true`). It will no longer just reply "already running", nor will it wait for 20 days for the wall clock to misjudge active execution as stale.

**plan mode only blocks dispatch. ** `tools.guard` of `src/host.ts` rejects `dsh_workplan_dispatch` but does not freeze other tool nor start execution automatically.

---

## 3. Data Contract

### 3.1 plan message (`kind: "workplan"`)

Persisted in the session log, the marker blocks are `<!-- DSH-WORKPLAN:BEGIN -->`... `<!-- DSH-WORKPLAN:END -->`, played back by `src/plan.ts#parseWorkplanMessage`.

```jsonc
{
  "kind": "workplan",
  "version": 1, // PLAN_VERSION, currently it can only be 1
  "planId": "…",
  "sessionId": "…",
  "createdTurn": 1,
  "createdAt": 0,
  "plan": {
    "planId": "…",
    "sessionId": "…",
    "title": "…",
    "taskUnderstanding": {
      "originalRequest": "…", "deliverable": "…",
      "successCriteria": [], "constraints": [], "knownFacts": [],
      "unknowns": [], "assumptions": []
    },
    "contradictions": {
      "primary": { "statement": "…" },
      "secondary": [], "transformationConditions": []
    },
    "stages": [{
      "id": "S1", "name": "…", "goal": "…", "checkpoint": "…",
      "subtasks": [{
        "id": "T1", "title": "…",
        "department": "engineering", key of // DEPARTMENTS
        "role": "…", "objective": "…",
        "method": ["…"], "inputs": ["…"], "outputs": ["…"],
        "dependsOn": ["T0"], "acceptance": ["…"], "risk": "…"
      }]
    }],
    "risks": [], "verification": [], "practiceLoop": { "plan": "", "do": "", "check": "", "act": "" }
  }
}
```

`#checkPlanGraph`):

| item | Limit |
|---|---|
| phasenumber | 1–6（`MAX_STAGES`） |
| subtaskTotal | 1–15（`MAX_SUBTASKS`） |
| subtask for each stage | ≥1 |
| acceptance criteria | 1–8 items per item |
| dependency | Only IDs within the plan and not in a ring can be referenced. |
| department | Must be one of the 12 keys of `DEPARTMENTS` |

### 3.2 result message (`kind: "workplan-result"`)

marker block `<!-- DSH-WORKPLAN-RESULT:BEGIN/END -->`, generated by `buildResultMessage`, played back by `parseResultMessage`. **It is a persistent source of truth for state**, memory `record.statuses` is just cache on top of it.

```jsonc
{
  "kind": "workplan-result",
  "version": 1,
  "planId": "…",
  "sessionId": "…",
  "dispatchedAt": 0,
  "phase": "done | paused | blocked | cancelled | degraded | executing | …",
  "statuses": [/* see 3.3 */],
  "stats": { "total": 0, "done": 0, "blocked": 0, "inProgress": 0, "pending": 0, "progress": 0 },
  "errors": [],
  "resumeCount": 0,
  "resumeAvailable": true
}
```

The text of the result message will also write out item by item: the number of completed/blocked items, whether there is a continuation quota for the blocked items, and how many items are left when the budget is suspended. **main agent Should look at these text + statuses instead of just `ok:true`. **

### 3.3 subtask status entry

Initialized by `src/plan.ts#createStatuses`, written by `#applyStatus`, normalized on exit by `#normaliseStatusEntry`.

| Field | Type | Meaning/writing rules |
|---|---|---|
| `subtaskId` | string | Unique id within the plan; entries with empty ids will be discarded and not counted. |
| `stageId` | string | Belongs to phase (display only) |
| `title` | string | subtaskTitle |
| `department` | string | department key |
| `role` | string | Character name (for prompt) |
| `status` | `pending` / `in_progress` / `done` / `blocked` | Only these 4 values; unknown values are normalized to `pending` in the display layer |
| `progress` | 0–100 integer | `done` forces 100, `pending` forces 0 |
| `childId` | string \| null | subagent session id; null if `pending` |
| `startedAt` / `finishedAt` | number \| null | millisecond timestamp |
| `summary` | string | subagent Output summary; truncated to **3000 words** when writing |
| `error` | string \| null | Reason for failure/blocking; truncated to **2000 words** |

> 1.7.0 added `verification` (`structured`/`legacy`/`unverified`/`failed`/`unparsable`), `acceptance[]`, `artifacts[]`, `missingArtifacts[]`, `needs[]`, `revision`, and `updatedBy` (`child`/`agent`/`system`), in addition to the above fields. Old messages without these fields are treated as `legacy`.

### 3.4 Cancel message (`kind: "workplan-cancel"`)

marker block `<!-- DSH-WORKPLAN-CANCEL:BEGIN/END -->`. Written by `buildCancelMessage` and played back by `parseCancelMessage` when the user explicitly cancels. **Note**: When the new round of plan replaces the old plan without dispatch, 1.6.0 only changes the memory phase and does not write the Cancel message. This is known as defect (§8). **Exception**: plan generated in plan mode and not yet distributed will be deliberately retained and will not be replaced - otherwise plan will disappear before the user sees it.

### 3.5 status enumeration and phase

| level | value | Description |
|---|---|---|
| subtaskstatus | `pending` / `in_progress` / `done` / `blocked` | `STATUSES`, do not add new values |
| plan round phase | `pending` / `planning` / `executing` / `integrating` / `paused` / `blocked` / `done` / `cancelled` / `degraded` | Written by dispatch action or `reconcilePhase` |
| showphase | above + `ended` | `ended` **only appears in the issued payload**, and does not write back `record.phase`; the original phaseSave is in `suspendedPhase` |

phase reconciliation rules (`src/plan.ts#reconcilePhase`):

1. Allsubtask `done` ⇒ Must be `done`;
2. cache is `done`/`integrating` but is not All done ⇒ fallback to a value derived from the state;
3. cache is `pending`/`planning`/`executing` ⇒ once task starts, give way to the derived value;
4. The rest (`paused`/`cancelled`/`blocked`/`degraded`) stay cached — they carry information not present in the status list.

**`ended` is not equal to completed, nor is it equal to Cancel. ** It only means "this round of conversation has ended, nothing is running currently"; after the user says "continue", a new `turn/start` will appear, and the next payload will automatically return to the original phase.

---

## 4. State machine

### 4.1 subtask

```
pending ──dispatch──▶ in_progress ──evidence block full pass / no block old format──▶ done
   ▲                    │
   │ ├──partial / acceptance fail / bad block / first line BLOCKED / real failure──▶ blocked
   │ ├──Only time-consuming or no receipt───▶ Continue execution (only prompts, not terminated)
   │ └──User explicit Cancel──▶ canceled / paused (by Cancel path)
   └────Continue running reset─────────┴── blocked ──(resume)──▶ pending
```

- `done` is the final state; continued running will not rerun completed items.
- `blocked` can be continued back to `pending` through `dsh_workplan_dispatch`, or it can be directly changed by main agent using `update` (including changing to `done`).
- 1.7.0 still **does not** have an independent "partially completed" status value: evidence block writing `status: "partial"` will be judged as `blocked`, `error` starts with "partially completed:", and the text describes the progress. In this way, panel and the statistical caliber maintain 4 values, and at the same time, the semi-finished product is not regarded as completed.

### 4.2 plan rounds

```
pending ──Planning──▶ planning ──plan implemented──▶ pending (to be dispatch)
      └─(Downgrade)─▶ degraded

pending ──dispatch──▶ executing ──All done──▶ done
                         ├─Non-time pause, still pending──▶ paused
                         ├─There is blocked and no continuation item─▶ blocked
                         └─True exception/user abort──▶ blocked or paused (depending on the path)
 
Any unfinished phase + this round has ended (payload layer)──▶ ended (suspendedPhase record original phase)
Not dispatchplan was explicitly canceled by Cancel / user ──▶ canceled
```

- `paused` is not a failure: the unfinished item is still `pending`, **does not consume the continuation quota**, dispatch again means continuing from the remaining steps; there is currently no execution budget exhaustion path.
- `blocked` will enter the "continuation quota" count; the quota is default 2 times and can be changed with configuration (0–5).
- `ended` is the display layer reconciliation result and does not change the memory phase.

---

## 5. Handover agreement (summary)

For a complete list of responsibilities, typical deliverables and handovers, see **[departments.md](departments.md)**. Here are only the hard conventions that all department must abide by:

### What does 5.1 upstream give to downstream

The prompt of subagent is assembled by `src/plan.ts#buildChildPrompt`, and the input is only:

1. The overall situation, final deliverables, and main contradictions;
2. Current phase name and target;
3. working directory;
4. Recent conversation background (**truncated to 7000 words**; 1.7.0 is resampled before each dispatch and will not be truncated twice afterward);
5. `role/objective/method/inputs/outputs/acceptance/risk` of this subtask;
6. **Only upstream results in `dependsOn`: `{id, title, status, summary}`, plus the consumable product `ref` of `exists:true` in `artifacts[]` (1.8+ onwards); summary is a truncated text within 3000 words.

**downstream cannot see the original conversation upstream**, but 1.7.0 will attach a read-only list of sibling tasks** (`buildTeamBrief`: id, department, goal, output, status; completed with summary) and use `needs` to summarize the collaboration requests that need to be forwarded by main agent. The product itself still relies on workspace documents and abstracts, so upstream must write "where the product is, how to use it, and what counts as qualified" into the abstract or completion document.

### What does 5.2 downstream reply to upstream?

subagent must be reported in **free text** and meet:

- Preferably append structured evidence blocks (`<!-- WORKPLAN_EVIDENCE:START -->`... JSON... `<!-- WORKPLAN_EVIDENCE:END -->`) at the end of the output, including `status` / `blockedReason` / `acceptance[]` / `artifacts[]` / `needs[]`. This is the completion criterion starting from 1.11.0: `partial`, any acceptance `fail`, and bad blocks will be blocked, and only full `pass` will be accepted directly.
- Starting from **1.13.0, the evidence block must also contain `phases`** (`planning` / `execution` / `verification`): if any phase is missing, the planning content is too thin, `allPassed!==true`, the number of verification items is less than the number of acceptance, or the items are not checked one by one, even `status:"done"` will be judged. `blocked/unverified`. phase three is available for `dsh_workplan_verify` pre-verification (missing planning/execution returns `PHASE_GATE`, which is evidencegate instead of globally disabling plugin), but passing the verification does not mean completion.
- When there is no evidence block, failure can still be written as `BLOCKED: reason` in the first line** (case insensitive, both Chinese and English colons are recognized, and blanks are allowed at the beginning of the line) - press `legacy` to be blocked.
- **Since 1.11.0, "pure prose" without evidence block and `BLOCKED` is no longer considered complete**: default (`strictCompletion`, available `DSH_WORKPLAN_STRICT_COMPLETION=0` Off) determines `blocked` + `unverified`, the error message states "The result block is missing, it is impossible to confirm whether the acceptance item is really passed." Historical playback is still read according to `legacy` to avoid the overall failure of old plan.
- When the acceptance entry claims to be `pass` but `evidence` is empty, 1.11.0 is downgraded to `unverified`, and `deliveryReadiness` adds the blocking item "acceptance claims to be passed but does not have evidence".
- Write the text clearly: what was done, evidence/file path, acceptance results, and remaining issues;
- Don’t make up command output, files, or evidence; just write “unverified” if you can’t confirm;
- When you need the cooperation of others, write "What needs main agent to execute/confirm", **don't wait or idle**.

The `summary` will be truncated to 3000 words, so the key conclusions and product paths should be placed first.

### 5.2.1 acceptance coverage with upstream threshold (1.11.0)

- **acceptance is not self-certifying**: The adjudication and delivery gates share `acceptanceCoverage`. plan wrote N pieces of acceptance, and the evidence block must respond one by one; wording differences are allowed (relationships are included after normalization), and short texts (<6 words) only accept equivalent values. The missing item is `blocked/unverified`, and the delivery blocking indicates "acceptance items are not responded to one by one (N/M)".
- **Zqx2qzx must not be unlocked without acceptanceupstream**: Scheduling gate `dependencyOk` returns false when upstream `verification` is `unverified` / `failed`; `structured` and `legacy` (old logs) are still allowed. downstream therefore stops in pending, and `describePendingCause` explains why.
- **cancel's suspended downstream**: `replan cancel` does not rewrite downstreamdependency; dispatch and delivery are determined by `blockCancelledDependents` before marking this type of downstream as `blocked` and specifying the processing method, so that it is no longer permanently pending.
- **Child session must not be delivered directly**: `present` guard returns `NOT_ROOT` for non-root session; the product is written as workspace, and is delivered after unified verification by main agent.

### 5.3 conveyed across department

1.12.0 **Still not**subagent direct connection, shared blackboard or countersignature - this is a deliberate permission boundary, not an omission. There are only three paths across department:

1. **Numbered hand-off (newly added by 1.11.0, the only disposal entry)**: subagent Each `needs` is automatically registered as `{id: H1, request, department, status}` by `applyStatus`; main agent is processed by `dsh_workplan_handoff`: `list` / `assign` (registration responsibility department)/ `resolve` (write reply or product reference) / `close` (no action required for confirmation). The four states are `open → routed → answered / closed`. **The unhandled hand-off will enter `deliveryReadiness` and directly block the delivery**; executing `resolve` on the line that is "waiting for instructions" will reuse `instructSubtask` to deliver the reply directly to the subsession.
   - `assign` only registers responsibilities and **will not automatically generate work** (plugin does not have residentdepartmentproxy); when output is required, use `dsh_workplan_replan(action=add)` to build the subtask of the department, or main agent can complete it himself and then `resolve`.
2. **via main agent conversation**: `dsh_workplan_instruct` answered the request, `dsh_workplan_replan` revised plan on the spot;
3. **File via workspace**: upstream puts the interface/product into a path that both parties can read, and writes **relative path or absolute path to the working directory (only one is used for the same product)** in the summary; `dependsOn` upstream `artifacts[].ref` (`exists:true`) will be injected into downstreamprompt as a "consumable product".

"Brother task read-only list" and `needs` list exist since 1.7.0 (`buildTeamBrief`, `buildResultMessage`); subagent direct connection is still not open.

---

## 6. Failure and recovery

| phenomenon | actual behavior of 1.12.0 | Correct recovery action |
|---|---|---|
| Person in charge/expertNo new events for a long time | Keep serial number observations and prompts, and will not automatically determine `CHILD_STALLED`, blocked or aborted due to time. | Check with `status`; if necessary `instruct` or user explicit `cancel` |
| Single execution exceeds old 15/120 minute or 20 day sentinel | No deadline is created, no automatic retry, no secondary timeout takeover; the old configuration and `deadlineAt` are only for history | Waiting for real results; manual instructions or Cancel when adjustments are needed |
| Exceeds old 10 minute criterion | Criterion switch constant Off, the length of time does not deny evidence qualified `done` | Still must meet product, three phase and quality requirements |
| subtask `blocked` | downstreamdependency is cascaded marker `blocked`; the error only reads "upstreamsubtask blocked: T1, T2" | Repair upstream first; then `dispatch` to continue running (within the quota) |
| Running quota exhausted | `resumeAvailable:false`, the result message requires main agent to take over directly | main agent Complete it yourself or explain it to the user, do not repeat dispatch |
| `update` changes judgment during operation | **Reject** (`TASK_RUNNING`); only allowed if `force:true`, and recorded as manual change of judgment | Wait until the end of the current round before changing the judgment; if overwriting is really needed, then explicit `force` |
| Refresh page | Played back by the result message; explicit cancel will play back | If the judgment is changed and disappears, it is known defect (§8) |
| The new round replaces the old dispatch that are not yet dispatch | The old plan only changes the memory to `cancelled` and does not write it to the disk (except for plan that has not been distributed in plan mode: it will be retained) | Do not dependency "already Cancel" conclusion before refreshing |
| Planning failed | `degraded` message, no automatic replanning | Explain to the user and ask if retry |
| This round conversation ends but plan is not completed | payloadphase changes to `ended`, `suspendedPhase` retains the original phase | Say "continue" to main agent and don't rebuild plan |

**Pause and continuation quotas are two different things**: `paused` does not count the number of continuation runs, `blocked` counts as continuation runs. There is currently no execution time budget; the number in the result message should be based on `statuses`/`resumeAvailable`.

---

## 7. Hard constraints and known limits

### 7.1 hard constraints (code layer, changes need to be synchronized with test)

1. Only root session can `dispatch` / `update` / `replan` / `cancel` / `instruct` / `handoff` / `followup` (7 places in total `NOT_ROOT`); subagent calls will be rejected. `present` has another independent guard: non-root session returns `NOT_ROOT` (from 1.11.0, §5.2.1), which is not among these 7 places; the delivered file write protection still only covers the root session (§7.2 L13).
2. subagent derives a depth limit of 1 (`maxDepth: 1`).
3. In plan mode, `dispatch` is rejected by `tools.guard`, and the reason is given.
4. The status enum has only 4 values; planversion `PLAN_VERSION = 1`.
5. `stats` is not cache, it is uniformly derived from `derivePlanSnapshot` at the exit; real-time and playback must have the same origin.

### 7.2 restriction list (1.12.0 status quo: what has been processed and what is clearly not to be done)

| # | Limit | influence | 1.12.0 status |
|---|---|---|---|
| L1 | During dispatch, main agent cannot observe the progress. | When the user asks "Where did you do it?" main agent None context | Processed (async dispatch + `status` tool) |
| L2 | The return is free text, either empty or `done` | "False completed"; acceptance criteria was not checked item by item | Processed (structured evidence + OK sexual ruling) |
| L3 | Both main agent and the scheduler can write status, no version number/no lock | Changes in judgment during operation will be overwritten. | Processed (revision + running rejection) |
| L4 | `update` changes the sentence only to memory, but does not write session | Manual modification disappears after refreshing | Processed (durable `workplan-update`) |
| L5 | dependency only looks at `done`, not whether the product exists | upstream cannot hand over the documents, downstream starts running as usual | Processed (product gate) |
| L6 | Cancel will not be placed until dispatchplan is replaced. | Live/playback phase inconsistent | Processed |
| L7 | phase (stage) is just grouping, not execution threshold | The later phase checkpoint may start before the previous phase checkpoint | Don’t do it (clearly documentationization, see below) |
| L8 | No direct communication between department | If the cross-department interface cannot be matched, we can only wait for failure. | Partial processing (brothers only read list + needs transfer, still not directly connected) |
| L9 | A session has only one plan slot; there is no dependency/aggregation between plan | Extra long wheels can only be carried by multiple wheels | Don’t do it (subsequent version evaluation) |
| L10 | conversationThe background is frozen at the planned time, and the prompt is truncated to 5000 words | subagent got the old background when continuing the run | Processed (resampling when dispatched, 7000 words, no secondary truncation) |
| L11 | subagent's "Don't restart/install" is just prompt | restart/stop service/install/upgrade and other ** processes and dependency actions** cannot be intercepted by plugin | Partial processing (process/dependency actions are not interceptable at the plugin layer; `present` has been rejected by the root session guard, committed file write protection only covers the root session, see L13) |
| L13 | Write protection of delivered files only covers root session | The child session can rewrite the delivered file, bypassing the constraint of "no changes after delivery" | Unhandled (D-37 remainder: `present` rejected by 1.11.0 as child session, write-protected still requires host to filter by session) |
| L12 | No evidence block, no product check, no budget reminder | When the plan is too big, it will inevitably take many rounds | Processed (all three have been implemented) |

** Regarding the official caliber of phase (L7): phase is a display group, not an execution threshold. ** `readySubtasks` only reads `dependsOn`, not stage. This design is to avoid "a slow task dragging down the entire phase". If phaseacceptance is required on the product, it must be a separate item and the scheduling semantics must be changed. It cannot be implied in documentation that it has taken effect.

---

## 8. Writer ownership (current and target)

### 8.1 1.12.0 actual

| facts | Writer | write location | Playback |
|---|---|---|---|
| plan structure | Planner | `workplan` message | `parseWorkplanMessage` |
| subtaskstatus/summary/evidence | Scheduler `writeSubtaskStatus`; main agent `updateStatus` | memory `record.statuses`; change the judgment to another `workplan-update` message | Result messages `applyResultStatuses`; `workplan-update` playback by seq |
| Round phase | `dispatchPlan`、`updateStatus`、`reconcilePhase` | memory `record.phase` | The `phase` of the result message |
| Cancel | `cancelPlan` (explicit by user) | Cancel message | `parseCancelMessage` |
| Continue count | `dispatchPlan` | memory `resumeCount` | `resumeCount` of result messages |
| paneldigits | None (all derived) | — | `derivePlanSnapshot` |

### 8.2 write protection rule (1.11.0 implemented, only covers root session)

- The scheduler and main agent use the same `applyStatus` for revision, and each write increments `revision`;
- Running subtask rejects `update` (`TASK_RUNNING`) unless `force:true`;
- If the write with `expectedRevision` is inconsistent with the current revision, `STALE_WRITE` will be returned and the new evidence will not be overwritten;
- Change the judgment and write it into a persistent `workplan-update` message, which can be played back by seq;
- All writes with `updatedBy` (`child` / `agent` / `system`).

### 8.3 Three things that must be synchronized when changing the returned fields

> This is where this repository is most likely to create a "real-time/playback bifurcation" (T2 constraint 4).

1. `src/runtime.ts#writeSubtaskStatus` (real-time writing)
2. `src/plan.ts#buildResultMessage` (persistent message)
3. `src/plan.ts#applyResultStatuses` (playback)

If only one of the newly added fields is changed, it will be inconsistent before and after refreshing. The configuration value (non-time resources, continuation quota) is only parsed once into `limits` at the dispatch entrance `src/runtime.ts#dispatchTool` and then passed down; the old time configuration can still be read compatible, but it must not cause deadline, watchdog termination or stale judgment. **It is forbidden to write configuration constants in `src/plan.ts`** (The continuation quota copy of 1.6.0 directly quotes `MAX_PLAN_RESUMES`, and the number after configuration is changed is wrong, which is a counterexample).

---

## 9. 1.12.0 contract and implementation status

| Ability | Design points | Status |
|---|---|---|
| Asynchronous dispatch + read-only observation | `dispatch({mode:'wait'\|'async'})` default `wait`; add `dsh_workplan_status`; `wait` merges the running dispatch and returns the complete snapshot | Realized |
| Structured evidence block | subagent Append `<!-- WORKPLAN_EVIDENCE:START/END -->` at the end of free text JSON: `status/blockedReason/acceptance/artifacts/needs`; parsing fails with explicit `blocked`, does not complete by default | Realized |
| OKSex ruling | `done` + any `acceptance.result=fail` ⇒ `blocked/failed`; part `unverified` ⇒ `done/unverified` and count in the result message; `strict:false` can roll back to the old decision | Realized |
| On-the-fly write protection | `update` with `expectedRevision`; running entries default `TASK_RUNNING` are rejected and will only be overwritten if `force:true` | Realized |
| Change of judgment to last | Added `workplan-update` message; playback is applied by seq, low revision will not roll back | Realized |
| Productgate | Check whether `artifacts[kind=file]` exists during settlement (dual base: `<cwd>` is compatible with old reports, `<cwd>/reports/` is the current contract, and the hit is counted); missing writing `missingArtifacts`, downstream is not ready | Realized |
| Cancel placement | Write `workplan-cancel` when dispatchplan is not replaced. | Realized |
| BackgroundRefresh | Resample the latest conversation before each dispatch; single cut breakpoint | Realized |
| Brothers visible + `needs` conveyed | `buildTeamBrief` injection brothers task read-only list; `needs` is summarized as "cross department to be conveyed" | Realized |
| No time limit for execution and estimation tips | planner/person in charge/expert receives a unified no-time limit caliber; the estimate is only coordinated and does not derive a deadline or completion rejection | Realized |

**Compatibility Commitment**: All of the above are "only additions, no changes" - new fields are optional, old messages can be played back, `PLAN_VERSION` is still 1, `dispatch` default behavior remains unchanged. `strict: false` and `artifactGate: false` provide two rollback channels. See `workplan-*.test.ts` under repository `tests/` for the acceptance number and test file.

---

## 10. documentation and code synchronization rules

1. **The new documentation does not write the line number. ** Always use `src/xxx.ts#symbol`; the line numbers in the historical documentation are not forced to be rewritten, but new changes must not add new line numbers.
2. **Change the status field → Synchronize the three codes of §3.3 and §8.3 in this article. **
3. **Change phase enumeration → Synchronize this article §3.5, `src/plan.ts#reconcilePhase`, client `planPhaseOf` and grouping. **
4. **Change department list → Synchronize `src/plan.ts#DEPARTMENTS`, this article §1 and [departments.md](departments.md). **
5. **Change tool parameters/return value → Synchronize the schema of `src/host.ts`, tool description, and the three tool tables of §9 and README in this article. **
6. **Before release**: At least run `npm run verify`; if the capabilities promised in the document are not implemented, they must be marked as "not implemented".

---

## 11. Review: How can these descriptions be verified?

Execute under `plugins/dsh-workplan` (All read-only):

```bash
# Roles and hard constraints
grep -n "isRootSession" src/runtime.ts
grep -n "maxDepth" src/runtime.ts
grep -n "tools.guard\|dsh_workplan_dispatch" src/host.ts

# Status enumeration, planversion, department
grep -n "export const STATUSES\|export const PLAN_VERSION\|export const DEPARTMENTS" src/plan.ts

# plan/results/Cancelmessage
grep -n "buildPlanMessage\|buildResultMessage\|buildCancelMessage\|parseResultMessage" src/plan.ts

# State machine and reconciliation
grep -n "export function planPhase\|export function reconcilePhase\|export function readySubtasks\|export function markDependentsBlocked" src/plan.ts

# subagent prompt and truncation
grep -n "export function buildChildPrompt\|truncate(conversationContext" src/plan.ts

# No time limit execution, explicit Cancel, real error and continuation
grep -n "await record.dispatchPromise\|enforceTimeouts: false\|Number.POSITIVE_INFINITY\|canResumePlan" src/runtime.ts

# panel polling and read-only routing
grep -n "setInterval\|/dsh-workplan/plans" src/client.ts src/runtime.ts

# test all green (will be built first)
npm run verify
```

Comparison table:

| This article asserts | Code evidence (symbol) |
|---|---|
| subagent cannot dispatch/update/cancel | `isRootSession` of `src/runtime.ts#dispatchTool`, `#updateStatus`, `#cancelPlan` |
| phase is just grouping | `src/plan.ts#readySubtasks` Above comments and implementation |
| evidence block decision is completed/blocked, non-empty text is no longer directly counted as completed | `src/plan.ts#adjudicateResult`、`#parseEvidenceBlock` |
| To complete, you must plan → execute → verify the three segments evidence, and downgrade the missing segment. | `src/plan.ts#adjudicateResult`、`src/three-phase.ts#validatePhaseEvidence` |
| phase Three people can be verified, phase one/two will be returned PHASE_GATE | `src/runtime.ts#verifySubtask`、`src/host.ts#createVerifyTool` |
| dependencyLook at the status and products at the same time | `dependencyOk`, `src/runtime.ts#checkArtifacts` of `src/plan.ts#readySubtasks` (`artifactPathCandidates` dual base resolution) |
| dispatch supports wait/async and can be merged | `mode` and `dispatchPromise` of `src/runtime.ts#dispatchTool` branch |
| Running update default was rejected | `TASK_RUNNING` branch of `src/runtime.ts#updateStatus` |
| The decision is changed and replay is available | `src/runtime.ts#updateStatus` writes `buildUpdateMessage`; `#reconstructFromSession` calls `parseUpdateMessage` |
| Unlisted dispatchCancel | `src/runtime.ts#maybePlan` Cancelbranch writes `buildCancelMessage` |
| Budget suspension does not consume the quota | `paused` branch of `src/runtime.ts#dispatchPlan` |
| digital single source of truth | `src/plan.ts#derivePlanSnapshot`、`src/runtime.ts#serialisePlan` |

---

## 12. Related documentation

- [department Responsibilities and handover agreement](departments.md)
- [Collaboration mechanism review (T2, issue evidence) ](review-collaboration-20261030.md)
- [1.6.0 session terminate convergence](../CHANGELOG.md)
- [English](../README.md)
- T5 optimization plan and acceptance criteria: `deliverables/workplan/T5_optimization-plan-and-acceptance-criteria_20261030.md`

---

## 13. Three phase working methods (from 1.13.0, 2.0.1 supplementary review, 2.0.2 corrects the scope of application of "disable plugin")

department Agent After receiving the subtasks, three phase must be completed in order; phase cannot be reversed or skipped.

| phase | what must be done | Result block evidence(`phases`) | plugin Verify tool |
|---|---|---|---|
| One plan | First, comprehensively sort out the problem: status quo and facts, constraints, unknowns, main contradictions, boundaries; then form a complete executable idea: steps, products, risks, verification methods | `planning.problemAnalysis` / `planning.constraints` / `planning.unknowns` / `planning.approach` | The first two phaseevidence have not yet been generated, and the call will return `PHASE_GATE` |
| 2 execution | Strictly follow the same idea; any deviation must be recorded with the reason and evidence | `execution.steps` / `execution.deviations` | The first two phaseevidence have not yet been generated, and the call will return `PHASE_GATE` |
| Three verification | Verify acceptance criteria and the user's original requirements one by one. Only when All passes can you report done. | `verification.allPassed` / `verification.checks` / `verification.requirementCheck` | Available `dsh_workplan_verify` |

Completion judgment: `src/plan.ts#adjudicateResult` is mandatory for `status:'done'` to verify `phases`; if any phase is missing, the planning content is too thin, `allPassed!==true`, the verification record is less than the number of acceptance criteria or is not checked one by one, and the fields are empty, it will all be judged as `blocked/unverified`, and plan cannot be delivered.

The only reserved plugin channel: report `dsh_workplan_escalate` when encountering obstruction. It's not plan/execution/verification capability, but a safety valve; otherwise subagent can only idle or make up when phase one/two is blocked.

Verify tool: `dsh_workplan_verify` only accepts three calls to phase; when planning/execution is missing, `PHASE_GATE` and the to-be-replenished items are returned (evidencegate, not plugin). Passing the verification does not mean completion - the result block must still write the same `phases`, and it will be judged again by the completion judgment.

> 2.0.2 Correction: "The first and second phase are disabled dsh-workplan plugin" only applies to this optimization of session on 2026-11-05, and is not a permanent rule for all subsequent sessions; main agent You can use plan, dispatch, query and change judgments normally on any phase.

**2.0.1 onwards, `phases.verification.retrospective` is also required** (`problems`

Code location: prompt `src/plan.ts#buildChildPrompt` calls `src/three-phase.ts#threePhasePromptLines`; verify `src/three-phase.ts#validatePhaseEvidence` and `src/plan.ts#adjudicateResult`; verify tool `src/host.ts#createVerifyTool` / `src/runtime.ts#verifySubtask`; regression `tests/three-phase.test.ts`.

# dsh-workplan Status-Progress Consistency Matrix and Similar Question List (T5)

- Role: test Engineer (T5)
- Working directory: `/Users/open/Documents/Stocks/plugins/dsh-workplan`
- Code baseline: git HEAD `b0e0b76` (1.5.1); this report does not modify any source code or test
- Reproduction script: `scripts/scan-state-matrix.mjs`
- Reproduction command: `cd /Users/open/Documents/Stocks/plugins/dsh-workplan && node scripts/scan-state-matrix.mjs > /tmp/t5scan.out`
- Input dependency: Data flow/state machine description of T3, root cause conclusion of T4 (`docs/root-cause-phase-percent.md`)
- Note: The screenshot literal "is finishing" does not exist in this repository source code and locale; the actual copy is "is finishing". This report is recorded according to the actual copy.

## 0. Conclusion Summary

1. **The screenshot contradiction is reproducible and can be classified into a larger category**: `phase` (state copy) and ring percentage (`done/total`) are two independent sets of facts, without any joint invariants between them. When all is done, `planPhase` returns `integrating`, and the loop is 100%, so "100% + ending" must be true.
2. This T5 found two additional **more dangerous** types of similar problems:
   - **Show final state copy during execution**: When plan has no `pending` items but has not yet been completely done (single taskplan is being done, or all remaining task are in `in_progress`), Guide The "Next Step" output is "There is no next step, this thing has been completed", while the same card has both "Doing" and 0%–50%.
   - **Cancel final state is not final**: The `cancelled` card is filtered by Dashboard before grouping, and the user cannot see "Cancel" at all, which is contrary to the description of cancel tool; after canceling, do a no-op update again, the live phase will be recalculated back to `integrating`, and the card will be resurrected.
3. Enumeration results: There are only **12 types** of `(phase, ring percentage, weighted percentage)` combinations derivable from `statuses`, which have been enumerated by All; plus 5 types of event phases (`done`, `paused`, `cancelled`, `degraded`, `planning` with no write point). Unreachable combinations are proved in §3.3.
4. There are 14 items in the conflict list: **P0 3 items, P1 8 items, P2 1 item, P3 2 items**; there are also 2 items cross-reference (xref) T4 confirmed defect. Each item has a code justification or an actual test of this script DOM evidence.

---

## 1. Method and intensity of evidence

### What did 1.1 do?

1. **Code Extraction**: Extract `STATUSES`, `applyStatus`, `normaliseStatusEntry`, `deriveAggregates`, `planPhase`, `aggregateInvariantViolations` from `src/plan.ts`; extract all `phase` from `src/runtime.ts` Write point, `serialisePlan`, `reconstructFromSession`, `updateStatus`, `cancelPlan`, `dispatchPlan`; extract all "completion" judgments and percentage rendering from `src/client.ts`.
2. **State space enumeration**: For All `4^n` subtask state combination of n=1..3, `done` is fixed to 100, `pending` is fixed to 0, `in_progress`/`blocked` takes progress ∈ {0,5,10,40,50,95,99,100}, and uses real `derivePlanSnapshot` + `planPhase` + the same ring diameter calculation as `client.ts:1475` `(phase, ring, weighted)`, and 12 types of structure combinations are obtained after deduplication.
3. **Real path measurement**: The script does not mock the business function, and uses the built `lib/plan.js`, `lib/runtime.js`, and `client.js`:
   - tool path: actually call `updateStatus`, and write the same parameters to session with `tool/call` event for `reconstructFromSession` playback;
   - Dispatch path: real call `dispatchPlan` (quick/fail/hang/delayed subagent), covering `blocked`, `paused`, `paused+100%`;
   - Cancel/Refresh: real calls to `cancelPlan`, `plansPayload`, `reconstructFromSession`;
   - Rendering: Load real `client.js`, Expand target cards with minimal React stubs, extract `data-percent`, `data-state`, percentage, `now` copy, badges, phase rows, Guide, grouped summary, etc. DOM facts.
4. **Cell-by-cell judgment**: For each reachable combination, judge based on "whether mutually exclusive assertions appear on the same card at the same time"; the reasons for the judgment correspond to the actual measured scenarios one-to-one (§4, §5).

### 1.2 evidence intensity rating

| Level | meaning | Examples in this report |
|---|---|---|
| E1 actual measurement (real business path) | Real runtime + DOM/phase rendered by real client | `integrating`、`paused-partial`、`blocked-dispatch`、`cancelled-*` |
| E2 actual measurement (real function, constructed input) | Real function handles manual recording | Record construction of `stale-pending`, `degraded`, `done` |
| E3 code proof | It can only be verified by the code branch and enumeration, and has not been run separately. | `planning` no write point, unreachable combination |
| E4 not verified | Requires additional glitch injection or real browser | External persistent visibility of `paused-100`, CSS visual |

The acceptance requirement of T5 is "each conflict box has a reason for judgment or actual measurement"; this report marks an E level for each conflict item.

---

## 2. Source of fact and derivation rules

### 2.1 subtask status and progress

- Status unique enumeration: `src/plan.ts:25` `STATUSES = ['pending','in_progress','done','blocked']`.
- tool schema: `src/host.ts:78-128`, `status` is a four-value enumeration; `progress` is an integer from 0..100, describing "progress percentage; done will be automatically set to 100".
- Actual constraints for `applyStatus` (`src/plan.ts:1034-1086`):
  - Only verify that `progress` is an integer from 0..100;
  - `done` forces progress=100;
  - `pending` forces progress=0 and clears `startedAt/finishedAt/childId`;
  - `in_progress` only complements `startedAt`, **does not limit progress**;
  - `blocked` only complements `finishedAt`, **does not limit progress**.
- Hence the legal but semantically dubious combinations: `in_progress + 100`, `blocked + any progress`.

### 2.2 There are four calibers of progress

| Caliber | code | formula | Purpose |
|---|---|---|---|
| Ring percentage `ring` | `src/client.ts:1475` | `total>0 ? round(done/total*100) : null` | Dahuan, `data-percent`, TaskBars |
| Weighted percentage `weighted` | `src/plan.ts:1282-1300` | `round(Σ itemWeight/total)`；done=100，blocked/in_progress=clamp(progress)，pending=0 | Expand area "Overall progress (weighted)" |
| phasereach `reach` | `src/client.ts:1646` | `round((done+active+blocked)/total*100)` | PlanStepper segmented fill width |
| subtask progress | `client.ts:1298-1322` | Only `in_progress` Show `progress%` | subtask line "Progress N%" |

The four calibers do not have any mutual constraints. In particular, `reach` treats `blocked` as "reached", so blocked can fill the phase bar to 100%.

### 2.3 There are two sources of phase

**A. Derived from statuses**: `src/plan.ts:1377-1383`

```text
statuses.length === 0                         -> pending
every status === done                         -> resultSeen ? done : integrating
some status === blocked                       -> blocked
some status === in_progress || done           -> executing
otherwise                                     -> pending
```

**B. Event/life cycle is written directly** (without going through `planPhase`):

| phase | write point | trigger |
|---|---|---|
| `pending` | `runtime.ts:1664` | New plan created |
| `executing` | `runtime.ts:717` | dispatchPlan start |
| `paused` | `runtime.ts:803` | The current budget is exhausted |
| `blocked` | `runtime.ts:837` | dispatchPlan non-budget exception (non-parent Cancel) |
| `cancelled` | `runtime.ts:870,1244,1257,1263,1272,1580` | Cancel, replay Cancel, old plan are replaced |
| `done` | `runtime.ts:1415` | `resultWritten && all done`, dispatchTool is appended |
| `degraded` | `runtime.ts:1016,1166,1604,1642` | Replay/runtimedowngrade |
| `planning` | **NO WRITE POINT** | Only locale, `phaseTone`, host tag references (dead enumeration) |

The rules for `serialisePlan` (`runtime.ts:868`) are:

```text
phase = record.phase ?? (plan ? planPhase(statuses) : 'degraded')
if phase === 'pending' &&!record.dispatchedAt && plan.createdAt more than 10 minutes:
    phase = 'cancelled'
```

That is: **In-memory `record.phase` completely bypasses statuses** once it exists; and the ring percentage is recalculated from `done/total` every time. The two meet at the payload assembly without any cross-checking.

### 2.4 Seven independent "completion" predicates

| No. | predicate | code | Description |
|---|---|---|---|
| P1 | `ring === 100` | `client.ts:1475` | `done === total` |
| P2 | Completion of `planNow`branch | `client.ts:1557` | `total>0 && done===total` |
| P3 | `phase === 'done'` | `plan.ts:1379` / `runtime.ts:1415` | Also requires `resultSeen` or `resultWritten` |
| P4 | Guide Next step "It's all done" | `client.ts:1067` | `total>0 && done>=total`; otherwise it means "there is no next step, this thing is done" |
| P5 | phase card completed | `client.ts:1348` | `done === items.length` |
| P6 | phase bar filled | `client.ts:1646` | `done+active+blocked === total` |
| P7 | Weighted percentage 100 | `plan.ts:1282` | `done + progress of blocked/in_progress === total` |

These seven predicates may be true simultaneously (all done) on the normal path, but will branch whenever the state distribution is special. The screenshot shows the bifurcation of P1 and P3; the `nextText` problem found by this T5 is that P4 is true before all done.

### 2.5 Blank for invariant check

`aggregateInvariantViolations` of `src/plan.ts:1318-1375` currently only checks I1–I7:

- total equals length of statuses, sum of four counts equals total, count non-negative integer, progress 0..100;
- subtaskId is non-empty and unique;
- pending's progress=0 and no childId/startedAt/finishedAt; done's progress=100;
- department summarizes the same.

**NO** checksum:

- The combined relationship between `ring` and `phase`;
- The relationship between `weighted` and `done/total`;
- progress semantics of `blocked` / `in_progress`;
- Whether `reach` is consistent with `ring`;
- Whether the copy predicate P2/P4/P5/P6 is consistent with P1/P3;
- `cancelled`/`done` Whether it is an absorbing state.

---

## 3. Reachability enumeration

### 3.1 Combinations derivable only by statuses (12 classes, complete)

Enumeration input: n=1..3; each subtask has 4 states; done is fixed at 100, pending is fixed at 0, in_progress/blocked takes 8 progress sample. After deduplication, there are only the following 12 categories. The count is the number of hit input combinations (including status and progress sample), not the probability.

| # | phase | ring interval | weighted interval | Number of hits | representative form | Is there a conflict |
|---|---|---|---|---|---|---|
| 1 | `blocked` | 0 | 0 | 25 | All blocked@0 | No (0% + stuck consistent) |
| 2 | `blocked` | 0 | 1–99 | 4337 | All blocked@5 | Dual caliber differences, see C6 |
| 3 | `blocked` | 0 | 100 | 38 | All blocked@100 | **C6** |
| 4 | `blocked` | 1–99 | 1–99 | 627 | done + blocked@0 | No (Partially Completed + Stuck) |
| 5 | `blocked` | 1–99 | 100 | 37 | done + blocked@99/100 | **C6** |
| 6 | `executing` | 0 | 0 | 11 | in_progress@0 | No (just starting) |
| 7 | `executing` | 0 | 1–99 | 797 | in_progress@5 | Dual caliber differences, see C6 |
| 8 | `executing` | 0 | 100 | 8 | Single task in_progress@100 | **C6/C8** |
| 9 | `executing` | 1–99 | 1–99 | 269 | done + pending | **C5** (if not active) |
| 10 | `executing` | 1–99 | 100 | 19 | done + in_progress@99/100 | **C6/C8**; **C2** when there is no pending |
| 11 | `integrating` | 100 | 100 | 3 | all done | **C1** |
| 12 | `pending` | 0 | 0 | 3 | all pending | No (see C13 for P3’s `data-state`) |

> The phase of combination 1/2/3 is `blocked` but the ring is 0: because `planPhase` takes precedence over all branch except "with done" when "there is blocked"; only done can push the ring up.

### 3.2 event phase (not derived from statuses)

| phase | reachable path | ring possible values | weighted possible values | conflict |
|---|---|---|---|---|
| `done` | dispatchTool postfix: `resultWritten && all done` | 100 | 100 | No (but can be rolled back by update, see §5 cross-reference (xref)) |
| `paused` | Budget exhausted, non done All reset pending | 0 or 1–99; 100 in race condition | In the same ring (100 in competitive mode) | **C4/C5/C9** |
| `cancelled` | cancelPlan / playback cancel / old plan is replaced | 0, 1–99, 100 are all acceptable | arbitrary | **C3** |
| `degraded` | plan=null、statuses=[] | `null`（—） | 0 | **C11** |
| `planning` | **No write points** | Not applicable | Not applicable | Dead enum (C14) |

### 3.3 unreachable combination and proof

| claimed combination | Reason for inaccessibility |
|---|---|
| `pending` and ring > 0 | `planPhase` returns pending only when there is no done, no blocked, and no in_progress; at this time done=0. |
| `integrating` and rings < 100 | `integrating` requires `every done`, so done=total, ring=100. |
| `done` and ring < 100 | Same as above; and `done` additionally requires that the result has been written. |
| `blocked` and rings = 100 | Ring=100 requires done=total. At this time, `every done` branch returns first (integrating/done) and will not return blocked. |
| `executing` and ring = 100 | Same as above, executing will not be returned when all done. |
| `planning` | The source code has no writing point (`runtime.ts` All phase assignment has been grep); it only exists as a label. |
| `degraded` and total>0 | degraded record fixed `plan:null,statuses:[]`; if statuses is not empty, `planPhase` will generate other phases. |
| `0% + Done` (phase=done and ring 0) | Not present: done forces progress=100 and ring=done/total. **But "the copy claims to be completed and the value is 0-50%" is achievable, see C2/C11. ** |

---

## 4. Consistency matrix

### 4.1 structure combination matrix (phase × ring × weighted)

Judgment criterion: Whether the readable text/value of the same card contains mutually exclusive assertions. `✔` consistent; `△` only two-caliber difference (labeled but no union constraint); `✘` conflicting.

| # | phase | ring | Weighted | Judgment | Actual test scene | Conflicting items |
|---|---|---|---|---|---|---|
| 1 | blocked | 0 | 0 | ✔ | Enum (All blocked@0) | — |
| 2 | blocked | 0 | 1–99 | △ | `blocked-and-active`（0/20） | C6 |
| 3 | blocked | 0 | 100 | ✘ | `blocked-ring-0-weighted-100` | C6 |
| 4 | blocked | 1–99 | 1–99 | ✔ | `blocked-update`（50/50） | — |
| 5 | blocked | 1–99 | 100 | ✘ | `blocked-ring-50-weighted-100` | C6/C7 |
| 6 | executing | 0 | 0 | ✔ | Enum (in_progress@0) | — |
| 7 | executing | 0 | 1–99 | △ | `executing-active-40`（0/20） | C6 |
| 8 | executing | 0 | 100 | ✘ | `executing-ring-0-weighted-100` | C2/C6/C8 |
| 9 | executing | 1–99 | 1–99 | ✘(when not active) | `executing-partial-done`（50/50） | C5 |
| 10 | executing | 1–99 | 100 | ✘ | `executing-ring-50-weighted-100` | C2/C6/C8 |
| 11 | integrating | 100 | 100 | ✘ | `integrating` | C1 |
| 12 | pending | 0 | 0 | ✔ | `pending` | C13 (attributes only) |

> If `executing` of combination 9 is active (such as done + in_progress), then `planNow` Show is "doing", and C5 is not triggered; but as long as there is no pending, no active, and done>0, "not started yet" is triggered. Therefore, the determination of the matrix must be combined with the `active/pending` count and cannot just look at the triples (§4.4 gives the predicate condition).

### 4.2 event phase matrix

| phase | ring | Weighted | Actual test scene | Same view key text | Judgment |
|---|---|---|---|---|---|
| done | 100 | 100 | `done` | 100% · Completed · All done · done group | ✔ |
| paused | 33 | 33 | `paused-partial` | 33% · The budget has been used up and can be continued · Not started yet · phase Article 33 · Overview line "In Progress" | ✘ C5/C9 |
| paused | 0 | 0 | Budget is exhausted immediately (E3, code path, not run separately) | 0% · Budget used up, can continue · Not started yet | ✔(Not yet completed to be true) |
| paused | 100 | 100 | `paused-100` | 100% · Budget is used up, you can continue running · Everything is done | ✘ C4 (Border) |
| cancelled | arbitrary | arbitrary | `cancelled-hidden` | The main panel has no cards, no groups, and no "has Cancel" | ✘ C3 |
| cancelled → update | 100 | 100 | `cancelled-resurrected` | 100% · Finishing · All done; playback is still canceled | ✘ C3 |
| degraded | — | 0 | `degraded` | — · Arrangement failed · Not started yet · Next step "There is no next step, this matter is completed" | ✘ C11 |
| Expired pending | — | — | `stale-pending` | Main panel has no card; replay pending+stale | ✘ C10 |

### 4.3 key scene text matrix (actual measurement)

Abbreviations: `ring` = large ring text; `plus` = overall progress (weighted); `emblem` = collapse card badge; `today` = planNow; `stage` = phase card badge; `row` = PlanOverview phase row; `who` = Guide current; `Next` = Guide next step.

| scene | ring | add | emblem | today | level | OK | who | down | Group |
|---|---|---|---|---|---|---|---|---|---|
| pending | 0% | 0 | Not started yet | Not started yet | Not started yet | Not started yet | Not started yet | T1 | live 0% |
| executing-partial-done | 50% | 50 | doing | **Not started yet** | **Not started yet** | doing | **Not started yet** | T2 | live 50% |
| executing-active-40 | 0% | 20 | doing | Doing T1 | doing | doing | Doing T1 | T2 | live 0% |
| in-progress-100 | 0% | 50 | doing | Doing T1 | doing | doing | Doing T1 | T2 | live 0% |
| executing-ring-0-weighted-100 | 0% | **100** | doing | Doing T1 | doing | doing | Doing T1 | **Completed** | live 0% |
| executing-ring-50-weighted-100 | 50% | **100** | doing | Doing T2 | doing | doing | Doing T2 | **Completed** | live 50% |
| integrating | 100% | 100 | **Finishing** | All done | All done | All done | All done | All done | live **100%** |
| done | 100% | 100 | Completed | All done | All done | All done | All done | All done | done 100% |
| blocked-update | 50% | 50 | stuck | Stuck T2 | 1 stuck | stuck | Stuck T2 | Process T2 first | live 50% |
| blocked-ring-0-weighted-100 | 0% | **100** | stuck | Stuck T1 | 1 stuck | stuck | Stuck T1 | Process T1 first | live 0% |
| blocked-ring-50-weighted-100 | 50% | **100** | stuck | Stuck T2 | 1 stuck | stuck | Stuck T2 | Process T2 first | live 50% |
| blocked-dispatch | 33% | **67** | stuck | Stuck T2 | 2 stuck | stuck | Stuck T2 | Process T2 first | live 33% |
| paused-partial | 33% | 33 | Budget ran out | **Not started yet** | **Not started yet** | **doing** | **Not started yet** | T2 | live 33% |
| paused-100 | 100% | 100 | **Budget exhausted** | All done | All done | All done | All done | All done | live 100% |
| cancelled-hidden | — | — | — | — | — | — | — | — | **NO CARD** |
| cancelled-resurrected | 100% | 100 | Finishing up | All done | All done | All done | All done | All done | live 100% |
| stale-pending | — | — | — | — | — | — | — | — | **NO CARD** |
| degraded | — | 0 | Arrangement failed | Not started yet | — | — | Not started yet | **Completed** | live 0/0 |

Conflict points are highlighted in bold. `—` means that the region is not rendered or the indicator is null. `Process T2 first` is the abbreviation of blocked boot text. The original text is longer and contains "continue running this plan".

### The exact triggering condition for 4.4 text conflict

| Copywriting/Area | Trigger conditions (introduced by code) | Which value conflicts with |
|---|---|---|
| `planNow` Show"Not started yet" | `blocked===0 && active===0 && done>0 && done<total` (`client.ts:1558` gives the bottom line) | Ring >0, phase meta `done/total` |
| phase card badge "Not started yet" | Same as above; `StageCard` uses `inProgress` instead of active count (`client.ts:1346-1350`) | phase meta `done/total` |
| Guide Next Step "There is no next step, this thing is done" | `blocked===0`, no pending, no itemless entry, `done<total` (`client.ts:1064-1068`) | Ring 0–99, `planNow` "doing" |
| Weighted "overall progress 100%" | `done + Σprogress(non-done) === total`（`plan.ts:1282`） | Ring <100, phase blocked/executing |
| phase bar filled | `done+active+blocked === total`（`client.ts:1646`） | Ring <100 (blocked is counted as reach) |
| Badge "Budget exhausted, you can continue running" | `phase='paused'` | Ring 100 (all done races) |
| Badge "Finishing" | `phase='integrating'` | Ring 100, `planNow` "It's all done" |
| Card disappears | `phase==='cancelled'` is filtered by `activeSessions` (`client.ts:2262`) | Canceltool promised "Cancel" |
| Card disappears (expires) | `phase` is changed to canceled by `serialisePlan` and then filtered | `stale:true` of `reconstructFromSession` |

---

## 5. List of similar problems (sorted by severity)

Severity definition:

- **P0**: Directly contradicting each other in the same user view, or incorrectly stating the final state/completion will mislead users to make decisions.
- **P1**: Two mutually exclusive values or texts appear on the same card/area, or the status is invisible/revivable, but Expand or a specific path is required to see it.
- **P2**: The caliber of the secondary area is inconsistent, or misleading in low-frequency conditions.
- **P3**: Styles/Properties/Dead Enums, currently does not affect user-readable conclusions, but will mask regression.

### P0

#### C1｜100% + "Finishing" + "All done" coexist (the main problem in the screenshot)

- Trigger: Allsubtask done, the result message has not yet been placed (`resultSeen=false`). `planPhase` returns `integrating` (`plan.ts:1377-1383`), and the ring is 100 (`client.ts:1475`) from `done/total`.
- evidence (E1, `integrating` scenario):
  - `100% · This plan 2/2 is done · All done · In the process of finishing`;
  - `data-state="done"`、`data-percent="100"`；
  - The card is still in the "In Progress" group and the group summary is "Incomplete 0 / Completed 2 (100% completion rate)".
- Judgment: The same card simultaneously claims "100% / all done" and "finishing up", even though `data-state` is judged done and the group is still judged incomplete. Ring, `planNow`, badge, and grouping each use different predicates (P1/P2/P3/grouping) with no shared invariants.
- Root cause correlation: T4 main cause; `percent` and `phase` have different sources, `done` dependency results are written as side effects.

#### C2｜Show "There is no next step, this matter has been completed" during execution.

- Trigger: `phase='executing'`, no blocked, no pending, but not done yet. Typical:
  - Single taskplan, the task `in_progress`;
  - All remaining task in a multi-task plan are `in_progress` at the same time (common when concurrency is ≤3).
- Code: `client.ts:1064` first looks for the pending or itemless entry; after it is not found, `client.ts:1067` is judged as false, `client.ts:1068` **unconditionally** returns `helpNextDone` "There is no next step, this matter has been completed".
- evidence (E1):
  - `executing-ring-0-weighted-100`: ring 0%, weighted 100%, badge "Doing", Guide currently "Doing T1", next step "**No next step, this thing has been completed**";
  - `executing-ring-50-weighted-100`: Ring 50%, badge "Doing", current "Doing T2", next step is also "No next step, this thing is completed".
- Judgment: This is a more direct "intermediate progress but Show final state" than C1: the same card is "doing" while announcing "this matter is completed". `helpNextDone` originally means "no next step and nothing to do", but the code treats it as a cover for "not all done".
- Impact: Single taskplan is one of the most common forms; any model Refreshpanel may see "Completed" during task execution.
- Relationship with the root cause: `nextText` implements a set of completion judgments (P4) by itself. It neither reads phase nor loop, which is another example of "multiple independent completion judgments".

#### C3｜Cancel final state is invisible and can be resurrected by a no-op update

- Trigger A (invisible): `cancelPlan` sets `record.phase='cancelled'` (`runtime.ts:1255-1275`), Dashboard executes `sessions.filter(phase!=='cancelled')` (`client.ts:2262-2264`) before grouping, so the canceled card does not appear in both groups.
- Trigger B (resurrection): `updateStatus` is called after cancellation; the function** unconditionally** executes `record.phase = planPhase(record.statuses)` (`runtime.ts:1209`), there is no `cancelled`/`done` final state guard, so the fully done plan changes back from `cancelled` `integrating`.
- evidence (E1):
  - `cancelled-hidden`: payload `phase='cancelled'`, render `hidden=true`, `groups=[]`, there is no "Cancel" on the page;
  - `cancelled-resurrected`: After canceling the last `update T1 done`, live `phase='integrating'`, 100%, the badge "is finishing", the card is visible; `reconstructFromSession` still returns `cancelled` (because the cancel event is absorbed), live is inconsistent with that after refreshing.
- Judgment: `cancelled` is neither an absorbing state nor a visible final state. The host's cancel tool description (`host.ts`) clearly states that "after cancellation, plan will be displayed as "Cancel" in the panel", which is contrary to the actual behavior.
- Impact: The user cannot see the results after canceling; the status before and after the refresh is reversed; the model may continue to update the already Cancelplan update.

### P1

#### C4｜100% + "If the budget is used up, you can continue running"

- Trigger: The last subtask is completed after the deadline. In the next round of `dispatchPlan`, first check `Date.now() >= deadline` (`runtime.ts:666-845`) and throw `TOTAL_TIMEOUT` to enter the budget branch; at this time, all statuses have been done, the non-done collection is empty, phase is still set to `paused`, and the error text still says "the remaining 0 items are left as unfinished...can continue".
- evidence (E1, `paused-100`): ring/weighted 100%, badge "Budget exhausted, can continue", `planNow` "all done"; playback is `done`.
- Judgment: 100% completed and "budget exhausted, can continue" are mutually exclusive; the same plan live and replay phases are different.
- External observability (E4, not verified): Normally `dispatchTool` sets phase to `done` (without await) on the same tick after the result append is successful, so this intermediate state usually does not span the event loop; **If the result message fails to be written** (append throws an error only warn), the phase will stop at `paused`, so that it can continue to be visible. This scenario is intercepted after directly calling `dispatchPlan`, but injection append fails, so it is marked as "Code reachability, external continuous visibility not verified".
- Suggestion: The budget branch must first determine "whether it is All done"; all done must not be set to paused.

#### C5｜Partially completed but Show“hasn’t started yet”

- Trigger: `done>0`, `active===0`, `blocked===0`, not all done yet. Commonly found in:
  - `executing` and the remaining items are pending (T1 done + T2 pending);
  - `paused` (budget resets unfinished items to pending).
- Code: `planNow` falls directly to "not started yet" (`client.ts:1558`) when there is no blocked or active; `StageCard` also falls to `phase.pending` (`client.ts:1350`) when there is no inProgress.
- evidence (E1):
    - `executing-partial-done`: 50%, `1/2 done`, but `now`/stage badge/Guide all currently say "not started yet";
    - `paused-partial`: 33%, `1/3 done`, `now`/stage badge/Guide still say "not started yet".
- Judgment: `planNow` does not have a "partially completed" file; it misjudges "not in progress" as "not started yet", which directly conflicts with 50%/33% and `1/2` and `1/3` on the same card.

#### C6｜Two "total progress" for the same card: ring vs weighted

- Trigger: `in_progress` or `blocked` with progress (especially 100). The ring only counts done/total; weighting includes these progress (`plan.ts:1282`), which is displayed as "overall progress (weighted) N%" (`client.ts:1711`) in the Expand area.
- evidence (E1):
  - `executing-ring-0-weighted-100`: ring 0%, weighted 100%, badge "Doing";
  - `executing-ring-50-weighted-100`: ring 50%, weighted 100%;
  - `blocked-ring-0-weighted-100`: ring 0%, weighted 100%, badge "stuck";
  - `blocked-ring-50-weighted-100`: ring 50%, weighted 100%;
  - `blocked-dispatch`: ring 33%, weighted 67% (done + blocked@100 + cascade blocked@0).
- Judgment: Both numbers are called "progress", and the measured difference can be up to 100 percentage points (0% vs 100%; and 50% vs 100%, 33% vs 67%); when "overall progress (weighted) 100%" and "stuck" and "doing" appear side by side, the user cannot judge which one represents completion. The label "weighted" only explains the algorithm, not the semantic differences, and there are no invariants that require the two to be consistent in the completion state.
- Note: This is not necessarily an "error", but it is a conflict of two calibers due to the lack of the same source of fact; T6 must decide to keep one, or explicitly rename the weighting to "input/workload" and prohibit calling it "overall progress".

#### C7｜phase bar is blocked and filled: ring 50% and phase bar 100%

- Trigger: When there is a blocked item, `reach=(done+active+blocked)/total`（`client.ts:1646`），blocked of `PlanStepper` is counted as "reach"; as long as `tone!=='pending'`, `width=reach` (`client.ts:1647`).
- evidence (E1):
  - `blocked-update`: ring 50%, stepper `data-width=100`;
  - `blocked-dispatch`: ring 33%, stepper `data-width=100`;
  - `blocked-ring-50-weighted-100`: ring 50%, stepper 100%.
- Judgment: The Show ring on the same card is half full, but the phase bar is completely full; the phase bar is a visual assertion of "stage completion", and `blocked` does not mean completed. Even if `reach` is interpreted as "reached", UI does not explain it and conflicts with the "complete" semantics of the ring.

#### C8｜subtask `in_progress` + progress 100%

- Trigger: tool allows `status=in_progress, progress=100`; `applyStatus` only checks 0..100, and will not change 100 of in_progress to done (`plan.ts:1034-1086`).
- evidence (E1):
  - `in-progress-100`: subtask row Show "doing" + "progress 100%", plan ring 0%, weighted 50%;
  - `executing-ring-0-weighted-100`: The same is true for single task, and the weighting is 100%.
- Judgment: subtask itself "doing + 100%" is inconsistent; plan layer appears "0% ring / 100% weighted". The tool description does not prohibit this combination, and the model can be legally written.
- Suggestion: The upper limit of progress of `in_progress` should be <100, or 100 automatic promotion done; one of the two must be chosen and consistent in schema/applyStatus/invariants.

#### C9｜`paused` When phase runs "doing" but phase gets stuck "hasn't started yet"

- Trigger: Budget pause resets unfinished items to pending, `done>0`; the tone of `planStageRows` is active as long as `done>0` (`client.ts:1509-1535`), while `StageCard` is only active when `inProgress`, otherwise idle (`client.ts:1339-1350`).
- evidence (E1, `paused-partial`): PlanOverview phase row state "working on"; StageCard badge "not started yet"; ring 33%; stepper width 33.
- Judgment: The same phase is judged as "in progress" and "not started yet" on the overview line and phase card respectively, both of which are inconsistent with "1/3 done". This proves that there are two sets of completion judgments for the phase layer (P5 and line tone).

#### C10｜The expired pending is serialized into canceled and the card disappears, which is inconsistent with the playback `stale:true`

- Trigger: `phase==='pending'`, `!record.dispatchedAt`, plan created more than 10 minutes ago (`runtime.ts:868-870`, `STALE_PENDING_MS` see `runtime.ts:79`). `reconstructFromSession` has been changed to return `phase='pending', stale=true` (`runtime.ts:1037-1046`), but its return object does not have `dispatchedAt`, and `serialisePlan` will still change it to `cancelled`; Dashboard filtering subsequently cancelled.
- evidence (E1, `stale-pending`): payload `phase='cancelled'`, `hidden=true`, `groups=[]`; `reconstructFromSession` for the same session returns `phase='pending'`, `stale=true`.
- Judgment: The playback layer thinks "this is expired and should prompt stale", but the serialization layer turns it into "already" and Hide; the two modules give opposite semantics to the same fact. The user cannot see this plan, nor can he distinguish between "never dispatch" and "already Cancel".
- Note: When the old plan is replaced by the new plan, `runtime.ts:1580` is also written as canceled, which is a real replacement; it is mixed with the stale 10-minute rule, further reducing the interpretability.

#### C11｜Downgrade planShow "There is no next step, this matter is completed"

- Trigger: planner failed/no routing → `plan=null,statuses=[],phase='degraded'`; Guide's `nextText` cannot find pending, and there is no itemless entry, `stats.total=0`, so it falls to `helpNextDone` "There is no next step, this matter has been completed".
- evidence (E1, `degraded`): Ring "—", `0/0`, badge "Arrangement failed", `now` "Not started yet", Guide next step "There is no next step, this matter has been completed".
- Judgment: The arrangement failed (there is no plan at all) but it said "This matter has been completed"; `0/0` and "Completed" are also mutually exclusive.
- Note: `degraded` is a low-frequency path, but it is clear that "the copywriting does not complete the semantics" and should be covered when repairing `nextText`.

### P2

#### When C12｜blocked and in_progress coexist, the two areas each say "now"

- Trigger: The same plan has blocked and in_progress at the same time.
- Code: `planNow` first determines blocked (`client.ts:1549`), and Guide's `workerText` first searches for in_progress (`client.ts:1030-1034`).
- evidence (E1, `blocked-and-active`): `now` "Stuck · T1", Guide's current "Quality Verification · T2" (in progress), ring 0%, weighting 20%, subtask T2 40%.
- Judgment: The user sees "Now stuck on T1" and "Now doing T2" on the same screen, which does not indicate that both can be established at the same time; different priorities lead to two "current" calibers. It is a secondary representation of multi-fact sources in the presentation layer.

### P3

#### C13｜0% of pending cartridges `data-state="active"`

- Trigger: The state of `PlanViz` only reads `percent===null`, `blocked>0`, `percent>=100` (`client.ts:1666-1671`), and does not read phase; `pending` and 0% falls to `active`.
- evidence (E1, `pending`): `data-percent="0"`, `data-state="active"`.
- Judgment: The visual/ARIA attribute marks "Not started yet" as active; the user-readable text is still "Not started yet", so it is listed as P3, but it proves that the "Status attribute" does not read phase either.

#### C14｜`planning` is a dead enumeration

- Trigger: `phaseTone`, locale, and host labels all contain `planning`, but all phase assignment points of `runtime.ts` do not have `planning` (grep evidence).
- Judgment: It is currently unreachable and does not constitute a user-visible conflict; but it will make the "state enumeration integrity" check mistakenly think that planning is reachable, which is a matrix blind area. If planning is added in the future, its constraints with percent/text must be defined at the same time.

### cross-reference (xref) (T4 has been confirmed, T5 has not been tested repeatedly)

- **X1｜done → integrating fallback**: `updateStatus` does not pass `resultSeen`, and executing a no-op update on done plan will return the phase to integrating; `done` is not an absorbing state. See T4 Report H3/F4.
- **X2｜Live and replay phase bifurcation**: memory `record.phase` takes precedence over replay `planPhase(statuses,resultSeen)`; `cancelled-resurrected` and `stale-pending` of this T5 are two instances of the same structure in the Cancel/stale scenario.

---

## 6. Hard constraints on repair (for T6 use)

T5 is not responsible for the fix, but the matrix gives the following acceptance constraints; any fix must make these constraints testable.

### 6.1 single selector

Use a function to derive **All** external facts from the same `statuses + event state`:

```text
derivePlanView(statuses, eventPhase, resultSeen) -> {
  done, total, percent, weighted,
  completion: 'empty' | 'not_started' | 'partial' | 'active' | 'blocked'
            | 'settling' | 'completed' | 'paused' | 'cancelled' | 'degraded',
  nowText, nextText, stageText, badge, group, terminal
}
```

It is prohibited to use independent conditions such as `done===total`, `percent>=100`, `stats.done>=total`, `inProgress` and other independent conditions to determine copywriting in `client.ts`.

### 6.2 must be added as an invariant (recommended I8–I12)

1. `ring === (total>0? round(done/total*100): null)` and `ring===100 ⇔ done===total`.
2. `phase==='done' ⇒ ring===100`；`phase==='integrating' ⇒ ring===100`；`ring<100 ⇒ phase∉{done,integrating}`。
3. If `ring===100` is used in `phase==='paused'`, it must be changed to `done` (or clearly output "Completed, budget not used" instead of "Can continue").
4. The "completion" semantics of `nowText/nextText/stageText` can only be produced by `completion==='completed'`; `nextText` must not return completion text when `done<total`.
5. `cancelled`/`done` is an absorbing state: `updateStatus`/`cancelPlan` must not change the phase back to a non-final state for the final state; or explicitly allow "recovery after cancellation" but have independent transition and UI prompts.
6. If `weighted` and `ring` are displayed at the same time, they must satisfy: `weighted===100 ⇒ (ring===100 or completion==='blocked' and explicitly stated)`; it is more recommended to only keep one "progress" and rename the other "investment".
7. `reach` must not count blocked as completed; phase entries must either be done/total, or marked as "reached" and separated from the ring.
8. The progress of `blocked` is unified: either frozen to the final progress (<100), or constant 100; `updateStatus` and dispatch failure/cascading must be of the same caliber.
9. The progress of `in_progress` must be <100; 100 automatically promotes done, or tool rejects.
10. The determination of stale by `serialisePlan` and `reconstructFromSession` must be consistent; it is not allowed to change pending to canceled in the serialization layer and then be filtered by UI.

### 6.3 The regression use case that must be retained

The 19 scenes of `scripts/scan-state-matrix.mjs` can be directly used as regressionbaseline. At least assert:

- `executing-ring-0-weighted-100`
- `paused-partial`: Single semantics such as `nowText`/stage badge must not be "not started yet"; they should be "Paused, 1/3 completed".
- `blocked-ring-*`: When the weighting is 100, the "overall progress 100%" cannot be achieved without explaining the stuck; or it cannot be weighted at all.
- `blocked-update`: stepper must not be 100 and ring 50; should use done/total or callout reach.
- `cancelled-hidden`/`cancelled-resurrected`: after cancellation, the card should be visible in the "Completed/Cancelled" group, or the tool description should be changed to "do not show it"; an update must not pull the phase back.
- `stale-pending`: The phase of payload and replay must be consistent; they cannot disappear silently.
- `degraded`: `nextText` must not be "There is no next step, this matter has been completed"; it should be "Arrangement failed, please retry/supplement information".

---

## 7. coverage, blind spots and unverified items

### 7.1 covered

- 4 kinds of subtask states × 3 All structure combinations (0, 1–99, 100) (n≤3 exhaustive + 12 types of deduplication).
- 7 user-visible areas: large ring, `data-state`, `planNow`, phase card, PlanOverview row/weighting, PlanStepper, Guide, group summary, subtask row.
- 8 phases: pending/executing/integrating/done/blocked/paused/cancelled/degraded; planning proves unreachable.
- 19 scenarios (including real dispatch, real cancel, real update, playback control; `stale-pending` and `degraded` are real function processing construction records).

### 7.2 blind spot

1. **The exact count of n>3 is not exhaustive**: Structure combinations are deduplicated according to predicates. In theory, n>3 will not produce a new `(phase, ring interval, weighted interval)` class, but a complete numerical enumeration is not done for each n. The same script can be extended for n=4..6 review.
2. **External persistent visibility of `paused-100` not verified**: Requires injection result message append fails, or captures an intermediate frame of the real dispatchTool; this report is marked E4.
3. **TurnCard is not rendered**: The script only renders the Dashboard main page; TurnCard (`client.ts:2394-2418`) does not filter canceled, and may be "already" in the session, causing the same page to behave differently in the main page and in the session. Not tested.
4. **Multi-session/Group Aggregation**: Only single session is tested; `MAX_LIVE_SESSIONS`, `groupTotals` of multiple plan groups are completed, and the mixing phase within the group is not measured.
5. **plan mode / not dispatch old plan is replaced**: canceled branch of `runtime.ts:1580` is not run separately; it overlaps with the semantics of stale and needs to be decided together at T6.
6. **Real browser CSS/animation**: React stub only verifies DOM text and `data-*`, but does not verify color, collapse animation, and narrow screen truncation.
7. **tool calling sequence**: `updateStatus` is a direct call and does not go back and forth through the model tool; but the parameters have the same origin as the `tool/call` playback, and the business function is consistent.

### 7.3 Unverified/unreproduced original statement

- The literal "Finishing in progress" in the screenshot does not exist in this repository/construct/git history (T4 has noted it); the actual locale is "Finishing in progress". If the screenshot is from another build, T5 cannot confirm it.
- U2 of T4 (uniqueness of screenshot trigger path P2a/P2b) is still the original dependency log; T5 does not repeat the inference.

---

## 8. Attachment: Reproduction and Verification

```bash
# Run All 19 scenarios + 12 class structure enum; exit code should be 0
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
node scripts/scan-state-matrix.mjs

# Keep only summary rows (one row per scenario JSON)
node scripts/scan-state-matrix.mjs | sed -n '/## full scene summary/,$p'
```

Each scenario in the script output contains:

- `payload`: phase/statuses/stats of real `plansPayload`;
- `replay`: phase/stale/statuses of `reconstructFromSession`;
- `dom`: `data-percent`, `data-state`, `pctText`, `nowText`, badge, phase card, weighted text, phase row, stepper width, subtask progress, Guide;
- `groups`: group summary;
- `hidden`: whether filtered by `activeSessions`.

Check points:

1. The `integrating` scene should have `pctText=100%`, `badge=Finishing`, `nowText=all done`.
2. `guide.next` of `executing-ring-50-weighted-100` should be "No next step, this thing is complete", and `nowText=Doing · subtask T2`.
3. `hidden=true`, `groups=[]` of `cancelled-hidden`; `phase=integrating`, `replay.phase=cancelled` of `cancelled-resurrected`.
4. `pctText=33%`, `nowText=not started yet`, `stageCollapses[0].meta=1/3 of `paused-partial` is done`.
5. `blocked-update` has `stepper[0].width=100` and `pctText=50%`.
6. `degraded` of `guide.next=No next step, this thing is done`, `pctText=—`.

---

## 9. Leave one sentence to main agent

The screenshot is not an isolated case: plugin implements "numeric completion", "phase completion", "copywriting completion", "phase bar completion" and "weighted completion" respectively, and the invariant is only checked inside stats. T5 has enumerated All 12-type structure combination and measured 19 scenarios, confirming 3 P0 (original screenshot, falsely claiming to be completed during execution, Cancel invisible/resurrectable), 8 P1; the repair must make all completion semantics derived from a selector, and use the joint invariant of §6.2 to "100% ⇒ "Zqx5qzx in progress copywriting is not allowed" and "incomplete done ⇒ completed copywriting is not allowed to be displayed" is locked.

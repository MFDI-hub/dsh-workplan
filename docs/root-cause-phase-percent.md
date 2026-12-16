# Root cause diagnostics: 100% and "Finishing" on the same card

- diagnostics objects: dsh-workplan **1.5.1**, HEAD `b0e0b76`
- diagnostics role: T4 defect analysis researcher
- diagnosticsDate: 2026-10-29
- The code locations are relative to `plugins/dsh-workplan/`
- evidence Level: **V** = real machine execution verification; **C** = code can be judged; **U** = not verified/deduced

> **Copywriting Verification (Important)**: There is no literal "Finishing in progress" in the current 1.5.1 source code and git history.
> The actual Chinese copy is "Finishing" (`src/client.ts:64`), and the copy on the model side is also "Finding"
> (`src/host.ts:26`). This report is processed according to semantic equivalence; if the screenshot literally says "finishing in progress",
> It is necessary to check whether the running build is consistent with the current source code (see §9 U1). This does not affect the root cause structure because
> 100% the exact same mechanism that goes hand in hand with closing copy.

---

## 0. Conclusion Summary

**One sentence**: 100% there is no miscalculation, and there is no mistake in writing "is finishing"; the mistake is that they come from
"Work item completion" and "plan life cycle" are two judgments with different granularities, but they are placed on the same card.
The same visual level; at the same time, the phase state machine allows `done` to roll back, and also allows "completed through update" All
subtask" This path will never reach `done`.

### 0.1 direct cause (V, confidence 0.95)

`serialisePlan` is delivered simultaneously in the same payload:

```text
phase: "integrating"
stats: { total: 2, done: 2, progress: 100 }
statuses: [ {T1, done, 100}, {T2, done, 100} ]
```

Each of the two rendering paths on the client takes half and does not verify each other:

- Ring/Percent: `percent = Math.round(stats.done / stats.total * 100)`
  （`src/client.ts:1475`）→ `100%`、`data-percent="100"`、`data-state="done"`；
- Status capsule: `t('phase.' + phase)` (`src/client.ts:1764`) → "Finishing".

Both appear in the same summary line of the collapse card (`Collapse` while Show `title/meta/badge`,
`src/client.ts:1167`), so they coexist on the same screen. There is no field inside the payload to express
"Are these two signals allowed to appear at the same time?"

### 0.2 Structural main reason (V/C, believe 0.9)

This is a problem of **two "completion" semantics sharing a progress axis**, not a single point of calculation error:

| signal | actual meaning | Define location |
|---|---|---|
| `percent` / ring | **Work item** completion level: subtask done / total | `src/client.ts:1475` |
| `phase` / capsule | **plan** life cycle | `src/plan.ts:1377-1383` |

`planPhase` defines `integrating` as "all work items are done, but plan is not done yet"
(`src/plan.ts:1379`). Therefore `100% + ending` is the inevitable output of this semantic model,
It's not an accidental calculation error. Designer documentation even explicitly wrote that this combination "is correct":

> An `integrating` plan (all subtask done) will make the ongoing grouping Show 100%,
> However, the group header still says "In Progress" and the card capsule still says "Finishing". This is correct:
> **Work item completed ≠ Plan completed**.
> —— `docs/status-grouping-ia.md:367`

Three structural issues are superimposed on the code layer:

1. **Phase does not have a single source of truth**: `serialisePlan` prefers `record.phase` and is bypassed if it exists
   `planPhase(statuses)` (`src/runtime.ts:868`); `record.phase` has 8 direct write points
   (See §4.3).
2. **No cross-field invariants**: `aggregateInvariantViolations` only checks
   `stats/departments` (I1–I7, `src/plan.ts:1312-1318`), not checked
   `percent ↔ phase`; the 1.4.3 fix report also explicitly exempts `record.phase` as
   "Not counting, no observable contradiction found" (`docs/fix-report-derived-counts-1.4.3.md:104`, §8).
3. **`done` is not an absorbing state, and the update completion path cannot reach `done`**:
   The only promotion point is after `dispatchTool` writes the result message (`src/runtime.ts:1414-1415`);
   `updateStatus` only recalculates `planPhase`, does not write the result, and does not promote (`src/runtime.ts:1209`).
   So "the last item done by update" will always stop at `integrating` (V, see §3 H3).

### 0.3 Key incentives (V, confidence 0.95)

`updateStatus` and `dispatchPlan` do not pass `resultSeen`** when recalculating phase:

- `src/runtime.ts:1209`：`record.phase = planPhase(record.statuses)`
- `src/runtime.ts:767`：`record.phase = planPhase(record.statuses)`

As a result, after the message has been placed and plan has been `done`, any update (even if the status has not changed, only adding
note) will return phase to `integrating`. Actual measurement:

```text
Playback (result message has been placed): done
Real-time cache (resultWritten=true): done
Real-time after an updateStatus: {"phase":"integrating","done":2,"total":2}
Same session replay: done
```

This explains why screenshots can persist, not just the final moment: live cache is rolled back,
Refresh/After restarting, the playback changes back to `done`. What the user sees is "100% before refreshing + ending.
After refreshing, it becomes Completed" flip.

### 0.4 presents incentives (V, confidence 0.85)

There are at least 9 locations of UI in the same plan that each judge "whether it is completed" (Card 6, Group Head 1, TurnCard
Boot 2, §4.4), including:

- `100%`、`2/2`；
- "All done" of `planNow` (`src/client.ts:1557`);
- Capsule "is finishing" (`src/client.ts:1764`);
- Grouping "in progress" (grouping logic `src/client.ts:2286`, group name `src/client.ts:21`);
- tone green (`integrating` and `done` are the same as `done`, `src/client.ts:977-982`);
- `data-state="done"`（`src/client.ts:1667-1674`）；
- Weighted "overall progress 100%" (`src/client.ts:1711`).

The design originally relied on "group name + capsule + subline" to disambiguate, but the group name is "in progress" and the capsule is "in completion".
The subline is "all done", the three labels themselves are all in progress tone, and the disambiguation fails.

**Conclusion**: The direct reason is that each of the two rendering paths takes half; the structural reason is that the two completion semantics share one
The progress axis and phase do not have a single source of truth and `done` can be rolled back/not reached by the update path; the incentive is
`resultSeen` is lost, result writing and promotion are coupled, and tag mood overlaps.

---

## 1. evidencebaseline

| item | value |
|---|---|
| pluginversion | `package.json` → `1.5.1` |
| Submit | `b0e0b76` |
| Run verification | Node `v26.9.0`, true `lib/runtime.js` + `lib/plan.js` + `client.js` |
| workspacestatus | Only T2's `scripts/repro-phase-percent-integrating.mjs` is not tracked; no plugin source code has been modified in this round |
| core file | `src/plan.ts`、`src/runtime.ts`、`src/client.ts`、`src/host.ts` |
| construct | `lib/*.js`, `client.js` and `src` are the same logical constructs (22:52 build) |
| Design basis | `docs/status-grouping-ia.md`、`docs/fix-report-derived-counts-1.4.3.md` |

**Boundary Statement**: This round is diagnostics, not a fix. All source code remains intact; T5 is responsible for changing the code and test.

---

## 2. Minimal recurrence of the phenomenon

Reproduction script for T2 (real build, no mock):

```bash
cd plugins/dsh-workplan
node scripts/repro-phase-percent-integrating.mjs
```

Output key points (`RESULT: PASS`, 3/3 fingerprints are consistent `76e136bdd1da5e34...`):

**Scenario A: Directly construct the payload of "Allsubtask done, result not yet received"**

```text
phase   = integrating
stats   = { total: 2, done: 2, progress: 100 }
statuses= [ {T1, done, 100}, {T2, done, 100} ]
```

DOM/copy rendered by the same payload:

```text
data-percent="100"
data-state="done"
100% · 2/2 · All done · Capsule: finishing
has100 = true, hasIntegrating = true, hasAllDone = true
```

**Scenario B: Update again after the result message has been placed**

```text
live  = integrating（done=2/2, progress=100）
replay= done
```

That is: for the same event stream, the memory view and the playback view give different phases.

**Key Interpretation**: 100% and "Concluding" each correspond to the real facts——
"All work items completed" and "plan has not yet completed the closing" - are not data corruption, nor are they Show errors.
The contradiction occurs when putting two facts in the same progress assertion.

---

## 3. Hypothesis verification record sheet

| ID | candidate hypothesis | Judgment method | Conclusion | Confidence |
|---|---|---|---|---|
| H1 | Progress and status come from dual data sources/two sets of independent judgments | Read the before and after codes of 1.4.3; track the input of `percent` and `phase`; construct payload comparison | **Established** (see below for precise expression) | 0.95 |
| H2 | Rounding results in 100% Show | Enumeration `total/done`; combined with `MAX_SUBTASKS=15`; measured weighting `stats.progress` | **Not true for screenshot ring**; there is another similar type of weighted caliber defect | 0.99 / 0.95 |
| H3 | Missing final state | Read `planPhase`/promotion points; test "update and set the last item to done" and "no-op update after done" | **Partially established** (`done` exists, but the update path cannot be reached and can be rolled back) | 0.98 |
| H4 | Copy semantic overlap | Render DOM; enumerate all completion judgments of the same card; compare design documentation | **Established** (presentation layer inducement) | 0.9 |
| H5 | Race/Cache Timing | Check whether `serialisePlan` spans `await`; compare with live/replay | **Not valid for screenshots**; only explains Refresh flip | 0.9 |
| H6 | 1.4.2's stats cache expired | Read 1.4.3 single derived code; reproduce stats and statuses consistency | **Not established** | 0.95 |
| H7 | This is design expectation, not defect | Read `status-grouping-ia.md` with existing test | **Partially true** (the design allows this combination, but does not support rollback/permanent stuck) | 0.9 |

### H1: Dual data sources/two sets of independent judgments - established (main reason)

It is necessary to distinguish between the two statements, otherwise misattribution will occur:

- **If it refers to the `record.stats` vs `record.statuses` dual source** of 1.4.2: **not true**.
  1.4.3 has been read and written by DeleteAll `record.stats`, `stats/statuses/departments` is read and written by the same
  `derivePlanSnapshot` output (near `src/runtime.ts:868`). T2 is recurring
  `stats.done=2` is exactly the same as both `status=done`, with no count drift.
- **If it refers to the two derived results of "percent view" and "phase view"**: **established**.
  `percent` read only `stats.done/stats.total` (`src/client.ts:1475`);
  `phase` read `record.phase` (cache, 8 write points) or
  `planPhase(statuses, resultSeen)`（`src/plan.ts:1377`）。
  The two do not share selectors, and there is no assertion that their combination is legal.

**Determinative evidence**: The same payload satisfies both `stats.done===stats.total` and
`phase==='integrating'`, and this is not a forgery - `planPhase` is correct for "all done but
The definition of `resultSeen=false`” is `integrating` (`src/plan.ts:1379`).
In other words, two views can be true at the same time at the **definition level**, and there is no such thing as "one of them is wrong"
Possibly. This is a structural reason, not a typographical error of some branch.

### H2: Rounding - not valid for screenshots; weighted caliber is another similar defect

**Ring/Percent is not true (Confidence 0.99)**:

- `MAX_SUBTASKS=15` (`src/plan.ts:14`, `src/plan.ts:558` mandatory), normal plan
  `total<=15`；
- Within `total<=15`, `round(done/total*100)=100` if and only if `done===total`:
  `14/15=93.33→93`, `13/14=92.86→93`, there is no "one item missing but Show 100";
- Enumeration `total<=500`, the first instance of "`done<total` but rounded to 100" is
  `199/200=99.5→100`; This is far beyond the plugin’s `MAX_SUBTASKS`.

Therefore, the 100% ring in the screenshot can only mean "all work items are indeed done", not a rounding artifact.

**The weighted "overall progress" is established, but the screenshot cannot be explained (confidence 0.95)**:

total)` (`src/plan.ts:1282`), blocked/in_progress
Weighted by its own `progress`. Actual measurement 11 done + 1 blocked:

| blocked progress | Weighted `stats.progress` | Ring `done/total` |
|---|---|---|
| 90 | 99 | 92 |
| 95 | 100 | 92 |
| 99 | 100 | 92 |
| 100 | 100 | 92 |

The same card will appear "ring 92% + overall progress 100% + stuck" - this is the real same kind defect, but
**Not the pair of screenshots**: As long as there is blocked, `planPhase` will return `blocked` first
(`src/plan.ts:1380`), the capsule will be "stuck", not "finishing"; as long as it exists
in_progress, phase is `executing`, and it will not be `integrating`. And
`phase==='integrating'` requires all items to be `done`, in which case the weighted value is exactly equal to 100,
No rounding is required. **Therefore H2 is logically excluded and is not the cause of the screenshot. **

Strictly speaking, if `record.phase` cache is already inconsistent with statuses (for example, blocked first, cache
unsynchronized), weighted 100 may also be collocated with `integrating`; but then the contradiction comes from cache being out of sync
(H1/H3), not the rounding itself. H2 can only explain fights with the same card numbers such as "ring 92% + weighted 100%".
Can't explain "100% + finishing".

### H3: The final state is missing - partially true, and it is "unreachable/unsustainable" that is more serious than "missing"

Judgment is divided into three levels:

1. **"No done state" - not true. **
   `planPhase` has `done` branch(`src/plan.ts:1379`); `dispatchTool` in result message
   Set `record.phase='done'` (`src/runtime.ts:1414-1415`) when the writing is successful and All done.
   Both T2 replay and my experiments got `done`.

2. **"The update completion path cannot reach done" - established (V). **
   The status enum for `dsh_workplan_update` contains `done` (`src/host.ts:92`), but
   `updateStatus` only does `record.phase = planPhase(record.statuses)`
   (`src/runtime.ts:1209`), **Do not write the result message, do not set `resultWritten`, and do not promote
   `done`**. Actual measurement changed the last item from `in_progress` to `done`:

   ```text
   Before update: {"phase":"executing","stats":{"total":2,"done":1,"progress":75}}
   After update #1: {"phase":"integrating","done":2,"total":2}
   After update #2: {"phase":"integrating","done":2,"total":2,"resultWritten":false}
   ```

   Two consecutive reads are `integrating`, not a transient window. As long as main agent is no longer called
   `dispatch`, this plan will always stop at 100% + and is finishing. This is **the state machine is missing an edge**:
   The only promotion edge of "all subtasks completed" → "plan completed" is tied to the result writing of dispatch.

3. **"done can be maintained" - not true (V). **
   Any update after `done` (including no-op with unchanged status) will be recalculated to
   `integrating`：

   ```text
   Playback (result message has been placed): done
   Real-time cache (resultWritten=true): done
   After one updateStatus(T2 done→done, only note): integrating(done=2/2)
   Same session replay: done
   ```

   That is, `done` is not an absorbing state, and update is not idempotent: an update that does not change the state changes the phase.
   This directly violates the monotonicity that the "final state" should have.

**Conclusion**: The "state does not exist" part of H3 is wrong; "the final state cannot be reached by the update path, and cannot
The "Keep" part is right, and it's the key to changing the screenshot from a "short-term ending" to a "long-lasting contradiction."

### H4: Copy semantic overlap - established (presentation layer inducement)

Copywriting and visuals tested on the same card:

| location | value | Basis |
|---|---|---|
| ring heart | `100%` | `src/client.ts:1475` |
| count | `2/2` | `src/client.ts:1468` |
| Vice line now | "It's all done" | `src/client.ts:1557` |
| capsule | "Finishing" | `src/client.ts:1764` + `src/client.ts:64` |
| Group | "In progress" | `src/client.ts:2286` |
| tone | green `done` | `src/client.ts:977-982` |
| DOM state | `data-state="done"` | `src/client.ts:1667-1674` |
| Details | "Overall progress (weighted) 100%" | `src/client.ts:1711` |

Design documentation has identified the risk of "integrating plan being misread as completed"
(`docs/status-grouping-ia.md:767`), the mitigation method is "the group leader is clearly in progress, the capsule is being finalized,
The deputy line is fully completed instead of completed, and the group name is next to the ring 100%." But the actual label is:

- "It's all done" - perfecting tone;
- "Finishing" - Progressive mood, but juxtaposed with 100%;
- "In progress" - the name of the group, not a 100% explanation;
- Green + `data-state=done` – completes the visual.

These labels do not clearly divide "work item completion" and "plan life cycle" into two axes. Instead, they are both on
In the same semantic field, it says "completion/ending". So H4 is not a simple wording problem, but a lack of **presentation layer
Separate the two axes**, which are inducers and amplifiers.

### H5: Race/caching timing - not valid for screenshots

`serialisePlan` in a synchronous call:

1. Get `stats` and `statuses` from the same `derivePlanSnapshot(statuses)`;
2. Take `phase` from the same `record`;
3. There is no `await` in the middle and no second read session event.

Therefore, there is no race condition within the payload between "the time when stats is read" and "the time when phase is read";
It outputs two facts at the same time. **The screenshot is not caused by cross-request timing. **

But live and replay are indeed two sets of sources:

- live: `record.phase` (cache, may be rolled back by update);
- replay：`planPhase(statuses, resultSeen)`（`src/runtime.ts:1028`）。

This explains the flip of "integrating before refreshing, done after refreshing", not "why it can be done at the same time"
100% + Finishing”. H5 can only explain the reproducibility problem, not the contradiction itself.

**Supplement**: Place `integrating` (`src/runtime.ts:767`) at the end of `dispatchPlan` and
`dispatchTool` set `done` (`src/runtime.ts:1415`) without `await`/IO，HTTP
Polling is almost impossible to insert into this microtask window. Therefore, the path of "caught by 4s polling at the final moment"
Observability is low in the normal dispatch process (C, confidence 0.8); what is truly persistent is
update completes the path (H3-2) and rolls back after done (H3-3).

### H6: 1.4.2 stats cache —— Not true

- 1.4.3 has been written/read by DeleteAll `record.stats`, `stats` is derived from `statuses` each time
  （`docs/fix-report-derived-counts-1.4.3.md` §5.1）；
- In the T2 recurrence, `stats.done=2` is consistent with the two done states, and there is no "count drift" of the old cache;
- There are only comments left in `grep 'record.stats'` in the current source code.

If the screenshot is from an old build that has not been restarted, then check version first (1.4.3 §9 explicitly requires restart),
However, the current 1.5.1 source code itself can reproduce the same 100% + finishing combination, so it is not needed and should not be
Attribute the reason to 1.4.2's stats cache. **Don't assume that an old fix for the same problem is the cause of this one. **

### H7: This is the design expectation - partially true, but not enough to deny defect

Design documentation does define `100% + closing` as correct (`docs/status-grouping-ia.md:367`),
The existing test has also solidified this:

- `tests/workplan-budget-pause.test.ts:159` After all assertions are completed
  `phase==='integrating'`；
- `tests/plan.test.ts:297` asserts `planPhase(allDone)==='integrating'`.

So "as long as Allsubtask done, phase should be integrating" is the **current design contract**,
Not to implement drift. Just forcibly changing `percent===100` to `phase==='done'` will break
The semantics of `integrating` will also cause the above test to fail.

But the design contract only covers:

> All work items have been completed, and plan is waiting for main agent to finish (the results have not yet been placed).

It **does not cover**:

- `done` is then called back to `integrating` by no-op update;
- The last item is completed through update, and no result is ever written, so it always stops at `integrating`;
- After `done` cancel becomes "100% + Cancel";
- Live/replay gives different phases before and after refreshing;
- The same card appears both Ring 92% and Weighted 100%.

Therefore, H7 explains "why this combination is allowed", not "why this combination lasts, why
Will it go back? Why does the user read it as a contradiction?" Repair cannot just change one judgment, it must be decided at the same time
**One axis or two axes**, and complete the state machine and invariants.

---

## 4. Main cause link

### 4.1 Semantic layer: two "completions" share a visual slot

| question | answer |
|---|---|
| What is 100% done? | Subtask completion degree (done/total), excluding plan closing |
| "Finishing" means what is unfinished? | plan life cycle: the results have not been summarized/placed yet |
| Definition of `integrating`? | All subtask done, plan not yet done (`src/plan.ts:1379`) |
| Can both be true at the same time? | can, and by definition must be true at the same time |
| How will users read it? | 100% and "Finishing" for the same card = conflict on the same progress axis |

This is not a "number error" or a "copywriting error", but a misplacement of semantic granularity: changing a 0-100
Work item completion degree, and a life cycle enumeration, are placed adjacent to the same summary line, and both use
"Finishing/ending" wording. The design documentation tries to use "group in progress + finishing + overall completed" to disambiguate,
But these three labels are still saying the same thing, and users have no reason to interpret them as two axes.

### 4.2 data layer: one original source, three phase output paths, zero cross-field constraints

```text
record.statuses
  ├─ derivePlanSnapshot ──> stats ──> percent (calculated for each payload)
  └─ statuses ──> planPhase(statuses, resultSeen) ──> playback phase
record.phase (cache, 8 write points)
  └─ serialisePlan: phase = record.phase ?? planPhase(statuses)
        └─ Note: fallback does not pass resultSeen
```

Three phase output paths:

1. **cache takes precedence**: `record.phase` is used directly once it exists (`src/runtime.ts:868`);
2. **Serialization fallback**: `planPhase(statuses)`, do not pass `resultSeen`, all done
   Must be `integrating`;
3. **Playback**: `planPhase(statuses, resultSeen)`, when the result message has been placed, it is `done`
   （`src/runtime.ts:1028`）。

The three paths are not required to be consistent, and there is no assertion that they are consistent. percent has two calibers:

- Ring: `stats.done/stats.total`;
- Details: `stats.progress` (weighted).

I1–I7 of `aggregateInvariantViolations` only cover `stats/departments`
(`src/plan.ts:1312-1318`), and the comment states that the production path does not call it because "pure derivation is self-consistent".
This statement is true for the inner part of count, but not for the union of count and phase - phase is not a pure derivation,
It's cache + multi-writer.

### 4.3 State machine layer: `done` is not an absorbing state, and the promotion side is tied to the side effect

8 direct write points for `record.phase`:

| OK | write | trigger |
|---|---|---|
| `src/runtime.ts:717` | `'executing'` | dispatch start |
| `src/runtime.ts:767` | `planPhase(statuses)` | dispatch main loop ends |
| `src/runtime.ts:803` | `'paused'` | total budget exhausted |
| `src/runtime.ts:837` | `cancelled` / `blocked` | catch convergence |
| `src/runtime.ts:1209` | `planPhase(statuses)` | updateStatus |
| `src/runtime.ts:1244` | `'cancelled'` | cancel (running branch) |
| `src/runtime.ts:1263` | `'cancelled'` | cancel (idle branch) |
| `src/runtime.ts:1415` | `'done'` | The result message is written successfully and All done |

Key gaps in state transfer:

```text
allsubtask done
   ├─ Via dispatchTool: write result message → resultWritten=true → phase='done' (1414-1415)
   ├─ via updateStatus: phase=planPhase(statuses) → 'integrating' (1209)
   │ └─ No result writing, no resultWritten, no subsequent promotion
   └─ Via cancelPlan: phase='cancelled' (1263), even if All done
```

- **Only promotion edge**dependency Side effect of `dispatchTool` (writing result message). This is not a state machine transfer,
  It is "Change the field after the tool call is completed"; the result of writing failed (`src/runtime.ts:1405-1410`
  The try/catch only warn) will not be promoted, and the phase will stop at `integrating`.
- **No downgrade protection**: `updateStatus` will be used unconditionally when calling `done` plan again
  `planPhase` overrides; and `planPhase` does not know `resultSeen`, so it must return
  `integrating`。
- **cancel without completion check**: `cancelPlan` Both branch write `'cancelled'` unconditionally
  (`src/runtime.ts:1244/1263`), even if statuses are all done.

Therefore `done` is neither "can only enter but cannot exit" nor "can be reached from all completion paths".
These two points are structural at the state machine level and cannot be repaired by the display layer.

### 4.4 Presentation layer: The same plan 9 independent judgments of "complete"

These 9 places are distributed in 3 rendering surfaces; they are each judged from the same payload, so it is possible to give
Conflicting signals:

| # | in front of | location | Basis for judgment | output |
|---|---|---|---|---|
| 1 | card | `PlanViz` Ring/Percent | `stats.done/stats.total` | `100%`、`data-state="done"` |
| 2 | card | `planNow` | `counts.done===counts.total` | "It's all done" |
| 3 | card | capsule | `phase` | "Finishing" |
| 4 | Group leader | Group | `phase==='done'` | `integrating` → "in progress" |
| 5 | card | `phaseTone` | `phase` | `integrating` → green `done` |
| 6 | card | `PlanOverview` | `stats.progress` (weighted) | "Overall progress (weighted) 100%" |
| 7 | TurnCard boot area | `workerText` | `stats.done>=stats.total` | "It's all done" |
| 8 | TurnCard boot area | `nextText` | `stats.done>=stats.total` | "No next step, completed" |
| 9 | Card Expand area | phase line `stateText` | Benphase `done===items.length` | "It's all done" |

（1 `src/client.ts:1475`、`:1667-1674`；2 `:1557`；3 `:1764`；4 `:2286`
(Group name `:21`); 5 `:977-982`; 6 `:1711`; 7 `:1040`; 8 `:1067`; 9 `:1349`.
`TaskBars` and `TurnCard` reuse the same percent+phase in `src/client.ts:2214/2231/2397`
Collocation mode.)

There are no shared selectors or state objects. Each time a rendering surface is added, there is an additional set of "completion" judgments;
Only one of the screenshots (SessionCard or TurnCard) may be seen first.

---

## 5. Matching between trigger path and screenshot

| path | mechanism | Is it durable? | evidence | Match the screenshot |
|---|---|---|---|---|
| **P2a** | The last item is set to done by `dsh_workplan_update`; updateStatus only goes to integrating, no result is written/no promotion | Persistent (still integrating after refresh, because playback also has no resultSeen) | **V**（`/tmp/t4-manual-done.mjs`） | **Maximum**: 100% + is being finalized and can exist indefinitely |
| **P2b** | plan has been done, and any subsequent update (including no-op) will be overwritten with `planPhase` as integrating | live is persistent; playback becomes done (flip) after refreshing | **V**（`/tmp/t4-phase-regress.mjs`） | **High**: Can explain "there is a contradiction before refreshing, but it is normal after refreshing" |
| **P3** | dispatch is fully done, but the result message append fails/the process exits between 767 and 1415; `resultWritten=false`, never promoted | Persistent (playback also integrating) | **C** (try/catch of `src/runtime.ts:1405-1415` only warns) | Medium: Requires session log confirmation |
| **P1** | The end of the dispatch main loop sets integrating (767), and then 1415 sets done | Micro task window, HTTP polling is almost invisible | **C** (no await/IO between lines) | Low: It is difficult to intercept the normal process |
| **P4** | Completed plan was canceled; cancelPlan is written unconditionally canceled | durable | **V**（`/tmp/t4-cancel-100.mjs`） | Not a screenshot (would Show"Cancel"), but the same structure |
| **P5** | catch is written paused/blocked after all done | depends on path | **U** (code deduction, not executed) | Low: Exception timing required |

**Screenshot most likely corresponds to P2a or P2b**:

- If plan in the screenshot is "subtask is checked item by item by main agent and then the update is completed", and it has never been updated again.
  dispatch, it is P2a - 100% + is ending and will always exist, Refresh will not disappear;
- If plan in the screenshot is dispatched first and then updated (for example, evidence is added),
  It is P2b——live Show contradiction, restored after refresh done;
- Neither requires the coincidence of the "ending moment" nor the need for rounding.

This also corrects an inference of T3: the ending window of `runtime.ts:767→1415` is in normal dispatch
The process is too narrow to explain a stable screenshot; what is truly stable is the update path.

---

## 6. List of similar questions

"Similar" is defined as: **Two or more completion signals come from different derivation/judgments, lacking joint constraints,
Therefore, they can be established simultaneously and contradict each other. **

| # | phenomenon | evidencelevel | Description |
|---|---|---|---|
| S1 | live=`integrating` vs replay=`done` | **V** (T2 scene B) | The same event stream, the two phase sources are inconsistent; Refresh flip |
| S2 | done after no-op update → `integrating` | **V**（`/tmp/t4-phase-regress.mjs`） | Final state fallback + update non-idempotent |
| S3 | Ring 92% vs weighted “overall progress” 100% | **V**（`/tmp/t4-weighted.mjs`） | 11 done + 1 blocked@95; two percentages, two sets of calibers |
| S4 | 100% + "Cancel" | **V**（`/tmp/t4-cancel-100.mjs`） | cancel unconditionally override done |
| S5 | 100% + "in progress" + green + `data-state=done` | **V**（T2 DOM） | Group/hue/DOM and numbers are judged separately |
| S6 | "Everything is done" + "Finishing is in progress" same card | **V**（T2 DOM） | Direct juxtaposition of copywriting layers |
| S7 | phase "It's all done" + plan "It's finishing" | **C**（`src/client.ts:1349`） | Stage completion and plan completion have different granularities |
| S8 | The visible text of the model is "Finishing" + stats 100 | **C**（`src/host.ts:26`） | The model will also receive conflicting signals, which may affect subsequent decisions. |
| S9 | Result write failed → integrating forever | **C**（`src/runtime.ts:1405-1415`） | Side effects of promotion dependency, only warn if failed |
| S10 | 100% + paused/blocked (catch path) | **U** | In the code, catch does not check all done; whether it is reachable has not been verified. |
| S11 | TaskBars/TurnCard peer percent+phase | **C**（`src/client.ts:2214/2231/2397`） | The same collocation mode is copied to multiple rendering surfaces |

**Common mode**: Each phenomenon can be found separately with a "local patch" (such as "no update after done",
"check all done when canceling", "weighted change caliber"), but the root cause is the same set of structures: **Complete signal is not available
Single source of truth, and no joint invariants**. Only the copywriting of S6 is repaired, S1/S2/S4 are still there; only the phase is repaired
State machines, rings and weighting may still fight. Repair must be systematic.

---

## 7. Relationship with 1.4.3 repair: Why does "similar problem recur even after repairing it"

The root cause of 1.4.3 is the dual source of `record.stats` and `record.statuses`. The repair method is
`derivePlanSnapshot` Single derived + I1–I7 invariants. This time it’s not regression for 1.4.3, but
1.4.3 **Clearly left next round**:

> `record.phase` (planphase) | cache, but with compensation... | **Non-count**, no observable contradiction found;
> Reserved as a design note (see §8)
> —— `docs/fix-report-derived-counts-1.4.3.md:104`

> `record.phase` is still a cache field...it does not participate in any counting. If you want to give phase in the future, do the same
> Processing can be used as an independent improvement item in the next round.
> —— Same as above §8 Article 4

The problem lies in the exemption criteria: "Does not participate in counting" does not equal "Does not participate in completion semantics". phase is indeed not
A number, but it is rendered into capsules, groups, tones, and is the main signal for users to judge whether it is "done or not".
1.4.3 restricts the invariant to `stats/departments`, so:

- Counting is internally consistent (I1–I7 all pass);
- Any combination of count and phase is possible (no I8+);
- The mutation test only mutates the count, which cannot stop this time regression;
- The existing test also solidifies `integrating` as expected (`tests/workplan-budget-pause.test.ts:159`,
  `tests/plan.test.ts:297`), so that the crude modification of "changing 100% directly to done" will fail.

**This is exactly the mechanism of "recurrence of similar problems"**: 1.4.3 What is repaired is the "digital source of fact", and the repair is not "completed"
Semantic source of truth”. When the presentation layer treats phase as a completion signal, phase becomes the second source of truth.
Only it's not called stats.

---

## 8. Fix constraints and acceptance suggestion (given to T5)

> This section is a constraint derived from the diagnostics conclusion, not a fix that has been implemented. T5 needs to be on "one axis" and
> Make product decisions between the "two axes", and then align the code, test, and copywriting at the same time.

### 8.1 Single Presentation Source of Truth

It is recommended to introduce a pure function (name example, not mandatory):

```text
derivePlanPresentation(record) -> {
  percent, // unique external percentage
  phase, // is the only external life cycle
  completionLabel, // "subtask 2/2" or "plan completed"
    badgeLabel, // "Finishing" / "Completed" /...
  group, // in progress / completed
  tone,               // active / done / blocked / warn
  weightedPercent? // If retained, it must be clearly marked as another caliber
}
```

Constraints:

- All rendering surfaces (SessionCard, TaskBars, TurnCard, phase row, host text) only consume
  This object is no longer completed using `stats.done/total` or `session.phase` respectively;
- `phase` If cache is retained, it must be recalculated/verified by the same function every time it is serialized, or directly Delete
  cache, instead derived from `statuses + resultWritten + paused/cancelled/degraded`;
- If `percent` and `weightedPercent` exist at the same time, the two calibers must be clearly marked on UI.
  You can't call one "progress" and the other just "overall progress" to make users think they are the same thing.

### 8.2 requires new joint invariants

Beyond I1–I7 add at least:

| ID | invariant | purpose |
|---|---|---|
| I8 | `phase==='done' ⇒ percent===100` and `weightedPercent===100` | The completion state cannot be Show unfinished number |
| I9 | `percent===100` must not be juxtaposed with badges with **progressing tone** such as "Finishing/In Progress"; if 100% is retained, it must be clearly marked as "Subtask Completion", and the badge reads "Work Item Completed · To be summarized" | It is forbidden to contradict each other on the same axis |
| I10 | `phase` is monotonic: `done` is an absorbing state; only explicit reopen/resume (with reason) can leave; `updateStatus` is idempotent (done→done does not change phase) | Anti-S2 |
| I11 | The same event stream: `live.phase === replay.phase` | Anti-S1 |
| I12 | `cancelled/paused/blocked` must not be collocated with `percent===100` unless UI is explicitly marked as "Cancel/paused after completion" and explains why | Anti-S4/S10 |
| I13 | When `percent===100`, `planNow`, phase row, workerText, nextText must use the same completion semantics as the main badge | Anti-S5–S7 |

**Note**: I9 is not "100% must equal done". If the product decision loop represents work item completion,
Then it can 100% exist legally, but the badge/copywriting must be replaced by the expression of two axes; if the product decides to express the ring
plan progress, then `integrating` should Show ≤99, 100% only appears in done. **You can only choose between two
One and cannot be mixed as they are now. **

### 8.3 state machine fix (equally important as rendering fix)

1. **Unified promotion function**: `markAllDoneIfNeeded(record)` is composed of `updateStatus` and
   `dispatchTool` is shared; when statuses are all done, either write the result and concatenate done, or
   Set a clear `awaiting_result` substate, and cannot stop at the semantically ambiguous `integrating`.
2. **Remove `resultSeen` and lose**: `updateStatus` and `dispatchPlan` when recalculating phase
   Must be passed in `record.resultWritten` (or uniformly read by `derivePhase(record)`),
   Can no longer use default `false`.
3. **`done` absorbing state**: `updateStatus` for `phase==='done'` plandefault no-op
   (Unless `reopen:true` is explicitly specified and the reason is recorded); a catch-up cannot be allowed to push plan back to the end.
4. **Result writing and promotion decoupling/atomization**: When the result append fails, the phase cannot stop silently
   `integrating`; at least mark `degraded` and give a visible error, or retry.
5. **cancel protection**: When All done, cancel should be rejected, or converted to "Completed (Cancel remarks)",
   Cannot appear 100% + already Cancel.
6. **Playback from the same source**: `reconstructFromSession` uses the same one as live
   `derivePhase(record)`; the fallback of `serialisePlan` also needs to pass `resultSeen`.

### 8.4 test suggestion

**Added end-to-end/contract test** (don’t just test pure function):

1. **golden payload**: `integrating` all done → Assert that the rendered object satisfies I8–I13;
2. **no-op update** after done: phase is still done, percentage 100, and "Finishing" no longer appears;
3. **update completes the last item**: either done (and writes the result), or explicit
   `awaiting_result` + non-progressive mood badge; cannot stop integrating without prompt;
4. **cancel after done**: does not appear 100% + has Cancel;
5. **result append failed**: phase must not be silently integrating; assert visible error/degradation;
6. **11 done + 1 blocked@95**: The difference between the assertion ring and the weighted caliber is clearly marked, or the caliber is unified;
7. **live/replay parity**: The same event stream phase is the same;
8. **DOM Assertion**: The same card cannot appear `100%` and "Finishing" at the same time (unless 100% is
   It is clearly marked as "Subtask Completion" and the badge is "To be summarized" and other non-progressive tone).

**Modify existing test**:

- `tests/workplan-budget-pause.test.ts:159` and `tests/plan.test.ts:297` currently
  Think of `integrating` as "the correct phase after all done". The fix should instead assert **Present Contract**
  (Union relationship of percent, badge, group) instead of just asserting raw phase; otherwise the old
  Being "right" blocks the new contract.
- Add mutation test: manually change `phase` to `done` but percent is not 100, change percent
  Change it to 100 but badge is still progressive and the invariant checker must fail.

### Note that 8.5 takes effect

- After modifying `src/*.ts`, `npm run build` is required to generate `lib/*.js` and `client.js`;
- `lib/*.js` has been loaded when the install instance is started, **requires restart DSH or reloading the web profile**
  to take effect (similar precautions for 1.4.3 §9);
- If the screenshot literally says "Finishing in progress", first check and run the build version, and then talk about repair verification (U1).

---

## 9. Confidence and unverified boundaries

| Conclusion | Confidence | Basis |
|---|---|---|
| Direct reason: payload contains integrating and 100% at the same time, and the client renders them separately. | 0.95 | Code + T2 DOM |
| Structural main reason: two perfect semantics share the same axis | 0.9 | Code + Designdocumentation + Reproduction |
| The update completion path cannot be reached done | 0.98 | V（`/tmp/t4-manual-done.mjs`） |
| done can be rolled back by no-op update | 0.98 | V（`/tmp/t4-phase-regress.mjs`） |
| Rounding is not the reason for screenshot ring 100 | 0.99 | MAX_SUBTASKS + enumeration |
| Weighted caliber is another of its kinddefect | 0.95 | V（`/tmp/t4-weighted.mjs`） |
| Copywriting/tone/grouping are presentation triggers | 0.85 | DOM + design documentation; user perception is inferred |
| live/replay flip | 0.95 | T2 scene B |
| The specific trigger path of the screenshot is P2a or P2b/P3. | 0.5 | Missing session log/timestamp, unable to unique OK |

**Unverified item**:

- **U1 (copywriter/version)**: Currently, neither repository nor git history has "Finishing in Progress". If the screenshot literally looks like this,
  The running build may not be the current 1.5.1; main agent is required to check the screenshot source, build time, and whether it is restart.
  The root cause structure is not affected, but "which version" affects the fix verification.
- **U2 (specific trigger)**: It is impossible to determine which one of P2a/P2b/P3 the screenshot corresponds to based on the code alone; required
  session log (time of last update/dispatch, whether result message has been written, phase change history).
- **U3 (Exception path)**: P5 (catch writes paused/blocked after all done) and P3
  "The process exited between 767 and 1415" only performed code deduction and did not construct a real runtime fault.
- **U4 (User Perception)**: Reading 100% as "plan completed" is a user-side interpretation; design documentation believes that users
  Should be able to be disambiguated by group name/capsule. This report believes that the tone of the label is not enough to disambiguate, but this is a product judgment,
  Not a pure code fact.
- **U5 (Design Decision)**: Does the ring represent "work item completion" or "plan progress", currently documentation
  There are two statements (`status-grouping-ia.md:367` clearly says that the work item is completed ≠ the plan is completed,
  But UI still juxtaposes the two). T5 must make this decision first, otherwise any "fix" will just be a different
  Contradiction.

---

## 10. A direct explanation of the screenshot (a paragraph)

All plans for subtask have been `done` (so ring/count Show 100%, 2/2, `planNow` Show
"It's all done"), but plan `phase` is still `integrating` (the results have not yet been integrated, or `done`
is later recalculated back to `integrating` by an update, or the last item is set to done by update and never
dispatch writes the result). The card ring only reads `stats`, the badge only reads `phase`, both are in the same header,
So "100% + finishing" appeared on the same screen. 100% and "in the process of finishing" are both true; the contradiction comes from
They are treated as two assertions on the same progress axis, and the code has neither cross-field invariants nor guarantees
Monotonicity/reachability of `done`.

---

## Appendix A: Commands and Output

### A.1 T2 Master Recurrence (Permanent Script)

```bash
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
node scripts/repro-phase-percent-integrating.mjs
```

Key output:

```text
RESULT: PASS
stability: 3/3 ...
planviz: data-percent="100" data-state="done"
text: 100% · 2/2 · All done · Finishing
```

### A.2 no-op update fallback after done (T4 temporary script)

```text
Playback (result message has been placed): done
Real-time cache (resultWritten=true): done
Real-time after an updateStatus: {"phase":"integrating","done":2,"total":2}
Same session replay: done
```

### A.3 update completion path will never be promoted (T4 temporary script)

```text
Before update: {"phase":"executing","stats":{"total":2,"done":1,"progress":75}}
After update #1: {"phase":"integrating","done":2,"total":2}
After update #2: {"phase":"integrating","done":2,"total":2,"resultWritten":false}
```

### A.4 cancel after done (T4 temporary script)

```text
Before cancellation: {"phase":"done","done":2,"total":2}
After cancellation: {"phase":"cancelled","done":2,"total":2,"percent":100}
```

### A.5 Weighted vs Ring (T4 Temporary Script)

```text
11 done + 1 blocked@90 {"done":11,"total":12,"weighted":99,"ring":92}
11 done + 1 blocked@95 {"done":11,"total":12,"weighted":100,"ring":92}
11 done + 1 blocked@99 {"done":11,"total":12,"weighted":100,"ring":92}
11 done + 1 blocked@100 {"done":11,"total":12,"weighted":100,"ring":92}
```

> The T4 temporary script is located at `/tmp/t4-*.mjs` and is short-lived; T5 and key scenarios should be solidified as
> permanent tests under `tests/` instead of depending on `/tmp`.

---

## Appendix B: Code Reading Map

| focus | location |
|---|---|
| subtask/stage upper limit | `src/plan.ts:14`、`src/plan.ts:423/455/558` |
| Aggregation and weighting | `src/plan.ts:1235-1282` |
| Invariants (count only) | `src/plan.ts:1312-1318` |
| phase purefunction | `src/plan.ts:1377-1383` |
| payload assembly / phase cache priority | `src/runtime.ts:868` |
| dispatch end setting integrating | `src/runtime.ts:767` |
| budget pause | `src/runtime.ts:803` |
| catch convergence | `src/runtime.ts:837` |
| updateStatus is recalculated (resultSeen is lost) | `src/runtime.ts:1209` |
| cancel unconditionally cancelled | `src/runtime.ts:1235-1272` |
| Results are written with done promotion | `src/runtime.ts:1404-1416` |
| Playback (using resultSeen) | `src/runtime.ts:926-1030` |
| percent calculation | `src/client.ts:1475` |
| planNow "It's all done" | `src/client.ts:1557` |
| PlanViz state/data-percent | `src/client.ts:1667-1674` |
| weighted overall progress | `src/client.ts:1711` |
| capsule | `src/client.ts:1764` |
| Group | `src/client.ts:2286` |
| Model side phaseLabel | `src/host.ts:26` |
| Existing integrating assertion | `tests/workplan-budget-pause.test.ts:159`、`tests/plan.test.ts:297` |
| 1.4.3 phase exemption | `docs/fix-report-derived-counts-1.4.3.md:104`、§8 |
| Design documentation recognizes the combination | `docs/status-grouping-ia.md:367`、`:149`、`:767` |

## Appendix C: Second round of independent review (T4, 2026-10-29 12:30)

> **Purpose**: Re-run each V-level conclusion of §3 using the current construct, and confirm that the report can be reviewed; the source code will not be changed in this round.
> **Environment**: `b0e0b76` (1.5.1), Node `v26.9.0`; workspace is not tracked only for this report and T2 reproduction script.
> **Review channel**: The running GUI endpoint `GET /dsh-workplan/plans` requires authentication (actual measurement `HTTP 401`
> `{"ok":false,"error":"Unauthorized request"}`, see `src/runtime.ts:1450-1458`), so the same as T2,
> Check the in-process call of the actual construct `lib/*.js` + `client.js`, not dependency browser session.

### C.1 Replay results

| # | Review items | Commands (all executed under `plugins/dsh-workplan/`) | Measured output (summary) | supporting hypothesis |
|---|---|---|---|---|
| R1 | minimum recurrence | `node scripts/repro-phase-percent-integrating.mjs` | `RESULT: PASS`; 3/3 fingerprint `76e136bdd1da5e34...`; DOM `data-percent="100" data-state="done"`; card text `100% · 2/2 · All done · In the process of finishing` | H1、H4 |
| R2 | no-op update rollback after done | `node /tmp/t4-phase-regress.mjs` | Replay `done` → real-time `done` → after one updateStatus `{"phase":"integrating","done":2,"total":2}` → replay `done` of the same session | H3 |
| R3 | update sets the last item done | `node /tmp/t4-manual-done.mjs` | Before the update, `executing` 1/2 75%; after the update, both reads were `integrating` 2/2, `resultWritten=false` | H3 |
| R4 | cancel after done | `node /tmp/t4-cancel-100.mjs` | `done` 2/2 → `cancelled` 2/2、`percent=100` | H3 similar |
| R5 | ring vs weighted | `node /tmp/t4-weighted.mjs` | 11 done + 1 blocked: @90 → weighted 99 / ring 92; @95/@99/@100 → weighted 100 / ring 92 | H2 similar |
| R6 | rounding enum | Inline `node` (see below) | There is no "done<total and Show 100" in `total<=15`; the first one in `total<=500` is `199/200` | H2 |

Determinant formula and output of R6:

```text
ring(d,t) = Math.round(d/t*100)
1<=t<=15 enumeration 0<=d<t: none ring>=100 // plugin MAX_SUBTASKS=15 (src/plan.ts:14)
1<=t<=500 enumeration 0<=d<t: The first ring>=100 is 199/200 (99.5 is rounded up), which is much larger than the upper limit of the plug-in
```

### C.2 Hypothesis Decision Review Form (Final)

| ID | hypothesis | Judgment | Decisive evidence (replay of this round) | Confidence |
|---|---|---|---|---|
| H1 | Dual data sources/two sets of independent judgments | **The counting layer is not established; the completion semantic layer is established (main reason)** | R1: The same payload has both `stats.done===stats.total` and `phase==='integrating'` at the same time. `percent` reads only done/total (`src/client.ts:1475`); phase reads cache or `planPhase(statuses[, resultSeen])` (`src/runtime.ts:868`, `src/plan.ts:1379`); there is no shared selector and no joint assertion between the two. | 0.95 |
| H2 | Rounding results in 100% | **Not true for the screenshot ring**; the weighted caliber is another similar defect | R6: Rounding 100 is not possible within the upper limit of the plug-in; R5: Weighted 100 and ring 92 can coexist, but the phase of this combination is `blocked`/`executing`, not `integrating` | 0.99 / 0.95 |
| H3 | Missing final state | **Partially established**: `done` exists, but the update path cannot be reached and can be rolled back by no-op update | R2/R3: The last update of `done` will return `integrating`; `updateStatus` uses `planPhase(record.statuses)` (`src/runtime.ts:1209`) and does not pass `resultSeen`; the only promotion edge is `src/runtime.ts:1414-1415` | 0.98 |
| H4 | Copy semantic overlap | **Established (presenting incentives)** | R1: `100%`, `2/2`, `all done`, `in the process of finishing`, `data-state=done` are the same card; Collapse puts title/meta/badge into the same summary line (`src/client.ts:1220-1239`), meta contains the percentage of PlanViz and "all done" | 0.9 |
| H5 | Race/Cache Timing | **Not valid for screenshots**; only explains Refresh flip | `serialisePlan` is completely function without `await`. The stats/statuses/phase in the payload are read at the same synchronization time; the live/replay divergence of R2 comes from two phase sources and is not a read and write race state of the same payload. | 0.9 |
| H6 | 1.4.2 stats cache | **Not established** | `record.stats` is only annotation residue (`src/runtime.ts:853/1419`); `stats` in R1 is exactly the same as the two done states | 0.95 |
| H7 | design expectations | **Partially established, but not negated defect** | Design documentation admits 100%+ closing (`docs/status-grouping-ia.md:367`), test solidifies `planPhase(allDone)==='integrating'` (`tests/plan.test.ts:297`); but the design does not cover rollback, update is unreachable, Cancel | 0.9 |

**convergence conclusion (consistent with §0 after review)**: The main reason is the two completion semantics of "work item completion" and "plan life cycle"
They are derived separately, share the same visual slot, and have no cross-field invariants; `planPhase` is valid for "all done and
`resultSeen=false`" returns `integrating` (`src/plan.ts:1379`) which is the direct mechanism for screenshots to appear;
`updateStatus` loses `resultSeen` to make the state durable, and `done` the non-absorbing state to make it rollback, which is a contradiction
The key incentive for "stable existence"; multiple independent judgments in the presentation layer and overlapping of label tone are amplifiers.

### C.3 Minor corrections found during review (none of which affect the conclusion)

1. **Literal copy U1 narrowed**: `grep -c 'is finishing'` in this repository `src/`, `locale/`, `client.js`,
   `lib/*.js` is all 0, `git log -S` has no record; this word in the native session text only appears in the current round of task description.
   Currently, the copywriting on the side of UI/model is "Finishing" (`src/client.ts:64`, `src/host.ts:26`).
   Therefore, the literal difference in the screenshot is more likely to be a paraphrase/OCR; if the screenshot comes from another machine or an old build, this machine cannot confirm it.
2. **Line number correction**: The status enumeration of `dsh_workplan_update` is in `src/host.ts:95` (original text `:92`
   is the end of subtaskId schema); Collapse same-row rendering is implemented in `src/client.ts:1220-1239`
   (Original text `:1167` is a comment example); `PlanViz`’s state/data-percent is in
   `src/client.ts:1667-1676`; `aggregateInvariantViolations` from `src/plan.ts:1318`
   Start (covers I1–I7 and ends at function).
3. **phase write point count**: `grep 'record\.phase\s*=''` exactly 8 places
   (`717/767/803/837/1209/1244/1263/1415`), consistent with §4.3; the 9 places reported by T3 should be
   `src/runtime.ts:690` (read) or `:1356` (read) are also counted.

### C.4 Outstanding items

- **U2 is still not verified**: Unable to uniquely OK screenshot corresponds to P2a (the last item is set by update to done and persisted) or
  P2b (returned by update after done). The original session log and timestamp are required; users of both paths will see the same results.
  It does not affect the determination of the main cause.
- **The running instance version is not checked**: Endpoint authentication blocks the sampling of the running payload. After repairing, you need to restart and press
  §8.4's DOM assertion review; this round of Allevidence comes from a construct with the same logic as the source code.

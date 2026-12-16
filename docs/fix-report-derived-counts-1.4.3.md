# dsh-workplan 1.4.3 Repair report: "Working" number is inconsistent with the real status

> Conclusion first: The phenomenon reported by users is **realdefect**, and it is not one place, but **4 places** logical split under the same root cause.
> (D1 counts cache frozen, D2 the same message is self-contradictory, D3 resets the bypass state machine, and D4 the same failure has two progress semantics).
> The root cause is that there are two sets of truth sources for the same plan: the real-time status list `record.statuses` and cache on the record
> `record.stats`. 1.4.3 Change the count to **purely derived** (`derivePlanSnapshot`), which structurally makes "in the same message
> "Two sets of numbers" can no longer be represented, and the invariant test and the real session playback are added as guardrails.

- plugin: `<repo>`
- version: 1.4.2 → **1.4.3** (patch level: only defect repair + internal reconstruction, external payload field remains unchanged)
- Report date: 2026-10-28
- evidence file: this article + `docs/repro-count-inconsistency.md` + `docs/defect-report-count-inconsistency.md`

---

## 1. Correspondence between user reports and screenshots

| screenshot | Show | true state | Judgment |
|---|---|---|---|
| Figure 1 Top summary | 2 task / 29 jobs / 18 done / **0 working on** | At least 1 subtask is in `in_progress` at the same time | defect (D1) |
| Figure 1 plan card | The plan 3/14 was completed (21%), and the group leader is still classified as "in progress" | Agree (21% = 3/14) | normal |
| Figure 2 Step 3 | 0/3 Done, Logo **Working** | There is indeed subtask running in the stage | Normal (phase logo read status list) |
| Figure 3 Specific work 1 | **Working · Progress 10%** | subagent has just been bound, `progress: 10` is the real value written at startup | **Normal behavior, not defect** (has been misjudged before, hereby corrected) |

What really contradicts each other is: **Top/card number reads cache**, **phase vs. subtask logo reads live status list**. cache only in
After "the whole batch of subtask is finished", so during the running of a batch of task, the signboard will display "0 in progress" and "in progress" on the same screen at the same time.

---

## 2. evidence chain (All can be reproduced)

### 2.1 real session replay (original session reported by user)

`scripts/replay-reported-session.ts` read directly
`~/.dsh/sessions/--Users-open-Documents-Stocks--/session-91ec3273-3277-49ff-87b3-7ce4722f29e0/session.v4.jsonl.zstd`，
Parse out each of the workplan result messages, use the repaired algorithm to recalculate the same `statuses`, and compare it with the numbers written by 1.4.2 at that time:

```
workplan result messages: 7; among them, 1.4.2 was inconsistent with the status list when sent: 6
Among them, there are 6 messages "to be done but with old progress/old subagent" (D3 residue)

seq done inProgress pending progress(1.4.2→1.4.3) inconsistent fields
195        5     0           9        43→36                   progress
247        6     0           6        58→50                   progress
263        7     0           5        67→58                   progress
292        8     0           4        75→67                   progress
308        9     0           3        83→75                   progress
325        11    0           1        100→92                  progress
392        12    0           0        100→100                 —

D3 evidence (1.4.2 resets the budget pause item to pending but keeps the old fields):
  seq=195: T6(progress=100, childId)     seq=247: T7(progress=100, childId)
  seq=263: T8(progress=100, childId)     seq=292: T9(progress=100, childId)
  seq=308: T10(progress=100, childId)    seq=325: T12(progress=100, childId)
```

Note that seq=325: `done=11 / pending=1`, but the progress is written **100%**. This is exactly the screenshot picture 1 plan card
"Unfinished 11 / Completed 3" and "21%" coexist from the same source problem: **Progress and completion numbers come from different calibers**.

### Zqx0qzx Phenomenon-level reproduction (concurrent wave reads the kanban board payload + real `client.js` rendering)

`scripts/repro-inconsistent-counts.ts` constructs three sets of real runtime states:

- Scenario A (concurrency wave in progress): real state `done 2 / doing 1 / to be done 0`; 1.4.2 payload writes out
  `done 1 / currently doing 0 / to be done 2`, progress 33%, and real progress 70%. In the same payload
  `stats.inProgress = 0` and `departments.design.inProgress = 1` exist simultaneously (D2).
- Scenario B (budget exhausted reset): `status = pending` but with `progress = 100`, `childId`, `startedAt` (D3).
- Scenario C (after blocked plan resume): `stats.blocked = 2`, while actual `blocked = 0` (other side of D1).

---

## 3. Root cause (code level)

| No. | location | defect |
|---|---|---|
| **D1** | `src/runtime.ts:361-366` `writeSubtaskStatus()` | Just write `record.statuses`, **do not write** `record.stats` |
| **D1** | `src/runtime.ts:760` (1.4.2 line number) | `record.stats = computeStats(...)` is only executed after the entire batch of subtaskAll is completed, and cache is frozen during the batch run. |
| **D1** | `src/runtime.ts:838`（1.4.2） | `const stats = record.stats?? computeStats(statuses)`: `stats` is always initialized, fallback branch**never trigger**, always send the old value |
| **D2** | `src/runtime.ts:843-857`（1.4.2） | In the same function, `stats` is taken from cache, `departments` is aggregated on-site by `statuses` → one response with two sets of calibers |
| **D3** | `src/runtime.ts:779-790`（1.4.2） | The budget exhaustion reset uses the naked object Expand `{...item, status:'pending', progress: item.progress?? 0}`, bypassing the accompanying field cleaning of `applyStatus()` |
| **D4** | `src/runtime.ts:807-818`（1.4.2） | Exception convergence writes `progress: item.progress?? 0`, while the remaining 4 blocked write points write `progress: 100` |

The associated data caliber is wrong: `computeStats()` of 1.4.2 directly averages each `item.progress` without looking at the status**.
Therefore, items that are reset to pending but have 100 remaining items will raise the total progress to 100% (11 out of 12 items will also be reported as 100% completed).

---

## 4. Comprehensive conclusions on other similar models

The user asked "Are there still many logical confusions?" The answer is: **The digital level is Allconvergence, and there is another "state cache" that is review and not defect**.
Item by item is as follows (I have read the code for each item, not speculation):

| Where the number/status appears | Data source (1.4.2) | 1.4.3 Conclusion |
|---|---|---|
| Four grids are summarized at the top (task number/workload/completed/in progress) | Sum of each plan `stats` (`src/client.ts:1950-1952`) | Single Source ✅ |
| plan card number (total, completed, in progress, progress ring) | `session.stats`（`src/client.ts:1339-1377`） | Single Source ✅ |
| phase logo "N/M done well" | The status count of this phase `items` (`src/client.ts:1250-1267`) | Same origin as `stats` (derived from the same `statuses` array)✅ |
| sub-task progress | subtask itself `progress` (`src/client.ts:1231`) | Same source ✅ |
| department distribution (design/engineering/qa...) | 1.4.2 on-site aggregation, different source from cache `stats` | Now produced by the same traversal ✅ |
| Donut/Bar Chart/Statistic Bar | `totals` ← eachplan `stats` | Single Source ✅ |
| tool returns JSON(`dispatch`/`update`/`cancel`） | 1.4.2 partially read `record.stats`, partially read status | All was changed to the same derivation ✅ |
| Result message summary "Complete x/y" | `result.stats` | Derived ✅ |
| Result message payload `stats` | 1.4.2 `record.stats` | Derive ✅ (and add end-to-end guard test) |
| `record.phase` (planphase) | cache, but there is compensation: batch end/abnormal/pause/Cancel Each outlet will recalculate `planPhase`; during playback, use the `phase` distributed with the load to restore | **Non-count**, no observable contradiction found; reserved as a design note (see §8) |

---

## 5. Repair content

### 5.1 Single Derivative (Core)

`src/plan.ts` New (All TypeScript):

```
SubtaskStatus / StatusEntry / Stats / DepartmentSummary / PlanSnapshot
isSubtaskStatus / clampProgress / normaliseStatusEntry / normaliseStatuses
deriveAggregates / derivePlanSnapshot / computeStats(alias, @deprecated) / aggregateInvariantViolations
```

The rules are fixed in one place: unknown status downgrade `pending`; `pending` forces `progress=0` and clears
`childId/startedAt/finishedAt`; `done` forced 100; progress weighted done=100, blocked/in_progress=self
(clamp 0–100), pending=0; entries without `subtaskId` are discarded; department is aggregated within the same traversal.

`src/runtime.ts`：

- Delete**All** `record.stats` write/read (16 places), `grep 'record.stats'` has only one comment left;
- `serialisePlan` / `buildRoundResult` / `dispatchTool` / `updateStatus` / `cancelPlan`
  Unify "derive once first, then fill in `statuses`, `stats`, `departments`, `phase` with the same snapshot";
- Budget exhaustion reset is changed to itemized `applyStatus(..., { status: 'pending', error:... })`;
- Exception convergencebranch blocked unified `progress: 100`.

### 5.2 state machine closing

`pending` branch of `applyStatus()` clears `progress/startedAt/finishedAt/childId` (values explicitly passed in the same patch take precedence,
So the reason "budget exhausted" can still be kept in `error`).

### 5.3 build hygiene (the error that was actually stepped on and repaired this time)

`npm test` was reported due to the residue of the old compilation
`ERR_MODULE_NOT_FOUND... dist-tests/src/state.js` (exit 2). Fixed:

```json
"clean": "rm -rf dist dist-tests",
"build": "rm -rf dist && tsc -p tsconfig.json && cp ... && cp dist/client.js client.js",
"test":  "npm run build && rm -rf dist-tests && tsc -p tsconfig.test.json && node --test dist-tests/tests/*.test.js"
```

### 5.4 Remove out-of-control products (to prevent the reproduction of double-truth sources)

- subagent legacy `src/state.ts`, `tests/state-machine.test.ts` not referenced by any production code
  → `docs/design-proposals/` (it and `applyStatus` repeatedly implement the same semantics, and two sets of state machines are recreated when connected);
- `docs/design-derived-counts.reference.ts` (copy of design draft) **Delete** after the design is implemented,
  `scripts/prove-derived-counts.ts` is changed to directly import `src/plan.ts` to eliminate "design and implementation are separate."

---

## 6. Verify evidence

| Verify | command | result |
|---|---|---|
| type checking | `npm run check` | exit 0 |
| unit/regressiontest | `npm test` | **90 / 90 passed** (79 original + 11 new) |
| Recurrence of behavior before fix | `node --experimental-strip-types scripts/repro-inconsistent-counts.ts` | 12 check failures - **As expected**, script default asserts that defect exists |
| Invariant after repair | Same script `--expect-fixed` | **exit 0, All PASS** (top 2/1, card 70%/in progress 1/to be done 0, donut 67; pause item progress=0, childId=null; blocked=0 after resume) |
| Design Proof | `node --experimental-strip-types scripts/prove-derived-counts.ts` | **13 assertions PASS**, including invariants and idempotence checks for 500 random state sequences |
| Real session replay | `node --experimental-strip-types scripts/replay-reported-session.ts <session log> --expect-fixed` | **exit 0**: All satisfies the invariant after derivation of 7 historical messages; and it is proved that the Show value of 6 of them 1.4.2 is indeed inconsistent with the status list |

Added the key design of test `tests/derived-counts.test.ts`: **Mutation test** - Manual
`stats.done + 1`, `total + 1`, `pending - 1`, `progress = 101`, department `done/total` modified,
The invariant checker must report an error; otherwise test only describes the current situation and cannot stop regression. There are also structural guards
`assert.equal('stats' in record, false)`, if someone adds the cache field back to the record, it will fail immediately.

---

## 7. version and rollback

- `package.json`, `src/host.ts`, and the reconstructed `lib/host.js` / `dist/host.js` are all **1.4.3** (four cross-checks are consistent).
- The external payload fields remain unchanged: `statuses` / `stats` / `departments` have the same name and synonyms, and the tool JSON Schema has not changed.
- Historical result messages can still be played back and read (the numbers written by 1.4.2 remain the same and will not be overwritten).
- Rollback: `.backups/v1.4.2-pre-derived-counts-20261028-123136.tar.gz` (complete snapshot before changes),
  `npm test` after `tar -xzf` returns 79 passes of 1.4.2.

---

## 8. Recurrence prevention mechanism and legacy instructions

1. **structurally not representable**: `stats`/`departments`/`statuses` can only be produced once by `derivePlanSnapshot`,
   If you want to manually insert a number into the message, the end-to-end guard test will fail.
2. **Invariants I1–I7**: sum of four states = total, progress 0–100, pending does not carry progress/subagent,
   done is constant 100, subtaskId is the only non-null, department total = total amount.
3. **Historical data can be self-verified**: The playback script allows any historical message to be judged as to whether it is inconsistent with itself at the time.
4. **Legacy Note (no exaggeration)**: `record.phase` is still the cache field. It works on batch end, exception, budget pause,
   The four exports of Cancel will be recalculated, and the `phase` will be restored with the load during playback, so no reproducible contradictions have been observed this time;
   It does not participate in any counting. If the same process is to be done for the phase in the future, it can be used as an independent improvement item in the next round.

## 9. Effective method

Installed running instances load `lib/*.js` at startup, which requires restart DSH (or reloading the `web` profile) to use 1.4.3**.
When not restarted, the page is still served by the old code, and the old defect will continue to exist - this is "the change has not yet taken effect", not a repair failure.

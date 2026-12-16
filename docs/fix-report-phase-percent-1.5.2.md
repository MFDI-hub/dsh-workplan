# Repair report: plan card "100% + closing" coexists (1.5.2, 2026-10-29)

> In a word: **Progress** and **Status** are not originally the same source of fact - progress only counts "a few things completed",
> The status additionally requires the side effect of "the result message has been placed". Complete the end with `dsh_workplan_update`
> When one item is executed, no code will write the result message, so plan permanently stops at "Finishing", and the progress is already 100%.
> 1.5.2 Let the final state be determined only by the count of subtask, and remove all eight types of contradictions with the same root cause.

- Incident session: `session-c3852c31-f6cd-4fc5-8cff-d8a3932e9feb`
- plan: `wp-dc44c4a2-3fce-4e78-a2df-1cf6da76eeb2` "159667 Industrial Base Machine ETF Trend Prediction·evidence-driven staging deduction plan"
- Screenshot phenomenon: `14/14`, ring `100%`, "all done", capsule "being finalized", card group still "in progress"
- Affected version: `1.5.1` and earlier
- Fix version: `1.5.2`

---

## 1. evidence chain (each step can be reviewed)

### What happened in the round where 1.1 user took the screenshot?

Directly decompress session log (multi-frame zstd, need system `zstd -dc`; Node’s `zstdDecompressSync`
Only decoding the first frame will result in a truncated log):

```bash
zstd -dc ~/.dsh/sessions/--Users-open-Documents-Stocks--/session-c3852c31-f6cd-4fc5-8cff-d8a3932e9feb/session.v4.jsonl.zstd \
  | nl -ba | sed -n '186,196p;260,276p'
```

Facts (according to the screenshots item by item):

| location | event | content |
| --- | --- | --- |
| `seq 189` (file line 191) | The last item `workplan-result` | `stats.total=14, done=12, pending=2, progress=86`, `phase: "paused"`, `errors`: The budget for this round (20 minutes) has arrived and has been completed 12/14 |
| `seq 263` / `seq 269` | main agent directly adjusts `dsh_workplan_update` | Mark `T13` and `T14` as `done` (the latter one contains `note`: "main agent will undertake the completion of typesetting and self-inspection (dispatch will no longer design department Agent)") |
| `seq 276` | `turn/end`（2026-10-28T15:12:28Z） | session ended, **There will be no new `workplan-result` events** |

So `statuses` becomes 14/14 all `done`, `stats.progress` is derived from the count to 100;
But `phase` goes the other way:

```
updateStatus() → record.phase = planPhase(record.statuses) // without resultSeen
planPhase() → all done? (resultSeen? 'done': 'integrating') // so 'integrating'
```

And `resultSeen` can only be set true by "the result message written at the end of the dispatch round" - there is no dispatch at all in this round,
So it never becomes `done`. **Exactly the same as the screenshot. **

### 1.2 the same session "refresh flip before and after"

In the same event, `reconstructFromSession()` can find the result message of `seq 189`, so
`resultSeen = true`, playback gets `done`. That is to say:

- Real-time cache: `integrating` (ending)
- After Refresh page: `done` (completed)

This is not a matter of perception, but a different definition of "done" between the two links.

### 1.3 code location (before fix)

| location | code | meaning |
| --- | --- | --- |
| `src/plan.ts:1377` | `if (statuses.every(done)) return resultSeen ? 'done' : 'integrating'` | Completion is tied to the side effect of "result message" |
| `src/runtime.ts:1209`（`updateStatus`） | `record.phase = planPhase(record.statuses)` | Lost `resultSeen` and returned done to integrating |
| `src/runtime.ts:868`（`serialisePlan`） | `let phase = record.phase ?? planPhase(statuses)` | memory phase takes precedence over count derived values |
| `src/runtime.ts:1415` (trail of dispatch) | `if (record.resultWritten && allDone) record.phase='done'` | The final state is only triggered by "result written successfully"; if a writing error occurs, it will always stop at integrating |
| `src/client.ts:1475` | `percent = Math.round(done / total * 100)` | Ring only counts |
| `src/client.ts:1557` | `counts.done === counts.total → "It's all done"` | One more set to complete the judgment |
| `src/client.ts:1667` | `state = percent >= 100 ? 'done'` | The third set of completed judgments |
| `src/client.ts:2286` | `phase === 'done' ? finished : live` | Look at phases in groups, so 100% of cards remain "in progress" |

### 1.4 is not false due to rounding 100%

plan has up to 15 subtask (`MAX_SUBTASKS = 15`), 13/14 Show 93%, 14/15 Show 93%,
There is no such thing as "rounding up to 100% without completing it". There is another **real** similar type defect which is **weighted caliber**:

```
11 done + 1 blocked@95 → circular progress 92% (done/total), overall progress 100% (progress weighted)
```

This belongs to the same family of problems (two percentages of the same card each saying their own thing), and should be fixed together.

---

## 2. Repair decisions

**Only one axis is retained: the final state is determined by the subtask count. **Reason:

1. "Whether the resulting news is settled" is a side effect, not a fact. Use it to determine whether plan is completed, any round that does not go to dispatch
   The completion path (`update` tool, manual handover, result message writing failure) will be missed;
2. On the other hand, the "99% cap" plan will create new contradictions: `14/14` is Show 99%, which still conflicts with "everything is done";
3. The semantics of the plan tracker is "whether the planned work has been completed." The composition itself does not belong to the tracked subtask,
   Entering synthesis means that subtask has been cleared - at this time, plan is completed for the reader.

Therefore, `reconcilePhase(phase, statuses)` is added as the **only** phase reconciliation entry:

```ts
const derived = planPhase(statuses) // count derived: all done → 'done'
if (derived === 'done') return 'done' // final state takes precedence
if (phase === 'done' || phase === 'integrating') return derived // Old derived values will be recalculated
if (phase === 'pending' || phase === 'planning' || phase === 'executing') {
  return derived === 'pending' ? phase : derived
}
return phase?? derived // paused/cancelled/blocked/degraded There is an independent source of truth
```

---

## 3. Change list

### 3.1 `src/plan.ts`

- `planPhase(statuses, _resultSeen)`: All `done` always returns `done`**; parameters are reserved for compatibility only.
- Added `reconcilePhase()` (see above).
- `deriveAggregates()`: When not all completed, the total progress is capped at 99 (`Math.min(99, raw)`).
- `applyStatus()`: The progress of `in_progress` is clamped to 99 ("working" is not allowed to claim to be 100%).
- `aggregateInvariantViolations(snapshot, phase?)` New:
  - **I8**: `done === total` ⟺ `phase === 'done'` (bidirectional);
  - **I9**: All completed ⟺ `progress === 100`;
  - **I10**: subtask of `in_progress` must not have `progress >= 100`.

### 3.2 `src/runtime.ts`

- `serialisePlan()`: phase goes `reconcilePhase`; payload comes with `violations` when there are invariant violations.
- `updateStatus()`: Go to `reconcilePhase` (direct entry to screenshot contradiction).
- The tail of dispatch: The final state promotion no longer has the side effect of dependency `record.resultWritten`.
- `reconstructFromSession()`: Playback and real-time have the same origin (no flipping before and after refreshing).
- `cancelPlan()`: Change to no-op (`alreadyDone: true`) when plan has been completed to eliminate "100% + Cancel".
- The budget reaches the point branch: If everything is completed at this time, it will be recorded as `done` (defensive, unreachable under normal cycles).

### 3.3 `src/client.ts`

A self-contained bundle cannot `import` `plan.ts`, so the same semantics are replicated on the client side and unified into three function:

- `planPercent(done, total)` - the only percentage calculation;
- `planPhaseOf(rawPhase, counts)` - unique capsule/grouping decision;
- `planWeightedPercent(stats, counts)` - the only weighted progress calculation.

Card ring, badge, group, group ring, phase bar, session inline card, `rank`, `liveBars`, `TaskBars`
AllChange them. Added new copy: `helpWaitActive`, `helpNoPlan`, `nowRemaining`.

### 3.4 test

| File | change |
| --- | --- |
| `tests/phase-percent-invariant.test.ts` | 13 new examples: final state semantics, count capping, I8/I9 bidirectional, update completes the last item, empty update does not fall back, Cancel has completed plan, client renders the old payload |
| `tests/completion-semantics.test.ts` | Added 8 new examples: `in_progress@100` clamping, I10, single task execution will no longer be announced as completed, partially completed "N items left", 0/0 downgrade will not be completed, phase bar will only be counted as done, phase card has the same caliber as "now", 0% has not started and will no longer be marked as active |
| `tests/plan.test.ts` | The original assertion "all done → integrating" was changed to `done`, and the `reconcilePhase` assertion was added. |
| `tests/workplan-budget-pause.test.ts` | The expected value of three "integrating after all completion" has been changed to `done` |
| `tests/derived-counts.test.ts` | The total progress expectation of the blocked use case is changed from 100 to 99 (consistent with the capping rule) |

> Note: 1.5.1 and the earlier test wrote the **contradiction itself** as expected value
> （`tests/plan.test.ts:297`、`tests/workplan-budget-pause.test.ts:159`），
> So the fix must also change test - this is not "change test to make test green",
> Instead, change the design contract from "completion requires side effects" to "completion only depends on count", and attach a new negative use case.

---

## 4. Similar questions (from `docs/state-progress-matrix.md`)

The state matrix enumerates 12 types of structure combinations × 5 types of event phases, with a total of 14 conflicts. This processing:

| No. | phenomenon | Process |
| --- | --- | --- |
| C1 | 100% + "Finishing" + Stay "In Progress" | Revised (main line of this report) |
| C2 | During execution, it says "There is no next step, this matter has been completed" | Fixed: `nextText` no longer says "completed" |
| C4 | The budget is in place and all done. Still write `paused` | Fixed (defensive branch) |
| C5 | Partially completed but written "Not started yet" | Fixed: `done > 0` → "N items left" |
| C6 | Ring `done/total` with weighted `progress` dual aperture | Fixed: Both sides are capped at 99 when unfinished and 100 when completed. |
| C7 | phaseThe article counts `blocked` as being reached (ring 50%, article 100%) | Fixed: `reach = done / total` |
| C8 | Allow `in_progress + 100%` | Fixed: clamping 99 + I10 |
| C9 | phase line says "working on it", phase card says "not started yet" | Fixed: Two places with the same caliber |
| C11 | 0/0 Downgrade plan also said "This matter has been completed" | Fixed: `helpNoPlan` |
| C12 | Two mutually exclusive "nows" on the same screen | Fixed: `workerText` is in the same order as `planNow` (blocked → active →...) |
| C13 | 0% unstarted card labels `data-state="active"` | Fixed: `idle` |
| C3 | Canceled cards are filtered on the front end and cannot be seen by users | **Unchanged**: Existing design, `tests/client-render.test.ts` explicitly asserts "cancelled plan cards should not be rendered". It is inconsistent with the tool description copy of `dsh_workplan_cancel` and is recorded as pending unification. |
| C10 | stale pending is serialized into `cancelled`, and playback returns `pending + stale:true` | Unchanged: Both semantics have consumers, and the risk of changing alone is high. Record it as the next step. |
| C14 | `planning` is a dead enumeration | Unchanged: Cleanup items |

---

## 5. Verification (reproducible commands and measured output)

### 5.1 build, type checking, test

```bash
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
npm run build   # exit 0
npm run check   # tsc --noEmit，exit 0
npm test # 120 tests / 120 pass / 0 fail (original 99 + new 13 + 8)
```

### 5.2 reproduction script (will fail before repair, pass after repair)

```bash
node scripts/repro-phase-percent-integrating.mjs --expect-fixed
```

Measured output (excerpt):

```
payload phase = done
stats = { total: 2, done: 2, progress: 100 }
badge = Completed · hasIntegrating = false
data-state = done
live = done · replay = done · violations = null
[PASS] ×7        RESULT: PASS
Stability: 3/3 fingerprints consistent (8623b993cc8a686c...)
```

Running the same script **without parameters** will now report 3 FAIL - this is exactly the "old bug no longer exists" evidence
(The script header comments have stated the respective expectations of the two mode).

### 5.3 Directly play back the accident reported by the user session

```bash
node scripts/replay-real-session.mjs \
  ~/.dsh/sessions/--Users-open-Documents-Stocks--/session-c3852c31-f6cd-4fc5-8cff-d8a3932e9feb/session.v4.jsonl.zstd
```

Measured output:

```
plan: wp-dc44c4a2-3fce-4e78-a2df-1cf6da76eeb2 · 159667 Industrial Base Machine ETF Trend Prediction · evidence-driven staging deduction plan
phase: done
Statistics: total=14 done=14 blocked=0 inProgress=0 pending=0 progress=100
subtask: 14
Invariant warnings: None
```

That is: the same historical event will no longer appear "100% + ending" after repair.

### 5.4 version consistency (7 places)

```
package.json: 1.5.2      package-lock.json（root）: 1.5.2
package-lock.json（packages[""]）: 1.5.2
src/host.ts meta.version: 1.5.2
lib/host.js: 1.5.2        dist/host.js: 1.5.2
CHANGELOG.md Top: 1.5.2
```

---

## 6. Validation method (important)

- **Client** (`client.js`): The Refresh page will take effect (client bundle hot reload).
- **host side** (`lib/*.js`): The DSH process is imported at **startup**, and 1.5.2 must be loaded by **restart DSH**.
- The copy of install `/Users/open/.dsh/profiles/web/node_modules/dsh-workplan` is pointing to
  **Symbolic link** to `/Users/open/Documents/Stocks/plugins/dsh-workplan`, no need to re-install.
- Therefore: **The currently running instance of DSH is still the code of 1.5.1**. If you change the plan of this session before restarting
  If the mark is completed, the card will still be "finalizing" - that is the behavior of the old code, not a fix failure;
  After restarting, the same data will be "Completed". This is also the most intuitive verification method for diagnostics this time.

---

## 7. Things not done yet

- `git tag v1.5.2`, `npm publish`: are external release, **not executed**, need to be specified by the user.
- C3/C10/C14: See section 4, recorded as subsequent item.
- The running DSH process is not restart (see Section 6).

---

## 8. Rollback

```bash
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
cp .backups/pre-1.5.2-20261029-125724/package.json .
cp .backups/pre-1.5.2-20261029-125724/package-lock.json .
cp .backups/pre-1.5.2-20261029-125724/CHANGELOG.md .
cp .backups/pre-1.5.2-20261029-125724/host.ts src/host.ts
npm run build
```

The running DSH process will not automatically reload `lib/host.js`, and restart is also required after rollback.

---

## Attachment: Related documentation

- `docs/root-cause-phase-percent.md` —— Root cause derivation and falsification of H1–H7 hypotheses one by one
- `docs/state-progress-matrix.md` — State matrix of 12-category structure × 5-category phase conflicts with 14 entries
- `scripts/repro-phase-percent-integrating.mjs` - synthetic scene reproduction/regression
- `scripts/scan-state-matrix.mjs` - three-layer evidence scanner
- `scripts/replay-real-session.mjs` - real session playback

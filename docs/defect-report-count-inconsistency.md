# dsh-workplan Count Consistency defectdiagnostics Report (T2 Tiered List)

- Report number: T2-DEFECT-2026-10-28
- Tested version: `dsh-workplan@1.4.2`
- Tested code fingerprint: see Section 8 (source code and build product sha256)
- Reproduce documentation: [`docs/repro-count-inconsistency.md`](repro-count-inconsistency.md)
- Reproduction script: [`scripts/repro-inconsistent-counts.ts`](../scripts/repro-inconsistent-counts.ts)
- Conclusion: **There are 4 measured defect, and All can be stably reproduced; 2 of them are P0 and 2 are P1. They are not 4 unrelated root causes, but the manifestation of "the same plan state being maintained as two sources of truth" on 4 boundaries. **
- Original sessionevidence: `session-91ec3273-3277-49ff-87b3-7ce4722f29e0` The embedded item 6 `workplan-result` has directly appeared `done=11/12 + stats.progress=100 + the last item pending/progress=100`.

---

## 1. Classification caliber

| Level | definition | User impact |
| --- | --- | --- |
| P0 | The normal execution path can be triggered; contradictory facts appear on the same screen; it will directly mislead the user's judgment on "whether you are still working" | High, main interface resident |
| P1 | Specific but general path triggers (budget pause, resume); status/progress semantics are broken and may mislead "whether it is completed" | Medium to high, visible when pausing/resuming running |
| P2 | Requires unconventional paths; affects local or internal contracts only | low |

"Recurrence probability" means that it is determined by logical necessity under the current code, not statistical sampling; the same set of values will be obtained every time this round of script is run.

---

## 2. defect summary table

| ID | Level | a word | trigger path | main observation surface | Recurrence probability |
| --- | --- | --- | --- | --- | --- |
| D1 | P0 | `stats` within concurrent waves are frozen at the end of the first wave, and the real-time status continues to change | Any multi-wave plan | Top statistics bar, card progress line, Donut | OK sex 100% |
| D2 | P0 | `stats` and `departments` in the same payload are conflicting with each other | Same as D1 | HTTP/Serialization contract, any consumer | OK sex 100% |
| D3 | P1 | Budget suspension changes unfinished items to `pending`, but retains `progress=100`, `childId`, `startedAt` | Single round budget exhausted | task details, card 100%, original session | OK sex 100% |
| D4 | P1 | blocked plan After resume, `stats.blocked` is still 2, and there is actually no blocked value. | Continuing running is blockedplan | The top is "stuck" and the card is "doing/not started yet" | OK sex 100% |

D1 and D2 are two observational aspects of the same root cause: the former is "old in time" and the latter is "self-contradictory at the same moment". D4 is another occurrence of the same root cause on the resume path. They are listed separately because the acceptance probe, user impact and repair checkpoints are different, not to make up the numbers.

---

## 3. D1 (P0): `stats` freezes within concurrent wave

### 3.1 What users see

A three-stage, two-stage plan is executing:

- The real-time status of main agent: T1 done, T2 done, T3 is doing;
- Top of page: `1 Done · 0 Doing`;
- Cards: `Overall progress 33%`, `0 in progress · 2 not started yet`;
- But the second phase logo on the same card says "working on", and T3's subtask capsule also says "working on".

In other words, ** there are "0 people doing it" and "a certain task is doing it" on the same screen at the same time. Users cannot tell whether they are working or not.

### 3.2 Observed error value vs expected value

Scenario A actual measurement (`node scripts/repro-inconsistent-counts.ts`):

| Field/Interface | Observed error value | Expected value (derived from the same statuses) |
| --- | --- | --- |
| `stats.total` | `3` | `3` |
| `stats.done` | `1` | `2` |
| `stats.inProgress` | `0` | `1` |
| `stats.pending` | `2` | `0` |
| `stats.progress` | `33` | `70` |
| Top statistics bar | `1 done / 0 in progress` | `2 done / 1 in progress` |
| card progress line | `Overall progress 33%`, `0 in progress · 2 not started yet` | `Overall progress 70%`, `1 in progress · 0 not started yet` |
| phaselogo | `Step 2: Second wave... in progress` | Same as left; but it and the statistics bar above cannot be true at the same time |
| subtask capsule | T2 "Done", T3 "Doing it" | Same as left; and the statistics bar above cannot be true at the same time |
| Donut | `33%` | At least it should not be considered "live" along with the card `33%` |

### 3.3 code evidence and mechanism

- All subtask status writes go through `writeSubtaskStatus()`: `src/runtime.ts:361-366`. It only writes `record.statuses` and `updatedAt`, and does not touch `record.stats`**.
- `dispatchPlan` is recalculated only after each concurrent wave: `src/runtime.ts:760` (`record.stats = computeStats(record.statuses)`), and again in `finally`: `src/runtime.ts:825`.
- Therefore, from the end of the first wave to the end of the entire dispatch, `record.stats` is **frozen snapshot**; while `record.statuses` continues to change within the wave. Window length = all subsequent waves + subagent runtime time, which may be minutes.
- When serializing, fetch cache directly: `src/runtime.ts:838` (`const stats = record.stats?? computeStats(statuses)`).
- UI polls every 4000ms (`usePlans` of `src/client.ts`), so the error screen is stable and visible, not momentarily flickering.

### 3.4 Recurrence Probability and Visibility

- Any "status changes after the end of the first wave" plan:OK are 100% reliable.
- Main interface resident elements: top statistics bar, card progress line, Donut, group header summary all read `stats`; phase logo and subtask capsule read `statuses`. Therefore, users do not need to click on the details to see the contradiction.
- The original session `session-91ec3273...` has 6 phase, 12 subtask, and 6 rounds of budget continuation, which is naturally in a multi-wave structure; the user's screenshot complaint is consistent with this path (the original screenshot file was not obtained this round, so its specific numbers are not quoted).

### 3.5 root cause

`statuses` is the only fact, and `stats` is derived from cache; but the code treats cache as an independently maintainable second fact, and only fails at the "end of the wave". There is no mechanism to align the two during a cross-wave period.

---

## 4. D2 (P0): `stats` and `departments` in the same payload are contradictory.

### 4.1 What users/consumers see

You don’t need UI, just look at the copy of JSON issued by the server:

```json
"stats": { "total": 3, "done": 1, "blocked": 0, "inProgress": 0, "pending": 2, "progress": 33 },
"departments": [
  { "id": "engineering", "total": 1, "done": 1, "blocked": 0, "inProgress": 0 },
  { "id": "qa",          "total": 1, "done": 1, "blocked": 0, "inProgress": 0 },
  { "id": "design",      "total": 1, "done": 0, "blocked": 0, "inProgress": 1 }
]
```

`stats.done=1` and `qa.done=1` cannot be established at the same time (qa one department completes 1 item); `stats.inProgress=0` and `design.inProgress=1` are also impossible to be established at the same time.

### 4.2 Observed error value vs expected value

| Field | Observed error value | expected value |
| --- | --- | --- |
| `stats.done` | `1` | `2` |
| `stats.inProgress` | `0` | `1` |
| `stats.pending` | `2` | `0` |
| `departments[qa].done` | `1` | `1` (correct, real-time aggregation) |
| `departments[design].inProgress` | `1` | `1` (correct, real-time aggregation) |
| Consistency of the same response | Contradiction | All aggregate fields must come from the same `computeStats(statuses)` |

### 4.3 code evidence and mechanism

- `stats` of `serialisePlan()` goes to cache: `src/runtime.ts:838`;
- The `departments` of the same function are accumulated in real time according to `statuses`: `src/runtime.ts:843-857` (`if (item.status === 'done') current.done += 1`, etc.).
- These are **two sets of aggregation logic** within the same response: one to read the old snapshot, and one to read the real-time array. Even if the freezing window of D1 is shortened to the minimum, this "same message contradiction" will still appear every time it is serialized, unless it is unified into a derived result.

### 4.4 Recurrence Probability and User Visibility

- Same trigger condition as D1: OK sex 100%.
- Ordinary users see the UI contradiction; any script, export, or third-party consumer reads the API contradiction. What's more serious than D1 is: **Even if UI is not rendered, the data itself is corrupt**.
- Fix acceptance must directly compare `stats` with `computeStats(payload.statuses)`, and `departments` with results aggregated by statuses.

---

## 5. D3 (P1): Budget suspension generates `pending + progress=100`

### 5.1 What users see

The budget for this round is exhausted and plan is suspended:

- Card: `Overall progress 100%`;
- The same card: `0 in progress · 1 not started yet`;
- Donut: `0%` (it counts as `done/total`);
- The last item in the task details: The status is "Not started yet", but the progress is 100%, with the `childId` and start time of the previous round.

The user will think that they are “100% done”, but in fact there is still one item left unfinished. This combination was issued in the 6th round of the original session; according to the rendering logic of `client.js`, the card will Show `overall progress 100%`, while the Donut on the same screen is `0%`.

### 5.2 Observed error value vs expected value

Scenario B actual measurement:

| Field/Interface | Observed error value | expected value |
| --- | --- | --- |
| `statuses[0].status` | `pending` | `pending` |
| `statuses[0].progress` | `100` | `0` |
| `statuses[0].childId` | `child-hang` | `null` |
| `statuses[0].startedAt` | Not empty | `null` |
| `statuses[0].finishedAt` | `null` | `null` |
| `statuses[0].error` | `The budget for this round has been exhausted, waiting for continuation` | Tongzuo |
| `stats` | `{"total":1,"done":0,"blocked":0,"inProgress":0,"pending":1,"progress":100}` | `progress: 0` |
| UI card | `Overall progress 100%` + `0 in progress · 1 not started yet` | `Overall progress 0%` |
| UI Donut | `0%` | `0%`; but should not be 100% on the same screen as the card |

Original session real data (`session-91ec3273...`, decompressed JSONL line 327 / `seq=325`, 2026-10-27 21:20:36 CST):

```json
"stats": {"total":12,"done":11,"blocked":0,"inProgress":0,"pending":1,"progress":100}
```

```json
{
  "subtaskId": "T12",
  "status": "pending",
  "progress": 100,
  "childId": "41bcef5d-39b2-4726-9ba1-f67ac4908de1",
  "startedAt": 1793106957096,
  "finishedAt": null,
  "summary": "",
  "error": "The budget for this round has been exhausted, waiting to continue"
}
```

The header of the same message says "Complete 11/12...1 item left to complete." **This is a real record within the original session, not a construct. **

### 5.3 code evidence and mechanism

Budget exhausted branch at `src/runtime.ts:780-791`:

```ts
record.statuses = record.statuses.map((item: any) => item.status === 'done'
  ? item
  : {
      ...item,
      status: 'pending',
      progress: item.progress ?? 0,
      error: 'The budget for this round has been exhausted, waiting to continue',
      summary: '',
      finishedAt: null,
    })
record.phase = 'paused'
```

It manually rewrites the status with object Expand**, bypassing `applyStatus()`; which is forced when `patch.status === 'pending'` `progress=0`, `startedAt=null`, `finishedAt=null`, `childId=null` (`src/plan.ts:1034-1074`). The two sets of "becoming pending" rules are inconsistent, resulting in the illegal combination of `pending + 100`.

Then `computeStats(statuses)` (`src/runtime.ts:825`) in `finally` faithfully averages `progress=100` into `stats.progress`, so 100% enters UI.

### 5.4 Recurrence Probability and User Visibility

- As long as the single-round budget is exhausted in any subtask execution: OK performance is 100%.
- The lower limit of the single-round budget of default is 60000ms; the original session has been paused at the budget boundary for 6 consecutive rounds, indicating that this is a regular path.
- High user visibility: The pause screen is the moment when the user will stop and check "what have you done", and giving 100% at this time is most likely to be misinterpreted as completion.

### 5.5 Collateral impact (not exaggerated)

The remaining `childId` / `startedAt` and `pending` semantic conflicts will make subsequent consumers unable to distinguish between "never started" and "started but suspended". The absence of evidence in this round indicates that it will directly lead to repeated execution; this is **not verified** and is not written as a consequence that has occurred.

---

## 6. D4 (P1): `stats.blocked` remains after blocked plan resume

### 6.1 What users see

A plan with two items "stuck" was continued by the user, and the first item has been restarted:

- Top: `2 stuck · 0 doing`;
- Card: `0 in progress · 0 not started yet`;
- subtask: T1 "is doing it", T2 "hasn't started yet".

Three places, three versions.

### 6.2 Observed error value vs expected value

Scenario C actual measurement:

| Field/Interface | Observed error value | expected value |
| --- | --- | --- |
| `stats.blocked` | `2` | `0` |
| `stats.inProgress` | `0` | `1` |
| `stats.pending` | `0` | `1` |
| actual count | `{done:0, blocked:0, inProgress:1, pending:1}` | Tongzuo |
| top | `2 stuck / 0 doing` | `0 stuck / 1 working on` |
| card | `0 in progress · 0 not started yet` | `1 is doing · 1 has not started yet` |
| subtask capsule | T1 "Doing" | Tongzuo |

### 6.3 code evidence and mechanism

- resume branch: `record.stats` is not recalculated immediately after `src/runtime.ts:691` (`record.statuses = resetBlockedStatus(record.statuses)`).
- Then `src/runtime.ts:716` sets `record.phase='executing'`, so UI immediately Show is "executing", but the statistics still stops at `blocked=2` before resume.
- It will not be recalculated until the end of the first wave `src/runtime.ts:760` or `finally` `src/runtime.ts:825`; if the first subtask runs for a long time, the error window will also be minutes.
- `updateStatus()` (starting from `src/runtime.ts:1169`) will recalculate stats (`:1198`) synchronously, indicating that the code already knows "recalculate after writing status", but this rule is not implemented in all write entries.

### 6.4 Recurrence Probability and User Visibility

- As long as plan was blocked and resumed, and read before the end of the first wave: OK performance is 100%.
- After the user actively clicked "Continue Running", the most concerned thing was "whether it started running again". At this time, the top still said 2 stuck, which directly affected the credibility.

---

## 7. Root cause induction (single source of truth principle)

### 7.1 fact chain

```text
canonical: statuses[] ──(writeSubtaskStatus, real-time writing within the wave)──► Always latest
                                  │
                                  │ No expiration notice
                                  ▼
derived cache: stats──(only recalculated at the end of wave 760 / 825 finally)──► Freeze across waves
                                  │
serialisePlan: stats read cache ──────┘
              departments read statuses (843-857)──► Two sets of facts in the same response
                                  │
client: top/card/donut reads stats; phase logo/capsule reads statuses
                                  └──► Two facts appear on the user’s screen at the same time
```

### 7.2 Two primary causes + one amplifier

| No. | root cause | performance |
| --- | --- | --- |
| R1 | `stats` is treated as an independently maintainable second source of truth: `statuses` is not invalidated when written, only recalculated at the end of the wave | D1、D4 |
| R2 | Budget pauses manual rewriting of statuses, bypassing pending normalization of `applyStatus()` | D3 |
| R3 (amplifier) | `stats` in `serialisePlan` reads cache and `departments` reads real-time; the client trusts two sources respectively. | D2 and All UI conflict |

### 7.3 Why "align only by chance at end of batch"

- At the end of each round of `dispatchPlan`, execute `finally`'s `record.stats = computeStats(record.statuses)` (`:825`);
- Execute `:760` at the end of each concurrent wave;
- It is therefore only at these moments that the two sources briefly coincide. The rest of the time, UI polls old `stats` + new `statuses`.

This is completely consistent with the "inconsistency between the number shown in the screenshot and the actual number" observed by users, and is not a problem with the rendering library, cache strategy or browser.

### 7.4 Design documentation has already stipulated single source

`docs/collapse-interaction-spec.md` states:

> The only algorithm for `stats` is on the server side: `computeStats(statuses)`; `phase` is determined by `planPhase` alone.

`docs/status-grouping-ia.md` also defines `stats.inProgress` as the `status === 'in_progress'` number. The current implementation violates the invariants in its own documentation, which belongs to the implementation of defect, not a design difference.

---

## 8. evidence fingerprint

```text
plugin           <repo>
version          1.4.2
node             v26.9.0
src/runtime.ts   f4dc6fd33b3e511ff0bfbc5886a1d1ef2404d17f495c142e93e5174cd385b367
src/plan.ts      c3cfd5e760604c8cde3a2b9c57bc55b01b4755837257d09396d05bd269dd506e
lib/runtime.js   5f93ea0fa49b0cdc04819642d8626704b5918c8768e2982ebfa0603b355f9790
lib/plan.js      24455faea8791ba8e0ccec26c8d84cc98415ae0e6da881e9f60f5573b9418503
client.js        0c3ffd342a66da3a436633ba73b9d5b514200e9d91db3203f0a97bf7d5acd15d
package.json     b542c81034a24eb31cea016a93ef2716fc850787994cf8dd93c9e42ce8f05fad
```

- ~~None git repository: `git rev-parse` returns `fatal: not a git repository`, so evidence is bound with the file hash + version number. ~~
  **Correction (2026-10-28 14:30 Lead review)**: This conclusion is not valid - the plugin directory is independent git repository (`git rev-parse --show-toplevel`
  Output this directory, branch `main`, tag `v1.4.3`). The evidence binding method (file hash + version number) at the time of writing this report is still valid and error-free,
  But the reason "no git is available" is wrong; in the future, `git rev-parse HEAD` + snapshot SHA-256 double binding will be preferred for future evidence collection.
- Source code mtime: `src/runtime.ts` 2026-10-26 21:24; Build products `lib/runtime.js`, `client.js` 2026-10-27 16:16.

---

## 9. Reproduction method and acceptance probe

See [`docs/repro-count-inconsistency.md`](repro-count-inconsistency.md) for complete steps. Summary:

```bash
cd <repo>
node scripts/repro-inconsistent-counts.ts # Current build: exit 0, all 14 recurring assertions PASS
node scripts/repro-inconsistent-counts.ts --expect-fixed # Current build: exit 1, 8 out of 9 invariant assertions FAIL (the department one is PASS)
```

After the repair is completed, the second command must become `exit 0` and print `All single-source invariants hold.`. This should be taken as a hard acceptancegate for T4, not "one look at UI is about right".

---

## 10. Constraints on the repair direction (leaved to T3, not implemented in this task)

The following are **constraints**, not already written patches; T3 must design it itself and have regressiontest prove it:

1. **Single derivation point**: `stats` can only be obtained by `computeStats(statuses)`; computed during serialization, or use the derivation cache with invalidation mechanism. Disable continuing to send old `stats` to the client after `statuses` has been written.
2. **The same response is derived at the same time**: `departments` and `stats` must come from the same state snapshot; one cannot read cache and the other reads real-time.
3. **Unified entrance for all status migrations**: Budget pause, resume, Cancel, `updateStatus`, and subagent callbacks must go through the same set of state migration rules (especially the normalization of `pending`).
4. **Invariant Assertion**: Assert before serialization
   - `stats.total === statuses.length`；
   - The four-status count is equal to `statuses` one by one;
   - The `pending` item must be `progress===0`, `childId===null`, `startedAt===null`;
   - The `done` item must be `progress===100`;
   - Aggregation of `departments` is consistent with `statuses`.
5. **regressiontest**: Migrate the three scenarios of this script into `node:test`, and retain `--expect-fixed` as an independent probe; test must fail before repair and pass after repair.
6. **Client Trust Boundary**: It is okay for the client to continue to read-only server-side `stats`, but only if the server guarantees invariance; if the client-side secondary aggregation is retained, the same derived result must be used with `stats` and cannot be maintained separately.
7. **version and change record**: According to user requirements upgradeversion and write CHANGELOG; this article belongs to T3/T4 delivery and is not forged in T2.

---

## 11. Static candidates that have not been verified/not included in the classification in this round

The following two are suspicious points discovered when reading the code, but no running state reproduction has been constructed, so the four defect are not included, and it is not claimed that they are necessarily true:

1. **The `stats` returned by `cancelPlan` during operation may be the old snapshot**: `src/runtime.ts:1249` in `record.dispatchPromise` branch directly returns `record.stats?? computeStats(...)`. If the state within the wave has just changed when canceling and `finally` has not been recalculated, the return value may lag behind `statuses`. It is necessary to construct the timing of "Cancel moment" to verify.
2. **`planPhase` determines "done but not in_progress" as `executing`**: `src/plan.ts:1089-1095`. This may be to make main agent finish phase still Show "executing", but make "Allsubtask done, the result has not been written" plan displayed as "doing"; the design documentation defines this status as `integrating`, whether the two conflict needs to be confirmed by product caliber. The current implementation of `planPhase` actually determines all done → `integrating` first, so only "partially done and no in_progress" falls into `executing`, which is a boundary semantic issue and is not the main complaint of this round.

These two suggestions T3 should add an assertion or test confirmation when fixing the main problem; if the confirmation is true, open a new defect number and add "observation vs expectation", and do not mix it into the 4 items of this report.

---

## 12. Conclusion

1. The user's suspicion is established: plugin does have many logical inconsistencies, and it is not a single clerical error.
2. But the root cause is highly concentrated: `stats` is used as the second source of truth as the derived cache; the budget suspension bypasses the unified pending normalization. The four defect are the manifestations of the same type of error at different boundaries.
3. 4 messages have been stably reproduced using a script without human observation, and the direct message of D3 was found in the **real payload** of the original session.
4. The current version 1.4.2 should not be regarded as "just a Show problem"; the same JSON issued by the server is already contradictory. The repair must start from a single derivation point on the server and cannot just change the front-end copy.
5. This report does not contain the repair code and does not change the version number; the repairs, regressiontest, versionupgrade and CI gate belong to the follow-up task.

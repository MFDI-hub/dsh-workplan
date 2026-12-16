# Review: "Ended ∧ Currently working" on the same screen (2026-10-30, dsh-workplan 1.8.4)

## 1. Timeline (All comes from the original event log and can be reviewed)

| Time (local +08:00) | event | evidence |
|---|---|---|
| 19:52:50 | Incident session first `turn/start` (seq 5) | `session.v4.jsonl.zstd` |
| 19:58:39 | turn 1 `turn/end`（seq 254，`reason.kind=completed`） | Same as above |
| 20:06:33 | User screenshot: The card has been entered into the "Ended" group, 60%, step 4 "In Progress" | User screenshots |
| 20:16:37 | turn 2 `turn/start`（seq 261） | Log |
| 20:18:57 | turn 2 `turn/end`（seq 395） | Log |
| 20:22:50 | plan result writing (seq 396, `phase=blocked`, 11/15, 4 blocked) | Log |

Key Facts: **20:06:33 In between rounds, no open rounds, but plan is still pushing**
(20:06:33 is 9/15, 1 is doing; 20:22:50 is completed 11/15, 4 is stuck). So "ended" is not a copywriting error.
But the basis for judgment is wrong.

## 2. 5-Why

1. Why does the same card say "Ended" and "In Progress" at the same time? ——payload carries both `phase='ended'` and
   `in_progress` in `statuses`.
2. Why is `phase` `ended`? ——`serialisePlan` only looks at the last `turn/start|turn/end`,
   It is determined that "this round is over", and the unfinished plan phase is rewritten as `ended`.
3. Why doesn't "end of round" mean "nothing is running"? ——1.7.0 introduces async dispatch (`cb40b7a`),
   dispatch continues to execute after the host round ends, and the settlement can be delayed by a few minutes.
4. Why didn't plugin realize that he was running? ——The survival signal `record.dispatchPromise` has already existed, and
   `dispatchStatus` has used it to count `running`, but the ended rewrite block of `serialisePlan` did not read it,
   payload does not issue `running` either. **There are two sets of "whether it is running" criteria in the same process, and the display layer gets the weaker set. **
5. Why was it not discovered until the user took a screenshot? ——There is no assertion check "in_progress is not allowed in ended payload";
   And `tests/ended-group.test.ts:193` instead solidifies "the stuck plan still needs to be processed after it ends" into the expected behavior.

System layer reason: state fact has multiple declarers (host round, dispatch settlement, client count derivation), but **no arbitration rules**
and **exit convergence**; once asynchronous dispatch separates the time of the two announcers, conflicts will inevitably occur.

## 3. Implemented relapse prevention measures

| measures | landing point | How to verify |
|---|---|---|
| Survival facts take priority: live dispatch are not allowed to enter `ended`, `running` is distributed with the load | `src/runtime.ts` `serialisePlan` | `tests/ended-live-dispatch.test.ts` use case 1 |
| The remaining `in_progress` when exporting convergence: ending is changed to `blocked` (only the copy is changed) | `settleStaleInflight` | Use cases 3, 4, 5 |
| New invariant I11: `ended` and `inProgress>0` is red | `src/plan.ts` `aggregateInvariantViolations` | Use case 6 |
| Display layer self-protection: "Ended" must not be rendered when `running===true` | `src/client.ts` `sessionPhaseOf` | `tests/client-resume-hint.test.ts` |
| The commitment is consistent with the operation: the logo says "can continue running", and the card must give the method to continue running. | `resumeHint` | Same as above |
| Single percentage caliber: group/ring/Expand page takes the same count | `PlanOverview` | Incident log offline rendering: only "overall progress 73%" |

## 4. Still to be seen (unverified, inappropriate conclusion)

- After restarting, the real machine payload of GET /dsh-workplan/plans` (this endpoint of this machine requires in-process credentials, and pixel-level evidence is not taken).
- Fleet "task progress" of `dsh-context` is the second surface with the same name. Whether it also reads `turn/end` will determine whether it is alive or not.
- `billion-context` rewrites whether session message may be discarded workplan marker, `delivery-accepted.throughSeq`
  The semantics of stopping after a certain sequence number - neither confirmed.

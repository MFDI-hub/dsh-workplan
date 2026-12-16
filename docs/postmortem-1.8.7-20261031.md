# Review: plan was not completed and the intermediate results were delivered as finished products (2026-10-31, dsh-workplan 1.8.7)

## 0. Conclusion first

The phenomenon seen by users is real: session
`session-99984ebd-7d13-47d5-87a0-e9ba7271b883` when plan only completes **10/13**
`present` reported and ended the round; the second round changed the progress to **11/13** and ended again,
T12 and T13 have not been executed since. This is not a misjudgment by the user, nor is it a question of "whether the report is well written or not".
Instead, the "completion" criteria are scattered everywhere, and none of them can be forced to take effect on the round boundary:

| Who is declaring "done"? | Actual behavior at the time | defect |
|---|---|---|
| Result message (`buildResultMessage`) | Article 3 orders "give a final answer", and Article 4 orders "keep running again" | The two commands are mutually exclusive, and the model ends according to the former. |
| tool returns (dispatch render/schema) | `ok:true` + "Joined the ongoing dispatch and wait for the result" | Without `complete` field, pause reads like success |
| system prompt (`PROMPT_SECTION`) | Just "Don't claim unverified completion" | There is no hard rule about "no delivery until completed" |
| Turn boundaries (official `agent/turn-stopping`) | plugin** is not subscribed to this event | The model can be finished at any time, there is no forced point |

## 1. Timeline (All comes from the original event log and can be reviewed)

evidence file: `~/.dsh/sessions/--Users-open-Documents-Stocks--/`
`session-99984ebd-7d13-47d5-87a0-e9ba7271b883/session.v4.jsonl.zstd`
(658,957 bytes; 598 events after decompression). plan ID: `wp-66f57fa3-fc71-4f8e-b8dd-b3e67c279467`.

| Time (local +08:00) | event | evidence |
|---|---|---|
| 11:41:34 | turn 1 `turn/start` (real task round) | session log |
| 11:42:54 | The first tool call `dsh_workplan_dispatch({"mode":"async"})` (seq 25) | session log |
| 11:46:44 | main agent First write a version of the report `159667_November 2026 Trend Prediction Report.md` | session log |
| 11:48:54 | Adjust `dsh_workplan_dispatch({"mode":"wait"})` again, blocking for about 14 minutes | session log |
| 11:49:19–12:00:12 | The background sequentially creates T8/T9/T10/T11 and four subagent; T11 (typesetting design) is still running at the budget point | `subagent/catalog` event |
| 12:02:54 | dispatch returned: **"The budget for this round has been exhausted and can continue (completed 10/13, blocked 0)｜has joined the ongoing dispatch and is waiting for the result"** | `tool/result` Original text |
| 12:02:54 | In the same second, injection "[department execution result] completed 10/13, blocked 0, please main agent check and integrate", the text contains "3. Give final reply" and "4. Call dsh_workplan_dispatch again" | `user/message`，`source.kind=workplan-result` |
| 12:03:08–12:03:54 | Model revision report date/weight/table, no longer dispatch | session log |
| 12:04:22 | `present` report (`deliverables/presented`) | session log |
| 12:04:25 | turn 1 `turn/end`, `reason.kind=completed` (plan 10/13) | session log |
| 12:12:34 | T11 completion notification (`subagent-settled`) triggers turn 2 `turn/start` | session log |
| 12:13:10 | Report E/G/I line changed to "11/13 (T1–T11)"; T12/T13 not run | session log |
| 12:13:16 | turn 2 `turn/end`, `reason.kind=completed` (plan 11/13) | session log |
| after | No third round; plan is permanently stuck at 11/13 | End of event flow |

What the user gets after 12:04 is the "presented report + closing reply"; plan card at the same time Show
"It has ended. The budget for this round has been exhausted and can be continued." **The finished caliber in the chat is inconsistent with the unfinished caliber in the card.
What the user reads is the chat. **

## 2. 5-Why

1. **Why do users see results before they finish? **
   Because `present` was called at 12:04:22, the 12:04:25 turn ended with `completed` Off, and plan
   `10/13`; The second round at 12:13 ended with `11/13` Off.
2. **Why does the model think it's okay to wrap up? **
   The third result message received by the model is "give a final reply"; tool returns `ok:true` and writes
   "Joined the ongoing dispatch and wait for the result", there is no field stating "3 items left".
3. **Why are the result messages contradictory? **
   `buildResultMessage` writes "check evidence / processing blocked / give final reply" into a list of responsibilities.
   If branch is not completed, add item 4 "dispatch again"; `buildResultSummary` is also fixedly written
   "Please main agent check and integrate". **There are two commands "end" and "continue" in the same control message. **
4. **Why is there no mechanism to stop the ending? **
   plugin only subscribes to `agent/pre-step` and does not subscribe to the round end event; officially provided
   `agent/turn-stopping` (serial, await before boundary submission, listener can `agent.steer()`
   Let the machine reread the inbox) is not used at all. The budget suspension is just a "continuation" in the copywriting.
5. **Why is no regressiontest found? **
   1.8.4 only repaired "Ended ∧ Currently working on" (I11), `workplan-budget-pause.test.ts`
   Only assert the status list after the pause, never assert "what is the instruction given to the model when it is not completed".

System layer reasons: ** "Complete" has four announcers (model description, tool return, status list, round boundary),
But there are no arbitration rules; the only enforceable boundary events are not subscribed. ** Just use asynchronous dispatch
When the time between "budget arrival" and "subtask settlement" is extended, this gap will inevitably be filled.

## 3. Implemented fixes (1.8.7)

| layer | Change | landing point | Verify |
|---|---|---|---|
| Result message | When unfinished, the first sentence is "Unfinished: d/t completed, N items remaining"; Article 3 of the responsibilities is changed to "[Unfinished, delivery prohibited]", and the recovery action is fixed to Article 4; "Give a final reply" only appears when it is fully done. | `src/plan.ts` `buildResultSummary` / `buildResultMessage` | `tests/workplan-turn-stop-gate.test.ts` Use cases 1, 2 |
| closing instructions | Added `buildStopSteerText()`: clarify the remaining amount/ID, prohibit the wording of present and "completed", and give the only recovery action | `src/plan.ts` | Use case 3 |
| toolreturn | Render is divided into three states: "Running started, not yet completed" / "Unfinished: completed d/t, N items remaining" / "Completed"; the schema adds `complete` and `remaining`; the tool description states that `complete=false` must keep running | `src/host.ts` `createDispatchTool`; `src/runtime.ts` `dispatchToolOutputSchema`, `completionFields` | `npm run check` + use case 2 |
| prompt | Added Articles 5 and 6: the only completion criterion is all done; `ok:true` does not mean complete; before completion, `present`, "Completed", and closing replies are prohibited; if there are real obstacles, the reply must begin with "Unfinished: N items remaining and why" | `src/host.ts` `PROMPT_SECTION` | `tests/workplan-host.test.ts` |
| turn boundary | Added `onTurnStopping` and registered to the official `agent/turn-stopping`: when there are still unfinished items, wait for the running dispatch first, and then `agent.steer()` injection "plan is not finished, this round is not Off"; up to 2 times per round; all done/Cancel/non-task round will be released directly | `src/runtime.ts`、`src/host.ts` | Use cases 4, 5, 6 |

## 4. Why can it be truly blocked this time?

The semantics of `agent/turn-stopping` (of `@deepseek-ai/dsh-agent`
`lib/types/runtime-types.d.ts` original text):

> Awaited before the boundary commits — a listener that objects steers
> (`agent.steer(...)`) and the machine re-reads its inbox: fresh steering runs
> another step, none closes the turn.

That is: the listener is awaited before the boundary is submitted; as long as `steer` injection new message, the machine will run one more step without Off
round. `@deepseek-ai/dsh-workspace-changes` in the same warehouse is registered on the plugin root `ctx`
(`lib/index.js:1067`), proving that the agent scope event can reach the root listener. **prompt and copywriting
The model can only be convinced that this event can block the ending itself - the superposition of the two is the root cause. **

## 5. Still to be verified/residual risk (inappropriate conclusion)

- The actual behavior of `agent/turn-stopping` has not been verified on `dsh web` after restarting the machine.
  (plugin is loaded when `dsh web` starts, **must restart once to take effect**). Currently there are only type definitions,
  `dsh-agent-loop` source code and use cases in the same warehouse have three indirect connections: evidence.
- `state.activeTurns` is only set in the "real task round"; the round triggered by the user saying "continue"
  Will not be set (`isVagueContinuation` returns early). 1.8.8 used
  `turnCarriesPlanWork()` adds "subagent settlement / workplan result / continue command"
  The awakening round, but the purely manual "continue" round still does not steer; the `present` of this round will still be leveled by tool
  Gate rejects, and plain text closing is only subject to Articles 5 and 6 of prompt.
- Maximum of 2 steers per round: In extreme cases, the third round may still end with unfinished items; at this time, the interface is the same as
  The copy will clearly say "Unfinished", but it will not indefinitely prevent the model from ending the round.
- The incident session itself still stops at 11/13; if you need to complete T12/T13, you should say "continue running this plan" to main agent.
- The client card still uses "Ended · This round's budget has been exhausted, you can continue"; the wording of the card has not been changed in this round, only guarantees
  Chat replies no longer pretend to be finished products.

## 6. Reproduction and verification commands

```bash
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
npm run check # tsc --noEmit, no output expected
npm test # Expect 220 tests / 220 pass / 0 fail
git log --oneline -3 # Expect to see this 1.8.7 commit
```

## 7. 1.8.8 patch: add the second bypass path discovered by the audit

After 1.8.7 went online, when auditing the T7 review accident turn 2 of plan `wp-6753e19f`, we found: the gate of 1.8.7
Only "the round with the real task mark" is covered, and the second round of the incident is the settlement notification of T11 subagent
(`subagent-settled`) Awakened - `humanMessages()` only recognizes human `user` messages, `maybePlan`
In this type of round, when returning early, `state.activeTurns` is not set, and `onTurnStopping` is released on the first line.
At the same time, `present` still only has prompt constraints and no tool level interception. Taken together, the two are exactly what happened in the accident.
The complete path of "11/13 Ending + Presentation of Semi-finished Products" (H9, H10).

Complement of 1.8.8:

- **H9**: Added `turnCarriesPlanWork(session, turn, record)`, from `session.seq - 1`
  `workplan-result` /
  `workplan-continue` Category 3 sources; `subagent-settled` also requires
  `source.senderSessionId` belongs to the sub-session of this plan, and the settlement unrelated to subagent will not be accidentally activated.
  `onTurnStopping` is changed to "not in taskmarker in this round **and** does not carry plan work in this round" before it is released.
- **H10**: Added `presentDenialReason(agent)` in `src/host.ts`
  `ctx.tools.guard` intercepts `present` before execution; the root sessionplan is rejected before it is completed, and the copy is listed
  The remaining items are given, and two ways out are given: "Continue running first / `dsh_workplan_cancel` if it is really impossible to continue."
- **Included**: All will no longer idle when the remaining items are blocked (there is no executable subtask, steer will only
  consumes rounds), but `present` is still rejected.

Verification: `npm run check` no diagnostics; `npm test` 220/220; `npm run build` five products
sha256 is consistent. The running `dsh web` still needs to be restarted to take effect.

## 8. 1.8.9 patch: progress rollback after restart and two remaining bypass paths

After 1.8.8 went online and user restart served the web, `wp-6753e19f` returned from 13/14 to 5/14. The root cause is not there
Writing while playing back: `reconstructFromSession` has only one set of `plan/statuses`, which appears in session
When the second plan ("wp-dd26f206" generated by "continue" was misjudged, seq 1223), the previous plan was
Push freezes snapshot and stops receiving subsequent events. `wp-6753e19f` late 7/14 result (seq 1337)
The `done` change (seq 1517–1532) with six T9–T14 was discarded due to `planId` mismatch,
After restarting it always goes back to 5/14 when it was frozen.

Complement of 1.8.9:

- **Replay is divided according to planId**: `ReplaySnapshot` uses `plan.planId` as the key; `plan` /
  `result` / `update`
  `planId` routing, when `targetPlanId` is explicitly specified, the plan will be returned first. Using 1657 event
  Real log replay, `wp-6753e19f` reverts to 13/14 (only T5 blocked).
- **Settlement round is based on session pedigree**: Budget suspension resets unfinished items to `pending`, and
  `normaliseStatusEntry` forces clearing of `childId` for `pending` (invariant I6 is also not allowed
  `pending` carries `childId`). The T11 in the accident therefore disappears from `planChildIds`. New
  `isChildSessionOf()`, use `header.parentSession` to determine the pedigree, no longer dependency volatile fields.
- **evidence hard gap for `present`: All `done` but exists `verification === 'failed'`,
  `present` is present when `acceptance[].result === 'fail'` or non-empty `missingArtifacts`
  It was rejected before execution, and prompted to `dsh_workplan_update` to supplement the certificate or change it back to `blocked`.
  `legacy`/unstructured evidence is a soft gap and is still bound by prompt and the result message; blocking them will make
  The old plan is permanently undeliverable, and the only way left is `cancel`, which is a new deadlock.

Verification: `npm run check` no diagnostics; `npm test` 223/223; add three new regression use cases
(Replay split account, settlement interception after clearing `childId`, `present` evidence gap).

Residual: After Cancel plan `planIncomplete` is `false`, `present` will be released (the current semantics is
"Cancel only delivers intermediate results, and the text must indicate that it is not completed"); `status === 'done'` but
When `acceptance` is empty, it will still be received according to the structure, and the clear error can only be blocked by self-check failure.

## 9. 1.8.10 patch: playback window crosses plan message

1.8.9's account split by planId passed the verification on the short log, but after restarting it still failed for `wp-6753e19f`
Return the latest plan. The reason is that the playback window is fixed to the latest `MAX_HISTORY_EVENTS` (2000) events,
This session has grown to 2256 events, and the plan message of `wp-6753e19f` is in seq 22, which has already been
Outside the window: `ensure()` is never executed, snapshot does not exist, `reconstructFromSession` returns
`null`, `status` and `dispatch` together return the new plan in memory.

1.8.10 When `targetPlanId` is passed in explicitly and the plan is not found in the window, move forward from the start of the window
Scan the plan message and move the playback starting point forward; default playback remains unchanged. Replay of the same 2256 event log
`wp-6753e19f` gets 13/14 (only T5 blocked). `npm run check` without diagnostics;
`npm test` 224/224。

Residual: default playback is still only guaranteed to be the latest plan. To continue running the old plan in session where multiple plan coexist, you must explicitly pass the
`planId`。

## 10. 1.8.11 patch: pedigree and repeated playback under real life cycle

The pedigree judgment of 1.8.9 and the judgment replay of 1.7.0 each have one that is only exposed in the real life cycle.
defect, located by the post-restart verification of 1.8.10 (T3, T7 of wp-91b6a96b):

- **The pedigree determination will inevitably become invalid when the settlement message arrives. ** of `dsh-subagent`
  `finishDisposal` first `await activation.handle.dispose()` (`lib/index.js:2026`),
  Only after `notifySettlement`(`:2040`). When parent session receives `subagent-settled`,
  The child session has been removed from the live storage and `ctx.sessions.get(senderId)` is always `undefined`.
  1.8.9's `isChildSessionOf()` is therefore never established in the real life cycle, accident turn 2
  path can still bypass the gate; T7 probe A1a (true dispose sequence) measures steered:0.
- **Manual correction was replayed twice. ** Once `dsh_workplan_update` while leaving durable
  `workplan-update` message with paired `tool/result`. To play back, press the message app first.
  (revision 4, `updatedBy: agent`), press tool again to apply the result
  (revision 5, `updatedBy: system`, summary is overridden), T3 in six `done`
  Recurring in the revised sentence.

Complement of 1.8.11:

- Recognition of relatives adds a third source: the parent session's own `subagent/catalog` event (added when spawning,
  restart, replay, and budget reset are not overwritten). The order is childId → live lineage → spawn record;
  It was released only if all three places failed to hit. Scan by `session.seq` cache to avoid O(n) rescans per round.
- Playback records the seq and status of each durable change; pair `tool/result` followed by the status
  Skip the second `applyStatus` if they are the same. Durable messages are still sent by `tool/result` in their absence
  Effective independently, maintaining the fault-tolerant semantics of 1.6.0.

Verification: `npm run check` no diagnostics; `npm test` 228/228 (3 new items added: dispose and then press
spawn records recognition of relatives, no record in the three places is not activated, and manual modification of judgment is only written once).

Remains: `subagent/catalog` can only prove "this session spawn passed it", but cannot prove "it belongs to
"plan"; when two unfinished plan coexist in the same session, any subagent settlement may cause the gate to
Steer for the current record. This deviation will not allow unfinished delivery, but will only require one more continuation. Be thorough
To eliminate, the ownership of childId→planId needs to be persisted during spawn (1.8.12 candidate).

## 11. 1.8.15: Cancel final state, long session playback and plan selection of present

After 1.8.14 was released, three independent reviews (T4e Cancel semantics, T5c running identity, T3 boundary carpet)
Four more types of defect were detected on 1.8.13 / 1.8.14 bytes:

- **After cancellation, dispatch will still start department Agent. ** `dispatchTool` only checks in memory
  `record.phase`, Cancel only marks plan as canceled, but does not close the dispatch entry;
  `activationCalled: true`, `ok: true`, 2/2 all done canceled plan will also be
  Silence is rewritten as `phase: 'done'`.
- **dispatch writes another Cancel message for the second time Cancel on the way. ** Idempotent guard requirements
  `!record.dispatchPromise`, while Cancel is happening while dispatch is in progress, the guard is bypassed.
- **The result message of the Cancel round still teaches "continue dispatch". ** Summary and Article 3/4 Responsibilities without Cancel
  branch, contradicting stop-steer's "don't dispatch" (T4e F3, T3 C14/C15).
- **Long sessiondefault playback returns null. ** Window starting point of `MAX_HISTORY_EVENTS = 2000` is possible
  Falling after the plan message, `reconstructFromSession` returns null, `present` cannot see plan
  And release silently (T3 B4). Also `buildHash` does not cover `lib/watchdog.js`,
  `/dsh-workplan/plans` payload has no version identity (T5c).

Complement of 1.8.15:

- code: 'PLAN_CANCELLED'`,
  Return before starting any subagent.
- `cancelPlan` records `abortRequested` on the way to dispatch; the second time Cancel returns
  `alreadyCancelled: true`, no more durable messages will be appended.
- `buildResultSummary`
  It is clear that "it has been Cancel, it shall not be delivered", and it is forbidden to dispatch again.
- The default playback window sweeps forward to the last defined plan message; **default contract is still the "last definition"**,
  Because the same default answer is also fed to `dispatch`, changing it to "last activity" will cause the old plan to intercept the new task
  The dispatch target. `present` is changed to give priority to rebuilding according to the `planId` named in this round's message.
  (`currentTurnOf` + existing `planIdFromTurn`), so that after A is defined, B is defined,
  When the result of A finally arrives, A is judged instead of B.
- `buildHash` incorporates `watchdog.js`; `plansPayload` returns `version` and `runtime`.

Verification: `npm run check` without diagnostics; `npm test` 252/252 (new
`tests/workplan-1815-guards.test.ts` 6 items, covering the above four types of defect and identity fields).

Residual: The rejection of present after P3 canceled is borne by `deliveryReadiness`, test
The nail is "rejection + copywriting"; there is no end-to-end present evidence within the live session. default replay and
`present`'s "this round plan" determines the `turn/start` and settlement messages in the dependencysession log,
session whose logs are archived/truncated can only be returned to default for playback.

## 12. 1.8.16: present must check plan for the entire session

After 1.8.15 was delivered, this session made a living E2E: directly call `present` to deliver the root cause report.
At that time `wp-6753e19f` was still 13/14 (T5 blocked), but `present` returned successfully.
The reason is not that the gate is not written, but that it only judges "plan named in this round's message / plan last defined"——
The plan wp-4038784e finally defined in this session was ready on 7/7, so the gate saw a completed one.
The plan, let go of another unfinished plan.

This is the same kind of mistake as the accident scene: there is no binding between the delivery action and the "really unfinished work".
Complement of 1.8.16:

- `sessionPlanRecords(session)` scans the entire session log and collects all occurrences
  `planId`, reconstructed one by one with explicit planId (`reconstructFromSession(session, id)`
  Comes with window retracement) to get the current status of each plan.
- The gate seeks the union of all plan that are not Cancel and are not ready: as long as there is one, reject it
  `present`, and list plan, completion number, remaining subtask and evidence gaps one by one in the copy.
- The canceled plan does not participate in the union of "blocking other plan" - the accident session will be accumulated forever
  Pushing Cancelplan, if they are allowed to block permanently, the delivery will deadlock. But if the canceled plan is exactly this round
  Or the one pointed to by the current record is still rejected as "Cancel ≠ Deliverable" (the semantics of T5-C remain unchanged).

Verification: `npm run check` no diagnostics; `npm test` 253/253 (added one more plan use case);
The build product is sha256 consistent.

Remaining: `present` has no parameter to declare "which plan this delivery belongs to", so it can only be based on session level
Conservative rule judgment. If multiple plan are introduced in parallel delivery in the future, they need to be explicitly carried in `present` payload
planId, or establish a permanent association between the product and plan.

## 13. 1.8.17: The `errors` field in the replay record is missing, causing the entire holiday to be blocked.

17:51:37, dispatch of `wp-40ce5eee` aborted at the 20-minute budget boundary, resulting in message T5–T10
Six items All marked as

```
error: record.errors is not iterable
```

Among them, T5, T6, and T7 have started the real subagent, and T8–T10 has not yet had their turn - they are not failures,
Was caught by a `TypeError`.

Direct cause:

1. There is no record of `wp-40ce5eee` in host at 17:30:21 restart, memory;
2. `dispatchTool` walks `needsRebuild` and uses `reconstructFromSession` from session log
   Rebuild records;
3. The objects returned by reconstruction include `plan/statuses/phase/createdAt/...` and no `errors`;
4. When the budget is up, `disposeActivation` is written when cleaning up subtasks.
   `record.errors = [...record.errors, `${subtaskId} dispose: …`]`；
5. Expand `undefined` throws `TypeError: record.errors is not iterable`, which occurs in this round
   The catch of the scheduler records the remaining subtask as blocked.

This chain is similar to the accident scene: **The two data sources (real-time cache/log playback) have inconsistent shapes,
Failure is amplified on the boundary as "the rest failed"**. The purpose of playback is to allow plan to continue after restarting.
But the record it returned had one field less than the memory record, so the round that was supposed to continue was blocked by itself.

Fix (1.8.17):

- `ReplaySnapshot` adds `errors: string[]`; incorporated when replaying result messages
  `result.errors` (last 20 records); the returned records always have an `errors` array.
- All `[...record.errors,...]` Expand point supplement `?? []`, covering dispose failure, retry description,
  Insufficient remaining budget, subtask timeout, timeout status writing failure, budget closure, and seven error records.
- `tests/workplan-replay-errors.test.ts` Two items: Playback records always have an `errors` array and
  Keep the durable failure line; when replaying the record and redistributing it, subtask will only be remembered as an error and will not explode the whole round.

Verification: `npm run check` no diagnostics; `npm test` 255/255; 5 products sha256 before and after building
consistent.

Residual: This crash occurred on the combined path of "budget abort + dispose failure"; if new additions are made in the future
In the recording field, there may still be similar drifts like "real-time cache is present but playback is not." A more thorough remedy is to let
Both paths share the same record factory, or run a shape check (schema) at the end of playback
assertion). This provision has not yet been implemented.

## 14. 1.8.18: empty plan, canceled restart and write protection of delivered files

The full plan `present` gate of 1.8.16 solves the problem of "look at which plan", and 1.8.18 solves the problem of
"Zqx0qzx itself is not considered a delivery object" and "Can the file be modified after delivery?"

### 14.1 empty plan (U6)

`deliveryReadiness` of `ready = total > 0 &&...` means `stages: []` of plan
It will never reach ready; and the candidate set of `present` only looks at "whether it is done/whether it is ready", so
Empty plan will be permanently rejected with the wrong copy "0 subtask have been done". Empty plan is not normal
What the plan can produce (`validatePlan` will reject) can only come from abnormal historical information; treat it as a delivery object
Judgment is meaningless. Fix: `definedSubtaskCount(plan)` determines whether a candidate participates in the gate, empty plan
Release; if the error is so abnormal that it cannot be calculated and defined, press "Unable to judge" to continue fail-closed.

### 14.2 restart after cancellation (T5 E1/E6)

CanceltoolMy contract says "If there are still unfinished items or evidence gaps after cancellation, the present will still be rejected."
But in the sequence "Cancel unfinished plan → restarthost → present", during playback the live record and
In this round, plan does not exist, the candidate set is empty, and the gate is directly released. Fix: `lastGateablePlanRecord()`
Fall back to the most recent plan with defined work, plan that was Cancel but unfinished and therefore still rejected; while retaining
Two invariants - the newer ready plan is not blocked by the historical Cancel item, and the empty plan cannot be used as a shield.

### 14.3 Write protection of delivered files (T7-N2)

`present` does not copy the content (tool original description: the user opens the current files),
`write`/`edit` also does not verify that the path has been delivered. The late round of the incident was carded at 12:04, at
12:13 After rewriting the same report twice, the content behind the card the user clicked has changed. Fix:
When `present`, record "the then defined plan id + path" into snapshot; add
`fileWriteGuardReason`, `write`/`edit`/ in root session to the same path
`str_replace_editor` Checks whether these plan are not ready yet. If not ready, reject and give continue /
Cancel / Exit for re-presenting. The newly created plan after present is not in snapshot to avoid putting the normal
The revision is stuck.

### 14.4 verification

- `tests/present-gate-evidence.test.ts` 8 items: A1/A2 regression accident shape, A3 empty plan,
  A4 plan mode prevents deadlock, A5 filters according to definition, A6 still rejects restart after cancellation, A7 history Cancel does not block,
  A8 empty plan shield is invalid.
- `tests/workplan-presented-write-guard.test.ts` 7 items: rejection and export, path normalization,
  New plan is released, ready is released, Cancel is released, non-root session/plan mode is released, and only three writes tool are accepted.
- `npm run check` has no diagnostics; `npm test` 270/270; the sha256 of 5 products built twice are consistent.

### 14.5 residual

- Write protection only covers direct write tool calls of the root session; shell redirects, symbolic links, subsession writes
  Not covered (listed in T7 §9.7).
- After the code is dropped, the instance is not yet running for verification: the process is still loading 1.8.17 before the patch is submitted, and the live write is rejected.
  The `present` behavior needs to be run by pressing the T7-N3 list after restarting.
- 1.8.18 shares the working tree with concurrent engineering changes, and is reviewed as a whole when submitted, without separate cherry-picking.

## 15. 1.8.19: Timeout and budget interruption shall not erase the placed products.

### 15.1 accident (2026-10-31 23:07–23:23)

- T10 (child session `a0d5b134...`) started at 22:58:20, received at 23:07:25
  `turn/end {"kind":"aborted","reason":{"kind":"parent"}}` - This is a full 20 minute round
  The parent of budget (`TOTAL_TIMEOUT_MS = 1200000`) is aborted. The model does not stop by itself or is completed.
  Nor is tool reporting an error. Its coverage product 23:06:26 has been placed; budget branch resets the status to
  When `pending` is pressed, `applyStatus` is semantically cleared `childId/startedAt`, and the card is Show
  "Never started."
- T11 (`031225ef...`) and T12 (`7934905a...`) started at 23:08:38, received at 23:23:38
  Parent abort of `turn/end` - exactly 900 seconds hard cap (`CHILD_TIMEOUT_MS = 900000`).
  T11's `T11_index-registration-and-scan-review_20261031.md` (32,996 B) vs. T12's
  `T12_gap-backfill-report_20261031.md` (51,547 B) was placed at 23:22–23:23 respectively, and Bi was killed
  4–60 seconds early; parent session only sees `blocked/execution limit reached` and no trace of the product.
- Judgment: The deliverables of the three subtasks have been completely placed on the market. The judgment was changed after main agent reviewed it.
  T11/T12/T13 done (wp-79fb0f9e 13/13); but the accounting of "timeout = nothing done" must be repaired.

### 15.2 fix

- `timeoutBlockedPatch`: For hard timeout, first compare the `outputs` declared by subtask to the disk and hit the
  Files are written into `error` and `artifacts`, and misses are entered into `missingArtifacts`; the judgment remains unchanged.
- `budgetResetError`: Budget reset error retains the previous round of `childId` (first 8 digits) and runs
  The seconds and placed products are still `pending` (can be continued) after reset.
- `resumeHint` of `buildChildPrompt`: The next try will first list the products that have been placed in the previous round, requiring
  After checking, only fill in the missing parts and do not rewrite the whole step.
- `PROMPT_SECTION` Article 7: Make "timeout ≠ nothing done" a hard rule for main agent.

### 15.3 verification

- `tests/timeout-artifact-evidence.test.ts` 4 items: timeout products are entered into error/artifacts,
  No product, no system, budget reset, save sub-session and duration, prompt continuation segment.
- `npm run check` has no diagnostics; `npm test` 274/274; the sha256 of the two build 5 products is consistent.

### 15.4 residual

- The 900-second upper limit and 20-minute budget are policy values and have not been changed; the timeout is still not automatic, only guaranteed
  "Zqx2qzx will not be lost, retry will be well-founded, and prompt will not be rewritten."
- The running process still loads 1.8.18; the liveness verification of 1.8.19 needs to be restarted.

## 16. 1.9.0: Final state decoupling, Cancel/ is replaced and no longer blocks the door infinitely (2026-11-01)

### 16.1 Phenomenon and mechanism

- After `wp-bea31753` was Cancel (0/8), `present` still selected it as "the last decipherable plan" and blocked it hard
  (`runtime.ts:3253-3261` writes back to live → `3267-3286` rejects); same as plan `dispatch`
  Return `PLAN_CANCELLED` (`2620-2635`), and the closing steer says that neither can be done → two-way deadlock.
  Log example: seq 7167 cancel → 7174 present → 7175 `isError`.
- The root cause is that the two sets of judgments are contradictory: 1.8.13 is still considered undeliverable as "Cancel", and 1.8.16 is regarded as Cancelplan
  Exclude the unfinished union of all session; roll back branch to retrieve the final state plan alone, so Cancel cannot be released
  You can't block the door.

### 16.2 fix

- `TERMINAL_PHASES`
  `reconcilePhase` no longer changes the final state back to active.
- Final state decoupling (D1): The final state plan does not enter the global unfinished collection of present and is not automatically written back to live.
  The ending steer is not automatically triggered; it is only determined when the structured roll call is made in this round (D2, `cancelled` copywriting
  retained verbatim).
- `superseded` only does reading/determination/rejection: `supersededBy.successorPlanId` is missing and accepted
  plan terminates or is not ready ⇒ `SUPERSEDED_STALE`; it will be released only when plan is ready. The writing path is not in this version.
- `dispatch` returns `PLAN_SUPERSEDED` for `superseded`; `cancelled` returns the body unchanged.

### 16.3 semantic changes (must be disclosed)

- Old behavior: CancelAfter an unfinished plan, present refuses even if it is not called in this round (T5-C).
- New behavior: The final state plan that is not named in this round no longer blocks delivery; **Cancel is still not completed**——
  The record is still canceled 0/N. When calling it this round, it is still blocked by pressing "Cancel + present cannot be called".
- Reason: Cancel is stopped by the user; letting a stopped plan permanently block the delivery of the entire session is more costly than
  "Delivery after cancellation". If you need to "prohibit delivery after cancellation", you should keep the plan as active and
  Use update to patch evidence, not Cancel.

### 16.4 Verification and Residuals

- `npm run check` has no diagnostics; `npm test` 274/274; the sha256 of the two build 5 products is consistent.
- Update the old assertion of "Cancel is always rejected" in A6/A8, delivery-gate and turn-stop-gate to
  "Release without roll call/hard stop by roll call".
- Remaining: `superseded` write path, P1 `EVIDENCE_GAP` rejection code unification, W1 digest normalization,
  W5 and real Cancel envelope replay joint test, in vivo restart verification.

## 17. 1.9.1: Reissue follow-up for the sub-session that was "suspended but the product has been delivered" (2026-11-01)

### 17.1 Facts

- Accident night three pieces session `a0d5b134` (qa:T10), `031225ef` (engineering:T11),
  `7934905a` (writing:T12) was budgeted by the whole round and 900s at 23:07:25 / 23:23:38 respectively
  The upper limit of subtask abort; all three final rounds are `turn/end = aborted/parent`.
- ledger side three have already been `done + verification=structured + acceptance full pass`
  (durable seq 6197/6464/6471), parent sessionrestart only replays ledger
  (`runtime.ts:1541`), does not overwrite the child session's `turn/end`.
- DSH Web sub-agent list read-only `subagentTiming.lastTurnCompleted`
  (`dsh-client-ui-subagent/lib/client.js:203-204` copy, `:272` status point),
  This field is launched by the last round of sub-session `turn/end` ⇒ The two data sources 3/3 conflict, and the interface is always gray.

### 17.2 disposal

- User 2026-11-01 explicitly agreed to "reissue follow-up to make the three lines of circled bets truly turn green" (Path A).
- Added `dsh_workplan_followup`: call the official
  `subagents.sendMessage(sender, targetId, content, {signal})`. Semantics of service
  is "delivered to the sender's direct parent/direct continuable child; the running target receives it in the next step,
  The idle target starts a new round, and the absent direct sub-session cold recovery" - exactly what path A needs.
  follow-up instead of falsifying records.
- Guard: root session, catalog direct child session, message is not empty and ≤4000 characters, service is missing/
  Delivery exceptions all fail explicitly; tool does not write plan status, does not trigger present, and does not change
  `lastTurnCompleted`。
- Added 3 new `tests/workplan-followup-tool.test.ts` items; total amount 277/277.

### 17.3 Boundaries and Residuals

- The reissue is successful ≠ The interface turns green: you must wait for session to finish running by itself and `turn/end = completed`.
- If the child is stopped by the budget/cap again, the gray points will remain; no changes to the projection or handwritten turn/end are allowed.
- This version will not be automatically reissued: tool must be called by main agent with explicit authorization from the user.

# dsh-workplan 3.1.7

## 3.1.7 — 2026-11-21 (continued from evidence layering: full blueprint + audit trailindex + original text of placement)

3.1.6 allows expert to connect with the **complete** registration evidence (previously only the first 300 characters of approach). The evidence is complete,
However, approximately 2,374 words need to be posted repeatedly at one time (actually 5 copies of real sample: 1,775 / 2,234 / 3,420 words), of which
**About 73% are audit trail** (task sorting, resources, tool, prepared list, ready evidence), which really guide the implementation
`approach + approachBasis` only accounts for about 27%.

Cutting the upper limit from 6,000 to 3,000 is **losing evidence** (the model will be redone or guessed if it cannot be seen), not a permanent solution. 3.1.7 changed to
"**evidenceDon't lose anything, but you only pay for what you must do**":

- **Full blueprint**: `approach` (method process steps) + `approachBasis` (basis) word by word prompt——
  These two paragraphs directly determine how to execute and must be visible to the model.
- **audit trailindex**: `problemAnalysis/resources/tools/prepared/evidence` only gives
  The size of "N items / M words" is index, and the text will not be repeated.
- **Complete original text placement**: When continuing, write the original registration text after disinfection to workspace
  `reports/wp-start-evidence-<planId>-<subtaskId>.md`（`persistStartEvidenceFile`），
  prompt gave the path and noted "Read when checking verbatim, do not rewrite from memory."
- **Safety valve**: Unable to get cwd, directory read-only, evidence illegal ⇒ Return null ⇒ Call point **Return to full text injection**
  (3.1.6 behavior), evidence will not be lost due to this path under any circumstances.

Actual measurement results (recalculated for the same batch of 5 real registrations evidence): Following prompt, the average number dropped from **2,656 words to 1,048 words**,
**Save 1,608 words (approximately 997 token)** for each successive round; 8 expertdepartment save approximately **7,975 token** for each round.
Files written to disk are purely local writes and do not generate model calls; reading only occurs when the execution really needs to check the original text.

fail=0 / cancelled=0 / todo=1**
(Four new gatekeeping cases are added: hierarchical summary only contains blueprint and index, full text is returned when there is no reference, the downloaded file contains the complete original text, and illegal input returns null); anchor point 82/82.
`package-lock.json` / `PLUGIN_VERSION` / `meta.version` /
README / tool surface fixture unified **3.1.7**.

## 3.1.6 — 2026-11-21 (Covering "Contest of Responsible Person Identity" and "Phase-0/Phase-1 Caliber Conflict")

On-site review: After verifying T2 and T3 in plan each failed once (`SELF_EFFORT_MISSING`), retry, `noticeChannel`
Remember `NOT_OBSERVED_IN_SESSION_LOG`. After returning to the source code, I found two root causes of the conflict between local logic and overall logic.
This cycle is completed once and for all.

### 1. The identity of the person in charge is only in memory. As soon as ledger is rebuilt, "this person is not found" (the root cause)

- **Phenomenon**: The first thing to do after department lead is started in phase-0 (low file) is to adjust
  `dsh_workplan_delegate(action="review"/"direct")` registers the reasoning level; but the entrance press
  `childId` will check its own row. If it cannot be found, it will report `NO_SUBTASK` (childId is not registered) → the level cannot be registered.
  → Phase-0 settlement gate report `SELF_EFFORT_MISSING` → Platform retry once, one round is in vain.
- **Root cause**: `writeSubtaskStatus` only changes memoryledger (`record.statuses`), **does not write durable logs**.
  Any ledger reconstruction during the round (manual dispatch, `update` change of judgment, restart replay) will use durable
  The log is reconstructed and the `childId` in memory is lost.
- **Revision** (`src/runtime.ts`):
  1. Added **dispatch instance table** `activationRegistry` (`WeakMap<ctx, Map<childId, {planId, subtaskId}>>`),
     Register at three dispatch points: the first-level person in charge (`executeSubtask`), the third-level expert (`delegateTool`),
     self_effort Continuation(`newChildId`). It is an objective fact within the same process and will not be lost when the ledger object is rebuilt.
  2. The `delegateTool` entrance adds two steps to identify relatives: first press the dispatch instance table to retrieve the row corresponding to this session, and then press
     `childIdHistory` (change the main file) recognize the old session; immediately adjust `persistChildIdentity` after recognizing it
     **Additionally write `childId` into the durable log**, and it will be self-certified next time it is rebuilt.
  3. `buildUpdateMessage` payload adds `childId` (additive), the main playback and WAL consumption channels
     Everyone recognizes it ⇒ The identity has the same origin as ledger, no longer two sets.
- **Effect**: ledger reconstruction no longer results in "no such person found"; `SELF_EFFORT_MISSING` and the subsequent unnecessary retry
  Disappears from the root; the old log does not have this key, and the read side has zero migration.

### 2. Phase-1 was told at the same time “Don’t redo it” and “You must do the first three steps first” (uniform caliber)

- **Phenomenon**: At the top of the phase-1 task book is the `phase-0→phase-1 continuation` block, which clearly says "Do not redo the work completed in phase-0";
  The first item in the "Execution Requirements" below reads "To execute your own task**, you must first complete the first three steps of the five-step working method." The same copy task brief
  The two instructions here are in direct conflict, and the model can only choose one of the two: redo the first three steps (burning token in vain, and may also overwrite the registered evidence),
  or breach of enforcement requirements.
- **Amendment**:
  - `src/plan.ts` `buildChildPrompt`: press `phaseZeroContinuation` to shunt - clear when continuing
    "The first three steps have been completed and registered in phase-0. Do not redo or re-register. Perform directly from the fourth step."
    Only verification and incremental addition are done; if the continuation block (old plan/no phase-0 product) cannot be obtained, the original caliber is retained.
  - `src/llm-rules.ts` `buildDelegateePrompt`: experttask briefSimilarly, the first item is changed to "The first three steps have been registered.
    Don’t redo it, just start from step four.”
  - "The platform will immediately continue session** with your self-configured file** to enter phase-1" that appears everywhere (including phase-0 task brief, low direct execution rejection copy, continuation block text, runtime hint) is changed to
    "Continue (host** executes session** again and carries this phase product, not the current evaluation session)" - host
    spawn is a new session every time (`manager.ts` every time `randomUUID()`). The old statement is inconsistent with the mechanism.
    It will make the person in charge mistakenly think that "I am still the same session" and thus not write the phase-0 product into the follow-up briefing.
- **Effect**: A sentence appears only once, and a phase has only one caliber; phase-1 does not redo the first three steps.
  Also no longer fights with phase-0 registration evidence.

### Second supplement: How much do you know about the results of the first three steps when continuing?

Since it is required to "do not redo", the executor must be allowed to see the results of the first three steps, otherwise it is equivalent to letting him jump with his eyes closed.

- **Responsible person (phase-1)**: Continuation block carries **Register evidence original text in full** (`renderStartPhaseEvidence(sanitizeStartPhaseEvidence(effortRow.startPhases))`, subject to the unified upper limit of 20 items × 800 characters, total 6000 characters) + phase-0 spoken summary (truncated at 600 characters, saved existing design of token).
- **expert (phase-1)**: The old implementation only backnotes the first 300 characters of the second step `approach`; this round is changed to also carry **register evidence original text in full** (`renderStartPhaseEvidence(leafStartPhases)`), and indicate at the beginning "host executes session again, not the phase-0 just now Evaluate session".
- **Honesty Boundary**: `all results ≠ Allcontext` of phase-0 session. host does not inherit the parent sessionconversation, phase-0 what has been read or thought cannot be moved in its entirety; what can be moved is the registered written evidence**. Therefore, the scope is limited to "**Do not redo the parts covered by the registration evidence; gaps in details that are outside the scope of the registration and are really needed for implementation shall be filled first and then executed (only the gaps will be filled, not reinvented)**" - This is also the reason why the wording "absolutely do not redo" was also changed in this round.

### 3. Verification

- `npx tsc -p tsconfig.json --noEmit` passed.
- `npm test`: **pass=1416 / fail=0
- `package-lock.json` / `src/host.ts` `PLUGIN_VERSION` / `meta.version`
  Unified to **3.1.6**; tool surfacebaseline fixture synchronization.

## 3.1.5 — 2026-11-20 (The third level of completion homologous projection: expert completed and department rows not summarized are no longer inconsistent with each other)

### 2026-11-21 Late supplement (according to the T12 range decision order, All 39 must be changed: P0 stuck 7 + P1 lost data 4 + P2 gate 16 + P3 repeated injection 12)

In this round, 39 All items that were determined to be “must be changed” in the second round of all-round review (87 issues = 42 true contradictions + 20 redundancy + 4 documentation inconsistencies + 21 design trade-offs) were dropped into the source code. After each modification, `npx tsc --noEmit` + `npm test`, finally **1409 passed / 0 failed / 1 todo** (baseline 1394 + 15 new gatekeeping cases), anchor script 78/78 was established.

**P0 dispatchledger and entrance snapshot (7 items, cure "stuck/backward")**
- U-63/U-64/U-68 (src/runtime.ts + src/plan.ts): `delegateTool` adds `liveRow()`, revisions and delegates of `persist` are all based on the current ledger** instead of the closure old snapshot; new `mergeDelegateEntriesMonotonic` (entry-level monotonic merge: low rank does not cover high rank, same rank only recognizes later timestamps, entries to be instructed will never be covered, sent notification marker does not fall back, childId is stable; **Exception for new round of attempts** - different childId + running is regarded as explicit reassignment by the person in charge, replacing the old final state, and failed members can run again). dispatch no longer covers the entire table for settlement in transit.
- U-65/U-61: Change the return body of gate and status to read `liveRow()`, and no longer hard reject/return to the old value of expired snapshot.
- U-71 (src/plan.ts): The person in charge changed the owner and kept the file `childIdHistory` (≤8 items, disinfected and rejected as illegal), the old person in charge session no longer lost contact out of thin air.
- U-37 (src/runtime.ts + src/host.ts + src/llm-rules.ts): `self_effort` adds a new member name to identify relatives (`member` parameter + ledger matches by member name when childId is not registered), phase-0 task brief indicates that member is required; leaves must no longer report "childId" for first registration Not registered".
- U-50/U-16 (src/runtime.ts): Zombie recycling no longer writes naked - added closure/blockedKind/finishedAt/revision/updatedBy, blocked+instructed zombie lines can be reset by continuation.

**P1 playback and placement (4 items, cure "restart lost data")**
- U-38: Playback update whitelist completes 13 closed-loop fields (question/options/blockedKind/escalatedAt/escalationSeq/instruction/instructionSeq/assignedAt/ackedAt/ackEvidence/ackOverdue/instructionOverdue/reportedAt) + childIdHistory.
- U-43 (src/notice-ledger.ts + src/plan.ts + src/runtime.ts): **ledger pre-write log (WAL)** - synchronize the plugin own JSONL (`appendWorkplanUpdateWAL`, form='wal', carry walId/walSeq/planCreatedAt); write ack (`appendWorkplanUpdateWALAck`) after flush success; four gates for playback consumption: ack skip + planCreatedAt plan instance ownership + walSeq session instance ownership + revision strictly advance. Updates that only enter memory within the crash window are no longer permanently lost, and will never pollute other plan/session instances.
- U-15: Playback self-healing only adds closure/report/reportedAt, **no additional revision** (applyStatus done branch has been revised, and +1 will destroy the "durable and tool/result only write once" invariant).
- U-52: ResumeCount is automatically incremented and dropped on the spot (buildUpdateMessage increments resumeCount), and playback of Math.max only advances; crashes no longer lose the resume count.

**P2 status single truth (16 items, cure "two sets of accounts/gate bypass")**
- U-05: Added `STATUS_TRANSITIONS` migration guard, done→in_progress is rejected (rework must be reset by pending), same value/legal edge/old value is allowed.
- U-06: Entering done from non-done is a new completion, closing returns to 'done' intermediate state, etc. markReported, and does not inherit the old reported (blocking "new results after rework will never be reported").
- U-08: settleStaleInflight projection complement closure/blockedKind/finishedAt + staleProjection explicit marker, no revision (read-only projection does not pretend to be persistent state).
- U-12/U-13: cancel all done branch first markReported idempotent and then reconcilePhase, return the body with reportPending and a clear way out hint; **do not change supersede V3 freeze guard** (all done must not supersede is a contract, the rule is to give no-op a way out).
- U-14: Blocked must leave a reason for giving up the request (ESCALATION_ABANDON_REASON_REQUIRED), and the two-step bypass of "blocked first, silently giving up and then done" is blocked.
- U-19: blocked (not escalated) moved report/reportedAt into lastReport/lastReportedAt, "stuck" and "reported" are no longer on the same screen.
- U-18: normalizeStatusEntry conservatively normalizes 'Done'/'DONE' dirty values, and no longer accidentally drops pending and loses progress.
- U-11: canResumePlan supplements replanned filtering, which is the same as the other 5.
- U-17: markReported for lines that are not done but have reported projection record.errors + reportPending=true (fail-closed can be located).
- U-10: blockCancelledDependents changes to pass closure, and the A→B→C chain no longer keeps C pending forever.
- U-20: The fourth bypass of pure time-limited transactions is closed by applyStatus (no more naked revision).
- U-39: Two instructions receipt (scheduleInstructionAck/scheduleDelegateInstructionAck) write to the memory and are lost at the same time, restart does not lose receipt.
- U-40: Playback identifies assignedNoticeKey/preAnnouncedPlanId sentinel, and will no longer refresh the screen repeatedly after reconstruction.
- U-21: The closure migration table comment "19" is corrected to the actual measured 40 edges.
- U-61: Covered at P0 (status reads liveRow).

**P3 Delete duplicate injection (12 items, cure "the same sentence is paid twice token")**
- U-24/U-26 (src/llm-rules.ts): The full text of the five steps and startPhases structure Expand of the expert rule briefing will no longer be reissued, and the pointer will be changed to "See the bottom of the task book for the complete protocol"; it is expected that only the obligation statement will be left in gate. Key string keep alive.
- U-27: The first line of buildDelegateePrompt execution requirements will no longer reissue the full text of the first three steps of the five steps verbatim (fiveStepPromptLines are included below), and the obligations + fourth step discipline will be retained.
- U-32: The summary field list of the person in charge is no longer reissued in the briefing (it is included in the F11 contract below), and the pointer has been changed.
- U-28 (src/host.ts): PROMPT_SECTION The second gate code bracket is changed to "the same group of gate codes, see above".
- U-25/U-34 (src/plan.ts): At the end of the second round, steer shortens the reminder (headline + remaining amount + only recovery action + footer), and no longer resends the entire text verbatim; attempt=1 still sends the complete copy, and the key string All is kept alive.
- U-29/U-31 (src/runtime.ts): Completion/termination notification of the second change pointer (the summary/reason text only appears once in the sendMessage path).
- U-30 (src/plan.ts): When quality requirements are missing, the single line pointer is changed to "Quality requirements = the following acceptance criteria", and the original text of acceptance is no longer rendered twice.
- U-36 (src/runtime.ts): Kanban payloadDelete plan entire package (client read only stages+statuses, plan is the third purely redundant copy).
- U-62 (src/runtime.ts): The status response body delegateReconciliation is changed to reconciledCount + unresolved, and the existing details of the entire group of Copy delegates are no longer available.

**Package**: delegates disinfection fix queuedMs (previously written but discarded by whitelist); buildUpdateMessage payload added planCreatedAt/resumeCount/childIdHistory; added `tests/workplan-317-fix-guards.test.ts` 16 cases of gatekeeping (monotonous merge/change owner and file/migration guard/new completion not inherited reported/dirty value normalization/blocked Clear report/playback whitelist/WAL closed loop and attribution gate/zombie recycling finishedAt correction/second steer short reminder).

**Additional correction after restart (2026-11-21 20:03, U-50 correction)**: When the user did read-only verification after restart, it was found that the `finishedAt` recovered by the zombie still stopped at null - the root cause is that `!Number.isFinite(Number(row.finishedAt))` misjudged null as "existing timestamp" (`Number(null)===0` and `isFinite(0)===true`). It has been changed to "If it is not a finite positive number, make up for the current time", and a new goalkeeper test has been added. Full regression **1410 passed / 0 failed**. This correction requires manual restart again before entering the running process (the running process build e3648adf9c543aaa during verification contains 39 main repairs, but does not include this correction).

**regression**: `npx tsc --noEmit` passed; `npm test` **1410 passed / 0 failed / 1 todo** (todo is the verification gap of the existing GAP-T6-2 multi-master product, not introduced in this round; including finishedAt supplementary gatekeeping 1 added to the actual test after restarting) Example); `reports/T7_anchors_check.js` 78/78 is established (line number unchanged 25, drift 53, missing 0). **The user needs to manually restart DSH to take effect** (plugin does not restart by itself).

### 2026-11-20 Late supplement (defect 22 "expert stopped, the person in charge is always waiting" cures the root cause + saves money three-piece set)

- **defect 22 The first solution to the root cause (src/runtime.ts, move reconciliation forward when reading)**: The old version of `reconcileEndedDelegateSessions` has only one call point (`action="status"`). The person in charge will never see "leaf session has ended" unless he takes the initiative to check. Now `delegate` first reconciles the three entries in `status/dispatch/direct` and then uses the original logic (entry block `entryReconciliation`). `status` branch no longer collects repeatedly; if reconciliation fails, it is written back to `reconciledFrom` for playback to distinguish.
- **defect 22 Second resolution (src/runtime.ts / src/plan.ts, terminate event push)**: Added `classifyDelegateTermination` (failed / interrupted / empty-turn / reconciled / settlement-error Five categories), `buildDelegateTerminationBody` (five sets of independent copywriting, unified ending "This is a termination notice, does not mean task completion; this judgment does not include any timeout"), `emitDelegateTerminationNotices` / `deliverDelegateTerminationNotices` (delivered to the person in charge session, skip pending instructions and completed, `delegates[].termination` Idempotent marker, write failure does not cover settlement). There are three connections: `delegate` and `self_effort` settlement callbacks, two self-matching file connection failures, and reconciliation writeback during reading. `termination` is added to the delegates whitelist of `plan.ts` for disinfection (illegal shapes are discarded as a whole), and marker is not lost in durable playback. The termination notice is not written to department journal: The kind of journal is a T5 freezing contract (7 types, guarded by test to prevent drift), which is neither forced nor privately expanded.
- **Three-piece set to save money ① (src/host.ts, tool is cut according to role declaration)**: 14 workplans tool are changed to session structure (`parentSession` / `origin=subagent` / `delegationDepth`) declares: the full amount of root session; the remaining 10 roots sessionHide are dedicated to tool (`lessons` is also included, and the runtime only allows root session to read); `instruct` only gives depth≤1; it determines fail-open (it can be seen if you are not sure). The actual measurement results are injection ≥11,331 characters (person in charge) and ≥12,250 characters (expert) per step, and the permission hard check is retained as it is. The 51 non-workplans host comes with, toolplugin, have no rights to cut (no public API), and are not included in this scope.
- **Save money in three-piece set ① regression correction (2026-11-21)**: The first version of the crop treats `dsh_workplan_delegate` as "responsible person only" for depth≥2 Hide, but the only registration entry for Ye Zi is `delegate(action="self_effort")`, and the full position does not exist `dsh_workplan_self_effort` Independenttool. On-site consequences: The leaf tool surface only has escalate/lessons/verify, phase-0 cannot be registered, and many third-layer task such as T2 are directly stuck. Now it has been changed to: `delegate` is reserved for all children, `instruct` is still exclusive to the root/responsible person, `lessons` is classified as exclusive to the root; `tests/tool-role-trimming.test.ts` adds a gatekeeping assertion of "leaves must see delegate". Full regression 1394 passed / 0 failed.
- **Three pieces to save money ② (src/host.ts, system prompts segmentation)**: Register the section with the same name in `agent.ctx` of subagent to shadow the global "main agent exclusive section" (official semantics: scoped section shadows global). The original text of root session remains unchanged; each step of sub-session replaces 5,354 characters into about 60 characters. Sub-session prompts; `agent/created` registration + `agent/pre-step` single listener is in full use, WeakSet is idempotent, and exceptions fail-open. The `@deepseek-ai/dsh-system-prompt` field experiment has been used to verify the masking semantics (subtext is obtained within the scope, but the original text is still obtained globally).
- **Three-piece set to save money ③ (src/plan.ts, task brief deduplication)**: `renderDepartmentSummarySpec()` and `renderCommFormatSpec('leader')` in `buildChildPrompt` are repeated adjacently (the latter already contains the former, OV-08), delete the former, and each leader task brief has 726 fewer characters.
- **regression**: `npx tsc --noEmit` passed; `npm test` 1394 passed / 0 failed (new `tests/tool-role-trimming.test.ts` 5 examples; `T8-4` assertion updated to "failed Don't generate completion notifications, but must generate termination notifications and are idempotent"); `reports/T7_anchors_check.js` is changed to positioning by content and subtracts the fixed OV-08 anchor point, 78/78 is established (line number unchanged 42, drift 36, missing 0).

- **Accident Caliber**: T4 has sent agent-2/agent-3 (industry boom, financial situation), and two experts have completed the bulletin one by one; however, the T4 row/status query is still unfinished, and the user sees two conclusions: "Completed" and "Not Completed".
- **Source code level root cause**: Not the second state, nor cache. Kanban reads `delegates[].status`, plan row progress and `dsh_workplan_status` with the row-level `status` as the authority; the old version does not have a homologous aggregation field that states "subordinate All done, but department lead has not yet been aggregated and completed", so the facts at two different levels are read as conflicts at the same level.
- **Source code level root cause 2 (target session actual measurement)**: The two leaves of industry prosperity/funding session have `turn/end`, and even ordinary text conclusions have been output; but the end lacks qualified `WORKPLAN_EVIDENCE` result block, and strict settlement cannot be recorded as done. If the asynchronous settlement callback is swallowed again, `delegates[].status` will permanently stop at `running`, which conflicts with the "ended/completed" look and feel on the session side.
- **Fixed (src/plan.ts / src/runtime.ts / src/client.ts, marker [3.1.5])**: Added `deriveDelegateCompletion` when reading pure function and hooked in `normaliseStatusEntry` and `modelStatusLines`, output `delegateCompletion={total,done,failed,running,rejected,blocked,timeout,escalated,allDone,awaitingLeaderSummary}`; When the row is not completed but the subordinates are all done, the client clearly states that "the subordinates have been completed and are waiting for verification and summary by the person in charge of the bank." If T4 is not automatically changed to done, the summary of department, F11 and evidencegate will still be completed by the person in charge.
- **Fix 2 (src/runtime.ts `reconcileEndedDelegateSessions`, marker [3.1.5])**: When the person in charge `delegate action="status"`, press the leaf session log replay last assistant text: qualified F10 report supplement settlement done; normal text/missing result block press real convergence failed; phase-0 There is no accidental kill when the tool call is completed, waiting for instructions, or still open without session/round.
- **regression**: Added 4 examples of `tests/delegate-completion-projection.test.ts` and 4 examples of `tests/delegate-ended-session-reconcile.test.ts` (all done/in_progress, partial failure, no division of labor and replanned old lines, snapshot has the same origin as the model readable surface, and ends without block convergence failed, phase-0 does not misjudge, pending instructions do not overwrite, unknown/open remains unchanged); version declares the same 3.1.5.


# dsh-workplan 3.2.1

## a word

**Let the working department see what the brothers have delivered, let plan name the missing dependency before distribution, and let the ready-made products of failed members be collected instead of collecting/writing again. ** plugin does not directly initiate the model call; when the brother completes the prompt, he will enter the person in charge context, which may allow him to process one more step, which has been capped by one per person; the delivery rules of dispatch, acceptance and delivery will not be changed.

## Division of labor between 3.2.0 and 3.2.1

- What 3.2.0 saves is "paying for the same paragraph repeatedly": no more copying when submitting the paper, evidence, task brief truncation, text length limit.
- What 3.2.1 saves is "repeated collection of the same batch of facts": brothers department can see each other, dependency gaps are named in advance, the products of failed members can be collected, and queue members are no longer misjudged.

## Understand at a glance before and after changes

| scene | 3.2.0 | 3.2.1 | Description |
|---|---|---|---|
| departmentCheck progress | I only see expert from my own department | One more brother planindex: who did it and where is the product? | Maximum 12 entries, done priority |
| brother finished | Only main agent received the notification | The person in charge who is still running will receive at most one prompt per line. | Do not refresh the screen, complete index and go to status |
| Delivered brothers in task brief | Just write plan what to produce | Prioritize writing the actual placement path | Can read/grep directly |
| plandependency | Relying on the planner to write consciously dependsOn | Added read-only "dependency self-test" to plan message, roll call can reuse preamble | Only warn, don't block |
| expert failed/interrupted | Just say "failed" | Attached is a backup of the settled order, or clearly "not found" | Prevent entire layer rewriting |
| Recruit new members | and old members are all Show running | Queued flag `queued: true`, and `queuedHint` | Solve the misjudgment of "all 8 lines are running and no new people are seen" |

## What exactly was changed?

### 1. Brother department is visible in real time (curing "I don't know")

The real accident of T4: T3 has delivered the market price/funding facts, but when T4 adjusted `dsh_workplan_delegate(action="status")`, it only got 8 expert of its own department, and it was completely impossible to see where T3 was completed and which file the product was in; the inputs of T4 in plan also said "disclosure policy and industry data (to be confirmed)", and dependOn only listed T2. T4 can only be collected again by myself.

Starting from 3.2.1:

- status returns `siblingSubtasks`: the same as plan and other subtask, done first, up to 12 items, each with status, title, up to 2 placed products, and done line 80-word summary.
- If there is a done brother, please attach `siblingHint`: Look at index first. If you can reuse it, don’t collect it again.
- The brother briefing of the task book changed the done brother to use the real `status.artifacts` path; the plan product was returned only when it was not registered.
- When there are done brothers, task brief has an extra sentence of "brother reuse": check status before starting work and before major stages.
- When subtask is done, other persons in charge who are still running can receive at most one one-line notification; each person in charge only sends one message per plan, to avoid 13 department notifying each other and generating 150+ resident messages.

### 2. The dependency gap is named in planphase (to cure "dependency less settings")

- Planner hard rules: downstream inputs require shared facts such as market conditions, funds, shares, policies, industry data, etc., and if there is a subtask specifically for generating this data in plan, it must be written in dependsOn; if the source cannot be found, please indicate it. If you cannot write "to be confirmed", just dispatch.
- The plan message adds a read-only "dependency self-test": scan undetermined items such as "to be confirmed/pending/TBD/unknown" in the inputs. If there is a data-type product in the preamble, the reusable preamble ID will be named and dependsOn will be prompted. Only warns, does not automatically change plan, does not block dispatch.

### 3. The termination notice can be incorporated (to treat "whole layer rewriting")

- Termination notifications for third-layer failures, external interruptions, empty rounds, stagnation, and settlement exceptions, and a new "placed settlement backup (can be compiled and verified first, and rewriting of the entire layer is prohibited)" has been added.
- When there is no settlement backup, clearly write "not found", so that the person in charge can first confirm that there are no reusable products before deciding to rewrite it, instead of rewriting it from scratch based on impressions.
- Reuse the existing read-only probe `probeDelegateLandedArtifacts` without adding new writes or changing the termination decision.

### 4. The replacement queue is visible (fixing "8 rows are all running, no new members are seen")

- When there are not enough concurrency slots, new members will be queued with a placeholder entry of `childId=null`; the old status shows both "queuing" and "really running" as running, and the person in charge mistakenly thinks that the replacement has failed or been reset.
- Now status only adds `queued: true` to the reading surface, and returns `runningHint` (session is actually running) and `queuedHint` (queued, not failed, and will not start automatically when the budget is exhausted; dispatching again will start new members first, and then retry failed old members).
- When a mixture of "new members + old members that failed last time" is assigned, the new members will be started first; the old members will still be queued, but they will no longer occupy the concurrent slots in the original order and squeeze the new members back into the queue.
- Only the reading/starting order is changed, the storage, the gate are not changed, and the concurrency is not relaxed; the real activation is still determined by the original dispatch gate and budget.

## Cost frontier (the other side of saving money)

- Each brother’s notice should be no more than 320 words, and each person in charge can have no more than one message.
- Status brother index has a maximum of 12 entries; team brief is still subject to the 1,500 word limit.
- The task brief reuse rule only appears when there is a done sibling; the plan self-check only appears when there is "undetermined input + data type preamble".
- The queued/running split is a read-derived field and does not add persistence.
- plugin does not directly initiate model calls; the brother completion prompt may allow the person in charge to handle one more step, and has been capped at one per person; there are no changes to dispatch rules, acceptance, settlement, timeout, concurrency, permission semantics; only the startup order of new members is adjusted during replacement (new members failed before the old ones, and the old members are still retry).

## Nothing has been changed (to avoid misunderstandings)

- It does not change how task is dismantled, how it is acceptance, how it is delivered; only the startup sequence of new members during replacement is adjusted (new members fail before old ones, and old members still retry).
- Direct communication between department is not enabled; needs are still conveyed through main agent.
- It does not automatically change the plandependency that the user has written, but only warns.
- Do not force the person in charge to change the original plan just because "brothers have completed it"; prompts only help with judgment, but do not make decisions for it.
- The old session playback semantics are not changed.

## How to confirm it takes effect

1. Reload plugin (restart DSH, or disable enable in plugin management); plugin will not restart by itself.
2. When calling `dsh_workplan_status` in new session, the returned version should be `v3.2.1`.
3. Source code verification: `npx tsc -p tsconfig.json --noEmit` passed; `npm test` should be **1448 passed / 0 failed / 1 todo** (1449 cases in total).
4. Three things to look at in the real task: `siblingSubtasks` appears in department status; new members show `queued: true` when reassigning; the termination notification of the failed expert shows "placed settlement backup" or "not found".

## Verify records

- `npx tsc -p tsconfig.json --noEmit`: passed
- `npm test`: **pass=1448 / fail=0
- Unification of version: package.json / package-lock.json (two places) / `PLUGIN_VERSION` / `meta.version` / README (Chinese and English) / `tests/fixtures/tool-surface.json`

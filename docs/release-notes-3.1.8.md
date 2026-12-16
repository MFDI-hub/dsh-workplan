# dsh-workplan 3.1.8

## 3.1.8 — 2026-11-22 (concurrency bit self-locking fix)

### What is being repaired this time?

The complex departmenttask will be "unresponsive for a long time" under the concurrent setting of hostdefault: department leaddispatch When there are more than 8 experts,
Members after the 8th member cannot grab the concurrent position; each expert start registration (`self_effort`) has to start a new execution
session, and the concurrency bit of the old session must first end the round before it is released - the tool call is waiting for the vacancy, and the round is waiting for tool to return.
It forms a self-locking situation, and it takes up to about 20 minutes before a timeout error is reported. default 8 concurrent bits, plugin requires at least 8 expert,
So this is an inevitable recurrence, not an accident.

### How to fix 3.1.8

1. Start registration (`self_effort`) returns immediately when the concurrency bit is full, and no longer occupies the person in charge's tool call;
   After the round ends, the background task automatically continues the expert to the formal execution of session (phase-1).
2. dispatch first registers Allexpert into ledger, and then starts them one by one within the current round of queuing budget (default 120 seconds);
   When the budget is exhausted, you can immediately return to the "queuing" list and re-distribution instructions, no longer waiting for 10 minutes one by one.
3. Replacement is allowed when there are queue members; expert that is already running can be skipped by session id, and token will not be repeatedly pulled up or burned.
4. Added `continuationPending` handover marker: normal handover will not be misjudged as failure, nor will inspection
   Conclude members in transition to stagnation.

### upgrade way

The native profile uses this repository (`~/.dsh/profiles/web/node_modules/dsh-workplan`），
After changing the source code and building it, **manual restart `dsh web`** will take effect; after restarting, call it in any session
`dsh_workplan_status`, version should be Show `v3.1.8`.

### compatibility

- tool names, parameters, and return fields remain compatible; new `continuation`, `queued`, `skippedRunning`
  These three fields can be ignored by the old caller.
- planledger Added optional field `delegates[].continuationPending` (true only in the handover window).
- The content of the phase-1 task book will not be changed, and no new model calls will be added.

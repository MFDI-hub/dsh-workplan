# dsh-workplan 3.1.9

## 3.1.9 — 2026-11-22 (Remove the same content that is repeatedly fed into the model)

This version does not add new model calls, nor does it change how task is sent or how acceptance is sent; it only does one thing: **The same information is only shown once by the model**.
Each number below comes from the actual measurement of the machine's real session or source code construction, not an estimate.

### One sentence conclusion

| scene | The old version requires payment for each step | 3.1.9 Pay per step | save |
|---|---:|---:|---:|
| main agent every step after seeing plan message | Full text of plan 23,071 characters | 5,262 characters | 17,809（-77%） |
| main agent workplan tool manual | 26,631 characters (14 items) | 15,046 characters (11 items) | 11,585（-43%） |
| department lead/expert phase-1 five-step instructions | 3,583 characters | 1,611 characters | 1,972（-55%） |
| dependency result block for person in charge task book | Actual measurement is about 6.7KB | About 2.6KB | About 4KB |

The main session pays a total of about **29.4K characters** less resident content per step (plan 17,809 + tool surface 11,585), which are the two largest chunks in this round.

### 1. plan no longer stuffs the whole package into chat messages

The old version of plan message looks like this: the first line of summary + user task + 23KB of `{"plan":...}` JSON. Once it enters session,
Each subsequent step will be re-sent to the model.

Now:
- Put the complete plan (including method, input, output, acceptance, quality, understanding audit, etc.) into the `source.durable` of the message as it is,
  Playback, Kanban, and Refresh recovery can all be read;
- The skeleton in the chat that only people can understand: title, overall task, deliverables, main contradictions, each task, and each sub-task
  target/dependency/acceptance/quality;
- The original text of task that the user just entered is still retained verbatim (user requirement 1 remains unchanged);
- When the old session does not have durable, the reader automatically rolls back the old text marker and does not need to be migrated.

Real sample `wp-d3448f95` (5 phase / 14 subtask) from **23,071 → 5,262 characters**.

### 2. The root user will no longer pay instructions for the device that "can never be adjusted".

These three tool calls to the root session are bound to be rejected by the runtime:

- `dsh_workplan_delegate`: requires `parentSession`, root session does not have it;
- `dsh_workplan_escalate`: requires registered childId or third-layer leaf context;
- `dsh_workplan_verify`: `parentSession` is required to check the parent plan.

The old version still lists the three manuals as injection and session. Now only on the "declaration side" Hide, permission hard verification does not work:
Root session 14 → 11 pieces tool; according to runtime `request/header` actual measurement, the tool description of the injection model goes from **26,631 → 15,046 characters** (-11,585, about -43%). The tool surface of the person in charge/expert remains unchanged.

### 3. The person in charge task brief no longer writes the dependency results and the brothers’ briefings separately.

Old version:
- "Known results of the dependency subtask" paste the entire upstream report (often with `WORKPLAN_EVIDENCE` JSON);
- "Brother department progress" lists the same dependency items again.

Now:
- The dependency abstract removes the evidence block, flattens the blanks, and has a maximum of 1,200 words per entry; the product path is retained and the original text is required to read it;
- The brother briefing excludes the dependency ID that has appeared above; if there are no other brothers, keep a description and the block will not disappear.

### 4. Phase-1 will not repeat the first three steps.

phase-0 has completed and registered steps 1/2/3; phase-1 task brief still has a complete 3,583-character five-step instructions, most of which are in
How to do the first three steps. Now phase-1 uses a simplified version (1,611 characters), which only talks about the fourth step of execution/verification, review, and the fifth step of JSON delivery,
The upper and lower word limits for start/settlement gate and All; phase-0, main agent, and old plan paths continue to use the full version.

### 5. The "Part and the Whole Are Contradictory" Removed

- tool declares "can dispatch/can ask for instructions/can verify", but execute must refuse - unified;
- The plan message is still the entire package JSON, and the result/Cancel/replan has already been moved to durable - unified;
- The dependency result is a duplicate of the brother's briefing - the duplicates have been removed;
- While task brief said "the first three steps have been completed, don't redo them", he used 3.6KB to repeat the first three steps - it has been diverted according to phase.

### How to confirm it takes effect

After restart DSH, call `dsh_workplan_status` in session, the returned version should be `v3.1.9`.
There are no new model calls in this round, and there is no need to change any configuration.

### Verify

- `npx tsc -p tsconfig.json --noEmit` passed
- `npm test`: **1436 passed / 0 failed / 1 todo** (baseline 1430 + 6 new cases `tests/token-economy-319.test.ts`)
- version: `package.json` / `package-lock.json` / `PLUGIN_VERSION` / `meta.version` / README (Chinese and English) /
  `tests/fixtures/tool-surface.json` unify 3.1.9

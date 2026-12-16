# Minimum recurrence: aggregate count is inconsistent with real-time status (T2)

- Applies to version: `dsh-workplan@1.4.2` (defect build)
- Reproduction script: [`scripts/repro-inconsistent-counts.ts`](../scripts/repro-inconsistent-counts.ts)
- defect manifest: [`docs/defect-report-count-inconsistency.md`](defect-report-count-inconsistency.md)
- Recording time: 2026-10-28
- Conclusion: **can be stably reproduced**. The script uses the current `lib/runtime.js`, `lib/plan.js`, and `client.js` as the only tested objects, and does not mock the tested logic; in the same copy of JSON delivered, `stats` and `statuses`/`departments` can give contradictory facts at the same time, and these facts will be rendered to the same page at the same time.

---

## 1. Recurrence premise

| Project | Actual value |
| --- | --- |
| operating system | macOS (Darwin), this round of actual test model `<your-mac-hostname>` |
| Node | `v26.9.0`（`/opt/homebrew/Cellar/node/26.9.0/bin/node`） |
| pluginroot directory | `<repo>` |
| Build under test | `lib/runtime.js`, `lib/plan.js`, `client.js` (all unchanged, see section 8 hashes) |
| Service status | host has run `dsh --profile web --host 127.0.0.1 --port 3080` (PID 2511), **this reproduction does not dependency it, nor restart it** |

**Why not use the real HTTP interface**: Actual measurement `GET http://127.0.0.1:3080/dsh-workplan/plans` returns `HTTP/1.1 401 Unauthorized` and `{"ok":false,"error":"Unauthorized request"}`. This routing requires the browser to have the same origin as session credentials, which cannot be provided by the command line. Therefore, the script directly calls `runtime.plansPayload(sessionId)` - it uses the same serialization function as the routing, and the output is the JSON structure obtained by UI polling. UI evidence uses the real factory function of `client.js` to render it into a HTML string on the React stub, and reads the same component code as the browser.

This is not a "simulation bug", but rather a bypass of authentication and a call to the real function that produced the JSON.

---

## 2. Reproduce with one click (just follow the instructions)

### 2.1 annotated version

```bash
# 1) Enter the only plugin authoritative directory (changing to other directories will not take effect)
cd <repo>

# 2) Run reproduction with current build: expected exit 0 (exit 0 = four types of defectAll are reproduced)
node scripts/repro-inconsistent-counts.ts

# 3) Optional: Confirm that the same script can be used as a acceptance probe after repair
#Exit 1 is expected under the current defect build; 8 of the 9 invariant assertions are [FAIL] (departments are consistent with this one, which is PASS)
node scripts/repro-inconsistent-counts.ts --expect-fixed

# 4) Optional: Do strict type checking alone (the script is not included in any tsconfig include)
npx tsc --noEmit --strict --target ES2022 --module NodeNext \
  --moduleResolution NodeNext --types node --skipLibCheck \
  --allowJs --checkJs false scripts/repro-inconsistent-counts.ts
```

### 2.2 No comments, can be directly Copy version

```bash
cd <repo>
node scripts/repro-inconsistent-counts.ts
node scripts/repro-inconsistent-counts.ts --expect-fixed
npx tsc --noEmit --strict --target ES2022 --module NodeNext --moduleResolution NodeNext --types node --skipLibCheck --allowJs --checkJs false scripts/repro-inconsistent-counts.ts
```

Expect it to take about 3–6 seconds (the budget pause for scenario B needs to wait for the timer to fire).

---

## 3. Expected output (current defect build, excerpt from actual measured original text)

```text
=== Observed payloads ===
A stats      : {"total":3,"done":1,"blocked":0,"inProgress":0,"pending":2,"progress":33}
A actual     : {"done":2,"blocked":0,"inProgress":1,"pending":0} progress 70
A statuses   : T1:done:100, T2:done:100, T3:in_progress:10
A departments: [{"id":"engineering","total":1,"done":1,"blocked":0,"inProgress":0},{"id":"qa","total":1,"done":1,"blocked":0,"inProgress":0},{"id":"design","total":1,"done":0,"blocked":0,"inProgress":1}]

=== Observed UI (top bar / card / stage / pills) ===
A top done/doing: 1 / 0
A card meta     : {"progress":33,"inProgress":0,"pending":2}
A donut         : 33
B top done/doing: 0 / 0
B card meta     : {"progress":100,"inProgress":0,"pending":1}
B donut         : 0
C top blocked   : 2 doing 0
C card meta     : {"progress":0,"inProgress":0,"pending":0}

=== Reproduction assertions (buggy build) ===
[PASS] A: frozen stats say 0 doing / 2 pending — {...}
[PASS] A: actual state is 1 doing / 0 pending, one more done — {...}
[PASS] A: same payload contradicts itself (stats.done=1, qa.done=1) — [...]
[PASS] A: same payload contradicts itself (stats.inProgress=0, design.inProgress=1) — [...]
[PASS] A: UI top bar shows 1 done / 0 doing — 1/0
[PASS] A: UI card says 0 working · 2 not started yet — {...}
[PASS] A: UI renders a done T2 and an in-progress T3 — stage/subtask pills read statuses
[PASS] A: UI donut shows the frozen 33% — 33
[PASS] B: pending keeps progress=100 — {...}
[PASS] B: pause payload says 100% with 0 done — {...}
[PASS] B: UI says overall progress 100% while the donut says 0% / 0 done —...
[PASS] C: resume keeps stale blocked=2 while none is blocked — 2/0
[PASS] C: UI shows 2 stuck while T1 is doing — blocked=2
[PASS] C: UI card says 0 in progress · 0 not started yet while T1 runs and T2 is pending — {...}

All four defects reproduced (stats freeze, payload split-brain, budget invariant breach, stale resume counts).
```

> Note: The above `{...}` is only omitted in this document to control the length; the script runtime prints the complete JSON. The actual output shall prevail.

Judgment criteria:

- Process exit code is `0`;
- All 14 assertions are `[PASS]`;
- The last line is `All four defects reproduced (...)`.

---

## 4. Scenario A: `stats` freezes in the second concurrent wave (P0, main complaint)

### 4.1 Construction steps (script `scenarioFrozenDuringSecondWave()`)

1. Build a plan with 3 subtask and 2 stages:
   - S1: `T1` (engineering, fast task);
   - S2: `T2` (qa, dependency T1, fast task), `T3` (design, dependency T1, pending task).
2. Create records in the true memory shape of `createPlan` (`src/runtime.ts:1619-1628`, **initially no `stats` field**).
3. Calling the real `dispatchPlan`:
   - The first wave: T1 is completed; at the end of the wave `src/runtime.ts:760` is written to `record.stats`;
   - Second wave: T2 completes, T3 enters `in_progress` and hangs.
4. When T2 is done and T3 is still `in_progress`, read `runtime.plansPayload(session.id).sessions[0]`.
5. Give the same payload to the real `client.js` to render the Dashboard and read the statistics bar, card, phase logo, subtask capsule, and Donut.

### 4.2 Observed error value vs expected value

| Observation surface | Observed error value | Expected value (derived from the same `statuses`) |
| --- | --- | --- |
| `stats.done` | `1` | `2` |
| `stats.inProgress` | `0` | `1` |
| `stats.pending` | `2` | `0` |
| `stats.progress` | `33` | `70` (`(100+100+10)/3` rounded) |
| `departments` of the same payload | `qa.done=1`、`design.inProgress=1` | It is impossible to hold simultaneously with `stats.done=1` and `stats.inProgress=0` |
| UI top statistics bar | `1 done / 0 in progress` | `2 done / 1 in progress` |
| UI card progress line | `Overall progress 33%` + `0 in progress · 2 not started yet` | `Overall progress 70%` + `1 in progress · 0 not started yet` |
| UI phase logo | `Step 2: Second wave... in progress` | Both are "doing" (contradictory to the statistics bar) |
| UI subtask capsule | T2 "Done", T3 "Doing it" | Same as the left (contradictory to the statistics article) |
| UI Donut | `33%` | `70%` or `67%` based on number of pieces completed, but **should not be combined with card 33%** |

### 4.3 Recurrence probability and visible duration

- **OK 100%**: As long as plan has "status changes after the end of the first wave", `stats` will definitely stay at the end of the first wave snapshot; this is not a race condition accident.
- **Visible duration**: From the end of the first wave to the end of the entire `dispatchPlan` (including all subsequent waves, subagent runs, budget waits), up to minutes; UI polls every 4000ms, so it is not a flash of rendering jitter, but a stable and visible error screen.
- Circumstantial evidence of the original conversation: plan of `session-91ec3273...` is divided into 6 phase, 12 subtask, and is divided into 6 rounds of budget continuation (see Section 7), which naturally has a multi-wave structure.

---

## 5. Scenario B: Budget suspension generates `pending + progress=100` (P1)

### 5.1 construction steps (script `scenarioBudgetPause()`)

1. Create a plan with 1 subtask, subagent is suspended and does not return.
2. Pass `totalTimeoutMs: 350` when calling `dispatchPlan`. `dispatchPlan` will internally raise the lower limit of the timer to about 1000ms (`Math.max(1000, deadline - now)`), so it actually triggers "this round's budget is exhausted" after about 1 second.
3. Read the `statuses` and `stats` of `record.phase` and payload, and then render UI.

### 5.2 Observed error value vs expected value

| Observation surface | Observed error value | expected value |
| --- | --- | --- |
| `statuses[0].status` | `pending` | `pending` (returning to unstarted after pausing, which is reasonable in itself) |
| `statuses[0].progress` | `100` | `0` (normalized value of `applyStatus` to pending) |
| `statuses[0].childId` | `child-hang` (residual) | `null` |
| `statuses[0].startedAt` | Not empty (residual) | `null` |
| `statuses[0].finishedAt` | `null` | `null` |
| `statuses[0].error` | `The budget for this round has been exhausted, waiting for continuation` | Same as left (the reason for reservation is reasonable) |
| `stats` | `{"total":1,"done":0,"blocked":0,"inProgress":0,"pending":1,"progress":100}` | `progress: 0` |
| UI card | `Overall progress 100%` + `0 in progress · 1 not started yet` | `Overall progress 0%` |
| UI Donut | `0%` (press done/total) | `0%`; but **should not coexist with 100% of the card** |

### 5.3 the real evidence in the original session (not constructed)

The decompressed JSONL line 327 of the original session `session-91ec3273-3277-49ff-87b3-7ce4722f29e0` (event `seq=325`, time `2026-10-27 21:20:36 CST`) is a `workplan-result`, its original header is:

```text
[department execution result] Completed 11/12, blocked 0, please main agent check and integrate
...
4. The execution budget of this round is exhausted, and the remaining 1 item is not completed (not a failure, not included in the continuation quota): call dsh_workplan_dispatch again to continue from the remaining steps, and the completed ones will not be re-run.
```

The actual payload embedded in the same message is:

```json
"stats": {"total":12,"done":11,"blocked":0,"inProgress":0,"pending":1,"progress":100}
```

Among the outstanding T12 entries:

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

This evidence directly proves: **The original session did have a picture of "only 11 of 12 items completed, but the overall progress is 100%, and the last item is pending and progress=100"**. It is not a hypothesis constructed by this report.

### 5.4 recurrence probability

- As long as the current round's budget is exhausted in any subtask execution, **OK performance is 100%**;
- The single-round budget of default is 60000ms (the lower limit of `createWorkplanRuntime`), and long task/multiple subtask batches are easily triggered; the original session was paused at the budget boundary for 6 consecutive rounds, indicating that this is a regular path, not an extreme abnormality.

---

## 6. Scenario C: `stats.blocked` remains after resume (P1)

### 6.1 construction steps (script `scenarioResumeBlocked()`)

1. Create a plan with 2 subtasks. The initial `statuses` are all `blocked`, `record.stats.blocked = 2`, `phase = 'blocked'`, `resumeCount = 0`.
2. Call `plansPayload` to obtain the pause screen (at this time, stats and statuses are consistent, both are 2 blocked).
3. Call `resumePlan` to resume; T1 becomes `in_progress` and suspended, T2 is reset to `pending`.
4. Read payload and render UI while T1 is still `in_progress`.

### 6.2 Observed error value vs expected value

| Observation surface | Observed error value | expected value |
| --- | --- | --- |
| `stats.blocked` | `2` | `0` |
| `stats.inProgress` | `0` | `1` |
| `stats.pending` | `0` | `1` |
| `stats.done` | `0` | `0` |
| Actual status count | `{done:0, blocked:0, inProgress:1, pending:1}` | Tongzuo |
| UI top | `2 stuck / 0 doing` | `0 stuck / 1 working on` |
| UI card | `0 in progress · 0 not started yet` | `1 is doing · 1 has not started yet` |
| UI subtask capsule | T1 "Doing" | Same as left (contradictory to top) |

### 6.3 recurrence probability

- As long as plan has entered `blocked` and been resumed, and read "before the end of the first wave", **OK performance is 100%**;
- It can be seen that the window starts from when resume writes `statuses` to the end of the wave (`src/runtime.ts:760`) or `finally` (`:825`) when `stats` is recalculated; if the first subtask runs for a long time, the window can also reach the minute level.

---

## 7. Correspondence between the original session and the screenshot (evidence boundary)

Extraction command for the original session (read only, does not modify anything):

```bash
zstd -dc "~/.dsh/sessions/--Users-open-Documents-Stocks--/session-91ec3273-3277-49ff-87b3-7ce4722f29e0/session.v4.jsonl.zstd" > /tmp/session-91ec.jsonl
```

The session has a total of 634 lines of events, including 7 `workplan-result` (lines 197, 249, 265, 294, 310, 327, and 394 of JSONL after decompression). The first 6 `phase` are all `paused`, and the last one is `integrating`. Measured statistics one by one:

| JSONL row | Time (CST) | Completed/Total | stats.progress | phase |
| --- | --- | --- | --- | --- |
| 197 | 2026-10-27 18:45:27 | 5/14 | 43 | paused |
| 249 | 2026-10-27 19:59:41 | 6/12 | 58 | paused |
| 265 | 2026-10-27 20:20:12 | 7/12 | 67 | paused |
| 294 | 2026-10-27 20:40:16 | 8/12 | 75 | paused |
| 310 | 2026-10-27 21:00:27 | 9/12 | 83 | paused |
| 327 | 2026-10-27 21:20:36 | 11/12 | **100** | paused |
| 394 | 2026-10-27 21:31:58 | 12/12 | 100 | integrating |

Description:

- The `workplan-result` of the original session is only generated when the batch is paused/ends, when `finally` has just recalculated the `stats`, so most of these snapshot are self-consistent; they cannot be used to disprove that the running UI is self-consistent**.
- But line 327 happens to expose D3 at the same time: `done=11/12`, `pending=1`, `stats.progress=100`, pending item `progress=100`. This is real data within the original session, not a construct.
- The user's screenshot shows the running UI, which has the same origin as the frozen window of scene A; however, the original screenshot file was not obtained this round, so it cannot be concluded that the screenshot must be in A at the time, nor should the "specific numbers in the screenshot" be regarded as a verified fact. The conclusion of scenario A is jointly proved by the real `plansPayload` + the real `client.js` rendering, and can be established independently from the screenshots.

---

## 8. The fingerprint of the tested build (guaranteed that "the one running is defectversion")

```text
version        1.4.2
src/runtime.ts f4dc6fd33b3e511ff0bfbc5886a1d1ef2404d17f495c142e93e5174cd385b367
src/plan.ts    c3cfd5e760604c8cde3a2b9c57bc55b01b4755837257d09396d05bd269dd506e
lib/runtime.js 5f93ea0fa49b0cdc04819642d8626704b5918c8768e2982ebfa0603b355f9790
lib/plan.js    24455faea8791ba8e0ccec26c8d84cc98415ae0e6da881e9f60f5573b9418503
client.js      0c3ffd342a66da3a436633ba73b9d5b514200e9d91db3203f0a97bf7d5acd15d
package.json   b542c81034a24eb31cea016a93ef2716fc850787994cf8dd93c9e42ce8f05fad
```

Review command:

```bash
cd <repo>
shasum -a 256 src/runtime.ts src/plan.ts lib/runtime.js lib/plan.js client.js package.json
```

If the hash is different from the above table, it means that the code under test has changed, and the values in this report need to be run again before they can be quoted.

---

## 9. Third Party Review Checklist

After doing so, check each item one by one. Any discrepancy means that the environment or code version is different. Please stop and check the hash in Section 8 first:

- [ ] The command is executed from `<repo>`;
- [ ] `node scripts/repro-inconsistent-counts.ts` exit code is `0`;
- [ ] The output contains 14 `[PASS]` and no `[FAIL]`;
- [ ] The `stats` of scenario A is `done=1, inProgress=0, pending=2, progress=33`, while the `actual` is `done=2, inProgress=1, pending=0`;
- [ ] The UI card of scene A is `0 in progress · 2 not started yet`, and there is also a capsule of `step T3... in progress`;
- [ ] The pending items of scenario B are `progress=100`, `childId=child-hang`, `startedAt` is not empty, `stats.progress=100` and `done=0`;
- [ ] The UI card of scenario B is `overall progress 100%`, and the Donut is `0%`;
- [ ] Scenario C's `stats.blocked=2`, but the actual blocked is `0` and inProgress is `1`;
- [ ] The exit code of `--expect-fixed` in the current build is `1`, and 8 of the 9 invariant assertions are `[FAIL]` (`departments` is consistent with this one being `[PASS]`; after repair, it should be All `[PASS]` and the exit code is `0`).

---

## 10. Boundaries of this recurrence

1. **No restart, no build, no source code modification**: The script only calls the existing `lib/*.js` and `client.js`; the hashes of these files remain unchanged before and after running.
2. **HTTP routing was not called directly**: 401 is the host's authentication design, not plugindefect; using the same serialized function for evidence does not reduce the strength of the conclusion, but this report does not claim to "see with my own eyes the data after 401 in the browser network panel".
3. **UI is a server-side rendering string, not a real browser DOM**: The real component tree output of React stub `client.js` is HTML, which is enough to prove that "conflicting copywriting appears on the same screen"; but it does not cover pure display factors such as CSS layout, fonts, occlusion, and browser extensions. The specific pixels of the original screenshot are not within the scope of this round of forensics.
4. **Time window dependency real subagent hanging behavior**: The script uses `hangingChild` to precisely control the window; the window length of the real environment depends on the length of subagent runtime, but the "window existence" has nothing to do with the speed of subagent.
5. **Only diagnostics in this round, no repairs**: The source code, `lib/`, `client.js`, and version numbers have not been changed; the repairs and regressiontest belong to the subsequent task.

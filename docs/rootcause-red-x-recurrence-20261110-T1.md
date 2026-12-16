# Root cause diagnostics report: Why CI "red cross/cancelled red letter" recurs many times (T1 · 2026-11-10)

> repository: `/Users/open/Documents/Stocks/plugins/dsh-workplan`（HEAD `3aed805`, v2.2.8)
> baseline anchor: `src/runtime.ts` sha256 `173944207a4fc35f...1f0a` (line 8492); all line numbers in this report shall be subject to this.
> diagnostics person: T1 (senior SRE · Node.js event loop and CI diagnostics)

## 0. Executive summary (one paragraph)

"Red letter/red cross" = `node --test` on CI (GitHub Actions, node 22) determines the waiting use case as `cancelledByParent` → exit 1 → commit status red cross; local node 26 is false green because the test runner has its own survival handle. **The root cause of its recurrence 4 times (every push from 1.5.0, 2.1.2 version drifting to another type, 2.2.6, 2.2.7) is not a certain line of code, but the superposition of three structural incentives**: ① The production code makes the "deadline timer that must be triggered to end" and the "hygienic timer" the same `unref()`, the process will die when it is drained under the naked event loop; ② The first repair (`9f0de34`) chose to add anchors on the **test side** to cure the symptoms. The production of mode was not started, the anchor coverage was done manually, and the new file was leaked; ③The difference in runner handle behavior between local node 26 and CI node 22 made the problem only manifest in CI, and the manifestation lags behind the introduction. 2.2.8 only repaired 1 (attempt upper limit timer), **currently there are still 9 similar unrefs in src/, and 9 test files touching these paths All have no anchors** - the recurrence of similar races still exists.

## 1. The exact meaning of “The Scarlet Letter”

- CI log red text: `# canceled 3` (node:test summary line) + exit code 1 → GitHub commit status red cross.
- Mechanism (`9f0de34` submitted information original text, verbatim):
  > "Node 22 then cancels a pending test as soon as the loop drains with no ref'd handle left, which is why verify has been red on every push since 1.5.0 while the suite passed on Node 26."
- The same mechanism was reconfirmed in the 2.2.8 repair comments (`src/runtime.ts:2727-2731`): the unref time-naked event loop process (node:test / CI node22) drained and exited while waiting for the race condition, and the use case was `cancelledByParent` → exit 1 → red cross; the local node26 was false green because the runner's own handle "race win".

## 2. Historical recurrence timeline (git empirical, `git log --all --date=short`)

| # | time | Submit | event | How to fix it | Whether to cure the root cause |
|---|---|---|---|---|---|
| 1 | 2026-10-28→29 | `98989d9`(1.4.3)→`9f0de34` | **Since 1.5.0, every push CI verify is all red** (node 22 canceled), local node 26 is all green | test side adds `eventLoopAnchor` (ref'd setInterval + after hook cleanup), covering only a few files affected at that time | ❌ Treat the symptoms: produce unref mode and leave it as is |
| 2 | 2026-11-06 | `c2ec7b2` | Another type of red cross: 2.1.2 missing synchronization at 6 places version number → version-sync gate red | Complete 6 version numbers | ✅(this type); indicates that "red cross" has an independent second cause type |
| 3 | 2026-11-09→10 | 2.2.6（`f1e3f7b`）| CI reproduces canceled red cross (3 use cases `cancelledByParent`, `pass 663/fail 0/cancelled 3`) | `dc39eeb`(2.2.7) claims "source of canceled (699/699, canceled 0)" - **local node 26 verification** | ❌ Local fake green cheated verification again |
| 4 | 2026-11-10 | `dc39eeb`(2.2.7) The commit itself is still red on the remote CI | The attempt upper limit timer still has `unref` → remote node 22 reproduces the same draining | `70c89f2`(2.2.8) Delete line unref + comment ban; remote CI `completed success` | ⚠️ Single point to cure the root cause; 9 similar places remain unchanged |

**Recurrence count: 3 times for event loop drain class (#1, #3, #4), 1 time for version drift class (#2). **

## 3. Why it happens multiple times: root cause + triggering condition matrix (A1)

### Structural root causes (3 items)

- **RC-1 handle policy binary conflict (main root cause)**: plugin runs in the DSH host, `unref()` is a deliberate hygienic design (host is not held down by the plugin timer when closed, `9f0de34` submission message: "unref'd on purpose so a shutting down host is not held open"). However, the **closing semantic timer** (attempt upper limit, round total budget, ack deadline, auto-resume delay, watchdog) must be actually triggered in order for subtask/round to reach the final state. In the bare event loop window where "only these timers are waiting in the process" (node: test, headless, host emptying moment), unref = allows the process to drain and exit before closing → canceled/silent death. **"Don't hold host" and "Guarantee Closure" are mutually exclusive on the same handle. The code is not classified and the former is always selected. **
- **RC-2 fixes hierarchical misalignment**: The fix for #1 adds the anchor to the **test file** (manually copy each file), not runtime or global setup. Anchor coverage = manual enumeration, any new/modified test files that touch the timer path are unprotected. Empirical evidence: Currently, 12/97 test files have anchors, and the intersection of the **9 test files (§4.2) touching the unref timer path and the 12 anchor files is empty** - the file that needs the most protection happens to be All streaking, and currently it is not triggered by luck because "test's own await promise happens to hold the handle".
- **RC-3 verification environment is inconsistent with the fault environment**: the fault is only visible in node 22 (CI); development/verification is in node 26 (local, measured `node -v` = v26.9.0). The test runner of node 26 comes with a survival handle to "win" the emptying race → the local 699/699 all-green is regarded as repairing evidence (2.2.7 is such a misjudgment), and the remote end is exposed. **Local full green has zero detection capability for this type of defect. **

### Trigger condition matrix

| Conditions | value | Description |
|---|---|---|
| process type | Naked event loop (node:test/headless/host emptying moment) | When host is resident, HTTP server and other ref'd handles cover up the problem |
| Node version | 22 (trigger) vs 26 (mask) | Cancel semantic difference between node:test and loop drain |
| waiting window | The moment when all live handles are unref | Example: After the attempt timer is cleared, only the auto-resume delay timer window remains. |
| Timer category | The restraint type (must be triggered) is fatally affected; the hygiene type (notice/poll) only throws notifications | See §4 category |

## 4. Current code All risk point list (A2/A3)

Scanning commands: `grep -rn 'unref\|\.ref()' src/`, `grep -n 'setTimeout\|setInterval' src/*.ts` (full coverage of `src/runtime.ts` 18 places, `src/client.ts` 3 places, `src/watchdog.ts` 2 at the timer point, no omissions).

### 4.1 production code: 9 surviving unrefs (2.2.8 still exists after fix)

Classification caliber: **Conclusion type** = If it is not triggered, subtask/round cannot reach the final state (danger); **Hygiene type** = If it is not triggered, only one notification/polling will be lost (low risk).

| # | location | timer | Category | Trigger condition | influence | priority |
|---|---|---|---|---|---|---|
| R1 | `src/runtime.ts:3115` | `totalTimer` Total round budget → abort TOTAL_TIMEOUT | **Closer** | In the naked cycle, this timer is the only one left in the entire round (the same as the modified attempt timer!) | The round does not end as TOTAL_TIMEOUT, and the process is drained → canceled/quietly dies. | **P0** |
| R2 | `src/runtime.ts:2173` | `deadlineTimer` 180s no-ack judgment → blocked+abort | **Closer** | After dispatching, the child session is not started and has no other ref'd handles. | no-ack never determines, the line hangs to death | **P0** |
| R3 | `src/runtime.ts:5678` | auto-resume delay timer | **Closer** | The round ends → the process in the continuation window has no other handles | Automatic continuation never occurs, plan stops silently | **P0** |
| R4 | `src/watchdog.ts:265` | watchdog polling interval (idle/hard timeout determination) | **Closer** | The host handle is drained during the execution of child session | The timeout watchdog failed and subtask was stuck and no one stopped it. | **P0** |
| R5 | `src/runtime.ts:6334` | indicates ack deadline → blocked no-ack | **Closer** | Naked loop inside instruct rear window | Indicates that no receipt will never be judged blocked | P1 |
| R6 | `src/runtime.ts:1201` | dispose timeout reject (Promise.race arm) | **Binding** (weak) | dispose hangs with no other handles | race never settles, the process exits directly instead of reporting an error | P1 |
| R7 | `src/runtime.ts:2140` | ack notice (ackOverdue marker) | hygiene | Same as above | Lost the "delivered but not responded" prompt once | P2 |
| R8 | `src/runtime.ts:6301/6311` | Instruct poll interval + notice | hygiene | Same as above | Lost confirmation polling/prompt (deadline R5 cover) | P2 |
| R9 | `src/runtime.ts:6282` related to `6301` | (Same as R8 poll) | hygiene | Same as above | Same as R8 | P2 |

**ref'd (safe) points for future reference**: `runtime.ts:729` (sleepAbortable), `889/891` (runPlanner progress/hard, planner closed dependency, now ref - correct), `2726` (attempt upper limit, 2.2.8 Fixed, with ban comment); `client.ts:1580/3077/3079` is the browser UI timer, which is not within the node event loop risk surface.

### 4.2 test code: exposed surface (RC-2 demonstration)

- Files with `eventLoopAnchor`: **12/97** (planner-*, time-*, workplan-auto-retry/budget-*/dispatch-modes/status-lock/stuck-recovery）。
- Hitting unref timer path (grep `ackOverdue|no-ack|autoResume|TOTAL_TIMEOUT|instructionOverdue|startWatchdog|dispose timeout|ASSIGN_ACK`) files: `auto-resume-policy`, `interrupt-announce`, `workplan-closure-ack-escalation`, `workplan-closure-n1-n5`, `wo rkplan-comm-format-e2e`, `workplan-followup-tool`, `workplan-monotonicity`, `workplan-retry-feedback`, `workplan-unparsable-retry` —— **9 All without anchor (intersection=∅)**.
- Risk: These files are currently passed because test's own await promise/stub happens to hold the handle; any stub timing adjustment (such as switching to a real timer, lengthening the wait) will reproduce the #3/#4 type red cross. Trigger condition: node 22 + wait for all handles in the window to be unref. Recommendation: This risk is completely eliminated after setting up the anchor globally (see §6 P-2). Priority **P1**.

### 4.3 CI environmental factors (false red/false green other sources)

- `.github/workflows/verify.yml`: node-version **22** Fixed order version; `npm run verify` = check+test; and `git diff --exit-code -- lib client.js` Build product freshness gate (leaky build is red - the second type of "non-event loop" red cross source, and #2 Similar drift of version: gate red ≠ Logic error, please refer to the specific job/step name of the red cross for triage).
- Local v26.9.0 has no matrix intersection with CI 22 → RC-3 persists. It is recommended that CI add 26 matrices or local verification forces `node 22` to run once (§6 P-4).

## 5. Complete impact of local vs CI environment differences (A1 support)

| Dimensions | Local (node 26.9.0) | CI（node 22） | influence |
|---|---|---|---|
| node:test loop-drain semantics | The runner has its own survival handle and wins the race by emptying it. | Empty means cancel pending use case, exit 1 | Similar defect local 0 detection (#3 misjudged "cancelled 0" is this) |
| Verify the validity of the conclusion | 699/699 all green ≠ repair | the only true criterion | 2.2.7's "source elimination" claim was falsified remotely |
| Build gate | Hand build usually fresh | `git diff --exit-code` force | Missing submission of lib/ is red (history #2 class) |

## 6. Suggestions on preventing regression (submit to T2 for implementation, according to priority)

- **P-1 (P0) binding timer goes to unref category modification**: R1–R6 six binding timers Delete `unref()` (consistent with 2.2.8 attempt modification: ref holds + binding path `finally clearTimeout`, host will not be suspended); R7–R9 hygiene category retains unref and adds a comment to declare the category. **acceptance: `grep -c 'unref' src/runtime.ts src/watchdog.ts` Only health whitelist points are left. **
- **P-2 (P0) test global anchor replaces manual anchor**: Add a single `tests/setup-event-loop-anchor.ts` (or `node --test --import` global setup), with a ref'd interval + global after cleanup; Delete 12 manual anchors to prevent drift. Any new test files are automatically protected against RC-2.
- **P-3 (P1) static guard test**: imitate `tests/version-sync.test.ts` gatemode, add `handle-policy.test.ts`: parse src/ All `setTimeout/setInterval` point, assert that "unref is prohibited in the white list of the closing class, and unref must be outside the white list", put The §4.1 classification is solidified into an executable contract. Any timers added in the future will be red if they are not sorted.
- **P-4 (P1) CI assertion is aligned with the environment**: The test script outputs an explicit assertion `cancelled === 0` (currently reflected indirectly by exit 1, but the summary line assertion can distinguish between "fail" and "cancelled"); CI adds node 26 matrix or RELEASING adds "node 22 local rerun before release" hard step to eliminate RC-3.
- **P-5 (P2) documentation solidification**: Write the "Bind vs Hygiene" handle classification into RELEASING/Contributing guide, and attach this report to the §3 matrix.

## 7. evidenceindex (All can be run again)

1. Timeline: `git log --all --format='%h %ad %s' --date=short -i --grep='unref' --grep='cancel' --grep='red cross' --grep='alive'` (§2 each line).
2. Original mechanism text: `git show 9f0de34` (commit information + eventLoopAnchor diff); `sed -n '2715,2745p' src/runtime.ts` (2.2.8 ban comment).
3. Unref full scan: `grep -rn 'unref\|\.ref()' src/` → runtime.ts 1201/2140/2173/3115/5678/6301/6311/6334 + watchdog.ts:265 (9 places) + 2727 comment lines.
4. Full timer points: `grep -n 'setTimeout\|setInterval' src/runtime.ts src/client.ts src/watchdog.ts` (runtime 18, client 3, watchdog 2).
5. Anchor override: `grep -ln 'eventLoopAnchor' tests/*.ts` = 12; `ls tests/*.ts | wc -l` = 97; path touched `grep -ln 'ackOverdue|no-ack|autoResume|TOTAL_TIMEOUT|instructionOverdue|startWatchdog|dispose timeout|ASSIGN_ACK' tests/*.ts` = 9 (intersection empty).
6. CI configuration: `.github/workflows/verify.yml` (node 22, verify, lib freshness gate); `package.json:71-72` (test/verify script); local `node -v` = v26.9.0.
7. The second type of red cross: `git show c2ec7b2 --stat` (version drifts 6 places); `tests/version-sync.test.ts` exists.
8. baseline: `git rev-parse HEAD` = `3aed805...`; `shasum -a 256 src/runtime.ts` = `173944207a4f...`.

## 8. Boundaries and unverified items (truthfully declared)

- The original screenshot of this round is not read directly (subtask input indicates "to be confirmed"); the judgment of "red text = canceledByParent summary line/submit red cross" is based on main agent's verified 2.2.6/2.2.7 red cross record (`pass 663/fail 0/cancelled 3`) in the session context, and the user inquires about the context, and All git evidence is self-consistent. If the screenshot refers to other red words, §4.3 provides the triage entrance (see job/step name), and the main conclusion of the report will not be affected.
- The details of the difference in the node:test handles of nodes 22 and 26 are quoted from two first-hand records of this repository (9f0de34 submission information, runtime.ts:2727 comments) and the actual measurement results of the remote CI. The official changelog of Node is not separately checked and compared version one by one (the choice is made within the 20-minute full chain time limit).
- R4 (watchdog) is actually handled by the host handle in the hostresident scenario, and its P0 rating is for the naked loop/headless scenario; whether host holds ref'd handles in all version has not been verified one by one.

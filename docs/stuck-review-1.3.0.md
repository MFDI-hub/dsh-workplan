# dsh-workplan stuck problem review, diagnostics and 1.3.4 repair

> Review object: `<repo>` (running records of 1.2.1 and earlier versions)
> Fix version: **1.3.0 → 1.3.1 → 1.3.2 → 1.3.3 → 1.3.4**
> Review time: 2026-10-26
> Properties of evidence: All numbers in this file come from session archives that are readable by this machine or can be rerun test; entries marked "Unverified" are not supported by evidence.

---

## 1. Summary of conclusions

"Stuck" is not a fault, but a chain of failures:

1. A single subagent is stopped → is **fixed for 300 seconds by the wall clock** and sentenced to death (`CHILD_TIMEOUT_MS = 300000`, regardless of whether it is still being output);
2. Its downstreamAll is marked as "upstreamsubtask blocked" → the entire plan enters `blocked`;
3. When `dsh_workplan_dispatch` is called again, all subtask are `blocked`, and the schedulable set is empty → dispatch server** returns `ok: true`** without even running any subagent;
4. The model sees `ok: true` and thinks it has been restored, so it waits forever; the user sees "Complete 0/N".

Historically, 76% of blocked transactions were caused by a cascade of failures (112/148). So the real amplifier is not the 300 seconds itself, but the "false success" of step 3 - which turns a recoverable failure into a dead end.

The repair of 1.3.0 is divided into three layers: **more accurate judgment** (no progress is considered stuck), **recoverable** (you can continue running if blocked, and clearly return main agent when the quota is exhausted), **impossible to be silently stuck** (Cancel will definitely take effect, stale dispatch will time out and return, and errors will always be readable).

---

## 2. Data sources and “stuck” judgment criteria

### 2.1 data source

| data source | path | Cover | readability |
| --- | --- | --- | --- |
| session archive | `~/.dsh/sessions/**/session.v4.jsonl.zstd` | 336 session files (`find... -name session.v4.jsonl.zstd | wc -l` = 336) | Can be decompressed directly with `zstd -dc` |
| session with plugin record | Same as above | 10 session directories; parsed out 26 results payload, 3 of which are the same copy copied by fork session (same as `planId`+`dispatchedAt`) → **23 times dispatch after deduplication** | readable |
| plugin source code | `plugins/dsh-workplan/src` | 1.2.1 full amount | readable |
| Build product | `plugins/dsh-workplan/lib` | 1.2.1 full amount | readable |
| This time session reappears | This sessiondispatch record | 1 time (11 subtask) | readable |

Time coverage: 2026-10-25 14:52 → 2026-10-26 18:03 (`dispatchedAt` earliest/latest).

**Gap (not inferred as "not present")**: Only 10 directories out of 336 session files contain `DSH-WORKPLAN-RESULT` payload. The remaining session do not have plugin result records. It is impossible to determine whether they are "plugin was not used", "plan is not dispatch" or "the record was clipped". They are all listed as **to be confirmed**.

### 2.2 judgment caliber

If any condition is met, it is recorded as a "stuck event":

- dispatch returns `ok: true` but `stats.done == 0` and `stats.blocked > 0` (false success);
- `subtask T? Timeout (300000ms)` error string appears;
- plan has been stuck in `blocked` for a long time and there is no follow-up dispatch;
- The user wants to stop but receives `plan is executing, cannot Cancel`;
- The error string is unreadable (`[object Object]`) and cannot be located.

---

## 3. History evidence

### 3.1 dispatch result distribution (23 times dispatch after deduplication)

| result | times | Description |
| --- | --- | --- |
| All done | 6 | It can be run under the same version and the same environment. **It means it is not a global environment failure** |
| Completed 0 and at least 1 blocked | **11** | High risk: surface `ok: true`, actual zero output |
| At least 1 blocked (including the above) | 17 | 74% |
| Maximum number of plansubtask | 13 | More than 5 concurrency will be queued |

### 3.2 The direct cause of 148 blocked subtasks

| Reason | Number of items | Proportion |
| --- | --- | --- |
| Cascade: `upstreamsubtask blocked: T?` | **113** | **76%** |
| Timeout (5 of them clearly state `300000ms`, and 17 are the old version without milliseconds) | 22 | 15% |
| `Scheduling times abnormal` (dispatch cycle protection trigger) | 12 | 8% |
| `[object Object]` (error unreadable) | 1 | <1% |

There is also 1 record of `Execution Cancel`, and 1 trace of the user trying Cancel during plan execution and being rejected.

Supplementary explanation (to avoid counting the fixed problems again): Those 12 `scheduling times exception` appeared in the old plan on 2026-10-25. Corresponding to defect, the scheduler regarded the `id` of the object returned by `readySubtasks()` as `subtaskId`, causing each schedulable item to be skipped and the cycle to the protection upper limit. The current source code has been repaired (`src/runtime.ts` There are comments in the dispatch loop), and there is regressiontest `dispatch runs real DAG subtasks and does not hit the loop guard`. The specific pluginversion numbers of these historical records are **not verified**.

**Reading method**: Peel off the 113 cascades, and the truly independent failure evidence has only 22 timeouts + 12 loops + 1 unreadable error. In other words, a failure brings down about 5 people on average - this is exactly what "stuck" looks like from the user's perspective.

### 3.3 Recurrence within this session (1.2.1, can be checked field by field)

| Field | value |
| --- | --- |
| plan | `wp-286d6087-2f60-44c3-9632-02b93d1514da`, 11 subtask |
| The only failure is subtask | T1，`childId 01d0a03c-0602-4913-9251-5e636c449b41` |
| `startedAt` → `finishedAt` | `1793009032411` → `1793009332411` |
| Difference | **Exactly 300000 ms** |
| Failure status | `progress: 100`, `status: blocked` (progress and status are contradictory) |
| The remaining 10 subtask | All `upstreamsubtask blocked:...`, no execution |
| dispatch return value | `ok: true`, completed 0/11 |

"Exactly 300000 ms" excludes explanations such as network jitter and model fluctuation: it is a constant in the code, not the external environment.

---

## 4. Root cause

| No. | root cause | Code location (1.2.1) | What causes "stuck" |
| --- | --- | --- | --- |
| R1 | Fixed wall clock upper limit, and does not distinguish between "still producing" and "stopped" | `CHILD_TIMEOUT_MS = 300000` | Slow but healthy subagent are all beheaded; users cannot configuration |
| R2 | One subtask is blocked → all downstream are marked as blocked | dispatch device dependency determination | Magnification 5 times (112/148) and irreversible |
| R3 | **"False success" when blocked plan is redistributed** | `readySubtasks()` returns null for all `blocked` → `ok: true` | The model thinks it has recovered and waits forever; there is no prompt saying "nothing ran" |
| R4 | Running plan rejects Cancel | `cancelPlan` throws `PLAN_RUNNING` | I can’t stop even if I want to; the only way out is to kill the process. |
| R5 | `dispatchPromise` always hang → always answer `already running` | `dispatchTool` only `await` without upper limit | A zombie will pollute the entry points for all subsequent calls. |
| R6 | Errors are rendered using `String(error)` | `pushRecordError` | The order was placed as `[object Object]`, and it cannot be used afterwards diagnostics |
| R7 | `contradictions` | `buildChildPrompt` | When rebuilding or the old version of plan has missing fields, each subagent fails instantly → the entire plan is blocked (the development period of 1.3.0 is actually triggered by test) |
| R8 | The result message is not rewritten after running again; the build script misses copying the new module | `record.resultWritten`、`package.json` build | The Refresh page sees the old blocked snapshot; the new module will cause plugin to fail to load (1.3.0 must be repaired simultaneously when introduced) |
| R9 | tool timeout is hard-coded `1220000`, which is not linked to the plan budget | `host.ts` dispatch tool `timeoutMs` | After increasing the budget of plan, tool will still be killed midway |

Environmental factors (network, model) **cannot** explain evidence: there are 6 completed dispatch in the same time period; the failure duration is exactly equal to a constant.

---

## 5. Fix mapping (1.3.0)

| root cause | Repair | location |
| --- | --- | --- |
| R1 | Split into "no progress window (default 300s)" + "absolute upper limit (default 900s)"; only when session log stops growing, it will be judged as `stalled`, and when it reaches the upper limit, it will be judged as `exhausted`; `stalled` will automatically renew subagent retry once, `exhausted` will not retry | `src/watchdog.ts:37`（`pickTimeoutReason`）、`src/watchdog.ts:121`（`createProgressWatchdog`）、`src/runtime.ts:341`/`:351`（`normaliseChildTimeout`/`normaliseIdleTimeout`） |
| R2 | Blocked only affects itself, recovery is borne by continued running: `resetBlockedStatuses` only resets `blocked`/`in_progress`，`done` and never reruns | `src/plan.ts:1158` |
| R3 | `canResumePlan` judgment: only `blocked` can continue running, `cancelled` will never automatically continue running, the quota is default 2 (0-5 configurable); when the quota is exhausted, it returns `ok: false` + `hint` requires main agent to take over directly | `src/plan.ts:1187`, `src/runtime.ts:652` onwards |
| R4 | Cancel will abort dispatch in transit and return `abortedRunning: true`, plan will enter `cancelled`, and the result in transit will still write durable message | `src/runtime.ts:1116`、`src/runtime.ts:1218` |
| R5 | Exceeded "plan budget + 120s" and still not returned → `ok: false`, `stale: true`, `hint` prompts to take over directly | `src/runtime.ts:1165` |
| R6 | `describeError()` uniformly renders Error/String/Nested Object/Envelope text; error list and subtask error All take it | `src/watchdog.ts:64` |
| R7 | prompt performs defensive reading on `taskUnderstanding`, `contradictions`, `method`, `inputs`, `outputs`, `acceptance` All | `src/plan.ts:1222` |
| R8 | Continue running and clear `resultWritten` (`src/runtime.ts:659`); build script adds `dist/watchdog.js` | `src/runtime.ts`、`package.json` |
| R9 | tool timeout = `limits.totalTimeoutMs + 20000`; the four thresholds can be overridden with the configuration key or environment variables | `src/host.ts:213`、`src/host.ts:228` |

### 5.1 Newly added configuration items

| configurationkey | environment variables | default | scope |
| --- | --- | --- | --- |
| `childTimeoutMs` | `DSH_WORKPLAN_CHILD_TIMEOUT_MS` | 900000 | 1000–1800000 |
| `idleTimeoutMs` | `DSH_WORKPLAN_IDLE_TIMEOUT_MS` | 300000 | 1000–900000 |
| `totalTimeoutMs` | `DSH_WORKPLAN_TOTAL_TIMEOUT_MS` | 1200000 | ≥ 60000 |
| `maxResumes` | `DSH_WORKPLAN_MAX_RESUMES` | 2 | 0–5 |

### 5.2 invariant (must always hold after fix)

1. As long as subagent is still writing session logs, it will not be killed because of "slowness".
2. When `blocked` plan is dispatched again, it will either really run, or `ok: false` and give the reason - there is no "`ok: true` but zero output".
3. Any dispatch has an endpoint: completion, blocking, Cancel, or returning with a timeout, one of four.
4. Error text is always readable without `[object Object]`.
5. The Cancel command takes effect in any phase.

---

## 6. Verification

### 6.1 Automationtest

`npm test` (build → test compile → node --test): **51 passed / 0 failed / 2718ms**.

Added `tests/workplan-stuck-recovery.test.ts` (11 use cases) corresponding to root causes one by one:

| use case | Cover root cause |
| --- | --- |
| `canResumePlan allows a blocked plan…` | R3 (rejected canceled, quota exhausted) |
| `resetBlockedStatuses keeps done work…` | R2 |
| `result message tells the model how to recover…` | R3 Observability |
| `pickTimeoutReason distinguishes idle stall from hard ceiling` | R1 |
| `watchdog fires when the child log stops growing…` | R1 (freezing logs will result in stalled; continuous growth will not cause accidental killing) |
| `timeouts are clamped…` | R1 (bad configuration cannot disable/amplify timeout) |
| `describeError never renders an object as [object Object]` | R6 |
| `a stalled child blocks only itself, then a re-dispatch resumes` | R1+R2+R3+R8 end-to-end: stalled→retry→blocked→continue→completed, `resumeCount=1`, two durable results |
| `re-dispatching a blocked plan with no resume budget left…` | R3 (no budget consumed when the quota is exhausted) |
| `cancel stops a running dispatch instead of being refused` | R4 |
| `a dispatch promise that never settles…` | R5 |

These use cases will fail on 1.2.1 and pass on 1.3.0 - that is, "regression can be reproduced".

### 6.2 loading smoke

`import('./lib/host.js')` and `apply` in isolated false `ctx`:

- Complete exports: `apply, meta, name, inject, PROMPT_ORDER, PROMPT_SECTION, createUpdateTool, createDispatchTool, createCancelTool, plannerOutputSchema`
- Three tool registered successfully: `dsh_workplan_update`, `dsh_workplan_cancel`, `dsh_workplan_dispatch`
- The dispatchtool timeout is budgeted as `1220000` (= 1200000 + 20000)

### 6.3 Unverified item

- **Zqx1qzx is not run end-to-end on a real large plan**: The currently running DSH process (PID 765, port 3080) has already loaded 1.2.1 at startup, and the host code does not support hot updates; every `dsh_workplan_dispatch` in this session is still the old implementation. Need to restart and retest (see §8).
- Only 8 session containing plugin records are restored; it cannot be determined whether the remaining 328 session have used plugin**.
- The long-term subagent behavior under the absolute upper limit of 900s has only been verified on the fake subagent (1s scaling), and has not been run on the real model for 900s.

---

## 7. Residual risk

| risk | influence | relieve |
| --- | --- | --- |
| subagent "Slow but continuous output" will exhaust the 900s limit | The subtask is blocked, downstream is blocked | The upper limit is configurable; continued running retains the completed part; `hint` requires main agent to take over |
| The continuation quota default 2 times may still not be enough | Starting from the third time, it must be taken over manually. | Can be adjusted to 5 with `DSH_WORKPLAN_MAX_RESUMES`; the result message clearly states this |
| plan rebuild dependency durable message | If the message is clipped, the continuation information will be lost. | The message is placed on the same source as plan and does not depend on the memory state. |
| Not connected to centralized monitoring | You can only rely on the next review scan | It is recommended to scan §8.3 regularly for `subtask... timeout`, `readySubtasks is empty`, `[object Object]` |

---

## 8. upgrade, verification and rollback

### 8.1 version

`1.2.1 → 1.3.0` (minor: behavior change + new configuration item, non-breaking API changes; tool parameters unchanged).

Change files: `src/watchdog.ts` (new), `src/plan.ts`, `src/runtime.ts`, `src/host.ts`, `tests/workplan-st uck-recovery.test.ts` (new), `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/stuck-review-1.3.0.md`.

### 8.2 effective mode (requires restart)

plugin is loaded through the symbolic link `~/.dsh/profiles/web/node_modules/dsh-workplan → plugins/dsh-workplan`. After `npm run build`, `lib/` is already 1.3.0, but the started process is still running 1.2.1**. restart steps (annotated version):

```bash
# 1) Enter tmux session where DSH is located (currently GUI is running in this session)
tmux attach -t dsh
# 2) Press Ctrl-C to end the old dsh process
# 3) Use exactly the same parameters as the original restart
npx @deepseek-ai/dsh@next --profile web --host 127.0.0.1 --port 3080 \
  --trusted-host <your-tailnet-host> --no-open
```

You can directly version Copy:

```bash
tmux attach -t dsh
npx @deepseek-ai/dsh@next --profile web --host 127.0.0.1 --port 3080 --trusted-host <your-tailnet-host> --no-open
```

Verification after restart (annotated version):

```bash
# Check whether pluginversion is already 1.3.0
grep '"version"' <repo>/package.json
# Re-run the full amount of test and confirm that the product is consistent with test
cd <repo> && npm test
```

You can directly version Copy:

```bash
grep '"version"' <repo>/package.json
cd <repo> && npm test
```

The first thing after restarting: Re-create a real dispatch in GUI and confirm that the blocked item can be continued instead of "completed 0/N and ok: true".

### 8.3 Rescan command for each review (to prevent recurrence from being invisible)

```bash
# Count session containing plugin records: the number of dispatch after deduplication, the number of false successes (ok but zero completion)
python3 - <<'SCAN'
import json,os,re,subprocess
ROOT=os.path.expanduser('~/.dsh/sessions'); rows=[]
for dp,_,fns in os.walk(ROOT):
    for fn in fns:
        if fn!='session.v4.jsonl.zstd': continue
        p=os.path.join(dp,fn)
        txt=subprocess.run(['zstd','-dc',p],capture_output=True).stdout.decode('utf-8','replace')
        if 'DSH-WORKPLAN-RESULT:BEGIN' not in txt: continue
        for line in txt.splitlines():
            try: e=json.loads(line)
            except: continue
            d=e.get('data') or {}; m=d.get('message') or d
            t=''.join(c.get('text','') for c in (m.get('content') or []) if isinstance(c,dict))
            mm=re.search(r'RESULT:BEGIN -->\s*(.*?)\s*<!-- DSH-WORKPLAN-RESULT:END', t, re.S)
            if not mm: continue
            try: pay=json.loads(mm.group(1))
            except: continue
            rows.append(pay)
uniq={(r.get('planId'),r.get('dispatchedAt')):r for r in rows}
u=list(uniq.values())
fake=[r for r in u if (r.get('stats') or {}).get('done')==0 and (r.get('stats') or {}).get('blocked',0)>0]
print('original payload',len(rows),'duplication dispatch',len(u),'fake success (zero completion)',len(fake))
for r in fake: print(' ',r.get('dispatchedAt'),r.get('planId'),r.get('stats'))
SCAN
```

### 8.4 rollback

**Truthful explanation**: The 1.2.1 source code was not timestamp snapshot (process gap) before this modification. Therefore:

- To roll back to 1.2.1, you need to undo the corresponding changes according to the change file list of §8.1 (resume/watchdog/Cancel/timeout derivation), or use the Time Machine/editor local history backup that already exists on your machine (its availability has not been verified).
- 1.3.0 itself has been snapshot: `<repo-parent>/.backups/dsh-workplan-1.3.0-20261026-182341.tar.gz` (excluding `node_modules`, `dist`, `dist-tests`, which can be rebuilt with `npm run build`).
- Suggested next step: `cd plugins/dsh-workplan && git init && git add -A && git commit -m "dsh-workplan 1.3.0: fix stuck plans"`. Any changes thereafter will have rollback history.

Rollback operation (annotated version):

```bash
# Stop DSH (same as Ctrl-C for §8.2), then overwrite the source code with backup
cd <repo-parent>
tar -xzf .backups/dsh-workplan-1.3.0-20261026-182341.tar.gz
cd dsh-workplan && npm run build
```

You can directly version Copy:

```bash
cd <repo-parent> && tar -xzf .backups/dsh-workplan-1.3.0-20261026-182341.tar.gz && cd dsh-workplan && npm run build
```

---

## 9. evidence traceability table

| Conclusion | evidence |
| --- | --- |
| The 300 second wall clock is a constant not an environment | This session T1 `finishedAt - startedAt = 300000` whole; 5 historical error strings contain `(300000ms)` |
| False success is widespread | 11/23 times dispatch "Zero completed and at least 1 blocked" |
| Cascade is the main amplifier | 113 of 148 blocked items are `upstreamsubtask blocked` |
| Non-global environment failure | During the same period, all 6 dispatch were completed |
| Repair works | 51/51 test passes; 11 new use cases must fail on 1.2.1 |
| 1.3.0 can be loaded | Isolation `ctx` smoke: 3 tool registered successfully, timed out 1220000 |
| Not yet effective in the running process | PID 765 started before modification; host code is not hot updated |

---

# Appendix A: 1.3.1 real process end-to-end demonstration (2026-10-26)

PID 765 (1.2.1) restarts to PID 24118 (start 18:46:29, loading 1.3.1 build bytes). 18:52:48 Autogenerated 4 phase 9 subtaskplan `wp-72bb11e3`, 18:53:18 dispatch, 19:13:18 Returned `Done 2/9, blocked 7`.

## A.1 Parts that have been proven to be repaired

| evidence | Description |
| --- | --- |
| T1 `startedAt 1793011998610 → finishedAt 1793012839013`, difference **840403 ms (14 minutes and 0 seconds)** | The same subtask will be killed and cascaded in 300000 ms under 1.2.1; under 1.3.1 it will run completely and `done` |
| T2 137629 ms completed, no accidental killing | Hard upper limit: 900 s without accidental damage |
| The result payload contains `resumeAvailable:true`, `resumeCount:0` | The continuation field takes effect in the real process |
| The client `client.js` is provided directly by the process, including "can continue to run" and other 1.3.1 copywriting | The panel side fix has taken effect along with the process |

## A.2 The new defect exposed in this round: plan The total budget determines the normal slow plan as a failure

- Timeline: 18:53:18 dispatch → T1 takes 840 s, T2 takes 137 s → 19:13:18 reaches `TOTAL_TIMEOUT_MS = 1200000` (20 minutes) → running T3 is aborted and recorded as "total execution timeout" → T4–T9 Cascade blocked with "upstreamsubtask blocked: T3".
- Why defect (instead of configuration question):
  1. Budget reached and subtask failure share the same set of "blocked" semantics. panel again Show "0~2/N is done, N is stuck", which is exactly the symptom of repeated complaints from users;
  2. There are 5 independent parallel subtask in plan that have never been started, but are recorded as failures;
  3. The fixed value of 20 minutes seriously does not match the actual needs of this project (T1 alone is 14 minutes).
- In addition: the plan automatically generated in this round writes "execute real dispatch" and "restart service" as subtask, while subagent does not have dispatchpermission and cannot serve restart. This type of subtask cannot be completed by design (T3 cannot pass even if given enough time).

## A.3 Fix for 1.3.2

| defect | Repair | evidence |
| --- | --- | --- |
| On budget = failure | The budget arrival point is changed to `paused`: unfinished subtask remains `pending`, clears the "unfinished: total execution timeout" written in the abort attempt, and the error text states "This round of execution budget (N minutes) has arrived: X/Y has been completed, and the remaining Z items remain unfinished. Repeat dispatch to continue running." | `tests/workplan-budget-pause.test.ts` use case 1 |
| Status rollback after refresh | `reconstructFromSession` Remember `phase: paused` in the result message, Refresh will not return "doing" | Use case 3 |
| The continuation limit is too small | `MAX_PLAN_RESUMES` 2 → 4 (multiple rounds, 20 minutes each) | Existing use cases are changed to assert by constants |
| subagent It is impossible to be sent task | Planner prompt added: prohibit writing "call dsh_workplan_dispatch / restart dsh web / installupgradeplugin" into subtask; a single subtask should be ≤10 minutes | Use case 4 |
| subagent Waiting for nothing | Newly added subagent prompt: There is no dispatchpermission, and the restart service is not available. When encountering such steps, it directly indicates that main agent is required to execute. | Use case 5 |
| panel copywriting | Added phase label "Budget exhausted, can continue" (warn color, not displayed as "stuck") | `src/client.ts` |

test: `node --test dist-tests/tests/*.test.js` → **59/59 passes** (1.3.1 is 54/54).

## A.4 Uncompleted verification (must be kept truthfully)

- 1.3.2 is still on disk with `lib/`, **PID 24118 memory is 1.3.1**, `paused` semantics can only be verified in the real process after restarting.
- Verification method: restart `dsh web` → dispatch A new plan with a long task → When the budget is reached, the card should be Show "Budget is used up, you can continue running", "Blocked 0", and the unfinished items are "Not started yet", and the task can be completed again.
- Rollback: `tar -xzf.backups/dsh-workplan-1.3.1-20261026-184413.tar.gz && npm run build`.

---

## Appendix B: 1.3.2 real process end-to-end demonstration (2026-10-26 19:39–19:59)

**Environment**: `dsh web` PID 29790, started 19:31:02; plugin directory `plugins/dsh-workplan` (symlink to `~/.dsh/profiles/web/node_modules/`），`lib/host.js` built at 19:20:08, earlier than process started → run version 1.3.2.

**dispatch**: plan `wp-21b92c99-1405-41d1-b215-0518e9ecf8d0` (4 phase 8 subtask), `dispatchedAt 1793014750686`, returned at 19:59.

| subtask | result | time | Description |
|---|---|---|---|
| T1 process/version verification | done | 96.4s | Independent confirmation that 29790 loads 1.3.2 with only one copy and no remaining old processes |
| T2 Product Three Changes Check | done | 357.1s | 3/3 hits; and noted gaps in paused playback (see G1) |
| T3 design verificationplan | done | 715.4s | Give the timing scheme and expectation matrix of 3 task series |
| T7 reruntest | done | 107.1s | 59/59 Passed, consistent in both rounds, product and source code are consistent byte by byte |
| T4/T5/T6/T8 | pending | — | `The budget for this round has been exhausted, waiting for continuation` |

**Statistics**: `{total:8, done:4, blocked:0, pending:4, progress:63}`, phase `paused`, tool output "The budget of this round has been exhausted and can continue to run".

**Conclusion**: The inevitable "0/N completed · N stuck" cascade obstruction under 1.2.1 (22 actual measurements, 11 zero completions) has not recurred in this round** - when the 20-minute budget is reached, the running subtask and downstreamAll remain pending, and the number of obstructions is 0. **Core defect (fixed 300 seconds death sentence + budget to point cascade blocked) has been fixed in real process evidence. **

**The ending of this round of exposure defect (1.3.3 repair)**:
- The G1 pause is judged to be non-resumeable: `resumeAvailable: false`, and the card prompts "the continuation quota has been exhausted", which is contrary to the fact that "resuming will continue" (`canResumePlan` only recognizes `blocked`).
- G2 result payload missing `phase`: pause after refresh is replayed into `executing` (T2 points out independently).
- G3 `errors` still contains lines such as `"T4: Total execution timeout"`, and the model will misread it as failure.

**Not yet verified**: The performance of the above three aspects of 1.3.3 in the real process (restart needs to be loaded and re-run); `resumeAvailable` modified panel copywriting and Refresh playback; multiple rounds of continuation until the completion of the end-to-end link.

## Appendix C: 1.3.3 real process demonstration and 1.3.4 repair (2026-10-26 20:29)

**Environment**: PID 96748 started 20:05:37, `lib/host.js` built 20:01:51, `version: '1.3.3'`, port 3080 exclusive; DSH 0.2.1-rc.3.

**dispatch**: plan `wp-1fdf7130` (11 subtask), 20:09:23 dispatch, returned at 20:29.

| indicator | 1.3.1 (9 subtask) | 1.3.2 (8 subtask) | 1.3.3 (11 subtask) |
|---|---|---|---|
| Complete | 2 | 4 | **9** |
| blocked | 7 | 0 | **0** |
| To be continued | 0 | 4 | 2 |
| Cascade "upstream blocked" | 6 | 0 | **0** |
| payload phase | Missing | Missing | `"paused"` |
| resumeAvailable | false | false | **true** |
| errors remaining timeout lines | Yes | Yes | **None** |

tool output: "The budget of this round has been exhausted, and the running can be continued (completed 9/11, blocked 0)". The fourth line of the result message is "The execution budget of this round has been exhausted, and the remaining 2 items are not completed (not failed, not included in the continuation quota): call dsh_workplan_dispatch again to continue from the remaining steps, and the completed ones will not be rerun."

**The new defect detected in the same round as subtask (1.3.4 has been repaired, see CHANGELOG)**:
- After restarting, `dispatchTool` has no memory record and directly returns to `NO_PLAN`, and plan cannot be continued forever (T6 proposed, and the source code has been reviewed and confirmed: `runtime.ts:1225` directly threw an error at that time).
- The new plan inherits the `paused` playback of the previous plan (line F of T8, which has been reproduced and repaired with a single test).
- The call point is not covered by test (the B2 mutation of T5 survives; `buildRoundResult` has been extracted and the use case has been added, and the mutation is now killed).

**Not yet verified**: The performance of 1.3.4 in the real process (restart needs to be repeated); the end-to-end link of **cross-process** continuation after pause (rebuild record → continue the remaining 2 items); multiple rounds of continuation until all are completed.

## Appendix D: 1.3.4 real process verification and evidence classification (2026-10-26 21:14)

**Environment**: PID 7752 started at 20:48:23; `lib/*.js`, `client.js`, `dist/*` were all built at 20:32:07 (16 minutes and 16 seconds earlier than the start); everywhere version string 1.3.4; profile soft link only points to this copy of repository.

**Zqx5qzx this round**: plan `wp-8bc5c900` (11 subtask), 20:54:18 dispatch, 21:14:18 Return → `phase: "paused"`, `done 9/blocked 0/pending 2`, `resumeAvailable: true`, `errors` Just a budget note. **The pause semantics of 1.3.3/1.3.4 and the payload field are established again in the 1.3.4 real process. **

### evidence classification (All assertion in this round)

| assert | level | evidence |
|---|---|---|
| Process 7752 loading 1.3.4 | Real process (strong indirection) | Build 20:32:07 before start 20:48:23; port 3080 only listener 7752; only plugin replica; `meta.version=1.3.4`. **The process is not obtained and self-reported version** (HTTP API returns unauthorized) |
| On budget = Pause rather than failure | real process | This round payload `phase=paused`, `blocked=0`, `errors` none matching `/execution budget/i` |
| `resumeAvailable` is true for suspend | real process | This round payload `resumeAvailable: true`, `resumeCount: 0` |
| Fix point 2: new plan does not inherit pause | Real event stream replay (runtime) | Replay 20:54:18 Boundary → `pending`; delete the control product that resets three lines → return `paused` (the control group reproduces the old symptoms) |
| Fix point 1: Rebuild plan after reboot | **Code only + single test (real process not triggered)** | This round of plan was built after restart (20:54:05 > Process 20:48:23), memory is already hot, and the reconstruction of branch has not entered |
| The result message is carried through the call point with `phase` | Single test (reinforcement for this round) | After adding the end-to-end assertion, the actual mutation of the call point is 64 pass / 1 fail; before the mutation, the mutation is 65/65 alive |

### Two new factual issues added in this round (no function fixes, only records)

1. The snapshot filename `...-2042.tar.gz` is inconsistent with the file system time 20:32:15 (the contents are byte-for-byte identical to the disk tree).
2. `stats.progress` is the average value of each subtask `progress`, not the completion rate: this round `done 9/11` and `progress 91` (because T7 is pending but progress=100). acceptance assertions must not use `done/total` against `progress`.

**Next step (single action)**: restart once → Initiate dispatch on the paused `wp-8bc5c900`. This time the dispatch object already existed before restarting, so rebuilding branch is inevitable: it can not only verify repair point 1, but also run T10/T11 to finish.

## Appendix E: 1.3.6 - the old plan is unreachable after restart (2026-10-26 21:30)

**Trigger path**: plan A pause → restart dsh web → automatically generate plan B → dispatch A in the next round.

| link | 1.3.5 and before | 1.3.6 |
|---|---|---|
| `reconstructFromSession` playback range | Only the latest plan B | Each plan has one copy of snapshot, which can be selected by `planId` |
| Results for dispatch A | Rebuild to get B → `PLAN_ID_MISMATCH` | Rebuild to get A → only run the continuation of A |
| Accessibility of unfinished work | There is it on the disk, but there is no entry. | Can dispatch, can continue running |

**evidence Level**: Code + single test (66/66, including new use cases); real process verification will be obtained after the next restart of dispatch old plan.

## Appendix F: 1.3.7 - the half of "memory already has another plan" after restarting (2026-10-26 21:30)

The real machine executes the plan in Appendix E and directly gets the failure payload:

```
Error: planId does not match the current plan
```

At this time, process PID 25247 (start 21:22:38) is loading 1.3.6 (build 21:21:01).

| event | seq/time | facts |
|---|---|---|
| oldplansuspended | 20:29:26（wp-1fdf…）/ 21:14:18（wp-8bc5c900） | 9 Completed / 2 Not Completed |
| restart | 21:22:38 | new PID 25247 |
| New plan this round | 21:24:15（wp-0fd49b2d） | The planner is automatically generated, `pending` |
| dispatcholdplan | 21:24:2x | `planId does not match current plan` |

**Root cause**: The reconstruction condition of 1.3.6 is "there is no record in memory". However, the planner wrote the new plan in the first round after restarting. The empty window of memory only exists in the tens of seconds "after startup and before the first planning", and the actual user request will always fall outside this window. Therefore, the repair of 1.3.6 has no effect on the real path - this one can only be crashed by the real machine, and a single test cannot construct the timing of "memory is another copy of plan".

**Fix**: The rebuild condition is changed to "no record" or "another plan is named", and the plan has dispatch and is not rebuilt at runtime. Real archive replay (2677 events) results: latest plan `wp-0fd49b2d` / `pending`; named `wp-8bc5c900` → `paused`, 9 completed, unfinished `T10,T11`; named non-existing planId → `null`.

**evidence level**: real process (failed payload) + real archive replay + single test 67/67. The real payload successfully distributed is still waiting for the next restart.

---

## Appendix G: 1.3.4 version record and evidence consistency proofreading (T10, 2026-10-26 21:38)

> **Only additions, no rewriting**: This section does not change any historical conclusions in the main text and appendices A-F. It only does three things: ① Point out the position of "the expression is stronger than evidence" and give suggested wording; ② Add the new 1.3.4 real payload obtained in this round and mark the level; ③ Record the remaining risks and next steps. All "suggested rewrites" are **statements that can be used if release makes corrections**, and are not modifications to historical texts.

### G.0 Proofreading scope, control objects and evidence level

**Text being proofread**

- `plugins/dsh-workplan/CHANGELOG.md:29-37` (1.3.4 section; identical to the original text in the 1.3.4 snapshot, verbatim, and has not been retroactively rewritten)
- Appendix C (`:381-404`) and Appendix D (`:406-428`) of this document; E (`:430-440`) and F (`:442-463`) serve as circumstantial evidence

**Control objects (all can be reviewed)**

- pluginsnapshot: `plugins/.backups/dsh-workplan-1.3.3-20261026-200155.tar.gz`, `...-1.3.4-20261026-2042.tar.gz`, `...-1.3.5-20261026-211526.tar.gz`
- 1.3.4 snapshot file-by-file diff: `src/runtime.ts` three places, `src/host.ts` and `package*.json` only version number, `tests/workplan-budget-pause.test.ts` +3 example, `lib/*.js` is the compiled product, `CHANGELOG.md` +1 Section; `client.js` No changes
- 1.3.4/1.3.5 snapshot recompilation and mutation experiment (this round of actual testing, the online tree has not been changed)
- Real session archive: `~/.dsh/sessions/--Users-open-Documents-Stocks--/session-5838a977-…/session.v4.jsonl.zstd` (this round's decompressed copy has 2724 lines; key events seq 2229 / 2459 / 2460 / 2654 / 2721)

**evidence level (the unified caliber in this article replaces the mixed level names in the D table)**

| level | meaning |
|---|---|
| **E1 real process real payload** | The process under test is written down during actual operation and can be reviewed by seq: payload |
| **E2 real process loading inference** | It is inferred from the build time, startup time, loading path, and version string; the process self-report version is not obtained |
| **E3 real archive replay** | The result of feeding a real or control product with a real event stream |
| **E4 only single test/snapshot rerun** | Recompilation and mutation experiments of units test and snapshot; do not touch the real process |
| **E5 not verified** | Only code or inference, no runtimeevidence |

### G.1 Overall judgment: The change list is consistent, but the "verification level" is inconsistent

1. **"What has been changed" is exactly the same (E4)**: The three bullets correspond to the actual diff - ① Extract `buildRoundResult(record, sessionId, limits)` (1.3.4 `src/runtime.ts:653-666`, call point `:1364`, Delete original inline structure); ② New planbranch resets three lines (`:946-948`: `resultPhase = ''` / `resultSeen = false` / `resumeCount = 0`); ③ Rebuild before dispatch (`:1266-1269`, `:1273` before throwing `NO_PLAN`). There are no fictitious changes and no omitted changes.
2. **The numbers are consistent (E4)**: After 1.3.4 snapshot is recompiled, `node --test dist-tests/tests/*.test.js` → **tests 65 / pass 65 / fail 0**, consistent with "3 new cases (62+3), total 65/65".
3. **Inconsistency in "to what extent is verified"**: The "wiring" gap of bullet 3 is in 1.3.4 and not Off (call point mutation 65/65 survives, E4); the repair of bullet 1 is in 1.3.4, the real process is never triggered (E5); the real machine of 1.3.6 is payload (seq 2654, E1) further proves that "only rebuilding the latest plan" is insufficient. Appendix D's "next step" prediction is therefore only half correct.

### G.2 "Stronger than evidence" list (G-1...G-11)

**G-1｜`CHANGELOG.md:35` (1.3.4 bullet 3) - wiring gap is written as Off**

- Original text: "The wiring where the result is written does not have test... Now the result message structure is exported `buildRoundResult(record, sessionId, limits)`, and a new use case is added; the same mutation will now make test red (tested)."
- Gap: After extraction, the **function ontology** mutation is indeed killed (1.3.4 snapshot: 64 pass / 1 fail, E4); but changing the **call point** to `buildRoundResult({...record, phase: undefined },...)` is still **65/65 all green** (E4). The premise that "no use case covers the call point" is still true in 1.3.4; 1.3.5 (`CHANGELOG.md:18-24`) only adds the end-to-end assertion of taking `workplan-result` from the session.
- Suggested rewriting: "1.3.4 extracts the result structure into measurable function, function body mutation can be killed; **call point wiring is still not covered**; 1.3.5 only after completing the end-to-end assertion, the call point mutation turns red (64/1)."

**G-2｜`CHANGELOG.md:33` (1.3.4 bullet 1)—The boundary of "dispatch can be restarted" is not marked**

- Original text: "After the pause, restart `dsh web`, plan can no longer dispatch... Now before dispatch, `reconstructFromSession` will reconstruct the record from the session archive and register it back to memory."
- Gap: The code is true (E4). But ① the real process of 1.3.4 never entered the branch (T7: plan created 20:54:05 later than the process started 20:48:23, memory hot; E5); ② 1.3.6 When the real machine dispatch old plan "new plan has been generated after restarting", `Error: planId does not match the current plan` (seq 2654, E1) is returned - the reconstruction only takes the latest plan, and the old plan is still unreachable. This fix only covers the tens of seconds window "after restart and before first planning".
- It is recommended to rewrite: "Now before dispatch, the latest plan will be reconstructed from the archive when **memory has no record** and registered back to memory; the repair only covers the empty window after the restart - when a new plan has been generated after the restart, the old plan is still unavailable dispatch (1.3.6/1.3.7 continue to repair, the real failure payload seq 2654).

**G-3｜Appendix C:402 — The same overly strong statement as G-1**

- Original text: "The call point is not covered by test (the B2 mutation of T5 survives; `buildRoundResult` has been extracted and the use case has been added, and the mutation is now killed)."
- Gap: function body is killable, call point mutation 65/65 survival (E4).
- It is recommended to rewrite: "... `buildRoundResult` has been extracted and the use case has been added. function has mutated the ontology and can be killed; **The call point wiring is still not covered**, and 1.3.5 has added end-to-end assertions."

**G-4｜Appendix C:400 — 10 wrong line numbers**

- Original text: "The source code has been reviewed and confirmed: `runtime.ts:1225` directly threw an error at that time."
- Gap: `NO_PLAN` in the 1.3.3 snapshot throws an error at `src/runtime.ts:1215` (`:1225` is a comment line); 1.3.4 corresponds to `:1273`.
- It is recommended to rewrite: "`runtime.ts:1215` (1.3.3 snapshot; 1.3.4 is `:1273`)".

**G-5｜Appendix D:410 and F:454 - Return time and budget starting point**

- Original text: "20:54:18 dispatch, return at 21:14:18"; "21:14:18 (wp-8bc5c900)" in F.
- Gap: tool calls seq 2448 at 20:54:18.693; but `record.dispatchedAt = 1793019260523` (**20:54:20.5**), the 20-minute budget is to 21:14:20.5; payload is actually placed at **21:14:20** (seq 2459, tool/result seq 2460 (same as engraved). "21:14:18" is the calling time of tool + 20 minutes, not the placement time.
- It is recommended to rewrite: "Initiated dispatch at 20:54:18 (budget calculated from 20:54:20), and the result was placed at 21:14:20 (seq 2459/2460)."

**G-6｜Appendix D:416 — Level names are not uniform**

- Original text: Process 7752 loads 1.3.4 = "Real process (strong indirection)".
- Gap: It is juxtaposed with the "real process" in the same table without distinction; no progress was obtained on that day and self-reported version (HTTP 401).
- Suggested rewriting: "E2 loading inference (build 20:32:07 < start 20:48:23; port unique to plugin copy; self-reported version not obtained)".

**G-7｜Appendix D:428 — Predicting Unlabeled Execution Results**

- Original text: "restart once → Initiate dispatch on the suspended `wp-8bc5c900`... Rebuilding branch will inevitably enter: it can not only verify the repair point 1, but also run through the T10/T11 completion."
- Gap: The action was executed. 1.3.6 (PID 25247, started at 21:22:38) returned `Error: planId does not match current plan` (seq 2654, E1) at 21:24:23 dispatch old plan, 21:24:26, T10/T11 Didn't run. 1.3.7 (PID 25685, started at 21:27:31) dispatch (seq 2721) again at 21:29:12. As of the writing of this section, the order has not been placed (E5). "Inevitable entry" is correct, "Inevitable success" is incorrect.
- Suggested rewriting: Add "Execution result: 1.3.6 enters reconstruction but retrieves new plan → `PLAN_ID_MISMATCH` (seq 2654); 1.3.7 presses `planId` after reconstruction at 21:29:12 and then dispatch, the result is pending."

**G-8｜Appendix D:421 — version vesting in advance**

- Original text (table row "The result message carries `phase` through the call point"): "Single test (this round of reinforcement)" + "After adding the end-to-end assertion, the call point mutation measured 64 pass / 1 fail; before the mutation, the mutation survived 65/65".
- Gap: This end-to-end assertion belongs to **1.3.5** (`CHANGELOG.md:18-27`, 21:15:26 backup release), later than 21:14 of the D header, and later than the 1.3.4 round. Writing "this round of reinforcement" will make people think that 1.3.4 has covered the call point.
- Suggested rewriting: "1.3.5 reinforcement (E4): call point mutation 64/1; 1.3.4 same mutation 65/65 survival."

**G-9｜Appendix E:430-440 - Time stamping and "to be verified"**

- Original text: Title "2026-10-26 21:30"; at the end "The real process verification will be obtained after the next restart."
- Gap: File placement mtime 21:25:25, the latest event referenced in E is 21:24:26; "Wait for next time" has been answered by the real failure payload (seq 2654) in Appendix F of the same round.
- Suggested rewriting: The time is marked according to the event time (21:22–21:24); the end of E is changed to "Recorded in F (real failure payload seq 2654)".

**G-10｜This document:1 and:4 — versionThe history stopped at 1.3.4**

- Original text: Title "...with 1.3.4 repair"; "Repair version: 1.3.0 → 1.3.1 → 1.3.2 → 1.3.3 → 1.3.4".
- Gap: 1.3.5 (21:15:26) / 1.3.6 (21:21:01 build) / 1.3.7 (21:25:31 build) has been release; text §1–§8 is still 1.3.0 record (51/51 of §6.1 1.3.0). The historical record is not rewritten, but readers will mistakenly think that the whole text is about 1.3.4.
- It is recommended to rewrite (add only one line): "History continued: 1.3.5 → 1.3.6 → 1.3.7 (`CHANGELOG.md:1-27`; Appendix E/F/G); the main text §1–§8 is the 1.3.0 issue record."

**G-11｜Cross report (not in this document) - "1.3.4 payload is zero" for T6 is invalid**

- Original text (T6 report, written at 21:07–21:12): "The payload of 1.3.4 in this round...does not exist yet" and "the evidence of payload is zero."
- Gap: 21:14:20, seq 2459 has been placed (E1, see G.3). This conclusion only holds true at the moment of writing.
- Suggestion: The final summary quote is "No order placed as of 21:12; Acquired after order placement at 21:14:20 (Appendix G.3)".

### G.3 1.3.4 real payload field-by-field check (seq 2459, E1)

Event: `user/message`, `source.kind = workplan-result`, placed at 21:14:20; payload JSON is located between `<!-- DSH-WORKPLAN-RESULT:BEGIN -->` and `END`; the same `planId` Durable results in message count = **1**.

| Field | original value | Check | Description |
|---|---|---|---|
| `planId` | `wp-8bc5c900-8b3d-40c6-8121-4903e6f644fe` | ✅ Same as seq 2448 dispatch parameter verbatim | — |
| `statuses` | 11 items; T1–T9 `done/100`, T10 `pending/100`, T11 `pending/0` | ✅ | T10 was cut off by budget after starting at 21:13:05; T11 never started |
| `stats` | `total 11 / done 9 / blocked 0 / inProgress 0 / pending 2 / progress 91` | ✅ | 91 is the progress mean (90.91 rounded), not the completion rate 81.8% |
| `phase` | `"paused"` | ✅ | Consistent with "budget reached = pause" |
| `resumeCount` | `0` | ✅ | The continuation quota has not been consumed in this round |
| `resumeAvailable` | `true` | ✅ | Can resume running in paused state |
| `errors` | 1 item, none `/execution budget/i` | ✅ | Original text: "The execution budget (20 minutes) of this round has arrived: 9/11 has been completed, and the remaining 2 items are left as unfinished. You can continue running by dispatch this plan again (completed ones will not be re-run)" |
| Number of result messages | The `planId` has exactly 1 | ✅ | No duplicate writing |

**Bounds (Important)**: These fields are also true on seq 2229 of 1.3.3. Therefore, seq 2459 can only prove that "**1.3.4 runtime pause semantics and payload field hold**" (E1), **cannot** independently prove the three new repairs of 1.3.4 - repair point 1 is not triggered in this round (E5), repair point 2 relies on replay (E3), and repair point 3 relies on single testing (E4).

### G.4 Three repaired evidence level (1.3.4)

| Repair points | Code location (1.3.4) | Existing evidence | level | notch |
|---|---|---|---|---|
| 1 Restart and rebuild | `src/runtime.ts:1266-1269` (throw error `:1273`) | Single test "dispatch automatically rebuilds after restarting" + 65/65 (E4); the real process does not enter (E5) | **E4; real process E5** | Requires "first build plan → restart → dispatch old plan" for real success payload; 1.3.6 has proven that rebuilding the latest plan is not enough (seq 2654, E1) |
| 2 New plan does not inherit pause | `:946-948` | T8: Real event stream + 1.3.4 actual product replay → `pending`; control product of the three lines of Delete → `paused` (E3); single test (E4) | **E3** | The status of the online process memory is not observed (API 401); however, the control group accurately reproduces the old symptoms, and the attribution is sufficient |
| 3 The result structure is measurable | `:653-666`, call point `:1364` | function body mutation was killed (64/1); call point mutation survived (65/65); 1.3.5 call point mutation was killed after supplementary assertion (64/1) - both E4 | **function E4; Wiring (1.3.4) E5** | The "wiring" problem of 1.3.4 is not Off, 1.3.5 Off |

**Original results of this round of mutation experiment (E4, All is executed within the /tmp snapshot)**

| experiment | object | result |
|---|---|---|
| baseline | 1.3.4 unchanged | tests 65 / pass 65 / fail 0 |
| Mutation A (function ontology `phase: record.phase` → `undefined`) | 1.3.4 | 64 pass / 1 fail (killed) |
| Variation B (call site passes `{...record, phase: undefined }`) | 1.3.4 | **65/65 all green (survival)** |
| Variation B (same call site) | 1.3.5 | 64 pass / 1 fail (killed) |
| Mutation B2 (1.3.3 payload construct `phase` → `undefined`) | 1.3.3 | **62/62 all green (reproduces the premise of CHANGELOG)** |

### G.5 version History Supplement (Do not modify the title)

- 2026-10-26: 1.3.3 (backup 20:01:55) → 1.3.4 (build 20:32:07; PID 7752 started at 20:48:23, replaced around 21:22) → 1.3.5 (backup 21:15:26) → 1.3.6 (build 21:21:01; PID 25247 started at 21:22:38) → 1.3.7 (build 21:25:31; PID 25685 started at 21:27:31, port 3080).
- CHANGELOG readme test number: 1.3.4 65/65, 1.3.5 65/65, 1.3.6 66/66, 1.3.7 67/67. In this round, only 1.3.3 (62), 1.3.4 (65), and 1.3.5 (65) were repeated; **66/67 were not repeated (E5)**.
- The real process of 1.3.4 has exited, and any online retest of 1.3.4 is no longer possible; the conclusion of 1.3.4 can only be based on archives and snapshots.

### G.6 Residual risk and next steps (for main agent)

1. **The real dispatch (seq 2721, 21:29:12) result of 1.3.7 has not been placed**: If successful, it will be the first E1 payload that "names the old plan after restarting and continues running successfully"; please add seq, `phase`, `done/pending`, `errors` after the result is placed, and check it Whether T10/T11 is finished.
2. **1.3.4 has never verified "pause → restart → resume" in the real process**: documentation and the final reply must not write "1.3.4 has been verified end-to-end"; its fix point 1 level is E5.
3. **Do not continue to use T6's "1.3.4 load is zero"**: seq 2459 at 21:14:20 has been overturned (G-11).
4. **Do not retroactively rewrite CHANGELOG 1.3.4 and Appendix D**: Historical records are retained; if needed, please quote them in the next version of notes or errata according to the wording of G.2.
5. **Record Hygiene**: The 21:30 marked in Appendix E/F does not match the 21:25:25 when the file was placed; it is recommended that subsequent appendices always quote the event seq and event time, rather than the writing time.

### G.7 Repeat running method (anyone can redo the above E4)

```bash
# 1) Solve 1.3.4 snapshot and link dependency (read-only multiplex line node_modules)
mkdir -p /tmp/g134 && tar xzf plugins/.backups/dsh-workplan-1.3.4-20261026-2042.tar.gz -C /tmp/g134
cd /tmp/g134/dsh-workplan && ln -s <repo>/node_modules node_modules
# 2) Build and run the full version of test (expect tests 65 / pass 65 / fail 0)
./node_modules/.bin/tsc -p tsconfig.test.json && node --test dist-tests/tests/*.test.js
# 3) Mutation A: `phase: record.phase` of src/runtime.ts:663 is changed to `phase: undefined` → expected 64/1
# 4) Mutation B: src/runtime.ts:1364 is changed to buildRoundResult({...record, phase: undefined },...)
# 1.3.4 expects 65/65 (alive); 1.3.5 snapshot expects 64/1 (the version has completed end-to-end assertions)
```

(Appendix G is written by T10 subtask; backup before writing: `plugins/.backups/stuck-review-1.3.0-pre-T10-20261026-213702.md`. The numbers in this section come from the snapshot, archive seq and rerun commands listed in this article.)

## Appendix H: 1.3.7 real machine closed - after restarting, continue running the old plan by name (2026-10-26 21:44)

| time | event | evidence |
|---|---|---|
| 21:25:31 | 1.3.7 build placement | `lib/host.js:272` `version: '1.3.7'`, `lib/runtime.js` contains `needsRebuild` |
| 21:27:31 | hostrestart, PID **25685** | Build started 2 minutes earlier; 3080 only 25685 |
| 21:29:05 | This round planner creates new plan `wp-468ffb03` and writes memory | At the moment in memory is **another**plan |
| 21:29:12 | dispatch old plan `wp-8bc5c900` (the one that was paused before restarting) | `needsRebuild` hit: memory has record but planId is different → Rebuild from session archive by planId |
| 21:29:16 | T10 starts; 21:39:24 T11 starts | Only two unfinished items were run, and the 9 completed items were not repeated. |
| 21:43:52 | blocked 0 / pending 0 / phase integrating` | Compare with seq 2459 (21:14:20, 9/11 paused), the same plan |

**This is the first time to obtain a complete closed-loop evidence of the real process of "whether the old plan can continue to run after restarting"**: Process loading 1.3.7 → There is another new plan in memory → Name the old plan → Rebuild by planId → Only fill in the two missing items → Completed on 11/11. 1.3.6 returned `Error: planId does not match the current plan` (seq 2654, 21:24:26) on the same path. Comparing the two versions is the load-bearing evidence.

**evidence level**: E1 (real process real payload). At this point, "plan continues to be unfinished after restarting" no longer needs to be verified.

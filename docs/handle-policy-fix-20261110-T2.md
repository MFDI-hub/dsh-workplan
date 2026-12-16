# T2 systemic repair report: handle-policy + test anti-regression (2026-11-10)

> repository: `plugins/dsh-workplan` (HEAD `3aed805`, v2.2.8, the working tree contains this fix, version number upgrade is left to release decision-making)
> Basis: T1 root cause report `docs/rootcause-red-x-recurrence-20261110-T1.md` (P-1~P-5 recommendations, R1-R9 risk list)
> Patch: `docs/handle-policy-fix-20261110-T2.patch` (16 diffs; `git apply --reverse --check` = PATCH_FRESH_OK, consistent byte-for-byte with the current tree)

## 1. Repair content (item-by-item for T1 list)

### P-1 wrap timer to unref (R1-R6, all done)
| T1 risk point | location (current tree) | Dispose |
|---|---|---|
| R1 totalTimer round budget (P0) | src/runtime.ts:3178 area | Delete unref, comment ban; close path finally clearTimeout |
| R2 no-ack deadlineTimer (P0) | src/runtime.ts:2185 area | Delete unref; clearAckTimers cleanup |
| R3 auto-resume timer (P0) | src/runtime.ts:5746 area | Delete unref; clearAutoResumeTimer multipath undo |
| R4 watchdog interval (P0) | src/watchdog.ts:265 | Delete unref;finish()/stop() clearInterval |
| R5 indicates ack deadline (P1) | src/runtime.ts:6406 area | Delete unref; trigger /receipt, that is, stop() to clear the entire group |
| R6 dispose timeout arm (P1) | src/runtime.ts:1201 area | Delete unref; finally clearTimeout |

Health category R7/R8/R9 (noticeTimer/poll/notice) **Keep unref + classification comment** (do not drag the closed host).
Final state: `grep -n "\.unref" src/*.ts` = exactly 3 places (runtime.ts:2152/6372/6383), All health whitelist.

### P-2 global test anchor (remedial RC-2)
- `tests/setup-event-loop-anchor.ts`: ref'd interval + after() cleanup + 10min failsafe; by `scripts/run-tests.mjs` to `--import` injection** each** test child process → 97+ files are fully covered (including §4.2 nine streaking files), new files are automatically protected.
- `tests/event-loop-anchor-global.test.ts`: Wiring self-test (anchor exists and hasRef()===true), red when the wire is broken.
- **Deviation record**: 12 manual anchors are not Delete (the original text of T1 is recommended to be deleted). Reasons: ① The global anchor is a structural guarantee, and the manual anchor is harmless and redundant (707 full green evidence); ② The scenario of "direct node --test single file, without run-tests.mjs" can be preserved (T3 verification/developer single run); ③Delete needs to be re-run in full, and the time budget does not allow it. Risk: Zero (functionality unchanged, only code redundancy).

### P-3 Static guard (solidify the classification into an executable contract)
- `tests/handle-policy.test.ts`: ① Accurate collection contract (src/ All unref point === runtime.ts three health categories); ② Historical accident handle name blacklist (timer/totalTimer/deadlineTimer/deadline/attemptTimer); ③ Whitelist count (health category unref is also red if deleted by mistake). New timers added in the future will be red if they are not classified.

### P-4 CI assertions are aligned with the environment (the root cause of the problem RC-3)
- `scripts/run-tests.mjs`: force TAP + **hard assertion cancelled===0** (dump canceledByParent, exit 1), summary line explicitly prints pass/fail/cancelled/exit; package.json test script closes to it.
- `.github/workflows/verify.yml`: node **22+26 double matrix** (fail-fast:false), single version green is no longer counted.

### P-5 documentation solidification
- `RELEASING.md` Added §7 "Timer handle classification (handle-policy) - must read before publishing".

### Additional (last attempt to place the order, retained for this verification): [2.2.9] settlement recovery path
- `src/runtime.ts`: The result block is missing (EVIDENCE_MISSING) and unparsable are bounded back to retry + give priority to the on-disk settlement backup `reports/wp-settlement-<id>.json` (to cure the "timeout/lost block → blocked → cascade freeze → red letter" family, that is, the previous round of T2 Faults encountered by itself mode); `src/plan.ts`: Mandatory provisions for adding on-disk backup to child prompt; `tests/workplan-evidence-missing-retry.test.ts`: Supporting regression use cases (included in 707 full green).

## 2. Verify evidenceindex (All can be rerun)
1. **Full volume**: `npm run verify` → `[run-tests] pass=707 fail=0 canceled=0 exit=0`, overall exit 0 (log tail: `reports/t2-verify-summary.log`).
2. **A2 live ammunition**: injection `totalTimer.unref` → handle-policy exit=1 fail=1 (contract does not match); destroy health category `noticeTimer.unref` → exit=1 fail=1; anchor test none `--import` → exit=1 fail=1; All restore → exit=0 (LIVE-FIRE residual grep=0, diff stat 79+6=85 is consistent with baseline).
3. **Bare event loop probe** (node22 locally unavailable alternative verification, version irrelevant mechanism): `reports/t2-bare-loop-probe.cjs` - positive sample elapsed=418ms PASS (watchdog interval is ref state, loop survives until closing trigger); negative sample (lib injection unref) elapsed=0ms FAIL (loop is immediately emptied = CI canceled, the same mechanism reappears); restore and rerun 416ms PASS.
4. **Patch**: `git apply --reverse --check docs/handle-policy-fix-20261110-T2.patch` → PATCH_FRESH_OK.
5. **A4 no hanging/leak**: Full 707 use case 11.7s exits cleanly (the remaining ref handle will hang the child process); the probe process exits naturally after closing; the anchor after()+failsafe double cleans; the closing timer has a clearTimeout/clearInterval closing path (specified item by item in the §1 table).

## 3. Legacy and handover
- version number upgrade (2.2.9) and commit/release: leave main agent decision (this task does not extend rights); when submitting, src/ and lib/ must be the same commit (CI freshness gate `git diff --exit-code -- lib client.js`).
- The first real run of the CI dual matrix was verified by the remote end after being pushed; the local node22 behavior verification has been replaced by a naked loop probe.
- 12 copies of manual anchors are retained redundantly (see §1 P-2 for deviation records), which can be removed later in an independent cleanup PR.

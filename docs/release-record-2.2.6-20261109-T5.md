# dsh-workplan 2.2.6 release record (T5 · 2026-11-09)

> Status: **release** (GitHub + npm dual channel); index source PR content package is ready, waiting for T6 to submit PR (designed to be independent and non-blocking).

## 1. release objects and results

| item | value |
|---|---|
| version | 2.2.6 (= T2 frozen value; four existence tests passed before release) |
| release commit | `f1e3f7b31b51d18f304e90f596e9d3bebaf74220` (branch main, remote = local consistent) |
| Tag | `v2.2.6` (annotated, tag object `22340ee8...`, pointing to commit `f1e3f7b...`; has been pushed to the remote end) |
| GitHub Release | https://github.com/abbaababa/dsh-workplan/releases/tag/v2.2.6 |
| Release title | v2.2.6 — Three fixes: playback closed loop, demand serialization, decomposition progress visible |
| Release text | T3 § One (`_t5_release_execution_20261109/gh-release-body-2.2.6.md`, verbatim injection) |
| Release assets | `dsh-workplan-2.2.6.tgz` (1,282,070 B, state=uploaded; download URL HTTP 200 actual measurement) |
| Release tgz sha256 | `05ffcb06f0c6595accd3efedfc89ea03fcf2d475d6f59cddf7a28d4ef83da4dc` (clean clone tag packaging) |
| npm | `dsh-workplan@2.2.6` has been release, dist-tags.latest=2.2.6; tarball `https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-2.2.6.tgz`，dist.shasum=`c45cf983c6bf4be943cb1fde32e3c644100548c3`（repo directory packaging path, and Release tgz are two packaging products, double summaries are recorded together) |
| index source catalog status | versions still = [2.1.5] (upstream CI scheduled synchronization + T6 PR is not mentioned, it is an expected delay, not a fault); the PR content package is ready: `_t5_release_execution_20261109/index-pr-package-2.2.6/` (upstream-current.yml has been pulled, the tarball line has been rewritten v2.2.6) and T4 Package `_t4_release_pipeline_20261109/index-pr-package-2.2.6/` Equivalent |

## 2. Timeline (All log is archived in `_t5_release_execution_20261109/`)

1. **Pre-review** (13:28–13:36): Three voucher checks gh/npm/SSH ✓; v2.2.6 does not exist everywhere ✓; Freeze range alignment (exclude 2 items to `_t5_excluded_20261109/`) ✓; build ✓.
2. **W5 hard check FAIL(1)** (consistent twice) → report main agent → **Judgment option B**: criterion expired, not regression; revised assertion 3 is 2.2.x gate semantics (annotation reference root cause diagnostics), RELEASING §1.4 The deviation section is updated to "Resolved (2026-11-09 criterion revised, non-running exception)"; after the revision, double run `RESULT: PASS` (`w5-probe-20261109-T5-pass-run1/2.json`).
3. **/Users/open path rewrite** (T2 §3 discovery): CHANGELOG.md 3, RELEASING.md 2 (W5 example + text), release-steps-20261106.md 1, release.sh 1 → retest 4 files 0 hits.
4. **First official execution** (original script): Steps ①–⑤ passed; step ⑤ product guard false positive failed (`git diff` uses HEAD as baseline, which will inevitably fail if workspace is not submitted; dry-run does not execute this step, so T4 is not exposed) → **Zero release status confirmation** (no change in HEAD/tag/remote) + **Build byte-level OK actual measurement** (Aggregation sha256 before and after reconstruction is consistent) → Generate **v1.1 revised version script** (the original is unchanged; the guard is changed to snapshot before construction, byte-by-byte comparison after reconstruction, the semantics are equivalent to the original intention and more strict).
5. **v1.1 officially executed**: Steps ①–⑥All passed——commit `f1e3f7b` + tag `v2.2.6` to push the official remote ✓; step ⑦ clone `npm run build` trigger **G3 npm cache EPERM** (this subshell has not been modified) → Press G3 to continue running the verified solution **breakpoint**.
6. **Step ⑦ Continue**: clean clone tag (HEAD=f1e3f7b) → temporary cache `npm ci && build && npm pack` ✓ (sha256 as above) → `gh release create` ✓ (05:43Z); product URL first test 504 (CDN Transient) → Poll 6th time **HTTP 200** ✓, gh api confirms asset uploaded.
7. **Step ⑧ npm publish**: G3 workaround cache, exit code 0, `+ dsh-workplan@2.2.6`; CDN polls and reads back within the 5th time ✓ (latest=2.2.6). **Publish not repeated. **
8. **Step ⑨ Index content package**: upstream yml is successfully pulled, and the tarball line is rewritten ✓ (independent step, PR belongs to T6).
9. **Full channel independent backtest** (05:48Z): Remote main=tag commit=local=f1e3f7b ✓; Release contains T3 text + assets ✓; npm version/shasum ✓; The current status of the catalog is recorded as above.

## 3. Deviation registration (3 items, all have been dealt with and traces left)

| # | Deviation | Dispose | evidence |
|---|---|---|---|
| D-1 | W5 assertion 3 criterion expires (1.11.0 caliber) → FAIL(1) | main agent Judgment Option B: Revise the criterion to 2.2.x gate semantics, double run PASS | `w5-verdict-diagnosis-T5.md`、`w5-probe-…-pass-run1/2.json`、RELEASING §1.4 |
| D-2 | Original script step 5 product guard baseline error (certain false positive) | v1.1 revised version (snapshot byte-by-byte comparison), the original is retained for audit | `auto-release-v1.1-guardfix.sh`、`real-2.2.6-T5.log`、`real-2.2.6-T5-run2.log` |
| D-3 | Step 7: Clone the internal build and encounter G3 EPERM (this subshell of the script has not been modified) | Press T4 to verify the G3 scheme breakpoint to continue running steps ⑦⑧⑨, the semantics are consistent with the script | `real-2.2.6-T5-resume.log` |

## 4. Final inspection of sensitive information

Pre-push script sensitivity scan: 54 files, suspected credentials 0 hits; native path prompts 4 places (`version-freeze-20261109-T2.md` report readme path ×2, `w5-cross-version-check.mjs` fixture default path comment ×2 - both are T2 §3 adjudicated acceptable classes, non-credentials).

## 5. Transfer (do not block this record)

1. **T6**: Use `index-pr-package-2.2.6/` to submit a PR for upstream `awesome-dsh-plugin` (pr-commands is in the T4 package); upstream CI synchronizes catalog.
2. **T7**: Independent acceptance (each item of this record §1 can be directly reviewed).
3. **User**: Manually restart DeepSeek Harness to make the 2.2.6 running state effective (this process does not restart any services by itself).

## 6. Continued independent re-inspection of session (2026-11-09 13:56–14:04, added after T5 session was restored)

Background: The first execution is after all release actions are completed and this record §1–§5 is placed (13:48). The final report phase appears CHILD_STALLED (the sub-session 300 second zero event is timed out). This section was independently reviewed by the same subtasksession after recovery - **The above self-report is not accepted, the following are all re-tested this time**:

| Review items | Method (this actual measurement) | result |
|---|---|---|
| remote main | `git ls-remote origin refs/heads/main` = `f1e3f7b31b51d18f304e90f596e9d3bebaf74220` = local HEAD | ✓ |
| remote tag | `git ls-remote origin refs/tags/v2.2.6` = `22340ee8...`, `v2.2.6^{}` = `f1e3f7b...` (tag points to release commit) | ✓ |
| release commit | `git show --stat HEAD`: 54 files changed; `git show HEAD:package.json` version=2.2.6; culled item `dist-tests-t4` in repository tree 0 hits; `tests/handoff-need-serialization.test.ts` with `_t5_excluded_20261109/` The isolated copy diff is word-for-word consistent (the original root directory parts are returned to tests/, not new content) | ✓ |
| Release metadata | `gh api repos/abbaababa/dsh-workplan/releases/tags/v2.2.6`：published=2026-11-09T05:44:52Z，body_chars=2494，assets=[dsh-workplan-2.2.6.tgz, state=uploaded, size=1282070] | ✓ |
| Release text | API `.body` and `gh-release-body-2.2.6.md` diff only differ in trailing blank lines (gh API output behavior), including T3 §-All 6 sections ("Merge State Unification regression", "Boundaries and Known Matters" and "install" are all there) | ✓ |
| Assets are downloadable | curl direct connection for the first time HTTP/2 transient failure (exit 16, HTTP=000) → `gh release download` authentication channel retry successful: 1,282,070 B, sha256=`05ffcb06f0c6595accd3efedfc89ea03fcf2d475d6f59cddf7a28d4ef83da4dc` is consistent with §1; package.json version=2.2.6, lib/ 15 product files in the asset | ✓ |
| npm (read-only review) | `npm view dsh-workplan@2.2.6` (G3 temporary cache workaround, no write operation): version=2.2.6, dist-tags.latest=2.2.6, dist.shasum=`c45cf983c6bf4be943cb1fde32e3c644100548c3`, consistent with §1 | ✓ |

**Retest conclusion**: The values recorded by §1 and All independently reproduce the actual measurements, and the status of the dual channel release is true and valid. The transient failure of asset download HTTP/2 is a client network layer problem. The authentication channel retry is successful and does not constitute releasedefect.

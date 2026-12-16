# release record v2.2.8 (2026-11-10)

Press RELEASING.md §6 to save the file: all evidence can be rerun.

## 1. version and submission

| item | value |
|---|---|
| version | 2.2.8 (consistent everywhere: package.json / package-lock×2 / src/host.ts:1574 / CHANGELOG first paragraph) |
| Submitted by release | `70c89f2` (main has been pushed) |
| label | `v2.2.8` (pushed) |
| Shangcheng | v2.2.7 (`dc39eeb`, the same wheel has been release; its CI red cross is replaced by the version root cause repair, see §3) |

## 2. Channels and products

| channel | result | evidence |
|---|---|---|
| GitHub Release | https://github.com/abbaababa/dsh-workplan/releases/tag/v2.2.8 | Asset `dsh-workplan-2.2.8.tgz` |
| Product sha256 | `3f8c68055fa658f19b45c7e517db3324ea0e672fe1d0cec8b1b9a76457bbde53` | Local `shasum -a 256` is consistent with `gh api.../assets/<id> -H "Accept: application/octet-stream"` download stream **byte by byte** |
| npm | `+ dsh-workplan@2.2.8` (account open-dsh) | `npm publish /tmp/dsh-workplan-2.2.8.tgz`；`npm view dsh-workplan@latest` During the propagation period, it is 2.2.7. For the retest command, see §5 |
| index source | PR https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/13802 | The entry tarball has been changed to refer to the v2.2.8 asset; the catalog npm release is triggered by the upstream CI (this repositorypermission boundary=PR) |

## 3. This repair (CI red cross root cause, "Release 2.2.6 ✗" circled in red in the user screenshot)

- Phenomenon: 2.2.6 (run 42568839758) and 2.2.7 (run 42749749361) submit CI `pass N / fail 0 / canceled 3 → exit 1`, which is red; local node 26 is all green (false green).
- Root cause: `arm()` of `runSubtaskAttempt` versus upper limit timer `timer.unref?.()` - Naked event loop process (node:test / CI node 22) waits for no surviving handle during race condition → process draining → use case `cancelledByParent` → node:test exit 1.
- Fix: `src/runtime.ts` removes unref (ref handle; closing path `finally` is still `clearTimeout`, does not suspend the process).
- Empirical evidence: CI run **completed success** of `70c89f2` (node 22 naked loop environment); local 699/699, canceled 0.
- Immutable history statement: The GitHub commit status is a historical fact, ** the red crosses of the two old commits of 2.2.6/2.2.7 cannot and should not be rewritten**; the semantics of "repair" = the root cause is eliminated and its subsequent release commit turns green. The failed rerun of 2.2.6 (run 42568839758 rerun) is still failure, which is consistent with the root cause analysis (the old submitted code still contains unref).

## 4. Pre-release inspection (RELEASING §1)

- `npm test`：699/699 pass、fail 0、cancelled 0、exit 0。
- W5 cross-version A/B probe (R-W5-01, before tagging): `RESULT: PASS`, EXIT=0 (all six assertions passed; the old lib is `git archive v1.8.19`, and the fixture `W5_ROOT_LOG=/Users/open/Documents/Stocks/_baseline_work/root/root.jsonl`）。
- The build is reproducible: after submission, `npm run build && git diff --exit-code -- lib client.js` = **REPRO_CLEAN** (both submissions of v2.2.7 and v2.2.8 are verified).

## 5. Recheck command

```bash
npm view dsh-workplan@latest version # After the propagation is completed, it should =2.2.8
gh run list --repo abbaababa/dsh-workplan --commit 70c89f2 # Should completed success
gh api repos/abbaababa/dsh-workplan/releases/tags/v2.2.8 --jq '.assets[0].size' # should=local tgz bytes
curl -s https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json | grep -o '"id":"dsh-workplan"' # PR hit after merging +upstream release
```

## 6. Running fingerprint (§6.1, completed at 2026-11-10 12:45)

- The user has manually restart DSH (pid 6112, started 2026-11-10 12:08:55).
- ① Running status self-report: `v2.2.8｜build 6a8a74c16977996d`.
- ② Disk copy (complete byte algorithm): `6a8a74c16977996d` - **Same** ⇒ The running state and the disk are the same product byte by byte, 2.2.8 has indeed been loaded.
- documentationdefect Supplement: RELEASING §6.1 The original command `printf '%s' "$(cat...)"` was inconsistent with the implementation (readFileSync complete byte sha256 first 16 bits) due to command replacement stripping and newline, and a false mismatch value was generated. `bdb1ab2712cc538a` (minus sample left in file); corrected to `cat... | shasum -a 256 | cut -c1-16`.
- Circumstantial evidence: lib four files mtime 11:54:23 is earlier than the process startup 12:08:55.

## 7. PR #13802 closed-loop status (Added at 2026-11-10 12:40)

User review pointed out that the PR page used to be Show 2.2.7; the actual residue was only at the "facade layer" and has now been cleared:

| layer | Status (gh actual measurement) |
|---|---|
| Title | `chore: bump abbaababa/dsh-workplan tarball to v2.2.8` ✔ |
| Text | npm 2.2.8 + v2.2.8 assets URL + sha256 `3f8c6805...de53` (Mutual certification with Release asset download stream) ✔ |
| Submit | Single commit `78a0b962` (message contains v2.2.8; old 2.2.7 commit eliminated by rebuilding branch) ✔ |
| diff | The only changed line is `+tarball:.../v2.2.8/dsh-workplan-2.2.8.tgz`；`grep -c '2.2.7' = 0` ✔ |
| npm | registry `dist-tags.latest = 2.2.8` ✔ |

**Only residual and platform mechanism statement**: The header branch name `bump-dsh-workplan-2.2.7` still contains the old version number. GitHub does not support "keep the PR number and replace the head branch" - actual measurement rename triggers cross-position PR automatically CLOSED (rename back + `gh pr reopen` lossless recovery, head sha unchanged). The name of branch is the git ref name, **version reference that is not read by any consumer** (catalog CI reads the merged yml content); after upstream is merged, the Delete is the branch without any 2.2.7 display surface. Whether to change the name of branch to open a new PR (change the number) is decided by the user, see session record.

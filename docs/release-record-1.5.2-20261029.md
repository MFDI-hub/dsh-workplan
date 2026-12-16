# dsh-workplan 1.5.2 release records (release completed; including baseline, CI red to green and rollback before release)

- Record object: `dsh-workplan` 1.5.2, commit `666b0fe`, annotated tag `v1.5.2`
- Release time: 2026-10-29 13:21–13:25 +08:00 (registry record `2026-10-29T05:24:48.346Z`)
- One sentence status: **release has been exported and verified** - remote `main`, tag `v1.5.2`, npm `1.5.2`
  (`dist-tags.latest`) The three are consistent and there is no half-state release.
- All "actual measurements" in this article are commands run by main agent personally on this machine; the time is `+08:00`.

## 0. Actual release results

| # | steps | Actual measurement results |
|---|---|---|
| 1 | `npm run verify` (gate before submission) | exit 0; `tsc --noEmit` no output; `node --test` **120 pass / 0 fail**, 4.16 s |
| 2 | `git add -A && git commit` | `666b0fe fix: ship dsh-workplan 1.5.2 with progress and phase on one source of truth`; 22 documents, +4 477 / −114 |
| 3 | `git tag -a v1.5.2 -m …` | tag object `155c601c73d76f25a97cc0996e53c9e04407ea01` → commit `666b0fee483b00714f4ad401af7ffb18c4f2a214` |
| 4 | After `npm run build` `git diff --exit-code -- lib client.js` (CI same name check) | The recompiled product is consistent with the submission byte by byte, the diff is empty; the working tree `git status --porcelain` is empty |
| 5 | `git push origin main` | exit 0, `b0e0b76..666b0fe main -> main` (fast forward) |
| 6 | `git push origin v1.5.2` | exit 0，`* [new tag]  v1.5.2 -> v1.5.2` |
| 7 | `git ls-remote origin` (independent network query review) | `refs/heads/main` = `666b0fee483b…`；`refs/tags/v1.5.2` = `155c601c73d7…`，`^{}` = `666b0fee483b…` |
| 8 | `git worktree add --detach /tmp/dsh-wp-1.5.2 v1.5.2` → `npm pack` | clean snapshot; `package.json` = `dsh-workplan 1.5.2`, none `private`, `publishConfig = {"access":"public"}`; 22 files / 269 264 B / unpacked 888 135 B |
| 9 | `npm publish ./dsh-workplan-1.5.2.tgz --access public --ignore-scripts` | exit 0，`+ dsh-workplan@1.5.2`，tag `latest`，public |
| 10 | Propagation waiting + direct review (`curl`) | 404 ×3 (about 45 s) → **HTTP 200**; `time['1.5.2']` = `2026-10-29T05:24:48.346Z` |
| 11 | `dist-tags` / `versions` | `latest = 1.5.2`；versions = `0.0.0-stage, 1.4.3, 1.5.0, 1.5.1, 1.5.2` |
| 12 | Download release tgz and verify | `shasum` = `2159024d...`, SHA-256 = `4482f202...`, the same as local packing byte by byte |
| 13 | Consumer install verification | Empty directory `npm i dsh-workplan@1.5.2` → `meta = {"name":"dsh-workplan","version":"1.5.2",...}` |

## 1. Before release baseline

- Working tree: 14 tracked files modified (+837 / −114) + 8 untracked files (3 root cause/matrix/fix reports,
  3 scripts, 2 new test files), All is submitted to the library along with release, to avoid "documentation referenced by CHANGELOG is on the tag 404".
- gate: `npm run verify` 120/120; the build is reproducible (`git diff --exit-code -- lib client.js` is empty);
  version is consistent in 7 places (`package.json`, `package-lock.json` in two places, `src/host.ts`, `lib/host.js`,
  `dist/host.js`, `CHANGELOG.md` top).
- Security quick check: 10 types of high-confidence credentials mode 0 hits; runtimedependency 0; `npm audit` 0 vulnerabilities;
  `package-lock.json` locks version + integrity one by one; there is no `preinstall/install/postinstall/prepare` script.
- Rollback assets: `.backups/pre-1.5.2-20261029-125724/` (`package.json`, `package-lock.json`,
  `CHANGELOG.md`, `src/host.ts`, taken from `git show HEAD:`).

## 2. Check value of release product

- npm `shasum`（SHA-1）：`2159024d69c05b3aeeefd5e7ff2f208ec05c67a2`
- npm `integrity`（SHA-512 SRI）：
  `sha512-sY7UgT09JwfRFe61HKCOCH7wLz0xbdAxyLla3WO8xoyZ/T6Yxb6H/IqRFf9LEX9EsnW7+z4jcHICms6RKPmTzQ==`
- Local `.tgz` SHA-256: `4482f202d098bbaec35051e54440d0d2be6e0099b6d6606e3c582b88e1aee9fa`
- artifact = tag snapshot:`.tgz` packaged on a clean checkout of `git worktree add --detach... v1.5.2`,
  It was this document that was published, so the 22 documents All were taken from `666b0fe`.
- `dist.fileCount = 22`; `tests/`, `docs/`, `scripts/` are not included in the whitelist according to `files`.

## 3. CI red to green (existing defect that has nothing to do with 1.5.2 content)

- The verify operation submitted by tag `40823115340` = **failure**: 20 use case reports
  `cancelledByParent: Promise resolution is still pending but the event loop has already resolved`。
- Compared with the push operation of 1.5.1 / 1.5.0 / 1.4.3 (`40710236377` / `40709317714` / `40646355248`),
  The number of `cancelledByParent` items is 20** → belongs to the existing CI defect that has been in the red, and is not introduced by this change.
- Root cause: runtime deliberately `unref` the round budget/idle/hard timeout timer (to prevent the shutting down host from being held by them);
  Node 22 will still hang Cancel when the event loop is cleared, so the use case of "waiting for timeout" will fail in CI (Node 22).
  And native Node 26 passes.
- Fix: `9f0de34 test: keep the event loop alive while timeout tests wait`——
  `tests/workplan-budget-pause.test.ts` and `tests/workplan-stuck-recovery.test.ts` in file scope
  Holding a ref handle (in real host, it is assumed by HTTP server), the `after()` hook is released, and will automatically fall off after 60 s.
  When really stuck it will still fail instead of hanging CI.
- evidence: Native Node **22.23.4** Full `node --test dist-tests/tests/*.test.js` → 120/120 pass,
  0 canceled, 4.09 s (`workplan-budget-pause` 13/13 All canceled, on the same Node 22 before fix
  `workplan-stuck-recovery` 7 canceled); Node 26 `npm test` → 120/120.
- Typecheck and test /
  stale-build check is all green).
- CI repair only changes `tests/`, the product remains unchanged: `git diff --stat v1.5.2 --. ':!tests' ':!docs' ':!scripts'` is empty.

## 4. Validation methods that need attention

- **npm/git completed**: Consumer `npm i dsh-workplan@1.5.2` gets the new code.
- **The native DSH process is still the memory copy of 1.5.1**: `lib/*.js` (host side) will not be loaded until DSH starts next time;
  `client.js` takes effect with page Refresh. Therefore, the "Completed/In Progress" reconciliation on the interface will be correct immediately after refreshing.
  However, `updateStatus`, replay, Cancel and other host logic require restart DSH before being replaced by 1.5.2.
- The plugin directory is linked to the profile with a symbolic link, and restart will take effect without re-install.

## 5. Rollback

- npm: `npm deprecate dsh-workplan@1.5.2 "Rollback instructions"` Boot first; when deletion is really needed
  `npm unpublish dsh-workplan@1.5.2 --force` (subject to npm unpublish policy, check official documentation before execution).
- git: `git push origin:refs/tags/v1.5.2` deletes the remote tag, `git revert 666b0fe` rolls back the commit
  (Do not `push --force` overwrite the remote `main` history).
- Native: `npm run build` after overwriting four files with `.backups/pre-1.5.2-20261029-125724/`
  (The running process will not automatically reload `lib/host.js`, restart is required).

## 6. Timeline (+08:00)

- 12:46 Root cause diagnosis completed (`docs/root-cause-phase-percent.md`)
- 12:57 version upgrade 1.5.2 (backup `.backups/pre-1.5.2-20261029-125724/`)
- 13:11 The second batch of similar fixes + `tests/phase-percent-invariant.test.ts`, `tests/completion-semantics.test.ts`
- 13:18–13:23 12 items of release prepare subtask (5 items completed, 7 items blocked due to unavailability of subagent service; release action is executed by main agent)
- 13:20 `npm run verify` 120/120
- 13:21 Submit `666b0fe` + tag `v1.5.2`
- 13:22 Push `main` and tag
- 13:23 CI run `40823115340` failed (both 20 canceled)
- 13:24 `npm publish` → `+ dsh-workplan@1.5.2`
- 13:25 registry 200；`dist-tags.latest = 1.5.2`
- 13:25 Consumer install passed the verification
- 13:26 Node 22 reproduces CI failure and locates `unref` timer
- 13:30 CI fix commit `9f0de34` pushed
- 13:33 Run `40823694198` all green

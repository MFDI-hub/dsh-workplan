# dsh-workplan 3.2.9 release record (2026-11-25)

## version and code

| Project | value |
|---|---|
| version | `3.2.9` |
| Submitted by release | `d28da557b0d9eca07af27075bbf012d61e159742` |
| Git tag | `v3.2.9` (annotated tag object `bf3b143ac9d79b5fa53b59fde78f7a752f37ea3e`, pointing to release submission) |
| releasebranch | `main` |
| Build fingerprint | `707c53497fd7b3d5` |
| Description | Five context optimizations: execution channel determination, sub-proxycontext isolation, RCR, plugin-level equivalent implementation of Latent Brief/supplier cache metering, ASTC-style hard/soft information compression; item 4/5 is not in the model KV/soft token, see the literal implementation `docs/literal-kv-astc-kernel-design.md` (status: not implemented) |

## Verify before publishing

- `npm run check` (`tsc --noEmit`): passed.
- `npm test`: **1541 examples, pass=1540 / fail=0 / canceled=0 / todo=1, exit=0**; 5 new test files (context-strategy, context-router, context-brief, cache-meter, workplan-context-329) are added.
- `npm run build`: passed; `src/` is synchronized with `lib/`, `client.js`; after release is submitted, `git status --porcelain -- lib client.js` is empty.
- version consistency: `package.json`, `package-lock.json` (two places), `PLUGIN_VERSION` / `meta.version`, `CHANGELOG.md`, README three copies of `src/host.ts`, `tests/fixtures/tool-surface.json` are all `3.2.9`.
- Read-only audit: The P0/P1/P2 issues discovered by context/prompt, runtime/cache metering, and version/release three-way audit have been fixed one by one; for the pre-release audit conclusions, please see the submission history and `docs/context-optimization-3.2.9.md` in this section.

## GitHub Release

- Page: https://github.com/abbaababa/dsh-workplan/releases/tag/v3.2.9
- Title: `v3.2.9`
- Text: `docs/release-notes-3.2.9.md` (release.yml has been changed to priority `--notes-file`)
- Product: `dsh-workplan-3.2.9.tgz`
- Size: `2,152,266` bytes
- sha256：`805bcb227ee30768688480281a814d0c8845497a44123780cf5af9ca878b7d37`
- Download verification: `curl -fsSL` The downloaded size and sha256 are consistent with the above values.

## npm

- Package with version: `dsh-workplan@3.2.9` (`dist-tags.latest=3.2.9`)
- Release time: `2026-11-25T04:42:17.368Z` (CI release log time; npm processing has a delay of several minutes)
- tarball：https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.2.9.tgz
- sha1：`75612e22504faa4de50f1a1f5a933630e662748a`
- Number of files: `178`; unpacked size: `6,401,155` bytes
- Completeness: `sha512-sh06h6sMObglpECXSAZebfhP72Mjog8plqVD5d7w6lMi5mZInavScDw4dFf9ykYFlT7tQUMgwGh3M+yTwd1Nkg==`
- release mode: GitHub Actions Release job triggered by tag, `npm publish --provenance --access public`; see the sigstore link in the CI log for transparent logs.

## CI

- Release run: `45547754703` (tag `v3.2.9`)
  - Build (Node 22)：11s，success
  - Build (Node 26)：13s，success
  - Test (Node 22)：1m38s，success
  - Test (Node 26)：1m37s，success
  - Release: 18s, success (check tag/version → build → package → GitHub Release → npm publish)
- main branch verify run: `45547744376`, success.

## index source / plugin market

- PR：https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/18582
- branch: `abbaababa:wp327`, head `9f9673119d6f446ebce692fdef0c8180a3ce284d`
- Based on: `upstream/main` `ea97dfefbf02bfa82ab8fc20ee1f666c705b39a8`
- Change: only the `tarball` of `data/plugins/abbaababa__dsh-workplan.yml`, changed from `v3.2.6` to `v3.2.9`; description retains 14 tools caliber.
- PR status (2026-11-25 13:56 +08:00 review): `OPEN`, `mergeable=MERGEABLE`, `mergeStateStatus=CLEAN`; `PR check / check` succeeded on `2026-11-25T05:28:45Z`, `PR check / Submission gate` on `2026-11-25T05:29:48Z` succeeded; no auto-merge. The previously recorded `UNSTABLE` is the intermediate state before the Build step is completed and has been replaced by the final result.
- The current account has read-only permission for `awesome-dsh-plugin` repository (`push=false`) and cannot be merged by itself; the merge is completed by the upstream maintainer.
- Merged Refresh link: `sync-readme` → `build-site` (`docs/index.json` faster update) → `dsh-plugin-catalog` npm package (only daily 02:23 UTC or manual `workflow_dispatch`) → jsDelivr + DSH `pluginMarket` cache (about 10 minutes).
- So as of this record, DSH marketindex has not yet Show 3.2.9; this is the expected delay for upstream to merge/rebuild the link, not this pluginrelease failure.

## Delivery three states (avoid confusing "already", "pending external action" and "pending manual")

1. **release is available and can be reviewed**: GitHub Release `v3.2.9` and npm `dsh-workplan@3.2.9` are both online; the Release assets, npm shasum, and CI results are shown in the table above. Judgment basis: Release page/asset can be downloaded, `npm view dsh-workplan@3.2.9` returns 3.2.9 and `dist-tags.latest=3.2.9`.
2. **Submitted, waiting for upstream action**: index source PR #18582 has been updated to 3.2.9, check all green and `mergeStateStatus=CLEAN`, but this account is read-only for upstream and cannot be merged; 3.2.9 will not appear in the market directory before the merge. Judgment basis: PR page status, `gh pr view 18582 --json state, mergeable, mergeStateStatus, statusCheckRollup`.
3. **Optional, pending user manual action**: Cold start verification. The current process has been hot loaded 3.2.9; restart is only used to confirm the profile. Cold start is consistent with panel and does not affect the existing release product. Judgment basis: After restarting, the `version`/`buildHash` of `dsh_workplan_status` is consistent with this record.

## Cold start verification list (executed after the user restarts, proxy must not restart by himself)

- [ ] After restart DSH, call `dsh_workplan_status` in the new session; confirm that `version=3.2.9`, `build=72a75c57eab069ba`, `pid` and startup time have been updated.
- [ ] Confirm that `dsh_workplan_dispatch/status/update/cancel/replan/hold/release/instruct/handoff/followup/lessons` and other tool are still visible; the person in charge/experttool does not appear as root session without permission.
- [ ] Open the progress panel on the left and confirm that the plan line and status color are consistent with the `status` text; normal delivery can be completed after the plan is completed.
- [ ] If `version` is not 3.2.9 or `build` is not `72a75c57eab069ba`, first check whether the `dsh.profile.bundles` of the Web profile still contains `dsh-workplan`, and then follow the rollback/reinstallation steps of `RELEASING.md`. Do not directly change the running process.


## Running state

- After publishing, with user confirmation, add `dsh-workplan` to `dsh.profile.bundles` of the Web profile (`~/.dsh/profiles/web/package.json`; backed up beforehand as `package.json.bak-<timestamp>`); the plugin dependency still points to the symlink of the source directory.
- The session process hot-loaded after release: `v3.2.9｜build 72a75c57eab069ba｜pid 88664｜Start 2026/11/25 11:52:20`, tool `dsh_workplan_*` has appeared in model tool surface.
- 2026-11-25 19:28 After the user's first cold boot restart: `v3.2.9|build 7d35b43fb3248f39|pid 32521|Start 2026/11/25 19:28:00`. The root cause of the difference is not the release package: there were duplicate copies of `src/* 2.ts` and `lib/* 2.js` generated by macOS/synchronized tool locally (not tracked, not imported by any module), and the running build algorithm will enumerate All `.js` under `lib/`, so the copies are counted in the hash. Duplicate copy of Delete and execute `npm run build`; disk `lib/` hash is restored to `72a75c57eab069ba`, `git diff --quiet -- lib client.js` is 0; npm The number of duplicate files in the published 3.2.9 tarball is 0.
- 2026-11-25 19:54:57 After the user’s second cold boot restart: `v3.2.9｜build 72a75c57eab069ba｜pid 41249｜Start 2026/11/25 19:54:57`. The running state build fingerprint is consistent with the release state (disk `lib/` hash), and the cold start re-verification passed.
- plugin loads hard evidence: `plugin_manager list_plugins` returns `entryId=include:dsh-workplan-plugin`, `moduleName=file:///Users/open/.dsh/profiles/web/node_modules/dsh-workplan/lib/host.js`、`enabled=true`、`fiberPhase=active`；profile `package.json`’s plugin version is 3.2.9; `dsh_workplan_status` version is 3.2.9. The visual presentation of the progress panel on the left is visually reviewed by the user.
- The running build fingerprint algorithm is "`lib/`, except `client.js`, All `.js` is sorted and then hashed one by one"; the same algorithm is used to calculate `72a75c57eab069ba` on the disk. Note: `cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16` only covers 4 files and gets `707c53497fd7b3d5`, which is not a running build value; the two cannot be mixed.

## Privacy and write scope

- `~/.dsh/workplan/journal/`, `~/.dsh/workplan/lessons.jsonl`, and `~/.dsh/workplan/notices.jsonl` (locations can be changed via environment variables; 0o600 files / 0o700 directories; symlinks rejected).
- `reports/` in the working directory: `wp-start-evidence-<planId>-<subtask>.md` (written by plugin) and `wp-settlement-<planId>-<subtask>.json` (task brief requires the settlement backup written by the model).
- This time release has not added a new writing location; no local products such as `reports/`, temporary probe scripts, `dist-tests/` have been submitted.

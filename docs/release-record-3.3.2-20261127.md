# dsh-workplan 3.3.2 release record (2026-11-27)

## version and code

| Project | value |
|---|---|
| version | `3.3.2` |
| Submitted by release | `f3beafa4745ac0983ad9cc208981220ff19498cd`（`main`） |
| Git tag | `v3.3.2` (annotated, tag object `8c420a766acf2c2e1ce701f49e19b10503a22552`, pointing to the same commit) |
| releasebranch | `main` |
| Description | DSH 0.2.3-alpha.2 fully adapted + settlement misjudgment correction version (see `CHANGELOG.md` 3.3.2 section and `docs/release-notes-3.3.2.md` for details) |

## Three levels of root causes in this edition (root cause, non-symptomatic)

Incident: session `session-ad9066eb-5ea0-45c7-9e95-4544e734e4b7`/plan `wp-6cf42e5b-b724-4a5c-b7ad-4ac5411c8b91`/T1, 2026-11-26 23:56–23:59.
What the on-site ledger wrote was "Five-step evidence is incomplete: phases are missing", but in the closing text of the sub-session, `execution` / `verification` are all present, and the real gap is only acceptance item A2.

1. **The on-board settlement backup covers a better return this time (main reason)**: `readSettlementBackupVerdict` only determines whether the backup can be parsed, not whether it is better than this return. The backup of T1 is summary (no `phases`, no evidence blocks), but it is adopted as the final settlement - sub-session therefore receives diagnostics that is not related to the real gap, ledger `summary` is replaced by a backup JSON, the bounded feedback that could have been saved is skipped directly, T1 is blocked once, T2-T11 All cascade "upstream blocked".
   **Modification**: Only accept backups with `status=done` (equivalent to complete evidence) or `blocked` with `question` (explicit request for instructions); the rest will be rejected and fall back to the bounded feedback of the message path.
2. **The backup writing instructions are ambiguous**: The old prompt "write the same JSON (with planId/subtaskId at the top level) before sending..." was understood as "writing a summary is considered a backup", so the backup never passed the settlement gate. **Revision**: save the final result block JSON as it is (one or more fields) and add only `planId`/`subtaskId` at the outermost level; explicitly state that summary backups are not accepted.
3. **Misleading prompt is given when homing is successful**: When the result block is missing one `}`, `acceptance` will be swallowed into `phases`. The platform has automatically honed and read 5 items. However, the old copy says "If acceptance is located after the error point, it will be cut out together", and the inducer session is rewritten in its entirety. **Revision**: Truthfully state which fields have been returned and how many acceptance have been read. Only the missing numbers are required.

## Local pre-publish verification (completed)

- `npm run check` (`tsc --noEmit`): Passed, 0 errors.
- After `npm run build`, `git status --porcelain -- lib client.js` is empty: **The submitted build product can be reconstructed byte by byte from the submitted source code**.
- `npm test`: **1575 cases, pass=1574 / fail=0 / canceled=0 / todo=1** (added `tests/dsh-023-compat.test.ts` 16 cases, `tests/workplan-332-backup-quality.test.ts` 6 cases; corrected three old assertions that expired with this version: `delegate.timeNotice` Boundary expression, two version assertions).
- version everywhere + trilingual README + `tests/fixtures/tool-surface.json` are all `3.3.2` (`tests/version-sync.test.ts` passed).
- Content consistency: The local `npm pack` product and the npm released 3.3.2 tarball are **184 files byte-by-byte consistent** after unpacking (the sha256 of the tarball itself is different due to the different order of packaging entries, and there is no difference in content).

## Source code recovery instructions (recorded truthfully)

In 3.3.2, repository originally only had distribution packages and no corresponding source code submissions (the same situation as 3.3.1 at the time). This processing method:

1. Use the local install/distributed 3.3.2 products (`src/`, `lib/`, `client.js`, CHANGELOG, README, docs, package.json) as baseline, and rebuild the source code into repository;
2. After reconstruction, `npm run build` is compared with the product file by file: **Only three repairs are missing in this version and the `export` required by test**, proving that the baseline source code is complete and does not contain other unrecorded changes;
3. Three layers of fixes + two new test packages + three obsolete assertion fixes are stacked on this baseline;
4. Eliminate statements that cannot be self-verified in the product: 3.3.2 CHANGELOG was originally called "new `tests/dsh-023-compat.test.ts`" (the file did not exist at the time) and "`server.mjs` version synchronization" (`server.mjs` There is no version number in it) - This version has really added the test file**, and deleted the false synchronization point `server.mjs`; at the same time, it has corrected the statement in the 3.3.1 paragraph that "no test file has been added" that is inconsistent with the facts.

## External channel release status (completed and verified)

1. **GitHub source code / Tag / Release (`abbaababa/dsh-workplan`)**: `main` and `v3.3.2` have been pushed; the `release` pipeline triggered by tag <https://github.com/abbaababa/dsh-workplan/actions/runs/45926012127> is all successful (Build 22 / Build 26 / Test 22 / Test 26 / Release). Release page <https://github.com/abbaababa/dsh-workplan/releases/tag/v3.3.2>, the text is `docs/release-notes-3.3.2.md`, the asset `dsh-workplan-3.3.2.tgz` size is 2,127,419 bytes, repository side digest `sha256:8f4e3ba83e2510432907533e2ecf39babdb96f111124bdea7bb9f2e25c545c49`.
2. **npm official index source (`dsh-workplan@3.3.2`)**: `npm published by the same `release.yml` --access public` release (the log contains `Signed provenance statement` and Sigstore transparency log `logIndex=4138710412`). `dist-tags.latest=3.3.2` on `registry.npmjs.org`; integrity `sha512-Sujl+pcSJsXuvYKda/tIQfhYYz5YXXMUuRkAhpa0jVFZBOcWNk/9dIRo6L7cSmtnWasH9Khe5HWIJNrOBhW8eg==`, shasum `f1d8e1349dc639852d6c585dd3459a9c34e5e349`; after downloading the tarball sha256 is **exactly the same** as the GitHub Release asset (`8f4e3ba8...`).
3. **Local running-state install**: the dependency in `~/.dsh/profiles/web/package.json` is still `link:/Users/open/dsh-plugins/dsh-workplan-3.3.2`, and that directory is now fully covered by **the published 3.3.2 tarball contents** (184 files; `lib/runtime.js`, `lib/plan.js`, `client.js`, and the repository build products have identical sha256). The old version was backed up to `.backup-dsh-workplan-3.3.2-old/` (181 files). **The running DSH process still loads the old in-memory code, and the user must manually restart it once before the DSH Web takes effect** (the release process does not perform any restart).
4. **index source (`awesome-dsh-plugin/awesome-dsh-plugin`)**: **not executed** this time (the range selected by the user is npm + GitHub Release). If you need to list/update market, manual steps: point the `tarball` of `data/plugins/abbaaba__dsh-workplan.yml` to `https://github.com/abbaababa/dsh-workplan/releases/download/v3.3.2/dsh-workplan-3.3.2.tgz` and submit a PR.

## release method description (difference from `release.sh`)

This time we did not run the entire `release.sh`, but manually executed it step by step according to the list: `npm run check` → `npm test` → `npm run build` + product reproducibility assertion → `git add` whitelist → commit → `git tag -a v3.3.2` → push branch and tag. Reason: The GitHub Release and npm release of this warehouse are completed on the tag by `.github/workflows/release.yml` (with SLSA provenance). Local `gh release create` / `npm publish` will compete with CI or even duplicate release, and the local release does not have provenance. The other check items (version is consistent everywhere, the product is reproducible, Release must contain tgz, the product URL can be downloaded, npm latest points to the new version) have been verified one by one, see the previous two sections.

## rollback

```bash
# 1) Running state rollback (local machine): Change the backup directory back, and then manually restart DSH
rm -rf /Users/open/dsh-plugins/dsh-workplan-3.3.2
rsync -a /Users/open/Documents/Stocks/.backup-dsh-workplan-3.3.2-old/ /Users/open/dsh-plugins/dsh-workplan-3.3.2/
# 2) GitHub Release rollback (tag retained)
gh release delete v3.3.2 -R abbaababa/dsh-workplan --yes
# 3) npm rollback (valid within 24 hours, requires manual confirmation before execution)
npm unpublish dsh-workplan@3.3.2
```

## Known boundaries (truthfully stated)

- This version does not change the strictness of "missing will never count done": subtask with incomplete evidence still cannot be recorded as completed. The difference is that **diagnostics is accurate, and the supplementary report is fed back first**, and downstream is no longer blocked and cascade-frozen.
- The ledger whose history has been written bad will not be automatically recalculated: 11 blocked items of the original plan `wp-6cf42e5b...` need to be returned to the original session and re-run `dsh_workplan_dispatch` (completed items will not be rerun).
- The original suffix "freshness/attribution gate" is still used at the end of the ledger line when rejecting the backup, and the `reason` field has literally written "The backup evidence is not better than this return" - pure copywriting is mixed with the old and new, does not affect the judgment and behavior, and is left to the next version to be unified.

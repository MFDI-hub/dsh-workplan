# dsh-workplan 3.2.5 release record (2026-11-24)

## version and code

| Project | value |
|---|---|
| version | `3.2.5` |
| Submitted by release | `226b3679a091ed7b914481b0c192aca76a75917d` |
| Git tag | `v3.2.5` (tag object `d59d7f965c6050919e7a6a0a3fd0c5dc1b7fcb48`, pointing to the same commit) |
| releasebranch | `main` |
| Build fingerprint | `f50f5d236f84fb66` |
| Description | 3.2.3 + 3.2.4 + 3.2.5 merge release at one time; attention red line alignment (zero loss of unique information), only delete word-for-word repetitions / dead code / content invisible to the model |

Facts about release range: 3.2.3 and 3.2.4 have never been submitted separately or release - the remote tag ends at `v3.2.2`, npm `latest` is `3.2.2`, repository has no corresponding commit; its changes only exist as uncommitted workspace. According to the user's 2026-11-24 ruling (Plan A), it was merged into 3.2.5 once, release, and CHANGELOG has been truthfully recorded.

## Verify before publishing

- `npm run build` (tsc type check + output lib/ and client.js): passed; two consecutive build fingerprints are `f50f5d236f84fb66` (`cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16`), consistent with the submitted build product, workspace has no `src/`, `lib/` drift.
- fail=0 / cancelled=0 / todo=1, exit=0**.
- version consistency: `package.json`, `package-lock.json` (two places), `PLUGIN_VERSION`, `meta.version`, three copies of the README badge/install command, `tests/fixtures/tool-surface.json` are all `3.2.5`.
- Security scan (npm tarball unpacked): 161 files/approx. 6.2 MB, credentials mode (AWS key / GitHub token / private key / Slack token / `sk-`) 0 hits; `LICENSE` is the full text of MIT.
- First round of CI (tag `v3.2.5`, run `45333607979`): Test job of Node 22 failed - W2-a / W2-b of `tests/workplan-unparsable-retry.test.ts` two children test are written in the parent use case callback, Node 22 Cancel is not awaited The child test (`test did not finish before its parent and was canceled`); the local Node is v26.9.0, so it does not appear locally. Fix: Promote the two sub-test to top-level use cases (submit `226b367`), `npx tsc -p tsconfig.test.json` passes, and all 6 single file cases pass.
- Post-fix CI (tag `v3.2.5`, run `45334519374`): Build 22/26, Test 22/26, Release All success.

## GitHub Release

- Page: https://github.com/abbaababa/dsh-workplan/releases/tag/v3.2.5
- Title: `v3.2.5 — attention red line alignment version`
- Text: `docs/release-notes-3.2.5.md` (Allreleaseevidence has been backfilled)
- Product: `dsh-workplan-3.2.5.tgz`
- Size: `2,062,293` bytes
- sha256：`71166781dbdf7092a5944cf22bddbfd31a20219f38f282707b3b18655d705f9b`
- Download verification: `gh release download v3.2.5 -R abbaababa/dsh-workplan` The obtained file size and sha256 are consistent with the above values.
- Note: The `curl` used by the browser to directly connect to `releases/download` times out on the local machine session (CDN is unreachable). Use `gh release download` instead and go to API. The review is successful; this is a difference in the local network path, not a product problem.

## npm

- Package with version: `dsh-workplan@3.2.5` (`dist-tags.latest=3.2.5`)
- Release time: `2026-11-24T05:41:26.485Z`
- tarball：https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.2.5.tgz
- sha1: `9ac73385772c4814e3e5616cbc3f59ef586b84b5` (download and review consistent)
- Size: `2,062,293` bytes; 161 files
- release mode: GitHub Actions Release job triggered by tag, `npm publish --provenance` (transparent log `https://search.sigstore.dev/?logIndex=4070239801`）
- mirror Tip: Mainland China npm mirror may lag behind upstream `latest`. Before installation, please refer to `registry.npmjs.org`’s `dist-tags.latest` and the downloadable `dist.tarball`.

## index source / plugin market

- PR：https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/18401
- branch: `abbaababa:awesome-dsh-plugin:dsh-workplan-3.2.5`, only change `data/plugins/abbaababa__dsh-workplan.yml`
- Change: `tarball` v3.2.2 → v3.2.5; description tool number 11 → 14 (`hold` / `release` / `followup` previously registered but not written to documentation)
- Status: Subject to PR page and `Submission gate` check; after merging, upstream CI rebuilds `dsh-plugin-catalog`, distributed via jsDelivr.

## Running state

- The Web profile where this session is located is **not loaded** dsh-workplan (`dsh.profile.bundles` of `~/.dsh/profiles/web/package.json` does not contain it, `cordis.patch.yml` has no corresponding insertion, `/dsh-workplan/*` routing 404), so `dsh_workplan_status` cannot be used to self-report in this GUI `v3.2.5`.
- The headless profile already contains this bundle; after the upgrade, the user needs to manually restart** DSH (or disable enable in plugin management) before the new code can be loaded. After restarting the new session call `dsh_workplan_status` should be Show `v3.2.5`.

## Privacy and write scope

- `~/.dsh/workplan/journal/`, `~/.dsh/workplan/lessons.jsonl`, and `~/.dsh/workplan/notices.jsonl` (locations can be changed via environment variables; 0o600 files / 0o700 directories; symlinks rejected).
- `reports/` in the working directory: `wp-start-evidence-<planId>-<subtask>.md` (written by plugin) and `wp-settlement-<planId>-<subtask>.json` (task brief requires the settlement backup written by the model).
- This time release did not add any new writing locations; no local products such as `reports/`, temporary probe scripts, `dist-tests/` were submitted.

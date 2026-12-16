# dsh-workplan 3.3.1 release record (2026-11-26)

## version and code

| Project | value |
|---|---|
| version | `3.3.1` |
| Submitted by release | `0af71fd38a7da3f953dfcaefce2be05ca9b6ef46`（`main`） |
| Git tag | `v3.3.1` (annotated, pointing to the same commit) |
| releasebranch | `main` |
| Runtime build fingerprint (`lib/*.js` does not contain `client.js`) | Subject to `dsh_workplan_status` displayed after cold start |
| Description | Full-process anti-deviation anchoring + phase cutting extreme Token-saving version (see `CHANGELOG.md` 3.3.1 section for details) |

## Local pre-publish verification (completed)

- `npm run check` (`tsc --noEmit`): Passed, 0 errors.
- `npm run build`: passed; `lib/` and `client.js` are consistent with the 3.3.1 distribution package byte by byte (`diff -rq lib dist` is empty, `cmp client.js` is consistent), proving that the source code is the source of the 3.3.1 product.
- fail=0 / cancelled=0 / todo=3**.
- version consistency: `package.json`, `package-lock.json` (two places), `PLUGIN_VERSION` of `src/host.ts` / `meta.version`, `CHANGELOG.md`, three copies of README, `tests/fixtures/tool-surface.json` are all `3.3.1`; `git status --porcelain -- lib client.js` is empty.

## Source code recovery instructions (recorded truthfully)

3.3.1 originally only had the npm distribution package in the warehouse, and no corresponding source code was submitted. This time, we reconstructed the source code with "3.3.0 complete repositorysnapshot + 3.3.1 distribution package coverage + build reproduction verification": the built product was consistent with the distribution package byte by byte before submitting release; at the same time, the `tests/` and `package-lock.json` not included in the distribution package were completed, and the hard-coded `3.3.0` in the test was added. The assertion was raised to `3.3.1`, and two inconsistent statements in `CHANGELOG` were corrected ("7 new items test" and "server.mjs synchronized"). In `docs/release-record-3.2.9-20261125.md`, the cold start revalidation evidence mistakenly overwritten by 3.3.0 snapshot has been restored.

## External channel release status (completed and verified)

1. **GitHub Source Code/Tag/Release (`abbaababa/dsh-workplan`)**: `main` and `v3.3.1` have been pushed; `release.yml` runs 45802901946 all successfully (Build 22/26, Test 22/26, Release). Release page: <https://github.com/abbaababa/dsh-workplan/releases/tag/v3.3.1>, the text is `docs/release-notes-3.3.1.md`, the asset `dsh-workplan-3.3.1.tgz` size is 2,114,608 bytes, sha256 `27d5cf460551cc1016cce3ec3a51372bc432bd5700ec247e5e97409636e64382`.
2. **npm official index source (`dsh-workplan@3.3.1`)**: published by `npm of the same `release.yml` --provenance --access public` release, logs with Sigstore transparency logging; on `registry.npmjs.org` `dist-tags.latest=3.3.1`. After downloading the npm tarball, the sha256 is exactly the same as the GitHub Release assets (`27d5cf46...`), integrity `sha512-lWlWZ7W/Q9GAbFd0XoRamtUGKOVByB8ODxZlmJldvmXGZHdi7dRGtCnhmG3ZRlNY6rFYZnsYiq/MAGR41Y+pcw==`.
3. `docs/index.json`.
4. **DSH plugin market**: market uses `docs/index.json` of index warehouse as the data source, and version of `docs/index.json` comes from npm The detection (`data/npm-map.json`) has no submission entry independent of the index source. npm is already 3.3.1, and the index entry points to v3.3.1. After the maintainer merges the PR, market will automatically synchronize to 3.3.1.

## acceptance caliber after release

- install/upgrade: `dsh plugin --profile web add dsh-workplan@3.3.1`, and then manually restart DSH.
- `dsh_workplan_status` should be Show `v3.3.1` with the new build fingerprint.
- `dsh_workplan_instruct`.

## Privacy and write scope

- The publishing process only writes: this repository (`src/`, `lib/`, `client.js`, `tests/`, `docs/`, `package.json`, `package-lock.json`, README, CHANGELOG), GitHub Remote (`main`, `v3.3.1`, Release), npm official source, `awesome-dsh-plugin`’s fork branch and PR.
- The user profile configuration has not been changed; no services have been changed.

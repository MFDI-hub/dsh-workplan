# dsh-workplan 3.4.3 release record (2026-11-29)

## version and code

| Project | value |
|---|---|
| version | `3.4.3` |
| Submitted by release | `45827458c1512aa7470bc112e3971f24781ef14f`（`main`） |
| Git tag | `v3.4.3` (annotated, tag object `d5a73e6d58082ea1f65a6d593ad024408f0dfa04`, pointing to the same commit) |
| Runtime build fingerprint | `13f994da56c92787`（`cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js \| shasum -a 256 \| cut -c1-16`） |
| releasebranch | `main` |
| Description | Mobile phone and MacBook task progress interface collapse interaction and adaptive typesetting upgrade version (see [CHANGELOG.md](../CHANGELOG.md) and [release-notes-3.4.3.md](./release-notes-3.4.3.md)] for details) |

## Local pre-publish verification (completed)

- `npm run check` (`tsc -p tsconfig.json --noEmit`) with `npm run build`: Passed, 0 errors.
- 0 fail / 0 cancelled`.
- Complete test package `npm test`: **1619 examples, pass=1616 / fail=0 / canceled=0 / todo=3** (`exit=0`, including new `tests/subtask-collapse.test.ts`).
- Retest after changing the date: `tests/version-sync.test.js` + `tests/subtask-collapse.test.js` (passed on 6/6).
- The build verification can be reproduced after submission: `npm run build && git status --porcelain -- lib client.js` The output is empty (clean, `exit=0`).

## External channel release status (completed and verified)

1. **Official GitHub repository and Release (`abbaababa/dsh-workplan`)**:
   - branch `main` (`4582745`) and tag `v3.4.3` have been pushed.
   - GitHub Actions pipeline: `release` (<https://github.com/abbaababa/dsh-workplan/actions/runs/46231473245>) all jobs (`Build (22/26)`, `Test (22/26)`, `Release`) are all successful.
   - GitHub Release page: <https://github.com/abbaababa/dsh-workplan/releases/tag/v3.4.3>
   - Comes with Tarball asset: `dsh-workplan-3.4.3.tgz` (2,235,713 bytes, 189 files, `sha256:b2ba959202bef1440dfc862686cb615cd40ea817c8713a7419c2bc3f13a330ba`), download link The actual measurement of <https://github.com/abbaababa/dsh-workplan/releases/download/v3.4.3/dsh-workplan-3.4.3.tgz> returns `HTTP 200`.
2. **npm official source (`dsh-workplan@3.4.3`)**:
   - By GitHub Actions `release.yml` (Run `46231473245`) to `npm publish --provenance --access public` release, with SLSA provenance (Sigstore <https://search.sigstore.dev/?logIndex=4172418290>).
   - `npm view dsh-workplan@latest version` → `3.4.3`
   - `dist.tarball` → `https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.4.3.tgz`
   - `dist.shasum` → `d90183d6a33caa179087b9452e7f0d8759362298`
   - `dist.integrity` → `sha512-vG2rhm0mg9oF9xXoSFfzfHDWk/u3amYjaK+Ash7/AQZM4OPS0UvIw3EifnQT/AssKLK3K99Br6V8zTm+1cHfcw==`
3. `dsh-plugin-catalog`) **:
   - PR submitted to official index repository `awesome-dsh-plugin/awesome-dsh-plugin` [#19754](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/19754) (modify only `data/plugins/abbaababa__dsh-workplan.yml` +3/-3 lines: update `tarball:` for `v3.4.3` asset link, and in Streamlined additions to `description.en` / `description.zh` 3.4.3 collapse with double-ended adaptive typesetting capabilities; status `OPEN / MERGEABLE`).
   - The currently released version of `dsh-plugin-catalog@latest` is `2026.1128.28846`. After upstream automatically verifies and merges PR #19754 and triggers directory synchronization, `v3.4.3` and the updated introduction can be displayed on the DSH plugin market front-end.
4. **Native DSH operating environment (`~/.dsh/profiles/web`）**：
   - It has been verified that `/Users/open/.dsh/profiles/web/node_modules/dsh-workplan/package.json` version is resolved to `3.4.3`.

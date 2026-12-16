# dsh-workplan 3.4.2 release record (2026-11-28)

## version and code

| Project | value |
|---|---|
| version | `3.4.2` |
| Submitted by release | `c0581c5d1226c373ada74b5fee7b70eea0ed9ad0`（`main`） |
| Git tag | `v3.4.2` (annotated, tag object `9064868a194cdfae78b214f4e030555882b58c83`, pointing to the same commit) |
| Runtime build fingerprint | `022379d882df46e2`（`cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js \| shasum -a 256 \| cut -c1-16`） |
| releasebranch | `main` |
| Description | Full-process high-quality delivery and ultimate Token-saving version (see [CHANGELOG.md](../CHANGELOG.md) and [release-notes-3.4.2.md](./release-notes-3.4.2.md)] for details) |

## Local pre-publish verification (completed)

- `npm run check` (`tsc -p tsconfig.json --noEmit`): Passed, 0 errors.
- `npm test`: **1615 examples, pass=1612 / fail=0 / canceled=0 / todo=3** (`exit=0`, including the new `tests/workplan-342-quality-token-economy.test.ts`).
- Reproducible verification after submission: `npm run build && test -z "$(git status --porcelain -- lib client.js)"` passed (`exit=0`), and the previously left untracked copies of `lib/* 2.js` / `lib/* 3.js` have been cleaned up.
- The version declarations (`package.json`, `package-lock.json`, `src/host.ts`, `CHANGELOG.md`, trilingual README, `tests/fixtures/tool-surface.json`) are all `3.4.2` (`tests/version-sync.test.ts` passes).

## External channel release status (completed and verified)

1. **Official GitHub repository and Release (`abbaababa/dsh-workplan`)**:
   - branch `main` (`c0581c5`) and tag `v3.4.2` have been pushed.
   - GitHub Actions pipeline: `release` (<https://github.com/abbaababa/dsh-workplan/actions/runs/46137575293>) and `verify` are all successful.
   - GitHub Release page: <https://github.com/abbaababa/dsh-workplan/releases/tag/v3.4.2>
   - Comes with Tarball asset: `dsh-workplan-3.4.2.tgz` (2,225,295 bytes, 187 files, `sha256:598685865d4972d5c7e6ab08ef94d0c5d3145fb958eaa62de67350236710f553`), download link The actual measurement of <https://github.com/abbaababa/dsh-workplan/releases/download/v3.4.2/dsh-workplan-3.4.2.tgz> returns `HTTP 200`.
2. **npm official source (`dsh-workplan@3.4.2`)**:
   - By GitHub Actions `release.yml` (Run `46137575293`) to `npm publish --provenance --access public` release, with SLSA provenance (Sigstore `logIndex=4160619691`).
   - `npm view dsh-workplan@latest version` → `3.4.2`
   - `dist.tarball` → `https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.4.2.tgz`
   - `dist.shasum` → `d91b98df872cde9d45cf05955192108d4657245b`
   - `dist.integrity` → `sha512-tqC6rOEh2XAb2u7rcIiC3CGuNEbMSrA2DuCVLpvF0YOhYRFuWAPx0scmjHhauFm+2WuD5OnX+LGSfTaV1E+x2w==`
3. `dsh-plugin-catalog`) **:
   - PR has been submitted to the official index warehouse `awesome-dsh-plugin/awesome-dsh-plugin` [#19583](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/19583) (only updated `data/plugins/abbaababa__dsh-workplan.yml`’s `tarball:` for `v3.4.2` asset link, status `OPEN/ MERGEABLE`).
   - The currently released `dsh-plugin-catalog@2026.1128.28846` still stays in `3.4.1` (released earlier than `3.4.2`), and will be automatically synchronized to DSH after upstream automatically polls npm `dist-tags.latest=3.4.2` and merges PR #19583 plugin market front end.
4. **Native DSH operating environment (`~/.dsh/profiles/web`）**：
   - It has been verified that `~/.dsh/profiles/web/package.json` and `~/.dsh/profiles/web/pnpm-workspace.yaml` both point to `link:/Users/open/Documents/Stocks/dsh-workplan`，`/Users/open/.dsh/profiles/web/node_modules/dsh-workplan/package.json` and resolve to `3.4.2`. The user can run the latest version of DSH Web manually once (if it was still Show `3.4.1` before, you need to confirm that you have completely exited the old process).

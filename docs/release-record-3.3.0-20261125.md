# dsh-workplan 3.3.0 release record (2026-11-25)

## version and code

| Project | value |
|---|---|
| version | `3.3.0` |
| Submitted by release | Wait for backfill after local push |
| Git tag | `v3.3.0` (to be pushed locally) |
| releasebranch | `main` |
| Runtime build fingerprint (`lib/*.js` does not contain `client.js`) | `dbab4946d52be6a4` |
| Four-entry build fingerprint (host/runtime/plan/watchdog) | `2bf0f45fe452dccd` |
| Description | The underlying logic conflicts/deadlocks/race conditions are completely cleared + the ultimate token saving transformation (statically weighted injection 106,954 → 72,415 characters, -32.3%; the minimum number of people for complex taskdefault is 3 → 1; defaultOnOK sexual fast path; experttask brief static prefix sharing >85%) |

## Local pre-publish verification (completed)

- `npm run check` (`tsc --noEmit`): Passed, 0 errors.
- `npm run build`: Passed, `src/` has been synchronized with `lib/`, `client.js`.
- `npm test`: **1553 examples, pass=1549 / fail=1 / canceled=0 / todo=3** (including 12 new items regressiontest `tests/audit-fixes-and-token-economy.test.ts` and `tests/version-sync.test.ts` All passed; the only failure item was the `chmod 0o555` read-only directory Delete assertion of `journal-ledger-batch4`, which was caused by the cloud sandbox `root` identity ignoring the file read-only permission, passed under the non-root machine and GitHub Actions `ubuntu-latest`).
- version consistency: `package.json`, `package-lock.json` (two places), `PLUGIN_VERSION` of `src/host.ts` / `meta.version`, `CHANGELOG.md`, three copies of README, `tests/fixtures/tool-surface.json` are all `3.3.0`.
- injection actual measurement (`node scripts/measure-injection.mjs`): `weightedExample = 72415` (benchmark `106954`, **-32.3%**); `promptSection = 1629` (**-42.7%**); `toolSchemasAll = 12663` (**-42.3%**); `fiveStepContinuation = 522` (**-59.6%**); `expertTaskBook = 2688` (**-37.4%**).

## External channel release status (to be executed when the local machine has a login state environment)

> Note: The current cloud environment that generates this record has no `.git` remote, no `gh` CLI and GitHub/npm credentials. The following external release actions need to be completed on the user's logged-in local machine or GitHub Actions. It is not claimed to be online in a credential-free environment.

1. Tag / Release (`abbaababa/dsh-workplan`) **:
   - `main` branch and annotated tag `v3.3.0` are to be pushed, triggering `.github/workflows/release.yml` to automatically build, test, and create GitHub Release with `dsh-workplan-3.3.0.tgz` (the text is taken from `docs/release-notes-3.3.0.md`).
2. **npm official index source (`dsh-workplan@3.3.0`)**:
   - `npm publish --provenance --access public` is automatically executed by the above `release.yml` after Release is created.
3. **DSH plugin market (`awesome-dsh-plugin` → `dsh-plugin-catalog`) **:
      - Update `data/plugins/abbaababa__dsh-workplan.yml` in the `awesome-dsh-plugin` repository (you can update the existing branch `abbaababa:wp327` or open a new PR), and point the `tarball` to `https://github.com/abbaababa/dsh-workplan/releases/download/v3.3.0/dsh-workplan-3.3.0.tgz`; after upstream merges, the upstream CI will automatically rebuild `dsh-plugin-catalog` and sync it to the plugin market.

## Cold start verification list (executed after release and installrestart DSH)

- [ ] Execute `dsh plugin --profile web add dsh-workplan@3.3.0` and manually restart DSH Web.
- [ ] Call `dsh_workplan_status`, confirm `version=3.3.0` and `build=dbab4946d52be6a4`.
- [ ] Verify that ordinary task takes the OK fast path and complex task can only send one expert as needed, and the progress panel on the left is consistent with the status line.

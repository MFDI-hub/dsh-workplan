# dsh-workplan 2.0.2 release record (can be reviewed)

- Release time: 2026-11-05 13:45–14:10 (Asia/Shanghai)
- version: **2.0.2** (`package.json` / `package-lock.json` two places / `src/host.ts#meta.version` / CHANGELOG / README two install commands, asserted to be consistent by `tests/version-sync.test.ts`)
- theme: Correct the scope of application of "First and second phase disabled dsh-workplan plugin" - only applicable to 2026-11-05 This optimization of session is not a permanent product rule for all subsequent sessions

## 1. Why send 2.0.2

The user clarified after 2.0.1 posted: The original requirement 4 "the first and second phase are disabled dsh-workplan plugin" is a constraint on the optimization process within this session, and does not require plugin to be disabled for all future session. Since 1.13.0, this article has been written as a product-level rule (subagent prompt, `dsh_workplan_verify` description, runtime error, README, collaboration documentation), which is a misunderstanding of the scope of requirements; 2.0.2 has completely corrected the wording and explanation, and the three phase contracts and self-learning mechanism remain unchanged.

## 2. Submit and tag

| item | value |
|---|---|
| Submitted by release | `17707511cafe2a9772eb630d3d8ccce1c7a22ccd` |
| commit title | `Release 2.0.2: Correct the applicable scope of "the first and second phase disable plugin" (only 2026-11-05 this session, non-permanent rule)` |
| tag | `v2.0.2` (annotated, tag object `ae402a8441267983195257f35ecc30644a45d281`) |
| tag → submit | `git rev-list -n 1 v2.0.2` = `17707511cafe2a9772eb630d3d8ccce1c7a22ccd` (consistent) |
| far end | `main` has pushed `ccd362a..1770751`; `git ls-remote --tags origin v2.0.2` returns `refs/tags/v2.0.2` |

## 3. Clean clone gate (tag build)

In `/tmp/dsh-workplan-release-2.0.2`（`git clone --depth 1 --branch v2.0.2`) execute:

| command | result |
|---|---|
| `npm ci` | Exit 0 |
| `npm run check` | Exit 0 (`tsc -p tsconfig.json --noEmit`) |
| `npm test` | **tests 546 / pass 546 / fail 0**, exit 0 |
| `npm pack` | `dsh-workplan-2.0.2.tgz`，**1,088,610 B**，sha256 `5e9dcc26a0e1ed204073ac0a1bf9ebc71b43403a1cd50a9ef68925999020f7f2` |

Package list 100 files; including `lib/lessons.js`, `docs/release-notes-2.0.2.md`, `version` is 2.0.2.

## 4. GitHub Release

- URL：https://github.com/abbaababa/dsh-workplan/releases/tag/v2.0.2
- Assets: `dsh-workplan-2.0.2.tgz`, state `uploaded`, 1,088,610 B
- Asset digest (returned by GitHub API): `sha256:5e9dcc26a0e1ed204073ac0a1bf9ebc71b43403a1cd50a9ef68925999020f7f2` (consistent with local `shasum -a 256`)

## 5. npm release

- 2026-11-05 14:02 Execute `npm publish` on a clean clone, output `+ dsh-workplan@2.0.2`; registry prompts to enter the processing queue.
- Review caliber: `npm view dsh-workplan dist-tags version` and `GET https://registry.npmjs.org/dsh-workplan/2.0.2` double evidence (2.0.1’s experience: it takes several minutes to process, during which repeated delivery will result in E409).
- release results: **2026-11-05 14:08 registry visible**——`npm view dsh-workplan dist-tags version` returns `{ latest: '2.0.2' }`, `GET https://registry.npmjs.org/dsh-workplan/2.0.2` returns 200.
- install smokes (npm public package): `/tmp/dsh-wp-install-2.0.2` executes `npm i dsh-workplan@2.0.2` and then checks - version 2.0.2, `lib/lessons.js` exists, `lib/three-phase.js` It does not include "phase one and two: dsh-workplan plugin disabled", `PHASE_GATE` and "return PHASE_GATE when planning / execution evidence is missing". 11 tool are reserved and registered.

## 6. index source (awesome-dsh-plugin)

| item | value |
|---|---|
| PR | https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/12201 |
| Entry submission | `377bb700b49b7eb447270132540ea02f77bc1555` |
| branch | `abbaababa:bump-dsh-workplan-2.0.1` (updated to 2.0.2 in PR) |
| change | The `tarball` of `data/plugins/abbaababa__dsh-workplan.yml` points to the `v2.0.2` Release asset |
| Verification | Entry YAML parsed via `js-yaml`; `tarball` hosted for GitHub Release URL; `package.json` declares `dsh.bundle` |

## 7. What has been changed this time (can be reviewed)

| File | change |
|---|---|
| `src/three-phase.ts` | promptDelete "phase one and two: dsh-workplan plugin disabled", changed to "phase one and two write all evidence; calling verify will return due to the lack of the first two phaseevidence PHASE_GATE (evidencegate, not disabling plugin)"; Header annotation synchronization |
| `src/host.ts` | The description of `dsh_workplan_verify` is changed from "phase 1 and 2 disable this plugin" to "return PHASE_GATE and unfilled items when planning/execution evidence is missing" |
| `src/runtime.ts` | `PHASE_GATE` The error text was changed from "plugin is disabled in phase one and two" to "phase three verifications are missing the first two phaseevidence" |
| `README.md` / `README.md` | Added 2.0.2 Correction note: This constraint is only applicable to this session; main agent and any phase can be used plan/dispatch/query/change tool |
| `docs/collaboration.md`、`docs/cc/AVA-VULNERABILITY-ANALYSIS.md` | The form and wording were changed from "Prohibited" to "evidencegate", and the correction note 2.0.2 was added |
| `tests/three-phase.test.ts` | Assert that prompt no longer contains "plugin disabled"; while continuing to assert phase, gate and `PHASE_GATE` |
| `CHANGELOG.md`、`docs/release-notes-2.0.2.md` | Added 2.0.2 entry and release description; added 2.0.1 entry with errata |

## 8. What remains unchanged

- Three phase "Planning → Execution → Verification" is still a product function; completing the judgment still requires complete `phases`.
- `dsh_workplan_verify` still only accepts evidence with all three phase; missing planning/execution still returns `PHASE_GATE`.
- The three review and permanent lesson memory mechanisms of phase are completely unchanged; the number of tool surface is still 11.

## 9. Review Appendix

```bash
# versionwith tag
cd plugins/dsh-workplan && git rev-parse HEAD && git rev-list -n 1 v2.0.2
# Clean clone gate
git clone --depth 1 --branch v2.0.2 git@github.com:abbaababa/dsh-workplan.git /tmp/dsh-workplan-release-2.0.2
cd /tmp/dsh-workplan-release-2.0.2 && npm ci && npm run check && npm test && npm pack
# releasecheck
npm view dsh-workplan dist-tags version
gh api repos/abbaababa/dsh-workplan/releases/tags/v2.0.2 --jq '.assets[] | {name, size, state, digest}'
gh pr view 12201 --repo awesome-dsh-plugin/awesome-dsh-plugin
```

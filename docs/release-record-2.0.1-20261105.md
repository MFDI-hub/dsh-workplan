# dsh-workplan 2.0.1 release record (can be reviewed)

- Release time: 2026-11-05 13:11 onwards (Asia/Shanghai, this document will be added after release)
- version: **2.0.1** (package.json / package-lock.json two copies / `src/host.ts` of `meta.version` / CHANGELOG / two copies of README install command, 7 declaration points in total; `tests/version-sync.test.ts` All asserts consistency)
- theme: **Self-learning and self-iteration**——The third phase forced review, permanent lesson memory, automatic injection next time to prevent recurrence

## 1. Implementation comparison of eight user requirements

| # | request | landing position | evidence |
|---|---|---|---|
| 1 | Self-learning and self-iteration capabilities | injection and placement of `src/lessons.ts` (line 445), `dsh_workplan_lessons` tool, `src/runtime.ts` | `tests/self-learning.test.ts` 10 use cases |
| 2 | After each work is completed, the problems/detours/solutions must be reviewed and remembered forever. | phase three `verification.retrospective` is required; `recordLesson` is written as `~/.dsh/workplan/lessons.jsonl`；`renderLessonsBrief` in the next dispatch injection | `validateRetrospective` will be rejected if it is too thin; `rankLessons` is sorted by department/keywords/number of repetitions |
| 3 | Three phase:plan → execute → verify | `src/three-phase.ts` (1.13.0 introduced, 2.0.1 extended review) | `dsh_workplan_verify` only accepts evidence with three complete phase |
| 4 | First and second phase disabled dsh-workplan plugin | The descriptions of plugindocumentation and tool are clearly specified; phase one/two only output text plan and execution records, plugin verification tool is only available in phase three | `PROMPT_SECTION` and `dsh_workplan_verify` descriptions of `src/host.ts` |
| 5 | The third phase uses plugin to verify whether it meets the requirements of All | `dsh_workplan_verify` verifies `acceptance` item by item. This time release uses this contract for self-test (see Section 5) | All 546 test passed |
| 6 | Do not deviate from user requirements | Requirements are mapped to codes and test one by one without deletion. | CHANGELOG"User requirements are compared one by one" |
| 7 | version updated to 2.0.1 | 7 version declaration points All 2.0.1 | `tests/version-sync.test.ts` |
| 8 | The source code is released simultaneously with version to GitHub and index sources | GitHub Release `v2.0.1` + npm `dsh-workplan@2.0.1` + awesome-dsh-plugin PR #12201 | See Sections 3, 4, 6 |

## 2. Submit and tag

| item | value |
|---|---|
| Submitted by release | `88098ef2f2015ae404133c5362deee6513177f34` |
| commit title | `Release 2.0.1: Self-learning and self-iteration (phase three copies are written into permanent memory, and dispatch will automatically prevent recurrence next time)` |
| tag | `v2.0.1` (annotated, tag object `e3b8968a2f26e0145ebcb50d07a305c2b1201385`) |
| tag → submit | `git rev-list -n 1 v2.0.1` = `88098ef2f2015ae404133c5362deee6513177f34` (consistent) |
| far end | `main` has pushed `55b1f36..88098ef`; `git ls-remote --tags origin v2.0.1` returns `refs/tags/v2.0.1` |

Review command:

```bash
cd plugins/dsh-workplan
git rev-parse HEAD
git rev-list -n 1 v2.0.1
git ls-remote --tags origin v2.0.1
```

## 3. Clean clone gate (tag build, not native dirty tree)

In `/tmp/dsh-workplan-release-2.0.1`（`git clone --depth 1 --branch v2.0.1`) execute:

| command | result |
|---|---|
| `npm ci` | Exit 0 |
| `npm run check` | Exit 0 (`tsc -p tsconfig.json --noEmit`) |
| `npm test` | **tests 546 / pass 546 / fail 0**, exit 0 (baseline 536 + new self-learning 10) |
| `npm pack` | `dsh-workplan-2.0.1.tgz`，**1,082,830 B**，sha256 `89cb21cde1ee18452e4c75803c3a9300d2ee04889ba6f4de3505fb5251d58b99` |

Package manifest 98 files; includes `lib/lessons.js`, `src/lessons.ts`, `docs/release-notes-2.0.1.md`; `*.orig` / `*.rej` / `*.tgz` count is 0.

## 4. GitHub Release

- URL：https://github.com/abbaababa/dsh-workplan/releases/tag/v2.0.1
- Assets: `dsh-workplan-2.0.1.tgz`, state `uploaded`, **1,082,830 B**
- Asset digest (returned by GitHub API): `sha256:89cb21cde1ee18452e4c75803c3a9300d2ee04889ba6f4de3505fb5251d58b99` (consistent with local `shasum -a 256`)

Review command:

```bash
gh api repos/abbaababa/dsh-workplan/releases/tags/v2.0.1 \
  --jq '.assets[] | {name, size, state, digest}'
```

## 5. npm release (including accurate records of delays and short-lived staged states)

| time | action | result |
|---|---|---|
| 13:23 | Execute `npm publish` on a clean clone | Output `+ dsh-workplan@2.0.1` and "being processed", but `npm view dsh-workplan version` is still 1.12.3 |
| 13:24 | Immediately retry `npm publish --loglevel=http` | `E409`: `Cannot publish over previously staged version "2.0.1"` (version has entered the registry processing queue and cannot be re-delivered) |
| 13:29 | Query again | `npm view dsh-workplan dist-tags version` = `{ latest: '2.0.1' }` |

Conclusion: The release request of npm 12 first enters the registry processing queue, and the `npm view` is delayed for several minutes; this is not a failure, and there is no need to repeat release; the same version will be delivered twice and E409 will be obtained.

install smokes after publishing (`/tmp/dsh-wp-install-2.0.1`）：

```bash
npm i dsh-workplan@2.0.1
node -e "const p=require('dsh-workplan/package.json');console.log(p.version)"
```

Result: `2.0.1`; `node_modules/dsh-workplan/lib/lessons.js` exists; `lib/host.js` contains `dsh_workplan_lessons`; `src/lessons.ts` exists.

## 6. index source (awesome-dsh-plugin)

| item | value |
|---|---|
| repository | `awesome-dsh-plugin/awesome-dsh-plugin` |
| fork | `abbaababa/awesome-dsh-plugin` (merge-upstreamed to upstream main) |
| branch | `bump-dsh-workplan-2.0.1` |
| Entry submission | `aff9578b0ef442d324ade2a7000037f1d2083701` |
| PR | https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/12201 |
| change | Only `data/plugins/abbaababa__dsh-workplan.yml`: `tarball` points to `v2.0.1` Release asset, describing the self-learning closed loop, three phase and 11 tool |
| Verification | Entry YAML parsed via `js-yaml`; `tarball` hosted for GitHub Release URL; `package.json` declares `dsh.bundle` |

The index entry is "one plugin, one file", and the generated README is not modified, which is consistent with repositoryContributing guide.

## 7. Two types of problems encountered during this release and their root causes (self-review)

1. **Added test's first 2 failures**: The total number of planning evidence in `self-learning.test.ts` is less than 40 words, and the "plan is too thin" error is triggered first, causing the failure of phase to be inconsistent with expectations. The root cause is that fixture only satisfies the structure and does not satisfy the lower limit of length. Correction: Extend `problemAnalysis` and `approach` above the threshold, and rerun 546 to pass them all.
2. **npm version visibility delay**: Within 6 minutes after the first release, `npm view` still showed the old version, so release was mistakenly thought to have failed and the second delivery got E409. The root cause is the registry's asynchronous processing queue and the local query cache. Fix: query `dist-tags` with `GET /dsh-workplan/2.0.1` (200) to confirm it is live; do not deliver it again.

Two experiences have been written into this review, corresponding to "run a clean clone of gate before publishing" and "confirm npm after publishing with dist-tags + version JSON double evidence, no repeated delivery."

## 8. Known boundaries

- This file was added and submitted to repository after the release of npm 2.0.1; the 2.0.1 tarball on npm is a solidified product built at 13:23 and does not include this file. repository and GitHub Release are authoritative sources, and functional code and test are not affected.
- The evidence contract changed to "result block must contain three phase (including replay)" in 2.0.1; old result playback needs to explicitly pass `requirePhases: false`, which has been explained in CHANGELOG "Compatibility Boundary".

## 9. Errata (2.0.2, 2026-11-05)

- This record treats user request 4 "Disable dsh-workplan plugin for the first and second phase" as a product-level permanent rule; the user later clarified: This article only applies to the optimization of session on 2026-11-05, and is not a requirement for all subsequent sessions.
- 2.0.2 has corrected prompt, `dsh_workplan_verify` description, runtime error, README and related wording in collaboration documents; the three phase working methods remain unchanged from evidencegate. See `docs/release-record-2.0.2-20261105.md` for the complete evidence of 2.0.2.

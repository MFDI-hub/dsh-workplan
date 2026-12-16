# release record 3.1.2 — 2026-11-19

## releasething

- **Git tag**: `v3.1.2` → commit `474adac` (main, "Release 3.1.2: "plugin will no longer run after user approval" to cure the root cause of deadlock")
- **GitHub Release**: https://github.com/abbaababa/dsh-workplan/releases/tag/v3.1.2
  - Asset `dsh-workplan-3.1.2.tgz`; Asset URL `curl -sIL` Actual measurement HTTP 200 (Background review job completed)
  - Local clean build (clone tag → `npm ci` → `npm run build` → `npm pack`) sha256:
    `9f6df2681afffb0caf0528ce319c26c98dd876df0fcefb96309f25c33d2a9092`
  - CI artifact differs from local artifact sha1 (`14ba2c82...` vs `887b9662...`, gzip header difference);
    Downloaded npm package unpacking verification: lib/host.js contains `3.1.2`, lib/runtime.js contains `lastHumanText` ×9,
    `userConfirmed = true` ×2 - **3.1.2 on npm does contain this fix**.
- **npm**: https://www.npmjs.com/package/dsh-workplan/v/3.1.2
  - `dist.shasum = 14ba2c8285e16e8fa1f0fa4efd58f53cae1295fd`（sha1）
  - `dist.tarball = https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.1.2.tgz`
  - `npm view dsh-workplan@latest version` → `3.1.2` ✅
  - Release time `2026-11-19T15:20:26.212Z` (release CI automatic release, no manual npm publish)

## CI evidence (red cross prohibited → All success)

| run | workflow | trigger | run id | Conclusion |
|---|---|---|---|---|
| release (tag v3.1.2) | release.yml | tag push | 44552444490 | success (2m22s, 15:13:58Z; Release automatically created + npm publish) |
| release (main) | release.yml | main push | 44552431554 | success（1m49s，15:13:53Z） |

## This version change (3.1.1 → 3.1.2): "plugin will no longer run after user approval" to cure the root cause of deadlock

**Accident (2026-11-19 night, actual measurement of this session session-74fc8103)**: The user replied "Approve" to task, but plugin had no response.
task decomposition repeats restart and never lands (notices.jsonl only has 2 records; none of the four background decompositions survived). Formersession
session-378ab7a6 had the same miscarriage as task (by user Cancel at 21:11).

**Root cause (source code level)**: The two calibers of message classification are contradictory - `onInboxInserted` is judged by a single message (can recognize "approval"),
`onPreStep` confirms that routing (runtime.ts:11280) and replacement logic (11351-11368) use full splicing text
`taskTextFromMessages` (runtime.ts:670-677) determines that the single confirmation is overwhelmed by the original task text. Deadlock Chain: Confirmed
The message takes the real task path → is killed and decomposed in the background → the approval gate (approval-gate.ts:39-68) cannot wait for confirmation → loops.

**Fix three-piece set (src/runtime.ts, comments marker [3.1.2])**:
1. When the inbox is recognized and confirmed, `planning.userConfirmed = true` will be stamped and replied to the user on the spot (runtime.ts:10264-10284);
2. Confirm that the routing trigger condition uses the latest single human message `lastHumanText`;
3. A single exemption has been added to replace the logic (greetings/empty continuation/status questions/confirming no-kill en route planning).

## Pre-publish check (RELEASING.md §4)

- `npm run check` ✅ 0 errors
- `npm test` ✅ **1358 all passed 0 failed** (added 3.1.2 deadlock recurrence test 5 examples; version assertion is everywhere with the final version upgrade:
  README×3 badge/install command, tests/workplan-250-head-delegation.test.ts,
  tests/workplan-v3-contract.test.ts、tests/fixtures/tool-surface.json）
- `lib/host.js` contains `version: '3.1.2'` ✅
- W5 cross-version probe `RESULT: PASS` (all six assertions passed; v1.8.19 baseline lib + fixture root.jsonl)

## §6.1 running fingerprint = disk fingerprint

- Disk fingerprint: `cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16`
  → `7384cb5353f49ffb`
- Running fingerprint: **Unable to self-report in this session** (root agent tool table has no dsh_workplan_status; lessons.jsonl
  The archived `build e8cfc1f46865652b` is recorded for an earlier round).
- Status description: The user's last manual restart (m00172) is earlier than the final version of version, and the host.js loaded in the running state is meta 3.1.1 bytes;
  **Fixed code runtime.js has zero changes since restart and is already running** (fixed build earlier than restart). Only version number Show 3.1.1,
  The user needs to manually restart again to synchronize the running meta to 3.1.2 (the agent is prohibited from restart by itself according to the rules, and the user has been informed).
- Circumstantial evidence of symbolic links: `~/.dsh/profiles/{web,headless}/node_modules/dsh-workplan` all point to
     `/Users/open/Documents/Stocks/plugins/dsh-workplan`; the on-disk meta has been replaced with `3.1.2`.

## index source (catalog)

- Official repository entry PR: https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/17024
  (branch `dsh-workplan-3.1.2`, entry tarball v3.0.3 → v3.1.2, all at once including 3.1.1 intermediate changes;
  Based on branch upstream/main, commit `fe7f1b2`)
- The workplan entry in the jsDelivr catalog before upstream was merged was still the old version, which is expected (CI will be automatically rebuilt after the merge).

## Retest command (use it directly for troubleshooting next time)

```bash
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
git log --oneline -1 && git tag -l v3.1.2
npm view dsh-workplan@3.1.2 version dist.shasum --cache /tmp/npm-cache-fresh
cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16
curl -sIL -o /dev/null -w '%{http_code}' \
  https://github.com/abbaababa/dsh-workplan/releases/download/v3.1.2/dsh-workplan-3.1.2.tgz
gh pr view 17024 --repo awesome-dsh-plugin/awesome-dsh-plugin --json state -q .state
```

# release record 3.1.0 — 2026-11-19

## releasething

- **Git tag**: `v3.1.0` → commit `64185912af6376eb107fa59f60caa8874e745afd`（main）
- **GitHub Release**: https://github.com/abbaababa/dsh-workplan/releases/tag/v3.1.0
  - Asset `dsh-workplan-3.1.0.tgz`, official size `1798585` bytes
  - GitHub API attested digest：`sha256:0ce1decfb92ea7a6bca70b315fb9a0bd677a5dc8f91e2f63f29133e8f60d5024`
  - Download verification: `curl -sIL` asset URL returns HTTP 200 (2026-11-19 19:4x CST encounters an instantaneous 000 when detected for the first time, and will pass if retested)
- **npm**: https://www.npmjs.com/package/dsh-workplan/v/3.1.0
  - `dist.shasum = 6eb00d01092799c46e41ddd648ae6b8ec905790f`（sha1）
  - `dist.tarball = https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.1.0.tgz`
  - `npm view dsh-workplan@latest version` → `3.1.0` (latest pointed to)
  - Note: The npm package and the GitHub asset content composition are different (npm contains the full amount of src/docs/scripts, and the GitHub asset is the runtime
    dist combination), it is expected that the two shas are different; their respective integrity and content have been verified separately.

## CI evidence (red cross prohibited → All success)

| run | workflow | trigger | run id | Conclusion |
|---|---|---|---|---|
| verify (main) | verify.yml | push | 44517013534 | success |
| release (main) | release.yml | push | 44517013553 | success |
| release (tag) | release.yml | tag v3.1.0 | 44517031851 | success（2m20s） |

`gh run watch --exit-status` passes; Release assets are uploaded by CI (digest see above).

## This version change (3.0.9 → 3.1.0)

1. Expert upper limit 12→25 Full set of synchronization: `src/caps.ts` single true source (`MAX_COMPLEX_DELEGATE_MEMBERS=25`,
   `MIN_COMPLEX_DELEGATE_MEMBERS=8`, `MAX_SOURCES_ITEMS=30`); `src/llm-rules.ts` delete local constants;
   `src/v3-contract.ts` re-export; `src/plan.ts` 5 places archive sanitization slice synchronization; 5 places prompt
   (llm-rules.ts:182, host.ts:875, host.ts:954, plan.ts:6862, runtime.ts:9163) Templating.
2. Hide hidden damage to the root cause: dispatch according to the declaration before clamping (`taskReasoningEffortDeclared`) to determine the complex file.
   Fix "non-qwen statement medium is clamped to low → complexTask=false → memberCap=6 and silently truncates the 8-person list".
3. Rejection exceeding the upper limit replaces silent truncation: Added `DELEGATE_HEADCOUNT_MAX` (reject first, error copy contains the current number of people/upper limit/
   "Split two rounds" guideline), parallel to the existing `HEADCOUNT_MIN`; the person in charge informed the block that "the platform will reject it if it exceeds the upper limit".
4. Redispatch skipped members: dispatch loop `prior.status==='done'` → keep results + `skippedDone` count +
   hint express.
5. Queuing visibility: `startActivationQueued` adds `onWait` callback; during queuing, the user receives a "[Queuing]" notification
   `DSH_WORKPLAN_ACTIVATION_QUEUE_MAX_WAIT_MS`);
   Member entry added `queuedMs`.
6. Upper limit environment variable (default unchanged): `DSH_WORKPLAN_MAX_COMPLEX_DELEGATE_MEMBERS=25`,
   `DSH_WORKPLAN_MAX_SOURCES_ITEMS=30`、`DSH_WORKPLAN_ACTIVATION_QUEUE_MAX_WAIT_MS=600000`、
   `DSH_WORKPLAN_PLANNER_CONCURRENCY=5` (new `envPositiveInt` of `src/caps.ts`).
7. Actionable guidelines for downgrading messages: `buildDegradedMessage` added 4 items (split two rounds / adjust env when the number of people exceeds the limit / adjust queuing timeout
   Concurrency / retry up to 3 times).
8. test health cure: `tests/setup-event-loop-anchor.ts` Add `DSH_WORKPLAN_JOURNAL_DIR` per process
   mkdtemp isolates and plugs the hole of "test residual pollution in the next run".
9. **W5 cross-version compatible regression fix** (v3.0.0 T7 introduced, v3.0.0–v3.0.9 latent): Cancel/replaces envelope recovery
      Text marker block double-write (`buildCancelMessage`/`buildSupersededMessage`); the old version (1.8.19) read side
   Press cancelled to restore the security downgrade contract. `scripts/w5-cross-version-check.mjs` All six assertions PASS
   (The control experiments of v3.0.3/v3.0.9 are the same as FAIL, which proves that they were not introduced this time).

test: npm test 1343 passed / 0 failed (local, node v26.9.0); CI 22/26 double version all green.

## index source (§5)

- Entry PR: https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/16952
  (fork branch `abbaababa:dsh-workplan-3.1.0`, single line tarball v3.0.3 → v3.1.0)
- **To be re-inspected after merger**:
  1. `npm view dsh-plugin-catalog@latest version` is released later than the merge time;
  2. `curl -s https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json
  3. DSH `plugin_market list_plugins(query="dsh-workplan")` is visible and can be installed.

## §6.1 running fingerprint = disk fingerprint (to be re-logged after the user restarts)

- Disk copy fingerprint (locally built product when released, algorithm is the same as src/host.ts:43-60):
  `cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16`
  → **`4ff1d5c829704d8e`**
- Running self-report fingerprint (requires user to manually restart DSH and then call `dsh_workplan_status`): **To be added**.
- Judgment rules: same = passed; different = acceptance failed (the process runs old bytes); `build unknown` = cannot be confirmed.

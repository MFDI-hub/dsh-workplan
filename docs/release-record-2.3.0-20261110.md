# release record — dsh-workplan 2.3.0 (2026-11-10)

## This content: expert execution time mechanism optimization (four requirements from user 2026-11-10)
- Requirement 1 First half: After the expert start notice (timeNotice) is filed, plugin immediately pushes the [expert estimated report] to the main session, clarifying "Please inform the user of this expected execution time" (src/runtime.ts recordTimeNotice→appendUserMessage); main agent obligation to write 7a Terms (src/host.ts).
- Requirement 1 Second half: After the timeout, main agent uses extendMs to relax successfully, and plugin automatically delivers [delay notification] to the executing expert = latest execution time + approximately remaining amount + "must execute efficiently while ensuring work quality" (notifyExpertOfExtension, receipt childNotified, delivery timeJournal).
- Requirement 2: The second timeout of the same subtask (TAKEOVER_AFTER_TIMEOUTS=2) sets takeoverRequired and generates the takeover package takeoverBrief (landedRefs/completedArtifacts read-only protection, remainingOutputs only contains the unfinished part); mergePreservedArtifacts It only increases but does not decrease. The code is hard-coded to "disable discarding, prohibit Delete or overwriting, and prohibit whole-step re-running"; plan.ts resetBlockedStatuses skips redistribution of this row.
- Backward compatibility: All adopts StatusEntry unknown field direct writing channel + playback whitelist transparent transmission (timeoutCount/takeoverRequired/takeoverBrief), without changing the existing judgment semantics.

## Verify evidence
- Static check: npm run check (tsc --noEmit) exit 0; npm run build exit 0.
- The product is reproducible: after reconstruction, 16 lib/*.js + client.js sha256 are OK one by one (H1 freshness gate passed).
- Full regression: node scripts/run-tests.mjs pass=716 fail=0 canceled=0 exit=0 (reports/t3-full-suite-summary-2.3.0.txt).
- Scenario verification: tests/qa-time-mechanism-scenarios-t3.test.ts Scenario A/B/C/D 5/5 pass; Scenario C asserts that the product sha256 is consistent and the protection list only increases.
- version conformance: version-sync test 2/2 pass; 6 claim bits (package.json/lock×2/src/host.ts/lib/host.js/tool-surface fixture) = 2.3.0; trilingual README badge synchronized with install line 2.3.0.

## release link (RELEASING.md §0–§7)
- commit 8e5b91c"Release 2.3.0"→ has been pushed to origin/main; tag v2.3.0 (aa8b1ef, pointing to 8e5b91c).
- GitHub Release: https://github.com/abbaababa/dsh-workplan/releases/tag/v2.3.0; artifact dsh-workplan-2.3.0.tgz sha256=0347f615b7b5bb863493afa9ff515a275941d87b85db6468bc5c2992287c4f36 (output of clean checkout by tag npm ci+build+pack), product download HTTP 200.
- npm index source: npm publish successfully (+ dsh-workplan@2.3.0); npm view dsh-workplan@2.3.0 version=2.3.0, tarball=https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-2.3.0.tgz。
- upstream entry source (awesome-dsh-plugin): PR #13893 has been updated to v2.3.0 (fork branch bump229 commit b8d1cc5, tarball refers to this Release), title/description synchronization; upstreamrepository merged permission is not in this account (MergePullRequest rejected, belongs to RELEASING.md §5 expresses the boundary - after merging, upstream CI automatically sends dsh-plugin-catalog).

## Effective in running state
The DSH running on this machine still loads old bytes; the user needs to manually restart before the v2.3.0 mechanism takes effect in the running state (use dsh_workplan_status to check the version fingerprint after restarting).

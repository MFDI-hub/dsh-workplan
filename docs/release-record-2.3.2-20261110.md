# release record — dsh-workplan 2.3.2 (2026-11-10)

## This content (the three defect governance, none of which is online separately 2.3.1)
- **D1 The entire link of user attachments is visible** (commit 8b48796): The image/file/document block of the user message is discarded in its entirety at messageText, and the planner/subagent cannot see the attachment → expert is forced to request a round trip. Now rendered as an annotation line containing attachment-id, taskText→anchor→dispatch prompt→playback context same origin coverage; attached to prevent accidental injury zero regression assertion.
- **D2 planner JSON three-layer security** (commit b49a395, T1 diagnostics/T2 implementation/T3 two rounds of independent review):
  - P0 `repairJsonStructure` expansion: string external complement missing commas, full-width punctuation normalization, stack empty redundant closing brackets discarded - six types of high-frequency damage (missing commas/full-width commas/full-width quotes/excess closing, etc.) are repaired locally, no longer entering 3×29s full blind throw;
  - P1 `parseFailureHint`: When it cannot be repaired locally, an error is thrown and carries "error location + breakpoint±60 original text + only the syntax prohibition value is modified", and is fed back to the next request through lastErrors;
  - P2 buildPlannerPrompt adds half-width punctuation/member comma/brackets paired self-test hard constraints.
  - **Production evidence**: After this restart, the first round of automatic decomposition is INVALID_JSON (Bad escaped character at 2812) in the first attempt, the P1 feedback format appears, and plan is obtained in the second rethrow with feedback (the old behavior was 3 full hangs and downgrades).
- **QA-1 value tampering red line** (with b49a395): The existing `stripTrailingCommas` regular does not sense string boundaries and will eat `", }"` within the value - change the string boundary sensing, probe TAMPER-3 turns green and adds regression lock.

## Verify evidence (command level)
- Static check: tsc --noEmit zero errors; npm run build exit 0.
- Full regression: **724 pass / 0 fail / 0 canceled / exit 0** (baseline 718+5+1: [2.3.2] D2 five + QA-1 lock; main agent and T3 expert dual channels are measured once each: 723 (before QA-1) and 724 (after QA-1)).
- Product homology: clean checkout clone self-tag construction and packaging; T3 double construction hash is consistent byte by byte (lib/plan.js 480f0bc9...).
- version consistency: version-sync gate passes (package.json/lock×2/src/host.ts/lib/fixtures/README×3=2.3.2).

## release link (RELEASING.md §0–§7)
- commit `bd95cbd`"Release 2.3.2"→ origin/main; tag `v2.3.2` (annotation tag, dereference=bd95cbd).
- GitHub Release: https://github.com/abbaababa/dsh-workplan/releases/tag/v2.3.2; Product dsh-workplan-2.3.2.tgz **sha256=dfbf533b3da364e658d384c31aaf2aab8318f3a74f3c8c2ff24caf6bd7b10e21** (tag cleanly detected npm ci+build+pack), download and verify HTTP 200.
- npm index Source: `+ dsh-workplan@2.3.2` Published successfully; npm view 2.3.2=2.3.2, dist-tags.latest=2.3.2 (the two actual measurements are consistent after propagation).
- upstream entry source (awesome-dsh-plugin): PR #13893 branch bump229 updated to tarball refers to v2.3.2 (git direct push; note: yesterday's API PUT submission was overwritten by branch reset, this time through ls-remote authoritative header 81f3639b Re-push after verification, the push result can be found in session record). The merge right is at upstream (RELEASING §5 boundary). After the merge, CI automatically sends dsh-plugin-catalog.

## Effective in running state
This machine requires the user to manually load restart DSH and then 2.3.2 bytes (the process before release is started at 21:0x and contains D1+D2 code). Verification method: dsh_workplan_status should echo v2.3.2｜new build fingerprint.

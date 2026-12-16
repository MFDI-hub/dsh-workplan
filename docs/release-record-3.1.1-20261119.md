# release record 3.1.1 — 2026-11-19

## releasething

- **Git tag**: `v3.1.1` → commit `e64ad252ed0c3b678a68c5f2e81e0f2f72596f64`（main）
- **GitHub Release**: https://github.com/abbaababa/dsh-workplan/releases/tag/v3.1.1
  - Asset `dsh-workplan-3.1.1.tgz`, official size `1809128` bytes
  - GitHub API attested digest：`sha256:a1747f22a2f2edb0266c6877d0354d3173ef0166dfc3a2d42e2d914d9e88c374`
  - Download verification: `curl -sIL` asset URL returns HTTP 200 (release script verify phase actual measurement)
- **npm**: https://www.npmjs.com/package/dsh-workplan/v/3.1.1
  - `dist.shasum = bdb4fbb23e391ae59c0a1ff8fcad9dd5906fa4b6`（sha1）
  - `dist.tarball = https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.1.1.tgz`
  - `npm view dsh-workplan@latest version` → `3.1.1` (latest has been pointed; registryrelease will be visible after about 6 minutes of propagation, during which the script verify encountered false negatives, and curl directly connected registry API to check as true positives)

## CI evidence (red cross prohibited → All success)

| run | workflow | trigger | run id | Conclusion |
|---|---|---|---|---|
| release (tag v3.1.1) | release.yml | tag | 44540845111 | success (Build 22/26, Test 22/26, Release all green, Release 29s; npm publish with --provenance, sigstore logIndex 3998540062) |

`gh run watch --exit-status` passes.

## This version change (3.1.0 → 3.1.1): cross-session registration defect solves the problem

**Accident (2026-11-19 night, plan wp-b26c6d56 T2/T3, EVIDENCE_INCOMPLETE chain return)**:
department lead registered and started evidence (T2 problemAnalysis 8 items/1242 words,
Including 21:02 measured Tencent snapshot 0.454), the platform has opened a new ** new execution sub-session** to take over - the connection prompt only reports "registered",
Registration **The verbatim original text has never entered the submitter context** (session log verified that the original text appeared 0 times); the executor rewrote it shorter with task brief
Abstract (6 items/471 words) → Settlement gate construction started - Settlement consistency comparison (checkStartEvidenceCarryover) judged "thinning" →
EVIDENCE_INCOMPLETE returned; retry only returned numbers but not the original text, and the supplementary report degenerated into a word count game (retrysession original text readme
"I don't have the exact startPhases text", 10 items/1298 words ≥ 8 items/1242 words).

1. **Settlement automatic merge (five-step.ts `mergeStartEvidenceIntoSettlement`)**: Before settlement consistency comparison,
   Row-level registration startPhases and handover phases are combined into the account (the handover entries come first, and the registration entries are filled in in the original order.
   After trimming, duplicates are removed word by word, and each list is capped (MAX_PHASE_LIST_ITEMS=20) - the registered content is task durable fact,
   It will not be reduced due to the submitter's failure to repeat it; the semantics of "tolerance for new additions" remain unchanged, and "prohibition of thinning" is guaranteed by the platform side; the comparison remains
   Safety net (it will only be returned if the registration entry cannot be accommodated by the capped truncation). Empty registration/null input parameter fail-safe returns as is.
2. **Register original text three-way backnote**: ① phase-1 continuation prompt (plan.ts `buildPhaseZeroContinuationHint` new
   The fourth parameter, runtime.ts:2600 call point passes `effortRow.startPhases`); ② EVIDENCE_INCOMPLETE feeds back
   Message (runtime.ts lastFailure adds `registeredStartPhases` field, recheck by id from ledger in catch——
   The settleRow declaration is invisible in the try block and catch; buildChildPrompt renders the "copy verbatim" registration original text block);
   ③ The person in charge’s self-matching file continuation prompt (runtime.ts:9360 is upgraded from truncated 200/300-word summary to renderStartPhaseEvidence
   full text). Added five-step.ts `renderStartPhaseEvidence` (800-word presentation-level truncation per slice).
3. **prompt expresses the closing Copy discipline**: fiveStepPromptLines adds the entry "[3.1.1] closing Copy discipline";
   llm-rules.ts direct prohibition copywriting is added simultaneously; settlement return error copywriting is updated (the original registration text is copied from the guidance).

test: local `npm test` 1353 passed / 0 failed (node v26.9.0, full 1354 examples including new
`tests/workplan-start-evidence-merge.test.ts` 10 Example: M1–M3 merged single test, R1 original text rendering,
A1 thin handover + registration judgment done and the account contains registration entries, A2 missing block zero regression, A3 capped safety net is still blocked,
P1/P2 prompt back injection, E1 direct across session first run is done).

## index source (§5)

- Entry PR: https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/16994
  (fork branch `abbaababa:dsh-workplan-3.1.1`, single line tarball v3.0.3 → v3.1.1;
  upstream is not merged into #16952 of 3.1.0, so this time it is directly 3.0.3 → 3.1.1)
- **To be re-inspected after merger**:
  1. `npm view dsh-plugin-catalog@latest version` is released later than the merge time;
  2. `curl -s https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json
  3. DSH `plugin_market list_plugins(query="dsh-workplan")` is visible and can be installed.

## §6.1 running fingerprint = disk fingerprint (to be re-logged after the user restarts)

- Disk copy fingerprint (locally built product when released, algorithm is the same as src/host.ts:43-60):
  `cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16`
  → **`179490ac8e9bd7d4`**
- Running self-report fingerprint (requires user to manually restart DSH and then call `dsh_workplan_status`): **To be added**.
- Judgment rules: same = passed; different = acceptance failed (the process runs old bytes); `build unknown` = cannot be confirmed.

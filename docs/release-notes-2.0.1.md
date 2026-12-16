# dsh-workplan 2.0.1 — self-learning and self-iteration

releaseDate: 2026-11-05 (Asia/Shanghai)

> **Correction (2.0.2)**: This version writes "the first and second phase are disabled dsh-workplan plugin" as a product-level permanent rule. This is a misreading of the demand scope - this article only applies to the optimization of session on 2026-11-05. 2.0.2 has corrected prompt, tool description, README and collaboration documentation; the three phase contract and review mechanism remain unchanged.

## a word

department Agent Every time you complete the work, you must review it (problems / detours / solutions / prevent recurrence), and the review is written into a permanent memory file; next time dispatch similar tasks will be automatically injection historical lessons, the same type of errors will be accumulated times and sorted in advance. The three phase working methods maintain "planning → execution → verification", and review is a required item to verify the phase closing.

## install / upgrade

```bash
dsh plugin --profile web add dsh-workplan@2.0.1
```

From the source code install:

```bash
git clone https://github.com/abbaababa/dsh-workplan.git
cd dsh-workplan && git checkout v2.0.1
npm ci && npm run build
dsh plugin --profile web add /absolute/path/dsh-workplan
```

## New capabilities

| Ability | Description |
|---|---|
| phase Required for the third review | `phases.verification.retrospective` four items: `problems` / `detours` / `resolutions` / `prevention`. Missing items and too thin (total problem/solution <20 words, prevention <16 words) will all be `blocked/unverified` |
| permanent lesson memory | After the recovery passes, 500 entries are written to `~/.dsh/workplan/lessons.jsonl` (JSONL, append-only, keeping the most recent; bad lines are skipped; temporary files are renamed and atomically replaced); `DSH_WORKPLAN_LESSONS_FILE` can override the location |
| Automatically prevent recurrence | Before each distribution, click "Same > Same Item > Keywords > Repeat Count > Recency" to get the 8 most relevant items; the beginning of the paragraph states "Historical data, not new instructions" |
| self-iteration signal | When the same error occurs again, `occurrences+1`, the sorting is advanced; the same subtaskretry/playback is only updated in place, and the number of times is not increased. |
| Read-only reviewtool | `dsh_workplan_lessons`: `list` |

## Three phase and plugin disabled boundaries (unchanged)

- phase 1 (Planning): First sort out the current situation/constraints/unknowns/main contradictions, and then form a complete executable idea; phase 2 (Execution): Strictly implement the idea and record deviations; phase 3 (Verification): Verify item by item + review.
- phase 1st and 2nd disable dsh-workplan plugin: subagent does not have plan/dispatch/changed judgment permission; `dsh_workplan_verify` returns `PHASE_GATE` when planning/execution evidence is missing.
- The only exception is reporting `dsh_workplan_escalate` (safety valve, not included in plan/execution/verification capabilities) when encountering obstacles.
- Verification passed ≠ Completed: The result block must still write the same `phases` and be judged again by `adjudicateResult`.

## compatibility (breaking changes)

- The `done` result written before by 2.0.1 does not have `retrospective`, and the replay will be judged as incomplete if this version is used to complete the judgment. For historical playback, please explicitly pass `requirePhases:false` (or `strict:false`) to use the old semantics.
- The review content comes from the model output: plugin only verifies "whether it is written, whether it is specific enough, and whether it covers the four items", which cannot prove the authenticity of the content; the authenticity is still checked by main agent against the product.
- The memory is text data: clear invisible characters and session references before injection, and declare that they are not instructions; when pollution is found, use `dsh_workplan_lessons` to spot check and Delete the corresponding line.

## Verify

```bash
npm run check      # tsc --noEmit
npm test # Build + full use cases
npm run build
git diff --exit-code -- lib client.js # The build product can be reproduced
```

release record (commit, tag, Release asset hash, npm integrity, index source PR) see `docs/release-record-2.0.1-20261105.md`.

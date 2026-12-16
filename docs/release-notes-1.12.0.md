# dsh-workplan 1.12.0 — Low-risk patch rebase, understanding and distribution guardrails, step-by-step progress collapse

releaseDate: 2026-11-02

1.12.0 converged four batches of changes onto the same release chain: **15 low-risk defect** of T11 rebase to 1.11.1 Above, **task understanding and department allocation** add executable guardrails, **step-by-step progress** changes to defaultCollapse, click Expand, and **default automatically dispatch + acceptance stable number (U-16)** closes. Full quantity regression **459 / 459 passed, 0 failed**.

## Highlights

### 1. 15 low risk defect, 44 hunk All have regression

- 45 source hunks: 31 can be used directly, 11 have been rewritten according to the new context, and 3 are obsolete (D-15 / D-17 have been fixed by 1.11.0 with different implementations, and will be rolled back if forced); the final 44 patch hunks, 7 files.
- Each hunk has at least 1 executable use case, 52 new ones; compared with the same batch on the unpatched baseline, **43/44 hunks are fail-before**. The only exception (hunk 33/D-19) is that baseline originally rejected the ring and has been marked as "complementary independent baseline" without pretending to be discriminating.
- D-07 / D-08 / D-09 / D-10 / D-11 / D-15 / D-17 / D-19 / D-21 / D-28 / D-30 / D-31 / D-35 / D-45`.

### 2. task understanding and department allocation: from "only enumeration" to "with anchor, reason, and ability to reject"

- **Read-only anchor**: User's original text + `sha256` is stored in plan; if the hash is inconsistent, it will be downgraded and will not pass the verification with the rewritten "original requirement".
- **Element extraction**: version number, date, number, path, quantity, numerical boundary, reference, contradiction; bare "it" without context determines `needs-context`, no guessing.
- **department Capability Catalog**: 12 department each have responsibilities, typical products, and keywords; assigned output `fit / weak / mismatch`, protected department will also check for intrusions of "the original task has never been involved in this field".
- **Deviation from self-inspection**: Missing hard elements, missing delivery actions, and department contradictions will be blocked by `DEVIATION:` / `CLARIFY:` / `CONTEXT:` and the existing retry will not be dispatch.
- **Return to switch**: When `DSH_WORKPLAN_CONTEXT_GUARD=off`, the audit will run as usual, with only alarms and no blocking.

Real historical plan replay: 41 subtask `fit 41/41`, `mismatch 0`; one sample 0 with 7 hard elements is lost. This only proves that "the old plan is not accidentally damaged", but does not prove the quality of the real model's understanding of new tasks**.

### 3. Automated closed loop: no more losing status when the budget is reached

Fixed 4 groups of defect that "appeared to be running but actually lost status": `escalated` / `instructed` / `replanned` will no longer be reset to `pending` when the budget is reached; `replanned` old rows will no longer be treated as pending; `HAS_BLOCKED` will no longer be preempted by `NOTHING_PENDING`; Correction 3 There is an error text for "Automatically resume defaultOff" and a non-existent mandatory dispatch comment.

### 4. Step by step progress: defaultCollapse, click Expand

- Each line defaultCollapse, only Show status point, Nth step name, progress bar, done/total, status word;
- Click the line or keyboard Enter / Space ExpandThe step summary (goal, checkpoint, subtask status), trigger Collapse again;
- `aria-expanded`
- The Expand state is persisted as session (`dsh-workplan:planrow-open:v1:<sessionId>`) and restored after refresh; it is downgraded to pure memory when localStorage is unavailable.

### 5. default automatic dispatch and acceptance numbering (U-16)

- **Automatic dispatch**: plan calls `dispatchPlan` in async mode immediately after landing, and the result is still written back by `finishRound`; the plan message is changed to "Automatic dispatch, do not call dispatch repeatedly". plan mode does not automatically dispatch; `autoDispatch:false` or `DSH_WORKPLAN_AUTO_DISPATCH=0` can return to plan-first. Budget, Cancel, idempotent, delivery gate and automatic continuation retention.
- **acceptance number**: Sub-prompt numbers planacceptance as A1...An, evidence must be seated according to the number; `acceptanceCoverage` Remove the reverse inclusion. When plan requires "via login test and override test", just writing "via login test" will no longer count as overwriting. Rerun probe `BYPASS=BLOCKED`.

## Verify

| Check | result |
|---|---|
| `npm run check` | exit 0 |
| `npm test` | **459 / 459 pass，0 fail，exit 0** |
| version consistency | 10 declaration points All `1.12.0` (`node _t14_release_20261102/verify_version.mjs.` → `ALL_EQUAL=1.12.0`) |
| baseline comparison | 43 / 44 hunk fail-before; baseline original kit 364 / 364 |

## upgrade

```bash
dsh plugin --profile web add dsh-workplan@1.12.0
```

After installing restart DSH Web (or reload the page). No destructive changes: `PLAN_VERSION` is still 1, no fields are Delete or renamed/tool, the new field All is optional, and the old plan is played back according to 1.11.1 semantic downgrade.

## Known limitations (not converted into revised)

- **U-17**: Among the 42 `present` defects, 12 are covered by 44 hunks in this version; 28 have not yet been re-examined one by one; D-01 / D-13 is within the scope of high-risk patches and has not been incorporated into this version (the cascade repair of D-13 has been in 1.11.1). Don’t understand “44 hunks fully covered” as “42 defect fully repaired”.
- **Automatically dispatched host end-to-end**: defaultOn has been covered by configuration analysis and plan message single test; the end-to-end drill of "plan starts running immediately after landing" in real host has not been executed separately, and an observation should be made after it is released.
- **Real model evaluation**: The understanding quality / department hit rate of 20 tasks has not been verified.
- **Real browser clicks**: component level 17 / 17 passed, GUI manual verification still needs to be completed before release.
- **index source**: This repository can only submit entry PR to upstream; the npm package of the catalog is rebuilt by upstream CI, and "index has been uploaded" cannot be written before the PR is merged.

See the `1.12.0` section of [CHANGELOG.md](../CHANGELOG.md)] for the complete change record. See the release operation order and rollback method in `_t14_release_20261102/T14_1.12.0release operation order_20261102.md`.

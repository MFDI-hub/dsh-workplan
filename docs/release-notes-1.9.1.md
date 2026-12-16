# v1.9.1 — Circle the three lines and it will turn green by itself. All four legacy items of 1.9.0 have been repaired.

## a word

`dsh_workplan_followup` allows the suspended child session to complete a normal round after **user authorization**,
The interface turns green accordingly; at the same time, 1.9.0 is clearly reserved for the four items of the "next batch" (superseded write side, P1 rejection code,
W1 digest, W5 real Cancel joint test) All landing. The previous latest on npm was **1.8.18**, `1.9.0` and
`1.9.1` has never been release, so upgrading to 1.9.1 will get the All fixes of 1.9.0 and 1.9.1 at once.

## What changes will you see?

| before | Now |
|---|---|
| The child session that is aborted by the upper limit of the whole round budget / 900s will always be a gray dot (`lastTurnCompleted=false`), and it will not turn green if it is changed to ledger | `dsh_workplan_followup` delivers the instructions to the **direct** child session registered by the parent session; after the child session completes a round, the `turn/end` is normal and the interface naturally turns green. |
| If you want to transfer the delivery responsibility of a Cancel plan to another plan, you can only change the record manually → live and replay will bifurcate after restarting | `dsh_workplan_cancel` supports `disposition:'superseded'` + `supersededBy`, V1–V8 will be written after all verifications are passed, `coverage`/`digest` will be recalculated by runtime, and the memory status will be changed only after the append is successful. |
| Allsubtask done but there is a gap in evidence, the rejection code of `present` is `ACTIVE_NOT_READY`, and the user cannot distinguish between "not done" and "evidence is not complete" | Unify `activeDenyCode()`: `remaining` empty + `blockers` non-empty ⇒ `EVIDENCE_GAP`, the rest ⇒ `ACTIVE_NOT_READY`; the rejection copy remains unchanged |
| After the overwriting mapping is saved in the log, it cannot be reviewed whether it has been changed. | `sha256(canonical(mapping))` normalized summary (sort_keys + compact delimiter + non-ASCII not escaped), the reading side only recalculates and does not trust the cache value. Inconsistency in recalculation is stale |
| Cancel / The replaced envelope is only verified with stubs in single test | W5 joint testing goes directly to the real `buildCancelMessage` envelope → durable record → replay read back, covering two types of processing and final state mutual exclusion |

## Fix content

### 1. `dsh_workplan_followup` (1.9.1 principal)

- Only root session calls are allowed; the target must be the **direct** child session registered in the parent session `subagent/catalog`.
- Only deliver, do not change status: do not write ledger, do not trigger `present`, do not change `lastTurnCompleted`;
  Whether it turns green or not is determined by subsession's next turn/end.
- `NOT_DIRECT_CHILD` / `NO_SUBAGENT_SERVICE` / `DELIVERY_FAILED`;
  Empty messages or messages exceeding 4000 characters will be rejected directly.

### 2. superseded writing side (only entrance)

- `src/supersede.ts`: `supersedePlanRecord()` is the only write path of `superseded`;
  V1–V8 will return `ok:false` + `SUPERSEDE_*` code if any failure occurs, **memory will not be changed, and no log will be written**.
- `src/plan.ts`: `buildCancelMessage(..., {disposition:'superseded' })` is the only one in repository
  Exit for assembling `workplan-cancel` envelope; auto-override path only allows writing `cancelled`.
- User confirmation (V8) must be a real user message: it contains both planId and
  One of "confirm/agree/can/click here to execute"; the model readme does not count as confirmation.

### 3. Unified P1 rejection code

- `PRESENT_DENY_CODES` + `activeDenyCode()` convergence `present`’s two unfinished branch;
  The code value can be asserted externally, and the copywriting is retained verbatim; `EVIDENCE_GAP` is scattered at 0 places in the string.

### 4. W1 digest

- `src/supersede-digest.ts`：`canonicalMappingJson()` / `computeMappingDigest()` /
  `verifyMappingDigest()`
  "has not been changed" does not prove that the two tasks are semantically equivalent.

### 5. W5 real Cancel envelope joint test

- `tests/workplan-w5-cancel-e2e.test.ts` 5 Example: 1.8.19 The real envelope field contract remains unchanged,
  Accident isomorphism scenario, production write path schema is consistent, D2 is not relaxed, superseded incremental field is degraded and readable.

## upgrade is compatible with

- Old calls are not affected: the `disposition` default of `dsh_workplan_cancel` is still `cancelled`.
- The old session can be played back: `superseded` is an incremental field, and the old read side can be downgraded and readable by pressing `cancelled`.
- Requires Node ≥ 22 (`engines.node` unchanged).

## evidence (review when publishing)

- `npm run check` EXIT 0 (no diagnostics).
- `npm test` EXIT 0: **306 / 306** (1.9.0 baseline 277, net increase 29).
- The 7 products (`lib/*.js` + `client.js`) built twice are completely consistent in sha256.
- `npm pack`: product list, volume and `shasum` are registered item by item in release record `docs/release-record-1.9.1-20261101.md`
  (This file itself is also included in the package, so the volume number that will change with this file is not written here).

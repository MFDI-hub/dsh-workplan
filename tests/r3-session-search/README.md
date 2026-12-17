# R3 session-search regression suite (r3-session-search)

In one sentence: this is a set of **repeatable automated tests** proving that the R3 defect (session search 30-second timeout, always zero progress) **necessarily reproduces on the baseline engine** and **fully passes on the fixed engine**. It touches no real user data; everything uses in-memory synthetic fixtures and it finishes in seconds.

## 1. Background: what the R3 defect is (beginner's version)

When searching past sessions, the engine first reads **all** past sessions completely, one by one, and builds an index, **and requires finishing the entire round and confirming there were no changes before writing the results into the index all at once**. So:

- **Failure mode ① (zero-progress infinite loop, scenario S1)**: a real workspace has 2118 sessions; a single full cold read is measured at a lower bound of 24.2 seconds, and with overhead it inevitably exceeds the tool's 30-second budget. At 30 seconds the search is aborted, **all results already read are discarded, and not a single index entry is written**. The next search sees an empty index and reads everything from scratch again—an infinite loop that never returns results.
- **Failure mode ② (active-session churn, scenario S2)**: the whole-round stability comparison also includes the revision number of the archive **that active sessions are continuously writing**. An active workspace necessarily keeps writing → the revision necessarily changes → the whole-round comparison necessarily fails → one retry fails again → the search errors out, even if every other session is completely still.
- **Failure mode ③ (no failure isolation, scenario S4)**: if any archive fails to read (for example, because it is corrupt), the whole round errors immediately and **the remaining healthy sessions cannot be searched either**.

Fix contract (implemented in parallel by another expert; this suite asserts its behavior according to the contract): **incremental per-session commits** (commit one as it is read, so an abort loses nothing already completed) + **failure isolation** (a bad archive does not drag down healthy sessions) + **stability narrowed to sessions cold-read in this round** (churn in active archives no longer fails the whole round).

Root cause and measured evidence: see [R3-root-cause.md](../../reports/R3-root-cause.md).

## 2. Directory structure

```
r3-session-search/
├── run.mjs                        #  runner: scenarios S1–S4, verdicts, exit codes, results written to disk
├── lib/
│   ├── harness.mjs                #  wires the engine under test into a real cordis Context (synthetic sessions/persistence services)
│   └── fixtures.mjs               #  synthetic fixtures: archives, events, fake persistence backend, active sessions
├── vendor/baseline-lib/index.js   #  baseline engine (read-only copy from the host checkout, chmod 444)
├── node_modules -> checkout's node_modules   #  dependency-resolution symlink (legitimate within the workspace)
├── lead-supplement.mjs            #  lead-owned supplementary checks (fail-closed/early abort/filtering/paging/cursor/generation monotonicity), should be all green on both versions; reuses this suite's harness/fixtures read-only
├── baseline-run.log               #  baseline control run log (deliverable in this directory, measured artifact)
├── evidence-fixed-gate-rejects-baseline.log  #  evidence: the fixed gate correctly rejects the baseline (exit 1)
├── last-results.json              #  structured result of the most recent run (overwritten by every run)
└── .tmp/                          #  temporary index directories at runtime (per scenario, deleted after each run)
```

Engine under test = `@deepseek-ai/dsh-session-query-sqlite`'s `lib/index.js` (unminified ESM bundle, default export `SqliteSessionQueryEngine`).
Baseline sha256: `dbecf83320e10d93d735b3d01384ab817a0b90102ccecb0a22c013c71dfe70a0` (byte-identical to the checkout, verified both ways with `shasum -a 256`).

## 3. How to run (three commands)

Prerequisites: Node ≥ 22 (requires `node:sqlite`); measured on Node v26.9.0. No dependencies need to be installed (the `node_modules` symlink is already in place).

```bash
cd plugins/dsh-workplan/tests/r3-session-search

# ① baseline control: prove the suite precisely catches the defect on the baseline (expect 7 red, 6 green, exit 0)
R3_EXPECT=baseline node run.mjs

# ② fixed gate: after the lead integrates the fixed lib, one command verifies all green (expect 13 green, exit 0)
R3_LIB_PATH=/path/to/fixed/index.js R3_EXPECT=fixed node run.mjs

# ③ bare mode: no expectation; just report pass/fail for each check (necessarily exits 1 on the baseline)
node run.mjs
```

- `R3_LIB_PATH`: absolute/relative path to the lib under test, **default = vendor/baseline-lib/index.js**. The runner prints the actual load path and sha256 (provenance); switching has been measured and verified.
- `R3_EXPECT=baseline`: **exact pattern match**—there must be exactly the 7 expected red items (S1.2, S1.3, S1.5, S2.1, S2.2, S4.1, S4.2) failing and the other 6 fully green for it to report `MATCH` and exit 0. Extra reds, missing reds, or a wrong red set all report `MISMATCH` (guarding against "false capture" caused by broken fixtures/wiring).
- `R3_EXPECT=fixed`: exits 0 only when all 13 items are green. Running against the baseline is correctly rejected (exit 1, see evidence-fixed-gate-rejects-baseline.log), proving the gate is not a no-op.

## 4. Scenarios and checks (13 items)

| Scenario | Check | Assertion (fix contract) | Baseline measured |
|---|---|---|---|
| S1 zero-progress infinite loop | S1.1 | Aborted round rejects with `SESSION_QUERY_ABORTED` | ✅ PASS |
| | S1.2 | Index progress > 0 after the first abort (incremental commit) | ❌ 0/12 |
| | S1.3 | Progress does not reset to zero after the second abort (loop broken) | ❌ 0/12 |
| | S1.4 | A search that is not aborted eventually indexes and returns all 12 sessions | ✅ 12/12 (but totalColdReads=18) |
| | S1.5 | No redundant full re-reads across retries: totalColdReads ≤ 14 | ❌ 18 = 3+3+12 starting over every round |
| S2 active archive churn | S2.1 | Search still succeeds while the live-owned archive's revision keeps changing | ❌ `PERSISTENCE_FAILED: did not stabilize after one retry` |
| | S2.2 | All 6 stable cold sessions are searchable | ❌ 0/6 |
| S3 static control (must be green on both versions) | S3.1 | Static corpus search returns all 5 sessions | ✅ 5/5 |
| | S3.2 | Every hit's snippet contains the search term | ✅ 5/5 |
| | S3.3 | In-session event search hits the unique token | ✅ 1 |
| | S3.4 | Warm search does zero extra cold reads (index reuse does not regress) | ✅ delta=0 |
| S4 failure isolation | S4.1 | Search still succeeds when one archive is corrupt | ❌ `PERSISTENCE_FAILED: synthetic corruption` |
| | S4.2 | All 6 healthy sessions are searchable | ❌ 0/6 |

Derivation of the S1.5 upper bound of 14: 12 sessions are each cold-read at most once + at most 1 in-flight read is discarded per aborted round (2 aborted rounds total) = 14. The baseline signature is 18 (full restart each round: 3+3+12).

## 5. Equivalence and determinism of the test design (why small, fast fixtures can represent the real defect at 30s / 2118 sessions)

- **Same abort mechanism**: the real defect is the 30-second cooperative budget raising the flag at deadline (AbortSignal); the engine throws `SESSION_QUERY_ABORTED` at a cold-read checkpoint. This suite raises the flag when the 3rd cold read completes—**the exact same signal and checkpoint code path**, just replacing "not enough time" with a deterministic "abort after the 3rd read", independent of machine speed.
- **Same churn mechanism**: the fake persistence backend increments the live-owned archive's revision on **every** `list()`, deterministically reproducing "before/after snapshot comparison necessarily mismatches"; the cold read itself skips live sessions (same as the real code), so churn only affects the whole-round stability comparison—exactly where the root cause is.
- **Same failure-isolation mechanism**: the corrupt archive throws in `open()`, matching the real backend's error propagation path for reading a corrupt archive.
- **Real engine, real wiring**: the lib under test is loaded as-is (no stubs, no internal changes), wired into a real cordis Context; the only observation method is opening the derived SQLite index read-only and counting rows in `persisted_sessions`.
- **Smaller scale does not change the mechanism**: 12/6/5 synthetic sessions correspond to the real 2118; the defect is a mechanism problem of "full read + single commit + whole-round comparison", independent of scale—scale only determines how soon it triggers in a real environment.
- Each scenario has its own temporary directory + fresh index file, deleted after the run; no network, no real user data, read-only against the host checkout.

## 6. Baseline control measured results (2026-11-12, Node v26.9.0)

- `R3_EXPECT=baseline`: **13 checks, 6 green and 7 red, red set exactly matches the expected set → `baseline pattern: MATCH`, exit 0** (full log in [baseline-run.log](baseline-run.log)).
- Repeatability: independent re-runs diff line by line; check results are **identical word for word** (all 4 runs MATCH).
- `R3_EXPECT=fixed` against the baseline: correctly rejected, exit 1 ([evidence-fixed-gate-rejects-baseline.log](evidence-fixed-gate-rejects-baseline.log)).
- Explicitly switching `R3_LIB_PATH` to the original checkout path: load path and sha256 recorded correctly, results identical (the switching mechanism has been verified).

## 7. Acceptance steps after the lead integrates the fixed version

```bash
R3_LIB_PATH=<absolute path to the fixed lib/index.js> R3_EXPECT=fixed node run.mjs
```

Expect output `fixed-lib gate: ALL GREEN — R3 defects are fixed`, exit 0. If any red item appears, the output lists each failing check with evidence (error code/counts), so you can pinpoint failure modes the fix did not cover.

**Honest disclosure**: this suite's assertions follow the fix contract (incremental per-session commits + failure isolation + stability narrowing); as of this README being written, the fixed lib has not yet been integrated, so the all-green `R3_EXPECT=fixed` verification awaits the lead's integration. The baseline-side capture capability has been fully measured.

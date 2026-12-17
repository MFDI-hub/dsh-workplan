/**
 * [2.2.9][P-2] Global event-loop anchor — loaded by scripts/run-tests.mjs via `node --test --import`
 * and injected into every test child process (root-cause T1 report RC-2: the old fix added an anchor
 * manually per file, covering 12/97, and its intersection with the 9 test files that touch unref'd
 * timer paths was empty — the files that most needed protection were exactly the ones left exposed).
 *
 * Mechanism: node 22's node:test marks pending cases as cancelledByParent when "the loop drains and
 * no ref'd handle exists" → exit 1 → red CI; node 26 turns falsely green because the runner's own
 * handle wins the race (RC-3). This anchor holds a ref'd setInterval: a live handle always exists
 * inside the test child process, so the drain race is structurally impossible to trigger on **any
 * node version** — no longer relying on version behavior differences or manual enumeration.
 *
 * Three layers of cleanup (probe-verified, 2026-11-10): (1) normal path, the node:test after() hook —
 * an after registered in a module loaded via --import is bound to that child process's file-level root
 * hook, so the interval is cleared right after the tests finish and the child process exits immediately;
 * (2) failsafe: after 10 minutes, force-release the anchor (unref'd, does not block exit) to prevent a
 * child process from hanging if the hook unexpectedly fails; (3) the anchor body is a no-op interval
 * with zero business side effects.
 *
 * tests/event-loop-anchor-global.test.ts asserts that this module was injected successfully and that
 * the handle is in the ref state. If that test is red = wiring is broken (script/path/build artifact
 * changed), the protection has globally failed; do not trust that round's "all green" conclusion.
 */
import { after } from 'node:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/*
 * [3.0.6][Batch 3 ②] Global isolation for the notice ledger: appendUserMessage's side ledger
 * (src/notice-ledger.ts) writes to ~/.dsh/workplan/notices.jsonl by default. Almost all test
 * files trigger appendUserMessage, and without isolation they would pollute the user's real ledger.
 * Test child processes are all redirected to a per-process temp file (files that explicitly set
 * this variable are unaffected).
 */
if (!process.env.DSH_WORKPLAN_NOTICES_FILE) {
  process.env.DSH_WORKPLAN_NOTICES_FILE = join(
    mkdtempSync(join(tmpdir(), 'dsh-workplan-test-notices-')),
    'notices.jsonl',
  )
}

/*
 * [3.1.0] Global isolation for the department ledger (dept-journal): writes to
 * ~/.dsh/workplan/journal/<planId>.jsonl by default. Test dispatch/settlement appends wp-*.jsonl
 * leftovers to the real user directory, and cross-run replay triggers out-of-assertion behavior such
 * as "zombie row reclamation" (probe-verified 2026-11-19: residual wp-stall-fix.jsonl affects
 * subsequent runs). Same pattern as notices above: a per-process temp directory (files that
 * explicitly set this variable are unaffected).
 */
if (!process.env.DSH_WORKPLAN_JOURNAL_DIR) {
  process.env.DSH_WORKPLAN_JOURNAL_DIR = mkdtempSync(join(tmpdir(), 'dsh-workplan-test-journal-'))
}

const anchor = setInterval(() => {}, 1_000)
const failsafe = setTimeout(() => clearInterval(anchor), 600_000)
failsafe.unref?.()
;(globalThis as any).__DSH_WORKPLAN_EVENT_LOOP_ANCHOR__ = anchor

try {
  after(() => clearInterval(anchor))
} catch {
  // Loaded outside a test context (theoretically does not happen: probe-verified that the runner
  // parent process does not load --import modules): when after is unavailable, the failsafe
  // releases the anchor as a fallback.
}

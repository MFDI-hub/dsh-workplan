import assert from 'node:assert/strict'
import test from 'node:test'

/*
 * [2.2.9][P-2] Self-check for injection of the global event-loop anchor (root fix for T1
 * report RC-2 "fix in the wrong layer" + RC-3 "verification environment differs from the
 * failure environment").
 *
 * The anchor is injected into every test subprocess by scripts/run-tests.mjs via
 * `--import tests/setup-event-loop-anchor.js`: as long as the anchor exists, a ref'd handle
 * always exists in the test subprocess, so the race "loop drains → node 22 marks a waiting
 * case cancelledByParent" is structurally impossible on any node version — no longer relying
 * on version differences in the runner's own handles (the root cause of node 26 false
 * greens), and no longer relying on manually adding an anchor per file (12/97 coverage, and
 * new files immediately miss it).
 *
 * If this test goes red: the --import wiring is broken (script/path/build output changed),
 * the protection is globally ineffective, and no "all green locally" conclusion can be
 * trusted until it is fixed.
 */
test('[2.2.9][P-2] Global event-loop anchor is injected into this test subprocess and is a ref\'d handle', () => {
  const anchor = (globalThis as any).__DSH_WORKPLAN_EVENT_LOOP_ANCHOR__
  assert.ok(
    anchor,
    'tests/setup-event-loop-anchor was not injected via --import: under a bare event loop (CI node 22) the cancelledByParent red-X protection is ineffective'
    + ' (T1 report RC-2/RC-3). Check the package.json test script and scripts/run-tests.mjs.',
  )
  assert.equal(typeof anchor.hasRef, 'function', 'The anchor should be a node timer handle (Timeout)')
  assert.equal(anchor.hasRef(), true, 'The anchor must be in the ref state: an unref\'d anchor cannot prevent the loop from draining')
})

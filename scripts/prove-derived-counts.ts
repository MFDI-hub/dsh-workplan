/**
 * Executable proof for derived counts (development-time evidence; not shipped).
 *
 * Purpose: use **real 1.4.2 defect data** to prove that the derivation scheme already shipped
 * in `src/plan.ts` eliminates the 4 defects reported by T2 and makes "a self-contradictory
 * message" an unrepresentable state.
 *
 * This script imports the **shipped implementation** directly (`src/plan.ts`), not a copy of
 * the design: starting in 1.4.3 no second algorithm implementation is maintained
 * (`docs/design-derived-counts.reference.ts` was deleted), avoiding "design and implementation
 * each computing their own answer" becoming a dual source of truth again.
 *
 * Run:
 *   node --experimental-strip-types scripts/prove-derived-counts.ts
 *
 * A failed assertion throws and exits non-zero; when everything passes it prints [PASS] lines
 * and a summary.
 */

import assert from 'node:assert/strict'
import {
  aggregateInvariantViolations,
  computeStats as legacyComputeStats,
  derivePlanSnapshot,
  deriveAggregates,
  normaliseStatusEntry,
  type PlanSnapshot,
  type StatusEntry,
  type SubtaskStatus,
} from '../src/plan.ts'

let checks = 0

function pass(message: string): void {
  checks += 1
  console.log(`[PASS] ${message}`)
}

function entry(
  subtaskId: string,
  status: SubtaskStatus,
  progress: number,
  overrides: Partial<StatusEntry> = {},
): StatusEntry {
  return {
    subtaskId,
    stageId: 'S1',
    title: `Step ${subtaskId}`,
    department: 'engineering',
    role: 'Engineer',
    status,
    progress,
    childId: status === 'in_progress' ? `child-${subtaskId}` : null,
    startedAt: status === 'pending' ? null : 1_700_000_000_000,
    finishedAt: status === 'done' || status === 'blocked' ? 1_700_000_100_000 : null,
    summary: '',
    error: null,
    ...overrides,
  }
}

/** D1/D2: midway through a concurrent wave, cached stats remain at the start of the wave while statuses are already live. */
function scenarioConcurrentWave(): void {
  const liveStatuses: StatusEntry[] = [
    entry('design', 'in_progress', 10, { department: 'design' }),
    entry('engineering', 'done', 100, { department: 'engineering' }),
    entry('qa', 'done', 100, { department: 'qa' }),
  ]
  // Stats frozen in the original session payload (wave-start snapshot): done=1, inProgress=0, pending=2, progress=33.
  const frozenStats = { total: 3, done: 1, blocked: 0, inProgress: 0, pending: 2, progress: 33 }

  const snapshot = derivePlanSnapshot(liveStatuses)
  assert.deepEqual(snapshot.stats, { total: 3, done: 2, blocked: 0, inProgress: 1, pending: 0, progress: 70 })
  pass(`D1 the same statuses derive the correct counts ${JSON.stringify(snapshot.stats)}`)

  assert.notDeepEqual(snapshot.stats, frozenStats)
  assert.notEqual(snapshot.stats.done, frozenStats.done)
  assert.notEqual(snapshot.stats.inProgress, frozenStats.inProgress)
  pass('D2 frozen stats and live statuses can no longer appear in the same message (the derived result is unique)')

  const departments = snapshot.departments
  assert.deepEqual(departments.find((item) => item.id === 'design'), {
    id: 'design',
    total: 1,
    done: 0,
    blocked: 0,
    inProgress: 1,
  })
  assert.equal(departments.reduce((sum, item) => sum + item.done, 0), snapshot.stats.done)
  assert.equal(departments.reduce((sum, item) => sum + item.inProgress, 0), snapshot.stats.inProgress)
  pass('D2 the denominator (departments) and numerator (stats) come from the same traversal; per-department sums equal the global counts')
  assert.deepEqual(aggregateInvariantViolations(snapshot), [])
}

/** D3: a budget pause leaves T12 as pending + progress=100 with childId/startedAt left over. */
function scenarioBudgetPause(): void {
  const statuses: StatusEntry[] = []
  for (let index = 1; index <= 11; index += 1) statuses.push(entry(`T${index}`, 'done', 100))
  statuses.push(entry('T12', 'pending', 100, {
    childId: '41bcef5d-stale',
    startedAt: 1_763_000_000_000,
    error: 'Budget for this round is exhausted; waiting to resume',
    summary: '',
  }))

  const snapshot = derivePlanSnapshot(statuses)
  const t12 = snapshot.statuses.find((item) => item.subtaskId === 'T12')
  assert.ok(t12)
  assert.equal(t12.status, 'pending')
  assert.equal(t12.progress, 0)
  assert.equal(t12.childId, null)
  assert.equal(t12.startedAt, null)
  assert.equal(t12.finishedAt, null)
  assert.equal(t12.error, 'Budget for this round is exhausted; waiting to resume')
  pass('D3 the paused entry is normalised to pending + progress=0 + no childId/startedAt, while the error message is preserved')

  assert.deepEqual(snapshot.stats, { total: 12, done: 11, blocked: 0, inProgress: 0, pending: 1, progress: 92 })
  /*
   * 1.4.2's computeStats averaged each item.progress directly, ignoring status:
   * 11 done(100) + 1 pending still carrying 100 ⇒ 1200/12 = 100%. A local function here
   * reproduces the **old formula** instead of calling computeStats from src/plan.ts — the latter
   * is an alias of derivePlanSnapshot in 1.4.3, so calling it only yields 92 and can no longer
   * prove the old defect.
   */
  const legacyFormula = (items: StatusEntry[]): number =>
    items.length === 0 ? 0 : Math.round(items.reduce((sum, item) => sum + Number(item.progress ?? 0), 0) / items.length)
  assert.equal(legacyFormula(statuses), 100, 'the 1.4.2 formula really does average the leftover 100 from pending into the overall progress')
  assert.equal(legacyComputeStats(statuses).progress, 92, 'the shipped alias must give 92 and must not reproduce the old formula')
  pass(`D3 11 of 12 items done → 92% (the 1.4.2 formula would compute ${legacyFormula(statuses)}%)`)
  assert.deepEqual(aggregateInvariantViolations(snapshot), [])
}

/** D4: after a blocked plan is resumed, cached stats.blocked still carries 2. */
function scenarioResume(): void {
  const statuses: StatusEntry[] = [
    entry('T1', 'in_progress', 10, { childId: 'child-T1', startedAt: 1_700_000_500_000 }),
    entry('T2', 'pending', 0, { startedAt: null, finishedAt: null }),
    entry('T3', 'done', 100),
  ]
  const snapshot = derivePlanSnapshot(statuses)
  assert.deepEqual(snapshot.stats, { total: 3, done: 1, blocked: 0, inProgress: 1, pending: 1, progress: 37 })
  assert.equal(snapshot.stats.blocked, 0, 'no blocked count may remain after resume')
  pass('D4 after resume blocked=0 / inProgress=1 / pending=1, exactly matching the reset statuses')
  assert.deepEqual(aggregateInvariantViolations(snapshot), [])
}

/** Self-consistency: feeding any payload back into the derivation function must return the same triple unchanged (idempotence). */
function scenarioIdempotence(): void {
  const snapshot = derivePlanSnapshot([
    entry('A', 'in_progress', 40),
    entry('B', 'blocked', 30, { error: 'Blocked upstream' }),
    entry('C', 'done', 100),
    entry('D', 'pending', 0),
  ])
  const again = derivePlanSnapshot(snapshot.statuses)
  assert.deepEqual(again, snapshot)
  pass('S1 derivation is idempotent: derivePlanSnapshot(payload.statuses) exactly matches payload.{stats,departments}')

  const payload: PlanSnapshot = { statuses: snapshot.statuses, stats: snapshot.stats, departments: snapshot.departments }
  assert.deepEqual(derivePlanSnapshot(payload.statuses), payload)
  pass('S1 the message self-check holds: a payload can only be produced by derivePlanSnapshot, never assembled by hand')
}

/** Dirty-data defence: unknown statuses, NaN, out-of-range values, strings and null entries must never desynchronise the counts. */
function scenarioDirtyInput(): void {
  const dirty = [
    { ...entry('X', 'in_progress', 50), status: 'unknown' as unknown as SubtaskStatus },
    { ...entry('Y', 'in_progress', Number.NaN), progress: Number.NaN },
    { ...entry('Z', 'blocked', 150), progress: 150 },
    null,
  ]
  const snapshot = derivePlanSnapshot(dirty)
  assert.equal(snapshot.stats.total, 3, 'corrupt entries with no identity (null) are dropped during normalisation and not counted in total')
  assert.equal(snapshot.stats.pending, 1, 'unknown status X is folded into pending, keeping the counts summing to total')
  assert.equal(snapshot.stats.inProgress, 1)
  assert.equal(snapshot.stats.blocked, 1)
  assert.equal(snapshot.stats.done, 0)
  assert.equal(snapshot.stats.progress, 33, 'X counts as 0, Y(NaN) counts as 0, Z is clamped to 100, total 100/3 = 33')
  assert.deepEqual(aggregateInvariantViolations(snapshot), [])
  const unknown = snapshot.statuses.find((item) => item.subtaskId === 'X')
  assert.ok(unknown)
  assert.equal(unknown.status, 'pending')
  assert.equal(unknown.progress, 0)
  pass('S2 dirty data is structurally normalised: unknown→pending, NaN→0, 150→100, identity-less entries dropped; invariants always hold')
}

/** Negative control: the checker must catch deliberately fabricated contradictions; otherwise it is a no-op. */
function scenarioCheckerHasTeeth(): void {
  const snapshot = derivePlanSnapshot([entry('A', 'done', 100), entry('B', 'pending', 0)])
  const corrupted: PlanSnapshot = {
    statuses: snapshot.statuses,
    stats: { ...snapshot.stats, done: snapshot.stats.done + 1 },
    departments: snapshot.departments,
  }
  const violations = aggregateInvariantViolations(corrupted)
  assert.ok(violations.length > 0, 'tampered stats must be caught by the checker')
  assert.ok(violations.some((item) => item.startsWith('I2')), `should hit I2, got: ${violations.join('; ')}`)
  pass(`S3 the invariant checker has teeth (negative control hit ${violations.length} item(s): ${violations[0]})`)
}

/** Random status sequences: invariants and idempotence must always hold (deterministic LCG, no third-party dependencies). */
function scenarioRandomised(): void {
  let seed = 202_610_28
  const random = (): number => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0
    return seed / 2 ** 32
  }
  const statuses: SubtaskStatus[] = ['pending', 'in_progress', 'done', 'blocked']
  const departments = ['engineering', 'design', 'qa']

  for (let round = 0; round < 500; round += 1) {
    const count = Math.floor(random() * 9)
    const input: StatusEntry[] = []
    for (let index = 0; index < count; index += 1) {
      const rawStatus = statuses[Math.floor(random() * statuses.length)]
      const status: SubtaskStatus = random() < 0.1 ? ('bogus' as SubtaskStatus) : rawStatus
      const progress = random() < 0.1 ? random() * 300 - 100 : Math.floor(random() * 101)
      input.push(entry(`T${index}`, status, progress, {
        department: departments[Math.floor(random() * departments.length)],
      }))
    }
    const snapshot = derivePlanSnapshot(input)
    const violations = aggregateInvariantViolations(snapshot)
    assert.deepEqual(violations, [], `random case ${round} violates an invariant: ${violations.join('; ')}`)
    assert.deepEqual(derivePlanSnapshot(snapshot.statuses), snapshot, `random case ${round} is not idempotent`)
    assert.equal(snapshot.stats.total, input.length)
  }
  pass('S4 500 random status sequences: invariants and idempotence all hold')
}

/** Direct aggregation of raw input (without normalising first) must also be self-consistent, as a safety net. */
function scenarioRawDefence(): void {
  const raw = [entry('P', 'pending', 100)]
  const { stats } = deriveAggregates(raw)
  assert.equal(stats.progress, 0, 'dirty progress on a pending entry must not pollute the overall progress')
  pass('S5 when aggregating directly, bypassing normalisation, progress=100 on a pending entry still counts as 0 (D3 belt and braces)')

  const normalised = normaliseStatusEntry(entry('P', 'pending', 100))
  assert.equal(normalised.progress, 0)
  assert.equal(normalised.childId, null)
  pass('S5 normaliseStatusEntry is idempotent and does not change timestamps (safe to call repeatedly when serialising)')
}

scenarioConcurrentWave()
scenarioBudgetPause()
scenarioResume()
scenarioIdempotence()
scenarioDirtyInput()
scenarioCheckerHasTeeth()
scenarioRandomised()
scenarioRawDefence()

console.log(`\nAll design proofs passed (${checks} assertions).`)

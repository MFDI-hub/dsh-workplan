/*
 * T4 regressiontest: subtask state machine, reset semantics and invariants.
 *
 * Each assertion corresponds to a table or an invariant in docs/state-machine-design.md;
 * The test name directly references the T2 defect number, these use cases must remain green after the fix.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { computeStats, planPhase } from '../src/plan.js'
import {
  ATTACH_PROGRESS,
  BLOCKED_REASON_FALLBACK,
  IllegalPhaseTransitionError,
  IllegalTransitionError,
  InvalidEntryError,
  InvariantError,
  PLAN_OPERATIONS,
  PLAN_PHASES,
  PLAN_PHASE_EVENTS,
  START_PROGRESS,
  SUBTASK_STATUSES,
  StateMachineError,
  TRANSITION_TYPES,
  allowedPhaseEvents,
  allowedSourceStatuses,
  applyPhaseEvent,
  applyPlanOperation,
  applyTransition,
  assertInvariants,
  collectViolations,
  findDepartmentViolations,
  findEntryViolations,
  findPhaseViolations,
  findStatsViolations,
  findStatusViolations,
  isPlanPhase,
  isSubtaskStatus,
  normaliseEntry,
  normaliseStatuses,
} from '../src/state.js'
import type { PlanPhase, StatusEntry, SubtaskStatus, Transition, TransitionType } from '../src/state.js'

const NOW = 1_700_000_000_000

function base(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    subtaskId: 'T1',
    stageId: 'stage-1',
    title: 'task one',
    department: 'eng',
    role: 'dev',
    status: 'pending',
    progress: 0,
    childId: null,
    startedAt: null,
    finishedAt: null,
    summary: '',
    error: null,
    ...overrides,
  }
}

function sample(status: SubtaskStatus): StatusEntry {
  switch (status) {
    case 'pending':
      return normaliseEntry(base(), { now: NOW })
    case 'in_progress':
      return normaliseEntry(base({ status, progress: 40, childId: 'child-1', startedAt: NOW, summary: 'Executing' }), {
        now: NOW,
      })
    case 'done':
      return normaliseEntry(
        base({ status, progress: 100, childId: 'child-1', startedAt: NOW, finishedAt: NOW + 10, summary: 'Complete' }),
        { now: NOW },
      )
    case 'blocked':
      return normaliseEntry(
        base({ status, progress: 30, childId: 'child-1', startedAt: NOW, finishedAt: NOW + 10, error: 'Build failed' }),
        { now: NOW },
      )
  }
  throw new Error(`unexpected status: ${String(status)}`)
}

function withId(entry: StatusEntry, subtaskId: string): StatusEntry {
  return { ...entry, subtaskId }
}

function withDepartment(entry: StatusEntry, department: string): StatusEntry {
  return { ...entry, department }
}

function payload(type: TransitionType): Transition {
  switch (type) {
    case 'start':
      return { type, progress: START_PROGRESS, at: NOW }
    case 'bind-child':
      return { type, childId: 'child-9', progress: ATTACH_PROGRESS }
    case 'report-progress':
      return { type, progress: 55 }
    case 'complete':
      return { type, summary: 'Complete', at: NOW + 20 }
    case 'fail':
      return { type, error: 'Reason for failure', at: NOW + 20 }
    case 'reset':
      return { type }
    case 'restart':
      return { type, progress: START_PROGRESS, at: NOW + 20 }
  }
  throw new Error(`unexpected transition: ${String(type)}`)
}

const EXPECTED_STATUS: Record<TransitionType, SubtaskStatus> = {
  start: 'in_progress',
  'bind-child': 'in_progress',
  'report-progress': 'in_progress',
  complete: 'done',
  fail: 'blocked',
  reset: 'pending',
  restart: 'in_progress',
}

/* ------------------------------------------------------------------ *
 * §1 migration matrix: 4 states × 7 actions All enumeration, "third result" is not allowed
 * ------------------------------------------------------------------ */

test('The migration matrix covers 4 states × 7 actions, and the legal results all satisfy the invariants', () => {
  let legal = 0
  for (const status of SUBTASK_STATUSES) {
    for (const type of TRANSITION_TYPES) {
      try {
        const next = applyTransition(sample(status), payload(type), { now: NOW })
        legal += 1
        assert.equal(next.status, EXPECTED_STATUS[type], `${status} × ${type} The target state is wrong`)
        assert.deepEqual(findEntryViolations(next), [], `${status} × ${type} The product violates the field rules`)
      } catch (error) {
        assert.ok(
          error instanceof IllegalTransitionError,
          `${status} × ${type} A non-contract error was thrown:${error instanceof Error ? error.message : String(error)}`,
        )
        assert.equal((error as IllegalTransitionError).from, status)
        assert.equal((error as IllegalTransitionError).action, type)
      }
    }
  }
  const allowedTotal = TRANSITION_TYPES.reduce((sum, type) => sum + allowedSourceStatuses(type).length, 0)
  assert.equal(legal, allowedTotal)
  assert.equal(legal, 16)
})

test('Illegal migration clearly reports an error: start is not allowed and has been completed task, complete is not allowed and has not been started task', () => {
  assert.throws(() => applyTransition(sample('done'), { type: 'start' }), IllegalTransitionError)
  assert.throws(() => applyTransition(sample('pending'), { type: 'complete' }), IllegalTransitionError)
  assert.throws(() => applyTransition(sample('pending'), { type: 'bind-child', childId: 'c' }), IllegalTransitionError)
  assert.throws(() => applyTransition(sample('blocked'), { type: 'report-progress', progress: 50 }), IllegalTransitionError)
  assert.throws(() => applyTransition(sample('done'), { type: 'fail', error: 'x' }), IllegalTransitionError)
})

/* ------------------------------------------------------------------ *
 * §2 Normalization: Repair historical dirty data first, then assert
 * ------------------------------------------------------------------ */

test('pending must not carry running status/result fields: the six accompanying fields All are cleared', () => {
  const dirty = base({
    status: 'pending',
    progress: 100,
    childId: 'child-x',
    startedAt: NOW,
    finishedAt: NOW,
    summary: 'legacy summary',
    error: 'old error',
  })
  const codes = findEntryViolations(dirty).map((item) => item.code)
  for (const code of [
    'pending.progress',
    'pending.childId',
    'pending.startedAt',
    'pending.finishedAt',
    'pending.summary',
    'pending.error',
  ]) {
    assert.ok(codes.includes(code), `Not caught ${code}, actual:${codes.join(',')}`)
  }
  const clean = normaliseEntry(dirty, { now: NOW })
  assert.deepEqual(clean, normaliseEntry(base(), { now: NOW }))
  assert.deepEqual(findEntryViolations(clean), [])
})

test('in_progress Normalization: Progress Capping 99. Clear finishedAt/error and add startedAt', () => {
  const dirty = base({ status: 'in_progress', progress: 100, startedAt: null, finishedAt: NOW, error: 'old error', summary: 'In progress' })
  const clean = normaliseEntry(dirty, { now: NOW })
  assert.equal(clean.progress, 99)
  assert.equal(clean.startedAt, NOW)
  assert.equal(clean.finishedAt, null)
  assert.equal(clean.error, null)
  assert.equal(clean.summary, 'In progress')
  assert.deepEqual(findEntryViolations(clean), [])
})

test('done Normalization: Fixed progress 100, clear error, and add now when finishedAt is missing', () => {
  const dirty = base({ status: 'done', progress: 50, finishedAt: null, error: 'old error', summary: 'Conclusion has been reached' })
  const clean = normaliseEntry(dirty, { now: NOW })
  assert.equal(clean.progress, 100)
  assert.equal(clean.finishedAt, NOW)
  assert.equal(clean.error, null)
  assert.equal(clean.summary, 'Conclusion has been reached')
  assert.deepEqual(findEntryViolations(clean), [])
})

test('blocked normalization: progress capped 99. When error is missing, use summary or covert copy.', () => {
  const dirty = base({ status: 'blocked', progress: 100, error: '   ', summary: 'upstreamsubtask blocked: T2' })
  const clean = normaliseEntry(dirty, { now: NOW })
  assert.equal(clean.progress, 99)
  assert.equal(clean.error, 'upstreamsubtask blocked: T2')
  assert.equal(clean.finishedAt, NOW)
  assert.deepEqual(findEntryViolations(clean), [])

  const bare = normaliseEntry(base({ status: 'blocked', progress: 100 }), { now: NOW })
  assert.equal(bare.error, BLOCKED_REASON_FALLBACK)
})

test('Normalization is idempotent and does not modify the input object', () => {
  const dirty = base({ status: 'pending', progress: 100, childId: 'child-x', error: 'old error' })
  const once = normaliseEntry(dirty, { now: NOW })
  const twice = normaliseEntry(once, { now: NOW })
  assert.deepEqual(once, twice)
  assert.equal(dirty.progress, 100)
  assert.equal(dirty.childId, 'child-x')

  const frozen = Object.freeze(base({ status: 'pending', progress: 80 }))
  const out = normaliseStatuses([frozen], { now: NOW })
  assert.equal(out.length, 1)
  assert.equal(frozen.progress, 80)
})

test('Illegal status items must report errors instead of being silently fixed.', () => {
  assert.throws(() => normaliseEntry(null), InvalidEntryError)
  assert.throws(() => normaliseEntry({ status: 'pending' }), InvalidEntryError)
  assert.throws(() => normaliseEntry({ subtaskId: 'T1', status: 'running' }), InvalidEntryError)
  assert.throws(() => normaliseEntry({ subtaskId: 'T1', status: 'pending' }, { now: Number.NaN }), StateMachineError)
})

/* ------------------------------------------------------------------ *
 * §3 Field writing after migration (including fail no longer forged 100%)
 * ------------------------------------------------------------------ */

test('start: progress 5, startedAt, clear childId/finishedAt/error', () => {
  const next = applyTransition(sample('pending'), { type: 'start' }, { now: NOW })
  assert.equal(next.status, 'in_progress')
  assert.equal(next.progress, START_PROGRESS)
  assert.equal(next.startedAt, NOW)
  assert.equal(next.childId, null)
  assert.equal(next.finishedAt, null)
  assert.equal(next.error, null)
  assert.equal(next.summary, '')
})

test('bind-child: only write childId and increase the progress, without reducing the existing progress', () => {
  const fresh = normaliseEntry(base({ status: 'in_progress', progress: 0, startedAt: NOW }), { now: NOW })
  const bound = applyTransition(fresh, { type: 'bind-child', childId: 'child-9' }, { now: NOW })
  assert.equal(bound.childId, 'child-9')
  assert.equal(bound.progress, ATTACH_PROGRESS)

  const later = applyTransition(sample('in_progress'), { type: 'bind-child', childId: 'child-9' }, { now: NOW })
  assert.equal(later.progress, 40)
})

test('report-progress: 100 can only be written by complete. If you report 100 directly, an error must be reported.', () => {
  const next = applyTransition(sample('in_progress'), { type: 'report-progress', progress: 99 }, { now: NOW })
  assert.equal(next.progress, 99)
  assert.throws(
    () => applyTransition(sample('in_progress'), { type: 'report-progress', progress: 100 }),
    (error: unknown) => error instanceof StateMachineError && error.code === 'INVALID_PROGRESS',
  )
  assert.throws(
    () => applyTransition(sample('pending'), { type: 'start', progress: 100 }),
    (error: unknown) => error instanceof StateMachineError && error.code === 'INVALID_PROGRESS',
  )
})

test('fail: blocked retains the real progress (capped at 99) and no longer fakes it to 100%', () => {
  const running = normaliseEntry(base({ status: 'in_progress', progress: 80, childId: 'c', startedAt: NOW }), { now: NOW })
  const failed = applyTransition(running, { type: 'fail', error: 'subagent exit code 1', summary: 'Compilation failed' }, { now: NOW + 5 })
  assert.equal(failed.status, 'blocked')
  assert.equal(failed.progress, 80)
  assert.equal(failed.childId, 'c')
  assert.equal(failed.startedAt, NOW)
  assert.equal(failed.finishedAt, NOW + 5)
  assert.equal(failed.error, 'subagent exit code 1')
  assert.equal(failed.summary, 'Compilation failed')
  assert.deepEqual(findEntryViolations(failed), [])

  assert.throws(
    () => applyTransition(running, { type: 'fail', error: '   ' }),
    (error: unknown) => error instanceof StateMachineError && error.code === 'MISSING_REASON',
  )
})

test('complete: progress 100, clear error, retain summary; repeat and complete idempotent', () => {
  const running = applyTransition(sample('in_progress'), { type: 'complete', summary: 'Complete' }, { now: NOW + 7 })
  assert.equal(running.status, 'done')
  assert.equal(running.progress, 100)
  assert.equal(running.finishedAt, NOW + 7)
  assert.equal(running.error, null)
  assert.equal(running.summary, 'Complete')

  const again = applyTransition(running, { type: 'complete', summary: 'Additional information' }, { now: NOW + 9 })
  assert.equal(again.progress, 100)
  assert.equal(again.finishedAt, NOW + 7)
  assert.equal(again.summary, 'Additional information')
  assert.deepEqual(findEntryViolations(again), [])
})

/* ------------------------------------------------------------------ *
 * §4 reset: any state returns to the same initial state, and the six accompanying fields All are cleared
 * ------------------------------------------------------------------ */

test('reset returns all four states to the same initial state', () => {
  const expected = normaliseEntry(base(), { now: NOW })
  for (const status of SUBTASK_STATUSES) {
    const reset = applyTransition(sample(status), { type: 'reset' }, { now: NOW })
    assert.deepEqual(reset, expected, `${status} Fields remain after reset`)
    assert.equal(reset.status, 'pending')
    assert.equal(reset.progress, 0)
    assert.equal(reset.childId, null)
    assert.equal(reset.startedAt, null)
    assert.equal(reset.finishedAt, null)
    assert.equal(reset.summary, '')
    assert.equal(reset.error, null)
  }
})

test('restart: Reset first and then start, without reusing the last childId/summary/error', () => {
  const restarted = applyTransition(sample('blocked'), { type: 'restart' }, { now: NOW + 30 })
  assert.equal(restarted.status, 'in_progress')
  assert.equal(restarted.progress, START_PROGRESS)
  assert.equal(restarted.childId, null)
  assert.equal(restarted.startedAt, NOW + 30)
  assert.equal(restarted.finishedAt, null)
  assert.equal(restarted.summary, '')
  assert.equal(restarted.error, null)
  assert.deepEqual(findEntryViolations(restarted), [])
})

/* ------------------------------------------------------------------ *
 * §5 plan level operations: The semantics of pause / resume / cancel are "only move what needs to be moved"
 * ------------------------------------------------------------------ */

function planFixture(): StatusEntry[] {
  return [
    withId(sample('pending'), 'T1'),
    withId(sample('in_progress'), 'T2'),
    withId(sample('blocked'), 'T3'),
    withId(sample('done'), 'T4'),
  ]
}

test('pause-round: only reset in_progress to zero, without erasing the fact of blocked/done', () => {
  const input = planFixture()
  const out = applyPlanOperation(input, 'pause-round', { now: NOW })
  assert.deepEqual(out[0], input[0])
  assert.equal(out[1].status, 'pending')
  assert.equal(out[1].progress, 0)
  assert.equal(out[1].childId, null)
  assert.equal(out[1].startedAt, null)
  assert.equal(out[1].finishedAt, null)
  assert.equal(out[1].summary, '')
  assert.equal(out[1].error, null)
  assert.deepEqual(out[2], input[2], 'blocked was mistakenly changed to pending')
  assert.deepEqual(out[3], input[3])

  const stats = computeStats(out)
  assert.equal(stats.inProgress, 0)
  assert.equal(stats.blocked, 1)
  assert.equal(stats.done, 1)
  assert.deepEqual(findStatusViolations(out), [])
  assert.deepEqual(findPhaseViolations('paused', out), [])
})

test('resume: blocked/in_progress is reset to pending, done is retained, and the count is no longer retained.', () => {
  const input = planFixture()
  const out = applyPlanOperation(input, 'resume', { now: NOW })
  assert.equal(out[0].status, 'pending')
  assert.equal(out[1].status, 'pending')
  assert.equal(out[2].status, 'pending')
  assert.equal(out[3].status, 'done')
  assert.equal(out[2].progress, 0)
  assert.equal(out[2].error, null)
  assert.equal(out[2].finishedAt, null)

  const stats = computeStats(out)
  assert.equal(stats.blocked, 0)
  assert.equal(stats.inProgress, 0)
  assert.equal(stats.pending, 3)
  assert.equal(stats.done, 1)
  assert.deepEqual(findStatusViolations(out), [])
})

test('cancel: only zero the running task, Cancel does not forge blocked', () => {
  const out = applyPlanOperation(planFixture(), 'cancel', { now: NOW })
  assert.equal(out[1].status, 'pending')
  assert.equal(out[2].status, 'blocked')
  assert.equal(out[3].status, 'done')
  assert.deepEqual(findStatusViolations(out), [])
  assert.deepEqual(findPhaseViolations('cancelled', out), [])
})

test('All plan level operations are idempotent and their products satisfy invariants', () => {
  for (const operation of PLAN_OPERATIONS) {
    const once = applyPlanOperation(planFixture(), operation, { now: NOW })
    const twice = applyPlanOperation(once, operation, { now: NOW })
    assert.deepEqual(findStatusViolations(once), [], `${operation} Product violates field rules`)
    assert.deepEqual(twice, once, `${operation} Not idempotent`)
  }
})

/* ------------------------------------------------------------------ *
 * §6 Invariant: stats / departments / phase must be consistent with the same statuses
 * ------------------------------------------------------------------ */

function statsFixture(): StatusEntry[] {
  return [
    withId(withDepartment(sample('done'), 'eng'), 'T1'),
    withId(withDepartment(sample('blocked'), 'eng'), 'T2'),
    withId(withDepartment(sample('in_progress'), 'qa'), 'T3'),
    withId(withDepartment(sample('pending'), 'qa'), 'T4'),
  ]
}

const DEPARTMENTS = [
  { id: 'eng', total: 2, done: 1, blocked: 1, inProgress: 0 },
  { id: 'qa', total: 2, done: 0, blocked: 0, inProgress: 1 },
]

test('stats are derived from the same statuses: correct values pass through, any field drift is caught', () => {
  const statuses = statsFixture()
  const stats = computeStats(statuses)
  assert.deepEqual(findStatsViolations(statuses, stats), [])
  assert.deepEqual(collectViolations({ statuses, stats, departments: DEPARTMENTS, phase: 'executing' }), [])

  const cases: Array<[Record<string, unknown>, string]> = [
    [{ ...stats, blocked: stats.blocked + 1 }, 'stats.blocked'],
    [{ ...stats, inProgress: 0 }, 'stats.inProgress'],
    [{ ...stats, done: 99 }, 'stats.done'],
    [{ ...stats, pending: 0 }, 'stats.pending'],
    [{ ...stats, total: 99 }, 'stats.total'],
    [{ ...stats, progress: stats.progress + 1 }, 'stats.progress'],
  ]
  for (const [broken, code] of cases) {
    const codes = findStatsViolations(statuses, broken).map((item) => item.code)
    assert.ok(codes.includes(code), `Expectation ${code}, actual ${codes.join(',')}`)
  }
})

test('stats must be equal to computeStats(statuses) item by item, and cannot be cachesnapshot (D1/D2/D4)', () => {
  const statuses = statsFixture()
  const stale = { total: 4, done: 1, blocked: 1, inProgress: 0, pending: 2, progress: 10 }
  const codes = findStatsViolations(statuses, stale).map((item) => item.code)
  assert.ok(codes.includes('stats.inProgress'))
  assert.ok(codes.includes('stats.pending'))
  assert.ok(codes.includes('stats.progress'))
  assert.deepEqual(findStatsViolations(statuses, computeStats(normaliseStatuses(statuses))), [])
})

test('Departments have the same origin as stats: any department count drift, additions and deletions of department are captured', () => {
  const statuses = statsFixture()
  assert.deepEqual(findDepartmentViolations(statuses, DEPARTMENTS), [])

  const wrong = DEPARTMENTS.map((item) => (item.id === 'qa' ? { ...item, inProgress: 0 } : item))
  assert.ok(findDepartmentViolations(statuses, wrong).some((item) => item.code === 'departments.inProgress'))
  assert.ok(
    findDepartmentViolations(statuses, [...DEPARTMENTS, { id: 'ops', total: 0, done: 0, blocked: 0, inProgress: 0 }]).some(
      (item) => item.code === 'departments.extra',
    ),
  )
  assert.ok(findDepartmentViolations(statuses, [DEPARTMENTS[0]]).some((item) => item.code === 'departments.missing'))
})

test('phase is compatible with the task set: settling on phase must not still have task running', () => {
  const allDone = [withId(sample('done'), 'T1'), withId(sample('done'), 'T2')]
  assert.deepEqual(findPhaseViolations('done', allDone), [])
  assert.deepEqual(findPhaseViolations('integrating', allDone), [])

  const running = statsFixture()
  assert.ok(findPhaseViolations('done', running).some((item) => item.code === 'phase.done'))
  for (const phase of ['paused', 'blocked', 'cancelled'] as const) {
    assert.ok(
      findPhaseViolations(phase, running).some((item) => item.code === 'phase.terminal.inProgress'),
      `${phase} Running task is not captured`,
    )
  }
  assert.ok(findPhaseViolations('pending', [withId(sample('done'), 'T1')]).some((item) => item.code === 'phase.pending'))
  assert.ok(findPhaseViolations('running', allDone).some((item) => item.code === 'phase.invalid'))
  assert.ok(findPhaseViolations('done', []).some((item) => item.code === 'phase.done.empty'))
})

test('planPhase is compatible with invariants for settled state sets', () => {
  const cases: StatusEntry[][] = [
    [withId(sample('done'), 'T1'), withId(sample('done'), 'T2')],
    [withId(sample('blocked'), 'T1'), withId(sample('pending'), 'T2')],
    [withId(sample('in_progress'), 'T1'), withId(sample('pending'), 'T2')],
    [withId(sample('pending'), 'T1')],
  ]
  for (const statuses of cases) {
    assert.deepEqual(findPhaseViolations(planPhase(statuses), statuses), [])
  }
  assert.equal(planPhase([withId(sample('done'), 'T1')]), 'integrating')
  assert.equal(planPhase([withId(sample('done'), 'T1')], true), 'done')
})

test('assertInvariants aggregates All violations and throws InvariantError', () => {
  const statuses = statsFixture()
  const dirty = { ...computeStats(statuses), done: 99 }
  assert.throws(
    () => assertInvariants({ statuses, stats: dirty, departments: DEPARTMENTS, phase: 'done' }),
    (error: unknown) =>
      error instanceof InvariantError &&
      error.violations.some((item) => item.code === 'stats.done') &&
      error.violations.some((item) => item.code === 'phase.done') &&
      error.message.includes('stats.done'),
  )
})

/* ------------------------------------------------------------------ *
 * §7 planphase state machine
 * ------------------------------------------------------------------ */

test('phase main path: pending → planning → executing → paused → executing → blocked → integrating → done', () => {
  let phase: PlanPhase = 'pending'
  phase = applyPhaseEvent(phase, 'defer')
  assert.equal(phase, 'planning')
  phase = applyPhaseEvent(phase, 'dispatch')
  assert.equal(phase, 'executing')
  phase = applyPhaseEvent(phase, 'round-paused')
  assert.equal(phase, 'paused')
  phase = applyPhaseEvent(phase, 'dispatch')
  assert.equal(phase, 'executing')
  phase = applyPhaseEvent(phase, 'round-blocked')
  assert.equal(phase, 'blocked')
  phase = applyPhaseEvent(phase, 'dispatch')
  assert.equal(phase, 'executing')
  phase = applyPhaseEvent(phase, 'round-completed')
  assert.equal(phase, 'integrating')
  phase = applyPhaseEvent(phase, 'result-written')
  assert.equal(phase, 'done')
})

test('Phase bypass: Cancel, downgrade, manual completion of All, final state closure', () => {
  for (const phase of ['pending', 'planning', 'executing', 'paused', 'blocked', 'integrating'] as const) {
    assert.equal(applyPhaseEvent(phase, 'cancel'), 'cancelled')
  }
  assert.equal(applyPhaseEvent('pending', 'degrade'), 'degraded')
  assert.equal(applyPhaseEvent('planning', 'degrade'), 'degraded')
  assert.equal(applyPhaseEvent('executing', 'manual-completed-all'), 'integrating')
  assert.equal(applyPhaseEvent('blocked', 'manual-completed-all'), 'integrating')
  assert.equal(applyPhaseEvent('integrating', 'result-written'), 'done')

  assert.deepEqual(allowedPhaseEvents('done'), [])
  assert.deepEqual(allowedPhaseEvents('cancelled'), [])
  assert.deepEqual(allowedPhaseEvents('degraded'), [])
  for (const phase of ['done', 'cancelled', 'degraded'] as const) {
    assert.throws(() => applyPhaseEvent(phase, 'dispatch'), IllegalPhaseTransitionError)
  }
  assert.throws(() => applyPhaseEvent('executing', 'result-written'), IllegalPhaseTransitionError)
})

test('The phase matrix covers 9 phase × 9 events, and there is no third result', () => {
  let legal = 0
  for (const phase of PLAN_PHASES) {
    for (const event of PLAN_PHASE_EVENTS) {
      try {
        const next = applyPhaseEvent(phase, event)
        legal += 1
        assert.ok(isPlanPhase(next), `phase migration produced illegal phase:${String(next)}`)
      } catch (error) {
        assert.ok(
          error instanceof IllegalPhaseTransitionError,
          `${phase} × ${event} A non-contract error was thrown:${error instanceof Error ? error.message : String(error)}`,
        )
      }
    }
  }
  const allowedTotal = PLAN_PHASES.reduce((sum, phase) => sum + allowedPhaseEvents(phase).length, 0)
  assert.equal(legal, allowedTotal)
})

test('Phase input verification: Unknown phase/event clearly reports an error', () => {
  assert.throws(
    () => applyPhaseEvent('running', 'dispatch'),
    (error: unknown) => error instanceof StateMachineError && error.code === 'INVALID_PHASE',
  )
  assert.throws(
    () => applyPhaseEvent('pending', 'launch'),
    (error: unknown) => error instanceof StateMachineError && error.code === 'INVALID_PHASE_EVENT',
  )
  assert.equal(isSubtaskStatus('pending'), true)
  assert.equal(isSubtaskStatus('running'), false)
})

/* ------------------------------------------------------------------ *
 * §8 directly reproduces the three real defect inputs of T2
 * ------------------------------------------------------------------ */

test('D3 fork: budget-suspended pending+progress=100+childId is normalized and intercepted by assertions', () => {
  const dirty = base({
    status: 'pending',
    progress: 100,
    childId: 'child-hang',
    startedAt: NOW,
    finishedAt: null,
    summary: '',
    error: 'The budget for this round has been exhausted, waiting for continuation',
  })
  const codes = findEntryViolations(dirty).map((item) => item.code)
  assert.ok(codes.includes('pending.progress'))
  assert.ok(codes.includes('pending.childId'))
  assert.ok(codes.includes('pending.startedAt'))
  assert.ok(codes.includes('pending.error'))

  const clean = normaliseEntry(dirty, { now: NOW })
  const stats = computeStats([clean])
  assert.equal(clean.progress, 0)
  assert.equal(clean.childId, null)
  assert.equal(stats.progress, 0)
  assert.equal(stats.done, 0)
  assert.deepEqual(collectViolations({ statuses: [clean], stats, phase: 'paused' }), [])
})

test('D4 re-enactment: The blocked count must return to zero after resume, and the in_progress field is not allowed to remain.', () => {
  const before = [withId(sample('blocked'), 'T1'), withId(sample('blocked'), 'T2')]
  assert.equal(computeStats(before).blocked, 2)

  const after = applyPlanOperation(before, 'resume', { now: NOW })
  const stats = computeStats(after)
  assert.equal(stats.blocked, 0)
  assert.equal(stats.inProgress, 0)
  assert.equal(stats.pending, 2)
  assert.deepEqual(findStatusViolations(after), [])
  assert.deepEqual(collectViolations({ statuses: after, stats, phase: 'executing' }), [])
})

test('D1/D2 rendition: mid-wave status and derived stats can only come from the same array', () => {
  const statuses = [
    withId(sample('done'), 'T1'),
    withId(sample('done'), 'T2'),
    withId({ ...sample('in_progress'), progress: 10 }, 'T3'),
  ]
  const stats = computeStats(statuses)
  assert.deepEqual(stats, { total: 3, done: 2, blocked: 0, inProgress: 1, pending: 0, progress: 70 })
  assert.deepEqual(collectViolations({ statuses, stats, phase: 'executing' }), [])

  const snapshot = { total: 3, done: 1, blocked: 0, inProgress: 0, pending: 2, progress: 33 }
  assert.ok(findStatsViolations(statuses, snapshot).length >= 3)
})

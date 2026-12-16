/*
 * dsh-workplan — subtask state machine, reset semantics and invariants (single source of truth design)
 *
 * Design rules (see docs/state-machine-design.md for details):
 *
 *  1. `statuses[]` is the only fact: status, progress, timestamp, childId,
 *     Summary and errors only exist here.
 *  2. `stats` / `departments` are always derived values: they can only be calculated from the same statuses snapshot.
 *     cache is not allowed and accumulation elsewhere is not allowed (root cause of T2 defect D1/D2/D4).
 *  3. `phase` is a life cycle state that is only changed by events (PLAN_PHASE_EVENTS table); it cannot be changed by
 *     The serialization layer can be rewritten "conveniently" and must not be overridden unconditionally with planPhase().
 *  4. Any write must go through the migration function of this module; the status is written together with the accompanying fields to avoid
 *     `pending + progress=100 + childId` This kind of contradictory combination.
 *  5. Reset = return to initial state: progress/childId/startedAt/finishedAt/ must be cleared at the same time
 *     summary/error six accompanying fields.
 *  6. Normalize is only used to read historical/external data; assert is used to compare with after writing.
 *     before issuance. The order is fixed to "normalize first, then assert", otherwise old data will be falsely reported.
 *
 * This file is a pure function module, not dependency runtime/client, making it easy to be reused with test by either side.
 */

/** Four legal states of subtasks. The order is the display order of UI. */
export const SUBTASK_STATUSES = ['pending', 'in_progress', 'done', 'blocked'] as const
export type SubtaskStatus = (typeof SUBTASK_STATUSES)[number]

/** The nine valid phase lifecycles of plan (consistent with the nine values of docs/status-grouping-ia.md). */
export const PLAN_PHASES = [
  'pending',
  'planning',
  'executing',
  'integrating',
  'paused',
  'blocked',
  'degraded',
  'cancelled',
  'done',
] as const
export type PlanPhase = (typeof PLAN_PHASES)[number]

/** Progress when first started (following 1.4.x behavior: give 5% first, then to 10% after subagent is bound). */
export const START_PROGRESS = 5
/** subagent Progress after successful binding. */
export const ATTACH_PROGRESS = 10
/** Covert copy when blocked without any readable reason (guaranteeing the invariant "there must be a reason for being blocked"). */
export const BLOCKED_REASON_FALLBACK = 'Blocked (undocumented reason)'

const STATUS_SET: ReadonlySet<string> = new Set<string>(SUBTASK_STATUSES)
const PHASE_SET: ReadonlySet<string> = new Set<string>(PLAN_PHASES)

export function isSubtaskStatus(value: unknown): value is SubtaskStatus {
  return typeof value === 'string' && STATUS_SET.has(value)
}

export function isPlanPhase(value: unknown): value is PlanPhase {
  return typeof value === 'string' && PHASE_SET.has(value)
}

/**
 * The canonical form of a subtask.
 *
 * Allows carrying additional fields (stageId/title/department/role/evidence...), migration and normalization
 * It will be retained as is to prevent the state layer from becoming the second source of truth for the schema.
 */
export interface StatusEntry {
  subtaskId: string
  status: SubtaskStatus
  progress: number
  childId: string | null
  startedAt: number | null
  finishedAt: number | null
  summary: string
  error: string | null
  [extra: string]: unknown
}

export interface TransitionOptions {
  /** injection "current time", test and playback must be passed in explicitly to ensure OK consistency. */
  now?: number
}

export class StateMachineError extends Error {
  readonly code: string

  constructor(message: string, code: string) {
    super(message)
    this.name = 'StateMachineError'
    this.code = code
  }
}

export class InvalidEntryError extends StateMachineError {
  constructor(message: string) {
    super(message, 'INVALID_ENTRY')
    this.name = 'InvalidEntryError'
  }
}

export class IllegalTransitionError extends StateMachineError {
  readonly subtaskId: string
  readonly from: SubtaskStatus
  readonly action: TransitionType

  constructor(subtaskId: string, from: SubtaskStatus, action: TransitionType, allowed: readonly SubtaskStatus[]) {
    const allowedText = allowed.length > 0 ? allowed.join(' / ') : 'None'
    super(
      `subtask ${subtaskId} Currently ${from}, execution is not allowed ${action}(Allowed source status:${allowedText}）`,
      'ILLEGAL_TRANSITION',
    )
    this.name = 'IllegalTransitionError'
    this.subtaskId = subtaskId
    this.from = from
    this.action = action
  }
}

export class IllegalPhaseTransitionError extends StateMachineError {
  readonly phase: PlanPhase
  readonly event: PlanPhaseEvent

  constructor(phase: PlanPhase, event: PlanPhaseEvent) {
    super(`planphase ${phase} Not accepting events ${event}`, 'ILLEGAL_PHASE_TRANSITION')
    this.name = 'IllegalPhaseTransitionError'
    this.phase = phase
    this.event = event
  }
}

export interface InvariantViolation {
  /** Stable machine-readable code, such as `pending.progress`, `stats.blocked`. */
  code: string
  subtaskId: string | null
  detail: string
}

export class InvariantError extends StateMachineError {
  readonly violations: InvariantViolation[]

  constructor(violations: InvariantViolation[]) {
    const head = violations
      .slice(0, 8)
      .map((item) => `${item.code}${item.subtaskId ? `(${item.subtaskId})` : ''}: ${item.detail}`)
      .join('；')
    super(`state invariant is broken (${violations.length} Office):${head}`, 'INVARIANT_VIOLATION')
    this.name = 'InvariantError'
    this.violations = violations
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function clampProgress(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.min(max, Math.max(0, Math.round(value)))
}

function textOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function nonEmptyText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

function childIdOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

function timestampOrNull(value: unknown): number | null {
  return isTimestamp(value) ? value : null
}

/**
 * Normalize any input to a canonical form.
 *
 * This function only does "repair" and does not do "verification": it will converge historical dirty data into legal combinations.
 * For use by the read/playback path; the write path should use applyTransition, which ensures that the input is legal.
 *
 * Repair rules (one-to-one correspondence with design documentation §3.1):
 *  - pending: Clear the six accompanying fields of All;
 *  - in_progress: The progress is capped at 99, cleared finishedAt/error, and if startedAt is missing, now will be added;
 *  - done: The progress is fixed at 100, error is cleared, and now is added when finishedAt is missing;
 *  - blocked: The progress is capped at 99. If finishedAt is missing, now will be added. If error is missing, summary will be used.
 */
export function normaliseEntry(entry: unknown, options?: TransitionOptions): StatusEntry {
  if (!isRecord(entry)) throw new InvalidEntryError('Status items must be objects')
  const subtaskId = typeof entry.subtaskId === 'string' ? entry.subtaskId.trim() : ''
  if (!subtaskId) throw new InvalidEntryError('subtaskId must be a non-empty string')
  if (!isSubtaskStatus(entry.status)) {
    throw new InvalidEntryError(`subtask ${subtaskId} The status is illegal:${String(entry.status)}`)
  }
  const now = options?.now ?? Date.now()
  if (!isTimestamp(now)) throw new StateMachineError('now must be a finite number', 'INVALID_TIMESTAMP')
  const status = entry.status
  const canonical: StatusEntry = {
    ...entry,
    subtaskId,
    status,
    progress: clampProgress(entry.progress, 100),
    childId: childIdOrNull(entry.childId),
    startedAt: timestampOrNull(entry.startedAt),
    finishedAt: timestampOrNull(entry.finishedAt),
    summary: textOrEmpty(entry.summary),
    error: nonEmptyText(entry.error),
  }

  switch (status) {
    case 'pending':
      canonical.progress = 0
      canonical.childId = null
      canonical.startedAt = null
      canonical.finishedAt = null
      canonical.summary = ''
      canonical.error = null
      break
    case 'in_progress':
      canonical.progress = Math.min(canonical.progress, 99)
      canonical.finishedAt = null
      canonical.error = null
      canonical.startedAt = canonical.startedAt ?? now
      break
    case 'done':
      canonical.progress = 100
      canonical.error = null
      canonical.finishedAt = canonical.finishedAt ?? now
      break
    case 'blocked':
      canonical.progress = Math.min(canonical.progress, 99)
      canonical.finishedAt = canonical.finishedAt ?? now
      canonical.error = canonical.error ?? nonEmptyText(canonical.summary) ?? BLOCKED_REASON_FALLBACK
      break
  }

  return canonical
}

export function normaliseStatuses(statuses: readonly unknown[], options?: TransitionOptions): StatusEntry[] {
  if (!Array.isArray(statuses)) {
    throw new StateMachineError('statuses must be an array', 'INVALID_STATUSES')
  }
  return statuses.map((entry) => normaliseEntry(entry, options))
}

/** migration action. Each action can only start from a specific state (see ALLOWED_TRANSITIONS). */
export type TransitionType =
  | 'start'
  | 'bind-child'
  | 'report-progress'
  | 'complete'
  | 'fail'
  | 'reset'
  | 'restart'

export const TRANSITION_TYPES = [
  'start',
  'bind-child',
  'report-progress',
  'complete',
  'fail',
  'reset',
  'restart',
] as const satisfies readonly TransitionType[]

export type Transition =
  | { type: 'start'; progress?: number; at?: number }
  | { type: 'bind-child'; childId: string; progress?: number }
  | { type: 'report-progress'; progress: number }
  | { type: 'complete'; summary?: string; at?: number }
  | { type: 'fail'; error: string; summary?: string; at?: number }
  | { type: 'reset' }
  | { type: 'restart'; progress?: number; at?: number }

/**
 * Legal origin state table (the only implementation point of the migration matrix).
 *
 *  - `start`: Only pending can be started; blocked/done must be reset/restarted first.
 *  - `bind-child`: Only running task can bind subagent.
 *  - `report-progress`: Only running task can report progress; 100% can only be written by complete.
 *  - `complete`: running or repeated completion (idempotent supplementary summary); do not directly reopen the completed task.
 *  - `fail`: pending (main agent discards it directly) / in progress / repeatedly blocked.
 *  - `reset`: All four states can be returned to the initial state (idempotent).
 *  - `restart`: All four states can be reset and restarted immediately.
 */
const ALLOWED_TRANSITIONS: Readonly<Record<TransitionType, readonly SubtaskStatus[]>> = {
  start: ['pending'],
  'bind-child': ['in_progress'],
  'report-progress': ['in_progress'],
  complete: ['in_progress', 'done'],
  fail: ['pending', 'in_progress', 'blocked'],
  reset: ['pending', 'in_progress', 'done', 'blocked'],
  restart: ['pending', 'in_progress', 'done', 'blocked'],
}

export function allowedSourceStatuses(type: TransitionType): readonly SubtaskStatus[] {
  return ALLOWED_TRANSITIONS[type]
}

function requireProgress(value: unknown, fallback: number): number {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 99) {
    throw new StateMachineError(
      `progress must be an integer between 0-99 (100 only belongs to done), receive ${String(value)}`,
      'INVALID_PROGRESS',
    )
  }
  return value
}

function requireTimestamp(value: unknown, fallback: number): number {
  if (value === undefined) return fallback
  if (!isTimestamp(value)) {
    throw new StateMachineError(`timestamp must be a finite number, received ${String(value)}`, 'INVALID_TIMESTAMP')
  }
  return value
}

function requireChildId(value: unknown): string {
  const id = typeof value === 'string' ? value.trim() : ''
  if (!id) throw new StateMachineError('childId must be a non-empty string', 'INVALID_CHILD_ID')
  return id
}

function requireReason(value: unknown): string {
  const reason = nonEmptyText(value)
  if (!reason) throw new StateMachineError('fail must give a non-empty error reason', 'MISSING_REASON')
  return reason
}

function startEntry(source: StatusEntry, progress: number, at: number): StatusEntry {
  return {
    ...source,
    status: 'in_progress',
    progress,
    childId: null,
    startedAt: at,
    finishedAt: null,
    summary: '',
    error: null,
  }
}

function resetEntry(source: StatusEntry): StatusEntry {
  return {
    ...source,
    status: 'pending',
    progress: 0,
    childId: null,
    startedAt: null,
    finishedAt: null,
    summary: '',
    error: null,
  }
}

function completeEntry(source: StatusEntry, summary: string | undefined, finishedAt: number): StatusEntry {
  if (summary !== undefined && typeof summary !== 'string') {
    throw new StateMachineError('summary of complete must be a string', 'INVALID_TEXT')
  }
  return {
    ...source,
    status: 'done',
    progress: 100,
    finishedAt,
    error: null,
    summary: summary === undefined ? source.summary : summary,
  }
}

function failEntry(source: StatusEntry, error: string, summary: string | undefined, finishedAt: number): StatusEntry {
  if (summary !== undefined && typeof summary !== 'string') {
    throw new StateMachineError('The summary of fail must be a string', 'INVALID_TEXT')
  }
  return {
    ...source,
    status: 'blocked',
    progress: Math.min(source.progress, 99),
    finishedAt,
    error: requireReason(error),
    summary: summary === undefined ? source.summary : summary,
  }
}

/**
 * Perform a state migration. The input must be a legal status item (if it is not legal, an InvalidEntryError will be thrown),
 * An IllegalTransitionError will be thrown if the migration itself is illegal - both must be treated as contract errors by the caller,
 * Instead of swallowing it silently.
 */
export function applyTransition(entry: unknown, transition: Transition, options?: TransitionOptions): StatusEntry {
  if (!isRecord(transition) || !isTransitionType(transition.type)) {
    throw new StateMachineError(`Unknown migration action:${String((transition as { type?: unknown })?.type)}`, 'INVALID_TRANSITION')
  }
  const now = options?.now ?? Date.now()
  const source = normaliseEntry(entry, { now })
  const allowed = ALLOWED_TRANSITIONS[transition.type]
  if (!allowed.includes(source.status)) {
    throw new IllegalTransitionError(source.subtaskId, source.status, transition.type, allowed)
  }

  let next: StatusEntry
  switch (transition.type) {
    case 'start':
      next = startEntry(source, requireProgress(transition.progress, START_PROGRESS), requireTimestamp(transition.at, now))
      break
    case 'bind-child':
      next = {
        ...source,
        childId: requireChildId(transition.childId),
        progress: Math.max(source.progress, requireProgress(transition.progress, ATTACH_PROGRESS)),
      }
      break
    case 'report-progress':
      next = { ...source, progress: requireProgress(transition.progress, source.progress) }
      break
    case 'complete':
      next = completeEntry(source, transition.summary, requireTimestamp(transition.at, source.finishedAt ?? now))
      break
    case 'fail':
      next = failEntry(source, transition.error, transition.summary, requireTimestamp(transition.at, source.finishedAt ?? now))
      break
    case 'reset':
      next = resetEntry(source)
      break
    case 'restart': {
      const at = requireTimestamp(transition.at, now)
      next = startEntry(resetEntry(source), requireProgress(transition.progress, START_PROGRESS), at)
      break
    }
  }

  return normaliseEntry(next, { now })
}

function isTransitionType(value: unknown): value is TransitionType {
  return typeof value === 'string' && (TRANSITION_TYPES as readonly string[]).includes(value)
}

/**
 * plan-level operation: atomically bring a set of task into a certain semantic state at one time.
 *
 * The difference from a single task migration: these operations express the product semantics of "end of round/continuation/Cancel",
 * Entrances must be unified, and handwritten map changes in runtime are prohibited (the root cause of T2 defect D3).
 *
 *  - `pause-round`: end of budget slicing. Only zero out in_progress as pending;
 *    Keep blocked/done/pending as is (1.4.x will also wash blocked into pending,
 *    The fact of losing "blocked" belongs to semantics regression).
 *  - `resume`: reset before continuing. blocked/in_progress → pending; done/pending reserved.
 *  - `cancel`: Cancel. Only the running task is reset to zero, unstarted/completed are left as they are;
 *    Cancel is the conclusion of plan level, do not fake task as blocked.
 *  - `normalise`: only normalizes, does not change semantics (used when reading old data).
 */
export type PlanOperation = 'pause-round' | 'resume' | 'cancel' | 'normalise'

export const PLAN_OPERATIONS = ['pause-round', 'resume', 'cancel', 'normalise'] as const satisfies readonly PlanOperation[]

export function applyPlanOperation(
  statuses: readonly unknown[],
  operation: PlanOperation,
  options?: TransitionOptions,
): StatusEntry[] {
  if (!Array.isArray(statuses)) {
    throw new StateMachineError('statuses must be an array', 'INVALID_STATUSES')
  }
  const now = options?.now ?? Date.now()
  return statuses.map((entry) => {
    const current = normaliseEntry(entry, { now })
    switch (operation) {
      case 'pause-round':
      case 'cancel':
        return current.status === 'in_progress' ? resetEntry(current) : current
      case 'resume':
        return current.status === 'blocked' || current.status === 'in_progress' ? resetEntry(current) : current
      case 'normalise':
        return current
      default:
        throw new StateMachineError(`Unknown plan level operation:${String(operation)}`, 'INVALID_PLAN_OPERATION')
    }
  })
}

/* ------------------------------------------------------------------ *
 * Invariant: can be directly asserted by test and CI, and cannot be judged manually by dependency
 * ------------------------------------------------------------------ */

function violation(code: string, subtaskId: string | null, detail: string): InvariantViolation {
  return { code, subtaskId, detail }
}

/**
 * Check a combination of fields for a single status item.
 *
 * There is a deliberate lack of normalization here: the invariant must detect that the writer made a mistake, rather than cover it up for the writer.
 */
export function findEntryViolations(entry: unknown): InvariantViolation[] {
  if (!isRecord(entry)) return [violation('entry.type', null, 'Status items must be objects')]

  const violations: InvariantViolation[] = []
  const subtaskId = typeof entry.subtaskId === 'string' && entry.subtaskId.trim() !== '' ? entry.subtaskId : null
  const add = (code: string, detail: string): void => {
    violations.push(violation(code, subtaskId, detail))
  }

  if (!subtaskId) add('subtask.id', `subtaskId must be a non-empty string (received ${JSON.stringify(entry.subtaskId)}）`)
  if (!isSubtaskStatus(entry.status)) {
    add('status.invalid', `status must be ${SUBTASK_STATUSES.join(' / ')} one (received ${JSON.stringify(entry.status)}）`)
    return violations
  }
  const status = entry.status

  const progress = entry.progress
  if (typeof progress !== 'number' || !Number.isInteger(progress) || progress < 0 || progress > 100) {
    add('progress.invalid', `progress must be an integer from 0-100 (received ${JSON.stringify(progress)}）`)
  }
  const progressIsInt = typeof progress === 'number' && Number.isInteger(progress)

  const childId = entry.childId
  if (!(childId === null || (typeof childId === 'string' && childId !== ''))) {
    add('childId.invalid', `childId must be null or a non-empty string (received ${JSON.stringify(childId)}）`)
  }

  const startedAt = entry.startedAt
  if (!(startedAt === null || isTimestamp(startedAt))) {
    add('startedAt.invalid', `startedAt must be null or a finite number (received ${JSON.stringify(startedAt)}）`)
  }
  const finishedAt = entry.finishedAt
  if (!(finishedAt === null || isTimestamp(finishedAt))) {
    add('finishedAt.invalid', `finishedAt must be null or a finite number (received ${JSON.stringify(finishedAt)}）`)
  }

  const summary = entry.summary
  if (typeof summary !== 'string') {
    add('summary.invalid', `summary must be a string (received ${JSON.stringify(summary)}）`)
  }

  const error = entry.error
  if (!(error === null || typeof error === 'string')) {
    add('error.invalid', `error must be null or a string (received ${JSON.stringify(error)}）`)
  }

  switch (status) {
    case 'pending':
      if (progressIsInt && progress !== 0) add('pending.progress', `progress of pending must be 0 (received ${progress}）`)
      if (childId !== null) add('pending.childId', 'pending must not carry childId')
      if (startedAt !== null) add('pending.startedAt', 'pending must not carry startedAt')
      if (finishedAt !== null) add('pending.finishedAt', 'pending must not carry finishedAt')
      if (summary !== '') add('pending.summary', 'summary of pending must be empty')
      if (error !== null) add('pending.error', 'pending must not carry error (the reason for this round belongs to plan level, not task)')
      break
    case 'in_progress':
      if (progressIsInt && progress > 99) add('in_progress.progress', `The progress of in_progress must not exceed 99 (received ${progress}）`)
      if (finishedAt !== null) add('in_progress.finishedAt', 'in_progress must not carry finishedAt')
      if (error !== null) add('in_progress.error', 'in_progress must not carry error')
      if (!isTimestamp(startedAt)) add('in_progress.startedAt', 'in_progress must carry startedAt')
      break
    case 'done':
      if (progressIsInt && progress !== 100) add('done.progress', `progress of done must be 100 (received ${progress}）`)
      if (!isTimestamp(finishedAt)) add('done.finishedAt', 'done must carry finishedAt')
      if (error !== null) add('done.error', 'done must not carry error')
      break
    case 'blocked':
      if (progressIsInt && progress > 99) add('blocked.progress', `progress of blocked must not exceed 99 (received ${progress}）`)
      if (!isTimestamp(finishedAt)) add('blocked.finishedAt', 'blocked must carry finishedAt')
      if (typeof error !== 'string' || error.trim() === '') add('blocked.error', 'blocked must carry a non-empty error reason')
      break
  }

  return violations
}

/** Check the entire set of status items: per-rule + subtaskId unique. */
export function findStatusViolations(statuses: unknown): InvariantViolation[] {
  if (!Array.isArray(statuses)) return [violation('statuses.type', null, 'statuses must be an array')]
  const violations: InvariantViolation[] = []
  const seen = new Set<string>()
  for (const entry of statuses) {
    violations.push(...findEntryViolations(entry))
    if (isRecord(entry) && typeof entry.subtaskId === 'string' && entry.subtaskId.trim() !== '') {
      if (seen.has(entry.subtaskId)) {
        violations.push(violation('subtask.duplicate', entry.subtaskId, `subtaskId Duplicate:${entry.subtaskId}`))
      } else {
        seen.add(entry.subtaskId)
      }
    }
  }
  return violations
}

interface Counts {
  total: number
  done: number
  blocked: number
  inProgress: number
  pending: number
  progress: number
}

/**
 * Standalone implementation of counting (does not call computeStats).
 *
 * It is the "second implementation" of invariants and is used to prove that the stats issued by the runtime are indeed equal to
 * Derived results of the same statuses; the two implementation algorithms must be consistent, otherwise test will fail.
 */
function countStatuses(statuses: readonly unknown[]): Counts {
  let done = 0
  let blocked = 0
  let inProgress = 0
  let pending = 0
  let sum = 0
  for (const entry of statuses) {
    if (!isRecord(entry)) continue
    if (entry.status === 'done') done += 1
    else if (entry.status === 'blocked') blocked += 1
    else if (entry.status === 'in_progress') inProgress += 1
    else if (entry.status === 'pending') pending += 1
    const value = typeof entry.progress === 'number' && Number.isFinite(entry.progress) ? entry.progress : 0
    sum += value
  }
  const total = statuses.length
  return {
    total,
    done,
    blocked,
    inProgress,
    pending,
    progress: total === 0 ? 0 : Math.round(sum / total),
  }
}

/** Verify that stats are completely derived from the same statuses (machine gate of D1/D2/D4). */
export function findStatsViolations(statuses: unknown, stats: unknown): InvariantViolation[] {
  const list = Array.isArray(statuses) ? statuses : []
  const expected = countStatuses(list)
  if (!isRecord(stats)) return [violation('stats.type', null, 'stats must be an object')]

  const violations: InvariantViolation[] = []
  const fields = ['total', 'done', 'blocked', 'inProgress', 'pending', 'progress'] as const
  for (const field of fields) {
    const actual = stats[field]
    if (actual !== expected[field]) {
      violations.push(
        violation(
          `stats.${field}`,
          null,
          `stats.${field} = ${JSON.stringify(actual)}, but the statuses derived value is ${expected[field]}`,
        ),
      )
    }
  }
  return violations
}

interface DepartmentAggregate {
  total: number
  done: number
  blocked: number
  inProgress: number
}

/**
 * Verify that departments are consistent with the same statuses.
 *
 * The semantics are consistent with serialisePlan: pending does not count towards any department count, but does count towards total.
 */
export function findDepartmentViolations(statuses: unknown, departments: unknown): InvariantViolation[] {
  if (!Array.isArray(statuses)) return [violation('statuses.type', null, 'statuses must be an array')]
  if (!Array.isArray(departments)) return [violation('departments.type', null, 'departments must be an array')]

  const expected = new Map<string, DepartmentAggregate>()
  for (const entry of statuses) {
    if (!isRecord(entry)) continue
    const key = typeof entry.department === 'string' && entry.department !== '' ? entry.department : ''
    const aggregate = expected.get(key) ?? { total: 0, done: 0, blocked: 0, inProgress: 0 }
    aggregate.total += 1
    if (entry.status === 'done') aggregate.done += 1
    else if (entry.status === 'blocked') aggregate.blocked += 1
    else if (entry.status === 'in_progress') aggregate.inProgress += 1
    expected.set(key, aggregate)
  }

  const violations: InvariantViolation[] = []
  const seen = new Set<string>()
  for (const item of departments) {
    if (!isRecord(item)) {
      violations.push(violation('departments.item', null, 'department entry must be an object'))
      continue
    }
    const id = typeof item.id === 'string' ? item.id : ''
    seen.add(id)
    const want = expected.get(id)
    if (!want) {
      violations.push(violation('departments.extra', null, `department ${JSON.stringify(item.id)} does not exist in statuses`))
      continue
    }
    for (const field of ['total', 'done', 'blocked', 'inProgress'] as const) {
      if (item[field] !== want[field]) {
        violations.push(
          violation(
            `departments.${field}`,
            null,
            `department ${id} of ${field} = ${JSON.stringify(item[field])}, but the statuses derived value is ${want[field]}`,
          ),
        )
      }
    }
  }
  for (const id of expected.keys()) {
    if (!seen.has(id)) {
      violations.push(violation('departments.missing', null, `department in statuses ${JSON.stringify(id)} does not appear in departments`))
    }
  }
  return violations
}

/**
 * Verify whether the planphase and task sets are compatible:
 *  - done / integrating: unfinished task is not allowed;
 *  - paused / blocked
 *  - pending: No existing task is allowed to leave the initial state.
 */
export function findPhaseViolations(phase: unknown, statuses: unknown): InvariantViolation[] {
  if (!isPlanPhase(phase)) return [violation('phase.invalid', null, `Unknown planphase:${JSON.stringify(phase)}`)]
  const list = Array.isArray(statuses) ? statuses : []
  const counts = countStatuses(list)
  const violations: InvariantViolation[] = []

  if (phase === 'done' || phase === 'integrating') {
    if (counts.total === 0) violations.push(violation('phase.done.empty', null, `${phase} phase should not be empty plan`))
    if (counts.done !== counts.total) {
      violations.push(
        violation('phase.done', null, `${phase} phase still has ${counts.total - counts.done} task is not completed`),
      )
    }
  }
  if (phase === 'paused' || phase === 'blocked' || phase === 'cancelled') {
    if (counts.inProgress !== 0) {
      violations.push(violation('phase.terminal.inProgress', null, `${phase} phase still has ${counts.inProgress} task is running`))
    }
  }
  if (phase === 'pending' && counts.done + counts.inProgress + counts.blocked !== 0) {
    violations.push(violation('phase.pending', null, 'pending phase does not allow started/completed/blocked task'))
  }
  return violations
}

export interface InvariantInput {
  statuses: unknown
  stats?: unknown
  departments?: unknown
  phase?: unknown
}

/** Summarizes all enabled invariant checks; an empty array means All passed. */
export function collectViolations(input: InvariantInput): InvariantViolation[] {
  const violations = findStatusViolations(input.statuses)
  if (input.stats !== undefined) violations.push(...findStatsViolations(input.statuses, input.stats))
  if (input.departments !== undefined) violations.push(...findDepartmentViolations(input.statuses, input.departments))
  if (input.phase !== undefined) violations.push(...findPhaseViolations(input.phase, input.statuses))
  return violations
}

/** Asserts all enabled invariants; failure throws an InvariantError with a full list of violations. */
export function assertInvariants(input: InvariantInput): void {
  const violations = collectViolations(input)
  if (violations.length > 0) throw new InvariantError(violations)
}

/* ------------------------------------------------------------------ *
 * planphase (phase) state machine
 * ------------------------------------------------------------------ */

/** planphase event. The naming corresponds to the entry path of the runtime. */
export type PlanPhaseEvent =
  | 'defer' // Delay dispatch in plan mode: pending → planning
  | 'dispatch' // Start a round of execution: pending/planning/paused/blocked → executing
  | 'round-paused' // Budget slicing ends: executing → paused
  | 'round-blocked' // This round, task was blocked and has been settled: executing → blocked
  | 'round-completed' // This round is all completed but the results are not written: executing → integrating
  | 'manual-completed-all' // main agent Manually complete the last item: executing/blocked → integrating
  | 'result-written' // Result message has been written: integrating → done
  | 'cancel' // Any Cancelphase → canceled
  | 'degrade' // plan cannot be generated: pending/planning → degraded

export const PLAN_PHASE_EVENTS = [
  'defer',
  'dispatch',
  'round-paused',
  'round-blocked',
  'round-completed',
  'manual-completed-all',
  'result-written',
  'cancel',
  'degrade',
] as const satisfies readonly PlanPhaseEvent[]

const PHASE_TRANSITIONS: Readonly<Record<PlanPhase, Readonly<Partial<Record<PlanPhaseEvent, PlanPhase>>>>> = {
  pending: { defer: 'planning', dispatch: 'executing', cancel: 'cancelled', degrade: 'degraded' },
  planning: { dispatch: 'executing', cancel: 'cancelled', degrade: 'degraded' },
  executing: {
    'round-paused': 'paused',
    'round-blocked': 'blocked',
    'round-completed': 'integrating',
    'manual-completed-all': 'integrating',
    cancel: 'cancelled',
  },
  paused: { dispatch: 'executing', cancel: 'cancelled' },
  blocked: { dispatch: 'executing', 'manual-completed-all': 'integrating', cancel: 'cancelled' },
  integrating: { 'result-written': 'done', cancel: 'cancelled' },
  degraded: {},
  cancelled: {},
  done: {},
}

const EVENT_SET: ReadonlySet<string> = new Set<string>(PLAN_PHASE_EVENTS)

export function isPlanPhaseEvent(value: unknown): value is PlanPhaseEvent {
  return typeof value === 'string' && EVENT_SET.has(value)
}

export function allowedPhaseEvents(phase: PlanPhase): PlanPhaseEvent[] {
  return Object.keys(PHASE_TRANSITIONS[phase]) as PlanPhaseEvent[]
}

/**
 * Execute a phase migration; illegal input or illegal migration will throw an error, and it is forbidden to use `?? fallback` to swallow it.
 */
export function applyPhaseEvent(phase: unknown, event: unknown): PlanPhase {
  if (!isPlanPhase(phase)) throw new StateMachineError(`Unknown planphase:${String(phase)}`, 'INVALID_PHASE')
  if (!isPlanPhaseEvent(event)) throw new StateMachineError(`Unknown phase event:${String(event)}`, 'INVALID_PHASE_EVENT')
  const next = PHASE_TRANSITIONS[phase][event]
  if (!next) throw new IllegalPhaseTransitionError(phase, event)
  return next
}

/**
 * [1.10.4][auto-resume] Automatic continuation of a plan whose round budget ran out.
 *
 * Why this module exists
 * ----------------------
 * The 2026-11-01 incident: subtask T12 was killed by the whole-round budget
 * (`TOTAL_TIMEOUT`, 20 min) at 15:31:26, reset to `pending`, and then **never
 * ran again** — the plan stayed `paused` until a human dispatched it 24 minutes
 * later. `shouldRetryAttempt()` is right to refuse `ABORTED`/`TOTAL_TIMEOUT`
 * *inside* a round: that round has no budget left, so a retry would be cut by
 * the same blade. The missing layer is not "retry the child"; it is
 * "start the next round" — a new deadline, the same plan, and `done` work
 * never re-run.
 *
 * This module owns only the decision table (`should we continue?`). It is a
 * pure function with no timer, no I/O and no record mutation, so every branch
 * can be pinned by a unit test without mounting the host. The runtime supplies
 * the bookkeeping; `src/runtime.ts` owns the timer.
 *
 * Safety stance (the reason it is more than a loop)
 * -------------------------------------------------
 * Automatic recovery must never manufacture a green result. Therefore:
 *  - it only ever continues a `paused` plan; `blocked` means a real failure and
 *    is repaired by a human adjudication or the resume budget, never silently;
 *  - `done` rows are never re-run (the resumer calls `resetBlockedStatuses`,
 *    which only clears blocked/in_progress, and a paused round leaves them
 *    `pending`);
 *  - it never adjudicates evidence: every continuation goes through the normal
 *    child path (`settleFromOutput` → `deliveryReadiness`), so "all done" is
 *    still decided by structured evidence;
 *  - "all done but evidence gaps" stops here on purpose (`NOTHING_PENDING`):
 *    re-running a done subtask cannot fix a missing acceptance item, it only
 *    produces duplicate work and a chance to overwrite the evidence.
 *
 * Default: **on**. `AUTO_RESUME_DEFAULTS.enabled = true`; turn it off with
 * profile `autoResume: false` or `DSH_WORKPLAN_AUTO_RESUME=0`.
 */

/** Tunables that are policy, not deployment config. */
export const AUTO_RESUME_DEFAULTS = Object.freeze({
  /**
   * [1.10.6] On by default.
   *
   * The 2026-11-01 user verdict on the previous "off by default" stance was
   * unambiguous: a subtask killed by the round budget sat untouched for 1h57m
   * and the only reason was a flag nobody had been told to flip. A recovery
   * feature that ships silent is indistinguishable from a missing one.
   *
   * Every safety branch below still applies when this is on (cancel, plan mode,
   * blocked rows, no-progress, attempt cap), and `autoResume: false` in the
   * profile or `DSH_WORKPLAN_AUTO_RESUME=0` turns it off for one deployment.
   */
  enabled: true,
  /** How many continuation rounds one plan may start without a human. */
  maxAttempts: 2,
  /** Delay before the first continuation round. */
  baseDelayMs: 30_000,
  /** Upper bound of the exponential backoff. */
  maxDelayMs: 300_000,
  /** Consecutive continuation rounds that completed no new subtask before stopping. */
  stallLimit: 1,
})

/** Hard cap for a configured attempt budget (0 disables the chain). */
export const AUTO_RESUME_MAX_ATTEMPTS_CAP = 4

/**
 * Clamp a configured attempt budget.
 *
 * Non-numeric input falls back to the default instead of disabling the feature
 * silently; only an explicit in-range number is honoured.
 *
 * @param value - configured value, if any.
 * @returns an integer within `[0, AUTO_RESUME_MAX_ATTEMPTS_CAP]`.
 */
export function autoResumeAttemptCap(value: any) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return AUTO_RESUME_DEFAULTS.maxAttempts
  return Math.min(AUTO_RESUME_MAX_ATTEMPTS_CAP, Math.max(0, Math.floor(numeric)))
}

/**
 * [1.10.6] Resolve the feature flag from profile config + environment.
 *
 * Explicit config wins; an explicit environment value wins over the default;
 * anything unset falls back to `AUTO_RESUME_DEFAULTS.enabled` (now true).
 * Values are read the same way for both sources so `0/false/no/off` turn it off
 * instead of being treated as "present, therefore on".
 *
 * @param configValue - `autoResume` from the profile config, if any.
 * @param envValue - `DSH_WORKPLAN_AUTO_RESUME`, if set.
 * @returns whether automatic continuation rounds are allowed.
 */
import { resolveCostProfile } from './caps.js'

export function autoResumeEnabledFrom(configValue: any, envValue: any) {
  if (typeof configValue === 'boolean') return configValue
  const raw = envValue === undefined || envValue === null ? '' : String(envValue).trim()
  if (raw !== '') {
    if (/^(1|true|yes|on)$/i.test(raw)) return true
    if (/^(0|false|no|off)$/i.test(raw)) return false
  }
  if (resolveCostProfile() === 'ultra-lean') return false
  return AUTO_RESUME_DEFAULTS.enabled === true
}

/**
 * [1.12.0] Count the rows that still participate in scheduling.
 *
 * A `closure:'replanned'` row keeps `status:'pending'` for audit. Counting it as
 * pending made `armAutoResume` schedule a continuation round that could dispatch
 * nothing (every live row was done) and then append a misleading
 * `PHASE_NOT_PAUSED` stop line to `record.errors`.
 *
 * `armAutoResume` now passes these counts to `decideAutoResume`; `total` there
 * still comes from `derivePlanSnapshot` (same live-row rule).
 *
 * @param statuses - the plan's status list.
 * @returns live `done` / `pending` / `blocked` counts.
 */
export function liveResumeCounts(statuses: any) {
  const live = (Array.isArray(statuses) ? statuses : []).filter((item: any) => item?.closure !== 'replanned')
  const count = (status: string) => live.filter((item: any) => item?.status === status).length
  return { done: count('done'), pending: count('pending'), blocked: count('blocked') }
}

/** `schedule` = arm the next round; `stop` = leave the plan to a human. */
export type AutoResumeAction = 'schedule' | 'stop'

/**
 * Why the machine stopped. Stable strings: the status tool exposes them and
 * tests assert on the literal values.
 */
export type AutoResumeCode =
  | 'SCHEDULED'
  | 'AUTO_RESUME_DISABLED'
  | 'NO_PLAN'
  | 'CANCELLED'
  | 'SUPERSEDED'
  | 'ALREADY_RUNNING'
  | 'PLAN_MODE'
  | 'PHASE_NOT_PAUSED'
  | 'NOTHING_PENDING'
  | 'HAS_BLOCKED'
  | 'BUDGET_EXHAUSTED'
  | 'NO_PROGRESS'

/** Everything the decision needs; all fields are primitives by design. */
export interface AutoResumeInput {
  /** Feature flag. */
  enabled: boolean
  /** `record.phase` at the moment the round ended. */
  phase: string
  /** The user stopped this plan. */
  cancelled: boolean
  /** Automatic decomposition degraded; there is no usable plan. */
  degraded: boolean
  /** The session is in plan mode (a plan is for review, not execution). */
  planMode: boolean
  /** A dispatch is still in flight. */
  running: boolean
  /** Defined subtasks. */
  total: number
  /** Subtasks currently `done`. */
  done: number
  /** Subtasks currently `pending`. */
  pending: number
  /** Subtasks currently `blocked`. */
  blocked: number
  /** Continuation rounds already started by this machine. */
  attempt: number
  /** Configured continuation budget. */
  maxAttempts: number
  /** Consecutive continuation rounds that added no `done` row. */
  noProgressRounds: number
  /** Stop after this many stalled rounds. */
  stallLimit: number
  /** Backoff base. */
  baseDelayMs: number
  /** Backoff ceiling. */
  maxDelayMs: number
}

export interface AutoResumeDecision {
  action: AutoResumeAction
  code: AutoResumeCode
  /** Human/model readable; goes into `record.errors` and the status tool. */
  reason: string
  /** Attempt index of the round that would start (unchanged when stopping). */
  attempt: number
  /** Delay before that round; `0` when stopping. */
  delayMs: number
}

/**
 * Decide whether one more round may start, and when.
 *
 * Branch order is the contract (first match wins):
 *  1. feature flag / no plan
 *  2. user stop (`cancelled`, `superseded`) — never resurrect a decision
 *  3. already running / plan mode
 *  4. only a `paused` phase is auto-continuable
 *  5. any `blocked` row — a real failure, not a budget artifact
 *  6. nothing pending (includes "all done, evidence gap" — human work)
 *  7. attempt / progress budgets
 *
 * @param input - the frozen facts of the round that just ended.
 * @returns the decision plus a model-readable reason.
 */
export function decideAutoResume(input: AutoResumeInput): AutoResumeDecision {
  const attempt = Math.max(0, Math.floor(Number(input.attempt) || 0))
  const maxAttempts = Math.max(0, Math.floor(Number(input.maxAttempts) || 0))
  const stop = (code: AutoResumeCode, reason: string): AutoResumeDecision => ({
    action: 'stop',
    code,
    reason,
    attempt,
    delayMs: 0,
  })

  if (input.enabled !== true) {
    return stop('AUTO_RESUME_DISABLED', 'Automatically resume running switch but not On (has been explicitly Off: profile autoResume:false or DSH_WORKPLAN_AUTO_RESUME=0)')
  }
  if (input.degraded === true || Number(input.total) <= 0) {
    return stop('NO_PLAN', 'There is no plan that can be continued (automatically decomposed and downgraded or the number of subtask is 0)')
  }
  if (input.cancelled === true || input.phase === 'cancelled') {
    return stop('CANCELLED', 'The user has Cancel: Automatically restarting is equivalent to violating the decision to stop.')
  }
  if (input.phase === 'superseded') {
    return stop('SUPERSEDED', 'The responsibility has been transferred to the successor plan, and this plan shall not automatically continue running.')
  }
  if (input.running === true) {
    return stop('ALREADY_RUNNING', 'There is already one round running, and another round cannot be started concurrently.')
  }
  if (input.planMode === true) {
    return stop('PLAN_MODE', 'In plan mode, plan is only used by review and will not be executed automatically.')
  }
  if (input.phase !== 'paused') {
    return stop('PHASE_NOT_PAUSED', `planphase is ${String(input.phase ?? 'unknown')}, only paused (budget reaches the point) will automatically continue running.`)
  }
  /*
   * [1.12.0] "There is blocked" precedes "There is no pending" (T11).
   *
   * The old order determines `done=N, blocked=1, pending=0` as NOTHING_PENDING (evidence gap),
   * What really needs to be dealt with is the blocked line. When the budget reaches 1.12, the instruction line will be retained and phase will be written as
   * blocked (PHASE_NOT_PAUSED hits first), but historical session playback may still appear paused + blocked,
   * So here are the answers in order of executable priority.
   */
  if (Number(input.blocked) > 0) {
    return stop('HAS_BLOCKED', `exist ${input.blocked} blocked subtask: That is a real failure, which requires manual correction or explicit continuation, and will not be automatically repaired.`)
  }
  if (Number(input.pending) <= 0) {
    /*
     * Also the evidence-gap case: all rows done but deliveryReady=false.
     * Re-running done work is forbidden by the delivery contract; the gap can
     * only be closed by a human re-adjudication, so stop and say so.
     */
    return stop('NOTHING_PENDING', 'There is no pending item: if it is not ready yet, it is a evidence gap, which needs to be reviewed by main agent and cannot be solved by re-running the done item.')
  }
  if (attempt >= maxAttempts) {
    return stop('BUDGET_EXHAUSTED', `Automatic continuation is full ${maxAttempts} Turn, leave it to main agent to decide`)
  }
  if (Number(input.noProgressRounds) >= Math.max(1, Number(input.stallLimit) || 1)) {
    return stop('NO_PROGRESS', `continuous ${input.noProgressRounds} The wheel has no new completion items and stops idling.`)
  }

  const base = Math.max(0, Number(input.baseDelayMs) || 0)
  const cap = Math.max(base, Number(input.maxDelayMs) || base)
  const delayMs = Math.min(cap, base * Math.pow(2, attempt))
  return {
    action: 'schedule',
    code: 'SCHEDULED',
    reason: `No. ${attempt + 1}/${maxAttempts} The automatic continuation of each round will be ${Math.round(delayMs / 1000)}Start after s`,
    attempt: attempt + 1,
    delayMs,
  }
}

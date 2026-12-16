/**
 * [3.0.1][History Module] "Simple" criterion v2 · Criterion layer.
 *
 * **Production has disabled**: User has Canceldepartment lead and the execution time limit of the world's top experts,
 * `criterionV2Active()` now returns false unconditionally for any environment variable, scheduled time or old field
 * None of the indirect time gates can be re-On `≤10 minutes to be done`. This file remains pure function, for
 * Old record playback, historical audit, and existing unit test interpret the current rules and do not participate in the new task settlement.
 *
 * Caliber source (history, preserved verbatim for traceability):
 *  - reports/simple-criterion-v2-spec.md (Critical by user 2026-11-13 B/B/B/B/A/A/B):
 *    S-Q1-1..6 / S-Q2-1..4 / S-Q3-1..4 / S-Q4-1..5 / S-Q5-1..5 / S-Q6-1..5 / S-Q7-1..5，
 *    §3.5 unique decision chain (choose one of three met / exception-approved / unmet).
 *  - reports/simple-criterion-v2-touchpoints.md C05–C10
 *  - reports/simple-criterion-v2-open-decisions.md D-1~D-4 recommended items (select A for both,
 *    **To be determined by the user**; this module is implemented according to recommendations, and it shall not be used to claim that it meets the standards before the decision is made).
 *
 * Hierarchical discipline (Q7-B, red line):
 *  - This module only carries the **criteria layer** (completion target ≤10 minutes); the **operation layer** is safe and secure
 *    （CHILD_TIMEOUT_MS=900000 / MAX_CHILD_TIMEOUT_MS=7200000 /
 *    deriveSubtaskTimeoutMs formula / L4 settlement) value and formula will not be changed.
 *  - The criterion layer does not change the time limit of the operation layer; allowing the operation layer to be extended does not mean that the criterion layer reaches the standard.
 *
 * Historical effective boundary (Q5-A/D-1; currently invalidated by All):
 *  - The old version used DSH_WORKPLAN_CRITERION_V2 with _SINCE to create the time On by plan;
 *  - [3.0.1] The switch has been hardcoded into Off and must not be restored. Even if the environment variables are complete and plan is newly created,
 *    `criterionV2Active()` is still false; the duration does not participate in the done determination.
 *  - Pure methods such as `evaluateCriterion` can still be called directly by history/audit, but their conclusions will not
 *    Enter the production settlement path.
 *
 * This module does not import plan.ts / runtime.ts (to avoid looping dependency): Aggregation results
 * (LeaderEstimateSummary shape) passed in as a parameter by the caller.
 */

/** [History] Old criterion layer target (minutes); only for pure function auditing, not participating in the new taskacceptance. */
export const CRITERION_TARGET_MINUTES = 10

/** Choose one of three settlement criteria (spec §3.5 step 4). */
export const CRITERION_RESULTS = ['met', 'unmet', 'exception-approved'] as const
export type CriterionResult = (typeof CRITERION_RESULTS)[number]

/**
 * [SCv2-T4][Q1-B/S-Q1-2] User exception approval leaves traces (final name criterionException).
 *
 * 5 calibers (spec S-Q1-2): task ID (carried by the subtaskId of the status line), original approval text/source
 * (reason + optional source), approval time (at, epoch milliseconds; display by Asia/Shanghai),
 * The number of minutes after relaxation (extendedMinutes / extendedMs, extended scenarios are backfilled by runtime),
 * Scope of application (scope: only this task task / this plan plan). No trace = not approved.
 */
export interface CriterionException {
  readonly approvedBy: 'user'
  readonly at: number
  readonly reason: string
  readonly source?: string
  readonly scope: 'task' | 'plan'
  readonly extendedMs?: number
  readonly extendedMinutes?: number
}

function isRecord(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * fail-closed sanitization (same style as sanitizeDelegateEstimate): any required field is missing/illegal
 * ⇒ The entire approval is discarded (null is returned), dirty values are never stored, and "unapproved" is never washed into "approved".
 */
export function sanitizeCriterionException(value: unknown): CriterionException | null {
  if (!isRecord(value)) return null
  if (value.approvedBy !== 'user') return null
  const at = Number(value.at)
  if (!Number.isFinite(at) || at <= 0) return null
  const reason = typeof value.reason === 'string' ? value.reason.trim() : ''
  if (reason === '') return null
  if (value.scope !== 'task' && value.scope !== 'plan') return null
  const extendedMs = Number(value.extendedMs)
  const extendedMinutes = Number(value.extendedMinutes)
  return {
    approvedBy: 'user',
    at,
    reason: reason.slice(0, 2000),
    ...(typeof value.source === 'string' && value.source.trim() !== ''
      ? { source: value.source.trim().slice(0, 500) }
      : {}),
    scope: value.scope,
    ...(Number.isFinite(extendedMs) && extendedMs > 0 ? { extendedMs: Math.floor(extendedMs) } : {}),
    ...(Number.isFinite(extendedMinutes) && extendedMinutes > 0
      ? { extendedMinutes: Math.round(extendedMinutes * 100) / 100 }
      : {}),
  }
}

/**
 * Whether [3.0.1] criterion v2 is valid for plan.
 *
 * Now always false: this is the hard boundary after the Cancel execution time limit, not the default value. Parameters are retained for
 * Compatible with old call signatures and history test; no environment variables can allow criteria to re-enter production settlement.
 */
export function criterionV2Active(
  planCreatedAt: unknown,
  env: Record<string, string | undefined> = process.env,
): boolean {
  // The user has Canceldepartment lead and the world’s top experts’ execution time limit: historical environment variables must not be reenable
  // Indirect time gate of "≤10 minutes to be done". evaluateCriterion remains available for history/playback auditing.
  void planCreatedAt
  void env
  return false
}

/**
 * [SCv2-T4][Q6-A/C28/C29] Single attempt wall clock (milliseconds) = settlement time − attempt starting point.
 *
 * The data source only recognizes the journal timestamp (startedAt/finishedAt) and never uses the model to self-report minutes.
 * (S-Q6-3). Known pitfalls (touchpoints C29 ⚠): Budget reset clears startedAt/finishedAt
 * ——Returns null ("unverified") when missing, **never returns 0** (otherwise, "timer cleared" will be misjudged as
 * "Complete in 0 minutes"). Each attempt is measured independently and is not accumulated across attempts (S-Q6-1/2).
 */
export function attemptWallClockMsOf(row: unknown): number | null {
  if (!isRecord(row)) return null
  // null/undefined must be explicitly rejected: Number(null)===0 will cause "the timer to be reset and cleared"
  // Misjudged as "completed in 0 minutes" (Q6-A's only implementation trap, touchpoints C29 ⚠).
  if (row.startedAt === null || row.startedAt === undefined) return null
  if (row.finishedAt === null || row.finishedAt === undefined) return null
  const started = Number(row.startedAt)
  const finished = Number(row.finishedAt)
  if (!Number.isFinite(started) || !Number.isFinite(finished)) return null
  return Math.max(0, finished - started)
}

/** Precondition input (minutes); complete=false means the estimate is incomplete/missing (D-3 recommends A strict caliber). */
export interface CriterionExAnte {
  readonly minutes: number | null
  readonly complete: boolean
}

/**
 * [SCv2-T4][Q4-B/D-2 Recommended A/D-3 Recommended A] department Estimated caliber in advance.
 *
 * - With leaves (leaderEstimate is not null): ex-ante value = sum of latest sent estimates of All leaves;
 *   reported===expected is considered "all" (partial sums shall not be considered as meeting the standard, S-Q4-5/D-3).
 * - Direct work without leaves (leaderEstimate null): ex-ante value = leader’s own start-up estimate
 *   (row.timeNotice.declaredMinutes, D-2 recommends A, symmetrical to the sum of leaves); missing ⇒ uneven.
 *   There is no automatic exemption due to "no leaves" (S-Q4-4).
 *
 * leaderEstimate is the result of plan.ts deriveLeaderEstimate passed by the caller (shape compatible),
 * This module does not repeat the sum or write ledger in reverse (the same rules apply to F6/J8).
 */
export function criterionExAnte(
  row: unknown,
  leaderEstimate: { totalMinutes: number; reported: number; expected: number } | null | undefined,
): CriterionExAnte {
  if (leaderEstimate && Number.isFinite(Number(leaderEstimate.totalMinutes))) {
    return {
      minutes: Number(leaderEstimate.totalMinutes),
      complete: leaderEstimate.reported === leaderEstimate.expected && leaderEstimate.expected > 0,
    }
  }
  const notice = isRecord(row) && isRecord(row.timeNotice) ? row.timeNotice : null
  const declared = notice ? Number(notice.declaredMinutes) : NaN
  if (Number.isFinite(declared) && declared > 0) return { minutes: declared, complete: true }
  return { minutes: null, complete: false }
}

/** Criterion settlement output (same shape as T5 reference implementation referenceQ3Settlement, for production binding). */
export interface CriterionEvaluation {
  readonly criterionResult: CriterionResult
  readonly canBeDone: boolean
  readonly needsReplacement: boolean
  readonly exceptionRecorded: boolean
  readonly reasons: string[]
}

/**
 * [SCv2-T4][spec §3.5 step 4 / S-Q6-5 / D-4 Recommendation A] Criterion layer settlement decision (pure function).
 *
 * Reaching the standard (met) = sum of pre-estimates ≤10 **and** a single post-trial wall clock ≤10 (both conditions are met at the same time);
 * Any one is not satisfied and does not have valid user approval ⇒ unmet (not done, recorded as a violation, or transferred to replacement);
 * Valid user approval ⇒ exception-approved (can be done, leave exception, do not generate replacement line).
 *
 * Approval timing (C-4 recommendation A, pending decision): Approval must be no later than this settlement (at <= settledAt);
 * Any ratification after settlement will be invalid (to prevent "post-action laundering"), and only replacement lines can be approved.
 *
 * Strict caliber (D-3 recommendation A, pending decision): pre-estimate is not complete / wall clock is missing (reset and cleared)
 * ⇒ Do not claim to meet the standards, treat it as unmet and give truthful reasons; actions affected by the platform defect
 * Can be exempted by Q1 exception approval (exception-approved branch).
 */
export function evaluateCriterion(input: {
  exAnteMinutes: number | null
  exAnteComplete: boolean
  wallClockMs: number | null
  exception?: CriterionException | null
  settledAt?: number
}): CriterionEvaluation {
  const reasons: string[] = []
  let over = false
  if (!input.exAnteComplete) {
    over = true
    reasons.push('ex-ante-incomplete: The pre-estimate is incomplete or missing (D-3 is a strict standard and shall not be regarded as meeting the standard)')
  } else if (input.exAnteMinutes !== null && input.exAnteMinutes > CRITERION_TARGET_MINUTES) {
    over = true
    reasons.push(`ex-ante-over: estimate beforehand ${input.exAnteMinutes} minutes > ${CRITERION_TARGET_MINUTES} minute goal`)
  }
  if (input.wallClockMs === null) {
    over = true
    reasons.push('wall-clock-unverified: The wall clock is missing in a single attempt (the timing is reset or there is no timestamp), and the standard must not be judged as 0 minutes (Q6-A)')
  } else if (input.wallClockMs > CRITERION_TARGET_MINUTES * 60_000) {
    over = true
    reasons.push(`wall-clock-over: This time I try wall clock ${(input.wallClockMs / 60_000).toFixed(2)} minutes > ${CRITERION_TARGET_MINUTES} minute goal`)
  }
  if (!over) {
    return { criterionResult: 'met', canBeDone: true, needsReplacement: false, exceptionRecorded: false, reasons }
  }
  const exception = input.exception ?? null
  if (exception) {
    const settledAt = Number.isFinite(Number(input.settledAt)) ? Number(input.settledAt) : Date.now()
    if (exception.at <= settledAt) {
      return {
        criterionResult: 'exception-approved',
        canBeDone: true,
        needsReplacement: false,
        exceptionRecorded: true,
        reasons: [...reasons, 'user-exception: The user explicitly approves and leaves a trace (Q1-B only exception channel)'],
      }
    }
    reasons.push('approval-after-settlement: The approval time is later than this settlement, and subsequent ratification is invalid (C-4 Recommendation A)')
  }
  return { criterionResult: 'unmet', canBeDone: false, needsReplacement: true, exceptionRecorded: false, reasons }
}

/**
 * [SCv2-T4] T5 reference implements the same caliber production adapter of referenceQ3Settlement (input parameters in minutes).
 * After the production wiring is installed, T5 only needs to replace referenceQ3* with this export, and the assertion caliber remains unchanged.
 */
export function q3SettlementVerdict(input: {
  declaredMinutes?: number
  wallClockMinutes?: number
  userApproved?: boolean
}): CriterionEvaluation {
  const exception: CriterionException | null = input.userApproved === true
    ? { approvedBy: 'user', at: 1, reason: 'user-approved (reference fixture diameter)', scope: 'task' }
    : null
  return evaluateCriterion({
    exAnteMinutes: Number(input.declaredMinutes ?? 0),
    exAnteComplete: true,
    wallClockMs: Number(input.wallClockMinutes ?? 0) * 60_000,
    exception,
    settledAt: Date.now(),
  })
}

/**
 * [SCv2-T4][D-4 Recommendation A] Criteria violation audit entries (append-only, never erase).
 * The final result at the row level is the last (replacement) attempt; the original disapproval timeout is retained in this array for auditing,
 * Prevent "continuing to wash your hands". The upper limit of 20 is the same as timeJournal.
 */
export function appendCriterionViolation(
  existing: unknown,
  entry: { at: number; attempt: number; wallClockMs: number | null; exAnteMinutes: number | null; reasons: string[] },
): Array<Record<string, unknown>> {
  const list = Array.isArray(existing) ? existing.filter(isRecord) : []
  return [...list, { ...entry, kind: 'criterion-overrun' }].slice(-20)
}

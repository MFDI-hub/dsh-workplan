/**
 * Timeout policy for one child execution.
 *
 * The rule this module exists to enforce: a child is stopped only when it is
 * demonstrably not making progress, or when it exceeds an absolute ceiling.
 *
 * History that produced this module: `runSubtask` used to race the child
 * against a single 300 000 ms wall-clock timer. A research child that
 * legitimately needed six minutes was recorded as `blocked`, `markDependentsBlocked`
 * then turned that one verdict into a whole plan reporting 0/N complete, and the
 * dashboard offered no recovery — the plan was terminal. Across the recorded
 * sessions that single timer produced every one of the observed child timeouts.
 *
 * Progress is read from the child's own session log (`ctx.sessions.get(id).seq`),
 * which grows with every appended step, tool call and streamed delta. That is a
 * public, non-deprecated accessor, and it is optional: when the child session
 * cannot be observed, only the absolute ceiling applies — never a shorter idle
 * guess, because a false stall would kill healthy work.
 */

/** Why a child execution was stopped early. */
export type TimeoutReason = 'stalled' | 'exhausted' | null

/**
 * Decide whether one child execution has exhausted its budget.
 *
 * Pure function: the watchdog loop only supplies observations.
 *
 * @param input.now - current time in epoch milliseconds.
 * @param input.startedAt - when the current attempt started.
 * @param input.lastProgressAt - last time the child's session log grew.
 * @param input.idleMs - no-progress window that means "wedged".
 * @param input.hardMs - absolute ceiling for one attempt.
 * @param input.progressObservable - whether the child's log can be read at all.
 * @returns `'exhausted'` on the ceiling, `'stalled'` on an idle window, else `null`.
 */
export function pickTimeoutReason(input: {
  now: number
  startedAt: number
  lastProgressAt: number
  idleMs: number
  hardMs: number
  progressObservable: boolean
}): TimeoutReason {
  const { now, startedAt, lastProgressAt, idleMs, hardMs, progressObservable } = input
  if (!Number.isFinite(now) || !Number.isFinite(startedAt)) return null
  if (now - startedAt >= hardMs) return 'exhausted'
  if (progressObservable && Number.isFinite(lastProgressAt) && now - lastProgressAt >= idleMs) {
    return 'stalled'
  }
  return null
}

/**
 * Render any rejection value as readable text.
 *
 * `String(error)` on a plain object yields `[object Object]`; one recorded
 * subtask was blocked with exactly that string, which made the failure
 * undiagnosable from the dashboard and the durable result message.
 *
 * @param value - a rejected value of unknown shape.
 * @returns a non-empty, human-readable description.
 */
export function describeError(value: unknown): string {
  if (value === null || value === undefined) return 'Unknown failure'
  if (typeof value === 'string') {
    const text = value.trim()
    return text === '' ? 'Unknown failure' : text
  }
  if (value instanceof Error) {
    const message = typeof value.message === 'string' ? value.message.trim() : ''
    const base = message !== '' ? message : (value.name || 'Unknown failure')
    // [2.5.5][T6] stack trace: unexpected runtime crash (TypeError, etc.) retains truncated stack;
    // Domain-level errors (PlanError / with clear error codes) have clear meanings and are no longer accompanied by stack noise or notifications.
    const isDomainPlanError = value.name === 'PlanError' || typeof (value as any).code === 'string'
    const stack = !isDomainPlanError && typeof value.stack === 'string'
      ? value.stack.split('\n').slice(0, 6).join(' | ').trim()
      : ''
    return stack ? `${base}［stack: ${stack.slice(0, 600)}］` : base
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['message', 'reason', 'error', 'detail']) {
      const field = record[key]
      if (typeof field === 'string' && field.trim() !== '') return field.trim()
      if (field instanceof Error && field.message?.trim()) return field.message.trim()
      if (field && typeof field === 'object') {
        const nested = describeError(field)
        if (nested !== 'Unknown failure' && nested !== '[object Object]') return nested
      }
    }
    try {
      const text = JSON.stringify(value)
      if (typeof text === 'string' && text !== '' && text !== '{}') return text.slice(0, 500)
    } catch {
      // Circular structures have no JSON form; fall through to the constructor name.
    }
    const name = (value as any)?.constructor?.name
    return name ? `Unnamed error (${name}）` : 'Unnamed object error'
  }
  return String(value)
}

/**
 * Warning window floor: two minutes. The approaching-deadline window is
 * `max(timeoutMs × 0.2, WARN_FLOOR_MS)` (O-4b, design doc §2.3/§2.6 #9).
 */
const WARN_FLOOR_MS = 120_000

/**
 * What `onApproachingDeadline` reports once per armed warning cycle (O-4b).
 *
 * The warning is a signal, never a gate (design doc §5.3"Early warning is a prompt, not an interception"):
 * this module cannot extend anything on its own, and the payload only reports
 * facts so the caller can decide whether to grant `extendMs`.
 */
export interface ApproachingDeadlineInfo {
  /** Which subtask is nearing its ceiling (optional `subtaskId` input; '' when absent). */
  subtaskId: string
  /** Milliseconds left before the current ceiling fires. */
  remainingMs: number
  /** The ceiling currently in force, ms measured from the attempt start. */
  timeoutMs: number
}

/** One live progress watchdog around a single child execution. */
export interface ProgressWatchdog {
  /** Rejects once with the PlanError built by `makeError`; never resolves. */
  readonly fired: Promise<never>
  /** Stop polling. Safe to call more than once. */
  stop(): void
  /** Last time the observed session log grew (or the attempt start). */
  lastProgressAt(): number
  /** How many times the observed session log grew. */
  progressEvents(): number
  /**
   * Push the absolute ceiling (ms from the attempt start) to `newHardMs` and
   * re-arm the one-shot approaching-deadline warning (O-4d). The watchdog never
   * moves the ceiling by itself — only an explicit call here does.
   */
  extend(newHardMs: number): void
  /**
   * Alias of `extend` under the T4/T5 parallel-construction contract name:
   * identical semantics and implementation — new ceiling plus warning re-arm.
   */
  rearmApproachingDeadline(newTimeoutMs: number): void
}

/**
 * Watch one child's session-log growth and reject when it stalls or runs out.
 *
 * @param input.getSeq - reads the child's current event sequence, or undefined when unobservable.
 * @param input.idleMs - no-progress window.
 * @param input.hardMs - absolute ceiling.
 * @param input.pollMs - observation period.
 * @param input.makeError - builds the rejection for the decided reason.
 * @param input.onProgress - called after each observed log growth.
 * @param input.onApproachingDeadline - called once per armed cycle when the
 *   remaining time enters `max(timeoutMs × 0.2, WARN_FLOOR_MS)` before the ceiling (O-4b).
 * @param input.subtaskId - reported back inside `onApproachingDeadline` info (optional).
 * @param input.now - clock, injectable for tests.
 * @returns a watchdog handle.
 */
export function createProgressWatchdog(input: {
  getSeq: () => number | undefined
  idleMs: number
  hardMs: number
  makeError: (reason: Exclude<TimeoutReason, null>) => Error
  /**
   * Whether to implement a time limit. Default false: only observe progress and receipt, no warning, no rejection, no abort.
   * Only for independent history test to explicitly pass true to reproduce the old tool semantics; department lead/expert production paths must not be enable.
   */
  enforceTimeouts?: boolean
  pollMs?: number
  onProgress?: (info: { now: number; seq: number; elapsedMs: number }) => void
  onApproachingDeadline?: (info: ApproachingDeadlineInfo) => void
  subtaskId?: string
  now?: () => number
}): ProgressWatchdog {
  const clock = input.now ?? (() => Date.now())
  const enforceTimeouts = input.enforceTimeouts === true
  const pollMs = Math.max(10, Math.floor(input.pollMs ?? 2000))
  const startedAt = clock()
  let lastProgress = startedAt
  let lastSeq: number | null = null
  let growth = 0
  let settled = false
  // [2.2.0][O-4b/O-4d] Absolute ceiling (ms from `startedAt`) currently in
  // force. Only `rearm` below moves it — the warning itself never extends
  // anything, so an un-extended ceiling still settles as `exhausted`.
  let hardMs = Math.max(1, Math.floor(input.hardMs))
  // [2.2.0][O-4b] One-shot warning latch per armed cycle; cleared by `rearm`.
  let warned = false
  let timer: ReturnType<typeof setInterval> | null = null
  let rejectOnce: (error: Error) => void = () => {}

  const fired = new Promise<never>((_resolve, reject) => {
    rejectOnce = reject
  })
  // The caller may await a race in which this promise loses; keep the
  // rejection handled so Node never reports an unhandled rejection.
  fired.catch(() => {})

  const finish = (reason: Exclude<TimeoutReason, null>) => {
    if (settled) return
    settled = true
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    rejectOnce(input.makeError(reason))
  }

  // [2.2.0][O-4d] Push the absolute upper limit (from try starting point) and rearm one-time warnings.
  // The watchdog itself has no deferment capability: the upper limit will only be touched if explicitly called by the caller.
  // (design doc §5.3 "Early warning is a reminder, not an interception").
  const rearm = (newTimeoutMs: number) => {
    if (settled || !Number.isFinite(newTimeoutMs)) return
    hardMs = Math.max(1, Math.floor(newTimeoutMs))
    warned = false
  }

  // [2.2.0][O-4b] Imminent timeout warning: remaining ≤ max(timeoutMs × 0.2, WARN_FLOOR_MS)
  // (Whichever is greater) triggers once before reaching the point (remainingMs > 0, D1 "arrives before the point");
  // Idempotent (warned latch) within the same arming period, rearm and rearm according to the new time limit.
  const warnApproachingDeadline = (now: number) => {
    if (warned || !input.onApproachingDeadline) return
    const remainingMs = hardMs - (now - startedAt)
    if (remainingMs <= 0 || remainingMs > Math.max(hardMs * 0.2, WARN_FLOOR_MS)) return
    warned = true
    try {
      input.onApproachingDeadline({
        subtaskId: input.subtaskId ?? '',
        remainingMs,
        timeoutMs: hardMs,
      })
    } catch {
      // An observer must never break the watchdog.
    }
  }

  const poll = () => {
    if (settled) return
    const now = clock()
    let seq: number | undefined
    try {
      seq = input.getSeq()
    } catch {
      seq = undefined
    }
    if (typeof seq === 'number' && Number.isFinite(seq)) {
      if (lastSeq === null) {
        lastSeq = seq
      } else if (seq > lastSeq) {
        lastSeq = seq
        growth += 1
        lastProgress = now
        try {
          input.onProgress?.({ now, seq, elapsedMs: now - startedAt })
        } catch {
          // An observer must never break the watchdog.
        }
      }
    }
    if (!enforceTimeouts) return
    warnApproachingDeadline(now)
    const reason = pickTimeoutReason({
      now,
      startedAt,
      lastProgressAt: lastProgress,
      idleMs: Math.max(1, Math.floor(input.idleMs)),
      hardMs,
      progressObservable: lastSeq !== null,
    })
    if (reason) finish(reason)
  }

  timer = setInterval(poll, pollMs)
  // [2.2.9][handle-policy] closure class (T1 report R4): watchdog is the final closure guarantee for stuck subtasks, when unref
  // The watchdog fails in a naked cycle. finish()/stop() are all clearInterval, the life cycle is bound to subtask attempt, and host will not be suspended.

  return {
    fired,
    stop() {
      if (settled) return
      settled = true
      if (timer) {
        clearInterval(timer)
        timer = null
      }
    },
    lastProgressAt: () => lastProgress,
    progressEvents: () => growth,
    extend: (newHardMs: number) => {
      rearm(newHardMs)
    },
    rearmApproachingDeadline: (newTimeoutMs: number) => {
      rearm(newTimeoutMs)
    },
  }
}

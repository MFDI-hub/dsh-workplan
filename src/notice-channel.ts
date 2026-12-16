/**
 * [2.2.0][T3] Sub → Main "Commencement Notice" channel (O-2a): target analysis, accessibility observation and failure traces.
 *
 * defect (2026-11-08 real environment reproduction): plugin is required in prompt of departmentsubagent
 * `send_message (target: "lead")` reports the construction start notice, but the field name of the hosttool contract is
 * `agent_id`, and `"lead"` is not any session id. The result in real distribution is only one sentence
 * `subagent "lead" is unavailable`——It looks like "the channel is broken", but actually it means "the target does not exist".
 * The "reasonable" combination of the three sections forms a structural broken link:
 *
 *   [0] plugin uses `delivery: 'caller'` dispatch (src/runtime.ts executeSubtask)
 *   [1] host only appends the parent session id to the child prompt when `spec.delivery!== "caller"`
 *       （host: dsh-subagent/lib/index.js:1466）
 *   [2] plugin requires subagent to actively report to "lead" (O-2a section of the old version of src/plan.ts)
 *
 * So subagent does not know the parent session id, but is also required to send a message to the parent. The message must be resolved in the target phase
 * failed, and the failure reason was misread as "channel unavailable". There is only one method of correction: ** by plugininjectionTrue Fathersession
 * id** (`agent.id` / `session.id`
 * Whether the message has landed in the parent session's log is up to plugin himself to see, rather than trusting any readme.
 *
 * This module only does pure function, does not provide dependency harness service, and does not import other plugin modules (to avoid loops):
 *   - `resolveLeadAgentId`: resolve the parent session id to be injected and its source (the source must be able to be written into evidence);
 *   - `observeRelayedNotice`: Look for "the message relayed by the child session" in the parent session event log;
 *   - `createNoticeChannel`
 *   - `validateNoticeChannel`: shape verification before writing (for applyStatus single-point entry);
 *   - `formatNoticeChannelLog`: Failure log (target/caller/timestamp/reason).
 *
 * Security boundary (T5 will review): The target id is plugininjection, subagent has no right to rewrite; this module does not provide
 * For any ability to "search session by name" or "directly send any ID", all reachability judgments are still determined by the host's
 * lineage check (`authorizeLineage`) decision.
 */

/** Fixed wording of "target missing" in the log (consistent with branch in prompt, to facilitate grep review). */
export const NOTICE_TARGET_MISSING_TEXT = '(Not injection)'

/** The field name of the channel entry on the status line. */
export const NOTICE_CHANNEL_FIELD = 'noticeChannel'

/** Channel status: Waiting for observation → Observed/Unobserved. */
export const NOTICE_CHANNEL_STATES = Object.freeze(['awaiting', 'observed', 'not-observed'] as const)

/** Unobserved reason code (for logging purposes, free text is not allowed to pretend to be the reason). */
export const NOTICE_CHANNEL_REASONS = Object.freeze([
  /** The message conveyed by the child session has appeared in the parent session log (positive result). */
  'agent-message-relayed',
  /** I scanned the parent session log but there is no relay message for the child session. */
  'NOT_OBSERVED_IN_SESSION_LOG',
  /** The parent session object cannot be obtained (cannot be scanned), so "unobservable" can only be recorded truthfully. */
  'SESSION_UNAVAILABLE',
  /** The target id could not be parsed, and prompt used "no guessing" branch. */
  'TARGET_NOT_INJECTED',
] as const)

export type NoticeChannelState = (typeof NOTICE_CHANNEL_STATES)[number]
export type NoticeChannelReason = (typeof NOTICE_CHANNEL_REASONS)[number]

/** Upper limit of channel field length: The status line will enter the readable surface of the model with HTTP payload, and a single record cannot be expanded infinitely. */
export const MAX_NOTICE_FIELD_CHARS = 200

/** The maximum millisecond value that JS Date can represent (8.64e15); exceeding it `toISOString()` will throw a RangeError. */
export const MAX_NOTICE_TIMESTAMP = 8_640_000_000_000_000

export interface NoticeChannelEntry {
  /** Observation status. */
  state: NoticeChannelState
  /** subagent The target session id that must be used; null if not injected (never made up). */
  target: string | null
  /** The source of the id makes it easy to check "where does this id come from?" */
  targetSource: string
  /** Caller (child session id); it is null if it cannot be obtained before dispatch. */
  caller: string | null
  /** Channel establishment time (dispatch time). */
  at: number
  /** The moment when the message was delivered was observed; null if not observed. */
  observedAt: number | null
  /** Result reason code. */
  reason: NoticeChannelReason | null
}

/**
 * Read a string "like session id".
 *
 * No format whitelisting (host id prefix changed between version: root session is `session-<uuid>`,
 * subsession is a bare uuid), only rejects blanks and non-strings - making up an id with the right shape but wrong content
 * Worse than leaving it blank, since subagent will attribute the error to the channel rather than the target.
 */
export function readLeadAgentId(value: unknown): string {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : ''
}

/**
 * Parse the parent session id of the child prompt.
 *
 * Priority (each level must be able to self-certify the source and write it into `targetSource`):
 *   1. `agent.id` - the identity of Agent passed in by host, which is also included in host sendMessage
 *      `activation.parent.id === targetId` The same value compared, the highest equivalence;
 *   2. `options.session.id`——session in this round.
 *
 * [2.2.1][T5][F4] The original level 3 `record.plan.sessionId` has been Delete: it is just created by plan
 * "session id" when the disk was dropped, it may point to another root session when forking / restarting and changing to session / migrating.
 * Treating it as a sending target is equivalent to posting the notice of subagent to someone else's session (unauthorized delivery surface). plan text
 * It is an untrusted input and cannot participate in the decision-making of "who to send it to"; when neither level can be obtained, an empty string is returned, and the caller must
 * Use "no guessing" branch instead of spelling out an id.
 */
export function resolveLeadAgentId(input: { agent?: any; session?: any } = {}): { id: string; source: string } {
  const agentId = readLeadAgentId(input.agent?.id)
  if (agentId) return { id: agentId, source: 'agent.id' }
  const sessionId = readLeadAgentId(input.session?.id)
  if (sessionId) return { id: sessionId, source: 'session.id' }
  return { id: '', source: 'TARGET_NOT_INJECTED' }
}

/**
 * Read the "relayer session id" from a session event.
 *
 * Real event shape (2026-11-08 actual acquisition from parent session log, seq 2006):
 *   {"type":"agent/inbox/spliced","data":{"target":"next-step","inserted":[
 *      {"content":[...],"source":{"kind":"agent-message","form":"relay",
 *                                 "senderSessionId":"3759600a-…"}}]}}
 * In addition, it is compatible with `user/message` (`data.message.source`) that may be generated by host after delivery.
 * or `data.source` with the same source). Recognize both places and avoid taking one versionupgrade as
 * "The passage is blocked again."
 */
export function relayedSenderId(event: any): string {
  if (!event || typeof event !== 'object') return ''
  const data = event.data
  if (Array.isArray(data?.inserted)) {
    for (const item of data.inserted) {
      const sender = readLeadAgentId(item?.source?.senderSessionId)
      if (sender && item?.source?.kind === 'agent-message') return sender
    }
  }
  if (data && typeof data === 'object') {
    const message = data.message ?? data
    const sender = readLeadAgentId(message?.source?.senderSessionId)
    if (sender && message?.source?.kind === 'agent-message') return sender
  }
  return ''
}

/**
 * Search the parent session event log for the message conveyed by the child session (the latest one).
 *
 * Read only, look back only: scan forward from the end of the log, and stop when encountering an event earlier than `sinceMs` (the message is impossible
 * appeared before dispatch), there is an upper limit on the number of scans, to prevent an abnormal log from holding up the dispatch thread.
 *
 * When @returns hits `{at, seq, eventType}`, it returns null when it misses.
 */
export function observeRelayedNotice(
  session: any,
  options: { childId?: unknown; sinceMs?: unknown; maxScan?: unknown } = {},
): { at: number; seq: number; eventType: string } | null {
  const childId = readLeadAgentId(options.childId)
  if (!childId) return null
  if (!session || typeof session.eventAt !== 'function') return null
  const total = Number(session.seq)
  if (!Number.isFinite(total) || total <= 0) return null
  const sinceMs = Number.isFinite(Number(options.sinceMs)) ? Number(options.sinceMs) : 0
  const maxScan = Number.isFinite(Number(options.maxScan)) ? Math.max(1, Math.floor(Number(options.maxScan))) : 3000
  const last = Math.min(Math.floor(total), 1_000_000) - 1
  let scanned = 0
  for (let seq = last; seq >= 0 && scanned < maxScan; seq -= 1) {
    const event = session.eventAt(seq)
    scanned += 1
    if (!event) continue
    const time = Number(event.time)
    if (sinceMs > 0 && Number.isFinite(time) && time > 0 && time < sinceMs) break
    if (relayedSenderId(event) !== childId) continue
    return { at: Number.isFinite(time) && time > 0 ? time : Date.now(), seq, eventType: String(event.type ?? '') }
  }
  return null
}

/** The initial channel entry written at the time of dispatch (it is not yet known whether the message will come). */
export function createNoticeChannel(input: {
  target?: unknown
  targetSource?: unknown
  caller?: unknown
  at?: unknown
}): NoticeChannelEntry {
  const target = readLeadAgentId(input.target)
  const at = Number.isFinite(Number(input.at)) ? Number(input.at) : Date.now()
  return {
    state: 'awaiting',
    target: target || null,
    targetSource: typeof input.targetSource === 'string' && input.targetSource ? input.targetSource : 'none',
    caller: readLeadAgentId(input.caller) || null,
    at,
    observedAt: null,
    reason: target ? null : 'TARGET_NOT_INJECTED',
  }
}

/**
 * When settling, the channel entries are bundled into "observed/unobserved".
 *
 * `observed` is only evidence from the parent session log (`observeRelayedNotice`); the session object cannot be obtained
 * When writing `SESSION_UNAVAILABLE`, never use "didn't see" to pretend "didn't post".
 */
export function finaliseNoticeChannel(
  current: any,
  outcome: { observed?: boolean; observedAt?: unknown; sessionAvailable?: boolean; now?: unknown } = {},
): NoticeChannelEntry {
  const base = createNoticeChannel({
    target: current?.target,
    targetSource: current?.targetSource,
    caller: current?.caller,
    at: current?.at,
  })
  const now = Number.isFinite(Number(outcome.now)) ? Number(outcome.now) : Date.now()
  if (outcome.sessionAvailable !== true) {
    return { ...base, state: 'not-observed', observedAt: null, reason: 'SESSION_UNAVAILABLE' }
  }
  if (outcome.observed === true) {
    const observedAt = Number.isFinite(Number(outcome.observedAt)) ? Number(outcome.observedAt) : now
    return { ...base, state: 'observed', observedAt, reason: 'agent-message-relayed' }
  }
  return {
    ...base,
    state: 'not-observed',
    observedAt: null,
    reason: base.target ? 'NOT_OBSERVED_IN_SESSION_LOG' : 'TARGET_NOT_INJECTED',
  }
}

/** Shape verification before writing: Unknown status/reasons are always rejected to prevent dirty values from sneaking into the status line. */
export function validateNoticeChannel(value: unknown): { ok: true; value: NoticeChannelEntry } | { ok: false; error: string; value?: undefined } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'noticeChannel must be an object' }
  }
  const source: any = value
  if (!NOTICE_CHANNEL_STATES.includes(source.state)) {
    return { ok: false, error: `noticeChannel.state must be ${NOTICE_CHANNEL_STATES.join(' / ')}：${String(source.state)}` }
  }
  const target = source.target === null ? '' : readLeadAgentId(source.target)
  if (source.target !== null && source.target !== undefined && !target) {
    return { ok: false, error: 'noticeChannel.target must be a non-empty string or null' }
  }
  if (source.reason !== null && source.reason !== undefined && !NOTICE_CHANNEL_REASONS.includes(source.reason)) {
    return { ok: false, error: `noticeChannel.reason Illegal:${String(source.reason)}` }
  }
  const at = Number(source.at)
  if (!Number.isFinite(at) || at <= 0) return { ok: false, error: 'noticeChannel.at must be a positive millisecond timestamp' }
  const observedAt = source.observedAt === null || source.observedAt === undefined ? null : Number(source.observedAt)
  if (observedAt !== null && (!Number.isFinite(observedAt) || observedAt <= 0)) {
    return { ok: false, error: 'noticeChannel.observedAt must be a positive millisecond timestamp or null' }
  }
  if (at > MAX_NOTICE_TIMESTAMP) {
    return { ok: false, error: 'noticeChannel.at exceeds the representable range' }
  }
  if (observedAt !== null && observedAt > MAX_NOTICE_TIMESTAMP) {
    return { ok: false, error: 'noticeChannel.observedAt exceeds the representable range' }
  }
  if (target && target.length > MAX_NOTICE_FIELD_CHARS) {
    return { ok: false, error: `noticeChannel.target exceeds ${MAX_NOTICE_FIELD_CHARS} character` }
  }
  const reason = source.reason ?? null
  const state = source.state as NoticeChannelState
  /*
   * Cross-field consistency (F2): status, reason code and observation time must be mutually interpretable, not allowed
   * There are contradictory records such as "observed but no arrival time" and "awaiting but observedAt".
   * Here fail-closed: rejection is safer than displaying a self-contradictory evidence.
   */
  if (state === 'observed') {
    if (reason !== 'agent-message-relayed' || observedAt === null || observedAt <= 0) {
      return { ok: false, error: 'noticeChannel: state=observed must reason=agent-message-relayed and observedAt>0' }
    }
  } else if (state === 'awaiting') {
    if (observedAt !== null || (reason !== null && reason !== 'TARGET_NOT_INJECTED')) {
      return { ok: false, error: 'noticeChannel: state=awaiting is not allowed with observedAt, reason can only be null/TARGET_NOT_INJECTED' }
    }
  } else if (state === 'not-observed') {
    if (observedAt !== null) {
      return { ok: false, error: 'noticeChannel: state=not-observed must not be accompanied by observedAt' }
    }
    if (!['NOT_OBSERVED_IN_SESSION_LOG', 'SESSION_UNAVAILABLE', 'TARGET_NOT_INJECTED'].includes(String(reason))) {
      return { ok: false, error: 'noticeChannel: reason for state=not-observed is illegal' }
    }
  }
  return {
    ok: true,
    value: {
      state,
      target: target || null,
      targetSource: typeof source.targetSource === 'string' ? source.targetSource.slice(0, MAX_NOTICE_FIELD_CHARS) : 'none',
      caller: readLeadAgentId(source.caller) ? readLeadAgentId(source.caller).slice(0, MAX_NOTICE_FIELD_CHARS) : null,
      at,
      observedAt,
      reason,
    },
  }
}

/**
 * Channel failure log: target/caller/timestamp/reason, four items are indispensable.
 *
 * This log is a reviewable credential for "not lost silently": main agent can be seen directly when reading the plan record.
 * Whether the preview of this subtask has arrived and what is the reason why it cannot arrive? Instead of just seeing one sentence
 * `subagent "lead" is unavailable` and there is no way to start.
 */
export function formatNoticeChannelLog(input: {
  subtaskId?: unknown
  target?: unknown
  caller?: unknown
  at?: unknown
  reason?: unknown
}): string {
  const subtaskId = typeof input.subtaskId === 'string' && input.subtaskId ? input.subtaskId : '?'
  const target = readLeadAgentId(input.target) || NOTICE_TARGET_MISSING_TEXT
  const caller = readLeadAgentId(input.caller) || 'pending-child'
  const rawAt = Number.isFinite(Number(input.at)) && Number(input.at) > 0 ? Number(input.at) : Date.now()
  // Values beyond the representable range of Date directly roll back to the current time to avoid the log function throwing RangeError by itself.
  const at = rawAt <= MAX_NOTICE_TIMESTAMP ? rawAt : Date.now()
  const reason = typeof input.reason === 'string' && input.reason ? input.reason : 'NOT_OBSERVED_IN_SESSION_LOG'
  return `${subtaskId} noticeChannel: target=${target} caller=${caller} at=${new Date(at).toISOString()} reason=${reason}`
}

/*
 * The calling form copied from subagent in [3.4.1][RC-6] in prompt (the only source).
 *
 * Compatible with two generations of host schema:
 *  - The old host parameter name is `agent_id` (fill in the parent session id injected by plugin);
 *  - DSH 0.2.3+ The parameter name is `agent` (fill in the root name or parent id declared by the host system prompt).
 * Note: The `"lead"` literal wrapped in double quotes must not be spelled out (history regressiontest prohibits the restoration of the old version `target: "lead"`).
 */
export function leadNoticeCallForm(leadAgentId: string): string {
  const id = readLeadAgentId(leadAgentId)
  return id
    ? `send_message({ agent_id: ${JSON.stringify(id)}, message: "..." }) (If the current host send_message parameter is named agent instead of agent_id, change the first parameter key name to agent)`
    : 'send_message({ agent_id: "<Parent session ID: This prompt is not injection>", message: "..." })'
}


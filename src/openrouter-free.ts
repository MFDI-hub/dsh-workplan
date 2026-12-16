/**
 * [3.5.4+openrouter-free] The free large model of OpenRouter is fully adapted to the core engine (zero-cycle dependency pure logic core).
 *
 * Goal: Let dsh-workplan run stably and smoothly on the OpenRouter All free model, covering:
 *  - Any model with `:free` suffix (such as qwen/qwen3-235b-a22b:free, deepseek/deepseek-r1:free,
 *    google/gemma-4-31b-it:free、google/gemma-4-26b-a4b-it:free、
 *    nvidia/nemotron-3-ultra-550b-a55b:free、nvidia/nemotron-3.5-super-vl:free、
 *    baidu/ernie-5.5-flash-preview:free、liquid/lfm-3-1.7b:free、
 *    particle-ai/particle-1:free, recursive/flint-v1.0:free, etc.);
 *  - `openrouter/free` automatic blind box routing;
 *  - Free model without tool calling (Function Calling) capability;
 *  - Reject free nodes (such as Gemma, etc.) with `role: "system"` (Developer instruction not enabled);
 *  - Output the inference model wrapped with `<think>...</think>` / `<thought>` / Markdown code blocks;
 *  - Full-link process-level `llm/stream` throttling and 429 cooling (covering the main planner and sub-session multiple rounds of tool calls);
 *  - Lightweight free models with small windows (8K–32K) and small output ceilings (2K–4K), as well as deep decomposition of complex tasks with large windows.
 *
 * Design red lines:
 *  - Non-OpenRouter free model 100% zero behavior changes, zero overhead, zero KV prefix changes;
 *  - `llm/stream` listener will never overwrite frozen `options` (strictly comply with DSH host deep freeze contract);
 *  runtime.ts / llm-rules.ts / host.ts,
 *    Completely eliminate the cycledependency;
 *  - All scheduled waits are ordinary setTimeouts that can be interrupted immediately by AbortSignal (strictly comply with the handle-policy static contract).
 */

export type OpenRouterFreeMode = 'auto' | 'on' | 'off'

export interface OpenRouterFreeProfile {
  /** Whether to hit OpenRouter free model adaptation mode */
  active: boolean
  /** Hit reason, for telemetry and diagnostics display */
  reason: string
  /** Whether it is `openrouter/free` random free routing router */
  isFreeRouter: boolean
  /** Whether it is necessary to actively merge the system message into the first user message (such as Gemma and other models that reject system/developer instructions) */
  preferMergedSystem: boolean
  /** Prefer not to use multiple rounds of compositing assistant draft fix (partially freeupstream rejects or breaks compositing assistant messages) */
  preferSingleTurnRepair: boolean
  /** Is there known lack or extremely unstable support for Function Calling/tool calling (can be overridden by runtimecache or resolveModelInfo) */
  likelyNoTools: boolean
  /** Recommended defaultsubtask concurrency (free model default 1 strictly serial, to prevent concurrency from instantly crashing through RPM current limit) */
  recommendedConcurrency: number
  /** Recommended planner silent timeout lower limit (milliseconds; free inference model queuing is slow, default raised to 180s) */
  recommendedPlannerIdleTimeoutMs: number
  /** Recommended maximum number of characters for the context background (to prevent overflow of the small window free model context) */
  recommendedContextChars: number
  /** Minimum throttling interval between requests (milliseconds, default 3200ms ≈ ≤18 RPM, avoid OpenRouter 20 RPM hard current limit) */
  minRequestIntervalMs: number
  /** Current limit (429) retry backoff benchmark milliseconds (default 4000ms, exponential growth 4s → 8s → 16s → 30s) */
  rateLimitBackoffBaseMs: number
  /** The maximum number of attempts when the planner encounters current throttling/upstream transient errors */
  plannerMaxRateLimitAttempts: number
  /** Maximum additional retry times when subtask encounters current limit/upstream instantaneous error */
  subtaskMaxRateLimitRetries: number
}

export const OPENROUTER_FREE_MODE_ENV = 'DSH_WORKPLAN_OPENROUTER_FREE_MODE'
export const OPENROUTER_FREE_MIN_INTERVAL_ENV = 'DSH_WORKPLAN_OPENROUTER_FREE_MIN_INTERVAL_MS'
export const OPENROUTER_FREE_RATE_LIMIT_BASE_ENV = 'DSH_WORKPLAN_OPENROUTER_RATE_LIMIT_BASE_MS'
export const OPENROUTER_NO_TOOLS_MODE_ENV = 'DSH_WORKPLAN_NO_TOOLS_MODE'
export const SUBTASK_CONCURRENCY_ENV = 'DSH_WORKPLAN_SUBTASK_CONCURRENCY'

const DEFAULT_MIN_REQUEST_INTERVAL_MS = 3200
const DEFAULT_RATE_LIMIT_BACKOFF_BASE_MS = 4000
const MAX_RATE_LIMIT_BACKOFF_MS = 45_000
const CAPABILITY_CACHE_TTL_MS = 30 * 60 * 1000
const CAPABILITY_CACHE_MAX = 128

const SYSTEM_ROLE_ALLERGIC_RE = /(?:^|\/)(?:gemma[-_.]?[1-9]|mistral-7b-instruct|zephyr|openchat|mythomist|toppy|cinematika)/i
const LIKELY_NO_TOOLS_FREE_RE = /(?:^|\/)(?:gemma[-_.]?[1-9](?:n)?-(?:1b|2b|4b|7b|9b|12b|26b|27b|31b)|llama-3\.2-(?:1b|3b)|deepseek-r1(?:-distill)?(?::free|$)|qwq-32b(?::free|$)|lfm-?(?:[1-9](?:\.\d+)?)?-(?:1\.2b|1\.7b|2b|3b)|dolphin-.*:free)/i
const FLAGSHIP_LARGE_FREE_RE = /(?:(?:^|[-_/:.])(?:70|72|100|110|120|123|235|405|480|500|501|550|671)b(?:$|[-_/:.])|(?:^|\/)(?:deepseek-(?:chat|v3|r1(?!-distill))|kimi-k2|qwen3-coder-480b|llama-3\.3-70b|llama-3\.1-405b|nemotron-3-ultra|nemotron-3\.5-super(?:-vl)?))/i

/**
 * Self-learning ability during runtime cache (press `${provider}/${model}`, 30 minutes TTL, upper limit 128 items):
 * Even if OpenRouter launches a brand new free model tomorrow, as long as it returns for the first time in runtime
 * "System role is not supported / reasoning is not supported / tools are not supported", this cache will remember it immediately,
 * There is no need to step into the trap again with session and subsequent task.
 */
export interface LearnedModelQuirks {
  noSystemRole?: boolean
  noReasoningEffort?: boolean
  noToolCalling?: boolean
  noMultiTurnSyntheticAssistant?: boolean
  updatedAt: number
}

const learnedQuirksCache = new Map<string, LearnedModelQuirks>()

function quirkKey(provider?: string | null, model?: string | null): string {
  const p = String(provider ?? '').trim().toLowerCase()
  const m = String(model ?? '').trim().toLowerCase()
  if (!m) return ''
  return `${p}/${m}`
}

export function getLearnedModelQuirks(provider?: string | null, model?: string | null): LearnedModelQuirks | null {
  const key = quirkKey(provider, model)
  if (!key) return null
  const entry = learnedQuirksCache.get(key)
  if (!entry) return null
  if (Date.now() - entry.updatedAt >= CAPABILITY_CACHE_TTL_MS) {
    learnedQuirksCache.delete(key)
    return null
  }
  return entry
}

export function recordLearnedModelQuirk(
  provider: string | null | undefined,
  model: string | null | undefined,
  patch: Partial<Omit<LearnedModelQuirks, 'updatedAt'>>,
): void {
  const key = quirkKey(provider, model)
  if (!key) return
  const prev = getLearnedModelQuirks(provider, model)
  if (!prev && learnedQuirksCache.size >= CAPABILITY_CACHE_MAX) {
    const oldest = learnedQuirksCache.keys().next().value
    if (oldest !== undefined) learnedQuirksCache.delete(oldest)
  }
  learnedQuirksCache.set(key, {
    ...(prev ?? {}),
    ...patch,
    updatedAt: Date.now(),
  })
}

export function clearLearnedModelQuirks(): void {
  learnedQuirksCache.clear()
}

function parseNonNegativeIntEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (typeof raw !== 'string' || raw.trim() === '') return fallback
  const n = Number(raw.trim())
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback
}

export function resolveOpenRouterFreeMode(envOverride?: string | null): OpenRouterFreeMode {
  const raw = String(envOverride ?? process.env[OPENROUTER_FREE_MODE_ENV] ?? '').trim().toLowerCase()
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return 'off'
  if (raw === '1' || raw === 'true' || raw === 'on' || raw === 'yes' || raw === 'force') return 'on'
  return 'auto'
}

/**
 * Accurately determine whether the current provider/model belongs to the OpenRouter free model:
 *  - The model name ends with `:free` (OpenRouter is the standard suffix for all free models, and it also takes effect across any custom provider alias);
 *  - The model name is `openrouter/free` (OpenRouter free automatic routing);
 *  - provider contains `openrouter` and model name contains `:free` / `/free` / `-free`;
 *  - or the environment variable `DSH_WORKPLAN_OPENROUTER_FREE_MODE=1` to explicitly force On.
 */
export function isOpenRouterFreeModel(
  provider?: string | null,
  model?: string | null,
  envOverride?: string | null,
): boolean {
  const mode = resolveOpenRouterFreeMode(envOverride)
  if (mode === 'off') return false
  if (mode === 'on') return true
  const p = String(provider ?? '').trim().toLowerCase()
  const m = String(model ?? '').trim().toLowerCase()
  if (!m) return false
  if (m.endsWith(':free') || m.includes(':free') || m.includes('(free)')) return true
  if (m === 'openrouter/free' || m === 'free') return true
  if (p.includes('openrouter') && /(?:^|[\s/:_-])free(?:$|[\s)\]:_-])/i.test(m)) return true
  return false
}

/** Is it a clear flagship free model with large parameters (70B+ / nemotron-3-ultra / nemotron-3.5-super / qwen3-235b, etc.) */
export function isFlagshipFreeModel(model?: string | null): boolean {
  const m = String(model ?? '').trim().toLowerCase()
  if (!m) return false
  return FLAGSHIP_LARGE_FREE_RE.test(m)
}

/**
 * Determine whether a OpenRouter free model should automatically be considered a lightweight/weak model (automatic enable 3.5.4 RAT microprotocol with foolproof guardrails):
 *  - `openrouter/free` Random routing: must be regarded as a weak model (may be routed to a small parameter model at any time);
 *  - Except for 70B+/flagship large models (such as llama-3.3-70b:free / qwen3-235b:free / deepseek-r1:free / nemotron-3-ultra-550b:free / nemotron-3.5-super-vl:free);
 *  - The remaining free small and medium-sized models (such as 1B–32B, community/free preview model without parameter identification, air/flash/mini/nano) are considered weak models.
 */
export function isOpenRouterFreeWeakCandidate(model?: string | null): boolean {
  const m = String(model ?? '').trim().toLowerCase()
  if (!m) return false
  if (m === 'openrouter/free' || m === 'free') return true
  if (!m.includes(':free') && !m.includes('(free)')) return false
  if (FLAGSHIP_LARGE_FREE_RE.test(m)) return false
  return true
}

/**
 * Comprehensive static features + self-learning cache during runtime + environment variables, parse the complete OpenRouter free model adaptation file.
 * Returns `active: false` for non-OpenRouter free models, zero intrusion into existing logic.
 */
export function resolveOpenRouterFreeProfile(
  provider?: string | null,
  model?: string | null,
  options?: { envMode?: string | null },
): OpenRouterFreeProfile {
  const active = isOpenRouterFreeModel(provider, model, options?.envMode)
  const m = String(model ?? '').trim().toLowerCase()
  const quirks = getLearnedModelQuirks(provider, model)
  if (!active) {
    return {
      active: false,
      reason: 'standard',
      isFreeRouter: false,
      preferMergedSystem: Boolean(quirks?.noSystemRole),
      preferSingleTurnRepair: Boolean(quirks?.noMultiTurnSyntheticAssistant),
      likelyNoTools: Boolean(quirks?.noToolCalling),
      recommendedConcurrency: 5,
      recommendedPlannerIdleTimeoutMs: 90_000,
      recommendedContextChars: 6000,
      minRequestIntervalMs: 0,
      rateLimitBackoffBaseMs: 500,
      plannerMaxRateLimitAttempts: 3,
      subtaskMaxRateLimitRetries: 0,
    }
  }
  const isFreeRouter = m === 'openrouter/free' || m === 'free'
  const preferMergedSystem = Boolean(quirks?.noSystemRole) || SYSTEM_ROLE_ALLERGIC_RE.test(m)
  const preferSingleTurnRepair = Boolean(quirks?.noMultiTurnSyntheticAssistant) || isFreeRouter || preferMergedSystem
  const likelyNoTools = Boolean(quirks?.noToolCalling) || LIKELY_NO_TOOLS_FREE_RE.test(m)
  const reason = resolveOpenRouterFreeMode(options?.envMode) === 'on'
    ? 'env-forced'
    : (isFreeRouter ? 'openrouter-free-router' : 'openrouter-free-suffix')
  return {
    active: true,
    reason,
    isFreeRouter,
    preferMergedSystem,
    preferSingleTurnRepair,
    likelyNoTools,
    recommendedConcurrency: 1,
    recommendedPlannerIdleTimeoutMs: 180_000,
    recommendedContextChars: 2000,
    minRequestIntervalMs: parseNonNegativeIntEnv(OPENROUTER_FREE_MIN_INTERVAL_ENV, DEFAULT_MIN_REQUEST_INTERVAL_MS),
    rateLimitBackoffBaseMs: parseNonNegativeIntEnv(OPENROUTER_FREE_RATE_LIMIT_BASE_ENV, DEFAULT_RATE_LIMIT_BACKOFF_BASE_MS),
    plannerMaxRateLimitAttempts: 5,
    subtaskMaxRateLimitRetries: 3,
  }
}

/**
 * Analyze the effective subtask concurrency number during runtime:
 *  - Explicit `DSH_WORKPLAN_SUBTASK_CONCURRENCY` always takes precedence;
 *  - OpenRouter free model is automatically narrowed to `1` (strictly serial, completely avoiding 5-way salvos from instantly crashing through 20 RPM);
 *  - Regular models maintain `defaultConcurrency` (default 5).
 */
export function resolveEffectiveSubtaskConcurrency(
  provider?: string | null,
  model?: string | null,
  defaultConcurrency = 5,
): number {
  const raw = process.env[SUBTASK_CONCURRENCY_ENV]
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.trim())
    if (Number.isInteger(n) && n >= 1) return Math.min(20, n)
  }
  if (isOpenRouterFreeModel(provider, model)) return 1
  return Math.max(1, defaultConcurrency)
}

/* ==========================================================================
 * Error diagnostics and adaptive downgrade judgment (429 current limit / system role rejection / reasoning rejection / no tool support)
 * ========================================================================== */

function errorTextOf(error: unknown): string {
  if (!error) return ''
  if (typeof error === 'string') return error
  const parts: string[] = []
  let cur: any = error
  for (let depth = 0; depth < 5 && cur != null; depth += 1) {
    if (typeof cur.code === 'string' && cur.code) parts.push(cur.code)
    if (typeof cur.details === 'string' && cur.details) parts.push(cur.details)
    if (typeof cur.message === 'string' && cur.message) parts.push(cur.message)
    if (typeof cur.diagnostic === 'string' && cur.diagnostic) parts.push(cur.diagnostic)
    cur = cur.cause
  }
  return parts.join(' | ')
}

/** Whether it is OpenRouter 429 current limit or upstream free node instantaneous congestion/unavailable error */
export function isRateLimitOrUpstreamTransientError(error: unknown): boolean {
  const text = errorTextOf(error)
  if (!text) return false
  return /\b(?:429|502|503|504|529)\b|RATE_LIMIT|rate[- ]?limit|too many requests|temporarily rate[- ]?limited|upstream.*(?:limit|overload|busy|unavailable|error)|provider returned error|overloaded|capacity|quota.*minute|requests per minute|\brpm\b|try again (?:later|in)/i.test(text)
}

/** Whether `role: "system"` is rejected for upstream (such as Google Gemma's Developer instruction is not enabled) */
export function isSystemRoleUnsupportedError(error: unknown): boolean {
  const text = errorTextOf(error)
  if (!text) return false
  return /developer instruction is not enabled|system (?:message|role|instruction|prompt)s? (?:are|is)? ?not (?:supported|enabled|allowed)|unsupported role[:\s"']*system|cannot use system|roles? must alternate/i.test(text)
}

/** Whether to reject `reasoningEffort` / `reasoning` fields for upstream */
export function isReasoningEffortUnsupportedError(error: unknown): boolean {
  const text = errorTextOf(error)
  if (!text) return false
  return /UNSUPPORTED_REASONING_EFFORT|reasoning[_\s-]?effort.*(?:not supported|unsupported|invalid|unknown)|does not support reasoning|reasoning (?:is|parameters? are) not supported|extra inputs are not permitted.*reasoning/i.test(text)
}

/** Whether it is a model or OpenRouter free upstream node does not support tool calling (Function Calling) */
export function isToolCallingUnsupportedError(error: unknown): boolean {
  const text = errorTextOf(error)
  if (!text) return false
  return /no endpoints found that support tool use|does not support tool|tools? (?:are|is) not supported|function calling is not supported|tool[_\s-]?use (?:is )?not supported|tool[_\s-]?choice.*not supported|unsupported.*(?:tool|function)|cannot use tools/i.test(text)
}

/**
 * Check that the model metadata returned by `llm.resolveModelInfo` explicitly states that tool calls are not supported.
 * Return value:
 *  - `false`: metadata explicitly states that tool is not supported;
 *  - `true`: metadata explicitly declares support for tool;
 *  - `null`: host did not return this field (unknown).
 */
export function detectToolSupportFromModelInfo(info: any): boolean | null {
  if (!info || typeof info !== 'object') return null
  if (typeof info.supportsTools === 'boolean') return info.supportsTools
  if (typeof info.toolCalling === 'boolean') return info.toolCalling
  if (typeof info.tools === 'boolean') return info.tools
  const caps = info.capabilities
  if (caps && typeof caps === 'object') {
    if (typeof caps.tools === 'boolean') return caps.tools
    if (typeof caps.toolCalling === 'boolean') return caps.toolCalling
    if (typeof caps.functionCalling === 'boolean') return caps.functionCalling
  }
  const supportedParams = info.supported_parameters ?? info.supportedParameters
  if (Array.isArray(supportedParams) && supportedParams.length > 0) {
    const normalized = supportedParams.map((item: any) => String(item).trim().toLowerCase())
    return normalized.includes('tools') || normalized.includes('functions')
  }
  return null
}

/**
 * Analyze whether the model should enter "tool-free direct access to mode" (so that free models that do not support Function Calling can successfully answer and complete task):
 *  - `DSH_WORKPLAN_NO_TOOLS_MODE=off|0|false` → never skip tool stream;
 *  - `DSH_WORKPLAN_NO_TOOLS_MODE=on|1|true` → Force enable to avoid tool passthrough;
 *  - `auto` (default): Automatically takes effect when host metadata explicitly states that there is no tool capability, or `isToolCallingUnsupportedError` has been caught at runtime.
 *    Prioritize trust in host `modelInfo` and cache measured during runtime to avoid accidentally damaging the new version model that supports tools.
 */
export function shouldUseNoToolsDirectMode(input: {
  provider?: string | null
  model?: string | null
  modelInfo?: any
  envOverride?: string | null
}): { enabled: boolean; reason: string } {
  const mode = String(input.envOverride ?? process.env[OPENROUTER_NO_TOOLS_MODE_ENV] ?? '').trim().toLowerCase()
  if (mode === '0' || mode === 'false' || mode === 'off' || mode === 'no') {
    return { enabled: false, reason: 'env-off' }
  }
  if (mode === '1' || mode === 'true' || mode === 'on' || mode === 'yes') {
    return { enabled: true, reason: 'env-forced' }
  }
  const learned = getLearnedModelQuirks(input.provider, input.model)
  if (learned?.noToolCalling) {
    return { enabled: true, reason: 'learned-runtime-no-tools' }
  }
  const metaSupport = detectToolSupportFromModelInfo(input.modelInfo)
  if (metaSupport === false) {
    return { enabled: true, reason: 'model-info-no-tools' }
  }
  if (metaSupport === true) {
    return { enabled: false, reason: 'model-info-supports-tools' }
  }
  return { enabled: false, reason: 'assumed-supported' }
}

/**
 * Parse the waiting time (milliseconds) recommended by upstream from the 429 error text, and return null if there is no prompt.
 * `retry-after: 15` / `try again in 8 seconds` / `wait 5000ms`.
 */
export function parseRetryAfterMs(error: unknown): number | null {
  const text = errorTextOf(error)
  if (!text) return null
  const msMatch = /(?:retry[- ]?after|try again in|wait)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*ms\b/i.exec(text)
  if (msMatch) {
    const val = Math.round(Number(msMatch[1]))
    if (Number.isFinite(val) && val > 0) return Math.min(MAX_RATE_LIMIT_BACKOFF_MS, val)
  }
  const secMatch = /(?:retry[- ]?after|try again in|reset(?:s)? in|wait)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)?\b/i.exec(text)
  if (secMatch) {
    const val = Math.round(Number(secMatch[1]) * 1000)
    if (Number.isFinite(val) && val > 0) return Math.min(MAX_RATE_LIMIT_BACKOFF_MS, val)
  }
  return null
}

/**
 * Calculate the exponential backoff duration (in milliseconds) for OpenRouter free model throttling/transient failure.
 */
export function computeOpenRouterRetryDelayMs(input: {
  attempt: number
  error?: unknown
  baseMs?: number
  maxMs?: number
  jitter?: boolean
}): number {
  const base = Math.max(0, Number.isFinite(Number(input.baseMs)) ? Number(input.baseMs) : DEFAULT_RATE_LIMIT_BACKOFF_BASE_MS)
  const cap = Math.max(base, Number.isFinite(Number(input.maxMs)) ? Number(input.maxMs) : MAX_RATE_LIMIT_BACKOFF_MS)
  const retryAfter = parseRetryAfterMs(input.error)
  const exp = Math.min(cap, base * 2 ** Math.max(0, (input.attempt || 1) - 1))
  const chosen = retryAfter !== null ? Math.min(cap, Math.max(retryAfter, base)) : exp
  if (chosen <= 0) return 0
  if (input.jitter === false) return Math.round(chosen)
  return Math.round(chosen * (0.85 + Math.random() * 0.3))
}

/* ==========================================================================
 * Process-level shared throttle + 429 shared cooling window + full-link read-only llm/stream escort
 * ========================================================================== */

let openRouterLastRequestAt = 0
let openRouterCooldownUntil = 0
let activeStreamObserverCount = 0

function sleepAbortableLocal(signal: any, ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const finish = () => {
      if (timer !== null) clearTimeout(timer)
      timer = null
      signal?.removeEventListener?.('abort', onAbort)
      resolve()
    }
    const onAbort = () => finish()
    if (signal?.aborted) {
      resolve()
      return
    }
    timer = setTimeout(finish, ms)
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })
}

/** When a 429 current limit is encountered, the global shared cooling deadline is advanced to prevent all subsequent requests from immediately hitting the current limit wall again. */
export function recordOpenRouterCooldown(delayMs: number, now = Date.now()): void {
  if (!Number.isFinite(delayMs) || delayMs <= 0) return
  openRouterCooldownUntil = Math.max(openRouterCooldownUntil, now + delayMs)
}

/** Whether the process-level `llm/stream` unified throttling observer is currently mounted. */
export function isOpenRouterStreamObserverActive(): boolean {
  return activeStreamObserverCount > 0
}

/** Only used by test to reset the shared throttling state */
export function resetOpenRouterPacingState(): void {
  openRouterLastRequestAt = 0
  openRouterCooldownUntil = 0
}

/**
 * OpenRouter Free model pre-request throttling (atomic reservation of sending slots to prevent concurrency and race conditions):
 *  - Respect both the "minimum interval since the last request" and the "429 shared cooling window";
 *  - Non-free model or `skipIfStreamObserverActive` and the stream observer is activated in 0ms to avoid repeated waiting;
 *  - Can be interrupted by AbortSignal milliseconds.
 */
export async function paceOpenRouterFreeRequest(
  profile: OpenRouterFreeProfile,
  signal?: any,
  opts?: { skipIfStreamObserverActive?: boolean },
): Promise<number> {
  if (!profile.active) return 0
  if (opts?.skipIfStreamObserverActive && activeStreamObserverCount > 0) return 0
  const now = Date.now()
  const baseSlot = Math.max(now, openRouterCooldownUntil)
  const targetAt = profile.minRequestIntervalMs > 0 && openRouterLastRequestAt > 0
    ? Math.max(baseSlot, openRouterLastRequestAt + profile.minRequestIntervalMs)
    : baseSlot
  openRouterLastRequestAt = targetAt
  const waitMs = targetAt - now
  if (waitMs > 0) {
    await sleepAbortableLocal(signal, waitMs)
  }
  return waitMs
}

function observeOpenRouterFailureSignal(
  provider: string | null | undefined,
  model: string | null | undefined,
  profile: OpenRouterFreeProfile,
  errOrFailure: unknown,
): void {
  if (!errOrFailure) return
  if (isRateLimitOrUpstreamTransientError(errOrFailure)) {
    const delayMs = computeOpenRouterRetryDelayMs({
      attempt: 1,
      error: errOrFailure,
      baseMs: profile.rateLimitBackoffBaseMs,
    })
    recordOpenRouterCooldown(delayMs)
  }
  if (isToolCallingUnsupportedError(errOrFailure)) {
    recordLearnedModelQuirk(provider, model, { noToolCalling: true })
  }
  if (isSystemRoleUnsupportedError(errOrFailure)) {
    recordLearnedModelQuirk(provider, model, {
      noSystemRole: true,
      noMultiTurnSyntheticAssistant: true,
    })
  }
  if (isReasoningEffortUnsupportedError(errOrFailure)) {
    recordLearnedModelQuirk(provider, model, { noReasoningEffort: true })
  }
}

/**
 * Process-level full-link `llm/stream` read-only escort:
 *  - Covers every step of the tool loop call within the main planner, root session, and all sub-sessions (no longer limited to dispatch/planning entry);
 *  - Never overwrite deep-frozen `options` objects;
 *  - synchronous passthrough to `next()` for non-OpenRouter free models, 0 extra microtask, 0 latency, 0 wrapping;
 *  - Automatically queue throttling in front of the stream for the OpenRouter free model, and learn 429 cooldowns and model quirks on the fly on `finish.error`/throw.
 */
export function observeOpenRouterFreeStream(ctx: any): () => void {
  try {
    if (!ctx || typeof ctx.on !== 'function') return () => {}
    activeStreamObserverCount += 1
    let disposed = false
    const dispose = ctx.on('llm/stream', (options: any, next: () => AsyncIterable<any>) => {
      const provider = options?.provider
      const model = options?.model
      if (!isOpenRouterFreeModel(provider, model)) {
        return next()
      }
      const profile = resolveOpenRouterFreeProfile(provider, model)
      const signal = options?.signal
      return (async function* () {
        await paceOpenRouterFreeRequest(profile, signal)
        try {
          const stream = next()
          for await (const chunk of stream) {
            if (chunk && chunk.type === 'finish' && chunk.reason?.kind === 'error') {
              observeOpenRouterFailureSignal(provider, model, profile, chunk.reason.failure ?? chunk.reason)
            }
            yield chunk
          }
        } catch (err) {
          observeOpenRouterFailureSignal(provider, model, profile, err)
          throw err
        }
      })()
    })
    return () => {
      if (!disposed) {
        disposed = true
        activeStreamObserverCount = Math.max(0, activeStreamObserverCount - 1)
      }
      try {
        if (typeof dispose === 'function') dispose()
      } catch {
        /* fail-open: hostuninstallphase cleanup failure does not block exit */
      }
    }
  } catch {
    return () => {}
  }
}

/* ==========================================================================
 * Thought chain label stripping + System-Role compatible collapse + Complexity adaptive free planning prompt
 * ========================================================================== */

const CLOSED_REASONING_TAG_RE = /<(?:think|thought|reasoning|reflection)\b[^>]*>[\s\S]*?<\/(?:think|thought|reasoning|reflection)>/gi

/**
 * Stripped inference model (DeepSeek R1 / QwQ / Qwen3 / Nemotron, etc.) output in the text
 * `<think>...</think>` / `<thought>...</thought>`
 * Safety guarantee: If the text is empty after stripping (very few models write the entire answer inside `<think>`),
 * Only remove the start and end tags themselves and keep the inner text, ensuring that the real JSON is not lost.
 */
export function stripReasoningTags(text: string): string {
  if (typeof text !== 'string' || !text) return ''
  if (!/<(?:think|thought|reasoning|reflection)\b/i.test(text)) return text
  const stripped = text.replace(CLOSED_REASONING_TAG_RE, '').trim()
  if (stripped.length > 0) return stripped
  return text
    .replace(/<\/?(?:think|thought|reasoning|reflection)\b[^>]*>/gi, '')
    .trim()
}

/**
 * Peel off the Markdown code fence that is mistakenly wrapped in the outer layer of the evidence block (free models often put another layer of ```json... ``` in WORKPLAN_EVIDENCE marker).
 */
export function unwrapMarkdownJsonFence(text: string): string {
  const trimmed = String(text ?? '').trim()
  if (!trimmed.startsWith('```')) return trimmed
  const closed = /^```(?:json|JSON)?\s*\n?([\s\S]*?)```$/m.exec(trimmed)
  if (closed) return closed[1].trim()
  return trimmed.replace(/^```(?:json|JSON)?\s*\n?/, '').trim()
}

/**
 * Safely collapse the `system + user (+ assistant + user)` message array into a message array without `role: "system"`,
 * Free model of OpenRouter for compatibility with Gemma and others that rejects `system` / `developer` directives.
 */
export function mergeSystemIntoUserMessages(messages: any[]): any[] {
  if (!Array.isArray(messages) || messages.length === 0) return messages
  const systemTexts: string[] = []
  const rest: any[] = []
  for (const msg of messages) {
    if (!msg || typeof msg !== 'object') continue
    if (msg.role === 'system') {
      const txt = Array.isArray(msg.content)
        ? msg.content.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean).join('\n')
        : (typeof msg.content === 'string' ? msg.content : '')
      if (txt.trim()) systemTexts.push(txt.trim())
    } else {
      rest.push(msg)
    }
  }
  if (systemTexts.length === 0) return messages
  const sysPrefix = `[System Instructions]\n${systemTexts.join('\n\n')}\n\n[Task Request]\n`
  if (rest.length === 0) {
    return [{ role: 'user', content: [{ type: 'text', text: sysPrefix }] }]
  }
  const first = rest[0]
  if (first.role === 'user') {
    const firstText = Array.isArray(first.content)
      ? first.content.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean).join('\n')
      : (typeof first.content === 'string' ? first.content : '')
    return [
      { ...first, content: [{ type: 'text', text: `${sysPrefix}${firstText}` }] },
      ...rest.slice(1),
    ]
  }
  return [
    { role: 'user', content: [{ type: 'text', text: sysPrefix }] },
    ...rest,
  ]
}

/**
 * OpenRouter Free model-specific complexity × output window adaptive planner system prompt:
 *  - `light`: 1 phase 1-2 subtask, extremely save token;
 *  - `moderate`: 1-2 phase 2-4 subtask;
 *  super-vl / >=16K output):
 *    Release 2-4 phase 3-6 atoms phase (including the final phase independent verification/summarization to ensure high quality of complex task without reducing dimensionality);
 *  - `heavy` + small output window (<=8192 output or openrouter/free 4K routing):
 *    2-3 phase 2-4 high-density compact subtask (<=60 words) to prevent output truncation.
 */
export function buildCompactFreePlannerSystemPrompt(
  departmentIds: readonly string[],
  options?: {
    complexity?: 'light' | 'moderate' | 'heavy'
    maxOutputTokens?: number | null
    isFlagshipFree?: boolean
    isFreeRouter?: boolean
  },
): string {
  const deptList = departmentIds.join(', ')
  const complexity = options?.complexity ?? 'moderate'
  const maxOut = Number(options?.maxOutputTokens)
  const isTinyOutput = options?.isFreeRouter === true || (Number.isFinite(maxOut) && maxOut > 0 && maxOut <= 8192)
  const isCapableHeavy = complexity === 'heavy' && !isTinyOutput && (
    options?.isFlagshipFree === true
    || (Number.isFinite(maxOut) && maxOut >= 16384)
    || !Number.isFinite(maxOut)
    || maxOut <= 0
  )

  const scaleRule = complexity === 'light'
    ? '2. Simpletask only dismantles 1 phase, total 1-2 Atom subtask (single task can solve the problem without multiple splits; each string <=80 words).'
    : complexity === 'heavy'
      ? (isCapableHeavy
        ? '2. Complex task is broken down according to the real dependency 2-4 phase, total 3-6 An atom with a single responsibility subtask (the last phase must contain independent verification/Summarize subtask to ensure complex task high-quality closed loop; each string <=100 words, do not pile them up redundantly).'
        : '2. The complex code is limited by the small output window, split into 2-3 codes, and a total of 2-4 high-density atoms (the last code contains independent verification/finishing; each string <=60 words, strictly prevent truncation).')
      : '2. Medium task is divided into 1-2 phase, a total of 2-4 atoms subtask (each string <=85 words, to avoid verbosity leading to output truncation).'

  return [
    'You are task decomposition planner. Only output a legal JSON object (Markdown fences, additional explanations, <think> content mixed with JSON, only half-width symbols,: " { } [ ] are strictly prohibited).',
    '',
    'Hard requirements (adaptive streamlining mode, adapting free models and inference models):',
    '1. First output the short top-level fields (version, title, taskUnderstanding, contradictions, risks, verification, practiceLoop), and then output the stages to completely avoid missing or truncating the tail fields after long nesting.',
    scaleRule,
    `3. department must be strictly selected from the following IDs:${deptList}。`,
    '4. Each project has a single goal, a single main product, and does not contain coordinating conjunctions (and/simultaneously/in addition/and); methods, outputs, acceptance, and qualityRequirements must all be non-empty arrays and be machine-checkable (files/commands/values are given, and "ok/pass" is prohibited).',
    '5. Write only dependsOn and directly prefix subtask ID (write [] without dependency); write "low" for reasoningEffort (write "high" or "medium" for complex key items).',
    '6. taskUnderstanding.anchors retains the key path/number/version/constraints in the user’s original text; do not output originalRequest (the platform automatically backfills).',
    '',
    'The output must be strictly according to this JSON structure (all 8 top-level keys are indispensable):',
    '{',
    '  "version": 1,',
    '"title": "Short title",',
    '"taskUnderstanding": {"anchors": ["key elements"], "deliverable": "deliverable", "successCriteria": ["acceptance criteria"], "constraints": ["constraints"], "knownFacts": [], "unknowns": [], "assumptions": []},',
    '"contradictions": {"primary": {"statement": "main contradiction", "evidence": ["basis"], "whyPrimary": "key reason"}, "secondary": [], "transformationConditions": []},',
    '"risks": [{"risk": "Key risks", "likelihood": "low", "impact": "impact", "mitigation": "response", "trigger": "trigger signal"}],',
    '"verification": [{"item": "acceptance item", "method": "Verification method", "evidence": "evidence form"}],',
    '"practiceLoop": {"plan": "Planning points", "do": "Execution points", "check": "Check points", "act": "Final corrections"},',
    '"stages": [{"id": "S1", "name": "phaseName", "goal": "phaseGoal", "rationale": "reason", "checkpoint": "checkpoint", "subtasks": [{"id": "T1", "title": "subtasktitle", "department": "engineering", "departmentRationale": "department matching basis", "role": "field expert", "objective": "Clear goal", "method": ["specific steps"], "inputs": ["input"], "outputs": ["product path"], "dependsOn": [], "qualityRequirements": ["specific quality requirements"], "acceptance": ["Specific verifiable conditions"], "risk": "Main risks", "estimateMinutes": 5, "reasoningEffort": "low"}]}]',
    '}',
  ].join('\n')
}

/* ==========================================================================
 * Lossless line format normalization (never fabricate missing business content) + closed-loop incremental patching of top-level missing fields
 * ========================================================================== */

const FREE_VALID_EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max'])

const FREE_EFFORT_ALIASES: Record<string, string> = {
  low: 'low',
  none: 'low',
  minimal: 'low',
  min: 'low',
  off: 'low',
  fast: 'low',
  quick: 'low',
  normal: 'low',
  default: 'low',
  standard: 'low',
  light: 'low',
  simple: 'low',
  medium: 'medium',
  med: 'medium',
  moderate: 'medium',
  balanced: 'medium',
  in: 'medium',
  high: 'high',
  deep: 'high',
  heavy: 'high',
  very_high: 'high',
  veryhigh: 'high',
  ultra: 'high',
  xhigh: 'xhigh',
  max: 'max',
  maximum: 'max',
  extreme: 'max',
  highest: 'max',
}

const FREE_DEPARTMENT_ALIASES: Array<{ id: string; pattern: RegExp }> = [
  { id: 'finance', pattern: /(?:^|[\s/_-])(?:finance|financial|fin|quant|investment|investing|trading|etf|stock|fund|macro|economics|accounting)(?:$|[\s/_-])|Finance|Finance|investment|Investment research|fund|stocks|Quantify|Macro|economy|Finance/i },
  { id: 'research', pattern: /(?:^|[\s/_-])(?:research|researcher|analysis|analyst|investigation|market|strategy|study)(?:$|[\s/_-])|Research|Research|analysis|research report|market|Strategy|intelligence/i },
  { id: 'data', pattern: /(?:^|[\s/_-])(?:data|analytics|bi|ml|ai|data-science|scientist|statistics|stat)(?:$|[\s/_-])|data|Statistics|algorithm|Modeling|indicator/i },
  { id: 'writing', pattern: /(?:^|[\s/_-])(?:writing|writer|content|editorial|docs|documentation|copywriting|report)(?:$|[\s/_-])|copywriting|writing|documentation|Edit|report|content|compose/i },
  { id: 'engineering', pattern: /(?:^|[\s/_-])(?:engineering|engineer|eng|dev|developer|development|backend|frontend|fullstack|software|code|coding|tech|architect|architecture)(?:$|[\s/_-])|Engineering|develop|R&D|technology|backend|front end|architecture|Programming|code/i },
  { id: 'qa', pattern: /(?:^|[\s/_-])(?:qa|test|testing|quality|sdet|verification|verify)(?:$|[\s/_-])|test|Quality inspection|quality|acceptance|Verify/i },
  { id: 'security', pattern: /(?:^|[\s/_-])(?:security|sec|infosec|appsec|cybersecurity|audit)(?:$|[\s/_-])|safe|penetration|Risk control audit|loopholes/i },
  { id: 'devops', pattern: /(?:^|[\s/_-])(?:devops|sre|infra|infrastructure|cloud|ci|cd|deploy|deployment|release)(?:$|[\s/_-])|Operation and maintenance|deploy|BasicFacilities|release/i },
  { id: 'product', pattern: /(?:^|[\s/_-])(?:product|pm|prd|requirement)(?:$|[\s/_-])|Products|demand|planning/i },
  { id: 'design', pattern: /(?:^|[\s/_-])(?:design|designer|ui|ux|visual|graphic|creative)(?:$|[\s/_-])|design|interaction|Vision|interface/i },
  { id: 'operations', pattern: /(?:^|[\s/_-])(?:operations|operation|ops|growth|marketing|support|business-ops)(?:$|[\s/_-])|Operation|growth|promotion|customer service|Business/i },
  { id: 'legal', pattern: /(?:^|[\s/_-])(?:legal|law|compliance|policy)(?:$|[\s/_-])|legal affairs|Compliance|law/i },
]

function isPlainObj(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function resolveKnownDepartmentAlias(rawDept: unknown, departmentIds: readonly string[]): string | null {
  const rawStr = typeof rawDept === 'string' ? rawDept.trim() : ''
  if (!rawStr) return null
  const allowed = new Set(departmentIds)
  if (allowed.has(rawStr)) return rawStr
  const lower = rawStr.toLowerCase()
  if (allowed.has(lower)) return lower
  for (const rule of FREE_DEPARTMENT_ALIASES) {
    if (allowed.has(rule.id) && rule.pattern.test(rawStr)) return rule.id
  }
  return null
}

/**
 * Strictly lossless OpenRouter free model line format normalization (never make up missing fields!):
 *  - Only convert fields where "the model has been actually written, but the data type/alias is slightly different from the Schema":
 *    `"Research"` → `"finance"` / `"research"`);
 *    2) Numeric string `estimateMinutes: "15"` → `15`;
 *    3) Alias reasoning file `reasoningEffort: "normal"` → `"low"`;
 *    4) `practiceLoop.{plan,do,check,act}` If the model is written as a string array → use `;` to concatenate it into a string;
 *    5) `risks[i].likelihood` Chinese/case variants (the Chinese word for high / `"Low"` → `"high"` / `"low"`);
 *    6) `taskUnderstanding.{constraints,knownFacts,unknowns,assumptions}`
 *  - Red line: If required business blocks such as `risks`, `verification`, `practiceLoop`, `stages` are really missing or empty,
 *    Never forge fake copywriting to get away with it! Submit the "top field incremental patch retry" of `runPlanner` to complete the model yourself.
 */
export function coerceOpenRouterFreeWireTypes(
  raw: any,
  options: { departmentIds: readonly string[] },
): { raw: any; notes: string[] } {
  const notes: string[] = []
  if (!isPlainObj(raw)) return { raw, notes }
  const departmentIds = Array.isArray(options?.departmentIds) && options.departmentIds.length > 0
    ? options.departmentIds
    : ['engineering', 'research', 'design', 'product', 'data', 'qa', 'security', 'devops', 'writing', 'operations', 'legal', 'finance']

  const out: Record<string, any> = { ...raw }
  let changed = false

  if (isPlainObj(out.taskUnderstanding)) {
    const tu: Record<string, any> = { ...out.taskUnderstanding }
    let tuChanged = false
    for (const key of ['constraints', 'knownFacts', 'unknowns', 'assumptions'] as const) {
      if (tu[key] === undefined || tu[key] === null) {
        tu[key] = []
        tuChanged = true
      }
    }
    if (tuChanged) {
      out.taskUnderstanding = tu
      changed = true
    }
  }

  if (isPlainObj(out.contradictions)) {
    const c: Record<string, any> = { ...out.contradictions }
    let cChanged = false
    for (const key of ['secondary', 'transformationConditions'] as const) {
      if (c[key] === undefined || c[key] === null) {
        c[key] = []
        cChanged = true
      }
    }
    if (cChanged) {
      out.contradictions = c
      changed = true
    }
  }

  if (isPlainObj(out.practiceLoop)) {
    const lp: Record<string, any> = { ...out.practiceLoop }
    let lpChanged = false
    for (const key of ['plan', 'do', 'check', 'act'] as const) {
      if (Array.isArray(lp[key])) {
        const joined = lp[key].map((item: any) => String(item ?? '').trim()).filter(Boolean).join('；')
        if (joined) {
          lp[key] = joined
          lpChanged = true
          notes.push(`openrouter-free:practiceLoop.${key}: String array → concatenate strings`)
        }
      }
    }
    if (lpChanged) {
      out.practiceLoop = lp
      changed = true
    }
  }

  if (Array.isArray(out.risks)) {
    let rChanged = false
    const nextRisks = out.risks.map((item: any, idx: number) => {
      if (!isPlainObj(item) || typeof item.likelihood !== 'string') return item
      const low = item.likelihood.trim().toLowerCase()
      const mapped = (low === 'low' || low === 'low') ? 'low'
        : (low === 'high' || low === 'high') ? 'high'
          : (low === 'medium' || low === 'in' || low === 'medium') ? 'medium'
            : null
      if (mapped && mapped !== item.likelihood) {
        rChanged = true
        notes.push(`openrouter-free:risks[${idx}].likelihood: ${item.likelihood}→${mapped}`)
        return { ...item, likelihood: mapped }
      }
      return item
    })
    if (rChanged) {
      out.risks = nextRisks
      changed = true
    }
  }

  if (Array.isArray(out.stages)) {
    let stagesChanged = false
    const nextStages = out.stages.map((stage: any) => {
      if (!isPlainObj(stage) || !Array.isArray(stage.subtasks)) return stage
      let stChanged = false
      const nextSubtasks = stage.subtasks.map((st: any) => {
        if (!isPlainObj(st)) return st
        const next: Record<string, any> = { ...st }
        let localChanged = false
        const stId = typeof st.id === 'string' && st.id.trim() ? st.id.trim() : '?'

        if (typeof st.department === 'string' && st.department.trim()) {
          const mappedDept = resolveKnownDepartmentAlias(st.department, departmentIds)
          if (mappedDept && mappedDept !== st.department) {
            next.department = mappedDept
            localChanged = true
            notes.push(`openrouter-free:${stId}.department: ${st.department}→${mappedDept}`)
          }
        }
        if (typeof st.estimateMinutes === 'string' && st.estimateMinutes.trim()) {
          const parsed = Number(st.estimateMinutes.trim().replace(/(?:min|mins|minutes|minutes|points)$/i, '').trim())
          if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 240) {
            next.estimateMinutes = parsed
            localChanged = true
            notes.push(`openrouter-free:${stId}.estimateMinutes: "${st.estimateMinutes}"→${parsed}`)
          }
        }
        if (typeof st.reasoningEffort === 'string' && !FREE_VALID_EFFORTS.has(st.reasoningEffort)) {
          const mappedEff = FREE_EFFORT_ALIASES[st.reasoningEffort.trim().toLowerCase()]
          if (mappedEff) {
            next.reasoningEffort = mappedEff
            localChanged = true
            notes.push(`openrouter-free:${stId}.reasoningEffort: ${st.reasoningEffort}→${mappedEff}`)
          }
        }
        for (const optList of ['inputs', 'dependsOn'] as const) {
          if (next[optList] === undefined || next[optList] === null) {
            next[optList] = []
            localChanged = true
          }
        }
        if (localChanged) stChanged = true
        return localChanged ? next : st
      })
      if (stChanged) {
        stagesChanged = true
        return { ...stage, subtasks: nextSubtasks }
      }
      return stage
    })
    if (stagesChanged) {
      out.stages = nextStages
      changed = true
    }
  }

  return { raw: changed ? out : raw, notes }
}

const PATCHABLE_TOP_LEVEL_KEYS = new Set([
  'version',
  'title',
  'taskUnderstanding',
  'contradictions',
  'risks',
  'verification',
  'practiceLoop',
])

const TOP_LEVEL_PATCH_SCHEMAS: Record<string, string> = {
  version: '"version": 1',
  title: '"title": "Short plantitle"',
  taskUnderstanding: '"taskUnderstanding": {"anchors":["Key elements"],"deliverable":"deliverable","successCriteria":["acceptance criteria"],"constraints":[],"knownFacts":[],"unknowns":[],"assumptions":[]}',
  contradictions: '"contradictions": {"primary":{"statement":"main contradiction","evidence":["basis"],"whyPrimary":"core reason"},"secondary":[],"transformationConditions":[]}',
  risks: '"risks": [{"risk":"specific risks","likelihood":"low|medium|high","impact":"impact","mitigation":"mitigation measures","trigger":"trigger signal"}] (No risk can be written [])',
  verification: '"verification": [{"item":"Specific item","method":"Verification method","evidence":"Can be reviewed"}] (at least 1 item)',
  practiceLoop: '"practiceLoop": {"plan":"Planning points","do":"Execution points","check":"Check points","act":"Correction closing"} (all 4 keys must be non-empty strings)',
}

/**
 * Determines whether a set of validatePlan errors is completely limited to top-level non-stages fields (e.g. only risks/verification/practiceLoop is missing).
 */
export function extractTopLevelPatchKeys(errors: readonly string[]): string[] {
  if (!Array.isArray(errors) || errors.length === 0) return []
  const keys = new Set<string>()
  for (const rawErr of errors) {
    const err = String(rawErr ?? '').trim()
    if (!err) continue
    const match = /^([a-zA-Z]+)(?:[.[\s:：]|$)/.exec(err)
    if (!match) return []
    const rootKey = match[1]
    if (!PATCHABLE_TOP_LEVEL_KEYS.has(rootKey)) return []
    keys.add(rootKey)
  }
  return [...keys]
}

/**
 * Build a minimalist "top-level field incremental patch" prompt (only ask for missing/wrong top-level keys, and the model will write the real content, never forgeries).
 */
export function buildTopLevelPatchPrompt(keys: readonly string[], errors: readonly string[]): string {
  const schemaLines = keys
    .map((k) => TOP_LEVEL_PATCH_SCHEMAS[k])
    .filter(Boolean)
    .map((line) => `  ${line}`)
  const errorLines = errors.slice(0, 12).map((e) => `- ${e}`)
  return [
    `The stages phasedecomposition of the previous round of plan JSON have passed the verification, and only the following top-level fields have failed (issues to be fixed):`,
    ...errorLines,
    '',
    `Please [output only] include this ${keys.length} A simplified JSON object of top-level fields (do not output stages repeatedly, do not output explanations or code fences, the system will automatically merge with the stages passed in the previous round):`,
    '{',
    schemaLines.join(',\n'),
    '}',
  ].join('\n')
}

/**
 * Safely merge the top-level field patches returned by the model onto the previous round of parsed objects:
 *  - If the model still returns the complete plan (including the stages array), use the new plan as it is without merging;
 *  - Otherwise, only the fields in the allowedKeys whitelist that are actually returned by the model this time will be adopted, and stages will never be covered.
 */
export function mergeTopLevelPlanPatch(
  baseRaw: Record<string, any>,
  patchRaw: Record<string, any>,
  allowedKeys: readonly string[],
): { merged: Record<string, any>; appliedKeys: string[] } {
  if (!isPlainObj(baseRaw) || !isPlainObj(patchRaw)) {
    return { merged: patchRaw, appliedKeys: [] }
  }
  if (Array.isArray(patchRaw.stages) && patchRaw.stages.length > 0) {
    return { merged: patchRaw, appliedKeys: [] }
  }
  const allowSet = new Set(allowedKeys)
  const merged: Record<string, any> = { ...baseRaw }
  const appliedKeys: string[] = []
  for (const key of Object.keys(patchRaw)) {
    if (allowSet.has(key) && patchRaw[key] !== undefined) {
      merged[key] = patchRaw[key]
      appliedKeys.push(key)
    }
  }
  return { merged: appliedKeys.length > 0 ? merged : patchRaw, appliedKeys }
}

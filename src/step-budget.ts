/**
 * [3.2.4][Step budget][Cure the root cause] Step budget: Move the lever of "money" from the unit price to the number of steps.
 *
 * Background (reports/wp-diagnosis-token-and-expert-stop-20261123.md Section 2 Actual Measurement):
 * A 124-step expertsession totals 13,263,562 token, 95% of which are the same segment of conversation being replaced by each step
 * Repeated reading (cacheRead); the total number of identical session in 13 steps is 542,450. The total token is approximate to the number of steps
 * Linear, so the first lever to control money is the number of steps, not the unit price. But directly add "step limit" to expert
 * It will conflict with the frozen mechanism contract - "expert execution has no total duration, single duration, idle or receipt
 * Hard cutoff". Therefore, the implementation caliber of this module is:
 *
 *  - defaultOn (soft 60 / hard 75): `DSH_WORKPLAN_STEP_BUDGET=0|false|off` can be whole
 *    Off, positive integer n represents soft upper limit n, hard upper limit ceil(n×1.25);
 *  - The effective point is settlement-time, not mid-kill: plugin cannot safely abort one
 *    The running host child session (without its abort signal), and "task finally reached step 80
 *    "Success" must not be conversely judged as failure. So:
 *      · The result is done ⇒ Only leave traces of console.warn when the number of steps ≥ the soft upper limit, without changing any status;
 *      · The result is not done ⇒ Add the number of steps context (N steps, soft/hard upper limit,
 *        Whether it exceeds the hard limit), so that the reassignment decision can be based on evidence - cooperate with failedErrorWithHarvestNote
 *        Product compilation instructions, the completed work will not be lost if it fails;
 *  - Never change the judgment of success to failure, never interrupt the round - and "expert execution has no total duration, single duration,
 *    Freeze or receipthard cutoff" frozen contract zero conflict.
 *  - Only count the number of "assistant/message" events (one per step). phase-0/only tool step and text step
 *    Treat them equally - they also drive rereading of the entire paragraph.
 *
 * host does not directly give the "current step number" to plugin, so session log self-counting is used here. Scan bounded
 * (countCap early stop loss), no O (full history) cost is introduced.
 */
export const STEP_BUDGET_ENV = 'DSH_WORKPLAN_STEP_BUDGET'
/** Hard upper limit default value: 1.25 times the soft upper limit, rounded up, and the bottom must be bounded. */
export const STEP_HARD_MULTIPLIER = 1.25
/** The soft upper limit of default: is aligned with the measured 213s/about 20 steps of "each batch ≤5 expert". */
export const DEFAULT_STEP_BUDGET = 60

export type StepBudgetConfig = {
  /**
   * null = Off (**must be explicit** with 0/false/off/no Off).
   * >0 = soft upper limit; hard upper limit = ceil(soft × 1.25).
   * The real default when unconfigured is DEFAULT_STEP_BUDGET(=60), not null - the old comment wrote it as
   * "defaultOff" is contrary to the actual behavior, leading people who judge the cost based on the comments to draw the opposite conclusion.
   */
  soft: number | null
  hard: number
}

/** Parsing environment variables: '0'/'false'/'off' ⇒ Off; positive integer ⇒ soft cap; illegal ⇒ default 60. */
export function parseStepBudget(raw: string | undefined | null): StepBudgetConfig {
  const text = String(raw ?? '').trim().toLowerCase()
  if (text === '' ) {
    const soft = DEFAULT_STEP_BUDGET
    return { soft, hard: Math.ceil(soft * STEP_HARD_MULTIPLIER) }
  }
  // 'no' is consistent with the switch caliber of auto-resume: the same value cannot have two meanings on two switches.
  if (text === '0' || text === 'false' || text === 'off' || text === 'no') return { soft: null, hard: 0 }
  const n = Number(text)
  if (Number.isInteger(n) && n > 0) {
    return { soft: n, hard: Math.ceil(n * STEP_HARD_MULTIPLIER) }
  }
  const soft = DEFAULT_STEP_BUDGET
  return { soft, hard: Math.ceil(soft * STEP_HARD_MULTIPLIER) }
}

/**
 * Count the number of assistant/message items (that is, the number of model steps) that session appears after afterSeq.
 * countCap Stop loss in advance: if the budget is exceeded, no precise value is needed.
 */
export function countAssistantSteps(session: any, afterSeq: number, countCap = 4096): number {
  if (!session || typeof session.eventAt !== 'function') return 0
  const total = Number(session.seq)
  if (!Number.isFinite(total) || total <= 0) return 0
  const from = Math.max(0, Math.floor(Number(afterSeq) || 0))
  let count = 0
  for (let seq = from; seq < Math.floor(total); seq += 1) {
    let event: any
    try {
      event = session.eventAt(seq)
    } catch {
      continue
    }
    if (!event) continue
    if (event.type !== 'assistant/message') continue
    count += 1
    if (count >= countCap) return count
  }
  return count
}

export type StepBudgetVerdict = {
  /** 'ok' = not touched; 'soft' = soft cap hit (reminder for closing); 'hard' = hard cap hit (processed as stalled). */
  level: 'ok' | 'soft' | 'hard'
  steps: number
  soft: number | null
  hard: number
}

export function judgeStepBudget(steps: number, config: StepBudgetConfig): StepBudgetVerdict {
  if (config.soft === null) return { level: 'ok', steps, soft: null, hard: config.hard }
  if (steps >= config.hard) return { level: 'hard', steps, soft: config.soft, hard: config.hard }
  if (steps >= config.soft) return { level: 'soft', steps, soft: config.soft, hard: config.hard }
  return { level: 'ok', steps, soft: config.soft, hard: config.hard }
}

/**
 * Soft cap copywriting (**Currently intentionally unwired**).
 *
 * Design trade-off: It is technically feasible to send him a message such as "You have reached step 60, the end is almost over" while expert is running.
 * (The platform can sendMessage to sub-session), but it will turn "cost pressure" into "quality pressure"——
 * The most common reaction when a model is urged is to hand in the paper early and do one less step of verification, rather than to do less meaningless repetition.
 * acceptancegate will not be relaxed because of this. If the payment is too low, it will only be returned and redone, which will be more expensive.
 *
 * Therefore v1 only does post-settlement accounting (console.warn + durable ledger + failure error context),
 * Do not give any arrival signal to the running expert. If mid-course reminders are to be enabled in the future, the quality impact must first be separately assessed.
 * And write "only remind, not urge, never lower evidence requirements" into the copy.
 */
export function wrapUpNote(steps: number, soft: number): string {
  return `Step reminder: The session has been ${steps} steps (soft cap ${soft})——Please continue to complete acceptanceevidence and do not cut evidence to save steps.`
}

/**
 * The number of steps for failed error context (only added when the result is not done, in accordance with the product compilation instructions).
 * When refs is empty, only the number of steps is reported and the product is not mentioned.
 */
export function budgetFailureContext(
  steps: number,
  config: StepBudgetConfig,
  harvestRefs: readonly string[],
): string {
  if (config.soft === null) return ''
  const exceeded = steps >= config.hard ? ', has exceeded the hard limit' : ''
  const base = `Step budget: this session has used ${steps} steps (soft ${config.soft}/hard ${config.hard}${exceeded})`
  if (harvestRefs.length === 0) return base
  return `${base}; Settlement backup of placed products (can be compiled and verified first; do not redo it with zero output): ${harvestRefs.slice(0, 3).join(', ')}`
}

/**
 * [3.4.0][Prevent loss of control and cure the root cause] The cumulative budget of token for order session (default hard upper limit is 2,000,000 token, soft upper limit 75% = 1,500,000).
 *
 * Historical measurement (2026-11-23): A single 124-step expertsession burns 13,263,562 token. Only after settlement
 * `console.warn` cannot prevent runaway loops from burning through user budget; configurable runtime steps available here + token
 * Dual-dimensional soft reminder and hard fuse judgment (`DSH_WORKPLAN_TOKEN_BUDGET=0|false|off|no` can be Off).
 */
export const TOKEN_BUDGET_ENV = 'DSH_WORKPLAN_TOKEN_BUDGET'
export const DEFAULT_TOKEN_BUDGET = 2_000_000
export const TOKEN_SOFT_RATIO = 0.75

export type TokenBudgetConfig = {
  /** null = Off; positive integer = hard upper limit (total input + cache read + output token cumulative). */
  hard: number | null
  soft: number
}

export function parseTokenBudget(raw: string | undefined | null): TokenBudgetConfig {
  const text = String(raw ?? '').trim().toLowerCase()
  if (text === '') {
    return { hard: DEFAULT_TOKEN_BUDGET, soft: Math.floor(DEFAULT_TOKEN_BUDGET * TOKEN_SOFT_RATIO) }
  }
  if (text === '0' || text === 'false' || text === 'off' || text === 'no') {
    return { hard: null, soft: 0 }
  }
  const n = Number(text)
  if (Number.isFinite(n) && n >= 10_000) {
    const hard = Math.floor(n)
    return { hard, soft: Math.floor(hard * TOKEN_SOFT_RATIO) }
  }
  return { hard: DEFAULT_TOKEN_BUDGET, soft: Math.floor(DEFAULT_TOKEN_BUDGET * TOKEN_SOFT_RATIO) }
}

export type RuntimeBudgetDirective = {
  action: 'ok' | 'warn' | 'abort'
  reason:
    | 'none'
    | 'step-soft'
    | 'step-hard'
    | 'token-soft'
    | 'token-hard'
    | 'weighted-soft'
    | 'weighted-hard'
    | 'plan-token-soft'
    | 'plan-token-hard'
    | 'plan-weighted-soft'
    | 'plan-weighted-hard'
    /* The usage of [3.5.1] plan enters the "shrink file" (≥80%) and the "replacement file only" (≥100%, which can only be reached when the hard stop is relaxed). */
    | 'plan-shrink-80'
    | 'plan-evidence-only-100'
  scope?: 'session' | 'plan'
  steps: number
  tokens: number
  weightedTokens?: number
  planTokens?: number
  planWeightedTokens?: number
  message: string
}

import type { CostProfile } from './caps.js'

export const PLAN_TOKEN_BUDGET_ENV = 'DSH_WORKPLAN_PLAN_TOKEN_BUDGET'
export const PLAN_WEIGHTED_BUDGET_ENV = 'DSH_WORKPLAN_PLAN_WEIGHTED_BUDGET'
export const SESSION_WEIGHTED_BUDGET_ENV = 'DSH_WORKPLAN_SESSION_WEIGHTED_BUDGET'

/**
 * [3.4.2] Real billing weight of mainstream large models:
 * cacheRead ~0.1×, input 1×, cacheWrite ~1.25×, output (including thinking) ~5×.
 * Use equivalent billing token to replace simple 1:1 raw token, without accidentally killing high-quality work with high cache hits (90%+).
 * It can also accurately stop the out-of-control cycle of spitting out high-priced Output/Thinking.
 */
export const BILLING_WEIGHTS = Object.freeze({
  input: 1,
  cacheRead: 0.1,
  cacheWrite: 1.25,
  output: 5,
})

export interface UsageTokensLike {
  inputTokens?: number
  outputTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
}

export function computeRawTokens(usage: UsageTokensLike | null | undefined): number {
  if (!usage || typeof usage !== 'object') return 0
  const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0)
  return Math.floor(n(usage.inputTokens) + n(usage.outputTokens) + n(usage.cacheReadTokens) + n(usage.cacheWriteTokens))
}

export function computeWeightedTokens(usage: UsageTokensLike | null | undefined): number {
  if (!usage || typeof usage !== 'object') return 0
  const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0)
  return Math.floor(
    n(usage.inputTokens) * BILLING_WEIGHTS.input
    + n(usage.cacheReadTokens) * BILLING_WEIGHTS.cacheRead
    + n(usage.cacheWriteTokens) * BILLING_WEIGHTS.cacheWrite
    + n(usage.outputTokens) * BILLING_WEIGHTS.output,
  )
}

export function parseWeightedBudget(raw: string | undefined | null, fallbackHard: number | null): TokenBudgetConfig {
  const text = String(raw ?? '').trim().toLowerCase()
  if (text === '') {
    if (fallbackHard === null) return { hard: null, soft: 0 }
    return { hard: fallbackHard, soft: Math.floor(fallbackHard * TOKEN_SOFT_RATIO) }
  }
  if (text === '0' || text === 'false' || text === 'off' || text === 'no') {
    return { hard: null, soft: 0 }
  }
  const n = Number(text)
  if (Number.isFinite(n) && n >= 10_000) {
    const hard = Math.floor(n)
    return { hard, soft: Math.floor(hard * TOKEN_SOFT_RATIO) }
  }
  if (fallbackHard === null) return { hard: null, soft: 0 }
  return { hard: fallbackHard, soft: Math.floor(fallbackHard * TOKEN_SOFT_RATIO) }
}

export function parsePlanTokenBudget(raw: string | undefined | null, profile: CostProfile = 'balanced'): TokenBudgetConfig {
  const fallbackHard = profile === 'ultra-lean' ? 800_000 : profile === 'balanced' ? 3_000_000 : null
  return parseWeightedBudget(raw, fallbackHard)
}

export interface ProfileBudgets {
  stepConfig: StepBudgetConfig
  sessionTokenConfig: TokenBudgetConfig
  sessionWeightedConfig: TokenBudgetConfig
  planTokenConfig: TokenBudgetConfig
  planWeightedConfig: TokenBudgetConfig
}

export function resolveProfileBudgets(
  profile: CostProfile = 'balanced',
  env: Record<string, string | undefined> = process.env,
  subtaskCount?: number,
): ProfileBudgets {
  const count = Number.isFinite(Number(subtaskCount)) && Number(subtaskCount) > 0
    ? Math.min(15, Math.floor(Number(subtaskCount)))
    : 0

  const stepRaw = env[STEP_BUDGET_ENV]
  const stepConfig = typeof stepRaw === 'string' && stepRaw.trim() !== ''
    ? parseStepBudget(stepRaw)
    : profile === 'ultra-lean'
      ? { soft: 20, hard: 25 }
      : profile === 'balanced'
        ? { soft: 35, hard: 45 }
        : parseStepBudget(undefined)

  const sessionTokenRaw = env[TOKEN_BUDGET_ENV]
  const sessionTokenConfig = typeof sessionTokenRaw === 'string' && sessionTokenRaw.trim() !== ''
    ? parseTokenBudget(sessionTokenRaw)
    : profile === 'ultra-lean'
      ? { hard: 2_000_000, soft: 1_500_000 }
      : profile === 'balanced'
        ? { hard: 6_000_000, soft: 4_500_000 }
        : parseTokenBudget(undefined)

  const sessionWeightedFallback = profile === 'ultra-lean' ? 250_000 : profile === 'balanced' ? 600_000 : null
  const sessionWeightedConfig = parseWeightedBudget(env[SESSION_WEIGHTED_BUDGET_ENV], sessionWeightedFallback)

  const planTokenFallback = profile === 'ultra-lean'
    ? (count > 0 ? Math.min(4_000_000, Math.max(800_000, count * 400_000)) : 800_000)
    : profile === 'balanced'
      ? (count > 0 ? Math.min(15_000_000, Math.max(3_000_000, count * 1_200_000)) : 3_000_000)
      : null
  const planTokenConfig = parseWeightedBudget(env[PLAN_TOKEN_BUDGET_ENV], planTokenFallback)

  const planWeightedFallback = profile === 'ultra-lean'
    ? (count > 0 ? Math.min(1_200_000, Math.max(400_000, count * 120_000)) : 400_000)
    : profile === 'balanced'
      ? (count > 0 ? Math.min(4_000_000, Math.max(1_200_000, count * 350_000)) : 1_200_000)
      : null
  const planWeightedConfig = parseWeightedBudget(env[PLAN_WEIGHTED_BUDGET_ENV], planWeightedFallback)

  return {
    stepConfig,
    sessionTokenConfig,
    sessionWeightedConfig,
    planTokenConfig,
    planWeightedConfig,
  }
}

/**
 * The budget decision for each step (agent/pre-step) during the runtime is pure function:
 *  - Prioritize checking the full plan hard cap (equivalent billing + original token) → then check the single session hard cap (equivalent billing + original token + number of steps);
 *  - The same applies to the soft upper limit, returning a single closing reminder (no expediting, no reduction);
 *  - untouched ⇒ `action: 'ok'`.
 */
export function evaluateRuntimeBudget(input: {
  steps: number
  tokens: number
  stepConfig: StepBudgetConfig
  tokenConfig: TokenBudgetConfig
  weightedTokens?: number
  weightedConfig?: TokenBudgetConfig
  planTokens?: number
  planTokenConfig?: TokenBudgetConfig
  planWeightedTokens?: number
  planWeightedConfig?: TokenBudgetConfig
  /**
   * Zqx0qzx plan level hard stop ratio: default 1.0 (= fusing when the hard upper limit is touched, consistent with 3.5.0).
   * When set to 1.2, a "supplementary evidence only" window is left between the upper limit and 120%, which is used to complete the evidence of acceptance and end gracefully.
   * The environment variable `DSH_WORKPLAN_PLAN_HARD_STOP_RATIO` configuration can also be used.
   */
  hardStopRatio?: number
}): RuntimeBudgetDirective {
  const steps = Math.max(0, Math.floor(Number(input.steps) || 0))
  const tokens = Math.max(0, Math.floor(Number(input.tokens) || 0))
  const weightedTokens = Math.max(0, Math.floor(Number(input.weightedTokens) || 0))
  const planTokens = Math.max(0, Math.floor(Number(input.planTokens) || 0))
  const planWeightedTokens = Math.max(0, Math.floor(Number(input.planWeightedTokens) || 0))
  const {
    stepConfig,
    tokenConfig,
    weightedConfig,
    planTokenConfig,
    planWeightedConfig,
  } = input

  const hardStopRatioRaw = input.hardStopRatio ?? Number(process.env.DSH_WORKPLAN_PLAN_HARD_STOP_RATIO)
  const hardStopRatio = Number.isFinite(hardStopRatioRaw) && hardStopRatioRaw >= 1 && hardStopRatioRaw <= 2
    ? hardStopRatioRaw
    : 1
  const planWeightedHardCap = planWeightedConfig?.hard !== null && planWeightedConfig?.hard !== undefined
    ? Math.floor(planWeightedConfig.hard * hardStopRatio)
    : null
  if (planWeightedHardCap !== null && planWeightedTokens >= planWeightedHardCap) {
    return {
      action: 'abort',
      reason: 'plan-weighted-hard',
      scope: 'plan',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `The cumulative equivalent billing of all plan token has been reached ${planWeightedTokens.toLocaleString('en-US')}(hard cap ${planWeightedConfig!.hard!.toLocaleString('en-US')}${hardStopRatio === 1 ? '' : `, hard stop ratio ${hardStopRatio}× ⇒ Actual meltingbreakpoint ${planWeightedHardCap.toLocaleString('en-US')}`}), triggering the plan level total budget circuit breaker and collecting the products that have been placed on the market`,
    }
  }
  if (planTokenConfig?.hard !== null && planTokenConfig?.hard !== undefined && planTokens >= planTokenConfig.hard) {
    return {
      action: 'abort',
      reason: 'plan-token-hard',
      scope: 'plan',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `The total plan cumulative original token has been reached ${planTokens.toLocaleString('en-US')}(hard cap ${planTokenConfig.hard.toLocaleString('en-US')}), triggering the plan level total budget circuit breaker and collecting the products that have been placed on the market`,
    }
  }
  if (weightedConfig?.hard !== null && weightedConfig?.hard !== undefined && weightedTokens >= weightedConfig.hard) {
    return {
      action: 'abort',
      reason: 'weighted-hard',
      scope: 'session',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `The equivalent billing of order session token has been reached ${weightedTokens.toLocaleString('en-US')}(hard cap ${weightedConfig.hard.toLocaleString('en-US')}), trigger the billing budget circuit breaker during the running period and include the products that have been placed on the market`,
    }
  }
  if (tokenConfig.hard !== null && tokens >= tokenConfig.hard) {
    return {
      action: 'abort',
      reason: 'token-hard',
      scope: 'session',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `Order session has accumulated token reached ${tokens.toLocaleString('en-US')}(hard cap ${tokenConfig.hard.toLocaleString('en-US')}), trigger the budget circuit breaker during the running period and collect the placed products`,
    }
  }
  if (stepConfig.soft !== null && steps >= stepConfig.hard) {
    return {
      action: 'abort',
      reason: 'step-hard',
      scope: 'session',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `Order session has been executed ${steps} steps (hard cap ${stepConfig.hard} step), trigger the run-time step circuit breaker and collect the placed products`,
    }
  }
  /*
   * [3.5.1] plan three-stage dosage threshold (80% shrinkage / 100% card supplement only / 120% hard stop):
   * 3.5.0 only has two sections: "soft upper limit reminder → hard upper limit fuse". The actual measurement will stop at "subtask all done,
   * The delivery gate is judged to be 0/3" window (session-274e5dab: 32.48 seconds apart), and the semi-finished product is handed over.
   * Here are two more specific guidelines before the soft reminder; when default hardStopRatio=1,
   * ≥100% will still be picked up by the hard fuse above first, and the behavior is exactly the same as 3.5.0.
   */
  if (planWeightedConfig?.hard !== null && planWeightedConfig?.hard !== undefined) {
    const planUsedRatio = planWeightedTokens / planWeightedConfig.hard
    if (planUsedRatio >= 1) {
      return {
        action: 'warn',
        reason: 'plan-evidence-only-100',
        scope: 'plan',
        steps,
        tokens,
        weightedTokens,
        planTokens,
        planWeightedTokens,
        message: `planBudget used ${Math.round(planUsedRatio * 100)}% (upper limit ${planWeightedConfig.hard.toLocaleString('en-US')}): Enter the "Certificate Replenishment Only" file - only acceptanceevidence is allowed to be completed, the same caliber, and unfinished instructions are written; it is prohibited to open a new subtask, and it is prohibited to deliver products that have not passed the gate as finished products.`,
      }
    }
    if (planUsedRatio >= 0.8) {
      return {
        action: 'warn',
        reason: 'plan-shrink-80',
        scope: 'plan',
        steps,
        tokens,
        weightedTokens,
        planTokens,
        planWeightedTokens,
        message: `planBudget used ${Math.round(planUsedRatio * 100)}% (upper limit ${planWeightedConfig.hard.toLocaleString('en-US')}): Enter the shrinkage file - stop expanding the analysis (no new comparisons, no counter-evidence), only the main line closing and bottom line verification (the target is correct, the caliber is unique, evidence can be traced, and unfinished must be clearly stated).`,
      }
    }
  }
  if (planWeightedConfig?.hard !== null && planWeightedConfig?.hard !== undefined && planWeightedTokens >= planWeightedConfig.soft) {
    return {
      action: 'warn',
      reason: 'plan-weighted-soft',
      scope: 'plan',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `planTotal budget reminder: Full plan equivalent billing approx. ${planWeightedTokens.toLocaleString('en-US')} token (soft cap ${planWeightedConfig.soft.toLocaleString('en-US')} /hard cap ${planWeightedConfig.hard.toLocaleString('en-US')}). Please stop diverging and deliver convergence (no cuts must be delivered).`,
    }
  }
  if (planTokenConfig?.hard !== null && planTokenConfig?.hard !== undefined && planTokens >= planTokenConfig.soft) {
    return {
      action: 'warn',
      reason: 'plan-token-soft',
      scope: 'plan',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `planTotal budget reminder: The entire plan cumulative approx. ${planTokens.toLocaleString('en-US')} token (soft cap ${planTokenConfig.soft.toLocaleString('en-US')} /hard cap ${planTokenConfig.hard.toLocaleString('en-US')}). Please complete the verification and submit the result block as soon as possible (evidence must be submitted if not cut).`,
    }
  }
  if (weightedConfig?.hard !== null && weightedConfig?.hard !== undefined && weightedTokens >= weightedConfig.soft) {
    return {
      action: 'warn',
      reason: 'weighted-soft',
      scope: 'session',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `Billing budget reminder: The equivalent billing of this session is approximately ${weightedTokens.toLocaleString('en-US')} token (soft cap ${weightedConfig.soft.toLocaleString('en-US')} /hard cap ${weightedConfig.hard.toLocaleString('en-US')}). Please reduce redundant output, verify and submit the complete result block immediately (if you do not cut it, you must submit it to evidence).`,
    }
  }
  if (tokenConfig.hard !== null && tokens >= tokenConfig.soft) {
    return {
      action: 'warn',
      reason: 'token-soft',
      scope: 'session',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `Budget reminder: This session has accumulated approximately ${tokens.toLocaleString('en-US')} token (soft cap ${tokenConfig.soft.toLocaleString('en-US')} /hard cap ${tokenConfig.hard.toLocaleString('en-US')}). Please stop divergent trial and error, immediately convergence and output the complete structured result block (you must submit evidence if you do not cut it).`,
    }
  }
  if (stepConfig.soft !== null && steps >= stepConfig.soft) {
    return {
      action: 'warn',
      reason: 'step-soft',
      scope: 'session',
      steps,
      tokens,
      weightedTokens,
      planTokens,
      planWeightedTokens,
      message: `${wrapUpNote(steps, stepConfig.soft)}(hard cap ${stepConfig.hard} This step will trigger the budget circuit breaker. Please complete the verification and submit the result block as soon as possible.)`,
    }
  }
  return { action: 'ok', reason: 'none', scope: 'session', steps, tokens, weightedTokens, planTokens, planWeightedTokens, message: '' }
}

/**
 * [3.5.1] plan Budget governance and quality tier strategy (pure function, zero side effects, can be tested individually)
 *
 * This module solidifies the four sets of rules reviewed on 2026-11-30 session `session-274e5dab` into codable,
 * Pure test, switchable pure function, for runtime / step-budget / understanding call:
 *
 *  1. Budget segmentation (normal → shrink → card replacement only → hard stop): 80% / 100% / 120% three segments,
 *     In addition, "one-time +10% license renewal grace" is added to prevent the gate from falling into "all done but acceptance not passed"
 *     32.48 on the second cliff (actual measurement: status judgment is 3/3, delivery gate judgment is 0/3 after 33 seconds).
 *  2. Budget tier (S/M/L/XL): Upgrade "a number" to "number + default quality file",
 *     Let the upper limit determine "which level to achieve" rather than "whether to fake or not."
 *  3. The continuation short word course correction: `retry / continue / as usual` This type of short word ** must not ** serve as the original text of task alone;
 *     If context is the only one left after being compressed, you must return to the previous task anchor point, or ask the user to complete it.
 *  4. Quality tier (L1/L2/L3) and four bottom lines: only buy "breadth and depth" if you have a budget, not buy
 *     "The conclusion is true or false" - the target is correct, the caliber is unique, evidence can be traced back, and failure must be clearly stated.
 *
 * Design Constraint: Any behavior on shutdown of switch must revert to 3.5.0 (backwards compatible); any decision must be given
 * Readable reason string, convenient for direct notification and settlement evidence.
 */

export const POLICY_VERSION = '3.5.1'

/** Equivalent billing for a single model call token Experience unit price (used to convert the upper limit into "how many more runs can be done"). */
export const DEFAULT_CALL_COST = 12_349

/* ------------------------------------------------------------------ *
 * 1. Budget tier
 * ------------------------------------------------------------------ */

export type BudgetTier = 'S' | 'M' | 'L' | 'XL'
export type QualityTier = 'L1' | 'L2' | 'L3'

export interface BudgetTierSpec {
  /** plan level equivalent billing token hard cap. */
  cap: number
  label: string
  /** The tierdefault promises quality documentation. */
  defaultQuality: QualityTier
  /** Convert the number of calls (cap ÷ DEFAULT_CALL_COST, lower bound optimistic value). */
  callEstimate: number
  purpose: string
}

export const BUDGET_TIERS: Record<BudgetTier, BudgetTierSpec> = {
  S: { cap: 1_200_000, label: 'province', defaultQuality: 'L1', callEstimate: 97, purpose: 'Single point Q&A, single file rewriting, read-only verification' },
  M: { cap: 1_600_000, label: 'Standard', defaultQuality: 'L1', callEstimate: 130, purpose: 'Small analysis, single round reporting' },
  L: { cap: 2_100_000, label: 'Expand', defaultQuality: 'L2', callEstimate: 170, purpose: 'Multiple subtask analysis requires one course correction' },
  XL: { cap: 2_700_000, label: 'perfect', defaultQuality: 'L3', callEstimate: 219, purpose: 'Delivery requiring comparison/counter-evidence/access control' },
}

/** Quality tier → default Budget tier (use M for L1 to prevent default from getting stuck in S gear). */
export function tierForQuality(tier: QualityTier): BudgetTier {
  if (tier === 'L3') return 'XL'
  if (tier === 'L2') return 'L'
  return 'M'
}

/** The closest tier is deduced from the hard upper limit of plan level; if there is no upper limit, null is returned. */
export function resolveBudgetTier(weightedCap: number | null | undefined): BudgetTier | null {
  const cap = Number(weightedCap)
  if (!Number.isFinite(cap) || cap <= 0) return null
  let best: BudgetTier = 'S'
  let bestGap = Number.POSITIVE_INFINITY
  for (const key of Object.keys(BUDGET_TIERS) as BudgetTier[]) {
    const gap = Math.abs(BUDGET_TIERS[key].cap - cap)
    if (gap < bestGap) { best = key; bestGap = gap }
  }
  return best
}

/** Convert a certain upper limit into "approximately how many more calls can be run" to give users a readable level. */
export function estimateCalls(cap: number | null | undefined): number | null {
  const n = Number(cap)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.floor(n / DEFAULT_CALL_COST)
}

/* ------------------------------------------------------------------ *
 * 2. Three-stage budget thresholds and one-time license renewal grace period
 * ------------------------------------------------------------------ */

export const PLAN_SHRINK_RATIO = 0.8
export const PLAN_EVIDENCE_RATIO = 1.0
export const PLAN_HARD_STOP_RATIO = 1.2
/** One-time re-certification grace: only +10% is allowed and can only be used once. */
export const EVIDENCE_EXTENSION_RATIO = 0.1

export type PlanUsageStage = 'normal' | 'shrink' | 'evidence-only' | 'hard-stop'

export interface PlanUsageClass {
  stage: PlanUsageStage
  ratio: number
  message: string
}

/**
 * Map "Used/Upper Limit" to four segments and give what the segment is allowed to do.
 * It is always normal when the upper limit is empty (Off budget).
 */
export function classifyPlanUsage(used: number, cap: number | null | undefined): PlanUsageClass {
  const u = Math.max(0, Number(used) || 0)
  const c = Number(cap)
  if (!Number.isFinite(c) || c <= 0) {
    return { stage: 'normal', ratio: 0, message: 'Unenableplan level budget cap.' }
  }
  const ratio = u / c
  if (ratio >= PLAN_HARD_STOP_RATIO) {
    return {
      stage: 'hard-stop',
      ratio,
      message: `Used ${Math.round(ratio * 100)}% upper limit (≥120%): must be closed immediately, only order placement instructions and "unfinished + remaining items + spent" are allowed, and new analysis is prohibited.`,
    }
  }
  if (ratio >= PLAN_EVIDENCE_RATIO) {
    return {
      stage: 'evidence-only',
      ratio,
      message: `Used ${Math.round(ratio * 100)}% upper limit (≥100%): Only supplements, unified caliber, and unfinished description are allowed; it is prohibited to open new products and deliver products that have not passed the gate.`,
    }
  }
  if (ratio >= PLAN_SHRINK_RATIO) {
    return {
      stage: 'shrink',
      ratio,
      message: `Used ${Math.round(ratio * 100)}% upper limit (≥80%): Enter the contraction gear - stop expanding analysis (no new comparisons, no counter-evidence), only main line ending and bottom line verification.`,
    }
  }
  return { stage: 'normal', ratio, message: `Used ${Math.round(ratio * 100)}% cap, budget normal.` }
}

export interface EvidenceExtensionState {
  /** Whether the one-time grace period has been used. */
  granted: boolean
  grantedAt?: number
  /** Baseline cap at the time of application to facilitate auditing. */
  baseCap?: number
}

export interface EvidenceExtensionResult {
  allowed: boolean
  effectiveCap: number
  state: EvidenceExtensionState
  message: string
}

/**
 * One-time +10% renewal grace period.
 *
 * Only release when "has reached/exceeded 100% and the grace limit has not been used"; after release, the effective upper limit is raised to
 * `cap
 */
export function requestEvidenceExtension(
  state: EvidenceExtensionState | undefined,
  used: number,
  cap: number | null | undefined,
  now: number = Date.now(),
): EvidenceExtensionResult {
  const c = Number(cap)
  const current = state ?? { granted: false }
  if (!Number.isFinite(c) || c <= 0) {
    return { allowed: false, effectiveCap: c, state: current, message: 'If the budget limit is not enableplan, there is no need to renew the license.' }
  }
  if (current.granted) {
    return {
      allowed: false,
      effectiveCap: c,
      state: current,
      message: 'The grace period for re-certification has been used once and will no longer be granted; please click "Explain Not Completed" to end.',
    }
  }
  const ratio = Math.max(0, Number(used) || 0) / c
  if (ratio < PLAN_EVIDENCE_RATIO) {
    return { allowed: false, effectiveCap: c, state: current, message: 'The 100% limit has not yet been reached and no extension is required.' }
  }
  const effectiveCap = Math.floor(c * (1 + EVIDENCE_EXTENSION_RATIO))
  return {
    allowed: true,
    effectiveCap,
    state: { granted: true, grantedAt: now, baseCap: c },
    message: `Granted one-time license renewal grace: effective upper limit ${c.toLocaleString('en-US')} → ${effectiveCap.toLocaleString('en-US')}(Only used to complete acceptanceevidence, not used to open new analysis).`,
  }
}

/* ------------------------------------------------------------------ *
 * 3. Continue running short words course correction (Q01 cures the root cause)
 * ------------------------------------------------------------------ */

/** When appearing alone, they may not serve as short words in the original text of task (including English). */
export const SHORT_CONTINUATION_WORDS = [
  'retry', 'continue', 'Then', 'As usual', 'Come again', 'rerun', 'Start over', 'try again', 'try again', 'keep doing it', 'Go down',
  'retry', 'continue', 'again', 'go on', 'resume',
]

const CONTINUATION_MAX_CHARS = 12

function normaliseForContinuation(text: string): string {
  return text
    .replace(/[\s\u3000]+/g, '')
    .replace(/[。，、！？；：,.!?;:~～"'"'（）()【】\[\]…·-]+/g, '')
    .toLowerCase()
}

/** Determine whether a piece of text is "just a continue command": it is short and hits the short word list. */
export function isContinuationOnly(text: unknown): boolean {
  if (typeof text !== 'string') return false
  const raw = text.trim()
  if (!raw || raw.length > CONTINUATION_MAX_CHARS) return false
  const normalised = normaliseForContinuation(raw)
  if (!normalised) return false
  return SHORT_CONTINUATION_WORDS.some((word) => normalised === normaliseForContinuation(word))
}

/** defaultOn;`DSH_WORKPLAN_CONTINUATION_GUARD=0|false|off` can Off. */
export function continuationGuardEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = String(env.DSH_WORKPLAN_CONTINUATION_GUARD ?? '').trim().toLowerCase()
  return !(raw === '0' || raw === 'false' || raw === 'off' || raw === 'no')
}

/**
 * Continue running short word guard:
 *  - Hit the short word and get the previous task original text ⇒ Merge into "original task + continue command" and release;
 *  - Hit the short word and cannot get the previous original text of task ⇒ Intercept, requiring the user to complete task (without guessing the target);
 *  - No hit ⇒ Release as is.
 */
export function evaluateContinuationAnchor(
  taskText: unknown,
  previousAnchorText: unknown,
  env: Record<string, string | undefined> = process.env,
): { blocked: boolean; merged: string | null; message: string } {
  if (!continuationGuardEnabled(env)) {
    return { blocked: false, merged: null, message: 'The continuation short word guard has been Off.' }
  }
  if (!isContinuationOnly(taskText)) {
    return { blocked: false, merged: null, message: '' }
  }
  const previous = typeof previousAnchorText === 'string' ? previousAnchorText.trim() : ''
  if (previous && !isContinuationOnly(previous)) {
    const merged = `${previous}\n\n【User continue command】${String(taskText).trim()}`
    return { blocked: false, merged, message: 'Continuation short word detected: The previous task original text has been automatically continued to avoid generating an unlabeled empty shell plan.' }
  }
  return {
    blocked: true,
    merged: null,
    message: 'It was detected that only "continuation-type short words" were said and the original task was no longer visible (context may have been compressed). In order to avoid treating the short words as the whole task and generating an empty shell plan without a target, this round will not be automatically decomposed: please add a sentence about the task to be done (target, scope, and what to pay), and I will start work immediately.',
  }
}

/* ------------------------------------------------------------------ *
 * 4. Quality (L1/L2/L3) and four impenetrable bottom lines
 * ------------------------------------------------------------------ */

export interface QualityEvidenceInput {
  /** Whether the product target is consistent with the task target (BL-1). */
  targetMatches?: boolean
  /** Whether the status of the same subtask is consistent with the delivery gate coverage (BL-2). */
  coverageConsistent?: boolean
  /** Is there any traceback to evidence (file path/line number/command) instead of an empty string (BL-3). */
  evidencePresent?: boolean
  /** Whether it is truthfully marked as incomplete (BL-4). */
  failureStated?: boolean
  /** Number of requirement points covered/total number (L2). */
  requirementsCovered?: number
  requirementsTotal?: number
  /** Whether an independent review has been conducted (L2). */
  independentReview?: boolean
  /** Whether there is multi-angle cross-validation (L3): comparison matrix/boundary table/influence quantification/gate report. */
  crossValidation?: boolean
}

export const QUALITY_TIER_LABELS: Record<QualityTier, string> = {
  L1: 'Bottom line (required)',
  L2: 'Standard file (default)',
  L3: 'Perfect file (optional)',
}

/**
 * Evaluate which level the current evidence can support and list the missing items.
 *
 * Rules: If any of the four bottom lines of L1 is missing ⇒ it will be judged as `L0` (unqualified), and no tier packaging is allowed;
 * This is a hard-coded implementation of "Budget cannot buy the truth or falsehood of the conclusion".
 */
export function evaluateQualityTier(input: QualityEvidenceInput): {
  tier: QualityTier | 'L0'
  missing: string[]
  message: string
} {
  const missing: string[] = []
  if (input.targetMatches !== true) missing.push('BL-1 The target is correct: The product target is inconsistent with the task target or has not been checked.')
  if (input.coverageConsistent !== true) missing.push('BL-2 has the only caliber: status is inconsistent with the acceptance conclusion of the delivery gate on the same subtask.')
  if (input.evidencePresent !== true) missing.push('BL-3 evidence can be traced back: There is a acceptance item that "claims to have passed but does not have any evidence"')
  if (input.failureStated !== true) missing.push('BL-4 Failure should be clearly stated: There are still items left but "Completed" is output.')
  if (missing.length > 0) {
    return {
      tier: 'L0',
      missing,
      message: `Not reaching the bottom line:${missing.join('；')}. At this time, you can only report "unfinished + remaining items + reasons" truthfully and cannot claim to be completed.`,
    }
  }

  const standardMissing: string[] = []
  const covered = Number(input.requirementsCovered)
  const total = Number(input.requirementsTotal)
  if (Number.isFinite(total) && total > 0 && !(covered >= total)) {
    standardMissing.push(`Requirement points only cover ${Number.isFinite(covered) ? covered : 0}/${total}`)
  }
  if (input.independentReview !== true) standardMissing.push('There has not been one independent review (script or review by others)')
  if (standardMissing.length > 0) {
    return {
      tier: 'L1',
      missing: standardMissing,
      message: `The bottom line L1 has been reached; it is still short of the standard level L2:${standardMissing.join('；')}。`,
    }
  }

  if (input.crossValidation !== true) {
    return {
      tier: 'L2',
      missing: ['There is no multi-angle cross-validation (old and new comparison / boundary table / impact quantification / gate report)'],
      message: 'It has reached the standard level L2; it still lacks multi-angle cross-validation before the perfect level L3.',
    }
  }

  return { tier: 'L3', missing: [], message: 'Perfect level L3 has been reached: complete bottom line, coverage, independent review and cross-validation.' }
}

/* ------------------------------------------------------------------ *
 * 5. Anchor point deduplication (reduce duplication injection, save token)
 * ------------------------------------------------------------------ */

/** The same anchor point can only be used once in the same session; `DSH_WORKPLAN_ANCHOR_DEDUP=0` can be used Off. */
export function shouldSuppressDuplicateAnchor(
  previousSha: string | null | undefined,
  nextSha: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = String(env.DSH_WORKPLAN_ANCHOR_DEDUP ?? '').trim().toLowerCase()
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false
  if (typeof previousSha !== 'string' || typeof nextSha !== 'string') return false
  if (!previousSha || !nextSha) return false
  return previousSha === nextSha
}

/* ------------------------------------------------------------------ *
 * 6. Cost control switch (can be closed one by one, defaultOn)
 * ------------------------------------------------------------------ */

export const COST_CONTROL_FLAGS = {
  /** Continue running short word guard: prevent short words from replacing the original text of task. */
  continuationGuard: 'DSH_WORKPLAN_CONTINUATION_GUARD',
  /** Anchor point deduplication: the same anchor point is not repeated injection. */
  anchorDedup: 'DSH_WORKPLAN_ANCHOR_DEDUP',
  /** plan three-stage threshold reminder: 80%/100%/120% grading reminder. */
  planUsageStages: 'DSH_WORKPLAN_PLAN_USAGE_STAGES',
  /** One-time license renewal grace period. */
  evidenceExtension: 'DSH_WORKPLAN_EVIDENCE_EXTENSION',
  /** Quality tier threshold (L1/L2/L3). */
  qualityTiers: 'DSH_WORKPLAN_QUALITY_TIERS',
} as const

export type CostControlKey = keyof typeof COST_CONTROL_FLAGS

/** Parse Allswitch: default = On; explicit 0/false/off/no = Off. */
export function resolveCostControls(
  env: Record<string, string | undefined> = process.env,
): Record<CostControlKey, boolean> {
  const out = {} as Record<CostControlKey, boolean>
  for (const key of Object.keys(COST_CONTROL_FLAGS) as CostControlKey[]) {
    const raw = String(env[COST_CONTROL_FLAGS[key]] ?? '').trim().toLowerCase()
    out[key] = !(raw === '0' || raw === 'false' || raw === 'off' || raw === 'no')
  }
  return out
}

/* ------------------------------------------------------------------ *
 * 7. [3.5.3] real quality evaluator during runtime (connect BL-1..BL-4 + L0..L3 + hole evidence detection)
 * ------------------------------------------------------------------ */

const HOLLOW_EVIDENCE_RE = /^(?:ok|okay|pass|passed|done|yes|true|good|lgtm|verified|checked|Pass|Passed|Complete|Completed|Verified|Verified|Verification passed|Verification passed|No problem|Correct|normal|conform to|Meet the standard|Satisfied|ok\.?|passed\.?)$/i
const CONCRETE_EVIDENCE_SIGNAL_RE = /(?:\/|\\|\.[a-z0-9]{1,6}\b|\d+|npm\s|node\s|pytest|tsc\b|vitest|jest|curl\b|http|pass=|exit\s*=?\s*0|OK|Article|page|Bytes|bytes?|ms\b|s\b|Browser|browser|console|network|sha256|assert|test)/i

/**
 * Determine whether a acceptanceevidence is an "empty self-certification seal" (for example, it only says "ok" / "passed" / "completed" without any reviewable evidence).
 */
export function isHollowAcceptanceEvidence(evidence: unknown): boolean {
  if (typeof evidence !== 'string') return true
  const text = evidence.trim()
  if (!text) return true
  if (HOLLOW_EVIDENCE_RE.test(text)) return true
  if (text.length < 6 && !CONCRETE_EVIDENCE_SIGNAL_RE.test(text)) return true
  return false
}

/**
 * Extract high-confidence specific targets (such as 6-digit securities/ETF codes, explicit file paths, English quotation marks/book title numbers) from the task original text anchor points,
 * Used for BL-1 target alignment verification to prevent "the user wants to analyze 159667, but the finished product is written as CSI 300" from passing through the delivery gate.
 */
export function extractAnchorTargetTokens(anchorText: unknown): string[] {
  if (typeof anchorText !== 'string') return []
  const text = anchorText.trim()
  if (!text) return []
  const found = new Set<string>()
  // 1) 6-digit code (A-share/ETF/fund code, excluding obvious years such as 202612)
  for (const m of text.matchAll(/(?<![\d.])(\d{6})(?![\d.])/g)) {
    const code = m[1]!
    if (!/^20[123]\d[01]\d$/.test(code)) found.add(code)
  }
  // 2) Explicit repository relative path (including slash and extension)
  for (const m of text.matchAll(/\b((?:[\w.-]+\/)+[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|json|ya?ml|md|sql|sh|css|html|csv))\b/gi)) {
    found.add(m[1]!.toLowerCase())
  }
  return [...found].slice(0, 8)
}

export interface PlanQualityAssessment {
  tier: QualityTier | 'L0'
  missing: string[]
  message: string
  targetTokens: string[]
  missingTargetTokens: string[]
  hollowEvidenceRows: string[]
  invalidArtifactRows: string[]
  independentReviewDetected: boolean
  crossValidationDetected: boolean
}

const INDEPENDENT_REVIEW_RE = /(?:npm\s+(?:test|run)|node\s+--test|pytest|vitest|jest|tsc\b|eslint|cargo\s+test|go\s+test|verify|Review|regression|Independently verified|real browser|playwright|puppeteer|devtools|all\s+passed|pass=\d+)/i
const CROSS_VALIDATION_RE = /(?:cross validation|dual caliber|multiple angles|contrast matrix|boundary table|Counterevidence|Consistency check|cross[- ]?check|benchmark)/i

/**
 * [3.5.3] Evaluates BL-1..BL-4 and L0/L1/L2/L3 quality tier based on real plan, status lines and delivery readiness results.
 */
export function assessPlanQuality(
  plan: any,
  statuses: readonly any[],
  readiness: { ready: boolean; remaining?: string[]; blockers?: string[] } | null | undefined,
): PlanQualityAssessment {
  const live = (Array.isArray(statuses) ? statuses : []).filter((s) => s && s.closure !== 'replanned')
  const doneRows = live.filter((s) => s.status === 'done')
  const allDone = live.length > 0 && doneRows.length === live.length
  const anchorText = String(plan?.taskAnchor?.text ?? plan?.taskUnderstanding?.originalRequest ?? '')
  const targetTokens = extractAnchorTargetTokens(anchorText)

  // Summarize All delivered text (abstract + acceptanceevidence + product path + department summary + subtask title/target) for BL-1 target verification
  const deliveredCorpus = doneRows.map((row) => {
    const parts: string[] = [
      String(row.title ?? ''),
      String(row.summary ?? ''),
      ...(Array.isArray(row.acceptance) ? row.acceptance.map((a: any) => `${String(a?.criterion ?? '')} ${String(a?.evidence ?? '')}`) : []),
      ...(Array.isArray(row.artifacts) ? row.artifacts.map((a: any) => String(a?.ref ?? '')) : []),
      ...(Array.isArray(row.departmentSummary?.keyResults) ? row.departmentSummary.keyResults : []),
      ...(Array.isArray(row.departmentSummary?.keyInfo) ? row.departmentSummary.keyInfo : []),
      ...(Array.isArray(row.report?.keyResults) ? row.report.keyResults : []),
    ]
    return parts.join(' ')
  }).join('\n').toLowerCase()

  const missingTargetTokens = doneRows.length > 0 && targetTokens.length > 0
    ? targetTokens.filter((token) => {
        const lower = token.toLowerCase()
        const base = lower.includes('/') ? lower.split('/').pop() ?? lower : lower
        return !deliveredCorpus.includes(lower) && !deliveredCorpus.includes(base)
      })
    : []

  const hollowEvidenceRows: string[] = []
  const invalidArtifactRows: string[] = []
  let totalCriteria = 0
  let coveredCriteria = 0
  let independentReviewDetected = false
  let crossValidationDetected = false

  for (const row of doneRows) {
    const sid = String(row.subtaskId ?? '?')
    const acc = Array.isArray(row.acceptance) ? row.acceptance : []
    totalCriteria += acc.length
    for (const entry of acc) {
      if (entry?.result === 'pass') coveredCriteria += 1
      if (entry?.result === 'pass' && isHollowAcceptanceEvidence(entry?.evidence)) {
        if (!hollowEvidenceRows.includes(sid)) hollowEvidenceRows.push(sid)
      }
      const ev = String(entry?.evidence ?? '')
      if (INDEPENDENT_REVIEW_RE.test(ev)) independentReviewDetected = true
      if (CROSS_VALIDATION_RE.test(ev)) crossValidationDetected = true
    }
    const arts = Array.isArray(row.artifacts) ? row.artifacts : []
    for (const art of arts) {
      if (art?.valid === false || art?.exists === false) {
        if (!invalidArtifactRows.includes(sid)) invalidArtifactRows.push(sid)
      }
    }
  }
  if (INDEPENDENT_REVIEW_RE.test(deliveredCorpus)) independentReviewDetected = true
  if (CROSS_VALIDATION_RE.test(deliveredCorpus)) crossValidationDetected = true

  const targetMatches = targetTokens.length === 0 || missingTargetTokens.length === 0
  const coverageConsistent = readiness ? (allDone ? readiness.ready === true : true) : allDone
  const evidencePresent = doneRows.length > 0 && hollowEvidenceRows.length === 0 && invalidArtifactRows.length === 0
  const failureStated = allDone ? (readiness ? readiness.ready === true : true) : true

  const evaluated = evaluateQualityTier({
    targetMatches,
    coverageConsistent,
    evidencePresent,
    failureStated,
    requirementsCovered: coveredCriteria,
    requirementsTotal: totalCriteria,
    independentReview: independentReviewDetected,
    crossValidation: crossValidationDetected,
  })
  return {
    ...evaluated,
    targetTokens,
    missingTargetTokens,
    hollowEvidenceRows,
    invalidArtifactRows,
    independentReviewDetected,
    crossValidationDetected,
  }
}

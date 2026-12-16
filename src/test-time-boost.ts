/**
 * [3.5.4] weak model test test-time boost and inference scaling core engine (zero cycle dependency pure function core).
 *
 * Among the four research routes of "making weak models smart", a mechanism that is truly suitable and can be implemented with zero-weight changes at the DSH plugin level
 * Convergence to this module, while adhering to the static KV prefix invariance (0 additional overhead for the first round of healthy task):
 *  1. Route 1 + Inference Scaling Laws（arXiv:2408.03314 / arXiv:2502.12118）：
 *     - When adaptive testing of verifier coupling escalate (escalateEffortOnVerifierFailure):
 *       Only +1 escalate step by step after the actual interception of the OK consistency checker fails, and never blindly accumulate computing power;
 *     - Programmatic plan verifiability scoring + KV cache bounded Best-of-N (scorePlanVerifiability /
 *       shouldTriggerBestOfNPlanning
 *  2. Route 2 (Capability Mismatch Calibration + On-Policy tracecourse correction):
 *     - Model capability tier detection (classifyModelCapacityTier): identify 1B–14B/mini/flash/lite/haiku
 *       For lightweight models or DSH_WORKPLAN_WEAK_MODEL=1, adaptively enhance atomization decomposition and step guidance;
 *     -On-Policy traceDirectivecourse correction(buildOnPolicyCorrectionDirective/
 *       buildOnPolicyVerifierRetrospective): Students can accurately point out which slot they wrote incorrectly and self-study on the spot.
 *       Distilled into reusable test lessons.
 *  3. Route 3 (T1 tool auxiliary self-test + RAT reading and testing alternate micro-protocol):
 *     - Extract machine-verifiable files/command probes (extractVerifiableProbes), on-demand injection extremely short RAT at the dynamic tail
 *       Read-think-test micro-scaffolding (renderTestTimeExecutionTail), strong model health first run with 0 byte overhead.
 *  In-Context TTRL):
 *     - SessionAdaptationState: Real-time statistics of high-frequency error types blocked by the validator during the same plan runtime,
 *       Zero weight update, zero cross-project pollution, dynamic fine-tuning of subsequent sub-tasks, and endnotes on the anti-trampling guardrails.
 *
 * runtime.ts / llm-rules.ts.
 */

import {
  bestOfNPlanningMode,
  testTimeBoostEnabled,
  verifierEffortEscalationEnabled,
  type CostProfile,
} from './caps.js'
import type { CausalOrderAnalysis } from './causal-order-macot.js'
import { isOpenRouterFreeWeakCandidate } from './openrouter-free.js'

export type ModelCapacityTier = 'weak' | 'standard' | 'unknown'

const SMALL_PARAM_RE = /(?:^|[-_/:.])(?:0\.5|1|1\.2|1\.5|1\.7|2|2\.5|3|3\.5|4|6|7|8|9|11|12|14)b(?:$|[-_/:.])/i
const LIGHTWEIGHT_TIER_RE = /(?:^|[-_/:.])(?:mini|nano|tiny|lite|small|flash|haiku|instant|air|phi-?[34]-mini)(?:$|[-_/:.])/i

/**
 * Identify model capability levels:
 *  - `weak`: parameter size <=14B (such as 1b/3b/7b/8b/14b) or lightweight file (mini/flash/haiku/nano/lite);
 *  - `standard`: conventional main inference/general model (such as deepseek-chat/qwen3-max/gpt-4o/70b);
 *  - `unknown`: No model name was passed in.
 * Supports explicit override of `DSH_WORKPLAN_WEAK_MODEL=1|0`.
 */
export function classifyModelCapacityTier(
  modelId?: string | null,
  envOverride?: string | null,
): ModelCapacityTier {
  const overrideRaw = String(envOverride ?? process.env.DSH_WORKPLAN_WEAK_MODEL ?? '').trim().toLowerCase()
  if (overrideRaw === '1' || overrideRaw === 'true' || overrideRaw === 'on' || overrideRaw === 'yes') {
    return 'weak'
  }
  if (overrideRaw === '0' || overrideRaw === 'false' || overrideRaw === 'off' || overrideRaw === 'no') {
    return 'standard'
  }
  const id = typeof modelId === 'string' ? modelId.trim() : ''
  if (!id) return 'unknown'
  if (SMALL_PARAM_RE.test(id) || LIGHTWEIGHT_TIER_RE.test(id) || isOpenRouterFreeWeakCandidate(id)) {
    return 'weak'
  }
  return 'standard'
}

export const PLANNER_VERIFIER_FAILURE_CODES = new Set([
  'INVALID_PLAN',
  'CONTEXT_GUARD',
  'INVALID_JSON',
])

export const SUBTASK_VERIFIER_FAILURE_CODES = new Set([
  'EVIDENCE_UNPARSABLE',
  'EVIDENCE_MISSING',
  'EVIDENCE_INCOMPLETE',
  'ARTIFACT_INVALID',
])

const CANONICAL_EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max'] as const

/**
 * Adaptive test of verifier coupling is escalate (Inference Scaling Allocation).
 * Step by step +1 escalate along the ladder of inference levels allowed for this model family only if the OK consistency checker actually rejects the previous round of output;
 * Never mess up when transmission timeout, user lock, environment variable lock, ultra-lean or top file is reached escalate.
 */
export function escalateEffortOnVerifierFailure(input: {
  scope: 'planner' | 'subtask'
  currentEffort: string
  modelId?: string | null
  supportedEfforts?: readonly string[] | null
  failureCode: string
  costProfile?: CostProfile
  lockedByEnv?: boolean
}): { escalated: boolean; from: string; to: string; reason: string } {
  const current = String(input.currentEffort ?? '').trim().toLowerCase()
  if (!verifierEffortEscalationEnabled(input.costProfile) || input.lockedByEnv || !current) {
    return {
      escalated: false,
      from: current,
      to: current,
      reason: 'disabled-or-locked',
    }
  }
  const code = String(input.failureCode ?? '').trim()
  const verifierFailures = input.scope === 'planner'
    ? PLANNER_VERIFIER_FAILURE_CODES
    : SUBTASK_VERIFIER_FAILURE_CODES
  if (!verifierFailures.has(code)) {
    return {
      escalated: false,
      from: current,
      to: current,
      reason: `non-verifier-failure:${code}`,
    }
  }

  const normalizedModel = String(input.modelId ?? '').trim().toLowerCase()
  const isQwen = normalizedModel.startsWith('qwen') || /(?:^|\/)qwen(?:$|[-_.:/0-9])/i.test(normalizedModel)
  const baseLadder: readonly string[] = isQwen
    ? ['low', 'medium', 'xhigh']
    : ['low', 'high', 'max']
  const supported = Array.isArray(input.supportedEfforts) && input.supportedEfforts.length > 0
    ? new Set(input.supportedEfforts.map((item) => String(item).trim().toLowerCase()).filter(Boolean))
    : null
  const ladder = supported
    ? baseLadder.filter((rung) => supported.has(rung))
    : [...baseLadder]
  if (ladder.length === 0) {
    return { escalated: false, from: current, to: current, reason: 'no-supported-rungs' }
  }

  const rankOf = (value: string) => CANONICAL_EFFORT_ORDER.indexOf(value as any)
  const currentRank = rankOf(current)
  if (currentRank < 0) {
    return { escalated: false, from: current, to: current, reason: 'unknown-current-effort' }
  }
  const nextRung = ladder.find((rung) => rankOf(rung) > currentRank)
  if (!nextRung) {
    return { escalated: false, from: current, to: current, reason: 'already-at-ceiling' }
  }
  return {
    escalated: true,
    from: current,
    to: nextRung,
    reason: `verifier-escalation:${code}:${current}->${nextRung}`,
  }
}

export interface PlanVerifiabilityScore {
  score: number
  breakdown: {
    acceptanceVerifiability: number
    artifactMethodConcreteness: number
    causalCleanliness: number
    anchorAlignment: number
    capacityAtomicity: number
  }
  weaknesses: string[]
  hollowCriteria: Array<{ subtaskId: string; criterion: string }>
}

const HOLLOW_CRITERION_RE = /^(?:ok|pass|passed|done|yes|success|good|complete|completed|verified|Correct|reasonable|complete|Correct|good|Pass|Complete|Completed|Can be reviewed|Make sure to complete|Check results|Meet the requirements|meet needs|No problem|No problem)[。！!.\s]*$/i
const CONCRETE_VERIFIABLE_RE = /(?:[A-Za-z0-9_.\-\/]+\.[A-Za-z][A-Za-z0-9]{0,7}|`[^`]+`|\d+(?:\.\d+)?%?|exit\s*(?:code)?\s*0|HTTP\s*\d{3}|status\s*(?:=|===|:)\s*\d+|JSON|tsc|pytest|npm\s+test|cargo\s+test|go\s+test|node\s+--test|grep|rg\b|assert|curl|browser|console|network|Report an error|Number of passes|Number of failures|exit code|Number of lines|Field|path|status code|screenshot|rendering|Bytes)/i

function collectActiveSubtasks(plan: any): any[] {
  if (!plan || !Array.isArray(plan.stages)) return []
  const out: any[] = []
  for (const stage of plan.stages) {
    const subtasks = Array.isArray(stage?.subtasks) ? stage.subtasks : []
    for (const subtask of subtasks) {
      if (!subtask || typeof subtask !== 'object' || subtask.supersededAt) continue
      out.push(subtask)
    }
  }
  return out
}

/**
 * Programmed plan verifiability scorer (0-100, OK zero-ness LLM call):
 * Evaluate 5 objective dimensions that determine execution success rate: acceptance machine-checkability, product/step specificity, cause-effect diagram cleanliness,
 * Original requirement alignment, and subtask atomic granularity matching for weak models/main models.
 */
export function scorePlanVerifiability(
  plan: any,
  causalAnalysis?: CausalOrderAnalysis | null,
  options?: { capacityTier?: ModelCapacityTier; understandingAudit?: any },
): PlanVerifiabilityScore {
  const subtasks = collectActiveSubtasks(plan)
  const capacityTier = options?.capacityTier ?? 'standard'
  const weaknesses: string[] = []
  const hollowCriteria: Array<{ subtaskId: string; criterion: string }> = []

  if (subtasks.length === 0) {
    return {
      score: 0,
      breakdown: {
        acceptanceVerifiability: 0,
        artifactMethodConcreteness: 0,
        causalCleanliness: 0,
        anchorAlignment: 0,
        capacityAtomicity: 0,
      },
      weaknesses: ['No valid executable subtask'],
      hollowCriteria: [],
    }
  }

  let totalCriteria = 0
  let concreteCriteria = 0
  let hollowCount = 0
  let concreteSubtasks = 0
  let bloatedSubtasks = 0

  for (const subtask of subtasks) {
    const sid = String(subtask.id ?? '?')
    const acceptance = Array.isArray(subtask.acceptance) ? subtask.acceptance : []
    for (const rawCriterion of acceptance) {
      const text = typeof rawCriterion === 'string' ? rawCriterion.trim() : ''
      if (!text) continue
      totalCriteria += 1
      if (HOLLOW_CRITERION_RE.test(text) || text.length < 6) {
        hollowCount += 1
        hollowCriteria.push({ subtaskId: sid, criterion: text })
      } else if (CONCRETE_VERIFIABLE_RE.test(text) || text.length >= 16) {
        concreteCriteria += 1
      }
    }

    const outputs = Array.isArray(subtask.outputs)
      ? subtask.outputs.map((item: unknown) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)
      : []
    const method = Array.isArray(subtask.method)
      ? subtask.method.map((item: unknown) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)
      : []
    const hasConcreteOutput = outputs.some((item: string) => item.length >= 4 && !HOLLOW_CRITERION_RE.test(item))
    const hasActionableMethod = method.some((item: string) => item.length >= 10)
    if (hasConcreteOutput && hasActionableMethod) {
      concreteSubtasks += 1
    }

    const objLen = typeof subtask.objective === 'string' ? subtask.objective.trim().length : 0
    const isBloated = capacityTier === 'weak'
      ? (outputs.length > 3 || acceptance.length > 5 || objLen > 320)
      : (outputs.length > 6 || acceptance.length > 8 || objLen > 600)
    if (isBloated) bloatedSubtasks += 1
  }

  let acceptanceVerifiability = totalCriteria === 0
    ? 6
    : Math.round(30 * (concreteCriteria / totalCriteria))
  if (hollowCount > 0) {
    acceptanceVerifiability = Math.max(0, acceptanceVerifiability - Math.min(12, hollowCount * 4))
    weaknesses.push(
      `exist ${hollowCount} The bar is empty acceptance criteria (such as ${hollowCriteria.slice(0, 2).map((h) => `${h.subtaskId}:"${h.criterion}"`).join('、')}), need to be changed to specific files/commands/numeric verification conditions`,
    )
  } else if (totalCriteria > 0 && concreteCriteria < totalCriteria) {
    weaknesses.push('Some acceptance criteria lack executable verification handles (file path, command output or clear numerical caliber)')
  }

  const artifactMethodConcreteness = Math.round(20 * (concreteSubtasks / subtasks.length))
  if (concreteSubtasks < subtasks.length) {
    weaknesses.push(`${subtasks.length - concreteSubtasks} subtask lacks clear product paths or executable method steps`)
  }

  let causalCleanliness = 20
  if (causalAnalysis && causalAnalysis.nodeCount >= 2) {
    const entropy = Math.max(0, Math.min(100, Number(causalAnalysis.tripletEntropyScore ?? 0)))
    const unguardedConvergence = causalAnalysis.issues.filter((i) => i.code === 'UNGUARDED_CONVERGENCE').length
    const gapCount = Array.isArray(causalAnalysis.implicitGaps) ? causalAnalysis.implicitGaps.length : 0
    causalCleanliness = Math.max(
      0,
      Math.round(20 * ((100 - entropy) / 100)) - Math.min(6, unguardedConvergence * 3 + gapCount * 2),
    )
    if (causalCleanliness < 14) {
      weaknesses.push(`Cause and effect diagrams have a high risk (entropy=${entropy}, missing connection =${gapCount}, no verification convergence=${unguardedConvergence}）`)
    }
  }

  const auditCoverage = Number(options?.understandingAudit?.coverage)
  let anchorAlignment = 15
  if (Number.isFinite(auditCoverage) && auditCoverage >= 0 && auditCoverage <= 1) {
    anchorAlignment = Math.round(15 * auditCoverage)
  } else if (!Array.isArray(plan?.taskUnderstanding?.anchors) || plan.taskUnderstanding.anchors.length === 0) {
    anchorAlignment = 10
  }
  if (anchorAlignment < 12) {
    weaknesses.push('The original requirement of core anchor point coverage is insufficient, and the corresponding items of task boundaries and constraints need to be completed.')
  }

  const capacityAtomicity = bloatedSubtasks === 0
    ? 15
    : Math.max(3, Math.round(15 * ((subtasks.length - bloatedSubtasks) / subtasks.length)))
  if (bloatedSubtasks > 0) {
    weaknesses.push(
      capacityTier === 'weak'
        ? `${bloatedSubtasks} The granularity of subtask is too large, and weak models are easy to miss items at a time. It is recommended to split it into <=3 products and <=5 acceptance`
        : `${bloatedSubtasks} Each subtask target or output list is too bloated. It is recommended to split it into single nodes with responsibilities.`,
    )
  }

  const score = Math.max(
    0,
    Math.min(100, acceptanceVerifiability + artifactMethodConcreteness + causalCleanliness + anchorAlignment + capacityAtomicity),
  )
  return {
    score,
    breakdown: {
      acceptanceVerifiability,
      artifactMethodConcreteness,
      causalCleanliness,
      anchorAlignment,
      capacityAtomicity,
    },
    weaknesses,
    hollowCriteria,
  }
}

/**
 * Decide whether to reuse Attempt 1 KV cache and do 1 more bounded Best-of-2 refinement and selection:
 *  - auto: automatically triggered only for weak models and Candidate 1 score < 65 (strong model with high quality plan 0 additional overhead);
 *  - always: Candidate 2 is evaluated evenly when Candidate 1 score < 92;
 *  - off: Never trigger.
 */
export function shouldTriggerBestOfNPlanning(input: {
  score: PlanVerifiabilityScore
  capacityTier: ModelCapacityTier
  costProfile?: CostProfile
  explicitOption?: boolean
  tripletPromptingOption?: boolean
  willRunTripletPatch?: boolean
  openRouterFree?: boolean
  planningComplexity?: 'light' | 'moderate' | 'heavy'
}): boolean {
  if (input.explicitOption === false) return false
  if (input.explicitOption === true) return true
  const mode = bestOfNPlanningMode(input.costProfile)
  if (mode === 'off') return false
  if (mode === 'always') return input.score.score < 92
  if (input.willRunTripletPatch === true) return false
  if (input.openRouterFree === true) {
    return input.planningComplexity === 'heavy'
      && input.tripletPromptingOption !== false
      && input.score.score < 50
  }
  return input.capacityTier === 'weak'
    && input.tripletPromptingOption !== false
    && input.score.score < 65
}

export function buildBestOfNRefinementPrompt(
  score: PlanVerifiabilityScore,
  capacityTier: ModelCapacityTier,
): string {
  const issues = score.weaknesses.slice(0, 3).map((item, idx) => `${idx + 1}. ${item}`).join('；')
  const capacityHint = capacityTier === 'weak'
    ? 'Simultaneously control each subtask to a single target atomic granularity (outputs<=3、acceptance<=4) to ensure that the small parameter model can be verified step by step.'
    : 'Keep the core architecture clear and complete the verification standards that can be inspected by machines.'
  return [
    `The programmatic validator rated the previous plan version at ${score.score}/100. Reuse your existing understanding to refine it into version 2, directly address the following deductions, and then output the complete JSON object (do not output explanations or code fences):`,
    issues || '1. Concrete the general acceptance entry into a file path, command exit code, test pass number or clear field verification caliber',
    capacityHint,
  ].join('\n').slice(0, 480)
}

/**
 * Monotonic Best-of-N selection: switch only if Candidate B is strictly better than Candidate A (b > a), never degenerate.
 */
export function selectBetterPlanCandidate<T>(
  a: { plan: T; score: PlanVerifiabilityScore },
  b: { plan: T; score: PlanVerifiabilityScore },
): { winner: 'a' | 'b'; plan: T; score: PlanVerifiabilityScore; improvedBy: number } {
  if (b.score.score > a.score.score) {
    return {
      winner: 'b',
      plan: b.plan,
      score: b.score,
      improvedBy: b.score.score - a.score.score,
    }
  }
  return {
    winner: 'a',
    plan: a.plan,
    score: a.score,
    improvedBy: 0,
  }
}

const FILE_PROBE_RE = /(?:^|[\s(（"'`\[,;：:])((?:\.{0,2}\/|src\/|tests\/|docs\/|reports\/|scripts\/|lib\/)?[A-Za-z0-9_.\-\/]+\.[A-Za-z][A-Za-z0-9]{0,7})(?=$|[\s,，。；、)）\]"'`])/g
const CMD_PROBE_RE = /\b(npm\s+test|npm\s+run\s+\w+|pytest(?:\s+[^\s;；,，]+)?|tsc(?:\s+-p\s+\S+)?|node\s+--test(?:\s+\S+)?|cargo\s+test|go\s+test|curl\b[^\s;；,，]*)/gi

/**
 * Extract machine-detectable physical grippers (file probes, command probes, real browser gate signals) from subtask output and acceptance terms.
 */
export function extractVerifiableProbes(subtask: any): {
  files: string[]
  commands: string[]
  needsBrowserCheck: boolean
} {
  const texts: string[] = []
  if (Array.isArray(subtask?.outputs)) {
    for (const item of subtask.outputs) if (typeof item === 'string') texts.push(item)
  }
  if (Array.isArray(subtask?.acceptance)) {
    for (const item of subtask.acceptance) if (typeof item === 'string') texts.push(item)
  }
  if (Array.isArray(subtask?.method)) {
    for (const item of subtask.method) if (typeof item === 'string') texts.push(item)
  }
  const combined = texts.join('\n')
  const files = new Set<string>()
  FILE_PROBE_RE.lastIndex = 0
  for (const m of combined.matchAll(FILE_PROBE_RE)) {
    const token = String(m[1] ?? '').trim().replace(/^\.\//, '')
    if (token.length < 4 || (!token.includes('/') && /^v?\d+\./i.test(token))) continue
    files.add(token)
    if (files.size >= 4) break
  }
  const commands = new Set<string>()
  CMD_PROBE_RE.lastIndex = 0
  for (const m of combined.matchAll(CMD_PROBE_RE)) {
    const cmd = String(m[1] ?? '').replace(/\s+/g, ' ').trim()
    if (cmd) commands.add(cmd)
    if (commands.size >= 3) break
  }
  const needsBrowserCheck = /\.(?:html?|tsx|jsx|vue|svelte)\b|web page|Page|front end|interface|Browser|\b(?:ui|spa|frontend|browser)\b/i.test(
    `${String(subtask?.title ?? '')}\n${String(subtask?.objective ?? '')}\n${combined}`,
  )
  return {
    files: [...files],
    commands: [...commands],
    needsBrowserCheck,
  }
}

/**
 * Short tip for alternate reading of dynamic tail inference test-time boost and RAT (never destroy the static KV prefix):
 *  - Standard strong model + normal in the first round + no pitfall record => Return '' (0 extra token);
 *  - Weak model (weak) => injection simple RAT (check first, then think, then verify) micro scaffolding + extracted physical verification gripper;
 *  - retry wheel / This session has a high-frequency pit-trapping record => Additional corresponding verification guardrails.
 */
export function renderTestTimeExecutionTail(input: {
  capacityTier: ModelCapacityTier
  subtask: any
  sessionAdaptationTail?: string
  isRetry?: boolean
  costProfile?: CostProfile
}): string {
  if (!testTimeBoostEnabled(input.costProfile)) return ''
  const parts: string[] = []
  const probes = extractVerifiableProbes(input.subtask)
  const probeSummary = [
    probes.files.length > 0 ? `nuclear disk file[${probes.files.join('、')}]` : '',
    probes.commands.length > 0 ? `Run through command[${probes.commands.join(' / ')}]` : '',
  ].filter(Boolean).join('；')

  if (input.capacityTier === 'weak') {
    parts.push(
      '[RAT alternating reading and verification microprotocol] Small steps to advance are not empty guesses: ① first read/grep to verify the target file or the current status of context; ② only make minimal and precise changes; ③ verify with the real tool/command; ④ write acceptance.evidence based only on the real tool output (forbidden to write "ok/pass").'
      + (probeSummary ? `Must-check starting points:${probeSummary}。` : ''),
    )
  } else if (input.isRetry && probeSummary) {
    parts.push(`[retry Verification Handle] Please actually verify before handing in:${probeSummary}, ensuring that acceptance.evidence refers to real observations.`)
  }

  const adapt = typeof input.sessionAdaptationTail === 'string' ? input.sessionAdaptationTail.trim() : ''
  if (adapt) {
    parts.push(adapt)
  }
  return parts.join('\n')
}

/**
 * Route 2 On-Policy tracecourse correction directive:
 * Based on the real failure code and context intercepted by the OK consistency checker this time, a compact instruction of "only change the lesions, do not redo the completed work" is generated.
 */
export function buildOnPolicyCorrectionDirective(input: {
  code: string
  message: string
  previousOutputDraft?: string
  expectedAcceptance?: string[]
  invalidArtifacts?: Array<{ ref: string; reason: string }>
  escalatedFrom?: string
  escalatedTo?: string
}): string {
  const code = String(input.code ?? '').trim()
  const msg = String(input.message ?? '')
  const escNote = input.escalatedFrom && input.escalatedTo
    ? `(The platform has automatically changed this round of inference files from ${input.escalatedFrom} rise to ${input.escalatedTo}）`
    : ''

  let core = ''
  if (code === 'ARTIFACT_INVALID') {
    const list = (Array.isArray(input.invalidArtifacts) ? input.invalidArtifacts : [])
      .slice(0, 4)
      .map((item) => `${item.ref}(${item.reason})`)
      .join('、')
    core = `Statement that the product has not passed the on-board substantive verification${list ? `（${list}）` : ''}: Please fill in the complete valid content (non-empty, non-placeholder, JSON/HTML syntax closure) and check the size and grammar before submitting the paper.`
  } else if (code === 'EVIDENCE_UNPARSABLE') {
    const truncated = /Truncate/.test(msg)
    core = truncated
      ? 'The result block is truncated because it is too long: do not redo the work on the disk, delete the long log segment, and keep only the streamlined and legal ones. JSON paired with WORKPLAN_EVIDENCE Mark and resubmit'
      : 'There is a local syntax error in the result block JSON: do not redo the work, locate the validator error character, fix the comma/quote/bracket and submit it as it is.'
  } else if (code === 'EVIDENCE_MISSING') {
    core = 'The text lacks complete WORKPLAN_EVIDENCE result block: do not rerun tool, wrap the structure directly according to the contract JSON result block and submit it to the paper'
  } else if (code === 'EVIDENCE_INCOMPLETE') {
    if (/Hollow/.test(msg)) {
      core = 'Part of acceptance.evidence is empty talk (such as ok/pass): please fill in the real command exit code, test pass number or file path verification result'
    } else if (/Not responded to item by item/.test(msg)) {
      core = 'Acceptance Missing Entries: Only add the missing A1/A2... number and evidence to the top level acceptance, do not redo the completed steps'
    } else if (/thinning|five steps/.test(msg)) {
      core = 'Five-step or start-up connection evidence gap: with phase-0 registration, planning/preparation can be omitted, and only execution/verification and acceptance can be completed'
    } else {
      core = 'Accurately fill in the gaps pointed out by the validator above on the original draft and resubmit. Do not redo the completed work.'
    }
  } else {
    core = 'Focus on failure points and adjust the practices and verify with real tool output before reporting back'
  }
  return `${core}${escNote}`.slice(0, 340)
}

/**
 *When subtask was intercepted by the OK validity checker in the first round, passed the On-Policy course correction correction in the second round and wrote noIssues:true himself,
 * Automatically extract a review experience based on the real verification track and hand it over to recordLesson, forming a closed loop of "stepping into pits -> verification capture -> course correction remembered".
 */
export function buildOnPolicyVerifierRetrospective(
  failure: { code?: string; message?: string } | null | undefined,
  subtaskTitle?: string,
): { problems: string[]; detours: string[]; resolutions: string[]; prevention: string[] } | null {
  if (!failure || !failure.code) return null
  const code = String(failure.code).trim()
  if (!SUBTASK_VERIFIER_FAILURE_CODES.has(code)) return null
  const label = subtaskTitle ? `「${subtaskTitle.slice(0, 48)}」` : 'Thesubtask'
  const reasonSnippet = String(failure.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  return {
    problems: [`${label}The first submission was intercepted by the verification gate (${code}）：${reasonSnippet || 'Structure/substanceevidenceFailed to meet standards'}`],
    detours: [`First round submission reason ${code} is returned and triggers boundedretry`],
    resolutions: ['Follow the directed course correction command to complete the actual product on the disk/concrete verifiable evidence and legal structured result blocks and then pass the verification'],
    prevention: [`Check before delivery ${code} Verify the validity of authentic documents and specific evidence one by one, and prohibit empty words or illegal JSON`],
  }
}

export type VerifierFailureKind =
  | 'JSON_MALFORMED'
  | 'MISSING_EVIDENCE_BLOCK'
  | 'HOLLOW_EVIDENCE'
  | 'INCOMPLETE_ACCEPTANCE'
  | 'INVALID_ARTIFACT'
  | 'PHASE_EVIDENCE_THIN'
  | 'SELF_EFFORT_MISSING'

export interface SessionAdaptationState {
  totalIntercepts: number
  counts: Partial<Record<VerifierFailureKind, number>>
  recentSubtasks: string[]
  lastUpdatedAt: number
}

const FAILURE_KIND_LABELS: Record<VerifierFailureKind, string> = {
  HOLLOW_EVIDENCE: 'Disable "ok/pass" and other holes acceptance (must write specific commands/files/numeric demonstrations)',
  INCOMPLETE_ACCEPTANCE: 'Cover item by item to prevent leakage of A1..An acceptance number',
  JSON_MALFORMED: 'Ensure that the quotation marks and brackets in WORKPLAN_EVIDENCE within JSON are closed legally',
  MISSING_EVIDENCE_BLOCK: 'The paired WORKPLAN_EVIDENCE structured result block must be appended at the end.',
  INVALID_ARTIFACT: 'The download file must be real, non-empty, non-placeholder and have valid syntax',
  PHASE_EVIDENCE_THIN: 'Keep the Five Steps of Evidence Intact and Not Thin',
  SELF_EFFORT_MISSING: 'phase-0 must first submit review/direct registration',
}

export function createSessionAdaptationState(): SessionAdaptationState {
  return {
    totalIntercepts: 0,
    counts: {},
    recentSubtasks: [],
    lastUpdatedAt: 0,
  }
}

export function classifyVerifierFailureKind(
  code?: string,
  message?: string,
): VerifierFailureKind | null {
  const c = String(code ?? '').trim()
  const msg = String(message ?? '')
  if (c === 'EVIDENCE_UNPARSABLE') return 'JSON_MALFORMED'
  if (c === 'EVIDENCE_MISSING') return 'MISSING_EVIDENCE_BLOCK'
  if (c === 'ARTIFACT_INVALID' || /substantive verification|empty file|JSON Corrupted syntax|placeholder/.test(msg)) {
    return 'INVALID_ARTIFACT'
  }
  if (c === 'SELF_EFFORT_MISSING') return 'SELF_EFFORT_MISSING'
  if (/Hollow/.test(msg)) return 'HOLLOW_EVIDENCE'
  if (/Not responded to item by item|missing\s*A\d+/.test(msg)) return 'INCOMPLETE_ACCEPTANCE'
  if (c === 'EVIDENCE_INCOMPLETE' || /thinning|five steps|PHASE_GATE/.test(msg)) {
    return 'PHASE_EVIDENCE_THIN'
  }
  return null
}

/**
 * Route 4 plugin level in-session real-time adaptation (In-Context TTRL):
 * Only active in this plan life cycle, with zero weight modification and zero cross-session pollution, and subsequent subtask guardrails are dynamically corrected according to high-frequency verification errors.
 */
export function recordSessionVerifierSignal(
  state: SessionAdaptationState,
  input: { subtaskId: string; code?: string; message?: string; now?: number },
): VerifierFailureKind | null {
  const kind = classifyVerifierFailureKind(input.code, input.message)
  if (!kind) return null
  state.totalIntercepts += 1
  state.counts[kind] = (state.counts[kind] ?? 0) + 1
  if (input.subtaskId && !state.recentSubtasks.includes(input.subtaskId)) {
    state.recentSubtasks = [...state.recentSubtasks, input.subtaskId].slice(-8)
  }
  state.lastUpdatedAt = input.now ?? Date.now()
  return kind
}

export function renderSessionAdaptationTail(
  state?: SessionAdaptationState | null,
): string {
  if (!state || state.totalIntercepts <= 0) return ''
  const ranked = (Object.entries(state.counts) as Array<[VerifierFailureKind, number]>)
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
  if (ranked.length === 0) return ''
  const topLabels = ranked.map(([kind, count]) => `${FAILURE_KIND_LABELS[kind]}(${count}times)`).join('；')
  const line = `[This plan real-time adaptation (intercepted ${state.totalIntercepts} Verification error)] Common error points in this round:${topLabels}——Be sure to review each application before submitting it.`
  return line.slice(0, 180)
}

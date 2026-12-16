/**
 * [2.3.9][T3] LLM family detection and inference level constraints - execute tool layer.
 *
 * The single source of truth is at src/plan.ts (REASONING_EFFORTS next to the five-level storage complete set: classifyModelFamily /
 * allowedEffortsForModel
 * Complete semantic annotation of "Do not delete files/Unknown model and no constraints"). This module only does two things:
 *  1) Forward true source symbols (keep the reference surface of runtime/replan/tests stable and compatible with aliases)
 *     detectLlmType ≡ classifyModelFamily）；
 *  2) Provide two executions function required for "prior constraints": validateReasoningEffort (set verification,
 *     Give clear error message=A3 error track) and correctEffortForModel (out-of-bounds automatic downgrade correction
 *     =A3 corrects the track and never throws an error interrupt dispatch).
 *
 * Capabilities clamped with [2.2.7] host (clampEffortToSupported/resolveSupportedEfforts)
 * Timing relationship: detection (entry) → static set narrowing (this module) → host capability intersection clamp → send;
 * The two gates each leave traces (U7 ruling: static table authority + ability surface intersection clamping traces).
 */

import {
  allowedEffortsForModel,
  classifyModelFamily,
  DEFAULT_REASONING_EFFORT,
  defuseSessionReferenceText,
  EFFORT_STRENGTH_ORDER,
  effortForComplexity,
  EVIDENCE_MARKER_BEGIN,
  EVIDENCE_MARKER_END,
  effortsForModelFamily,
  highestEffortOf,
  OTHER_MODEL_EFFORTS,
  QWEN_MODEL_EFFORTS,
  REASONING_EFFORTS,
  truncate,
  type ModelFamily,
  type TaskComplexity,
} from './plan.js'
// [3.0.8] injection five-step five-step prompt paragraph (used by buildDelegateePrompt).
import { fiveStepContinuationPromptLines, fiveStepPromptLines, START_EVIDENCE_MIN_CHARS_BRIEF } from './five-step.js'
// [3.2.9] Execution channel determination: "Cross-source conflict resolution/single decision/shared variable state" outside the sequence chain
// The same cannot be split between multiple context that are invisible to each other; they share the same function with the prompt row of plan.ts.
import { decideDelegationStrategy, type DelegationStrategy } from './context-strategy.js'
// [3.0.0] user 2026-11-14 Pure logical contract required by Articles 5, 6, 7, and 9 (zero dependency module):
// Minimalist task hard threshold + quality requirement hard threshold + expert streamlined JSON reporting contract.
import {
  checkAtomicAssignment,
  detectSequentialChainTask,
  normalizeQualityRequirements,
  renderExpertReportSpec,
  renderQualityRequirementsBlock,
} from './v3-contract.js'
// [3.1.0] The upper limit of the number of single true sources (complex taskexpert number of people 12→25): sources with v3-contract
// The upper limit and the archive disinfection constant of plan.ts are the same to prevent the write-read asymmetry of "changing one place and missing the other".
import { MAX_COMPLEX_DELEGATE_MEMBERS, MIN_COMPLEX_DELEGATE_MEMBERS, leaderPreRegisterEnabled } from './caps.js'

export {
  allowedEffortsForModel,
  classifyModelFamily,
  effortForComplexity,
  effortsForModelFamily,
  highestEffortOf,
  OTHER_MODEL_EFFORTS,
  QWEN_MODEL_EFFORTS,
}
export type { ModelFamily, TaskComplexity }
/** Compatible aliases: detectLlmType ≡ true source classifyModelFamily in T3 plan text. */
export const detectLlmType = classifyModelFamily
/** Compatible aliases: getAllowedEffortLevels(llmType) ≡ true source effortsForModelFamily in T3 plan text. */
export const getAllowedEffortLevels = effortsForModelFamily

/** Verification results: ok = within the set; error = clear error text outside the set (A3 error track). */
export interface EffortValidation {
  ok: boolean
  error?: string
}

/**
 * Collection validation (users request 1/2 hard whitelist verdict).
 * @param effort to be verified tier
 * @param allowed level set (null=the model is unknown, no constraints are imposed, any value is ok)
 */
export function validateReasoningEffort(
  effort: unknown,
  allowed: readonly string[] | null,
): EffortValidation {
  if (allowed === null) return { ok: true }
  if (typeof effort !== 'string' || !allowed.includes(effort)) {
    return {
      ok: false,
      error: `reasoningEffort "${String(effort)}"A set of inference levels not in the current model family {${allowed.join(', ')}} Within (qwen system only low/medium/xhigh; non-qwen system only low/high/max) - please use tier within the collection instead`,
    }
  }
  return { ok: true }
}

/** Automatic correction results: effort = tier after correction; adjusted = whether to change; reason = auditable trace copy. */
export interface EffortCorrection {
  effort: string
  adjusted: boolean
  requested: string
  reason?: string
}

/** Static strength order: The single source of truth is EFFORT_STRENGTH_ORDER derived from plan.ts ([3.0.0] removes the copy). */
const STATIC_STRENGTH_ORDER: readonly string[] = EFFORT_STRENGTH_ORDER

/**
 * Out-of-bounds automatic downgrade correction (A3 correction track): When the request file is not in the family collection, clamping to the collection "is no higher than
 * The most recent file of "request file" (step by step in order of intensity: qwen under max→xhigh, high→medium; non-qwen
 * (xhigh→high, medium→low), if All is weaker, the weakest file will be taken; the set is unknown (the model name is missing)
 * ⇒ Transmit as is. dispatch will never be interrupted due to problems with tier.
 */
export function correctEffortForModel(
  effort: string,
  modelId?: string | null,
): EffortCorrection {
  const allowed = allowedEffortsForModel(modelId)
  if (allowed === null) return { effort, adjusted: false, requested: effort }
  if (allowed.includes(effort)) return { effort, adjusted: false, requested: effort }
  const rank = (id: string) => STATIC_STRENGTH_ORDER.indexOf(id)
  const ranked = [...allowed].sort((a, b) => rank(a) - rank(b))
  const target = rank(effort)
  const corrected = target < 0
    ? ranked[0]
    : (() => {
      const atOrBelow = ranked.filter((id) => rank(id) >= 0 && rank(id) <= target)
      return atOrBelow.length > 0 ? atOrBelow[atOrBelow.length - 1] : ranked[0]
    })()
  const family = classifyModelFamily(modelId)
  return {
    effort: corrected,
    adjusted: true,
    requested: effort,
    reason: `${family === 'qwen' ? 'qwen-rule' : 'non-qwen-rule'}:${effort}→${corrected}(The model family level set is {${allowed.join(', ')}}, out-of-boundary files are automatically downgraded in order of intensity)`,
  }
}

/**
 * Requires 1/2 of the full text of the rule (for T4/T4b department to inform injection to cite the same source of fact to avoid copywriting drift).
 */
export const LLM_REASONING_RULES_TEXT = [
  '1. Model starting with qwen: The reasoning levels are only {low, medium, xhigh} (light=low, more complex=medium, very complex=xhigh).',
  '2. Non-qwen model: Inference levels are only {low, high, max} (light=low, more complex=high, very complex=max).',
  '2.1 Out-of-bounds files are downgraded according to intensity (not escalate): non-qwen writes medium→low, xhigh→high; qwen writes high→medium, max→xhigh, please directly write this family tier.',
].join('\n')

export interface LlmRulesBriefInfo {
  model?: string | null
  family?: ModelFamily | null
  allowed?: readonly string[] | null
  effort?: string | null
  requested?: string | null
  correctionReason?: string | null
  tier?: 'department' | 'delegate'
  memberName?: string
  memberRole?: 'expert'
  taskEffort?: string | null
  phase1?: boolean
}

export function buildLlmRulesBrief(info: LlmRulesBriefInfo = {}): string {
  const family = info.family ?? classifyModelFamily(info.model ?? null)
  const allowed = info.allowed ?? allowedEffortsForModel(info.model ?? null)
  const lines = [
    '[LLM Reasoning level rules (informed by all members)]',
    LLM_REASONING_RULES_TEXT,
    `- This session model:${info.model || 'unknown'}`
      + (info.model ? `（${family === 'qwen' ? 'qwen' : 'non qwen'}）` : '')
      + (allowed ? `;Available {${allowed.join(', ')}}` : ''),
  ]
  if (info.effort) {
    const adjusted = Boolean(info.requested) && info.requested !== info.effort
    lines.push(`- This task level \`${info.effort}\`, full application`
      + (adjusted
        ? `(Requested by \`${info.requested}\` has been clamped by family${info.correctionReason ? `：${info.correctionReason}` : ''}）。`
        : '。'))
  }
  if (info.taskEffort) {
    lines.push(`- Overall level of person in charge \`${info.taskEffort}\` (effortOverride): Used throughout, subordinates use self_effort self-configuration as authority.`)
  }
  if (info.tier === 'delegate') {
    if (info.phase1) {
      lines.push('- The third level of the world\'s top expert (phase-1 continuation): If you have registered the self-matching file and started working in the first three steps, you can directly execute the fourth/fifth step according to the self-matching file to avoid detours; the fourth level is not allowed to be derived.')
    } else {
      lines.push(`- The third level of the world's top expert${info.memberName ? `（${info.memberName}）` : ''}: To execute your own task, you must abide by the first three steps of the five-step work method (see task brief); phase-0 is handed over by self_effort startPhases+reasoningEffort+complexityRationale+timeNotice (pre-start estimate, integer minutes), and continues according to the self-matching file to avoid detours.`)
    }
  } else if (info.phase1) {
    lines.push(
      `- department lead mandatory process (phase-1 continuation): the first three steps have been registered and do not need to be redone; review and submit the division of labor table dispatch (role="expert", complex ${MIN_COMPLEX_DELEGATE_MEMBERS}-${MAX_COMPLEX_DELEGATE_MEMBERS} People, single phase/sequence chain immunity lower limit; low/not configuration forbidden to send to direct; forbidden to derive the fourth level; status check progress).`
      + (leaderPreRegisterEnabled() ? 'assignments attached startPhases+timeNotice Free expert phase-0(can be omitted).' : ''),
    )
    lines.push('- gate: Each item has qualityRequirements (1-8 items ≤400 words, DELEGATE_QUALITY_REQUIREMENTS_MISSING is missing) + atomic single sentence ≤300 words (DELEGATE_TASK_NOT_ATOMIC); strong coupling/sequential chain/shared state prohibits multiple people (DELEGATE_COUPLED_SPLIT), >5 people are recommended to be ≤5 people per batch; expert F10, person in charge F11; no execution deadline (extendMs disabled); reassignment is prohibited after escalate, first status and then instruct the original member.')
  } else {
    lines.push(
      `- department lead mandatory process: To execute your own task, you must first complete the first three steps of the five steps. After dsh_workplan_delegate(action="review"), submit the work division table and startPhases={ planning{ problemAnalysis[], approach[], approachBasis[], resources[], tools[] }, preparation{ prepared[], evidence[] } }; phase-0 Start according to the plan file. After registration, press the self-matching file to continue phase-1. Assigned to this department expert (≥1, team members are already Cancel); low/unconfigurationtask is prohibited from dispatching - the person in charge personally executes, step 1/2/3 evidence is registered by dsh_workplan_delegate(action="direct") (${START_EVIDENCE_MIN_CHARS_BRIEF}; Optional reasoningEffort="low"); Complex task (medium/high/xhigh/max) total not less than ${MIN_COMPLEX_DELEGATE_MEMBERS} The most people ${MAX_COMPLEX_DELEGATE_MEMBERS} people, less than ${MIN_COMPLEX_DELEGATE_MEMBERS} People are rigidly blocked (**single phaseplan is exempt from this lower limit like the sequential reasoning chain**, don’t tear down meaningless independent expert just to increase the number of people), and the platform will reject it if it exceeds the upper limit (the list can be streamlined or two rounds of dispatch can be split, and it will never be silent and embarrassing). expert is self-configured as the authority, and it is forbidden to derive the fourth level, action="status" to check the progress.`
      + (leaderPreRegisterEnabled() ? '【defaultopen·Pre-registration]assignments attached startPhases+timeNotice Can be run without expert phase-0 Direct execution (can be omitted,fail-open）。' : ''),
    )
    lines.push('- Division of labor and reporting gate: Each item must contain qualityRequirements (1-8 items, ≤400 words, DELEGATE_QUALITY_REQUIREMENTS_MISSING is not allowed) and one action/one main product/single sentence ≤300 words without parallel words (DELEGATE_TASK_NOT_ATOMIC); sequence chain/cross-source conflict resolution/single decision/shared variable state prohibits multiple people (DELEGATE_COUPLED_SPLIT), >5 people are recommended for each batch ≤5 People are divided into batches dispatch; expert is F10, and the person in charge is F11; no hard cutoff is executed (extendMs disabled); reassignment is prohibited after escalate, first status and then instruct the original member.')
  }
  return lines.join('\n')
}

/**
 * [2.3.9][T4b] department lead "First comprehensively sort out and then distribute" hard gate + pure logical core of the third layer of division of labor.
 *
 * Why put it here instead of runtime.ts: This judgment is the complete semantics of user request 4/5
 * (Only when the products are complete → dispatch is allowed; at least one of the world's top expert → can the division of labor be established;
 * The reasoning level of each subordinate → must be within the current model family level set, out of bounds as required 1/2
 * Automatically clamp and leave traces), not dependencyhostsession/subsession service, can be delegateTool and test
 * Consumption of the same caliber - gate cannot be bypassed by prompt, but can only be bypassed by this code, and this code is
 * The only entrance.
 */
export interface ConsolidationInput {
  /**
   * [3.0.8] Five-step work method single frame closing: the consolidation of the person in charge review is no longer carried
   * problemAnalysis/constraints/unknowns/approach/approachBasis (original two rounds of thinking
   * Product) - Step 1/2/3 evidence is changed to startPhases and passed through the start gate
   * validateStartPhaseEvidence criterion (same caliber as main agent/expert), durable after registration
   * Persistence, shared by review/dispatch/direct. Consolidation only leaves the division of labor table and the overall level configuration.
   */
  assignments?: unknown
  /**
   * [2.5.0] User Requirement 2: The overall inference level configured by the person in charge of department for "the entire task".
   * It will take effect throughout the entire process after configuration - this task will read it first every time dispatch/retry/continues to run (status line
   * effortOverride), the subordinate also inherits it even if it does not have a separate configuration gear. Missing = no coverage.
   */
  taskReasoningEffort?: unknown
  /**
   * [2.5.5][T3][3.1.0 extension] Pre-clamp declaration memory written by the platform (the original declaration at the time of review, by
   * runtime persistence, dispatch readback). There are two places on the consumer side and they have the same origin: low forbidden gate (to prevent non-qwen
   * System medium is clamped (low manslaughter) and complexTask complex judgment ([3.1.0] root cause: dispatch
   * If you read only the taskReasoningEffort after clamping, the list of 8-25 people who have been released will be reduced to cap=6
   * Silent truncation - the old implementation comment claims that "the mandatory semantics are not broken", but the actual truncation occurs when the division of labor table is reread, which is a contradiction).
   * review new input must not be carried (runtime call point stripping + host schema additionalProperties: false
   * Rejected), otherwise {taskReasoningEffort:'low', taskReasoningEffortDeclared:'max'} can bypass the ban gate.
   */
  taskReasoningEffortDeclared?: unknown
}

export interface DelegationAssignment {
  member: string
  /**
   * [3.0.0][User request 9] The department team member role has been changed to Cancel: task is only assigned to the world's top expert in this department related field.
   * `role: "member"` in historical data is normalized to expert (playback compatible) when reading, and is no longer accepted by the new dispatch.
   */
  role: 'expert'
  /** The person in charge must explain clear results quality requirements when sending task (User Requirement 6). */
  qualityRequirements: string[]
  task: string
  effort: string
  requested?: string
  correctionReason?: string
  /**
   * [3.2.4][O1] The member in charge pre-registered the five-step step 1/2/3 to start evidence (only if the environment variable
   * When DSH_WORKPLAN_LEADER_PRE_REGISTER is non-0, it is consumed by dispatch side, 3.2.6 starts from default side; disinfected on dispatch side
   * sanitizeStartPhaseEvidence, if illegal, still go to phase-0).
   */
  startPhases?: unknown
  /** [3.2.4][O1] The pre-construction estimate pre-registered by the person in charge {declaredMinutes, reason?} (same as above, dispatch side verification). */
  timeNotice?: unknown
}

export interface DelegationPlan {
  ok: boolean
  code?: string
  error?: string
  members: DelegationAssignment[]
  clamped: Array<{ member: string; requested: string; corrected: string; reason: string }>
  /** [2.5.0] The overall task level configured by the person in charge (clamped by model family); null=not configuration. */
  taskEffort: string | null
  /** [2.5.0] The overall task level of out-of-bounds clamping traces; null=not configuration or not out of bounds. */
  taskEffortClamped: { requested: string; corrected: string; reason: string } | null
  /**
   * [2.5.5][T3] original statement before clamping (for platform persistence as consolidation.taskReasoningEffortDeclared,
   * When dispatch is read back, it will be consumed by the dispatch gate); null = not configuration. Optional field: Do not change the shape of each explicit error return.
   */
  taskEffortDeclared?: string | null
  /**
   * [3.2.9] The execution channel determination for this division of labor (same as prompt and coupling gate function).
   * Only successful returns of ok:true are carried; the old error return shape remains unchanged.
   */
  contextStrategy?: DelegationStrategy
  consolidation?: {
    assignments: number
    taskReasoningEffort?: string | null
  }
}

const MAX_DELEGATE_MEMBERS = 6
/*
 * [3.1.0] The lower limit of the complex number of people is 8 / the upper limit is 25 (original 12) has been closed to caps.ts (single true source, including environment
 * Variable coverage DSH_WORKPLAN_MAX_COMPLEX_DELEGATE_MEMBERS). D1/D2 semantics unchanged: complex task
 * (Declaration file medium/high/xhigh/max) Less than 8 people are hard blocked; low/unconfiguration remains banned
 * (MAX_DELEGATE_MEMBERS=6 is only reserved for historical/illegal file paths, and the normal low level tier has been blocked at the forbidden gate).
 */
// const MIN_COMPLEX_DELEGATE_MEMBERS / MAX_COMPLEX_DELEGATE_MEMBERS → ./caps.ts
/** [2.5.4][T4] D1: Except low, All is considered complicated - medium/high/xhigh/max all trigger ≥8 people gate, xhigh is not exempt. */
const COMPLEX_DECLARED_EFFORTS: readonly string[] = Object.freeze(['medium', 'high', 'xhigh', 'max'])

// [3.0.8] The sorting products (problemAnalysis/approach/approachBasis, etc.) have been followed by two rounds of thinking
// deepThink gate is abolished, the division of labor table gate no longer reads the list fields, and readTrimmedStrings is also retired.

/**
 * Combing product verification + division of labor table verification + level control, three in one (one call gives All rejection reason).
 * The combing product submitted by @param input.consolidation department lead (review phase write line,
 *        dispatch phase is read back from the line; both go here, gate and dispatch have the same criteria)
 * @param input.model Current session model id (unknown ⇒ allowed=null ⇒ No static narrowing is applied,
 *        But it must still fall within the five-level storage set - enumeration verification will never relax)
 */
export function planDelegations(input: {
  consolidation?: ConsolidationInput | null
  model?: string | null
  /**
   * [2.5.0][R2×R4] The overall level (effortOverride) of the status row that has been persisted falls back to the source:
   * When the consolidation product does not have taskReasoningEffort (try to reset and clear consolidation and then try again
   * review, or old carding product playback) accept it - the overall level is task level configuration, retry/continue running
   * Don't lose anything throughout the process; only when both are missing will you fall back to low.
   */
  taskEffortFallback?: unknown
  /**
   * [2.5.5][T3] D1 Bottom line: task line record level (plan definition subtask.reasoningEffort,
   * After being read by runtime findSubtaskById and passed in after five stages of disinfection). Only participates in the low ban decision chain,
   * Does not participate in the complexTask/memberCap/≥8 criterion (S4: zero change in non-low behavior).
   * Missing/illegal values are normalized to undefined by the caller (as undefined).
   */
  taskRowEffort?: unknown
  /**
   * objective+method of [3.2.3] parent-child task: used for "The sequential reasoning chain must not be split into multiple independent
   * expertcontext" hard gate. Only the person in charge session is passed in when calling; if it is missing, the gate is skipped (the old caller is zero regression).
   */
  parentTaskText?: string
  /**
   * [3.2.4][O8] single phaseplan exempts marker (plan stages.length === 1): "can be split in parallel"
   * The lower limit of ≥8 people is designed for multiple phase in parallel. For a single phasetask, it will only create an unsolvable deadlock and is exempted.
   * Defaults to false (old caller zero regression).
   */
  singleStagePlan?: boolean
  /** Optional: Override the lower limit of the number of people in default complex task (default reading is caps.MIN_COMPLEX_DELEGATE_MEMBERS). */
  minHeadcount?: number
  /** [3.4.2] Optional: The upper limit of the number of valid orders during the running period (derived from costProfile). */
  maxHeadcount?: number
}): DelegationPlan {
  const empty = { ok: false as const, code: 'DELEGATE_CONSOLIDATION_MISSING', members: [], clamped: [], taskEffort: null, taskEffortClamped: null }
  const consolidation = input?.consolidation
  if (!consolidation || typeof consolidation !== 'object') {
    return { ...empty, error: 'The assignment form has not been submitted yet: Use dsh_workplan_delegate(action="review") to submit the assignment form (assignments + taskReasoningEffort) first, then dispatch will be released (hard gate of user requirement 4).' }
  }
  /*
   * [3.0.8] Deep combing quality gate (problemAnalysis≥40 words) has been followed by two rounds of thinking deepThink gate
   * Abolish together: Step 1/2/3 evidence (problemAnalysis/approach/approachBasis/resources/
   * tools/preparation) is changed to be carried by startPhases (validateStartPhaseEvidence,
   * Verify together with consolidation during review), and the same criterion will no longer be repeated in two places. Only verification is done here
   * The division of labor table and overall grade, and the order of rejection reasons remain unchanged.
   */
  /*
   * [2.5.4][T4][3.1.0 root cause] Complex judgments must use a "declaration file" (before clamping), and the consumption platform is given priority
   * Persistent pre-clamping declaration memory taskReasoningEffortDeclared:
   * declared = taskReasoningEffortDeclared ?? taskReasoningEffort ?? taskEffortFallback。
   *
   * Reason (D1 + 3.1.0 actual measurement defect): correctEffortForModel will be medium in non-qwen systems
   * Clamp to low; after review passes, host writes the clamped value back to consolidation.taskReasoningEffort,
   * If you only look at this field when dispatch reads back, complexTask will be misjudged as false → memberCap changes from
   * 25 fell back to 6 → the list of 8-25 people released by review was silently truncated (tests C1 use case test reproduction:
   * Only 6 people remain on the 8-person roster dispatch). The old comment claimed that "the division of labor list is already a list of ≥8 people approved by review.
   * "Forced semantics are not broken" - but the truncation occurs exactly when dispatch rereads the division of labor table, and the annotation and behavior are contradictory.
   * From 3.1.0 onwards, the two entries are completely consistent according to the declaration memory.
   *
   * The TASK_EFFORT_INVALID verification and other gate positions remain unchanged, and the existing rejection sequence is completely maintained.
   */
  const declaredEffort = consolidation.taskReasoningEffortDeclared ?? consolidation.taskReasoningEffort ?? input.taskEffortFallback
  const complexTask = typeof declaredEffort === 'string' && COMPLEX_DECLARED_EFFORTS.includes(declaredEffort)
  /*
   * [2.5.5][T3] User ruling D1/D2/D3: low (including configuration is regarded as low) task is prohibited from sending to the third level.
   * Decision chain = declaration memory before clamping → declaration file → effortOverride → task line record level → both are regarded as low.
   * Consumption conditions: Only legal fifth-level values or missing values trigger this gate; illegal strings penetrate below
   * DELEGATE_TASK_EFFORT_INVALID Report error track (the ruling package is clearly stated, and the order of rejection reasons remains unchanged).
   * Decoupled from complexTask: This gate only determines "whether to ban the party", and the number of people/upper limit criterion remains unchanged (S4).
   * Determination before clamping (D1): banDeclared consumes the original declaration without correctEffortForModel.
   */
  const banDeclared = consolidation.taskReasoningEffortDeclared ?? declaredEffort ?? input.taskRowEffort
  const banConsumable = banDeclared === undefined || banDeclared === null
    || (typeof banDeclared === 'string' && REASONING_EFFORTS.includes(banDeclared))
  const banComplex = typeof banDeclared === 'string' && COMPLEX_DECLARED_EFFORTS.includes(banDeclared)
  if (banConsumable && !banComplex) {
    return {
      ...empty,
      code: 'DELEGATE_LOW_TASK_FORBIDDEN',
      error: 'This task is low level (or not configuration, it is regarded as low): according to the user\'s decision D1-D5, third-level dispatching is prohibited, review/dispatch will be hard to reject, and there will be no exception channel. Please department lead personally perform: complete the five steps 1/2/3 (task sorting + resources/tool/program research + preparation) and then register with dsh_workplan_delegate(action="direct") startPhases={ planning{ problemAnalysis[], approach[], approachBasis[], resources[], tools[] }, preparation{ prepared[], evidence[] } } (' + START_EVIDENCE_MIN_CHARS_BRIEF + '; Optional reasoningEffort="low"; division of labor table is not accepted), the platform will continue in the low file (host will execute session separately and carry the registered product) and will be executed by you personally. Completed history dispatch does not go back. [3.2.0] Closing rules: phases.planning / phases.preparation can be omitted when there is registration evidence - the platform will automatically merge into the unified account (the registration will never be lost), do not copy it again; you must bring these two groups when there is no registration.',
    }
  }
  const configuredCap = Number.isInteger((input as any).maxHeadcount) && Number((input as any).maxHeadcount) >= 1
    ? Number((input as any).maxHeadcount)
    : null
  const memberCap = complexTask
    ? (configuredCap !== null ? Math.min(MAX_COMPLEX_DELEGATE_MEMBERS, configuredCap) : MAX_COMPLEX_DELEGATE_MEMBERS)
    : (configuredCap !== null ? Math.min(MAX_DELEGATE_MEMBERS, configuredCap) : MAX_DELEGATE_MEMBERS)
  /*
   * [3.1.0] no longer truncates silently: the complete division of labor table enters the verification chain, and the upper limit is exceeded DELEGATE_HEADCOUNT_MAX
   * The gate clearly refuses (the streamlined/decomposed two-wheel guideline can be followed). The old implementation is here slice(0, memberCap),
   * After handing in 26 people, only the first 25 people will be sent, and 1 person will be lost without a trace - the user ruled to abolish this behavior.
   */
  const assignments = Array.isArray(consolidation.assignments) ? consolidation.assignments : []
  if (assignments.length === 0) {
    return { ...empty, code: 'DELEGATE_CONSOLIDATION_INCOMPLETE', error: 'The sorting product is incomplete: the division of labor table has at least one assignment (all four items of member/role/task/reasoningEffort are complete).' }
  }
  const allowed = allowedEffortsForModel(input.model ?? null)
  /*
   * [2.5.0] User Requirement 2: Responsible for the overall inference level configured for the entire task.
   * Illegal values (not in the five-level storage complete set) will go to the A3 error track and be explicitly rejected; out of the current model family
   * The A3 correction track is automatically clamped and traced when the legal set is taken - the same criteria as the lower level, and will never be interrupted.
   */
  /*
   * [2.5.0][R2×R4] The fallback status line has been persisted when the combing product does not have an overall level. effortOverride
   * (taskEffortFallback): Attempting a reset clears consolidation but retains effortOverride,
   * The overall grade must not be lost when re-reviewing/replaying the old card (the whole process is carried out).
   */
  const rawTaskEffort = consolidation.taskReasoningEffort !== undefined && consolidation.taskReasoningEffort !== null
    ? consolidation.taskReasoningEffort
    : input.taskEffortFallback
  if (rawTaskEffort !== undefined && rawTaskEffort !== null
    && !(typeof rawTaskEffort === 'string' && REASONING_EFFORTS.includes(rawTaskEffort))) {
    return {
      ...empty,
      code: 'DELEGATE_TASK_EFFORT_INVALID',
      error: `taskReasoningEffort "${String(rawTaskEffort)}" Illegal: Must be one of low / medium / high / xhigh / max (responsible for the overall inference level configured for the entire task; missing = no coverage).`,
    }
  }
  let taskEffort: string | null = typeof rawTaskEffort === 'string' ? rawTaskEffort : null
  let taskEffortClamped: DelegationPlan['taskEffortClamped'] = null
  if (taskEffort !== null && allowed !== null && !allowed.includes(taskEffort)) {
    const correction = correctEffortForModel(taskEffort, input.model ?? null)
    taskEffortClamped = { requested: taskEffort, corrected: correction.effort, reason: correction.reason ?? '' }
    taskEffort = correction.effort
  }
  const members: DelegationAssignment[] = []
  const clamped: DelegationPlan['clamped'] = []
  let experts = 0
  for (let index = 0; index < assignments.length; index += 1) {
    const item: any = assignments[index] ?? {}
    const member = truncate(String(item.member ?? '').trim(), 80)
    /*
     * [3.0.0][User Requirement 9] Only retain the expert role: role must be written as expert (in historical data
     * member is normalized to expert, ensuring that old playback can continue (dispatch); if role is missing, still press
     * ASSIGNMENT_INVALID rejects, the semantics of the rejection remain unchanged.
     */
    const roleInput = String(item.role ?? '').trim().toLowerCase()
    const role = roleInput === 'expert' ? 'expert' : roleInput === 'member' ? 'expert' : ''
    const qualityRequirements = normalizeQualityRequirements(item.qualityRequirements)
    const task = truncate(String(item.task ?? '').trim(), 1500)
    if (!member || !role || !task) {
      return {
        ok: false,
        code: 'DELEGATE_ASSIGNMENT_INVALID',
        members: [],
        clamped: [],
        taskEffort: null,
        taskEffortClamped: null,
        error: `Division of work table No. ${index + 1} The entry is incomplete: member (expert name/code), role (can only be expert), and task (task assigned) must all be non-empty. The team member role of department has been assigned to Cancel, and task is only assigned to the world's top expert in the relevant field.`,
      }
    }
    /*
     * [2.5.0] User Requirement 2/3: When the subordinate does not have a separate configuration position, the person in charge of the inheritance will be the entire task
     * The overall level of configuration (taskEffort); when the person in charge does not configure it, it will fall back to low - simple task
     * Use low-end, no longer unconditionally choose the highest-end of the family (the old default will make simple task burn the highest-end).
     * The explicitly configured tier still takes precedence, and the out-of-bounds clamping rules remain unchanged.
     */
    const requested = REASONING_EFFORTS.includes(item.reasoningEffort)
      ? String(item.reasoningEffort)
      : (taskEffort ?? 'low')
    const outOfSet = allowed !== null && !allowed.includes(requested)
    const correction = outOfSet ? correctEffortForModel(requested, input.model ?? null) : null
    const effort = correction ? correction.effort : requested
    if (correction) {
      clamped.push({ member, requested, corrected: correction.effort, reason: correction.reason ?? '' })
    }
    experts += 1
    members.push({
      member,
      role,
      qualityRequirements,
      task,
      effort,
      ...(outOfSet ? { requested, correctionReason: correction?.reason } : {}),
      // The person in charge of [3.2.4][O1] pre-registers payload for transparent transmission as it is (dispatch side disinfection and consumption; if not carried, it defaults).
      ...(item.startPhases !== undefined ? { startPhases: item.startPhases } : {}),
      ...(item.timeNotice !== undefined ? { timeNotice: item.timeNotice } : {}),
    })
  }
  /*
   * [3.0.0][User request 9] After the team member roles are cancelled, there is only one role matching gate: at least 1 expert.
   * The rejection code is then renamed (DELEGATE_ROLE_MIX_REQUIRED → DELEGATE_EXPERTS_REQUIRED),
   * Because there is no "matching" at all.
   */
  if (experts === 0) {
    return {
      ok: false,
      code: 'DELEGATE_EXPERTS_REQUIRED',
      members: [],
      clamped: [],
      taskEffort: null,
      taskEffortClamped: null,
      error: 'The division of labor table must contain at least 1 "the world\'s top leader in this related field": the team member role of department has been assigned to Cancel (user requirement 9), and task is only assigned to expert.',
    }
  }
  /*
   * [3.0.8] Two rounds of thinking product gate (approach≥40 words / approachBasis≥20 words) has been abolished: Chapter 1/2
   * Step evidence reviewed startPhases start gate verification (the same criteria as main agent/expert), no longer in
   * The division of labor table gate is repeated. Directly below is the complex task minimum number of people gate, and the order of rejections remains unchanged.
   */
  /*
   * [3.2.3] sequential reasoning chain hard gate: parent task requires reasoning in a fixed sequence (first...then/step by step/based on the previous step
   * Conclusion), it is forbidden to divide interdependent intermediate steps into multiple independent contexts. Each expert
   * I only get my own task brief and upstream abstracts. I cannot read the complete reasoning of the previous step. Forcing parallelism will interrupt
   * continuity and amplify coordination costs. Legal way out: only send 1 expert to complete it from beginning to end in one go (exemption
   * Complex task ≥8 people lower limit - this lower limit is a design that can be split in parallel, chained task cannot be split in parallel),
   * Or - only if the task is low/unconfiguration - the person in charge executes it personally (direct).
   * The location is before the upper and lower limit gates for people: otherwise the complex chain task will fall into "≥8 people will be rejected by the chain gate,
   * 1 person was "MIN gate rejected" unsolvable deadlock, repeated retry pure burning token.
   */
  let sequentialChain = false
  let chainMarkers: string[] = []
  if (typeof input.parentTaskText === 'string' && input.parentTaskText.trim()) {
    const chain = detectSequentialChainTask(input.parentTaskText)
    sequentialChain = chain.sequential
    chainMarkers = chain.markers
    if (chain.sequential && members.length > 1) {
      return {
        ...empty,
        code: 'DELEGATE_SEQUENTIAL_CHAIN_SPLIT',
        error: `This subtask is a chain of reasoning that must be unfolded in order (hits:${chain.markers.join('、')}), shall not be dismantled ${members.length} Independent expert: Each expert has only its own context, and cannot see the complete reasoning of the previous step. Forced splitting will interrupt the continuity of reasoning. Three ways to do it: 1) Only send one person to complete it from beginning to end (the platform exempts complex tasks ≥${MIN_COMPLEX_DELEGATE_MEMBERS} 2) The person in charge executes it personally - action="direct" + reasoningEffort Self-assessment complex file (qwen: medium/xhigh; non-qwen: high/max, not low) + startPhases to start evidence; 3) Only when the task is low/unconfiguration, press low direct execution (direct, default low). Only the reference of the placed product is transferred across subtask.`,
      }
    }
  }
  /*
   * [3.1.0] The upper limit of the number of people in the division of labor table is hard gate (User ruling: Rejection if exceeding the limit, leaving no "shameful trace"):
   * If the complete list (after being verified as legal one by one above) exceeds the upper limit of this task, the entire order will be rejected and two items will be given.
   * The way out that can be done (downsizing / splitting two wheels). The location is in front of the MIN gate: 26 people received the "exceeding upper limit" first
   * Instead of misleading rejection reasons like "less than 8 people"; 7 people will naturally fall into the lower MIN gate.
   */
  if (members.length > memberCap) {
    return {
      ok: false,
      code: 'DELEGATE_HEADCOUNT_MAX',
      members: [],
      clamped: [],
      taskEffort: null,
      taskEffortClamped: null,
      error: `Current division of labor table ${members.length} person, more than${complexTask ? 'Complextask' : 'Bentask'}upper limit ${memberCap} People (since platform 3.1.0 no longer silently truncates, leaving no "shameful traces"). There are two possible ways out: 1) Streamline the list - cut off or merge the merging/weakest items into one, and review them again; 2) Split into two rounds - send the most critical ones first in the first round ≤${memberCap} After collecting all, use dsh_workplan_delegate(action="review"/"dispatch") to distribute the remaining parts.`,
    }
  }
  /*
   * [3.2.9] Hard gate for cross-source conflict resolution/single decision/shared mutable state.
   *
   * The sequential chain gate only covers the coupling of "first...then"; the user's first article clearly stated "the need for cross-source contradictions"
   * "Judgment" Such decisions that are highly coupled should not be forcibly split into sub-proxy. The same one as prompt is used here.
   * decideDelegationStrategy Determine: Coupling score ≥3 and multiple people are planned to be sent ⇒ Reject, give two
   * You can follow the path (1 person expert can complete it at one time / person in charge direct). Only takes effect for explicit signals,
   * Ordinary multiple expert parallel task are not blocked; the existing exemptions of single phaseplan and sequence chain remain unchanged.
   */
  const delegationStrategy: DelegationStrategy = decideDelegationStrategy({
    taskText: input.parentTaskText,
    memberCount: members.length,
    taskEffort: taskEffort ?? input.taskEffortFallback,
    singleStagePlan: input.singleStagePlan,
  })
  // The same caliber: Strong coupling (couplingScore >= 3) bans multiple people and exempts the minimum number of people (to prevent strong coupling single expert from fighting with the explicit lower limit); default MIN_COMPLEX_DELEGATE_MEMBERS=1 has naturally released 1 person.
  const strongCoupled = delegationStrategy.lane !== 'split' && delegationStrategy.couplingScore >= 3
  const singleLaneExempt = strongCoupled
  if (strongCoupled && members.length > 1) {
    const signals = delegationStrategy.signals
      .filter((item) => item.weight > 0)
      .map((item) => item.label)
      .join('、') || 'strong coupling'
    return {
      ...empty,
      code: 'DELEGATE_COUPLED_SPLIT',
      error: `This subtask is judged to be highly coupled in decision-making (${signals}; coupling score ${delegationStrategy.couplingScore}/10), so it must not be split among ${members.length} independent experts who cannot see each other's complete reasoning. There are two possible ways out: 1) Send only one expert to complete it from beginning to end (the platform waives the ≥${MIN_COMPLEX_DELEGATE_MEMBERS}-member requirement for complex tasks); 2) The person in charge executes it personally — action="direct", self-assess the effort for a complex item (qwen: medium/xhigh; non-qwen: high/max, not low), and use startPhases to provide start evidence. Across subtasks, pass only a reference to the placed product.`,
    }
  }
  const effectiveMinHeadcount = Number.isInteger((input as any).minHeadcount) && Number((input as any).minHeadcount) >= 1
    ? Number((input as any).minHeadcount)
    : MIN_COMPLEX_DELEGATE_MEMBERS
  if (complexTask && !sequentialChain && !input.singleStagePlan && !singleLaneExempt && members.length < effectiveMinHeadcount) {
    return {
      ok: false,
      code: 'DELEGATE_HEADCOUNT_MIN',
      members: [],
      clamped: [],
      taskEffort: null,
      taskEffortClamped: null,
      error: `Complex task (declaration file ${String(declaredEffort)}, D1/D2) must total ≥${effectiveMinHeadcount} People (all expert), currently ${members.length} People; please separate the division of labor and expand it before reviewing/dispatch again (environment variable DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS is adjustable, default 1).`,
    }
  }
  // Sequential reasoning chain/strongly coupled single expertmode: when splitting is explicitly prohibited, one expert is allowed to take over the complete chain.
  // No longer use single sentence/conjunction rules to return the only expert (eliminating the antinomy of "multiple people are prohibited + single task is not allowed to contain conjunctions");
  // But it is still strictly required that the quality requirement is not empty (DELEGATE_QUALITY_REQUIREMENTS_MISSING).
  const singleLaneChainRelax = members.length === 1 && (sequentialChain || strongCoupled)
  for (let index = 0; index < members.length; index += 1) {
    const item = members[index]
    if (singleLaneChainRelax) {
      if (!Array.isArray(item.qualityRequirements) || item.qualityRequirements.length === 0) {
        return {
          ok: false,
          code: 'DELEGATE_QUALITY_REQUIREMENTS_MISSING',
          members: [],
          clamped: [],
          taskEffort: null,
          taskEffortClamped: null,
          error: `Division of work table No. ${index + 1} strip(${item.member}) is missing qualityRequirements (result quality requirements, items 1-8).`,
        }
      }
      continue
    }
    const atomic = checkAtomicAssignment(item.task, item.qualityRequirements)
    if (!atomic.ok) {
      return {
        ok: false,
        code: atomic.code ?? 'DELEGATE_TASK_NOT_ATOMIC',
        members: [],
        clamped: [],
        taskEffort: null,
        taskEffortClamped: null,
        error: `Division of work table No. ${index + 1} strip(${item.member}) Unqualified:${atomic.error}${atomic.hint ? ` Dismantling requirements:${atomic.hint}` : ''}`,
      }
    }
  }
  /*
   * [3.2.3] The sequential reasoning chain hard gate has been executed before the headcount gate (see sequentialChain above),
   * There is no need to repeat the judgment here to avoid the same rejection factor from drifting in two places.
   */
  return {
    ok: true,
    members,
    clamped,
    taskEffort,
    taskEffortClamped,
    // [2.5.5][T3] The original declaration before clamping is returned with ok for the platform to persist as taskReasoningEffortDeclared.
    taskEffortDeclared: typeof rawTaskEffort === 'string' ? rawTaskEffort : null,
    // [3.2.9] Execution channel determination of successful division of labor (for delegate review display and subsequent audit).
    contextStrategy: delegationStrategy,
    consolidation: {
      assignments: members.length,
      taskReasoningEffort: taskEffort,
    },
  }
}

/**
 * Single criterion on the execution side of [2.5.0] user requirement 2: subtask is activated every time (first launch/retry/continuation)
 * The only entrance to read the reasoning level. Overall level of responsible person configuration (status line effortOverride)
 * Prioritizes subtask.reasoningEffort which is hard-coded by the planner; falls back when both are missing/illegal
 * DEFAULT_REASONING_EFFORT. Pure function, dispatch chain and test are consumed in the same caliber - "full application"
 * It is impossible to quietly fall back in a certain circle.
 */
export function resolveTaskEffort(input: { override?: unknown; planned?: unknown }): string {
  if (typeof input.override === 'string' && REASONING_EFFORTS.includes(input.override)) return input.override
  if (typeof input.planned === 'string' && REASONING_EFFORTS.includes(input.planned)) return input.planned
  return DEFAULT_REASONING_EFFORT
}

/** User initial file reader: only accepts five legal values, and the rest are null (the caller falls back according to the original criterion chain). */
export function readUserSelectedEffort(value: unknown): string | null {
  return typeof value === 'string' && REASONING_EFFORTS.includes(value) ? value : null
}

/**
 * [2.3.9][T4b] The third level task brief: department lead → the world’s top expert sub-session.
 *
 * Shares the same injection fact source with the secondary task brief (buildChildPrompt) buildLlmRulesBrief
 * (tier='delegate'), requires 1/2 full text and "full application of level, leaving traces of cross-border clamping"
 * It is impossible for the caliber to drift in two places; the leaf layer ban (no fourth layer can be derived) is written directly into task brief,
 * The server-side delegateTool has another hard objection - the prompt persuasion model, and the code keeps the boundaries.
 */
export function buildDelegateePrompt(input: {
  departmentLabel?: string
  leaderSubtaskId?: string
  leaderSubtaskTitle?: string
  member: DelegationAssignment
  rulesBrief: string
  cwd?: string
  leadSessionId?: string
  /**
   * [3.2.9] role context package (RCR/ Latent Brief / ASTC): user original request anchor point, acceptance criteria,
   * For constraints, dependency products, historical lessons, cross-department replies, etc., press expert/planning|execution routing.
   * Default empty string = old caller/old test remains unchanged verbatim.
   */
  contextPacket?: string
  extraContext?: string
  /**
   * [3.1.9][Save money] true = phase-1 continues task brief: the first three steps have been registered in phase-0,
   * Only render the fourth/fifth step with gate(fiveStepContinuationPromptLines).
   * Defaults to false, leaving the old caller/old test unchanged verbatim.
   */
  continuation?: boolean
}): string {
  const roleLabel = 'The world\'s top expert in this field'
  const qualityBlock = renderQualityRequirementsBlock(input.member.qualityRequirements ?? [], 'department lead')
  /*
   * [3.2.4][Save money 3.0] Static-first rearrangement: let multiple expert of the same department share the same segment
   * prefix, thus hitting the vendor's promptcache.
   *
   * defect site (2026-11-23 T4/T5 actual measurement): The first line of each expert’s task brief** contains the member name**,
   * The second and third lines write their respective task texts - the prompt of 8 experts branch from the first word, cache
   * The prefix length is 0, which means that everyone must submit the same five-step plan, execution requirements, and reporting specifications at full price every time.
   * Buy it again. The actual measurement of 95% of session token is spent on "the same paragraph is read repeatedly", cache hits
   * It is the only way to save money without sacrificing quality.
   *
   * The current sequence: static header (department name) → five-step protocol → execution requirements → reporting specifications → dynamic tail
   * (Member name/responsible person/your/working directory/quality requirements/retry briefing/rule summary).
   * Not a word of the content has been deleted, just the position has been changed; the `five-step working method` is still before `execution requirements:` (gatekeepertest
   * three-phase.test.ts:135 pinned).
   */
  /*
   * [3.4.0][Save money·Extreme KV prefix sharing]
   * 1) Remove the variables that differ from department in the first line to ensure 100% byte consistent static prefix shared between department and the same departmentexpert;
   * 2) The rulesBrief containing dynamic effort/memberName is moved into the dynamic tail of [Your Division of Labor] to avoid differences tier
   *    expert forks early in the static segment;
   * 3) Cancel requires backup of JSON on the model handwriting disk (the platform settlement layer automatically places the disk, saving the entire result block 2× output token);
   * 4) Zero exception task allows retrospective to write {"noIssues":true}, no longer forcing the model to make up fake reviews.
   */
  const rulesLines = typeof input.rulesBrief === 'string' && input.rulesBrief.trim()
    ? input.rulesBrief.split('\n')
    : []
  const staticRulesLines = rulesLines.filter((line) => !line.startsWith('- Thistasklevel `') && !line.startsWith('- The third level of the world\'s top expert ('))
  const dynamicRulesLines = rulesLines.filter((line) => line.startsWith('- Thistasklevel `') || line.startsWith('- The third level of the world\'s top expert ('))
  return defuseSessionReferenceText([
    `You are dsh-workplan third level${roleLabel}, only responsible for the task at the end [your division of labor].`,
    ...(input.continuation ? fiveStepContinuationPromptLines() : fiveStepPromptLines()),
    '',
    'Implementation requirements (user mandatory requirements 5 original text):',
    input.continuation
      ? '- Execute your own task: the first three steps are already in phase-0 by self_effort Register, do not redo, proceed directly from step 4; only check/Fill vacancies (including approachBasis), avoid detours throughout the process.'
      : '- Execute your own task: The first three steps have been registered in phase-0 through self_effort and submitted to startPhases. Do not redo them and execute directly from the fourth step; only check/fill in the vacancies (first comprehensively, comprehensively, deeply sort out, research, and think about your own task, and then based on all the results completed in the first step, study what resources are needed, which tool, specific implementation plans and methods, processes, steps and approachBasis), avoid detours throughout the process.',
    '- The inference level is authoritative with self_effort\'s self-configuration (the division of labor table file is only recommended), and the entire process is executed according to the registration file; before starting work, you must first estimate your task time (integer minutes) and report it via self_effort\'s timeNotice={declaredMinutes: positive integer minutes, reason?} (ESTIMATE_MISSING/ESTIMATE_INVALID Hard rejection); this report is only coordination information, without total duration, single duration, idleness or hard deadline. The estimated or actual time consumption will not trigger extension, timeout takeover, or affect done acceptance.',
    '- Ensure quality, efficient execution, and no waste token. You are a third-level leaf executor and are not allowed to derive the fourth level; unable to complete the first line of writing BLOCKED: Reason. Shared mutable state rules: only write outputs declaration products, prohibit concurrent writing of shared files.',
    '- Provincial token Hard discipline: The script must read upstream JSON/CSV/MD directly from the disk. It is strictly forbidden to hard-code large tables into hundreds of lines of script source code; use script assertions to verify long reports after generating them, and it is forbidden to read the full text of the long files you just generated; it is strictly forbidden to run ls -R reports or scan old historical directories outside the statement inputs.',
    '- Reporting channel for obstacles (four-step closed loop): If you encounter obstacles, you should first report the specific problem to department lead (call dsh_workplan_escalate({ question, options, needs })) and stop writing and wait; the person in charge will comprehensively sort out your problem and the execution status of the departmenttask, and then the person in charge will use dsh_workplan_instruct Tell you the plan (the person in charge is prohibited from reassigning you to another agent while you are waiting for instructions).',
    '- After completion, report to the person in charge with ≤200 words and ≤3 sentences in Chinese and directly output the structured result block at the end (the platform will automatically place a settlement backup, no need to call the write file tool and save the duplicate JSON); zero exception task retrospective can be abbreviated {"noIssues":true}; step budget (only accounting, not time limit); super hard upper limit triggers the anti-runaway fuse and collects products to avoid invalid trial and error (if the verify parameter is rejected, the text will be handed over to the result block).',
    `- Result Block Contract:${EVIDENCE_MARKER_BEGIN} … ${EVIDENCE_MARKER_END} Internally legal JSON: {"status":"done","phases":{"execution":{"steps":[...],"deviations":[]},"verification":{"checks":[...],"retrospective":{"noIssues":true}}},"acceptance":[...],"report":{...}} (with phase-0 Registration can save planning/preparation).`,
    '',
    renderExpertReportSpec(),
    ...(staticRulesLines.length > 0 ? ['', staticRulesLines.join('\n')] : []),
    '',
    '[Your division of labor] (the only part of this book that differs from expert to expert):',
    `- Belongs to department:${input.departmentLabel ?? 'department'}`,
    `- Members:${input.member.member}`,
    `- Person in charge task:${input.leaderSubtaskId ?? ''} ${input.leaderSubtaskTitle ?? ''}`,
    `- your task:${input.member.task}`,
    `- working directory:${input.cwd || '(unknown)'}`,
    `- Product root directory (unique, mandatory):${input.cwd ? `${input.cwd}/reports/` : '(working directory)/reports/'}(For all products, write reports/<task code>/<file name>, do not write the subtitle repository).`,
    ...(dynamicRulesLines.length > 0 ? ['', dynamicRulesLines.join('\n')] : []),
    ...(input.contextPacket ? ['', input.contextPacket] : []),
    ...(qualityBlock ? ['', qualityBlock] : []),
    ...(input.extraContext ? ['', input.extraContext] : []),
    `[Anti-deviation Anchor] Closely connect the anchor point above the user's original request and the only goal of this item "${String(input.member.task ?? '').replace(/\s+/g, ' ').trim().slice(0, 260)}”, it is strictly prohibited to expand the topic, miss the topic, omit items or violate prohibitive constraints; self-check F1-F10 before submission.`,
  ].filter(Boolean).join('\n'))
}

/**
 * [2.5.0][self-configuration] phase-0 task brief (leaf): only responsibility = evaluate complexity + commit self_effort.
 * [3.4.0] [Save money] Static priority rearrangement: fixed protocol front (0 byte dynamic fork), the belonging department is moved to [your division of labor].
 */
export function buildPhaseZeroDelegateePrompt(input: { departmentLabel?: string; member: DelegationAssignment; cwd?: string; contextPacket?: string; extraContext?: string }) {
  const roleLabel = 'The world\'s top expert in this field'
  const qualityBlock = renderQualityRequirementsBlock(input.member.qualityRequirements ?? [], 'department lead')
  return [
    `You are dsh-workplan third level${roleLabel}, phase-0 (configure first and then start work, start according to the division of labor table; see the end of department and members).`,
    'Only responsibility: Evaluate complexity and complete the first three of five steps, adjust dsh_workplan_delegate(action="self_effort") One commit: member + reasoning level reasoningEffort (light=low; qwen medium=medium/very complex=xhigh; non-qwen medium=high/very complex=max) + basis (complexityReason enum facts/dependencies/verification-difficulty or complexityRationale Choose one of the two) + startPhases + timeNotice={ declaredMinutes: positive integer minutes, reason? } (integer minutes; missing/illegal hard rejection ESTIMATE_MISSING/ESTIMATE_INVALID: You must estimate the time yourself and report it to the corresponding person in charge before you can retry or continue execution).',
    `startPhases lower limit (problemAnalysis/approach≥40 words, basis/resources/preparation≥20 words):${START_EVIDENCE_MIN_CHARS_BRIEF}(Including avoiding detours: check the lessons first and verify before taking action).`,
    'Do not execute task, and do not derive any fourth-level subproxy; missing/unqualified startPhases hard rejection (START_EVIDENCE_MISSING / START_EVIDENCE_INCOMPLETE). After submission, this round ends, and the platform continues phase-1 according to its own configuration.',
    '',
    '[Your division of labor] (the only part of this book that differs from expert to expert):',
    `- Belongs to department:${input.departmentLabel ?? 'department'}`,
    `- Members:${input.member.member}`,
    `- The task you received:${input.member.task}`,
    `- working directory:${input.cwd || '(unknown)'}`,
    `- Product root directory (unique, mandatory):${input.cwd ? `${input.cwd}/reports/` : '(working directory)/reports/'}(Do not write into the subtitle repository).`,
    ...(input.contextPacket ? ['', input.contextPacket] : []),
    ...(qualityBlock ? ['', qualityBlock] : []),
    ...(input.extraContext ? ['', input.extraContext] : []),
  ].join('\n')
}

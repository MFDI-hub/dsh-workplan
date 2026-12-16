/**
 * Five-step working method of [3.0.8]: Enforced execution sequence of department Agent (single frame).
 *
 * Historical caliber (this document is the conclusion of three mandatory requirements):
 *   1. [1.13.0] Three phase working methods (2026-11-05): Planning → Execution → Verification;
 *   2. [2.5.1] Two rounds of in-depth thinking protocol (2026-11-11): The first round of task in-depth research + the second round of method process
 *      Steps (including approachBasis), deepThink starts hard gate;
 *   3. [3.1.0] five-step working method (2026-11-17): The first step is task sorting → the second step resources/tool/implementation
 *      Solution research → Step 3 preparation → Step 4 implementation and verification → Step 5 JSON delivery.
 *   4. [3.0.8] Single-frame closing (user verdict): Abolition of independent two rounds of deepthink deepThink gate——
 *      The essence of the two rounds of thinking (problemAnalysis/approach/approachBasis) is the five-step method
 *      A subset of steps 1 and 2, retaining two sets of frameworks results in double submission of the same content and conflicting numbering standards.
 *      Now there is only one set of five-step contracts in the entire system:
 *        - Start gate (dispatch/review/self_effort/direct): must be accompanied by steps 1, 2, and 3
 *          evidence (phases.planning + phases.preparation, validateStartPhaseEvidence),
 *          START_EVIDENCE_INCOMPLETE);
 *        - Settlement gate (adjudicateResult): Steps 4 and 5 evidence (execution/verification/
 *          report) + consistency comparison with start of construction registration (checkStartEvidenceCarryover),
 *          Prevent "one set of registration for starting work and another for closing";
 *        - verify tool: Step-by-step self-check before the fourth step of verification (PHASE_GATE semantics remain unchanged).
 *
 * Why use "structured evidence" instead of just writing a prompt:
 * When only writing the prompt, the model can start directly and add the sentence "I have planned" at the end. Turn planning content into
 * After closing part of the evidence, the result of missing planning/lack of verification cannot be recorded as done, main agent and
 * By playing back the logs, you can see what each department has sorted out, what ideas they have followed, and what they have verified.
 *
 * This module only does pure function and constants, not dependency harness services:
 *   - Verify the start of work evidence (step 1/2/3) and settlement evidence (five steps of All);
 *   - Construction start-settlement consistency comparison (carryover);
 *   - Generate phase summary (write into results and logs);
 *   - Generate prompt paragraph (spelled into task brief by buildChildPrompt/buildDelegateePrompt).
 */

import { type Retrospective, MIN_RETRO_PREVENTION_CHARS, MIN_RETRO_PROBLEM_CHARS, MIN_RETRO_RESOLUTION_CHARS, validateRetrospective } from './lessons.js'
// [3.0.0] Dice single source of truth in v3-contract (zero dependency, no loop):
// It is used by plan.ts#criterionSimilarity and missingCriteria here.
import { diceSimilarity } from './v3-contract.js'

/** Five steps evidence four groups of keys (the key names of `phases` in the result block); the fifth step is carried by report/departmentSummary. */
export const FIVE_STEP_EVIDENCE_KEYS = Object.freeze(['planning', 'preparation', 'execution', 'verification'] as const)
/**
 * [3.0.8] Contract version 4: Single frame closing-abolition of deepThink Two rounds of construction started gate, the construction gate was upgraded to
 * In step 1/2/3 evidence (planning+preparation), a new start-settlement consistency comparison is added to the settlement.
 */
export const FIVE_STEP_CONTRACT_VERSION = 4

/**
 * "Comprehensive, comprehensive, and in-depth" cannot be measured by code, but it can give a lower limit that cannot be ignored:
 * The first step task sorting and the second step method, process and step should each contain at least 40 characters to avoid impersonation with just one word.
 * Planning; the second step basis (approachBasis) must be at least 20 characters to avoid empty words pretending to correspond to dependency.
 */
export const MIN_PLANNING_PROBLEM_CHARS = 40
export const MIN_PLANNING_APPROACH_CHARS = 40
export const MIN_PLANNING_BASIS_CHARS = 20
/** [3.1.0] Step 2 resources and tool, Step 3 preparation and the lower limit of readiness evidence (total number of characters). */
export const MIN_RESOURCE_CHARS = 20
export const MIN_TOOL_CHARS = 10
export const MIN_PREPARATION_CHARS = 20
export const MAX_PHASE_LIST_ITEMS = 20
export const MAX_PHASE_ITEM_CHARS = 800
export const MAX_PHASE_TOTAL_CHARS = 6000

/**
 * [Fix] Full briefing for seven word minimums (rendered by constants above, prompt has the same source of truth as the validator).
 * The old copy only said "40/40/20 word criterion", covering the four lower limits of resources/tools/prepared/evidence.
 * As a result, subagent wrote the same as prompt but was still rejected by the start gate/settlement gate. Definition here, reference everywhere.
 */
export const START_EVIDENCE_MIN_CHARS_BRIEF = `problemAnalysis total ≥${MIN_PLANNING_PROBLEM_CHARS} Total words, approach ≥${MIN_PLANNING_APPROACH_CHARS} Words, approachBasis total ≥${MIN_PLANNING_BASIS_CHARS} Words, resources total ≥${MIN_RESOURCE_CHARS} Total words, tools ≥${MIN_TOOL_CHARS} Words, prepared total ≥${MIN_PREPARATION_CHARS} Total words and evidence ≥${MIN_PREPARATION_CHARS} word`

export type PhaseCheck = {
  criterion: string
  method: string
  evidence: string
}

export type PlanningPhase = {
  /** The first step · task combing: Comprehensive, comprehensive, in-depth combing, research, and thinking about the results of your tasks. */
  problemAnalysis: string[]
  constraints: string[]
  unknowns: string[]
  /** Step 2: Resource research: What resources (data, files, resources, people, knowledge, time) are needed to complete this project. */
  resources: string[]
  /** Step 2 · tool Research: Which tool are needed to complete this task, and what each tool is used for. */
  tools: string[]
  /** The second step: Methods, processes, and steps (step-by-step execution path) clarified based on the All results of the first step. */
  approach: string[]
  /**
   * Basis for the second step (required): How is the resource/tool/solution of the second step "based on everything completed in the first step"
   * "Results" - write down one by one which facts/constraints/contradictions in the first step determine which resources in the second step/tool/
   * steps. Without it, the dependency between the two steps cannot be audited, and the planning phase is judged to be incomplete.
   */
  approachBasis: string[]
}

/**
 * [3.1.0] The third step · Preparation work: truly prepare the resources researched in the second step with tool (not "intend to use",
 * but "ready"). Each item must be ready for review, and resources lacking evidence must not be executed.
 */
export type PreparationPhase = {
  /** List of prepared resources/tool: For each item, write down what has been prepared, where it is, and whether it is available. */
  prepared: string[]
  /** Ready evidence: command output, file path, configuration item, version number or reference; corresponds to prepared one-to-one. */
  evidence: string[]
}

export type ExecutionPhase = {
  steps: string[]
  deviations: string[]
}

export type VerificationPhase = {
  allPassed: boolean
  checks: PhaseCheck[]
  requirementCheck: string
  /**
   * [2.0.0] Self-study review at the end of the fourth step (mandatory requirement for users on 2026-11-05).
   *
   * Review is not the fifth step, but the fourth step that is required to verify the closing - after completion and before reporting done,
   * The problems, detours, solutions and anti-recurrence rules encountered in the whole process must be clearly explained and explained by
   * lessons.ts is placed in permanent memory.
   */
  retrospective: Retrospective
}

/** The `phases` object in the results block (groups 1–4 of the five steps of evidence; step 5 is carried by report). */
export type FiveStepPhases = {
  version: number
  planning: PlanningPhase
  preparation: PreparationPhase
  execution: ExecutionPhase
  verification: VerificationPhase
}

export type PhaseValidation = {
  ok: boolean
  phases: FiveStepPhases | null
  errors: string[]
  /** 'preparation' | 'execution' | 'verification' | 'shape' */
  failedPhase: 'planning' | 'preparation' | 'execution' | 'verification' | 'shape' | null
}

function isRecord(value: any): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function readTextList(
  value: any,
  field: string,
  errors: string[],
  options: { required: boolean; minItems?: number },
) {
  if (value === undefined || value === null) {
    if (options.required) errors.push(`${field} Missing`)
    return []
  }
  if (!Array.isArray(value)) {
    errors.push(`${field} Must be an array`)
    return []
  }
  const items = value
    .map((item: any) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
  if (options.required && items.length < (options.minItems ?? 1)) {
    errors.push(`${field} At least required ${options.minItems ?? 1} non-empty content`)
    return items.slice(0, MAX_PHASE_LIST_ITEMS)
  }
  if (items.length > MAX_PHASE_LIST_ITEMS) {
    errors.push(`${field} exceed ${MAX_PHASE_LIST_ITEMS} bar upper limit`)
  }
  return items.slice(0, MAX_PHASE_LIST_ITEMS).map((item: string) => item.slice(0, MAX_PHASE_ITEM_CHARS))
}

function totalChars(items: string[]) {
  return items.reduce((sum, item) => sum + item.length, 0)
}

/*
 * [3.4.1][RC-1 cures the root cause] verification.checks synonymous fields are normalized.
 *
 * Real machine accident (wp-c04490d4 / macOS 27 / deepseek-flash): subagent of T1, T2, T3
 * The top-level acceptance All pass and evidence are complete, but checks are written as
 * `{check,result,evidence}` / `{item,result,evidence}` /
 * `{check,command,expected,actual,passed}`, was "criterion/method cannot be empty"
 * Hard rejection, T3 is therefore permanently blocked. The field name is just a synonym, not that evidence is missing - here are the common aliases
 * Normalized to criterion/method/evidence; truly blank ones are still intercepted by the validator.
 */
const CHECK_CRITERION_ALIASES = ['criterion', 'check', 'item', 'name', 'title', 'target', 'requirement', 'acceptance', 'id']
const CHECK_METHOD_ALIASES = ['method', 'command', 'cmd', 'how', 'tool', 'via', 'approach', 'verifiedBy', 'verification']
const CHECK_EVIDENCE_ALIASES = ['evidence', 'actual', 'output', 'observed', 'proof', 'detail', 'details', 'note', 'notes', 'result']

function firstText(item: Record<string, any>, keys: string[]) {
  for (const key of keys) {
    const value = item[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  return ''
}

export function normalizePhaseCheckFields(item: any): { criterion: string; method: string; evidence: string } {
  if (!isRecord(item)) return { criterion: '', method: '', evidence: '' }
  const criterion = firstText(item, CHECK_CRITERION_ALIASES)
  const method = firstText(item, CHECK_METHOD_ALIASES)
  let evidence = firstText(item, CHECK_EVIDENCE_ALIASES)
  // `result: "pass"` is just that the conclusion is not evidence; when expected/actual is included, it is spelled into a sentence that can be reviewed.
  if (/^(pass|passed|ok|true|Pass|fail|failed|unverified)$/i.test(evidence)) {
    const expected = typeof item.expected === 'string' ? item.expected.trim() : ''
    evidence = expected ? `${evidence}(Expect:${expected}）` : evidence
  }
  return { criterion, method, evidence }
}

/**
 * Same matching rules as `src/plan.ts#acceptanceCoverage` ([4th batch] normalized verbatim
 * Alignment plan.ts:3300-3309: full-width collapse, completion prefix stripping, punctuation removal, imperative prefix removal):
 * stable A1…An numbering, exact full text, a longer text containing the
 * full criterion, a near-full copy (≥85% of the criterion length), or a
 * paraphrase with Dice ≥ 0.70 and matching negation polarity. A partial
 * copy must not count as coverage.
 *
 * Kept local to avoid importing plan.ts (which imports this module); the
 * rules are pinned by tests on both sides. Dice itself is shared via the
 * zero-dependency v3-contract single source (`diceSimilarity`).
 */
function normaliseCriterion(value: any) {
  return String(value ?? '')
    .trim()
    .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/　/g, ' ')
    .toLowerCase()
    .replace(/^(?:Completed|Complete|Already|done|yes)(?=[\s:：,，。.!！?？;；、\-—–]|$)|^(?:Completed|Complete|Already)/i, '')
    .replace(/[\s，。；、,.;:：!！?？"'“”‘’()（）\[\]【】《》<>]/g, '')
    .replace(/^(Must|need|should|should|please|Must)/, '')
}

/** Verbatim alignment with plan.ts#hasNegation: Inconsistent negative/forbidden tone does not allow overwriting. */
function hasNegation(text: string) {
  return /Not allowed|prohibited|strictly prohibited|Can't|No|not allowed|should not|No need|avoid|exclude|no more than|no less than|no higher than|not equal to|failed|Not completed/.test(String(text ?? ''))
}

function missingCriteria(expected: any, checks: PhaseCheck[]) {
  const want = (Array.isArray(expected) ? expected : []).map(normaliseCriterion)
  const got = checks.map((check) => normaliseCriterion(check.criterion)).filter(Boolean)
  const missing: string[] = []
  for (const [index, criterion] of want.entries()) {
    if (!criterion) continue
    const id = new RegExp(`(^|[^a-z0-9])a${index + 1}([^0-9]|$)`)
    const covered = got.some((row) => {
      if (row === criterion) return true
      if (id.test(row)) return true
      if (Math.min(row.length, criterion.length) < 6) return false
      if (row.includes(criterion)) return true
      // [2.0.4] relaxed rules (aligned verbatim with plan.ts:3199-3201):
      if (criterion.includes(row) && row.length / criterion.length >= 0.85) return true
      if (hasNegation(criterion) !== hasNegation(row)) return false
      return diceSimilarity(row, criterion) >= 0.7
    })
    if (!covered) missing.push(`A${index + 1}`)
  }
  return missing
}

/** Parse and verify the planning group (steps 1 and 2 evidence); All field is optional when required=false. */
function parsePlanningPhase(planningRaw: any, errors: string[], required: boolean): PlanningPhase {
  const planning: PlanningPhase = {
    problemAnalysis: readTextList(planningRaw?.problemAnalysis, 'phases.planning.problemAnalysis', errors, {
      required,
      minItems: 1,
    }),
    constraints: readTextList(planningRaw?.constraints, 'phases.planning.constraints', errors, { required: false }),
    unknowns: readTextList(planningRaw?.unknowns, 'phases.planning.unknowns', errors, { required: false }),
    approach: readTextList(planningRaw?.approach, 'phases.planning.approach', errors, {
      required,
      minItems: 1,
    }),
    approachBasis: readTextList(planningRaw?.approachBasis, 'phases.planning.approachBasis', errors, {
      required,
      minItems: 1,
    }),
    resources: readTextList(planningRaw?.resources, 'phases.planning.resources', errors, {
      required,
      minItems: 1,
    }),
    tools: readTextList(planningRaw?.tools, 'phases.planning.tools', errors, {
      required,
      minItems: 1,
    }),
  }
  if (planning.problemAnalysis.length > 0 && totalChars(planning.problemAnalysis) < MIN_PLANNING_PROBLEM_CHARS) {
    errors.push(`phases.planning.problemAnalysis too thin (total ${totalChars(planning.problemAnalysis)} words, at least ${MIN_PLANNING_PROBLEM_CHARS} Words): The first step is to comprehensively, comprehensively, and deeply sort out, research, and think about your own situation, and write down the goals and tasks, current situation, constraints, unknowns, main contradictions, and boundaries one by one.`)
  }
  if (planning.approach.length > 0 && totalChars(planning.approach) < MIN_PLANNING_APPROACH_CHARS) {
    errors.push(`phases.planning.approach too thin (total ${totalChars(planning.approach)} words, at least ${MIN_PLANNING_APPROACH_CHARS} Words): The second step is to clarify the specific methods, processes and steps to execute the task step by step and complete the task perfectly based on the results of the first step, rather than a single goal.`)
  }
  if (planning.approachBasis.length > 0 && totalChars(planning.approachBasis) < MIN_PLANNING_BASIS_CHARS) {
    errors.push(`phases.planning.approachBasis too thin (total ${totalChars(planning.approachBasis)} words, at least ${MIN_PLANNING_BASIS_CHARS} Words): It is necessary to clearly describe the methods, processes, and steps of the second step, and how to organize, research, and think about all the completed results based on the first step.`)
  }
  if (planning.resources.length > 0 && totalChars(planning.resources) < MIN_RESOURCE_CHARS) {
    errors.push(`phases.planning.resources too thin (total ${totalChars(planning.resources)} words, at least ${MIN_RESOURCE_CHARS} words): The second step is to write down the resources (data/files/permission/people/knowledge/time) needed to complete this article one by one. If one item is missing, it will get stuck during execution.`)
  }
  if (planning.tools.length > 0 && totalChars(planning.tools) < MIN_TOOL_CHARS) {
    errors.push(`phases.planning.tools too thin (total ${totalChars(planning.tools)} words, at least ${MIN_TOOL_CHARS} (Words): The second step is to write down which components are needed item by item, what each component is used for, and why you chose it.`)
  }
  return planning
}

/** Parse and verify the preparation group (step 3 evidence); the All field is optional when required=false. */
function parsePreparationPhase(preparationRaw: any, errors: string[], required: boolean): PreparationPhase {
  const preparation: PreparationPhase = {
    prepared: readTextList(preparationRaw?.prepared, 'phases.preparation.prepared', errors, {
      required,
      minItems: 1,
    }),
    evidence: readTextList(preparationRaw?.evidence, 'phases.preparation.evidence', errors, {
      required,
      minItems: 1,
    }),
  }
  if (preparation.prepared.length > 0 && totalChars(preparation.prepared) < MIN_PREPARATION_CHARS) {
    errors.push(`phases.preparation.prepared too thin (total ${totalChars(preparation.prepared)} words, at least ${MIN_PREPARATION_CHARS} (Words): The third step is to truly prepare the resources researched in the second step and tool, and write down item by item what has been prepared, where it is, and whether it is available.`)
  }
  if (preparation.evidence.length > 0 && totalChars(preparation.evidence) < MIN_PREPARATION_CHARS) {
    errors.push(`phases.preparation.evidence too thin (total ${totalChars(preparation.evidence)} words, at least ${MIN_PREPARATION_CHARS} word): Each ready state must have a reviewable evidence (command output/file path/configuration item/version number/reference)`)
  }
  return preparation
}

/**
 * Parse + validate the `phases` object from a child's evidence block (settlement gate: five steps in full).
 *
 * `expectedAcceptance` is the plan's own acceptance table. When present, every
 * criterion must have a verification check; a shorter list is treated as an
 * Incomplete Step 4 verification rather than "some checks are better than none".
 */
/**
 * [3.2.7][P0] The third-layer leaf (expert) settlement-specific five-step verification: only the fourth step is verified
 * There are two groups (execution) and the fourth step of closing (verification).
 *
 * Planning and preparation are automatically integrated into the construction registration and platform, leaving
 * There is no need to copy it again (see five-step.ts's "automatic integration of the platform" contract); but a copy of `status:"done"`
 * If the report does not include "how it was actually done" and "whether it has been verified item by item", it should not be recorded as completed.
 * The old implementation only verifies the four fields of the report of F10, and the five-step contract completely fails at the third layer.
 */
export function validateLeafExecutionEvidence(value: any, expectedAcceptance: any = []): { ok: boolean; errors: string[] } {
  const errors: string[] = []
  if (!isRecord(value)) {
    return { ok: false, errors: ['Phases are missing: The third-level submission must also be accompanied by the fourth step (execution) and verification (verification) two groups evidence'] }
  }
  const steps = Array.isArray((value as any).execution?.steps)
    ? (value as any).execution.steps.filter((step: any) => typeof step === 'string' && step.trim() !== '')
    : []
  if (steps.length === 0) errors.push('phases.execution.steps is empty: The fourth step is to write down step by step how it is actually done.')
  const verification = (value as any).verification
  if (!isRecord(verification)) {
    errors.push('phases.verification is missing: the fourth step must be verified one by one at the end of acceptance criteria and can be reviewed evidence')
  } else if (verification.allPassed === true && Array.isArray(expectedAcceptance)) {
    const explicit = expectedAcceptance.filter((entry: any) => isRecord(entry) && typeof entry.result === 'string')
    const failed = explicit.filter((entry: any) => entry.result !== 'pass')
    if (failed.length > 0) {
      errors.push(`phases.verification.allPassed conflicts with acceptance table:${failed.length}/${explicit.length} The item result is not pass, and it cannot be reported as Allpass.`)
    }
  }
  return { ok: errors.length === 0, errors }
}

export function validateFiveStepEvidence(value: any, expectedAcceptance: any = [], fillStart: any = null): PhaseValidation {
  const errors: string[] = []
  let failedPhase: PhaseValidation['failedPhase'] = null
  const fail = (phase: NonNullable<PhaseValidation['failedPhase']>, message: string) => {
    errors.push(message)
    if (failedPhase === null) failedPhase = phase
  }
  if (!isRecord(value)) {
    return {
      ok: false,
      phases: null,
      errors: ['Phases are missing: execution (fourth step)/verification (fourth step verification) two sets of evidence must be submitted; if this task is the continued execution of phase-0 registered start-up evidence, planning/preparation will be automatically incorporated by the platform, no need to re-copy'],
      failedPhase: 'shape',
    }
  }
  /*
   * [3.2.0][Save money] Submit papers without having to re-copy and start work evidence.
   *
   * phase-0 has registered the original text of steps 1/2/3 as durable fact; when the old settlement gate still requires submission
   * Re-copy it word for word, the model will output 2-5KB more for this purpose, and if it is copied incorrectly or thinly, it will be returned for resubmission. here at
   * The verification entrance allows you to use registration evidence to fill in the missing planning/preparation: only need to submit the paper
   * execution / verification increment, the platform then uses mergeStartEvidenceIntoSettlement
   * Do a consolidated accounting and not lose any registered content. When fillStart is not passed, the behavior is verbatim the same as the old version.
   */
  const fill = isRecord(fillStart) && isRecord(fillStart.planning) && isRecord(fillStart.preparation)
    ? fillStart
    : null
  /*
   * "Submitted but the entire group is empty" is equivalent to "not submitted": the model often writes planning:{} placeholder.
   * More often only one or two of the lists are filled in - judge by field rather than by whole group to see which one is missing
   * The list will be filled with the registered value, and the submitter will count as much as they write, so it will not be broken down by half a set of content.
   */
  const planningKeys = ['problemAnalysis', 'approach', 'approachBasis', 'resources', 'tools'] as const
  const preparationKeys = ['prepared', 'evidence'] as const
  const submittedPlanning = isRecord(value.planning) ? value.planning : null
  const submittedPreparation = isRecord(value.preparation) ? value.preparation : null
  const missingPlanningFields = fill
    ? planningKeys.filter((key) => !(Array.isArray(submittedPlanning?.[key]) && submittedPlanning[key].length > 0))
    : []
  const missingPreparationFields = fill
    ? preparationKeys.filter((key) => !(Array.isArray(submittedPreparation?.[key]) && submittedPreparation[key].length > 0))
    : []
  const planningRaw = fill
    ? {
        ...(submittedPlanning ?? {}),
        ...Object.fromEntries(missingPlanningFields.map((key) => [key, (fill.planning as any)[key]])),
      }
    : submittedPlanning
  if (!planningRaw) fail('planning', 'phases.planning is missing (the first step · task sorting + the second step · resources/tool/implementation plan research: first comprehensively, comprehensively, and deeply sort out your own task, and then study what resources, which tool, and specific implementation plans are needed based on the results)')
  const preparationRaw = fill
    ? {
        ...(submittedPreparation ?? {}),
        ...Object.fromEntries(missingPreparationFields.map((key) => [key, (fill.preparation as any)[key]])),
      }
    : submittedPreparation
  if (!preparationRaw) fail('preparation', 'phases.preparation is missing (the third step · preparation: truly prepare the resources, tool, and implementation plan researched in the second step, and give the ready evidence)')
  const executionRaw = isRecord(value.execution) ? value.execution : null
  if (!executionRaw) fail('execution', 'phases.execution is missing (Step 4: Execution based on the methods, processes, and steps clarified in Step 2)')
  const verificationRaw = isRecord(value.verification) ? value.verification : null
  if (!verificationRaw) fail('verification', 'phases.verification is missing (end of the fourth step: verification one by one)')

  const planning = parsePlanningPhase(planningRaw, errors, !!planningRaw)
  if (errors.some((item) => item.startsWith('phases.planning'))) failedPhase ||= 'planning'

  const preparation = parsePreparationPhase(preparationRaw, errors, !!preparationRaw)
  if (errors.some((item) => item.startsWith('phases.preparation'))) failedPhase ||= 'preparation'

  const execution: ExecutionPhase = {
    steps: readTextList(executionRaw?.steps, 'phases.execution.steps', errors, {
      required: !!executionRaw,
      minItems: 1,
    }),
    deviations: readTextList(executionRaw?.deviations, 'phases.execution.deviations', errors, { required: false }),
  }
  if (errors.some((item) => item.startsWith('phases.execution'))) failedPhase ||= 'execution'

  const retroCheck = validateRetrospective(verificationRaw?.retrospective)
  for (const error of retroCheck.errors) fail('verification', error)
  const verification: VerificationPhase = {
    allPassed: verificationRaw?.allPassed === true,
    checks: [],
    requirementCheck: typeof verificationRaw?.requirementCheck === 'string'
      ? verificationRaw.requirementCheck.trim().slice(0, MAX_PHASE_ITEM_CHARS)
      : '',
    retrospective: retroCheck.retrospective,
  }
  if (verificationRaw && verificationRaw.allPassed !== true) {
    fail('verification', 'phases.verification.allPassed must be true: as long as one acceptance criteria fails or is not verified, it shall not report done')
  }
  if (!Array.isArray(verificationRaw?.checks)) {
    if (verificationRaw) fail('verification', 'phases.verification.checks must be an array')
  } else {
    verification.checks = verificationRaw.checks
      .slice(0, MAX_PHASE_LIST_ITEMS)
      .map((item: any, index: number): PhaseCheck => {
        if (!isRecord(item)) {
          fail('verification', `phases.verification.checks[${index}method / evidence)`)
          return { criterion: '', method: '', evidence: '' }
        }
        const normalized = normalizePhaseCheckFields(item)
        const check: PhaseCheck = {
          criterion: normalized.criterion.slice(0, MAX_PHASE_ITEM_CHARS),
          method: normalized.method.slice(0, MAX_PHASE_ITEM_CHARS),
          evidence: normalized.evidence.slice(0, MAX_PHASE_ITEM_CHARS),
        }
        if (!check.criterion) fail('verification', `phases.verification.checks[${index}].criterion cannot be empty`)
        if (!check.method) fail('verification', `phases.verification.checks[${index}].method cannot be empty (how to verify)`)
        if (!check.evidence) fail('verification', `phases.verification.checks[${index}].evidence cannot be empty (command output/file/reference)`)
        return check
      })
    if (verification.checks.length === 0) {
      fail('verification', 'phases.verification.checks requires at least one itemized verification record')
    }
  }
  const expected = Array.isArray(expectedAcceptance) ? expectedAcceptance.filter(Boolean) : []
  /*
   * Self-reported allPassed must not conflict with the acceptance table: the model can write verification.allPassed as true,
   * At the same time, leave result!=="pass" in the top-level acceptance. The old implementation directly relied on the self-reported value, so a
   * Undeliverable plan are recorded as done. Here, the acceptance table is used to check. If the conflict occurs, the acceptance table will prevail and an error will be reported.
   */
  let allPassed = verification.allPassed
  if (allPassed && expected.length > 0) {
    // Only review the acceptance item that "explicitly writes the result string": expectedAcceptance may be
    // It may be an object array or a pure string array (old caller). The result of the latter does not exist and cannot be considered a conflict.
    const explicit = expected.filter((entry: any) => isRecord(entry) && typeof entry.result === 'string')
    const failedAcceptance = explicit.filter((entry: any) => entry.result !== 'pass')
    if (failedAcceptance.length > 0) {
      allPassed = false
      fail('verification', `phases.verification.allPassed conflicts with the acceptance table you submitted:${failedAcceptance.length}/${expected.length} The item result is not pass, and it cannot be reported as Allpass.`)
    }
  }
  verification.allPassed = allPassed
  if (expected.length > 0 && verification.checks.length < expected.length) {
    fail(
      'verification',
      `phases.verification.checks only verified ${verification.checks.length} items, less than acceptance standard ${expected.length} Item: Each acceptance criteria must have a verification record`,
    )
  }
  if (expected.length > 0) {
    const missing = missingCriteria(expected, verification.checks)
    if (missing.length > 0) {
      fail(
        'verification',
        `phases.verification.checks does not cover acceptance criteria item by item: missing ${missing.join('、')}(You can sit according to the A1/A2 number, or write the entire original text; writing only part of it does not count as coverage)`,
      )
    }
  }

  const phases: FiveStepPhases = {
    version: FIVE_STEP_CONTRACT_VERSION,
    planning,
    preparation,
    execution,
    verification,
  }
  const total = [
    ...planning.problemAnalysis,
    ...planning.constraints,
    ...planning.unknowns,
    ...planning.approach,
    ...planning.approachBasis,
    ...planning.resources,
    ...planning.tools,
    ...preparation.prepared,
    ...preparation.evidence,
    ...execution.steps,
    ...execution.deviations,
    verification.requirementCheck,
    // The item-by-item verification record and review are both "content written by the submitter himself" and must be included in the upper limit.
    // Otherwise, each check is 3×800 words, and the review can be of any length to bypass the 6000-word hard limit.
    ...verification.checks.flatMap((check) => [check.criterion, check.method, check.evidence]),
    ...Object.values(retroCheck.retrospective ?? {}).flatMap((value) =>
      typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((item) => typeof item === 'string') as string[] : []),
  ].reduce((sum, item) => sum + item.length, 0)
  /*
   * [3.2.0] The upper limit of word count only restricts "the content written by the submitter himself". Registration evidence incorporated by the platform
   * It has been verified word by word at the start-up gate and recorded as durable, so it should not be judged as over limit based on the 6,000-word upper limit;
   * Otherwise, the provincial output will become a new return source. Here, the automatically incorporated part is deducted accurately by item.
   * Even if the submitter exceeds the limit, it will still be intercepted (the log will not be completely released just because it is "registered").
   */
  const autoFilledChars = fill
    ? missingPlanningFields.reduce((sum, key) => {
        const items = (fill.planning as any)[key]
        return sum + (Array.isArray(items) ? totalChars(items) : 0)
      }, 0)
      + missingPreparationFields.reduce((sum, key) => {
        const items = (fill.preparation as any)[key]
        return sum + (Array.isArray(items) ? totalChars(items) : 0)
      }, 0)
    : 0
  if (total - autoFilledChars > MAX_PHASE_TOTAL_CHARS) {
    fail('shape', `phases total more than ${MAX_PHASE_TOTAL_CHARS} Please compress it to verifiable facts and do not paste large sections of logs.`)
  }
  return { ok: errors.length === 0, phases: errors.length === 0 ? phases : null, errors, failedPhase }
}

/**
 * Which stage a caller is allowed to be in, judged only by the evidence it sent.
 *
 * Used by `dsh_workplan_verify`: planning/preparation/execution gaps mean the caller is
 * still in steps 1–3, where verify returns PHASE_GATE with the missing items.
 */
export function phaseGateFromErrors(errors: string[]): 'steps-1-3' | 'verification' {
  return errors.some((item) => /^phases(\.| Missing)/.test(item) && /planning|preparation|execution/.test(item))
    ? 'steps-1-3'
    : 'verification'
}

/** One-line, model-readable summary of what the five-step evidence contains. */
export function phaseSummaryLine(phases: FiveStepPhases): string {
  const deviations = phases.execution.deviations.length
  return [
    `The first step is to sort out task (${phases.planning.problemAnalysis.length} Article)`,
    `The second step is resources/tool/program research (resources ${phases.planning.resources.length} Item / tool ${phases.planning.tools.length} Item/Method ${phases.planning.approach.length} step / basis ${phases.planning.approachBasis.length} Article)`,
    `Step 3: Prepare (already prepared) ${phases.preparation.prepared.length} Item/Readyevidence ${phases.preparation.evidence.length} Article)`,
    `Step 4: Execution and Verification (Execution ${phases.execution.steps.length} step${deviations ? ` /deviate ${deviations} at` : ''};Verify ${phases.verification.checks.length} item${phases.verification.allPassed ? ', All passed' : ', failed All'}；`
      + `Review ${phases.verification.retrospective.problems.length} questions / `
      + `${phases.verification.retrospective.detours.length} a winding road / `
      + `${phases.verification.retrospective.prevention.length} Rules to prevent repeat offences)`,
    'Step 5 JSON delivery (report/departmentSummary, only contains key information)',
  ].join('；')
}

/**
 * Prompt paragraphs injected into every department child.
 *
 * Kept in this module so the wording and the validators above are one contract:
 * changing what is demanded without changing what is checked would make the
 * prompt lie about completion.
 */
export function fiveStepPromptLines(): string[] {
  return [
    'Five-step working method (mandatory sequence, do not proceed to the next step until the previous step is completed):',
    '[The first step · task sorting] First, comprehensively, comprehensively, deeply sort out, research, and think about your own task (goal/acceptance/current situation/constraints/unknown/main contradiction/boundary), and write phases.planning.problemAnalysis.',
    '[Step 2: Research on resources, solutions and implementation plans] Based on all the results completed in the first step, we will then comprehensively, comprehensively and in-depth sort out, research and think about which resources (resources) and which tools (tools) are needed, as well as the methods, processes and steps (approach, including avoiding detours: check historical lessons first, verify first and then take action) with the highest efficiency to ensure the perfect completion of your tasks; and write down the basis for the second step based on the results of the first step in approachBasis.',
    '[Step 3 · Preparation] Prepare the resources and tool for the second step: prepared items → phases.preparation.prepared; ready evidence (command/file/configuration/version) → phases.preparation.evidence.',
    '[Step 4 · Execution and Verification] Based on the completed results of the third step and the established implementation plan, start the specific execution (steps/deviations); Step 4: You can call dsh_workplan_verify for verification (the first few calls will return PHASE_GATE due to the lack of the previous steps evidence; it is not necessary to adjust, do not repeatedly output a large section of JSON for it before handing in the paper); Verify one by one and attach evidence (cannot confirm the writing) "unverified", not done until all are passed); checks can be omitted (only write the A1/A2... number + result + evidence of the top-level acceptance, and the platform generates checks and allPassed from the top-level acceptance).',
    '[End of the fourth step · Self-study review (mandatory)] Four retrospective items are indispensable: problems (phenomenon + root cause) ≥ 1, detours (no writing []), resolutions ≥ 1, prevention ("encounter... first...") ≥ 1.',
    '[Step 5: JSON mode structured delivery to department lead] expert writes report (four arrays); the person in charge writes departmentSummary (sources covers Allexpert). It is legal to put JSON between <!-- WORKPLAN_EVIDENCE:START --> and <!-- WORKPLAN_EVIDENCE:END -->.',
    'Start of construction/settlement gate: Submit steps 1-3 with startPhases before starting (missing/unqualified hard rejection START_EVIDENCE_MISSING / START_EVIDENCE_INCOMPLETE); when there is phase-0 registration, the closing can omit planning/preparation (the platform is automatically incorporated, do not copy again), and only submit execution/verification; the closing must not be thinned (otherwise EVIDENCE_INCOMPLETE).',
    `Hard lower bound:${START_EVIDENCE_MIN_CHARS_BRIEF}; Review problems≥${MIN_RETRO_PROBLEM_CHARS}、resolutions≥${MIN_RETRO_RESOLUTION_CHARS}、prevention≥${MIN_RETRO_PREVENTION_CHARS} words.`,
    `Hard cap: per list ≤${MAX_PHASE_LIST_ITEMS} Article, each article ≤${MAX_PHASE_ITEM_CHARS} word, total of four groups ≤${MAX_PHASE_TOTAL_CHARS} words.`,
  ]
}

export function fiveStepContinuationPromptLines(): string[] {
  return [
    'Five-step working method (phase-1 continuation: the first three steps have been registered in phase-0, do not redo them, just do the fourth and fifth steps directly):',
    '[Step 4 · Execution and verification] Execute according to the registered plan (steps/deviations; including approachBasis corresponding check); Verify one by one with evidence, do not do it if it fails (write "unverified" if it cannot be confirmed); only write the top-level acceptance (A1/A2... number + result + evidence), verification.checks/allPassed is generated by the platform; dsh_workplan_verify is not necessary, do not repeatedly output the entire copy for it JSON. The ending is required to fill in retrospective (problems/detours/resolutions/prevention, zero exception can be written as {"noIssues":true}).',
    '[Step 5 · JSON mode delivery] expert submits the report, the person in charge submits the departmentSummary, and it is legal to put JSON between <!-- WORKPLAN_EVIDENCE:START --> and END.',
    'START_EVIDENCE_INCOMPLETE.',
  ]
}

/**
 * [3.0.8] starts evidence = steps 1, 2, and 3 of the five steps (planning + preparation).
 *
 * Each executor (main agent / department lead / the world's top expert) must start tool before starting work
 * Submit: Problem sorting, resources/tool/implementation plan research, preparation and readinessevidence. Missing delivery/unqualified hard rejection
 * (START_EVIDENCE_MISSING
 * After registration, it is durable and can be continued to run/retry/restart playback and file reading without repeated submission.
 */
export type StartPhaseEvidence = {
  planning: PlanningPhase
  preparation: PreparationPhase
}

export type StartPhaseValidation = {
  ok: boolean
  code?: 'START_EVIDENCE_MISSING' | 'START_EVIDENCE_INCOMPLETE'
  error?: string
  evidence: StartPhaseEvidence | null
}

/**
 * Start of evidence verification (dispatch / review / self_effort / direct, the same criteria for the four start gates).
 * Pure function: The tool layer is consumed in the same caliber as test, and gate cannot be bypassed by prompt.
 */
export function validateStartPhaseEvidence(value: any): StartPhaseValidation {
  if (!isRecord(value)) {
    return {
      ok: false,
      code: 'START_EVIDENCE_MISSING',
      error: 'What is missing when starting evidence: To execute your own task, you must first complete the first three steps of the five steps - the first step is comprehensive, comprehensive, in-depth sorting, research, and thinking about your own task; the second step is based on the first step All As a result, research resources, design and specific implementation plans (methods, processes, steps, including basis); the third step is to truly prepare the resources and design and make it ready-and then submit it with the start of construction startPhases={ planning{ problemAnalysis[], approach[], approachBasis[], resources[], tools[] }, preparation{ prepared[], evidence[] } }. If the application is not submitted or is unqualified, it will be rejected hard and the application will not be registered or continued for formal execution.',
      evidence: null,
    }
  }
  const errors: string[] = []
  const planningRaw = isRecord(value.planning) ? value.planning : null
  if (!planningRaw) errors.push('startPhases.planning is missing (the first step · task sorting + the second step · resources/tool/implementation plan research)')
  const preparationRaw = isRecord(value.preparation) ? value.preparation : null
  if (!preparationRaw) errors.push('startPhases.preparation is missing (the third step: preparation: truly prepare the resources, tool, and implementation plan and make them ready evidence)')
  const planning = parsePlanningPhase(planningRaw, errors, !!planningRaw)
  const preparation = parsePreparationPhase(preparationRaw, errors, !!preparationRaw)
  const prefix = (field: string) => field.replace(/^phases\./, 'startPhases.')
  const renamed = errors.map((item) => prefix(item))
  if (renamed.length > 0) {
    return { ok: false, code: 'START_EVIDENCE_INCOMPLETE', error: renamed.join('；'), evidence: null }
  }
  return { ok: true, evidence: { planning, preparation } }
}

/**
 * Disinfection on the playback side (the same criteria for both writing and consuming sides): go through the start evidence in the durable log again
 * Verification, illegal/tampered ⇒ null (gate requires resubmission), legal ⇒ normalized evidence.
 * The old log does not have this field ⇒ undefined enters, null exits, zero migration does not report an error.
 */
export function sanitizeStartPhaseEvidence(value: any): StartPhaseEvidence | null {
  const check = validateStartPhaseEvidence(value)
  return check.ok ? check.evidence : null
}

/**
 * [3.0.8] Start-Settlement Consistency Comparison: The phases at settlement are not allowed to be thinner than evidence registered for start-of-construction.
 *
 * Mechanism motivation: Step 1/2/3 of start gate registration evidence and phases.planning/preparation in the result block
 * They are two carriers of the same content; if there is no comparison, the executor can write one set at the beginning and another set at the end.
 * (Even replace thin ones with thick ones and thick ones with thin ones). Rules (tolerance of new additions, prohibition of thinning):
 * For each list field that has been registered for construction start, the number of entries and the total number of characters in the settlement corresponding list must be
 * ≥ Start of construction registration value; if violated, a readable violation description will be returned (the settlement gate will be returned accordingly).
 */
export function checkStartEvidenceCarryover(registered: StartPhaseEvidence, settlement: any): string[] {
  const violations: string[] = []
  if (!isRecord(settlement)) {
    return ['The result block lacks the phases object and cannot be compared with steps 1/2/3 of the start of construction registration evidence']
  }
  const groups: Array<{ key: 'planning' | 'preparation'; label: string; fields: Array<[string, string]> }> = [
    {
      key: 'planning',
      label: 'Step 1/2 (task sorting + resources/tool/solution research)',
      fields: [
        ['problemAnalysis', 'taskcombing'],
        ['approach', 'Method process steps'],
        ['approachBasis', 'Second step basis'],
        ['resources', 'resource research'],
        ['tools', 'toolResearch'],
      ],
    },
    {
      key: 'preparation',
      label: 'Step 3 (Preparation)',
      fields: [
        ['prepared', 'Prepared list'],
        ['evidence', 'Readyevidence'],
      ],
    },
  ]
  for (const group of groups) {
    const registeredGroup: any = (registered as any)[group.key] ?? {}
    const settlementGroup: any = isRecord(settlement[group.key]) ? settlement[group.key] : null
    for (const [field, label] of group.fields) {
      const want: string[] = Array.isArray(registeredGroup[field]) ? registeredGroup[field] : []
      if (want.length === 0) continue
      const got: string[] = settlementGroup && Array.isArray(settlementGroup[field])
        ? settlementGroup[field].filter((item: any) => typeof item === 'string' && item.trim())
        : []
      const wantChars = totalChars(want)
      const gotChars = totalChars(got)
      if (got.length < want.length || gotChars < wantChars) {
        violations.push(
          `${group.label}of${label}Thinning: Start of construction registration ${want.length} Article/${wantChars} words, settlement only ${got.length} Article/${gotChars} Words - Closing evidence must not dilute steps 1/2/3 registered at the start of construction evidence (can be supplemented and improved during execution, but must not be reduced)`,
        )
      }
    }
  }
  return violations
}

/**
 * [3.1.1] settlement is automatically merged (the root cause: the original registration text registered across session will not be entered into the submitter context).
 *
 * defect site (2026-11-19, T2/T3): department lead registered on his own session via action="direct"
 * Started evidence (8 items/1242 words), the platform opened a new execution sub-session to run phase-1 - only the following prompts are reproduced
 * The fact of "registered" means that the verbatim original text of the registration has never entered the eyes of the executor; the executor submits the document with task brief
 * Rewrite a shorter abstract (6 items/471 words), which was returned by the settlement gate start-settlement consistency comparison
 * (EVIDENCE_INCOMPLETE). The executor's readme when retrying "I don't have the exact startPhases
 * text", you can only rely on the number in the returned message to make up the word count - the compared data source is the wrong object.
 *
 * Merger rules: The registered content is the durable fact of the task and will not be reduced because the submitter fails to repeat it. Registration for start of construction
 * For each list field that has been passed, take the union of "submission entry ∪ registration entry" (submission entry first, registration entry
 * Fill in the original order, remove duplications word for word, cap each list (MAX_PHASE_LIST_ITEMS), then compare and settle:
 *   - The content All added and improved by the executor is retained (the original "tolerant new addition" semantics remain unchanged);
 *   - The registered content will never be lost (the original "no thinning" semantics are guaranteed by the platform side and will no longer be conscious of the executor);
 *   - After the union, the number of entries/words is constant ≥ the registered value, and the consistency comparison is constant - the comparison is still retained as a safety net
 *     (It will only be returned when the cap is cut off and the registration entry cannot be loaded. At this time, the feedback channel already contains the original registration text).
 *
 * Note: The upper limit of MAX_PHASE_TOTAL_CHARS (6000 words) of validateFiveStepEvidence only constrains
 * Submitting the original text does not restrict the accounting record after the platform is merged - the original text of the registration is the durable fact, and the merger
 * It only increases but does not decrease. The account record slightly exceeds the upper limit and does not affect any downstream consumption (phaseSummaryLine only counts the number of entries).
 */
export function mergeStartEvidenceIntoSettlement(settlement: FiveStepPhases, registered: StartPhaseEvidence): FiveStepPhases {
  // When the registration is null/undefined (not registered, unqualified registration is sanitized and discarded, and playback of missing fields), the following is returned:
  // The call points (plan.ts settlement chain/runtime.ts feedback chain) transmit row-level snapshot, which may be missing fields.
  if (!registered || !registered.planning || !registered.preparation) return settlement
  const mergeList = (settleItems: string[], regItems: string[]): string[] => {
    if (!Array.isArray(regItems) || regItems.length === 0) return settleItems
    const base = Array.isArray(settleItems) ? settleItems : []
    const seen = new Set(base.map((item) => String(item).trim()))
    const additions = regItems.filter((item) => !seen.has(String(item).trim()))
    return [...base, ...additions].slice(0, MAX_PHASE_LIST_ITEMS)
  }
  settlement.planning.problemAnalysis = mergeList(settlement.planning.problemAnalysis, registered.planning.problemAnalysis)
  settlement.planning.approach = mergeList(settlement.planning.approach, registered.planning.approach)
  settlement.planning.approachBasis = mergeList(settlement.planning.approachBasis, registered.planning.approachBasis)
  settlement.planning.resources = mergeList(settlement.planning.resources, registered.planning.resources)
  settlement.planning.tools = mergeList(settlement.planning.tools, registered.planning.tools)
  settlement.preparation.prepared = mergeList(settlement.preparation.prepared, registered.preparation.prepared)
  settlement.preparation.evidence = mergeList(settlement.preparation.evidence, registered.preparation.evidence)
  return settlement
}

/**
 * [3.1.1] Verbatim rendering block of construction registration evidence: back note to submitter (phase-1 continuation prompt /
 * EVIDENCE_INCOMPLETE Feedback message), allowing the executor to copy the original registration text instead of rewriting it from memory.
 * The registration content is passed in after being sanitized by sanitizeStartPhaseEvidence. Only display-level truncation is done here (each item
 * The 800 characters have the same origin as the upper limit of the validator) and will not be verified twice.
 */
export function renderStartPhaseEvidence(registered: StartPhaseEvidence): string {
  if (!registered || !registered.planning || !registered.preparation) return ''
  const lines: string[] = []
  const push = (label: string, items: string[]) => {
    if (!Array.isArray(items) || items.length === 0) return
    lines.push(`${label}：`)
    items.forEach((item, index) => {
      lines.push(`  ${index + 1}. ${String(item).slice(0, MAX_PHASE_ITEM_CHARS)}`)
    })
  }
  push('The first step·task sorting out problemAnalysis', registered.planning.problemAnalysis)
  push('Step 2·Resource research resources', registered.planning.resources)
  push('Step 2·tool research tools', registered.planning.tools)
  push('The second step·method process steps approach (execution blueprint, follow it strictly)', registered.planning.approach)
  push('Step 2·According to approachBasis', registered.planning.approachBasis)
  push('Step 3: Prepared list', registered.preparation.prepared)
  push('Step 3·Readyevidence evidence', registered.preparation.evidence)
  return lines.join('\n')
}

/**
 * approachBasis).
 *
 * The remaining registration lists (task sorting, resources, tool, prepared, ready evidence) are **audit trail** and should not be entered every time
 * When continuing, paste the full text again - the complete original text is placed with the continuation, and you need to read the file when you need to check it word for word.
 * In this way, you will not lose any evidence (the original text is in the file), and you will only pay for the "must be done" part in prompt.
 */
export function renderStartEvidenceBlueprint(registered: StartPhaseEvidence): string {
  if (!registered || !registered.planning) return ''
  const lines: string[] = []
  const push = (label: string, items: string[]) => {
    if (!Array.isArray(items) || items.length === 0) return
    lines.push(`${label}：`)
    items.forEach((item, index) => {
      lines.push(`  ${index + 1}. ${String(item).slice(0, MAX_PHASE_ITEM_CHARS)}`)
    })
  }
  push('The second step·method process steps approach (execution blueprint, follow it strictly)', registered.planning.approach)
  push('Step 2·According to approachBasis', registered.planning.approachBasis)
  return lines.join('\n')
}

/** [3.1.7] The scale of the remaining registration lists is index (only the number of entries and words is reported, and the text is not repeated). */
export function startEvidenceIndexLines(registered: StartPhaseEvidence): string[] {
  if (!registered) return []
  const rows: Array<[string, string[]]> = [
    ['The first step·task sorting out problemAnalysis', (registered.planning as any)?.problemAnalysis ?? []],
    ['Step 2·Resource research resources', (registered.planning as any)?.resources ?? []],
    ['Step 2·tool research tools', (registered.planning as any)?.tools ?? []],
    ['Step 3: Prepared list', (registered.preparation as any)?.prepared ?? []],
    ['Step 3·Readyevidence evidence', (registered.preparation as any)?.evidence ?? []],
  ]
  return rows
    .filter(([, items]) => Array.isArray(items) && items.length > 0)
    .map(([label, items]) => `${label}：${items.length} Article / ${items.reduce((sum, item) => sum + String(item).length, 0)} word`)
}

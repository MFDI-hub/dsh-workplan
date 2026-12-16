/**
 * [3.2.9] execution channel determination: sub-proxy isolation vs main context compression.
 *
 * User 2026-11-25 Article 1: When there are multiple rounds of advancement and subtask is truly independent, priority is given to using the sub-proxy for isolation;
 * When a single thread is continuous or the decision-making is highly coupled (such as cross-source conflict resolution), it is forcibly split into multiple mutual
 * Invisible content will fragment the field of view, so intelligent compression should be done within the context of the host/person in charge.
 *
 * This module only does **pure function determination**, does not import the host service, and does not write any status:
 *  - Input: task text, number of people to be dispatched, task level, whether to single phase;
 *  single-expert / leader-direct), contextMode
 *    (isolate / compressed-main), coupled signal and a one-line description of the direct injection prompt.
 *
 * Hard gate consumes the same conclusion in llm-rules.ts#planDelegations; prompt just consumes the same conclusion
 * Let me make it clear in advance that there will not be two sets of calibers between the code and prompt.
 */

import { detectSequentialChainTask } from './v3-contract.js'

export type ExecutionLane = 'split' | 'single-expert' | 'leader-direct'
export type ContextMode = 'isolate' | 'compressed-main'

export type CouplingSignalId =
  | 'sequential-chain'
  | 'cross-source-adjudication'
  | 'single-decision'
  | 'shared-mutable-state'
  | 'serial-dependency'
  | 'tiny-scope'
  | 'independent-parallel'
  | 'exploration-heavy'

export interface CouplingSignal {
  id: CouplingSignalId
  label: string
  /** Positive value = coupled (should be compressed/single channel), negative value = independent (can be split). */
  weight: number
  evidence: string
}

export interface IndependenceAssessment {
  independent: boolean
  couplingScore: number
  signals: CouplingSignal[]
  explorationHeavy: boolean
  reason: string
}

export interface DelegationStrategy {
  lane: ExecutionLane
  contextMode: ContextMode
  independent: boolean
  couplingScore: number
  signals: CouplingSignal[]
  explorationHeavy: boolean
  maxMembers: number
  reason: string
  /** You can directly injection person in charge/experttask Chinese description of the book (does not contain any new factual assertions). */
  promptLine: string
}

export interface DelegationStrategyInput {
  taskText?: unknown
  memberCount?: unknown
  taskEffort?: unknown
  singleStagePlan?: unknown
  explorationHeavy?: unknown
}

const CROSS_SOURCE = /(?:Cross-origin|Multiple sources|Many parties|multiple sources|between sources|between calibers|contradictory|contradictory|contradict each other|cross origin|cross check|cross validation|Contradiction|conflict)[^。！？；\n]{0,60}(?:ruling|Ruling|Final decision|trade-off|weigh|unified caliber|final conclusion|final decision|Finalize)|(?:ruling|Ruling|Final decision|trade-off|weigh|unified caliber)[^。！？；\n]{0,60}(?:Contradiction|conflict|Source|Caliber)/i
const SINGLE_DECISION = /(?:eventually|unify|only|finally)[^。！？；\n]{0,12}(?:decide|Conclusion|Plan|Caliber|version)|Final decision|Finalize|The final word/i
const SHARED_MUTABLE = /(?:same|share|public|same copy|same one|same batch)[^。！？；\n]{0,16}(?:File|configuration|ledger|Dataset|Directory|repository|database)|concurrent write|Write at the same time|write conflict|competition write/i
const SERIAL_DEPENDENCY = /(?:Based on|According to|dependency|continue|inheritance)[^。！？；\n]{0,20}(?:Previous step|One step forward|Previous article|Previousphase|upstream)|first[^。！？；\n]{0,30}(?:Again|then|Then)|gradually|in turn|in order|serial/i
const INDEPENDENT_PARALLEL = /(?:respectively|each|independent|Not mutually dependency|Parallel|multiplex|Split up|Carry out simultaneously|Each writes his own|Do not affect each other)/gi
const EXPLORATION_HEAVY = /(?:Massive|A lot|full amount|one by one|Traverse|scan|Search|Research|collect|Summary|Organize|Check All|item by item|Full database|Full catalog|Full read)/i

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function evidenceOf(text: string, regex: RegExp): string {
  const match = regex.exec(text)
  if (!match || typeof match[0] !== 'string') return ''
  return match[0].slice(0, 80)
}

function countIndependentHints(text: string): number {
  let count = 0
  INDEPENDENT_PARALLEL.lastIndex = 0
  while (INDEPENDENT_PARALLEL.exec(text) !== null && count < 4) count += 1
  return count
}

/**
 * Evaluate the independence of task text. The judgment is conservative: the degree of independence will be reduced only if there is a clear coupling signal;
 * Independence is increased only when explicit parallel/independent prompts are present. When there is no signal, it will be treated as "unknown" (no hard removal).
 */
export function assessIndependence(taskText: unknown): IndependenceAssessment {
  const text = textOf(taskText)
  if (text === '') {
    return {
      independent: false,
      couplingScore: 0,
      signals: [],
      explorationHeavy: false,
      reason: 'The task text is empty and independence cannot be determined; it is treated conservatively as a single channel.',
    }
  }

  const signals: CouplingSignal[] = []
  const chain = detectSequentialChainTask(text)
  if (chain.sequential) {
    signals.push({
      id: 'sequential-chain',
      label: 'sequential reasoning chain',
      weight: 3,
      evidence: chain.markers.slice(0, 3).join('、') || 'first...then/step by step/based on the previous step',
    })
  }
  const cross = evidenceOf(text, CROSS_SOURCE)
  if (cross) {
    signals.push({ id: 'cross-source-adjudication', label: 'Cross-source conflict resolution', weight: 3, evidence: cross })
  }
  const decision = evidenceOf(text, SINGLE_DECISION)
  if (decision) {
    signals.push({ id: 'single-decision', label: 'single final decision', weight: 3, evidence: decision })
  }
  const shared = evidenceOf(text, SHARED_MUTABLE)
  if (shared) {
    signals.push({ id: 'shared-mutable-state', label: 'Shared mutable state', weight: 3, evidence: shared })
  }
  if (!chain.sequential) {
    const serial = evidenceOf(text, SERIAL_DEPENDENCY)
    if (serial) {
      signals.push({ id: 'serial-dependency', label: 'serialdependency', weight: 1, evidence: serial })
    }
  }
  const independentHits = countIndependentHints(text)
  const explorationHeavy = EXPLORATION_HEAVY.test(text) || (text.length >= 240 && independentHits > 0)
  if (explorationHeavy) {
    signals.push({
      id: 'exploration-heavy',
      label: 'Large amount of exploration/retrieval/aggregation',
      weight: 0,
      evidence: 'Suitable for sending read-only reconnaissance first and sending back the refined briefing',
    })
  }
  const tiny = text.length < 120 && signals.every((item) => item.weight <= 0)
  if (tiny) {
    signals.push({ id: 'tiny-scope', label: 'Very simple action', weight: 1, evidence: 'task text is short and has no parallel/coupled signals' })
  }
  if (independentHits > 0 && !chain.sequential && !cross) {
    signals.push({
      id: 'independent-parallel',
      label: 'independent parallel',
      weight: -Math.min(independentHits, 2) * 2,
      evidence: `hit ${independentHits} parallel/independent prompts`,
    })
  }

  const rawScore = signals.reduce((sum, item) => sum + item.weight, 0)
  const couplingScore = Math.max(0, Math.min(10, rawScore))
  // Conservative: Only if there is a clear independent/parallel negative weight signal, it will be judged as "detachable"; if there is no signal, it will be treated as unknown.
  const independent = couplingScore < 3 && !chain.sequential && !cross && signals.some((item) => item.weight < 0)
  const reason = signals.length === 0
    ? 'Missing clearly coupled or independent signals; treated conservatively as a single channel and not forcibly split.'
    : `Signal:${signals.map((item) => `${item.label}(${item.weight >= 0 ? '+' : ''}${item.weight})`).join('、')};Coupling points ${couplingScore}/10。`

  return { independent, couplingScore, signals, explorationHeavy, reason }
}

/**
 * Determine the execution channel. Rules:
 *  - Strong coupling (chain/cross-source ruling/coupling score ≥ 5): the person in charge executes it personally (main compression) or only sends one person;
 *  - Medium coupling (3–4): only send one expert to complete the work in one go, and the intermediate conclusions will be written into the same product;
 *  - Independent (<3): can be split; when the amount of exploration is large, read-only reconnaissance is sent first and a refined briefing is sent back;
 *  - The number of people to be dispatched is ≤1: single-expert (not for the sake of gathering the number of people).
 */
export function decideDelegationStrategy(input: DelegationStrategyInput = {}): DelegationStrategy {
  const text = textOf(input.taskText)
  const memberCount = Number.isFinite(Number(input.memberCount)) ? Math.max(0, Math.floor(Number(input.memberCount))) : 0
  const taskEffort = typeof input.taskEffort === 'string' ? input.taskEffort : ''
  const assessment = assessIndependence(text)
  const strongCoupling = assessment.signals.some((item) => item.id === 'sequential-chain' || item.id === 'cross-source-adjudication')
  const independent = assessment.independent
  const lowEffort = taskEffort === 'low'
  let maxMembers = assessment.couplingScore >= 3 || strongCoupling ? 1 : Math.max(1, memberCount)

  let lane: ExecutionLane
  let contextMode: ContextMode
  if (lowEffort) {
    // Low/unconfiguration files are prohibited from sending in the platform rules; the strategy line must first say direct, and cannot teach splitting first.
    lane = 'leader-direct'
    contextMode = 'compressed-main'
    maxMembers = 1
  } else if (strongCoupling && (memberCount <= 1 || assessment.couplingScore >= 5)) {
    lane = 'leader-direct'
    contextMode = 'compressed-main'
  } else if (assessment.couplingScore >= 3) {
    lane = 'single-expert'
    contextMode = 'isolate'
  } else if (independent && memberCount > 1) {
    lane = 'split'
    contextMode = 'isolate'
  } else {
    lane = 'single-expert'
    contextMode = 'isolate'
  }

  let guidance: string
  if (lowEffort) {
    guidance = 'Low/unconfiguration file is prohibited from being dispatched: the person in charge will execute it personally (action="direct" hand over startPhases); if it is a self-configured complex file, it will be judged according to the actual file.'
  } else if (lane === 'leader-direct') {
    guidance = 'Strong coupling/single-threaded continuity: multiple people are prohibited and executed by the person in charge (action="direct" self-assessment file + startPhases). Key conclusions and accurate values are written into the same product.'
  } else if (lane === 'single-expert') {
    guidance = 'Single-channel completion: only send one person to complete it at one time, do not do it to make up for the number of people; intermediate conclusions and accurate values are written into the same product.'
  } else {
    guidance = 'Can be independently parallelized: split to multiple expert according to the minimalist principle; for re-exploration task, first send 1 read-only reconnaissance expert to return ≤800 words of accurate quotation briefing for reuse.'
  }
  const signalText = assessment.signals.length > 0
    ? assessment.signals.map((item) => item.label).join('、')
    : 'no clear signal'
  const promptLine = `【context strategy｜Independence${independent ? 'high' : 'low'}|Coupling ${assessment.couplingScore}/10｜${signalText}】${guidance}`
  return {
    lane,
    contextMode,
    independent,
    couplingScore: assessment.couplingScore,
    signals: assessment.signals,
    explorationHeavy: assessment.explorationHeavy,
    maxMembers,
    reason: assessment.reason,
    promptLine,
  }
}

/** Only render the judgment conclusion; do not repeat the judgment logic, and avoid two sets of calibers: prompt and gate. */
export function renderDelegationStrategyLine(strategy: DelegationStrategy | null | undefined): string {
  return strategy && typeof strategy.promptLine === 'string' ? strategy.promptLine : ''
}

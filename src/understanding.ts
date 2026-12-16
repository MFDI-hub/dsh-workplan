/**
 * Structured task understanding, department matching and anchor deviation check
 * (T10 / M1 + M2, 1.12.0).
 *
 * Why this module exists
 * ----------------------
 * Before 1.12.0 the planner was a single model call:
 *
 *     user task -> model -> JSON plan -> twelve-value enum check -> dispatch
 *
 * `validatePlan` only asked "is `department` one of the twelve keys?". It had no
 * access to the user's original words, no notion of what a department can do,
 * and no way to notice that a subtask had drifted away from the request. The T4
 * diagnosis proved the consequence with a counter-example: a picture-book task
 * carrying a penetration-testing subtask still validated `ok:true`.
 *
 * This module adds the three deterministic stages the acceptance criterion asks
 * for, *after* the model produces its plan and *before* anything is dispatched:
 *
 *   1. extract  — pull hard requirements out of the user's own text
 *                 (versions, counts, dates, paths, ids, numeric bounds,
 *                 explicit negations, pronoun references, contradictions);
 *   2. match    — score every subtask against the department capability
 *                 catalog and explain the score with the exact keywords hit;
 *   3. check    — compare the plan (and the model's own restatement) against the
 *                 read-only anchor, and report every dropped hard element.
 *
 * Almost everything here is pure: no model call, no network, no filesystem.
 * The audit functions always produce the same result for the same inputs,
 * which makes them reproducible and unit-testable. A model-based reviewer
 * would be *another* opinion, not evidence — so it is deliberately not part
 * of this path.
 *
 * The one deliberate exception is the clarify gate (auditClarifyNeed): it
 * keeps a small in-memory round counter per session with a wall-clock TTL so
 * the gate cannot ask the user the same class of question forever (see
 * CLARIFY_GATE_MAX_ROUNDS below). The audit stages themselves stay pure.
 *
 * Failure policy (why not everything blocks)
 * ------------------------------------------
 * A false rejection is worse than a warning: it turns a valid task into a
 * degraded plan. Only contradictions strong enough to be wrong in any reading
 * are blocking:
 *
 *   - a hard anchor (version / date / count / path / id / numeric bound) that
 *     exists in the user text but appears nowhere in the plan;
 *   - a subtask assigned to a guarded department (security/legal/finance/
 *     operations) whose domain vocabulary appears only in the subtask and never
 *     in the user's request, with no shared content token at all.
 *
 * Pronouns without context and contradictory requirements are reported as
 * warnings, never as silent passes: the plan message tells the main Agent to
 * clarify before dispatch. All thresholds are named constants so a test can pin
 * them instead of relying on prose.
 */

import { createHash } from 'node:crypto'
// [3.5.1] continues short word recognition (pure function, see plan-policy.ts): used to leave a mark on "short word anchoring".
import { isContinuationOnly } from './plan-policy.js'

import {
  DEPARTMENT_CAPABILITIES,
  DEPARTMENT_INTRUSION_GUARDED,
  departmentCapability,
  keywordHit,
  matchDepartmentKeywords,
  scoreDepartments,
  type DepartmentCapability,
} from './departments.js'

export const UNDERSTANDING_AUDIT_VERSION = 1

/** Same cap the planner prompt uses for the task text. */
export const MAX_TASK_ANCHOR_CHARS = 16000
/** Enough to cover a dense six-part request without turning the audit into a dump. */
export const MAX_TASK_ELEMENTS = 40
/** A plan with more subtasks than this cannot exist (`MAX_SUBTASKS`), kept local to avoid a cycle. */
export const MAX_AUDITED_SUBTASKS = 15

/**
 * A mismatch is blocking when the chosen department has zero supporting
 * keywords and another department has at least this many. Three is high enough
 * that a single incidental word cannot trigger it.
 */
export const MISMATCH_BLOCKING_SCORE = 3

/**
 * [P0-1] Domain coverage threshold.
 *
 * The MS2 run (2026-11-03) measured 11/29 required departments present: plans
 * silently dropped whole domains (design/legal/security/devops) the user's own
 * request names. A single incidental keyword is not evidence of a domain, so a
 * department counts as *implied by the request* only when at least two of its
 * catalogue keywords occur in the user text. Named so tests pin it.
 */
export const REQUIRED_DEPARTMENT_MIN_HITS = 2

/**
 * Wording that turns a missing department into a deliberate exclusion. The plan
 * must say "Not to arrange <department>: reason" in taskUnderstanding.assumptions; silence is
 * what the gate rejects.
 */
export const DEPARTMENT_EXCLUSION_CUES = /(?:No arrangement|No need|Not involved|Not involved|exclude|Does not contain|No need|Noenable)/

/** Hard anchors are the only elements that can fail a plan by themselves. */
export type TaskElementKind =
  | 'version'
  | 'date'
  | 'count'
  | 'path'
  | 'id'
  | 'quantity'
  | 'negation'

export interface TaskElement {
  kind: TaskElementKind
  /** The literal requirement, normalised only for whitespace. */
  value: string
  /** Surrounding clause, for a human reading the audit. */
  evidence: string
  /** Whether dropping this element is a blocking deviation. */
  hard: boolean
}

export interface TaskReference {
  token: string
  /**
   * `context` = an antecedent for this token was actually found in the recent
   * conversation and quoted in `antecedent`; `task-text` = the referent was
   * named in the user's own task text (the pronoun's sentence, or the sentence
   * right before it); `inline-noun` = e.g. "This plugin"; `none` = still ambiguous.
   */
  resolvedBy: 'context' | 'task-text' | 'inline-noun' | 'none'
  resolved: boolean
  /** The noun phrase (from the conversation or the task text) the token points at. */
  antecedent?: string
  evidence: string
}

export interface TaskConflict {
  kind: 'default-state' | 'scope' | 'polarity' | 'value'
  a: string
  b: string
  reason: string
}

export interface TaskElements {
  textLength: number
  elements: TaskElement[]
  hardCount: number
  references: TaskReference[]
  conflicts: TaskConflict[]
  /** Soft deliverable clauses (`delivery/output/output/release...`), reported but not blocking. */
  deliverableClauses: string[]
}

export interface DepartmentAssignment {
  subtaskId: string
  department: string
  departmentLabel: string
  score: number
  matched: string[]
  /** Chosen department's keywords that also occur in the user's own request. */
  anchorMatched: string[]
  bestAlternative: { id: string; zh: string; score: number; matched: string[] } | null
  /** Set when the department is guarded and its vocabulary is absent from the request. */
  intrusion: boolean
  verdict: 'fit' | 'weak' | 'mismatch'
  reason: string
  /** What the model said about its choice, when the planner emitted the field. */
  declaredRationale: string
}

/** One department the user's request implies, with the evidence words. */
export interface DepartmentCoverageEntry {
  department: string
  departmentLabel: string
  hits: string[]
}

export interface TaskAnchor {
  text: string
  sha256: string
  length: number
  sourceMessageIds: string[]
  /**
   * [3.5.1] Whether the anchor point "is composed only of continuation short words" (such as "retry" and "continue").
   * The real task anchor point is always false / undefined; it is only used to leave a mark on "short words become anchors",
   * It is convenient for runtime and delivery gates to identify "this plan actually does not have the original text of task to rely on."
   */
  continuationOnly?: boolean
}

export interface UnderstandingAudit {
  version: number
  /** `null` for legacy plans / replays without the original request. */
  anchor: TaskAnchor | null
  stage1: {
    elements: TaskElement[]
    hardCount: number
    references: TaskReference[]
    conflicts: TaskConflict[]
    deliverableClauses: string[]
  }
  stage2: {
    assignments: DepartmentAssignment[]
    departmentsUsed: string[]
    mismatches: string[]
    /** Departments the user's own request implies (>= REQUIRED_DEPARTMENT_MIN_HITS keywords). */
    requiredDepartments: DepartmentCoverageEntry[]
    /** Implied departments with no subtask and no stated exclusion — the U3 gap. */
    missingDepartments: DepartmentCoverageEntry[]
    /** Implied departments that the plan deliberately excluded, with the stated reason. */
    excludedDepartments: Array<DepartmentCoverageEntry & { reason: string }>
  }
  stage3: {
    verdict: 'aligned' | 'deviation' | 'needs-clarification' | 'needs-context' | 'degraded'
    rewritten: boolean
    summaryCoverage: number
    droppedFromSummary: string[]
    missingHardAnchors: string[]
    missingDeliverables: string[]
    reasons: string[]
  }
}

export interface PlanAuditContext {
  taskText?: string
  conversationContext?: string
  sourceMessageIds?: string[]
  /** `false` downgrades every blocking error to a warning (rollback switch). */
  strict?: boolean
  /**
   * [3.0.2] clarifies that the gate round count is isolated by session: when the caller passes sessionId,
   * The upper limit/self-healing is calculated independently according to the session; the default falls back to the shared default key.
   */
  sessionId?: string
}

export interface PlanContextValidation {
  ok: boolean
  errors: string[]
  warnings: string[]
  audit: UnderstandingAudit
}

const NEGATION_PATTERN = /(?:Don't|prohibited|Not allowed|strictly prohibited|Can't|No|Never|avoid)\s*([^\s，。；、,.;:!?！？\n]{1,28})/g
const QUANTITY_PATTERN = /(?:most|at least|no more than|cannot exceed|upper limit|lower limit|Must|can only|only allowed|only)\s*([^，。；;!?！？\n]{1,40})/g
const HARD_QUANTITY_PREFIX = /^(?:most|at least|no more than|cannot exceed|upper limit|lower limit)/

/**
 * Normalise for "does the plan still mention this literal" checks. It strips
 * whitespace and punctuation only — never Chinese characters, digits or latin
 * letters — so a match cannot be manufactured by dropping content.
 */
export function normalizeForMatch(value: unknown): string {
  return String(value ?? '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[％]/g, '%')
    .replace(/[，。；、！？"'“”‘’（）()【】\[\]<>《》]/g, '')
    .toLowerCase()
}

function clauseOf(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 36)
  const end = Math.min(text.length, index + length + 36)
  return text.slice(start, end).replace(/\s+/g, ' ').trim()
}

function pushElement(target: TaskElement[], seen: Set<string>, element: TaskElement): void {
  const key = `${element.kind}|${normalizeForMatch(element.value)}`
  if (!element.value || seen.has(key)) return
  seen.add(key)
  target.push(element)
}

function collectMatches(
  text: string,
  pattern: RegExp,
  make: (match: RegExpExecArray) => TaskElement | null,
): TaskElement[] {
  const found: TaskElement[] = []
  const seen = new Set<string>()
  // A local clone keeps the shared literal's lastIndex from leaking between calls.
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    const element = make(match)
    if (element) pushElement(found, seen, element)
    if (match.index === regex.lastIndex) regex.lastIndex += 1
  }
  return found
}

function splitClauses(text: string): string[] {
  return text
    .split(/[。；;\n！!？?]+/)
    .map((clause) => clause.trim())
    .filter((clause) => clause.length > 0)
}

function cjkBigrams(text: string): Set<string> {
  const clean = String(text ?? '').replace(/[^\u4e00-\u9fff]+/g, ' ')
  const bigrams = new Set<string>()
  for (const run of clean.split(/\s+/)) {
    for (let i = 0; i + 2 <= run.length; i += 1) {
      bigrams.add(run.slice(i, i + 2))
    }
  }
  return bigrams
}

const STOP_BIGRAMS = new Set([
  'yes', 'us', 'you', 'them', 'this', 'that', 'these', 'those', 'one', 'Already',
  'OK', 'need', 'Must', 'should', 'carry out', 'and', 'or', 'But', 'because', 'So',
  'if', 'No', 'No', 'That’s it', 'Pass', 'for', 'time', 'Now', 'question', 'request',
  'here', 'there', 'At the same time', 'and', 'and', 'Also', 'All', 'all', 'any', 'Others',
])

function contentBigrams(text: string): Set<string> {
  const result = new Set<string>()
  for (const bigram of cjkBigrams(text)) {
    if (!STOP_BIGRAMS.has(bigram)) result.add(bigram)
  }
  return result
}

function intersectionSize(a: Set<string>, b: Set<string>): number {
  let count = 0
  for (const value of a) if (b.has(value)) count += 1
  return count
}

const SELF_CONTAINED_REFERENCE = /^(?:this|that|the|above|The foregoing|these|those|Previous item|Previous item|former|latter)/

/**
 * Extract hard requirements and ambiguity signals from the user's own words.
 *
 * Deliberately literal: no stemming, no synonyms, no model. The cost is that a
 * heavily paraphrased plan may look lossy; the benefit is that every finding can
 * be checked by searching the two strings involved.
 */
export function extractTaskElements(taskText: unknown): TaskElements {
  const text = typeof taskText === 'string' ? taskText.trim() : ''
  const elements: TaskElement[] = []
  const seen = new Set<string>()

  // Order matters: `MAX_TASK_ELEMENTS` keeps the highest-signal kinds first.
  for (const element of collectMatches(text, /\bv?(\d+\.\d+(?:\.\d+)?)\b/g, (match) => ({
    kind: 'version' as const,
    value: match[0].replace(/^v/i, ''),
    evidence: clauseOf(text, match.index, match[0].length),
    hard: true,
  }))) pushElement(elements, seen, element)

  for (const element of collectMatches(text, /\b(?:20\d{2})[-/year.]\d{1,2}(?:[-/month.]\d{1,2}day?)?/g, (match) => ({
    kind: 'date' as const,
    value: match[0],
    evidence: clauseOf(text, match.index, match[0].length),
    hard: true,
  }))) pushElement(elements, seen, element)

  for (const element of collectMatches(text, /\b\d{1,2}month\d{1,2}day/g, (match) => ({
    kind: 'date' as const,
    value: match[0],
    evidence: clauseOf(text, match.index, match[0].length),
    hard: true,
  }))) pushElement(elements, seen, element)

  for (const element of collectMatches(
    text,
    /\b(?:T|D|U|S|Q|P|E|R|C|M|H|W|XB)-?\d{1,3}\b/g,
    (match) => ({
      kind: 'id' as const,
      value: match[0],
      evidence: clauseOf(text, match.index, match[0].length),
      hard: true,
    }),
  )) pushElement(elements, seen, element)

  for (const element of collectMatches(
    text,
    /[A-Za-z0-9_./-]+\.(?:ts|tsx|js|mjs|cjs|json|md|yml|yaml|patch|log|csv|py|html|css|svg|tgz)\b/g,
    (match) => ({
      kind: 'path' as const,
      value: match[0],
      evidence: clauseOf(text, match.index, match[0].length),
      hard: true,
    }),
  )) pushElement(elements, seen, element)

  for (const element of collectMatches(
    text,
    /\b\d+(?:\.\d+)?\s*(?:a|page|Article|item|times|portion|Zhang|Taiwan|man day|people|day|hours|minutes|seconds|word|%|million|billion|KB|MB|GB)/gi,
    (match) => ({
      kind: 'count' as const,
      value: match[0].replace(/\s+/g, ''),
      evidence: clauseOf(text, match.index, match[0].length),
      hard: true,
    }),
  )) pushElement(elements, seen, element)

  for (const element of collectMatches(text, QUANTITY_PATTERN, (match) => {
    const head = match[0]
    return {
      kind: 'quantity' as const,
      value: head.replace(/\s+/g, ''),
      evidence: clauseOf(text, match.index, match[0].length),
      hard: HARD_QUANTITY_PREFIX.test(head),
    }
  })) pushElement(elements, seen, element)

  /*
   * [3.4.0][Prevention of deviation and root cause] It is explicitly prohibited/not allowed to upgrade negative constraints to hard anchor points (hard: true):
   * Previously, All negation was marked as hard: false, which caused "Do not modify business code / prohibit Delete database" to be
   * The planner still decides verdict='aligned' when discarding the entire line. Below elementPresent has added synonymous verb stripping and
   * Negative polarity check, legal rewriting (such as "Do not modify the business code" → "Do not modify the business code") will not cause false positives.
   */
  const HARD_NEGATION_HEAD = /^(?:Don't|prohibited|Not allowed|strictly prohibited|Can't|No|Never|not allowed)/
  for (const element of collectMatches(text, NEGATION_PATTERN, (match) => {
    const target = String(match[1] ?? '').trim()
    return {
      kind: 'negation' as const,
      value: `Prohibited:${target}`,
      evidence: clauseOf(text, match.index, match[0].length),
      hard: HARD_NEGATION_HEAD.test(match[0]) && target.length >= 2,
    }
  })) pushElement(elements, seen, element)

  const deliverableClauses = splitClauses(text)
    .filter((clause) => /(?:Delivery|output|output|release|provide|generate|given)/.test(clause))
    .slice(0, 10)

  return {
    textLength: text.length,
    elements: elements.slice(0, MAX_TASK_ELEMENTS),
    hardCount: elements.filter((element) => element.hard).length,
    references: extractReferences(text),
    conflicts: extractConflicts(text),
    deliverableClauses,
  }
}

function extractReferences(text: string): TaskReference[] {
  if (!text) return []
  const references: TaskReference[] = []
  const seen = new Set<string>()
  const inlineTokens = ['this', 'that', 'the', 'above', 'The foregoing', 'these', 'those', 'Previous item', 'Previous item', 'former', 'latter']
  for (const token of inlineTokens) {
    let index = text.indexOf(token)
    while (index >= 0) {
      const before = text[index - 1] ?? ''
      if (before === 'its') {
        index = text.indexOf(token, index + token.length)
        continue
      }
      if (!seen.has(token)) {
        const after = text.slice(index + token.length, index + token.length + 6)
        /*
         * "should" is also a modal ("what to do"), which is not a reference at all.
         * Skipping it keeps a real task from being blocked by a false pronoun
         * while "this module" still resolves inline.
         */
        if (token === 'the' && /^(?:How|how|how|Whether|do|No|Should)/.test(after)) {
          index = text.indexOf(token, index + token.length)
          continue
        }
        seen.add(token)
        const selfContained = SELF_CONTAINED_REFERENCE.test(token) && /^[\u4e00-\u9fff]{2}/.test(after)
        references.push({
          token,
          resolvedBy: selfContained ? 'inline-noun' : 'none',
          resolved: selfContained,
          evidence: clauseOf(text, index, token.length),
        })
      }
      index = text.indexOf(token, index + token.length)
    }
  }
  // Bare "it" is the real ambiguity: it can only be resolved by context.
  for (let index = text.indexOf('it'); index >= 0; index = text.indexOf('it', index + 1)) {
    const before = text[index - 1] ?? ''
    if (before === 'its') continue
    if (!seen.has('it')) {
      seen.add('it')
      references.push({
        token: 'it',
        resolvedBy: 'none',
        resolved: false,
        evidence: clauseOf(text, index, 1),
      })
    }
  }
  /*
   * [P0-2] Option letters are references only when a choice cue selects one.
   *
   * The old rule fired on any A-D letter as soon as the text said suggestion/plan
   * anywhere: MS2 case T05-04 ("A/B probe...recommended to move in") was blocked as an unresolved
   * pronoun it never contained, and Markdown list markers "A." would do the
   * same. A letter now counts only when it directly follows a selection verb,
   * which is the only structure that can actually mean "choose this option".
   */
  const option = /(?:choose|Options|Plan|Optional|Suggestions|adopt|press)\s*(?:use\s*)?([A-D])(?![A-Za-z\/])/.exec(text)
  if (option && !seen.has(option[1])) {
    seen.add(option[1])
    references.push({
      token: option[1],
      resolvedBy: 'none',
      resolved: false,
      evidence: clauseOf(text, option.index, option[0].length),
    })
  }
  return references
}

/**
 * [P0-2] Pronoun antecedent extraction.
 *
 * Before this, any non-empty conversation turned every pronoun into
 * `resolvedBy: 'context'` — the audit claimed "it was resolved" even when the
 * context was "how far has it progressed" or talked about something else entirely, so a
 * plan could be dispatched on a guess. Resolution now requires an actual noun
 * phrase in the recent conversation:
 *
 *   - a cue (`user...:` / `use` / `target` / `put`...) followed by the phrase, or
 *   - a topic sentence (`We were chatting...`, `Discussed...`);
 *
 * `question` / `this`...) are refused,
 * so an empty promise cannot be manufactured. When nothing qualifies the
 * reference stays unresolved and the plan is blocked as `needs-context`
 * (strict mode) or recorded as a warning (rollback switch).
 */
const ANTECEDENT_CUES = [
  /(?:^|[：:。；;\n])\s*(?:User|demand|task|request|target|object)?\s*(?:last round|Previous article|Just now|before|front)?\s*[Talk about mentioning]:?\s*/g,
  /(?:Use|Target|About|around|involving|Transformation|Modify|adjust|Optimize|Repair|Process|put|will|Yes)\s*/g,
  /(?:and|with|Same|follow)\s*[\u4e00-\u9fffA-Za-z0-9_\-\.]{2,12}?(?:Related|related to|related)/g,
  // Options: "Given Plan A (...) and Plan B (only running increments)", "We are talking about X"/"Discussed X".
  /(?:Chatting|talk to|discussed|Discussed|talked about|mentioned|list|provide|given|Optional)\s*/g,
]
const FUNCTION_WORD_ONLY = /^(?:That|this|some|a|Bit|times|like|inside|side|noodles|in|on|down|us|you|them|it|him|her|Yes|of|Got it|in|Yes|do|dry|do|do|look|say|ask|chat|discuss|things|something|question|content|Function|something|part|that piece|this piece)+$/
const ANTECEDENT_MAX_LENGTH = 12

export interface AntecedentResult {
  /** The noun phrase the pronoun points at. */
  antecedent: string
  /** The conversation snippet the phrase was taken from. */
  source: string
}

/** Refuse function-word-only fragments: they carry no referent. */
function isMeaningfulAntecedent(candidate: string): boolean {
  const value = candidate.trim()
  if (value.length < 2 || value.length > ANTECEDENT_MAX_LENGTH) return false
  // An option label ("Option A") is a referent: it points at a lettered choice.
  if (/^[A-D](?:Plan|Options)$/.test(value)) return true
  /*
   * A pronoun is not its own antecedent: "change it" leaves "it" behind at the
   * start of the clause, and accepting that would resolve it to itself.
   */
  if (/^(?:it|him|her|this|That|its)(?:them)?$/.test(value) || /^(?:it|him|her|this|That|its)/.test(value)) return false
  if (!/[\u4e00-\u9fffA-Za-z]/.test(value)) return false
  return !FUNCTION_WORD_ONLY.test(value)
}

/**
 * Find the phrase a pronoun points at in the recent conversation.
 *
 * Returns `null` — never a fabricated phrase — when the conversation names no
 * candidate. Callers must treat `null` as "still ambiguous".
 */
export function resolvePronounAntecedent(token: string, conversationContext: string): AntecedentResult | null {
  const text = String(conversationContext ?? '').trim()
  if (!text || text.length > 20000) return null
  for (const pattern of ANTECEDENT_CUES) {
    pattern.lastIndex = 0
    for (const match of text.matchAll(pattern)) {
      const start = (match.index ?? 0) + match[0].length
      const found = antecedentAfterCue(text, start)
      if (found) return found
    }
  }
  return null
}

/**
 * [T3] Resolve a pronoun from the task text itself, in the sentence that holds
 * it or the sentence immediately before it.
 *
 * MS2 T05-08 read "...159667 Industrial Machinery ETF Cathay Pacific, all next month...? After accurate prediction...tell me, it will be every day..."
 * — the name sits in the PREVIOUS sentence while the pronoun's own sentence is
 * pure prose, so conversation-only resolution rejected the task as "no
 * antecedent". A name the user wrote in the task is the strongest possible
 * antecedent, so the task text is searched too:
 *
 *   1. the current sentence, before the pronoun;
 *   2. only if that has no referent, the sentence right before it.
 *
 * Only explicit referents qualify: a quoted name, or an identifier-like span
 * ("159667 Industrial Machinery ETF Cathay"/「159667」/「dsh-workplan」) — the boundaries a reader
 * would use. Ordinary prose never qualifies, so a pronoun with no real referent
 * still blocks (`needs-context`) instead of being resolved to filler.
 *
 * The scope is deliberately narrow: reaching further produced wrong antecedents
 * in replay ("...it went up yesterday" taken as a name). A blocked plan is recoverable; a plan
 * dispatched on a guessed referent is not.
 */
const INLINE_SENTENCE_BOUNDARY = /[。！？!?\n]/
const INLINE_NAME_CHAR = /[\u4e00-\u9fffA-Za-z0-9._-]/
const INLINE_ENTITY_STOP = new Set('\u7684\u662f\u4e86\u5728\u6709\u6211\u4f60\u4ed6\u5979\u5b83\u4eec\u8fd9\u90a3\u5417\u5462\u5427\u554a\u5440\u5c31\u90fd\u4e5f\u8fd8\u53c8\u5f88\u592a\u66f4\u6700\u628a\u88ab\u8ba9\u7ed9\u4ece\u5230\u4e0e\u548c\u53ca\u6216\u800c\u4f46\u5374\u5219\u5176\u8be5\u6b64\u6bcf\u5404\u4e48\u600e\u5982\u4f55\u8d70\u6da8\u8dcc\u4e70\u5356\u52a0\u51cf\u770b\u597d'.split(''))
const LEADING_REQUEST = /^(?:Take a look|Take a look|take a look|help me|help|trouble|give me|us|Must|need|want|Follow|Recommended|analysis|Prejudgment|Forecast|Research|Introduction|Talk about it|tell|Check it out|Check|Contrast|compare|About|Target|please|me|you|think|want|put|will|Yes)\s*/

function isInlineSentenceBoundary(char: string | undefined): boolean {
  return !!char && INLINE_SENTENCE_BOUNDARY.test(char)
}

function isInlineNameChar(char: string | undefined): boolean {
  return !!char && INLINE_NAME_CHAR.test(char)
}

/** Drop request lead-ins so "I follow 159667..." reads as the name, not the sentence. */
function stripRequestPrefixes(fragment: string): string {
  let value = fragment
  for (let round = 0; round < 3; round += 1) {
    const next = value.replace(LEADING_REQUEST, '')
    if (next === value) break
    value = next
  }
  return value.trim()
}

/**
 * Is this span an explicit referent rather than a piece of prose?
 *
 * An explicit referent carries an identifier signal (a 4+ digit code such as
 * 159667, or a Latin run such as ETF / dsh-workplan) and contains no function
 * word. That keeps "159667 Industrial Machinery ETF Cathay" and drops "It is the fund I focus on."
 * Dates (such as "November" or a year like "2026") and bare numbers are not referents.
 */
function isExplicitEntityToken(value: string): boolean {
  const token = value.trim()
  if (token.length < 2 || token.length > 24) return false
  if (/^(?:it|him|her|its)(?:them)?$/.test(token)) return false
  if (/^\d{1,4}(?:year|month|day|No.)/.test(token)) return false
  if (/^\d{1,2}$/.test(token)) return false
  // A bare instrument category names a class, not one instrument.
  if (/^(?:ETF|LOF|QDII|Ashares|Hong Kong stocks|US stocks)$/.test(token)) return false
  const hasCode = /\d{4,}/.test(token)
  const hasLatin = /[A-Za-z]{2,}/.test(token)
  const mixedSignal = /[A-Za-z]\d|\d[A-Za-z]/.test(token)
  if (!hasCode && !hasLatin && !mixedSignal) return false
  for (const char of token) {
    if (INLINE_ENTITY_STOP.has(char)) return false
  }
  return !FUNCTION_WORD_ONLY.test(token)
}

/**
 * Take the explicit referent out of one punctuation/space-delimited fragment.
 *
 * A clean fragment is kept whole; otherwise the identifier and the name
 * characters attached to it are cut out, stopping at the first function word
 * or verb ("159667 Industrial Machine ETF Cathay is my focus..." -> "159667 Industrial Machine ETF Cathay").
 */
function inlineEntityCore(fragment: string): string | null {
  const raw = stripRequestPrefixes(fragment).replace(/[。！？!?…]+$/, '').trim()
  if (!raw) return null
  if (isExplicitEntityToken(raw)) return raw
  const anchor = /\d{2,}|[A-Za-z]{2,}/.exec(raw)
  if (!anchor) return null
  let start = anchor.index
  while (start > 0 && isInlineNameChar(raw[start - 1]) && !INLINE_ENTITY_STOP.has(raw[start - 1])) start -= 1
  let end = anchor.index + anchor[0].length
  while (end < raw.length && isInlineNameChar(raw[end]) && !INLINE_ENTITY_STOP.has(raw[end])) end += 1
  const value = raw.slice(start, end).replace(/[.\-_]+$/, '').trim()
  return isExplicitEntityToken(value) ? value : null
}

/** Find the last explicit referent inside one sentence span. */
function findExplicitEntity(span: string): AntecedentResult | null {
  const text = span.trim()
  if (!text) return null
  const quoted = [...text.matchAll(/[「『“"《]([^」』”"》\n]{2,24})[」』”"》]/g)]
  for (let i = quoted.length - 1; i >= 0; i -= 1) {
    const value = quoted[i][1].trim()
    if (isExplicitEntityToken(value)) return { antecedent: value, source: text.slice(-80) }
  }
  const fragments = text.split(/[，,、；;：:\s]+/)
  for (let i = fragments.length - 1; i >= 0; i -= 1) {
    const value = inlineEntityCore(fragments[i])
    if (value) return { antecedent: value, source: text.slice(-80) }
  }
  return null
}

/** Bounds of the sentence around `index`, plus the sentence immediately before. */
function inlineSentenceBounds(text: string, index: number): { start: number; prevStart: number; prevEnd: number } {
  let start = 0
  for (let i = index - 1; i >= 0; i -= 1) {
    if (isInlineSentenceBoundary(text[i])) {
      start = i + 1
      break
    }
  }
  let prevEnd = start
  while (prevEnd > 0 && isInlineSentenceBoundary(text[prevEnd - 1])) prevEnd -= 1
  let prevStart = 0
  for (let i = prevEnd - 1; i >= 0; i -= 1) {
    if (isInlineSentenceBoundary(text[i])) {
      prevStart = i + 1
      break
    }
  }
  return { start, prevStart, prevEnd }
}

/** "OTHER" is a word, not a pronoun: skip it and use the real occurrence. */
function lastInlineReferenceIndex(text: string, token: string): number {
  let index = text.lastIndexOf(token)
  while (index > 0 && token === 'it' && text[index - 1] === 'its') {
    index = text.lastIndexOf(token, index - 1)
  }
  return index
}

export function resolvePronounAntecedentInline(token: string, taskText: string): AntecedentResult | null {
  const text = String(taskText ?? '')
  if (!text || text.length > MAX_TASK_ANCHOR_CHARS) return null
  const index = lastInlineReferenceIndex(text, token)
  if (index <= 0) return null
  const bounds = inlineSentenceBounds(text, index)
  const current = findExplicitEntity(text.slice(bounds.start, index))
  if (current) return current
  if (bounds.prevEnd > bounds.prevStart) {
    const previous = findExplicitEntity(text.slice(bounds.prevStart, bounds.prevEnd))
    if (previous) return previous
  }
  return null
}

/**
 * [P0-2c] Decide whether a task is missing information the user must supply.
 *
 * MS2's four clarify cases (T05-04/09/13/20) were planned and dispatched anyway.
 * Each failed for a *checkable* reason, so each gets a deterministic rule instead
 * of a vibe:
 *
 *  C1 bare agreement — the text is an answer to a question the model never saw
 *     ("agree to transfer") and carries an identifier it never defines (R-W5-01).
 *  C2 dangling artifact — an internal reference (T4 draft, W5) that is not defined
 *     in the task and not present in the conversation.
 *  C3 missing target — a forecast/trend request with no identifiable subject
 *     ("Accurately predict detailed and specific trends for the entire month of November": which instrument? which year?).
 *  C4 missing UI object — a display change (collapse/Expand/button...) that names no surface
 *     (left column/screenshot/plugin...), so any implementation would be a guess.
 */
function auditClarifyNeedRules(
  taskText: unknown,
  conversationContext = '',
): { needed: boolean; rule: string; reason: string; question: string } {
  const text = String(taskText ?? '').trim()
  const conversation = String(conversationContext ?? '')
  if (!text) return { needed: false, rule: '', reason: '', question: '' }
  const both = text + '\n' + conversation

  const AGREEMENT = /(?:^|[。；;！!\n])\s*(?:Agree|Agree|OK|OK|No problem|Just press|As you said|Confirm)/
  // No trailing \b: a CJK char is a non-word char, so "T4 draft" has no word
  // boundary after manuscript and the id would silently never match.
  const DANGLING_ID = /(?:R-[A-Z]{1,4}-\d{1,4}|W\d{1,3}\b|T\d{1,3}\s*draft)/
  /*
   * [3.2.7][P1] C1 is only triggered when "there is indeed an incomprehensible number" or "there is no context at all".
   * The old implementation also counts `text.length <= 24`: the sentence "agree to move in" even if the previous sentence is exactly
   * "Should you change the red circle to defaultCollapse?", it will also be judged as missing the above and ask a round of questions - the user is forced
   * To reiterate, strict mode cannot be planned because of this. The copywriting of reason has also been changed to be consistent with the real reason.
   * (The old copy falsely claimed in either case that "numbers were quoted").
   */
  const agreementDangling = DANGLING_ID.test(text) && !DANGLING_ID.test(conversation)
  const noContextAtAll = conversation.trim() === ''
  if (AGREEMENT.test(text) && (agreementDangling || (noContextAtAll && text.length <= 24))) {
    return {
      needed: true,
      rule: 'C1',
      reason: agreementDangling
        ? 'task is just a statement on the above issue, and quotes a number that is not defined in task, which is missing the above'
        : 'task is just a statement on the above issue, but there is no identifiable above.',
      question: 'Which question are you answering with this sentence? Please explain clearly the above question or the specific person you want to "agree/move in".',
    }
  }
  const dangling = text.match(DANGLING_ID)
  if (dangling && !conversation.includes(dangling[0])) {
    return {
      needed: true,
      rule: 'C2',
      reason: 'task quoted "' + dangling[0] + '"This internal number/draft, but the original text of task does not define it and cannot be found above.',
      question: '「' + dangling[0] + '"What does it mean?" Please give the file path, link or paste the content.',
    }
  }
  const FORECAST = /(Forecast|Prejudgment|trend|ups and downs|Quotes)/
  const MARKET_FORECAST_CUE = /(trend|ups and downs|Quotes|stock price|Market|index|fund|stocks|ETF|LOF|plate|Open|close|point|Ashares|Hong Kong stocks|US stocks)/i
  const NON_MARKET_SUBJECT = /(?:Industry|market|technology|Business|Project|Construction period|Progress|traffic|Sales volume|Revenue|growth|Performance|Load|Trend|risk|Cost|income|population|weather|temperature)/
  const SUBJECT = /(?:\d{6}|[A-Z]{2,}\d+|[「『“"《][^」』”"》]{2,20}[」』”"》])/
  /*
   * [3.2.7][P1] The name of the Chinese object is also a "recognizable object".
   * At the same time, avoid misjudging non-market information such as "analyzing industry development trends" and "forecasting project duration" into missing stock codes.
   */
  const SUBJECT_CJK = /(?:[\u4e00-\u9fff]{3,10})(?=(?:next month|next week|tomorrow|Market outlook|future|this month)?of?(?:trend|ups and downs|Quotes|performance))/u
  const FORECAST_VERB_ONLY = /^(?:Forecast|Prejudgment|analysis|judge|Research)(?:For a moment|down|a wave)?$/
  const cjkHit = text.match(SUBJECT_CJK)?.[0] ?? ''
  // The missing subject may already be named in the conversation ("How is it going" after
  // the user quoted a ticker). Only the task's own words make it a forecast request.
  const isGenericNonMarket = !MARKET_FORECAST_CUE.test(text) && NON_MARKET_SUBJECT.test(text)
  if (FORECAST.test(text) && !isGenericNonMarket && !SUBJECT.test(both) && (!cjkHit || FORECAST_VERB_ONLY.test(cjkHit))) {
    return {
      needed: true,
      rule: 'C3',
      reason: 'It is required to predict the trend, but there is no identifiable target (stock code/name) in task, there is no year, and key input is missing.',
      question: 'Which underlying (stock code or name) do you want to predict? Which time period are you looking at?',
    }
  }
  const UI_VERB = /(collapse|Expand|button|Show|Layout|style|Color|sort|pin to top|Collapse)/
  // red circle/red box/circle name a surface the same way screenshot does: the user has pointed at
  // something concrete. Without them "Change the red circle to defaultCollapse" was C4-blocked even
  // though the sentence is unambiguous (caught by department-fit.test.ts).
  const UI_OBJECT = /(left column|right column|sidebar|sidebar|panel|conversationbox|Pop-up window|menu|toolbar|Page|screenshot|draw circles|red circle|red frame|Circle|plugin|top bar|bottom bar|task progress)/
  // Same rule as C3: "Change it to defaultCollapse" is not missing a surface when the previous
  // turn said "The step-by-step progress in the red circle in the screenshot". The verb must be in the task, the object may
  // come from either side (plan-anchor.test.ts 'strict mode blocks…' covers this).
  if (UI_VERB.test(text) && !UI_OBJECT.test(both)) {
    return {
      needed: true,
      rule: 'C4',
      reason: 'Requested to change the interface Show, but did not explain which interface/section to change, and lack of referent object',
      question: 'Which interface/section do you want to change? (For example, left column, task progresspanel, a certain button; screenshots are better)',
    }
  }
  return { needed: false, rule: '', reason: '', question: '' }
}

/* ------------------------------------------------------------------------ */
/* [3.0.2] clarifies the upper limit of gate rounds: the same session continues to ask CLARIFY_GATE_MAX_ROUNDS and is released after the round      */
/* ------------------------------------------------------------------------ */

/**
 * [3.0.2] The same session can initiate at most CLARIFY_GATE_MAX_ROUNDS rounds of clarification questions to the user.
 *
 * Background: Clarification Gate (runtime pre-planning interception + CLARIFY error in validatePlanContext)
 * For task whose judgment is always true, there will be infinite "Ask a question → the user adds a little → or it is missing → ask again",
 * plan can never get in. After reaching the upper limit, subsequent auditClarifyNeed calls of the session will be released.
 * (needed:false), return task to the planned path, and the planner will explicitly mark it according to assumption
 * Advance, rather than crucify session in the question ring.
 */
export const CLARIFY_GATE_MAX_ROUNDS = 2
/** Conservative self-healing: more than 30 minutes since the last trigger are regarded as a new round of session targets, and the count will automatically reset to zero. */
const CLARIFY_ROUNDS_TTL_MS = 30 * 60 * 1000
/** Shared count key when sessionId is not provided by the caller. */
const DEFAULT_CLARIFY_SESSION = '__default__'

type ClarifyRoundEntry = { count: number; lastAt: number }
const clarifyRounds = new Map<string, ClarifyRoundEntry>()

/*
 * The clock can be injection (test can be used). Production is fixed at Date.now().
 * Note: host runtime currently does not pass sessionId (runtime.ts is subject to parallel maintenance), so
 * All session in production share default key + 30 minutes TTL self-healing; if host side can hook "session
 * When starting a new plan, you should call resetClarifyRounds(sessionId) to clear it immediately.
 * Instead of waiting 30 minutes TTL.
 */
let clarifyGateClock: () => number = () => Date.now()

/** Special for test: injection/Restore the clarification gate clock (restore the real clock if no parameters are passed). */
export function __setClarifyGateClockForTests(clock?: () => number): void {
  clarifyGateClock = clock ?? (() => Date.now())
}

/**
 * Clears the clarification round count for the specified session.
 *
 * Intent calling timing: The perceptible point of "session starts new planning" (the new task anchor point falls into the planner).
 * Currently host has not hooked this point (runtime.ts is not within the maintenance scope of this document), so in production
 * dependency 30 minutes TTL self-healing; once host can sense the planning starting point, it should call this function to clear it immediately.
 */
export function resetClarifyRounds(sessionId: string): void {
  clarifyRounds.delete(String(sessionId ?? '').trim() || DEFAULT_CLARIFY_SESSION)
}

/**
 * [3.0.2] clarifies that the only external entrance to judgment is: rule judgment + round limit.
 *
 * - Rule miss (containing empty text): pure pass-through, not counted;
 * - The rule hits and the round does not reach the upper limit: the count +1 and returns needed:true as is;
 * - The same session round has triggered CLARIFY_GATE_MAX_ROUNDS within 30 minutes: return
 *   needed:false (release to enter the plan), no longer count, no refresh timestamp - "blocked by the upper limit"
 *   Not counting one trigger, TTL counts from the last real question.
 */
export function auditClarifyNeed(
  taskText: unknown,
  conversationContext = '',
  sessionId = '',
): { needed: boolean; rule: string; reason: string; question: string } {
  const verdict = auditClarifyNeedRules(taskText, conversationContext)
  if (!verdict.needed) return verdict
  const key = String(sessionId ?? '').trim() || DEFAULT_CLARIFY_SESSION
  const now = clarifyGateClock()
  let entry = clarifyRounds.get(key)
  if (entry && now - entry.lastAt > CLARIFY_ROUNDS_TTL_MS) {
    clarifyRounds.delete(key)
    entry = undefined
  }
  if (entry && entry.count >= CLARIFY_GATE_MAX_ROUNDS) {
    return { needed: false, rule: '', reason: '', question: '' }
  }
  clarifyRounds.set(key, { count: (entry?.count ?? 0) + 1, lastAt: now })
  // Easily clean up expired entries from other sessions to prevent the Map from only increasing but not decreasing during the long process.
  if (clarifyRounds.size > 16) {
    for (const [otherKey, other] of clarifyRounds) {
      if (now - other.lastAt > CLARIFY_ROUNDS_TTL_MS) clarifyRounds.delete(otherKey)
    }
  }
  return verdict
}

/**
 * Split one clause into candidate noun phrases.
 *
 * Whitespace,, and the connectors and/and/and separate phrases — but an option
 * letter is a prefix, not a phrase of its own: "Plan A" must stay one candidate,
 * otherwise the letter is lost and the option cannot be matched.
 */
export function splitAntecedentCandidates(clause: string): string[] {
  const parts: string[] = []
  let current = ''
  const isWordChar = (char: string | undefined): boolean => !!char && /[\u4e00-\u9fffA-Za-z0-9_]/.test(char)
  for (let index = 0; index < clause.length; index += 1) {
    const char = clause[index]
    if ('，,、'.includes(char)) {
      parts.push(current)
      current = ''
      continue
    }
    if ('and and and'.includes(char)) {
      // "Option A and Solution B": a connector right after an option label is a separator.
      const soFar = current.trim()
      if (/[A-D](?:Plan|Options)$/.test(soFar)) {
        parts.push(current)
        current = ''
        continue
      }
    }
    if (/\s/.test(char) || char === '　') {
      const soFar = current.trim()
      const next = clause.slice(index).trimStart()
      // Glue an option letter to the word that follows it.
      if (/^[A-D]$/.test(soFar) && /^(?:Plan|Options)/.test(next)) {
        current += char
        continue
      }
      if (isWordChar(clause[index - 1]) || isWordChar(next[0])) {
        parts.push(current)
        current = ''
        continue
      }
      continue
    }
    if ('（）()'.includes(char)) {
      // Parentheses are skipped entirely; their content is not the referent.
      const close = clause.indexOf(char === '（' ? '）' : char === '(' ? ')' : char, index + 1)
      if (close >= 0) {
        index = close
        parts.push(current)
        current = ''
        continue
      }
    }
    current += char
  }
  parts.push(current)
  return parts
    .map((part) => part.replace(/[（(）)]/g, '').trim())
    .filter((part) => part.length > 0)
}

function cleanAntecedentCandidate(part: string): string {
  return part
    .replace(/\u0000/g, '')
    .replace(/^(?:put|will|Yes|Use|Target|About|around|involving|Transformation|Modify|adjust|Optimize|Repair|Process)\s*/, '')
    .replace(/(?:Change to|Change to|Corrected to|adjusted to|Set to|become|Replace with|become|Default is|default|keep|No need|Don't|OK|need|take a look|check it out|what is|How is it|how).*$/, '')
    // Parentheticals are not part of the referent: "Plan B (only run incremental)" -> "Plan B".
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[，,。！？!?；;：:、\s]+$/, '')
    .trim()
}

/**
 * Read the clause that starts at `start` and return the first meaningful noun
 * phrase in it. A verb left at the start (`put...`) is dropped by
 * `cleanAntecedentCandidate`; the clause never crosses a sentence boundary.
 */
function antecedentAfterCue(text: string, start: number): AntecedentResult | null {
  const tail = text.slice(start)
  const stop = tail.search(/[。！？!?\n；;]/)
  const clause = (stop >= 0 ? tail.slice(0, stop) : tail).trim()
  if (!clause) return null
  /*
   * The clause may chain several noun phrases ("Plan A... and Plan B..."). Split at
   * the connector and at whitespace so each candidate is one noun phrase; the
   * caller compares them to the pronoun token and picks the matching one.
   */
  const parts = splitAntecedentCandidates(clause)
  for (const part of parts) {
    const cleaned = cleanAntecedentCandidate(part).replace(/^[（(]|[）)]$/g, '')
    if (isMeaningfulAntecedent(cleaned)) return { antecedent: cleaned, source: clause.slice(0, 80) }
  }
  return null
}


function extractConflicts(text: string): TaskConflict[] {
  const conflicts: TaskConflict[] = []
  const seen = new Set<string>()
  const add = (conflict: TaskConflict): void => {
    const key = `${conflict.kind}|${normalizeForMatch(conflict.a)}|${normalizeForMatch(conflict.b)}`
    if (seen.has(key)) return
    seen.add(key)
    conflicts.push(conflict)
  }

  const open = /default(?:Expand|open|Show)/.exec(text)
  const closed = /default(?:NoExpand|Do not open|Collapse|collapse|Off|Hide)/.exec(text)
  if (open && closed) {
    add({
      kind: 'default-state',
      a: open[0],
      b: closed[0],
      reason: 'The same default status is requested at the same time as Expand and Collapse. The choice between the two must be decided by the user.',
    })
  }

  const only = /only(?:change|Modify|move|do)\s*([^\s，。；、,;!?！？]{1,24})/.exec(text)
  const also = /(?:At the same time|More|Also want|and|In addition)(?:change|Modify|move|do)\s*([^\s，。；、,;!?！？]{1,24})/.exec(text)
  if (only && also && normalizeForMatch(only[1]) !== normalizeForMatch(also[1])) {
    add({
      kind: 'scope',
      a: only[0],
      b: also[0],
      reason: `Scope conflict: both require processing only "${only[1]}", and asked for processing"${also[1]}」`,
    })
  }

  const clauses = splitClauses(text)
  for (const forbidClause of clauses) {
    const forbid = /(?:Don't|prohibited|Not allowed|strictly prohibited)\s*(?:Modify|Change|change|move|Delete|Remove)\s*([^\s，。；、,;!?！？]{1,24})/.exec(forbidClause)
    if (!forbid) continue
    for (const requireClause of clauses) {
      if (requireClause === forbidClause) continue
      const require = /(?:Must|need|Must|want)\s*(?:Modify|Change|change|move|Delete|Remove)\s*([^\s，。；、,;!?！？]{1,24})/.exec(requireClause)
      if (!require) continue
      const a = normalizeForMatch(forbid[1])
      const b = normalizeForMatch(require[1])
      const overlap = a === b || a.includes(b) || b.includes(a)
        || intersectionSize(contentBigrams(forbid[1]), contentBigrams(require[1])) > 0
      if (overlap) {
        add({
          kind: 'polarity',
          a: forbid[0],
          b: require[0],
          reason: `The same object${forbid[1]}” Both prohibited from modification and required to modify`,
        })
      }
    }
  }

  for (const clause of clauses) {
    const change = /(?:Change to|Change to|set to|Adjust to|updated to)\s*([^\s，。；、,;!?！？]{1,24})/.exec(clause)
    if (!change) continue
    for (const otherClause of clauses) {
      if (otherClause === clause) continue
      const keep = /(?:keep|remain unchanged|still|Reserve)\s*([^\s，。；、,;!?！？]{1,24})/.exec(otherClause)
      if (!keep) continue
      if (normalizeForMatch(change[1]) === normalizeForMatch(keep[1])) continue
      const shared = intersectionSize(contentBigrams(clause), contentBigrams(otherClause))
      if (shared === 0) continue
      add({
        kind: 'value',
        a: change[0],
        b: keep[0],
        reason: `The same object is asked to be changed to "${change[1]}"And asked to keep it"${keep[1]}」`,
      })
    }
  }

  return conflicts.slice(0, 8)
}

function subtaskText(subtask: any): string {
  const parts = [
    subtask?.title,
    subtask?.role,
    subtask?.objective,
    ...(Array.isArray(subtask?.method) ? subtask.method : []),
    ...(Array.isArray(subtask?.inputs) ? subtask.inputs : []),
    ...(Array.isArray(subtask?.outputs) ? subtask.outputs : []),
    ...(Array.isArray(subtask?.acceptance) ? subtask.acceptance : []),
  ]
  return parts
    .filter((part) => typeof part === 'string' && part.trim() !== '')
    .join(' ')
}

function flattenPlanSubtasks(plan: any): any[] {
  const stages = Array.isArray(plan?.stages) ? plan.stages : []
  const subtasks: any[] = []
  for (const stage of stages) {
    for (const subtask of Array.isArray(stage?.subtasks) ? stage.subtasks : []) {
      subtasks.push(subtask)
      if (subtasks.length >= MAX_AUDITED_SUBTASKS) return subtasks
    }
  }
  return subtasks
}

/**
 * [P0-1] Which department domains the user's request itself implies, and which
 * of them the plan never addresses.
 *
 * Root cause this closes: before 1.12.1 the audit only asked "does the chosen
 * department fit?" — a plan could omit an entire domain the request names and
 * still pass, because nothing asked "is a domain missing?". MS2 measured the
 * consequence: 11/29 required departments covered.
 *
 * A missing department is forgiven only when the plan states the exclusion in
 * `taskUnderstanding.assumptions` / `unknowns` with one of
 * DEPARTMENT_EXCLUSION_CUES, so omission must be a written decision instead of
 * silence. Pure and deterministic: no model, no I/O.
 */
export function auditDepartmentCoverage(taskText: string, plan: any): {
  required: DepartmentCoverageEntry[]
  missing: DepartmentCoverageEntry[]
  excluded: Array<DepartmentCoverageEntry & { reason: string }>
} {
  const text = typeof taskText === 'string' ? taskText.trim() : ''
  if (text === '') return { required: [], missing: [], excluded: [] }
  const used = new Set<string>(
    flattenPlanSubtasks(plan)
      .map((subtask) => (typeof subtask?.department === 'string' ? subtask.department : ''))
      .filter((department) => department !== ''),
  )
  const statements: string[] = []
  for (const key of ['assumptions', 'unknowns']) {
    const list = plan?.taskUnderstanding?.[key]
    if (!Array.isArray(list)) continue
    for (const item of list) if (typeof item === 'string' && item.trim() !== '') statements.push(item.trim())
  }
  const required: DepartmentCoverageEntry[] = []
  const missing: DepartmentCoverageEntry[] = []
  const excluded: Array<DepartmentCoverageEntry & { reason: string }> = []
  for (const capability of DEPARTMENT_CAPABILITIES) {
    const hits = matchDepartmentKeywords(text, capability.id)
    if (hits.length < REQUIRED_DEPARTMENT_MIN_HITS) continue
    const entry: DepartmentCoverageEntry = { department: capability.id, departmentLabel: capability.zh, hits }
    required.push(entry)
    if (used.has(capability.id)) continue
    const reason = statements.find((statement) => (
      (statement.includes(capability.zh) || statement.includes(capability.id))
      && DEPARTMENT_EXCLUSION_CUES.test(statement)
    ))
    if (reason) excluded.push({ ...entry, reason: reason.slice(0, 300) })
    else missing.push(entry)
  }
  return { required, missing, excluded }
}

/**
 * Explain one department choice with the catalog keywords that support it.
 *
 * `verdict` is intentionally coarse:
 *   - `fit`     — the chosen department has at least one matching keyword;
 *   - `weak`    — no keyword anywhere; insufficient evidence, not an error;
 *   - `mismatch`— the chosen department has zero evidence while another has a
 *                 strong one (>= MISMATCH_BLOCKING_SCORE).
 */
export function departmentFit(subtask: any, anchorText = ''): DepartmentAssignment {
  const department = typeof subtask?.department === 'string' ? subtask.department : ''
  const capability: DepartmentCapability | null = departmentCapability(department)
  const text = subtaskText(subtask)
  const matched = capability ? capability.keywords.filter((keyword) => keywordHit(text, keyword)) : []
  const anchorMatched = capability && anchorText.trim() !== ''
    ? capability.keywords.filter((keyword) => keywordHit(anchorText, keyword))
    : []
  const scores = scoreDepartments(text).filter((entry) => entry.id !== department)
  const best = scores.length > 0 && scores[0].score > 0 ? scores[0] : null
  const chosenScore = matched.length

  let intrusion = false
  if (capability && DEPARTMENT_INTRUSION_GUARDED.includes(department) && chosenScore > 0 && anchorText.trim() !== '') {
    const anchorHits = matchDepartmentKeywords(anchorText, department)
    if (anchorHits.length === 0) {
      const overlap = intersectionSize(contentBigrams(text), contentBigrams(anchorText))
      // No shared content bigram at all = the request never talks about this
      // domain. One shared topic word is enough to make it a warning instead.
      intrusion = overlap === 0
    }
  }

  let verdict: DepartmentAssignment['verdict'] = 'fit'
  let reason = ''
  if (!capability) {
    verdict = 'mismatch'
    reason = `Unknowndepartment${department}", not within the 12 department directories`
  } else if (chosenScore === 0 && anchorMatched.length === 0 && best && best.score >= MISMATCH_BLOCKING_SCORE) {
    verdict = 'mismatch'
    reason = `「${capability.zh}"No catalog keyword hits, and"${best.zh}"Hit ${best.score} (${best.matched.slice(0, 4).join('、')}）`
  } else if (intrusion) {
    verdict = 'mismatch'
    reason = `「${capability.zh}"Field words (${matched.slice(0, 3).join('、')}) only appears in subtasks, and the user’s original request never touched on this field.`
  } else if (chosenScore === 0 && anchorMatched.length === 0) {
    verdict = 'weak'
    reason = `「${capability.zh}"There is no catalog keyword hit in subtask and the user's original request, and the attribute evidence is insufficient (not blocked)`
  } else if (chosenScore === 0) {
    reason = `subtaskmissed"${capability.zh}"Responsibility word, but the user's original request hits:${anchorMatched.slice(0, 5).join('、')}`
  } else {
    reason = `Hit "${capability.zh}"Responsibility keywords ${chosenScore} of:${matched.slice(0, 5).join('、')}`
    if (anchorMatched.length > 0) reason += `;The user’s original request also hits:${anchorMatched.slice(0, 5).join('、')}`
  }

  const declared = typeof subtask?.departmentRationale === 'string'
    ? subtask.departmentRationale.trim().slice(0, 600)
    : ''

  return {
    subtaskId: typeof subtask?.id === 'string' ? subtask.id : '',
    department,
    departmentLabel: capability?.zh ?? department,
    score: chosenScore,
    matched,
    anchorMatched,
    bestAlternative: best
      ? { id: best.id, zh: best.zh, score: best.score, matched: best.matched.slice(0, 5) }
      : null,
    intrusion,
    verdict,
    reason,
    declaredRationale: declared,
  }
}

export function buildTaskAnchor(taskText: unknown, sourceMessageIds: unknown = []): TaskAnchor | null {
  const text = typeof taskText === 'string' ? taskText.trim() : ''
  if (!text) return null
  const ids = Array.isArray(sourceMessageIds)
    ? sourceMessageIds.filter((id): id is string => typeof id === 'string').slice(0, 30)
    : []
  /*
   * The [3.0.0] hash must be calculated on the truncated text: plan.ts#readTaskAnchor The recalculation caliber is
   * `sha256(dropped text)` (dropped text has been truncated to MAX_TASK_ANCHOR_CHARS). old implementation
   * Hash the complete text, and the file read verification will fail after the long anchor point is written (the anchor point is silently discarded).
   */
  const storedText = text.slice(0, MAX_TASK_ANCHOR_CHARS)
  return {
    text: storedText,
    sha256: createHash('sha256').update(storedText, 'utf8').digest('hex'),
    length: text.length,
    sourceMessageIds: ids,
    /*
     * [3.5.1] Only drop marker when running short words: runtime If you can't get the previous task original text,
     * It will first block one round for the user to complete (see runtime.ts continuation short word guard); even if the guard is turned off,
     * This marker can also allow subsequent audits to see that "the anchor point of the plan has no actual mission content."
     */
    ...(isContinuationOnly(text) ? { continuationOnly: true } : {}),
  }
}

function collectPlanText(plan: any): string {
  const understanding = plan?.taskUnderstanding ?? {}
  const parts: string[] = [plan?.title]
  for (const key of ['originalRequest', 'deliverable']) {
    if (typeof understanding?.[key] === 'string') parts.push(understanding[key])
  }
  for (const key of ['successCriteria', 'constraints', 'knownFacts', 'unknowns', 'assumptions']) {
    if (Array.isArray(understanding?.[key])) parts.push(...understanding[key])
  }
  for (const stage of Array.isArray(plan?.stages) ? plan.stages : []) {
    for (const key of ['name', 'goal', 'rationale', 'checkpoint']) {
      if (typeof stage?.[key] === 'string') parts.push(stage[key])
    }
    for (const subtask of Array.isArray(stage?.subtasks) ? stage.subtasks : []) {
      parts.push(subtaskText(subtask))
    }
  }
  for (const entry of Array.isArray(plan?.verification) ? plan.verification : []) {
    for (const key of ['item', 'method', 'evidence']) {
      if (typeof entry?.[key] === 'string') parts.push(entry[key])
    }
  }
  return parts.filter((part) => typeof part === 'string').join('\n')
}

const NEGATION_POLARITY_RE = /(?:Don't|prohibited|Not allowed|strictly prohibited|Can't|No|Never|avoid|not allowed|Not allowed|No need|Put an end to|reject|Forbidden|Don't|Don't change|Not moving|Do not delete|Don't write|No need|Not participating|Don't read|Don't look)/
const NEGATION_LEADING_VERB_RE = /^(?:Absolutely|the whole process|uniformly|Without authorization|at will|privately|direct|self-propelled|force)*(?:Modify|Change|change|Edit|Delete|Remove|touch|change|Cover|rewrite|run|execute|install|restart|Reference|Check|View|read|Quote|Use|adopt|adopt|Reuse|dependency|borrow|Learn from|scan|visit|Search|call|Request|Networking|crawl|fabricate|forgery|fabricate|fictional|fabricated|skip|Omit|ignore|Omission|move|change|delete|write|use|run|look|read|check)/

function negationContentBigrams(text: string): Set<string> {
  const normalizedSynonyms = String(text ?? '')
    .replace(/(?:Already|Existing|original|Stock|history)/g, 'existing')
    .replace(/(?:workspace|current directory|local directory)/g, 'Project directory')
  const segmented = normalizedSynonyms
    .replace(/(?:Existing|all|all|any|everything)/g, (m) => (m.startsWith('existing') ? ' existing ' : ' '))
    .replace(/(?:all|All|any|everything)/g, ' ')
    .replace(/[within, inside, up, down, and and and or]/g, ' ')
  return contentBigrams(segmented)
}

function elementPresent(planText: string, element: TaskElement): boolean {
  const haystack = normalizeForMatch(planText)
  if (!haystack) return false
  if (element.kind === 'id') {
    const value = normalizeForMatch(element.value)
    return haystack.includes(value) || haystack.includes(value.replace(/-/g, ''))
  }
  if (element.kind === 'negation') {
    const rawTarget = element.value.replace(/^prohibited:/, '')
    const target = normalizeForMatch(rawTarget)
    if (!target) return true
    const negatedLines = planText
      .split(/\n+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && NEGATION_POLARITY_RE.test(line))
    if (negatedLines.length === 0) return false
    const negatedHaystack = normalizeForMatch(negatedLines.join('\n'))
    if (negatedHaystack.includes(target)) return true
    // Synonymous verb stripping: For example, "Do not modify the business code" → "Do not change the business code", or "It is prohibited to refer to unclosed market prices" → "It is strictly prohibited to use intraday unclosed market prices."
    const strippedRaw = rawTarget.replace(NEGATION_LEADING_VERB_RE, '')
    const core = normalizeForMatch(strippedRaw)
    if (core.length >= 2 && negatedHaystack.includes(core)) return true
    const compactCore = normalizeForMatch(strippedRaw.replace(/[of]/g, ''))
    if (compactCore.length >= 3 && negatedHaystack.includes(compactCore)) return true
    // Long Chinese prohibition items: only check the coverage of core object tuples in text lines with negative polarity to prevent the entire line from being omitted and tolerate synonymous rewriting.
    const targetBigrams = negationContentBigrams(strippedRaw || rawTarget)
    if (targetBigrams.size >= 2) {
      const matched = intersectionSize(targetBigrams, negationContentBigrams(negatedLines.join(' ')))
      if (matched >= 2 && matched / targetBigrams.size >= 0.5) return true
    }
    return false
  }
  return haystack.includes(normalizeForMatch(element.value))
}

function emptyAudit(anchor: TaskAnchor | null, reason: string): UnderstandingAudit {
  return {
    version: UNDERSTANDING_AUDIT_VERSION,
    anchor,
    stage1: { elements: [], hardCount: 0, references: [], conflicts: [], deliverableClauses: [] },
    stage2: { assignments: [], departmentsUsed: [], mismatches: [], requiredDepartments: [], missingDepartments: [], excludedDepartments: [] },
    stage3: {
      verdict: 'degraded',
      rewritten: false,
      summaryCoverage: 0,
      droppedFromSummary: [],
      missingHardAnchors: [],
      missingDeliverables: [],
      reasons: [reason],
    },
  }
}

/**
 * Run the three stages against one plan.
 *
 * A legacy/replayed plan without the original task text returns a `degraded`
 * audit instead of throwing: replay must keep working, and "cannot check" is
 * not the same as "checked and passed" (which is why the verdict says so).
 */
export function auditTaskUnderstanding(plan: any, context: PlanAuditContext = {}): UnderstandingAudit {
  const taskText = typeof context.taskText === 'string' ? context.taskText.trim() : ''
  const anchor = buildTaskAnchor(taskText, context.sourceMessageIds)
  if (!anchor) {
    return emptyAudit(null, 'There is no user original text (old plan/replay), and the anchor point deviation check is downgraded to non-blocking')
  }

  const extracted = extractTaskElements(taskText)
  const planText = collectPlanText(plan)
  const assignments = flattenPlanSubtasks(plan).map((subtask) => departmentFit(subtask, taskText))
  const departmentsUsed = [...new Set(assignments.map((entry) => entry.department))]
  const coverage = auditDepartmentCoverage(taskText, plan)
  const mismatches = assignments
    .filter((entry) => entry.verdict === 'mismatch')
    .map((entry) => `${entry.subtaskId || '(no ID)'} → ${entry.departmentLabel}：${entry.reason}`)

  const missingElements = extracted.elements
    .filter((element) => element.hard && !elementPresent(planText, element))
  const missingHardAnchors = missingElements.map((element) => `${element.kind}:${element.value}`)

  const missingDeliverables = extracted.deliverableClauses.filter((clause) => {
    const haystack = normalizeForMatch(planText)
    const bigrams = [...contentBigrams(clause)]
    if (bigrams.length === 0) return false
    const hits = bigrams.filter((bigram) => haystack.includes(bigram)).length
    return hits < Math.max(1, Math.ceil(bigrams.length * 0.5))
  })

  const originalRequest = typeof plan?.taskUnderstanding?.originalRequest === 'string'
    ? plan.taskUnderstanding.originalRequest
    : ''
  const summaryNorm = normalizeForMatch(originalRequest)
  const anchorNorm = normalizeForMatch(taskText)
  const verbatim = summaryNorm.length > 0 && anchorNorm.includes(summaryNorm)
  const droppedFromSummary = extracted.elements
    .filter((element) => element.hard && !normalizeForMatch(originalRequest).includes(normalizeForMatch(element.value)))
    .map((element) => `${element.kind}:${element.value}`)
  const hardTotal = extracted.elements.filter((element) => element.hard).length
  const summaryCoverage = hardTotal === 0 ? 1 : (hardTotal - droppedFromSummary.length) / hardTotal

  /*
   * [P0-2] Resolution requires an antecedent, not merely a non-empty context.
   * The old rule marked every pronoun resolved as soon as any conversation
   * existed, so "change it to defaultCollapse" passed with a context that talked about
   * something else. Now the phrase is extracted and quoted; otherwise the
   * reference stays unresolved and blocks (or warns in rollback mode).
   */
  const conversation = typeof context.conversationContext === 'string' ? context.conversationContext : ''
  const resolvedByContext = extracted.references.map((reference) => {
    if (reference.resolved) return reference
    const fromConversation = resolvePronounAntecedent(reference.token, conversation)
    const found = fromConversation ?? resolvePronounAntecedentInline(reference.token, taskText)
    if (!found) return reference
    // Option letters are resolved only when the conversation lists that option
    // as a listed choice, not a bare letter in a word. Listed-choice markers:
    // "C plan" / "C option" and the enumeration forms "C=..." / "C＝..." / "C:..." /
    // "C、…" / "C)…" / "C）…" / "C.…" / "C．…" (marker must be followed by
    // content). Q10-style reports enumerate options as "A=… / B=… / C=…";
    // [2.2.6] the old regex only accepted plan/option, so a plain "Choose C" was
    // falsely judged unresolvable, burned two full planner attempts (~12 min
    // of silent planning in session-a404d49d) and degraded a legitimate task.
    // Task-text entities never satisfy this rule on their own: the option must
    // be defined where the user chose it, i.e. in the conversation.
    const listedOption = new RegExp(
      '(?:^|[^A-Za-z])' + reference.token + '\\\\s*(?:Plan|Option|=|=|:|:|,|\\\\)|)|\\\\.|.)\\\\s*\\\\S',
    )
    /*
     * [2.5.5][Cure the root cause] Reverse enumeration also counts as "listing options": the assistant commonly uses "Option A (recommended)"/
     * "Option A" is written (marker before the letter). The old regular expression only recognizes the positive sequence of "A plan/A:...", resulting in
     * When the user replied "Choose A", he was mistakenly judged by CONTEXT_GUARD as having no antecedent, and a planning attempt was burned.
     * (This session turn 2 2nd attempt live). A hit in either word order is considered listed.
     */
    const listedOptionReverse = new RegExp(
      '(?:Plan|Option)\\\\s*' + reference.token + '(?:[^A-Za-z]|$)',
    )
    if (/^[A-D]$/.test(reference.token)
      && !listedOption.test(conversation)
      && !listedOptionReverse.test(conversation)) return reference
    /*
     * [T3] Record where the referent came from. Reusing 'context' for an
     * antecedent found inside the task text would misreport an empty
     * conversation as the source, so the audit keeps the two apart.
     */
    const resolvedBy: TaskReference['resolvedBy'] = fromConversation ? 'context' : 'task-text'
    return { ...reference, resolved: true, resolvedBy, antecedent: found.antecedent }
  })
  const unresolved = resolvedByContext.filter((reference) => !reference.resolved)

  const reasons: string[] = []
  let verdict: UnderstandingAudit['stage3']['verdict'] = 'aligned'
  if (missingHardAnchors.length > 0) {
    verdict = 'deviation'
    reasons.push(`in the user’s original request ${missingHardAnchors.length} Three hard elements are completely missing from the plan:${missingHardAnchors.slice(0, 6).join('、')}`)
  }
  if (coverage.missing.length > 0) {
    verdict = 'deviation'
    reasons.push(`The user’s original request involves ${coverage.missing.length} For a department field, plan has neither arranged nor stated the reasons for exclusion:${coverage.missing.map((entry) => entry.departmentLabel).join('、')}`)
  }
  if (mismatches.length > 0) {
    if (verdict === 'aligned') verdict = 'deviation'
    reasons.push(`${mismatches.length} The subtask's department contradicts the user's original request:${mismatches.slice(0, 4).join('；')}`)
  }
  if (extracted.conflicts.length > 0) {
    if (verdict === 'aligned') verdict = 'needs-clarification'
    reasons.push(`Contradictory user requirements ${extracted.conflicts.length} At:${extracted.conflicts.map((conflict) => conflict.reason).slice(0, 3).join('；')}`)
  }
  if (unresolved.length > 0) {
    if (verdict === 'aligned') verdict = 'needs-context'
    reasons.push(`The antecedent of task containing reference cannot be found in the recent conversation:${unresolved.map((reference) => reference.token).join('、')}, should not be used before clarification dispatch`)
  }
  if (verdict === 'aligned') {
    reasons.push(`Hard elements ${hardTotal - missingHardAnchors.length}/${hardTotal} All reserved;${assignments.length} The subtask department is supported by directory keywords`)
  }

  return {
    version: UNDERSTANDING_AUDIT_VERSION,
    anchor,
    stage1: {
      elements: extracted.elements,
      hardCount: extracted.hardCount,
      references: resolvedByContext,
      conflicts: extracted.conflicts,
      deliverableClauses: extracted.deliverableClauses,
    },
    stage2: {
      assignments,
      departmentsUsed,
      mismatches,
      requiredDepartments: coverage.required,
      missingDepartments: coverage.missing,
      excludedDepartments: coverage.excluded,
    },
    stage3: {
      verdict,
      rewritten: !verbatim,
      summaryCoverage: Number(summaryCoverage.toFixed(3)),
      droppedFromSummary,
      missingHardAnchors,
      missingDeliverables,
      reasons,
    },
  }
}

/**
 * Convert an audit into retry errors.
 *
 * `strict:false` is the rollback switch: every finding becomes a warning and the
 * plan proceeds exactly like 1.11.1. This is what an operator flips if a
 * release starts rejecting legitimate tasks, without reverting code.
 */
export function validatePlanContext(plan: any, context: PlanAuditContext = {}): PlanContextValidation {
  const audit = auditTaskUnderstanding(plan, context)
  const warnings: string[] = []
  const errors: string[] = []
  const strict = context.strict !== false

  for (const reason of audit.stage3.reasons) {
    if (audit.stage3.verdict === 'aligned') continue
    warnings.push(reason)
  }
  for (const missing of audit.stage3.missingDeliverables) {
    warnings.push(`Deliverables clause may not be covered by plan:${missing}`)
  }
  for (const assignment of audit.stage2.assignments) {
    if (assignment.verdict === 'weak') warnings.push(`${assignment.subtaskId} department"${assignment.departmentLabel}"evidence is not enough:${assignment.reason}`)
  }

  if (strict) {
    /*
     * A plan must not resolve a contradiction by silently picking a side, and
     * must not guess what "it" means. Both need the user, so both block the
     * dispatch under strict mode and degrade to a recorded warning only when
     * the rollback switch is on.
     */
    if (audit.stage3.verdict === 'needs-clarification') {
      errors.push(`CLARIFY: ${audit.stage3.reasons.find((reason) => reason.includes('contradictory')) ?? 'If there is a conflict in the user\'s request, it must be confirmed with the user first.'}`)
    }
    /*
     * [P0-2c] Missing inputs must stop the plan before any department agent runs:
     * MS2 T05-04/09/13/20 were all planned and dispatched with the key input absent.
     */
    const clarify = auditClarifyNeed(context.taskText ?? audit.anchor?.text ?? '', context.conversationContext ?? '', context.sessionId ?? '')
    if (clarify.needed) {
      errors.push('CLARIFY: ' + clarify.reason + '(Rules' + clarify.rule + '）')
    }
    if (audit.stage3.verdict === 'needs-context') {
      errors.push(`CONTEXT: ${audit.stage3.reasons.find((reason) => reason.includes('refer to')) ?? 'task contains reference but cannot find the antecedent in recent conversations. You must confirm with the user first.'}`)
    }
    for (const missing of audit.stage3.missingHardAnchors.slice(0, 6)) {
      errors.push(`DEVIATION: Hard elements in the user’s original requirements"${missing}” is completely missing from the plan. Please fill it in or explain why it can be omitted.`)
    }
    /*
     * [P0-1] Missing domain coverage is blocking, not a warning: MS2 showed a
     * plan can look internally consistent while silently dropping design/legal/
     * security/devops, which is exactly what "must be high" cannot be tolerated.
     */
    for (const entry of audit.stage2.missingDepartments.slice(0, 6)) {
      errors.push(`COVERAGE: The user's original request involves "${entry.departmentLabel}"Field (hit ${entry.hits.slice(0, 4).join('、')}), plan neither has the department’s subtask nor does it indicate “no arrangement” in taskUnderstanding.assumptions${entry.departmentLabel}:Reason"`)
    }
    for (const assignment of audit.stage2.assignments) {
      if (assignment.verdict !== 'mismatch') continue
      errors.push(`DEVIATION: subtask ${assignment.subtaskId || '(no ID)'} assigned to "${assignment.departmentLabel}"Lack of evidence:${assignment.reason}`)
      if (errors.length >= 12) break
    }
  }

  return { ok: errors.length === 0, errors: errors.slice(0, 12), warnings: warnings.slice(0, 20), audit }
}

/**
 * Compact audit kept on the plan message. The full audit (with evidence clauses)
 * stays available from `auditTaskUnderstanding`; the stored copy is trimmed so a
 * 15-subtask plan does not double its own JSON size.
 */
export function compactUnderstandingAudit(audit: UnderstandingAudit): any {
  return {
    version: audit.version,
    anchor: audit.anchor
      ? { sha256: audit.anchor.sha256, length: audit.anchor.length, sourceMessageIds: audit.anchor.sourceMessageIds }
      : null,
    stage1: {
      elements: audit.stage1.elements.map((element) => ({ kind: element.kind, value: element.value, hard: element.hard })),
      hardCount: audit.stage1.hardCount,
      references: audit.stage1.references.map((reference) => ({
        token: reference.token,
        resolved: reference.resolved,
        resolvedBy: reference.resolvedBy,
      })),
      conflicts: audit.stage1.conflicts,
    },
    stage2: {
      assignments: audit.stage2.assignments.map((assignment) => ({
        subtaskId: assignment.subtaskId,
        department: assignment.department,
        verdict: assignment.verdict,
        score: assignment.score,
        matched: assignment.matched.slice(0, 5),
        reason: assignment.reason,
        declaredRationale: assignment.declaredRationale,
      })),
      departmentsUsed: audit.stage2.departmentsUsed,
      mismatches: audit.stage2.mismatches,
      requiredDepartments: audit.stage2.requiredDepartments.map((entry) => ({
        department: entry.department,
        departmentLabel: entry.departmentLabel,
        hits: entry.hits.slice(0, 4),
      })),
      missingDepartments: audit.stage2.missingDepartments.map((entry) => ({
        department: entry.department,
        departmentLabel: entry.departmentLabel,
        hits: entry.hits.slice(0, 4),
      })),
      excludedDepartments: audit.stage2.excludedDepartments.map((entry) => ({
        department: entry.department,
        departmentLabel: entry.departmentLabel,
        hits: entry.hits.slice(0, 4),
        reason: entry.reason,
      })),
    },
    stage3: {
      verdict: audit.stage3.verdict,
      rewritten: audit.stage3.rewritten,
      summaryCoverage: audit.stage3.summaryCoverage,
      droppedFromSummary: audit.stage3.droppedFromSummary,
      missingHardAnchors: audit.stage3.missingHardAnchors,
      missingDeliverables: audit.stage3.missingDeliverables,
      reasons: audit.stage3.reasons,
    },
  }
}

/**
 * The department catalogue is the contract behind every match above; keep the
 * 12 ids in sync with `DEPARTMENTS` in plan.ts.
 */
export const UNDERSTANDING_DEPARTMENT_IDS: readonly string[] = Object.freeze(
  DEPARTMENT_CAPABILITIES.map((entry) => entry.id),
)

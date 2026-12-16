/**
 * [3.0.0] user 2026-11-14 The part of the contract that is “determinable by code” among the thirteen underlying mechanism optimizations.
 *
 * Single source of truth: two pieces of fixed copy, departmenttaskquality requirements, minimalismtaskhard threshold, expertsimplification
 * JSON report, department lead streamlined JSON summary. Rendering function and verification function have the same origin, ensuring that prompt
 * The written rules cannot be forked from the rules actually executed by gate (common-format / three-phase,
 * 3.0.8's five-step same philosophy).
 *
 * Pure function, zero dependency (do not import plan.ts, avoid looping dependency), can be used by host/plan/runtime/
 * llm-rules is consumed in the same caliber as test.
 */

/* ========================================================================== */
/* 1. Two pieces of session fixed copy (user requirements 2 and 4)                                        */
/* ========================================================================== */

/**
 * Fixed copy of user requirement 2: Starting from receiving any task from the user, this sentence must be output in the session.
 * Freeze verbatim (including 6 half-width points), no rewriting or splicing allowed.
 */
export const STATUS_ASSIGNING_TEXT = 'task is being allocated, please wait...'

/**
 * Fixed copy for user request 4: After user task is assigned, this sentence must be output in the session.
 * Freeze verbatim (including 6 half-width points), no rewriting or splicing allowed.
 */
export const STATUS_ASSIGNED_TEXT = 'task has been allocated and is being executed...'

/* ========================================================================== */
/* 2. departmenttask quality requirements (user requirements 3, 6)                                        */
/* ========================================================================== */

/** The upper limit of the number of quality requirements for a single subtask (if there are too many, it will be out of control and conflict with "streamlining"). */
export const MAX_QUALITY_REQUIREMENTS = 8
/** The upper limit of characters for a single quality requirement. */
export const MAX_QUALITY_REQUIREMENT_CHARS = 400
/** Minimum number of quality requirements: At least one quality requirement that can be checked, otherwise it means there is no explanation. */
export const MIN_QUALITY_REQUIREMENTS = 1

/**
 * Read and sanitize a list of quality requirements (array or single string).
 *
 * Empty strings and non-strings are discarded; duplicates are deduplicated according to standardized text; the number and length of items are truncated according to the upper limit.
 * Returning an empty array means "no quality requirements are available" and it is up to the caller to decide whether to reject or fall back.
 */
export function normalizeQualityRequirements(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : (typeof value === 'string' ? [value] : [])
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const text = item.replace(/\s+/g, ' ').trim()
    if (text === '') continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text.length > MAX_QUALITY_REQUIREMENT_CHARS
      ? `${text.slice(0, MAX_QUALITY_REQUIREMENT_CHARS - 3)}...`
      : text)
    if (out.length >= MAX_QUALITY_REQUIREMENTS) break
  }
  return out
}

/**
 * Render the "Quality Requirements for this task Result" block (user requirements 3, 6).
 *
 * main agent dispatch to department lead, department leaddispatch to expert, must bring this piece;
 * The two places share the same rendering, ensuring that the "request from the person in charge" is consistent with the "request received by expert".
 */
export function renderQualityRequirementsBlock(
  requirements: readonly string[],
  sourceLabel = 'main agent',
): string {
  const list = normalizeQualityRequirements(requirements)
  if (list.length === 0) return ''
  return [
    `The quality requirements of this task result (${sourceLabel}Release, which is part of the acceptance, must be achieved item by item, and all are indispensable):`,
    ...list.map((item, index) => `  ${index + 1}. ${item}`),
  ].join('\n')
}

/* ========================================================================== */
/* 2b. Hard gate to the quality requirements distributed by main agent→department lead (2026-11-15 user ruling)            */
/* ========================================================================== */

/**
 * Quality gate effective time (2026-11-15 10:30 +08:00 session time to deploy this mechanism).
 *
 * User verdict: old plan (in transit/history, no qualityRequirements field) exempt, zero regression;
 * Only new plan createdAt ≥ this time will be intercepted by this gate when being distributed. createdAt is missing or
 * Illegal files will be considered as old plan and released (consistent with the "no backtracking" philosophy of criterion v2).
 */
export const QUALITY_GATE_ACTIVATED_AT = Date.parse('2026-11-15T02:30:00.000Z')

/** Whether the plan is subject to the hard gate constraint of "dispatch must have quality requirements" (true=new plan, interception). */
export function isQualityGatePlan(plan: unknown): boolean {
  const createdAt = Number((plan as any)?.createdAt ?? 0)
  return Number.isFinite(createdAt) && createdAt > 0 && createdAt >= QUALITY_GATE_ACTIVATED_AT
}

export interface SubtaskQualityCheck {
  ok: boolean
  code?: string
  error?: string
  hint?: string
}

/**
 * Verify whether the single email sent to the person in charge carries the quality requirements (user decision: if it is missing, it will be rejected).
 *
 * The criteria are the same as normalizeQualityRequirements: at least 1 non-empty item, ≤8 items after deduplication,
 * Each entry is ≤400 characters; all blank entries are considered missing. Returns ok:true if satisfied (caller as usual dispatch).
 */
export function checkSubtaskQualityRequirements(subtask: unknown): SubtaskQualityCheck {
  const item = (subtask ?? {}) as any
  if (normalizeQualityRequirements(item?.qualityRequirements).length >= MIN_QUALITY_REQUIREMENTS) {
    return { ok: true }
  }
  const label = typeof item?.title === 'string' && item.title.trim() !== '' ? `「${item.title.trim()}」` : ''
  return {
    ok: false,
    code: 'DISPATCH_QUALITY_REQUIREMENTS_MISSING',
    error: `dispatch to subtask from the person in charge of department${label}（${String(item?.id ?? '?')}) does not carry quality requirements (qualityRequirements):`
      + 'The task without quality requirements will be directly rejected, and the subtask will not start department Agent.',
    hint: 'Immediately re-plan with dsh_workplan_replan and write qualityRequirements for each subtask'
      + '(At least 1 checkable quality requirement: what counts as qualified and what counts as unqualified, each ≤400 characters),'
      + 'Then call dsh_workplan_dispatch dispatch again; the remaining qualified subtask this time will not be affected and will execute normally.',
  }
}

/* ========================================================================== */
/* 3. Minimalist task hard threshold (user requirement 5)                                             */
/* ========================================================================== */

/** The upper limit of characters for a single item task book: if it exceeds, it will be judged as "not a single item task with 1+1=2". */
export const MAX_ATOMIC_TASK_CHARS = 300
/** The minimum number of characters for a single task book (too short to determine what to do; consistent with function comments, CHANGELOG 3.0.0). */
export const MIN_ATOMIC_TASK_CHARS = 8

/**
 * Strong signal words for parallel/multiple targets. Hitting more than 1 is regarded as "many things packed into one task".
 * Only strong signals (obvious coordinating conjunctions and subtitle separations) will be collected, and high-frequency function words such as "and" will not be collected.
 * Avoid misinterpreting normal expressions as multiple task.
 *
 * [3.0.2] completes "and/then/then": subagent's task brief often writes "change A and change B" and "back up first"
 * Then upload" this kind of colloquial juxtaposition, the old vocabulary list is completely missing (English blind spot accident: English period + English then
 * None of them are included in the criterion, and the compound task is allowed as a single sentence). "And" already contains "and", the error copy button is
 * Long words are deduplicated first.
 */
const MULTI_GOAL_MARKERS: readonly string[] = Object.freeze([
  'and', 'At the same time', 'In addition', 'More', 'and', 'respectively', 'By the way', 'then', 'Then',
])

/**
 * Naked "and" only counts as a coordinating signal in the conjunction position.
 *
 * The old implementation put the naked "union" into MULTI_GOAL_MARKERS and did `text.includes('union')`, so
 * "Merge duplicate code of the login module" "Concurrent execution of two migration scripts" "Parallel download" such **monolith task**
 * All was judged to be tied task was hard rejected (DELEGATE_TASK_NOT_ATOMIC), legal task was forced to rewrite or
 * Break it into meaningless pieces. Here, the words before and after are used to exclude merger/merger/annexation/concurrency/parallel/parallel/parallel/coexistence/
 * Coexisting unambiguous word formations only hit when connecting two actions such as "change A and change B".
 */
const PING_CONJUNCTION_RE = /(?<![Combine and swallow back])and(?![And the issuance queue is arranged into the heavy network track, and the purchasing shoulder is combined with the flow of force.])/u

/**
 * [3.0.2] "Zai" is a parallel signal only when used as a conjunction between two actions ("Back up first and then modify").
 * No more / again / again / again / again / never again / again. Adverb usage does not count - "Don't wait any more" will not be mistaken.
 * If the misjudgment rate of "Zai" in the subsequent actual measurement is still high, according to the user's decision, only "and/then/then" and "Delete" can be retained
 * these rules.
 */
const ZAI_CONJUNCTION_RE = /(?<![No, no, no, no, no, no, nothing else])Again(?![The third time appears])/

/**
 * End of sentence terminator: The original subtask must be a single sentence.
 * [3.0.2] English period `.` is included, but only sentences "followed by a blank or the end of text" are recognized - file name
 * The dots in (a.ts), version (1.12.0), and ellipsis (...) do not count as sentence separation.
 */
const SENTENCE_TERMINATORS: readonly RegExp[] = [new RegExp('[。！？!?]|\\.(?:\\s|$)', 'g')]

export interface AtomicTaskCheck {
  ok: boolean
  code?: string
  error?: string
  hint?: string
}

/**
 * Minimalist task hard threshold (user requirement 5, user ruling A: If not satisfied, dispatch will be rejected and forced to be broken down).
 *
 * The criterion All can be mechanically recalculated without regard to semantics:
 *  1) Non-empty and between 8–300 characters in length;
 *  2) Only one sentence (no punctuation at the end of the second sentence - including English period `.`, but no semicolon clause);
 *  3) Does not contain parallel strong signal words (and/and/at the same time/in addition/also/and/respectively/by the way/then/then,
 *     and the conjunction "Zai" between the two actions);
 *  4) Must have non-empty quality requirements (User Requirement 6: Explain clearly the requirements and quality that the results must meet).
 *
 * The hint returned is a small disassembly instruction that can be followed directly, not an "unqualified" statement.
 */
export function checkAtomicAssignment(task: string, qualityRequirements?: unknown): AtomicTaskCheck {
  const rawLength = String(task ?? '').trim().length
  const text = String(task ?? '').replace(/\s+/g, ' ').trim()
  if (text.length < MIN_ATOMIC_TASK_CHARS) {
    return {
      ok: false,
      code: 'DELEGATE_TASK_NOT_ATOMIC',
      error: `The assigned task is too short (${text.length} characters), you must write "an action + a main product" (at least ${MIN_ATOMIC_TASK_CHARS} character).`,
      hint: 'Write task as: what action to take on what object → which file/conclusion to produce. One line only does one thing.',
    }
  }
  if (text.length > MAX_ATOMIC_TASK_CHARS) {
    return {
      ok: false,
      code: 'DELEGATE_TASK_NOT_ATOMIC',
      // [3.0.2] truthfully reports the actual length after truncation: the caller (llm-rules truncate(1500)) truncates first
      // Submit it for inspection again. The number here is the actual length of the text being judged, not the length of the original input.
      error: `The assigned task is too long (actual after truncation ${rawLength} Character > ${MAX_ATOMIC_TASK_CHARS}), not the single term task of 1+1=2.`,
      hint: 'Split into multiple items according to "one goal/one main product/one item that can be independent"; only keep one action in each item, and start a new one for the rest.',
    }
  }
  for (const pattern of SENTENCE_TERMINATORS) {
    pattern.lastIndex = 0
    const matches = text.match(pattern)
    if (matches && matches.length > 1) {
      return {
        ok: false,
        code: 'DELEGATE_TASK_NOT_ATOMIC',
        error: 'Multiple sentences appear in the assigned task, indicating that many things have been crammed into it.',
        hint: 'A task only writes one sentence; the remaining sentences are split into independent task.',
      }
    }
  }
  if (/[;；]/.test(text)) {
    return {
      ok: false,
      code: 'DELEGATE_TASK_NOT_ATOMIC',
      error: 'The assigned task uses semicolons to juxtapose multiple subtask, not a single task.',
      hint: 'Before and after the semicolon, they are each separated into independent lines, each with its own quality requirements.',
    }
  }
  const hit = MULTI_GOAL_MARKERS.filter((marker) => text.includes(marker))
  // When "and" and "bin" both hit, only the long word will be reported, and the error copy will not list the same signal repeatedly.
  const markers = hit.filter((marker) => !hit.some((other) => other !== marker && other.includes(marker)))
  if (ZAI_CONJUNCTION_RE.test(text)) markers.push('Again')
  if (PING_CONJUNCTION_RE.test(text)) markers.push('and')
  if (markers.length > 0) {
    return {
      ok: false,
      code: 'DELEGATE_TASK_NOT_ATOMIC',
      error: `The assigned task contains the parallel word "${markers.join('、')}”, indicating that there are multiple things in a task.`,
      hint: 'Split the content before and after the parallel words into independent lines, and each line only performs one action.',
    }
  }
  if (normalizeQualityRequirements(qualityRequirements).length < MIN_QUALITY_REQUIREMENTS) {
    return {
      ok: false,
      code: 'DELEGATE_QUALITY_REQUIREMENTS_MISSING',
      error: 'The assigned task did not explain "the requirements and quality that the results must meet", and expert could not judge to what extent it was considered complete.',
      hint: 'Add qualityRequirements to this task (at least 1 checkable quality requirement, such as "must be an executable command with real output").',
    }
  }
  return { ok: true }
}

/* ========================================================================== */
/* 3.5 sequential reasoning chain detection (3.2.3 cure: chained task must not be split into independent context)                  */
/* ========================================================================== */

interface SequentialChainPattern {
  readonly label: string
  readonly re: RegExp
}

/**
 * [3.2.3] uses only mechanically recomputable lexical signals to identify "chains of inference that must be unfolded sequentially."
 *
 * Don't try to understand the semantics (that's the model's business, the code doesn't make guesses); just capture what users and planners will actually write
 * Sequential connectives. Hitting any signal is regarded as a chain: the midway conclusion of this type of task depends on the previous step, and it is hard to
 * Multiple sub-systems that are independent of each other and only obtain summaries will interrupt the continuity of reasoning and increase coordination costs.
 * Maintained separately from MULTI_GOAL_MARKERS to avoid modification of existing atomic access control and test.
 */
const SEQUENTIAL_CHAIN_PATTERNS: readonly SequentialChainPattern[] = Object.freeze([
  { label: 'first...then/after', re: /first[^\s]{0,120}?(?:Again|then|Then|after|after)/ },
  { label: 'sequentially/one by one', re: /in turn|one by one/ },
  { label: 'step by step/minphase', re: /gradually|step by step|step by step|step by step|pointsphase/ },
  { label: 'Step N', re: /No.[One, two, three, four, five, six, seven, eight, ninety\d]+step/ },
  { label: 'serial/sequential execution', re: /serial|sequential execution/ },
  { label: 'chain/reasoning chain', re: /chain|chain of reasoning|dependencychain/ },
  { label: 'Based on the previous step', re: /Based on(?:Previous step|One step forward|front|above|Previousphase)(?:of)?(?:Conclusion|result|output|evidence|output)/ },
  { label: 'Based on the previous step', re: /in(?:Previous step|One step forward|above)(?:of)?(?:Conclusion|result|output|evidence|output)/ },
  { label: 'last step', re: /last step/ },
])

export interface SequentialChainCheck {
  sequential: boolean
  markers: string[]
}

export function detectSequentialChainTask(task: string): SequentialChainCheck {
  const text = String(task ?? '').replace(/\s+/g, ' ')
  const markers: string[] = []
  for (const pattern of SEQUENTIAL_CHAIN_PATTERNS) {
    if (pattern.re.test(text)) markers.push(pattern.label)
  }
  return { sequential: markers.length > 0, markers }
}

/* ========================================================================== */
/* 4. expert streamlined JSON report (user requirement 7)                                         */
/* ========================================================================== */

/** The upper limit of the number of items in a single report array: simplified quantitative caliber. */
export const MAX_REPORT_ITEMS = 6
/**
 * Special upper limit for [3.0.6][Batch 3③][3.1.0 modified] sources (department summary "covered expert report").
 * Deadlock repair history: complex task is determined by user D1/D2 mandatory ≥8 peopleexpert (the upper limit is original 12), and sources
 * Must overwrite All already dispatchexpert - if shared with other arrays 6 caps, department for 7–12 people forever
 * Unable to hand over legal summaries (conflicting coverage honesty requirements vs streamlining caps). Coverage is a hard requirement,
 * Therefore, the sources are relaxed individually; the upper limit of 3.1.0 experts is 12→25, and the number of this article is synchronized to 16→30 (25 + margin 5).
 * The single source of truth is at caps.ts (can be overridden with DSH_WORKPLAN_MAX_SOURCES_ITEMS), re-exported here
 * Keep the existing import path unchanged.
 */
import { MAX_SOURCES_ITEMS } from './caps.js'
export { MAX_SOURCES_ITEMS }
/** The upper limit of characters for a single report text. */
export const MAX_REPORT_ITEM_CHARS = 200

/** The four required fields reported by expert (one-to-one correspondence with the four directions of user requirement 7). */
export const EXPERT_REPORT_FIELDS = Object.freeze([
  Object.freeze({ name: 'keyResults', label: 'key results', description: 'The results that task really achieved this time (what was done, what was achieved), at least 1' }),
  Object.freeze({ name: 'keyInfo', label: 'key information', description: 'Key facts/data/conclusions supporting the above results, which can be an empty array' }),
  Object.freeze({ name: 'importantInfo', label: 'Important information', description: 'Risks, restrictions, open items that the person in charge must know, can be an empty array' }),
  Object.freeze({ name: 'leadRequirements', label: 'What the person in charge requested', description: 'Respond to the things requested by the person in charge (file path/conclusion/evidence) one by one, at least 1' }),
])

/** Required fields for department summary (one-to-one correspondence with user requirement 10). */
export const DEPARTMENT_SUMMARY_FIELDS = Object.freeze([
  Object.freeze({ name: 'keyResults', label: 'key results', description: 'The key results summarized by this department, at least 1' }),
  Object.freeze({ name: 'keyInfo', label: 'key information', description: 'Key facts/data supporting the results, which can be an empty array' }),
  Object.freeze({ name: 'importantInfo', label: 'Important information', description: 'main agent must-know risks, limitations, pending items, can be an empty array' }),
  Object.freeze({ name: 'sources', label: 'Covered expert report', description: 'List the summarized information item by item: member + one sentence of its key results; this article must be covered.' }),
])

function normalizeReportLine(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim()
}

/**
 * Duplication detection (User Requirement 10 “Prohibit cumbersome and duplicate content”).
 *
 * Both repetitions count:
 *  1) The same piece of information appears repeatedly - exactly the same, or one piece of information completely contains another piece of information and the shorter piece of information is not less than
 *     12 characters;
 *  2) Near-synonymous duplication - judged by bigram's Dice coefficient ≥ 0.85 (same threshold as T7 contract documentation),
 *     Used to stop "Write it twice in another way".
 * Entries support the writing method of "deduplication key | content" (T7 contract): if the same deduplication key is used, it is regarded as the same piece of information.
 * It has nothing to do with whether the content is consistent.
 */
const DEDUPE_SIMILARITY_THRESHOLD = 0.85

/** Remove the deduplication key of "Deduplication Key | Content" (returns an empty string if there is no delimiter). */
export function entryDedupeKey(line: string): string {
  const index = line.indexOf('｜')
  if (index <= 0) return ''
  return line.slice(0, index).replace(/\s+/g, ' ').trim().toLowerCase()
}

/** bigram set (remove blanks and punctuation, slice Chinese by two characters). */
function bigrams(text: string): string[] {
  const cleaned = text.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')
  const out: string[] = []
  for (let i = 0; i < cleaned.length - 1; i += 1) out.push(cleaned.slice(i, i + 2))
  if (out.length === 0 && cleaned.length === 1) out.push(cleaned)
  return out
}

/** Dice similarity: The degree of overlap between two bigram multisets (0–1). */
export function diceSimilarity(a: string, b: string): number {
  const left = bigrams(a)
  const right = bigrams(b)
  if (left.length === 0 || right.length === 0) return a.trim() === b.trim() ? 1 : 0
  const counts = new Map<string, number>()
  for (const gram of left) counts.set(gram, (counts.get(gram) ?? 0) + 1)
  let overlap = 0
  for (const gram of right) {
    const remaining = counts.get(gram) ?? 0
    if (remaining > 0) {
      overlap += 1
      counts.set(gram, remaining - 1)
    }
  }
  return (2 * overlap) / (left.length + right.length)
}

function duplicatePairs(lines: readonly string[]): Array<[string, string]> {
  const found: Array<[string, string]> = []
  const normalized = lines.map((line) => line.toLowerCase())
  const keys = lines.map(entryDedupeKey)
  for (let i = 0; i < normalized.length; i += 1) {
    for (let j = i + 1; j < normalized.length; j += 1) {
      const a = normalized[i]
      const b = normalized[j]
      if (a === '') continue
      if (keys[i] !== '' && keys[i] === keys[j]) { found.push([lines[i], lines[j]]); continue }
      if (a === b) { found.push([lines[i], lines[j]]); continue }
      const [short, long] = a.length <= b.length ? [a, b] : [b, a]
      if (short.length >= 12 && long.includes(short)) { found.push([lines[i], lines[j]]); continue }
      if (short.length >= 12 && diceSimilarity(a, b) >= DEDUPE_SIMILARITY_THRESHOLD) {
        found.push([lines[i], lines[j]])
      }
    }
  }
  return found
}

function checkListField(
  container: Record<string, unknown>,
  name: string,
  violations: string[],
  options: { minItems: number; maxItems?: number; dedupeAcross?: readonly string[] },
): string[] {
  const raw = container[name]
  if (!Array.isArray(raw)) {
    violations.push(`missing ${name} array(${name} Must be a string array)`)
    return []
  }
  const lines = raw.map(normalizeReportLine).filter((line) => line !== '')
  if (lines.length < options.minItems) {
    violations.push(`${name} at least ${options.minItems} non-empty content, currently ${lines.length} Article`)
  }
  const maxItems = options.maxItems ?? MAX_REPORT_ITEMS
  if (lines.length > maxItems) {
    violations.push(`${name} most ${maxItems} Article (streamlined requirements), currently ${lines.length} Articles, please merge and remove duplicates`)
  }
  for (const line of lines) {
    if (line.length > MAX_REPORT_ITEM_CHARS) {
      violations.push(`${name} There is one ${line.length} Characters exceed the upper limit (${MAX_REPORT_ITEM_CHARS}), please condense it into one sentence of key information`)
      break
    }
  }
  const dups = duplicatePairs(lines)
  if (dups.length > 0) {
    violations.push(`${name} There are repeated expressions inside (for example: "${dups[0][0].slice(0, 40)}” and “${dups[0][1].slice(0, 40)}"), redundant repetition is prohibited`)
  }
  const across = options.dedupeAcross ?? []
  for (const other of across) {
    const otherLines = (Array.isArray(container[other]) ? container[other] : [])
      .map(normalizeReportLine).filter((line) => line !== '')
    const crossDups = duplicatePairs([...lines, ...otherLines])
      .filter((pair) => lines.includes(pair[0]) && otherLines.includes(pair[1]))
    if (crossDups.length > 0) {
      violations.push(`${name} with ${other} There are duplicates (for example: "${crossDups[0][0].slice(0, 40)}”), the same information is only written once`)
      break
    }
  }
  return lines
}

export interface ReportCheck {
  ok: boolean
  code?: string
  violations: string[]
}

/**
 * Verify expert streamlined JSON reporting (user request 7).
 *
 * Only structure/simplification judgment is made, not semantic authenticity (integrity is guaranteed by F9 and five steps evidencegate).
 */
export function checkExpertReport(report: unknown): ReportCheck {
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    return { ok: false, code: 'REPORT_INVALID', violations: ['Missing report object: expert results must be reported with JSON (keyResults/keyInfo/importantInfo/leadRequirements)'] }
  }
  const container = report as Record<string, unknown>
  const extra = Object.keys(container).filter((key) => !EXPERT_REPORT_FIELDS.some((field) => field.name === key))
  const violations: string[] = []
  checkListField(container, 'keyResults', violations, { minItems: 1, dedupeAcross: ['keyInfo', 'importantInfo', 'leadRequirements'] })
  checkListField(container, 'keyInfo', violations, { minItems: 0, dedupeAcross: ['keyResults', 'importantInfo', 'leadRequirements'] })
  checkListField(container, 'importantInfo', violations, { minItems: 0, dedupeAcross: ['keyResults', 'keyInfo', 'leadRequirements'] })
  checkListField(container, 'leadRequirements', violations, { minItems: 1, dedupeAcross: ['keyResults', 'keyInfo', 'importantInfo'] })
  if (extra.length > 0) {
    violations.push(`report only allows four fields: keyResults/keyInfo/importantInfo/leadRequirements, with the following exceptions:${extra.join('、')}`)
  }
  return violations.length === 0
    ? { ok: true, violations: [] }
    : { ok: false, code: violations.some((v) => v.startsWith('Missing report')) ? 'REPORT_INVALID' : 'REPORT_NOT_CONCISE', violations }
}

/**
 * Check department lead streamlined JSON summary (user requirements 8, 10, 11).
 *
 * @param summary summary object
 * @param expectedExperts This department has dispatchgiven the list of experts (by member name); when giving an empty array
 *        No coverage check (when the person in charge performs it personally and there are no subordinates)
 */
export function checkDepartmentSummary(summary: unknown, expectedExperts: readonly string[] = []): ReportCheck {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    return { ok: false, code: 'DEPARTMENT_SUMMARY_INVALID', violations: ['Missing departmentSummary object: department summary must be returned to main agent as JSON (keyResults/keyInfo/importantInfo/sources)'] }
  }
  const container = summary as Record<string, unknown>
  const extra = Object.keys(container).filter((key) => !DEPARTMENT_SUMMARY_FIELDS.some((field) => field.name === key))
  const violations: string[] = []
  checkListField(container, 'keyResults', violations, { minItems: 1, dedupeAcross: ['keyInfo', 'importantInfo'] })
  checkListField(container, 'keyInfo', violations, { minItems: 0, dedupeAcross: ['keyResults', 'importantInfo'] })
  checkListField(container, 'importantInfo', violations, { minItems: 0, dedupeAcross: ['keyResults', 'keyInfo'] })
  const covered = checkListField(container, 'sources', violations, { minItems: 0, maxItems: MAX_SOURCES_ITEMS })
  if (expectedExperts.length > 0) {
    /*
     * Exact match one by one, no need to write "the results of W10" in the includes: sources section.
     * 'w1' is a substring of 'w10', and the old implementation determines "W1 has been covered" based on this - the only thing expert W1 is not covered at all
     * The summary also passed, and the mandatory requirement of "covering Allexpert one by one" was bypassed by a substring.
     * Take the first identification fragment of each source (before the blank/pipeline/colon/comma) for equality comparison.
     */
    const coveredKeys = covered
      .map((line) => String(line).split(/[\s｜|:：,，]/)[0]?.trim().toLowerCase() ?? '')
      .filter((key) => key !== '')
    const missing = expectedExperts.filter((member) => {
      const key = member.trim().toLowerCase()
      return key !== '' && !coveredKeys.includes(key)
    })
    if (missing.length > 0) {
      violations.push(`sources do not cover All and dispatchexpert, missing:${missing.join('、')}(Just write the name of each article; the result sentence will be automatically added by the platform from each article, no need to write it by hand)`)
    }
  }
  if (extra.length > 0) {
    violations.push(`departmentSummary only allows four fields: keyResults/keyInfo/importantInfo/sources, and the following are:${extra.join('、')}`)
  }
  return violations.length === 0
    ? { ok: true, violations: [] }
    : { ok: false, code: 'DEPARTMENT_SUMMARY_NOT_CONCISE', violations }
}

/** Render the JSON contract reported by expert (embedded in experttask brief). */
export function renderExpertReportSpec(): string {
  return [
    '[Expert Results Reporting Contract · JSON mode · Requirement 7]',
    'evidence block JSON attached report (long text and duplication prohibited): {"report":{"keyResults":["Key results"],"keyInfo":["Key information"],"importantInfo":["Important information"],"leadRequirements":["Responsible person\'s requirements"]}}',
    `- keyResults/leadRequirements ≥1, four keys complete; each item ≤${MAX_REPORT_ITEMS} bar, ≤${MAX_REPORT_ITEM_CHARS} REPORT_NOT_CONCISE).`,
  ].join('\n')
}

/** Renders the JSON contract of the department summary (embedded in department leadtask brief). */
export function renderDepartmentSummarySpec(): string {
  return [
    '【department summary contract · JSON mode · Request 8/10/11】',
    'evidence block JSON attached departmentSummary (simplified summary Allexpert, no duplication): {"departmentSummary":{"keyResults":["key results"],"keyInfo":["key information"],"importantInfo":["important information"],"sources":["expert name"]}}',
    `- keyResults ≥1; keyResults/keyInfo/importantInfo has a maximum of each item ${MAX_REPORT_ITEMS} bar, ≤${MAX_REPORT_ITEM_CHARS} Words; sources most ${MAX_SOURCES_ITEMS} DEPARTMENT_SUMMARY_NOT_CONCISE).`,
  ].join('\n')
}

/** Remove leading and trailing whitespace and truncate (same semantics as plan.ts truncate, here comes with zero dependency). */
export function clipReportText(value: unknown, limit: number): string {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > limit ? `${text.slice(0, Math.max(0, limit - 3))}...` : text
}

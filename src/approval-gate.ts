/**
 * [3.0.1] approval gate - The underlying mechanism of "dispatch is not allowed without user approval" has been fixed.
 *
 * Accident review (2026-11-15, wp-e745a477): The user clearly requested that “if you have any questions, ask the user first, and then
 * Start execution again", main agent is indeed asking; but as soon as plan is generated, autoDispatch default true is still
 * The first subtask was sent out. subagent lacks product background and cannot reach the user, so he can only upgrade and wait for instructions.
 * The child session subsequently lost contact (NO_CHILD), and the three exits of instruct/update/dispatch All were blocked.
 * The entire disk plan can only be manually Cancel.
 *
 * This module pins the first reason: task anchor text that is "first approved/approved/confirmed by the user before execution"
 * Clarify the threshold language, plan shows it, but holds it down and does not send it (equivalent to the plan-first of the plan) until the user
 * With explicit approval, main agent calls dsh_workplan_release to unblock the gate.
 *
 * Off mode (reserved for automation scenarios): DSH_WORKPLAN_APPROVAL_GATE=0/false/off
 * Only the "keyword recognition" half is turned off; the main agent explicit gate (dsh_workplan_hold) is not affected.
 */

import { PlanError } from './plan.js'

export interface ApprovalGateMatch {
  /** Hit rule tag (human readable, will be written to gate records and notifications). */
  label: string  /** The hit original text fragment (truncated) is convenient for review and verification. */
  excerpt: string
}

export interface ApprovalGateVerdict {
  held: boolean
  matched: ApprovalGateMatch[]
  reason: string
}

/**
 * Recognition threshold language rules table. Each entry is "approval type verb + (re | only) + start execution type verb"
 * Define the combination, and would rather miss the decision (fall back to default and automatically dispatch) than misjudge (hold down the normal task),
 * Because the cost of misjudgment is one more manual release for each execution, the cost of missed judgment is the recurrence of accidents.
 */
const APPROVAL_PATTERNS: Array<{ re: RegExp; label: string }> = [
  {
    re: /by[^。；！？\n]{0,10}?Approval[^。；！？\n]{0,10}?(Again|Talent)/,
    label: '"After approval by (you/user)..."',
  },
  {
    re: /(get|obtain|obtain|received|get)[^。；！？\n]{0,10}?(you|User)?[^。；！？\n]{0,6}?(Approval|approve|Agree|Confirm|Reply|Reply|Approval)[^。；！？\n]{0,10}?(after|Again|Talent)/,
    label: '"After getting your approval..."',
  },
  {
    re: /(Confirm|approve|Agree|Final decision|review|Reply|Reply|Approval)good?(after|later|after)[^。；！？\n]{0,6}?(Again|Talent|then)(start|execute|Take action|do)/,
    label: '"Start execution after confirmation"',
  },
  {
    re: /(first|Be sure to first|must first)[^。；！？\n]{0,8}?(ask|Ask|Ask for instructions|confirm to you|Ask you for instructions|Confirm with you|Confirm with you)[^。；！？\n]{0,4}?(User|you|me)/,
    label: '"(If in doubt) ask the user/you first"',
  },
  {
    re: /(In doubt|any questions|There is doubt|NoOK|Not sure)[^。；！？\n]{0,12}?(ask|Ask|Ask for instructions|Confirm)[^。；！？\n]{0,6}?(User|you)/,
    label: '"If you have any questions, ask the user first."',
  },
  {
    re: /(wait|Wait)[^。；！？\n]{0,4}?(User|you)[^。；！？\n]{0,10}?(Confirm|approve|Approval|Reply|Reply|review|Agree|Final decision)/,
    label: '"Waiting for user confirmation/approval"',
  },
  {
    re: /(without|Not obtained|not got|didn't get|missing)[^。；！？\n]{0,8}?(you|User)?[^。；！？\n]{0,4}?(Approval|approve|Agree|Confirm)[^。；！？\n]{0,10}?(Don't|Not allowed|prohibited|Can't|Don't|Don't|No)/,
    label: '"Execution shall not begin without approval."',
  },
  {
    re: /(Approval|approve|Agree|Confirm|review)[^。；！？\n]{0,4}?after[^。；！？\n]{0,8}?(Start execution|Execute again|before execution|Start formal execution|Start again|Just started)/,
    label: '"Execution will begin after approval"',
  },
]

/*
 * [3.0.2] Contextual exclusion of hit candidates: negation/quotation/paraphrasing of rules and regulations.
 *
 * Regular expressions only look at literal words, and two common texts will be mistakenly pressed:
 *  1. Negative sentence - "No need to obtain user approval before executing, just do it directly": The user is just at the **Cancel** threshold,
 *     The literal meaning is "with the approval of...";
 *  2. Quote/paraphrase - the user pastes the original text of the rules and regulations ("Regulations: Implementation must be subject to user approval")
 *     Or discussing threshold words as quotations is not setting a threshold for one's own politics.
 *
 * Exclusion criteria (within a window of about 40 characters before the hit position, if any one is hit, the candidate will not be triggered):
 *  - Negative words: no need/no need/unnecessary/unnecessary/forbidden/cannot be discussed; the single word "don't/don't" must be close to the hit
 *    (Within 6 words and no sentence breaks), avoid accidental injury of "different" in "identification/differentiation/level";
 *  - Wrapped in quotation marks: """"'' and straight quotation marks appear in pairs, and the hit fragment is within the quotation marks;
 *  - Paraphrased words: original text/system/regulations/terms.
 * The window only looks back and does not read beyond the sentence to infer the semantics - maintain the original judgment when in doubt (it is better to miss than to be wronged)
 * The direction is more favorable for missed calls: missed calls will only return to default and automatic dispatch, while misjudgements will hold down the normal task).
 */
const NEGATION_WORDS: readonly string[] = Object.freeze(['No need', 'No need', 'No need', 'No need', 'prohibited', 'Not to mention'])
/** The single-word negation must be close to the hit (the following ≤6 words are hits, and there is no sentence-ending symbol in between), otherwise it will be regarded as an ordinary word. */
const SINGLE_CHAR_NEGATION = /[Don't say goodbye][^。；！？\n]{0,6}$/
/** Common words used when users paraphrase rules and regulations (if they appear within the 40-word window, they are regarded as quotations rather than this task threshold). */
const RULES_QUOTE_WORDS: readonly string[] = Object.freeze(['Original text', 'system', 'regulations', 'Terms'])
/** Paired quotation marks: """"'' is an asymmetric pair; straight quotation marks " and ' are judged according to the odd or even number of occurrences. */
const QUOTE_PAIRS: ReadonlyArray<readonly [string, string]> = Object.freeze([
  ['「', '」'], ['“', '”'], ['‘', '’'], ['"', '"'], ["'", "'"],
])

function hasNegationBefore(window: string): boolean {
  for (const word of NEGATION_WORDS) {
    if (window.includes(word)) return true
  }
  return SINGLE_CHAR_NEGATION.test(window)
}

function isInsideQuotes(text: string, index: number): boolean {
  const before = text.slice(0, index)
  for (const [open, close] of QUOTE_PAIRS) {
    if (open === close) {
      let count = 0
      for (let position = 0; position < before.length; position += 1) {
        if (before[position] !== open) continue
        // English abbreviation/possessive apostrophes (such as don't / it's / user's) are not opening quotes and do not count towards odd-even flipping.
        if (open === "'" && position > 0 && position + 1 < before.length
          && /[A-Za-z0-9]/.test(before[position - 1]) && /[A-Za-z0-9]/.test(before[position + 1])) {
          continue
        }
        count += 1
      }
      if (count % 2 === 1) return true
    } else if (before.lastIndexOf(open) > before.lastIndexOf(close)) {
      return true
    }
  }
  return false
}

/** Whether there is a negation/quote/paraphrasemarker within a window of about 40 characters before the hit position. */
function hasExemptContext(text: string, index: number): boolean {
  const window = text.slice(Math.max(0, index - 40), index)
  if (hasNegationBefore(window)) return true
  for (const word of RULES_QUOTE_WORDS) {
    if (window.includes(word)) return true
  }
  return isInsideQuotes(text, index)
}

function excerptOf(text: string, match: RegExpExecArray, max = 60): string {
  const start = Math.max(0, match.index - 6)
  const end = Math.min(text.length, match.index + match[0].length + 10)
  const slice = text.slice(start, end).replace(/\s+/g, ' ').trim()
  return slice.length > max ? `${slice.slice(0, max)}…` : slice
}

/**
 * Identify the "first approved before execution" threshold in the task anchor text.
 * Pure function, no side effects; empty text/pure greetings have been filtered in upstream, let me tell you the details again.
 */
export function detectApprovalGate(taskText: string): ApprovalGateVerdict {
  const text = typeof taskText === 'string' ? taskText.trim() : ''
  if (!text) return { held: false, matched: [], reason: '' }
  const matched: ApprovalGateMatch[] = []
  for (const { re, label } of APPROVAL_PATTERNS) {
    // [3.0.2] matches one by one and skips candidates with negation/reference context; one clean hit after the same rule
    // It can still be triggered (for example, first describe the system and then set a threshold for your own task).
    const scanner = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
    let found: RegExpExecArray | null
    let hit: RegExpExecArray | null = null
    while ((found = scanner.exec(text)) !== null) {
      if (found[0] === '') {
        scanner.lastIndex += 1
        continue
      }
      if (!hasExemptContext(text, found.index)) {
        hit = found
        break
      }
    }
    if (hit) {
      matched.push({ label, excerpt: excerptOf(text, hit) })
      // Just hit one rule; continue running through all the rules just to summarize evidence without removing duplicates (tautology is harmless).
    }
  }
  const held = matched.length > 0
  return {
    held,
    matched,
    reason: held
      ? `task anchor point hits the recognition threshold:${matched.map((item) => item.label).join('、')}`
      : '',
  }
}

/** The [3.0.1] keyword identifies the gate's global switch: DSH_WORKPLAN_APPROVAL_GATE=0/false/off Off. */
export function approvalGateDetectionDisabled(): boolean {
  const raw = String(process.env.DSH_WORKPLAN_APPROVAL_GATE ?? '').trim().toLowerCase()
  return raw === '0' || raw === 'false' || raw === 'off'
}

export interface DispatchHold {
  kind: 'keyword' | 'manual'
  reason: string
  at: number
  by: 'system' | 'agent'
}

/**
 * Whether plan is held by the approved gate, it is not allowed dispatch.
 * Once the gate is cleared by release (dispatchHold=null), it will be released immediately——
 * The release action itself is left behind by the gateHistory registered by dsh_workplan_release and does not depend on this field.
 */
export function isDispatchHeld(record: any): boolean {
  const hold = record?.dispatchHold
  return Boolean(hold && typeof hold === 'object' && (hold.kind === 'keyword' || hold.kind === 'manual'))
}

/**
 * [3.0.1] deadlock self-healing: escalated resurrection patch when session loses contact.
 *
 * Old behavior: if instruct finds that childId is missing or child session is no longer in spawnedChildIds, report it directly
 * NO_CHILD / Delivery failed - and ESCALATION_OPEN is prohibited from modifying the sentence, and dispatch is pending instruction.
 * Blocked, all three exits are blocked, and the entire system can only be manually Cancel (wp-e745a477 T1 evidence).
 *
 * New behavior: reset the row from escalated to pending and register the instruction as reviveInstruction;
 * The next time dispatch takes the regular executeSubtask path to rebuild the new subsession, prompt will indicate
 * Brought to the new son session. The state transition escalated→pending is a legal edge in TRANSITIONS.
 *
 * Pure function: only generates the applyStatus patch without writing any status, which is convenient for single testing.
 */
export function buildChildRevivePatch(current: any, instruction: string, now: number) {
  const trimmed = String(instruction ?? '').trim()
  if (!trimmed) throw new PlanError('The resurrection instruction cannot be empty: please pass the original text of the decision to be issued to the child session into the instruction.', 'INVALID_INSTRUCTION')
  const revision = Number(current?.revision ?? 0) + 1
  return {
    patch: {
      status: 'pending',
      closure: 'pending',
      reviveInstruction: {
        text: trimmed,
        at: now,
        by: 'agent',
        reason: 'child-revive',
      },
      question: null,
      options: [],
      error: null,
      blockedKind: null,
      finishedAt: null,
      ackOverdue: false,
      ackedAt: null,
      // The old lost child session is unbound; the new child session is written back with the new childId when activated by executeSubtask.
      childId: null,
      revision,
      updatedBy: 'agent',
    },
    revision,
  }
}

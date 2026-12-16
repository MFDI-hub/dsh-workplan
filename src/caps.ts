/**
 * [3.1.0] Single source of truth for the upper limit of quantity (caps = capability caps).
 *
 * Why do we need this module:
 *  - The maximum number of people in the complex task division of labor table (12 → 25, user decision 2026-11-19) and department summary sources
 *    The upper limit (16 → 30) was previously scattered hardcoded in the archive of llm-rules/v3-contract/plan.ts
 *    In disinfection, "everything is changed and another thing is missed" has happened in history: 3.0.6's department summary deadlock (number of people is 12 but
 *    sources card 6), and the storage and reading asymmetry of "write 25 and read 12". After receiving this module,
 *    All consumers import the same constant, and it is physically impossible to fork.
 *  - llm-rules.ts dependency plan.ts (existing history), plan.ts cannot reverse import llm-rules,
 *    Therefore, the upper limit is placed in this zero dependency leaf module, which can be safely referenced by both sides without cycle risk.
 *
 * Environment variables (All is optional, default is the user verdict value, if not set, the behavior will be exactly the same as 3.1.0 by default):
 *  - DSH_WORKPLAN_MAX_COMPLEX_DELEGATE_MEMBERS: The maximum number of people in complex taskexpert, default 25
 *    (Still mandatory ≥ MIN_COMPLEX_DELEGATE_MEMBERS to prevent the upper limit from being matched lower than the lower limit).
 *  - DSH_WORKPLAN_MAX_SOURCES_ITEMS: The upper limit of the number of sources summarized by department, default 30
 *    (Must ≥ expert maximum number of people, otherwise the hard requirement of "person-by-person coverage" is inconsistent with the upper limit of number of entries——
 *    3.0.6 is the recurrence condition of deadlock, so the value of default is 25 + margin).
 */

/**
 * [3.2.6][Save money A file] The person in charge pre-registers switch (starting from 3.2.6**default**).
 *
 * After opening: department lead can be accompanied by `startPhases` (step 1/2/3 of five steps) in each member entry of the division of labor table
 * evidence) and `timeNotice` (estimate before the start of construction); the platform registers these two items for members, and members** are exempted from running phase-0
 * Evaluation round**, directly enter the execution based on the division of labor table - each expert saves a full session.
 *
 * Why default is opened: The old default is closed, so each expert must first open a one that only writes "start evidence" and does not produce deliverables
 * Evaluate session, and then execute session again. Actual measurement (wp-2b766146, 2026-11-24): 7 expert first wave
 * Each ran 7-17 pure evaluation steps (64 steps in total), and this batch of evaluations session was replaced after being sentenced to "suspended death"
 * 9 new session reruns 393 steps. The content of the evidence is entirely determined by the plan information mastered by the person in charge, and expert will be opened separately.
 * It is expensive to "think" through it all and it is easy to be inconsistent with the construction drawings of the person in charge.
 *
 * Way to turn it off: `DSH_WORKPLAN_LEADER_PRE_REGISTER=0` (or off/false).
 * The semantics are still fail-open: the person in charge did not fill in the form, but filled in an illegal value. ⇒ The member still goes through phase-0, and no rejection reason is added.
 */
export function leaderPreRegisterEnabled(): boolean {
  const raw = String(process.env.DSH_WORKPLAN_LEADER_PRE_REGISTER ?? '').trim().toLowerCase()
  if (raw === '0' || raw === 'false' || raw === 'off') return false
  return true
}

/**
 * [3.4.0][Save money and cure the root cause] Pure question and answer/single point explanation directly to switch (default opens):
 * Pure conceptual explanations without planners and subagents, read-only questions and answers are directly given to the root for one-time responses, with zero additional overhead.
 * `DSH_WORKPLAN_DIRECT_BYPASS=0|false|off` can Off.
 */
export function directBypassEnabled(): boolean {
  const raw = String(process.env.DSH_WORKPLAN_DIRECT_BYPASS ?? '').trim().toLowerCase()
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false
  return true
}

/**
 * [3.4.0][Save money and cure the root cause] OK sexual fast path single session directly into switch (default open):
 * The low-level order file that hits the OK property fast path is simply task, and the platform directly writes the OK property when creating the order.
 * effortOverride='low' and streamlined start evidence, no need to run phase-0 alone session, directly complete the work in one sub-session.
 * `DSH_WORKPLAN_FAST_PATH_SINGLE_SESSION=0|false|off` can Off.
 */
export function fastPathSingleSessionEnabled(): boolean {
  const raw = String(process.env.DSH_WORKPLAN_FAST_PATH_SINGLE_SESSION ?? '').trim().toLowerCase()
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false
  return true
}

/**
 * [3.4.0][Save money and cure the root cause] When the person in charge has submitted complete proof of construction start-up, the expert without pre-register will be automatically pre-registered (default is opened):
 * Eliminate the full session overhead of "leaderPreRegister default is open but the schema/prompt link is broken, causing each expert to still run phase-0 in vain".
 * `DSH_WORKPLAN_AUTO_INHERIT_EXPERT_PRE_REGISTER=0|false|off` can Off.
 */
export function autoInheritExpertPreRegisterEnabled(): boolean {
  const raw = String(process.env.DSH_WORKPLAN_AUTO_INHERIT_EXPERT_PRE_REGISTER ?? '').trim().toLowerCase()
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false
  return true
}

/**
 * [3.4.0] [Prevent token from losing control] Number of steps during operation/token Hard upper limit real-time fuse switch (default is on):
 * When the soft upper limit is reached, a closing reminder is sent; when the hard upper limit is reached, the out-of-control subsession is automatically terminated and existing products on the disk are collected.
 * Completely prevent 124 steps 13M token from burning money out of control. `DSH_WORKPLAN_STEP_BUDGET_ENFORCE=0|false|off` can Off.
 */
export function stepBudgetEnforceEnabled(): boolean {
  const raw = String(process.env.DSH_WORKPLAN_STEP_BUDGET_ENFORCE ?? '').trim().toLowerCase()
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false
  return true
}

export function envPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name]
  if (typeof raw !== 'string' || raw.trim() === '') return fallback
  const n = Number(raw.trim())
  return Number.isInteger(n) && n > 0 ? n : fallback
}

/**
 * The minimum number of people in the complex task (declaration file medium/high/xhigh/max) division of labor table.
 * Reduce default to 1: completely eliminate the mathematical deadlock of 15 subtask × 3 people = 45 > MAX_TOTAL_EXPERTS_PER_PLAN(30),
 * It also eliminates the three-party fight between the context-strategy single-expert recommendation and the minimum number of people gate, and avoids trying to gather the number of people.
 * Open multiple independent sub-proxysession for free and burn token. If you need to raise the lower limit, you can still use DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS to cover it.
 */
export const MIN_COMPLEX_DELEGATE_MEMBERS = Math.max(
  1,
  envPositiveInt('DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS', 1),
)

/**
 * [3.2.4][O6] The upper limit of the total number of planexpert ([3.2.6] 40 → 30).
 * MAX_SUBTASKS(15) × Maximum number of people per task = hundreds of expert ⇒ about thousands of LLM rounds,
 * Without any global gate, a single out-of-control plan can burn through the budget.
 * The purpose of choosing 30 instead of lower is to avoid creating a deadlock: the upper limits must be self-consistent - if the total upper limit is reduced to 12,
 * Then "5 phase × 3 people per phase = 15", a completely normal order will be rejected as a whole, and this is exactly
 * Same type of error as 3.0.6 "department summary deadlock" (number of people 12 but sources card 6). 40 → 30 only cut off
 * The most out-of-control gear does not change the feasible area of ​​the normal plan.
 * The environment variable `DSH_WORKPLAN_MAX_TOTAL_EXPERTS_PER_PLAN` is adjustable; if it exceeds the limit, the entire order will be rejected.
 */
export const MAX_TOTAL_EXPERTS_PER_PLAN = envPositiveInt('DSH_WORKPLAN_MAX_TOTAL_EXPERTS_PER_PLAN', 30)

/**
 * The maximum number of people in the complex task division of labor table (remains unchanged at 25).
 *
 * [3.2.6] The reason for only lowering the lower limit and not moving the upper limit: The real manufacturing cost is not the "allowable upper limit", but
 * "Mandatory minimum number of people" - the lower limit of 8 will turn each complex task into 8 independent session, and the upper limit of 25
 * It only takes effect when the person in charge actively requests multiple people. Lowering the upper limit will directly reject the originally legal 7-25 person division of labor table
 * (Changing "allowed" into "forbidden") is another form of destruction; therefore, this item remains at 25.
 */
export const MAX_COMPLEX_DELEGATE_MEMBERS = Math.max(
  MIN_COMPLEX_DELEGATE_MEMBERS,
  envPositiveInt('DSH_WORKPLAN_MAX_COMPLEX_DELEGATE_MEMBERS', 25),
)

/**
 * The upper limit on the number of department summary sources ("covered expert reports"): 3.0.6 is relaxed to 12 people to fix the deadlock
 * 16; 3.1.0 is simultaneously relaxed to 30 with the expert upper limit of 25 (25 + non-expert source margin 5). coverage is honest
 * Hard requirement - the number of entries must be ≥ the upper limit of the number of people in expert, otherwise department will never be able to hand over the legal summary (deadlock).
 */
export const MAX_SOURCES_ITEMS = envPositiveInt('DSH_WORKPLAN_MAX_SOURCES_ITEMS', 30)

/**
 * [3.4.2][High quality and extreme province Token third level mode] `DSH_WORKPLAN_COST_PROFILE`:
 *  - `balanced` (default): Zero quality loss, save money and fully open + adaptive planning file + configure subtask file according to real difficulty + fuse according to real money weight;
 *  - `ultra-lean`: extremely poor, forced low gear + tighter number of steps/budget + automatic continuation at off;
 *  - `full`: restore 3.4.1 to the full three-layer heavy mode (compatible with the old alias `DSH_WORKPLAN_LEAN_MODE=0`).
 */
export type CostProfile = 'balanced' | 'ultra-lean' | 'full'
export const COST_PROFILE_ENV = 'DSH_WORKPLAN_COST_PROFILE'

function parseExplicitBoolEnv(name: string): boolean | null {
  const raw = String(process.env[name] ?? '').trim().toLowerCase()
  if (raw === '') return null
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false
  if (raw === '1' || raw === 'true' || raw === 'on' || raw === 'yes') return true
  return null
}

export function resolveCostProfile(raw?: string | null): CostProfile {
  const value = String(raw ?? process.env[COST_PROFILE_ENV] ?? '').trim().toLowerCase()
  if (value === 'ultra-lean' || value === 'ultra' || value === 'lean') return 'ultra-lean'
  if (value === 'full' || value === 'heavy' || value === 'legacy' || value === 'off') return 'full'
  if (value === 'balanced' || value === 'default') return 'balanced'
  if (value === '') {
    const legacyLean = parseExplicitBoolEnv('DSH_WORKPLAN_LEAN_MODE')
    if (legacyLean === false) return 'full'
  }
  return 'balanced'
}

/** Skip the person in charge Phase-0 secondary construction session: default balanced / ultra-lean On, full Off. */
export function skipLeaderPhaseZeroEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_SKIP_PHASE_ZERO')
  if (explicit !== null) return explicit
  return (profile ?? resolveCostProfile()) !== 'full'
}

/** Eliminate the estimated time-consuming steps before starting work (1–2 steps per save): balanced / ultra-lean. */
export function skipChildTimeNoticeEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_SKIP_CHILD_TIME_NOTICE')
  if (explicit !== null) return explicit
  return (profile ?? resolveCostProfile()) !== 'full'
}

/** Silent 45s chat heartbeat writing (to prevent spam expansion root session from triggering Compaction to explode cache; sidebar progress is not affected). */
export function silentChatHeartbeatEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_SILENT_CHAT_HEARTBEAT')
  if (explicit !== null) return explicit
  return (profile ?? resolveCostProfile()) !== 'full'
}

/** Planner three-tier adaptive tier: low for light single domain use, mid-range for ordinary complex use (medium/high), ultra-complex architecture/across multiple department/deep research report automatic release highest level (xhigh/max). */
export function adaptivePlannerEffortEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_ADAPTIVE_PLANNER_EFFORT')
  if (explicit !== null) return explicit
  return (profile ?? resolveCostProfile()) !== 'full'
}

/** The upper limit of the full plan expert is valid during runtime (explicit environment variables always take precedence; balanced=8, ultra-lean=4, full=30). */
export function effectivePlanExpertCap(profile?: CostProfile): number {
  const raw = process.env.DSH_WORKPLAN_MAX_TOTAL_EXPERTS_PER_PLAN
  if (typeof raw === 'string' && raw.trim() !== '') return MAX_TOTAL_EXPERTS_PER_PLAN
  const mode = profile ?? resolveCostProfile()
  if (mode === 'ultra-lean') return 4
  if (mode === 'balanced') return 8
  return MAX_TOTAL_EXPERTS_PER_PLAN
}

/** The upper limit of effective single department expert during runtime (explicit environment variables always take precedence; balanced=4, ultra-lean=2, full=25). */
export function effectiveDepartmentExpertCap(profile?: CostProfile): number {
  const raw = process.env.DSH_WORKPLAN_MAX_COMPLEX_DELEGATE_MEMBERS
  if (typeof raw === 'string' && raw.trim() !== '') return MAX_COMPLEX_DELEGATE_MEMBERS
  const mode = profile ?? resolveCostProfile()
  if (mode === 'ultra-lean') return 2
  if (mode === 'balanced') return 4
  return MAX_COMPLEX_DELEGATE_MEMBERS
}

/**
 * [3.5.0] Causal Order / Triplet Prompting + MACoT engine global switch:
 * enable pre-verification acyclic causal sequence automatic return, triple direct/indirect causal pruning, downstream thinking chain capsule synthesis on MACoT,
 * Causal-order priority scheduling and causal adaptive reasoning tier calibration (0 additional model calls, extremely token-saving + high-quality and stable delivery).
 * `DSH_WORKPLAN_CAUSAL_MACOT=0|false|off|no` can Off.
 */
export function causalMacotEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_CAUSAL_MACOT')
  if (explicit !== null) return explicit
  void profile
  return true
}

/**
 * [3.5.0] Triplet Prompting single round KV cache disambiguation switch:
 * Only when the causal entropy score ≥ 40 (there are high-risk triples such as cross-task mutual reference/same product write competition/broken link/unverified convergence),
 * Reuse the Attempt 1 KV prefix to do 1 round of lightweight triplet micro-patch ({"ok":true} or mini-edge patch, without rewriting the entire plan).
 * ultra-lean defaultOff;`DSH_WORKPLAN_TRIPLET_PROMPTING=0|1|off|on` can be overridden explicitly.
 */
export function tripletPromptingEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_TRIPLET_PROMPTING')
  if (explicit !== null) return explicit
  if (!causalMacotEnabled(profile)) return false
  return (profile ?? resolveCostProfile()) !== 'ultra-lean'
}

/**
 * [3.5.4] weak model inference test-time boost and test time expansion global switch (default open):
 * Contains check-driven adaptive escalate, programmed scoring and weak model bounded Best-of-N, RAT alternate reading short prompts,
 * On-Policy directional course correction feedback and planned real-time adaptive anti-trampling mechanism.
 * `DSH_WORKPLAN_TEST_TIME_BOOST=0|false|off|no` can be fully Off.
 */
export function testTimeBoostEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_TEST_TIME_BOOST')
  if (explicit !== null) return explicit
  void profile
  return true
}

/**
 * [3.5.4] Adaptive test of validator coupling escalate (Inference Scaling Allocation):
 * Only in balanced production mode defaultOn (automatically upgrades to +1 gear after the first round fails to be actually intercepted by OK sex checker,
 * 0 extra overhead in the first round); ultra-lean (extremely poor lock low) and full (strictly retain the 3.5.2 lock contract)
 * defaultOff, all support `DSH_WORKPLAN_VERIFIER_ESCALATION=0|1|off|on` explicit override.
 */
export function verifierEffortEscalationEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_VERIFIER_ESCALATION')
  if (explicit !== null) return explicit
  if (!testTimeBoostEnabled(profile)) return false
  return (profile ?? resolveCostProfile()) === 'balanced'
}

/**
 * [3.5.4] planner programmatic scoring + bounded KV cache Best-of-N mode:
 *  - `auto` (default, degrades to `off` under ultra-lean): The second round of refinement and monotonic selection are triggered only when a weak/small model is identified and the Candidate 1 verification score is < 65;
 *  - `always` (`DSH_WORKPLAN_BEST_OF_N=2|always|on|true|yes`): When Candidate 1 score < 92, Candidate 2 is evaluated uniformly and selected monotonically;
 *  - `off` (`0|false|off|no|1`): Does not trigger multi-candidate generation at all (only performs zero-overhead scoring audit).
 */
export function bestOfNPlanningMode(profile?: CostProfile): 'off' | 'auto' | 'always' {
  const raw = String(process.env.DSH_WORKPLAN_BEST_OF_N ?? '').trim().toLowerCase()
  const mode = profile ?? resolveCostProfile()
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no' || raw === '1') return 'off'
  if (raw === '2' || raw === 'true' || raw === 'on' || raw === 'yes' || raw === 'always') return 'always'
  if (raw === 'auto') return mode === 'ultra-lean' ? 'off' : 'auto'
  if (!testTimeBoostEnabled(mode) || mode === 'ultra-lean') return 'off'
  return 'auto'
}

/**
 * [3.5.4+economy] direct execution single sessionmode compact subtaskpromptswitch:
 * When directMode=true, session does not send the third layer expert, Phase-0 has been skipped, and default is exempt from the pre-construction notice send_message.
 * Strip off ~55–65% of the 25-person redistribution unrelated to direct execution / F10 / F11 verbose while retaining 100% of the static priority
 * KV prefix invariance, original requirement anchor, hard constraints, A1–An acceptance, MACoT capsule, Web/UI real browser and anti-hole gate.
 * balanced / ultra-lean default is on, full default is off; `DSH_WORKPLAN_COMPACT_CHILD_PROMPT=0|1` can be overridden.
 */
export function compactDirectChildPromptEnabled(profile?: CostProfile): boolean {
  const explicit = parseExplicitBoolEnv('DSH_WORKPLAN_COMPACT_CHILD_PROMPT')
  if (explicit !== null) return explicit
  return (profile ?? resolveCostProfile()) !== 'full'
}

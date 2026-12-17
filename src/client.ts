/* dsh-workplan 11.3.0 · browser dashboard (warm cute style + online/offline awareness + unified progress + one-click cleanup)
 *
 * This rewrite does one thing only: turn `a workplan that is running` into a progress page **anyone can understand**.
 *
 * Four design baselines:
 *   1) The first screen answers only four questions: what is this job, where are we now, what is happening now, and what do you need to do;
 *   2) The page always has exactly one `biggest button`, which changes with state to: Start / Pause / Resume / Retry / Copy question / View results;
 *   3) Less common actions such as changing the budget, replanning, and viewing technical details are all tucked into `More` so beginners are not overwhelmed;
 *   4) The default is the warm cute style; users who prefer a clean look can still switch back to `Plain` with one click.
 *
 * Public contract (relied on by the host and unit tests; do not remove or change):
 *   module.id = 'dsh-workplan'
 *   inject    = ['slots', 'locale', 'layout']
 *   components: Dashboard / HeroCard / PlanListItem / PlanList / PackageCard / NodeCard /
 *               ResultsSection / StatePill / StateBadge / EmptyState / LoadingSkeleton /
 *               ErrorState / ConfirmDialog / BudgetDialog / HelpDialog / ArtifactDialog
 *   locales.zh / locales.en
 *   see the export table at the end of the file for internals
 *   apply(ctx) registers the two slots main and sidebar.panellist
 *
 * Host data endpoints:
 *   GET  /dsh-workplan/v11/plans                      list
 *   GET  /dsh-workplan/v11/plans?planId=…             details
 *   GET  /dsh-workplan/v11/artifact?planId=…&path=…   artifact file contents
 *   POST /dsh-workplan/v11/control?planId=…&action=run|hold|resume|cancel|budget|replan&value=…
 *
 * Constraints:
 *   - No third-party dependencies; React is provided by the host via require('react');
 *   - Uses only the two slots main / sidebar.panellist and does not replace the DSH root page;
 *   - Colors prefer the host's --dsw-alias-* theme variables, with built-in warm light/dark fallbacks;
 *   - Does not read other plugins' DOM or write global :root; all resources are cleaned up in apply.
 */

/* ═══════════════════════ 1. Host contract ═══════════════════════ */

interface Window {
  __ModuleLoader__?: {
    load(registration: { id: string; factory: (require: (id: string) => unknown) => unknown }): void
  }
}

interface PluginSlotApi {
  inject(name: string, factory: () => unknown): void
  register(options: Record<string, unknown>, component: unknown): unknown
}

interface PluginLocaleApi {
  register?(namespace: string, lang: string, messages: Record<string, string>): (() => void) | void
  bind?(namespace: string): ((key: string) => string) | undefined
}

interface PluginContext {
  effect(run: () => void | (() => void)): void
  slots: PluginSlotApi
  locale: PluginLocaleApi
  layout?: { selectPanel?(panelId: string): void }
}

interface ReactApi {
  createElement: (...args: any[]) => any
  Component: any
  useState: <T>(initial: T) => [T, (value: T | ((previous: T) => T)) => void]
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => void
  useCallback: <T extends (...args: any[]) => any>(fn: T, deps?: readonly unknown[]) => T
  useRef: <T>(initial: T) => { current: T }
}

type AnyProps = Record<string, any>
type TranslateFn = (key: string) => string

let ReactImpl: ReactApi | null = null

/** Unified element-creation entry: every component goes through it, so nothing misuses React before injection. */
const h = (type: any, props?: AnyProps | null, ...children: any[]): any => {
  if (!ReactImpl) throw new Error('React has not been injected yet')
  return ReactImpl.createElement(type, props ?? undefined, ...children)
}

/* ═══════════════════════ 2. Constants ═══════════════════════ */

const MODULE_ID = 'dsh-workplan'
const NAMESPACE = 'dsh-workplan'
const STYLE_ID = 'dsh-workplan-v11-styles'

const PLANS_ENDPOINT = '/dsh-workplan/v11/plans'
const CONTROL_ENDPOINT = '/dsh-workplan/v11/control'
const ARTIFACT_ENDPOINT = '/dsh-workplan/v11/artifact'

/** The list and details share one polling cadence: once every 5 seconds (the user confirmed keeping 5 seconds). */
const POLL_MS = 5000
/** The skeleton-screen message; unit tests and the host both check this exact copy. */
const LOADING_LABEL = 'Loading plan…'
/** Relative times ("just now", "a few minutes ago") refresh every 30 seconds. */
const CLOCK_MS = 30_000
/** Toast duration. */
const TOAST_MS = 4200

const MIN_BUDGET_TOKENS = 2_000
const BUDGET_PRESETS: readonly number[] = [50_000, 120_000, 300_000]

/** In the old host, user answers are only written into notes in a fixed format: `User answer: question → answer`. */
const ANSWER_NOTE_PATTERN = /^User answer:\s*(.+?)\s*→\s*(.+)$/

/* ═══════════════════════ 3. Dictionary ═══════════════════════ */

type WpAppearance = 'plain' | 'cute'
type MobileView = 'list' | 'detail' | 'results'
type PlanTab = 'overview' | 'steps' | 'results' | 'details'
type ToneName = 'ok' | 'busy' | 'warn' | 'bad' | 'idle' | 'skip' | 'accent'
type ToastKind = 'ok' | 'err' | 'info'

const LOCALE: Record<'zh' | 'en', Record<string, string>> = {
  zh: {
    panel: 'Task progress',
    title: 'Workplan',
    subtitle: 'Complex tasks are broken into steps automatically; track progress here',
    listTitle: 'Plans',
    refresh: 'Refresh',
    auto: 'Auto-refreshing',
    help: 'How to read',
    helpTitle: 'How to read this page',
    helpClose: 'Got it',
    loading: 'Loading plan…',
    emptyTitle: 'No workplans yet',
    emptyBody: 'When you start a fairly complex task in the conversation, its phases, progress, and results will appear here automatically.',
    emptyExample: 'Example: research three sources and write them up as a report',
    retry: 'Retry',
    failed: 'Cannot load the plan right now',
    failedBody: 'The network may be flaky or the plugin may be restarting; below is the last content read, which may be out of date.',
    currentPlan: 'Current plan',
    noDetail: 'Select a plan on the left to see its details',
    back: 'Back',
    progress: 'Progress',
    doneLabel: 'Done',
    doingLabel: 'In progress',
    waitingLabel: 'Waiting on previous',
    blockedLabel: 'Blocked',
    skippedLabel: 'Skipped',
    totalSteps: 'steps',
    steps: 'Steps',
    needYou: 'You only need to',
    nowDoing: 'What is happening now',
    nextUp: 'Next up',
    evidence: 'Check results',
    tech: 'Technical details (for troubleshooting)',
    usage: 'Usage & budget',
    decisions: 'Action log',
    notes: 'Process notes',
    pause: 'Pause',
    resume: 'Resume',
    run: 'Start',
    approve: 'Approve',
    reject: 'Reject',
    stepMode: 'Single step',
    newPlan: 'New plan',
    editPlan: 'Edit plan',
    templatesTab: 'Templates',
    changesTab: 'Change log',
    feedbackTab: 'Iteration feedback',
    planName: 'Plan name',
    budgetLimit: 'Budget limit',
    requirementsLabel: 'Requirements',
    addRequirement: 'Add requirement',
    phasesLabel: 'Phases & gates',
    exitGateLabel: 'Phase gate policy',
    risksLabel: 'Risks',
    addRisk: 'Add risk',
    advancedLabel: 'Advanced editing (JSON ops array, for tasks/acceptance/phases, etc.)',
    iterate: 'Iterate',
    saveAsTemplate: 'Save as template',
    createFromTemplate: 'Create from this template',
    editableLocked: 'The current state cannot be edited directly; saving will be rejected',
    stageChecklist: 'Phase gate checklist',
    requiredMark: 'Required',
    checklistHint: 'The phase can be approved only after every required checklist item is checked.',
    close: 'Close',
    suggestionTitle: 'This looks like a multi-step task',
    suggestionCreate: 'Create workplan',
    suggestionDismiss: 'Dismiss',
    retryStep: 'Retry failed steps',
    cancel: 'Cancel plan',
    confirmCancel: 'Confirm cancel',
    keep: 'Keep it',
    copyQuestion: 'Copy question',
    copied: 'Question copied; switch back to the conversation and paste it',
    cancelTitle: 'Cancel this plan?',
    cancelBody: 'Cancelling stops it immediately and keeps what has already been done. You can find it later under "Ended".',
    actionOk: 'Action complete',
    actionFail: 'That did not work; please try again',
    loadFailed: 'This plan cannot be opened right now',
    budgetTitle: 'Adjust budget',
    budgetBody: 'A larger budget lets the plan do more and takes more time.',
    save: 'Save',
    more: 'More',
    moreHint: 'Less common actions live here',
    viewResults: 'View results',
    cancelled: 'Cancelled',
    cancelledBody: 'Unfinished parts will not run again; completed steps are kept.',
    waiting: 'Waiting',
    prepared: 'Ready',
    preparing: 'Preparing',
    unknown: 'Unknown state',
    appearanceLabel: 'Appearance',
    appearancePlain: 'Plain',
    appearanceCute: 'Warm & cute',
    appearanceToCute: 'Switch to the warm cute style in one click',
    appearanceToPlain: 'Switch to the plain style in one click',
    appearanceHint: 'Switch the appearance in one click; both styles adapt to dark/light mode automatically',
    appearanceHelp: 'Use the small switch in the top-right corner to toggle between "Plain" and "Warm & cute" in one click.',
    step: 'Phase {n}',
    lanesCount: '{n} small tasks that can run in parallel',
    mergeTitle: 'Merge results',
    checksAllPass: 'All checks passed',
    checksSummary: '{pass} passed, {fail} failed',
    noChecks: 'No check results yet',
    artifacts: 'Artifacts',
    showDetails: 'Show details',
    hideDetails: 'Collapse',
    planId: 'Plan ID',
    updatedAt: 'Last updated',
    finishedAt: 'Finished at',
    createdAt: 'Created at',
    budgetPresetLow: 'Smaller (50k)',
    budgetPresetDefault: 'Default (120k)',
    budgetPresetHigh: 'Larger (300k)',
    budgetMin: 'At least 2000 tokens',
    budgetSaved: 'Budget saved; takes effect on the next refresh',
    tokens: 'tokens',
    refreshHint: 'Auto-refreshes every 5 seconds',
    noQuestions: 'No questions need your answer',
    failureReason: 'Why it did not succeed',
    fallbackTask: 'Untitled plan',
    unnamed: '(Untitled)',
    replan: 'Replan',
    replanHint: 'Only needed when the structure is unsuitable; completed work is not rerun',
    confirmReplan: 'Confirm replan',
    confirmReplanBody: 'The plan will be broken down again from the original task; completed steps are kept where possible and no work is wasted.',
    archive: 'Archive',
    cleanupStale: 'Clean up',
    staleGroup: 'Stalled / unfinished history',
    saveAndResume: 'Raise budget & resume',
  },
  en: {
    panel: 'Task progress',
    title: 'Workplan',
    subtitle: 'Complex tasks are split into steps; progress appears here',
    listTitle: 'Plans',
    refresh: 'Refresh',
    auto: 'Auto-refresh',
    help: 'How to read',
    helpTitle: 'How to read this page',
    helpClose: 'Got it',
    loading: 'Loading plan…',
    emptyTitle: 'No plan yet',
    emptyBody: 'Start a complex task in the chat; steps, progress and results will appear here.',
    emptyExample: 'Example: research three sources and write a report',
    retry: 'Retry',
    failed: 'Cannot load plans',
    failedBody: 'Network or plugin restart in progress. Below is the last loaded content, possibly stale.',
    currentPlan: 'Current plan',
    noDetail: 'Pick a plan on the left',
    back: 'Back',
    progress: 'Progress',
    doneLabel: 'Done',
    doingLabel: 'In progress',
    waitingLabel: 'Waiting',
    blockedLabel: 'Blocked',
    skippedLabel: 'Skipped',
    totalSteps: 'steps',
    steps: 'Steps',
    needYou: 'What you need to do',
    nowDoing: 'Happening now',
    nextUp: 'Next',
    evidence: 'Checks',
    tech: 'Technical details',
    usage: 'Usage & budget',
    decisions: 'Activity',
    notes: 'Notes',
    pause: 'Pause',
    resume: 'Resume',
    run: 'Start',
    approve: 'Approve',
    reject: 'Reject',
    stepMode: 'Run one step',
    newPlan: 'New plan',
    editPlan: 'Edit plan',
    templatesTab: 'Templates',
    changesTab: 'Changes',
    feedbackTab: 'Feedback',
    planName: 'Plan name',
    budgetLimit: 'Budget limit',
    requirementsLabel: 'Requirements',
    addRequirement: 'Add requirement',
    phasesLabel: 'Phases & gates',
    exitGateLabel: 'Exit gate',
    risksLabel: 'Risks',
    addRisk: 'Add risk',
    advancedLabel: 'Advanced (JSON ops array for tasks/acceptance/phases, etc.)',
    iterate: 'Iterate',
    saveAsTemplate: 'Save as template',
    createFromTemplate: 'Create from template',
    editableLocked: 'Not editable in this state; save will be rejected',
    stageChecklist: 'Stage gate checklist',
    requiredMark: 'required',
    checklistHint: 'Check all required items before approving this gate.',
    close: 'Close',
    suggestionTitle: 'Looks like a multi-step task',
    suggestionCreate: 'Create workplan',
    suggestionDismiss: 'Dismiss',
    retryStep: 'Retry failed step',
    cancel: 'Cancel plan',
    confirmCancel: 'Confirm cancel',
    keep: 'Keep plan',
    copyQuestion: 'Copy question',
    copied: 'Copied. Paste it back in the chat.',
    cancelTitle: 'Cancel this plan?',
    cancelBody: 'It stops immediately; completed work is kept. You can find it under Ended later.',
    actionOk: 'Done',
    actionFail: 'Action failed. Please try again.',
    loadFailed: 'This plan cannot be opened',
    budgetTitle: 'Adjust budget',
    budgetBody: 'A larger budget allows more work and takes longer.',
    save: 'Save',
    more: 'More',
    moreHint: 'Less common actions live here',
    viewResults: 'View results',
    cancelled: 'Cancelled',
    cancelledBody: 'Unfinished steps will not run; completed steps are kept.',
    waiting: 'Waiting',
    prepared: 'Ready',
    preparing: 'Preparing',
    unknown: 'Unknown state',
    appearanceLabel: 'Appearance',
    appearancePlain: 'Plain',
    appearanceCute: 'Warm',
    appearanceToCute: 'Switch to the warm cute style',
    appearanceToPlain: 'Switch to the plain style',
    appearanceHint: 'One-click appearance switch; both styles adapt to dark and light mode',
    appearanceHelp: 'Use the switch at the top right to flip between “Plain” and “Warm” in one click.',
    step: 'Step {n}',
    lanesCount: '{n} parallel tasks',
    mergeTitle: 'Merge results',
    checksAllPass: 'All checks passed',
    checksSummary: '{pass} passed, {fail} failed',
    noChecks: 'No checks yet',
    artifacts: 'Artifacts',
    showDetails: 'Show details',
    hideDetails: 'Hide',
    planId: 'Plan ID',
    updatedAt: 'Updated',
    finishedAt: 'Finished',
    createdAt: 'Created',
    budgetPresetLow: 'Lower (50k)',
    budgetPresetDefault: 'Default (120k)',
    budgetPresetHigh: 'Higher (300k)',
    budgetMin: 'Minimum 2000 tokens',
    budgetSaved: 'Budget saved; effective after refresh',
    tokens: 'tokens',
    refreshHint: 'Refreshes every 5s',
    noQuestions: 'No questions for you',
    failureReason: 'Why it failed',
    fallbackTask: 'Untitled plan',
    unnamed: '(untitled)',
    replan: 'Re-split',
    replanHint: 'Only when the structure is wrong; completed work is not re-run',
    confirmReplan: 'Confirm re-split',
    confirmReplanBody: 'The plan will be split again from the same task; finished steps are kept when possible.',
    archive: 'Archive',
    cleanupStale: 'Clean stale',
    staleGroup: 'Stale / Offline',
    saveAndResume: 'Raise & resume',
  },
}

/* ═══════════════════════ 4. State tables ═══════════════════════ */

interface StateMeta {
  label: string
  hint: string
  tone: ToneName
  icon: string
}

const PLAN_STATES: Record<string, StateMeta> = {
  'awaiting-confirm': { label: 'Needs your confirmation', hint: 'There is a key question you need to answer first before the plan can continue.', tone: 'warn', icon: 'alert' },
  'awaiting-approval': { label: 'Awaiting your approval', hint: 'The plan is ready; work starts only after you approve. You can also run a single step or reject it.', tone: 'warn', icon: 'alert' },
  'gate-pending': { label: 'Waiting for phase approval', hint: 'A phase is complete; the next phase starts only after you confirm.', tone: 'warn', icon: 'alert' },
  ready: { label: 'Ready', hint: 'The plan is ready; click "Start" to begin.', tone: 'accent', icon: 'play' },
  running: { label: 'Running', hint: 'Working through the plan; no need to watch constantly, you will be prompted if there is a problem.', tone: 'busy', icon: 'clock' },
  paused: { label: 'Paused', hint: 'The plan is paused at its current progress; click "Resume" to continue from where it stopped.', tone: 'idle', icon: 'pause' },
  blocked: { label: 'Blocked', hint: 'Some steps did not pass; retrying only makes up the failed ones and does not rerun completed work.', tone: 'bad', icon: 'alert' },
  done: { label: 'Done', hint: 'All steps passed their checks and the results are ready to view.', tone: 'ok', icon: 'check' },
  cancelled: { label: 'Cancelled', hint: 'Unfinished parts will not run.', tone: 'skip', icon: 'cancel' },
  draft: { label: 'Preparing', hint: 'Breaking down the plan; please wait.', tone: 'busy', icon: 'clock' },
}

const NODE_STATES: Record<string, StateMeta> = {
  pending: { label: 'Not started', hint: '', tone: 'idle', icon: 'circle' },
  ready: { label: 'Ready to run', hint: '', tone: 'accent', icon: 'play' },
  waiting: { label: 'Waiting on previous', hint: '', tone: 'idle', icon: 'clock' },
  expanding: { label: 'Expanding', hint: '', tone: 'busy', icon: 'clock' },
  running: { label: 'In progress', hint: '', tone: 'busy', icon: 'clock' },
  judging: { label: 'Checking', hint: '', tone: 'busy', icon: 'clock' },
  merging: { label: 'Merging', hint: '', tone: 'busy', icon: 'clock' },
  done: { label: 'Done', hint: '', tone: 'ok', icon: 'check' },
  blocked: { label: 'Blocked', hint: '', tone: 'bad', icon: 'alert' },
  skipped: { label: 'Skipped', hint: '', tone: 'skip', icon: 'cancel' },
}

const UNKNOWN_META: StateMeta = { label: 'Unknown state', hint: '', tone: 'idle', icon: 'circle' }

const ACTION_LABELS: Record<string, string> = {
  expand: 'Broke this phase into steps',
  'skip-expand': 'This phase does not need further breakdown',
  dispatch: 'Dispatched the task',
  verify: 'Checked the result of this step',
  repair: 'Retried this step with the issues',
  merge: 'Merged parallel results',
  stop: 'This step stopped',
  judge: 'Independent review',
}

/* ═══════════════════════ 5. View types ═══════════════════════ */

interface PlanRow {
  planId: string
  sessionId: string | null
  task: string
  state: string
  updatedAt: number
  done: number
  total: number
  sessionOnline?: boolean
  runningLive?: boolean
}

interface SuggestionRow {
  sessionId: string
  task: string
  kind: string
  at: number
}

interface CheckView {
  id?: string
  criterion?: string
  result?: string
  evidence?: string
}

interface ArtifactEntry {
  path?: string
  bytes?: number | null
}

interface CommandView {
  cmd?: string
  exit?: number | null
  source?: string
}

interface NodeReportView {
  status?: string
  summary?: string
  checks?: CheckView[]
  artifacts?: ArtifactEntry[]
  facts?: Record<string, unknown>
  commands?: CommandView[]
  openQuestions?: string[]
}

interface PlanNodeView {
  id: string
  kind: string
  parentId: string | null
  title: string
  goal: string
  deliverable: string
  state: string
  dependsOn: string[]
  acceptance: Array<{ id: string; text: string; check?: Record<string, unknown> }>
  readOnly: boolean
  workload: string
  taskKind: string
  effort: string
  effortReason: string
  covers: string[]
  steps: string[]
  laneIds: string[]
  mergeId: string | null
  attempts: number
  report: NodeReportView | null
  verify: { passed?: boolean; gaps?: string[] } | null
  failure: { message?: string; publicMessage?: string } | null
  budget: { used?: number; maxTokens?: number; estimated?: number } | null
  phaseId?: string | null
  priority?: string | null
}

interface PlanAnswerView {
  id?: string
  question: string
  answer: string
}

interface ClarificationQuestionView {
  id: string
  question: string
  whyMatters?: string
  options: string[]
  default?: string
}

interface ChecklistItemView {
  id: string
  text: string
  required: boolean
  checked: boolean
}

interface PhaseView {
  id: string
  kind: string
  name: string
  exitGate: string
  checklist: ChecklistItemView[]
}

interface GateView {
  id: string
  phaseId: string
  state: string
  feedback?: string
}

interface RiskView {
  id: string
  text: string
  severity: string
}

interface ChangeLogView {
  at: number
  actor: string
  revision: number
  summary: string
  changes?: unknown[]
}

interface FeedbackView {
  at: number
  text: string
  source?: string
}

interface ApprovalView {
  required: boolean
  state: string
  feedback?: string
}

interface TemplateRow {
  id: string
  name: string
  description: string
  builtin: boolean
  phaseCount: number
  packageCount: number
}

interface PlanDetailView {
  planId: string
  task: string
  state: string
  progress: { done: number; total: number; percent: number; ready: number; blocked: number; skipped: number }
  next: string[]
  summary: string
  pendingQuestions: string[]
  answers: PlanAnswerView[]
  clarification?: ClarificationQuestionView[]
  blueprintPending?: boolean
  assumptions: string[]
  requirements: Array<{ id: string; text: string }>
  notes: string[]
  decisions: Array<{ at: number; nodeId: string | null; action: string; reason: string }>
  nodes: PlanNodeView[]
  usage: {
    requests?: number
    inputTokens?: number
    outputTokens?: number
    cacheReadTokens?: number
    cacheWriteTokens?: number
    estimatedTokens?: number
  }
  budget: { maxTokens?: number; maxNodes?: number }
  updatedAt?: number
  createdAt?: number
  sessionOnline?: boolean
  runningLive?: boolean
  reconciledByHost?: boolean
  budgetShort?: boolean
  recommendedBudget?: number
  name?: string
  templateId?: string
  phases: PhaseView[]
  gates: GateView[]
  risks: RiskView[]
  changeLog: ChangeLogView[]
  feedback: FeedbackView[]
  revision: number
  parentPlanId?: string
  pendingPhaseGateId?: string
  approval?: ApprovalView
}

interface NodeGroups {
  packages: PlanNodeView[]
  lanes: PlanNodeView[]
  merges: PlanNodeView[]
  others: PlanNodeView[]
}

interface PlanCounts {
  done: number
  doing: number
  waiting: number
  blocked: number
  skipped: number
  pending: number
  total: number
}

interface PrimaryAction {
  label: string
  action: string
  tone: 'primary' | 'danger' | 'neutral'
  help: string
}

interface DashboardToast {
  kind: ToastKind
  text: string
}

/* ═══════════════════════ 6. Basic accessors and data narrowing ═══════════════════════ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function numOf(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function boolOf(value: unknown): boolean {
  return value === true
}

function stringListOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map(textOf).filter(Boolean) : []
}

/** List narrowing: drop bad rows and sort by update time descending. */
function normalizeList(raw: unknown): PlanRow[] {
  if (!isRecord(raw) || !Array.isArray(raw.plans)) return []
  const rows: PlanRow[] = []
  for (const item of raw.plans) {
    if (!isRecord(item)) continue
    const planId = textOf(item.planId)
    if (!planId) continue
    const total = numOf(item.total)
    const done = numOf(item.done)
    rows.push({
      planId,
      sessionId: textOf(item.sessionId) || null,
      task: textOf(item.task).slice(0, 300),
      state: textOf(item.state) || 'ready',
      updatedAt: numOf(item.updatedAt),
      done: total > 0 ? Math.min(done, total) : done,
      total,
      ...(typeof item.sessionOnline === 'boolean' ? { sessionOnline: item.sessionOnline } : {}),
      ...(typeof item.runningLive === 'boolean' ? { runningLive: item.runningLive } : {}),
    })
  }
  return rows.sort((left, right) => right.updatedAt - left.updatedAt)
}

function checkViewOf(raw: Record<string, unknown>): CheckView {
  return {
    id: textOf(raw.id),
    criterion: textOf(raw.criterion),
    result: textOf(raw.result),
    evidence: textOf(raw.evidence),
  }
}

function artifactViewOf(raw: Record<string, unknown>): ArtifactEntry | null {
  const path = textOf(raw.path)
  if (!path) return null
  return { path, bytes: typeof raw.bytes === 'number' && Number.isFinite(raw.bytes) ? raw.bytes : null }
}

function commandViewOf(raw: Record<string, unknown>): CommandView {
  return {
    cmd: textOf(raw.cmd),
    exit: typeof raw.exit === 'number' && Number.isFinite(raw.exit) ? raw.exit : null,
    source: textOf(raw.source),
  }
}

function reportViewOf(raw: unknown): NodeReportView | null {
  if (!isRecord(raw)) return null
  return {
    status: textOf(raw.status) || undefined,
    summary: textOf(raw.summary),
    checks: Array.isArray(raw.checks) ? raw.checks.filter(isRecord).map(checkViewOf) : [],
    artifacts: Array.isArray(raw.artifacts)
      ? raw.artifacts.filter(isRecord).map(artifactViewOf).filter((item): item is ArtifactEntry => item !== null)
      : [],
    facts: isRecord(raw.facts) ? raw.facts : {},
    commands: Array.isArray(raw.commands) ? raw.commands.filter(isRecord).map(commandViewOf) : [],
    openQuestions: stringListOf(raw.openQuestions),
  }
}

function acceptanceOf(raw: unknown): Array<{ id: string; text: string; check?: Record<string, unknown> }> {
  return Array.isArray(raw)
    ? raw.filter(isRecord).map((entry) => ({
        id: textOf(entry.id),
        text: textOf(entry.text),
        ...(isRecord(entry.check) ? { check: { ...entry.check } } : {}),
      }))
    : []
}

function nodeViewOf(item: Record<string, unknown>): PlanNodeView {
  return {
    id: textOf(item.id),
    kind: textOf(item.kind) || 'package',
    parentId: textOf(item.parentId) || null,
    title: textOf(item.title),
    goal: textOf(item.goal),
    deliverable: textOf(item.deliverable),
    state: textOf(item.state) || 'pending',
    dependsOn: stringListOf(item.dependsOn),
    acceptance: acceptanceOf(item.acceptance),
    readOnly: boolOf(item.readOnly),
    workload: textOf(item.workload),
    taskKind: textOf(item.taskKind),
    effort: textOf(item.effort),
    effortReason: textOf(item.effortReason),
    covers: stringListOf(item.covers),
    steps: stringListOf(item.steps),
    laneIds: stringListOf(item.laneIds),
    mergeId: textOf(item.mergeId) || null,
    attempts: numOf(item.attempts),
    report: reportViewOf(item.report),
    verify: isRecord(item.verify)
      ? { passed: boolOf(item.verify.passed), gaps: stringListOf(item.verify.gaps) }
      : null,
    failure: isRecord(item.failure)
      ? { message: textOf(item.failure.message), publicMessage: textOf(item.failure.publicMessage) }
      : null,
    budget: isRecord(item.budget)
      ? { used: numOf(item.budget.used), maxTokens: numOf(item.budget.maxTokens), estimated: numOf(item.budget.estimated) }
      : null,
    phaseId: textOf(item.phaseId) || null,
    priority: textOf(item.priority) || null,
  }
}

function decisionViewOf(entry: Record<string, unknown>): { at: number; nodeId: string | null; action: string; reason: string } {
  return {
    at: numOf(entry.at),
    nodeId: textOf(entry.nodeId) || null,
    action: textOf(entry.action),
    reason: textOf(entry.reason).slice(0, 300),
  }
}

function clarificationOf(raw: unknown): ClarificationQuestionView[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(isRecord)
    .map((item, index) => ({
      id: textOf(item.id) || 'q' + (index + 1),
      question: textOf(item.question),
      ...(textOf(item.whyMatters) ? { whyMatters: textOf(item.whyMatters) } : {}),
      options: stringListOf(item.options),
      ...(textOf(item.default) ? { default: textOf(item.default) } : {}),
    }))
    .filter((item) => item.question)
}

function answersOf(plan: Record<string, unknown>, notes: readonly string[]): PlanAnswerView[] {
  const structured = Array.isArray(plan.answers)
    ? plan.answers
        .filter(isRecord)
        .map((item) => ({
          ...(textOf(item.id) ? { id: textOf(item.id) } : {}),
          question: textOf(item.question),
          answer: textOf(item.answer),
        }))
        .filter((item) => item.question && item.answer)
    : []
  if (structured.length > 0) return structured
  const fromNotes: PlanAnswerView[] = []
  for (const note of notes) {
    const match = ANSWER_NOTE_PATTERN.exec(note)
    if (!match) continue
    const question = (match[1] ?? '').trim()
    const answer = (match[2] ?? '').trim()
    if (question && answer) fromNotes.push({ question, answer })
  }
  return fromNotes
}

function usageOf(raw: unknown): PlanDetailView['usage'] {
  if (!isRecord(raw)) return {}
  return {
    requests: numOf(raw.requests),
    inputTokens: numOf(raw.inputTokens),
    outputTokens: numOf(raw.outputTokens),
    cacheReadTokens: numOf(raw.cacheReadTokens),
    cacheWriteTokens: numOf(raw.cacheWriteTokens),
    estimatedTokens: numOf(raw.estimatedTokens),
  }
}

function checklistOf(raw: unknown): ChecklistItemView[] {
  if (!Array.isArray(raw)) return []
  const items: ChecklistItemView[] = []
  raw.filter(isRecord).forEach((item, index) => {
    const text = textOf(item.text)
    if (!text) return
    items.push({
      id: textOf(item.id) || 'chk-' + (index + 1),
      text,
      required: boolOf(item.required),
      checked: boolOf(item.checked),
    })
  })
  return items
}

function phasesOf(raw: unknown): PhaseView[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isRecord).map((item, index) => ({
    id: textOf(item.id) || 'phase-' + (index + 1),
    kind: textOf(item.kind) || 'custom',
    name: textOf(item.name) || 'Phase ' + (index + 1),
    exitGate: textOf(item.exitGate) || 'auto',
    checklist: checklistOf(item.checklist),
  }))
}

function gatesOf(raw: unknown): GateView[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isRecord).map((item, index) => ({
    id: textOf(item.id) || 'gate-' + (index + 1),
    phaseId: textOf(item.phaseId),
    state: textOf(item.state) || 'pending',
    ...(textOf(item.feedback) ? { feedback: textOf(item.feedback) } : {}),
  }))
}

function risksOf(raw: unknown): RiskView[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isRecord).map((item, index) => ({
    id: textOf(item.id) || 'K' + (index + 1),
    text: textOf(item.text),
    severity: textOf(item.severity) || 'medium',
  }))
}

function changeLogOf(raw: unknown): ChangeLogView[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isRecord).map((item) => ({
    at: numOf(item.at),
    actor: textOf(item.actor) || 'ui',
    revision: numOf(item.revision),
    summary: textOf(item.summary),
    changes: Array.isArray(item.changes) ? item.changes : [],
  }))
}

function feedbackOf(raw: unknown): FeedbackView[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(isRecord).map((item) => ({
    at: numOf(item.at),
    text: textOf(item.text),
    ...(textOf(item.source) ? { source: textOf(item.source) } : {}),
  }))
}

function normalizeDetail(raw: unknown): PlanDetailView | null {
  if (!isRecord(raw)) return null
  const plan = isRecord(raw.plan) ? raw.plan : raw
  if (!isRecord(plan)) return null
  const planId = textOf(plan.planId)
  if (!planId) return null

  const nodes = Array.isArray(plan.nodes) ? plan.nodes.filter(isRecord).map(nodeViewOf) : []
  const notes = Array.isArray(plan.notes) ? plan.notes.map(textOf).filter(Boolean).slice(-10) : []
  const progressRaw = isRecord(plan.progress) ? plan.progress : {}

  return {
    planId,
    task: textOf(plan.task).slice(0, 2_000),
    state: textOf(plan.state) || 'ready',
    progress: {
      done: numOf(progressRaw.done),
      total: numOf(progressRaw.total, nodes.length),
      percent: numOf(progressRaw.percent),
      ready: numOf(progressRaw.ready),
      blocked: numOf(progressRaw.blocked),
      skipped: numOf(progressRaw.skipped),
    },
    next: stringListOf(plan.next),
    summary: textOf(plan.summary).slice(0, 500),
    pendingQuestions: stringListOf(plan.pendingQuestions),
    answers: answersOf(plan, notes),
    clarification: clarificationOf(plan.clarification),
    blueprintPending: plan.blueprintPending === true,
    assumptions: stringListOf(plan.assumptions),
    requirements: Array.isArray(plan.requirements)
      ? plan.requirements.filter(isRecord).map((item) => ({ id: textOf(item.id), text: textOf(item.text) }))
      : [],
    notes,
    decisions: Array.isArray(plan.decisions) ? plan.decisions.filter(isRecord).map(decisionViewOf).slice(-8) : [],
    nodes,
    usage: usageOf(plan.usage),
    budget: isRecord(plan.budget) ? { maxTokens: numOf(plan.budget.maxTokens), maxNodes: numOf(plan.budget.maxNodes) } : {},
    updatedAt: numOf(plan.updatedAt),
    createdAt: numOf(plan.createdAt),
    ...(typeof plan.sessionOnline === 'boolean' ? { sessionOnline: plan.sessionOnline } : {}),
    ...(typeof plan.runningLive === 'boolean' ? { runningLive: plan.runningLive } : {}),
    ...(typeof plan.reconciledByHost === 'boolean' ? { reconciledByHost: plan.reconciledByHost } : {}),
    ...(typeof plan.budgetShort === 'boolean' ? { budgetShort: plan.budgetShort } : {}),
    ...(typeof plan.recommendedBudget === 'number' && Number.isFinite(plan.recommendedBudget)
      ? { recommendedBudget: plan.recommendedBudget }
      : {}),
    name: textOf(plan.name),
    templateId: textOf(plan.templateId),
    phases: phasesOf(plan.phases),
    gates: gatesOf(plan.gates),
    risks: risksOf(plan.risks),
    changeLog: changeLogOf(plan.changeLog),
    feedback: feedbackOf(plan.feedback),
    revision: numOf(plan.revision, 1),
    ...(textOf(plan.parentPlanId) ? { parentPlanId: textOf(plan.parentPlanId) } : {}),
    ...(textOf(plan.pendingPhaseGateId) ? { pendingPhaseGateId: textOf(plan.pendingPhaseGateId) } : {}),
    ...(isRecord(plan.approval)
      ? {
          approval: {
            required: boolOf(plan.approval.required),
            state: textOf(plan.approval.state) || 'pending',
            ...(textOf(plan.approval.feedback) ? { feedback: textOf(plan.approval.feedback) } : {}),
          },
        }
      : {}),
  }
}

/* ═══════════════════════ 7. Derived calculations ═══════════════════════ */

function stateMeta(state: string, kind: 'plan' | 'node' = 'plan'): StateMeta {
  const table = kind === 'plan' ? PLAN_STATES : NODE_STATES
  return table[state] ?? UNKNOWN_META
}

function stateLabel(state: string, kind: 'plan' | 'node' = 'plan'): string {
  return stateMeta(state, kind).label
}

function stateTone(state: string, kind: 'plan' | 'node' = 'plan'): string {
  return stateMeta(state, kind).tone
}

function nodeTone(state: string): string {
  return stateTone(state, 'node')
}

function groupNodes(nodes: readonly PlanNodeView[]): NodeGroups {
  const groups: NodeGroups = { packages: [], lanes: [], merges: [], others: [] }
  for (const node of nodes) {
    if (node.kind === 'package') groups.packages.push(node)
    else if (node.kind === 'lane') groups.lanes.push(node)
    else if (node.kind === 'merge') groups.merges.push(node)
    else groups.others.push(node)
  }
  return groups
}

/** 11.3.0 unified overall progress: includes actual work subtasks and the final merge step (only excludes expanded container parent packages). */
function countsOf(nodes: readonly PlanNodeView[]): PlanCounts {
  const expandedParentIds = new Set<string>()
  for (const node of nodes) {
    if (node.kind !== 'package') continue
    const hasChildren = nodes.some((child) => child.parentId === node.id && (child.kind === 'lane' || child.kind === 'merge'))
    if (hasChildren) expandedParentIds.add(node.id)
  }
  const counts: PlanCounts = { done: 0, doing: 0, waiting: 0, blocked: 0, skipped: 0, pending: 0, total: 0 }
  const activeStates = new Set(['running', 'judging', 'merging', 'expanding'])
  for (const node of nodes) {
    if (expandedParentIds.has(node.id)) continue
    counts.total += 1
    if (node.state === 'done') counts.done += 1
    else if (activeStates.has(node.state)) counts.doing += 1
    else if (node.state === 'waiting') counts.waiting += 1
    else if (node.state === 'blocked') counts.blocked += 1
    else if (node.state === 'skipped') counts.skipped += 1
    else counts.pending += 1
  }
  return counts
}

function percentOf(detail: PlanDetailView): number {
  if (detail.state === 'done') return 100
  if (detail.progress.total > 0) {
    const raw = detail.progress.percent || Math.round((detail.progress.done / detail.progress.total) * 100)
    return detail.progress.done < detail.progress.total ? Math.min(99, raw) : raw
  }
  const counts = countsOf(detail.nodes)
  const raw = counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0
  return counts.done < counts.total ? Math.min(99, raw) : raw
}

function runningNodes(detail: PlanDetailView): PlanNodeView[] {
  const active = new Set(['running', 'judging', 'merging', 'expanding'])
  return detail.nodes.filter((node) => active.has(node.state))
}

function blockedNodes(detail: PlanDetailView): PlanNodeView[] {
  return detail.nodes.filter((node) => node.state === 'blocked')
}

function failureText(node: PlanNodeView): string {
  return node.failure?.publicMessage || node.failure?.message || node.verify?.gaps?.[0] || node.report?.summary || ''
}

/** Primary button: exactly one per state, and always aligned with "what should be done right now". */
function primaryActionOf(detail: PlanDetailView): PrimaryAction | null {
  if (detail.sessionOnline === false && detail.state !== 'done' && detail.state !== 'cancelled') {
    return {
      label: LOCALE.zh.archive ?? 'Archive',
      action: 'archive',
      tone: 'neutral',
      help: 'The conversation window for this plan is closed; click to archive it directly into history.',
    }
  }
  switch (detail.state) {
    case 'awaiting-approval':
      return { label: LOCALE.zh.approve ?? 'Approve', action: 'approve', tone: 'primary', help: 'Click to approve the plan; work starts only after approval.' }
    case 'gate-pending':
      return { label: LOCALE.zh.approve ?? 'Approve', action: 'approve', tone: 'primary', help: 'Click to approve this phase gate; approve it after ticking every required checklist item.' }
    case 'ready':
      return { label: LOCALE.zh.run ?? 'Start', action: 'run', tone: 'primary', help: 'Click to start running.' }
    case 'running':
      return { label: LOCALE.zh.pause ?? 'Pause', action: 'hold', tone: 'primary', help: 'You can go do something else; no need to watch constantly.' }
    case 'paused':
      return { label: LOCALE.zh.resume ?? 'Resume', action: 'resume', tone: 'primary', help: 'Continue from where it stopped.' }
    case 'blocked':
      return { label: LOCALE.zh.retryStep ?? 'Retry failed steps', action: 'resume', tone: 'primary', help: 'Only retry failed steps; completed work is not rerun.' }
    case 'awaiting-confirm':
      if (detail.blueprintPending === true && (detail.answers ?? []).length > 0) {
        return { label: 'Build plan', action: 'retry_blueprint', tone: 'primary', help: 'Your answers are saved; click to ask the AI to build the work steps from them.' }
      }
      if (detail.pendingQuestions.length > 0) {
        return { label: 'Use recommended defaults', action: 'use_defaults', tone: 'primary', help: 'Continue with the recommended answers for these questions; you can still edit the plan later.' }
      }
      return { label: LOCALE.zh.copyQuestion ?? 'Copy question', action: 'copy', tone: 'primary', help: 'Copy the question below, switch back to the conversation, and answer it.' }
    case 'done':
      return { label: LOCALE.zh.viewResults ?? 'View results', action: 'results', tone: 'neutral', help: 'View the finished results and check evidence.' }
    default:
      return null
  }
}

function humanAction(action: string): string {
  return ACTION_LABELS[action] ?? 'Performed an action'
}

function shortTask(task: string): string {
  const clean = String(task ?? '').replace(/\s+/g, ' ').trim()
  return clean.length > 0 ? clean : 'Untitled plan'
}

function nodeDisplayTitle(node: PlanNodeView): string {
  return node.title || node.goal || node.deliverable || 'Untitled step'
}

function nowDoingText(detail: PlanDetailView, running: readonly PlanNodeView[]): string {
  if (running.length > 0) return running.slice(0, 2).map(nodeDisplayTitle).join('、')
  switch (detail.state) {
    case 'gate-pending':
      return 'This phase is complete and is waiting for you to approve the phase gate.'
    case 'awaiting-approval':
      return 'The plan is ready and waiting for your approval; it has not started running yet.'
    case 'done':
      return 'No steps are running; everything is done.'
    case 'blocked':
      return 'Some steps are blocked; later steps are waiting for them.'
    case 'paused':
      return 'The plan is paused in place and is not doing anything.'
    case 'running':
      return detail.nodes.length > 0 ? 'This round is complete; lining up the next step.' : 'Preparing the first step.'
    case 'awaiting-confirm':
      return 'Waiting for your answer; it will continue automatically once you answer.'
    case 'ready':
      return 'Not started yet; click "Start" to begin.'
    case 'draft':
      return 'Breaking down the plan; please wait.'
    case 'cancelled':
      return 'The plan is cancelled and will not run again.'
    default:
      return 'Not started yet.'
  }
}

function needYouText(detail: PlanDetailView): string {
  switch (detail.state) {
    case 'gate-pending':
      return 'Please check the phase gate checklist and approve, or reject with a reason.'
    case 'awaiting-approval':
      return 'Please approve this plan first; you can also click "Single step" to run just one step, or reject with a reason.'
    case 'awaiting-confirm': {
      const questions = detail.pendingQuestions ?? []
      return questions.length > 0
        ? `Answer first: ${questions[0]}; the plan continues automatically after you answer.`
        : 'Answer the questions below; the plan continues automatically after you answer.'
    }
    case 'blocked':
      return 'Click "Retry failed steps" to try again; if it keeps failing, cancel and go back to the conversation to try another way.'
    case 'done':
      return 'Nothing needed from you; the results are ready to view.'
    case 'cancelled':
      return 'This plan is cancelled; nothing is needed from you.'
    case 'paused':
      return 'Click "Resume" to continue, or cancel if you no longer want it.'
    case 'ready':
      return 'Just click "Start".'
    default:
      return 'Nothing needed from you; if there is a problem it will be shown here.'
  }
}

function shouldShowDetailSkeleton(loading: boolean, detail: PlanDetailView | null, error: string | null, rowCount: number): boolean {
  if (detail) return false
  if (error) return false
  return loading || rowCount > 0
}

/* ═══════════════════════ 8. Formatting ═══════════════════════ */

function fmtTokens(value: number | undefined): string {
  const n = Math.max(0, Math.floor(numOf(value)))
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

function fmtRelative(value: number, now = Date.now()): string {
  if (!value) return ''
  const diff = Math.max(0, now - value)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return 'Just now'
  if (diff < hour) return `${Math.floor(diff / minute)} min ago`
  if (diff < day) return `${Math.floor(diff / hour)} hr ago`
  if (diff < 7 * day) return `${Math.floor(diff / day)} days ago`
  const date = new Date(value)
  return `${date.getMonth() + 1}/${date.getDate()}`
}

function formatClock(value: number): string {
  if (!value) return ''
  const date = new Date(value)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function factText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/* ═══════════════════════ 9. Requests ═══════════════════════ */

function controlUrl(planId: string, action: string, value?: number, autoResume?: boolean): string {
  const base = planId
    ? `${CONTROL_ENDPOINT}?planId=${encodeURIComponent(planId)}&action=${encodeURIComponent(action)}`
    : `${CONTROL_ENDPOINT}?action=${encodeURIComponent(action)}`
  const withValue = value === undefined ? base : `${base}&value=${encodeURIComponent(String(value))}`
  return autoResume ? `${withValue}&autoResume=1` : withValue
}

function artifactUrl(planId: string, path: string): string {
  return `${ARTIFACT_ENDPOINT}?planId=${encodeURIComponent(planId)}&path=${encodeURIComponent(path)}`
}

async function requestJson(url: string, options?: RequestInit): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin', ...options })
  if (!response.ok) {
    let detail = ''
    try {
      const body = (await response.json()) as { error?: unknown; note?: unknown }
      if (typeof body.error === 'string') detail = body.error
      else if (typeof body.note === 'string') detail = body.note
    } catch {
      // Non-JSON error body; fall back to the status code
    }
    throw new Error(detail || `HTTP ${response.status}`)
  }
  return response.json()
}

/* ═══════════════════════ 10. Appearance state machine (cute by default) ═══════════════════════ */

const APPEARANCE_KEY = 'dsh-workplan:appearance:v1'
const APPEARANCE_PLAIN: WpAppearance = 'plain'
const APPEARANCE_CUTE: WpAppearance = 'cute'
/** Default appearance: warm and cute (the user explicitly chose "keep the toggle, cute by default"). */
const APPEARANCE_DEFAULT: WpAppearance = APPEARANCE_CUTE

const appearanceListeners = new Set<(value: WpAppearance) => void>()

/** Read the last selected appearance; in private mode or with storage disabled, quietly fall back to the default "warm & cute". */
function readAppearance(): WpAppearance {
  try {
    if (typeof window === 'undefined') return APPEARANCE_DEFAULT
    const saved = window.localStorage?.getItem(APPEARANCE_KEY)
    if (saved === APPEARANCE_CUTE) return APPEARANCE_CUTE
    if (saved === APPEARANCE_PLAIN) return APPEARANCE_PLAIN
    return APPEARANCE_DEFAULT
  } catch {
    return APPEARANCE_DEFAULT
  }
}

let appearanceState: WpAppearance = readAppearance()

function notifyAppearance(value: WpAppearance): void {
  for (const listener of appearanceListeners) {
    try {
      listener(value)
    } catch {
      // A failing subscriber must not take down the whole panel
    }
  }
}

function persistAppearance(value: WpAppearance): void {
  try {
    if (typeof window === 'undefined') return
    window.localStorage?.setItem(APPEARANCE_KEY, value)
  } catch {
    // When storage is unavailable, apply only for this session without interrupting the user
  }
}

function applyAppearance(value: WpAppearance, persist = true): WpAppearance {
  const next = value === APPEARANCE_PLAIN ? APPEARANCE_PLAIN : APPEARANCE_CUTE
  appearanceState = next
  if (persist) persistAppearance(next)
  notifyAppearance(next)
  return next
}

function toggleAppearance(): WpAppearance {
  return applyAppearance(appearanceState === APPEARANCE_CUTE ? APPEARANCE_PLAIN : APPEARANCE_CUTE)
}

function subscribeAppearance(listener: (value: WpAppearance) => void): () => void {
  appearanceListeners.add(listener)
  return () => {
    appearanceListeners.delete(listener)
  }
}

function useAppearance(): [WpAppearance, () => void] {
  const React = ReactImpl!
  const [value, setValue] = React.useState<WpAppearance>(appearanceState)
  React.useEffect(() => {
    setValue(appearanceState)
    return subscribeAppearance(setValue)
  }, [])
  return [value, toggleAppearance]
}

/* ═══════════════════════ 11. Icons ═══════════════════════ */

type IconShape = Array<[string, Record<string, unknown>]>

const ICON_SHAPES: Record<string, IconShape> = {
  check: [['path', { d: 'M20 6 9 17l-5-5' }]],
  clock: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v5l3 2' }]],
  alert: [
    ['path', { d: 'M12 3 2.7 20a1 1 0 0 0 .9 1.5h16.8a1 1 0 0 0 .9-1.5L12 3Z' }],
    ['path', { d: 'M12 9v5' }],
    ['path', { d: 'M12 17.5v.2' }],
  ],
  play: [['path', { d: 'm8 5 11 7-11 7V5Z' }]],
  pause: [['path', { d: 'M8 5v14' }], ['path', { d: 'M16 5v14' }]],
  cancel: [['path', { d: 'M6 6l12 12' }], ['path', { d: 'M18 6 6 18' }]],
  circle: [['circle', { cx: 12, cy: 12, r: 8 }]],
  refresh: [['path', { d: 'M20 11a8 8 0 1 0-2.3 5.7' }], ['path', { d: 'M20 5v6h-6' }]],
  copy: [['rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }], ['path', { d: 'M5 15V5a2 2 0 0 1 2-2h10' }]],
  chevron: [['path', { d: 'm9 6 6 6-6 6' }]],
  back: [['path', { d: 'M15 18l-6-6 6-6' }]],
  list: [
    ['path', { d: 'M8 6h13' }],
    ['path', { d: 'M8 12h13' }],
    ['path', { d: 'M8 18h13' }],
    ['path', { d: 'M3 6h.01' }],
    ['path', { d: 'M3 12h.01' }],
    ['path', { d: 'M3 18h.01' }],
  ],
  spark: [
    ['path', { d: 'M12 3v3' }],
    ['path', { d: 'M12 18v3' }],
    ['path', { d: 'M3 12h3' }],
    ['path', { d: 'M18 12h3' }],
    ['path', { d: 'm5.6 5.6 2.1 2.1' }],
    ['path', { d: 'm16.3 16.3 2.1 2.1' }],
    ['path', { d: 'm18.4 5.6-2.1 2.1' }],
    ['path', { d: 'm7.7 16.3-2.1 2.1' }],
  ],
  sparkle: [['path', { d: 'M12 3.2 13.9 9 19.8 10.9 13.9 12.8 12 18.6 10.1 12.8 4.2 10.9 10.1 9 12 3.2Z' }]],
  heart: [['path', { d: 'M12 20.3C7.4 17 4.2 14.3 4.2 10.8 4.2 8.2 6.2 6.1 8.7 6.1c1.5 0 2.8.9 3.3 2.1.5-1.2 1.8-2.1 3.3-2.1 2.5 0 4.5 2.1 4.5 4.7 0 3.5-3.2 6.2-7.8 9.5Z' }]],
  help: [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M9.6 9.2a2.6 2.6 0 0 1 5 .9c0 1.8-2.6 2-2.6 3.9' }],
    ['path', { d: 'M12 17.4v.2' }],
  ],
  sliders: [
    ['path', { d: 'M4 7h10' }],
    ['path', { d: 'M18 7h2' }],
    ['path', { d: 'M4 17h4' }],
    ['path', { d: 'M12 17h8' }],
    ['circle', { cx: 16, cy: 7, r: 2 }],
    ['circle', { cx: 10, cy: 17, r: 2 }],
  ],
}

const FALLBACK_ICON: IconShape = ICON_SHAPES.circle ?? [['circle', { cx: 12, cy: 12, r: 8 }]]

function iconShape(name: string): IconShape {
  return ICON_SHAPES[name] ?? FALLBACK_ICON
}

function Icon(props: { name: string; size?: number }): any {
  const size = props.size ?? 18
  const shape = iconShape(props.name)
  return h(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.9,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
    },
    shape.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })),
  )
}

/* ═══════════════════════ 12. Basic controls ═══════════════════════ */

function Button(props: AnyProps): any {
  const variant = typeof props.variant === 'string' ? props.variant : 'ghost'
  const disabled = props.disabled === true
  return h(
    'button',
    {
      type: 'button',
      className: `wp-btn wp-btn-${variant}${props.className ? ` ${props.className}` : ''}`,
      onClick: disabled ? undefined : props.onClick,
      disabled: disabled ? true : undefined,
      'aria-busy': props.busy === true ? 'true' : undefined,
      'aria-label': props.ariaLabel,
      title: props.title,
      autoFocus: props.autoFocus === true ? true : undefined,
      'data-wp-primary': props.primary ? 'true' : undefined,
    },
    props.icon ? h(Icon, { name: props.icon, size: 18 }) : null,
    props.children,
  )
}

function StateDot(props: { state: string; kind?: 'plan' | 'node' }): any {
  return h('span', { className: `wp-dot tone-${stateTone(props.state, props.kind ?? 'plan')}`, 'aria-hidden': 'true' })
}

function StatePill(props: { state: string; kind?: 'plan' | 'node' }): any {
  const meta = stateMeta(props.state, props.kind ?? 'plan')
  return h(
    'span',
    { className: `wp-pill tone-${meta.tone}` },
    h('span', { className: 'wp-pill-dot', 'aria-hidden': 'true' }),
    meta.label,
  )
}

/** Toggle the appearance in one click: Warm & cute ⇄ Plain. It looks like a switch, behaves like a toggle, and its state is visible to screen readers. */
function AppearanceToggle(props: { appearance: WpAppearance; onToggle: () => void; t: TranslateFn }): any {
  const cute = props.appearance === APPEARANCE_CUTE
  const nextAction = cute ? props.t('appearanceToPlain') : props.t('appearanceToCute')
  return h(
    'button',
    {
      type: 'button',
      className: `wp-appearance ${cute ? 'is-cute' : 'is-plain'}`,
      onClick: props.onToggle,
      role: 'switch',
      'aria-checked': cute ? 'true' : 'false',
      'aria-label': `${props.t('appearanceLabel')} · ${props.t('appearanceCute')}`,
      title: `${props.t('appearanceHint')} · ${nextAction}`,
      'data-wp-appearance-toggle': props.appearance,
    },
    h(
      'span',
      { className: 'wp-appearance-track', 'aria-hidden': 'true' },
      h(
        'span',
        { className: 'wp-appearance-label is-plain' },
        h(Icon, { name: 'sparkle', size: 13 }),
        h('span', { className: 'wp-appearance-text' }, props.t('appearancePlain')),
      ),
      h(
        'span',
        { className: 'wp-appearance-label is-cute' },
        h(Icon, { name: 'heart', size: 13 }),
        h('span', { className: 'wp-appearance-text' }, props.t('appearanceCute')),
      ),
      h('span', { className: 'wp-appearance-thumb', 'aria-hidden': 'true' }),
    ),
  )
}

/* ═══════════════════════ 13. Shared status blocks ═══════════════════════ */

function EmptyState(props: { t: TranslateFn; onNew?: () => void }): any {
  return h(
    'div',
    { className: 'wp-empty' },
    h('div', { className: 'wp-empty-icon' }, h(Icon, { name: 'list', size: 30 })),
    h('h2', { className: 'wp-empty-title' }, 'No tasks yet'),
    h('p', { className: 'wp-empty-body' }, 'Create a task here, or start a complex task in the conversation. Its phases, progress, and results will appear here automatically.'),
    props.onNew ? h(Button, { variant: 'primary', icon: 'spark', onClick: props.onNew }, 'New task') : null,
    h('div', { className: 'wp-empty-hint' }, h(Icon, { name: 'spark', size: 16 }), h('span', null, props.t('emptyExample'))),
  )
}

function LoadingSkeleton(): any {
  return h(
    'div',
    { className: 'wp-skeleton-wrap', 'aria-busy': 'true', 'aria-label': LOADING_LABEL },
    h('div', { className: 'wp-skeleton-label' }, LOADING_LABEL),
    h('div', { className: 'wp-skeleton wp-skeleton-hero' }),
    h('div', { className: 'wp-skeleton wp-skeleton-line' }),
    h('div', { className: 'wp-skeleton wp-skeleton-line short' }),
    h('div', { className: 'wp-skeleton wp-skeleton-card' }),
    h('div', { className: 'wp-skeleton wp-skeleton-card' }),
  )
}

function ErrorState(props: { message: string; staleAt?: number; onRetry: () => void; t: TranslateFn }): any {
  return h(
    'div',
    { className: 'wp-error', role: 'alert' },
    h('div', { className: 'wp-error-icon' }, h(Icon, { name: 'alert', size: 22 })),
    h(
      'div',
      { className: 'wp-error-body' },
      h('div', { className: 'wp-error-title' }, props.t('failed')),
      h('div', { className: 'wp-error-text' }, props.t('failedBody')),
      props.staleAt ? h('div', { className: 'wp-error-meta' }, `Last read: ${formatClock(props.staleAt)}`) : null,
      h('details', { className: 'wp-tech' }, h('summary', null, 'View technical reason'), h('div', { className: 'wp-tech-body' }, props.message)),
    ),
    h(Button, { onClick: props.onRetry, icon: 'refresh', variant: 'outline' }, props.t('retry')),
  )
}

/* ═══════════════════════ 14. Progress ═══════════════════════ */

function StatChip(props: { label: string; value: number; tone: string; icon: string }): any {
  return h(
    'div',
    { className: `wp-stat tone-${props.tone}` },
    h('span', { className: 'wp-stat-icon' }, h(Icon, { name: props.icon, size: 14 })),
    h('span', { className: 'wp-stat-value' }, String(props.value)),
    h('span', { className: 'wp-stat-label' }, props.label),
  )
}

function ProgressBlock(props: { counts: PlanCounts; percent: number }): any {
  const counts = props.counts
  const total = Math.max(1, counts.total)
  const percent = Math.max(0, Math.min(100, props.percent))
  const parts: Array<['done' | 'doing' | 'blocked' | 'skipped' | 'pending', number]> = [
    ['done', counts.done],
    ['doing', counts.doing],
    ['blocked', counts.blocked],
    ['skipped', counts.skipped],
    ['pending', Math.max(0, total - counts.done - counts.doing - counts.blocked - counts.skipped)],
  ]
  return h(
    'div',
    { className: 'wp-progress-block' },
    h(
      'div',
      { className: 'wp-progress-head' },
      h('span', { className: 'wp-progress-label' }, 'Done'),
      h('strong', { className: 'wp-progress-value' }, `${counts.done} / ${counts.total} steps`),
      h('span', { className: 'wp-progress-percent' }, `${percent}%`),
    ),
    h(
      'div',
      {
        className: 'wp-progress',
        role: 'progressbar',
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': percent,
        'aria-label': `Progress ${percent}%`,
      },
      parts.map(([key, value]) =>
        value > 0 ? h('span', { key, className: `wp-progress-part is-${key}`, style: { flexGrow: value } }) : null,
      ),
    ),
    h(
      'div',
      { className: 'wp-stats' },
      h(StatChip, { label: 'Done', value: counts.done, tone: 'ok', icon: 'check' }),
      counts.doing > 0 ? h(StatChip, { label: 'In progress', value: counts.doing, tone: 'busy', icon: 'clock' }) : null,
      counts.waiting > 0 ? h(StatChip, { label: 'Waiting on previous', value: counts.waiting, tone: 'idle', icon: 'clock' }) : null,
      counts.blocked > 0 ? h(StatChip, { label: 'Blocked', value: counts.blocked, tone: 'bad', icon: 'alert' }) : null,
      counts.skipped > 0 ? h(StatChip, { label: 'Skipped', value: counts.skipped, tone: 'skip', icon: 'cancel' }) : null,
    ),
  )
}

/* ═══════════════════════ 15. Plan list ═══════════════════════ */

function PlanListItem(props: { row: PlanRow; active: boolean; onSelect: (id: string) => void; t: TranslateFn; now: number }): any {
  const row = props.row
  const percent = row.total > 0 ? Math.round((row.done / row.total) * 100) : 0
  const group = taskGroupOf(row.state)
  return h(
    'button',
    {
      type: 'button',
      className: 'wp-plan-row group-' + group + (props.active ? ' is-active' : ''),
      onClick: () => props.onSelect(row.planId),
      'aria-current': props.active ? 'page' : undefined,
    },
    h(
      'span',
      { className: 'wp-plan-row-top' },
      h(StateDot, { state: row.state }),
      h('span', { className: 'wp-plan-row-state' }, stateLabel(row.state)),
      row.sessionOnline === false && row.state !== 'done' && row.state !== 'cancelled'
        ? h('span', { className: 'wp-tag' }, 'Offline')
        : null,
      props.active ? h('span', { className: 'wp-tag wp-current' }, 'Current') : null,
      h('span', { className: 'wp-plan-row-time' }, fmtRelative(row.updatedAt, props.now)),
    ),
    h('span', { className: 'wp-plan-row-title', title: row.task }, shortTask(row.task)),
    h(
      'span',
      { className: 'wp-plan-row-meta' },
      h('span', { className: 'wp-mini-bar', 'aria-hidden': 'true' }, h('span', { className: 'wp-mini-bar-fill', style: { width: percent + '%' } })),
      h('span', null, row.total > 0 ? row.done + ' / ' + row.total + ' steps' : percent + '%'),
    ),
  )
}

function PlanList(props: {
  rows: PlanRow[]
  totalRows: number
  selected: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onCleanupStale?: () => void
  onShowAll: () => void
  search: string
  onSearchChange: (value: string) => void
  t: TranslateFn
  now: number
}): any {
  const groupOrder: TaskGroup[] = ['needs', 'active', 'done', 'archived']
  const groupLabel: Record<TaskGroup, string> = {
    needs: 'Needs you',
    active: 'In progress',
    done: 'Done',
    archived: 'Archived',
  }
  const grouped = new Map<TaskGroup, PlanRow[]>()
  for (const row of props.rows) {
    const group = taskGroupOf(row.state)
    const list = grouped.get(group) ?? []
    list.push(row)
    grouped.set(group, list)
  }
  const offline = props.rows.filter(
    (row) => row.sessionOnline === false && row.state !== 'done' && row.state !== 'cancelled',
  )
  const countLabel =
    props.totalRows !== props.rows.length
      ? props.rows.length + ' / ' + props.totalRows
      : String(props.rows.length)
  return h(
    'div',
    { className: 'wp-list' },
    h(
      'div',
      { className: 'wp-list-head' },
      h(
        'div',
        { className: 'wp-list-title-row' },
        h('h2', { className: 'wp-list-title' }, 'Tasks'),
        h('span', { className: 'wp-list-count' }, countLabel),
      ),
      h(
        Button,
        {
          variant: 'ghost',
          icon: 'spark',
          className: 'wp-list-new',
          onClick: props.onNew,
          title: 'New task',
          ariaLabel: 'New task',
        },
        'New',
      ),
    ),
    h(
      'div',
      { className: 'wp-list-search' },
      h('input', {
        type: 'search',
        value: props.search,
        placeholder: 'Search tasks',
        'aria-label': 'Search tasks',
        onChange: (event: any) => props.onSearchChange(event.target.value),
      }),
      props.search
        ? h(
            'button',
            {
              type: 'button',
              className: 'wp-list-search-clear',
              'aria-label': 'Clear search',
              title: 'Clear search',
              onClick: () => props.onSearchChange(''),
            },
            h(Icon, { name: 'cancel', size: 14 }),
          )
        : null,
    ),
    offline.length > 0 && props.onCleanupStale
      ? h(
          'div',
          { className: 'wp-list-stale' },
          h('span', null, String(offline.length) + ' offline'),
          h(
            'button',
            {
              type: 'button',
              className: 'wp-link-btn',
              onClick: () => props.onCleanupStale?.(),
            },
            props.t('cleanupStale'),
          ),
        )
      : null,
    props.rows.length === 0
      ? h(
          'div',
          { className: 'wp-list-empty' },
          h('span', null, 'No tasks match this view.'),
          h('button', { type: 'button', className: 'wp-link-btn', onClick: props.onShowAll }, 'Show all tasks'),
        )
      : groupOrder.map((group) => {
          const list = grouped.get(group) ?? []
          if (list.length === 0) return null
          return h(
            'div',
            { key: group, className: 'wp-list-group-wrap' },
            h(
              'div',
              { className: 'wp-list-group' },
              h('span', null, groupLabel[group]),
              h('span', { className: 'wp-list-group-count' }, String(list.length)),
            ),
            list.map((row) =>
              h(PlanListItem, {
                key: row.planId,
                row,
                active: props.selected === row.planId,
                onSelect: props.onSelect,
                t: props.t,
                now: props.now,
              }),
            ),
          )
        }),
  )
}

/* ═══════════════════════ 16. Hero card (big button + more) ═══════════════════════ */

function TaskTitle(props: { text: string }): any {
  const React = ReactImpl!
  const [expanded, setExpanded] = React.useState(false)
  const long = props.text.length > 140
  return h(
    'div',
    { className: 'wp-hero-title-wrap' },
    h('h1', { className: `wp-hero-title ${long && !expanded ? 'is-clamped' : ''}`, id: 'wp-hero-title', title: props.text }, props.text),
    long
      ? h(
          'button',
          { type: 'button', className: 'wp-link-btn', onClick: () => setExpanded(!expanded), 'aria-expanded': expanded },
          expanded ? 'Collapse' : 'Show full text',
        )
      : null,
  )
}

function primaryButtonIcon(action: string): string {
  if (action === 'retry_blueprint') return 'spark'
  if (action === 'use_defaults') return 'spark'
  if (action === 'copy') return 'copy'
  if (action === 'reject') return 'cancel'
  if (action === 'step') return 'play'
  if (action === 'approve') return 'check'
  if (action === 'hold') return 'pause'
  if (action === 'archive') return 'cancel'
  if (action === 'resume' || action === 'run') return 'play'
  return 'check'
}

/** "More": less common actions live here; the first screen keeps only one big button. */
function MorePanel(props: {
  detail: PlanDetailView
  t: TranslateFn
  onAction: (action: string) => void
  onCancel: () => void
  onReplan: () => void
  onBudget: () => void
  onShowTech: () => void
  onRefresh: () => void
}): any {
  const detail = props.detail
  const canManage = detail.state !== 'done' && detail.state !== 'cancelled'
  return h(
    'details',
    { className: 'wp-more' },
    h(
      'summary',
      { className: 'wp-more-summary' },
      h(Icon, { name: 'sliders', size: 16 }),
      h('span', null, props.t('more')),
      h('span', { className: 'wp-more-hint' }, props.t('moreHint')),
    ),
    h(
      'div',
      { className: 'wp-more-body' },
      detail.state === 'done'
        ? h(Button, { variant: 'outline', icon: 'refresh', onClick: () => props.onAction('iterate'), className: 'wp-more-btn' }, props.t('iterate'))
        : null,
      canManage ? h(Button, { variant: 'outline', icon: 'sliders', onClick: props.onBudget, className: 'wp-more-btn' }, props.t('budgetTitle')) : null,
      canManage ? h(Button, { variant: 'outline', icon: 'refresh', onClick: props.onReplan, className: 'wp-more-btn' }, props.t('replan')) : null,
      h(Button, { variant: 'outline', icon: 'list', onClick: props.onShowTech, className: 'wp-more-btn' }, props.t('tech')),
      h(Button, { variant: 'ghost', icon: 'refresh', onClick: props.onRefresh, className: 'wp-more-btn' }, props.t('refresh')),
      canManage ? h(Button, { variant: 'danger-ghost', onClick: props.onCancel, className: 'wp-more-btn wp-more-danger' }, props.t('cancel')) : null,
    ),
  )
}

function HeroCard(props: {
  detail: PlanDetailView
  t: TranslateFn
  onAction: (action: string) => void
  onCancel: () => void
  onReplan?: () => void
  onBudget?: () => void
  onShowTech?: () => void
  onRefresh?: () => void
  onToggleChecklist?: (phaseId: string, checklist: ChecklistItemView[]) => void
  busy: boolean
}): any {
  const detail = props.detail
  const meta = stateMeta(detail.state)
  const counts = countsOf(detail.nodes)
  const percent = percentOf(detail)
  const primary = primaryActionOf(detail)
  const running = runningNodes(detail)
  const blocked = blockedNodes(detail)
  const stageCount = detail.nodes.filter((node) => node.kind === 'package').length
  const answers = detail.answers ?? []
  const pendingQuestions = detail.pendingQuestions ?? []
  const pendingGate = detail.pendingPhaseGateId
    ? (detail.gates ?? []).find((gate) => gate.id === detail.pendingPhaseGateId)
    : null
  const gatePhase = pendingGate
    ? (detail.phases ?? []).find((phase) => phase.id === pendingGate.phaseId)
    : null

  return h(
    'section',
    { className: `wp-hero tone-${meta.tone}`, 'aria-labelledby': 'wp-hero-title' },
    h(
      'div',
      { className: 'wp-hero-lead' },
      h('div', { className: `wp-state-orb tone-${meta.tone}`, 'aria-hidden': 'true' }, h(Icon, { name: meta.icon, size: 24 })),
      h(
        'div',
        { className: 'wp-hero-lead-main' },
        h(
          'div',
          { className: 'wp-hero-eyebrow' },
          h('span', null, props.t('currentPlan')),
          h('span', { role: 'status', 'aria-live': 'polite' }, h(StatePill, { state: detail.state })),
          detail.sessionOnline === false && detail.state !== 'done' && detail.state !== 'cancelled'
            ? h('span', { className: 'wp-tag' }, 'Session offline')
            : null,
        ),
        h(TaskTitle, { key: detail.planId, text: shortTask(detail.task) }),
        h('p', { className: 'wp-hero-hint' }, meta.hint),
        h(
          'div',
          { className: 'wp-hero-meta' },
          h('span', null, `Updated ${detail.updatedAt ? fmtRelative(detail.updatedAt) : 'just now'}`),
          h('span', null, `${stageCount} phases · ${counts.total} steps`),
        ),
      ),
    ),
    // ★ Big button: the most prominent thing on the card; changes automatically with state
    h(
      'div',
      { className: 'wp-primary-zone' },
      primary
        ? h(
            Button,
            {
              variant: 'primary',
              primary: true,
              className: 'wp-primary-big',
              busy: props.busy,
              disabled: props.busy,
              icon: primaryButtonIcon(primary.action),
              onClick: () => props.onAction(primary.action),
            },
            h('span', { className: 'wp-primary-big-label' }, primary.label),
          )
        : h('div', { className: 'wp-primary-note' }, nowDoingText(detail, running)),
      primary ? h('span', { className: 'wp-action-help' }, primary.help) : null,
    ),
    (detail.state === 'awaiting-approval' || detail.state === 'gate-pending')
      ? h(
          'div',
          { className: 'wp-callout-actions' },
          detail.state === 'awaiting-approval'
            ? h(Button, { variant: 'outline', icon: 'play', disabled: props.busy, onClick: () => props.onAction('step') }, props.t('stepMode'))
            : null,
          h(Button, { variant: 'danger-ghost', disabled: props.busy, onClick: () => props.onAction('reject') }, props.t('reject')),
        )
      : null,
    gatePhase
      ? h(
          'div',
          { className: 'wp-callout tone-warn' },
          h('div', { className: 'wp-callout-title' }, props.t('stageChecklist') + ': ' + gatePhase.name),
          gatePhase.checklist.map((item, index) =>
            h(
              'label',
              { key: item.id, style: { display: 'flex', alignItems: 'center', gap: '6px', margin: '4px 0' } },
              h('input', {
                type: 'checkbox',
                checked: item.checked,
                disabled: props.busy,
                onChange: (event: any) => {
                  const next = gatePhase.checklist.map((entry, idx) => idx === index ? { ...entry, checked: event.target.checked } : entry)
                  props.onToggleChecklist?.(gatePhase.id, next)
                },
              }),
              h('span', null, item.text + (item.required ? ' (' + props.t('requiredMark') + ')' : '')),
            ),
          ),
          h('div', { className: 'wp-callout-hint' }, props.t('checklistHint')),
        )
      : null,
    answers.length > 0
      ? h(
          'div',
          { className: 'wp-confirmed' },
          h('div', { className: 'wp-confirmed-title' }, h(Icon, { name: 'check', size: 15 }), 'Confirmed scope (these are what will be executed)'),
          answers.map((item, index) =>
            h('div', { key: index, className: 'wp-confirmed-item' }, `${item.question} → ${item.answer}`),
          ),
        )
      : null,
    h(ProgressBlock, { counts, percent }),
    h(
      'div',
      { className: 'wp-hero-grid' },
      h(
        'div',
        { className: 'wp-hero-cell' },
        h('h3', { className: 'wp-cell-title' }, props.t('nowDoing')),
        h('p', { className: 'wp-cell-text' }, nowDoingText(detail, running)),
      ),
      h(
        'div',
        { className: 'wp-hero-cell' },
        h('h3', { className: 'wp-cell-title' }, props.t('needYou')),
        h('p', { className: 'wp-cell-text' }, needYouText(detail)),
      ),
    ),
    pendingQuestions.length > 0
      ? h(
          'div',
          { className: 'wp-callout tone-warn', role: 'status' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Needs your answer'),
          h(
            'ul',
            { className: 'wp-questions' },
            pendingQuestions.map((question, index) => h('li', { key: index }, question)),
          ),
          h('div', { className: 'wp-callout-actions' }, h(Button, { variant: 'outline', icon: 'copy', onClick: () => props.onAction('copy') }, props.t('copyQuestion'))),
          h('div', { className: 'wp-callout-hint' }, 'Answer these in the conversation, or use the recommended defaults to continue right away.'),
        )
      : null,
    detail.sessionOnline === false && detail.state !== 'done' && detail.state !== 'cancelled'
      ? h(
          'div',
          { className: 'wp-callout tone-warn' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Its conversation window is closed'),
          h('p', { className: 'wp-callout-text' }, 'The chat session this plan belongs to is offline, so its status will no longer update automatically. You can click "Archive" to clear it right away, or go back to the original conversation to continue.'),
        )
      : null,
    detail.reconciledByHost === true && detail.state === 'done'
      ? h(
          'div',
          { className: 'wp-confirmed' },
          h('div', { className: 'wp-confirmed-title' }, h(Icon, { name: 'check', size: 15 }), 'Automatically reconciled and closed against the delivered result in the main conversation'),
        )
      : null,
    detail.state === 'paused' && detail.budgetShort
      ? h(
          'div',
          { className: 'wp-callout tone-warn' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Paused: budget exhausted'),
          h(
            'p',
            { className: 'wp-callout-text' },
            detail.recommendedBudget
              ? `Current usage is close to the limit; consider raising it to ${(detail.recommendedBudget / 10_000).toFixed(0)}0k tokens before continuing.`
              : 'The current budget is exhausted; raise it before continuing.',
          ),
          h('div', { className: 'wp-callout-actions' }, h(Button, { variant: 'primary', icon: 'play', onClick: () => props.onBudget?.() }, props.t('saveAndResume'))),
        )
      : null,
    blocked.length > 0 && detail.state === 'blocked'
      ? h(
          'div',
          { className: 'wp-callout tone-bad' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Why it is blocked'),
          h('p', { className: 'wp-callout-text' }, blocked[0] ? failureText(blocked[0]) || 'This step did not pass its checks.' : 'This step did not pass its checks.'),
          h('div', { className: 'wp-callout-hint' }, 'Retrying only makes up failed steps; completed work is not rerun.'),
        )
      : null,
    // ★ More: advanced actions tucked inside
    h(MorePanel, {
      detail,
      t: props.t,
      onAction: props.onAction,
      onCancel: props.onCancel,
      onReplan: props.onReplan ?? (() => {}),
      onBudget: props.onBudget ?? (() => {}),
      onShowTech: props.onShowTech ?? (() => {}),
      onRefresh: props.onRefresh ?? (() => {}),
    }),
  )
}

/* ═══════════════════════ 17. Evidence, steps, phases ═══════════════════════ */

function EvidenceDetails(props: { node: PlanNodeView; t: TranslateFn }): any {
  const checks = props.node.report?.checks ?? []
  const acceptanceById = new Map(props.node.acceptance.map((item) => [item.id, item.text]))
  const pass = checks.filter((check) => check.result === 'pass').length
  const fail = checks.filter((check) => check.result === 'fail').length
  const artifacts = props.node.report?.artifacts ?? []

  if (checks.length === 0) {
    return h('div', { className: 'wp-evidence-empty' }, h(Icon, { name: 'circle', size: 14 }), props.t('noChecks'))
  }

  const sorted = [...checks].sort((left, right) => (left.result === 'fail' ? -1 : 0) - (right.result === 'fail' ? -1 : 0))
  return h(
    'details',
    { className: 'wp-evidence' },
    h(
      'summary',
      null,
      h(Icon, { name: fail > 0 ? 'alert' : 'check', size: 15 }),
      h(Icon, { name: 'chevron', size: 12 }),
      fail > 0 ? `${fail} failed, ${pass} passed` : `${pass} checks all passed (click to open)`,
    ),
    h(
      'div',
      { className: 'wp-checks' },
      sorted.map((check, index) =>
        h(
          'div',
          {
            key: index,
            className: `wp-check ${check.result === 'fail' ? 'is-fail' : check.result === 'pass' ? 'is-pass' : ''}`,
          },
          h('span', { className: 'wp-check-icon' }, h(Icon, { name: check.result === 'fail' ? 'alert' : check.result === 'pass' ? 'check' : 'clock', size: 14 })),
          h(
            'div',
            { className: 'wp-check-body' },
            h('div', { className: 'wp-check-title' }, acceptanceById.get(check.id ?? '') ?? check.criterion ?? 'Check item'),
            h('div', { className: 'wp-check-evidence' }, check.evidence || 'No evidence recorded'),
          ),
        ),
      ),
    ),
    artifacts.length > 0 ? h('div', { className: 'wp-artifacts' }, `Artifacts: ${artifacts.length}`) : null,
  )
}

const EFFORT_LABELS: Record<string, string> = {
  low: 'Light reasoning',
  medium: 'Standard reasoning',
  high: 'Deep reasoning',
  xhigh: 'Very deep reasoning',
  max: 'Max',
}

function effortLabel(level: string): string {
  return EFFORT_LABELS[level] ?? level
}

function NodeCard(props: { node: PlanNodeView; t: TranslateFn }): any {
  const node = props.node
  const meta = stateMeta(node.state, 'node')
  const summary = node.report?.summary || node.goal || node.deliverable
  return h(
    'article',
    { className: `wp-step tone-${meta.tone}` },
    h(
      'div',
      { className: 'wp-step-head' },
      h('span', { className: 'wp-step-state' }, h('span', { className: `wp-step-state-icon tone-${meta.tone}` }, h(Icon, { name: meta.icon, size: 16 })), meta.label),
      h('h3', { className: 'wp-step-title' }, nodeDisplayTitle(node)),
      node.effort
        ? h('span', { className: 'wp-pill', title: node.effortReason || `Reasoning effort: ${node.effort}` }, effortLabel(node.effort))
        : null,
      node.attempts > 1 ? h('span', { className: 'wp-step-attempts' }, `Attempt ${node.attempts}`) : null,
    ),
    summary ? h('p', { className: 'wp-step-summary' }, summary.slice(0, 240)) : null,
    node.deliverable && node.deliverable !== summary ? h('div', { className: 'wp-step-meta' }, `Deliverable: ${node.deliverable}`) : null,
    node.state === 'blocked' ? h('div', { className: 'wp-step-fail' }, failureText(node) || 'This step did not pass its checks.') : null,
    h(EvidenceDetails, { node, t: props.t }),
    node.verify?.gaps?.length ? h('div', { className: 'wp-gaps' }, node.verify.gaps.slice(0, 3).join('；')) : null,
    h(
      'div',
      { className: 'wp-step-tech' },
      h('details', null, h('summary', null, 'Technical ID'), h('div', { className: 'wp-tech-line' }, `${node.id} · ${node.kind}${node.readOnly ? ' · read-only' : ''}`)),
    ),
  )
}

function PackageCard(props: { pkg: PlanNodeView; lanes: PlanNodeView[]; merge: PlanNodeView | null; t: TranslateFn; index?: number; open?: boolean }): any {
  const pkg = props.pkg
  const meta = stateMeta(pkg.state, 'node')
  const index = props.index ?? 0
  const [initialOpen] = ReactImpl!.useState(props.open === true)
  const lanes = props.lanes
  const done = lanes.filter((lane) => lane.state === 'done').length

  return h(
    'details',
    { className: `wp-stage tone-${meta.tone}`, open: initialOpen ? true : undefined },
    h(
      'summary',
      { className: 'wp-stage-summary' },
      h('span', { className: 'wp-stage-index' }, String(index + 1)),
      h(
        'span',
        { className: 'wp-stage-main' },
        h('span', { className: 'wp-stage-title' }, pkg.title || 'Untitled task group'),
        h(
          'span',
          { className: 'wp-stage-meta' },
          lanes.length > 0 ? `${lanes.length} small tasks that can run in parallel` : 'One step',
          lanes.length > 0 ? ` · ${done}/${lanes.length} done` : '',
        ),
      ),
      h(StatePill, { state: pkg.state, kind: 'node' }),
      h('span', { className: 'wp-stage-chevron' }, h(Icon, { name: 'chevron', size: 16 })),
    ),
    h(
      'div',
      { className: 'wp-stage-body' },
      pkg.goal ? h('p', { className: 'wp-stage-goal' }, pkg.goal.slice(0, 220)) : null,
      lanes.length > 0
        ? h('div', { className: 'wp-lanes' }, lanes.map((lane) => h(NodeCard, { key: lane.id, node: lane, t: props.t })))
        : h(NodeCard, { node: pkg, t: props.t }),
      props.merge
        ? h('div', { className: 'wp-merge' }, h('div', { className: 'wp-merge-label' }, props.t('mergeTitle')), h(NodeCard, { node: props.merge, t: props.t }))
        : null,
    ),
  )
}

/* ═══════════════════════ 18. Results section ═══════════════════════ */

function ResultEvidence(props: { node: PlanNodeView }): any {
  const report = props.node.report
  if (!report) return null
  const checks = report.checks ?? []
  const facts = Object.entries(report.facts ?? {})
  const commands = report.commands ?? []
  const gaps = props.node.verify?.gaps ?? []
  const pass = checks.filter((check) => check.result === 'pass').length
  const fail = checks.filter((check) => check.result === 'fail').length
  if (checks.length === 0 && facts.length === 0 && commands.length === 0 && gaps.length === 0) return null
  return h(
    'details',
    { className: 'wp-result-evidence' },
    h(
      'summary',
      null,
      h(Icon, { name: 'chevron', size: 13 }),
      `Check evidence · ${pass} passed${fail > 0 ? ` / ${fail} failed` : ''}${facts.length > 0 ? ` · ${facts.length} facts (click to open)` : ''}`,
    ),
    checks.length > 0
      ? h(
          'div',
          { className: 'wp-checks' },
          checks.map((check, index) =>
            h(
              'div',
              { key: index, className: `wp-check ${check.result === 'fail' ? 'is-fail' : check.result === 'pass' ? 'is-pass' : ''}` },
              h('span', { className: 'wp-check-icon' }, h(Icon, { name: check.result === 'fail' ? 'alert' : check.result === 'pass' ? 'check' : 'clock', size: 14 })),
              h(
                'div',
                { className: 'wp-check-body' },
                h('div', { className: 'wp-check-title' }, check.criterion || check.id || 'Check item'),
                h('div', { className: 'wp-check-evidence' }, check.evidence || 'No evidence recorded'),
              ),
            ),
          ),
        )
      : null,
    facts.length > 0
      ? h(
          'div',
          { className: 'wp-result-facts' },
          facts.map(([key, value], index) =>
            h(
              'div',
              { key: index, className: 'wp-result-fact' },
              h('span', { className: 'wp-result-fact-key' }, key),
              h('span', { className: 'wp-result-fact-value' }, factText(value)),
            ),
          ),
        )
      : null,
    commands.length > 0
      ? h(
          'div',
          { className: 'wp-result-commands' },
          h('div', { className: 'wp-result-files-title' }, `Commands executed (${commands.length})`),
          commands.map((command, index) => h('div', { key: index, className: 'wp-tech-line' }, `${command.cmd ?? ''} → exit code ${command.exit ?? 'none'}`)),
        )
      : null,
    gaps.length > 0 ? h('div', { className: 'wp-gaps' }, gaps.join('；')) : null,
  )
}

function ResultsSection(props: {
  detail: PlanDetailView
  t: TranslateFn
  onCopy: (text: string) => void
  onOpenArtifact: (path: string) => void
  onBack?: () => void
  backLabel?: string
}): any {
  const artifacts: Array<{ path: string; bytes: number; title: string }> = []
  const seenArtifacts = new Set<string>()
  for (const node of props.detail.nodes) {
    for (const artifact of node.report?.artifacts ?? []) {
      if (!artifact.path || seenArtifacts.has(artifact.path)) continue
      seenArtifacts.add(artifact.path)
      artifacts.push({ path: artifact.path, bytes: artifact.bytes ?? 0, title: node.title })
    }
  }

  const summaries = props.detail.nodes
    .filter((node) => node.state === 'done' && (node.report || node.deliverable))
    .map((node) => {
      const fileLike = /\.[A-Za-z0-9]{1,8}$/.test(node.deliverable)
      const missing = fileLike && !artifacts.some((artifact) => artifact.path === node.deliverable)
      return {
        title: node.kind === 'merge' ? `Merged · ${node.title}` : node.kind === 'lane' ? `Small task · ${node.title}` : `Phase · ${node.title}`,
        summary: node.report?.summary || (node.deliverable ? `Deliverable: ${node.deliverable}` : 'Done'),
        missing,
        node,
      }
    })

  const empty = artifacts.length === 0 && summaries.length === 0
  if (empty && props.detail.state !== 'done') return null

  const subParts: string[] = []
  if (artifacts.length > 0) subParts.push(`${artifacts.length} artifact files`)
  if (summaries.length > 0) subParts.push(`${summaries.length} step conclusions`)

  return h(
    'section',
    { className: 'wp-section wp-results', id: 'wp-results' },
    h(
      'div',
      { className: 'wp-section-head' },
      h('h2', { className: 'wp-section-title' }, 'Results'),
      h('span', { className: 'wp-section-sub' }, subParts.length > 0 ? `What has been produced · ${subParts.join(' · ')}` : 'What has been produced'),
    ),
    empty ? null : h('p', { className: 'wp-results-guide' }, 'Start with the artifact files (click "View content" to read the full text), then look at each step\'s conclusion and check evidence.'),
    artifacts.length > 0
      ? h(
          'div',
          { className: 'wp-result-files' },
          h('div', { className: 'wp-result-files-title' }, 'Artifact files (click "View content" to read the text directly)'),
          artifacts.map((artifact, index) =>
            h(
              'div',
              { key: index, className: 'wp-result-file' },
              h(
                'div',
                { className: 'wp-result-file-main' },
                h('span', { className: 'wp-result-path', title: artifact.path }, artifact.path),
                artifact.bytes > 0 ? h('span', { className: 'wp-result-bytes' }, `${artifact.bytes} bytes`) : null,
              ),
              h(
                'div',
                { className: 'wp-result-file-actions' },
                h(Button, { variant: 'outline', onClick: () => props.onOpenArtifact(artifact.path), ariaLabel: 'View file content' }, 'View content'),
                h(Button, { variant: 'ghost', icon: 'copy', onClick: () => props.onCopy(artifact.path), ariaLabel: 'Copy path' }, 'Copy'),
              ),
            ),
          ),
        )
      : empty
        ? h('div', { className: 'wp-result-summary' }, 'This plan has no standalone artifact files; each step\'s check results are below.')
        : null,
    summaries.length > 0
      ? h(
          'div',
          { className: 'wp-result-list' },
          summaries.map((item, index) =>
            h(
              'div',
              { key: index, className: 'wp-result-item' },
              h('div', { className: 'wp-result-title' }, item.title),
              h('div', { className: 'wp-result-summary' }, item.summary),
              item.missing ? h('div', { className: 'wp-result-missing' }, 'A declared final file is not in the artifact list and may not have been generated.') : null,
              h(ResultEvidence, { node: item.node }),
            ),
          ),
        )
      : null,
    h(
      'div',
      { className: 'wp-result-end' },
      h('span', null, `That is the complete result: ${artifacts.length} files · ${summaries.length} steps. Use the Steps and Details tabs to inspect the execution.`),
      props.onBack ? h(Button, { variant: 'outline', icon: 'back', onClick: props.onBack }, props.backLabel ?? 'Back to details') : null,
    ),
  )
}

function StepsSection(props: { detail: PlanDetailView; t: TranslateFn }): any {
  const groups = groupNodes(props.detail.nodes)
  const lanesByParent = new Map<string, PlanNodeView[]>()
  for (const lane of groups.lanes) {
    if (!lane.parentId) continue
    const list = lanesByParent.get(lane.parentId) ?? []
    list.push(lane)
    lanesByParent.set(lane.parentId, list)
  }
  const mergeByParent = new Map<string, PlanNodeView>()
  for (const merge of groups.merges) {
    if (merge.parentId) mergeByParent.set(merge.parentId, merge)
  }
  return h(
    'section',
    { className: 'wp-section', id: 'wp-steps' },
    h(
      'div',
      { className: 'wp-section-head' },
      h('h2', { className: 'wp-section-title' }, 'Execution process'),
      h('span', { className: 'wp-section-sub' }, `${groups.packages.length} phases · ${props.detail.nodes.length} steps`),
    ),
    groups.packages.map((pkg, index) =>
      h(PackageCard, {
        key: `${props.detail.planId}:${pkg.id}`,
        pkg,
        lanes: lanesByParent.get(pkg.id) ?? [],
        merge: mergeByParent.get(pkg.id) ?? null,
        t: props.t,
        index,
        open: index === 0 || pkg.state === 'running' || pkg.state === 'blocked',
      }),
    ),
    groups.others.map((node) => h(NodeCard, { key: node.id, node, t: props.t })),
  )
}

/* ═══════════════════════ 19. Collapsible details ═══════════════════════ */

function UsageDetails(props: { detail: PlanDetailView; t: TranslateFn; onBudget: () => void }): any {
  const usage = props.detail.usage
  const max = props.detail.budget.maxTokens ?? 0
  const used =
    (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0) + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0) + (usage.estimatedTokens ?? 0)
  const percent = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0
  return h(
    'details',
    { className: 'wp-section wp-fold' },
    h('summary', null, h('span', null, `Usage & budget · ${percent}%`), h('span', { className: 'wp-fold-hint' }, `${fmtTokens(used)} / ${fmtTokens(max)} tokens`)),
    h(
      'div',
      { className: 'wp-fold-body' },
      h('div', { className: 'wp-usage-bar' }, h('span', { style: { width: `${percent}%` } })),
      h(
        'div',
        { className: 'wp-kv-list' },
        h('span', null, `Requests: ${usage.requests ?? 0}`),
        h('span', null, `Input ${fmtTokens(usage.inputTokens)}`),
        h('span', null, `Output ${fmtTokens(usage.outputTokens)}`),
        h('span', null, `Cache ${fmtTokens((usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0))}`),
      ),
      props.detail.state !== 'done' && props.detail.state !== 'cancelled'
        ? h(Button, { variant: 'outline', onClick: props.onBudget }, props.t('budgetTitle'))
        : null,
    ),
  )
}

function ActivityDetails(props: { detail: PlanDetailView; t: TranslateFn }): any {
  if (props.detail.decisions.length === 0) return null
  return h(
    'details',
    { className: 'wp-section wp-fold' },
    h('summary', null, `Action log (${props.detail.decisions.length})`),
    h(
      'div',
      { className: 'wp-fold-body' },
      h(
        'ul',
        { className: 'wp-activity' },
        props.detail.decisions.map((entry, index) =>
          h(
            'li',
            { key: index },
            h('span', { className: 'wp-activity-time' }, formatClock(entry.at)),
            h('span', { className: 'wp-activity-text' }, humanAction(entry.action)),
            entry.reason ? h('span', { className: 'wp-activity-reason' }, entry.reason) : null,
          ),
        ),
      ),
    ),
  )
}

function TechDetails(props: { detail: PlanDetailView; t: TranslateFn; open?: boolean }): any {
  const detail = props.detail
  return h(
    'details',
    { className: 'wp-section wp-fold wp-tech', open: props.open ? true : undefined },
    h('summary', null, props.t('tech')),
    h(
      'div',
      { className: 'wp-fold-body' },
      h(
        'div',
        { className: 'wp-kv-list' },
        h('span', null, `Plan ID: ${detail.planId}`),
        h('span', null, `Raw state: ${detail.state}`),
        h('span', null, `Steps: ${detail.nodes.length}`),
        h('span', null, `Budget: ${fmtTokens(detail.budget.maxTokens)} tokens`),
      ),
      h(
        'div',
        { className: 'wp-tech-nodes' },
        detail.nodes.map((node) =>
          h(
            'div',
            { key: node.id, className: 'wp-tech-line' },
            `${node.id} · ${node.kind} · ${node.state}${node.effort ? ` · ${node.effort}` : ''}${node.covers.length > 0 ? ` · covers ${node.covers.join(',')}` : ''}${node.readOnly ? ' · read-only' : ''}`,
          ),
        ),
      ),
      detail.requirements.length > 0
        ? h(
            'details',
            null,
            h('summary', null, `Requirements (${detail.requirements.length})`),
            h(
              'ul',
              { className: 'wp-tech-list' },
              detail.requirements.map((item, index) => h('li', { key: index }, `${item.id}：${item.text}`)),
            ),
          )
        : null,
      detail.decisions.length > 0
        ? h(
            'div',
            null,
            h('div', { className: 'wp-tech-sub' }, 'Action log (raw)'),
            h(
              'ul',
              { className: 'wp-tech-list' },
              detail.decisions.map((entry, index) =>
                h('li', { key: index }, `${formatClock(entry.at)} ${entry.action}${entry.nodeId ? ` · ${entry.nodeId}` : ''}：${entry.reason}`),
              ),
            ),
          )
        : null,
      h(
        'div',
        null,
        h('div', { className: 'wp-tech-sub' }, 'Process notes'),
        detail.notes.length > 0
          ? h('ul', { className: 'wp-tech-list' }, detail.notes.map((note, index) => h('li', { key: index }, note)))
          : h('div', { className: 'wp-tech-line' }, 'None'),
      ),
    ),
  )
}

/* ═══════════════════════ 20. Dialogs and notices ═══════════════════════ */

function ArtifactDialog(props: { planId: string; path: string; onClose: () => void }): any {
  const React = ReactImpl!
  const [state, setState] = React.useState<{ loading: boolean; text: string; error: string; truncated: boolean }>({
    loading: true,
    text: '',
    error: '',
    truncated: false,
  })
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    let alive = true
    requestJson(artifactUrl(props.planId, props.path))
      .then((raw) => {
        if (!alive) return
        const record = isRecord(raw) ? raw : {}
        setState({
          loading: false,
          text: typeof record.text === 'string' ? record.text : '',
          error: '',
          truncated: record.truncated === true,
        })
      })
      .catch((caught) => {
        if (!alive) return
        const message = caught instanceof Error ? caught.message : 'Failed to load'
        setState({
          loading: false,
          text: '',
          truncated: false,
          error: message.includes('404') ? 'File content preview will work after restarting DSH once; the file list above is already complete.' : message,
        })
      })
    return () => {
      alive = false
    }
  }, [props.planId, props.path])

  const copy = (): void => {
    try {
      void navigator.clipboard
        ?.writeText(state.text)
        .then(() => setCopied(true))
        .catch(() => setCopied(false))
    } catch {
      setCopied(false)
    }
  }

  return h(
    'div',
    { className: 'wp-modal-backdrop', role: 'presentation', onClick: props.onClose },
    h(
      'div',
      { className: 'wp-modal wp-modal-wide', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wp-artifact-title', onClick: (event: any) => event.stopPropagation() },
      h('h2', { className: 'wp-modal-title', id: 'wp-artifact-title' }, 'File content'),
      h('div', { className: 'wp-artifact-path' }, props.path),
      state.loading
        ? h('div', { className: 'wp-artifact-loading' }, 'Loading file…')
        : state.error
          ? h('div', { className: 'wp-error-text' }, state.error)
          : h('pre', { className: 'wp-artifact-pre' }, state.text || '(The file is empty)'),
      state.truncated ? h('div', { className: 'wp-artifact-note' }, 'The file is large; only the first 64KB is shown here.') : null,
      h(
        'div',
        { className: 'wp-modal-actions' },
        state.loading || state.error ? null : h(Button, { variant: 'outline', icon: 'copy', onClick: copy }, copied ? 'Copied' : 'Copy content'),
        h(Button, { variant: 'primary', onClick: props.onClose, autoFocus: true }, 'Close'),
      ),
    ),
  )
}

function HelpDialog(props: { t: TranslateFn; onClose: () => void }): any {
  return h(
    'div',
    { className: 'wp-modal-backdrop', role: 'presentation', onClick: props.onClose },
    h(
      'div',
      { className: 'wp-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wp-help-title', onClick: (event: any) => event.stopPropagation() },
      h('h2', { className: 'wp-modal-title', id: 'wp-help-title' }, props.t('helpTitle')),
      h(
        'ol',
        { className: 'wp-help-list' },
        h('li', null, h('strong', null, 'Use the task state bar to find work.'), 'All, Needs you, In progress, Done, and Archived show counts; click one to filter the left task list.'),
        h('li', null, h('strong', null, 'Click a task in the list.'), 'Its details open on the right. Use the task search when the list grows.'),
        h('li', null, h('strong', null, 'Follow the lifecycle tabs.'), 'Requirements, analysis and planning, design, implementation, testing, deployment, maintenance, and review and iteration each get a simple tab. The bar above the tabs shows each phase state.'),
        h('li', null, h('strong', null, 'The big button changes with state.'), 'It offers the next step: start, pause, resume, retry, use recommended defaults, approve, or view results.'),
        h('li', null, h('strong', null, 'Create a task from New task.'), 'Describe what you need, then choose the recommended full 8-phase smart path or another path.'),
        h('li', null, h('strong', null, 'Everything else is secondary.'), 'Budget changes, replanning, and technical details live in More. You can also switch the look above.'),
        h('li', null, h('strong', null, 'Want a different look?'), props.t('appearanceHelp')),
      ),
      h('div', { className: 'wp-modal-actions' }, h(Button, { variant: 'primary', onClick: props.onClose, autoFocus: true }, props.t('helpClose'))),
    ),
  )
}

function PromptDialog(props: {
  title: string
  body?: string
  placeholder?: string
  initialValue?: string
  required?: boolean
  submitLabel?: string
  onCancel: () => void
  onSubmit: (value: string) => void
}): any {
  const React = ReactImpl!
  const [value, setValue] = React.useState<string>(props.initialValue ?? '')
  const [error, setError] = React.useState<string>('')
  const submit = (): void => {
    const text = value.trim()
    if (props.required !== false && !text) {
      setError('This field is required.')
      return
    }
    setError('')
    props.onSubmit(text)
  }
  return h(
    'div',
    { className: 'wp-modal-backdrop', role: 'presentation', onClick: props.onCancel },
    h(
      'div',
      { className: 'wp-modal', role: 'dialog', 'aria-modal': 'true', onClick: (event: any) => event.stopPropagation() },
      h('h2', { className: 'wp-modal-title' }, props.title),
      props.body ? h('p', { className: 'wp-modal-body' }, props.body) : null,
      h('input', {
        type: 'text',
        value,
        autoFocus: true,
        placeholder: props.placeholder ?? '',
        style: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', marginBottom: '8px' },
        onChange: (event: any) => setValue(event.target.value),
        onKeyDown: (event: any) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            submit()
          }
        },
      }),
      error ? h('div', { className: 'wp-field-error', role: 'alert' }, error) : null,
      h(
        'div',
        { className: 'wp-modal-actions' },
        h(Button, { variant: 'outline', onClick: props.onCancel }, 'Cancel'),
        h(Button, { variant: 'primary', onClick: submit }, props.submitLabel ?? 'OK'),
      ),
    ),
  )
}

function ConfirmDialog(props: { t: TranslateFn; onConfirm: () => void; onClose: () => void }): any {
  return h(
    'div',
    { className: 'wp-modal-backdrop', role: 'presentation', onClick: props.onClose },
    h(
      'div',
      { className: 'wp-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wp-confirm-title', onClick: (event: any) => event.stopPropagation() },
      h('h2', { className: 'wp-modal-title', id: 'wp-confirm-title' }, props.t('cancelTitle')),
      h('p', { className: 'wp-modal-body' }, props.t('cancelBody')),
      h(
        'div',
        { className: 'wp-modal-actions' },
        h(Button, { variant: 'outline', onClick: props.onClose, autoFocus: true }, props.t('keep')),
        h(Button, { variant: 'danger', onClick: props.onConfirm }, props.t('confirmCancel')),
      ),
    ),
  )
}

function ReplanDialog(props: { t: TranslateFn; onConfirm: () => void; onClose: () => void }): any {
  return h(
    'div',
    { className: 'wp-modal-backdrop', role: 'presentation', onClick: props.onClose },
    h(
      'div',
      { className: 'wp-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wp-replan-title', onClick: (event: any) => event.stopPropagation() },
      h('h2', { className: 'wp-modal-title', id: 'wp-replan-title' }, props.t('replan')),
      h('p', { className: 'wp-modal-body' }, props.t('confirmReplanBody')),
      h(
        'div',
        { className: 'wp-modal-actions' },
        h(Button, { variant: 'outline', onClick: props.onClose, autoFocus: true }, props.t('keep')),
        h(Button, { variant: 'danger', onClick: props.onConfirm }, props.t('confirmReplan')),
      ),
    ),
  )
}

function BudgetDialog(props: {
  t: TranslateFn
  current: number
  usedTokens?: number
  recommended?: number
  paused?: boolean
  onSave: (value: number) => void
  onSaveAndResume?: (value: number) => void
  onClose: () => void
}): any {
  const React = ReactImpl!
  const minSafe = Math.max(MIN_BUDGET_TOKENS, (props.usedTokens ?? 0) > 0 ? Math.floor((props.usedTokens ?? 0) + 10_000) : MIN_BUDGET_TOKENS)
  const initialValue = props.recommended && props.recommended >= minSafe
    ? props.recommended
    : Math.max(props.current || 120_000, minSafe)
  const [value, setValue] = React.useState<number>(initialValue)
  const presets = (props.usedTokens ?? 0) > 0
    ? [
        Math.ceil((minSafe + 100_000) / 50_000) * 50_000,
        Math.ceil((minSafe + 300_000) / 50_000) * 50_000,
        Math.ceil((minSafe + 600_000) / 50_000) * 50_000,
      ]
    : BUDGET_PRESETS
  const invalid = !Number.isFinite(value) || value < minSafe
  return h(
    'div',
    { className: 'wp-modal-backdrop', role: 'presentation', onClick: props.onClose },
    h(
      'div',
      { className: 'wp-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wp-budget-title', onClick: (event: any) => event.stopPropagation() },
      h('h2', { className: 'wp-modal-title', id: 'wp-budget-title' }, props.t('budgetTitle')),
      h(
        'p',
        { className: 'wp-modal-body' },
        (props.usedTokens ?? 0) > 0
          ? `Billed so far: about ${fmtTokens(props.usedTokens)} tokens; the new budget must be above ${fmtTokens(minSafe)} tokens.`
          : props.t('budgetBody'),
      ),
      h(
        'div',
        { className: 'wp-budget-presets' },
        presets.map((preset) =>
          h(Button, { key: preset, variant: value === preset ? 'primary' : 'outline', onClick: () => setValue(preset) }, `${preset / 1000}k`),
        ),
      ),
      h(
        'label',
        { className: 'wp-budget-field' },
        h('span', null, 'Custom budget'),
        h('input', {
          type: 'number',
          inputMode: 'numeric',
          min: minSafe,
          step: 10000,
          value: String(value),
          onChange: (event: any) => setValue(Number(event.target.value)),
          'aria-invalid': invalid ? 'true' : undefined,
        }),
        h('span', { className: 'wp-budget-unit' }, 'tokens'),
      ),
      invalid
        ? h('div', { className: 'wp-field-error' }, (props.usedTokens ?? 0) > 0 ? `Must exceed the safety floor for usage (at least ${minSafe} tokens)` : props.t('budgetMin'))
        : null,
      h(
        'div',
        { className: 'wp-modal-actions' },
        h(Button, { variant: 'outline', onClick: props.onClose }, 'Keep it as is'),
        props.paused && props.onSaveAndResume
          ? h(Button, { variant: 'outline', disabled: invalid, onClick: () => props.onSave(Math.floor(value)) }, props.t('save'))
          : null,
        props.paused && props.onSaveAndResume
          ? h(Button, { variant: 'primary', disabled: invalid, onClick: () => props.onSaveAndResume?.(Math.floor(value)) }, props.t('saveAndResume'))
          : h(Button, { variant: 'primary', disabled: invalid, onClick: () => props.onSave(Math.floor(value)) }, props.t('save')),
      ),
    ),
  )
}

function Toast(props: { toast: DashboardToast | null }): any {
  if (!props.toast) return null
  return h(
    'div',
    {
      className: `wp-toast is-${props.toast.kind}`,
      role: props.toast.kind === 'err' ? 'alert' : 'status',
      'aria-live': props.toast.kind === 'err' ? 'assertive' : 'polite',
    },
    props.toast.text,
  )
}

function TabBar(props: {
  items: Array<{ id: string; label: string; count?: number }>
  active: string
  onChange: (id: string) => void
  ariaLabel?: string
}): any {
  return h(
    'div',
    { className: 'wp-tabs', role: 'tablist', 'aria-label': props.ariaLabel },
    props.items.map((item) =>
      h(
        'button',
        {
          key: item.id,
          type: 'button',
          role: 'tab',
          'aria-selected': props.active === item.id ? 'true' : 'false',
          className: 'wp-tab' + (props.active === item.id ? ' is-active' : ''),
          onClick: () => props.onChange(item.id),
        },
        h('span', { className: 'wp-tab-label' }, item.label),
        item.count !== undefined ? h('span', { className: 'wp-tab-count' }, String(item.count)) : null,
      ),
    ),
  )
}

function NewPlanDialog(props: {
  templates: TemplateRow[]
  initialTask?: string
  initialTab?: string
  onClose: () => void
  onCreate: (task: string, templateId?: string) => Promise<boolean>
}): any {
  const React = ReactImpl!
  const [tab, setTab] = React.useState<string>(props.initialTab || 'task')
  const [task, setTask] = React.useState<string>(props.initialTask ?? '')
  const [templateId, setTemplateId] = React.useState<string>('')
  const [error, setError] = React.useState<string>('')
  const [creating, setCreating] = React.useState<boolean>(false)
  const tabs = [
    { id: 'task', label: 'Describe' },
    { id: 'template', label: 'Path' },
  ]
  const submit = async (): Promise<void> => {
    const clean = task.trim()
    if (!clean) {
      setTab('task')
      setError('Please describe the task first.')
      return
    }
    setError('')
    setCreating(true)
    try {
      const ok = await props.onCreate(clean, templateId || undefined)
      if (ok) props.onClose()
      else setError('Could not create the plan. Check the message above and try again.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setCreating(false)
    }
  }
  return h(
    'div',
    { className: 'wp-modal-backdrop', role: 'presentation', onClick: () => { if (!creating) props.onClose() } },
    h(
      'div',
      { className: 'wp-modal', role: 'dialog', 'aria-modal': 'true', onClick: (event: any) => event.stopPropagation(), style: { maxWidth: '620px' } },
      h('h2', { className: 'wp-modal-title' }, 'New task'),
      h(TabBar, { items: tabs, active: tab, onChange: (id: string) => { setTab(id); setError('') }, ariaLabel: 'New task sections' }),
      tab === 'task'
        ? h(
            'div',
            { className: 'wp-tab-panel', role: 'tabpanel' },
            h('p', { className: 'wp-modal-body' }, 'Describe what should be done. The AI asks a few questions first — answer them right on the task. Its phases become tabs you can review.'),
            h('textarea', {
              rows: 6,
              value: task,
              autoFocus: true,
              placeholder: 'Example: Research three sources on ... and write a short report with citations.',
              style: { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: '14px', border: '1px solid var(--wp-border-strong)', background: 'var(--wp-surface)', color: 'var(--wp-text)', font: 'inherit', lineHeight: 1.5, resize: 'vertical' },
              onChange: (event: any) => setTask(event.target.value),
            }),
            error ? h('div', { className: 'wp-field-error', role: 'alert' }, error) : null,
          )
        : h(
            'div',
            { className: 'wp-tab-panel', role: 'tabpanel' },
            h('p', { className: 'wp-modal-body' }, 'Pick a lifecycle path. The tabs on a task follow the phases in that path.'),
            h(
              'button',
              {
                type: 'button',
                className: 'wp-choice' + (templateId === '' ? ' is-selected' : ''),
                onClick: () => setTemplateId(''),
              },
              h('span', { className: 'wp-choice-radio', 'aria-hidden': 'true' }, templateId === '' ? '●' : '○'),
              h(
                'span',
                { className: 'wp-choice-main' },
                h('span', { className: 'wp-choice-title' }, 'Smart planning (recommended)'),
                h('span', { className: 'wp-choice-desc' }, 'The planner builds a task with the full 8-phase lifecycle.'),
                h('span', { className: 'wp-choice-meta' }, '8 phases · Requirements through Review & iteration'),
              ),
            ),
            props.templates.map((template) =>
              h(
                'button',
                {
                  key: template.id,
                  type: 'button',
                  className: 'wp-choice' + (templateId === template.id ? ' is-selected' : ''),
                  onClick: () => setTemplateId(template.id),
                },
                h('span', { className: 'wp-choice-radio', 'aria-hidden': 'true' }, templateId === template.id ? '●' : '○'),
                h(
                  'span',
                  { className: 'wp-choice-main' },
                  h('span', { className: 'wp-choice-title' }, template.name + ' (' + template.id + ')'),
                  h('span', { className: 'wp-choice-desc' }, template.description),
                  h('span', { className: 'wp-choice-meta' }, template.phaseCount + ' phases · ' + template.packageCount + ' packages'),
                ),
              ),
            ),
          ),
      h(
        'div',
        { className: 'wp-modal-chat-hint' },
        h(Icon, { name: 'spark', size: 14 }),
        h('span', null, 'Uses the AI and context of your current conversation. Answer its questions right here or in chat.'),
      ),
      h(
        'div',
        { className: 'wp-modal-actions' },
        h(Button, { variant: 'outline', disabled: creating, onClick: props.onClose }, 'Cancel'),
        h(Button, { variant: 'primary', busy: creating, disabled: creating, onClick: () => { void submit() } }, creating ? 'Creating...' : 'Create task'),
      ),
    ),
  )
}

function EditPlanDialog(props: {
  t: TranslateFn
  detail: PlanDetailView
  templates: TemplateRow[]
  initialTab: string
  busy: boolean
  onClose: () => void
  onSaveOps: (ops: unknown[]) => Promise<string | null>
  onCreateFromTemplate: (task: string, templateId: string) => Promise<boolean>
  onSaveTemplate: (name: string) => Promise<void>
}): any {
  const React = ReactImpl!
  const [tab, setTab] = React.useState<string>(props.initialTab || 'edit')
  const [name, setName] = React.useState<string>(props.detail.name ?? '')
  const [budget, setBudget] = React.useState<string>(String(props.detail.budget.maxTokens ?? 120000))
  const [requirements, setRequirements] = React.useState(props.detail.requirements.map((item) => ({ ...item })))
  const [phases, setPhases] = React.useState(props.detail.phases.map((phase) => ({
    ...phase,
    checklist: phase.checklist.map((item) => ({ ...item })),
  })))
  const [risks, setRisks] = React.useState(props.detail.risks.map((item) => ({ ...item })))
  const [nodes, setNodes] = React.useState<any[]>(props.detail.nodes.filter((node) => node.kind !== 'merge').map((node) => ({
    id: node.id,
    kind: node.kind,
    parentId: node.parentId,
    title: node.title,
    goal: node.goal,
    deliverable: node.deliverable,
    effort: node.effort || 'medium',
    priority: node.priority ?? '',
    phaseId: node.phaseId ?? '',
    readOnly: node.readOnly,
    dependsOn: node.dependsOn.join(', '),
    covers: node.covers.join(', '),
    steps: node.steps.join('\n'),
    acceptance: node.acceptance.map((item) => ({
      id: item.id,
      text: item.text,
      ...(item.check ? { check: { ...item.check } } : {}),
    })),
  })))
  const [advanced, setAdvanced] = React.useState<string>('')

  const [saving, setSaving] = React.useState<boolean>(false)
  const [error, setError] = React.useState<string>('')
  const [promptRequest, setPromptRequest] = React.useState<{ kind: 'create' | 'save'; templateId?: string; templateName?: string } | null>(null)
  const editable = ['draft', 'awaiting-confirm', 'awaiting-approval', 'paused', 'gate-pending'].includes(props.detail.state)
  const tabs = [
    { id: 'edit', label: props.t('editPlan') },
    { id: 'templates', label: props.t('templatesTab') },
    { id: 'changes', label: props.t('changesTab') },
    { id: 'feedback', label: props.t('feedbackTab') },
  ]
  const inputStyle = { width: '100%', boxSizing: 'border-box' as const, padding: '6px 8px', marginBottom: '4px' }
  const fieldStyle = { marginBottom: '12px' }
  const rowStyle = { display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '4px' }
  const splitList = (text: string): string[] => text.split(',').map((item) => item.trim()).filter(Boolean)
  const updateNodeAt = (index: number, patch: Record<string, unknown>): void => {
    setNodes(nodes.map((node, idx) => idx === index ? { ...node, ...patch } : node))
  }
  const updateAcceptanceAt = (nodeIndex: number, itemIndex: number, update: (item: any) => any): void => {
    updateNodeAt(nodeIndex, {
      acceptance: nodes[nodeIndex].acceptance.map((item: any, idx: number) => idx === itemIndex ? update(item) : item),
    })
  }
  const updateCheckAt = (nodeIndex: number, itemIndex: number, patch: Record<string, unknown>): void => {
    updateAcceptanceAt(nodeIndex, itemIndex, (item: any) => ({
      ...item,
      check: { ...(item.check && typeof item.check === 'object' ? item.check : {}), ...patch },
    }))
  }
  const setCheckKind = (nodeIndex: number, itemIndex: number, kind: string): void => {
    updateAcceptanceAt(nodeIndex, itemIndex, (item: any) => {
      if (kind === 'none') {
        const next = { ...item }
        delete next.check
        return next
      }
      const base = item.check && typeof item.check === 'object' ? item.check : {}
      const path = typeof base.path === 'string' && base.path ? base.path : (nodes[nodeIndex].deliverable || 'out/result.md')
      if (kind === 'file') return { ...item, check: { kind, path, minBytes: typeof base.minBytes === 'number' ? base.minBytes : 10 } }
      if (kind === 'contains' || kind === 'absent') return { ...item, check: { kind, path, text: typeof base.text === 'string' ? base.text : '' } }
      if (kind === 'json_keys') return { ...item, check: { kind, path, keys: Array.isArray(base.keys) ? base.keys : [] } }
      return { ...item, check: { kind, path, min: typeof base.min === 'number' ? base.min : 0, max: typeof base.max === 'number' ? base.max : 100000 } }
    })
  }
  const freshNode = (): any => ({
    id: '',
    kind: 'package',
    parentId: null,
    title: '',
    goal: '',
    deliverable: '',
    effort: 'medium',
    priority: 'medium',
    phaseId: phases[0]?.id ?? '',
    readOnly: false,
    dependsOn: '',
    covers: '',
    steps: '',
    acceptance: [],
  })

  const handleSave = async (): Promise<void> => {
    setError('')
    setSaving(true)
    try {
      const ops: unknown[] = []
      if ((props.detail.name ?? '') !== name) ops.push({ op: 'update', target: 'plan', value: { name } })
      const budgetNumber = Number(budget)
      if (Number.isFinite(budgetNumber) && budgetNumber !== (props.detail.budget.maxTokens ?? 0)) {
        ops.push({ op: 'update', target: 'budget', value: { maxTokens: budgetNumber } })
      }
      const origRequirements = new Map(props.detail.requirements.map((item) => [item.id, item.text]))
      const keptRequirementIds = new Set(requirements.filter((item) => item.id).map((item) => item.id))
      for (const id of origRequirements.keys()) {
        if (!keptRequirementIds.has(id)) ops.push({ op: 'remove', target: 'requirement', id })
      }
      requirements.forEach((item) => {
        if (!item.id) {
          if (item.text.trim()) ops.push({ op: 'add', target: 'requirement', value: { text: item.text.trim() } })
        } else if ((origRequirements.get(item.id) ?? '') !== item.text.trim()) {
          ops.push({ op: 'update', target: 'requirement', id: item.id, value: { text: item.text.trim() } })
        }
      })
      phases.forEach((phase) => {
        const orig = props.detail.phases.find((item) => item.id === phase.id)
        if (!orig) return
        if (orig.name !== phase.name || orig.exitGate !== phase.exitGate || JSON.stringify(orig.checklist) !== JSON.stringify(phase.checklist)) {
          ops.push({ op: 'update', target: 'phase', id: phase.id, value: { name: phase.name, exitGate: phase.exitGate, checklist: phase.checklist } })
        }
      })
      risks.forEach((risk) => {
        const orig = props.detail.risks.find((item) => item.id === risk.id)
        if (!risk.id) {
          if (risk.text.trim()) ops.push({ op: 'add', target: 'risk', value: { text: risk.text.trim(), severity: risk.severity } })
        } else if (!risk.text.trim()) {
          ops.push({ op: 'remove', target: 'risk', id: risk.id })
        } else if (orig && (orig.text !== risk.text || orig.severity !== risk.severity)) {
          ops.push({ op: 'update', target: 'risk', id: risk.id, value: { text: risk.text, severity: risk.severity } })
        }
      })
      const originalNodes = new Map(props.detail.nodes.filter((node) => node.kind !== 'merge').map((node) => [node.id, node]))
      const currentNodeIds = new Set(nodes.filter((node) => node.id).map((node) => node.id))
      for (const [id, origNode] of originalNodes) {
        if (!currentNodeIds.has(id)) {
          ops.push({ op: 'remove', target: origNode.kind === 'lane' ? 'lane' : 'package', id })
        }
      }
      nodes.forEach((node) => {
        const acceptance = node.acceptance.map((item: any) => ({
          id: item.id || '',
          text: item.text,
          ...(item.check && typeof item.check === 'object' ? { check: item.check } : {}),
        }))
        if (!node.id) {
          const value: Record<string, unknown> = {
            title: node.title,
            goal: node.goal,
            deliverable: node.deliverable,
            effort: node.effort,
            phaseId: node.phaseId,
            readOnly: node.readOnly,
            dependsOn: splitList(node.dependsOn),
            covers: splitList(node.covers),
            steps: node.steps.split('\n').map((step: string) => step.trim()).filter(Boolean),
            acceptance,
          }
          if (node.priority) value.priority = node.priority
          ops.push({ op: 'add', target: 'package', value })
          return
        }
        const orig = originalNodes.get(node.id)
        if (!orig) return
        const value: Record<string, unknown> = {}
        if (node.title !== orig.title) value.title = node.title
        if (node.goal !== orig.goal) value.goal = node.goal
        if (node.deliverable !== orig.deliverable) value.deliverable = node.deliverable
        if (node.effort !== orig.effort) value.effort = node.effort
        if ((node.priority || '') !== (orig.priority ?? '')) {
          if (node.priority) value.priority = node.priority
        }
        if ((node.phaseId || '') !== (orig.phaseId ?? '') && node.phaseId) value.phaseId = node.phaseId
        if (node.readOnly !== orig.readOnly) value.readOnly = node.readOnly
        if (node.dependsOn !== orig.dependsOn.join(', ')) value.dependsOn = splitList(node.dependsOn)
        if (node.covers !== orig.covers.join(', ')) value.covers = splitList(node.covers)
        const origSteps = orig.steps.join('\n')
        if (node.steps !== origSteps) value.steps = node.steps.split('\n').map((step: string) => step.trim()).filter(Boolean)
        const origAcceptance = orig.acceptance.map((item) => ({ id: item.id, text: item.text, ...(item.check ? { check: item.check } : {}) }))
        if (JSON.stringify(origAcceptance) !== JSON.stringify(acceptance.map((item: any) => ({ id: item.id, text: item.text, ...(item.check ? { check: item.check } : {}) })))) {
          value.acceptance = acceptance
        }
        if (Object.keys(value).length > 0) {
          ops.push({ op: 'update', target: orig.kind === 'lane' ? 'lane' : 'package', id: node.id, value })
        }
      })
      if (advanced.trim()) {
        const parsed = JSON.parse(advanced) as unknown
        if (!Array.isArray(parsed)) throw new Error('advanced ops must be a JSON array')
        ops.push(...parsed)
      }
      if (ops.length === 0) {
        props.onClose()
        return
      }
      const saveError = await props.onSaveOps(ops)
      if (saveError) {
        setError(saveError)
        return
      }
      props.onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setSaving(false)
    }
  }

  const createFromTemplate = async (templateId: string, task: string): Promise<void> => {
    if (!task.trim()) return
    setSaving(true)
    try {
      if (await props.onCreateFromTemplate(task.trim(), templateId)) props.onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setSaving(false)
    }
  }

  const saveAsTemplate = async (name: string): Promise<void> => {
    if (!name.trim()) return
    setSaving(true)
    try {
      await props.onSaveTemplate(name.trim())
      props.onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setSaving(false)
    }
  }

  const editTab = h(
    'div',
    { style: fieldStyle },
    !editable ? h('div', { className: 'wp-callout tone-warn' }, props.t('editableLocked')) : null,
    h('label', { style: fieldStyle },
      h('div', null, props.t('planName')),
      h('input', { type: 'text', value: name, style: inputStyle, onChange: (event: any) => setName(event.target.value) }),
    ),
    h('label', { style: fieldStyle },
      h('div', null, props.t('budgetLimit') + ' (tokens)'),
      h('input', { type: 'number', value: budget, style: inputStyle, onChange: (event: any) => setBudget(event.target.value) }),
    ),
    h('div', { style: fieldStyle },
      h('div', null, props.t('requirementsLabel')),
      requirements.map((item, index) =>
        h('div', { key: index, style: rowStyle },
          h('input', {
            type: 'text', value: item.text, style: { ...inputStyle, marginBottom: '0' },
            onChange: (event: any) => setRequirements(requirements.map((entry, idx) => idx === index ? { ...entry, text: event.target.value } : entry)),
          }),
          h(Button, { variant: 'ghost', onClick: () => setRequirements(requirements.filter((_, idx) => idx !== index)), ariaLabel: 'remove' }, '×'),
        ),
      ),
      h(Button, { variant: 'outline', onClick: () => setRequirements([...requirements, { id: '', text: '' }]) }, props.t('addRequirement')),
    ),
    h('div', { style: fieldStyle },
      h('div', null, 'Tasks'),
      nodes.map((node, nodeIndex) =>
        h('div', { key: node.id || ('new-' + nodeIndex), style: { border: '1px solid rgba(0,0,0,.12)', borderRadius: '10px', padding: '8px', marginBottom: '8px' } },
          h('div', { style: rowStyle },
            h('strong', null, node.kind + (node.id ? ' ' + node.id : ' (new)')),
            h(Button, {
              variant: 'ghost',
              ariaLabel: 'remove task',
              onClick: () => setNodes(nodes.filter((item, idx) => idx !== nodeIndex && !(node.id && item.parentId === node.id))),
            }, '×'),
          ),
          h('input', { type: 'text', value: node.title, placeholder: 'title', style: inputStyle, onChange: (event: any) => updateNodeAt(nodeIndex, { title: event.target.value }) }),
          h('textarea', { rows: 2, value: node.goal, placeholder: 'goal / prompt', style: inputStyle, onChange: (event: any) => updateNodeAt(nodeIndex, { goal: event.target.value }) }),
          h('input', { type: 'text', value: node.deliverable, placeholder: 'deliverable path', style: inputStyle, onChange: (event: any) => updateNodeAt(nodeIndex, { deliverable: event.target.value }) }),
          h('div', { style: rowStyle },
            h('select', { value: node.effort, onChange: (event: any) => updateNodeAt(nodeIndex, { effort: event.target.value }) }, ['low', 'medium', 'high', 'xhigh', 'max'].map((level) => h('option', { key: level, value: level }, 'effort: ' + level))),
            h('select', { value: node.phaseId, onChange: (event: any) => updateNodeAt(nodeIndex, { phaseId: event.target.value }) }, phases.map((phase) => h('option', { key: phase.id, value: phase.id }, phase.name))),
            h('select', { value: node.priority, onChange: (event: any) => updateNodeAt(nodeIndex, { priority: event.target.value }) }, [['', 'priority: -'], ['low', 'low'], ['medium', 'medium'], ['high', 'high']].map((pair) => h('option', { key: pair[0], value: pair[0] }, pair[1]))),
            h('label', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, h('input', { type: 'checkbox', checked: node.readOnly, onChange: (event: any) => updateNodeAt(nodeIndex, { readOnly: event.target.checked }) }), 'readOnly'),
          ),
          h('input', { type: 'text', value: node.dependsOn, placeholder: 'dependsOn ids (comma separated)', style: inputStyle, onChange: (event: any) => updateNodeAt(nodeIndex, { dependsOn: event.target.value }) }),
          h('input', { type: 'text', value: node.covers, placeholder: 'covers requirement ids (comma separated)', style: inputStyle, onChange: (event: any) => updateNodeAt(nodeIndex, { covers: event.target.value }) }),
          h('details', null,
            h('summary', null, 'Steps & acceptance'),
            h('textarea', { rows: 3, value: node.steps, placeholder: 'steps (one per line)', style: inputStyle, onChange: (event: any) => updateNodeAt(nodeIndex, { steps: event.target.value }) }),
            node.acceptance.map((item: any, itemIndex: number) => {
              const check = item.check && typeof item.check === 'object' ? item.check : null
              const kind = check && typeof check.kind === 'string' ? check.kind : 'none'
              return h('div', { key: itemIndex, style: { borderTop: '1px dashed rgba(0,0,0,.12)', paddingTop: '6px', marginTop: '6px' } },
                h('div', { style: rowStyle },
                  h('input', { type: 'text', value: item.text, placeholder: 'acceptance text', style: { ...inputStyle, marginBottom: '0', flex: 1 }, onChange: (event: any) => updateAcceptanceAt(nodeIndex, itemIndex, (current: any) => ({ ...current, text: event.target.value })) }),
                  h(Button, { variant: 'ghost', ariaLabel: 'remove acceptance', onClick: () => updateNodeAt(nodeIndex, { acceptance: node.acceptance.filter((_: any, idx: number) => idx !== itemIndex) }) }, '×'),
                ),
                h('div', { style: rowStyle },
                  h('select', { value: kind, onChange: (event: any) => setCheckKind(nodeIndex, itemIndex, event.target.value) }, ['none', 'file', 'contains', 'absent', 'chars', 'words', 'lines', 'json_keys'].map((option) => h('option', { key: option, value: option }, option))),
                  kind === 'none' ? null : h('input', { type: 'text', value: typeof check?.path === 'string' ? check.path : '', placeholder: 'path', style: { ...inputStyle, marginBottom: '0', flex: 1 }, onChange: (event: any) => updateCheckAt(nodeIndex, itemIndex, { path: event.target.value }) }),
                ),
                kind === 'none' ? null : h('div', { style: rowStyle },
                  kind === 'file' ? h('input', { type: 'number', value: String(typeof check?.minBytes === 'number' ? check.minBytes : 10), placeholder: 'minBytes', style: { ...inputStyle, marginBottom: '0' }, onChange: (event: any) => updateCheckAt(nodeIndex, itemIndex, { minBytes: Number(event.target.value) }) }) : null,
                  kind === 'contains' || kind === 'absent' ? h('input', { type: 'text', value: typeof check?.text === 'string' ? check.text : '', placeholder: 'text', style: { ...inputStyle, marginBottom: '0' }, onChange: (event: any) => updateCheckAt(nodeIndex, itemIndex, { text: event.target.value }) }) : null,
                  kind === 'chars' || kind === 'words' || kind === 'lines' ? h('input', { type: 'number', value: String(typeof check?.min === 'number' ? check.min : 0), placeholder: 'min', style: { ...inputStyle, marginBottom: '0' }, onChange: (event: any) => updateCheckAt(nodeIndex, itemIndex, { min: Number(event.target.value) }) }) : null,
                  kind === 'chars' || kind === 'words' || kind === 'lines' ? h('input', { type: 'number', value: String(typeof check?.max === 'number' ? check.max : 100000), placeholder: 'max', style: { ...inputStyle, marginBottom: '0' }, onChange: (event: any) => updateCheckAt(nodeIndex, itemIndex, { max: Number(event.target.value) }) }) : null,
                  kind === 'json_keys' ? h('input', { type: 'text', value: Array.isArray(check?.keys) ? check.keys.join(', ') : '', placeholder: 'keys (comma separated)', style: { ...inputStyle, marginBottom: '0' }, onChange: (event: any) => updateCheckAt(nodeIndex, itemIndex, { keys: splitList(event.target.value) }) }) : null,
                ),
              )
            }),
            h(Button, { variant: 'outline', onClick: () => updateNodeAt(nodeIndex, { acceptance: [...node.acceptance, { id: '', text: '', check: { kind: 'file', path: node.deliverable || 'out/result.md', minBytes: 10 } }] }) }, 'Add acceptance'),
          ),
        ),
      ),
      h(Button, { variant: 'outline', onClick: () => setNodes([...nodes, freshNode()]) }, 'Add task'),
    ),
    h('div', { style: fieldStyle },
      h('div', null, props.t('phasesLabel')),
      phases.map((phase, index) =>
        h('div', { key: phase.id, style: { border: '1px solid rgba(0,0,0,.12)', borderRadius: '10px', padding: '8px', marginBottom: '8px' } },
          h('div', { style: rowStyle },
            h('input', {
              type: 'text', value: phase.name, style: { ...inputStyle, marginBottom: '0', flex: 1 },
              onChange: (event: any) => setPhases(phases.map((entry, idx) => idx === index ? { ...entry, name: event.target.value } : entry)),
            }),
            h('select', {
              value: phase.exitGate,
              onChange: (event: any) => setPhases(phases.map((entry, idx) => idx === index ? { ...entry, exitGate: event.target.value } : entry)),
            }, ['auto', 'notify', 'approve'].map((policy) => h('option', { key: policy, value: policy }, policy))),
          ),
          phase.checklist.length === 0
            ? null
            : phase.checklist.map((item, itemIndex) =>
                h('label', { key: item.id, style: { display: 'flex', alignItems: 'center', gap: '6px', margin: '4px 0' } },
                  h('input', {
                    type: 'checkbox', checked: item.checked,
                    onChange: (event: any) => setPhases(phases.map((entry, idx) => idx === index ? { ...entry, checklist: entry.checklist.map((check, ci) => ci === itemIndex ? { ...check, checked: event.target.checked } : check) } : entry)),
                  }),
                  h('span', null, item.text + (item.required ? ' (' + props.t('requiredMark') + ')' : '')),
                ),
              ),
        ),
      ),
    ),
    h('div', { style: fieldStyle },
      h('div', null, props.t('risksLabel')),
      risks.map((risk, index) =>
        h('div', { key: index, style: rowStyle },
          h('input', {
            type: 'text', value: risk.text, style: { ...inputStyle, marginBottom: '0', flex: 1 },
            onChange: (event: any) => setRisks(risks.map((entry, idx) => idx === index ? { ...entry, text: event.target.value } : entry)),
          }),
          h('select', {
            value: risk.severity,
            onChange: (event: any) => setRisks(risks.map((entry, idx) => idx === index ? { ...entry, severity: event.target.value } : entry)),
          }, ['low', 'medium', 'high'].map((severity) => h('option', { key: severity, value: severity }, severity))),
          h(Button, { variant: 'ghost', onClick: () => setRisks(risks.filter((_, idx) => idx !== index)), ariaLabel: 'remove' }, '×'),
        ),
      ),
      h(Button, { variant: 'outline', onClick: () => setRisks([...risks, { id: '', text: '', severity: 'medium' }]) }, props.t('addRisk')),
    ),
    h('label', { style: fieldStyle },
      h('div', null, props.t('advancedLabel')),
      h('textarea', {
        rows: 4, value: advanced, style: { ...inputStyle, fontFamily: 'monospace' },
        placeholder: '[{"op":"update","target":"package","id":"P1","value":{"goal":"..."}}]',
        onChange: (event: any) => setAdvanced(event.target.value),
      }),
    ),
    error ? h('div', { className: 'wp-field-error', role: 'alert' }, error) : null,
    h('div', { className: 'wp-modal-actions' },
      h(Button, { variant: 'outline', onClick: props.onClose }, props.t('close')),
      h(Button, { variant: 'primary', busy: saving || props.busy, disabled: saving || props.busy || !editable, onClick: () => { void handleSave() } }, props.t('save')),
    ),
  )

  const templatesTab = h(
    'div',
    { style: fieldStyle },
    props.templates.length === 0
      ? h('div', null, 'No templates')
      : props.templates.map((template) =>
          h('div', { key: template.id, style: { border: '1px solid rgba(0,0,0,.12)', borderRadius: '10px', padding: '10px', marginBottom: '8px' } },
            h('strong', null, template.name + ' (' + template.id + ')'),
            h('div', { style: { opacity: 0.75 } }, template.description),
            h('div', { style: { opacity: 0.65, marginBottom: '6px' } }, template.phaseCount + ' phases · ' + template.packageCount + ' packages'),
          ),
        ),
    h('div', { style: fieldStyle },
      h(Button, { variant: 'primary', disabled: saving, onClick: () => setPromptRequest({ kind: 'save' }) }, props.t('saveAsTemplate')),
    ),
  )

  const changesTab = h(
    'div',
    { style: fieldStyle },
    props.detail.changeLog.length === 0
      ? h('div', null, 'No changes yet')
      : props.detail.changeLog.slice().reverse().map((entry, index) =>
          h('div', { key: index, style: { borderBottom: '1px solid rgba(0,0,0,.08)', padding: '6px 0' } },
            h('div', null, 'r' + entry.revision + ' · ' + entry.actor + ' · ' + entry.summary),
            Array.isArray(entry.changes) && entry.changes.length > 0
              ? h('details', null, h('summary', null, entry.changes.length + ' changes'), h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '11px' } }, JSON.stringify(entry.changes, null, 2)))
              : null,
          ),
        ),
  )

  const feedbackTab = h(
    'div',
    { style: fieldStyle },
    props.detail.parentPlanId ? h('div', null, 'Parent plan: ' + props.detail.parentPlanId) : null,
    props.detail.feedback.length === 0
      ? h('div', null, 'No iteration feedback yet')
      : props.detail.feedback.map((item, index) =>
          h('div', { key: index, style: { borderBottom: '1px solid rgba(0,0,0,.08)', padding: '6px 0' } },
            h('div', null, formatClock(item.at) + (item.source ? ' · ' + item.source : '')),
            h('div', null, item.text),
          ),
        ),
  )

  const dialog = h(
    'div',
    { className: 'wp-modal-backdrop', role: 'presentation', onClick: props.onClose },
    h(
      'div',
      { className: 'wp-modal', role: 'dialog', 'aria-modal': 'true', onClick: (event: any) => event.stopPropagation(), style: { maxWidth: '860px', width: '92vw', maxHeight: '86vh', overflow: 'auto' } },
      h('h2', { className: 'wp-modal-title' }, props.t('editPlan') + ' · ' + props.detail.planId),
      h(TabBar, {
        items: tabs.map((item) => ({ id: item.id, label: item.label })),
        active: tab,
        onChange: (id: string) => { setTab(id); setError('') },
        ariaLabel: 'Plan edit sections',
      }),
      tab === 'edit'
        ? editTab
        : tab === 'templates'
          ? templatesTab
          : tab === 'changes'
            ? changesTab
            : feedbackTab,
    ),
  )
  if (!promptRequest) return dialog
  const request = promptRequest
  return h(
    (React as any).Fragment,
    null,
    dialog,
    h(PromptDialog, {
      title: request.kind === 'create' ? 'Create from template: ' + (request.templateName ?? '') : 'Save as template',
      body: request.kind === 'create' ? 'What should the new plan do?' : 'Name this template:',
      placeholder: request.kind === 'create' ? 'Describe the task' : 'Template name',
      required: true,
      submitLabel: request.kind === 'create' ? 'Create plan' : 'Save template',
      onCancel: () => setPromptRequest(null),
      onSubmit: (value: string) => {
        setPromptRequest(null)
        if (request.kind === 'create' && request.templateId) {
          void createFromTemplate(request.templateId, value)
        } else if (request.kind === 'save') {
          void saveAsTemplate(value)
        }
      },
    }),
  )
}

/* ═══════════════════════ 21. Main container ═══════════════════════ */

type TaskGroup = 'needs' | 'active' | 'done' | 'archived'
type TaskFilter = 'all' | TaskGroup

const TASK_GROUPS: Array<{ id: TaskFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'needs', label: 'Needs you' },
  { id: 'active', label: 'In progress' },
  { id: 'done', label: 'Done' },
  { id: 'archived', label: 'Archived' },
]

function taskGroupOf(state: string): TaskGroup {
  if (state === 'awaiting-approval' || state === 'awaiting-confirm' || state === 'gate-pending') return 'needs'
  if (state === 'done') return 'done'
  if (state === 'cancelled') return 'archived'
  return 'active'
}

function phaseIdByKind(detail: PlanDetailView, kind: string, fallback: 'first' | 'last' | 'none'): string {
  const phases = detail.phases ?? []
  const match = phases.find((phase) => phase.kind === kind)
  if (match) return match.id
  if (fallback === 'first') return phases[0]?.id ?? ''
  if (fallback === 'last') return phases[phases.length - 1]?.id ?? ''
  return ''
}

function requirementsPhaseIdOf(detail: PlanDetailView): string {
  return phaseIdByKind(detail, 'requirements', 'first')
}

function planningPhaseIdOf(detail: PlanDetailView): string {
  return phaseIdByKind(detail, 'planning', 'first')
}

function reviewPhaseIdOf(detail: PlanDetailView): string {
  return phaseIdByKind(detail, 'review', 'last')
}

function maintenancePhaseIdOf(detail: PlanDetailView): string {
  return phaseIdByKind(detail, 'maintenance', 'none') || reviewPhaseIdOf(detail)
}

function resultsPhaseIdOf(detail: PlanDetailView): string {
  const phases = detail.phases ?? []
  const deployment = phases.find((phase) => phase.kind === 'deployment')
  return deployment ? deployment.id : reviewPhaseIdOf(detail)
}

function phaseNodesOf(detail: PlanDetailView, phaseId: string): PlanNodeView[] {
  return detail.nodes.filter((node) => node.phaseId === phaseId)
}

function gateForPhase(detail: PlanDetailView, phaseId: string): GateView | null {
  return (detail.gates ?? []).find((gate) => gate.phaseId === phaseId) ?? null
}

function defaultPhaseTabId(detail: PlanDetailView): string {
  const phases = detail.phases ?? []
  if (phases.length === 0) return ''
  if (detail.state === 'awaiting-confirm') return requirementsPhaseIdOf(detail)
  if (detail.pendingPhaseGateId) {
    const gate = (detail.gates ?? []).find((item) => item.id === detail.pendingPhaseGateId)
    if (gate) {
      const phase = phases.find((item) => item.id === gate.phaseId)
      if (phase) return phase.id
    }
  }
  const unfinished = detail.nodes.find((node) => node.state !== 'done' && node.state !== 'skipped')
  if (unfinished) {
    const phase = phases.find((item) => item.id === unfinished.phaseId)
    if (phase) return phase.id
  }
  if (detail.state === 'done') {
    const results = resultsPhaseIdOf(detail)
    if (results) return results
  }
  const implementation = phases.find((phase) => phase.kind === 'implementation')
  if (implementation) return implementation.id
  return phases[0]!.id
}

function phaseStatusOf(detail: PlanDetailView, phase: PhaseView): { label: string; tone: string; icon: string } {
  const nodes = phaseNodesOf(detail, phase.id)
  const gate = gateForPhase(detail, phase.id)
  if (detail.pendingPhaseGateId && gate && gate.id === detail.pendingPhaseGateId) {
    return { label: 'Needs approval', tone: 'warn', icon: 'alert' }
  }
  if (detail.state === 'awaiting-confirm' && phase.kind === 'requirements') {
    return { label: 'Needs input', tone: 'warn', icon: 'alert' }
  }
  if (nodes.some((node) => node.state === 'blocked')) {
    return { label: 'Blocked', tone: 'bad', icon: 'alert' }
  }
  if (nodes.some((node) => node.state === 'running')) {
    return { label: 'In progress', tone: 'busy', icon: 'clock' }
  }
  if (gate && gate.state === 'approved') {
    return { label: 'Done', tone: 'ok', icon: 'check' }
  }
  if (nodes.some((node) => node.state === 'ready')) {
    return { label: 'In progress', tone: 'busy', icon: 'clock' }
  }
  const doneCount = nodes.filter((node) => node.state === 'done' || node.state === 'skipped').length
  if (nodes.length > 0 && doneCount > 0 && doneCount < nodes.length) {
    return { label: 'In progress', tone: 'busy', icon: 'clock' }
  }
  if (nodes.length > 0 && doneCount === nodes.length) {
    if (phase.exitGate === 'approve') return { label: 'Needs approval', tone: 'warn', icon: 'alert' }
    return { label: 'Done', tone: 'ok', icon: 'check' }
  }
  return { label: 'Not started', tone: 'idle', icon: 'circle' }
}

function gatePolicyLabel(phase: PhaseView): string {
  if (phase.exitGate === 'approve') return 'Approval required'
  if (phase.exitGate === 'notify') return 'Notify at exit'
  return 'Automatic'
}

function resultArtifactCountOf(detail: PlanDetailView): number {
  return detail.nodes.reduce((total, node) => total + (node.report?.artifacts?.length ?? 0), 0)
}

function hasResultContentOf(detail: PlanDetailView): boolean {
  return Boolean(
    detail.state === 'done' ||
    resultArtifactCountOf(detail) > 0 ||
    detail.nodes.some((node) => node.state === 'done' && Boolean(node.report || node.deliverable)),
  )
}

function TaskStateBar(props: {
  items: Array<{ id: TaskFilter; label: string; count: number }>
  active: TaskFilter
  onChange: (id: TaskFilter) => void
}): any {
  return h(
    'div',
    { className: 'wp-statebar', role: 'group', 'aria-label': 'Task state filters' },
    h('span', { className: 'wp-statebar-label' }, 'Task state'),
    ...props.items.map((item) =>
      h(
        'button',
        {
          key: item.id,
          type: 'button',
          className: 'wp-statechip' + (props.active === item.id ? ' is-active' : ''),
          'aria-pressed': props.active === item.id,
          onClick: () => props.onChange(item.id),
        },
        h('span', { className: 'wp-statechip-label' }, item.label),
        h('span', { className: 'wp-statechip-count' }, String(item.count)),
      ),
    ),
  )
}

function TaskPhaseBar(props: {
  detail: PlanDetailView
  phases: PhaseView[]
  activeId: string
  onSelect: (id: string) => void
}): any {
  if (props.phases.length === 0) return null
  return h(
    'div',
    { className: 'wp-phasebar', role: 'tablist', 'aria-label': 'Lifecycle phases' },
    ...props.phases.map((phase) => {
      const status = phaseStatusOf(props.detail, phase)
      const count = phaseNodesOf(props.detail, phase.id).length
      const active = phase.id === props.activeId
      return h(
        'button',
        {
          key: phase.id,
          id: 'wp-phase-tab-' + phase.id,
          type: 'button',
          role: 'tab',
          'aria-selected': active,
          className: 'wp-phase-tab' + (active ? ' is-active' : ''),
          title: phase.name + ' - ' + status.label,
          onClick: () => props.onSelect(phase.id),
        },
        h('span', { className: 'wp-phase-dot tone-' + status.tone }, h(Icon, { name: status.icon, size: 12 })),
        h('span', { className: 'wp-phase-tab-name' }, phase.name),
        count > 0 ? h('span', { className: 'wp-phase-tab-count' }, String(count)) : null,
      )
    }),
  )
}

function TaskHeader(props: {
  detail: PlanDetailView
  t: TranslateFn
  busy: boolean
  onAction: (action: string) => void
  onCancel: () => void
  onReplan?: () => void
  onBudget?: () => void
  onShowTech?: () => void
  onRefresh?: () => void
  onEdit: () => void
}): any {
  const detail = props.detail
  const meta = stateMeta(detail.state)
  const counts = countsOf(detail.nodes)
  const percent = percentOf(detail)
  const primary = primaryActionOf(detail)
  const running = runningNodes(detail)
  const blocked = blockedNodes(detail)
  const pendingQuestions = detail.pendingQuestions ?? []
  const awaitingBuild = detail.state === 'awaiting-confirm' && detail.blueprintPending === true && (detail.answers ?? []).length > 0
  const headerHint = awaitingBuild ? 'Your answers are saved; the AI still needs to turn them into work steps.' : meta.hint
  const offline = detail.sessionOnline === false && detail.state !== 'done' && detail.state !== 'cancelled'
  return h(
    'section',
    { className: 'wp-task-head tone-' + meta.tone },
    h(
      'div',
      { className: 'wp-task-head-top' },
      h(
        'div',
        { className: 'wp-task-head-lead' },
        h('div', { className: 'wp-state-orb tone-' + meta.tone, 'aria-hidden': 'true' }, h(Icon, { name: meta.icon, size: 24 })),
        h(
          'div',
          { className: 'wp-task-head-main' },
          h(
            'div',
            { className: 'wp-task-head-eyebrow' },
            h('span', null, 'Task'),
            h(StatePill, { state: detail.state }),
            offline ? h('span', { className: 'wp-tag' }, 'Session offline') : null,
          ),
          h(TaskTitle, { key: detail.planId, text: shortTask(detail.task) }),
          h('p', { className: 'wp-hero-hint' }, headerHint),
          h(
            'div',
            { className: 'wp-task-head-meta' },
            h('span', null, 'Updated ' + (detail.updatedAt ? fmtRelative(detail.updatedAt) : 'just now')),
            h('span', null, counts.done + ' / ' + counts.total + ' steps' + (detail.revision ? ' · r' + detail.revision : '')),
            pendingQuestions.length > 0
              ? h('span', { className: 'wp-tag' }, String(pendingQuestions.length) + ' question' + (pendingQuestions.length === 1 ? '' : 's'))
              : null,
          ),
        ),
      ),
      h(
        'div',
        { className: 'wp-task-head-side' },
        primary
          ? h(
              Button,
              {
                variant: 'primary',
                primary: true,
                className: 'wp-primary-big wp-task-primary',
                busy: props.busy,
                disabled: props.busy,
                icon: primaryButtonIcon(primary.action),
                onClick: () => props.onAction(primary.action),
              },
              h('span', { className: 'wp-primary-big-label' }, primary.label),
            )
          : h('div', { className: 'wp-primary-note' }, nowDoingText(detail, running)),
        h(
          Button,
          {
            variant: 'outline',
            icon: 'sliders',
            className: 'wp-task-edit',
            disabled: props.busy,
            onClick: props.onEdit,
          },
          props.t('editPlan'),
        ),
      ),
    ),
    primary ? h('div', { className: 'wp-task-head-help' }, primary.help) : null,
    h(
      'div',
      { className: 'wp-task-progress-row' },
      h(
        'div',
        {
          className: 'wp-task-progress',
          role: 'progressbar',
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': percent,
          'aria-label': 'Progress ' + percent + '%',
        },
        h('span', { className: 'wp-task-progress-fill', style: { width: percent + '%' } }),
      ),
      h('span', { className: 'wp-task-progress-label' }, counts.done + ' / ' + counts.total + ' steps done'),
    ),
    detail.state === 'awaiting-approval' || detail.state === 'gate-pending'
      ? h(
          'div',
          { className: 'wp-callout-actions' },
          detail.state === 'awaiting-approval'
            ? h(Button, { variant: 'outline', icon: 'play', disabled: props.busy, onClick: () => props.onAction('step') }, props.t('stepMode'))
            : null,
          h(Button, { variant: 'danger-ghost', disabled: props.busy, onClick: () => props.onAction('reject') }, props.t('reject')),
        )
      : null,
    offline
      ? h(
          'div',
          { className: 'wp-callout tone-warn' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Its conversation window is closed'),
          h('p', { className: 'wp-callout-text' }, 'The chat session this plan belongs to is offline, so its status will no longer update automatically. You can click "Archive" to clear it right away, or go back to the original conversation to continue.'),
        )
      : null,
    detail.reconciledByHost === true && detail.state === 'done'
      ? h(
          'div',
          { className: 'wp-confirmed' },
          h('div', { className: 'wp-confirmed-title' }, h(Icon, { name: 'check', size: 15 }), 'Automatically reconciled and closed against the delivered result in the main conversation'),
        )
      : null,
    detail.state === 'paused' && detail.budgetShort
      ? h(
          'div',
          { className: 'wp-callout tone-warn' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Paused: budget exhausted'),
          h(
            'p',
            { className: 'wp-callout-text' },
            detail.recommendedBudget
              ? 'Current usage is close to the limit; consider raising it to ' + (detail.recommendedBudget / 10_000).toFixed(0) + '0k tokens before continuing.'
              : 'The current budget is exhausted; raise it before continuing.',
          ),
          h('div', { className: 'wp-callout-actions' }, h(Button, { variant: 'primary', icon: 'play', onClick: () => props.onBudget?.() }, props.t('saveAndResume'))),
        )
      : null,
    blocked.length > 0 && detail.state === 'blocked'
      ? h(
          'div',
          { className: 'wp-callout tone-bad' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Why it is blocked'),
          h('p', { className: 'wp-callout-text' }, blocked[0] ? failureText(blocked[0]) || 'This step did not pass its checks.' : 'This step did not pass its checks.'),
          h('div', { className: 'wp-callout-hint' }, 'Retrying only makes up failed steps; completed work is not rerun.'),
        )
      : null,
    h(MorePanel, {
      detail,
      t: props.t,
      onAction: props.onAction,
      onCancel: props.onCancel,
      onReplan: props.onReplan ?? (() => {}),
      onBudget: props.onBudget ?? (() => {}),
      onShowTech: props.onShowTech ?? (() => {}),
      onRefresh: props.onRefresh ?? (() => {}),
    }),
  )
}

function TaskPhaseSection(props: { title: string; hint?: string; children?: any }): any {
  return h(
    'section',
    { className: 'wp-phase-section' },
    h(
      'div',
      { className: 'wp-phase-section-head' },
      h('h3', { className: 'wp-phase-section-title' }, props.title),
      props.hint ? h('span', { className: 'wp-phase-section-hint' }, props.hint) : null,
    ),
    props.children,
  )
}

function TaskRequirementSection(props: {
  detail: PlanDetailView
  t: TranslateFn
  busy: boolean
  onAction: (action: string) => void
  onAnswerQuestions?: (answers: PlanAnswerView[]) => void
  onRetryBlueprint?: () => void
}): any {
  const React = ReactImpl!
  const detail = props.detail
  const requirements = detail.requirements ?? []
  const pending = detail.pendingQuestions ?? []
  const answers = detail.answers ?? []
  const clar = detail.clarification ?? []
  const [texts, setTexts] = React.useState<Record<string, string>>({})

  const pendingKey = pending.join('|')
  React.useEffect(() => {
    const next: Record<string, string> = {}
    for (const item of clar) next[item.id] = item.default ?? item.options?.[0] ?? ''
    setTexts(next)
  }, [detail.planId, pendingKey])

  if (requirements.length === 0 && pending.length === 0 && answers.length === 0) return null

  const baseQuestions = clar.length > 0
    ? clar.map((item, index) => ({
        id: item.id || 'q' + (index + 1),
        question: item.question,
        whyMatters: item.whyMatters ?? '',
        options: item.options ?? [],
        defaultValue: item.default ?? item.options?.[0] ?? '',
      }))
    : pending.map((question, index) => ({
        id: 'q' + (index + 1),
        question,
        whyMatters: '',
        options: [] as string[],
        defaultValue: '',
      }))
  const filteredQuestions = pending.length > 0
    ? baseQuestions.filter((item) => pending.includes(item.question))
    : []
  const questions = pending.length > 0
    ? (filteredQuestions.length > 0 ? filteredQuestions : baseQuestions)
    : []
  const canRetry = detail.state === 'awaiting-confirm' && detail.blueprintPending === true && answers.length > 0
  const showForm = questions.length > 0 && !canRetry
  const answersReady = questions.every((item) => Boolean((texts[item.id] ?? item.defaultValue).trim()))

  const shownAnswers: PlanAnswerView[] = []
  const answerIndex = new Map<string, number>()
  for (const item of answers) {
    const key = (item.question || item.id || '').trim()
    if (!key) continue
    const existing = answerIndex.get(key)
    if (existing !== undefined) shownAnswers[existing] = item
    else {
      answerIndex.set(key, shownAnswers.length)
      shownAnswers.push(item)
    }
  }

  return h(
    TaskPhaseSection,
    { title: 'Requirements', ...(requirements.length > 0 ? { hint: requirements.length + ' items' } : {}) },
    requirements.length > 0
      ? h(
          'ul',
          { className: 'wp-req-list' },
          ...requirements.map((item, index) =>
            h(
              'li',
              { key: item.id || String(index), className: 'wp-req-item' },
              h('span', { className: 'wp-req-id' }, item.id || 'R' + (index + 1)),
              h('span', { className: 'wp-req-text' }, item.text),
            ),
          ),
        )
      : null,
    canRetry
      ? h(
          'div',
          { className: 'wp-callout tone-warn', role: 'status' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'The AI still needs to build this task'),
          h('p', { className: 'wp-callout-text' }, 'Your answers are saved. Generate the work steps from them without answering again.'),
          ...[...(detail.notes ?? [])]
            .reverse()
            .filter((note) => /Failed to generate|truncated|MissingSessionID/.test(note))
            .slice(0, 1)
            .map((note) =>
              h(
                'p',
                { className: 'wp-callout-text wp-ai-error' },
                'Last AI error: ' + (note.split('; staying')[0] ?? note).replace(/^Failed to generate the final blueprint from the answers: /, '').slice(0, 400),
              ),
            ),
          h(
            'div',
            { className: 'wp-callout-actions' },
            h(
              Button,
              {
                variant: 'primary',
                icon: 'spark',
                disabled: props.busy,
                busy: props.busy,
                onClick: () => {
                  if (props.onRetryBlueprint) props.onRetryBlueprint()
                  else props.onAction('retry_blueprint')
                },
              },
              props.busy ? 'Building…' : 'Build plan',
            ),
          ),
          h('div', { className: 'wp-callout-hint' }, 'This uses the AI model of the conversation this task belongs to.'),
        )
      : null,
    showForm
      ? h(
          'div',
          { className: 'wp-callout tone-warn', role: 'status' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Questions that need your answer'),
          h(
            'div',
            { className: 'wp-answer-list' },
            ...questions.map((question) => {
              const current = texts[question.id] ?? question.defaultValue
              const customText = question.options.includes(current) ? '' : current
              const update = (value: string): void => setTexts((previous) => ({ ...previous, [question.id]: value }))
              return h(
                'div',
                { key: question.id, className: 'wp-answer-item' },
                h('div', { className: 'wp-answer-question' }, question.question),
                question.whyMatters ? h('div', { className: 'wp-answer-why' }, question.whyMatters) : null,
                question.options.length > 0
                  ? h(
                      'div',
                      { className: 'wp-answer-options', role: 'group', 'aria-label': question.question },
                      ...question.options.map((option) =>
                        h(
                          'button',
                          {
                            key: option,
                            type: 'button',
                            className: 'wp-answer-option' + (current === option ? ' is-active' : ''),
                            'aria-pressed': current === option,
                            disabled: props.busy,
                            onClick: () => update(option),
                          },
                          h(Icon, { name: current === option ? 'check' : 'circle', size: 13 }),
                          h('span', null, option),
                        ),
                      ),
                    )
                  : null,
                h('input', {
                  type: 'text',
                  className: 'wp-answer-input',
                  value: customText,
                  disabled: props.busy,
                  'aria-label': question.question,
                  placeholder: question.options.length > 0 ? 'Or type your own answer' : 'Type your answer',
                  onChange: (event: any) => update(event.target.value),
                }),
              )
            }),
          ),
          h(
            'div',
            { className: 'wp-callout-actions' },
            h(
              Button,
              {
                variant: 'primary',
                icon: 'spark',
                disabled: props.busy || !answersReady,
                busy: props.busy,
                onClick: () => {
                  if (!props.onAnswerQuestions) return
                  props.onAnswerQuestions(
                    questions.map((item) => ({
                      id: item.id,
                      question: item.question,
                      answer: (texts[item.id] ?? item.defaultValue).trim(),
                    })),
                  )
                },
              },
              props.busy ? 'Building…' : 'Continue with my answers',
            ),
            h(
              Button,
              {
                variant: 'outline',
                icon: 'spark',
                disabled: props.busy,
                onClick: () => props.onAction('use_defaults'),
              },
              'Use recommended defaults',
            ),
            h(Button, { variant: 'ghost', icon: 'copy', onClick: () => props.onAction('copy') }, props.t('copyQuestion')),
          ),
          h('div', { className: 'wp-callout-hint' }, 'The AI builds the task steps right after you answer. You can also answer in the chat.'),
        )
      : null,
    shownAnswers.length > 0
      ? h(
          'div',
          { className: 'wp-confirmed' },
          h('div', { className: 'wp-confirmed-title' }, h(Icon, { name: 'check', size: 15 }), 'Confirmed scope'),
          ...shownAnswers.map((item, index) =>
            h('div', { key: index, className: 'wp-confirmed-item' }, item.question + ' → ' + item.answer),
          ),
        )
      : null,
  )
}

function TaskPlanningSection(props: { detail: PlanDetailView; t: TranslateFn; onBudget: () => void; techOpen: boolean }): any {
  const detail = props.detail
  const risks = detail.risks ?? []
  const assumptions = detail.assumptions ?? []
  const summary = detail.summary ?? ''
  return h(
    'div',
    { className: 'wp-phase-stack' },
    summary || risks.length > 0 || assumptions.length > 0
      ? h(
          TaskPhaseSection,
          { title: 'Scope & risks', hint: 'What to watch' },
          summary ? h('p', { className: 'wp-plan-summary' }, summary) : null,
          risks.length > 0
            ? h(
                'ul',
                { className: 'wp-risk-list' },
                ...risks.map((risk) =>
                  h(
                    'li',
                    { key: risk.id, className: 'wp-risk-item' },
                    h('span', { className: 'wp-risk-severity' }, risk.severity || 'risk'),
                    h('span', { className: 'wp-risk-text' }, risk.text),
                  ),
                ),
              )
            : null,
          assumptions.length > 0
            ? h(
                'div',
                { className: 'wp-assumptions' },
                h('div', { className: 'wp-assumptions-title' }, 'Assumptions'),
                h('ul', null, ...assumptions.map((item, index) => h('li', { key: index }, item))),
              )
            : null,
        )
      : null,
    h(UsageDetails, { detail, t: props.t, onBudget: props.onBudget }),
    h(ActivityDetails, { detail, t: props.t }),
    h(TechDetails, { detail, t: props.t, open: props.techOpen }),
  )
}

function TaskDesignSection(props: { detail: PlanDetailView }): any {
  const detail = props.detail
  if (detail.nodes.length === 0) return null
  const groups = groupNodes(detail.nodes)
  const lanesByParent = new Map<string, PlanNodeView[]>()
  for (const lane of groups.lanes) {
    if (!lane.parentId) continue
    const list = lanesByParent.get(lane.parentId) ?? []
    list.push(lane)
    lanesByParent.set(lane.parentId, list)
  }
  const phaseName = new Map((detail.phases ?? []).map((phase) => [phase.id, phase.name]))
  const packages = groups.packages
  const others = groups.others
  if (packages.length === 0 && others.length === 0) return null
  return h(
    TaskPhaseSection,
    { title: 'Plan structure', hint: packages.length + ' task group' + (packages.length === 1 ? '' : 's') },
    h(
      'ul',
      { className: 'wp-structure-list' },
      ...packages.map((pkg) => {
        const lanes = lanesByParent.get(pkg.id) ?? []
        const phaseLabel = phaseName.get(pkg.phaseId ?? '') ?? ''
        const metaParts = [phaseLabel ? 'Phase: ' + phaseLabel : '', lanes.length > 0 ? lanes.length + ' smaller tasks' : 'Single task']
        return h(
          'li',
          { key: pkg.id, className: 'wp-structure-item' },
          h(
            'div',
            { className: 'wp-structure-main' },
            h('span', { className: 'wp-structure-title' }, pkg.title || 'Untitled task group'),
            h('span', { className: 'wp-structure-meta' }, metaParts.filter(Boolean).join(' · ')),
          ),
          lanes.length > 0
            ? h(
                'div',
                { className: 'wp-structure-lanes' },
                ...lanes.map((lane) => h('span', { key: lane.id, className: 'wp-structure-lane' }, lane.title || 'Subtask')),
              )
            : null,
        )
      }),
      ...others.map((node) => {
        const phaseLabel = phaseName.get(node.phaseId ?? '') ?? ''
        return h(
          'li',
          { key: node.id, className: 'wp-structure-item' },
          h(
            'div',
            { className: 'wp-structure-main' },
            h('span', { className: 'wp-structure-title' }, node.title || 'Untitled task'),
            h('span', { className: 'wp-structure-meta' }, phaseLabel ? 'Phase: ' + phaseLabel : 'Task'),
          ),
        )
      }),
    ),
  )
}

function TaskTestingSection(props: { detail: PlanDetailView }): any {
  const detail = props.detail
  const nodes = detail.nodes ?? []
  const issues: Array<{ node: PlanNodeView; text: string }> = []
  let total = 0
  let pass = 0
  let fail = 0
  for (const node of nodes) {
    for (const check of node.report?.checks ?? []) {
      total += 1
      if (check.result === 'fail') {
        fail += 1
        issues.push({
          node,
          text: (check.criterion || check.id || 'Check') + (check.evidence ? ': ' + check.evidence : ''),
        })
      } else if (check.result === 'pass') {
        pass += 1
      }
    }
    for (const gap of node.verify?.gaps ?? []) {
      issues.push({ node, text: gap })
    }
  }
  const blocked = nodes.filter((node) => node.state === 'blocked')
  const summary =
    total > 0
      ? total + ' checks · ' + pass + ' passed' + (fail > 0 ? ' · ' + fail + ' failed' : '')
      : 'No verification checks recorded yet.'
  return h(
    TaskPhaseSection,
    { title: 'Verification', hint: issues.length > 0 ? issues.length + ' to review' : undefined },
    h(
      'div',
      { className: 'wp-test-summary' },
      h(Icon, { name: issues.length > 0 || blocked.length > 0 ? 'alert' : total > 0 ? 'check' : 'clock', size: 15 }),
      h('span', null, summary),
    ),
    issues.length > 0
      ? h(
          'ul',
          { className: 'wp-test-issues' },
          ...issues.map((issue, index) =>
            h(
              'li',
              { key: index, className: 'wp-test-issue' },
              h('strong', null, nodeDisplayTitle(issue.node)),
              h('span', null, issue.text),
            ),
          ),
        )
      : null,
    blocked.length > 0
      ? h(
          'div',
          { className: 'wp-callout tone-bad' },
          h('div', { className: 'wp-callout-title' }, 'Blocked tasks'),
          ...blocked.map((node) =>
            h(
              'div',
              { key: node.id, className: 'wp-test-blocked' },
              nodeDisplayTitle(node) + ': ' + (failureText(node) || 'This task did not pass its checks.'),
            ),
          ),
        )
      : null,
  )
}

function TaskChangeLogSection(props: { detail: PlanDetailView }): any {
  const changes = props.detail.changeLog ?? []
  if (changes.length === 0) {
    return h(
      TaskPhaseSection,
      { title: 'Updates', hint: 'No changes yet' },
      h('p', { className: 'wp-phase-empty' }, 'No updates have been recorded for this task.'),
    )
  }
  return h(
    TaskPhaseSection,
    { title: 'Updates', hint: changes.length + ' changes' },
    h(
      'ul',
      { className: 'wp-changelog' },
      ...changes
        .slice()
        .reverse()
        .map((entry, index) =>
          h(
            'li',
            { key: index, className: 'wp-changelog-item' },
            h(
              'div',
              { className: 'wp-changelog-meta' },
              formatClock(entry.at) + ' · ' + entry.actor + (entry.revision ? ' · r' + entry.revision : ''),
            ),
            h('div', { className: 'wp-changelog-text' }, entry.summary),
          ),
        ),
    ),
  )
}

function TaskFeedbackSection(props: { detail: PlanDetailView }): any {
  const feedback = props.detail.feedback ?? []
  return h(
    TaskPhaseSection,
    { title: 'Feedback & iteration', hint: feedback.length > 0 ? feedback.length + ' notes' : 'No feedback yet' },
    feedback.length > 0
      ? h(
          'ul',
          { className: 'wp-feedback' },
          ...feedback
            .slice()
            .reverse()
            .map((entry, index) =>
              h(
                'li',
                { key: index, className: 'wp-feedback-item' },
                h('div', { className: 'wp-feedback-meta' }, formatClock(entry.at) + (entry.source ? ' · ' + entry.source : '')),
                h('div', { className: 'wp-feedback-text' }, entry.text),
              ),
            ),
        )
      : h('p', { className: 'wp-phase-empty' }, 'No review feedback yet. After the task is done, use More → Iterate to ask for changes.'),
  )
}

function TaskPhaseTasks(props: { detail: PlanDetailView; phase: PhaseView; t: TranslateFn }): any {
  const nodes = phaseNodesOf(props.detail, props.phase.id)
  if (nodes.length === 0) return null
  const groups = groupNodes(nodes)
  const lanesByParent = new Map<string, PlanNodeView[]>()
  for (const lane of groups.lanes) {
    if (!lane.parentId) continue
    const list = lanesByParent.get(lane.parentId) ?? []
    list.push(lane)
    lanesByParent.set(lane.parentId, list)
  }
  const mergeByParent = new Map<string, PlanNodeView>()
  for (const merge of groups.merges) {
    if (merge.parentId) mergeByParent.set(merge.parentId, merge)
  }
  const packageIds = new Set(groups.packages.map((pkg) => pkg.id))
  const orphanLanes = groups.lanes.filter((lane) => !lane.parentId || !packageIds.has(lane.parentId))
  const orphanMerges = groups.merges.filter((merge) => !merge.parentId || !packageIds.has(merge.parentId))
  return h(
    TaskPhaseSection,
    { title: 'Tasks in this phase', hint: nodes.length + ' steps' },
    ...groups.packages.map((pkg, index) =>
      h(PackageCard, {
        key: pkg.id,
        pkg,
        lanes: lanesByParent.get(pkg.id) ?? [],
        merge: mergeByParent.get(pkg.id) ?? null,
        t: props.t,
        index,
        open: index === 0 || pkg.state === 'running' || pkg.state === 'blocked',
      }),
    ),
    ...orphanLanes.map((node) => h(NodeCard, { key: node.id, node, t: props.t })),
    ...orphanMerges.map((node) => h(NodeCard, { key: node.id, node, t: props.t })),
    ...groups.others.map((node) => h(NodeCard, { key: node.id, node, t: props.t })),
  )
}

function TaskPhasePanel(props: {
  detail: PlanDetailView
  phase: PhaseView
  t: TranslateFn
  busy: boolean
  onAction: (action: string) => void
  onToggleChecklist: (phaseId: string, checklist: ChecklistItemView[]) => void
  onBudget: () => void
  onCopy: (text: string, okText: string) => void
  onOpenArtifact: (path: string) => void
  onAnswerQuestions?: (answers: PlanAnswerView[]) => void
  onRetryBlueprint?: () => void
  techOpen: boolean
}): any {
  const detail = props.detail
  const phase = props.phase
  const nodes = phaseNodesOf(detail, phase.id)
  const gate = gateForPhase(detail, phase.id)
  const requirementsId = requirementsPhaseIdOf(detail)
  const planningId = planningPhaseIdOf(detail)
  const reviewId = reviewPhaseIdOf(detail)
  const maintenanceId = maintenancePhaseIdOf(detail)
  const resultsId = resultsPhaseIdOf(detail)
  const pendingGate = Boolean(gate && detail.pendingPhaseGateId === gate.id)
  const sections: any[] = []

  if (pendingGate) {
    sections.push(
      h(
        'div',
        { key: 'gate', className: 'wp-callout tone-warn', role: 'status' },
        h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), 'Exit checklist · ' + phase.name),
        phase.checklist.length > 0
          ? h(
              'div',
              null,
              ...phase.checklist.map((item, index) =>
                h(
                  'label',
                  { key: item.id, className: 'wp-check-row' },
                  h('input', {
                    type: 'checkbox',
                    checked: item.checked,
                    disabled: props.busy,
                    onChange: (event: any) => {
                      const next = phase.checklist.map((entry, idx) =>
                        idx === index ? { ...entry, checked: event.target.checked } : entry,
                      )
                      props.onToggleChecklist(phase.id, next)
                    },
                  }),
                  h('span', null, item.text + (item.required ? ' (' + props.t('requiredMark') + ')' : '')),
                ),
              ),
            )
          : h('p', { className: 'wp-callout-text' }, 'This phase is waiting for your approval.'),
        h('div', { className: 'wp-callout-hint' }, props.t('checklistHint')),
      ),
    )
  }

  if (
    phase.id === requirementsId &&
    ((detail.requirements ?? []).length > 0 ||
      (detail.pendingQuestions ?? []).length > 0 ||
      (detail.answers ?? []).length > 0)
  ) {
    sections.push(
      h(TaskRequirementSection, {
        key: 'requirements',
        detail,
        t: props.t,
        busy: props.busy,
        onAction: props.onAction,
        ...(props.onAnswerQuestions ? { onAnswerQuestions: props.onAnswerQuestions } : {}),
        ...(props.onRetryBlueprint ? { onRetryBlueprint: props.onRetryBlueprint } : {}),
      }),
    )
  }
  if (phase.id === planningId) {
    sections.push(
      h(TaskPlanningSection, {
        key: 'planning',
        detail,
        t: props.t,
        onBudget: props.onBudget,
        techOpen: props.techOpen,
      }),
    )
  }
  if (phase.kind === 'design' && detail.nodes.length > 0) {
    sections.push(h(TaskDesignSection, { key: 'design', detail }))
  }
  if (phase.kind === 'testing') {
    sections.push(h(TaskTestingSection, { key: 'testing', detail }))
  }
  if (phase.id === maintenanceId) {
    sections.push(h(TaskChangeLogSection, { key: 'changelog', detail }))
  }
  if (phase.id === reviewId) {
    sections.push(h(TaskFeedbackSection, { key: 'feedback', detail }))
  }
  if (phase.id === resultsId) {
    sections.push(
      hasResultContentOf(detail)
        ? h(
            'div',
            { key: 'results' },
            h(ResultsSection, {
              detail,
              t: props.t,
              onCopy: (text: string) => props.onCopy(text, 'Path copied'),
              onOpenArtifact: props.onOpenArtifact,
            }),
          )
        : h(
            'div',
            { key: 'results', className: 'wp-callout' },
            h('div', { className: 'wp-callout-title' }, 'No results yet'),
            h('p', { className: 'wp-callout-text' }, 'Completed steps and artifact files will appear here.'),
          ),
    )
  }
  if (nodes.length > 0) {
    sections.push(h(TaskPhaseTasks, { key: 'tasks', detail, phase, t: props.t }))
  }

  const status = phaseStatusOf(detail, phase)
  return h(
    'section',
    {
      id: 'wp-phase-panel-' + phase.id,
      className: 'wp-phase-panel',
      role: 'tabpanel',
      'aria-labelledby': 'wp-phase-tab-' + phase.id,
    },
    h(
      'div',
      { className: 'wp-phase-panel-head' },
      h(
        'div',
        { className: 'wp-phase-panel-title-wrap' },
        h('h2', { className: 'wp-phase-title' }, phase.name),
        h('span', { className: 'wp-phase-gate-label' }, gatePolicyLabel(phase)),
      ),
      h('span', { className: 'wp-phase-panel-state' }, status.label),
    ),
    sections.length > 0 ? sections : h('p', { className: 'wp-phase-empty' }, 'No work is planned for this phase yet.'),
  )
}

function Dashboard(props: { t: TranslateFn; onHome?: () => void }): any {
  const React = ReactImpl!
  const [appearance, switchAppearance] = useAppearance()
  const cute = appearance === APPEARANCE_CUTE

  const [rows, setRows] = React.useState<PlanRow[]>([])
  const [suggestions, setSuggestions] = React.useState<SuggestionRow[]>([])
  const [templates, setTemplates] = React.useState<TemplateRow[]>([])
  const [editOpen, setEditOpen] = React.useState(false)
  const [editTab, setEditTab] = React.useState('edit')
  const [newPlanRequest, setNewPlanRequest] = React.useState<{ initialTask?: string } | null>(null)
  const [taskFilter, setTaskFilter] = React.useState<TaskFilter>('all')
  const [taskSearch, setTaskSearch] = React.useState('')
  const [phaseTab, setPhaseTab] = React.useState('')
  const [promptRequest, setPromptRequest] = React.useState<{
    kind: 'reject' | 'iterate'
    title: string
    body: string
    placeholder?: string
    required?: boolean
    submitLabel?: string
  } | null>(null)
  const [selected, setSelected] = React.useState<string | null>(null)
  const [detail, setDetail] = React.useState<PlanDetailView | null>(null)
  const [listError, setListError] = React.useState<string | null>(null)
  const [detailError, setDetailError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [detailLoading, setDetailLoading] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [toast, setToast] = React.useState<DashboardToast | null>(null)
  const [confirming, setConfirming] = React.useState(false)
  const [replanning, setReplanning] = React.useState(false)
  const [budgetOpen, setBudgetOpen] = React.useState(false)
  const [helpOpen, setHelpOpen] = React.useState(false)
  const [techOpen, setTechOpen] = React.useState(false)
  const [artifactPath, setArtifactPath] = React.useState<string | null>(null)
  const [mobileView, setMobileView] = React.useState<MobileView>('list')
  const [lastFetched, setLastFetched] = React.useState(0)
  const [now, setNow] = React.useState(Date.now())

  const showToast = React.useCallback((kind: ToastKind, text: string) => {
    setToast({ kind, text })
    setTimeout(() => setToast(null), TOAST_MS)
  }, [])

  const copyText = React.useCallback(
    async (text: string, okText: string) => {
      try {
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('no clipboard')
        await navigator.clipboard.writeText(text)
        showToast('ok', okText)
      } catch {
        showToast('err', 'Copy failed; please select the text manually.')
      }
    },
    [showToast],
  )

  const loadList = React.useCallback(async () => {
    try {
      const raw = await requestJson(PLANS_ENDPOINT)
      const next = normalizeList(raw)
      const suggestionRows = isRecord(raw) && Array.isArray(raw.suggestions)
        ? raw.suggestions.filter(isRecord).map((item) => ({
            sessionId: textOf(item.sessionId),
            task: textOf(item.task).slice(0, 300),
            kind: textOf(item.kind),
            at: numOf(item.at),
          })).filter((item) => item.sessionId && item.task)
        : []
      setSuggestions(suggestionRows)
      const templateRows = isRecord(raw) && Array.isArray(raw.templates)
        ? raw.templates.filter(isRecord).map((item) => ({
            id: textOf(item.id),
            name: textOf(item.name),
            description: textOf(item.description),
            builtin: boolOf(item.builtin),
            phaseCount: Array.isArray(item.phases) ? item.phases.length : 0,
            packageCount: Array.isArray(item.packages) ? item.packages.length : 0,
          })).filter((item) => item.id)
        : []
      setTemplates(templateRows)
      setRows(next)
      setListError(null)
      setLastFetched(Date.now())
      setSelected((current) => {
        if (current && next.some((row) => row.planId === current)) return current
        const onlineActive = next.find(
          (row) => row.state !== 'done' && row.state !== 'cancelled' && row.sessionOnline !== false,
        )
        const fallback = onlineActive ?? next[0]
        return fallback?.planId ?? null
      })
    } catch (caught) {
      setListError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setLoading(false)
    }
  }, [])

  const loadDetail = React.useCallback(async (planId: string) => {
    setDetailLoading(true)
    try {
      const raw = await requestJson(`${PLANS_ENDPOINT}?planId=${encodeURIComponent(planId)}`)
      setDetail(normalizeDetail(raw))
      setDetailError(null)
    } catch (caught) {
      setDetailError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setDetailLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void loadList()
    const timer = setInterval(() => {
      void loadList()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [loadList])

  React.useEffect(() => {
    if (!selected) {
      setDetail(null)
      return
    }
    void loadDetail(selected)
    const timer = setInterval(() => {
      void loadDetail(selected)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [selected, loadDetail])

  React.useEffect(() => {
    if (!detail) return
    if (phaseTab && detail.phases.some((phase) => phase.id === phaseTab)) return
    setPhaseTab(defaultPhaseTabId(detail))
  }, [detail?.planId])

  React.useEffect(() => {
    if (!detail) return
    if (detail.state === 'awaiting-confirm') {
      const requirements = detail.phases.find((phase) => phase.kind === 'requirements')
      if (requirements) setPhaseTab(requirements.id)
    }
    if (detail.pendingPhaseGateId) {
      const gate = detail.gates.find((item) => item.id === detail.pendingPhaseGateId)
      const phase = gate ? detail.phases.find((item) => item.id === gate.phaseId) : null
      if (phase) setPhaseTab(phase.id)
    }
  }, [detail?.planId, detail?.state, detail?.pendingPhaseGateId])

  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => clearInterval(timer)
  }, [])

  const selectPlan = (planId: string): void => {
    setMobileView('detail')
    setConfirming(false)
    setReplanning(false)
    setBudgetOpen(false)
    setArtifactPath(null)
    if (planId === selected) return
    setSelected(planId)
    setPhaseTab('')
    setDetail(null)
    setDetailError(null)
  }

  const perform = async (action: string, value?: number, autoResume?: boolean, feedback?: string): Promise<void> => {
    if (!detail) return
    if (action === 'copy') {
      await copyText(detail.pendingQuestions.join('\n'), props.t('copied'))
      return
    }
    if (action === 'results') {
      if ((detail.phases ?? []).length > 0) setPhaseTab(resultsPhaseIdOf(detail))
      setMobileView('detail')
      return
    }
    setBusy(true)
    try {
      const baseUrl = controlUrl(detail.planId, action, value, autoResume)
      const reason = (feedback ?? '').trim()
      if (action === 'iterate' && !reason) return
      const url = (action === 'reject' || action === 'iterate') && reason ? baseUrl + '&feedback=' + encodeURIComponent(reason) : baseUrl
      const result = await requestJson(url, { method: 'POST' })
      const note = isRecord(result) && typeof result.note === 'string' ? result.note.trim() : ''
      const neutral = note.includes('no need') || note.includes('cannot') || note.includes('does not need')
      showToast(neutral ? 'info' : 'ok', note || props.t('actionOk'))
      const newPlanId = isRecord(result) && typeof result.newPlanId === 'string' ? result.newPlanId : ''
      await loadList()
      if (newPlanId) {
        setSelected(newPlanId)
        setPhaseTab('')
        setMobileView('detail')
        await loadDetail(newPlanId)
      } else {
        await loadDetail(detail.planId)
      }
    } catch (caught) {
      const message = caught instanceof Error && caught.message && !/^HTTP \d+/.test(caught.message) ? caught.message : props.t('actionFail')
      showToast('err', message)
      await loadList()
      await loadDetail(detail.planId)
    } finally {
      setBusy(false)
    }
  }

  const answerQuestions = async (items: PlanAnswerView[]): Promise<void> => {
    if (!detail) return
    setBusy(true)
    try {
      const url =
        CONTROL_ENDPOINT +
        '?action=answer&planId=' +
        encodeURIComponent(detail.planId) +
        '&answers=' +
        encodeURIComponent(JSON.stringify(items))
      await requestJson(url, { method: 'POST' })
      showToast('ok', 'Answers saved. The AI is building the task steps.')
    } catch (caught) {
      const message =
        caught instanceof Error && caught.message && !/^HTTP \d+/.test(caught.message)
          ? caught.message
          : props.t('actionFail')
      showToast('err', message)
    } finally {
      await loadList()
      await loadDetail(detail.planId)
      setBusy(false)
    }
  }

  const requestAction = (action: string): void => {
    if (action === 'reject') {
      setPromptRequest({
        kind: 'reject',
        title: 'Reject plan',
        body: 'Optional: explain why. The model sees this feedback.',
        placeholder: 'Reason (optional)',
        required: false,
        submitLabel: 'Reject',
      })
      return
    }
    if (action === 'iterate') {
      setPromptRequest({
        kind: 'iterate',
        title: 'Iterate on this plan',
        body: 'What should change? This is required.',
        placeholder: 'Iteration feedback',
        required: true,
        submitLabel: 'Start iteration',
      })
      return
    }
    void perform(action)
  }

  const cleanupStale = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await requestJson(controlUrl('', 'cleanup_stale'), { method: 'POST' })
      const note = isRecord(result) && typeof result.note === 'string' ? result.note.trim() : 'Cleaned up offline stalled plans'
      showToast('ok', note)
      await loadList()
      if (selected) await loadDetail(selected)
    } catch (caught) {
      const message = caught instanceof Error && caught.message ? caught.message : props.t('actionFail')
      showToast('err', message)
    } finally {
      setBusy(false)
    }
  }

  const cancelPlan = async (): Promise<void> => {
    setConfirming(false)
    await perform('cancel')
  }

  const replanPlan = async (): Promise<void> => {
    setReplanning(false)
    await perform('replan')
  }

  const saveBudget = async (value: number, autoResume = false): Promise<void> => {
    setBudgetOpen(false)
    await perform('budget', value, autoResume)
  }

  const createPlan = async (task: string, templateId?: string): Promise<boolean> => {
    const text = task.trim()
    if (!text) return false
    setBusy(true)
    try {
      let url = CONTROL_ENDPOINT + '?action=create&task=' + encodeURIComponent(text)
      if (templateId) url = url + '&template=' + encodeURIComponent(templateId)
      const result = await requestJson(url, { method: 'POST' })
      const note = isRecord(result) && typeof result.note === 'string' ? result.note.trim() : ''
      showToast('ok', note || 'Plan created; waiting for your approval')
      const planId = isRecord(result) && typeof result.planId === 'string' ? result.planId : ''
      await loadList()
      if (planId) {
        setSelected(planId)
        setPhaseTab('')
        setTaskFilter('all')
        setTaskSearch('')
        setMobileView('detail')
        await loadDetail(planId)
      }
      return Boolean(planId)
    } catch (caught) {
      showToast('err', caught instanceof Error && caught.message ? caught.message : props.t('actionFail'))
      return false
    } finally {
      setBusy(false)
    }
  }

  const patchPlan = async (ops: unknown[]): Promise<string | null> => {
    if (!detail) return 'no plan'
    setBusy(true)
    try {
      const payload = encodeURIComponent(JSON.stringify({ baseRevision: detail.revision, ops }))
      const url = '/dsh-workplan/v11/plan?planId=' + encodeURIComponent(detail.planId) + '&payload=' + payload
      await requestJson(url, { method: 'PATCH' })
      await loadDetail(detail.planId)
      await loadList()
      return null
    } catch (caught) {
      return caught instanceof Error && caught.message ? caught.message : props.t('actionFail')
    } finally {
      setBusy(false)
    }
  }

  const toggleChecklist = (phaseId: string, checklist: ChecklistItemView[]): void => {
    void patchPlan([{ op: 'update', target: 'phase', id: phaseId, value: { checklist } }]).then((saveError) => {
      if (saveError) showToast('err', saveError)
      else showToast('ok', props.t('actionOk'))
    })
  }

  const savePlanTemplate = async (name: string): Promise<void> => {
    if (!detail) return
    setBusy(true)
    try {
      const url = CONTROL_ENDPOINT + '?action=save_template&planId=' + encodeURIComponent(detail.planId) + '&name=' + encodeURIComponent(name)
      const result = await requestJson(url, { method: 'POST' })
      const note = isRecord(result) && typeof result.note === 'string' ? result.note.trim() : ''
      showToast('ok', note || props.t('actionOk'))
      await loadList()
    } catch (caught) {
      showToast('err', caught instanceof Error && caught.message ? caught.message : props.t('actionFail'))
    } finally {
      setBusy(false)
    }
  }

  const visibleDetail = detail
  const taskFilterItems = TASK_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    count:
      group.id === 'all'
        ? rows.length
        : rows.filter((row) => taskGroupOf(row.state) === group.id).length,
  }))
  const searchFold = taskSearch.trim().toLowerCase()
  const visibleRows = rows.filter((row) => {
    if (taskFilter !== 'all' && taskGroupOf(row.state) !== taskFilter) return false
    if (!searchFold) return true
    return shortTask(row.task).toLowerCase().includes(searchFold) || row.planId.toLowerCase().includes(searchFold)
  })
  const phaseList = visibleDetail ? visibleDetail.phases ?? [] : []
  const fallbackPhaseId = visibleDetail ? defaultPhaseTabId(visibleDetail) : ''
  const activePhase = visibleDetail
    ? (phaseList.find((phase) => phase.id === phaseTab) ??
      phaseList.find((phase) => phase.id === fallbackPhaseId) ??
      phaseList[0] ??
      null)
    : null
  const planningId = visibleDetail ? planningPhaseIdOf(visibleDetail) : ''
  const showList = mobileView === 'list'
  const showDetail = mobileView === 'detail'
  const bottomPrimary = visibleDetail ? primaryActionOf(visibleDetail) : null
  const bottomCancel = Boolean(
    visibleDetail && visibleDetail.state !== 'done' && visibleDetail.state !== 'cancelled',
  )
  const backLabel = showDetail ? props.t('back') : 'Back to conversation'
  const onBack = (): void => {
    if (showDetail) setMobileView('list')
    else props.onHome?.()
  }

  return h(
    'div',
    { className: 'wp-root', 'data-wp-theme': appearance, 'data-wp-cute': cute ? 'true' : 'false' },
    h(
      'header',
      { className: 'wp-topbar ' + (mobileView === 'detail' ? 'has-detail' : '') },
      h(Button, { className: 'wp-topbar-back', variant: 'ghost', icon: 'back', onClick: onBack, ariaLabel: backLabel, title: backLabel }),
      h(
        'div',
        { className: 'wp-brand' },
        h('span', { className: 'wp-brand-mark' }, h(Icon, { name: cute ? 'heart' : 'list', size: 22 })),
        h(
          'div',
          null,
          h('div', { className: 'wp-brand-title' }, props.t('title')),
          h('p', { className: 'wp-brand-sub' }, props.t('subtitle')),
        ),
      ),
      h(
        'div',
        { className: 'wp-topbar-actions' },
        props.onHome
          ? h(
              Button,
              {
                variant: 'ghost',
                icon: 'back',
                className: 'wp-chat-btn',
                onClick: props.onHome,
                title: 'Back to conversation',
                ariaLabel: 'Back to conversation',
              },
              h('span', { className: 'wp-btn-label' }, 'Chat'),
            )
          : null,
        h(AppearanceToggle, { appearance, onToggle: switchAppearance, t: props.t }),
        h(
          Button,
          {
            variant: 'ghost',
            className: 'wp-help-btn',
            onClick: () => setHelpOpen(true),
            ariaLabel: props.t('help'),
          },
          h('span', { className: 'wp-help-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'help', size: 18 })),
          h('span', { className: 'wp-btn-label' }, props.t('help')),
        ),
        h(
          Button,
          {
            variant: 'primary',
            icon: 'spark',
            className: 'wp-new-btn',
            disabled: busy,
            onClick: () => setNewPlanRequest({}),
            title: 'New task',
            ariaLabel: 'New task',
          },
          h('span', { className: 'wp-btn-label' }, 'New task'),
        ),
        h(
          Button,
          {
            variant: 'outline',
            icon: 'refresh',
            className: 'wp-refresh-btn',
            ariaLabel: props.t('refresh'),
            title: props.t('refresh'),
            onClick: () => {
              void loadList()
              if (selected) void loadDetail(selected)
            },
          },
          h('span', { className: 'wp-btn-label' }, props.t('refresh')),
        ),
      ),
    ),
    h(TaskStateBar, { items: taskFilterItems, active: taskFilter, onChange: setTaskFilter }),
    suggestions.length > 0
      ? h(
          'div',
          { className: 'wp-callout tone-warn', role: 'status' },
          h('div', { className: 'wp-callout-title' }, h(Icon, { name: 'alert', size: 16 }), props.t('suggestionTitle')),
          h('p', { className: 'wp-callout-text' }, suggestions[0]?.task ?? ''),
          h(
            'div',
            { className: 'wp-callout-actions' },
            h(
              Button,
              {
                variant: 'primary',
                disabled: busy,
                onClick: () => {
                  const first = suggestions[0]
                  if (first) {
                    setSuggestions([])
                    setNewPlanRequest({ initialTask: first.task })
                  }
                },
              },
              props.t('suggestionCreate'),
            ),
            h(Button, { variant: 'ghost', onClick: () => setSuggestions([]) }, props.t('suggestionDismiss')),
          ),
        )
      : null,
    listError && rows.length > 0
      ? h(
          'div',
          { className: 'wp-stale', role: 'alert' },
          props.t('failedBody') + ' (' + (lastFetched ? 'last ' + formatClock(lastFetched) : 'never succeeded') + ')',
        )
      : null,
    h(
      'div',
      { className: 'wp-layout ' + (rows.length === 0 ? 'is-single' : '') },
      h(
        'aside',
        {
          className:
            'wp-list-pane ' +
            (showList ? 'is-mobile-visible' : '') +
            ' ' +
            (showDetail ? 'is-mobile-hidden' : ''),
        },
        loading && rows.length === 0
          ? h(LoadingSkeleton)
          : rows.length === 0
            ? listError
              ? h(ErrorState, { message: listError, onRetry: () => { void loadList() }, t: props.t })
              : h(EmptyState, { t: props.t, onNew: () => setNewPlanRequest({}) })
            : h(PlanList, {
                rows: visibleRows,
                totalRows: rows.length,
                selected,
                onSelect: selectPlan,
                onNew: () => setNewPlanRequest({}),
                onCleanupStale: () => { void cleanupStale() },
                onShowAll: () => {
                  setTaskFilter('all')
                  setTaskSearch('')
                },
                search: taskSearch,
                onSearchChange: setTaskSearch,
                t: props.t,
                now,
              }),
      ),
      rows.length === 0
        ? null
        : h(
            'main',
            {
              className:
                'wp-detail-pane ' +
                (showDetail ? 'is-mobile-visible' : '') +
                ' ' +
                (showList ? 'is-mobile-hidden' : ''),
            },
            shouldShowDetailSkeleton(detailLoading, visibleDetail, detailError, rows.length)
              ? h(LoadingSkeleton)
              : detailError && !visibleDetail
                ? h(ErrorState, { message: detailError, onRetry: () => selected && loadDetail(selected), t: props.t })
                : !visibleDetail
                  ? h('div', { className: 'wp-empty-slim' }, props.t('noDetail'))
                  : h(
                      'div',
                      null,
                      h(TaskHeader, {
                        detail: visibleDetail,
                        t: props.t,
                        busy,
                        onAction: requestAction,
                        onCancel: () => setConfirming(true),
                        onReplan: () => setReplanning(true),
                        onBudget: () => setBudgetOpen(true),
                        onShowTech: () => {
                          if (!planningId) return
                          setPhaseTab(planningId)
                          setTechOpen(true)
                        },
                        onRefresh: () => {
                          void loadList()
                          if (selected) void loadDetail(selected)
                        },
                        onEdit: () => {
                          setEditTab('edit')
                          setEditOpen(true)
                        },
                      }),
                      h(TaskPhaseBar, {
                        detail: visibleDetail,
                        phases: phaseList,
                        activeId: activePhase?.id ?? '',
                        onSelect: setPhaseTab,
                      }),
                      activePhase
                        ? h(TaskPhasePanel, {
                            detail: visibleDetail,
                            phase: activePhase,
                            t: props.t,
                            busy,
                            onAction: requestAction,
                            onToggleChecklist: toggleChecklist,
                            onBudget: () => setBudgetOpen(true),
                            onCopy: (text: string, okText: string) => { void copyText(text, okText) },
                            onOpenArtifact: (path: string) => setArtifactPath(path),
                            onAnswerQuestions: (answers: PlanAnswerView[]) => { void answerQuestions(answers) },
                            onRetryBlueprint: () => { void perform('retry_blueprint') },
                            techOpen,
                          })
                        : h(
                            'div',
                            { className: 'wp-callout' },
                            h('div', { className: 'wp-callout-title' }, 'No lifecycle phases'),
                            h('p', { className: 'wp-callout-text' }, 'Open Edit plan to add phases to this task.'),
                          ),
                      detailError ? h('div', { className: 'wp-stale', role: 'alert' }, props.t('loadFailed')) : null,
                      h(
                        'div',
                        { className: 'wp-footer' },
                        props.t('refreshHint') + ' · ' + (lastFetched ? 'Last updated ' + formatClock(lastFetched) : ''),
                      ),
                    ),
          ),
    ),
    visibleDetail && showDetail && (bottomPrimary || bottomCancel)
      ? h(
          'div',
          { className: 'wp-bottom-bar' },
          bottomPrimary
            ? h(
                Button,
                {
                  variant: 'primary',
                  primary: true,
                  busy,
                  disabled: busy,
                  onClick: () => {
                    void perform(bottomPrimary.action)
                  },
                },
                bottomPrimary.label,
              )
            : null,
          bottomCancel ? h(Button, { variant: 'danger-ghost', onClick: () => setConfirming(true) }, props.t('cancel')) : null,
        )
      : null,
    helpOpen ? h(HelpDialog, { t: props.t, onClose: () => setHelpOpen(false) }) : null,
    artifactPath && visibleDetail ? h(ArtifactDialog, { planId: visibleDetail.planId, path: artifactPath, onClose: () => setArtifactPath(null) }) : null,
    confirming ? h(ConfirmDialog, { t: props.t, onConfirm: () => { void cancelPlan() }, onClose: () => setConfirming(false) }) : null,
    replanning ? h(ReplanDialog, { t: props.t, onConfirm: () => { void replanPlan() }, onClose: () => setReplanning(false) }) : null,
    budgetOpen && visibleDetail
      ? h(BudgetDialog, {
          t: props.t,
          current: visibleDetail.budget.maxTokens ?? 120_000,
          usedTokens:
            numOf(visibleDetail.usage.inputTokens) +
            numOf(visibleDetail.usage.outputTokens) +
            numOf(visibleDetail.usage.cacheWriteTokens) +
            Math.floor(numOf(visibleDetail.usage.cacheReadTokens) * 0.02) +
            numOf(visibleDetail.usage.estimatedTokens),
          recommended: visibleDetail.recommendedBudget,
          paused: visibleDetail.state === 'paused',
          onSave: (value: number) => { void saveBudget(value, false) },
          onSaveAndResume: (value: number) => { void saveBudget(value, true) },
          onClose: () => setBudgetOpen(false),
        })
      : null,
    newPlanRequest
      ? h(NewPlanDialog, {
          templates,
          ...(newPlanRequest.initialTask ? { initialTask: newPlanRequest.initialTask } : {}),
          onClose: () => setNewPlanRequest(null),
          onCreate: (task: string, templateId?: string) => createPlan(task, templateId),
        })
      : null,
    editOpen && detail
      ? h(EditPlanDialog, {
          t: props.t,
          detail,
          templates,
          initialTab: editTab,
          busy,
          onClose: () => setEditOpen(false),
          onSaveOps: (ops: unknown[]) => patchPlan(ops),
          onCreateFromTemplate: (task: string, templateId: string) => createPlan(task, templateId),
          onSaveTemplate: (name: string) => savePlanTemplate(name),
        })
      : null,
    promptRequest
      ? h(PromptDialog, {
          title: promptRequest.title,
          body: promptRequest.body,
          ...(promptRequest.placeholder ? { placeholder: promptRequest.placeholder } : {}),
          required: promptRequest.required !== false,
          ...(promptRequest.submitLabel ? { submitLabel: promptRequest.submitLabel } : {}),
          onCancel: () => setPromptRequest(null),
          onSubmit: (value: string) => {
            const kind = promptRequest.kind
            setPromptRequest(null)
            if (kind === 'reject') void perform('reject', undefined, undefined, value)
            else if (kind === 'iterate') void perform('iterate', undefined, undefined, value)
          },
        })
      : null,
    h(Toast, { toast }),
  )
}

/* ═══════════════════════ 22. Styles (warm cute by default; plain is one click away) ═══════════════════════ */

const STYLE_TEXT = `
/* ── Warm & cute (default): cream background, peach cards, coral accent ── */
.wp-root {
  --wp-bg: #fff6ec; --wp-surface: #fffdf9; --wp-surface-2: #fff1e3;
  --wp-text: #4a3327; --wp-text-2: #6f5546; --wp-text-3: #96796a;
  --wp-border: #f6dfc9; --wp-border-strong: #ecc8a6;
  --wp-accent: #e0704a; --wp-accent-weak: #ffe9d6;
  --wp-primary: linear-gradient(135deg, #ffb877 0%, #ff9566 55%, #ffb0a0 100%);
  --wp-on-primary: #4a2312;
  --wp-ok: #2f8a5b; --wp-ok-weak: #e4f7ec;
  --wp-warn: #b26a00; --wp-warn-weak: #fff2d6;
  --wp-bad: #c0402f; --wp-bad-weak: #ffe6e0;
  --wp-idle: #8a6bc0; --wp-idle-weak: #f3ecff;
  --wp-skip: #8b7566; --wp-skip-weak: #f6efe8;
  --wp-radius: 22px;
  --wp-shadow: 0 14px 34px rgba(214, 140, 92, .14), 0 3px 8px rgba(214, 140, 92, .08);
  --wp-shadow-soft: 0 6px 16px rgba(214, 140, 92, .12);
  --wp-primary-shadow: 0 8px 20px rgba(232, 132, 78, .30);
  --wp-highlight: inset 0 1px 0 rgba(255, 255, 255, .7);
  --wp-sheen: linear-gradient(150deg, #fffdfa 0%, #fff6ec 52%, #fff0e4 100%);
  --wp-busy: #f0a04b; --wp-on-bad: #ffffff;
  --wp-stripe-1: #f0a04b; --wp-stripe-2: #ffd8a6;
  --wp-done-1: #7fd0a4; --wp-blocked-1: #ff9c8f;
  --wp-icon-grad: linear-gradient(135deg, #ffc9a3, #ffb3c9); --wp-icon-ink: #6a2b18;
  --wp-backdrop: rgba(74, 45, 30, .32);
  color-scheme: light;
  --wp-font: ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --wp-code: ui-monospace, SFMono-Regular, Menlo, monospace;
}
/* ── Plain: calm and neutral, for users who like a clean look ── */
.wp-root[data-wp-theme="plain"] {
  --wp-bg: #f6f7f9; --wp-surface: #ffffff; --wp-surface-2: #f1f4f8;
  --wp-text: #17212b; --wp-text-2: #4f5f70; --wp-text-3: #64748b;
  --wp-border: #e2e6ec; --wp-border-strong: #cfd6df;
  --wp-accent: #2f6fed; --wp-accent-weak: #eaf1ff;
  --wp-primary: var(--dsw-alias-button-primary-fill, #0f1115);
  --wp-on-primary: var(--dsw-alias-label-primary-foreground, #ffffff);
  --wp-ok: #0f6b47; --wp-ok-weak: #e8f6ef;
  --wp-warn: #8a4b00; --wp-warn-weak: #fff4df;
  --wp-bad: #b3261e; --wp-bad-weak: #fdecea;
  --wp-idle: #6f5bd3; --wp-idle-weak: #f0edff;
  --wp-skip: #8794a4; --wp-skip-weak: #f1f3f6;
  --wp-radius: 14px;
  --wp-shadow: 0 1px 2px rgba(0,0,0,.04);
  --wp-shadow-soft: 0 1px 2px rgba(0,0,0,.04);
  --wp-primary-shadow: 0 1px 2px rgba(0,0,0,.08);
  --wp-highlight: none;
  --wp-sheen: none;
  --wp-busy: #b26a00; --wp-on-bad: #ffffff;
  --wp-stripe-1: #b26a00; --wp-stripe-2: #ffd8a6;
  --wp-done-1: #4fbf86; --wp-blocked-1: #e05a4a;
  --wp-backdrop: rgba(0,0,0,.35);
  color-scheme: light;
  --wp-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
}
/* ── Dark: warm & cute ── */
body[data-ds-dark-theme] .wp-root {
  --wp-bg: #1d1410; --wp-surface: #2a1e18; --wp-surface-2: #35251d;
  --wp-text: #fdf0e6; --wp-text-2: #d9bda9; --wp-text-3: #b59a87;
  --wp-border: #4a352a; --wp-border-strong: #6b4b3a;
  --wp-accent: #ffa77a; --wp-accent-weak: #3a2820;
  --wp-primary: linear-gradient(135deg, #ffb877 0%, #ff9566 55%, #ffb0a0 100%);
  --wp-on-primary: #3a1c0d;
  --wp-ok: #6fe3b0; --wp-ok-weak: #17382c;
  --wp-warn: #ffcb7d; --wp-warn-weak: #382b1b;
  --wp-bad: #ff9a91; --wp-bad-weak: #3b1e1a;
  --wp-idle: #cbb6ff; --wp-idle-weak: #2b2342;
  --wp-skip: #b6a1b4; --wp-skip-weak: #2a2029;
  --wp-shadow: 0 18px 40px rgba(0,0,0,.40);
  --wp-shadow-soft: 0 8px 22px rgba(0,0,0,.30);
  --wp-primary-shadow: 0 6px 20px rgba(255, 150, 110, .24);
  --wp-highlight: inset 0 1px 0 rgba(255,255,255,.05);
  --wp-sheen: linear-gradient(150deg, #2a1e18 0%, #2f2119 52%, #241a15 100%);
  --wp-busy: #ffb454; --wp-on-bad: #3b1a16;
  --wp-stripe-1: #b5721f; --wp-stripe-2: #ffcf9a;
  --wp-done-1: #4fbf86; --wp-blocked-1: #e05a4a;
  --wp-icon-grad: linear-gradient(135deg, #ffb98a, #ff9fc0); --wp-icon-ink: #3a1408;
  --wp-backdrop: rgba(5, 2, 1, .62);
  color-scheme: dark;
}
body[data-ds-dark-theme] .wp-root[data-wp-theme="plain"] {
  --wp-bg: #0f141b; --wp-surface: #171e27; --wp-surface-2: #1d2732;
  --wp-text: #eef3f8; --wp-text-2: #a8b5c3; --wp-text-3: #a8b5c3;
  --wp-border: #2a3745; --wp-border-strong: #3a4a5b;
  --wp-accent: #7aa2ff; --wp-accent-weak: #1d2b45;
  --wp-primary: var(--dsw-alias-button-primary-fill, #f9fafb);
  --wp-on-primary: var(--dsw-alias-label-primary-foreground, #0f1115);
  --wp-ok: #46d39a; --wp-ok-weak: #13291f;
  --wp-warn: #ffb454; --wp-warn-weak: #2b2113;
  --wp-bad: #ff7a6e; --wp-bad-weak: #2d1a19;
  --wp-idle: #b3a6ff; --wp-idle-weak: #25213a;
  --wp-skip: #8492a2; --wp-skip-weak: #202a35;
  --wp-busy: #ffb454; --wp-on-bad: #2b1410;
  --wp-stripe-1: #b5721f; --wp-stripe-2: #ffcf9a;
  --wp-done-1: #46b27c; --wp-blocked-1: #d9534a;
  color-scheme: dark;
  --wp-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
}
.wp-root, .wp-root * { box-sizing: border-box; }
.wp-root { height: 100%; max-height: 100%; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; max-width: 1180px; margin: 0 auto; padding: 20px 22px 40px; color: var(--wp-text); background: var(--wp-bg); font-family: var(--wp-font); font-size: max(15px, var(--dsh-content-font-size, 14px)); line-height: 1.6; -webkit-font-smoothing: antialiased; }
.wp-root[data-wp-theme="cute"] { background-image: radial-gradient(1100px 520px at 92% -10%, rgba(255, 170, 120, .16), transparent 62%), radial-gradient(900px 460px at -8% 4%, rgba(255, 210, 180, .20), transparent 60%); background-repeat: no-repeat; }
.wp-root button { font: inherit; }
.wp-root h1, .wp-root h2, .wp-root h3, .wp-root p { margin: 0; }
.wp-root :focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--wp-accent)); outline-offset: 2px; border-radius: 8px; }
.wp-topbar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 16px; justify-content: space-between; padding: 12px 0 14px; background: var(--wp-bg); border-bottom: 1px dashed var(--wp-border-strong); }
.wp-topbar-back { display: none; }
.wp-brand { display: flex; align-items: center; gap: 11px; min-width: 0; }
.wp-brand-mark { width: 40px; height: 40px; border-radius: 14px; display: inline-flex; align-items: center; justify-content: center; background: var(--wp-primary); color: var(--wp-on-primary); flex: none; box-shadow: var(--wp-primary-shadow), var(--wp-highlight); }
.wp-brand-title { font-size: 19px; font-weight: 800; letter-spacing: .01em; }
.wp-brand-sub { font-size: 13px; color: var(--wp-text-3); margin-top: 1px; }
.wp-topbar-actions { display: flex; align-items: center; gap: 10px; flex: none; }
.wp-auto { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--wp-text-3); }
.wp-auto-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--wp-ok); box-shadow: 0 0 0 3px var(--wp-ok-weak); animation: wp-pulse 2.8s ease-in-out infinite; }
.wp-btn { min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 8px 14px; border-radius: 999px; border: 1px solid transparent; background: transparent; color: var(--wp-text); font-size: 14px; font-weight: 650; cursor: pointer; transition: background .18s ease, border-color .18s ease, color .18s ease, transform .18s ease, box-shadow .18s ease; white-space: nowrap; }
.wp-btn:hover { background: var(--wp-surface-2); }
.wp-btn:active { transform: translateY(1px); }
.wp-btn:disabled { opacity: .5; cursor: not-allowed; transform: none; }
.wp-btn svg { flex: none; }
.wp-btn-outline { border-color: var(--wp-border-strong); background: var(--wp-surface); box-shadow: 0 2px 0 var(--wp-border); }
.wp-btn-outline:hover { border-color: var(--wp-accent); background: var(--wp-accent-weak); transform: translateY(-1px); }
.wp-btn-primary { background: var(--wp-primary); color: var(--wp-on-primary); box-shadow: var(--wp-primary-shadow), var(--wp-highlight); }
.wp-btn-primary:hover { opacity: 1; filter: brightness(1.04) saturate(1.02); transform: translateY(-1px); background: var(--wp-primary); }
.wp-btn-danger { background: var(--wp-bad); color: var(--wp-on-bad); }
.wp-btn-danger-ghost { color: var(--wp-bad); border-color: var(--wp-bad); }
.wp-btn-danger-ghost:hover { background: var(--wp-bad-weak); }
.wp-btn-ghost { color: var(--wp-text-2); }
/* Hero big button */
.wp-primary-zone { margin-top: 18px; display: flex; flex-direction: column; gap: 6px; align-items: stretch; }
.wp-primary-big { width: 100%; min-height: 58px; font-size: 18px; font-weight: 800; letter-spacing: .02em; }
.wp-primary-big-label { display: inline-block; }
.wp-primary-note { font-size: 14px; color: var(--wp-text-2); background: var(--wp-surface-2); border-radius: 14px; padding: 12px 14px; }
.wp-action-help { font-size: 12px; color: var(--wp-text-3); }
/* More */
.wp-more { margin-top: 14px; border: 1px dashed var(--wp-border-strong); border-radius: 16px; background: var(--wp-surface); overflow: hidden; }
.wp-more-summary { display: flex; align-items: center; gap: 7px; padding: 11px 14px; cursor: pointer; list-style: none; font-size: 13px; font-weight: 650; color: var(--wp-text-2); }
.wp-more-summary::-webkit-details-marker { display: none; }
.wp-more-hint { margin-left: auto; font-size: 12px; font-weight: 400; color: var(--wp-text-3); }
.wp-more-body { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 14px 14px; border-top: 1px dashed var(--wp-border); padding-top: 12px; }
.wp-more-btn { flex: 1 1 150px; }
.wp-more-danger { flex: 1 1 100%; }
/* Appearance toggle */
.wp-appearance { position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center; height: 44px; padding: 0; border: 1px solid var(--wp-border-strong); border-radius: 999px; background: var(--wp-surface); color: var(--wp-text); cursor: pointer; box-shadow: 0 2px 0 var(--wp-border); transition: border-color .18s ease, background .18s ease, box-shadow .18s ease, transform .18s ease; }
.wp-appearance:hover { border-color: var(--wp-accent); transform: translateY(-1px); }
.wp-appearance-track { position: relative; display: inline-flex; align-items: center; width: 118px; height: 34px; padding: 3px; border-radius: 999px; background: var(--wp-surface-2); box-shadow: inset 0 1px 3px rgba(140, 90, 60, .14); }
.wp-appearance-label { position: relative; z-index: 2; flex: 1 1 0; display: inline-flex; align-items: center; justify-content: center; gap: 4px; text-align: center; font-size: 12px; font-weight: 700; line-height: 1; color: var(--wp-text-3); letter-spacing: .02em; transition: color .18s ease; }
.wp-appearance.is-plain .wp-appearance-label.is-plain, .wp-appearance.is-cute .wp-appearance-label.is-cute { color: var(--wp-on-primary); }
.wp-appearance-thumb { position: absolute; z-index: 1; top: 3px; left: 3px; width: calc(50% - 3px); height: calc(100% - 6px); border-radius: 999px; background: var(--wp-primary); box-shadow: var(--wp-primary-shadow), var(--wp-highlight); transition: transform .24s cubic-bezier(.2,.85,.25,1); }
.wp-appearance.is-plain .wp-appearance-thumb { transform: translateX(100%); }
.wp-appearance.is-cute .wp-appearance-thumb { transform: translateX(0); }
.wp-help-icon { display: none; }
.wp-layout { display: grid; grid-template-columns: 294px minmax(0, 1fr); gap: 24px; align-items: start; padding-top: 18px; }
.wp-layout.is-single { display: block; }
.wp-layout.is-single .wp-list-pane { position: static; max-height: none; }
.wp-list-pane { position: sticky; top: 74px; max-height: calc(100vh - 96px); overflow: auto; padding-right: 2px; }
.wp-home-hint { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 0 0 12px; padding: 10px 14px; border: 1px dashed var(--wp-border-strong); border-radius: 16px; background: var(--wp-surface); }
.wp-home-hint-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 12px; color: var(--wp-text-2); line-height: 1.45; }
.wp-home-hint-text strong { color: var(--wp-text); font-size: 13px; }
.wp-home-btn { flex: none; }
.wp-list-head { display: flex; align-items: baseline; justify-content: space-between; padding: 0 4px 8px; }
.wp-list-title { font-size: 14px; font-weight: 750; color: var(--wp-text-2); letter-spacing: .04em; }
.wp-list-count { font-size: 12px; color: var(--wp-text-3); }
.wp-list-group { font-size: 12px; color: var(--wp-text-3); padding: 14px 4px 7px; letter-spacing: .03em; }
.wp-plan-row { display: block; width: 100%; text-align: left; padding: 12px 13px; border: 1px solid transparent; border-radius: 18px; background: transparent; color: var(--wp-text); cursor: pointer; margin-bottom: 5px; transition: background .16s ease, border-color .16s ease, transform .16s ease; }
.wp-plan-row:hover { background: var(--wp-surface); transform: translateX(2px); }
.wp-plan-row.is-active { background: var(--wp-surface); border-color: var(--wp-accent); box-shadow: var(--wp-shadow-soft), inset 0 0 0 1px var(--wp-accent); }
.wp-plan-row-top { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--wp-text-3); }
.wp-plan-row-state { font-weight: 650; color: var(--wp-text-2); }
.wp-plan-row-time { margin-left: auto; font-size: 12px; white-space: nowrap; }
.wp-plan-row-title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 14px; font-weight: 650; line-height: 1.45; margin: 5px 0 7px; overflow-wrap: anywhere; }
.wp-plan-row-meta { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--wp-text-3); }
.wp-mini-bar { flex: 1; height: 6px; border-radius: 99px; background: var(--wp-border); overflow: hidden; }
.wp-mini-bar-fill { display: block; height: 100%; background: var(--wp-primary); border-radius: 99px; }
.wp-current { background: var(--wp-accent-weak); color: var(--wp-text); }
.wp-tag { display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px; background: var(--wp-surface-2); color: var(--wp-text-3); font-size: 12px; font-weight: 650; }
.wp-list-ended { margin-top: 6px; }
.wp-list-ended > summary { padding: 8px 4px; font-size: 12px; color: var(--wp-text-3); cursor: pointer; list-style: none; }
.wp-list-ended > summary::-webkit-details-marker { display: none; }
.wp-stale-summary { display: flex !important; align-items: center; justify-content: space-between; gap: 8px; }
.wp-stale-clean-btn { appearance: none; border: 1px solid var(--wp-border-strong); background: var(--wp-surface); color: var(--wp-text-2); border-radius: 999px; padding: 3px 10px; font-size: 11px; font-weight: 700; cursor: pointer; }
.wp-stale-clean-btn:hover { background: var(--wp-accent-weak); color: var(--wp-text); border-color: var(--wp-accent); }
.wp-list-empty { padding: 14px 4px; color: var(--wp-text-3); font-size: 13px; }
.wp-detail-pane { min-width: 0; }
/* Hero card */
.wp-hero { position: relative; overflow: hidden; border: 1.5px solid var(--wp-border); border-left: 6px solid var(--wp-accent); border-radius: 26px; padding: 22px 24px 18px; background-color: var(--wp-surface); background-image: var(--wp-sheen); box-shadow: var(--wp-shadow); }
.wp-hero.tone-ok { border-left-color: var(--wp-ok); }
.wp-hero.tone-busy, .wp-hero.tone-warn { border-left-color: var(--wp-busy); }
.wp-hero.tone-bad { border-left-color: var(--wp-bad); }
.wp-hero.tone-skip { border-left-color: var(--wp-skip); }
.wp-hero.tone-idle { border-left-color: var(--wp-idle); }
.wp-hero.tone-accent { border-left-color: var(--wp-accent); }
.wp-hero::before { content: ""; position: absolute; right: 18px; top: 16px; width: 58px; height: 50px; pointer-events: none; opacity: .7; background-image: radial-gradient(circle at 12% 32%, var(--wp-accent) 0 2.1px, transparent 2.8px), radial-gradient(circle at 54% 8%, var(--wp-idle) 0 1.7px, transparent 2.4px), radial-gradient(circle at 86% 54%, var(--wp-ok) 0 2.4px, transparent 3.1px), radial-gradient(circle at 36% 76%, var(--wp-warn) 0 1.5px, transparent 2.2px); animation: wp-twinkle 3.6s ease-in-out infinite; }
.wp-hero-eyebrow { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: var(--wp-text-3); letter-spacing: .04em; }
.wp-hero-lead { display: flex; align-items: flex-start; gap: 12px; }
.wp-hero-lead-main { min-width: 0; flex: 1; }
.wp-state-orb { width: 46px; height: 46px; border-radius: 17px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--wp-surface-2); color: var(--wp-text-2); margin-top: 2px; box-shadow: var(--wp-highlight); }
.wp-state-orb.tone-ok { background: var(--wp-ok-weak); color: var(--wp-ok); }
.wp-state-orb.tone-busy, .wp-state-orb.tone-warn { background: var(--wp-warn-weak); color: var(--wp-warn); }
.wp-state-orb.tone-bad { background: var(--wp-bad-weak); color: var(--wp-bad); }
.wp-state-orb.tone-idle, .wp-state-orb.tone-skip { background: var(--wp-idle-weak); color: var(--wp-idle); }
.wp-state-orb.tone-accent { background: var(--wp-accent-weak); color: var(--wp-accent); }
.wp-hero-title-wrap { margin: 8px 0 7px; }
.wp-hero-title { font-size: 23px; font-weight: 800; line-height: 1.38; overflow-wrap: anywhere; text-wrap: balance; }
.wp-hero-title.is-clamped { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.wp-link-btn { appearance: none; border: 0; background: none; padding: 2px 0; color: var(--wp-accent); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.wp-hero-hint { font-size: 14px; color: var(--wp-text-2); line-height: 1.6; }
.wp-hero-meta { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 9px; font-size: 12px; color: var(--wp-text-3); }
.wp-hero-eyebrow .wp-pill { font-size: 13px; padding: 4px 10px; }
.wp-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--wp-border); background: var(--wp-surface); color: var(--wp-text-2); font-size: 12px; font-weight: 700; box-shadow: var(--wp-highlight); }
.wp-pill-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.wp-pill.tone-ok { background: var(--wp-ok-weak); color: var(--wp-text); }
.wp-pill.tone-ok .wp-pill-dot { background: var(--wp-ok); }
.wp-pill.tone-busy, .wp-pill.tone-warn { background: var(--wp-warn-weak); color: var(--wp-text); }
.wp-pill.tone-busy .wp-pill-dot, .wp-pill.tone-warn .wp-pill-dot { background: var(--wp-warn); }
.wp-pill.tone-bad { background: var(--wp-bad-weak); color: var(--wp-text); }
.wp-pill.tone-bad .wp-pill-dot { background: var(--wp-bad); }
.wp-pill.tone-idle { background: var(--wp-idle-weak); color: var(--wp-text); }
.wp-pill.tone-idle .wp-pill-dot { background: var(--wp-idle); }
.wp-pill.tone-skip { background: var(--wp-skip-weak); color: var(--wp-text); }
.wp-pill.tone-skip .wp-pill-dot { background: var(--wp-skip); }
.wp-pill.tone-accent { background: var(--wp-accent-weak); color: var(--wp-text); }
.wp-pill.tone-accent .wp-pill-dot { background: var(--wp-accent); }
.wp-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; background: var(--wp-border-strong); flex: none; }
.wp-dot.tone-ok { background: var(--wp-ok); } .wp-dot.tone-busy, .wp-dot.tone-warn { background: var(--wp-warn); } .wp-dot.tone-bad { background: var(--wp-bad); } .wp-dot.tone-idle { background: var(--wp-idle); } .wp-dot.tone-skip { background: var(--wp-skip); } .wp-dot.tone-accent { background: var(--wp-accent); }
.wp-confirmed { margin: 12px 0 0; padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--wp-ok) 26%, transparent); border-radius: 14px; background: var(--wp-ok-weak); }
.wp-confirmed-title { display: flex; align-items: center; gap: 6px; color: var(--wp-ok); font-size: 12px; font-weight: 750; margin-bottom: 4px; }
.wp-confirmed-item { color: var(--wp-text-2); font-size: 12px; line-height: 1.55; padding-left: 21px; text-indent: -12px; }
.wp-progress-head { display: flex; align-items: baseline; gap: 8px; margin-top: 18px; }
.wp-progress-label { font-size: 13px; color: var(--wp-text-3); }
.wp-progress-value { font-size: 15px; font-weight: 800; }
.wp-progress-percent { margin-left: auto; font-size: 20px; font-weight: 800; color: var(--wp-accent); font-variant-numeric: tabular-nums; }
.wp-progress { display: flex; height: 12px; padding: 2px; gap: 3px; border: 1px solid var(--wp-border); border-radius: 999px; overflow: hidden; background: var(--wp-surface-2); margin-top: 7px; box-shadow: inset 0 1px 2px rgba(140, 90, 60, .10); }
.wp-progress-part { display: block; height: 100%; min-width: 3px; border-radius: 999px; box-shadow: inset 0 1px 0 rgba(255,255,255,.35); }
.wp-progress-part.is-done { background: linear-gradient(90deg, var(--wp-done-1), var(--wp-ok)); }
.wp-progress-part.is-doing { background-image: repeating-linear-gradient(135deg, var(--wp-stripe-1) 0 7px, var(--wp-stripe-2) 7px 14px); background-size: 20px 20px; animation: wp-stripes 1.1s linear infinite; }
.wp-progress-part.is-blocked { background: linear-gradient(90deg, var(--wp-blocked-1), var(--wp-bad)); }
.wp-progress-part.is-skipped { background: var(--wp-skip); }
.wp-progress-part.is-pending { background: var(--wp-border-strong); }
.wp-stats { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.wp-stat { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--wp-border); background: var(--wp-surface); color: var(--wp-text-2); font-size: 12px; box-shadow: var(--wp-highlight); }
.wp-stat-icon { display: inline-flex; color: var(--wp-text-3); }
.wp-stat-value { font-weight: 800; color: var(--wp-text); }
.wp-stat.tone-ok .wp-stat-icon { color: var(--wp-ok); } .wp-stat.tone-bad .wp-stat-icon { color: var(--wp-bad); } .wp-stat.tone-busy .wp-stat-icon { color: var(--wp-warn); }
.wp-hero-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 18px; }
.wp-hero-cell { background: var(--wp-surface); border: 1px solid var(--wp-border); border-radius: 16px; padding: 11px 13px; min-width: 0; box-shadow: var(--wp-highlight); }
.wp-cell-title { font-size: 12px; font-weight: 750; color: var(--wp-accent); margin-bottom: 4px; }
.wp-cell-text { font-size: 14px; color: var(--wp-text); line-height: 1.55; overflow-wrap: anywhere; }
.wp-callout { border-radius: 18px; padding: 12px 14px; margin-top: 14px; border: 1.5px solid var(--wp-border); background: var(--wp-surface); }
.wp-callout.tone-warn { background: var(--wp-warn-weak); border-color: var(--wp-warn); }
.wp-callout.tone-bad { background: var(--wp-bad-weak); border-color: var(--wp-bad); }
.wp-callout.tone-idle { background: var(--wp-skip-weak); border-color: var(--wp-border); }
.wp-callout-title { display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 800; color: var(--wp-text); }
.wp-callout-text { font-size: 14px; margin-top: 5px; line-height: 1.55; }
.wp-callout-hint { font-size: 12px; color: var(--wp-text-3); margin-top: 6px; }
.wp-callout-actions { margin-top: 8px; }
.wp-questions { margin: 7px 0 0; padding-left: 18px; font-size: 14px; line-height: 1.6; }
.wp-section { margin-top: 22px; }
.wp-section-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px; }
.wp-section-title { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 800; }
.wp-section-title::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--wp-accent); box-shadow: 0 0 0 3px var(--wp-accent-weak); }
.wp-section-sub { font-size: 12px; color: var(--wp-text-3); }
.wp-stage { border: 1px solid var(--wp-border); border-radius: 18px; background: var(--wp-surface); margin-bottom: 9px; overflow: hidden; box-shadow: var(--wp-highlight); }
.wp-stage-summary { display: flex; align-items: center; gap: 10px; padding: 13px 15px; cursor: pointer; list-style: none; }
.wp-stage-summary::-webkit-details-marker { display: none; }
.wp-stage-index { width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--wp-primary); color: var(--wp-on-primary); font-size: 12px; font-weight: 800; flex: none; box-shadow: var(--wp-highlight); }
.wp-stage-main { min-width: 0; flex: 1; }
.wp-stage-title { display: block; font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
.wp-stage-meta { display: block; font-size: 12px; color: var(--wp-text-3); margin-top: 1px; }
.wp-stage-chevron { color: var(--wp-text-3); transition: transform .2s ease; }
.wp-stage[open] .wp-stage-chevron { transform: rotate(90deg); }
.wp-stage-body { padding: 0 14px 14px; border-top: 1px dashed var(--wp-border); padding-top: 12px; }
.wp-stage-goal { font-size: 13px; color: var(--wp-text-2); margin-bottom: 8px; line-height: 1.55; }
.wp-lanes { display: flex; flex-direction: column; gap: 7px; }
.wp-step { border: 1px solid var(--wp-border); border-left: 4px solid var(--wp-border-strong); border-radius: 15px; padding: 10px 12px; background: var(--wp-surface); box-shadow: 0 1px 0 var(--wp-border); }
.wp-step.tone-ok { border-left-color: var(--wp-ok); } .wp-step.tone-busy, .wp-step.tone-warn { border-left-color: var(--wp-busy); } .wp-step.tone-bad { border-left-color: var(--wp-bad); } .wp-step.tone-idle { border-left-color: var(--wp-idle); } .wp-step.tone-skip { border-left-color: var(--wp-skip); } .wp-step.tone-accent { border-left-color: var(--wp-accent); }
.wp-step-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wp-step-state { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; color: var(--wp-text-2); }
.wp-step-state-icon { display: inline-flex; color: var(--wp-text-3); }
.wp-step-state-icon.tone-ok { color: var(--wp-ok); } .wp-step-state-icon.tone-bad { color: var(--wp-bad); } .wp-step-state-icon.tone-busy, .wp-step-state-icon.tone-warn { color: var(--wp-warn); } .wp-step-state-icon.tone-idle { color: var(--wp-idle); }
.wp-step-attempts { margin-left: auto; color: var(--wp-warn); font-size: 11px; font-weight: 700; white-space: nowrap; }
.wp-step-title { font-size: 13px; font-weight: 700; overflow-wrap: anywhere; }
.wp-step-summary { font-size: 13px; color: var(--wp-text-2); margin-top: 5px; line-height: 1.55; overflow-wrap: anywhere; }
.wp-step-meta { font-size: 12px; color: var(--wp-text-3); margin-top: 4px; }
.wp-step-fail { font-size: 12px; color: var(--wp-bad); margin-top: 6px; line-height: 1.5; }
.wp-evidence { margin-top: 7px; font-size: 12px; }
.wp-evidence-empty { display: flex; align-items: center; gap: 5px; margin-top: 7px; font-size: 12px; color: var(--wp-text-3); }
.wp-evidence > summary { display: flex; align-items: center; gap: 5px; color: var(--wp-text-3); cursor: pointer; list-style: none; min-height: 28px; }
.wp-evidence > summary::-webkit-details-marker { display: none; }
.wp-evidence > summary svg, .wp-result-evidence > summary svg { transition: transform .18s ease; }
.wp-evidence[open] > summary svg, .wp-result-evidence[open] > summary svg { transform: rotate(90deg); }
.wp-results { border: 1px solid var(--wp-border); border-radius: 22px; background-color: var(--wp-surface); background-image: var(--wp-sheen); padding: 14px; box-shadow: var(--wp-shadow); scroll-margin-top: 92px; }
.wp-result-list { display: flex; flex-direction: column; gap: 8px; }
.wp-result-item { background: var(--wp-surface-2); border-radius: 14px; padding: 9px 11px; }
.wp-result-title { font-size: 13px; font-weight: 700; }
.wp-result-summary { font-size: 13px; color: var(--wp-text-2); margin-top: 2px; }
.wp-result-missing { font-size: 12px; color: var(--wp-bad); margin-top: 4px; line-height: 1.5; }
.wp-result-files { margin-top: 10px; }
#wp-results, #wp-steps { scroll-margin-top: 92px; }
.wp-result-files-title { font-size: 12px; color: var(--wp-text-3); margin-bottom: 4px; }
.wp-result-file { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-top: 1px dashed var(--wp-border); }
.wp-result-file-main { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
.wp-result-file-actions { display: flex; align-items: center; gap: 4px; flex: none; }
.wp-result-path { flex: 1; min-width: 0; font-family: var(--wp-code); font-size: 12px; color: var(--wp-text-2); overflow-wrap: anywhere; }
.wp-result-bytes { font-size: 11px; color: var(--wp-text-3); white-space: nowrap; }
.wp-result-file .wp-btn { min-height: 32px; padding: 4px 10px; font-size: 12px; }
.wp-result-screen { min-width: 0; }
.wp-result-end { display: flex; align-items: center; gap: 10px; justify-content: space-between; flex-wrap: wrap; margin-top: 14px; padding-top: 12px; border-top: 1px dashed var(--wp-border); color: var(--wp-text-3); font-size: 12px; }
.wp-results-guide { font-size: 13px; color: var(--wp-text-2); line-height: 1.55; margin: 9px 0 2px; }
.wp-result-evidence { margin-top: 7px; font-size: 12px; }
.wp-result-evidence > summary { cursor: pointer; color: var(--wp-text-3); min-height: 30px; display: flex; align-items: center; gap: 4px; }
.wp-result-facts { display: grid; grid-template-columns: minmax(80px, 0.35fr) minmax(0, 1fr); gap: 4px 10px; margin-top: 7px; padding: 8px 10px; border-radius: 12px; background: var(--wp-surface); border: 1px solid var(--wp-border); }
.wp-result-fact { display: contents; }
.wp-result-fact-key { color: var(--wp-text-3); font-family: var(--wp-code); font-size: 11px; overflow-wrap: anywhere; }
.wp-result-fact-value { color: var(--wp-text-2); overflow-wrap: anywhere; }
.wp-result-commands { margin-top: 8px; }
.wp-artifact-path { font-family: var(--wp-code); font-size: 12px; color: var(--wp-text-2); margin-top: 5px; overflow-wrap: anywhere; }
.wp-artifact-loading { padding: 18px 0; color: var(--wp-text-3); font-size: 13px; }
.wp-artifact-pre { margin-top: 10px; max-height: 55vh; overflow: auto; padding: 12px; border-radius: 12px; background: var(--wp-surface-2); border: 1px solid var(--wp-border); color: var(--wp-text); font-family: var(--wp-code); font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.wp-artifact-note { font-size: 12px; color: var(--wp-warn); margin-top: 6px; }
.wp-modal-wide { width: min(760px, 100%); }
.wp-checks { margin-top: 6px; display: flex; flex-direction: column; gap: 5px; }
.wp-check { display: flex; gap: 7px; padding: 6px 8px; border-radius: 10px; background: var(--wp-surface); border: 1px solid var(--wp-border); }
.wp-check-icon { color: var(--wp-text-3); margin-top: 2px; flex: none; }
.wp-check.is-pass .wp-check-icon { color: var(--wp-ok); }
.wp-check.is-fail { border-color: var(--wp-bad); background: var(--wp-bad-weak); }
.wp-check.is-fail .wp-check-icon { color: var(--wp-bad); }
.wp-check-body { min-width: 0; }
.wp-check-title { font-size: 12px; font-weight: 650; color: var(--wp-text); }
.wp-check-evidence { font-size: 12px; color: var(--wp-text-2); margin-top: 2px; overflow-wrap: anywhere; }
.wp-artifacts { font-size: 12px; color: var(--wp-text-3); margin-top: 5px; }
.wp-gaps { font-size: 12px; color: var(--wp-bad); margin-top: 5px; }
.wp-step-tech { margin-top: 6px; font-size: 11px; color: var(--wp-text-3); }
.wp-step-tech summary { cursor: pointer; color: var(--wp-text-3); }
.wp-activity { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
.wp-activity li { display: flex; flex-wrap: wrap; gap: 4px 8px; font-size: 13px; line-height: 1.5; }
.wp-activity-time { color: var(--wp-text-3); font-variant-numeric: tabular-nums; }
.wp-activity-text { font-weight: 650; }
.wp-activity-reason { flex-basis: 100%; color: var(--wp-text-2); font-size: 12px; }
.wp-tech-line { font-family: var(--wp-code); font-size: 11px; color: var(--wp-text-3); overflow-wrap: anywhere; }
.wp-merge { margin-top: 9px; }
.wp-merge-label { font-size: 12px; font-weight: 750; color: var(--wp-text-3); margin-bottom: 5px; }
.wp-fold { border: 1px solid var(--wp-border); border-radius: 16px; background: var(--wp-surface); overflow: hidden; box-shadow: var(--wp-highlight); }
.wp-fold > summary { padding: 11px 14px; cursor: pointer; font-size: 13px; font-weight: 650; display: flex; align-items: center; gap: 8px; list-style: none; }
.wp-fold > summary::-webkit-details-marker { display: none; }
.wp-fold-hint { margin-left: auto; font-size: 12px; color: var(--wp-text-3); font-weight: 400; }
.wp-fold-body { padding: 0 14px 14px; border-top: 1px dashed var(--wp-border); padding-top: 12px; font-size: 13px; }
.wp-usage-bar { height: 8px; border-radius: 99px; background: var(--wp-border); overflow: hidden; margin-bottom: 8px; }
.wp-usage-bar > span { display: block; height: 100%; background: var(--wp-primary); }
.wp-kv-list { display: flex; flex-wrap: wrap; gap: 6px 14px; color: var(--wp-text-2); font-size: 12px; margin-bottom: 9px; }
.wp-tech-body { max-width: 100%; }
.wp-tech-nodes { display: flex; flex-direction: column; gap: 3px; margin: 7px 0; }
.wp-tech-sub { font-size: 12px; font-weight: 750; color: var(--wp-text-2); margin-top: 9px; }
.wp-tech-list { margin: 4px 0 0; padding-left: 18px; font-size: 12px; color: var(--wp-text-2); line-height: 1.55; }
.wp-footer { margin-top: 16px; text-align: center; font-size: 11px; color: var(--wp-text-3); }
.wp-empty { text-align: center; padding: 54px 24px; border: 1.5px dashed var(--wp-border-strong); border-radius: 28px; background-color: var(--wp-surface); background-image: var(--wp-sheen); box-shadow: var(--wp-shadow-soft); }
.wp-empty-icon { position: relative; width: 78px; height: 74px; border-radius: 30px 30px 27px 27px; display: inline-flex; align-items: center; justify-content: center; background-color: var(--wp-accent-weak); background-image: var(--wp-primary); color: var(--wp-on-primary); margin-bottom: 13px; box-shadow: var(--wp-primary-shadow), var(--wp-highlight); animation: wp-float 4.8s ease-in-out infinite; }
.wp-empty-icon::after { content: ""; position: absolute; right: -6px; bottom: -6px; width: 22px; height: 20px; border-radius: 50%; background: var(--wp-surface); box-shadow: 0 2px 6px rgba(214, 140, 92, .28); }
.wp-empty-title { font-size: 21px; font-weight: 800; }
.wp-empty-body { font-size: 14px; color: var(--wp-text-2); margin-top: 7px; line-height: 1.6; }
.wp-empty-hint { display: inline-flex; align-items: center; gap: 6px; margin-top: 12px; padding: 7px 12px; border-radius: 999px; border: 1px solid var(--wp-border); background: var(--wp-surface); color: var(--wp-text-2); font-size: 12px; }
.wp-empty-steps { list-style: none; padding: 0; margin: 18px auto 0; max-width: 430px; display: grid; gap: 7px; text-align: left; color: var(--wp-text-2); font-size: 13px; }
.wp-empty-steps li { padding: 8px 11px; border-radius: 14px; border: 1px dashed var(--wp-border); background: var(--wp-surface); }
.wp-empty-slim { padding: 40px 10px; text-align: center; color: var(--wp-text-3); }
.wp-skeleton-wrap { padding: 10px 0; }
.wp-skeleton-label { font-size: 13px; color: var(--wp-text-3); padding: 2px 2px 10px; }
.wp-skeleton { background: linear-gradient(90deg, var(--wp-surface-2) 25%, var(--wp-border) 37%, var(--wp-surface-2) 63%); background-size: 400% 100%; animation: wp-shimmer 1.4s ease infinite; border-radius: 18px; }
.wp-skeleton-hero { height: 236px; margin-bottom: 14px; }
.wp-skeleton-line { height: 14px; margin-bottom: 8px; }
.wp-skeleton-line.short { width: 55%; }
.wp-skeleton-card { height: 74px; margin-top: 10px; }
.wp-error { display: flex; gap: 10px; align-items: flex-start; padding: 13px 14px; border: 1px solid var(--wp-border); border-radius: 16px; background: var(--wp-surface); margin-bottom: 12px; }
.wp-error-icon { color: var(--wp-warn); margin-top: 2px; }
.wp-error-body { flex: 1; min-width: 0; }
.wp-error-title { font-size: 14px; font-weight: 700; }
.wp-error-text { font-size: 12px; color: var(--wp-text-2); margin-top: 3px; }
.wp-error-meta { font-size: 11px; color: var(--wp-text-3); margin-top: 3px; }
.wp-stale { padding: 9px 12px; border-radius: 14px; background: var(--wp-warn-weak); color: var(--wp-text); border: 1px solid var(--wp-warn); font-size: 13px; margin: 10px 0; }
.wp-tech { font-size: 12px; }
.wp-tech > summary { cursor: pointer; color: var(--wp-text-3); margin-top: 5px; }
.wp-modal-backdrop { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; background: var(--wp-backdrop); padding: 18px; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
.wp-modal { width: min(430px, 100%); background: var(--wp-surface); border: 1.5px solid var(--wp-border); border-radius: 26px; padding: 20px; box-shadow: var(--wp-shadow); }
.wp-modal-title { font-size: 19px; font-weight: 800; }
.wp-modal-body { font-size: 13px; color: var(--wp-text-2); margin-top: 7px; line-height: 1.6; }
.wp-help-list { margin: 12px 0 0; padding-left: 20px; font-size: 13px; line-height: 1.7; color: var(--wp-text-2); }
.wp-help-list li { margin-bottom: 5px; }
.wp-help-list strong { color: var(--wp-text); }
.wp-modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.wp-budget-presets { display: flex; gap: 7px; flex-wrap: wrap; margin-top: 12px; }
.wp-budget-field { display: flex; align-items: center; gap: 7px; margin-top: 12px; font-size: 12px; color: var(--wp-text-2); }
.wp-budget-field input { flex: 1; min-height: 42px; padding: 8px 10px; border: 1px solid var(--wp-border-strong); border-radius: 12px; background: var(--wp-surface-2); color: var(--wp-text); font-size: 16px; }
.wp-budget-unit { font-size: 11px; color: var(--wp-text-3); }
.wp-field-error { color: var(--wp-bad); font-size: 12px; margin-top: 5px; }
.wp-toast { position: fixed; left: 50%; top: 76px; transform: translateX(-50%); z-index: 70; padding: 10px 16px; border-radius: 999px; font-size: 13px; font-weight: 700; box-shadow: var(--wp-shadow-soft); background: var(--wp-text); color: var(--wp-bg); max-width: calc(100vw - 32px); text-align: center; }
.wp-toast.is-err { background: var(--wp-bad); color: var(--wp-on-bad); }
.wp-toast.is-info { background: var(--wp-text-2); color: var(--wp-bg); }
.wp-sidebar-icon { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 7px; background: var(--wp-icon-grad); color: var(--wp-icon-ink); box-shadow: 0 2px 8px rgba(232, 140, 90, .28); transition: background .24s ease, color .24s ease, box-shadow .24s ease; }
.wp-sidebar-icon.is-plain { background: var(--dsw-alias-state-business-tertiary, #eaf1ff); color: var(--dsw-alias-state-business-primary, #2f6fed); box-shadow: none; }
body[data-ds-dark-theme] .wp-sidebar-icon.is-plain { background: var(--dsw-alias-state-business-tertiary, #1d2b45); color: var(--dsw-alias-state-business-primary, #7aa2ff); }
.wp-mobile-back { display: none; margin-bottom: 8px; }
.wp-bottom-bar { display: none; }
@keyframes wp-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .7; transform: scale(.88); } }
@keyframes wp-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
@keyframes wp-twinkle { 0%, 100% { opacity: .42; transform: scale(.94); } 50% { opacity: .82; transform: scale(1.04); } }
@keyframes wp-stripes { to { background-position: 20px 0; } }
@keyframes wp-shimmer { 0% { background-position: 100% 0; } 100% { background-position: 0 0; } }
.wp-tabs { display: flex; align-items: center; gap: 4px; margin: 0 0 14px; padding: 4px; border: 1px solid var(--wp-border); border-radius: 16px; background: var(--wp-surface-2); flex-wrap: nowrap; overflow-x: auto; }
.wp-tab { appearance: none; flex: none; border: 1px solid transparent; background: transparent; color: var(--wp-text-2); font: inherit; font-size: 13px; font-weight: 700; line-height: 1.2; padding: 8px 12px; border-radius: 12px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; min-height: 38px; white-space: nowrap; }
.wp-tab:hover { color: var(--wp-text); background: var(--wp-surface); }
.wp-tab:focus-visible, .wp-choice:focus-visible { outline: 2px solid var(--wp-accent); outline-offset: 2px; }
.wp-tab.is-active { color: var(--wp-text); background: var(--wp-surface); border-color: var(--wp-border-strong); box-shadow: var(--wp-shadow-soft); }
.wp-tab-label { white-space: nowrap; }
.wp-tab-count { min-width: 20px; padding: 1px 6px; border-radius: 999px; background: var(--wp-accent-weak); color: var(--wp-text-2); font-size: 11px; font-weight: 700; text-align: center; }
.wp-tab.is-active .wp-tab-count { background: var(--wp-accent); color: var(--wp-on-primary); }
.wp-tab-panel { min-width: 0; }
.wp-plan-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 10px; }
.wp-plan-head-main { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
.wp-plan-head-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 800; color: var(--wp-text); }
.wp-plan-head-action { flex: none; }
.wp-choice { display: flex; align-items: flex-start; gap: 10px; width: 100%; text-align: left; margin: 0 0 8px; padding: 12px 13px; border: 1px solid var(--wp-border); border-radius: 16px; background: var(--wp-surface); color: var(--wp-text); font: inherit; cursor: pointer; }
.wp-choice:hover { border-color: var(--wp-border-strong); box-shadow: var(--wp-shadow-soft); }
.wp-choice.is-selected { border-color: var(--wp-accent); box-shadow: 0 0 0 2px var(--wp-accent-weak); }
.wp-choice-radio { flex: none; width: 18px; color: var(--wp-accent); font-size: 16px; line-height: 1.2; text-align: center; }
.wp-choice-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.wp-choice-title { font-size: 14px; font-weight: 750; }
.wp-choice-desc { font-size: 12.5px; line-height: 1.45; color: var(--wp-text-2); }
.wp-choice-meta { font-size: 11.5px; color: var(--wp-text-3); }
@media (max-width: 760px) {
  .wp-plan-head-action { display: none; }
  .wp-tab { min-height: 42px; }
}
@media (max-width: 760px) {
  .wp-root { padding: 12px 12px calc(12px + env(safe-area-inset-bottom)); font-size: max(15px, var(--dsh-content-font-size, 14px)); }
  .wp-topbar { padding: 8px 0 10px; gap: 8px; }
  .wp-brand-sub, .wp-auto { display: none; }
  .wp-brand-title { font-size: 18px; }
  .wp-brand-mark { width: 34px; height: 34px; border-radius: 12px; }
  .wp-topbar-back { display: inline-flex; flex: none; }
  .wp-topbar.has-detail .wp-brand-mark { display: none; }
  .wp-topbar.has-detail .wp-brand-sub { display: none; }
  .wp-topbar.has-detail .wp-brand-title { font-size: 17px; }
  .wp-layout { display: block; padding-top: 12px; }
  .wp-list-pane { position: static; max-height: none; padding: 0; }
  .wp-list-pane.is-mobile-hidden, .wp-detail-pane.is-mobile-hidden { display: none; }
  .wp-detail-pane { padding-bottom: 96px; }
  .wp-list-pane.is-mobile-visible, .wp-detail-pane.is-mobile-visible { display: block; }
  .wp-plan-row { min-height: 62px; background: var(--wp-surface); border-color: var(--wp-border); margin-bottom: 8px; }
  .wp-mobile-back { display: block; }
  .wp-hero { padding: 16px 15px 14px; border-radius: 22px; border-left-width: 5px; }
  .wp-hero::before { width: 44px; height: 38px; right: 10px; top: 10px; }
  .wp-hero-title { font-size: 21px; }
  .wp-hero-lead { gap: 9px; }
  .wp-state-orb { width: 38px; height: 38px; border-radius: 14px; }
  .wp-help-list { font-size: 14px; }
  .wp-hero-grid { grid-template-columns: 1fr; gap: 8px; }
  .wp-hero-cell { padding: 10px 11px; }
  .wp-primary-big { min-height: 52px; font-size: 17px; }
  .wp-bottom-bar { display: flex; align-items: center; gap: 8px; position: sticky; bottom: 0; z-index: 40; margin: 12px -12px 0; padding: 8px 12px calc(8px + env(safe-area-inset-bottom)); background: var(--wp-bg); border-top: 1px dashed var(--wp-border-strong); }
  .wp-bottom-bar .wp-btn { flex: 1; min-height: 50px; }
  .wp-bottom-bar .wp-btn-danger-ghost { flex: 0 0 auto; min-width: 86px; }
  .wp-section { margin-top: 16px; }
  .wp-stage-summary { min-height: 58px; padding: 10px 12px; }
  .wp-stage-body { padding: 0 12px 12px; }
  .wp-result-evidence > summary { min-height: 44px; }
  .wp-result-facts { grid-template-columns: 1fr; }
  .wp-artifact-pre { max-height: 50vh; font-size: 13px; }
  .wp-modal-wide { width: 100%; max-height: 90dvh; display: flex; flex-direction: column; }
  .wp-modal-wide .wp-artifact-path { flex: none; }
  .wp-modal-wide .wp-artifact-pre { max-height: none; flex: 1 1 auto; min-height: 0; }
  .wp-modal-wide .wp-modal-actions { flex: none; }
  .wp-result-file { flex-wrap: wrap; padding: 8px 0; }
  .wp-result-file-main { flex: 1 1 100%; }
  .wp-result-file-actions { margin-left: auto; }
  #wp-results, #wp-steps { scroll-margin-top: 64px; }
  .wp-result-file .wp-btn { min-height: 44px; }
  .wp-evidence > summary, .wp-step-tech summary, .wp-list-ended > summary { min-height: 44px; }
  .wp-step-tech { font-size: 13px; }
  .wp-fold > summary { min-height: 46px; }
  .wp-toast { top: calc(64px + env(safe-area-inset-top)); bottom: auto; }
  .wp-modal { align-self: flex-end; margin-bottom: env(safe-area-inset-bottom); border-radius: 24px 24px 0 0; }
  .wp-empty { padding: 38px 16px; }
}
@media (max-width: 540px) {
  .wp-appearance-track { width: 68px; height: 34px; }
  .wp-appearance-text { display: none; }
  .wp-appearance-label { font-size: 0; gap: 0; }
  .wp-topbar-actions { gap: 8px; }
  .wp-topbar-actions .wp-btn-label { display: none; }
  .wp-topbar-actions .wp-help-btn .wp-help-icon { display: inline-flex; }
  .wp-topbar-actions .wp-btn { min-width: 44px; padding-left: 10px; padding-right: 10px; }
  .wp-brand-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .wp-more-body { flex-direction: column; }
  .wp-more-btn { flex: 1 1 auto; }
}
@media (prefers-reduced-motion: reduce) { .wp-root *, .wp-root *::before, .wp-root *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }

/* Phase-first task UI */
.wp-statebar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 0 2px; margin: 0 0 8px; }
.wp-statebar-label { font-size: 11px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; color: var(--wp-text-3); margin-right: 2px; }
.wp-statechip { display: inline-flex; align-items: center; gap: 6px; min-height: 31px; padding: 4px 11px; border: 1px solid var(--wp-border); border-radius: 999px; background: var(--wp-surface); color: var(--wp-text-2); font: inherit; font-size: 12.5px; font-weight: 750; cursor: pointer; white-space: nowrap; transition: border-color .15s ease, box-shadow .15s ease, background .15s ease; }
.wp-statechip:hover { border-color: var(--wp-border-strong); box-shadow: var(--wp-shadow-soft); }
.wp-statechip.is-active { color: var(--wp-on-primary); background: var(--wp-accent); border-color: var(--wp-accent); }
.wp-statechip-count { min-width: 18px; padding: 1px 5px; border-radius: 999px; background: var(--wp-surface-2); color: var(--wp-text-2); font-size: 11px; text-align: center; }
.wp-statechip.is-active .wp-statechip-count { background: rgba(255,255,255,.28); color: inherit; }

.wp-task-head { margin: 14px 0 12px; padding: 16px 18px 13px; border: 1px solid var(--wp-border); border-left: 5px solid var(--wp-accent); border-radius: var(--wp-radius); background-color: var(--wp-surface); background-image: var(--wp-sheen); box-shadow: var(--wp-shadow); }
.wp-task-head.tone-ok { border-left-color: var(--wp-ok); }
.wp-task-head.tone-busy { border-left-color: var(--wp-busy); }
.wp-task-head.tone-warn { border-left-color: var(--wp-warn); }
.wp-task-head.tone-bad { border-left-color: var(--wp-bad); }
.wp-task-head.tone-idle { border-left-color: var(--wp-idle); }
.wp-task-head.tone-skip { border-left-color: var(--wp-skip); }
.wp-task-head-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; }
.wp-task-head-lead { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.wp-task-head-main { min-width: 0; }
.wp-task-head-eyebrow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 11px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: var(--wp-text-3); }
.wp-task-head-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; margin-top: 7px; font-size: 12px; color: var(--wp-text-3); }
.wp-task-head-side { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; flex: none; }
.wp-task-primary { min-height: 48px; }
.wp-task-edit { white-space: nowrap; }
.wp-task-head-help { margin: 8px 0 0 50px; font-size: 12px; line-height: 1.4; color: var(--wp-text-2); }
.wp-task-progress-row { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.wp-task-progress { flex: 1 1 auto; height: 7px; border: 1px solid var(--wp-border); border-radius: 999px; background: var(--wp-surface-2); overflow: hidden; }
.wp-task-progress-fill { display: block; height: 100%; border-radius: 999px; background: var(--wp-primary); }
.wp-task-progress-label { flex: none; font-size: 11.5px; font-weight: 700; color: var(--wp-text-2); }
.wp-task-head .wp-more { margin-top: 12px; }

.wp-phasebar { display: flex; align-items: stretch; gap: 6px; flex-wrap: wrap; padding: 4px 2px 8px; margin: 0 0 6px; }
.wp-phase-tab { display: inline-flex; align-items: center; gap: 7px; flex: 0 0 auto; padding: 9px 12px; border: 1px solid var(--wp-border); border-radius: 999px; background: var(--wp-surface); color: var(--wp-text-2); font: inherit; font-size: 12.5px; font-weight: 750; cursor: pointer; white-space: nowrap; transition: border-color .15s ease, box-shadow .15s ease, background .15s ease; }
.wp-phase-tab:hover { border-color: var(--wp-border-strong); box-shadow: var(--wp-shadow-soft); }
.wp-phase-tab.is-active { color: var(--wp-text); border-color: var(--wp-accent); background: var(--wp-accent-weak); box-shadow: 0 0 0 2px var(--wp-accent-weak); }
.wp-phase-dot { display: inline-flex; align-items: center; justify-content: center; width: 19px; height: 19px; border-radius: 999px; background: var(--wp-skip-weak); color: var(--wp-skip); flex: none; }
.wp-phase-dot.tone-ok { background: var(--wp-ok-weak); color: var(--wp-ok); }
.wp-phase-dot.tone-busy { background: var(--wp-idle-weak); color: var(--wp-busy); }
.wp-phase-dot.tone-warn { background: var(--wp-warn-weak); color: var(--wp-warn); }
.wp-phase-dot.tone-bad { background: var(--wp-bad-weak); color: var(--wp-bad); }
.wp-phase-dot.tone-idle { background: var(--wp-skip-weak); color: var(--wp-text-3); }
.wp-phase-dot.tone-skip { background: var(--wp-skip-weak); color: var(--wp-skip); }
.wp-phase-tab-name { max-width: 200px; overflow: hidden; text-overflow: ellipsis; }
.wp-phase-tab-count { min-width: 18px; padding: 1px 5px; border-radius: 999px; background: var(--wp-surface-2); color: var(--wp-text-2); font-size: 11px; text-align: center; }
.wp-phase-tab.is-active .wp-phase-tab-count { background: var(--wp-accent); color: var(--wp-on-primary); }

.wp-phase-panel { min-width: 0; margin-top: 8px; }
.wp-phase-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin: 0 0 12px; }
.wp-phase-panel-title-wrap { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wp-phase-title { margin: 0; font-size: 20px; line-height: 1.2; color: var(--wp-text); }
.wp-phase-gate-label { display: inline-flex; align-items: center; padding: 3px 9px; border: 1px solid var(--wp-border); border-radius: 999px; background: var(--wp-surface-2); color: var(--wp-text-2); font-size: 11px; font-weight: 700; }
.wp-phase-panel-state { flex: none; padding: 4px 10px; border-radius: 999px; background: var(--wp-accent-weak); color: var(--wp-text-2); font-size: 11.5px; font-weight: 750; }
.wp-phase-section { margin: 0 0 16px; padding: 14px 15px; border: 1px solid var(--wp-border); border-radius: 18px; background: var(--wp-surface); box-shadow: var(--wp-shadow-soft); }
.wp-phase-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 8px; }
.wp-phase-section-title { margin: 0; font-size: 14px; color: var(--wp-text); }
.wp-phase-section-hint { flex: none; font-size: 11.5px; color: var(--wp-text-3); }
.wp-phase-stack { min-width: 0; }
.wp-phase-empty { margin: 8px 0; font-size: 13px; line-height: 1.5; color: var(--wp-text-3); }

.wp-req-list, .wp-risk-list, .wp-test-issues, .wp-structure-list, .wp-feedback, .wp-changelog { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.wp-req-item { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 1.45; }
.wp-req-id { flex: none; min-width: 34px; padding: 1px 6px; border-radius: 6px; background: var(--wp-surface-2); color: var(--wp-text-3); font-family: var(--wp-code); font-size: 11px; text-align: center; }
.wp-req-text { color: var(--wp-text-2); }
.wp-plan-summary { margin: 0 0 8px; font-size: 13px; line-height: 1.55; color: var(--wp-text-2); }
.wp-risk-item { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 1.45; }
.wp-risk-severity { flex: none; padding: 1px 7px; border-radius: 999px; background: var(--wp-warn-weak); color: var(--wp-warn); font-size: 10.5px; font-weight: 750; text-transform: uppercase; }
.wp-risk-text { color: var(--wp-text-2); }
.wp-assumptions { margin-top: 10px; }
.wp-assumptions-title { margin-bottom: 4px; font-size: 12px; font-weight: 750; color: var(--wp-text-2); }
.wp-assumptions ul { margin: 0; padding-left: 18px; color: var(--wp-text-2); font-size: 13px; line-height: 1.45; }
.wp-structure-list { gap: 0; }
.wp-structure-item { display: flex; flex-direction: column; gap: 5px; padding: 8px 0; border-bottom: 1px dashed var(--wp-border); }
.wp-structure-item:last-child { border-bottom: 0; }
.wp-structure-main { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.wp-structure-title { font-size: 13px; font-weight: 750; color: var(--wp-text); }
.wp-structure-meta { font-size: 11px; color: var(--wp-text-3); text-align: right; }
.wp-structure-lanes { display: flex; flex-wrap: wrap; gap: 5px; }
.wp-structure-lane { padding: 2px 7px; border-radius: 999px; background: var(--wp-surface-2); color: var(--wp-text-2); font-size: 11px; }
.wp-test-summary { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 13px; font-weight: 700; color: var(--wp-text-2); }
.wp-test-issue { display: flex; flex-direction: column; gap: 2px; padding: 7px 9px; border-radius: 10px; background: var(--wp-bad-weak); color: var(--wp-bad); font-size: 12.5px; line-height: 1.4; }
.wp-test-issue strong { font-size: 12px; }
.wp-test-blocked { font-size: 12.5px; line-height: 1.4; }
.wp-changelog-item, .wp-feedback-item { padding: 8px 0; border-bottom: 1px dashed var(--wp-border); }
.wp-changelog-item:last-child, .wp-feedback-item:last-child { border-bottom: 0; }
.wp-changelog-meta, .wp-feedback-meta { margin-bottom: 3px; font-size: 11px; color: var(--wp-text-3); }
.wp-changelog-text, .wp-feedback-text { font-size: 13px; line-height: 1.45; color: var(--wp-text-2); white-space: pre-wrap; overflow-wrap: anywhere; }
.wp-check-row { display: flex; align-items: center; gap: 7px; margin: 6px 0; font-size: 13px; color: var(--wp-text-2); }
.wp-check-row input { accent-color: var(--wp-accent); }

.wp-list-title-row { display: flex; align-items: baseline; gap: 8px; }
.wp-list-head { align-items: center; }
.wp-list-group-wrap { margin-bottom: 12px; }
.wp-list-group { display: flex; align-items: baseline; gap: 8px; margin: 2px 0 6px; font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--wp-text-3); }
.wp-list-group-count { margin-left: auto; font-size: 11px; font-weight: 750; color: var(--wp-text-3); letter-spacing: 0; }
.wp-list-search { position: relative; display: flex; align-items: center; gap: 6px; margin: 8px 0 10px; }
.wp-list-search input { width: 100%; min-height: 38px; padding: 8px 34px 8px 11px; border: 1px solid var(--wp-border); border-radius: 12px; background: var(--wp-surface); color: var(--wp-text); font: inherit; font-size: 13px; outline: none; }
.wp-list-search input:focus { border-color: var(--wp-accent); box-shadow: 0 0 0 2px var(--wp-accent-weak); }
.wp-list-search input::-webkit-search-cancel-button { display: none; }
.wp-list-search-clear { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 999px; background: var(--wp-surface-2); color: var(--wp-text-3); cursor: pointer; }
.wp-list-stale { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 8px; padding: 7px 9px; border: 1px dashed var(--wp-border-strong); border-radius: 12px; font-size: 11.5px; color: var(--wp-text-3); }
.wp-list-new { flex: none; min-width: 36px; min-height: 36px; padding: 6px 9px; }
.wp-list-empty { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 18px 12px; font-size: 13px; color: var(--wp-text-3); }
.wp-link-btn { padding: 2px 0; border: 0; background: transparent; color: var(--wp-accent); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.wp-plan-row.group-needs { border-left: 3px solid var(--wp-warn); }
.wp-plan-row.group-archived { opacity: .72; }
.wp-empty .wp-btn { margin-top: 8px; }
.wp-task-head .wp-state-orb { flex: none; }

@media (max-width: 760px) {
  .wp-chat-btn .wp-btn-label { display: none; }
  .wp-statebar { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 4px; }
  .wp-statebar-label { display: none; }
  .wp-statechip { flex: 0 0 auto; }
  .wp-task-head { padding: 14px; border-radius: 20px; }
  .wp-task-head-top { flex-direction: column; gap: 12px; }
  .wp-task-head-side { width: 100%; justify-content: stretch; }
  .wp-task-head-side .wp-task-primary { flex: 1 1 auto; }
  .wp-task-head-side .wp-task-edit { flex: none; }
  .wp-task-head-help { margin-left: 0; }
  .wp-task-progress-row { flex-direction: column; align-items: stretch; gap: 5px; }
  .wp-task-progress-label { text-align: right; }
  .wp-phase-title { font-size: 18px; }
  .wp-phasebar { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 8px; scrollbar-width: thin; }
  .wp-phase-section { padding: 12px; }
  .wp-structure-main { flex-direction: column; gap: 2px; }
  .wp-structure-meta { text-align: left; }
}

/* In-panel AI answers */

.wp-modal-chat-hint { display: flex; align-items: flex-start; gap: 7px; margin: 10px 0 4px; font-size: 12px; line-height: 1.45; color: var(--wp-text-3); }
.wp-modal-chat-hint .wp-icon { flex: none; margin-top: 1px; }
.wp-answer-list { display: flex; flex-direction: column; gap: 12px; margin: 8px 0; }
.wp-answer-item { display: flex; flex-direction: column; gap: 6px; padding: 10px 11px; border: 1px solid var(--wp-border); border-radius: 14px; background: var(--wp-surface); }
.wp-answer-question { font-size: 13px; font-weight: 750; color: var(--wp-text); line-height: 1.4; }
.wp-answer-why { font-size: 12px; line-height: 1.4; color: var(--wp-text-3); }
.wp-answer-options { display: flex; flex-wrap: wrap; gap: 6px; }
.wp-answer-option { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 7px 10px; border: 1px solid var(--wp-border); border-radius: 10px; background: var(--wp-surface-2); color: var(--wp-text-2); font: inherit; font-size: 12px; line-height: 1.35; text-align: left; cursor: pointer; }
.wp-answer-option:hover { border-color: var(--wp-border-strong); }
.wp-answer-option.is-active { border-color: var(--wp-accent); background: var(--wp-accent-weak); color: var(--wp-text); box-shadow: 0 0 0 1px var(--wp-accent); }
.wp-answer-option:disabled { opacity: .6; cursor: default; }
.wp-answer-option span { overflow-wrap: anywhere; }
.wp-answer-input { width: 100%; min-height: 36px; padding: 7px 10px; border: 1px solid var(--wp-border); border-radius: 10px; background: var(--wp-surface); color: var(--wp-text); font: inherit; font-size: 12.5px; outline: none; }
.wp-answer-input:focus { border-color: var(--wp-accent); box-shadow: 0 0 0 2px var(--wp-accent-weak); }
.wp-callout-actions .wp-btn { flex-wrap: wrap; }
`;

function injectStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  const existing = document.getElementById(STYLE_ID)
  if (existing) return () => {}
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = STYLE_TEXT
  document.head.appendChild(style)
  return () => {
    style.remove()
  }
}

function SidebarIcon(): any {
  const [appearance] = useAppearance()
  const cute = appearance === APPEARANCE_CUTE
  return h(
    'span',
    { className: `wp-sidebar-icon ${cute ? 'is-cute' : 'is-plain'}`, 'aria-hidden': 'true' },
    h(Icon, { name: cute ? 'heart' : 'list', size: 18 }),
  )
}

/* ═══════════════════════ 23. Registration ═══════════════════════ */

function makeTranslator(ctx: PluginContext): TranslateFn {
  const bound = ctx.locale.bind?.(NAMESPACE)
  return (key: string): string => {
    try {
      const value = typeof bound === 'function' ? bound(key) : key
      if (typeof value === 'string' && value && value !== key) return value
    } catch {
      // Use the built-in fallback
    }
    return LOCALE.zh[key] ?? key
  }
}

window.__ModuleLoader__?.load({
  id: MODULE_ID,
  factory(require: (id: string) => unknown) {
    ReactImpl = require('react') as ReactApi

    const ErrorBoundary: any = class extends (ReactImpl.Component as any) {
      state = { failed: false }
      static getDerivedStateFromError(): { failed: boolean } {
        return { failed: true }
      }
      render(): unknown {
        if (this.state.failed) {
          return h(
            'div',
            { className: 'wp-empty' },
            h('h2', { className: 'wp-empty-title' }, 'This page hit an error'),
            h('p', { className: 'wp-empty-body' }, 'Try refreshing the page.'),
          )
        }
        return (this.props as { children?: unknown }).children ?? null
      }
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      components: {
        Dashboard: (props: { t: TranslateFn }) => Dashboard(props),
        HeroCard,
        PlanListItem,
        PlanList,
        PackageCard,
        NodeCard,
        ResultsSection,
        StatePill,
        StateBadge: (props: { state: string }) => h(StatePill, { state: props.state }),
        EmptyState,
        LoadingSkeleton,
        ErrorState,
        ConfirmDialog,
        BudgetDialog,
        HelpDialog,
        ArtifactDialog,
        ReplanDialog,
        AppearanceToggle,
      },
      locales: LOCALE,
      internals: {
        normalizeList,
        normalizeDetail,
        controlUrl,
        requestJson,
        nodeTone,
        fmtTokens,
        groupNodes,
        summaryText: (detail: PlanDetailView | null): string =>
          detail ? detail.summary || `${stateLabel(detail.state)} · ${detail.progress.done}/${detail.progress.total}` : '',
        stateLabel,
        stateTone,
        countsOf,
        percentOf,
        primaryActionOf,
        humanAction,
        TabBar,
        NewPlanDialog,
        TaskStateBar,
        TaskPhaseBar,
        TaskHeader,
        TaskPhasePanel,
        PlanList,
        Dashboard,
        taskGroupOf,
        defaultPhaseTabId,
        phaseStatusOf,
        requirementsPhaseIdOf,
        planningPhaseIdOf,
        resultsPhaseIdOf,
        TASK_GROUPS,
        fmtRelative,
        shortTask,
        shouldShowDetailSkeleton,
        readAppearance,
        applyAppearance,
        toggleAppearance,
        subscribeAppearance,
        currentAppearance: (): WpAppearance => appearanceState,
        APPEARANCE_KEY,
        APPEARANCE_PLAIN,
        APPEARANCE_CUTE,
        APPEARANCE_DEFAULT,
        PLAN_STATES,
        NODE_STATES,
        STYLE_TEXT,
      },
      apply(ctx: PluginContext): void {
        ctx.effect(() => injectStyles())

        ctx.effect(() => {
          if (typeof window === 'undefined') return
          const onStorage = (event: StorageEvent): void => {
            if (event.key !== APPEARANCE_KEY) return
            const next: WpAppearance = event.newValue === APPEARANCE_PLAIN ? APPEARANCE_PLAIN : APPEARANCE_CUTE
            if (next !== appearanceState) applyAppearance(next, false)
          }
          window.addEventListener('storage', onStorage)
          return () => {
            window.removeEventListener('storage', onStorage)
          }
        })

        ctx.effect(() => {
          const disposers = [
            ctx.locale.register?.(NAMESPACE, 'zh', { ...LOCALE.zh }),
            ctx.locale.register?.(NAMESPACE, 'en', { ...LOCALE.en }),
          ]
          return () => {
            for (const dispose of disposers) if (typeof dispose === 'function') dispose()
          }
        })

        const translate = makeTranslator(ctx)
        const onHome = (): void => {
          try {
            ctx.layout?.selectPanel?.('conversation')
          } catch {
            // Silently degrade when the host has no layout service; the top back button still returns to the plan list
          }
        }
        const Guarded = (props: AnyProps): any =>
          ReactImpl!.createElement(ErrorBoundary as never, null, ReactImpl!.createElement(Dashboard as never, { ...props, t: translate, onHome } as never))

        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'workplan', locale: NAMESPACE, inject: () => ({ t: translate }) }, Guarded))
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'workplan', order: 6, label: () => translate('panel'), locale: NAMESPACE }, SidebarIcon),
        )
      },
    }
  },
})

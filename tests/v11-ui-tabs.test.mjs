import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const clientCode = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function loadUi() {
  let loaded = null
  const sandbox = { window: { __ModuleLoader__: { load: (spec) => { loaded = spec } } } }
  vm.runInNewContext(clientCode, sandbox)
  if (!loaded) throw new Error('client module did not register')
  return loaded.factory((id) => {
    if (id === 'react') return React
    throw new Error('unexpected module: ' + id)
  })
}

function makeDetail(overrides = {}) {
  return {
    planId: 'plan-1',
    task: 'Write a report',
    state: 'running',
    sessionOnline: true,
    pendingQuestions: [],
    answers: [],
    phases: [
      { id: 'req', kind: 'requirements', name: 'Requirements', exitGate: 'auto', checklist: [] },
      { id: 'plan', kind: 'planning', name: 'Analysis & planning', exitGate: 'auto', checklist: [] },
      { id: 'impl', kind: 'implementation', name: 'Implementation', exitGate: 'auto', checklist: [] },
      { id: 'review', kind: 'review', name: 'Review & iteration', exitGate: 'approve', checklist: [] },
    ],
    gates: [
      { id: 'g-req', phaseId: 'req', state: 'pending' },
      { id: 'g-plan', phaseId: 'plan', state: 'pending' },
      { id: 'g-impl', phaseId: 'impl', state: 'pending' },
      { id: 'g-review', phaseId: 'review', state: 'pending' },
    ],
    nodes: [
      { id: 'n1', phaseId: 'impl', state: 'running', title: 'Build the report', kind: 'package' },
    ],
    ...overrides,
  }
}

test('tab bar renders accessible tabs and counts', () => {
  const ui = loadUi()
  const html = renderToStaticMarkup(React.createElement(ui.internals.TabBar, {
    items: [
      { id: 'overview', label: 'Overview' },
      { id: 'steps', label: 'Steps', count: 3 },
    ],
    active: 'steps',
    onChange: () => {},
  }))
  assert.ok(html.includes('class="wp-tabs"'))
  assert.ok(html.includes('role="tablist"'))
  assert.ok(html.includes('aria-selected="true"'))
  assert.ok(html.includes('aria-selected="false"'))
  assert.ok(html.includes('wp-tab is-active'))
  assert.ok(html.includes('wp-tab-count">3'))
})

test('new task dialog uses Describe and Path tabs with a recommended full lifecycle', () => {
  const ui = loadUi()
  const templates = [
    { id: 'quick-3phase', name: 'Quick 3-phase', description: 'Fast default', builtin: true, phaseCount: 3, packageCount: 1 },
  ]
  const baseProps = { templates, onClose: () => {}, onCreate: async () => true }

  const taskHtml = renderToStaticMarkup(React.createElement(ui.internals.NewPlanDialog, { ...baseProps, initialTab: 'task' }))
  assert.ok(taskHtml.includes('Describe'))
  assert.ok(taskHtml.includes('Path'))
  assert.ok(taskHtml.includes('<textarea'))
  assert.ok(taskHtml.includes('Example: Research three sources'))
  assert.ok(taskHtml.includes('Create task'))

  const pathHtml = renderToStaticMarkup(React.createElement(ui.internals.NewPlanDialog, { ...baseProps, initialTab: 'template' }))
  assert.ok(pathHtml.includes('Smart planning (recommended)'))
  assert.ok(pathHtml.includes('8 phases'))
  assert.ok(pathHtml.includes('Quick 3-phase (quick-3phase)'))
  assert.ok(pathHtml.includes('3 phases'))
  assert.ok(pathHtml.includes('aria-selected="true"'))
})

test('awaiting-confirm uses recommended defaults as its primary action only when questions exist', () => {
  const ui = loadUi()
  const withQuestions = ui.internals.primaryActionOf({ state: 'awaiting-confirm', sessionOnline: true, pendingQuestions: ['What scope?'] })
  assert.equal(withQuestions.action, 'use_defaults')
  assert.match(withQuestions.label, /recommended defaults/i)
  const withoutQuestions = ui.internals.primaryActionOf({ state: 'awaiting-confirm', sessionOnline: true, pendingQuestions: [] })
  assert.equal(withoutQuestions.action, 'copy')
})

test('task state groups cover every plan state', () => {
  const ui = loadUi()
  assert.equal(ui.internals.taskGroupOf('awaiting-confirm'), 'needs')
  assert.equal(ui.internals.taskGroupOf('awaiting-approval'), 'needs')
  assert.equal(ui.internals.taskGroupOf('gate-pending'), 'needs')
  assert.equal(ui.internals.taskGroupOf('running'), 'active')
  assert.equal(ui.internals.taskGroupOf('paused'), 'active')
  assert.equal(ui.internals.taskGroupOf('blocked'), 'active')
  assert.equal(ui.internals.taskGroupOf('done'), 'done')
  assert.equal(ui.internals.taskGroupOf('cancelled'), 'archived')
  assert.equal(ui.internals.TASK_GROUPS.map((group) => group.id).join(','), 'all,needs,active,done,archived')
})

test('default phase tabs follow the task state', () => {
  const ui = loadUi()
  const running = makeDetail()
  assert.equal(ui.internals.defaultPhaseTabId(running), 'impl')
  assert.equal(ui.internals.defaultPhaseTabId(makeDetail({ state: 'awaiting-confirm', pendingQuestions: ['Which format?'] })), 'req')
  assert.equal(ui.internals.defaultPhaseTabId(makeDetail({ state: 'gate-pending', pendingPhaseGateId: 'g-review' })), 'review')
  assert.equal(ui.internals.defaultPhaseTabId(makeDetail({ state: 'done', nodes: [] })), 'review')
  const noRequirements = makeDetail({
    state: 'awaiting-confirm',
    phases: [
      { id: 'design', kind: 'design', name: 'Design', exitGate: 'auto', checklist: [] },
      { id: 'impl', kind: 'implementation', name: 'Implementation', exitGate: 'auto', checklist: [] },
    ],
    gates: [],
    nodes: [],
  })
  assert.equal(ui.internals.defaultPhaseTabId(noRequirements), 'design')
})

test('phase status reflects questions, gates, and running work', () => {
  const ui = loadUi()
  const waiting = makeDetail({ state: 'awaiting-confirm', pendingQuestions: ['Which format?'] })
  assert.equal(ui.internals.phaseStatusOf(waiting, waiting.phases[0]).label, 'Needs input')
  const approval = makeDetail({ state: 'gate-pending', pendingPhaseGateId: 'g-impl' })
  assert.equal(ui.internals.phaseStatusOf(approval, approval.phases[2]).label, 'Needs approval')
  const running = makeDetail()
  assert.equal(ui.internals.phaseStatusOf(running, running.phases[2]).label, 'In progress')
  const completed = makeDetail({
    gates: running.gates.map((gate) => gate.phaseId === 'impl' ? { ...gate, state: 'approved' } : gate),
    nodes: running.nodes.map((node) => ({ ...node, state: 'done' })),
  })
  assert.equal(ui.internals.phaseStatusOf(completed, completed.phases[2]).label, 'Done')
})

test('task state bar and phase bar render state filters and phase tabs', () => {
  const ui = loadUi()
  const stateHtml = renderToStaticMarkup(React.createElement(ui.internals.TaskStateBar, {
    items: [
      { id: 'all', label: 'All', count: 5 },
      { id: 'needs', label: 'Needs you', count: 2 },
    ],
    active: 'needs',
    onChange: () => {},
  }))
  assert.ok(stateHtml.includes('Task state'))
  assert.ok(stateHtml.includes('aria-pressed="true"'))
  assert.ok(stateHtml.includes('wp-statechip is-active'))
  assert.ok(stateHtml.includes('Needs you'))

  const detail = makeDetail({ state: 'gate-pending', pendingPhaseGateId: 'g-impl' })
  const phaseHtml = renderToStaticMarkup(React.createElement(ui.internals.TaskPhaseBar, {
    detail,
    phases: detail.phases,
    activeId: 'impl',
    onSelect: () => {},
  }))
  assert.ok(phaseHtml.includes('role="tablist"'))
  assert.ok(phaseHtml.includes('Lifecycle phases'))
  assert.ok(phaseHtml.includes('wp-phase-tab is-active'))
  assert.ok(phaseHtml.includes('aria-selected="true"'))
  assert.ok(phaseHtml.includes('Implementation'))
  assert.ok(phaseHtml.includes('Review &amp; iteration'))
  assert.ok(phaseHtml.includes('wp-phase-tab-count">1'))
})

test('requirements phase renders questions, required checks, and defaults action', () => {
  const ui = loadUi()
  const detail = makeDetail({
    state: 'awaiting-confirm',
    pendingPhaseGateId: 'g-req',
    requirements: [{ id: 'R1', text: 'Write the report' }],
    pendingQuestions: ['Which format?'],
    nodes: [],
    phases: [
      {
        id: 'req',
        kind: 'requirements',
        name: 'Requirements',
        exitGate: 'approve',
        checklist: [{ id: 'c1', text: 'Confirm the scope', required: true, checked: false }],
      },
      { id: 'plan', kind: 'planning', name: 'Analysis & planning', exitGate: 'auto', checklist: [] },
      { id: 'impl', kind: 'implementation', name: 'Implementation', exitGate: 'auto', checklist: [] },
      { id: 'review', kind: 'review', name: 'Review & iteration', exitGate: 'approve', checklist: [] },
    ],
  })
  const html = renderToStaticMarkup(React.createElement(ui.internals.TaskPhasePanel, {
    detail,
    phase: detail.phases[0],
    t: (key) => key,
    busy: false,
    onAction: () => {},
    onToggleChecklist: () => {},
    onBudget: () => {},
    onCopy: () => {},
    onOpenArtifact: () => {},
    techOpen: false,
  }))
  assert.ok(html.includes('Exit checklist'))
  assert.ok(html.includes('Confirm the scope'))
  assert.ok(html.includes('Questions that need your answer'))
  assert.ok(html.includes('Which format?'))
  assert.ok(html.includes('Use recommended defaults'))
  assert.ok(html.includes('Write the report'))
  assert.ok(html.includes('role="tabpanel"'))
})

test('compiled client carries the phase-first task UI', () => {
  assert.ok(clientCode.includes('Lifecycle phases'))
  assert.ok(clientCode.includes('Task state'))
  assert.ok(clientCode.includes('Tasks in this phase'))
  assert.ok(clientCode.includes('Use recommended defaults'))
  assert.ok(clientCode.includes('Smart planning (recommended)'))
  assert.ok(clientCode.includes('Create task'))
  assert.ok(clientCode.includes('Plan structure'))
})

test('task list adds search, state groups, and a quick new-task control', () => {
  const ui = loadUi()
  const now = Date.now()
  const rows = [
    { planId: 'p1', sessionId: 's1', task: 'Write report', state: 'awaiting-confirm', updatedAt: now, done: 1, total: 3, sessionOnline: true },
    { planId: 'p2', sessionId: 's1', task: 'Fix bug', state: 'running', updatedAt: now, done: 0, total: 2, sessionOnline: true },
    { planId: 'p3', sessionId: 's1', task: 'Deploy app', state: 'done', updatedAt: now, done: 2, total: 2, sessionOnline: true },
  ]
  const html = renderToStaticMarkup(React.createElement(ui.internals.PlanList, {
    rows,
    totalRows: rows.length,
    selected: 'p1',
    onSelect: () => {},
    onNew: () => {},
    onCleanupStale: () => {},
    onShowAll: () => {},
    search: '',
    onSearchChange: () => {},
    t: (key) => key,
    now,
  }))
  assert.ok(html.includes('Tasks'))
  assert.ok(html.includes('placeholder="Search tasks"'))
  assert.ok(html.includes('Needs you'))
  assert.ok(html.includes('In progress'))
  assert.ok(html.includes('Done'))
  assert.ok(html.includes('Write report'))
  assert.ok(html.includes('aria-label="New task"'))
})

test('task header renders the task, primary action, progress, and edit control', () => {
  const ui = loadUi()
  const detail = {
    ...makeDetail(),
    updatedAt: Date.now(),
    revision: 2,
    progress: { done: 0, total: 1, percent: 0, ready: 0, blocked: 0, skipped: 0 },
  }
  const t = (key) => ({
    editPlan: 'Edit plan',
    more: 'More',
    moreHint: 'Advanced actions',
    refresh: 'Refresh',
    cancel: 'Cancel',
    budgetTitle: 'Budget',
    replan: 'Replan',
    iterate: 'Iterate',
    tech: 'Technical details',
    currentPlan: 'Current plan',
  })[key] ?? key
  const html = renderToStaticMarkup(React.createElement(ui.internals.TaskHeader, {
    detail,
    t,
    busy: false,
    onAction: () => {},
    onCancel: () => {},
    onEdit: () => {},
  }))
  assert.ok(html.includes('wp-task-head'))
  assert.ok(html.includes('Write a report'))
  assert.ok(html.includes('Pause'))
  assert.ok(html.includes('Edit plan'))
  assert.ok(html.includes('More'))
  assert.ok(html.includes('role="progressbar"'))
  assert.ok(html.includes('steps done'))
})

test('blueprintPending with answers exposes Build plan as the primary action', () => {
  const ui = loadUi()
  const action = ui.internals.primaryActionOf(makeDetail({
    state: 'awaiting-confirm',
    blueprintPending: true,
    pendingQuestions: [],
    answers: [{ id: 'q1', question: 'Which format?', answer: 'Markdown' }],
  }))
  assert.equal(action.action, 'retry_blueprint')
  assert.equal(action.label, 'Build plan')
  assert.match(action.help, /answers are saved/i)

  const formAction = ui.internals.primaryActionOf(makeDetail({
    state: 'awaiting-confirm',
    blueprintPending: false,
    pendingQuestions: ['Which format?'],
    answers: [],
  }))
  assert.equal(formAction.action, 'use_defaults')
})

test('api detail normalization keeps the clarification options, defaults, and blueprint pending flag', () => {
  const ui = loadUi()
  const detail = ui.internals.normalizeDetail({
    plan: {
      planId: 'p-ai',
      task: 'Write a report',
      state: 'awaiting-confirm',
      pendingQuestions: ['Which format?'],
      blueprintPending: true,
      answers: [{ id: 'q1', question: 'Which format?', answer: 'Markdown' }],
      clarification: [
        {
          id: 'q1',
          question: 'Which format?',
          whyMatters: 'Changes the deliverable.',
          options: ['Markdown', 'HTML'],
          default: 'Markdown',
        },
      ],
    },
  })
  assert.ok(detail)
  assert.equal(detail.blueprintPending, true)
  assert.equal(detail.answers[0].id, 'q1')
  assert.equal(detail.clarification[0].question, 'Which format?')
  assert.equal(detail.clarification[0].options.length, 2)
  assert.equal(detail.clarification[0].default, 'Markdown')
  assert.equal(detail.clarification[0].whyMatters, 'Changes the deliverable.')
})

test('requirements panel renders the in-panel AI answer form and the Build plan retry callout', () => {
  const ui = loadUi()
  const phases = makeDetail().phases
  const formDetail = makeDetail({
    state: 'awaiting-confirm',
    blueprintPending: false,
    pendingQuestions: ['Which format?'],
    answers: [],
    clarification: [
      {
        id: 'q1',
        question: 'Which format?',
        whyMatters: 'Changes the deliverable.',
        options: ['Markdown', 'HTML'],
        default: 'Markdown',
      },
    ],
    nodes: [],
  })
  const formHtml = renderToStaticMarkup(React.createElement(ui.internals.TaskPhasePanel, {
    detail: formDetail,
    phase: phases[0],
    t: (key) => key,
    busy: false,
    onAction: () => {},
    onToggleChecklist: () => {},
    onBudget: () => {},
    onCopy: () => {},
    onOpenArtifact: () => {},
    onAnswerQuestions: () => {},
    onRetryBlueprint: () => {},
    techOpen: false,
  }))
  assert.ok(formHtml.includes('Questions that need your answer'))
  assert.ok(formHtml.includes('Which format?'))
  assert.ok(formHtml.includes('Changes the deliverable.'))
  assert.ok(formHtml.includes('Markdown'))
  assert.ok(formHtml.includes('HTML'))
  assert.ok(formHtml.includes('Continue with my answers'))
  assert.ok(formHtml.includes('Use recommended defaults'))
  assert.ok(formHtml.includes('aria-pressed="true"'))
  assert.ok(formHtml.includes('wp-answer-input'))
  assert.ok(formHtml.includes('You can also answer in the chat'))

  const retryDetail = makeDetail({
    state: 'awaiting-confirm',
    blueprintPending: true,
    pendingQuestions: [],
    answers: [{ id: 'q1', question: 'Which format?', answer: 'Markdown' }],
    clarification: [],
    nodes: [],
  })
  const retryHtml = renderToStaticMarkup(React.createElement(ui.internals.TaskPhasePanel, {
    detail: retryDetail,
    phase: phases[0],
    t: (key) => key,
    busy: false,
    onAction: () => {},
    onToggleChecklist: () => {},
    onBudget: () => {},
    onCopy: () => {},
    onOpenArtifact: () => {},
    onRetryBlueprint: () => {},
    techOpen: false,
  }))
  assert.ok(retryHtml.includes('The AI still needs to build this task'))
  assert.ok(retryHtml.includes('Build plan'))
  assert.ok(retryHtml.includes('Confirmed scope'))
})


test('dashboard shell renders the task state bar and new-task control', () => {
  const ui = loadUi()
  const html = renderToStaticMarkup(React.createElement(ui.internals.Dashboard, { t: (key) => key }))
  assert.ok(html.includes('wp-statebar'))
  assert.ok(html.includes('Task state'))
  assert.ok(html.includes('New task'))
  assert.ok(html.includes('wp-layout'))
  assert.ok(html.includes('wp-skeleton'))
})

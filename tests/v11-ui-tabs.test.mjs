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

test('new workplan dialog has Describe and Template tabs and lists templates', () => {
  const ui = loadUi()
  const templates = [
    { id: 'quick-3phase', name: 'Quick 3-phase', description: 'Fast default', builtin: true, phaseCount: 3, packageCount: 1 },
  ]
  const baseProps = { templates, onClose: () => {}, onCreate: async () => true }

  const taskHtml = renderToStaticMarkup(React.createElement(ui.internals.NewPlanDialog, { ...baseProps, initialTab: 'task' }))
  assert.ok(taskHtml.includes('Describe'))
  assert.ok(taskHtml.includes('Template'))
  assert.ok(taskHtml.includes('<textarea'))
  assert.ok(taskHtml.includes('Example: Research three sources'))
  assert.ok(taskHtml.includes('Create plan'))

  const templateHtml = renderToStaticMarkup(React.createElement(ui.internals.NewPlanDialog, { ...baseProps, initialTab: 'template' }))
  assert.ok(templateHtml.includes('Smart planning (default)'))
  assert.ok(templateHtml.includes('Quick 3-phase (quick-3phase)'))
  assert.ok(templateHtml.includes('3 phases'))
  assert.ok(templateHtml.includes('aria-selected="true"'))
})

test('awaiting-confirm uses recommended defaults as its primary action only when questions exist', () => {
  const ui = loadUi()
  const withQuestions = ui.internals.primaryActionOf({ state: 'awaiting-confirm', sessionOnline: true, pendingQuestions: ['What scope?'] })
  assert.equal(withQuestions.action, 'use_defaults')
  assert.match(withQuestions.label, /recommended defaults/i)
  const withoutQuestions = ui.internals.primaryActionOf({ state: 'awaiting-confirm', sessionOnline: true, pendingQuestions: [] })
  assert.equal(withoutQuestions.action, 'copy')
})

test('compiled client carries the plan section tabs', () => {
  assert.ok(clientCode.includes("label: 'Overview'"))
  assert.ok(clientCode.includes("label: 'Steps'"))
  assert.ok(clientCode.includes("label: 'Results'"))
  assert.ok(clientCode.includes("label: 'Details'"))
  assert.ok(clientCode.includes('Plan sections'))
})

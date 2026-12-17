// M2 lifecycle: phases, templates, phase gates, checklist blocking, user templates.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, unlinkSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { WorkplanService10 } from '../lib/engine/service.js'
import { getTemplate, listTemplates, userTemplatesDir } from '../lib/engine/templates.js'
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs'

function setup(json, config = {}, options = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'wp11-m2-'))
  const ctx = fakeCtx(cwd, { planJson: json, ...options })
  const agent = makeAgent(cwd)
  const originalGet = ctx.get.bind(ctx)
  ctx.get = (key) => key === 'agents'
    ? { get: (id) => (id === 'session-root' ? agent : undefined) }
    : originalGet(key)
  const service = new WorkplanService10(ctx, config, join(cwd, '.store'))
  return { cwd, ctx, service, agent }
}

function settle(service, planId, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const tick = () => {
      const running = service.waitForRunning(planId)
      if (running) {
        running.then(() => resolve(), reject)
        return
      }
      const plan = service.store.load(planId)
      if (plan && ['done', 'paused', 'blocked', 'gate-pending', 'cancelled'].includes(plan.state)) {
        resolve()
        return
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('run did not settle'))
        return
      }
      setTimeout(tick, 10)
    }
    tick()
  })
}

test('M2 built-in templates are listed with phases and packages', () => {
  const templates = listTemplates()
  assert.ok(templates.length >= 5)
  for (const id of ['quick-3phase', 'bugfix', 'research-report', 'dsh-plugin', 'sdlc-full']) {
    const template = getTemplate(id)
    assert.ok(template, 'missing template ' + id)
    assert.ok(template.phases.length >= 3)
    assert.ok(Array.isArray(template.packages))
  }
  const sdlc = getTemplate('sdlc-full')
  assert.equal(sdlc.phases.length, 8)
  assert.ok(sdlc.phases.some((phase) => phase.exitGate === 'approve'))
})

test('M2 template plan instantiates deterministically with zero planner calls', async () => {
  const { ctx, service, agent } = setup(planPayload(), { planApproval: false })
  const decision = await service.planTask({
    sessionId: 'session-root',
    agent,
    task: 'Please set up a release process for the team',
    mode: 'force',
    templateId: 'quick-3phase',
  })
  assert.equal(decision.decision, 'plan')
  assert.equal(decision.strategy, 'template')
  const plan = decision.plan
  assert.equal(plan.templateId, 'quick-3phase')
  assert.equal(plan.phases.length, 3)
  assert.equal(plan.gates.length, 3)
  assert.equal(plan.phases[0].exitGate, 'auto')
  assert.equal(plan.phases[2].exitGate, 'approve')
  assert.equal(plan.nodes.length, 1)
  assert.equal(plan.nodes[0].phaseId, 'implementation')
  assert.ok(plan.nodes[0].goal.includes('Please set up a release process for the team'))
  assert.equal(ctx.prompts.filter((prompt) => prompt.includes('Task Planner')).length, 0)
  assert.equal(ctx.prompts.filter((prompt) => prompt.includes('Task Understanding and Requirements Clarification Expert')).length, 0)
  assert.equal(service.templates().some((item) => item.id === 'quick-3phase'), true)
})

test('M2 phase gate pauses, checklist blocks approval, edit + approve completes', async () => {
  const { service, agent } = setup(planPayload(), { planApproval: false })
  const decision = await service.planTask({
    sessionId: 'session-root',
    agent,
    task: 'Write a complete release process report',
    mode: 'force',
    templateId: 'quick-3phase',
  })
  const planId = decision.plan.planId
  const run = await service.runPlanFor({ sessionId: 'session-root', planId, agent, mode: 'wait' })
  assert.equal(run.state, 'gate-pending')
  const gated = service.store.load(planId)
  assert.equal(gated.pendingPhaseGateId, 'gate-review')
  assert.equal(gated.gates.find((gate) => gate.id === 'gate-review').state, 'pending')

  const blocked = await service.control({ sessionId: 'session-root', planId, agent, action: 'approve', decidedBy: 'ui' })
  assert.equal(blocked.ok, false)
  assert.match(blocked.note, /checklist/i)

  const revision = service.store.load(planId).revision
  const edited = await service.edit({
    planId,
    baseRevision: revision,
    actor: 'ui',
    ops: [{
      op: 'update',
      target: 'phase',
      id: 'review',
      value: { checklist: [{ text: 'Deliverable reviewed', required: true, checked: true }] },
    }],
  })
  assert.equal(edited.ok, true)
  const checked = service.store.load(planId)
  assert.equal(checked.phases.find((phase) => phase.id === 'review').checklist[0].checked, true)
  assert.equal(checked.revision, revision + 1)

  const approved = await service.control({ sessionId: 'session-root', planId, agent, action: 'approve', decidedBy: 'ui' })
  assert.equal(approved.ok, true)
  await settle(service, planId)
  const done = service.store.load(planId)
  assert.equal(done.state, 'done')
  assert.equal(done.pendingPhaseGateId, undefined)
  assert.equal(done.gates.find((gate) => gate.id === 'gate-review').state, 'approved')
})

test('M2 template id unknown is rejected without creating a plan', async () => {
  const { service, agent } = setup(planPayload(), {})
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'x', mode: 'force', templateId: 'no-such-template' })
  assert.equal(decision.decision, 'skip')
  assert.match(decision.note, /Template not found/i)
  assert.equal(service.currentPlanId('session-root'), null)
})

test('M2 save current plan as a user template and load it back', async () => {
  const { service, agent } = setup(planPayload(), {})
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Save-template test', mode: 'force' })
  const planId = decision.plan.planId
  const saved = service.saveTemplateFromPlan(planId, 'M1 Lifecycle Test Template')
  assert.equal(saved.ok, true)
  const file = join(userTemplatesDir(), 'm1-lifecycle-test-template.json')
  assert.equal(existsSync(file), true)
  const loaded = getTemplate('m1-lifecycle-test-template')
  assert.ok(loaded)
  assert.ok(loaded.phases.length >= 1)
  assert.ok(loaded.packages.length >= 1)
  try {
    unlinkSync(file)
  } catch {
    // ignore cleanup failure
  }
})

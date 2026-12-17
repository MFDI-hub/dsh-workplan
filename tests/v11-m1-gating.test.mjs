// M1 opt-in activation, human approval gates, step mode, and legacy compatibility.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { WorkplanService10 } from '../lib/engine/service.js'
import { Store10 } from '../lib/engine/store.js'
import { resolveConfig } from '../lib/engine/config.js'
import { apply } from '../lib/engine/host.js'
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs'

function pkg(over = {}) {
  return {
    title: 'Write report',
    goal: 'Write a report',
    deliverable: 'out/final.md',
    readOnly: false,
    taskKind: 'doc',
    workload: 'medium',
    difficulty: 3,
    effort: 'high',
    effortWhy: 'needs synthesis',
    covers: ['R1'],
    mergeCovers: [],
    inputs: [],
    acceptance: [
      { text: 'report exists', check: { kind: 'file', path: 'out/final.md', minBytes: 10 } },
    ],
    quality: [],
    steps: ['write report'],
    dependsOn: [],
    lanes: [],
    ...over,
  }
}

function setup(json, config = {}, options = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'wp11-m1-'))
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
      if (plan && ['done', 'paused', 'blocked', 'cancelled'].includes(plan.state)) {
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

const complexTask = 'Please write a complete Beijing vs. Shanghai comparison report, covering data for both cities and producing the final report.'

test('M1 defaults: opt-in command mode, approval required, legacy auto alias', () => {
  const cfg = resolveConfig(undefined)
  assert.equal(cfg.trigger, 'command')
  assert.equal(cfg.autoTrigger, false)
  assert.equal(cfg.autoRun, false)
  assert.equal(cfg.planApproval, true)
  assert.equal(cfg.irreversibleApproval, true)
  assert.equal(resolveConfig({ autoTrigger: true }).trigger, 'auto')
  assert.equal(resolveConfig({ trigger: 'suggest' }).trigger, 'suggest')
  assert.equal(resolveConfig({ trigger: 'command', autoTrigger: true }).trigger, 'command')
})

test('M1 command mode never auto-plans normal messages; suggest mode only records a hint', async () => {
  const json = planPayload()
  const a = setup(json, {})
  const next = async () => ({ kind: 'enter', messages: [] })
  await a.service.onPreStep({ agent: a.agent, messages: [{ role: 'user', content: [{ type: 'text', text: complexTask }], source: { kind: 'user' } }] }, next)
  assert.equal(a.service.currentPlanId('session-root'), null)
  assert.equal(a.ctx.prompts.length, 0)

  const b = setup(json, { trigger: 'suggest' })
  await b.service.onPreStep({ agent: b.agent, messages: [{ role: 'user', content: [{ type: 'text', text: complexTask }], source: { kind: 'user' } }] }, next)
  assert.equal(b.service.currentPlanId('session-root'), null)
  assert.equal(b.service.suggestions().length, 1)
  assert.equal(b.ctx.prompts.length, 0)
})

test('M1 approval gate: new plan waits; run is refused; approve starts execution', async () => {
  const { ctx, service, agent } = setup(planPayload(), {})
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  assert.equal(decision.plan.state, 'awaiting-approval')
  assert.equal(decision.plan.approval.required, true)
  assert.equal(decision.plan.approval.state, 'pending')

  const refused = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })
  assert.equal(refused.state, 'awaiting-approval')
  assert.match(refused.summary, /approv/i)
  assert.equal(ctx.subagentRequests.length, 0)

  const approved = await service.control({ sessionId: 'session-root', planId: decision.plan.planId, agent, action: 'approve', decidedBy: 'command' })
  assert.equal(approved.ok, true)
  await settle(service, decision.plan.planId)
  const loaded = service.store.load(decision.plan.planId)
  assert.equal(loaded.state, 'done')
  assert.equal(loaded.approval.state, 'approved')
  assert.equal(loaded.approval.decidedBy, 'command')
  assert.ok(ctx.subagentRequests.length >= 1)
})

test('M1 reject records feedback, pauses the plan, and can be re-approved', async () => {
  const { service, agent } = setup(planPayload(), {})
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  const planId = decision.plan.planId
  const rejected = await service.control({ sessionId: 'session-root', planId, agent, action: 'reject', feedback: 'The scope is wrong', decidedBy: 'ui' })
  assert.equal(rejected.ok, true)
  assert.equal(rejected.state, 'paused')
  const afterReject = service.store.load(planId)
  assert.equal(afterReject.approval.state, 'rejected')
  assert.equal(afterReject.approval.feedback, 'The scope is wrong')

  const refused = await service.runPlanFor({ sessionId: 'session-root', planId, agent, mode: 'wait' })
  assert.equal(refused.state, 'paused')

  const approved = await service.control({ sessionId: 'session-root', planId, agent, action: 'approve', decidedBy: 'ui' })
  assert.equal(approved.ok, true)
  await settle(service, planId)
  assert.equal(service.store.load(planId).state, 'done')
})

test('M1 step mode runs one ready node then pauses; resume finishes the plan', async () => {
  const twoPackages = [
    pkg({ title: 'A', goal: 'Write A', deliverable: 'out/a.md', covers: ['R1'], acceptance: [{ text: 'A exists', check: { kind: 'file', path: 'out/a.md', minBytes: 10 } }] }),
    pkg({ title: 'B', goal: 'Write B', deliverable: 'out/b.md', covers: ['R1'], acceptance: [{ text: 'B exists', check: { kind: 'file', path: 'out/b.md', minBytes: 10 } }] }),
  ]
  const json = planPayload({ packages: twoPackages })
  const { ctx, service, agent } = setup(json, {})
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  const planId = decision.plan.planId
  const approved = await service.control({ sessionId: 'session-root', planId, agent, action: 'approve', autoResume: false, decidedBy: 'command' })
  assert.equal(approved.state, 'ready')
  assert.equal(ctx.subagentRequests.length, 0)

  const step = await service.control({ sessionId: 'session-root', planId, agent, action: 'step', decidedBy: 'command' })
  assert.equal(step.ok, true)
  await settle(service, planId)
  const paused = service.store.load(planId)
  assert.equal(paused.state, 'paused')
  assert.equal(paused.nodes.filter((node) => node.state === 'done').length, 1)
  assert.equal(ctx.subagentRequests.length, 1)

  const resumed = await service.control({ sessionId: 'session-root', planId, agent, action: 'resume', decidedBy: 'command' })
  assert.equal(resumed.ok, true)
  await settle(service, planId)
  assert.equal(service.store.load(planId).state, 'done')
})

test('M1 irreversible gate: max-effort node waits for per-node approval', async () => {
  const json = planPayload({ packages: [pkg({ effort: 'max', difficulty: 5, effortWhy: 'irreversible publish' })] })
  const { ctx, service, agent } = setup(json, { planApproval: false, irreversibleApproval: true })
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  const planId = decision.plan.planId
  assert.equal(decision.plan.state, 'ready')

  const firstRun = await service.runPlanFor({ sessionId: 'session-root', planId, agent, mode: 'wait' })
  assert.equal(firstRun.state, 'paused')
  const gated = service.store.load(planId)
  assert.equal(gated.pendingGateNodeId, 'P1')
  assert.equal(ctx.subagentRequests.length, 0)

  const approved = await service.control({ sessionId: 'session-root', planId, agent, action: 'approve', autoResume: false, decidedBy: 'ui' })
  assert.equal(approved.ok, true)
  const afterApprove = service.store.load(planId)
  assert.equal(afterApprove.pendingGateNodeId, undefined)
  assert.ok(afterApprove.approvedGateNodes.includes('P1'))
  const finalRun = await service.runPlanFor({ sessionId: 'session-root', planId, agent, mode: 'wait' })
  assert.equal(finalRun.state, 'done')
})

test('M1 legacy plan without approval loads pre-approved', async () => {
  const { service, agent } = setup(planPayload(), { planApproval: false })
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  const plan = decision.plan
  delete plan.approval
  service.store.save(plan)
  const loaded = new Store10(service.store.dir).load(plan.planId)
  assert.equal(loaded.approval.required, false)
  assert.equal(loaded.approval.state, 'approved')
  assert.deepEqual(loaded.approvedGateNodes, [])
  assert.ok(loaded.revision >= 1)
})

test('M1 /workplan command creates a gated plan and approve command marks it approved', async () => {
  const { service, agent } = setup(planPayload(), {})
  const created = await service.command(agent, 'Please write a complete report')
  assert.equal(created.kind, 'success')
  assert.match(created.text, /approv/i)
  const plan = service.store.load(service.currentPlanId('session-root'))
  assert.equal(plan.state, 'awaiting-approval')

  const approved = await service.command(agent, 'approve')
  assert.equal(approved.kind, 'success')
  await settle(service, plan.planId)
  const loaded = service.store.load(plan.planId)
  assert.equal(loaded.approval.state, 'approved')
  assert.equal(loaded.state, 'done')
})

test('M1 askApproval uses the native card; non-interactive hosts stay parked', async () => {
  const good = setup(planPayload(), {}, {
    ask: async () => ({ answers: [{ id: 'plan_approval', selected: ['Approve'], custom: '' }] }),
  })
  const decision = await good.service.planTask({ sessionId: 'session-root', agent: good.agent, task: complexTask, mode: 'force' })
  const approved = await good.service.askApproval({ sessionId: 'session-root', planId: decision.plan.planId, agent: good.agent })
  assert.equal(approved.approved, true)
  await settle(good.service, decision.plan.planId)
  assert.equal(good.service.store.load(decision.plan.planId).approval.state, 'approved')

  const offline = setup(planPayload(), {}, {
    ask: async () => { throw new Error('no user-questions answerer') },
  })
  const parked = await offline.service.planTask({ sessionId: 'session-root', agent: offline.agent, task: complexTask, mode: 'force' })
  const refused = await offline.service.askApproval({ sessionId: 'session-root', planId: parked.plan.planId, agent: offline.agent })
  assert.equal(refused.approved, false)
  assert.equal(offline.service.store.load(parked.plan.planId).state, 'awaiting-approval')
})

test('M1 host wiring registers /workplan and rewrites the prompt', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp11-m1-host-'))
  const ctx = fakeCtx(cwd, { planJson: planPayload() })
  const agent = makeAgent(cwd)
  let definition = null
  ctx.commands = {
    register(def) {
      definition = def
      return () => {}
    },
  }
  const service = apply(ctx, { planApproval: false })
  assert.ok(ctx.sections[0].text.includes('opt-in only'))
  assert.ok(ctx.sections[0].text.includes('awaiting-approval'))
  assert.equal(definition.name, 'workplan')
  const result = await definition.handler({ agent, rawInput: 'Write a report' })
  assert.equal(result.kind, 'success')
  assert.ok(service.currentPlanId('session-root'))
  const status = await definition.handler({ agent, rawInput: 'status' })
  assert.equal(status.kind, 'success')
  assert.match(status.text, /plan/i)
})

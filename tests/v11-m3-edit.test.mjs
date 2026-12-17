// M3: edit API (revisions, validation, locks, change log) and iteration.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { WorkplanService10 } from '../lib/engine/service.js'
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs'

function setup(json, config = {}, options = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'wp11-m3-'))
  const ctx = fakeCtx(cwd, { planJson: json, ...options })
  const agent = makeAgent(cwd)
  const originalGet = ctx.get.bind(ctx)
  ctx.get = (key) => key === 'agents'
    ? { get: (id) => (id === 'session-root' ? agent : undefined) }
    : originalGet(key)
  const service = new WorkplanService10(ctx, config, join(cwd, '.store'))
  return { cwd, ctx, service, agent }
}

const complexTask = 'Please write a complete comparative report on Beijing and Shanghai, covering data for both cities and producing a final report.'

test('M3 edit API updates plan/requirements/tasks/phases/budget/risks/acceptance and records a change log', async () => {
  const { service, agent } = setup(planPayload(), {})
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  const planId = decision.plan.planId
  const phaseId = decision.plan.phases[0].id
  assert.equal(decision.plan.revision, 1)

  const edited = await service.edit({
    planId,
    baseRevision: 1,
    actor: 'ui',
    ops: [
      { op: 'update', target: 'plan', value: { name: 'Renamed plan' } },
      { op: 'update', target: 'requirement', id: 'R1', value: { text: 'Updated requirement' } },
      { op: 'add', target: 'requirement', value: { id: 'R2', text: 'Second requirement', source: 'user' } },
      { op: 'update', target: 'package', id: 'P1', value: { goal: 'New goal', effort: 'max', covers: ['R1', 'R2'] } },
      { op: 'update', target: 'budget', value: { maxTokens: 300000 } },
      { op: 'add', target: 'risk', value: { text: 'Risk one', severity: 'high' } },
      { op: 'update', target: 'phase', id: phaseId, value: { exitGate: 'notify' } },
      { op: 'add', target: 'acceptance', nodeId: 'P1', value: { text: 'Extra check', check: { kind: 'file', path: 'out/final.md', minBytes: 5 } } },
    ],
  })
  assert.equal(edited.ok, true)
  assert.equal(edited.revision, 2)
  assert.equal(edited.changes.length, 8)
  const loaded = service.store.load(planId)
  assert.equal(loaded.name, 'Renamed plan')
  assert.equal(loaded.requirements.find((item) => item.id === 'R1').text, 'Updated requirement')
  assert.equal(loaded.requirements.find((item) => item.id === 'R2').text, 'Second requirement')
  const p1 = loaded.nodes.find((node) => node.id === 'P1')
  assert.equal(p1.goal, 'New goal')
  assert.equal(p1.effort, 'max')
  assert.deepEqual(p1.covers, ['R1', 'R2'])
  assert.equal(loaded.budget.maxTokens, 300000)
  assert.equal(loaded.risks.length, 1)
  assert.equal(loaded.phases.find((phase) => phase.id === phaseId).exitGate, 'notify')
  assert.ok(p1.acceptance.some((item) => item.text === 'Extra check'))
  assert.equal(loaded.revision, 2)
  assert.equal(loaded.changeLog.length, 1)
  assert.equal(loaded.changeLog[0].actor, 'ui')
  assert.equal(loaded.changeLog[0].revision, 2)
  assert.equal(loaded.changeLog[0].changes.length, 8)
})

test('M3 edit API enforces revisions, paths, coverage, and state locks', async () => {
  const { service, agent } = setup(planPayload(), {})
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  const planId = decision.plan.planId

  const stale = await service.edit({
    planId,
    baseRevision: 0,
    actor: 'ui',
    ops: [{ op: 'update', target: 'plan', value: { name: 'Stale' } }],
  })
  assert.equal(stale.ok, false)
  assert.equal(stale.status, 409)
  assert.equal(stale.code, 'STALE_REVISION')

  const badPath = await service.edit({
    planId,
    baseRevision: 1,
    actor: 'ui',
    ops: [{ op: 'update', target: 'package', id: 'P1', value: { deliverable: '../evil.md' } }],
  })
  assert.equal(badPath.ok, false)
  assert.equal(badPath.status, 400)
  assert.equal(service.store.load(planId).revision, 1)

  const badCoverage = await service.edit({
    planId,
    baseRevision: 1,
    actor: 'ui',
    ops: [{ op: 'update', target: 'package', id: 'P1', value: { covers: ['R9'] } }],
  })
  assert.equal(badCoverage.ok, false)
  assert.match(badCoverage.note, /does not exist|unknown requirement|nonexistent requirement|no such requirement/i)
  assert.equal(service.store.load(planId).revision, 1)

  const added = await service.edit({
    planId,
    baseRevision: 1,
    actor: 'ui',
    ops: [{ op: 'add', target: 'package', value: { title: 'Second', goal: 'Do second', deliverable: 'out/second.md' } }],
  })
  assert.equal(added.ok, true)
  assert.equal(added.revision, 2)
  const withSecond = service.store.load(planId)
  assert.equal(withSecond.nodes.length, 2)
  assert.ok(withSecond.nodes.some((node) => node.id === 'P2' && node.acceptance.length >= 1))

  const approved = await service.control({ sessionId: 'session-root', planId, agent, action: 'approve', autoResume: false, decidedBy: 'ui' })
  assert.equal(approved.ok, true)
  assert.equal(service.store.load(planId).state, 'ready')
  const locked = await service.edit({
    planId,
    baseRevision: 2,
    actor: 'ui',
    ops: [{ op: 'update', target: 'plan', value: { name: 'Too late' } }],
  })
  assert.equal(locked.ok, false)
  assert.equal(locked.status, 423)
  assert.equal(locked.code, 'PLAN_LOCKED')
})

test('M3 iteration creates a linked child plan reusing completed nodes and records feedback', async () => {
  const { cwd, service, agent } = setup(planPayload(), { planApproval: false })
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  const planId = decision.plan.planId
  const run = await service.runPlanFor({ sessionId: 'session-root', planId, agent, mode: 'wait' })
  assert.equal(run.state, 'done')
  assert.equal(service.store.load(planId).state, 'done')

  const commandResult = await service.command(agent, 'iterate add an execution summary')
  assert.equal(commandResult.kind, 'success')
  const childId = service.currentPlanId('session-root')
  assert.ok(childId && childId !== planId)
  const child = service.store.load(childId)
  assert.equal(child.parentPlanId, planId)
  assert.equal(child.feedback[0].text, 'add an execution summary')
  assert.equal(child.nodes.find((node) => node.id === 'P1').state, 'done')
  assert.equal(child.approval.state, 'approved')
  const lessons = join(cwd, '.store', 'lessons.jsonl')
  assert.equal(existsSync(lessons), true)
  assert.ok(readFileSync(lessons, 'utf8').includes('"kind":"iteration"'))
})

test('M3 command supports templates list and --template', async () => {
  const { service, agent } = setup(planPayload(), { planApproval: false })
  const listed = await service.command(agent, 'templates')
  assert.equal(listed.kind, 'success')
  assert.match(listed.text, /quick-3phase/)
  const created = await service.command(agent, 'Build the thing --template quick-3phase')
  assert.equal(created.kind, 'success')
  assert.match(created.text, /quick-3phase/)
  const plan = service.store.load(service.currentPlanId('session-root'))
  assert.equal(plan.templateId, 'quick-3phase')
  assert.ok(plan.phases.length >= 3)
})

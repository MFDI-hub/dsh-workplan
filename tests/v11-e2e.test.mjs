// 11.2 end-to-end: one planning pass → parallel lanes → deterministic merge → structured acceptance → done.
// Also verifies the key token-saving points: only one planning call and no old "lane planner" call.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { WorkplanService10 } from '../lib/engine/service.js'
import { apply } from '../lib/engine/host.js'
import { createWorkplanTools10 } from '../lib/engine/tools.js'
import { fakeCtx, makeAgent } from './v11-helpers.mjs'

const planJson = JSON.stringify({
  intent: 'Write a Beijing–Shanghai comparison report',
  requirements: [
    { id: 'R1', text: 'Cover Beijing data' },
    { id: 'R2', text: 'Cover Shanghai data' },
    { id: 'R3', text: 'Final report exists' },
  ],
  assumptions: ['Report is in Chinese'],
  questions: [],
  packages: [
    {
      title: 'Data and Report',
      goal: 'Collect data for both cities and write the report',
      deliverable: 'out/final.md',
      readOnly: false,
      taskKind: 'doc',
      workload: 'medium',
      difficulty: 3,
      effort: 'high',
      effortWhy: 'Requires synthesizing two data sets',
      covers: ['R1', 'R2', 'R3'],
      mergeCovers: ['R3'],
      inputs: [],
      acceptance: [
        { text: 'The final report exists and is non-empty', check: { kind: 'file', path: 'out/final.md', minBytes: 10 } },
        { text: 'Contains Beijing and Shanghai', check: { kind: 'contains', path: 'out/final.md', text: 'Beijing' } },
      ],
      quality: [],
      steps: ['Collect', 'Write'],
      dependsOn: [],
      lanes: [
        {
          title: 'Beijing data',
          goal: 'Collect Beijing data',
          deliverable: 'out/beijing.md',
          readOnly: false,
          taskKind: 'data',
          workload: 'small',
          difficulty: 2,
          effort: 'low',
          effortWhy: 'Single-city data',
          covers: ['R1'],
          inputs: [],
          acceptance: ['Beijing data complete'],
          quality: [],
          steps: ['Look up Beijing'],
          dependsOnLanes: [],
        },
        {
          title: 'Shanghai data',
          goal: 'Collect Shanghai data',
          deliverable: 'out/shanghai.md',
          readOnly: false,
          taskKind: 'data',
          workload: 'small',
          difficulty: 2,
          effort: 'low',
          effortWhy: 'Single-city data',
          covers: ['R2'],
          inputs: [],
          acceptance: ['Shanghai data complete'],
          quality: [],
          steps: ['Look up Shanghai'],
          dependsOnLanes: [],
        },
      ],
    },
  ],
})

function makeService(options = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'wp11-e2e-'))
  const ctx = fakeCtx(cwd, { planJson, ...options })
  const service = new WorkplanService10(ctx, { planApproval: false, ...(options.config ?? {}) }, options.dir ?? join(cwd, '.store'))
  return { cwd, ctx, service, agent: makeAgent(cwd) }
}

const complexTask = 'Please write a complete Beijing–Shanghai comparison report, covering data for both cities and producing the final report.'

test('End-to-end: one planning pass → 2 lanes → merge → structured acceptance → done', async () => {
  const { cwd, ctx, service, agent } = makeService()
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: complexTask, mode: 'force' })
  assert.equal(decision.decision, 'plan')
  assert.equal(decision.strategy, 'model')
  assert.deepEqual(
    decision.plan.nodes.map((node) => node.id),
    ['P1', 'L1.1', 'L1.2', 'M1'],
  )
  assert.equal(decision.plan.nodes.filter((node) => node.kind === 'lane').length, 2)

  const run = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })
  assert.equal(run.state, 'done')
  assert.equal(run.done, 3)
  assert.equal(run.total, 3)

  const final = readFileSync(join(cwd, 'out/final.md'), 'utf8')
  assert.match(final, /Beijing/)
  assert.match(final, /Shanghai/)

  const loaded = service.store.load(decision.plan.planId)
  const merge = loaded.nodes.find((node) => node.kind === 'merge')
  assert.equal(merge.verify.passed, true)
  assert.ok(merge.report.checks.some((check) => check.id === 'M2' && check.result === 'pass'))

  // Token savings: only 1 planning call, no old "lane planner" call, and no extra review for lanes
  assert.equal(ctx.prompts.filter((prompt) => prompt.includes('Task Planner')).length, 1)
  assert.equal(ctx.prompts.filter((prompt) => prompt.includes('lane planner')).length, 0)
  assert.equal(ctx.prompts.filter((prompt) => prompt.includes('You are an independent reviewer')).length, 0)
  // Phase 1 (1 call) + Phase 2 (1 call) + 2 subtasks = 4 requests; the ledger records it faithfully
  assert.equal(loaded.usage.requests, 4)

  // Each subtask carries its own reasoning tier and never inherits the parent agent's high
  const laneRequests = ctx.subagentRequests.filter((request) => String(request.label).includes('L1.'))
  assert.equal(laneRequests.length, 2)
  for (const request of laneRequests) {
    assert.equal(request.agentOptions.reasoningEffort, 'low')
  }
})

test('Tools: 7 tools (including proactive report and compatibility alias); plan returns lanes and per-task reasoning tiers', async () => {
  const { service, agent } = makeService()
  const tools = createWorkplanTools10(service)
  assert.equal(tools.length, 7)
  const planTool = tools.find((tool) => tool.name === 'dsh_workplan_plan')
  const result = await planTool.execute({ task: complexTask }, { agent })
  assert.equal(result.ok, true)
  assert.equal(result.packages.length, 1)
  assert.equal(result.packages[0].effort, 'high')
  assert.equal(result.packages[0].lanes.length, 2)
  assert.equal(result.packages[0].lanes[0].effort, 'low')
  assert.deepEqual(result.requirements, [
    'R1 Cover Beijing data',
    'R2 Cover Shanghai data',
    'R3 Final report exists',
  ])
})

test('Host wiring: 4 routes, 7 tools, prompt section version 11.5.0', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp11-host-'))
  const ctx = fakeCtx(cwd)
  apply(ctx, { storeDir: join(cwd, '.store'), planApproval: false })
  assert.equal(ctx.registeredTools.length, 7)
  assert.equal(ctx.routes.length, 4)
  assert.deepEqual(
    ctx.routes.map((route) => route.path),
    ['/dsh-workplan/v11/plans', '/dsh-workplan/v11/control', '/dsh-workplan/v11/artifact', '/dsh-workplan/v11/plan'],
  )
  assert.equal(ctx.sections.length, 1)
  assert.equal(ctx.contexts.length, 1)
  assert.ok(ctx.sections[0].text.includes('dsh-workplan 11.5.0'))
  assert.equal(typeof ctx.preStep, 'function')
})

test('Auto trigger: approval does not create a plan; a complex task creates a plan (autoRun off to avoid background runs)', async () => {
  const { service, agent } = makeService({ config: { autoRun: false, trigger: 'auto' } })
  const next = async () => ({ kind: 'enter', messages: [] })
  await service.onPreStep(
    { agent, messages: [{ role: 'user', content: [{ type: 'text', text: 'approve execution' }], source: { kind: 'user' } }] },
    next,
  )
  assert.equal(service.currentPlanId('session-root'), null)

  await service.onPreStep(
    { agent, messages: [{ role: 'user', content: [{ type: 'text', text: complexTask }], source: { kind: 'user' } }] },
    next,
  )
  assert.ok(service.currentPlanId('session-root'))
})

test('Auto trigger: does not jump in when an active goal already exists', async () => {
  const { service, agent } = makeService({
    config: { autoRun: false, trigger: 'auto' },
    goals: { get: () => ({ phase: 'active' }) },
  })
  const next = async () => ({ kind: 'enter', messages: [] })
  await service.onPreStep(
    {
      agent,
      messages: [
        {
          role: 'user',
          content: [{ type: 'text', text: 'Why did you turn this follow-up into a plan again? Please explain that logic.' }],
          source: { kind: 'user' },
        },
      ],
    },
    next,
  )
  assert.equal(service.currentPlanId('session-root'), null)
})

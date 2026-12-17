// 11.1 real defect regressions: every pitfall seen in the old stock/congestion plans, pinned down one by one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import { WorkplanService10 } from '../lib/engine/service.js'
import { parsePlanPayload } from '../lib/engine/planner.js'
import { verifyNode } from '../lib/engine/verify.js'
import { fakeCtx, makeAgent } from './v11-helpers.mjs'

function serviceWith(planJson, options = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'wp11-reg-'))
  const ctx = fakeCtx(cwd, { planJson, ...options })
  const service = new WorkplanService10(ctx, { planApproval: false, ...(options.config ?? {}) }, join(cwd, '.store'))
  return { cwd, ctx, service, agent: makeAgent(cwd) }
}

test('Regression: read-only package + structured file acceptance → automatically made writable during parsing, no longer "acceptance can never pass"', () => {
  const json = JSON.stringify({
    intent: 'Fetch data',
    requirements: [{ id: 'R1', text: 'Baseline data table file exists' }],
    packages: [
      {
        title: 'Fetch data',
        goal: 'Fetch historical data',
        deliverable: 'data/base.csv',
        readOnly: true,
        taskKind: 'data',
        workload: 'medium',
        difficulty: 3,
        effort: 'high',
        effortWhy: 'Needs data fetching',
        covers: ['R1'],
        inputs: [],
        acceptance: [{ text: 'File exists', check: { kind: 'file', path: 'data/base.csv', minBytes: 1 } }],
        quality: [],
        steps: [],
        dependsOn: [],
        lanes: [],
      },
    ],
  })
  const parsed = parsePlanPayload(json)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.value.packages[0].readOnly, false)
  assert.ok(parsed.value.warnings.some((item) => item.includes('read-only')))
})

test('Regression: subagent hits max-tokens but the submission JSON is complete → accepted normally, no full rerun', async () => {
  const planJson = JSON.stringify({
    intent: 'Write report',
    requirements: [{ id: 'R1', text: 'Final report exists' }],
    packages: [
      {
        title: 'Write report',
        goal: 'Write report',
        deliverable: 'out/final.md',
        readOnly: false,
        taskKind: 'doc',
        workload: 'small',
        difficulty: 2,
        effort: 'medium',
        effortWhy: 'Simple writing',
        covers: ['R1'],
        inputs: [],
        acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/final.md', minBytes: 1 } }],
        quality: [],
        steps: [],
        dependsOn: [],
        lanes: [],
      },
    ],
  })
  const { cwd, service, agent } = serviceWith(planJson, {
    subagent: async (brief) => {
      const deliverable = /\[Primary Artifact\]\n([^\n]+)/.exec(brief)?.[1]?.trim() ?? ''
      const nonce = /"nonce":"([A-F0-9]+)"/.exec(brief)?.[1] ?? ''
      const path = join(cwd, deliverable)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, 'Report body text, long enough.')
      return {
        output: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'done',
              summary: 'Done',
              checks: [{ id: 'A1', result: 'pass', evidence: 'Written' }],
              artifacts: [{ path: deliverable, bytes: statSync(path).size, sha256: null }],
              commands: [],
              facts: {},
              openQuestions: [],
              nonce,
            }),
          },
        ],
        stopReason: 'max-tokens',
      }
    },
  })
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Write a report', mode: 'force' })
  const run = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })
  assert.equal(run.state, 'done')
  const loaded = service.store.load(decision.plan.planId)
  assert.equal(loaded.nodes[0].attempts, 1)
  assert.equal(loaded.nodes[0].state, 'done')
})

test('Regression: user answers automatically become requirements and are added to coverage, not just written to notes', async () => {
  const planJson = JSON.stringify({
    intent: 'Write report',
    requirements: [{ id: 'R1', text: 'Final report exists' }],
    assumptions: [],
    questions: [{ id: 'q1', question: 'Which basis should the report use?', options: ['Latest basis'], default: 'Latest basis' }],
    packages: [
      {
        title: 'Write report',
        goal: 'Write report',
        deliverable: 'out/final.md',
        readOnly: false,
        taskKind: 'doc',
        workload: 'small',
        difficulty: 2,
        effort: 'medium',
        effortWhy: 'Simple writing',
        covers: ['R1'],
        inputs: [],
        acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/final.md', minBytes: 1 } }],
        quality: [],
        steps: [],
        dependsOn: [],
        lanes: [],
      },
    ],
  })
  const { service, agent } = serviceWith(planJson, {
    config: { autoRun: false, planApproval: false },
    ask: async () => ({ answers: [{ id: 'q1', selected: ['Latest basis'] }] }),
  })
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Write a report', mode: 'force' })
  assert.equal(decision.plan.state, 'awaiting-confirm')
  const asked = await service.askClarifications({
    sessionId: 'session-root',
    planId: decision.plan.planId,
    agent,
    autoRun: false,
  })
  assert.equal(asked.ok, true)
  const loaded = service.store.load(decision.plan.planId)
  assert.ok(loaded.requirements.some((item) => item.source === 'answer'))
  const covered = new Set(loaded.nodes.flatMap((node) => node.covers ?? []))
  for (const requirement of loaded.requirements.filter((item) => item.source === 'answer')) {
    assert.ok(covered.has(requirement.id), `Answered requirement ${requirement.id} is not covered by any node`)
  }
})

test('Regression: 8 packages can be decomposed in one pass and all executed (adaptive scale)', async () => {
  const packages = Array.from({ length: 8 }, (_, index) => ({
    title: `Package ${index + 1}`,
    goal: `Complete part ${index + 1}`,
    deliverable: `out/p${index + 1}.md`,
    readOnly: false,
    taskKind: 'doc',
    workload: 'small',
    difficulty: 2,
    effort: 'low',
    effortWhy: 'Independent small section',
    covers: [`R${index + 1}`],
    inputs: [],
    acceptance: [
      { text: 'File exists', check: { kind: 'file', path: `out/p${index + 1}.md`, minBytes: 1 } },
    ],
    quality: [],
    steps: [],
    dependsOn: [],
    lanes: [],
  }))
  const planJson = JSON.stringify({
    intent: 'Write 8 sections',
    requirements: packages.map((item, index) => ({ id: `R${index + 1}`, text: item.goal })),
    packages,
  })
  const { service, ctx, agent } = serviceWith(planJson)
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Write 8 sections of content', mode: 'force' })
  assert.equal(decision.plan.nodes.length, 8)
  const run = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })
  assert.equal(run.state, 'done')
  assert.equal(run.done, 8)
  assert.equal(ctx.prompts.filter((prompt) => prompt.includes('Task Planner')).length, 1)
})

test('Regression: structured acceptance passes but subagent wrote no checks, still counts as passed (plugin checks the files itself)', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp11-reg-v-'))
  mkdirSync(join(cwd, 'out'), { recursive: true })
  writeFileSync(join(cwd, 'out/final.md'), 'Sufficiently long body')
  const node = {
    id: 'P1',
    kind: 'package',
    parentId: null,
    title: 'Write',
    goal: 'Write',
    inputs: [],
    deliverable: 'out/final.md',
    acceptance: [{ id: 'A1', text: 'Exists', check: { kind: 'file', path: 'out/final.md', minBytes: 1 } }],
    quality: [],
    dependsOn: [],
    readOnly: false,
    workload: 'small',
    taskKind: 'doc',
    steps: [],
    effort: 'low',
    effortReason: '',
    effortSource: 'model',
    budget: { maxTokens: 1000, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
    state: 'judging',
    attempts: 1,
    repairs: 0,
    startedAt: null,
    finishedAt: null,
    report: null,
    verify: null,
    failure: null,
    nonce: 'N',
  }
  const outcome = verifyNode(
    node,
    {
      status: 'done',
      summary: 'Done',
      checks: [],
      artifacts: [],
      commands: [],
      openQuestions: [],
      question: null,
      options: [],
    },
    { cwd },
  )
  assert.equal(outcome.passed, true)
  assert.equal(outcome.checks[0].result, 'pass')
})

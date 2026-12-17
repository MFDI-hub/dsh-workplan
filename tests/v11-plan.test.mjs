// 11.1 Plan factory: materializes all packages + lanes + merges in one pass, requirement-coverage fallback, budget allocated by cost.
import test from 'node:test'
import assert from 'node:assert/strict'

import { createPlan10, executableNodes, refreshReady } from '../lib/engine/plan.js'

const triage = { kind: 'complex', confidence: 0.9, reason: 'test', source: 'rule' }

function base(overrides = {}) {
  return {
    title: 'Package',
    goal: 'Goal',
    inputs: [],
    deliverable: 'out/final.md',
    acceptance: [{ id: '', text: 'File exists' }],
    quality: [],
    readOnly: false,
    workload: 'medium',
    taskKind: 'doc',
    difficulty: 3,
    effort: 'high',
    effortReason: 'Test',
    covers: ['R1'],
    steps: ['One step'],
    dependsOnLanes: [],
    ...overrides,
  }
}

function lane(overrides = {}) {
  return base({
    title: 'Slice',
    deliverable: 'out/lane.md',
    covers: ['R1'],
    acceptance: ['Slice complete'],
    ...overrides,
  })
}

function pkg(overrides = {}) {
  return {
    ...base(),
    dependsOn: [],
    mergeCovers: [],
    lanes: [],
    ...overrides,
  }
}

function requirements(...texts) {
  return texts.map((text, index) => ({ id: `R${index + 1}`, text, source: 'user' }))
}

function create(packages, reqs = requirements('Final report exists')) {
  return createPlan10({
    task: 'Test task',
    sessionId: 's',
    cwd: '/tmp',
    packages,
    requirements: reqs,
    triage,
    budget: { maxTokens: 100_000, reserveTokens: 10_000 },
  })
}

test('Creating a plan: 1 package is valid; the auto graph stays within budget', () => {
  const plan = create([pkg()])
  assert.equal(plan.nodes.length, 1)
  assert.equal(plan.state, 'ready')
  assert.ok(plan.budget.maxNodes >= 1)
})

test('Creating a plan: when lanes cover every requirement, all P/L/M node kinds are materialized in one pass', () => {
  const plan = create(
    [
      pkg({
        covers: ['R1', 'R2'],
        mergeCovers: ['R2'],
        lanes: [
          lane({ title: 'A', deliverable: 'out/a.md', covers: ['R1'] }),
          lane({ title: 'B', deliverable: 'out/b.md', covers: ['R1'] }),
        ],
      }),
    ],
    requirements('Final report exists', 'Data sources are traceable'),
  )
  assert.deepEqual(
    plan.nodes.map((node) => node.kind),
    ['package', 'lane', 'lane', 'merge'],
  )
  const packageNode = plan.nodes[0]
  assert.equal(packageNode.state, 'expanding')
  assert.equal(packageNode.laneIds.length, 2)
  assert.equal(packageNode.mergeId, 'M1')
  const merge = plan.nodes.find((node) => node.kind === 'merge')
  assert.deepEqual(merge.covers, ['R2'])
  assert.equal(executableNodes(plan).length, 2)
})

test('Creating a plan: when a lane misses a requirement, it is deterministically added to the last lane and final acceptance (no extra model call)', () => {
  const plan = create(
    [
      pkg({
        covers: ['R1', 'R2'],
        lanes: [
          lane({ title: 'A', deliverable: 'out/a.md', covers: ['R1'] }),
          lane({ title: 'B', deliverable: 'out/b.md', covers: ['R1'] }),
        ],
      }),
    ],
    requirements('Final report exists', 'Must include a risk warning'),
  )
  assert.equal(plan.nodes.length, 4)
  const lastLane = plan.nodes.find((node) => node.id === 'L1.2')
  const merge = plan.nodes.find((node) => node.kind === 'merge')
  assert.ok(lastLane.covers.includes('R2'))
  assert.ok(merge.covers.includes('R2'))
  assert.ok(plan.notes.some((note) => note.includes('not covered by any lane')))
})

test('Creating a plan: requirements the model missed are added to the last package without extra packages or extra model calls', () => {
  const plan = create(
    [pkg({ covers: ['R1'] })],
    requirements('Final report exists', '必须包含"risk warning"'),
  )
  assert.equal(plan.nodes.length, 1)
  const packageNode = plan.nodes[0]
  assert.ok(packageNode.covers.includes('R2'))
  const added = packageNode.acceptance.find((item) => item.text.includes('risk warning'))
  assert.equal(added.check.kind, 'contains')
  assert.equal(added.check.text, 'risk warning')
  assert.ok(plan.notes.some((note) => note.includes('missed')))
})

test('Creating a plan: the budget follows estimated cost, not equal splits', () => {
  const plan = create([
    pkg({ title: 'Small', deliverable: 'out/a.md', workload: 'small', acceptance: ['Done'] }),
    pkg({ title: 'Large', deliverable: 'out/b.md', workload: 'large', acceptance: ['Done', 'Includes sources', 'Includes conclusions'] }),
  ])
  const [small, large] = plan.nodes
  assert.ok(large.budget.maxTokens > small.budget.maxTokens)
})

test('refreshReady: ready only after all dependencies are done', () => {
  const plan = create([
    pkg({ title: 'A', deliverable: 'out/a.md' }),
    pkg({ title: 'B', deliverable: 'out/b.md', dependsOn: [1] }),
  ])
  assert.equal(plan.nodes[0].state, 'ready')
  assert.notEqual(plan.nodes[1].state, 'ready')
  plan.nodes[0].state = 'done'
  refreshReady(plan)
  assert.equal(plan.nodes[1].state, 'ready')
})

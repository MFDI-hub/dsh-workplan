import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { WorkplanService10 } from '../lib/engine/service.js'
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs'

test('smart planning tasks carry the full eight-phase lifecycle in order', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-full-lifecycle-'))
  const ctx = fakeCtx(cwd, { planJson: planPayload() })
  const agent = makeAgent(cwd)
  const service = new WorkplanService10(ctx, { planApproval: false }, join(cwd, '.store'))
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Write a report', mode: 'force' })
  assert.ok(decision.plan)
  assert.deepEqual(
    decision.plan.phases.map((phase) => phase.kind),
    ['requirements', 'planning', 'design', 'implementation', 'testing', 'deployment', 'maintenance', 'review'],
  )
  assert.equal(decision.plan.phases[0].name, 'Requirements')
  assert.equal(decision.plan.phases[7].name, 'Review & iteration')
  assert.ok(decision.plan.gates.length >= 8)
  const implementation = decision.plan.phases.find((phase) => phase.kind === 'implementation')
  assert.ok(implementation)
  assert.ok(decision.plan.nodes.length > 0)
  assert.ok(decision.plan.nodes.every((node) => node.phaseId === implementation.id))
})

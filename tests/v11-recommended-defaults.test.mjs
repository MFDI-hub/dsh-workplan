import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { WorkplanService10 } from '../lib/engine/service.js'
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs'

test('useRecommendedDefaults answers pending clarifying questions with defaults and clears the block', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-defaults-'))
  const ctx = fakeCtx(cwd, { planJson: planPayload() })
  const agent = makeAgent(cwd)
  const service = new WorkplanService10(ctx, { planApproval: false }, join(cwd, '.store'))
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Build a complete report', mode: 'force' })
  assert.ok(decision.plan)
  const plan = decision.plan
  plan.state = 'awaiting-confirm'
  plan.blueprintPending = false
  plan.pendingQuestions = ['How deep should it go?']
  plan.clarification = [{ id: 'q1', question: 'How deep should it go?', options: ['Quick', 'Deep'], default: 'Quick' }]
  service.store.save(plan)

  const out = await service.useRecommendedDefaults({ sessionId: 'session-root', planId: plan.planId, agent })
  assert.equal(out.ok, true)
  const updated = service.store.load(plan.planId)
  assert.equal(updated.pendingQuestions.length, 0)
  assert.ok(updated.answers.some((item) => item.id === 'q1' && item.answer === 'Quick'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { WorkplanService10 } from '../lib/engine/service.js'
import { judgeNode } from '../lib/engine/judge.js'
import { callModel10 } from '../lib/engine/model.js'
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs'

function captureSessionIds(ctx) {
  const seen = []
  const original = ctx.llm.stream.bind(ctx.llm)
  ctx.llm.stream = (request) => {
    seen.push(request.sessionId)
    return original(request)
  }
  return { seen, restore: () => { ctx.llm.stream = original }, original }
}

test('planTask forwards the conversation session id to every model request', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-llm-session-'))
  try {
    const ctx = fakeCtx(cwd, { planJson: planPayload() })
    const { seen } = captureSessionIds(ctx)
    const service = new WorkplanService10(ctx, { planApproval: false }, join(cwd, '.store'))
    const agent = makeAgent(cwd)
    const decision = await service.planTask({
      sessionId: 'session-root',
      agent,
      task: 'Write a short report',
      mode: 'force',
    })
    assert.ok(decision.plan)
    assert.ok(seen.length > 0, 'planning must have called the model')
    assert.ok(seen.every((id) => id === 'session-root'), 'each model request must carry the conversation session id for provider routing')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('a truncated JSON blueprint escalates the output budget past 16k instead of failing at the old ceiling', async () => {
  const seen = []
  const ctx = {
    llm: {
      stream(request) {
        seen.push(request.maxTokens)
        return (async function* () {
          if (request.maxTokens < 32768) {
            yield { type: 'finish', reason: { kind: 'max-tokens' } }
            return
          }
          yield { type: 'text-delta', index: 0, text: '{"ok":true}' }
          yield { type: 'finish', reason: { kind: 'stop' } }
        })()
      },
    },
  }
  const result = await callModel10({
    ctx,
    selection: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
    prompt: 'Return the plan JSON',
    purpose: 'test',
    expectJson: true,
    maxTokens: 8192,
  })
  assert.equal(result.ok, true)
  assert.deepEqual(seen, [8192, 16384, 32768])
  assert.equal(result.requests, 3)
})

test('the independent judge also forwards the conversation session id', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-judge-session-'))
  try {
    const ctx = fakeCtx(cwd)
    const { seen } = captureSessionIds(ctx)
    const agent = makeAgent(cwd)
    const node = {
      id: 'P1',
      kind: 'package',
      title: 'Write the report',
      goal: 'Write the report',
      deliverable: 'out/report.md',
      acceptance: [],
      artifacts: [],
    }
    const report = {
      status: 'done',
      summary: 'Report written',
      checks: [],
      artifacts: [],
      commands: [],
      openQuestions: [],
      question: null,
      options: [],
    }
    const verdict = await judgeNode({ ctx, agent, cwd }, node, report)
    assert.ok(verdict)
    assert.ok(seen.length > 0)
    assert.equal(seen[0], 'session-root')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('a new task created from the panel can attach to the most recent live conversation even when no plan exists yet', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-recent-session-'))
  try {
    const ctx = fakeCtx(cwd)
    const agent = makeAgent(cwd)
    const liveAgents = new Map([['session-root', agent]])
    const originalGet = ctx.get
    ctx.get = (key) => (key === 'agents' ? { get: (id) => liveAgents.get(id) } : originalGet(key))
    const service = new WorkplanService10(ctx, { planApproval: false }, join(cwd, '.store'))
    assert.equal(service.currentOnlineSession(), '')
    service.onAgentCreated({ agent })
    assert.equal(service.currentOnlineSession(), 'session-root')
    liveAgents.clear()
    assert.equal(service.currentOnlineSession(), '', 'a closed conversation must not be chosen')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('dsh_workplan_run retries a pending blueprint from saved answers and then respects approval', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-run-retry-'))
  try {
    const question = {
      id: 'q1',
      question: 'Which format should the report use?',
      whyMatters: 'Format changes the deliverable.',
      options: ['Markdown (Recommended)', 'HTML'],
      default: 'Markdown (Recommended)',
    }
    const ctx = fakeCtx(cwd, {
      understandJson: JSON.stringify({
        intent: 'Write a report',
        understanding: 'The user wants a report in a chosen format.',
        assumptions: [],
        questions: [question],
      }),
      planJson: planPayload(),
    })
    const service = new WorkplanService10(ctx, { planApproval: true }, join(cwd, '.store'))
    const agent = makeAgent(cwd)
    const decision = await service.planTask({
      sessionId: 'session-root',
      agent,
      task: 'Write a report and let me choose its format',
      mode: 'force',
    })
    assert.ok(decision.plan)
    assert.equal(decision.plan.blueprintPending, true)

    const original = ctx.llm.stream.bind(ctx.llm)
    ctx.llm.stream = () => {
      throw new Error('provider unavailable')
    }
    const failed = await service.askClarifications({
      sessionId: 'session-root',
      planId: decision.plan.planId,
      agent,
      autoRun: false,
      presetAnswers: [{ id: 'q1', question: question.question, answer: 'Markdown (Recommended)' }],
    })
    assert.equal(failed.ok, false)
    ctx.llm.stream = original
    assert.match(service.notice('session-root'), /retry blueprint/i, 'the chat notice must tell the agent how to recover')

    const run = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })
    assert.match(run.summary, /approval/i)
    const saved = service.store.load(decision.plan.planId)
    assert.equal(saved.blueprintPending, false, 'run must build the blueprint instead of throwing not-ready')
    assert.equal(saved.state, 'awaiting-approval')
    assert.ok(saved.nodes.length > 0)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('a failed blueprint keeps the answers, clears the questions, and Build plan retries without duplicates', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-retry-blueprint-'))
  try {
    const question = {
      id: 'q1',
      question: 'Which format should the report use?',
      whyMatters: 'Format changes the deliverable.',
      options: ['Markdown (Recommended)', 'HTML'],
      default: 'Markdown (Recommended)',
    }
    const ctx = fakeCtx(cwd, {
      understandJson: JSON.stringify({
        intent: 'Write a report',
        understanding: 'The user wants a report in a chosen format.',
        assumptions: [],
        questions: [question],
      }),
      planJson: planPayload(),
    })
    const service = new WorkplanService10(ctx, { planApproval: false }, join(cwd, '.store'))
    const agent = makeAgent(cwd)
    const decision = await service.planTask({
      sessionId: 'session-root',
      agent,
      task: 'Write a report and let me choose its format',
      mode: 'force',
    })
    assert.ok(decision.plan)
    assert.equal(decision.plan.blueprintPending, true)
    assert.equal(decision.plan.pendingQuestions.length, 1)

    const original = ctx.llm.stream.bind(ctx.llm)
    ctx.llm.stream = () => {
      throw new Error('provider unavailable')
    }
    const failed = await service.askClarifications({
      sessionId: 'session-root',
      planId: decision.plan.planId,
      agent,
      autoRun: false,
      presetAnswers: [{ id: 'q1', question: question.question, answer: 'Markdown (Recommended)' }],
    })
    assert.equal(failed.ok, false)
    const stuck = service.store.load(decision.plan.planId)
    assert.equal(stuck.blueprintPending, true)
    assert.equal(stuck.pendingQuestions.length, 0, 'answers must not make the panel ask the same questions again')
    assert.equal(stuck.answers.length, 1)
    assert.equal(stuck.notes.some((note) => /Build plan/.test(note)), true)
    assert.equal(stuck.task.split('[User confirmed, implement each item]').length - 1, 1, 'the confirmed answers block must not be duplicated')

    // Simulate an older plan that accumulated duplicate answers before this fix.
    stuck.answers.push({ ...stuck.answers[0], answer: 'Markdown (Recommended)' })
    stuck.answers.push({ ...stuck.answers[0], answer: 'Markdown (Recommended)' })
    service.store.save(stuck)

    ctx.llm.stream = original
    const retried = await service.retryBlueprint({ sessionId: 'session-root', planId: decision.plan.planId, agent })
    assert.equal(retried.ok, true)
    const ready = service.store.load(decision.plan.planId)
    assert.equal(ready.blueprintPending, false)
    assert.equal(ready.pendingQuestions.length, 0)
    assert.equal(ready.answers.length, 1, 'retries must not duplicate the stored answers')
    assert.ok(ready.nodes.length > 0)
    assert.equal(ready.state, 'ready')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

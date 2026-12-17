// 11.1 Reasoning effort selection: five-level semantics, real model level mapping, risk floor, and repair escalation.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  applyEffort,
  decideEffort,
  escalate,
  familyLevels,
  mapLevel,
  resolveSupportedLevels,
  riskFloorOf,
} from '../lib/engine/effort.js'

function node(overrides = {}) {
  return {
    title: 'Write a report',
    goal: 'Write a report',
    deliverable: 'out/report.md',
    inputs: [],
    acceptance: [],
    quality: [],
    dependsOn: [],
    readOnly: false,
    workload: 'medium',
    taskKind: 'doc',
    steps: [],
    effort: 'low',
    effortReason: '',
    effortSource: 'model',
    budget: { maxTokens: 1000, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
    state: 'pending',
    attempts: 0,
    repairs: 0,
    startedAt: null,
    finishedAt: null,
    report: null,
    verify: null,
    failure: null,
    nonce: 'X',
    ...overrides,
  }
}

test('Family fallback: DeepSeek has three levels, Qwen has three levels, generic models have five', () => {
  assert.deepEqual(familyLevels({ provider: 'deepseek', model: 'deepseek-v4' }), ['low', 'high', 'max'])
  assert.deepEqual(familyLevels({ provider: 'qwen', model: 'qwen4' }), ['low', 'medium', 'xhigh'])
  assert.deepEqual(familyLevels({ provider: 'openai', model: 'gpt-6' }), ['low', 'medium', 'high', 'xhigh', 'max'])
})

test('Real model levels take precedence: if the host reports only low/max, use low/max', async () => {
  const levels = await resolveSupportedLevels(
    { provider: 'custom', model: 'only-two' },
    { resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'low' }, { id: 'max' }] } }) },
  )
  assert.deepEqual(levels, ['low', 'max'])
})

test('When the host explicitly reports no reasoning levels, return an empty array instead of forcing a level', async () => {
  const levels = await resolveSupportedLevels(
    { provider: 'custom', model: 'no-reasoning' },
    { resolveModelInfo: async () => ({}) },
  )
  assert.deepEqual(levels, [])
})

test('Five-level mapping: medium maps to high on DeepSeek; on ties, prefer the higher level', () => {
  assert.equal(mapLevel('medium', ['low', 'high', 'max']), 'high')
  assert.equal(mapLevel('xhigh', ['low', 'medium', 'xhigh']), 'xhigh')
  assert.equal(mapLevel('max', ['low', 'high', 'max']), 'max')
  assert.equal(mapLevel('low', ['low', 'high', 'max']), 'low')
})

test('Risk floor only raises, never lowers: deletion/financial tasks force max, writing code is at least high', () => {
  assert.equal(riskFloorOf(node({ goal: 'Delete from the production database and clear all backups' })), 'max')
  assert.equal(riskFloorOf(node({ taskKind: 'code', goal: 'Refactor the core module' })), 'high')
  assert.equal(riskFloorOf(node({ goal: 'Organize a set of public materials' })), 'low')
  // "The report covers three cities" is content coverage, not an overwrite; it must not be misclassified as high risk
  assert.equal(riskFloorOf(node({ goal: 'The report covers Beijing, Shanghai, and Guangzhou' })), 'low')
  const decision = decideEffort(node({ goal: 'Delete from the production database' }), 'low')
  assert.equal(decision.level, 'max')
  assert.equal(decision.source, 'floor')
})

test('The model vote is respected: for a low-risk task, if the model chooses low, keep low', () => {
  const decision = decideEffort(node({ goal: 'Read a public article' }), 'low')
  assert.equal(decision.level, 'low')
  assert.equal(decision.source, 'model')
})

test('Repair escalation raises one level at a time and caps at max', () => {
  assert.equal(escalate('low'), 'medium')
  assert.equal(escalate('high'), 'xhigh')
  assert.equal(escalate('max'), 'max')
})

test('applyEffort writes the final level back to the node and keeps the reason', () => {
  const target = node({ goal: 'Delete from the production database', effortReason: 'The model thinks it is simple' })
  applyEffort(target, 'low')
  assert.equal(target.effort, 'max')
  assert.equal(target.effortSource, 'floor')
  assert.match(target.effortReason, /risk floor/i)
})

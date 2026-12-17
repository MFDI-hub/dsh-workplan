#!/usr/bin/env node
/**
 * [2.3.9][T3] Local self-test: LLM family detection + static reasoning-effort constraints (llm-rules.js).
 * Covers acceptance A1/A2/A3 + edge cases (case sensitivity, missing model, complexity mapping).
 * Usage: after npm run build, run node scripts/llm-rules-selftest.mjs
 */
import assert from 'node:assert/strict'
import {
  detectLlmType,
  getAllowedEffortLevels,
  allowedEffortsForModel,
  effortForComplexity,
  validateReasoningEffort,
  correctEffortForModel,
  LLM_REASONING_RULES_TEXT,
} from '../lib/llm-rules.js'

let passed = 0
const t = (name, fn) => {
  try {
    fn()
    passed += 1
    console.log(`PASS ${name}`)
  } catch (error) {
    console.error(`FAIL ${name}: ${error?.message ?? error}`)
    process.exitCode = 1
  }
}

// A1: models starting with qwen ⇒ allowed set is exactly {low,medium,xhigh}, without high/max
t('A1 qwen3.8 → {low,medium,xhigh}', () => {
  assert.equal(detectLlmType('qwen3.8'), 'qwen')
  const allowed = getAllowedEffortLevels('qwen')
  assert.deepEqual([...allowed].sort(), ['low', 'medium', 'xhigh'])
  assert.equal(allowed.includes('high'), false)
  assert.equal(allowed.includes('max'), false)
  assert.deepEqual([...allowedEffortsForModel('qwen3.8')].sort(), ['low', 'medium', 'xhigh'])
})

// A2: non-qwen models ⇒ allowed set is exactly {low,high,max}, without medium/xhigh
t('A2 gpt-4o → {low,high,max}', () => {
  assert.equal(detectLlmType('gpt-4o'), 'other')
  const allowed = allowedEffortsForModel('gpt-4o')
  assert.deepEqual([...allowed].sort(), ['high', 'low', 'max'])
  assert.equal(allowed.includes('medium'), false)
  assert.equal(allowed.includes('xhigh'), false)
})

// A2b: spot-check other non-qwen families (claude/deepseek/kimi etc.)
t('A2b claude-sonnet/deepseek-v3/kimi-k2 → non-qwen set', () => {
  for (const id of ['claude-sonnet-4-5', 'deepseek-v3', 'kimi-k2', 'GLM-4.6']) {
    assert.equal(detectLlmType(id), 'other', id)
    assert.deepEqual([...allowedEffortsForModel(id)].sort(), ['high', 'low', 'max'], id)
  }
})

// A3: out-of-set levels ⇒ a clear error message (validation track) + automatic downgrade correction (correction track)
t('A3 validate returns a clear error message', () => {
  const bad = validateReasoningEffort('max', allowedEffortsForModel('qwen3.8'))
  assert.equal(bad.ok, false)
  assert.match(bad.error, /qwen/)
  assert.match(bad.error, /low, medium, xhigh/)
  const good = validateReasoningEffort('medium', allowedEffortsForModel('qwen3.8'))
  assert.equal(good.ok, true)
})

t('A3 correct auto-downgrades (steps down by strength, never throws)', () => {
  // max/high outside the qwen set → downgrade to xhigh/medium; values inside the set stay as-is
  assert.deepEqual(
    (({ effort, adjusted }) => ({ effort, adjusted }))(correctEffortForModel('max', 'qwen3.8')),
    { effort: 'xhigh', adjusted: true },
  )
  assert.deepEqual(
    (({ effort, adjusted }) => ({ effort, adjusted }))(correctEffortForModel('high', 'qwen3.8')),
    { effort: 'medium', adjusted: true },
  )
  assert.deepEqual(
    (({ effort, adjusted }) => ({ effort, adjusted }))(correctEffortForModel('xhigh', 'qwen3.8')),
    { effort: 'xhigh', adjusted: false },
  )
  // xhigh/medium outside the non-qwen set → downgrade to high/low
  assert.deepEqual(
    (({ effort, adjusted }) => ({ effort, adjusted }))(correctEffortForModel('xhigh', 'gpt-4o')),
    { effort: 'high', adjusted: true },
  )
  assert.deepEqual(
    (({ effort, adjusted }) => ({ effort, adjusted }))(correctEffortForModel('medium', 'gpt-4o')),
    { effort: 'low', adjusted: true },
  )
  assert.deepEqual(
    (({ effort, adjusted }) => ({ effort, adjusted }))(correctEffortForModel('max', 'gpt-4o')),
    { effort: 'max', adjusted: false },
  )
})

// Edge: case-insensitive + whitespace tolerant (user wording: "starts with the letters qwen")
t('Edge: Qwen prefix and whitespace/case', () => {
  assert.equal(detectLlmType('Qwen3.8'), 'qwen')
  assert.equal(detectLlmType('  QWEN-max  '), 'qwen')
  assert.equal(detectLlmType('notqwen-1'), 'other') // not at the start, so it does not count
})

// Edge: missing model name ⇒ null = no static constraint (avoid tightening out of thin air)
t('Edge: missing model name → null means no constraint', () => {
  assert.equal(detectLlmType(undefined), null)
  assert.equal(detectLlmType(''), null)
  assert.equal(allowedEffortsForModel(null), null)
  const c = correctEffortForModel('xhigh', null)
  assert.equal(c.adjusted, false)
  assert.equal(c.effort, 'xhigh')
})

// Requirement 1/2 complexity mapping (light=low; qwen moderate=medium heavy=xhigh; non-qwen moderate=high heavy=max)
t('Complexity mapping', () => {
  assert.equal(effortForComplexity('qwen', 'light'), 'low')
  assert.equal(effortForComplexity('qwen', 'moderate'), 'medium')
  assert.equal(effortForComplexity('qwen', 'heavy'), 'xhigh')
  assert.equal(effortForComplexity('other', 'light'), 'low')
  assert.equal(effortForComplexity('other', 'moderate'), 'high')
  assert.equal(effortForComplexity('other', 'heavy'), 'max')
})

// Single source of truth for the guidance text (injected and referenced by T4)
t('Rules text includes low/medium/xhigh and low/high/max', () => {
  assert.match(LLM_REASONING_RULES_TEXT, /low、medium、xhigh/)
  assert.match(LLM_REASONING_RULES_TEXT, /low、high、max/)
})

console.log(`\n[T3 selftest] ${passed} cases, exit=${process.exitCode ?? 0}`)

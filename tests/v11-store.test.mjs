// 11.2 Legacy plan compatibility: plans still open despite missing fields, old effort levels, or old read-only contradictions.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Store10 } from '../lib/engine/store.js'

function oldPlan(overrides = {}) {
  return {
    schemaVersion: 11,
    planId: 'wp-old-0001',
    sessionId: 's-old',
    sourceMessageId: null,
    fingerprint: 'fp',
    cwd: '/tmp',
    task: 'Legacy task',
    intent: 'Legacy task',
    taskSummary: 'Legacy task',
    createdAt: 1,
    updatedAt: 1,
    state: 'blocked',
    nodes: [
      {
        id: 'P1',
        kind: 'package',
        parentId: null,
        title: 'Fetch data',
        goal: 'Fetch data',
        inputs: [],
        deliverable: 'Baseline data table (CSV format)',
        acceptance: [{ id: 'A1', text: 'Baseline data table file exists' }],
        quality: [],
        dependsOn: [],
        readOnly: true,
        workload: 'medium',
        taskKind: 'data',
        axis: 'dataset',
        expandPolicy: 'never',
        laneHints: [],
        effort: 'heavy',
        effortSource: 'rule',
        budget: { maxTokens: 1000, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
        state: 'blocked',
        attempts: 2,
        repairs: 2,
        startedAt: null,
        finishedAt: null,
        report: null,
        verify: null,
        failure: null,
        nonce: 'N',
      },
    ],
    budget: { maxNodes: 24, maxRequests: 40, maxTokens: 120000, reserveTokens: 18000 },
    usage: { requests: 1, inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, estimatedTokens: 0 },
    triage: { kind: 'complex', confidence: 0.8, reason: 'old', source: 'rule' },
    notes: [],
    pendingQuestions: [],
    degradation: null,
    decisions: [],
    effortMode: 'adaptive',
    qualityMode: 'balanced',
    economyMode: false,
    legacy: true,
    ...overrides,
  }
}

test('Legacy plan: backfill engineVersion/requirements/steps and map the old three levels to the new five', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wp11-store-'))
  mkdirSync(join(dir, 'plans'), { recursive: true })
  writeFileSync(join(dir, 'plans/wp-old-0001.json'), JSON.stringify(oldPlan()))
  const store = new Store10(dir)
  const plan = store.load('wp-old-0001')
  assert.ok(plan)
  assert.equal(plan.engineVersion, '11.5.0')
  assert.deepEqual(plan.requirements, [])
  assert.deepEqual(plan.nodes[0].steps, [])
  assert.equal(plan.nodes[0].effort, 'high')
})

test('Legacy plan: when read-only conflicts with a file-exists acceptance, automatically switch to writable on load', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wp11-store2-'))
  mkdirSync(join(dir, 'plans'), { recursive: true })
  writeFileSync(join(dir, 'plans/wp-old-0001.json'), JSON.stringify(oldPlan()))
  const store = new Store10(dir)
  const plan = store.load('wp-old-0001')
  assert.equal(plan.nodes[0].readOnly, false)
})

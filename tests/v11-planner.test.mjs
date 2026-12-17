// 11.1 plan parsing: adaptive package count, requirement coverage, read-only correction, structured acceptance, and mergeCovers.
import test from 'node:test'
import assert from 'node:assert/strict'

import { parsePlanPayload, preflightQuestions } from '../lib/engine/planner.js'

function packageOf(overrides = {}) {
  return {
    title: 'Package',
    goal: 'Goal',
    deliverable: 'out/a.md',
    readOnly: false,
    taskKind: 'doc',
    workload: 'medium',
    difficulty: 3,
    effort: 'high',
    effortWhy: 'Reason',
    covers: ['R1'],
    mergeCovers: [],
    inputs: [],
    acceptance: [{ text: 'File exists', check: { kind: 'file', path: 'out/a.md', minBytes: 1 } }],
    quality: [],
    steps: ['One step'],
    dependsOn: [],
    lanes: [],
    ...overrides,
  }
}

function payload(overrides = {}) {
  return JSON.stringify({
    intent: 'Goal',
    requirements: [{ id: 'R1', text: 'Final report exists' }],
    assumptions: [],
    questions: [],
    packages: [packageOf()],
    ...overrides,
  })
}

test('Parsing: 1 package is legal (no longer forces 3-6)', () => {
  const result = parsePlanPayload(payload())
  assert.equal(result.ok, true)
  assert.equal(result.value.packages.length, 1)
  assert.equal(result.value.requirements.length, 1)
  assert.equal(result.value.missingRequirements.length, 0)
})

test('Parsing: 8 packages are legal (the cap is a guardrail, not a fixed count)', () => {
  const packages = Array.from({ length: 8 }, (_, index) =>
    packageOf({ title: `Package ${index + 1}`, deliverable: `out/${index + 1}.md` }),
  )
  const result = parsePlanPayload(payload({ packages }))
  assert.equal(result.ok, true)
  assert.equal(result.value.packages.length, 8)
})

test('Parsing: a read-only package that declares a file artifact is automatically made writable and a warning is recorded', () => {
  const result = parsePlanPayload(payload({ packages: [packageOf({ readOnly: true })] }))
  assert.equal(result.ok, true)
  assert.equal(result.value.packages[0].readOnly, false)
  assert.ok(result.value.warnings.some((item) => /read[- ]?only/i.test(item)))
})

test('Parsing: when a requirement is not covered by any package, report missingRequirements', () => {
  const result = parsePlanPayload(
    payload({
      requirements: [
        { id: 'R1', text: 'Report exists' },
        { id: 'R2', text: 'Must include risk warnings' },
      ],
    }),
  )
  assert.equal(result.ok, true)
  assert.deepEqual(result.value.missingRequirements, ['R2'])
})

test('Parsing: an invalid path check degrades to human-readable acceptance instead of failing the whole plan', () => {
  const result = parsePlanPayload(
    payload({
      packages: [
        packageOf({
          acceptance: [{ text: 'Must not go out of bounds', check: { kind: 'file', path: '../secret.txt' } }],
        }),
      ],
    }),
  )
  assert.equal(result.ok, true)
  assert.equal(result.value.packages[0].acceptance[0].check, undefined)
  assert.ok(result.value.warnings.some((item) => /out of bounds|outside|escape|travers|invalid path/i.test(item)))
})

test('Parsing: mergeCovers is preserved and only recognizes known requirements', () => {
  const result = parsePlanPayload(
    payload({
      requirements: [
        { id: 'R1', text: 'Data' },
        { id: 'R2', text: 'Final report exists' },
      ],
      packages: [packageOf({ covers: ['R1'], mergeCovers: ['R2', 'R404'] })],
    }),
  )
  assert.equal(result.ok, true)
  assert.deepEqual(result.value.packages[0].mergeCovers, ['R2'])
})

test('Parsing: difficulty=5 with low effort is self-contradictory and is automatically raised to xhigh', () => {
  const result = parsePlanPayload(
    payload({ packages: [packageOf({ difficulty: 5, effort: 'low' })] }),
  )
  assert.equal(result.ok, true)
  assert.equal(result.value.packages[0].effort, 'xhigh')
  assert.ok(result.value.warnings.some((item) => item.includes('difficulty=5')))
})

test('Parsing: a trailing JSON array after the plan object does not turn the root into an array', () => {
  const result = parsePlanPayload(payload() + '\n\nQuestions to ignore: []')
  assert.equal(result.ok, true)
  assert.equal(result.value.packages.length, 1)
})

test('Parsing: a packages-only JSON array is accepted with requirements derived from the package titles', () => {
  const result = parsePlanPayload(JSON.stringify([
    packageOf({ covers: [], title: 'First package' }),
    packageOf({ covers: [], title: 'Second package', deliverable: 'out/b.md' }),
  ]))
  assert.equal(result.ok, true)
  assert.equal(result.value.packages.length, 2)
  assert.deepEqual(result.value.requirements.map((item) => item.id), ['R1', 'R2'])
  assert.ok(result.value.warnings.some((item) => item.includes('package array')))
})

test('Parsing: a plan wrapped in prose and a single-element array is unwrapped to the object root', () => {
  const result = parsePlanPayload('Here is the plan:\n```json\n[' + payload() + ']\n```\nDone.')
  assert.equal(result.ok, true)
  assert.equal(result.value.intent, 'Goal')
})

test('Preflight: only future dates + forecast semantics trigger a forecast-detail question; ordinary future tasks do not get extra questions forced on them', () => {
  const now = Date.UTC(2026, 11, 12)
  const forecast = preflightQuestions('Predict the trend for 2026-12-20', now)
  assert.ok(forecast.some((item) => item.id === 'preflight_forecast_depth'))
  const trip = preflightQuestions('Plan the itinerary for 2026-12-20', now)
  assert.ok(!trip.some((item) => item.id === 'preflight_forecast_depth'))
  assert.ok(trip.some((item) => item.id === 'preflight_future_route'))
})

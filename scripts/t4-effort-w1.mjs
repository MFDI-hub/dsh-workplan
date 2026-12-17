#!/usr/bin/env node
/**
 * T4 reasoning-effort clamping behavior check — W1 probe: when the model has no
 * reasoning metadata (empty list), the request lib/runtime.js runPlanner sends to ctx.llm.stream
 * must **not** contain the reasoningEffort field, and runPlanner must complete the whole validation
 * chain, return normally, and never throw.
 *
 * Mechanisms under test (lib/runtime.js build output):
 *   - lib/runtime.js:527     when `const efforts = info?.reasoning?.efforts;` is missing,
 *                            the capability list resolves to [] (empty array, lib/runtime.js:528-530).
 *   - lib/runtime.js:1093     runPlanner queries ctx.llm's capability surface before sending.
 *   - lib/runtime.js:1098-1102 with an empty list clampEffortToSupported returns undefined,
 *                            then `?? ''` normalizes it to '' (= do not send the field).
 *   - lib/runtime.js:1231-1238 the stream arguments use conditional spread `...(effectivePlannerEffort ? {...} : {})`:
 *                            reasoningEffort appears only when effectivePlannerEffort is non-empty.
 *   - lib/runtime.js:1246     validatePlan validates the model output.
 *   - lib/runtime.js:1261     validatePlanContext validates that the plan matches the user's original text.
 *
 * How to run (from the plugin repo root):
 *   cd plugins/dsh-workplan && node scripts/t4-effort-w1.mjs
 * Exit codes: 0 = all assertions pass; 1 = runPlanner threw or any assertion failed (errors and stacks
 *             are printed on failure; never adjust assertions to force a pass).
 *
 * Read-only constraint: the script does not modify src/, lib/, tests/, or any shared file; it only reads the build output and makes
 * one purely in-memory stub call.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/* ---------- 1. Environment isolation: must be done before importing/calling the code under test ---------- */

// An explicit override knob would hardcode the effort; this probe verifies "empty list ⇒ field absent", so clear it first.
delete process.env.DSH_WORKPLAN_PLANNER_REASONING_EFFORT
// Turn off the strict context gate: validatePlanContext still runs (auditor still runs) but does not
// block the plan on warnings; this is the rollback-switch usage already verified in tests/planner-effort-clamp.test.ts:181-190.
process.env.DSH_WORKPLAN_CONTEXT_GUARD = 'off'

/* ---------- 2. Locate and import the real build output lib/runtime.js ---------- */

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')
const runtimePath = path.join(repoRoot, 'lib', 'runtime.js')

assert.ok(
  fs.existsSync(runtimePath),
  `Build output not found: ${runtimePath} (run npm run build in the plugin repo root first)`,
)
console.log(`[probe] repoRoot   = ${repoRoot}`)
console.log(`[probe] runtime    = ${runtimePath}`)
console.log(`[probe] DSH_WORKPLAN_PLANNER_REASONING_EFFORT = ${JSON.stringify(process.env.DSH_WORKPLAN_PLANNER_REASONING_EFFORT)} (deleted)`)
console.log(`[probe] DSH_WORKPLAN_CONTEXT_GUARD = ${JSON.stringify(process.env.DSH_WORKPLAN_CONTEXT_GUARD)}`)

const runtime = await import(pathToFileURL(runtimePath).href)
assert.equal(typeof runtime.runPlanner, 'function', 'lib/runtime.js must export runPlanner')

/* ---------- 3. Minimal valid plan (reuses a fixture that already passes the validation chain) ---------- */

// Same source as tests/planner-effort-clamp.test.ts:116-158, guaranteeing it passes validatePlan +
// validatePlanContext without retries. Only originalRequest is replaced with the current task text.
function minimalPlan(taskText) {
  return {
    version: 1,
    title: 'Clamp test case',
    taskUnderstanding: {
      originalRequest: taskText,
      deliverable: 'Reproducible test result',
      successCriteria: ['Assertions produce output'],
      constraints: ['Do not modify existing tests'],
      knownFacts: ['The user reported UNSUPPORTED_REASONING_EFFORT'],
      unknowns: ['None'],
      assumptions: ['None'],
    },
    contradictions: {
      primary: { statement: 'The default effort does not match model capabilities', evidence: ['The host throws locally'], whyPrimary: 'Decomposition fails overall' },
      secondary: [],
      transformationConditions: [],
    },
    stages: [{
      id: 'S1',
      name: 'Verification',
      goal: 'Verify clamping',
      rationale: 'Regression case',
      checkpoint: 'Assertions pass',
      subtasks: [{
        id: 'T1',
        title: 'Run clamp regression',
        department: 'qa',
        role: 'Verification engineer',
        objective: 'Run the tests and record the results',
        method: ['Run node --test'],
        inputs: ['Test file'],
        outputs: ['Test output'],
        dependsOn: [],
        acceptance: ['All cases pass'],
        risk: 'None',
      }],
    }],
    risks: [],
    verification: [{ item: 'Tests pass', method: 'node --test', evidence: 'Output' }],
    practiceLoop: { plan: 'Write the case', do: 'Run tests', check: 'Verify assertions', act: 'Fix' },
  }
}

/* ---------- 4. Stub: empty reasoning metadata + capture stream arguments ---------- */

const taskText = 'Verify that the planner request omits reasoningEffort with an empty capability list'
const seen = []
const telemetry = {}

// provider/model is made unique with a timestamp + pid + random string: supportedEffortsCache is keyed by
// `${provider}/${model}` (lib/runtime.js:517), so a unique name guarantees this run always hits the source
// and reads the stub's "empty capability surface" without pollution from earlier caches in the same process.
// The model name starts with probe, classifyModelFamily classifies it as 'other' (not qwen), and the static
// default effort is high — so "field omitted" can only be explained by empty-list clamping, not by
// "no effort was ever requested".
const stamp = `${Date.now()}-${process.pid}-${Math.random().toString(16).slice(2, 8)}`
const provider = `probe-effort-w1-${stamp}`
const model = `probe-none-${stamp}`

const ctx = {
  llm: {
    // Return an empty object {}: resolveSupportedEfforts only reads info?.reasoning?.efforts
    // (lib/runtime.js:527), and {} is equivalent to { reasoning: { efforts: [] } } at runtime;
    // {} is closer to the real shape where the model capability surface never declares reasoning, and fabricates no effort.
    async resolveModelInfo(p, m) {
      console.log(`[probe] resolveModelInfo(${JSON.stringify(p)}, ${JSON.stringify(m)}) -> {}`)
      return {}
    },
    // Capture point: at lib/runtime.js:1231 runPlanner passes the final request body as the only argument to
    // ctx.llm.stream(options). Saving that object reference before returning the async generator captures the final
    // request body itself (with all assembled keys), without intercepting the network or host.
    stream(options) {
      seen.push(options)
      const json = JSON.stringify(minimalPlan(taskText))
      async function* gen() {
        yield { type: 'text-delta', text: json }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
      return { [Symbol.asyncIterator]: () => gen() }
    },
  },
}

/* ---------- 5. Main assertions ---------- */

let plan
try {
  plan = await runtime.runPlanner(ctx, {
    taskText,
    cwd: '/tmp',
    sessionId: `session-t4-effort-w1-${stamp}`,
    modelSelection: { provider, model },
    signal: new AbortController().signal,
    conversationContext: '',
    budget: {},
    sourceMessageIds: [],
    telemetry,
  })
  console.log('[probe] ✅ runPlanner did not throw (the full validatePlan + validatePlanContext chain completed)')
} catch (error) {
  console.error('[probe] ❌ runPlanner threw; the empty-list path did not complete:')
  console.error(error instanceof Error ? (error.stack ?? error.message) : error)
  process.exit(1)
}

assert.ok(plan, 'runPlanner must return a plan object, not degrade to empty')
console.log(`[probe] returned plan: title=${JSON.stringify(plan.title)}, subtask count=${plan.stages?.[0]?.subtasks?.length ?? 0}`)
console.log(`[probe] telemetry.reasoningEffort=${JSON.stringify(telemetry.reasoningEffort)}, source=${JSON.stringify(telemetry.reasoningEffortSource)}`)

assert.equal(seen.length, 1, `ctx.llm.stream must be called exactly once; actual: ${seen.length}`)
const options = seen[0]
const optionKeys = Object.keys(options)
console.log(`[probe] stream options key list (direct evidence): ${JSON.stringify(optionKeys)}`)
console.log(`[probe] 'reasoningEffort' in options = ${'reasoningEffort' in options}`)

// Core assertion: empty list ⇒ the field must be absent (not an undefined value, but the key itself absent).
assert.equal(
  'reasoningEffort' in options,
  false,
  'When the model has no reasoning metadata (empty list), reasoningEffort must be absent, but the key appeared',
)

console.log('\n=== T4 W1 probe passed: runPlanner did not throw, and the request body omits reasoningEffort ===')

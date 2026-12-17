// 11.2.0 targeted verification tests for the six core innovations
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { apply, toolAdmittedFor } from '../lib/host.js'
import { WorkplanService10 } from '../lib/engine/service.js'
import { createWorkplanTools10 } from '../lib/engine/tools.js'
import { readSessionTokenUsage } from '../lib/engine/executor.js'
import { parsePlanPayload, plannerPrompt, PLANNER_PROMPT } from '../lib/engine/planner.js'
import { riskFloorOf } from '../lib/engine/effort.js'
import { billed, Ledger10 } from '../lib/engine/ledger.js'
import { createPlan10 } from '../lib/engine/plan.js'
import { runPlan10 } from '../lib/engine/scheduler.js'
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs'

function makeNode(overrides = {}) {
  return {
    id: 'P1',
    kind: 'package',
    parentId: null,
    title: 'Task',
    goal: 'Goal',
    inputs: [],
    deliverable: 'out/result.md',
    acceptance: [{ id: 'A1', text: 'Exists', check: { kind: 'file', path: 'out/result.md', minBytes: 5 } }],
    quality: [],
    dependsOn: [],
    readOnly: false,
    workload: 'small',
    taskKind: 'data',
    steps: [],
    effort: 'low',
    effortReason: '',
    effortSource: 'model',
    budget: { maxTokens: 10000, reserveTokens: 0, reserved: 0, used: 0, estimated: 1000, requests: 0, cacheRead: 0, cacheWrite: 0 },
    state: 'pending',
    attempts: 0,
    repairs: 0,
    startedAt: null,
    finishedAt: null,
    report: null,
    verify: null,
    failure: null,
    nonce: 'ABCDEF1234',
    ...overrides,
  }
}

test('Innovation 1: Subagents proactively call dsh_workplan_report to submit + on-the-spot machine verification + in-place hot repair loop', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-report-'))
  const planJson = JSON.stringify({
    intent: 'Write a report containing keywords',
    requirements: [{ id: 'R1', text: 'Include the key conclusion' }],
    packages: [
      {
        title: 'Write the report',
        goal: 'Write a report that includes the key conclusion',
        deliverable: 'out/report.md',
        readOnly: false,
        taskKind: 'doc',
        workload: 'small',
        difficulty: 2,
        effort: 'low',
        effortWhy: 'Simple writing',
        covers: ['R1'],
        inputs: [],
        acceptance: [
          { text: 'Report exists', check: { kind: 'file', path: 'out/report.md', minBytes: 5 } },
          { text: 'Includes the core conclusion', check: { kind: 'contains', path: 'out/report.md', text: 'core conclusion' } },
        ],
        quality: [],
        steps: ['Write'],
        dependsOn: [],
        lanes: [],
      },
    ],
  })

  let reportTool = null
  let firstCall = null
  let secondCall = null
  const ctx = fakeCtx(cwd, {
    planJson,
    subagent: async (brief, request) => {
      const nonce = /nonce="([A-F0-9]+)"/.exec(brief)?.[1] ?? /"nonce":"([A-F0-9]+)"/.exec(brief)?.[1] ?? ''
      const childAgent = { id: 'child-1', session: { id: 'child-mock', header: { parentSession: request.parent.session.id, origin: 'subagent' } } }
      const targetPath = join(cwd, 'out/report.md')
      mkdirSync(dirname(targetPath), { recursive: true })

      // First submission: deliberately omit the "core conclusion" to verify the tool rejects the gap on the spot (without restarting)
      writeFileSync(targetPath, 'Draft content, but the keyword is missing.')
      firstCall = await reportTool.execute(
        {
          action: 'done',
          nonce,
          summary: 'Draft',
          checks: [{ id: 'A1', result: 'pass', evidence: 'Written' }],
          artifacts: [{ path: 'out/report.md', bytes: statSync(targetPath).size }],
        },
        { agent: childAgent },
      )

      // In-place hot repair: fill the gap directly, then call dsh_workplan_report again
      writeFileSync(targetPath, 'Complete content: includes the core conclusion.')
      secondCall = await reportTool.execute(
        {
          action: 'done',
          nonce,
          summary: 'Core conclusion added',
          checks: [{ id: 'A1', result: 'pass', evidence: 'Written' }],
          artifacts: [{ path: 'out/report.md', bytes: statSync(targetPath).size }],
        },
        { agent: childAgent },
      )

      // Closing text no longer needs to repeat a large JSON blob; the plugin has already accepted the formal tool submission
      return { output: [{ type: 'text', text: 'Formal submission made and acceptance passed.' }], stopReason: 'completed' }
    },
  })
  const service = new WorkplanService10(ctx, { planApproval: false }, join(cwd, '.store'))
  const tools = createWorkplanTools10(service)
  reportTool = tools.find((t) => t.name === 'dsh_workplan_report')
  assert.ok(reportTool)

  const agent = makeAgent(cwd)
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Write a report that includes the core conclusion', mode: 'force' })
  const run = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })

  assert.equal(firstCall.ok, true)
  assert.equal(firstCall.accepted, false)
  assert.equal(firstCall.inlineRepair, 1)
  assert.ok(firstCall.gaps.some((g) => g.includes('core conclusion')))
  assert.equal(secondCall.ok, true)
  assert.equal(secondCall.accepted, true)
  assert.equal(run.state, 'done')
  const loaded = service.store.load(decision.plan.planId)
  // Only one subagent was dispatched in total (in-place hot repair succeeded, zero cold restarts)
  assert.equal(loaded.nodes[0].attempts, 1)
  assert.equal(loaded.nodes[0].repairs, 0)
  assert.equal(loaded.nodes[0].report.summary, 'Core conclusion added')
})

test('Innovation 2: Dynamic tool surface slimming (agent/created immediately trims main tools and send_message; read-only nodes additionally lose write tools)', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-diet-'))
  const restrictions = []
  let createdHandler = null
  const agentsMap = new Map()
  const baseCtx = fakeCtx(cwd, {
    planJson: JSON.stringify({
      intent: 'Read-only research',
      requirements: [{ id: 'R1', text: 'Complete read-only research' }],
      packages: [
        {
          title: 'Read-only fact-checking',
          goal: 'Read-only research',
          deliverable: 'in-session conclusion',
          readOnly: true,
          taskKind: 'analysis',
          workload: 'small',
          difficulty: 2,
          effort: 'low',
          effortWhy: 'Simple read-only fact-checking',
          covers: ['R1'],
          inputs: [],
          acceptance: [{ text: 'Has conclusions' }],
          quality: [],
          steps: ['Verify'],
          dependsOn: [],
          lanes: [],
        },
      ],
    }),
  })
  const originalOn = baseCtx.on
  baseCtx.on = (ev, fn) => {
    if (ev === 'agent/created') createdHandler = fn
    return originalOn(ev, fn)
  }
  const origGet = baseCtx.get
  baseCtx.get = (key) => {
    if (key === 'agents') return { get: (id) => agentsMap.get(id) }
    return origGet(key)
  }
  const origSubagents = origGet('subagents')
  const wrappedSubagents = {
    ...origSubagents,
    async startActivation(req) {
      const childId = 'child-diet-1'
      const childAgent = {
        id: childId,
        session: {
          id: childId,
          header: { parentSession: req.parent.session.id, origin: 'subagent' },
          snapshotEvents: () => [{ type: 'subagent/descriptor', seq: 1, data: { label: req.label } }],
        },
        ctx: {
          tools: {
            restrict: (policy) => {
              restrictions.push(policy)
              return () => {}
            },
          },
        },
      }
      agentsMap.set(childId, childAgent)
      await createdHandler?.({ agent: childAgent })
      const res = await origSubagents.startActivation(req)
      return { ...res, childId }
    },
  }
  baseCtx.get = (key) => {
    if (key === 'subagents') return wrappedSubagents
    if (key === 'agents') return { get: (id) => agentsMap.get(id) }
    return origGet(key)
  }

  const service = apply(baseCtx, { storeDir: join(cwd, '.store'), judge: false, planApproval: false })
  const agent = makeAgent(cwd)
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Research the situation', mode: 'force' })
  await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })

  assert.equal(restrictions.length, 1)
  const denied = new Set(restrictions[0].deny)
  assert.ok(denied.has('send_message'))
  assert.ok(denied.has('dsh_workplan_run'))
  assert.ok(denied.has('dsh_workplan_subtask'))
  assert.ok(denied.has('write'))
  assert.ok(denied.has('edit'))
  assert.ok(denied.has('apply_patch'))

  // toolAdmittedFor exposes dsh_workplan_report and dsh_workplan_subtask to subagents
  assert.equal(toolAdmittedFor('dsh_workplan_report', { session: { header: { parentSession: 'p' } } }), true)
  assert.equal(toolAdmittedFor('dsh_workplan_report', { session: { header: {} } }), false)
})

test('Innovation 3: dsh_workplan_run is synchronous with zero idling (asks questions first, then runs all nodes in the same call and returns deliverables)', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-syncrun-'))
  const planJson = JSON.stringify({
    intent: 'Write a report',
    requirements: [{ id: 'R1', text: 'Report exists' }],
    questions: [{ id: 'q1', question: 'Which basis?', options: ['Latest'], default: 'Latest' }],
    packages: [
      {
        title: 'Write a report',
        goal: 'Write a report',
        deliverable: 'out/final.md',
        readOnly: false,
        taskKind: 'doc',
        workload: 'small',
        difficulty: 2,
        effort: 'low',
        effortWhy: 'Simple',
        covers: ['R1'],
        inputs: [],
        acceptance: [{ text: 'Exists', check: { kind: 'file', path: 'out/final.md', minBytes: 5 } }],
        quality: [],
        steps: ['Write'],
        dependsOn: [],
        lanes: [],
      },
    ],
  })
  const ctx = fakeCtx(cwd, {
    planJson,
    ask: async () => ({ answers: [{ id: 'q1', selected: ['Latest'] }] }),
  })
  const service = new WorkplanService10(ctx, { autoRun: false, planApproval: false }, join(cwd, '.store'))
  const tools = createWorkplanTools10(service)
  const runTool = tools.find((t) => t.name === 'dsh_workplan_run')
  const agent = makeAgent(cwd)

  const planRes = await service.planTask({ sessionId: 'session-root', agent, task: 'Write a report', mode: 'force' })
  assert.equal(planRes.plan.state, 'awaiting-confirm')

  // One dsh_workplan_run does it all: popup Q&A -> rebuild the plan -> run every node -> return the final deliverables and bill
  const runRes = await runTool.execute({}, { agent })
  assert.equal(runRes.ok, true)
  assert.equal(runRes.state, 'done')
  assert.equal(runRes.done, 1)
  assert.equal(runRes.total, 1)
  assert.ok(Array.isArray(runRes.deliverables))
  assert.equal(runRes.deliverables.length, 1)
  assert.equal(runRes.deliverables[0].deliverable, 'out/final.md')
  assert.equal(runRes.deliverables[0].verified, true)
  assert.ok(runRes.answers.length === 1)
})

test('Innovation 4: Parallel lane self-healing (missing acceptance/deliverable are no longer discarded, >8 lanes are truncated correctly, and the static planning prompt is placed at the top)', () => {
  // The static prompt goes first and the time goes later so it hits the KV Cache
  const prompt = plannerPrompt('Analyze the project structure')
  assert.ok(prompt.startsWith(PLANNER_PROMPT))

  const json = JSON.stringify({
    intent: 'Multi-way analysis',
    requirements: [{ id: 'R1', text: 'Cover both parts of the analysis' }],
    packages: [
      {
        title: 'Parallel collection',
        goal: 'Collect separately',
        deliverable: 'out/merged.md',
        readOnly: false,
        taskKind: 'analysis',
        workload: 'medium',
        difficulty: 3,
        effort: 'medium',
        effortWhy: 'Routine',
        covers: ['R1'],
        mergeCovers: [],
        inputs: [],
        acceptance: [{ text: 'Merged file exists', check: { kind: 'file', path: 'out/merged.md', minBytes: 5 } }],
        quality: [],
        steps: ['Collect'],
        dependsOn: [],
        lanes: [
          { title: 'Lane 1', goal: 'Collect lane 1', effort: 'low' },
          { title: 'Lane 2', goal: 'Collect lane 2', effort: 'low' },
        ],
      },
    ],
  })
  const parsed = parsePlanPayload(json)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.value.packages[0].lanes.length, 2)

  const plan = createPlan10({
    task: 'Parallel task',
    sessionId: 's',
    cwd: '/tmp',
    packages: parsed.value.packages,
    requirements: parsed.value.requirements,
    triage: { kind: 'complex', confidence: 0.9, reason: 'test', source: 'rule' },
  })
  // P1 + L1.1 + L1.2 + M1 all land in the graph successfully; lanes automatically get fragment paths and a file check
  assert.deepEqual(
    plan.nodes.map((n) => n.id),
    ['P1', 'L1.1', 'L1.2', 'M1'],
  )
  const l1 = plan.nodes.find((n) => n.id === 'L1.1')
  assert.equal(l1.deliverable, 'out/merged.L1.1.md')
  assert.equal(l1.acceptance[0].check.kind, 'file')
  assert.equal(l1.acceptance[0].check.path, 'out/merged.L1.1.md')

  // With >8 lanes, keep the first 8 instead of discarding them all
  const tenLanes = Array.from({ length: 10 }, (_, i) => ({ title: `Lane ${i + 1}`, goal: `Do lane ${i + 1}`, effort: 'low' }))
  const parsedMany = parsePlanPayload(
    JSON.stringify({
      intent: 'Ten lanes',
      requirements: [{ id: 'R1', text: 'Finish everything' }],
      packages: [
        {
          title: 'Ten-lane package',
          goal: 'Do ten lanes',
          deliverable: 'out/all.md',
          acceptance: ['Done'],
          covers: ['R1'],
          lanes: tenLanes,
        },
      ],
    }),
  )
  assert.equal(parsedMany.ok, true)
  assert.equal(parsedMany.value.packages[0].lanes.length, 8)
})

test('Innovation 5: Semantic effort selection does not falsely flag "trading day" + on 429 AIMD only backs off and slows down, never falsely escalating effort or deducting quality repairs', async () => {
  // 1) Looking up the trading calendar and closing baseline must never falsely trigger max
  const calNode = makeNode({
    title: 'Verify the calendar and data baseline',
    goal: 'Verify that December 13 is a non-trading day, the trading days from December 14 to 31, and the December 11 closing baseline',
    deliverable: 'data/calendar.json',
    taskKind: 'data',
    effort: 'low',
  })
  assert.equal(riskFloorOf(calNode), 'low')

  // 2) AIMD: succeed after two 429 rate limits -> no escalation (stays low), repairs === 0, attempts === 1
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-aimd-'))
  const plan = createPlan10({
    task: 'Verify the calendar',
    sessionId: 's',
    cwd,
    packages: [
      {
        title: 'Verify the calendar',
        goal: 'Verify the trading calendar',
        inputs: [],
        deliverable: 'out/cal.json',
        acceptance: [{ id: '', text: 'Exists', check: { kind: 'file', path: 'out/cal.json', minBytes: 2 } }],
        quality: [],
        readOnly: false,
        workload: 'small',
        taskKind: 'data',
        difficulty: 1,
        effort: 'low',
        effortReason: 'Simple calendar verification',
        covers: ['R1'],
        steps: ['Check the calendar'],
        dependsOn: [],
        mergeCovers: [],
        lanes: [],
        dependsOnLanes: [],
      },
    ],
    requirements: [{ id: 'R1', text: 'Calendar is accurate', source: 'user' }],
    triage: { kind: 'complex', confidence: 0.9, reason: 'test', source: 'rule' },
  })

  let calls = 0
  const summary = await runPlan10(plan, {
    executor: {
      async run(node) {
        calls += 1
        if (calls <= 2) {
          return {
            report: { status: 'blocked', summary: '429 rate limit', checks: [], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
            usage: { requests: 1 },
            error: 'Subagent failure (code: RATE_LIMIT; HTTP status: 429)',
            failureKind: 'rate_limit',
          }
        }
        mkdirSync(join(cwd, 'out'), { recursive: true })
        writeFileSync(join(cwd, 'out/cal.json'), '{"ok":true}')
        return {
          report: {
            status: 'done',
            summary: 'Done',
            checks: [{ id: 'A1', criterion: 'Exists', result: 'pass', evidence: 'ok' }],
            artifacts: [{ path: 'out/cal.json', bytes: 11, sha256: null }],
            commands: [],
            openQuestions: [],
            question: null,
            options: [],
          },
          usage: { requests: 1, inputTokens: 100, outputTokens: 50 },
        }
      },
    },
    verify: {
      verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }),
    },
    merge: async () => ({ ok: true, report: { status: 'done', summary: '', checks: [], artifacts: [], commands: [], openQuestions: [], question: null, options: [] }, coverage: [], conflicts: [], gaps: [] }),
    ledger: new Ledger10(plan),
    capacity: 4,
    maxAttempts: 2,
    rateLimitRetries: 3,
    rateLimitBaseWaitMs: 50,
  })

  assert.equal(summary.state, 'done')
  assert.equal(calls, 3)
  assert.equal(plan.nodes[0].effort, 'low') // Never falsely escalate due to 429
  assert.equal(plan.nodes[0].repairs, 0) // Never deduct quality repair attempts
  assert.ok(plan.decisions.some((d) => /429.*(rate|limit|throttl|backoff)/i.test(d.reason)))
})

test('Innovation 6: Real sub-session token ledger collection + 0.02x cache billing weight', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-tokens-'))
  const baseCtx = fakeCtx(cwd)
  const origGet = baseCtx.get
  baseCtx.get = (key) => {
    if (key === 'sessions') {
      return {
        get: (id) =>
          id === 'child-mock'
            ? {
                id: 'child-mock',
                snapshotEvents: () => [
                  { type: 'assistant/message', seq: 1, data: { turn: 1, step: 1, usage: { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0 } } },
                  { type: 'assistant/message', seq: 2, data: { turn: 1, step: 2, usage: { inputTokens: 500, outputTokens: 100, cacheReadTokens: 10000 } } },
                ],
              }
            : undefined,
      }
    }
    return origGet(key)
  }

  const service = new WorkplanService10(baseCtx, { planApproval: false }, join(cwd, '.store'))
  const agent = makeAgent(cwd)
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Write a report', mode: 'force' })
  const run = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })

  assert.equal(run.state, 'done')
  // Stage 1 understanding (20+10) + stage 2 planning (20+10) + measured sub-session usage (1500+300, cacheRead=10000)
  assert.equal(run.usage.inputTokens, 1540)
  assert.equal(run.usage.outputTokens, 320)
  assert.equal(run.usage.cacheReadTokens, 10000)
  // cacheReadTokens is billed at 0.02x (200), total billed 1540 + 320 + 200 = 2060, so 10000 cacheRead never blows up the budget
  assert.equal(billed(run.usage), 2060)
})

test('Zero-idle concurrent convergence: multiple concurrent dsh_workplan_run(mode="wait") calls share the same runtime Promise, never rerunning and never idling', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-concurrent-wait-'))
  let subagentCalls = 0
  const baseCtx = fakeCtx(cwd, {
    subagent: async (brief) => {
      subagentCalls += 1
      await new Promise((resolve) => setTimeout(resolve, 40))
      const nonce = /"nonce":"([A-F0-9]+)"/.exec(brief)?.[1] ?? /\[Nonce\] ([A-F0-9]+)/.exec(brief)?.[1] ?? ''
      const outPath = join(cwd, 'out/final.md')
      mkdirSync(dirname(outPath), { recursive: true })
      writeFileSync(outPath, '# Concurrent wait merged artifact\nContent is complete and valid, long enough to pass acceptance.\n', 'utf8')
      const bytes = statSync(outPath).size
      return {
        output: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'done',
              summary: 'Output completed',
              checks: [{ id: 'A1', result: 'pass', evidence: 'Written to out/final.md' }],
              artifacts: [{ path: 'out/final.md', bytes, sha256: null }],
              commands: [],
              openQuestions: [],
              nonce,
            }),
          },
        ],
        stopReason: 'completed',
      }
    },
  })

  const service = new WorkplanService10(baseCtx, { planApproval: false }, join(cwd, '.store'))
  const tools = createWorkplanTools10(service, baseCtx)
  const runTool = tools.find((t) => t.name === 'dsh_workplan_run')
  assert.ok(runTool)

  const agent = makeAgent(cwd)
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Generate the concurrent test artifact', mode: 'force' })
  const planId = decision.plan.planId

  const [resA, resB] = await Promise.all([
    runTool.execute({ planId, mode: 'wait' }, { sessionId: 'session-root', agent }),
    runTool.execute({ planId, mode: 'wait' }, { sessionId: 'session-root', agent }),
  ])

  const dataA = typeof resA === 'string' ? JSON.parse(resA) : resA
  const dataB = typeof resB === 'string' ? JSON.parse(resB) : resB

  assert.equal(subagentCalls, 1)
  assert.equal(dataA.state, 'done')
  assert.equal(dataB.state, 'done')
  assert.deepEqual(dataA.deliverables, dataB.deliverables)
  assert.ok(JSON.stringify(dataA.deliverables).includes('out/final.md'))
})

test('Dual-compatibility dispatch: when flat startActivation reports request required, automatically switch to the nested request format to dispatch', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-nested-spec-'))
  const seenSpecs = []
  const baseCtx = fakeCtx(cwd)
  const origGet = baseCtx.get
  baseCtx.get = (key) => {
    if (key === 'subagents') {
      return {
        startActivation: async (spec) => {
          seenSpecs.push(spec)
          if (!spec || typeof spec !== 'object' || !('request' in spec) || !spec.request) {
            throw new Error('request is required')
          }
          const prompt = spec.request.prompt
          const brief = typeof prompt === 'string' ? prompt : prompt?.[0]?.text ?? ''
          const nonce = /"nonce":"([A-F0-9]+)"/.exec(brief)?.[1] ?? /\[Nonce\] ([A-F0-9]+)/.exec(brief)?.[1] ?? ''
          const outPath = join(cwd, 'out/final.md')
          mkdirSync(dirname(outPath), { recursive: true })
          writeFileSync(outPath, '# Nested dispatch compatibility verification\nBody content is long enough to pass acceptance.\n', 'utf8')
          const bytes = statSync(outPath).size
          return {
            childId: 'child-nested',
            result: Promise.resolve({
              stopReason: 'completed',
              output: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    status: 'done',
                    summary: 'Nested format completed',
                    checks: [{ id: 'A1', result: 'pass', evidence: 'Written to out/final.md' }],
                    artifacts: [{ path: 'out/final.md', bytes, sha256: null }],
                    commands: [],
                    openQuestions: [],
                    nonce,
                  }),
                },
              ],
            }),
            dispose: () => {},
          }
        },
      }
    }
    return origGet(key)
  }

  const service = new WorkplanService10(baseCtx, { planApproval: false }, join(cwd, '.store'))
  const agent = makeAgent(cwd)
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Verify nested dispatch compatibility', mode: 'force' })
  const run = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })

  assert.equal(run.state, 'done')
  assert.equal(seenSpecs.length, 2)
  assert.equal('request' in seenSpecs[0], false)
  assert.equal('request' in seenSpecs[1], true)
  assert.equal(seenSpecs[1].provider, 'spawn')
  assert.ok(seenSpecs[1].request.prompt.length > 0)
  assert.equal(seenSpecs[1].request.parent, agent)
  assert.ok(seenSpecs[1].request.agentOptions?.reasoningEffort)
})

test('Non-interactive host anti-deadlock: when userQuestions.ask reports no user-questions answerer, automatically adopt the defaults and finish in one run', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-headless-qa-'))
  const baseCtx = fakeCtx(cwd, {
    planJson: planPayload({
      questions: [
        {
          id: 'q1',
          question: 'What output format should the report use?',
          options: ['Markdown', 'Plain text'],
          default: 'Markdown',
        },
      ],
    }),
    ask: async () => {
      throw new Error('no user-questions answerer accepted the request')
    },
  })

  const service = new WorkplanService10(baseCtx, { autoRun: false, planApproval: false }, join(cwd, '.store'))
  const tools = createWorkplanTools10(service, baseCtx)
  const runTool = tools.find((t) => t.name === 'dsh_workplan_run')
  assert.ok(runTool)

  const agent = makeAgent(cwd)
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Verify the non-interactive host automatically adopts defaults', mode: 'force' })
  assert.ok(decision.plan)
  assert.equal(decision.plan.state, 'awaiting-confirm')
  const planCallsAfterPlan = baseCtx.prompts.filter((p) => p.includes('Task Planner')).length

  const rawRun = await runTool.execute({ planId: decision.plan.planId, mode: 'wait' }, { sessionId: 'session-root', agent })
  const runData = typeof rawRun === 'string' ? JSON.parse(rawRun) : rawRun

  assert.equal(runData.ok, true)
  assert.equal(runData.state, 'done')
  assert.ok(Array.isArray(runData.answers) && runData.answers.some((a) => String(a).includes('Markdown')))
  // Use the plan's own defaults to become ready directly without calling the planner again
  assert.equal(baseCtx.prompts.filter((p) => p.includes('Task Planner')).length, planCallsAfterPlan)

  const saved = service.store.load(decision.plan.planId)
  assert.ok(saved)
  assert.equal(saved.state, 'done')
  assert.equal(saved.pendingQuestions.length, 0)
  assert.ok(saved.notes.some((n) => /non-interactive/i.test(n)))
})

test('Real ledger fallback: readSessionTokenUsage is compatible with DSH stream usage and still captures real usage from the sub-session snapshot when sessions.get is empty', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-stream-usage-'))
  const childSession = {
    id: 'child-stream-1',
    header: { parentSession: 'session-root', origin: 'subagent', cwd },
    snapshotEvents: () => [
      {
        type: 'assistant/message',
        seq: 1,
        data: {
          turn: 1,
          step: 1,
          stream: [
            { type: 'chunk', chunk: { type: 'text-delta', text: 'step1' } },
            {
              type: 'chunk',
              chunk: {
                type: 'usage',
                usage: { inputTokens: 400, outputTokens: 120, cacheReadTokens: 2000, cacheWriteTokens: 0 },
              },
            },
          ],
        },
      },
      {
        type: 'assistant/message',
        seq: 2,
        data: {
          turn: 1,
          step: 2,
          message: { role: 'assistant', usage: { inputTokens: 150, outputTokens: 80, cacheReadTokens: 3000 } },
        },
      },
    ],
  }

  const direct = readSessionTokenUsage(childSession)
  assert.deepEqual(direct, {
    requests: 2,
    inputTokens: 550,
    outputTokens: 200,
    cacheReadTokens: 5000,
    cacheWriteTokens: 0,
    estimatedTokens: 0,
  })

  // Simulate DSH 0.2.3-alpha.4 releasing the resident session before settlement, so sessions.get(childId) returns undefined
  let reportToolRef = null
  const baseCtx = fakeCtx(cwd, {
    subagent: async (brief) => {
      const nonce = /"nonce":"([A-F0-9]+)"/.exec(brief)?.[1] ?? /\[Nonce\] ([A-F0-9]+)/.exec(brief)?.[1] ?? ''
      const outPath = join(cwd, 'out/final.md')
      mkdirSync(dirname(outPath), { recursive: true })
      writeFileSync(outPath, '# DSH stream usage verify\nContent is sufficient to pass verification.\n', 'utf8')
      const bytes = statSync(outPath).size
      const childAgent = {
        id: 'child-mock',
        session: childSession,
        model: { current: () => ({ provider: 'deepseek', model: 'deepseek-flash' }) },
      }
      await reportToolRef.execute(
        {
          action: 'done',
          nonce,
          summary: 'Output completed',
          checks: [{ id: 'A1', result: 'pass', evidence: 'Written' }],
          artifacts: [{ path: 'out/final.md', bytes }],
        },
        { agent: childAgent },
      )
      return { output: [{ type: 'text', text: '{"status":"done"}' }], stopReason: 'completed' }
    },
  })
  const origGet = baseCtx.get
  baseCtx.get = (key) => (key === 'sessions' ? { get: () => undefined } : origGet(key))

  const service = new WorkplanService10(baseCtx, { autoRun: false, planApproval: false }, join(cwd, '.store'))
  const tools = createWorkplanTools10(service, baseCtx)
  reportToolRef = tools.find((t) => t.name === 'dsh_workplan_report')
  assert.ok(reportToolRef)

  const agent = makeAgent(cwd)
  const decision = await service.planTask({ sessionId: 'session-root', agent, task: 'Verify stream usage capture', mode: 'force' })
  const run = await service.runPlanFor({ sessionId: 'session-root', planId: decision.plan.planId, agent, mode: 'wait' })

  assert.equal(run.state, 'done')
  assert.equal(run.usage.inputTokens, 590) // Stage 1 (20) + stage 2 (20) + sub-session 550
  assert.equal(run.usage.outputTokens, 220) // Stage 1 (10) + stage 2 (10) + sub-session 200
  assert.equal(run.usage.cacheReadTokens, 5000)
})

test('Merge self-healing: when deterministic concatenation is missing a keyword, automatically invoke a lightweight repair subagent to fill it in and mark the node done', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp112-merge-repair-'))
  const plan = createPlan10({
    task: 'Write two sections in parallel and merge them into the final report',
    sessionId: 's-merge',
    cwd,
    requirements: [{ id: 'R1', text: 'Include both sections and the final delivery conclusion' }],
    packages: [
      {
        title: 'Merge the final report',
        goal: 'Concatenate both sections into out/merged.md and include the final delivery conclusion',
        inputs: [],
        deliverable: 'out/merged.md',
        acceptance: [
          { id: 'A1', text: 'File exists', check: { kind: 'file', path: 'out/merged.md', minBytes: 10 } },
          { id: 'A2', text: 'Includes the final delivery conclusion', check: { kind: 'contains', path: 'out/merged.md', text: 'Final delivery conclusion' } },
        ],
        quality: [],
        readOnly: false,
        workload: 'medium',
        taskKind: 'doc',
        difficulty: 2,
        effort: 'low',
        effortReason: 'Document',
        covers: ['R1'],
        steps: ['Write both sections', 'Merge'],
        dependsOn: [],
        mergeCovers: [],
        dependsOnLanes: [],
        lanes: [
          {
            title: 'Section 1',
            goal: 'Write section 1',
            inputs: [],
            deliverable: 'out/part1.md',
            acceptance: [{ id: 'A1', text: 'File exists', check: { kind: 'file', path: 'out/part1.md', minBytes: 5 } }],
            quality: [],
            readOnly: false,
            workload: 'small',
            taskKind: 'doc',
            difficulty: 1,
            effort: 'low',
            effortReason: 'Small section',
            covers: ['R1'],
            steps: ['Write part1'],
            dependsOnLanes: [],
          },
          {
            title: 'Section 2',
            goal: 'Write section 2',
            inputs: [],
            deliverable: 'out/part2.md',
            acceptance: [{ id: 'A1', text: 'File exists', check: { kind: 'file', path: 'out/part2.md', minBytes: 5 } }],
            quality: [],
            readOnly: false,
            workload: 'small',
            taskKind: 'doc',
            difficulty: 1,
            effort: 'low',
            effortReason: 'Small section',
            covers: [],
            steps: ['Write part2'],
            dependsOnLanes: [],
          },
        ],
      },
    ],
  })

  const calls = []
  const summary = await runPlan10(plan, {
    executor: {
      run: async (node, brief) => {
        calls.push({ id: node.id, effort: node.effort, brief })
        const outPath = join(cwd, node.deliverable)
        mkdirSync(dirname(outPath), { recursive: true })
        if (node.id === 'M1') {
          // Lightweight merge repair: keep the original concatenated content and add the missing keyword
          writeFileSync(outPath, 'Part 1\nPart 2\n\n## Final delivery conclusion\nAll checks passed.\n', 'utf8')
        } else {
          writeFileSync(outPath, `${node.id} content\n`, 'utf8')
        }
        return {
          report: {
            status: 'done',
            summary: `${node.id} ok`,
            checks: [],
            artifacts: [{ path: node.deliverable, bytes: statSync(outPath).size, sha256: null }],
            commands: [],
            openQuestions: [],
            question: null,
            options: [],
          },
          usage: { requests: 1, inputTokens: 100, outputTokens: 50 },
        }
      },
    },
    verify: {
      verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }),
    },
    merge: async (_mergeNode, pkg, lanes, reports) => {
      const target = join(cwd, pkg.deliverable)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, 'Part 1\nPart 2\n', 'utf8')
      return {
        ok: true,
        report: {
          status: 'done',
          summary: `Merged ${lanes.length} lanes`,
          checks: [],
          artifacts: reports.flatMap((r) => r.artifacts),
          commands: [],
          openQuestions: [],
          question: null,
          options: [],
        },
        coverage: [{ acceptanceId: 'R1', text: 'Covered', coveredBy: ['L1.1'], ok: true }],
        conflicts: [],
        gaps: [],
      }
    },
    ledger: new Ledger10(plan),
    capacity: 2,
    maxAttempts: 2,
  })

  assert.equal(summary.state, 'done')
  assert.equal(calls.length, 3) // L1.1 and L1.2 plus one lightweight M1 repair
  assert.equal(calls[2].id, 'M1')
  assert.equal(calls[2].effort, 'low')
  assert.ok(plan.decisions.some((d) => d.action === 'repair' && d.nodeId === 'M1'))
})

test('Precise effort selection: small mechanical constant/config code stays low and is not forcibly raised to high', () => {
  const mechanicalCode = makeNode({
    taskKind: 'code',
    workload: 'small',
    title: 'Generate the tax rate configuration',
    goal: 'Mechanically generate a four-bracket constant config in config/brackets.mjs',
    deliverable: 'config/brackets.mjs',
    steps: ['Write fixed constants'],
  })
  assert.equal(riskFloorOf(mechanicalCode), 'low')

  const coreCode = makeNode({
    taskKind: 'code',
    workload: 'medium',
    title: 'Implement the core calculation module',
    goal: 'Implement tiered calculation and validation logic',
    deliverable: 'src/calc.mjs',
  })
  assert.equal(riskFloorOf(coreCode), 'high')
})

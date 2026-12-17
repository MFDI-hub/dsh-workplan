// 11.1 test host double: implements only the few interfaces the plugin actually calls.
import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** Build a valid new-format plan JSON; defaults to 1 package + 0 lanes */
export function planPayload(overrides = {}) {
  const requirements = overrides.requirements ?? [{ id: 'R1', text: 'Final report exists' }]
  const packages = overrides.packages ?? [
    {
      title: 'Write report',
      goal: 'Write a report',
      deliverable: 'out/final.md',
      readOnly: false,
      taskKind: 'doc',
      workload: 'medium',
      difficulty: 3,
      effort: 'high',
      effortWhy: 'Requires synthesis',
      covers: requirements.map((item) => item.id),
      mergeCovers: [],
      inputs: [],
      acceptance: [
        { text: 'Report exists and is non-empty', check: { kind: 'file', path: 'out/final.md', minBytes: 10 } },
      ],
      quality: [],
      steps: ['Write report'],
      dependsOn: [],
      lanes: [],
    },
  ]
  return JSON.stringify({
    intent: 'Complete the user task',
    requirements,
    assumptions: [],
    questions: [],
    ...overrides,
    packages,
  })
}

function nonceOf(brief) {
  return /"nonce":"([A-F0-9]+)"/.exec(brief)?.[1] ?? /\[Nonce\] ?([A-F0-9]+)/.exec(brief)?.[1] ?? ''
}

function deliverableOf(brief) {
  return /\[Primary Artifact\]\n([^\n]+)/.exec(brief)?.[1]?.trim() ?? ''
}

/** Writes real artifacts from the brief and returns their real byte counts: simulates an honest, capable subagent */
function runMockChild(cwd, brief) {
  const nonce = nonceOf(brief)
  const deliverable = deliverableOf(brief)
  let bytes = null
  if (deliverable && !deliverable.includes('in-session')) {
    const path = join(cwd, deliverable)
    mkdirSync(dirname(path), { recursive: true })
    const body = deliverable.endsWith('.json')
      ? JSON.stringify({ ok: true, city: 'Beijing Shanghai', note: 'mock' })
      : `# ${deliverable}\nContent for Beijing and Shanghai, long enough to pass the non-empty acceptance check.\n`
    writeFileSync(path, body)
    bytes = statSync(path).size
  }
  const checks = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map((id) => ({
    id,
    result: 'pass',
    evidence: 'mock evidence',
  }))
  return {
    output: [
      {
        type: 'text',
        text: JSON.stringify({
          status: 'done',
          summary: 'mock complete',
          checks,
          artifacts: deliverable && bytes !== null ? [{ path: deliverable, bytes, sha256: null }] : [],
          commands: [],
          facts: {},
          openQuestions: [],
          nonce,
        }),
      },
    ],
    stopReason: 'completed',
  }
}

export function fakeCtx(cwd, options = {}) {
  const prompts = []
  const tools = []
  const routes = []
  const sections = []
  const contexts = []
  const subagentRequests = []
  let preStep = null
  const llm = {
    async *stream(request) {
      const prompt = request.messages?.[0]?.content?.[0]?.text ?? ''
      prompts.push(prompt)
      let text = '{}'
      if (prompt.includes('Task Planner')) text = options.planJson ?? planPayload()
      else if (prompt.includes('Task Understanding and Requirements Clarification Expert')) {
        text =
          options.understandJson ??
          JSON.stringify({
            intent: 'Complete the task',
            understanding: 'Deep understanding complete; requirements are clear with no disagreements.',
            assumptions: [],
            questions: [],
          })
      } else if (prompt.includes('brand-new major fork')) {
        text = options.followupJson ?? '{"questions":[]}'
      } else if (prompt.includes('independent reviewer')) text = '{"passed":true,"gaps":[],"reason":"ok"}'
      else if (prompt.includes('triage consultant')) text = '{"complex":true,"reason":"mock"}'
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'usage', usage: { inputTokens: 20, outputTokens: 10 } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
  const subagents = {
    async startActivation(request) {
      subagentRequests.push(request)
      const brief = request.prompt?.[0]?.text ?? ''
      const result = options.subagent
        ? await options.subagent(brief, request)
        : runMockChild(cwd, brief)
      return {
        childId: 'child-mock',
        result: Promise.resolve(result),
        dispose: async () => {},
      }
    },
    capacityOf: () => ({ running: 0, limit: options.capacity ?? 8 }),
  }
  const ctx = {
    prompts,
    tools,
    routes,
    sections,
    contexts,
    effects: [],
    registeredTools: tools,
    subagentRequests,
    get preStep() {
      return preStep
    },
    get(key) {
      if (key === 'subagents') return subagents
      if (key === 'workingDirectory') return { get: () => cwd }
      if (key === 'userQuestions') return { ask: options.ask ?? (async () => ({ answers: [] })) }
      if (key === 'goals') return options.goals
      return undefined
    },
    effect(fn) {
      const disposer = fn()
      if (typeof disposer === 'function') ctx.effects.push(disposer)
    },
    inject(_deps, callback) {
      callback(ctx)
    },
    on(event, handler) {
      if (event === 'agent/pre-step') preStep = handler
      return () => {}
    },
    systemPrompt: {
      section: (value) => {
        sections.push(value)
        return () => {}
      },
      context: (value) => {
        contexts.push(value)
        return () => {}
      },
    },
    tools: {
      register: (tool) => {
        tools.push(tool)
        return () => {}
      },
    },
    llm,
    webServer: {
      register: (route) => {
        routes.push(route)
        return () => {}
      },
    },
    logger: { warn: () => {} },
  }
  return ctx
}

export function makeAgent(cwd, overrides = {}) {
  return {
    id: 'agent-root',
    session: { id: 'session-root', header: { cwd } },
    model: {
      current: () => ({
        provider: overrides.provider ?? 'deepseek',
        model: overrides.model ?? 'mock-model',
        ...(overrides.reasoningEffort ? { reasoningEffort: overrides.reasoningEffort } : {}),
      }),
    },
  }
}

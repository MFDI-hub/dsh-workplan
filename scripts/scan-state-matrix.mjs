#!/usr/bin/env node
/**
 * T5: enumerate and measure dsh-workplan (progress, status) combinations to find
 * cells where the "progress number" and the "status text" are inconsistent with each other.
 *
 * Evidence comes in three layers:
 *   1. Structural enumeration: exhaustively enumerate the 4 statuses x valid progress values
 *      for 1-3 subtasks, and use the real planPhase / deriveAggregates to compute
 *      (phase, ring percent, weighted percent), proving which combinations are reachable in
 *      code and which are not (rather than listing statuses from memory).
 *   2. Real writes: every representative scenario goes through the real
 *      runtime.updateStatus / dispatchPlan, with no hand-written stats; the DOM is rendered
 *      with the real client.js (the same React stubs as the tests).
 *   3. Replay comparison: keep plan/update/cancel/result in session events and compare the
 *      live cache with the phase after a refresh replay, catching inconsistencies such as
 *      "text changes after refresh".
 *
 * Run: node scripts/scan-state-matrix.mjs
 * The exit code is always 0 (this script is a scanner, not an asserter); the conflict list
 * is printed at the end.
 */
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  buildPlanMessage,
  buildResultMessage,
  computeStats,
  createStatuses,
  derivePlanSnapshot,
  planPhase,
  STATUSES,
} from '../lib/plan.js'
import { createWorkplanRuntime, dispatchPlan, reconstructFromSession } from '../lib/runtime.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const NOW = Date.now()
const OLD = NOW - 11 * 60 * 1000

// ─────────────────────────────── Plan/session stubs ───────────────────────────────

function subtask(id, overrides = {}) {
  return {
    id,
    title: `Subtask ${id}`,
    department: 'qa',
    role: 'QA Engineer',
    objective: `Verify that the status and progress of ${id} are consistent`,
    method: ['Read the real payload', 'Render the real client.js'],
    inputs: [],
    outputs: ['DOM facts'],
    dependsOn: [],
    acceptance: ['Text and numbers do not contradict each other'],
    risk: 'none',
    ...overrides,
  }
}

function makePlan({ key, sessionId, specs, createdAt = NOW, title = 'T5 State Matrix Scan' }) {
  const plan = {
    planId: `wp-t5-${key}`,
    sessionId,
    createdTurn: 1,
    createdAt,
    title,
    taskUnderstanding: {
      deliverable: 'Status-progress consistency matrix',
      successCriteria: ['Cover all reachable combinations'],
      constraints: [],
      knownFacts: [],
      unknowns: [],
      assumptions: [],
    },
    contradictions: {
      primary: { statement: 'To be scanned', evidence: [], whyPrimary: 'To be scanned' },
      secondary: [],
      transformationConditions: [],
    },
    stages: [{
      id: 'S1',
      name: 'Single stage',
      goal: 'Observe all statuses within one stage',
      checkpoint: 'Read the same card after rendering',
      subtasks: specs.map((spec) => subtask(spec.id, spec)),
    }],
    risks: [],
    verification: [],
    practiceLoop: null,
  }
  return plan
}

function makeSession(id, createdAt = NOW) {
  const events = []
  return {
    id,
    header: { createdAt },
    get seq() { return events.length },
    append(type, data) { events.push({ type, data }); return data },
    eventAt(seq) { return events[seq] },
    events,
  }
}

function makeRecord(plan, patch = {}) {
  return {
    plan,
    planId: plan.planId,
    title: plan.title,
    phase: 'pending',
    statuses: createStatuses(plan),
    errors: [],
    degraded: false,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt ?? plan.createdAt,
    dispatchedAt: null,
    dispatchPromise: null,
    planMode: false,
    conversationContext: '',
    resultWritten: false,
    ...patch,
  }
}

function makeRuntime(session, record) {
  const runtime = createWorkplanRuntime({
    sessions: { list: () => [session], get: (id) => (id === session.id ? session : undefined) },
    logger: { warn() {} },
  })
  if (record) runtime.state.records.set(session.id, record)
  return runtime
}

/** Matches a real tool call: write the state first, then record this call in the session log (for replay). */
async function update(runtime, session, args) {
  const result = await runtime.updateStatus({ session }, args)
  session.append('tool/call', { name: 'dsh_workplan_update', arguments: args })
  return result
}

function findPayload(runtime, session) {
  const payload = runtime.plansPayload(session.id)
  return payload.sessions.find((item) => item.sessionId === session.id) ?? payload.sessions[0]
}

// ─────────────────────────── Real client.js rendering ───────────────────────────

function makeRenderer() {
  const styleToText = (style) => Object.entries(style)
    .map(([key, value]) => `${key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}:${String(value)}`)
    .join(';')
  const render = (node) => {
    if (node === null || node === undefined || node === false || node === true) return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(render).join('')
    if (typeof node.type === 'function') {
      const isClass = node.type.prototype && node.type.prototype.render
      if (isClass) return render(new node.type(node.props).render())
      return render(node.type(node.props))
    }
    let attrs = ''
    for (const [key, value] of Object.entries(node.props || {})) {
      if (key === 'children' || key === 'key' || value === undefined || value === null) continue
      if (typeof value === 'function') continue
      if (key === 'style' && value && typeof value === 'object') {
        attrs += ` style="${styleToText(value).replace(/"/g, '&quot;')}"`
        continue
      }
      if (typeof value === 'object') continue
      attrs += ` ${key === 'className' ? 'class' : key}="${String(value).replace(/"/g, '&quot;')}"`
    }
    return `<${node.type}${attrs}>${(node.children || []).map(render).join('')}</${node.type}>`
  }
  return render
}

async function renderDashboard(sessions, openSessionId = null) {
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (spec) => { loaded = spec } } }
  globalThis.document = {
    getElementById: () => null,
    createElement: () => ({ id: '', textContent: '', setAttribute: () => {} }),
    head: { appendChild: () => {} },
  }
  const stateFixture = { loading: false, sessions, error: null, updatedAt: NOW }
  let stateIndex = 0
  class Component {
    constructor(props) { this.props = props }
    render() { return this.props?.children ?? null }
  }
  const ReactStub = {
    Component,
    createElement: (type, props, ...children) => {
      const next = { ...(props || {}) }
      if (children.length === 1) next.children = children[0]
      else if (children.length > 1) next.children = children
      return { type, props: next, children }
    },
    useState: (init) => {
      const index = stateIndex
      stateIndex += 1
      if (index === 0) return [stateFixture, () => {}]
      if (index === 1 && typeof openSessionId === 'string') return [openSessionId, () => {}]
      return [typeof init === 'function' ? init() : init, () => {}]
    },
    useEffect: () => {},
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
  }

  const clientPath = path.resolve(ROOT, 'client.js')
  await import(`${pathToFileURL(clientPath).href}?t5=${NOW}-${Math.random()}`)
  if (!loaded) throw new Error('client.js was not registered through window.__ModuleLoader__')
  const mod = loaded.factory(() => ReactStub)
  const locales = {}
  let main = null
  const t = (key) => locales.zh?.[key] ?? key
  const ctx = {
    effect(fn) { return fn() },
    locale: {
      register(_ns, lang, obj) { locales[lang] = obj; return () => {} },
      bind() { return t },
    },
    slots: {
      inject(_name, fn) { fn() },
      register(spec, component) { if (spec.name === 'main') main = component; return () => {} },
    },
  }
  mod.apply(ctx)
  if (!main) throw new Error('Main panel component was not registered')
  return makeRenderer()(ReactStub.createElement(main, { t }))
}

// ───────────────────────────────── DOM facts ─────────────────────────────────

function strip(html) {
  return String(html)
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function firstMatch(text, re) {
  const match = String(text).match(re)
  return match ? match[1] : null
}

function sliceArticle(html, sessionId) {
  const at = html.indexOf(`data-session-id="${sessionId}"`)
  if (at < 0) return null
  const start = html.lastIndexOf('<article', at)
  const end = html.indexOf('</article>', at)
  if (start < 0 || end < 0) return null
  return html.slice(start, end + '</article>'.length)
}

function readCard(article) {
  const planvizTag = firstMatch(article, /(<div class="dsh-wp-planviz"[^>]*>)/)
  const collapses = article.split(/<button[^>]*class="dsh-wp-collapse-toggle"/).slice(1).map((segment) => {
    const head = segment.slice(0, segment.indexOf('</button>'))
    const title = strip(firstMatch(head, /dsh-wp-collapse-title">([\s\S]*?)<\/span>/) || '')
    const metaMatch = head.match(/dsh-wp-collapse-meta">([^<]*)</)
    const badge = strip(firstMatch(head, /dsh-wp-collapse-badge">([\s\S]*)/) || '')
    return { title, meta: metaMatch ? metaMatch[1] : '', badge }
  })
  const guideStart = article.indexOf('<section class="dsh-wp-guide"')
  const guideEnd = guideStart >= 0 ? article.indexOf('</section>', guideStart) : -1
  const guideRows = guideStart >= 0 && guideEnd > guideStart
    ? article.slice(guideStart, guideEnd).split('<div class="dsh-wp-guide-row">').slice(1).map((segment) => ({
      label: strip(firstMatch(segment, /dsh-wp-guide-label">([^<]*)</) || ''),
      value: strip(firstMatch(segment, /dsh-wp-guide-value">([\s\S]*?)<\/div>/) || ''),
    }))
    : []
  const overviewStats = strip(firstMatch(article, /dsh-wp-planoverview-stats">([\s\S]*?)<\/div>/) || '')
  const planRowStates = [...article.matchAll(/class="dsh-wp-planrow-state">([^<]*)</g)].map((m) => m[1])
  const planRowTones = [...article.matchAll(/class="dsh-wp-planrow" data-tone="([^"]+)"/g)].map((m) => m[1])
  const stepperTones = [...article.matchAll(/class="dsh-wp-stepper-seg"[\s\S]*?data-tone="([^"]+)"/g)].map((m) => m[1])
  const stepperWidths = [...article.matchAll(/class="dsh-wp-stepper-fill" data-width="(\d+)"/g)].map((m) => Number(m[1]))
  const subtaskProgress = [...article.matchAll(/class="dsh-wp-progress-meta"><span>Progress (\d+)%<\/span>/g)].map((m) => Number(m[1]))
  return {
    dataPercent: firstMatch(planvizTag || '', /data-percent="([^"]+)"/),
    dataState: firstMatch(planvizTag || '', /data-state="([^"]+)"/),
    pctText: strip(firstMatch(article, /dsh-wp-planviz-pct">([^<]*)</) || ''),
    scopeText: strip(firstMatch(article, /dsh-wp-planviz-scope">([^<]*)</) || ''),
    nowText: strip(firstMatch(article, /dsh-wp-planviz-now-text">([^<]*)</) || ''),
    nowState: firstMatch(article, /dsh-wp-planviz-now" data-state="([^"]+)"/),
    badge: collapses[0]?.badge ?? '',
    stageCollapses: collapses.slice(1),
    guide: Object.fromEntries(guideRows.map((row, index) => [index === 0 ? 'what' : index === 1 ? 'who' : 'next', row.value])),
    weightedText: overviewStats,
    weighted: firstMatch(overviewStats, /weighted\) (\d+)%/) === null ? null : Number(firstMatch(overviewStats, /weighted\) (\d+)%/)),
    planRows: planRowStates.map((state, index) => ({ tone: planRowTones[index], state })),
    stepper: stepperTones.map((tone, index) => ({ tone, width: stepperWidths[index] })),
    subtaskProgress,
  }
}

function readGroups(html) {
  const starts = [...html.matchAll(/<section class="dsh-wp-group dsh-wp-group--(live|done)[^"]*"[^>]*data-group="(live|done)"/g)]
  return starts.map((match, index) => {
    const from = match.index
    const to = index + 1 < starts.length ? starts[index + 1].index : html.length
    const section = html.slice(from, to)
    const tag = firstMatch(section, /(<section[^>]*>)/) || ''
    return {
      group: match[1],
      total: Number(firstMatch(tag, /data-total="(\d+)"/)),
      done: Number(firstMatch(tag, /data-done="(\d+)"/)),
      percent: firstMatch(tag, /data-percent="([^"]+)"/),
      title: strip(firstMatch(section, /dsh-wp-group-title"[^>]*>([^<]*)</) || ''),
      summary: strip(firstMatch(section, /dsh-wp-group-sub"[^>]*>([^<]*)</) || ''),
    }
  })
}

// ─────────────────────────────── Scenario runner ───────────────────────────────

const scenarioResults = []

async function recordScenario(name, { payload, sessionId, runtime, session, note = '' }) {
  const html = await renderDashboard(runtime.plansPayload(sessionId).sessions, sessionId)
  const article = sliceArticle(html, sessionId)
  const card = article ? readCard(article) : null
  const payloadSession = findPayload(runtime, session)
  let replay = null
  try {
    replay = reconstructFromSession(session)
  } catch (error) {
    replay = { error: String(error?.message ?? error) }
  }
  const facts = {
    name,
    note,
    payload: payloadSession
      ? {
        phase: payloadSession.phase,
        statuses: (payloadSession.statuses || []).map((item) => ({
          id: item.subtaskId, status: item.status, progress: item.progress,
        })),
        stats: payloadSession.stats,
      }
      : null,
    replay: replay
      ? { phase: replay.phase, stale: replay.stale ?? null, statuses: (replay.statuses || []).map((item) => ({ id: item.subtaskId, status: item.status, progress: item.progress })) }
      : null,
    dom: card,
    groups: readGroups(html),
    hidden: !card,
  }
  scenarioResults.push(facts)
  console.log(`\n### ${name}`)
  console.log(JSON.stringify(facts))
  return facts
}

async function simpleScenario(name, specs, actions, options = {}) {
  const session = makeSession(`s-t5-${name}`)
  const plan = makePlan({ key: name, sessionId: session.id, specs, createdAt: options.createdAt ?? NOW })
  session.append('user/message', buildPlanMessage(plan))
  const record = makeRecord(plan, options.recordPatch)
  const runtime = makeRuntime(session, record)
  for (const action of actions) await action({ runtime, session, record, plan })
  return recordScenario(name, {
    payload: runtime.plansPayload(session.id),
    sessionId: session.id,
    runtime,
    session,
    note: options.note ?? '',
  })
}

function makeDispatchCtx(behaviours) {
  const startActivation = async (spec) => {
    const label = String(spec?.label ?? '')
    const id = firstMatch(label, /:([A-Za-z]+\d+)\s/) || 'T?'
    const behaviour = behaviours[id] ?? behaviours['*'] ?? 'hang'
    const childId = `child-${id}-${Math.random().toString(36).slice(2, 8)}`
    const dispose = async () => {}
    if (behaviour === 'quick') {
      return { childId, dispose, result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text: `${id} completed` }] }) }
    }
    if (behaviour === 'fail') {
      return { childId, dispose, result: Promise.resolve({ stopReason: 'error', output: [{ type: 'text', text: `${id} failed` }] }) }
    }
    if (typeof behaviour === 'number') {
      return {
        childId,
        dispose,
        result: new Promise((resolve) => setTimeout(() => resolve({ stopReason: 'completed', output: [{ type: 'text', text: `${id} completed` }] }), behaviour)),
      }
    }
    return { childId, dispose, result: new Promise(() => {}) }
  }
  return {
    logger: { warn() {} },
    subagents: { startActivation },
    sessions: { get: () => undefined, list: () => [], eventAt: () => undefined },
  }
}

async function dispatchScenario(name, specs, behaviours, options = {}) {
  const session = makeSession(`s-t5-${name}`)
  const plan = makePlan({ key: name, sessionId: session.id, specs })
  session.append('user/message', buildPlanMessage(plan))
  const record = makeRecord(plan)
  const runtime = makeRuntime(session, record)
  // dispatchPlan's total-budget timer is unref'd; in a standalone script with no other ref handles,
  // Node would exit while waiting for a hanging subagent. This keepAlive just keeps the process alive until the budget fires.
  const keepAlive = setInterval(() => {}, 1_000)
  try {
    await dispatchPlan(makeDispatchCtx(behaviours), record, {
      agent: { session, options: {} },
      signal: new AbortController().signal,
      idleTimeoutMs: 60_000,
      childTimeoutMs: 60_000,
      totalTimeoutMs: options.totalTimeoutMs ?? 30_000,
    })
  } finally {
    clearInterval(keepAlive)
  }
  if (options.writeResult) {
    const result = {
      planId: plan.planId,
      sessionId: session.id,
      dispatchedAt: record.dispatchedAt ?? NOW,
      statuses: record.statuses,
      stats: computeStats(record.statuses),
      phase: record.phase,
      errors: record.errors ?? [],
    }
    session.append('user/message', buildResultMessage(result))
  }
  return recordScenario(name, {
    payload: runtime.plansPayload(session.id),
    sessionId: session.id,
    runtime,
    session,
    note: options.note ?? '',
  })
}

// ─────────────────────────────── Structural enumeration matrix ───────────────────────────────

function bucket(value) {
  if (value === null) return 'null'
  if (value === 0) return '0'
  if (value >= 100) return '100'
  return '1-99'
}

/** Same ring-percentage basis as client.ts:1475 planCounts (depends only on done/total). */
function ringPercent(stats) {
  return stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : null
}

function enumerateReachable() {
  const progressChoices = [0, 5, 10, 40, 50, 95, 99, 100]
  const rows = new Map()
  for (let n = 1; n <= 3; n += 1) {
    const statusVectors = []
    const buildStatuses = (index, acc) => {
      if (index === n) { statusVectors.push([...acc]); return }
      for (const status of STATUSES) buildStatuses(index + 1, [...acc, status])
    }
    buildStatuses(0, [])
    for (const statuses of statusVectors) {
      const slots = statuses.map((status, i) => ({ status, id: `T${i + 1}` }))
      const progressVectors = []
      const buildProgress = (index, acc) => {
        if (index === n) { progressVectors.push([...acc]); return }
        const { status } = slots[index]
        // done/pending are forced to 100/0 by applyStatus, so enumerating them is meaningless.
        const choices = status === 'done' ? [100] : status === 'pending' ? [0] : progressChoices
        for (const progress of choices) buildProgress(index + 1, [...acc, progress])
      }
      buildProgress(0, [])
      for (const progress of progressVectors) {
        const sample = slots.map((slot, i) => ({ subtaskId: slot.id, title: slot.id, department: 'qa', status: slot.status, progress: progress[i] }))
        const snapshot = derivePlanSnapshot(sample)
        const phase = planPhase(snapshot.statuses, false)
        const ring = ringPercent(snapshot.stats)
        const weighted = snapshot.stats.progress
        const key = `${phase}|${bucket(ring)}|${bucket(weighted)}`
        const entry = rows.get(key) ?? { phase, ring: bucket(ring), weighted: bucket(weighted), count: 0, sample: null }
        entry.count += 1
        if (!entry.sample) entry.sample = sample.map((item) => `${item.subtaskId}:${item.status}@${item.progress}`).join(' ')
        rows.set(key, entry)
      }
    }
  }
  return [...rows.values()].sort((a, b) => a.phase.localeCompare(b.phase) || a.ring.localeCompare(b.ring) || a.weighted.localeCompare(b.weighted))
}

// ───────────────────────────────── Main flow ─────────────────────────────────

async function main() {
  await simpleScenario('pending', [{ id: 'T1' }, { id: 'T2' }], [], { note: 'New plan, all pending' })

  await simpleScenario('executing-partial-done', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
  ], { note: 'T1 done, T2 not yet started (review/pause gap)' })

  await simpleScenario('executing-active-40', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'in_progress', progress: 40 }),
  ], { note: 'T1 at 40%, ring 0%' })

  await simpleScenario('in-progress-100', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'in_progress', progress: 100 }),
  ], { note: 'Tool allows in_progress + progress=100' })

  await simpleScenario('executing-ring-0-weighted-100', [{ id: 'T1' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'in_progress', progress: 100 }),
  ], { note: 'Single task in_progress@100: ring 0%, weighted 100%, two progress values on one card' })

  await simpleScenario('executing-ring-50-weighted-100', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T2', status: 'in_progress', progress: 100 }),
  ], { note: 'T1 done + T2 in_progress@100: ring 50%, weighted 100%' })

  await simpleScenario('integrating', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T2', status: 'done' }),
  ], { note: 'All done, result message not yet written (the main scenario in the user screenshot)' })

  await simpleScenario('done', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T2', status: 'done' }),
    ({ runtime, session, record, plan }) => {
      const result = {
        planId: plan.planId,
        sessionId: session.id,
        dispatchedAt: NOW,
        statuses: record.statuses,
        stats: computeStats(record.statuses),
        phase: record.phase,
        errors: [],
      }
      session.append('user/message', buildResultMessage(result))
      record.resultWritten = true
      record.phase = 'done'
    },
  ], { note: 'Result message written; dispatchTool sets phase to done' })

  await simpleScenario('blocked-update', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T2', status: 'blocked' }),
  ], { note: 'update marks blocked without passing progress (stays 0)' })

  await simpleScenario('blocked-and-active', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'blocked' }),
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T2', status: 'in_progress', progress: 40 }),
  ], { note: 'One plan has both blocked and in_progress' })

  await simpleScenario('blocked-ring-0-weighted-100', [{ id: 'T1' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'blocked', progress: 100 }),
  ], { note: 'Single task blocked@100: ring 0%, weighted 100%, badge says stuck' })

  await simpleScenario('blocked-ring-50-weighted-100', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T2', status: 'blocked', progress: 100 }),
  ], { note: 'T1 done + T2 blocked@100: ring 50%, weighted 100%' })

  await dispatchScenario('blocked-dispatch', [
    { id: 'T1' }, { id: 'T2' }, { id: 'T3', dependsOn: ['T2'] },
  ], { T1: 'quick', T2: 'fail', T3: 'hang' }, { writeResult: true, note: 'Real dispatch: T2 subagent fails -> blocked@100, T3 dependency cascades blocked@0' })

  await dispatchScenario('paused-partial', [
    { id: 'T1' }, { id: 'T2' }, { id: 'T3', dependsOn: ['T2'] },
  ], { T1: 'quick', T2: 'hang', T3: 'hang' }, { totalTimeoutMs: 400, writeResult: true, note: 'Real dispatch: budget expires, T1 completes, the rest return to pending' })

  await dispatchScenario('paused-100', [
    { id: 'T1' },
  ], { T1: 600 }, { totalTimeoutMs: 400, writeResult: true, note: 'Last subtask completes after the deadline -> all done but takes the paused branch' })

  await simpleScenario('cancelled-hidden', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T2', status: 'done' }),
    async ({ runtime, session }) => { await runtime.cancelPlan({ session }, { reason: 'T5 scan' }) },
  ], { note: 'After cancel, payload.phase=cancelled, but the Dashboard filters cancelled before grouping -> the card is invisible' })

  await simpleScenario('cancelled-resurrected', [{ id: 'T1' }, { id: 'T2' }], [
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T2', status: 'done' }),
    async ({ runtime, session }) => { await runtime.cancelPlan({ session }, { reason: 'T5 scan' }) },
    ({ runtime, session }) => update(runtime, session, { subtaskId: 'T1', status: 'done' }),
  ], { note: 'After cancel, a no-op update recomputes the live phase back to integrating (the card is resurrected); replay is still cancelled' })

  await simpleScenario('stale-pending', [{ id: 'T1' }, { id: 'T2' }], [], {
    createdAt: OLD,
    note: 'Not dispatched and older than 10 minutes: serialisePlan turns pending into cancelled, but reconstruct still returns pending+stale',
  })

  {
    const session = makeSession('s-t5-degraded')
    const record = {
      plan: null,
      planId: 'wp-t5-degraded',
      title: 'Auto-decomposition degraded',
      phase: 'degraded',
      statuses: [],
      errors: ['planner unavailable'],
      degraded: true,
      error: 'planner unavailable',
      createdAt: NOW,
      updatedAt: NOW,
      dispatchedAt: null,
      dispatchPromise: null,
      planMode: false,
      conversationContext: '',
    }
    session.append('user/message', {
      content: [{ type: 'text', text: 'Degraded' }],
    })
    const runtime = makeRuntime(session, record)
    await recordScenario('degraded', {
      payload: runtime.plansPayload(session.id),
      sessionId: session.id,
      runtime,
      session,
      note: '0 subtasks: ring —, badge scheduling failed, now "not started yet", next "no next step, this matter is complete"',
    })
  }

  console.log('\n\n## Structural enumeration: all reachable (status-phase × ring percent × weighted percent)')
  const matrix = enumerateReachable()
  for (const row of matrix) {
    console.log(`| ${row.phase} | ${row.ring} | ${row.weighted} | ${row.count} | ${row.sample} |`)
  }

  console.log('\n\n## All-scenario summary')
  for (const result of scenarioResults) {
    const dom = result.dom
    console.log(JSON.stringify({
      name: result.name,
      phase: result.payload?.phase,
      replayPhase: result.replay?.phase,
      hidden: result.hidden,
      pct: dom?.pctText ?? null,
      badge: dom?.badge ?? null,
      now: dom?.nowText ?? null,
      dataState: dom?.dataState ?? null,
      weighted: dom?.weighted ?? null,
      stage: dom?.stageCollapses?.[0] ?? null,
      itemProgress: dom?.subtaskProgress ?? [],
      guide: dom?.guide ?? {},
      groups: result.groups,
    }))
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

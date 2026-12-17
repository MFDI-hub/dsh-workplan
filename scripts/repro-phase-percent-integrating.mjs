#!/usr/bin/env node
/**
 * T2 minimal reproduction: the same card shows "100%" and "Wrapping up" at once.
 *
 * Symptom
 * -------
 * All subtasks of the plan are done, but the plan-level phase is still `integrating`
 * (locale.zh phase.integrating = "Wrapping up"), so the card shows:
 *   - ring chart / percentage: planCounts(stats) = round(done / total * 100) = 100%
 *   - phase pill: phase = integrating → "Wrapping up"
 *   - summary "now": all done → "All done"
 * The three texts contradict each other, and all come from the same payload.
 *
 * Why this is not synthetic
 * -------------------------
 * This script does not mock business functions:
 *   1. The plan record is created with `createStatuses()`; status changes go through the real
 *      `runtime.updateStatus()` (the same implementation as the dsh_workplan_update tool);
 *   2. The payload goes through the real `runtime.plansPayload()` (the same implementation as the /dsh-workplan/plans route);
 *   3. The DOM is rendered with the real `client.js` + the same React stub as tests/*.test.ts.
 *
 * Two scenarios
 * -------------
 * A. Minimal input (3 status changes): plan + T1 done + T2 done.
 *    The last updateStatus runs `record.phase = planPhase(record.statuses)`;
 *    all done with no resultSeen → integrating, while stats are derived from the same statuses,
 *    done=total=2, progress=100.
 * B. Persistence scenario: this round's result has been written to the session (resultSeen=true, replay should be done),
 *    and the main agent, reviewing per the prompt, marks T2 in_progress and then done.
 *    updateStatus again uses only planPhase(statuses) (default resultSeen=false):
 *    the live cache becomes integrating, while replaying the same session log gives done.
 *    That is: without a refresh it shows "100% + Wrapping up", and after a refresh it becomes "Done".
 *
 * Usage
 * -----
 *   node scripts/repro-phase-percent-integrating.mjs
 *       Reproduction mode: requires the contradiction to appear; by default runs 3 times and compares fingerprints (stability gate).
 *   node scripts/repro-phase-percent-integrating.mjs --runs 3
 *       Explicitly set the repeat count.
 *   node scripts/repro-phase-percent-integrating.mjs --expect-fixed
 *       Post-fix mode (used since 1.5.2): requires phase=done when the plan is fully complete,
 *       pill "Done", live and replay consistent, and no I8/I9 warnings in the payload.
 *
 * Note: the default reproduction mode asserts that "the old bug still exists"; after the 1.5.2 fix it necessarily FAILs
 * — that is exactly the evidence the fix works. For daily regression use --expect-fixed (should PASS).
 *
 * Exit code: 0 = goal of the current mode achieved; 1 = not achieved (contradiction not reproduced, or still present after the fix).
 */
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  buildPlanMessage,
  buildResultMessage,
  computeStats,
  createStatuses,
  derivePlanSnapshot,
} from '../lib/plan.js'
import { createWorkplanRuntime, reconstructFromSession } from '../lib/runtime.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const EXPECT_FIXED = process.argv.includes('--expect-fixed')
const runsFlag = process.argv.indexOf('--runs')
const RUNS = runsFlag >= 0 ? Math.max(1, Number(process.argv[runsFlag + 1]) || 1) : 3

let failures = 0
function check(name, ok, detail) {
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name} — ${detail}`)
  if (!ok) failures += 1
}

const PLAN_CREATED_AT = 1_700_000_000_000

function makePlan() {
  return {
    planId: 'wp-t2-phase-percent',
    sessionId: 's-t2',
    createdTurn: 1,
    createdAt: PLAN_CREATED_AT,
    title: 'T2: minimal reproduction of 100% and "Wrapping up" coexisting',
    taskUnderstanding: {
      deliverable: 'replayable reproduction evidence',
      successCriteria: ['three runs reach the same conclusion'],
      constraints: [],
      knownFacts: [],
      unknowns: [],
      assumptions: [],
    },
    contradictions: {
      primary: {
        statement: 'All subtasks complete (100%) and the plan "Wrapping up" appear on the same card at the same time',
        evidence: ['payload.phase=integrating', 'payload.stats.done=total', 'stats.progress=100'],
        whyPrimary: 'This is a user-visible self-contradiction',
      },
      secondary: [],
      transformationConditions: [],
    },
    stages: [{
      id: 'S1',
      name: 'Single-stage minimal plan',
      goal: 'Reach the finishing state with minimal input',
      checkpoint: 'Capture payload and DOM at the same moment',
      subtasks: [
        {
          id: 'T1',
          title: 'Capture status snapshot',
          department: 'qa',
          role: 'QA engineer',
          objective: 'Capture the raw state at the moment of contradiction',
          method: ['read plansPayload'],
          inputs: [],
          outputs: ['payload JSON'],
          dependsOn: [],
          acceptance: ['field values are visible'],
          risk: 'none',
        },
        {
          id: 'T2',
          title: 'Render and verify the card',
          department: 'qa',
          role: 'QA engineer',
          objective: 'Confirm the card shows both 100% and Wrapping up',
          method: ['real client.js render'],
          inputs: ['payload'],
          outputs: ['DOM fragment'],
          dependsOn: ['T1'],
          acceptance: ['both texts appear at the same time'],
          risk: 'none',
        },
      ],
    }],
    risks: [],
    verification: [],
    practiceLoop: null,
  }
}

/** Same session stub as tests/workplan-budget-pause.test.ts: implements only the interface replay actually uses. */
function makeSession(id) {
  const events = []
  return {
    id,
    header: { createdAt: PLAN_CREATED_AT },
    get seq() { return events.length },
    append(type, data) { events.push({ type, data }); return data },
    eventAt: (seq) => events[seq],
    events,
  }
}

/** Same shape as the record stored by runtime.maybePlan(); do not hand-set stats, always compute them from statuses. */
function makeRecord(plan) {
  return {
    plan,
    planId: plan.planId,
    title: plan.title,
    phase: 'pending',
    statuses: createStatuses(plan),
    errors: [],
    degraded: false,
    createdAt: plan.createdAt,
    updatedAt: plan.createdAt,
    dispatchedAt: null,
    dispatchPromise: null,
    planMode: false,
    conversationContext: '',
  }
}

function sessionDigest(session) {
  const { statuses, stats } = {
    statuses: (session.statuses || []).map((item) => ({
      subtaskId: item.subtaskId,
      status: item.status,
      progress: item.progress,
    })),
    stats: session.stats,
  }
  return {
    phase: session.phase,
    stats,
    statuses,
    percentFromDoneRatio: stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : null,
  }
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
      const name = key === 'className' ? 'class' : key
      attrs += ` ${name}="${String(value).replace(/"/g, '&quot;')}"`
    }
    return `<${node.type}${attrs}>${(node.children || []).map(render).join('')}</${node.type}>`
  }
  return render
}

async function renderDashboard(sessions) {
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (spec) => { loaded = spec } } }
  globalThis.document = {
    getElementById: () => null,
    createElement: () => ({ id: '', textContent: '', setAttribute: () => {} }),
    head: { appendChild: () => {} },
  }

  const stateFixture = { loading: false, sessions, error: null, updatedAt: PLAN_CREATED_AT }
  let firstState = true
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
      if (firstState) { firstState = false; return [stateFixture, () => {}] }
      return [init, () => {}]
    },
    useEffect: () => {},
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
  }

  const clientPath = path.resolve(ROOT, 'client.js')
  await import(`${pathToFileURL(clientPath).href}?t2phase=${Date.now()}${Math.random()}`)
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

function sliceArticle(html, sessionId) {
  const at = html.indexOf(`data-session-id="${sessionId}"`)
  if (at < 0) throw new Error(`No ${sessionId} found in the render result`)
  const start = html.lastIndexOf('<article', at)
  const end = html.indexOf('</article>', at)
  if (start < 0 || end < 0) throw new Error(`The article for ${sessionId} is not closed`)
  return html.slice(start, end + '</article>'.length)
}

function firstMatch(text, re) {
  const match = text.match(re)
  return match ? match[1] : null
}

function readCardFacts(article) {
  return {
    planvizTag: firstMatch(article, /(<div class="dsh-wp-planviz"[^>]*>)/),
    dataPercent: firstMatch(article, /class="dsh-wp-planviz"[^>]*data-percent="([^"]+)"/),
    dataState: firstMatch(article, /class="dsh-wp-planviz"[^>]*data-state="([^"]+)"/),
    pctText: firstMatch(article, /<span class="dsh-wp-planviz-pct">([^<]*)<\/span>/),
    scopeText: firstMatch(article, /<span class="dsh-wp-planviz-scope">([^<]*)<\/span>/),
    nowText: firstMatch(article, /<span class="dsh-wp-planviz-now-text">([^<]*)<\/span>/),
    badgeText: (firstMatch(article, /<span class="dsh-wp-collapse-badge">([\s\S]*?)<\/span>\s*<\/button>/) || '')
      .replace(/<[^>]+>/g, '')
      .trim(),
    has100: article.includes('100%'),
    // Note: do not use article.includes('Wrapping up') to detect the pill—the plan title may contain
    // those words too (this script's fixture title does). Only trust the collapse-badge text for the pill.
    hasIntegratingLabel: (firstMatch(article, /<span class="dsh-wp-collapse-badge">([\s\S]*?)<\/span>\s*<\/button>/) || '')
      .replace(/<[^>]+>/g, '')
      .trim() === 'Wrapping up',
    hasAllDone: article.includes('All done'),
  }
}

// ───────────────────────────────── Single run ─────────────────────────────────

async function runOnce(index) {
  // Scenario A: minimal input (plan + two status changes).
  const sessionA = makeSession(`s-t2-a-${index}`)
  const runtimeA = createWorkplanRuntime({ sessions: { list: () => [sessionA] }, logger: { warn() {} } })
  const planA = makePlan()
  planA.sessionId = sessionA.id
  const recordA = makeRecord(planA)
  runtimeA.state.records.set(sessionA.id, recordA)

  await runtimeA.updateStatus({ session: sessionA }, { subtaskId: 'T1', status: 'done' })
  await runtimeA.updateStatus({ session: sessionA }, { subtaskId: 'T2', status: 'done' })
  const payloadA = runtimeA.plansPayload(sessionA.id)
  const liveA = payloadA.sessions[0]

  // Scenario B: result message is persisted (replay should be done); the main agent changes status once more after review.
  const sessionB = makeSession(`s-t2-b-${index}`)
  const runtimeB = createWorkplanRuntime({ sessions: { list: () => [sessionB] }, logger: { warn() {} } })
  const planB = makePlan()
  planB.sessionId = sessionB.id
  const recordB = makeRecord(planB)
  runtimeB.state.records.set(sessionB.id, recordB)

  await runtimeB.updateStatus({ session: sessionB }, { subtaskId: 'T1', status: 'done' })
  await runtimeB.updateStatus({ session: sessionB }, { subtaskId: 'T2', status: 'done' })
  // dispatchTool behavior after the result message is appended successfully:
  recordB.phase = 'done'
  recordB.resultWritten = true
  sessionB.append('user/message', buildPlanMessage(planB))
  sessionB.append('user/message', buildResultMessage({
    planId: planB.planId,
    sessionId: sessionB.id,
    dispatchedAt: PLAN_CREATED_AT + 1000,
    statuses: recordB.statuses,
    errors: [],
    stats: computeStats(recordB.statuses),
    phase: 'integrating',
    resumeCount: 0,
    resumeAvailable: true,
  }))
  // Main agent reviews per the prompt: moves T2 back to in_progress, then confirms done.
  await runtimeB.updateStatus({ session: sessionB }, { subtaskId: 'T2', status: 'in_progress' })
  await runtimeB.updateStatus({ session: sessionB }, { subtaskId: 'T2', status: 'done' })
  const payloadB = runtimeB.plansPayload(sessionB.id)
  const liveB = payloadB.sessions[0]
  const replayB = reconstructFromSession(sessionB)
  if (replayB) replayB.stats = derivePlanSnapshot(replayB.statuses).stats

  const html = await renderDashboard([liveA])
  const article = sliceArticle(html, liveA.sessionId)
  const card = readCardFacts(article)

  const fingerprint = createHash('sha256')
    .update(JSON.stringify({
      a: sessionDigest(liveA),
      b: sessionDigest(liveB),
      replayB: { phase: replayB?.phase, stats: replayB?.stats },
      card: {
        dataPercent: card.dataPercent,
        dataState: card.dataState,
        pctText: card.pctText,
        scopeText: card.scopeText,
        nowText: card.nowText,
        badgeText: card.badgeText,
      },
    }))
    .digest('hex')

  return { index, liveA, liveB, replayB, card, fingerprint, payloadA }
}

// ─────────────────────────────────── Main flow ───────────────────────────────────

const results = []
for (let index = 1; index <= RUNS; index += 1) results.push(await runOnce(index))
const first = results[0]
const { liveA, liveB, replayB, card } = first

console.log(`\n=== Raw state snapshot from run 1 (plansPayload.sessions[0]) ===`)
console.log(JSON.stringify({
  sessionId: liveA.sessionId,
  phase: liveA.phase,
  stats: liveA.stats,
  statuses: liveA.statuses.map((item) => ({
    subtaskId: item.subtaskId,
    status: item.status,
    progress: item.progress,
    finishedAt: item.finishedAt,
  })),
}, null, 2))

console.log(`\n=== Key card fragments rendered from the same payload by client.js ===`)
console.log(`planviz opening tag: ${card.planvizTag}`)
console.log(`Percentage: ${card.pctText} · ${card.scopeText}`)
console.log(`"Now": ${card.nowText}`)
console.log(`Phase pill: ${card.badgeText}`)
console.log(`Card contains "100%"=${card.has100}, "Wrapping up"=${card.hasIntegratingLabel}, "All done"=${card.hasAllDone}`)

console.log(`\n=== Scenario B: another update after the result has been persisted ===`)
console.log(`Live cache (plansPayload): phase=${liveB.phase} · done=${liveB.stats.done}/${liveB.stats.total} · progress=${liveB.stats.progress}`)
console.log(`Session log replay (reconstructFromSession): phase=${replayB?.phase} · done=${replayB?.stats?.done}/${replayB?.stats?.total} · progress=${replayB?.stats?.progress}`)

console.log(`\n=== Stability (${RUNS} consecutive runs; identical fingerprints mean stable) ===`)
for (const item of results) console.log(`Run ${item.index}: ${item.fingerprint.slice(0, 16)}…  phase=${item.liveA.phase} pct=${item.card.pctText} badge=${item.card.badgeText}`)
const stable = results.every((item) => item.fingerprint === first.fingerprint)
check('Stability', stable, stable ? `${RUNS}/${RUNS} runs have identical fingerprints` : 'fingerprints differ between runs (flaky)')

console.log('\n=== Assertions ===')
if (EXPECT_FIXED) {
  check(
    'Scenario A plan-level phase is done (all complete is terminal)',
    liveA.phase === 'done',
    `payload.phase=${liveA.phase}`,
  )
  check(
    'Scenario A stats show all complete',
    liveA.stats.done === liveA.stats.total && liveA.stats.total === 2 && liveA.stats.progress === 100,
    `done=${liveA.stats.done}/${liveA.stats.total} · progress=${liveA.stats.progress}`,
  )
  check(
    'Scenario A card pill is Done and "Wrapping up" no longer appears',
    card.badgeText === 'Done' && card.hasIntegratingLabel === false,
    `badge=${card.badgeText} · hasIntegrating=${card.hasIntegratingLabel}`,
  )
  check(
    'Scenario A no longer shows "100% + Wrapping up" on the same card',
    !(card.dataPercent === '100' && card.hasIntegratingLabel),
    `data-percent=${card.dataPercent} · hasIntegrating=${card.hasIntegratingLabel}`,
  )
  check(
    'Scenario A chart state matches the pill',
    card.dataState === 'done' && card.badgeText === 'Done',
    `data-state=${card.dataState} · badge=${card.badgeText}`,
  )
  check(
    'Scenario B live cache matches log replay',
    liveB.phase === 'done' && replayB?.phase === 'done',
    `live=${liveB.phase} · replay=${replayB?.phase}`,
  )
  check(
    'Scenario A payload has no invariant warnings',
    !Array.isArray(liveA.violations) || liveA.violations.length === 0,
    `violations=${JSON.stringify(liveA.violations ?? null)}`,
  )
} else {
  check(
    'Scenario A plan-level phase is integrating',
    liveA.phase === 'integrating',
    `payload.phase=${liveA.phase}`,
  )
  check(
    'Scenario A stats show all complete',
    liveA.stats.done === liveA.stats.total && liveA.stats.total === 2 && liveA.stats.progress === 100,
    `done=${liveA.stats.done}/${liveA.stats.total} · progress=${liveA.stats.progress}`,
  )
  check(
    'Scenario A card shows 100% / All done / Wrapping up at the same time',
    card.dataPercent === '100' && card.pctText === '100%' && card.nowText === 'All done' && card.badgeText === 'Wrapping up',
    `data-percent=${card.dataPercent} · pct=${card.pctText} · now=${card.nowText} · badge=${card.badgeText}`,
  )
  check(
    'Scenario B live cache and log replay disagree',
    liveB.phase === 'integrating' && replayB?.phase === 'done',
    `live=${liveB.phase} · replay=${replayB?.phase} (flips on refresh)`,
  )
  console.log('\nConclusion: if all assertions above PASS, the contradiction is reproduced on the real code path.')
}

console.log(`\n${failures === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failures})`}`)
process.exit(failures === 0 ? 0 : 1)

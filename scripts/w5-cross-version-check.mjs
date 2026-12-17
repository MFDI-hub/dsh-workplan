/*
 * W5 cross-version joint test:
 *  A. The same real session log slice (root.jsonl 6867..7175), driven respectively by 1.8.19 (bc0384c,
 *     the version loaded at the time of the incident) and the current source, comparing cancel → present → dispatch → steer.
 *  B. A superseded envelope written by the current source, handed to the 1.8.19 read side, verifying "safe downgrade to cancelled".
 *
 * Usage: node w5_cross_version.mjs <oldRuntime.js> <newRuntime.js> <newPlan.js>
 */
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const [OLD_RUNTIME, NEW_RUNTIME, NEW_PLAN] = process.argv.slice(2)
if (!OLD_RUNTIME || !NEW_RUNTIME || !NEW_PLAN) {
  throw new Error('usage: node w5_cross_version.mjs <oldRuntime.js> <newRuntime.js> <newPlan.js>')
}
const newRt = await import(NEW_RUNTIME)
const newPlan = await import(NEW_PLAN)
const oldRt = await import(OLD_RUNTIME)

// [R-W5-01] the incident root-session log is an external fixture; override with W5_ROOT_LOG
const LOG = process.env.W5_ROOT_LOG ?? '/Users/open/Documents/Stocks/_baseline_work/root/root.jsonl'
const A = 'wp-bea31753-ec5f-4d97-89b6-c673308113e3'
const B = 'wp-4ad0038f-ef9c-4e9b-8907-9a3f414fe246'
const result = {}

/* ---------- A. Real log slice A/B ---------- */
function loadSlice(lo, hi) {
  const events = []
  let lineSha = null
  let productionError = null
  for (const line of readFileSync(LOG, 'utf8').split('\n')) {
    if (!line) continue
    let obj
    try { obj = JSON.parse(line) } catch { continue }
    const seq = obj.seq
    if (!Number.isInteger(seq)) continue
    if (seq === 7168) lineSha = createHash('sha256').update(line).digest('hex')
    if (seq === 7175) productionError = obj.data?.message?.content?.[0]?.text ?? null
    if (seq < lo || seq > hi) continue
    events.push({ type: obj.type, data: obj.data })
  }
  return { events, lineSha, productionError }
}
function makeSession(events, id) {
  return {
    id,
    header: { createdAt: 1793490000000 },
    get seq() { return events.length },
    append(type, data) { events.push({ type, data }); return data },
    eventAt(i) { return events[i] },
  }
}
function makeCtx() {
  return {
    logger: { warn() {} },
    subagents: { startActivation: async () => { throw new Error('W5: must not start a child') } },
    sessions: { get: () => undefined, list: () => [], eventAt: () => undefined },
    get: () => undefined,
    cwd: '/Users/open/Documents/Stocks',
  }
}
async function drive(mod, session, runtime) {
  const out = {}
  const recA = mod.reconstructFromSession(session, A)
  const recB = mod.reconstructFromSession(session, B)
  out.reconstructA = { phase: recA?.phase, cancelled: recA?.cancelled === true, cancelRecorded: recA?.cancelRecorded === true, done: recA?.statuses?.filter((s) => s.status === 'done').length, total: recA?.statuses?.length }
  out.reconstructB = { phase: recB?.phase, done: recB?.statuses?.filter((s) => s.status === 'done').length, total: recB?.statuses?.length }
  const verdict = () => {
    if (typeof runtime.presentDenialVerdict === 'function') {
      const v = runtime.presentDenialVerdict({ session })
      return v ? { code: v.code, message: v.message } : null
    }
    const message = runtime.presentDenialReason({ session })
    return message ? { code: 'NO_CODE_1_8_19', message } : null
  }
  out.presentBeforeCancel = verdict()
  const c = await runtime.cancelPlan({ session }, { planId: A, reason: 'W5 joint test: real log slice replay' })
  out.cancel = { ok: c.ok, phase: c.phase, alreadyCancelled: c.alreadyCancelled === true, cancelRecorded: c.cancelRecorded === true }
  out.presentAfterCancel = verdict()
  const d = await runtime.dispatchTool({ session }, { planId: A }, undefined)
  out.dispatch = { ok: d.ok, code: d.code, phase: d.phase, remaining: d.remaining }
  const steered = []
  runtime.state.activeTurns.set(session.id, 26)
  await runtime.onTurnStopping({ agent: { session, steer: (m) => steered.push(m) }, turn: 26 })
  out.steers = steered.length
  out.steerHead = steered.map((m) => (m?.content ?? []).map((x) => x.text ?? '').join('').slice(0, 80))
  return out
}
{
  const sliceOld = loadSlice(6867, 7175)
  const sessionOld = makeSession(sliceOld.events.map((e) => ({ ...e })), 'w5-slice-old')
  const oldRuntime = oldRt.createWorkplanRuntime(makeCtx(), { version: 'w5-old' })
  const a = await drive(oldRt, sessionOld, oldRuntime)
  const sliceNew = loadSlice(6867, 7175)
  const sessionNew = makeSession(sliceNew.events.map((e) => ({ ...e })), 'w5-slice-new')
  const newRuntime = newRt.createWorkplanRuntime(makeCtx(), { version: 'w5-new' })
  const b = await drive(newRt, sessionNew, newRuntime)
  const strip = (s) => String(s ?? '').replace(/^Error: /, '')
  result.realSlice = {
    source: '_baseline_work/root/root.jsonl seq 6867..7175',
    event7168Sha256: sliceOld.lineSha,
    productionPresentError: sliceOld.productionError,
    old: a,
    current: b,
    oldMessageMatchesProductionError: strip(a.presentAfterCancel?.message) === strip(sliceOld.productionError),
    currentWouldStillDeny: b.presentAfterCancel !== null,
  }
}

/* ---------- B. Newly written superseded envelope → 1.8.19 read side ---------- */
function makePlan(planId, count, turn) {
  return {
    planId, sessionId: 'w5-supersede', createdTurn: turn, createdAt: 1000,
    title: `W5 downgrade test ${planId}`,
    contradictions: { primary: { statement: 'Being superseded does not equal being done' } },
    stages: [{ id: 'S1', name: 'Implementation', subtasks: Array.from({ length: count }, (_, i) => ({ id: `T${i + 1}`, title: `Step ${i + 1}`, department: 'engineering', dependsOn: i === 0 ? [] : [`T${i}`] })) }],
  }
}
function markDone(status) {
  status.status = 'done'; status.progress = 100; status.verification = 'structured'
  status.acceptance = [{ criterion: `${status.subtaskId} acceptance`, result: 'pass', evidence: 'w5' }]
  status.missingArtifacts = []
}
function settle(session, plan, statuses) {
  session.append('user/message', newPlan.buildResultMessage({
    planId: plan.planId, sessionId: session.id, dispatchedAt: 2000,
    statuses, errors: [], stats: newPlan.derivePlanSnapshot(statuses).stats, phase: 'executing',
  }))
}
function userMessage(id, text) {
  return { id, role: 'user', content: [{ type: 'text', text }] }
}
{
  const events = []
  const session = makeSession(events, 'w5-supersede')
  const planA = makePlan('wp-w5-a', 2, 1)
  const planB = makePlan('wp-w5-b', 2, 2)
  session.append('user/message', newPlan.buildPlanMessage(planA))
  session.append('user/message', newPlan.buildPlanMessage(planB))
  const statusesA = newPlan.createStatuses(planA)
  markDone(statusesA[0])
  settle(session, planA, statusesA)
  const statusesB = newPlan.createStatuses(planB)
  statusesB.forEach(markDone)
  settle(session, planB, statusesB)
  session.append('user/message', userMessage('w5-confirm', 'Confirm handing responsibility for wp-w5-a to wp-w5-b: item-by-item coverage has been checked.'))
  const runtime = newRt.createWorkplanRuntime(makeCtx(), { version: 'w5-write' })
  const cancelled = await runtime.cancelPlan({ session }, { planId: 'wp-w5-a', reason: 'Cancel first' })
  const superseded = await runtime.cancelPlan({ session }, {
    planId: 'wp-w5-a', disposition: 'superseded', reason: 'Responsibility transferred to the successor plan',
    supersededBy: { planId: 'wp-w5-b', mapping: [
      { from: 'T1', to: 'T1', basis: 'Same delivery responsibility' },
      { from: 'T2', to: 'T2', basis: 'Same delivery responsibility' },
    ] },
  })
  const envelopes = events.map((e) => newPlan.parseCancelMessage(e.data)).filter((p) => p?.disposition === 'superseded')
  const oldRecord = oldRt.reconstructFromSession(session, 'wp-w5-a')
  /*
   * The old read side sees cancelled (safe downgrade). Turn this record into the old runtime's
   * live record along the incident path (the old cancel tool is idempotent for an already-cancelled plan), then ask the old present gate:
   * it must refuse delivery — otherwise "downgraded to deliverable" is not a safe downgrade.
   */
  const oldRuntime = oldRt.createWorkplanRuntime(makeCtx(), { version: 'w5-old-read' })
  const oldCancel = await oldRuntime.cancelPlan({ session }, { planId: 'wp-w5-a', reason: 'W5 old read-side re-check' })
  const oldPresentMessage = oldRuntime.presentDenialReason({ session })
  const oldPresent = oldPresentMessage
    ? { denied: true, message: oldPresentMessage.slice(0, 140) }
    : { denied: false }
  const oldDispatch = await oldRuntime.dispatchTool({ session }, { planId: 'wp-w5-a' }, undefined)
  result.supersededDowngrade = {
    write: { cancelled: cancelled.phase, superseded: superseded.phase, code: superseded.code, coverage: superseded.coverage, envelopes: envelopes.length },
    envelopeFields: envelopes[0] ? Object.keys(envelopes[0]).sort() : null,
    oldReader: { phase: oldRecord?.phase, cancelled: oldRecord?.cancelled === true, superseded: oldRecord?.superseded === true, done: oldRecord?.statuses?.filter((s) => s.status === 'done').length, total: oldRecord?.statuses?.length },
    oldCancel: { ok: oldCancel.ok, phase: oldCancel.phase, alreadyCancelled: oldCancel.alreadyCancelled === true },
    oldPresent,
    oldDispatch: { ok: oldDispatch.ok, code: oldDispatch.code },
  }
}
console.log(JSON.stringify(result, null, 2))

/*
 * [R-W5-01] Release-checklist gate. These assertions only read the measured
 * fields above; the probe logic is unchanged. Exit 0 only when every invariant
 * that made the W5 A/B study meaningful still holds.
 */
const checks = []
const ck = (name, ok) => checks.push({ name, ok: ok === true })
const rs = result.realSlice
const sw = result.supersededDowngrade
ck('1.8.19 reproduces the production denial text', rs.oldMessageMatchesProductionError === true)
ck('1.8.19 traps the turn: present denied and steer fired', rs.old.presentAfterCancel !== null && rs.old.steers >= 1)
/*
 * [2.2.x][2026-11-09 T5] Assertion 3 criteria revision (1.11.0 wording → 2.2.x gate semantics; main agent G4 ruling option B):
 * The 1.11.0 original criterion "new present allows delivery and steer=0" is outdated. After 1.9.1(c6c3a0a) introduced EVIDENCE_GAP and
 * 1.11.0(71f0b65) introduced the cross-department requirement gate, the current gate that "judges all plans in the session together" first hits the evidence gap of the sibling plan wp-4ad0038f in the log slice (8/8 done but H1–H5 not handled);
 * 2.2.6's object-aware reading correctly parses this historical handoff, and present returning EVIDENCE_GAP is exactly the design semantics of this version's evidence gate (not a regression).
 * New criterion: no cancel trap (steers=0) and the present denial code is EVIDENCE_GAP, with the denial reason being an unfulfilled handoff.
 * Basis and two actual measurements: workspace root _t5_release_execution_20261109/w5-verdict-diagnosis-T5.md.
 */
ck('current does not trap: no steer; 2.2.x evidence gate denies present with EVIDENCE_GAP',
   rs.current.steers === 0 && rs.current.presentAfterCancel?.code === 'EVIDENCE_GAP'
     && (rs.current.presentAfterCancel.message ?? '').includes('requirements not fulfilled'))
ck('current still refuses dispatch on a terminal plan', rs.current.dispatch.code === 'PLAN_CANCELLED')
ck('superseded write yields one full-coverage envelope', sw.write.superseded === 'superseded' && sw.write.coverage === 'full' && sw.write.envelopes === 1)
ck('old reader downgrades superseded to cancelled and still refuses', sw.oldReader.phase === 'cancelled' && sw.oldReader.superseded === false && sw.oldPresent.denied === true && sw.oldDispatch.code === 'PLAN_CANCELLED')
const failed = checks.filter((c) => !c.ok)
console.log('\nW5 CROSS-VERSION:')
for (const c of checks) console.log(`  ${c.ok ? 'PASS' : 'FAIL'} ${c.name}`)
console.log(failed.length === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${failed.length})`)
process.exit(failed.length === 0 ? 0 : 1)

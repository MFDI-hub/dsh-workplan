#!/usr/bin/env node
/*
 * [2.2.0][T6] E2E evidence script for six capabilities (read-only JSONL; does not call dsh-workplan tools).
 *
 * Usage:
 *   node scripts/e2e-2.2.0-evidence.mjs \
 *     --main /path/to/main-session.v4.jsonl \
 *     [--child /path/to/child-1.v4.jsonl ...] [--json]
 *
 * The input is plaintext JSONL from a DSH session (`zstd -dc session.v4.jsonl.zstd > /tmp/main.jsonl`
 * decompresses it first). The script is read-only: it dispatches nothing, changes no plan, and writes no files.
 *
 * Six checks (consistent with the T1/T2 ledger and plan wp-8f6e5d1a):
 *   C1 Instant completion notice: each done settlement pushes exactly 1 notice, before the turn-level result, ≤5 seconds (when child-session logs are available)
 *   C2 Child→main start-announcement channel: noticeChannel is observed and target=this round's main session id;
 *      whether the child prompt uses the host contract agent_id and no longer contains target:"lead"
 *   C3 Enough time based on the announcement: whether deadlineAt - startedAt equals the explicit timeoutMs or the derived estimate
 *      (plus extendMs from timeJournal), aligned to the millisecond
 *   C4 Extension/warning: whether timeJournal has an extend record; whether timeWarning is recorded
 *   C5 No fixed completion time: whether the child prompt contains "no fixed completion time / negotiated upper bound" and no hard fixed commitment
 *   C6 Reasoning tier: whether the plan gives each item low/high/max; whether the child-session descriptor's
 *      agentReasoningEffort equals that subtask's own tier (not inherited from the main Agent)
 *
 * Note: this script does not replace a real run; it only checks the raw records left by a real run
 * item by item against fixed criteria. When data is missing it outputs BLOCKED/PARTIAL and never writes PASS for "not seen".
 */
import fs from 'node:fs'

function parseArgs(argv) {
  const out = { main: '', children: [], json: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--main') out.main = argv[++i] || ''
    else if (arg === '--child') out.children.push(argv[++i] || '')
    else if (arg === '--json') out.json = true
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/e2e-2.2.0-evidence.mjs --main <main.jsonl> [--child <child.jsonl> ...] [--json]')
      process.exit(0)
    } else {
      console.error(`Unknown argument: ${arg}`)
      process.exit(2)
    }
  }
  if (!out.main) {
    console.error('Missing --main <main.jsonl>')
    process.exit(2)
  }
  return out
}

function readJsonl(file) {
  const text = fs.readFileSync(file, 'utf8')
  const rows = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try { rows.push(JSON.parse(trimmed)) } catch { /* skip bad lines; do not abort evidence collection */ }
  }
  return rows
}

function contentText(event) {
  const data = event?.data
  if (typeof data === 'string') return data
  if (!data || typeof data !== 'object') return ''
  const content = Array.isArray(data.content) ? data.content
    : (data.message && Array.isArray(data.message.content) ? data.message.content : null)
  if (!Array.isArray(content)) return ''
  return content.filter((item) => item && item.type === 'text').map((item) => item.text || '').join('\n')
}

function blocks(rows, begin, end) {
  const out = []
  for (const event of rows) {
    const text = contentText(event)
    if (!text || !text.includes(begin)) continue
    const re = new RegExp(`${escapeRe(begin)}\\s*(\\{[\\s\\S]*?\\})\\s*${escapeRe(end)}`, 'g')
    let match
    while ((match = re.exec(text))) {
      try {
        const parsed = JSON.parse(match[1])
        out.push({ event, value: parsed })
      } catch { /* skip bad blocks; the missing-data path reports them */ }
    }
  }
  return out
}

function escapeRe(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function planSubtasks(planRecord) {
  const plan = planRecord?.plan || planRecord || {}
  const stages = Array.isArray(plan.stages) ? plan.stages : []
  const out = []
  for (const stage of stages) {
    for (const subtask of Array.isArray(stage?.subtasks) ? stage.subtasks : []) {
      if (subtask && typeof subtask.id === 'string') out.push(subtask)
    }
  }
  return out
}

function findSessionId(rows) {
  const header = rows.find((event) => event?.type === 'session')
  return typeof header?.id === 'string' ? header.id : ''
}

function mainReasoningEffort(rows) {
  let effort = ''
  for (const event of rows) {
    if (event?.type === 'model/selection' && typeof event?.data?.reasoningEffort === 'string') {
      effort = event.data.reasoningEffort
    }
  }
  return effort
}

function childInfo(file) {
  const rows = readJsonl(file)
  const header = rows.find((event) => event?.type === 'session')
  const descriptor = rows.find((event) => event?.type === 'subagent/descriptor')?.data || {}
  const promptEvent = rows.find((event) => event?.type === 'user/message')
  const turnEnds = rows.filter((event) => event?.type === 'turn/end')
  return {
    file,
    id: typeof header?.id === 'string' ? header.id : '',
    parentSession: typeof header?.parentSession === 'string' ? header.parentSession : '',
    label: typeof descriptor?.label === 'string' ? descriptor.label : '',
    effort: typeof descriptor?.agentReasoningEffort === 'string' ? descriptor.agentReasoningEffort : '',
    prompt: contentText(promptEvent),
    turnEnds: turnEnds.map((event) => Number(event?.time) || 0).filter(Boolean),
  }
}

function subtaskFromLabel(label) {
  const match = /(?:^|:)T(\d+)\b/.exec(String(label || ''))
  return match ? `T${match[1]}` : ''
}

const NOTICE_RE = /^\[dsh-workplan\] Subtask (T\d+) completed and settled/

function check(id, title, status, evidence) {
  return { id, title, status, evidence }
}

const args = parseArgs(process.argv.slice(2))
const main = readJsonl(args.main)
const childRows = args.children.map(childInfo)
const mainSessionId = findSessionId(main)
const parentEffort = mainReasoningEffort(main)

const plans = blocks(main, '<!-- DSH-WORKPLAN:BEGIN -->', '<!-- DSH-WORKPLAN:END -->').map((item) => item.value)
const resultBlocks = blocks(main, '<!-- DSH-WORKPLAN-RESULT:BEGIN -->', '<!-- DSH-WORKPLAN-RESULT:END -->').map((item) => item.value)
const latestPlan = plans.length > 0 ? plans[plans.length - 1] : null
const latestResult = resultBlocks.length > 0 ? resultBlocks[resultBlocks.length - 1] : null
const planId = latestPlan?.planId || latestResult?.planId || ''
const subtasks = planSubtasks(latestPlan)
const statuses = Array.isArray(latestResult?.statuses) ? latestResult.statuses : []
const resultEvent = blocks(main, '<!-- DSH-WORKPLAN-RESULT:BEGIN -->', '<!-- DSH-WORKPLAN-RESULT:END -->').at(-1)?.event || null

// Instant notice: only recognizes the plain-text notice "[dsh-workplan] Subtask T# completed and settled".
const notices = []
for (const event of main) {
  const text = contentText(event)
  const match = NOTICE_RE.exec(text)
  if (!match) continue
  notices.push({ event, subtaskId: match[1], text, seq: Number(event?.seq) || 0, time: Number(event?.time) || 0 })
}

const checks = []

/* C1 Instant completion notice */
{
  const done = statuses.filter((item) => item?.status === 'done')
  const evidence = []
  let status = 'BLOCKED'
  if (done.length === 0) {
    evidence.push('No done settlement rows; cannot verify positive notices; per evidence discipline, do not write PASS.')
  } else {
    const missing = done.filter((item) => !notices.some((notice) => notice.subtaskId === item.subtaskId))
    const duplicated = done.filter((item) => notices.filter((notice) => notice.subtaskId === item.subtaskId).length > 1)
    const beforeResult = resultEvent ? notices.every((notice) => notice.seq < Number(resultEvent.seq)) : false
    let slowest = null
    for (const child of childRows) {
      const idFromLabel = subtaskFromLabel(child.label)
      const linked = notices.filter((notice) => notice.subtaskId === idFromLabel)
      if (linked.length === 0 || child.turnEnds.length === 0) continue
      const ended = Math.max(...child.turnEnds)
      for (const notice of linked) {
        const delta = notice.time - ended
        if (slowest === null || delta > slowest) slowest = delta
      }
    }
    if (missing.length > 0 || duplicated.length > 0) {
      status = 'FAIL'
      evidence.push(`done=${done.map((item) => item.subtaskId).join(',')}; missing notices=${missing.map((item) => item.subtaskId).join(',') || 'none'}; duplicate notices=${duplicated.map((item) => item.subtaskId).join(',') || 'none'}`)
    } else if (!beforeResult) {
      status = 'FAIL'
      evidence.push('No notice appeared before any turn-level result message (cannot prove "do not wait for the whole turn").')
    } else if (slowest === null) {
      status = 'PARTIAL'
      evidence.push('Exactly 1 notice per row and before the result message; but no child-session log with alignable turn/end was provided, so the ≤5 second criterion cannot be measured.')
    } else if (slowest <= 5000) {
      status = 'PASS'
      evidence.push(`1 notice per row, before the result message; child-session turn/end → notice slowest ${slowest}ms (≤5000).`)
    } else {
      status = 'FAIL'
      evidence.push(`Slowest notice ${slowest}ms, exceeding 5000ms.`)
    }
  }
  checks.push(check('C1', 'Instant completion notice (≤5s, idempotent, before the turn-level result)', status, evidence))
}

/* C2 Child→main start-announcement channel */
{
  const rows = statuses.filter((item) => item?.noticeChannel)
  const observed = rows.filter((item) => item.noticeChannel?.state === 'observed')
  const targets = rows.map((item) => item.noticeChannel?.target).filter(Boolean)
  const badAlias = targets.filter((target) => target === 'lead')
  const correctTarget = observed.filter((item) => !mainSessionId || item.noticeChannel?.target === mainSessionId)
  const childPrompts = childRows.map((child) => child.prompt).filter(Boolean)
  const promptBad = childPrompts.filter((prompt) => /send_message\s*\(\s*target/.test(prompt) || /"lead"/.test(prompt))
  const promptGood = childPrompts.filter((prompt) => /send_message\(\{\s*agent_id:/.test(prompt) || /agent_id:/.test(prompt))
  let status = 'BLOCKED'
  const evidence = []
  if (rows.length === 0) {
    evidence.push('Status rows have no noticeChannel; cannot verify the channel.')
  } else if (observed.length === 0) {
    status = 'FAIL'
    evidence.push(`noticeChannel rows=${rows.length}, but none observed; states=${rows.map((item) => item.noticeChannel.state).join(',')}`)
  } else if (badAlias.length > 0) {
    status = 'FAIL'
    evidence.push(`Legacy alias target "lead" appears: ${badAlias.length} row(s)`)
  } else if (correctTarget.length === 0) {
    status = 'FAIL'
    evidence.push(`observed targets do not match the main session id: targets=${targets.join(',')}; main=${mainSessionId || '?'}`)
  } else if (promptBad.length > 0) {
    status = 'FAIL'
    evidence.push(`Child prompts still contain a target call the host rejects or "lead": ${promptBad.length} prompt(s)`)
  } else if (childPrompts.length > 0 && promptGood.length === 0) {
    status = 'FAIL'
    evidence.push('Child prompts do not contain the host contract agent_id call form.')
  } else {
    status = childPrompts.length > 0 ? 'PASS' : 'PARTIAL'
    evidence.push(`observed=${observed.length}; target=${targets.slice(0, 5).join(',') || '?'}; main=${mainSessionId || '?'}; child prompt contract=${childPrompts.length > 0 ? 'checked' : 'not provided, cannot check'}`)
  }
  checks.push(check('C2', 'Child→main start-announcement channel is reachable and observable', status, evidence))
}

/* C3 Enough time based on the announcement */
{
  const rows = statuses.filter((item) => Number.isFinite(Number(item?.startedAt)) && Number.isFinite(Number(item?.deadlineAt)))
  const evidence = []
  let status = 'BLOCKED'
  if (rows.length === 0) {
    evidence.push('No status row has both startedAt/deadlineAt.')
  } else {
    const bad = []
    for (const row of rows) {
      const subtask = subtasks.find((item) => item.id === row.subtaskId) || {}
      const delta = Number(row.deadlineAt) - Number(row.startedAt)
      const explicit = Number(subtask.timeoutMs)
      const estimate = Number(subtask.estimateMinutes)
      const derived = Number.isFinite(estimate) && estimate > 0
        ? Math.min(7_200_000, Math.max(1_000, estimate * 2.0 * 60_000))
        : null
      const explicitClamped = Number.isFinite(explicit) && explicit > 0
        ? Math.min(7_200_000, Math.max(1_000, explicit))
        : null
      const base = explicitClamped ?? derived
      const extended = (Array.isArray(row.timeJournal) ? row.timeJournal : [])
        .filter((entry) => entry?.action === 'extend')
        .reduce((sum, entry) => sum + (Number(entry.extendMs) > 0 ? Math.floor(Number(entry.extendMs)) : 0), 0)
      if (base === null) {
        bad.push(`${row.subtaskId}: no explicit timeoutMs/estimateMinutes; cannot reverse-solve (delta=${delta}ms)`)
      } else if (base + extended !== delta) {
        bad.push(`${row.subtaskId}: delta=${delta}ms ≠ ${base}+${extended}=${base + extended}ms`)
      }
    }
    status = bad.length === 0 ? 'PASS' : 'FAIL'
    evidence.push(...(bad.length === 0
      ? [`${rows.length}/${rows.length} rows have deadlineAt−startedAt matching the formula (explicit first, otherwise clamp(estimate×2×60000)) + extend to the millisecond.`]
      : bad))
  }
  checks.push(check('C3', 'Enough time based on the announcement (derived from the negotiated window)', status, evidence))
}

/* C4 Extension/warning */
{
  const extendsRows = statuses.filter((item) => (Array.isArray(item?.timeJournal) ? item.timeJournal : []).some((entry) => entry?.action === 'extend'))
  const warningRows = statuses.filter((item) => item?.timeWarning && typeof item.timeWarning === 'object')
  const status = extendsRows.length > 0 ? 'PASS' : (warningRows.length > 0 ? 'PARTIAL' : 'BLOCKED')
  const evidence = []
  if (extendsRows.length > 0) {
    evidence.push(`${extendsRows.length} rows have extend entries: ` + extendsRows.slice(0, 3).map((item) =>
      `${item.subtaskId}(${(item.timeJournal || []).filter((entry) => entry?.action === 'extend').map((entry) => `+${entry.extendMs}ms`).join('/')})`).join('; '))
  } else {
    evidence.push('No extend entries: no extension was triggered this round, so it cannot count as PASS.')
  }
  if (warningRows.length > 0) evidence.push(`timeWarning=${warningRows.map((item) => item.subtaskId).join(',')}`)
  else evidence.push('timeWarning not recorded (not triggered this round or the warning window has not been reached).')
  checks.push(check('C4', 'Timeout warning + bounded extension', status, evidence))
}

/* C5 No fixed completion time */
{
  const prompts = childRows.map((child) => child.prompt).filter(Boolean)
  const forbidden = /hard execution cap|must complete within.{0,8}minutes|deadline.{0,6}(?:instant|time)/
  const good = prompts.filter((prompt) => prompt.includes('no fixed completion time') || prompt.includes('negotiated upper bound'))
  const bad = prompts.filter((prompt) => forbidden.test(prompt))
  let status = 'BLOCKED'
  if (prompts.length === 0) {
    // With no child logs, fall back to checking the plan text (weaker evidence; mark PARTIAL).
    const planText = JSON.stringify(latestPlan || {})
    status = /no fixed completion time|negotiated upper bound|estimates are for reference only/.test(planText) ? 'PARTIAL' : 'BLOCKED'
  } else if (bad.length > 0) {
    status = 'FAIL'
  } else if (good.length === prompts.length) {
    status = 'PASS'
  } else {
    status = 'PARTIAL'
  }
  checks.push(check('C5', 'No fixed completion time (flexible negotiated wording)', status, [
    `child prompts=${prompts.length}; containing negotiation wording=${good.length}; containing hard fixed commitment=${bad.length}`,
    prompts.length === 0 ? 'No child-session logs provided; only a weak check of the plan text is possible.' : 'Basis: the first user/message of each child session (the original dispatch prompt).',
  ]))
}

/* C6 Reasoning tier is not inherited */
{
  const allowed = new Set(['low', 'high', 'max'])
  const planEfforts = subtasks.map((item) => ({ id: item.id, effort: item.reasoningEffort }))
  const invalid = planEfforts.filter((item) => !allowed.has(String(item.effort)))
  const childrenWithEffort = childRows.filter((child) => child.effort)
  const mismatched = []
  for (const child of childrenWithEffort) {
    const id = subtaskFromLabel(child.label)
    const planRow = planEfforts.find((item) => item.id === id)
    if (planRow && String(planRow.effort) !== child.effort) {
      mismatched.push(`${id}: plan=${planRow.effort} child=${child.effort}`)
    }
  }
  const differsFromParent = parentEffort
    ? childrenWithEffort.filter((child) => child.effort !== parentEffort).length
    : 0
  let status = 'BLOCKED'
  const evidence = []
  if (subtasks.length === 0) {
    evidence.push('No readable plan subtasks.')
  } else if (invalid.length > 0) {
    status = 'FAIL'
    evidence.push(`Invalid plan tiers: ${invalid.map((item) => `${item.id}=${item.effort}`).join(',')}`)
  } else if (childrenWithEffort.length === 0) {
    status = 'PARTIAL'
    evidence.push('Plan layer 10/10 have tiers, but no child-session descriptor was provided, so the dispatch side cannot be checked.')
  } else if (mismatched.length > 0) {
    status = 'FAIL'
    evidence.push(`Child-session tiers differ from plan rows: ${mismatched.join('; ')}`)
  } else if (!parentEffort) {
    status = 'PARTIAL'
    evidence.push('Child-session tiers match plan rows; but the main Agent tier cannot be read, so "not inherited" cannot be proven.')
  } else if (differsFromParent === 0) {
    status = 'FAIL'
    evidence.push(`All child-session tiers equal the main Agent=${parentEffort}; inheritance cannot be ruled out.`)
  } else {
    status = 'PASS'
    evidence.push(`Plan ${subtasks.length} items have valid tiers; child sessions=${childrenWithEffort.map((child) => `${subtaskFromLabel(child.label) || child.label}:${child.effort}`).join(',')}; main Agent=${parentEffort}.`)
  }
  checks.push(check('C6', 'Reasoning tier chosen per subtask, not inherited from the main Agent', status, evidence))
}

const summary = {
  main: args.main,
  sessionId: mainSessionId,
  planId,
  planSubtasks: subtasks.length,
  resultRows: statuses.length,
  children: childRows.length,
  checks,
  counts: checks.reduce((acc, item) => { acc[item.status] = (acc[item.status] || 0) + 1; return acc }, {}),
}

if (args.json) {
  console.log(JSON.stringify(summary, null, 2))
} else {
  console.log(`# dsh-workplan 2.2.0 e2e evidence (read-only)`)
  console.log(`- Main session: ${mainSessionId || '?'} (${args.main})`)
  console.log(`- Plan: ${planId || '?'}; subtask definitions ${subtasks.length}; result rows ${statuses.length}; child-session logs ${childRows.length}`)
  for (const item of checks) {
    console.log(`\n[${item.status}] ${item.id} ${item.title}`)
    for (const line of item.evidence) console.log(`  - ${line}`)
  }
  console.log(`\nSummary: ${JSON.stringify(summary.counts)}`)
}

const hardFail = checks.some((item) => item.status === 'FAIL')
process.exit(hardFail ? 1 : 0)

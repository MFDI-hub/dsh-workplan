/**
 * Real session replay: recompute every workplan result message in the user-reported
 * session-91ec3273.
 *
 * Purpose (1.4.3 acceptance evidence, not a release artifact):
 *  1. Prove that "showing 0 in progress while actually 1 is in progress" at the moment of
 *     the user's screenshot was a **real defect**, not a perception issue;
 *  2. Prove that after the fix (`derivePlanSnapshot`), the numbers computed from the same
 *     historical data agree with the status list;
 *  3. Prove the fix does not depend on "rerunning the task"; the historical messages prove
 *     it on their own.
 *
 * Run:
 *   node --experimental-strip-types scripts/replay-reported-session.ts <session.v4.jsonl.zstd> [--expect-fixed]
 *
 * Without --expect-fixed it only prints the comparison table; with --expect-fixed it exits
 * non-zero if any message is still self-contradictory.
 */
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

import { RESULT_MARKER_BEGIN, RESULT_MARKER_END, derivePlanSnapshot } from '../src/plan.ts'

type Row = {
  seq: number
  at: string
  shipped: any
  derived: any
  statuses: any[]
}

const args = process.argv.slice(2)
const expectFixed = args.includes('--expect-fixed')
const file = args.find((arg) => !arg.startsWith('--'))

if (!file) {
  console.error('Usage: node --experimental-strip-types scripts/replay-reported-session.ts <session.v4.jsonl.zstd> [--expect-fixed]')
  process.exit(2)
}

/*
 * Session logs are **multi-frame** zstd streams (one frame per append). Node's
 * `zstdDecompressSync` stops after the first frame — it returns only the
 * session header — so the system `zstd` CLI is used to decode every frame.
 * If it is missing the replay cannot be trusted, and it must fail loudly rather
 * than silently analyse a truncated log.
 */
function readSession(path: string): string {
  if (!path.endsWith('.zst') && !path.endsWith('.zstd')) return readFileSync(path, 'utf8')
  const decoded = spawnSync('zstd', ['-dc', path], { maxBuffer: 1 << 30 })
  if (decoded.error || decoded.status !== 0) {
    console.error(`Could not decompress the session log (requires the system zstd command): ${decoded.error?.message ?? decoded.stderr?.toString() ?? `exit ${decoded.status}`}`)
    process.exit(2)
  }
  return decoded.stdout.toString('utf8')
}

const text = readSession(file)

function collectText(node: any, out: string[]): void {
  if (typeof node === 'string') {
    if (node.includes(RESULT_MARKER_BEGIN)) out.push(node)
    return
  }
  if (Array.isArray(node)) {
    for (const item of node) collectText(item, out)
    return
  }
  if (node && typeof node === 'object') {
    for (const value of Object.values(node)) collectText(value, out)
  }
}

const rows: Row[] = []
const lines = text.split('\n')
for (let index = 0; index < lines.length; index += 1) {
  const line = lines[index].trim()
  if (!line) continue
  let event: any
  try {
    event = JSON.parse(line)
  } catch {
    continue
  }
  const texts: string[] = []
  collectText(event, texts)
  for (const body of texts) {
    const start = body.indexOf(RESULT_MARKER_BEGIN)
    const end = body.indexOf(RESULT_MARKER_END)
    if (start < 0 || end < start) continue
    let payload: any
    try {
      payload = JSON.parse(body.slice(start + RESULT_MARKER_BEGIN.length, end).trim())
    } catch {
      continue
    }
    if (!payload || payload.kind !== 'workplan-result' || !Array.isArray(payload.statuses)) continue
    rows.push({
      seq: Number(event.seq ?? index + 1),
      at: String(event.at ?? event.time ?? event.data?.at ?? ''),
      shipped: payload.stats,
      derived: derivePlanSnapshot(payload.statuses).stats,
      statuses: payload.statuses,
    })
  }
}

if (rows.length === 0) {
  console.error('No workplan result messages were found in that session.')
  process.exit(2)
}

const FIELDS = ['total', 'done', 'blocked', 'inProgress', 'pending', 'progress'] as const

function differingFields(row: Row): string[] {
  return FIELDS.filter((field) => (row.shipped?.[field] ?? null) !== (row.derived as any)[field])
}

function residue(row: Row): string[] {
  return row.statuses
    .filter((item: any) => item?.status === 'pending' && (Number(item.progress) > 0 || item.childId || item.startedAt))
    .map((item: any) => `${item.subtaskId}(progress=${item.progress ?? 0}${item.childId ? ', childId' : ''})`)
}

const mismatches = rows.filter((row) => differingFields(row).length > 0)

console.log(`Session file: ${file}`)
console.log(`workplan result messages: ${rows.length}; of these, inconsistent with the status list as emitted by 1.4.2: ${mismatches.length}`)
console.log(`Messages where a pending item still carries stale progress/old child agent (D3 residue): ${rows.filter((row) => residue(row).length > 0).length}\n`)

console.log('seq        done  inProgress  pending  progress(1.4.2→1.4.3)  mismatched fields')
for (const row of rows) {
  const fields = differingFields(row)
  const progress = `${row.shipped?.progress ?? '?'}→${row.derived.progress}`
  console.log(
    `${String(row.seq).padEnd(10)} ${String(row.derived.done).padEnd(5)} ${String(row.derived.inProgress).padEnd(11)} ${String(row.derived.pending).padEnd(8)} ${progress.padEnd(23)} ${fields.length > 0 ? fields.join(',') : '—'}`
  )
}

const residualRows = rows.filter((row) => residue(row).length > 0)
if (residualRows.length > 0) {
  console.log('\nD3 evidence (1.4.2 reset budget-paused items to pending but kept stale fields):')
  for (const row of residualRows) console.log(`  seq=${row.seq}: ${residue(row).join(' ')}`)
}

const progressRows = mismatches.filter((row) => differingFields(row).includes('progress'))
if (progressRows.length > 0) {
  console.log('\nInflated-progress evidence (1.4.2 simply averaged each item\'s progress, ignoring status):')
  for (const row of progressRows) {
    console.log(`  seq=${row.seq}: shows ${row.shipped?.progress}% / according to status should be ${row.derived.progress}%`)
  }
}

if (expectFixed) {
  const stillWrong = mismatches
  /*
   * Historical messages always keep the numbers 1.4.2 wrote at the time; that is
   * "evidence" and must not be rewritten. The fix criterion is that **recomputing the
   * same statuses with the fixed algorithm no longer conflicts with the displayed
   * numbers**. Therefore --expect-fixed asserts that every message's derived result
   * satisfies the invariants, and that at least one historical message can be proven to
   * have been wrong.
   */
  const violations = rows.flatMap((row) => {
    const snapshot = derivePlanSnapshot(row.statuses)
    const total = snapshot.stats.total
    const sum = snapshot.stats.done + snapshot.stats.blocked + snapshot.stats.inProgress + snapshot.stats.pending
    const problems: string[] = []
    if (sum !== total) problems.push(`seq=${row.seq}: sum of four statuses ${sum} ≠ total ${total}`)
    if (snapshot.stats.progress < 0 || snapshot.stats.progress > 100) problems.push(`seq=${row.seq}: progress out of range ${snapshot.stats.progress}`)
    for (const item of snapshot.statuses) {
      if (item.status === 'pending' && (item.progress !== 0 || item.childId !== null || item.startedAt !== null)) {
        problems.push(`seq=${row.seq}: ${item.subtaskId} is still pending but carries progress=${item.progress}`)
      }
      if (item.status === 'done' && item.progress !== 100) problems.push(`seq=${row.seq}: ${item.subtaskId} is done but progress=${item.progress}`)
    }
    return problems
  })
  if (violations.length > 0) {
    console.error('Derived results still violate the invariants:')
    for (const line of violations) console.error(`  - ${line}`)
    process.exit(1)
  }
  if (stillWrong.length === 0) {
    console.error('No message was found where the historical displayed value differs from the status list: insufficient evidence to prove the defect ever existed.')
    process.exit(1)
  }
  console.log(`After the fix: all ${rows.length} historical messages satisfy the invariants; ${stillWrong.length} of them have 1.4.2 historical displayed values proven to disagree with the status list (corrected by the derived algorithm).`)
  console.log('OK')
}

#!/usr/bin/env node
/**
 * [1.5.2] Real-session replay: take the workplan records in a DSH session log (*.jsonl.zstd)
 * and run them through `reconstructFromSession` again, printing the fixed phase / stats / invariant warnings.
 *
 * Purpose: 1.5.2 fixes "all complete yet still showing Wrapping up". To prove the fix also holds for
 * **the incident the user actually hit**, synthetic scenarios are not enough—replay the incident session directly:
 *
 *   node scripts/replay-real-session.mjs \
 *     ~/.dsh/sessions/--path-encoded--/session-xxxx/session.v4.jsonl.zstd
 *
 * Add `--plan <planId>` to replay an earlier plan in the same session; add `--json` to print just one line of JSON.
 * Exit code: 0 = a plan was replayed; 2 = the session has no workplan record or could not be decoded.
 */
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

import { derivePlanSnapshot, aggregateInvariantViolations } from '../lib/plan.js'
import { reconstructFromSession } from '../lib/runtime.js'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const planIndex = args.indexOf('--plan')
const targetPlanId = planIndex >= 0 ? args[planIndex + 1] : undefined
const file = args.find((arg, index) => !arg.startsWith('--') && (planIndex < 0 || index !== planIndex + 1))

if (!file) {
  console.error('Usage: node scripts/replay-real-session.mjs <session.v4.jsonl.zstd> [--plan <planId>] [--json]')
  process.exit(2)
}

/**
 * Session logs are **multi-frame** zstd (one frame appended per write). Node's `zstdDecompressSync` decodes
 * only the first frame, which is the session header, so this uses the system `zstd -dc`; failure must exit loudly,
 * or we would draw conclusions from a truncated log.
 */
function readSessionText(path) {
  if (!path.endsWith('.zst') && !path.endsWith('.zstd')) return readFileSync(path, 'utf8')
  const decoded = spawnSync('zstd', ['-dc', path], { maxBuffer: 1 << 30 })
  if (decoded.error || decoded.status !== 0) {
    console.error(`Cannot decompress the session log (system zstd required): ${decoded.error?.message ?? decoded.stderr?.toString() ?? `exit ${decoded.status}`}`)
    process.exit(2)
  }
  return decoded.stdout.toString('utf8')
}

const text = readSessionText(file)
const events = []
for (const line of text.split('\n')) {
  const trimmed = line.trim()
  if (!trimmed) continue
  try {
    events.push(JSON.parse(trimmed))
  } catch {
    // The last line may be a half-written record (process killed); skip it instead of discarding the whole log.
  }
}
if (events.length === 0) {
  console.error('The session log contains no parsable events.')
  process.exit(2)
}

const session = {
  seq: events.length,
  header: events[0]?.header ?? { createdAt: Date.now() },
  eventAt: (seq) => events[seq],
}

const record = reconstructFromSession(session, targetPlanId)
if (!record) {
  console.error('This session has no replayable workplan record.')
  process.exit(2)
}

const snapshot = record.degraded ? derivePlanSnapshot([]) : derivePlanSnapshot(record.statuses)
const violations = record.degraded ? [] : aggregateInvariantViolations(snapshot, record.phase)
const result = {
  session: file,
  planId: record.planId,
  title: record.title,
  phase: record.phase,
  stats: snapshot.stats,
  subTasks: Array.isArray(record.statuses) ? record.statuses.length : 0,
  violations,
}

if (asJson) {
  console.log(JSON.stringify(result))
} else {
  console.log(`Session: ${file}`)
  console.log(`Plan: ${record.planId} · ${record.title}`)
  console.log(`Phase: ${record.phase}`)
  console.log(`Stats: total=${snapshot.stats.total} done=${snapshot.stats.done} blocked=${snapshot.stats.blocked} inProgress=${snapshot.stats.inProgress} pending=${snapshot.stats.pending} progress=${snapshot.stats.progress}`)
  console.log(`Subtasks: ${result.subTasks}`)
  console.log(`Invariant warnings: ${violations.length ? violations.join(' | ') : 'none'}`)
}

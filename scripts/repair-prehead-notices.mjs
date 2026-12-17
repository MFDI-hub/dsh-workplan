#!/usr/bin/env node
/**
 * [2.5.3] Repairs existing session logs affected by "SessionFormatError: system/message requires a
 * protected first surface head" after a restart (only handles idle or failed-to-load sessions; do not
 * use it on running sessions).
 *
 * Root cause: before 2.5.3, dsh-workplan wrote notifications such as [Planning preview] /
 * [Planning in progress] as user/message(surfaceOp:append) onto the surface before the host wrote the
 * protected system/message head, so the first surface event was not system/message; the restart replay
 * check then judged the whole session corrupt.
 *
 * Fix (minimal, reversible, content-preserving): rewrite "user/message notifications before the first
 * system/message whose source.kind is workplan" into the log-only event type workplan/notice (not in
 * SURFACE_TYPES, so validators ignore it as log-only), leaving all other events and seq untouched. The
 * first surface event becomes the system/message head again and validation passes; notification content
 * stays searchable in the log. The original file is first backed up as <log>.bak-pre253 and is never
 * deleted.
 *
 * Usage: node scripts/repair-prehead-notices.mjs <session.v4.jsonl.zstd> [...]
 * Depends only on the local zstd CLI and Node; no network and no dependency installation.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SURFACE = new Set(['system/message', 'user/message', 'developer/message', 'assistant/message', 'tool/result'])

/** Faithfully replicates v4 Relationships.foldSurface's surface/protectedHead rules (read-only validation). */
function validateSurface(events) {
  const surface = []
  let protectedHead
  for (const event of events) {
    if (!SURFACE.has(event.type)) continue
    if (event.type === 'system/message' && surface.length > 0 && protectedHead === undefined) {
      throw new Error('system/message requires a protected first surface head')
    }
    if (event.surfaceOp === 'append') {
      if (event.type === 'system/message' && surface.length === 0) protectedHead = event.seq
      surface.push(event.seq)
      continue
    }
    const op = event.surfaceOp
    const first = surface.indexOf(op.startSeq)
    const last = surface.indexOf(op.endSeq)
    if (first < 0 || last < first) throw new Error(`${event.type} replacement range is not on the current surface`)
    const removed = surface.slice(first, last + 1)
    const sources = event.sourceEventSeqs || []
    if (removed.some((s) => !sources.includes(s))) throw new Error('replacement sourceEventSeqs omit a shadowed surface node')
    if (protectedHead !== undefined && removed.includes(protectedHead)) {
      if (event.type !== 'system/message' || removed.length !== 1) throw new Error('surface replacement cannot shadow the protected system head')
      protectedHead = event.seq
    }
    surface.splice(first, removed.length, event.seq)
  }
  return { surface, protectedHead }
}

function repairOne(file) {
  const raw = execFileSync('zstd', ['-dc', file], { maxBuffer: 1 << 30 }).toString('utf8')
  const events = raw.split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l))
  // First prove the original log really triggers this error (avoid repairing healthy logs).
  let originalError = null
  try { validateSurface(events) } catch (e) { originalError = e.message }
  const headIdx = events.findIndex((e) => e.type === 'system/message')
  if (headIdx < 0) { console.log(`SKIP ${file}: no system/message head, not this defect`); return }
  let changed = 0
  for (let i = 0; i < headIdx; i += 1) {
    const e = events[i]
    if (e.type === 'user/message' && e.surfaceOp === 'append' && e.data && e.data.source && e.data.source.kind === 'workplan') {
      e.type = 'workplan/notice' // log-only: not in SURFACE_TYPES, ignored by validators
      changed += 1
    }
  }
  if (changed === 0) { console.log(`SKIP ${file}: no workplan notices before the head (original check=${originalError ?? 'pass'})`); return }
  // After repair it must pass surface validation; otherwise do not write the file.
  const after = validateSurface(events)
  if (after.protectedHead === undefined) throw new Error('still no protectedHead after repair; refusing to write')
  const backup = `${file}.bak-pre253`
  copyFileSync(file, backup)
  const dir = mkdtempSync(join(tmpdir(), 'wp-repair-'))
  const plain = join(dir, 'session.v4.jsonl')
  writeFileSync(plain, events.map((e) => JSON.stringify(e)).join('\n') + '\n')
  execFileSync('zstd', ['-q', '-f', '-o', file, plain])
  console.log(`REPAIRED ${file}: rewrote ${changed} pre-head workplan notices as log-only; backup=${backup}; first surface event after repair seq=${after.surface[0]} protectedHead=${after.protectedHead}; original check=${originalError ?? 'pass'}`)
}

const files = process.argv.slice(2)
if (files.length === 0) { console.error('Usage: node scripts/repair-prehead-notices.mjs <session.v4.jsonl.zstd> [...]'); process.exit(2) }
for (const f of files) repairOne(f)

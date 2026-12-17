#!/usr/bin/env node
/**
 * Compute the SHA-256 integrity credential for release artifacts (the process artifact for T4 · CC G-12 AGD_PRE / G-15 ALC_DEL).
 *
 * Purpose: run this script after each release (npm pack output .tgz, GitHub tag assets, etc.),
 * publish the output JSON manifest with the release, and users can verify the downloaded artifacts' integrity before installing
 * (the concrete steps for CC AGD_PRE.1 "Preparation Procedure" and ALC_DEL.1 "Delivery Procedure").
 *
 * Usage:
 *   node scripts/compute-release-sha256.mjs <file> [<file> ...]
 *   node scripts/compute-release-sha256.mjs dsh-workplan-1.12.0.tgz --out sha256-manifest.json
 *
 * Output: deterministic JSON (no timestamps, keys sorted; two runs on the same set of files are byte-identical,
 * so the manifest itself can also be included in verification). --out can also write it to a file.
 *
 * Design constraints: read-only on input files, only writes the user-specified --out path; no network requests;
 * a missing file exits non-zero and never outputs a partial manifest that "looks like success".
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'

const args = process.argv.slice(2)
const outIdx = args.indexOf('--out')
let outPath = null
if (outIdx !== -1) {
  outPath = args[outIdx + 1]
  if (!outPath) {
    console.error('error: --out requires a path')
    process.exit(2)
  }
  args.splice(outIdx, 2)
}

if (args.length === 0) {
  console.error('usage: node scripts/compute-release-sha256.mjs <file> [...] [--out manifest.json]')
  process.exit(2)
}

const entries = []
for (const file of args) {
  let bytes
  try {
    bytes = readFileSync(file)
  } catch (err) {
    console.error(`error: cannot read ${file}: ${err.message}`)
    process.exit(1)
  }
  entries.push({
    file: basename(file),
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  })
}

// Deterministic output for the same batch of files: entries stay in command-line order, but each object's keys are fixed;
// the top level uses { files: [...] } and mixes in no timestamps or environment information.
const manifest = { algorithm: 'sha256', files: entries }
const text = JSON.stringify(manifest, null, 2) + '\n'

if (outPath) {
  writeFileSync(outPath, text)
  console.error(`wrote ${outPath}`)
}
process.stdout.write(text)

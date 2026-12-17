import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { promisify } from 'node:util'
import path from 'node:path'

const run = promisify(execFile)

/**
 * Release-artifact integrity credential regression (executable form of T4 · CC G-12 AGD_PRE / G-15 ALC_DEL).
 *
 * scripts/compute-release-sha256.mjs is the "process artifact" recommended by the T3 diagnosis:
 * at release time it generates the sha256 manifest that users verify before installing (AGD_PRE), and the
 * release publishes the credential (ALC_DEL). This test guarantees that the tool itself can be trusted:
 *   1. Computed results match an independent Node crypto recomputation;
 *   2. Output is deterministic (two runs on the same input are byte-identical, with no timestamp mixed in);
 *   3. A missing input file exits non-zero and never emits a partial success manifest.
 */

const script = path.resolve(process.cwd(), 'scripts/compute-release-sha256.mjs')
const fixture = path.resolve(process.cwd(), 'package.json')

test('sha256 manifest matches an independent crypto recomputation', async () => {
  const { stdout } = await run('node', [script, fixture])
  const manifest = JSON.parse(stdout)
  assert.equal(manifest.algorithm, 'sha256')
  assert.equal(manifest.files.length, 1)
  const expected = createHash('sha256').update(readFileSync(fixture)).digest('hex')
  assert.equal(manifest.files[0].sha256, expected)
  assert.equal(manifest.files[0].file, 'package.json')
  assert.equal(manifest.files[0].bytes, statSync(fixture).size)
})

test('manifest output is deterministic (no timestamps)', async () => {
  const a = await run('node', [script, fixture])
  const b = await run('node', [script, fixture])
  assert.equal(a.stdout, b.stdout, 'same input must produce byte-identical manifest')
})

test('missing input file exits non-zero with no partial manifest', async () => {
  await assert.rejects(
    run('node', [script, path.resolve(process.cwd(), 'no/such/artifact.tgz')]),
    (err: any) => {
      assert.equal(err.code, 1)
      assert.match(String(err.stderr), /cannot read/)
      assert.ok(!err.stdout, 'must not emit a manifest on failure')
      return true
    },
  )
})

test('multiple artifacts are listed in order', async () => {
  const lock = path.resolve(process.cwd(), 'package-lock.json')
  const { stdout } = await run('node', [script, fixture, lock])
  const manifest = JSON.parse(stdout)
  assert.deepEqual(
    manifest.files.map((f: any) => f.file),
    ['package.json', 'package-lock.json'],
  )
})

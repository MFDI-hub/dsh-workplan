#!/usr/bin/env node
/**
 * T4 behavior verification for reasoning-effort clamping — a 30-minute TTL boundary probe for supportedEffortsCache (zero dependencies, read-only).
 *
 * What the probe proves (without ever waiting the real 30 minutes):
 *  1) The first query actually goes to the source (resolveModelInfo call +1); the cache write time is recorded as T0;
 *  2) At T0 + 1_799_999 ms (1 ms inside the TTL), repeating the same key must hit the cache and the call count must not increase;
 *  3) At T0 + 1_800_000 ms (exactly expired), repeating the same key must go back to the source, call count +1;
 *  4) After the re-fetch, the cache restarts timing from this moment (lib/runtime.js:536), and another round of "TTL-1 hit / TTL expiry source" is exercised.
 *
 * Time control: replace globalThis.Date.now only inside this process (the only time source for the code under test, see
 * lib/runtime.js:519 and :536); do not modify the module under test, do not sleep, do not wait; restore the original function in finally.
 *
 * Artifact under test: plugins/dsh-workplan/lib/runtime.js (ESM).
 * How to run: cd plugins/dsh-workplan && node scripts/t4-effort-cache-ttl.mjs
 * Exit code: all assertions pass = 0; any failure = 1 (and prints the actual calls and the fakeNow delta).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'

const TTL_MS = 30 * 60 * 1000 // 1_800_000ms = 30 minutes
const PROVIDER = 't4ttl'
const MODEL = 'cache-boundary'
const EXPECTED_EFFORTS = ['low', 'high', 'max']

const passed = []
function check(name, fn) {
  fn()
  passed.push(name)
  console.log(`✅ PASS  ${name}`)
}

const realNow = Date.now
let fakeNow = 0
let calls = 0
let clockRestored = false

// 1) Load the real artifact. A dynamic import with a query string yields an independent module instance, so the
//    cache Map starts empty and avoids pollution of this probe's call count by any other consumer in the same process.
const runtime = await import(
  new URL(`../lib/runtime.js?t4ttl=${process.pid}-${realNow()}`, import.meta.url).href
)
assert.equal(
  typeof runtime.resolveSupportedEfforts,
  'function',
  'lib/runtime.js must export resolveSupportedEfforts',
)

// Fake llm: its only job is to count "real source fetches" and return a fixed three-level list.
// The first query returns ['low','high','max']; on a cache hit this function is never called at all.
const llm = {
  async resolveModelInfo(provider, model) {
    calls += 1
    void provider
    void model
    return { reasoning: { efforts: EXPECTED_EFFORTS.map((id) => ({ id })) } }
  },
}

// 2) In-process fake clock: replaced for the six queries below; outside that range (import phase, after the assertions) it is the real clock.
Date.now = () => fakeNow
const t0 = fakeNow
try {
  fakeNow = 0
  const first = await runtime.resolveSupportedEfforts(llm, PROVIDER, MODEL)
  check('First query goes to source: T0+0ms call +1 (calls=1), returns [' + EXPECTED_EFFORTS.join(',') + ']', () => {
    assert.deepEqual(first, EXPECTED_EFFORTS, 'first query should return [' + EXPECTED_EFFORTS.join(',') + ']')
    assert.equal(calls, 1, `after the first query calls should be 1, got ${calls} (now=${fakeNow})`)
  })

  fakeNow = TTL_MS - 1
  const hit = await runtime.resolveSupportedEfforts(llm, PROVIDER, MODEL)
  check(`Unexpired hit: re-query at T0+${TTL_MS - 1}ms, calls still 1`, () => {
    assert.deepEqual(hit, EXPECTED_EFFORTS, 'the list returned on a hit should match the first query')
    assert.equal(calls, 1, `the cache must hit within the TTL, actual calls=${calls} (now=${fakeNow})`)
  })

  fakeNow = TTL_MS
  const expired = await runtime.resolveSupportedEfforts(llm, PROVIDER, MODEL)
  check(`Expiry goes to source: re-query at T0+${TTL_MS}ms, calls 1→2`, () => {
    assert.deepEqual(expired, EXPECTED_EFFORTS, 'the re-fetched value should match the first query')
    assert.equal(calls, 2, `the TTL boundary must go to the source, actual calls=${calls} (now=${fakeNow})`)
  })

  // 3) After a source fetch the entry's at = this fetch moment (lib/runtime.js:536), which verifies "restart timing".
  const again = await runtime.resolveSupportedEfforts(llm, PROVIDER, MODEL)
  check('Re-cached after source fetch: another query at the same fakeNow still hits (calls still 2)', () => {
    assert.equal(calls, 2, `the entry should be re-cached immediately after fetching, actual calls=${calls} (now=${fakeNow})`)
  })

  fakeNow = 2 * TTL_MS - 1
  await runtime.resolveSupportedEfforts(llm, PROVIDER, MODEL)
  check(`Second-round hit within TTL: T0+${2 * TTL_MS - 1}ms, calls still 2`, () => {
    assert.equal(calls, 2, `the second round should hit within the TTL, actual calls=${calls} (now=${fakeNow})`)
  })

  fakeNow = 2 * TTL_MS
  const secondExpiry = await runtime.resolveSupportedEfforts(llm, PROVIDER, MODEL)
  check(`Second-round TTL expiry goes to source: T0+${2 * TTL_MS}ms, calls 2→3`, () => {
    assert.deepEqual(secondExpiry, EXPECTED_EFFORTS, 'the second-round re-fetched value should match the first query')
    assert.equal(calls, 3, `the second-round boundary must go to the source, actual calls=${calls} (now=${fakeNow})`)
  })
} catch (err) {
  console.error(`\n❌ Probe failed: ${err && err.message ? err.message : err}`)
  console.error(`   actual state: calls=${calls}, fakeNow=${fakeNow} (${fakeNow - t0}ms from T0)`)
  throw err
} finally {
  Date.now = realNow
  clockRestored = Date.now === realNow
}

check('Clock restored: Date.now === original function', () => {
  assert.equal(clockRestored, true, 'Date.now was not restored to the original function')
})

// 4) Source-level corroboration (supplementary evidence; does not replace the behavior assertions above):
//    The TTL constant literal must be 30*60*1000, i.e. 1_800_000ms; see lib/runtime.js:507.
const source = fs.readFileSync(new URL('../lib/runtime.js', import.meta.url), 'utf8')
const ttlMatch = source.match(
  /const SUPPORTED_EFFORTS_CACHE_TTL_MS\s*=\s*30\s*\*\s*60\s*\*\s*1000\s*;/,
)
check('Source corroboration: TTL constant = 30*60*1000 = 1_800_000ms (lib/runtime.js:507)', () => {
  assert.ok(ttlMatch, 'TTL constant definition not found in lib/runtime.js')
})
const ttlLine = ttlMatch ? source.slice(0, ttlMatch.index).split('\n').length : -1

console.log(
  `\n=== All passed: ${passed.length} checks; resolveModelInfo called ${calls} times in total; ` +
    `TTL=${TTL_MS}ms; constant line lib/runtime.js:${ttlLine} ===`,
)

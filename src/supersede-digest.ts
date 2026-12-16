/**
 * [W1] coverage digest: the canonical mapping digest of `supersededBy.mapping`.
 *
 * Basis of the rules (placement of documentation, full text will not be repeated in this document):
 * - `_rerun_20261101/GATE_rule_design.md` §6.1：`"digest": "sha256(canonical(mapping))"`；
 *   §6.3: When present, "the retest must be recalculated from the log, and the value of cache is not read; if the digest is inconsistent, it is stale";
 *   §7.2 Article 6: runtime recalculates `coverage==='full'` and writes `digest`.
 * - `_rerun_20261101/GATE_case_matrix.md:158` (W1): The normalized caliber is fixed to
 *   "sort_keys + compact delimiter + mapping-only JSON".
 *
 * This module completes the line of W1 by "adding one line of standardized definition" into an executable contract:
 *
 *   1. Input object: `supersededBy.mapping` - the mapping array itself, excluding
 *      `supersededBy` wrapper layer (planId / coverage / verifiedAt etc. do not participate in summary).
 *      Array elements are stored as-is Participating summary: `from`/`to`/`basis`/`evidence` if present
 *      Then All is included (same caliber as T9 `gate_rule_check.py::mapping_digest`,
 *      The synthetic use case of this script has been generated and self-verified using the same algorithm `sha256:a686...`).
 *   2. Normalization: JSON, object keys are in ascending order of Unicode code points (sort_keys), and the delimiter is
 *      `,`/`:` (no whitespace), non-ASCII strings are not escaped (UTF-8), and array order is preserved
 *      Storage order (not sorted).
 *   3. Summary: `sha256:<64-bit lowercase hexadecimal>`, extract UTF-8 bytes of normalized text
 *      SHA-256。
 *   4. Failure semantics: `verifyMappingDigest` only works when "mapping is an array and digest is in the form
 *      Returns true when `sha256:<64hex>`, and the recalculated values are equal character by character"; otherwise (missing fields,
 *      Incorrect type, modified) will always be false - the caller will fail-closed (stale) accordingly,
 *      It is not allowed to regard "unable to review" as "passed".
 *
 * Semantic boundary: The abstract only proves that "the saved mapping has not been changed", but does not prove that "the two tasks
 * Semantically equivalent". Equivalence is a human judgment and can only be carried by user confirmation (V8) and audit traces.
 * Consistent with the bounds declaration at the end of `GATE_rule_design.md` §6.1.
 *
 * Agreement: The writer (host tool layer) must first place the digest produced by this module and then write durable
 * Envelope; the reader (replay / present recheck) only recalculates and does not trust the cache value.
 */
import { createHash } from 'node:crypto'

export const MAPPING_DIGEST_PREFIX = 'sha256:'

const MAPPING_DIGEST_RE = /^sha256:[0-9a-f]{64}$/

/**
 * Normalize JSON: Object keys sorted by code point, compact delimiters, no ASCII escaping.
 *
 * With Python `json.dumps(value, ensure_ascii=False, sort_keys=True,
 * separators=(',', ':'))` alignment (T9 script uses this implementation to solidify W1 caliber).
 * `undefined`/functions/symbols behave consistently with `JSON.stringify`: omitted in objects and `null` in arrays.
 */
export function canonicalMappingJson(value: unknown): string {
  if (value === null) return 'null'
  const type = typeof value
  if (type === 'string') return JSON.stringify(value)
  if (type === 'number' || type === 'boolean') return JSON.stringify(value)
  if (type === 'bigint') return JSON.stringify(String(value))
  if (type !== 'object') return 'null'
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalMappingJson(item)).join(',')}]`
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined && typeof record[key] !== 'function' && typeof record[key] !== 'symbol')
    .sort(compareCodePoints)
  const body = keys.map((key) => `${JSON.stringify(key)}:${canonicalMappingJson(record[key])}`).join(',')
  return `{${body}}`
}

/** Compares by Unicode code point (rather than UTF-16 code point), consistent with the key sequence of Python `sort_keys`. */
function compareCodePoints(left: string, right: string): number {
  const a = Array.from(left, (char) => char.codePointAt(0) ?? 0)
  const b = Array.from(right, (char) => char.codePointAt(0) ?? 0)
  const length = Math.min(a.length, b.length)
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return a.length - b.length
}

/**
 * Compute `digest = sha256(canonical(mapping))`.
 *
 * Non-array input throws `TypeError`: It is a programming error to write an unsummable coverage record. Before writing
 * It should fail instead of placing the `null` digest as a valid value. Please use
 * `verifyMappingDigest` (which returns false on any bad input, does not throw).
 */
export function computeMappingDigest(mapping: unknown): string {
  if (!Array.isArray(mapping)) {
    throw new TypeError('supersededBy.mapping must be an array to calculate sha256(canonical(mapping))')
  }
  const canonical = canonicalMappingJson(mapping)
  return MAPPING_DIGEST_PREFIX + createHash('sha256').update(canonical, 'utf8').digest('hex')
}

/** Whether digest is in the form of `sha256:<64-bit lowercase hexadecimal>`. */
export function isMappingDigest(value: unknown): value is string {
  return typeof value === 'string' && MAPPING_DIGEST_RE.test(value)
}

/**
 * Recheck: Recalculate the digest from the mapping and compare it with the digest in the record.
 * Any bad input (missing mapping, missing/malformed digest, altered) returns false.
 */
export function verifyMappingDigest(mapping: unknown, digest: unknown): boolean {
  if (!Array.isArray(mapping) || !isMappingDigest(digest)) return false
  return computeMappingDigest(mapping) === digest
}

/**
 * Write-side assist: Return a copy of `supersededBy` with a recomputed digest.
 * runtime is the only write-side recalculator (§7.2 Section 6), and the caller is not allowed to report its own digest.
 */
export function withMappingDigest<T extends Record<string, unknown>>(supersededBy: T): T & { digest: string } {
  const mapping = supersededBy?.mapping
  if (!Array.isArray(mapping)) {
    throw new TypeError('supersededBy.mapping must be an array to write digest')
  }
  return { ...supersededBy, digest: computeMappingDigest(mapping) }
}

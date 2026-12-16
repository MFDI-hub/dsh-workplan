/**
 * [3.2.9] Latent Briefing
 *
 * Background (must be stated truthfully): DSH plugin runs in the API text layer and cannot get the internal KV tensor of the model.
 * Also unable to generate a true soft token;host llm/stream requests a deep freeze on the main loop. Therefore this module
 * Not pretending to be in-model compression, but implementing the two principles in the paper that can be assumed by plugin:
 *
 *  1) Latent Briefing: compress the parent trace/brother results into "select by task relevance + precise citation"
 *     Structured briefing, workers can only read the briefing and do not replay the full text; the same input reuses the same compilation result
 *     (Reusable and compact cache), and remains stable in prefix order, making it easier for the supplier KV prefix cache to hit.
 *  2) ASTC: Distinguish between "absorbed, compressible" content and "hard facts" - numbers, paths, hashes,
 *     Number, command, error code, acceptance/constraint original sentence should be retained verbatim first; single sentence ≤ 600 words, total amount of hard facts
 *     ≤max(600, budget), if exceeded, return to exact value list + ref; narrative content is compressed into soft summary; omitted
 *     The content retains the id/ref index, the original text can still be retrieved, and is not irreversible Delete.
 *
 * Security boundary: This module only processes the text passed in by the caller. It does not read session, does not connect to the Internet, and does not write to the disk.
 * The output is byte-level stable for the same input (hash only dependency input content and budget), making it easier for cache to hit test.
 */

import { createHash } from 'node:crypto'

export interface BriefSource {
  id: string
  text: string
  /** Detectable use of the original text/product (path, status field, id, etc.). */
  ref?: string
  /** true = This paragraph has been absorbed by subsequent summary/settlement, the body can be omitted, only the ref is retained. */
  absorbed?: boolean
  /** true = forces the entire paragraph to be retained verbatim as hard fact. */
  hard?: boolean
}

export interface BriefOmission {
  id: string
  reason: 'empty' | 'duplicate' | 'absorbed' | 'budget'
  ref?: string
}

export interface CompiledBrief {
  version: 1
  hash: string
  hard: string[]
  soft: string[]
  refs: string[]
  omitted: BriefOmission[]
  chars: number
  tokens: number
  cacheHit: boolean
}

const MAX_SOFT_ITEMS = 12
const MAX_HARD_ITEMS = 32
const MAX_SOFT_SENTENCE_CHARS = 180
const MAX_HARD_SENTENCE_CHARS = 600
const BRIEF_CACHE_MAX = 256
const briefCache = new Map<string, CompiledBrief>()
const cacheStats = { hits: 0, misses: 0 }

const HARD_PATTERNS: readonly RegExp[] = [
  // Match semantic numbers (with unit/decimal/percent sign/version number/date/≥2 digits) to avoid misjudgment of pure narrative sentences as hard facts by simply "step 1" and "1)"
  /\b\d+\.\d+\b|\d+(?:\.\d+)?\s*(?:%|a|item|Article|page|times|portion|people|day|hours|minutes|seconds|ms|s|KB|MB|GB|word|million|billion)\b|\b\d{2,}\b/i,
  /(?:^|[\s(（])(?:\.{0,2}\/|~\/|\/|[A-Za-z]:\\|reports\/)[^\s，。；、)）]+/,
  /\b[a-f0-9]{8,}\b/i,
  /\b(?:T|S|A|F|H|wp)[-_]?\d{1,4}\b/i,
  /\b(?:npm|node|git|pnpm|yarn|python|bash|sh|curl|grep|rg|sed|awk|tsc|dsh)\b/,
  /\b[A-Z][A-Z0-9_]{2,}\b/,
  /(?:Must|Not allowed|prohibited|can only|at least|most|no more than|upper limit|lower limit|Must satisfy|No rewriting is allowed|verbatim|precise|As is)/,
  /\b(?:must|must not|shall|only|at least|at most|exactly)\b/i,
]

function asText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : ''
}

/** Sentence segmentation: Chinese punctuation, English period (followed by blank or end), line breaks. */
export function splitBriefSentences(text: string): string[] {
  const normalized = asText(text)
  if (normalized === '') return []
  const matches = normalized.match(/[^。！？；!?;\n]+(?:[。！？；!?;]|\.(?=\s|$))?/g) ?? []
  return matches.map((item) => item.trim()).filter(Boolean)
}

/** Hard fact judgment: only make judgments on the word meaning of OK, without adjusting the model or guessing the semantics. */
export function isHardFactSentence(sentence: string): boolean {
  const text = asText(sentence)
  if (text === '') return false
  return HARD_PATTERNS.some((pattern) => pattern.test(text))
}

/**
 * Extract a list of "exact values" from long text: paths, hashes, numbers, commands, numbers/percents, and constraint original sentences.
 * Only used for secondary compression when the total amount of hard facts exceeds the budget - retain executable values, and use ref in the text to refer back to the original text.
 */
export function extractHardFacts(text: string): string[] {
  const value = asText(text)
  if (value === '') return []
  const patterns: readonly [RegExp, number][] = [
    [/(?:^|[\s(（])(?:\.{0,2}\/|~\/|\/|[A-Za-z]:\\|reports\/)[^\s，。；、)）]+/g, 10],
    [/\b[a-f0-9]{8,}\b/gi, 8],
    [/\b(?:T|S|A|F|H|wp)[-_]?\d{1,4}\b/gi, 8],
    [/\b(?:npm|node|git|pnpm|yarn|python|bash|sh|curl|grep|rg|sed|awk|tsc|dsh)\b[^，。；\n]{0,60}/g, 6],
    [/(?:Must|Not allowed|prohibited|can only|at least|most|no more than|upper limit|lower limit)[^。！？；\n]{0,80}/g, 6],
    [/\d+(?:\.\d+)?%/g, 8],
    [/\d+(?:\.\d+)?%?/g, 8],
  ]
  const out: string[] = []
  const seen = new Set<string>()
  for (const [pattern, quota] of patterns) {
    pattern.lastIndex = 0
    let taken = 0
    for (const match of value.matchAll(pattern)) {
      const fact = String(match[0] ?? '').replace(/^[\s(（]+/, '').trim()
      if (fact === '' || seen.has(fact)) continue
      seen.add(fact)
      out.push(fact)
      taken += 1
      if (out.length >= 40) return out
      if (taken >= quota) break
    }
  }
  return out
}

function normalizeForDedupe(value: string): string {
  return value
    .replace(/\s+/g, '')
    .replace(/[，。；、,.;:：！？!?（）()\[\]【】「」“”"'—–\-]/g, '')
    .toLowerCase()
}

function bigrams(value: string): Set<string> {
  const text = normalizeForDedupe(value)
  const set = new Set<string>()
  for (let i = 0; i < text.length - 1; i += 1) set.add(text.slice(i, i + 2))
  return set
}

/** Reusable lightweight similarity (Dice, character tuple); used for "whether it has been absorbed/repeated" judgment. */
export function briefSimilarity(a: string, b: string): number {
  const left = bigrams(a)
  const right = bigrams(b)
  if (left.size === 0 || right.size === 0) return normalizeForDedupe(a) === normalizeForDedupe(b) ? 1 : 0
  let intersection = 0
  for (const item of left) if (right.has(item)) intersection += 1
  return (2 * intersection) / (left.size + right.size)
}

/** Whether it has been absorbed by subsequent summarization/settlement (the similarity threshold is conservative to avoid accidentally deleting unique information). */
export function looksAbsorbed(text: string, evidence: { summary?: string; settlement?: string; superseded?: boolean } = {}): boolean {
  if (evidence.superseded === true) return true
  for (const candidate of [evidence.summary, evidence.settlement]) {
    if (typeof candidate === 'string' && candidate.trim() !== '' && briefSimilarity(text, candidate) >= 0.82) return true
  }
  return false
}

function clipSentence(text: string, max: number): string {
  const value = asText(text)
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

function cacheKey(sources: readonly BriefSource[], budgetChars: number): string {
  const payload = sources.map((source) => [
    String(source.id ?? ''),
    asText(source.text),
    String(source.ref ?? ''),
    source.absorbed === true ? '1' : '0',
    source.hard === true ? '1' : '0',
  ])
  return createHash('sha256').update(JSON.stringify({ payload, budgetChars })).digest('hex')
}

function rememberCache(key: string, brief: CompiledBrief): CompiledBrief {
  if (briefCache.size >= BRIEF_CACHE_MAX) {
    const oldest = briefCache.keys().next().value
    if (typeof oldest === 'string') briefCache.delete(oldest)
  }
  briefCache.set(key, { ...brief, cacheHit: false })
  return brief
}

/**
 * Compile the briefing. Hard facts are retained first (over-budget is allowed and explicitly accounted for), soft summaries are truncated by budget;
 * Entries that are absorbed/duplicated/omitted from the budget only record the id/ref, and the original text is not Delete.
 */
export function compileBrief(
  sources: readonly BriefSource[],
  options: { budgetChars?: number } = {},
): CompiledBrief {
  const budgetChars = Math.max(120, Math.floor(Number(options.budgetChars) || 1600))
  const key = cacheKey(sources, budgetChars)
  const cached = briefCache.get(key)
  if (cached) {
    cacheStats.hits += 1
    return { ...cached, cacheHit: true }
  }
  cacheStats.misses += 1

  const hard: string[] = []
  const soft: string[] = []
  const softRefs: Array<string | undefined> = []
  const refs: string[] = []
  const omitted: BriefOmission[] = []
  const seenHard = new Set<string>()
  const seenSoft = new Set<string>()
  let hardChars = 0
  // Hard facts are also subject to a total limit (at least 600 words, to avoid truncating a path on a very short budget); anything beyond that is omitted.
  const hardLimit = Math.max(600, budgetChars)

  for (const source of sources) {
    const id = String(source?.id ?? '')
    const text = asText(source?.text)
    const ref = typeof source?.ref === 'string' && source.ref.trim() !== '' ? source.ref.trim() : undefined
    if (ref && !refs.includes(ref)) refs.push(ref)
    if (text === '') {
      omitted.push({ id, reason: 'empty', ...(ref ? { ref } : {}) })
      continue
    }
    if (source.absorbed === true) {
      omitted.push({ id, reason: 'absorbed', ...(ref ? { ref } : {}) })
      continue
    }
    const sentences = splitBriefSentences(text)
    if (sentences.length === 0) {
      omitted.push({ id, reason: 'empty', ...(ref ? { ref } : {}) })
      continue
    }
    let sourceWasDuplicate = false
    for (const sentence of sentences) {
      const normalized = normalizeForDedupe(sentence)
      if (normalized === '') continue
      const explicitHard = source.hard === true
      const hardFact = explicitHard || isHardFactSentence(sentence)
      const bucket = hardFact ? hard : soft
      const seen = hardFact ? seenHard : seenSoft
      if (seen.has(normalized)) {
        sourceWasDuplicate = true
        continue
      }
      if (!explicitHard && bucket.length >= (hardFact ? MAX_HARD_ITEMS : MAX_SOFT_ITEMS)) {
        omitted.push({ id, reason: 'budget', ...(ref ? { ref } : {}) })
        continue
      }
      const clipped = clipSentence(sentence, hardFact ? MAX_HARD_SENTENCE_CHARS : MAX_SOFT_SENTENCE_CHARS)
      // Authority constraints/anchors explicitly marked hard: true must be conserved (never silently discarded due to soft budget); only hard sentences hit by the heuristic are subject to hardLimit.
      if (hardFact && !explicitHard && hardChars + clipped.length > hardLimit) {
        omitted.push({ id, reason: 'budget', ...(ref ? { ref } : {}) })
        continue
      }
      seen.add(normalized)
      bucket.push(clipped)
      if (hardFact) hardChars += clipped.length
      else softRefs.push(ref)
    }
    if (sourceWasDuplicate) omitted.push({ id, reason: 'duplicate', ...(ref ? { ref } : {}) })
  }

  /*
   * Hard facts take precedence but no longer unbounded overflow: hardLimit has limited the total amount, beyond which sentences are omitted.
   * The soft abstract is only retained within the remaining budget; when the soft sentence is omitted, the source ref is still included, and the original text can be retrieved.
   */
  const softSelected: string[] = []
  let used = hardChars
  for (let index = 0; index < soft.length; index += 1) {
    const sentence = soft[index]
    if (used + sentence.length > budgetChars) {
      const sourceRef = softRefs[index]
      omitted.push({ id: `soft:${normalizeForDedupe(sentence).slice(0, 24)}`, reason: 'budget', ...(sourceRef ? { ref: sourceRef } : {}) })
      continue
    }
    softSelected.push(sentence)
    used += sentence.length
  }

  const chars = hard.join('；').length + softSelected.join('；').length
  const brief: CompiledBrief = {
    version: 1,
    hash: key.slice(0, 16),
    hard,
    soft: softSelected,
    refs,
    omitted,
    chars,
    tokens: Math.max(0, Math.ceil(chars / 2)),
    cacheHit: false,
  }
  return rememberCache(key, brief)
}

/** One-line compression (used for in-line positions such as dependency summaries/sibling summaries): hard facts are retained verbatim first, but are strictly constrained by budgetChars; hard sentences that cannot be placed are returned to the exact value list + ref, and soft summaries are also subject to budget constraints. */
export function condenseText(text: unknown, budgetChars = 800, ref?: string): string {
  const value = asText(text)
  if (value === '') return ''
  const budget = Math.max(80, Math.floor(Number(budgetChars) || 800))
  const brief = compileBrief([{ id: 'inline', text: value, ...(ref ? { ref } : {}) }], { budgetChars: budget })
  const hardText = brief.hard.join('；')
  const softText = brief.soft.join('；')
  const suffix = ref ? `(original text ${ref}）` : '(Original text in Status/Products)'
  if (hardText.length === 0) {
    const body = softText || value.replace(/\s+/g, ' ').trim()
    return body.length > budget ? `${body.slice(0, Math.max(0, budget - suffix.length))}${suffix}` : body
  }
  /*
   * In-line summaries must really stick to the budget: when the entire sentence of hard facts exceeds the limit, fall back to the "exact value list" - path/hash/
   * The original sentence of number/command/number/constraint is retained verbatim, and the narrative part is pointed back to the original text by ref; the list is still over the limit
   * Truncate the list and keep the ref. In this way, the 800/80 word call point will not be bloated by "sentences with numbers".
   */
  const capacity = Math.max(0, budget - suffix.length)
  if (hardText.length > capacity) {
    const facts = extractHardFacts(value).join('；')
    const kept = facts.length > capacity ? `${facts.slice(0, Math.max(0, capacity - 1))}…` : facts
    const fallback = hardText.slice(0, Math.max(0, capacity - 1))
    return `${kept || fallback}${suffix}`.slice(0, budget)
  }
  const combined = softText ? `${hardText}；${softText}` : hardText
  if (combined.length > capacity) {
    return `${hardText}${suffix}`.slice(0, budget)
  }
  return combined
}

export interface RenderBriefOptions {
  title?: string
  includeOmitted?: boolean
  omittedLimit?: number
  /** true = Omit the top [title|...] title line (for reuse by context packages with existing titles in the outer layer to avoid double-layer casing). */
  omitHeader?: boolean
  /** false = Omit the "checkable" section (refs that already contain entries are not listed repeatedly). default true. */
  includeRefs?: boolean
}

/** Render the full brief (stable order: hard facts → soft summary → quotes → index omitted). */
export function renderBrief(brief: CompiledBrief, options: RenderBriefOptions = {}): string {
  const title = typeof options.title === 'string' && options.title.trim() !== '' ? options.title.trim() : 'Latent Brief'
  const lines: string[] = options.omitHeader
    ? []
    : [`【${title}｜v1｜hash ${brief.hash}|Hard ${brief.hard.length} /soft ${brief.soft.length}|About ${brief.tokens} token】`]
  if (brief.hard.length > 0) {
    lines.push('Hard facts (preferably keep them verbatim, no rewriting):', ...brief.hard.map((item) => `- ${item}`))
  }
  if (brief.soft.length > 0) {
    lines.push('Soft summary (absorbed/compressible content, not verbatim; the original text needs to be retrieved by pressing ref):', ...brief.soft.map((item) => `- ${item}`))
  }
  if (options.includeRefs !== false && brief.refs.length > 0) {
    lines.push('Checkable index (original text not Delete):', ...brief.refs.slice(0, 20).map((item) => `- ${item}`))
  }
  if (options.includeOmitted !== false && brief.omitted.length > 0) {
    const limit = Number.isFinite(Number(options.omittedLimit)) ? Math.max(0, Math.floor(Number(options.omittedLimit))) : 20
    const rows = brief.omitted.slice(0, limit)
    lines.push('Omit the entry (only this time Expand is omitted, the original text can still be retrieved by pressing ref):', ...rows.map((item) => `- ${item.id}｜${item.reason}${item.ref ? `｜${item.ref}` : ''}`))
  }
  return lines.join('\n')
}

/** test/diagnostics: clear the multiplexed cache and count. */
export function clearBriefCache(): void {
  briefCache.clear()
  cacheStats.hits = 0
  cacheStats.misses = 0
}

/** test/diagnostics: current compilation cache hit situation. */
export function briefCacheStats(): { size: number; hits: number; misses: number } {
  return { size: briefCache.size, hits: cacheStats.hits, misses: cacheStats.misses }
}

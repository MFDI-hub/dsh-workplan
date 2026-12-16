/**
 * [3.2.9] RCR (Role-Conditioned Context Routing) plugin level implementation.
 *
 * User 2026-11-25 Article 3: No longer broadcast the complete context to all proxy, but instead communicate with task by role
 * phase, allocates the most relevant memory entries within the token/character budget.
 *
 * This module is a pure functionrouting layer: input structured ContextItem[], output selected / omitted,
 * Dosage and reason. It does not read files, adjust models, or write status, so it can be used by plan / llm-rules /
 * Runtime/test consumes the same caliber.
 *
 * Relationship with "3.2.5 zero loss of attention red line":
 *  - Entries with priority:'must' are never discarded due to budget; overflow is allowed and explicitly accounted for when the budget is insufficient.
 *  - The omitted entries must be entered into omitted index with id/ref, and the original text is still available in plan/status/product
 *    Retrieve; here only the display surface of "this time prompt is not directly Expand" is compressed, and no permanent information is Delete.
 */

export type ContextRole = 'planner' | 'leader' | 'expert' | 'verifier' | 'root'
export type ContextStage = 'planning' | 'preparation' | 'execution' | 'verification' | 'retro'

export type ContextKind =
  | 'anchor'
  | 'acceptance'
  | 'constraint'
  | 'quality'
  | 'dependency'
  | 'sibling'
  | 'lesson'
  | 'handoff'
  | 'instruction'
  | 'artifact'
  | 'risk'
  | 'background'
  | 'evidence'
  | 'strategy'

export type ContextPriority = 'must' | 'high' | 'normal' | 'low'

export interface ContextItem {
  id: string
  kind: ContextKind
  text: string
  /** Default '*' = visible to all roles; a specific role is visible only to that role. */
  role?: ContextRole | '*'
  /** Default '*' = all phase visible. */
  stage?: ContextStage | '*'
  priority?: ContextPriority
  /** 0–100, additional dependencies given by the caller; does not change the non-disposability of must. */
  relevance?: number
  /** Detectable use of the original text/product (path, status field, id, etc.). */
  ref?: string
  /** Deduplication keys; normalized text is used by default. */
  dedupeKey?: string
}

export interface ContextRouteBudget {
  /** Character budget (plugin full link is calculated in characters, avoid introducing tokenizer dependency). */
  chars: number
  maxItems?: number
  /** The upper limit on the number of entries for each kind; must entries are not subject to this upper limit. */
  perKind?: Partial<Record<ContextKind, number>>
}

export interface ContextRouteOptions extends ContextRouteBudget {
  role: ContextRole
  stage: ContextStage
}

export interface ContextOmission {
  id: string
  kind: ContextKind
  reason: 'role-mismatch' | 'stage-mismatch' | 'duplicate' | 'kind-cap' | 'budget' | 'empty'
  ref?: string
}

export interface ContextRouteResult {
  selected: ContextItem[]
  omitted: ContextOmission[]
  usedChars: number
  overflowChars: number
  reasons: string[]
}

const PRIORITY_SCORE: Record<ContextPriority, number> = {
  must: 1000,
  high: 300,
  normal: 100,
  low: 10,
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, '')
    .replace(/[，。；、,.;:：！？!?（）()\[\]【】「」“”"'—–\-]/g, '')
    .toLowerCase()
}

function scoreOf(item: ContextItem, role: ContextRole, stage: ContextStage, order: number): number {
  const priority = item.priority ?? 'normal'
  let score = PRIORITY_SCORE[priority]
  const itemRole = item.role ?? '*'
  const itemStage = item.stage ?? '*'
  if (itemRole === '*' || itemRole === role) score += 40
  else score -= 400
  if (itemStage === '*' || itemStage === stage) score += 30
  else score -= 120
  const relevance = Number(item.relevance)
  if (Number.isFinite(relevance)) score += Math.max(0, Math.min(100, relevance))
  // Stable sorting: Preserve the order of callers at the same time (the earlier, the priority).
  return score * 10000 - order
}

/** Estimate the number of token corresponding to the character (conservative approximation for mixed Chinese and English, for display/budget purposes only). */
export function estimateContextTokens(chars: number): number {
  return Math.max(0, Math.ceil(Math.max(0, chars) / 2))
}

/**
 * routing entrance. OK property: The same items/options must get the same selected order and
 * omitted order (not dependent on time, random numbers, or host status).
 */
export function routeContext(items: readonly ContextItem[], options: ContextRouteOptions): ContextRouteResult {
  const role = options.role
  const stage = options.stage
  const budget = Math.max(0, Math.floor(Number(options.chars) || 0))
  const maxItems = Number.isFinite(Number(options.maxItems)) ? Math.max(1, Math.floor(Number(options.maxItems))) : 64
  const perKind = options.perKind ?? {}
  const omitted: ContextOmission[] = []
  const reasons: string[] = []

  const candidates: Array<{ item: ContextItem; score: number; order: number }> = []
  items.forEach((item, order) => {
    if (!item || typeof item.text !== 'string' || item.text.trim() === '') {
      omitted.push({ id: String(item?.id ?? `#${order}`), kind: item?.kind ?? 'background', reason: 'empty' })
      return
    }
    const itemRole = item.role ?? '*'
    const itemStage = item.stage ?? '*'
    if (itemRole !== '*' && itemRole !== role) {
      omitted.push({ id: item.id, kind: item.kind, reason: 'role-mismatch', ...(item.ref ? { ref: item.ref } : {}) })
      return
    }
    if (itemStage !== '*' && itemStage !== stage) {
      omitted.push({ id: item.id, kind: item.kind, reason: 'stage-mismatch', ...(item.ref ? { ref: item.ref } : {}) })
      return
    }
    candidates.push({ item, score: scoreOf(item, role, stage, order), order })
  })

  candidates.sort((a, b) => b.score - a.score || a.order - b.order)

  const seen = new Set<string>()
  const selected: ContextItem[] = []
  const kindCounts = new Map<ContextKind, number>()
  let usedChars = 0

  for (const candidate of candidates) {
    const item = candidate.item
    const key = item.dedupeKey ?? normalizeText(item.text)
    if (key !== '' && seen.has(key)) {
      omitted.push({ id: item.id, kind: item.kind, reason: 'duplicate', ...(item.ref ? { ref: item.ref } : {}) })
      continue
    }
    const cap = Number(perKind[item.kind])
    const count = kindCounts.get(item.kind) ?? 0
    const isMust = (item.priority ?? 'normal') === 'must'
    if (selected.length >= maxItems && !isMust) {
      omitted.push({ id: item.id, kind: item.kind, reason: 'kind-cap', ...(item.ref ? { ref: item.ref } : {}) })
      continue
    }
    if (!isMust && Number.isFinite(cap) && cap >= 0 && count >= cap) {
      omitted.push({ id: item.id, kind: item.kind, reason: 'kind-cap', ...(item.ref ? { ref: item.ref } : {}) })
      continue
    }
    const length = item.text.length
    if (!isMust && usedChars + length > budget) {
      omitted.push({ id: item.id, kind: item.kind, reason: 'budget', ...(item.ref ? { ref: item.ref } : {}) })
      continue
    }
    selected.push(item)
    seen.add(key)
    kindCounts.set(item.kind, count + 1)
    usedChars += length
  }
  const overflowChars = Math.max(0, usedChars - budget)

  const counts = selected.reduce((acc, item) => {
    acc[item.kind] = (acc[item.kind] ?? 0) + 1
    return acc
  }, {} as Record<string, number>)
  reasons.push(`budget ${budget} word; selected ${selected.length} Article / ${usedChars} word${overflowChars > 0 ? `(must overflow ${overflowChars} words)` : ''}`)
  reasons.push(`by role ${role} / phase ${stage} routing; omitted ${omitted.length} Article (the original text can be retrieved by pressing ref)`)
  const kinds = Object.keys(counts).sort()
  if (kinds.length > 0) reasons.push(`Selected type:${kinds.map((kind) => `${kind}:${counts[kind]}`).join('、')}`)

  return { selected, omitted, usedChars, overflowChars, reasons }
}

/** Omit index for rendering (only give id/kind/ref/reason, do not repeat the text, and avoid secondary payment). */
export function renderContextOmissions(omitted: readonly ContextOmission[], limit = 12): string {
  const rows = omitted.filter((item) => item.reason !== 'empty').slice(0, Math.max(0, limit))
  if (rows.length === 0) return ''
  return [
    'Items that are not directly expanded this time (the original text is still in plan/status/products and can be retrieved by pressing ref; it is not Delete):',
    ...rows.map((item) => `- ${item.id}｜${item.kind}｜${item.reason}${item.ref ? `｜${item.ref}` : ''}`),
  ].join('\n')
}

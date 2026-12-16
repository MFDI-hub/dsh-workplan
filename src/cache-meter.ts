/**
 * [3.2.9] supplier KV prefix cache measurement (plugin layer observable surface).
 *
 * User 2026-11-25 Article 4 requested "KV Cache level memory sharing". plugin cannot get the inside of the model
 * KV tensor, but host provides cacheReadTokens / in the usage block of llm/stream
 * cacheWriteTokens (vendor prefix cache hit/write). This module only does three things:
 *  - Read-only observation of llm/stream usage, without modifying the request or creating a second next();
 *  - Press session to accumulate input/output/cacheRead/cacheWrite and hit rate;
 *  - For display by dsh_workplan_status to prove whether "stable prefix + reuse briefing" really hits cache.
 *
 * This is not a fake KV share: it only reports the actual cache measurement returned by the supplier; it is 0 when the field is not available.
 */

export interface LlmUsageLike {
  inputTokens?: unknown
  outputTokens?: unknown
  cacheReadTokens?: unknown
  cacheWriteTokens?: unknown
  totalTokens?: unknown
}

export interface CacheUsageSummary {
  sessions: number
  calls: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  /**
   * cacheRead / (inputTokens + cacheReadTokens + cacheWriteTokens)，0–1。
   * The count of host TokenUsage is mutually exclusive: inputTokens is the input that misses the cache, cacheRead/
   * cacheWrite is separately counted; the actual billing input is the sum of the three. It is 0 when there is no input, no false reporting.
   */
  hitRate: number
  savedTokens: number
}

export interface LlmCacheMeter {
  observe(sessionId: string, usage: LlmUsageLike | null | undefined): void
  snapshot(sessionId: string): CacheUsageSummary
  summary(sessionIds?: readonly string[]): CacheUsageSummary
  clear(): void
  size(): number
}

interface MutableUsage {
  calls: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
}

function finiteNonNegative(value: unknown): number {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

function emptyMutable(): MutableUsage {
  return { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
}

function toSummary(rows: Iterable<MutableUsage>): CacheUsageSummary {
  let sessions = 0
  let calls = 0
  let inputTokens = 0
  let outputTokens = 0
  let cacheReadTokens = 0
  let cacheWriteTokens = 0
  for (const row of rows) {
    sessions += 1
    calls += row.calls
    inputTokens += row.inputTokens
    outputTokens += row.outputTokens
    cacheReadTokens += row.cacheReadTokens
    cacheWriteTokens += row.cacheWriteTokens
  }
  const denominator = inputTokens + cacheReadTokens + cacheWriteTokens
  return {
    sessions,
    calls,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    hitRate: denominator > 0 ? Math.min(1, cacheReadTokens / denominator) : 0,
    savedTokens: cacheReadTokens,
  }
}

/**
 * Create a meter. default retains up to 256 session; when exceeded, the oldest session will be eliminated in the order of insertion.
 * Avoid unbounded growth of the long process memory. The order of magnitude is much smaller than the plan/subsession number.
 */
export function createLlmCacheMeter(options: { maxSessions?: number } = {}): LlmCacheMeter {
  const maxSessions = Number.isFinite(Number(options.maxSessions))
    ? Math.max(8, Math.floor(Number(options.maxSessions)))
    : 256
  const rows = new Map<string, MutableUsage>()

  function ensure(sessionId: string): MutableUsage | null {
    const id = String(sessionId ?? '')
    if (id === '') return null
    let row = rows.get(id)
    if (row) {
      // Hits i.e. Refresh LRU: active plan root session should not be eliminated in the order of FIFO for new sessions.
      rows.delete(id)
      rows.set(id, row)
      return row
    }
    row = emptyMutable()
    rows.set(id, row)
    if (rows.size > maxSessions) {
      const oldest = rows.keys().next().value
      if (typeof oldest === 'string' && oldest !== id) rows.delete(oldest)
    }
    return row
  }

  return {
    observe(sessionId, usage) {
      if (!usage || typeof usage !== 'object') return
      const row = ensure(sessionId)
      if (!row) return
      row.calls += 1
      row.inputTokens += finiteNonNegative(usage.inputTokens)
      row.outputTokens += finiteNonNegative(usage.outputTokens)
      row.cacheReadTokens += finiteNonNegative(usage.cacheReadTokens)
      row.cacheWriteTokens += finiteNonNegative(usage.cacheWriteTokens)
    },
    snapshot(sessionId) {
      const row = rows.get(String(sessionId ?? ''))
      return row ? toSummary([row]) : toSummary([])
    },
    summary(sessionIds) {
      if (!Array.isArray(sessionIds) || sessionIds.length === 0) return toSummary(rows.values())
      const seen = new Set<string>()
      const picked: MutableUsage[] = []
      for (const id of sessionIds) {
        const key = String(id ?? '')
        if (key === '' || seen.has(key)) continue
        seen.add(key)
        const row = rows.get(key)
        if (row) picked.push(row)
      }
      return toSummary(picked)
    },
    clear() {
      rows.clear()
    },
    size() {
      return rows.size
    },
  }
}

export function cacheMeterEnabled(): boolean {
  const raw = String(process.env.DSH_WORKPLAN_CACHE_METER ?? '').trim().toLowerCase()
  return !(raw === '0' || raw === 'false' || raw === 'off')
}

/**
 * Read-only mount llm/stream waterfall: wrap a layer of asynchronous iterator, transparently transmit all blocks, and only record the usage block.
 * Failure always fails-open (returns empty disposer): metering cannot affect model calls.
 */
export function observeLlmStream(ctx: any, meter: LlmCacheMeter): () => void {
  try {
    if (!ctx || typeof ctx.on !== 'function' || !meter) return () => {}
    const dispose = ctx.on('llm/stream', (options: any, next: () => AsyncIterable<any>) => {
      const sessionId = typeof options?.sessionId === 'string' ? options.sessionId : ''
      return (async function* () {
        // Lazy calling next(): consistent with the host's built-in observer, no synchronization side effects are triggered when registering.
        const stream = next()
        for await (const chunk of stream) {
          if (chunk && chunk.type === 'usage' && chunk.usage) {
            try {
              meter.observe(sessionId, chunk.usage)
            } catch {
              // Accounting failures must not interrupt model flow.
            }
          }
          yield chunk
        }
      })()
    })
    return () => {
      try {
        if (typeof dispose === 'function') dispose()
      } catch {
        // Failure in the uninstall phase does not block hostOff.
      }
    }
  } catch {
    return () => {}
  }
}

/** A stable line for the readable side of the model (clearly write 0 when there is no data, do not fabricate hits). */
export function renderCacheSummary(summary: CacheUsageSummary): string {
  const percent = summary.cacheReadTokens > 0 ? `${Math.round(summary.hitRate * 1000) / 10}%` : '0%'
  return `KV prefix cache: call ${summary.calls}|Input ${summary.inputTokens}｜cacheRead ${summary.cacheReadTokens}|cachewrite ${summary.cacheWriteTokens}|Hit ${percent}`
}

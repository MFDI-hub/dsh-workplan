// 11.2.0 semantic effort selection: pick the "most suitable reasoning level" per subtask, completely retiring the misfiring keyword regex.
//
// Key innovations:
//   1) The model sets the level by the task's intrinsic complexity as the primary vote (low/medium/high/xhigh/max), never inheriting from the parent agent;
//   2) Precise destructive-action guardrail: raise the floor only when the node is writable (!readOnly) and clearly involves real irreversible destruction / production release /
//      real money operations; never again misclassify normal words like "trading day", "trading volume", "analyze stocks", or "report coverage" as max;
//   3) Probe the target model's actually supported level list and map precisely (on ties, prefer the higher level for quality);
//   4) Rate limits/network failures never call escalate() to raise the level; only content-quality-gap rework raises it.

import type { EffortLevel, EffortSource, WorkNode } from './types.js';
import { EFFORT_LEVELS } from './types.js';
import type { ModelSelection } from './host-types.js';

const RANK: Readonly<Record<EffortLevel, number>> = {
  low: 0,
  medium: 1,
  high: 2,
  xhigh: 3,
  max: 4,
};

const QWEN_LEVELS: readonly EffortLevel[] = ['low', 'medium', 'xhigh'];
const THREE_LEVELS: readonly EffortLevel[] = ['low', 'high', 'max'];
const FULL_LEVELS: readonly EffortLevel[] = [...EFFORT_LEVELS];

/**
 * Precise destructive-action guardrail:
 * Matches only genuinely irreversible, high-consequence actions (delete production database/wipe backups/force-overwrite production/real-money orders and payments),
 * and never matches normal text such as "trading day", "trading data", "stock trends", or "delete extra blank lines".
 */
const DESTRUCTIVE_EXEC =
  /(?:rm\s+-[a-z]*[rf][a-z]*\s|drop\s+(?:table|database|schema)\b|truncate\s+table\b|delete\s+from\s|git\s+push\s+(?:-f|--force)\b|mkfs\.|wipe\s+(?:prod|production|database)|清空(?:生产|全部|所有)?(?:数据库|备份|线上数据)|删除(?:生产|线上|全部|所有)?(?:数据库|数据|备份|系统文件)|销毁(?:数据|备份|环境)|覆盖生产|生产环境(?:发布|部署|上线)|真实(?:下单|转账|打款|付款|买入|卖出)|执行(?:实盘下单|真实转账|支付扣款))/i;

const HIGH_COMPLEXITY_CODE =
  /(?:重构|架构迁移|核心算法|高并发|分布式|数据库\s*schema|通信协议|加密算法|权限模型|编译器|重写(?:整个)?(?:引擎|核心|代码)|refactor|architect|concurren|cryptograph|compil|migrat(?:e|ion))/i;

export function complexityScore(node: WorkNode): { score: number; signals: string[] } {
  const signals: string[] = [];
  const kindBase: Record<WorkNode['taskKind'], number> = {
    code: 25,
    data: 15,
    analysis: 15,
    doc: 10,
    mixed: 15,
  };
  let score = kindBase[node.taskKind] ?? 15;
  if (node.workload === 'large') score += 25;
  else if (node.workload === 'medium') score += 10;
  if (node.acceptance.length >= 4) score += 10;
  if (node.acceptance.some((item) => item.check)) score += 5;
  if (node.dependsOn.length >= 2) score += 5;
  if (
    /(采集|抓取|下载|检索|搜索|行情|数据源|外部|联网|实时|新闻|财报|公告|collect|crawl|fetch|search|market|dataset|api|news|financial|report)/i.test(
      `${node.title} ${node.goal}`,
    )
  ) {
    score += 10;
    signals.push('needs external sources');
  }
  if (node.goal.length > 800) {
    score += 5;
    signals.push('goal description is long');
  }
  if (/[\\/]|\.[A-Za-z0-9]{1,8}$/.test(node.deliverable.trim())) {
    score += 5;
    signals.push('deliverable is a file');
  }
  return { score: Math.max(0, Math.min(100, score)), signals };
}

export function levelFromScore(score: number): EffortLevel {
  if (score >= 80) return 'max';
  if (score >= 60) return 'xhigh';
  if (score >= 40) return 'high';
  if (score >= 20) return 'medium';
  return 'low';
}

const MECHANICAL_CODE =
  /(?:常量|配置|样例|模板|静态|fixture|config|constant|sample|mock|mechanical|机械)/i;

/**
 * Precise risk floor: raise to max only for genuinely irreversible, writable destructive operations, and to high for complex code changes;
 * keep low for small mechanical constants/samples/config code and routine research/analysis docs, fully respecting the model's primary vote.
 */
export function riskFloorOf(node: WorkNode): EffortLevel {
  const actionText = `${node.title} ${node.goal} ${node.deliverable} ${node.steps.join(' ')}`;
  if (!node.readOnly && DESTRUCTIVE_EXEC.test(actionText)) return 'max';
  if (!node.readOnly && HIGH_COMPLEXITY_CODE.test(actionText)) return 'high';
  if (node.taskKind === 'code') {
    if (node.workload === 'small' && MECHANICAL_CODE.test(actionText)) return 'low';
    return 'high';
  }
  return 'low';
}

export function familyLevels(selection: ModelSelection): EffortLevel[] {
  const family = `${selection.provider}/${selection.model}`.toLowerCase();
  if (family.includes('qwen')) return [...QWEN_LEVELS];
  if (/(deepseek|kimi|moonshot|glm|z-ai|ernie|baidu|fireworks|aion|upstage|solar)/.test(family)) {
    return [...THREE_LEVELS];
  }
  if (
    /(openai|gpt|anthropic|claude|google|gemini|meta|llama|minimax|stepfun|grok|x-ai|mistral|particle|thinkingmachines)/.test(
      family,
    )
  ) {
    return [...FULL_LEVELS];
  }
  return [...THREE_LEVELS];
}

function isLevel(value: unknown): value is EffortLevel {
  return typeof value === 'string' && (EFFORT_LEVELS as readonly string[]).includes(value);
}

function normalizeLevels(ids: readonly unknown[]): EffortLevel[] {
  const found = new Set<EffortLevel>();
  for (const id of ids) {
    const clean = String(id ?? '').trim().toLowerCase();
    if (isLevel(clean)) found.add(clean);
    else if (clean === 'minimal') found.add('low');
  }
  return [...found].sort((left, right) => RANK[left] - RANK[right]);
}

const supportCache = new Map<string, Promise<EffortLevel[]>>();

interface ModelInfoLike {
  resolveModelInfo?: (
    provider: string,
    model: string,
    signal?: AbortSignal,
  ) => Promise<{ reasoning?: { efforts?: ReadonlyArray<{ id?: unknown }> } } | undefined>;
}

export function resolveSupportedLevels(
  selection: ModelSelection,
  llm?: ModelInfoLike,
): Promise<EffortLevel[]> {
  const key = `${selection.provider}/${selection.model}`;
  const cached = supportCache.get(key);
  if (cached) return cached;
  const promise = (async (): Promise<EffortLevel[]> => {
    try {
      const info = await llm?.resolveModelInfo?.(selection.provider, selection.model);
      if (info && !info.reasoning) return [];
      const ids = info?.reasoning?.efforts?.map((item) => item.id) ?? [];
      const levels = normalizeLevels(ids);
      if (levels.length > 0) return levels;
    } catch {
      // On probe failure, fall back to the family table; never block execution
    }
    return familyLevels(selection);
  })();
  supportCache.set(key, promise);
  void promise.catch(() => supportCache.delete(key));
  return promise;
}

export function mapLevel(requested: EffortLevel, supported: readonly EffortLevel[]): EffortLevel {
  if (supported.length === 0) return requested;
  const levels = [...supported].sort((a, b) => RANK[a] - RANK[b]);
  if (levels.includes(requested)) return requested;
  let best = levels[0] ?? 'high';
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const level of levels) {
    const distance = Math.abs(RANK[level] - RANK[requested]);
    if (distance < bestDistance || (distance === bestDistance && RANK[level] > RANK[best])) {
      best = level;
      bestDistance = distance;
    }
  }
  return best;
}

export function escalate(level: EffortLevel, steps = 1): EffortLevel {
  const index = Math.min(EFFORT_LEVELS.length - 1, RANK[level] + Math.max(1, steps));
  return EFFORT_LEVELS[index] ?? 'max';
}

export interface EffortDecision {
  requested: EffortLevel;
  floor: EffortLevel;
  level: EffortLevel;
  source: EffortSource;
  reason: string;
}

export function decideEffort(node: WorkNode, requested?: EffortLevel | null): EffortDecision {
  const fallback = levelFromScore(complexityScore(node).score);
  const modelVote = requested && isLevel(requested) ? requested : fallback;
  const floor = riskFloorOf(node);
  const level = RANK[modelVote] >= RANK[floor] ? modelVote : floor;
  const source: EffortSource = !requested ? 'fallback' : level === modelVote ? 'model' : 'floor';
  const base = node.effortReason.trim() || `Model selected ${modelVote}`;
  const reason =
    source === 'floor'
      ? `${base}; risk floor raised to ${floor} (irreversible/core-change action), final ${level}`
      : base;
  return { requested: modelVote, floor, level, source, reason };
}

export function applyEffort(node: WorkNode, requested?: EffortLevel | null): EffortDecision {
  const decision = decideEffort(node, requested);
  node.effort = decision.level;
  node.effortSource = decision.source;
  node.effortReason = decision.reason;
  return decision;
}

export function mappedEffort(level: EffortLevel, supported: readonly EffortLevel[]): EffortLevel {
  return mapLevel(level, supported);
}

// 11.3.0 Hierarchical real-usage ledger (dual-rail elastic budget model):
//   1) Accumulate the four raw pockets faithfully (input/output/cacheRead/cacheWrite/estimated);
//   2) Billing budget weight: cacheReadTokens are billed at 0.02x (faithfully reflecting the very low
//      marginal cost of prefix KV-Cache), rewarding reuse of a hot context;
//   3) 0-token local deterministic merge estimates stay at 0 and are never blocked by the budget;
//      recommended safe budget computation is also provided;
//   4) Reserve budget before dispatch, release the reservation on completion and record actuals;
//      when the budget is insufficient, pause only and never cut corners.

import type { NodeBudget, Plan10, PlanUsage, UsageDelta, WorkNode } from './types.js';
import { numOf } from './types.js';

export type { UsageDelta };

export interface LedgerSnapshot {
  max: number;
  reserve: number;
  used: number;
  reserved: number;
  remaining: number;
  usage: PlanUsage;
}

const KIND_BASE: Readonly<Record<WorkNode['taskKind'], number>> = {
  analysis: 1_000,
  code: 2_600,
  data: 1_800,
  doc: 1_500,
  mixed: 2_000,
};

const WORKLOAD_FACTOR: Readonly<Record<WorkNode['workload'], number>> = {
  small: 0.8,
  medium: 1,
  large: 1.3,
};

const MIN_ESTIMATE = 800;
const MAX_ESTIMATE = 20_000;
const CHARS_PER_TOKEN = 2;
const ACCEPTANCE_COST = 120;
/** 11.3.0: repeated reads from the prefix KV-Cache are billed at 0.02x in the budget while the real four-pocket record is kept */
export const CACHE_READ_WEIGHT = 0.02;

function charCount(value: unknown): number {
  return typeof value === 'string' ? value.length : 0;
}

function briefChars(node: WorkNode): number {
  let total = charCount(node.title) + charCount(node.goal) + charCount(node.deliverable);
  for (const item of node.inputs) total += charCount(item);
  for (const item of node.quality) total += charCount(item);
  for (const item of node.acceptance) total += charCount(item.text);
  for (const step of node.steps ?? []) total += charCount(step);
  return total;
}

export function estimateNodeTokens(node: WorkNode): number {
  // Deterministic local merge nodes consume no LLM tokens, so the estimate is fixed at 0
  if (node.kind === 'merge') return 0;
  const briefTokens = Math.ceil(briefChars(node) / CHARS_PER_TOKEN);
  const acceptanceCost = node.acceptance.length * ACCEPTANCE_COST;
  const base = KIND_BASE[node.taskKind] ?? KIND_BASE.mixed;
  const factor = WORKLOAD_FACTOR[node.workload] ?? 1;
  const raw = Math.ceil((briefTokens * 2 + acceptanceCost + base) * factor);
  if (!Number.isFinite(raw)) return MIN_ESTIMATE;
  return Math.min(MAX_ESTIMATE, Math.max(MIN_ESTIMATE, Math.floor(raw)));
}

export function defaultNodeBudget(maxTokens = 20_000): NodeBudget {
  return {
    maxTokens: Math.max(800, Math.floor(maxTokens)),
    reserveTokens: 0,
    reserved: 0,
    used: 0,
    estimated: 0,
    requests: 0,
    cacheRead: 0,
    cacheWrite: 0,
    realInputTokens: 0,
    realOutputTokens: 0,
  };
}

function cleanDelta(delta: Partial<UsageDelta>): UsageDelta {
  return {
    requests: numOf(delta.requests, 0),
    inputTokens: numOf(delta.inputTokens, 0),
    outputTokens: numOf(delta.outputTokens, 0),
    cacheReadTokens: numOf(delta.cacheReadTokens, 0),
    cacheWriteTokens: numOf(delta.cacheWriteTokens, 0),
    estimatedTokens: numOf(delta.estimatedTokens, 0),
  };
}

function deltaCost(delta: UsageDelta): number {
  return (
    delta.inputTokens +
    delta.outputTokens +
    delta.cacheWriteTokens +
    Math.floor(delta.cacheReadTokens * CACHE_READ_WEIGHT) +
    delta.estimatedTokens
  );
}

function addUsage(usage: PlanUsage, delta: UsageDelta): void {
  usage.requests += delta.requests;
  usage.inputTokens += delta.inputTokens;
  usage.outputTokens += delta.outputTokens;
  usage.cacheReadTokens += delta.cacheReadTokens;
  usage.cacheWriteTokens += delta.cacheWriteTokens;
  usage.estimatedTokens += delta.estimatedTokens;
}

export function billed(usage: PlanUsage): number {
  return (
    usage.inputTokens +
    usage.outputTokens +
    usage.cacheWriteTokens +
    Math.floor(usage.cacheReadTokens * CACHE_READ_WEIGHT) +
    usage.estimatedTokens
  );
}

/** Compute a safe recommended total budget from current used + reserved (rounded up to the nearest 50k) */
export function recommendedBudgetFor(plan: Plan10, extraHeadroom = 200_000): number {
  const reserve = Math.max(0, Math.floor(plan.budget.reserveTokens));
  const used = billed(plan.usage);
  const target = used + reserve + Math.max(20_000, Math.floor(extraHeadroom));
  const rounded = Math.ceil(target / 50_000) * 50_000;
  return Math.min(10_000_000, Math.max(100_000, rounded));
}

export class Ledger10 {
  readonly plan: Plan10;

  constructor(plan: Plan10) {
    this.plan = plan;
  }

  reserved(): number {
    let total = 0;
    for (const node of this.plan.nodes) total += Math.max(0, node.budget.reserved);
    return total;
  }

  used(): number {
    return billed(this.plan.usage);
  }

  remaining(): number {
    const max = Math.max(0, this.plan.budget.maxTokens);
    const reserve = Math.min(Math.max(0, this.plan.budget.reserveTokens), max);
    return Math.max(0, max - reserve - this.used() - this.reserved());
  }

  snapshot(): LedgerSnapshot {
    return {
      max: this.plan.budget.maxTokens,
      reserve: this.plan.budget.reserveTokens,
      used: this.used(),
      reserved: this.reserved(),
      remaining: this.remaining(),
      usage: { ...this.plan.usage },
    };
  }

  private nodeRemaining(budget: NodeBudget): number {
    return Math.max(0, budget.maxTokens - budget.reserved - budget.used);
  }

  canAfford(estimate: number, node?: WorkNode | null): boolean {
    const cost = Math.max(0, Math.floor(estimate));
    if (cost === 0) return true;
    if (cost > this.remaining()) return false;
    const budget = node?.budget;
    if (!budget) return true;
    return cost <= this.nodeRemaining(budget) || this.remaining() >= cost;
  }

  reserve(estimate: number, node?: WorkNode | null): boolean {
    const cost = Math.max(0, Math.floor(estimate));
    if (!this.canAfford(cost, node)) return false;
    const budget = node?.budget;
    if (budget) {
      const remaining = this.nodeRemaining(budget);
      if (cost > remaining) {
        budget.maxTokens = Math.min(this.plan.budget.maxTokens, budget.maxTokens + (cost - remaining));
      }
      budget.reserved += cost;
      budget.estimated = Math.max(budget.estimated, cost);
    }
    return true;
  }

  charge(delta: Partial<UsageDelta>, node?: WorkNode | null): void {
    const clean = cleanDelta(delta);
    const budget = node?.budget;
    if (budget) {
      budget.used += deltaCost(clean);
      budget.requests += clean.requests;
      budget.cacheRead += clean.cacheReadTokens;
      budget.cacheWrite += clean.cacheWriteTokens;
      budget.realInputTokens = (budget.realInputTokens ?? 0) + clean.inputTokens;
      budget.realOutputTokens = (budget.realOutputTokens ?? 0) + clean.outputTokens;
    }
    addUsage(this.plan.usage, clean);
    this.plan.updatedAt = Date.now();
  }

  settle(reserved: number, delta: Partial<UsageDelta>, node?: WorkNode | null): void {
    const clean = cleanDelta(delta);
    const budget = node?.budget;
    if (budget) {
      budget.reserved = Math.max(0, budget.reserved - Math.max(0, Math.floor(reserved)));
      budget.used += deltaCost(clean);
      budget.requests += clean.requests;
      budget.cacheRead += clean.cacheReadTokens;
      budget.cacheWrite += clean.cacheWriteTokens;
      budget.realInputTokens = (budget.realInputTokens ?? 0) + clean.inputTokens;
      budget.realOutputTokens = (budget.realOutputTokens ?? 0) + clean.outputTokens;
    }
    addUsage(this.plan.usage, clean);
    this.plan.updatedAt = Date.now();
  }

  ensure(estimate: number, node?: WorkNode | null): boolean {
    return this.canAfford(estimate, node);
  }
}

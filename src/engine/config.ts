// 11.2.0 config layer: defaults to "smart adaptive balanced mode" + "429 congestion backoff and slowdown".
//
// Rules:
//   - every invalid input falls back to a safe default;
//   - the default budget matches the real child-session four-pocket ledger (600k total pool, 30k reserved);
//   - rate-limit backoff (rateLimitRetries / rateLimitBaseWaitMs) and inline hot repair (maxInlineRepairs) are configured independently.

import type { Plan10 } from './types.js';
import { DEFAULT_BUDGET, boolOf, numOf, oneOf, textOf } from './types.js';

export type QualityMode = 'quality' | 'balanced' | 'economy';

export type TriggerMode = 'command' | 'suggest' | 'auto';

export interface WorkplanConfig10 {
  /** Activation mode: explicit command (default), suggest-only hint, or legacy auto. */
  trigger?: TriggerMode;
  /** Legacy alias: true maps to trigger='auto' when trigger is unset. */
  autoTrigger?: boolean;
  autoRun?: boolean;
  /** Require explicit human approval before a new plan executes. */
  planApproval?: boolean;
  /** Require a per-node approval for effort='max' (irreversible/high-risk) nodes. */
  irreversibleApproval?: boolean;
  maxConcurrency?: number | 'auto';
  maxAttempts?: number;
  maxInlineRepairs?: number;
  rateLimitRetries?: number;
  rateLimitBaseWaitMs?: number;
  maxTokens?: number;
  reserveTokens?: number;
  qualityMode?: QualityMode;
  economyMode?: boolean;
  judge?: boolean;
  subtaskTimeoutMs?: number;
  plannerTimeoutMs?: number;
  storeDir?: string;
}

export interface ResolvedConfig10 {
  autoTrigger: boolean;
  autoRun: boolean;
  trigger: TriggerMode;
  planApproval: boolean;
  irreversibleApproval: boolean;
  maxConcurrency: number | 'auto';
  maxAttempts: number;
  maxInlineRepairs: number;
  rateLimitRetries: number;
  rateLimitBaseWaitMs: number;
  maxTokens: number;
  reserveTokens: number;
  qualityMode: QualityMode;
  economyMode: boolean;
  judge: boolean;
  subtaskTimeoutMs: number;
  plannerTimeoutMs: number;
}

export const DEFAULT_CONFIG: Readonly<ResolvedConfig10> = {
  autoTrigger: false,
  autoRun: false,
  trigger: 'command',
  planApproval: true,
  irreversibleApproval: true,
  maxConcurrency: 'auto',
  maxAttempts: 2,
  maxInlineRepairs: 2,
  rateLimitRetries: 3,
  rateLimitBaseWaitMs: 3_000,
  maxTokens: DEFAULT_BUDGET.maxTokens,
  reserveTokens: DEFAULT_BUDGET.reserveTokens,
  qualityMode: 'balanced',
  economyMode: false,
  judge: true,
  subtaskTimeoutMs: 900_000,
  plannerTimeoutMs: 240_000,
};

const QUALITY_MODES: readonly QualityMode[] = ['quality', 'balanced', 'economy'];

function qualityOf(value: unknown): QualityMode {
  return oneOf(textOf(value).toLowerCase(), QUALITY_MODES, 'balanced');
}

function concurrencyOf(value: unknown): number | 'auto' {
  if (textOf(value).toLowerCase() === 'auto') return 'auto';
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'auto';
  const parsed = Math.floor(value);
  return parsed >= 1 ? Math.min(8, parsed) : 'auto';
}

export function resolveConfig(raw: WorkplanConfig10 | undefined): ResolvedConfig10 {
  const config: WorkplanConfig10 = raw ?? {};
  const maxTokens = numOf(config.maxTokens, DEFAULT_CONFIG.maxTokens, 2_000, 10_000_000);
  const reserve = Math.min(
    numOf(config.reserveTokens, DEFAULT_CONFIG.reserveTokens, 0, maxTokens),
    maxTokens,
  );
  const trigger = oneOf(
    textOf(config.trigger).toLowerCase(),
    ['command', 'suggest', 'auto'] as const,
    config.autoTrigger === true ? 'auto' : 'command',
  );
  return {
    autoTrigger: trigger === 'auto',
    autoRun: boolOf(config.autoRun, DEFAULT_CONFIG.autoRun),
    trigger,
    planApproval: boolOf(config.planApproval, DEFAULT_CONFIG.planApproval),
    irreversibleApproval: boolOf(config.irreversibleApproval, DEFAULT_CONFIG.irreversibleApproval),
    maxConcurrency: concurrencyOf(config.maxConcurrency),
    maxAttempts: numOf(config.maxAttempts, DEFAULT_CONFIG.maxAttempts, 1, 4),
    maxInlineRepairs: numOf(config.maxInlineRepairs, DEFAULT_CONFIG.maxInlineRepairs, 0, 4),
    rateLimitRetries: numOf(config.rateLimitRetries, DEFAULT_CONFIG.rateLimitRetries, 0, 6),
    rateLimitBaseWaitMs: numOf(config.rateLimitBaseWaitMs, DEFAULT_CONFIG.rateLimitBaseWaitMs, 50, 30_000),
    maxTokens,
    reserveTokens: reserve,
    qualityMode: qualityOf(config.qualityMode),
    economyMode: boolOf(config.economyMode, DEFAULT_CONFIG.economyMode),
    judge: boolOf(config.judge, DEFAULT_CONFIG.judge),
    subtaskTimeoutMs: numOf(config.subtaskTimeoutMs, DEFAULT_CONFIG.subtaskTimeoutMs, 30_000, 1_800_000),
    plannerTimeoutMs: numOf(config.plannerTimeoutMs, DEFAULT_CONFIG.plannerTimeoutMs, 5_000, 300_000),
  };
}

export function attemptsFor(mode: QualityMode, configured: number): number {
  if (mode === 'quality') return Math.max(configured, 3);
  if (mode === 'economy') return 1;
  return Math.max(1, configured);
}

export function configSnapshotForPlan(plan: Plan10, config: ResolvedConfig10): void {
  plan.qualityMode = config.qualityMode;
  plan.economyMode = config.economyMode;
}

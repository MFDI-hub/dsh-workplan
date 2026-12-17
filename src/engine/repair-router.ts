// 11.2.0 Four-quadrant adaptive diagnostic repair router:
// Combines DSH 0.3.0-rc.1 native context pressure (tokenMeter.contextPressure), gap fingerprinting (detects fixation),
// stop reason (max-tokens), and failure category (429/network flakiness) to mathematically pick the optimal repair path:
//   - Quadrant 0 (external congestion): AIMD slowdown and backoff; never raises the tier or consumes quality attempts;
//   - Capability grant (capability_grant): re-issue the minimal safe allowlisted capability and continue directly, without a tier penalty;
//   - Quadrant 1 (small gaps + clear head <55% + continuable): hot in-place repair in the same context (keeps all read files and the KV cache);
//   - Quadrant 2 (memory crowding ≥55% or repeated-gap fixation or not continuable): clean restart + a 220-character "pitfalls of those before you" memo + tier escalation;
//   - Quadrant 3 (output truncated at max-tokens): raise the tier and streamline the output structure so it does not truncate again.

import { createHash } from 'node:crypto';
import type {
  CapabilityTag,
  Check,
  ContextPressureSnapshot,
  EffortLevel,
  FailureKind,
  RepairRoute,
  WorkNode,
} from './types.js';
import { escalate } from './effort.js';

/** Context-usage threshold: above 55% the original context is considered crowded, so hand off to a fresh agent with a distilled memo instead of piling on more dirty history */
export const SATURATION_THRESHOLD = 0.55;

/** Local low-entropy gap limit: with at most 3 gaps and no fixation, prefer an in-place hot repair */
export const LOCAL_GAP_LIMIT = 3;

export interface RepairRouterInput {
  node: WorkNode;
  failureKind: FailureKind;
  stopReason?: string;
  gaps: readonly string[];
  previousGapFingerprints: readonly string[];
  passedChecks?: readonly Check[];
  pressure?: ContextPressureSnapshot;
  canContinue: boolean;
  currentEffort: EffortLevel;
  qualityAttempt: number;
  maxAttempts: number;
  capabilityRequest?: readonly CapabilityTag[];
}

export interface RepairDecision {
  route: RepairRoute;
  nextEffort: EffortLevel;
  gapFingerprint: string;
  reason: string;
  /** Minimal delta hint sent to the same subagent for an in-place hot repair */
  hotPrompt?: string;
  /** Condensed "pitfalls of those before you" memo (≤240 characters) handed to the new subagent on a clean restart */
  distilledMemo?: string;
  /** Safe capability tags approved for re-issue this time */
  grantedCapabilities?: CapabilityTag[];
}

/** Build a short fingerprint from the normalized gap list, used to mathematically detect "hitting the same pit twice" (fixation) */
export function gapFingerprint(gaps: readonly string[]): string {
  const normalized = gaps
    .map((item) =>
      String(item ?? '')
        .toLowerCase()
        .replace(/\d+/g, '#')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .sort()
    .join('|');
  if (!normalized) return 'empty';
  return createHash('sha256').update(normalized).digest('hex').slice(0, 12);
}

/** Condense previously passed items + pitfall notes, strictly kept within ~240 characters, with no dirty history re-sent */
export function distillPitfallMemo(
  node: WorkNode,
  gaps: readonly string[],
  passedChecks: readonly Check[] = [],
): string {
  const passedIds = passedChecks
    .filter((item) => item.result === 'pass')
    .map((item) => item.id)
    .slice(0, 6);
  const pitfalls = gaps
    .slice(0, 3)
    .map((item) => item.replace(/\s+/g, ' ').trim().slice(0, 65))
    .join('; ');
  const parts: string[] = [];
  if (passedIds.length > 0) parts.push(`Verified passing: ${passedIds.join('/')}`);
  if (pitfalls) parts.push(`Pitfalls hit before (avoid at all costs): ${pitfalls}`);
  if (node.deliverable) parts.push(`Target artifact: ${node.deliverable}`);
  return parts.join('. ').slice(0, 240);
}

/** Minimal delta instruction for an in-place hot repair (does not resend the whole task brief, maximizing KV cache reuse) */
export function buildHotRepairPrompt(
  node: WorkNode,
  gaps: readonly string[],
  nextAttempt: number,
): string {
  const gapLines = gaps.slice(0, 5).map((item, index) => `${index + 1}. ${item}`);
  return [
    `[In-place repair · round ${nextAttempt}] No need to start over; just fill in the following failed items in place:`,
    ...gapLines,
    `Once those are filled in, immediately call dsh_workplan_report(action="done", nonce="${node.nonce}") to submit again.`,
  ].join('\n');
}

/** Filter capability tags that are safe to re-issue: never grant write to readOnly nodes */
export function filterSafeCapabilities(
  node: WorkNode,
  requested: readonly CapabilityTag[] | undefined,
): CapabilityTag[] {
  if (!requested || requested.length === 0) return [];
  const existing = new Set<CapabilityTag>(node.capabilities ?? []);
  const granted: CapabilityTag[] = [];
  for (const tag of requested) {
    if (tag === 'write' && node.readOnly) continue;
    if (!existing.has(tag)) {
      existing.add(tag);
      granted.push(tag);
    }
  }
  return granted;
}

/** Core four-quadrant adaptive diagnostic repair decision function */
export function routeRepair(input: RepairRouterInput): RepairDecision {
  const fp = gapFingerprint(input.gaps);

  // Quadrant 0: external rate limiting / network flakiness — never raise the tier; hand to AIMD backoff retry
  if (input.failureKind === 'rate_limit' || input.failureKind === 'transient') {
    return {
      route: 'congestion_backoff',
      nextEffort: input.currentEffort,
      gapFingerprint: fp,
      reason:
        input.failureKind === 'rate_limit'
          ? '429 rate limit hit: taking the congestion backoff path (no tier increase, no quality attempt consumed)'
          : 'Transient network/service hiccup: taking the congestion backoff path (no tier increase, no quality attempt consumed)',
    };
  }

  // Capability-grant path: the subtask explicitly requested safe extra capabilities (for example, it temporarily needs web or shell)
  const safeGrant = filterSafeCapabilities(input.node, input.capabilityRequest);
  if (safeGrant.length > 0) {
    return {
      route: 'capability_grant',
      nextEffort: input.currentEffort,
      gapFingerprint: fp,
      grantedCapabilities: safeGrant,
      reason: `Subtask requested extra capabilities [${safeGrant.join(', ')}] and passed the safety check; re-issuing permissions and continuing`,
    };
  }

  // No quality attempts remain
  if (input.qualityAttempt >= input.maxAttempts || input.failureKind === 'fatal') {
    return {
      route: 'stop',
      nextEffort: input.currentEffort,
      gapFingerprint: fp,
      reason:
        input.failureKind === 'fatal'
          ? 'Unrecoverable error encountered; stopping the node'
          : `Maximum quality attempts reached (${input.maxAttempts}); stopping repair`,
    };
  }

  const nextAttempt = input.qualityAttempt + 1;
  const escalatedEffort = escalate(input.currentEffort);

  // Quadrant 3: output was truncated by max-tokens — raise the tier and require a concise on-disk structure
  if (input.stopReason === 'max-tokens') {
    return {
      route: 'escalate_budget',
      nextEffort: escalatedEffort,
      gapFingerprint: fp,
      distilledMemo: `${distillPitfallMemo(input.node, input.gaps, input.passedChecks)}. The previous output was truncated; write files in steps and keep the reply body concise.`,
      reason: `Output hit the max-tokens limit: clean restart and raise the reasoning tier ${input.currentEffort}→${escalatedEffort}`,
    };
  }

  const fixated = fp !== 'empty' && input.previousGapFingerprints.includes(fp);
  const pressureRatio = input.pressure?.ratio ?? 0;
  const saturated = pressureRatio >= SATURATION_THRESHOLD;

  // Quadrant 1: low-entropy local gaps + clear memory (<55%) + no fixation + the subagent is alive and continuable → in-place hot repair
  if (
    input.canContinue &&
    !fixated &&
    !saturated &&
    input.gaps.length > 0 &&
    input.gaps.length <= LOCAL_GAP_LIMIT
  ) {
    return {
      route: 'inline_hot',
      nextEffort: escalatedEffort,
      gapFingerprint: fp,
      hotPrompt: buildHotRepairPrompt(input.node, input.gaps, nextAttempt),
      reason: `Local gaps (${input.gaps.length} items) with low memory pressure (${Math.round(pressureRatio * 100)}% < 55%): hot in-place continuation with tier escalation ${input.currentEffort}→${escalatedEffort}, keeping the KV cache`,
    };
  }

  // Quadrant 2: memory crowding / fixation / large areas of gaps / not continuable → clean restart + condensed pitfall memo
  const why = fixated
    ? 'Repeated gaps detected (fixation)'
    : saturated
      ? `Context pressure is high (${Math.round(pressureRatio * 100)}% ≥ 55%)`
      : !input.canContinue
        ? 'The original session was closed and cannot be continued'
        : `Many gaps (${input.gaps.length} items)`;
  return {
    route: 'clean_slate_distilled',
    nextEffort: escalatedEffort,
    gapFingerprint: fp,
    distilledMemo: distillPitfallMemo(input.node, input.gaps, input.passedChecks),
    reason: `${why}: distilled a pitfall memo for the predecessor and handed off to a fresh subordinate for a clean restart, tier escalated ${input.currentEffort}→${escalatedEffort}`,
  };
}

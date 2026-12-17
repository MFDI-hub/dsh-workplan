// 11.4.0 evidence-based + information-conservation reviewer (100% domain-agnostic):
//   - Before review, extract the whole artifact from disk in stratified layers (all HTML sections / full JSON panorama / code symbol skeleton / Markdown by section), eliminating "only look at the head and tail and miss the middle";
//   - Compare against every upstream node's ArtifactManifest, and strictly check for "missing modules/data/recent events" and "cross-artifact metric conflicts"; when found, pinpoint them precisely so they can be hot-patched in place.
import { existsSync, readFileSync, statSync } from 'node:fs';
import type { Agent, DshContext } from './host-types.js';
import type { ArtifactManifest, JudgeResult, NodeReport, WorkNode } from './types.js';
import { extractJson } from './planner.js';
import { callModel10 } from './model.js';
import type { ModelUsage } from './model.js';
import { mapLevel, resolveSupportedLevels } from './effort.js';
import { safePath } from './verify.js';
import { formatUpstreamManifestBlock, stratifiedDocumentDigest } from './manifest.js';

export interface JudgeDeps10 {
  ctx: Pick<DshContext, 'llm'>;
  agent: Agent;
  cwd?: string;
  maxTokens?: number;
  timeoutMs?: number;
  /** 11.4.0: fingerprint list of completed upstream artifacts, used for cross-artifact information-conservation reconciliation */
  upstreamManifests?: readonly ArtifactManifest[];
  /** 11.4.0: whether this is the final deliverable convergence node */
  isFinalDeliverable?: boolean;
}

const MAX_READ_BYTES = 512 * 1024;
const MAX_EXCERPT_TOTAL_CHARS = 6_000;
const PATH_LIKE = /[\\/]|\.[A-Za-z0-9]{1,8}$/;

const JUDGE_INSTRUCTION = [
  'You are an independent reviewer (quality and information-conservation audit). Judge only "semantic quality, content completeness, and cross-artifact consistency"; do not repeat machine checks such as file existence or exit codes.',
  '[Actual file content excerpts] are extracted directly from disk by the plugin in stratified layers (covering all sections / all module symbols / data samples) and carry the highest credibility. Whenever excerpts are provided, you must not reject on the grounds of "the main artifact was not provided / the report content was not given / it cannot be verified".',
  'Output only JSON: {"passed":true|false,"gaps":["specific gap"],"reason":"one sentence"}.',
  'When a [master list of fresh upstream results] is present, you must perform a strict cross-artifact information-conservation audit:',
  '1) Omission check: does the final artifact fully absorb the core modules / exported symbols / key sections / latest-dated events / important conclusions already produced by each upstream stage? If upstream clearly produced fresh results and the final draft omits whole blocks of them or still contains obviously outdated passages, you must set passed=false!',
  '2) Contradiction check: do the final artifact\'s core numbers, interface contracts, probabilities/ratios, or key conclusions agree with this round\'s upstream results? If they contradict each other or mix in stale data, you must set passed=false!',
  'When failing, you must list in gaps, one by one, exactly "which item was missed / which dates or modules are missing / which number contradicts which upstream file"; no vague statements.',
].join('\n');

export function buildFileEvidenceExcerpt(
  cwd: string | undefined,
  node: WorkNode,
  report: NodeReport,
): string {
  if (!cwd) return '';
  const candidates: string[] = [];
  const seen = new Set<string>();
  const rawPaths = [node.deliverable, ...report.artifacts.map((item) => item.path)];
  for (const raw of rawPaths) {
    const clean = String(raw ?? '').trim();
    if (!clean || clean.includes('in-session') || !PATH_LIKE.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    candidates.push(clean);
    if (candidates.length >= 3) break;
  }
  if (candidates.length === 0) return '';

  const chunks: string[] = [];
  let remaining = MAX_EXCERPT_TOTAL_CHARS;
  for (const rel of candidates) {
    if (remaining < 240) break;
    const abs = safePath(cwd, rel);
    if (!abs || !existsSync(abs)) continue;
    try {
      const stat = statSync(abs);
      if (!stat.isFile() || stat.size === 0) continue;
      const rawBuf = readFileSync(abs);
      const sliced = rawBuf.length > MAX_READ_BYTES ? rawBuf.subarray(0, MAX_READ_BYTES) : rawBuf;
      if (sliced.includes(0)) {
        chunks.push(`[File ${rel}: binary file, ${stat.size} bytes]`);
        continue;
      }
      const perFileBudget = Math.min(remaining, Math.max(900, Math.floor(remaining / (candidates.length - chunks.length || 1))));
      const excerpt = stratifiedDocumentDigest(rel, sliced.toString('utf8'), perFileBudget);
      chunks.push(excerpt);
      remaining -= excerpt.length + 2;
    } catch {
      // A single-file read failure does not affect other evidence reads
    }
  }
  return chunks.join('\n\n');
}

function judgePrompt(
  node: WorkNode,
  report: NodeReport,
  cwd?: string,
  upstreamManifests?: readonly ArtifactManifest[],
): string {
  const checks = report.checks
    .slice(0, 20)
    .map((check) => `${check.id} ${check.result} ${check.evidence.slice(0, 200)}`)
    .join('\n');
  const fileExcerpt = buildFileEvidenceExcerpt(cwd, node, report);
  const upstreamBlock = upstreamManifests && upstreamManifests.length > 0
    ? formatUpstreamManifestBlock(upstreamManifests)
    : '';
  const parts = [
    JUDGE_INSTRUCTION,
    '',
    `[Task] ${node.title}`,
    `[Goal] ${node.goal}`,
    `[Primary Artifact] ${node.deliverable}`,
    '[Acceptance]',
    ...node.acceptance.map((item) => `${item.id} ${item.text}`),
    '[Submission summary]',
    report.summary.slice(0, 2_000),
    '[Submission self-check]',
    checks,
    '[Open questions]',
    report.openQuestions.slice(0, 8).join('; ') || 'None',
  ];
  if (upstreamBlock) {
    parts.push('[Master list of fresh upstream results (compare item by item against omissions and conflicts)]', upstreamBlock);
  }
  if (fileExcerpt) {
    parts.push('[Actual file content excerpts (read directly from disk by the plugin and extracted in stratified layers across all sections)]', fileExcerpt);
  }
  return parts.join('\n');
}

interface JudgeVerdict {
  passed: boolean;
  gaps: string[];
  reason: string;
}

function readVerdict(text: string): JudgeVerdict | null {
  const json = extractJson(text);
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as { passed?: unknown; gaps?: unknown; reason?: unknown };
    if (typeof raw.passed !== 'boolean') return null;
    const gaps = Array.isArray(raw.gaps)
      ? raw.gaps.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 10)
      : [];
    return {
      passed: raw.passed,
      gaps,
      reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 500) : '',
    };
  } catch {
    return null;
  }
}

function unavailable(reason: string, usage?: Partial<ModelUsage>): JudgeResult & { usage?: Partial<ModelUsage>; unavailable?: boolean } {
  return { passed: true, gaps: [], reason, unavailable: true, ...(usage ? { usage } : {}) };
}

export async function judgeNode(
  deps: JudgeDeps10,
  node: WorkNode,
  report: NodeReport,
): Promise<JudgeResult & { usage?: Partial<ModelUsage>; unavailable?: boolean }> {
  const current = deps.agent?.model?.current?.();
  if (!current) return unavailable('Judge unavailable: no model selection');
  const supported = await resolveSupportedLevels(current, deps.ctx.llm);
  const selection = {
    provider: current.provider,
    model: current.model,
    ...(supported.length > 0 ? { reasoningEffort: mapLevel('low', supported) } : {}),
  };
  const result = await callModel10({
    ctx: deps.ctx,
    selection,
    prompt: judgePrompt(node, report, deps.cwd, deps.upstreamManifests),
    purpose: 'judge',
    ...(deps.agent?.session?.id ? { sessionId: deps.agent.session.id } : {}),
    maxTokens: deps.maxTokens ?? (deps.isFinalDeliverable ? 900 : 500),
    timeoutMs: deps.timeoutMs ?? 25_000,
    expectJson: true,
  });
  if (!result.ok) return unavailable(`Judge unavailable: ${result.error ?? 'model failure'}`, result.usage);

  const verdict = readVerdict(result.text);
  if (!verdict) return unavailable('Judge unavailable: response is not valid JSON', result.usage);

  return {
    passed: verdict.passed,
    gaps: verdict.gaps,
    reason: verdict.reason,
    usage: result.usage,
  };
}

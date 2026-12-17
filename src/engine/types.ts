// 11.5.0 core contract: strict wrap-up (429 in-place hot wake / guard against crash-induced skips) → terminal-lane assembly anti-duplication → refined semantic merge → strict verification and reconciliation.
//
// 11.5.0 architecture principles:
//   1) All core types are centralized in this file, guaranteeing strictly one-way, acyclic dependencies between layers;
//   2) schemaVersion stays at 11, keeping legacy plans fully compatible with the existing web dashboard;
//   3) Failure classification cleanly separates "rate limiting / network congestion (no escalation, no repair charge, in-place hot wake)" from "quality gaps" and "fatal unrecoverable failures";
//   4) Automatic data-flow topology + isolated sandbox + terminal-lane assembly + refined fact fusion + information-conservation review + strict monotonic reconciliation;
//   5) Native integration with DSH 0.3.0-rc.1 tools.guard, sendMessage hot resume, and lifecycle reconciliation.

/** Schema version; 11.5.0 keeps 11 for compatibility with the existing dashboard and legacy plans */
export const SCHEMA_VERSION = 11 as const;

/** Engine version: written into the plan to identify the engine version used for planning and execution */
export const ENGINE_VERSION = '11.5.0' as const;

/** Node kind: top-level work package / parallel lane / deterministic merge */
export type NodeKind = 'package' | 'lane' | 'merge';

/** Workload: affects budget estimates; does not lower the reasoning effort level chosen by the model */
export type Workload = 'small' | 'medium' | 'large';

/** Task kind: the baseline estimate is selected from this */
export type TaskKind = 'code' | 'data' | 'doc' | 'analysis' | 'mixed';

/** Five-level reasoning effort scale */
export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** Effort level source */
export type EffortSource = 'model' | 'floor' | 'escalated' | 'fallback';

/** Plan state */
export type PlanState =
  | 'draft'
  | 'awaiting-confirm'
  | 'awaiting-approval'
  | 'ready'
  | 'running'
  | 'paused'
  | 'blocked'
  | 'done'
  | 'cancelled';

/** Human approval gate for a new plan (M1). */
export interface PlanApproval {
  required: boolean;
  state: 'pending' | 'approved' | 'rejected';
  decidedAt: number | null;
  decidedBy: 'command' | 'ui' | 'chat' | null;
  feedback: string | null;
}

/** Node state */
export type NodeState =
  | 'pending'
  | 'ready'
  | 'waiting'
  | 'expanding'
  | 'running'
  | 'judging'
  | 'merging'
  | 'done'
  | 'blocked'
  | 'skipped';

export type CheckResult = 'pass' | 'fail' | 'unverified';
export type ReportStatus = 'done' | 'blocked' | 'partial';

/** Failure category: fully separates line congestion from content-quality gaps */
export type FailureKind = 'rate_limit' | 'transient' | 'quality_gap' | 'fatal';

/** Minimal capability allowlist tags (driven by DSH 0.3.0-rc.1 tools.restrict({ allow })) */
export type CapabilityTag = 'read' | 'write' | 'shell' | 'web';

/** DSH 0.3.0-rc.1 native context pressure snapshot (from ctx.tokenMeter.contextPressure) */
export interface ContextPressureSnapshot {
  pressureTokens: number;
  contextWindow: number;
  /** pressureTokens / contextWindow, in the range [0, 1+] */
  ratio: number;
}

/** Decision types for the four-quadrant adaptive diagnostic repair router */
export type RepairRoute =
  | 'congestion_backoff'
  | 'capability_grant'
  | 'inline_hot'
  | 'clean_slate_distilled'
  | 'escalate_budget'
  | 'stop';

/* ───────────────────────── Requirements and acceptance ───────────────────────── */

export interface Requirement {
  id: string;
  text: string;
  source: 'user' | 'answer' | 'assumption';
}

export type AcceptanceCheck =
  | { kind: 'file'; path: string; minBytes?: number }
  | { kind: 'contains'; path: string; text: string }
  | { kind: 'absent'; path: string; text: string }
  | { kind: 'chars'; path: string; min: number; max: number }
  | { kind: 'words'; path: string; min: number; max: number }
  | { kind: 'lines'; path: string; min: number; max: number }
  | { kind: 'json_keys'; path: string; keys: string[] };

export interface Acceptance {
  id: string;
  text: string;
  check?: AcceptanceCheck;
}

export interface Artifact {
  path: string;
  bytes: number | null;
  sha256: string | null;
}

export interface CommandProof {
  cmd: string;
  exit: number | null;
  source: 'self' | 'executed';
  outputTail: string | null;
}

export interface Check {
  id: string;
  criterion: string;
  result: CheckResult;
  evidence: string;
}

export interface NodeReport {
  status: ReportStatus;
  summary: string;
  checks: Check[];
  artifacts: Artifact[];
  commands: CommandProof[];
  openQuestions: string[];
  question: string | null;
  options: string[];
  facts?: Record<string, string>;
}

export interface VerifyOutcome {
  passed: boolean;
  checks: Check[];
  gaps: string[];
  evidenceOk: boolean;
}

export interface Failure {
  code: string;
  message: string;
  publicMessage: string;
  retryable: boolean;
  kind?: FailureKind;
}

/* ───────────────────────── Proactive report-in and submit protocol ───────────────────────── */

export type ReportAction = 'done' | 'progress' | 'blocked' | 'escalate';

export interface ReportSubmission {
  childSessionId?: string;
  parentSessionId: string;
  action: ReportAction;
  note?: string;
  reportPayload?: Record<string, unknown>;
}

export interface ReportHandshakeResult {
  ok: boolean;
  accepted?: boolean;
  concludeTurn?: boolean;
  nodeId?: string;
  inlineRepair?: number;
  remainingInlineRepairs?: number;
  gaps?: string[];
  grantedCapabilities?: CapabilityTag[];
  message?: string;
  note: string;
}

/* ───────────────────────── Planning draft (shared by planner and plan) ───────────────────────── */

export interface TaskDraft {
  title: string;
  goal: string;
  inputs: string[];
  deliverable: string;
  acceptance: Acceptance[];
  quality: string[];
  readOnly: boolean;
  workload: Workload;
  taskKind: TaskKind;
  difficulty: number;
  effort: EffortLevel;
  effortReason: string;
  covers: string[];
  steps: string[];
  dependsOnLanes: number[];
  /** Optional capability tags (when omitted, the minimal allowlist is inferred from taskKind / readOnly / goal) */
  capabilities?: CapabilityTag[];
}

export type LaneDraft = TaskDraft;

export interface PackageDraft extends TaskDraft {
  dependsOn: number[];
  mergeCovers: string[];
  lanes: LaneDraft[];
}

/* ───────────────────────── Budget and actual usage ledger ───────────────────────── */

export interface UsageDelta {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  estimatedTokens: number;
}

export interface NodeBudget {
  maxTokens: number;
  reserveTokens: number;
  reserved: number;
  used: number;
  estimated: number;
  requests: number;
  cacheRead: number;
  cacheWrite: number;
  /** Measured uncached input and output (for precise reconciliation; does not change dashboard-compatible fields) */
  realInputTokens?: number;
  realOutputTokens?: number;
}

export interface PlanBudget {
  maxNodes: number;
  maxRequests: number;
  maxTokens: number;
  reserveTokens: number;
}

export interface PlanUsage {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  estimatedTokens: number;
}

/* ───────────────────────── Graph nodes and execution contract ───────────────────────── */

export interface CoverageRow {
  acceptanceId: string;
  text: string;
  coveredBy: string[];
  ok: boolean;
}

export interface AssembleSpec {
  mode: 'auto' | 'concat' | 'json' | 'csv' | 'none';
  separator?: string;
}

/** 11.4.0 information-conservation fingerprint card: extracts structure, dates, and key metrics from on-disk artifacts at 0 tokens, preventing downstream or final outputs from dropping upstream results */
export interface ArtifactManifest {
  nodeId: string;
  nodeTitle: string;
  path: string;
  bytes: number;
  kind: 'json' | 'html' | 'markdown' | 'csv' | 'code' | 'text';
  headings: string[];
  dates: string[];
  keyMetrics: string[];
  topKeys?: string[];
  itemCount?: number;
  summary: string;
  facts?: Record<string, string>;
}

export interface WorkNode {
  id: string;
  kind: NodeKind;
  parentId: string | null;
  title: string;
  goal: string;
  inputs: string[];
  deliverable: string;
  acceptance: Acceptance[];
  quality: string[];
  dependsOn: string[];
  readOnly: boolean;
  workload: Workload;
  taskKind: TaskKind;
  steps: string[];
  effort: EffortLevel;
  effortReason: string;
  effortSource: EffortSource;
  covers?: string[];
  budget: NodeBudget;
  state: NodeState;
  attempts: number;
  repairs: number;
  startedAt: number | null;
  finishedAt: number | null;
  report: NodeReport | null;
  verify: VerifyOutcome | null;
  failure: Failure | null;
  nonce: string;
  laneIds?: string[];
  mergeId?: string;
  coverage?: CoverageRow[];
  workspaceWrites?: string[];
  assemble?: AssembleSpec;
  constants?: Record<string, string>;
  /** Minimal capability allowlist tags (can be safely requested mid-task via escalate) */
  capabilities?: CapabilityTag[];
  /** 11.4.0 information-conservation fingerprint of artifacts extracted at 0 tokens when the node completes */
  manifest?: ArtifactManifest;
}

export interface Triage {
  kind: 'simple' | 'complex';
  confidence: number;
  reason: string;
  source: 'rule' | 'model' | 'fallback';
}

export interface DecisionLogEntry {
  at: number;
  nodeId: string | null;
  action: 'plan' | 'dispatch' | 'verify' | 'repair' | 'merge' | 'stop';
  reason: string;
  data?: Record<string, number | string | boolean | null>;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  /** One plain-language sentence explaining why the answer to this question materially changes the final outcome (shown in the DSH native Q&A card's detail field) */
  whyMatters?: string;
  options: string[];
  default: string;
}

export interface PlanAnswer {
  id: string;
  question: string;
  answer: string;
}

export interface DeliverableSummary {
  nodeId: string;
  title: string;
  deliverable: string;
  verified: boolean;
  summary: string;
  artifacts: Artifact[];
  facts?: Record<string, string>;
}

export interface Plan10 {
  schemaVersion: typeof SCHEMA_VERSION;
  engineVersion: string;
  planId: string;
  sessionId: string;
  sourceMessageId: string | null;
  fingerprint: string;
  cwd: string;
  task: string;
  intent: string;
  taskSummary: string;
  createdAt: number;
  updatedAt: number;
  state: PlanState;
  nodes: WorkNode[];
  budget: PlanBudget;
  usage: PlanUsage;
  triage: Triage;
  notes: string[];
  pendingQuestions: string[];
  requirements: Requirement[];
  clarification?: ClarificationQuestion[];
  /** Deep-understanding summary produced in phase one (reused by the phase-two blueprint breakdown and the deep-understanding confirmation card) */
  deepUnderstanding?: string;
  /** Phase-one zero-token lightweight workspace reconnaissance summary */
  workspaceRecon?: string;
  /** Completed clarification rounds (at most 1 additional minimal confirmation round is allowed when the user introduces a new fork) */
  clarificationRound?: number;
  /** Lazy blueprint flag: the final construction blueprint is not generated while waiting for the user's answer; it is generated once the answer arrives (saving the tokens of a discarded first blueprint) */
  blueprintPending?: boolean;
  assumptions?: string[];
  answers?: PlanAnswer[];
  pendingDecisionNodeId?: string;
  degradation: string | null;
  decisions: DecisionLogEntry[];
  qualityMode: 'quality' | 'balanced' | 'economy';
  economyMode: boolean;
  /** 11.3.0: paths that the main conversation has formally delivered or written to disk, recorded via DSH tools/result (used for automatic reconciliation and closing) */
  presentedDeliverables?: string[];
  /** 11.5.0: records only paths the main conversation actually modified and wrote to disk through write/edit file tools (not merely displayed via present), used as the basis for strict reconciliation after a failure */
  hostWrittenDeliverables?: string[];
  /** 11.3.0: true when the main conversation directly completes the delivery and automatic reconciliation finishes at the end of the turn */
  reconciledByHost?: boolean;
  /** 11.3.0: timestamp when a stalled plan was taken away by manual or batch archiving */
  archivedAt?: number | null;
  /** 11.4.0: the user explicitly requests "completely from scratch, without referencing old files"; enables the isolated sandbox and the monotonic anti-peeking gate */
  freshStart?: boolean;
  /** 11.4.0: dedicated isolation directory for this round's intermediate artifacts (e.g. .workplan-runs/<planId>) */
  runDir?: string;
  /** 11.4.0: allowlist of workspace-relative paths the user explicitly named as readable in the original task text */
  userReferencedPaths?: string[];
  /** M1: human approval gate for a new plan (legacy plans load pre-approved). */
  approval?: PlanApproval;
  /** M1: effort='max' node currently waiting for a per-node human approval. */
  pendingGateNodeId?: string;
  /** M1: effort='max' nodes already approved for this plan. */
  approvedGateNodes?: string[];
  /** M1: optimistic-concurrency revision reserved for the edit API. */
  revision?: number;
}

/* ───────────────────────── Runtime abstraction interfaces ───────────────────────── */

export interface ExecutorResult {
  report: NodeReport;
  usage: Partial<UsageDelta>;
  childId?: string;
  error?: string;
  failureKind?: FailureKind;
  stopReason?: string;
  writes?: string[];
  /** DSH 0.3.0-rc.1 tokenMeter measured context congestion */
  pressure?: ContextPressureSnapshot;
  /** Additional capability tags requested by the subtask via escalate */
  capabilityRequest?: CapabilityTag[];
  /** Whether the subagent is still online and can be hot-resumed (DSH 0.3.0-rc.1 continuable) */
  canContinue?: boolean;
}

export interface NodeExecutor {
  run(node: WorkNode, brief: string, signal?: AbortSignal): Promise<ExecutorResult>;
  /** DSH 0.3.0-rc.1 native hot resume: keeps the subagent context and KV cache, escalating in place to patch */
  continueChild?(
    childId: string,
    node: WorkNode,
    repairPrompt: string,
    nextEffort?: EffortLevel,
    signal?: AbortSignal,
  ): Promise<ExecutorResult>;
  /** Explicitly release the retained continuable subagent handle */
  disposeChild?(childId: string): Promise<void>;
}

export interface NodeVerifier {
  verify(node: WorkNode, report: NodeReport): VerifyOutcome;
}

export interface JudgeResult {
  passed: boolean;
  gaps: string[];
  reason: string;
  usage?: Partial<UsageDelta>;
}

export interface NodeJudge {
  judge(node: WorkNode, report: NodeReport, verifyPassed: boolean, isFinal?: boolean): Promise<JudgeResult>;
}

export interface MergeOutcome {
  ok: boolean;
  report: NodeReport;
  coverage: CoverageRow[];
  conflicts: string[];
  gaps: string[];
}

export interface MergeRunner {
  (
    mergeNode: WorkNode,
    pkg: WorkNode,
    lanes: readonly WorkNode[],
    reports: readonly NodeReport[],
  ): MergeOutcome | Promise<MergeOutcome>;
}

export interface RunSummary10 {
  state: Plan10['state'];
  done: number;
  total: number;
  blocked: string[];
  waiting: string[];
  summary: string;
  usage: PlanUsage;
  deliverables?: DeliverableSummary[];
}

/* ───────────────────────── Defaults and limits ───────────────────────── */

/** Under real usage accounting (including all subagent steps), the default total billing budget is a full 600k, with 30k reserved */
export const DEFAULT_BUDGET: Readonly<PlanBudget> = {
  maxNodes: 48,
  maxRequests: 120,
  maxTokens: 600_000,
  reserveTokens: 30_000,
};

export const MAX_PACKAGES = 16;
export const MAX_NODES_PER_PACKAGE = 9;
export const MIN_LANES = 2;
export const MAX_LANES = 8;

export const EFFORT_LEVELS: readonly EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max'];
export const TASK_KINDS: readonly TaskKind[] = ['code', 'data', 'doc', 'analysis', 'mixed'];
export const WORKLOADS: readonly Workload[] = ['small', 'medium', 'large'];

/* ───────────────────────── Lenient parsing utilities ───────────────────────── */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function numOf(
  value: unknown,
  fallback: number,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function boolOf(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value !== 0 : fallback;
  if (typeof value === 'string') {
    const clean = value.trim().toLowerCase();
    if (clean === 'true' || clean === '1' || clean === 'yes' || clean === 'on') return true;
    if (clean === 'false' || clean === '0' || clean === 'no' || clean === 'off' || clean === '') return false;
  }
  return fallback;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

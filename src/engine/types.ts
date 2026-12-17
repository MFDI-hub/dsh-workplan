// 11.5.0 core contract: strict closure (in-place hot wake-up on 429 / no skipping through crashes) -> deduplicated final lane assembly -> distilled semantic merge -> strict verification and reconciliation.
//
// 11.5.0 architectural principles:
//   1) All core types live in this file, guaranteeing strictly one-way acyclic dependencies between layers;
//   2) schemaVersion stays at 11, ensuring full compatibility with legacy plans and the existing web dashboard;
//   3) Failure classes explicitly separate "rate limiting / network congestion (no effort escalation, no repair penalty, in-place hot wake-up)" from "quality gaps" and "fatal unrecoverable failures";
//   4) Automatic dataflow topology + isolated sandbox + final lane assembly + distilled fact fusion + information-conservation review + strict monotonic reconciliation;
//   5) Native integration with DSH 0.3.0-rc.1 tools.guard, sendMessage hot continuation, and lifecycle reconciliation.

/** Schema version; 11.5.0 keeps 11 for compatibility with the existing dashboard and legacy archives */
export const SCHEMA_VERSION = 12 as const;

/** Engine version: written into the plan to identify the engine version used for this planning and execution */
export const ENGINE_VERSION = '11.5.0' as const;

/** Node kind: top-level work package / parallel lane / deterministic merge */
export type NodeKind = 'package' | 'lane' | 'merge';

/** Workload: affects budget estimation and never lowers the reasoning level chosen by the model */
export type Workload = 'small' | 'medium' | 'large';

/** Task kind: the estimation baseline is selected by it */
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
  | 'gate-pending'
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

/** Lifecycle phase kinds (FR5). */
export type PhaseKind =
  | 'requirements'
  | 'planning'
  | 'design'
  | 'implementation'
  | 'testing'
  | 'deployment'
  | 'maintenance'
  | 'review'
  | 'custom';

export type GatePolicy = 'auto' | 'notify' | 'approve';
export type ChangeActor = 'ui' | 'command' | 'model' | 'system' | 'auto' | 'chat';

export interface ChecklistItem {
  id: string;
  text: string;
  required: boolean;
  checked: boolean;
}

export interface Phase {
  id: string;
  kind: PhaseKind;
  name: string;
  exitGate: GatePolicy;
  checklist: ChecklistItem[];
}

export interface Gate {
  id: string;
  phaseId: string;
  state: 'pending' | 'approved' | 'rejected';
  decidedAt: number | null;
  decidedBy: ChangeActor | null;
  feedback: string | null;
}

export interface Risk {
  id: string;
  text: string;
  severity: 'low' | 'medium' | 'high';
}

export interface ChangeRecord {
  at: number;
  actor: ChangeActor;
  revision: number;
  summary: string;
  changes: Array<{
    target: string;
    id?: string;
    op: string;
    before?: unknown;
    after?: unknown;
  }>;
}

export interface EditOp {
  op: 'update' | 'add' | 'remove' | 'reorder';
  target: 'plan' | 'requirement' | 'package' | 'lane' | 'task' | 'acceptance' | 'phase' | 'gate' | 'budget' | 'risk' | 'checklist';
  id?: string;
  nodeId?: string;
  value?: unknown;
}

export interface PlanFeedback {
  at: number;
  text: string;
  source?: ChangeActor;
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

/** Failure kind: cleanly separates transport congestion from content quality gaps */
export type FailureKind = 'rate_limit' | 'transient' | 'quality_gap' | 'fatal';

/** Minimal capability allowlist tags (driven by DSH 0.3.0-rc.1 tools.restrict({ allow })) */
export type CapabilityTag = 'read' | 'write' | 'shell' | 'web';

/** DSH 0.3.0-rc.1 native context pressure snapshot (from ctx.tokenMeter.contextPressure) */
export interface ContextPressureSnapshot {
  pressureTokens: number;
  contextWindow: number;
  /** pressureTokens / contextWindow, range [0, 1+] */
  ratio: number;
}

/** Four-quadrant adaptive diagnostic repair routing decision types */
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

/* ───────────────────────── Proactive submission protocol ───────────────────────── */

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

/* ───────────────────────── Planning drafts (shared by planner and plan) ───────────────────────── */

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
  /** Optional capability tags (when missing, the minimal allowlist is derived automatically from taskKind / readOnly / goal) */
  capabilities?: CapabilityTag[];
  /** Lifecycle phase this task belongs to (assigned by template or default lifecycle). */
  phaseId?: string;
  /** Optional user priority for ordering; not required for execution. */
  priority?: 'low' | 'medium' | 'high';
}

export type LaneDraft = TaskDraft;

export interface PackageDraft extends TaskDraft {
  dependsOn: number[];
  mergeCovers: string[];
  lanes: LaneDraft[];
}

/* ───────────────────────── Budget and real usage ledger ───────────────────────── */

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
  /** Measured uncached input and output (for close reconciliation without changing dashboard-compatible fields) */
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

/** 11.4.0 information-conservation fingerprint card: extracts structure, dates, and key metrics from on-disk artifacts at 0 tokens, preventing downstream/final drafts from dropping upstream results */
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
  /** Minimal capability allowlist tags (can be safely requested mid-flight via escalate) */
  capabilities?: CapabilityTag[];
  /** 11.4.0 artifact information-conservation fingerprint extracted at 0 tokens when the node completes */
  manifest?: ArtifactManifest;
  /** M2: lifecycle phase assigned to this node. */
  phaseId?: string;
  /** M2: optional priority metadata. */
  priority?: 'low' | 'medium' | 'high';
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
  /** A plain-language one-liner: why this question's answer materially changes the final deliverable (shown in the DSH native Q&A card detail field) */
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
  /** Deep-understanding summary produced in stage one (reused by stage-two blueprint decomposition and the deep-understanding confirmation card) */
  deepUnderstanding?: string;
  /** Stage-one zero-token lightweight working-directory recon summary */
  workspaceRecon?: string;
  /** Number of completed clarification rounds (at most 1 minimal confirmation round may be added when the user introduces a new branch) */
  clarificationRound?: number;
  /** Lazy blueprint flag: the final construction blueprint is not generated while waiting for user answers; it is generated once after the answers arrive (saving the tokens of a first blueprint that would be discarded) */
  blueprintPending?: boolean;
  assumptions?: string[];
  answers?: PlanAnswer[];
  pendingDecisionNodeId?: string;
  degradation: string | null;
  decisions: DecisionLogEntry[];
  qualityMode: 'quality' | 'balanced' | 'economy';
  economyMode: boolean;
  /** 11.3.0: paths recorded to the main conversation via DSH tools/result as formally delivered or written to disk (used for automatic reconciliation and closing) */
  presentedDeliverables?: string[];
  /** 11.5.0: records only paths that the main conversation actually modified and wrote to disk via write/edit file tools (not merely present display), used as the basis for strict post-failure reconciliation */
  hostWrittenDeliverables?: string[];
  /** 11.3.0: true when the main conversation filled in the deliverable directly and automatic reconciliation completed at turn end */
  reconciledByHost?: boolean;
  /** 11.3.0: timestamp when a stalled plan was archived manually or in bulk */
  archivedAt?: number | null;
  /** 11.4.0: the user explicitly asked to "start completely from scratch and not consult old files"; enables the isolated sandbox and the monotonic anti-peeking gate */
  freshStart?: boolean;
  /** 11.4.0: dedicated isolated directory for this round's intermediates (e.g. .workplan-runs/<planId>) */
  runDir?: string;
  /** 11.4.0: allowlist of workspace-relative paths the user explicitly named in the original task as readable */
  userReferencedPaths?: string[];
  /** M1: human approval gate for a new plan (legacy plans load pre-approved). */
  approval?: PlanApproval;
  /** M1: effort='max' node currently waiting for a per-node human approval. */
  pendingGateNodeId?: string;
  /** M1: effort='max' nodes already approved for this plan. */
  approvedGateNodes?: string[];
  /** M1: optimistic-concurrency revision reserved for the edit API. */
  revision?: number;
  /** M2: editable plan display name. */
  name?: string;
  /** M2: lifecycle template used to create this plan. */
  templateId?: string;
  /** M2: ordered lifecycle phases. */
  phases?: Phase[];
  /** M2: exit gates keyed by phaseId. */
  gates?: Gate[];
  /** M2: editable risks. */
  risks?: Risk[];
  /** M3: human edit change log. */
  changeLog?: ChangeRecord[];
  /** M2: gate id waiting for human approval (phase gate), while state is gate-pending. */
  pendingPhaseGateId?: string;
  /** M3: parent plan for iterations. */
  parentPlanId?: string;
  /** M3: accumulated iteration feedback. */
  feedback?: PlanFeedback[];
}

/* ───────────────────────── Runtime abstract interfaces ───────────────────────── */

export interface ExecutorResult {
  report: NodeReport;
  usage: Partial<UsageDelta>;
  childId?: string;
  error?: string;
  failureKind?: FailureKind;
  stopReason?: string;
  writes?: string[];
  /** Context congestion measured by the DSH 0.3.0-rc.1 tokenMeter */
  pressure?: ContextPressureSnapshot;
  /** Extra capability tags requested by the subtask via escalate */
  capabilityRequest?: CapabilityTag[];
  /** Whether the subagent is still online and can continue hot (DSH 0.3.0-rc.1 continuable) */
  canContinue?: boolean;
}

export interface NodeExecutor {
  run(node: WorkNode, brief: string, signal?: AbortSignal): Promise<ExecutorResult>;
  /** DSH 0.3.0-rc.1 native hot continuation: retains the subagent context and KV Cache and patches in place with a raised effort level */
  continueChild?(
    childId: string,
    node: WorkNode,
    repairPrompt: string,
    nextEffort?: EffortLevel,
    signal?: AbortSignal,
  ): Promise<ExecutorResult>;
  /** Explicitly release a retained continuable subagent handle */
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

/** Under real usage accounting (including all subagent steps), the default total billable budget is a full 600k with 30k reserved */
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

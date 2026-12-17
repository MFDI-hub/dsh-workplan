// 11.4.0 Host contract: built for DSH 0.3.0-rc.1 native capabilities (minimal structural declarations, safe degradation).
//
// Design discipline:
//   1) Declare only the fields actually used; do not copy host internals; ignore any extra fields the host provides;
//   2) Mark optional capabilities explicitly with `?`; capabilities/adapters degrade gracefully when they are missing;
//   3) Native integration with DSH 0.3.0-rc.1: exec.concludeTurn(), tools.restrict({ allow }), tools.guard(),
//      subagents.sendMessage/selectModel/maxDepth, tokenMeter.contextPressure,
//      subagent/start|end, agent/turn-stopping, agent/disposed, tools/result;
//   4) Do not use as never to force type escape hatches.

/* ───────────────────────── I. JSON Schema and tool definitions ───────────────────────── */

export type JsonSchema = {
  type?: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  required?: readonly string[];
  enum?: readonly unknown[];
  description?: string;
  additionalProperties?: boolean | JsonSchema;
  [key: string]: unknown;
};

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: string; [key: string]: unknown };

export interface ToolRunContext {
  signal?: AbortSignal;
  agent?: Agent;
  callId?: string;
  /** DSH 0.3.0-rc.1 native: marks that this tool ends the current agent turn immediately after success (zero-tail-turn closure) */
  concludeTurn?: () => void;
  /** DSH 0.3.0-rc.1 native: attach deferred context after the tool result */
  deferContext?: (context: UserMessage) => void;
  [key: string]: unknown;
}

export interface ToolOutputDefinition {
  schema: JsonSchema;
  render: (args: Record<string, unknown>, value: unknown) => ContentBlock[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  output: ToolOutputDefinition;
  execute: (args: unknown, exec: ToolRunContext) => Promise<unknown>;
  /** DSH 0.3.0-rc.1 native: 'independent' means it is not bound to the host, so remote SSH execution hosts can call it too */
  host?: 'bound' | 'explicit' | 'independent';
  /** DSH 0.3.0-rc.1 native: purely synchronous declaration of whether this tool call can run concurrently with sibling calls in the same batch */
  isConcurrencySafe?: (args: unknown) => boolean;
  deferLoading?: true;
  timeoutMs?: number;
  [key: string]: unknown;
}

/* ───────────────────────── II. Sessions, agents, models ───────────────────────── */

export interface SessionHeader {
  parentSession?: string;
  origin?: 'subagent' | 'side' | string;
  cwd?: string;
  [key: string]: unknown;
}

export interface LiveSessionEventLike {
  type: string;
  seq: number;
  data?: unknown;
}

export interface Session {
  id: string;
  header?: SessionHeader;
  snapshotEvents?: () => readonly LiveSessionEventLike[];
  [key: string]: unknown;
}

export interface ModelSelection {
  provider: string;
  model: string;
  reasoningEffort?: string;
}

export interface ToolExecutionLike {
  readonly name: string;
  readonly arguments?: unknown;
  readonly args?: unknown;
  readonly agent?: Agent;
}

export interface ToolsService {
  register(tool: ToolDefinition): () => void;
  restrict?(policy: { allow?: readonly string[]; deny?: readonly string[] }): () => void;
  /** DSH 0.3.0-rc.1 native: query the list of tools visible in the current scope */
  getAll?(scope?: unknown): ReadonlyArray<{ name: string }>;
  /** DSH 0.3.0-rc.1 native: monotonic execution guard; once a rejection reason is returned, later listeners cannot overturn it */
  guard?(guard: (exec: ToolExecutionLike) => string | { readonly reason: string } | undefined): () => void;
}

export interface AgentScopedContext {
  tools?: ToolsService;
  systemPrompt?: SystemPromptService;
  [key: string]: unknown;
}

export interface Agent {
  id: string;
  session?: Session;
  ctx?: AgentScopedContext;
  model?: { current(): Readonly<ModelSelection> | undefined };
  [key: string]: unknown;
}

export interface AgentsService {
  get(id: string): Agent | undefined;
}

/* ───────────────────────── III. Messages ───────────────────────── */

export interface MessageSource {
  kind: string;
  [key: string]: unknown;
}

export interface UserMessage {
  id?: string;
  role: 'user';
  content: readonly ContentBlock[];
  source?: MessageSource;
  [key: string]: unknown;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: ContentBlock[];
}

/* ───────────────────────── IV. Streaming model calls ───────────────────────── */

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  [key: string]: unknown;
}

export interface LlmFailureInfo {
  message?: string;
  code?: string;
  status?: number;
}

export type LlmFinishReason =
  | { kind: 'stop' }
  | { kind: 'tool-calls' }
  | { kind: 'max-tokens' }
  | { kind: 'aborted'; failure?: LlmFailureInfo }
  | { kind: 'error'; failure?: LlmFailureInfo };

export type LlmChunk =
  | { type: 'block-start'; index: number; blockType: string }
  | { type: 'text-delta'; index: number; text: string }
  | { type: 'reasoning-delta'; index: number; text: string }
  | { type: 'block-end'; index: number; block: ContentBlock }
  | { type: 'usage'; usage: TokenUsage }
  | { type: 'finish'; reason: LlmFinishReason }
  | { type: string; [key: string]: unknown };

export interface LlmStreamOptions {
  provider: string;
  model: string;
  messages: LlmMessage[];
  system?: string;
  maxTokens?: number;
  reasoningEffort?: string;
  temperature?: number;
  signal?: AbortSignal;
  purpose?: string;
  sessionId?: string;
  [key: string]: unknown;
}

export interface LlmService {
  stream(options: LlmStreamOptions): AsyncIterable<LlmChunk>;
  resolveModelInfo?(
    provider: string,
    model: string,
    signal?: AbortSignal,
  ): Promise<{ reasoning?: { efforts?: ReadonlyArray<{ id?: unknown }> } } | undefined>;
}

/* ───────────────────────── V. Subagents (compatible with flat and nested contracts) ───────────────────────── */

export type SubagentStopReason = 'completed' | 'aborted' | 'error' | 'max-tokens' | 'refusal';

export interface SubagentResult {
  output: readonly ContentBlock[];
  structured?: unknown;
  diagnostic?: string;
  stopReason: SubagentStopReason;
}

export interface SubagentCapacity {
  running: number;
  limit: number;
}

export interface SubagentActivation {
  childId: string;
  name?: string;
  messageId?: string;
  result: Promise<SubagentResult>;
  dispose(): Promise<void>;
}

/** DSH 0.2.3-alpha.4 flat startActivation input */
export interface SubagentStartRequest {
  provider?: string;
  label: string;
  name?: string;
  childId?: string;
  delivery: 'parent' | 'caller';
  prompt: ContentBlock[];
  parent: Agent;
  cwd?: string;
  agentOptions?: Record<string, unknown>;
  reasoningEffort?: string;
  outputSchema?: JsonSchema;
  maxDepth?: number;
  signal: AbortSignal;
}

/** Newer DSH nested startActivation input */
export interface SubagentStartSpecNested {
  provider: string;
  label: string;
  childId?: string;
  delivery: 'parent' | 'caller';
  signal: AbortSignal;
  request: {
    prompt: ContentBlock[];
    parent: Agent;
    cwd?: string;
    agentOptions?: Record<string, unknown>;
    outputSchema?: JsonSchema;
    maxDepth?: number;
  };
}

export type SubagentStartSpec = SubagentStartRequest | SubagentStartSpecNested;

export interface SubagentInterruptAuthority {
  kind: 'user' | 'ancestor';
  agent?: Agent;
}

export interface SubagentsService {
  startActivation(request: SubagentStartSpec): Promise<SubagentActivation>;
  interrupt?(targetSessionId: string, authority: SubagentInterruptAuthority): void;
  capacityOf?(caller: Agent): SubagentCapacity;
  /** DSH 0.3.0-rc.1 native: send a hot-context continuation message to a continuable subagent in the same tree */
  sendMessage?(
    sender: Agent,
    targetId: string,
    content: ContentBlock[],
    options: { signal: AbortSignal },
  ): Promise<string>;
  /** DSH 0.3.0-rc.1 native: switch the model in place or raise the reasoning effort for a continuable subagent */
  selectModel?(
    childId: string,
    selection: Readonly<ModelSelection>,
    authority: SubagentInterruptAuthority,
    signal: AbortSignal,
  ): Promise<ModelSelection>;
  /** DSH 0.3.0-rc.1 native: query the capability declaration of the specified provider */
  getProvider?(name: string): { capabilities?: { depthLimit?: boolean; outputSchema?: boolean; agentOptions?: boolean }; continuable?: boolean } | undefined;
  [key: string]: unknown;
}

export interface SubagentRunInfo {
  readonly runId: string;
  readonly provider: string;
  readonly parentSessionId: string;
  readonly id: string;
  readonly local: boolean;
}

export interface SubagentRunEndInfo extends SubagentRunInfo {
  readonly stopReason: SubagentStopReason;
  readonly lastAssistantMessage?: readonly ContentBlock[];
}

export interface TokenMeterService {
  contextPressure?(session: Session): { pressureTokens?: number; contextWindow?: number };
  measure?(session: Session): {
    totalTokens?: number;
    surfaceTokens?: number;
    baseline?: { kind?: string; tokens?: number; usage?: TokenUsage };
  };
}

/* ───────────────────────── VI. System prompt ───────────────────────── */

export interface AssembleContext {
  session?: Session;
  agent?: Agent;
  signal?: AbortSignal;
  [key: string]: unknown;
}

export interface SystemPromptService {
  section(input: {
    name: string;
    order: number;
    text: string | ((context: AssembleContext) => string);
    interpolate?: boolean;
  }): () => void;
  context(input: {
    name: string;
    order: number;
    text: string | ((context: AssembleContext) => string);
    interpolate?: boolean;
  }): () => void;
  /** DSH 0.3.0-rc.1 native: suppress the non-essential runtime context snapshot in the current agent scope */
  suppressRuntimeContext?(): () => void;
}

/* ───────────────────────── VII. Web routes ───────────────────────── */

export interface HttpRequest {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  [key: string]: unknown;
}

export interface HttpResponse {
  statusCode: number;
  setHeader(name: string, value: string | number): void;
  end(body?: string | Uint8Array): void;
  [key: string]: unknown;
}

export interface WebRoute {
  kind: 'exact' | 'prefix';
  path: string;
  auth?: 'required' | 'anonymous' | 'deny';
  handler: (req: HttpRequest, res: HttpResponse) => void | Promise<void>;
}

export interface WebServerService {
  register(route: WebRoute): () => void;
}

/* ───────────────────────── VIII. Session log / workspace / working directory ───────────────────────── */

export interface LiveSessionLike {
  id: string;
  snapshotEvents(): readonly LiveSessionEventLike[];
}

export interface SessionsService {
  get(id: string): LiveSessionLike | undefined;
}

export interface WorkspaceChangesSummaryLike {
  files?: ReadonlyArray<{ path?: string; display?: string }>;
}

export interface WorkspaceChangesService {
  summary(sessionId: string, seq: number): WorkspaceChangesSummaryLike | undefined;
}

export interface WorkingDirectoryService {
  get(session: Session): string;
  environment?(session: Session): { id: string; cwd: string } | undefined;
}

/* ───────────────────────── IX. Native questions ───────────────────────── */

export interface QuestionOption {
  label: string;
  description?: string;
}

export interface QuestionItem {
  id: string;
  question: string;
  header?: string;
  detail?: string;
  options?: QuestionOption[];
  multiSelect?: boolean;
}

export interface QuestionRequest {
  agent?: Agent;
  signal?: AbortSignal;
  questions: QuestionItem[];
}

export interface QuestionAnswer {
  answers: Array<{ id: string; selected?: string[]; custom?: string }>;
}

export interface UserQuestionsService {
  ask(request: QuestionRequest): Promise<QuestionAnswer>;
  askTimed?(
    request: QuestionRequest,
    callId: string,
    timeoutMs: number,
  ): Promise<QuestionAnswer | { pending: true; callId: string }>;
}

/* ───────────────────────── X. Lifecycle hooks ───────────────────────── */

export interface PreStepPayload {
  agent: Agent;
  messages: readonly UserMessage[];
  turn?: number;
  step?: number;
  signal?: AbortSignal;
  modelSelection?: Readonly<ModelSelection>;
}

export type PreStepDecision = { kind: 'reject' } | { kind: 'enter'; messages: readonly UserMessage[] };

export interface AgentCreatedPayload {
  agent: Agent;
  source?: string;
  signal?: AbortSignal;
}

export interface AgentDisposedPayload {
  agent: Agent;
}

export interface AgentTurnStoppingPayload {
  agent: Agent;
  turn: number;
  signal?: AbortSignal;
}

export interface ToolResultExecLike {
  name: string;
  args?: unknown;
  arguments?: unknown;
  agent?: Agent;
}

export interface ToolResultLike {
  ok?: boolean;
  isError?: boolean;
  output?: unknown;
  value?: unknown;
  [key: string]: unknown;
}

export interface GoalsService {
  get(agent: Agent): { phase?: string } | undefined;
}

export interface DshLogger {
  debug?(...args: unknown[]): void;
  info?(...args: unknown[]): void;
  warn?(...args: unknown[]): void;
  error?(...args: unknown[]): void;
}

type HostListener = (...args: never[]) => unknown;

export interface DshContext {
  get(key: 'workingDirectory'): WorkingDirectoryService | undefined;
  get(key: 'goals'): GoalsService | undefined;
  get(key: 'userQuestions'): UserQuestionsService | undefined;
  get(key: 'subagents'): SubagentsService | undefined;
  get(key: 'sessions'): SessionsService | undefined;
  get(key: 'workspaceChanges'): WorkspaceChangesService | undefined;
  get(key: 'agents'): AgentsService | undefined;
  get(key: 'tokenMeter'): TokenMeterService | undefined;
  get(key: string): unknown;
  effect(fn: () => void | (() => void)): () => void;
  inject(deps: readonly string[], callback: (scope: DshContext) => void): void;
  on(
    event: 'agent/pre-step',
    handler: (payload: PreStepPayload, next: () => Promise<PreStepDecision>) => Promise<PreStepDecision>,
  ): () => void;
  on(event: 'agent/created', handler: (payload: AgentCreatedPayload) => void | Promise<void>): () => void;
  on(event: 'agent/disposed', handler: (payload: AgentDisposedPayload) => void): () => void;
  on(
    event: 'agent/turn-stopping',
    handler: (payload: AgentTurnStoppingPayload) => void | Promise<void>,
  ): () => void;
  on(
    event: 'tools/result',
    handler: (exec: ToolResultExecLike, result: ToolResultLike) => void,
  ): () => void;
  on(event: 'subagent/start', handler: (info: SubagentRunInfo) => void): () => void;
  on(event: 'subagent/end', handler: (info: SubagentRunEndInfo) => void): () => void;
  on(event: string, handler: HostListener): () => void;
  systemPrompt: SystemPromptService;
  tools: ToolsService;
  llm: LlmService;
  subagents?: SubagentsService;
  tokenMeter?: TokenMeterService;
  webServer?: WebServerService;
  logger?: DshLogger;
}

/* ───────────────────────── XI. Plain-text extraction ───────────────────────── */

function isTextBlock(block: unknown): block is { type: 'text'; text: string } {
  if (!block || typeof block !== 'object') return false;
  const record = block as { type?: unknown; text?: unknown };
  return record.type === 'text' && typeof record.text === 'string';
}

export function extractTextContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const pieces: string[] = [];
  for (const block of content) {
    if (isTextBlock(block)) pieces.push(block.text);
  }
  return pieces.join('\n');
}

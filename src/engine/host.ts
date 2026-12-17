// 11.5.0 plugin entry: wiring, hooks, routes, and strict closure reconciliation + information-conservation anti-peeking.
import type {
  Agent,
  AgentCreatedPayload,
  AgentDisposedPayload,
  AgentTurnStoppingPayload,
  DshContext,
  HttpRequest,
  HttpResponse,
  PreStepDecision,
  PreStepPayload,
  SubagentRunEndInfo,
  SubagentRunInfo,
  ToolResultExecLike,
  ToolResultLike,
} from './host-types.js';
import { WorkplanService10 } from './service.js';
import type { WorkplanConfig10 } from './config.js';
import { createWorkplanTools10 } from './tools.js';

export const name = 'dsh-workplan';
export const inject = ['tools', 'systemPrompt', 'llm'] as const;
export const PLUGIN_VERSION = '11.5.0';
export const PROMPT_ORDER = 40;

/** Resident prompt section (≤216 chars; a stable prefix helps KV Cache) */
export const PROMPT_SECTION = [
  'dsh-workplan 11.5.0: opt-in only. Never call dsh_workplan_plan unless the user explicitly asks for a workplan (/workplan or equivalent).',
  'A new plan waits for human approval: while awaiting-approval, tell the user to approve in the dashboard or say approve; do not call dsh_workplan_run.',
  'After approval, call dsh_workplan_run once and deliver. User says approve/reject/step => dsh_workplan_control.',
].join('\n');

const ROOT_TOOLS: ReadonlySet<string> = new Set([
  'dsh_workplan_plan',
  'dsh_workplan_run',
  'dsh_workplan_status',
  'dsh_workplan_control',
  'dsh_workplan_learn',
]);

const CHILD_TOOLS: ReadonlySet<string> = new Set(['dsh_workplan_report', 'dsh_workplan_subtask']);

export function toolAdmittedFor(toolName: string, agent: unknown): boolean {
  if (!agent || typeof agent !== 'object') return CHILD_TOOLS.has(toolName);
  const session = (agent as { session?: { header?: { parentSession?: string; origin?: string } } })
    .session;
  const header = session?.header;
  if (!header) return CHILD_TOOLS.has(toolName);
  const root = !header.parentSession && header.origin !== 'subagent';
  return root ? ROOT_TOOLS.has(toolName) : CHILD_TOOLS.has(toolName);
}

function sendJson(res: HttpResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('content-length', String(Buffer.byteLength(body)));
  res.end(body);
}

function methodNotAllowed(res: HttpResponse, allow: string): void {
  res.statusCode = 405;
  res.setHeader('allow', allow);
  res.end();
}

function urlOf(req: HttpRequest): URL {
  try {
    return new URL(req.url ?? '/', 'http://localhost');
  } catch {
    return new URL('/', 'http://localhost');
  }
}

function methodOf(req: HttpRequest): string {
  return (req.method ?? 'GET').toUpperCase();
}

function plansHandler(service: WorkplanService10): (req: HttpRequest, res: HttpResponse) => void {
  return (req, res) => {
    if (methodOf(req) !== 'GET') return methodNotAllowed(res, 'GET');
    const planId = urlOf(req).searchParams.get('planId');
    if (planId) {
      const detail = service.detail(planId);
      if (!detail) return sendJson(res, 404, { ok: false, error: 'plan not found' });
      return sendJson(res, 200, { ok: true, plan: detail, version: PLUGIN_VERSION });
    }
    return sendJson(res, 200, {
      ok: true,
      version: PLUGIN_VERSION,
      updatedAt: Date.now(),
      plans: service.listWithLiveness(),
      suggestions: service.suggestions(),
    });
  };
}

function artifactHandler(service: WorkplanService10): (req: HttpRequest, res: HttpResponse) => void {
  return (req, res) => {
    if (methodOf(req) !== 'GET') return methodNotAllowed(res, 'GET');
    const url = urlOf(req);
    const planId = url.searchParams.get('planId') ?? '';
    const path = url.searchParams.get('path') ?? '';
    if (!planId || !path) {
      return sendJson(res, 400, { ok: false, error: 'planId and path are required' });
    }
    const result = service.readArtifact(planId, path);
    if (!result.ok) return sendJson(res, 404, { ok: false, error: result.error });
    return sendJson(res, 200, result);
  };
}

function controlHandler(
  service: WorkplanService10,
  ctx: DshContext,
): (req: HttpRequest, res: HttpResponse) => Promise<void> {
  return async (req, res) => {
    if (methodOf(req) !== 'POST') return methodNotAllowed(res, 'POST');
    const url = urlOf(req);
    const planId = url.searchParams.get('planId') ?? '';
    const action = url.searchParams.get('action') ?? '';
    if (action === 'cleanup_stale') {
      try {
        return sendJson(res, 200, service.cleanupStalePlans());
      } catch (error) {
        return sendJson(res, 400, {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    const ACTIONS = ['run', 'resume', 'hold', 'cancel', 'budget', 'replan', 'archive', 'approve', 'reject', 'step', 'create'];
    if (!ACTIONS.includes(action)) {
      return sendJson(res, 400, {
        ok: false,
        error: 'action is required (run/resume/hold/cancel/budget/replan/archive/approve/reject/step/create/cleanup_stale)',
      });
    }
    if (action === 'create') {
      const task = (url.searchParams.get('task') ?? '').trim();
      if (!task) return sendJson(res, 400, { ok: false, error: 'create requires task' });
      let createSessionId = url.searchParams.get('sessionId') ?? '';
      if (!createSessionId) {
        const online = service.listWithLiveness().find((row) => row.sessionOnline);
        createSessionId = online?.sessionId ?? '';
      }
      const createLive = createSessionId ? ctx.get('agents')?.get(createSessionId) : undefined;
      if (!createSessionId || !createLive) {
        return sendJson(res, 409, {
          ok: false,
          error: 'Creating a plan requires an online session (start it from the chat window, or pass an online sessionId)',
        });
      }
      try {
        const decision = await service.planTask({
          sessionId: createSessionId,
          agent: createLive,
          task,
          mode: 'force',
          qualityMode: service.config.qualityMode,
          economyMode: service.config.economyMode,
        });
        if (!decision.plan) return sendJson(res, 400, { ok: false, error: decision.note });
        return sendJson(res, 200, {
          ok: true,
          planId: decision.plan.planId,
          state: decision.plan.state,
          note: decision.note,
        });
      } catch (error) {
        return sendJson(res, 400, {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (!planId) {
      return sendJson(res, 400, { ok: false, error: 'planId is required' });
    }
    const plan = service.store.load(planId);
    if (!plan) return sendJson(res, 404, { ok: false, error: 'plan not found' });

    const rawValue = url.searchParams.get('value');
    const value =
      rawValue !== null && Number.isFinite(Number(rawValue)) ? Number(rawValue) : undefined;
    const autoResumeParam = url.searchParams.get('autoResume');
    const autoResume = autoResumeParam === '1' || autoResumeParam === 'true';
    const feedback = url.searchParams.get('feedback') ?? undefined;
    const sessionId = plan.sessionId || 'web';
    const live = ctx.get('agents')?.get(sessionId);
    if ((action === 'run' || action === 'resume' || action === 'replan' || action === 'step') && !live) {
      return sendJson(res, 409, {
        ok: false,
        error: 'The session this plan belongs to is offline; click "Archive" to clean it up, or return to the original chat window to continue.',
      });
    }
    try {
      const result = await service.control({
        sessionId,
        planId,
        agent: live ?? { id: 'web', session: { id: sessionId, header: {} } },
        action: action as 'run' | 'hold' | 'resume' | 'cancel' | 'budget' | 'replan' | 'archive' | 'approve' | 'reject' | 'step',
        decidedBy: 'ui',
        ...(value !== undefined ? { value } : {}),
        ...(autoResume ? { autoResume } : {}),
        ...(feedback !== undefined ? { feedback } : {}),
      });
      if (result.ok === false) {
        return sendJson(res, 400, { ok: false, ...result, error: result.note });
      }
      return sendJson(res, 200, result);
    } catch (error) {
      return sendJson(res, 400, {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}

function registerRoute(
  scope: DshContext,
  path: string,
  handler: (req: HttpRequest, res: HttpResponse) => void | Promise<void>,
): void {
  scope.effect(() =>
    scope.webServer?.register({
      kind: 'exact',
      path,
      auth: 'required',
      handler,
    }),
  );
}

function installPrompt(ctx: DshContext, service: WorkplanService10): void {
  ctx.effect(() =>
    ctx.systemPrompt.section({
      name: 'dsh-workplan',
      order: PROMPT_ORDER,
      text: PROMPT_SECTION,
      interpolate: false,
    }),
  );
  ctx.effect(() =>
    ctx.systemPrompt.context({
      name: 'dsh-workplan-state',
      order: PROMPT_ORDER + 1,
      text: (assembly) => service.notice(assembly.session?.id ?? ''),
      interpolate: false,
    }),
  );
}

function installCommands(ctx: DshContext, service: WorkplanService10): void {
  try {
    ctx.inject(['commands'], (scope) => {
      const commands = (scope as unknown as { commands?: { register?: (def: unknown) => unknown } }).commands;
      if (!commands || typeof commands.register !== 'function') return;
      const register = commands.register;
      scope.effect(() => {
        try {
          const disposer = register.call(commands, {
            name: 'workplan',
            description: 'Opt-in workplan: plan, approve, step, resume',
            input: {
              hint: '<task> | approve | reject [reason] | step | hold | resume | status | cancel',
            },
            handler: async (input: { agent?: unknown; rawInput?: string }) =>
              service.command(input.agent as Agent, input.rawInput ?? ''),
          });
          return typeof disposer === 'function' ? (disposer as () => void) : undefined;
        } catch {
          return undefined;
        }
      });
    });
  } catch {
    // Host without a commands service: tools and the rewritten prompt are the fallback.
  }
}

function installTools(ctx: DshContext, service: WorkplanService10): void {
  for (const tool of createWorkplanTools10(service)) {
    ctx.effect(() => ctx.tools.register(tool));
  }
}

function installRoutes(ctx: DshContext, service: WorkplanService10): void {
  ctx.inject(['webServer'], (scope) => {
    if (!scope.webServer) return;
    registerRoute(scope, '/dsh-workplan/v11/plans', plansHandler(service));
    registerRoute(scope, '/dsh-workplan/v11/control', controlHandler(service, ctx));
    registerRoute(scope, '/dsh-workplan/v11/artifact', artifactHandler(service));
  });
}

function installHooks(ctx: DshContext, service: WorkplanService10): void {
  ctx.effect(() =>
    ctx.on(
      'agent/created',
      (payload: AgentCreatedPayload): void => {
        service.onAgentCreated(payload);
      },
    ),
  );
  ctx.effect(() =>
    ctx.on(
      'agent/pre-step',
      (payload: PreStepPayload, next: () => Promise<PreStepDecision>): Promise<PreStepDecision> =>
        service.onPreStep(payload, next),
    ),
  );
  ctx.effect(() =>
    ctx.on('subagent/start', (info: SubagentRunInfo): void => {
      service.onSubagentStart(info);
    }),
  );
  ctx.effect(() =>
    ctx.on('subagent/end', (info: SubagentRunEndInfo): void => {
      service.onSubagentEnd(info);
    }),
  );
  try {
    ctx.effect(() =>
      ctx.on('tools/result', (exec: ToolResultExecLike, result: ToolResultLike): void => {
        service.onToolResult(exec, result);
      }),
    );
  } catch {
    // Compatibility for older hosts without a tools/result event
  }
  try {
    ctx.effect(() =>
      ctx.on('agent/turn-stopping', (payload: AgentTurnStoppingPayload): void => {
        service.onTurnStopping(payload);
      }),
    );
  } catch {
    // Compatibility for older hosts without an agent/turn-stopping event
  }
  try {
    ctx.effect(() =>
      ctx.on('agent/disposed', (payload: AgentDisposedPayload): void => {
        service.onAgentDisposed(payload);
      }),
    );
  } catch {
    // Compatibility for older hosts without an agent/disposed event
  }
  if (typeof ctx.tools?.guard === 'function') {
    try {
      ctx.effect(() => ctx.tools.guard!((exec) => service.guardChildToolCall(exec)));
    } catch {
      // Compatibility for older hosts without the tools.guard monotonic execution guard
    }
  }
  ctx.effect(() => () => service.dispose());
}

export function apply(ctx: DshContext, config: WorkplanConfig10 = {}): WorkplanService10 {
  const service = new WorkplanService10(ctx, config, config.storeDir);
  installPrompt(ctx, service);
  installCommands(ctx, service);
  installTools(ctx, service);
  installRoutes(ctx, service);
  installHooks(ctx, service);
  return service;
}

export const meta = {
  name,
  version: PLUGIN_VERSION,
  promptOrder: PROMPT_ORDER,
  routes: [
    '/dsh-workplan/v11/plans',
    '/dsh-workplan/v11/control',
    '/dsh-workplan/v11/artifact',
  ],
};

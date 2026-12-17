import { WorkplanService10 } from './service.js';
import { createWorkplanTools10 } from './tools.js';
import { isRecord } from './types.js';
export const name = 'dsh-workplan';
export const inject = ['tools', 'systemPrompt', 'llm'];
export const PLUGIN_VERSION = '11.5.0';
export const PROMPT_ORDER = 40;
/** Resident prompt section (≤216 chars; a stable prefix helps KV Cache) */
export const PROMPT_SECTION = [
    'dsh-workplan 11.5.0: opt-in only. Never call dsh_workplan_plan unless the user explicitly asks for a workplan (/workplan or equivalent).',
    'A new plan waits for human approval: while awaiting-approval, tell the user to approve in the dashboard or say approve; do not call dsh_workplan_run.',
    'After approval, call dsh_workplan_run once and deliver. User says approve/reject/step => dsh_workplan_control.',
].join('\n');
const ROOT_TOOLS = new Set([
    'dsh_workplan_plan',
    'dsh_workplan_run',
    'dsh_workplan_status',
    'dsh_workplan_control',
    'dsh_workplan_learn',
]);
const CHILD_TOOLS = new Set(['dsh_workplan_report', 'dsh_workplan_subtask']);
export function toolAdmittedFor(toolName, agent) {
    if (!agent || typeof agent !== 'object')
        return CHILD_TOOLS.has(toolName);
    const session = agent
        .session;
    const header = session?.header;
    if (!header)
        return CHILD_TOOLS.has(toolName);
    const root = !header.parentSession && header.origin !== 'subagent';
    return root ? ROOT_TOOLS.has(toolName) : CHILD_TOOLS.has(toolName);
}
function sendJson(res, status, payload) {
    const body = JSON.stringify(payload);
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.setHeader('content-length', String(Buffer.byteLength(body)));
    res.end(body);
}
function methodNotAllowed(res, allow) {
    res.statusCode = 405;
    res.setHeader('allow', allow);
    res.end();
}
function urlOf(req) {
    try {
        return new URL(req.url ?? '/', 'http://localhost');
    }
    catch {
        return new URL('/', 'http://localhost');
    }
}
function methodOf(req) {
    return (req.method ?? 'GET').toUpperCase();
}
function plansHandler(service) {
    return (req, res) => {
        if (methodOf(req) !== 'GET')
            return methodNotAllowed(res, 'GET');
        const planId = urlOf(req).searchParams.get('planId');
        if (planId) {
            const detail = service.detail(planId);
            if (!detail)
                return sendJson(res, 404, { ok: false, error: 'plan not found' });
            return sendJson(res, 200, { ok: true, plan: detail, version: PLUGIN_VERSION });
        }
        return sendJson(res, 200, {
            ok: true,
            version: PLUGIN_VERSION,
            updatedAt: Date.now(),
            plans: service.listWithLiveness(),
            suggestions: service.suggestions(),
            templates: service.templates(),
        });
    };
}
function artifactHandler(service) {
    return (req, res) => {
        if (methodOf(req) !== 'GET')
            return methodNotAllowed(res, 'GET');
        const url = urlOf(req);
        const planId = url.searchParams.get('planId') ?? '';
        const path = url.searchParams.get('path') ?? '';
        if (!planId || !path) {
            return sendJson(res, 400, { ok: false, error: 'planId and path are required' });
        }
        const result = service.readArtifact(planId, path);
        if (!result.ok)
            return sendJson(res, 404, { ok: false, error: result.error });
        return sendJson(res, 200, result);
    };
}
function controlHandler(service, ctx) {
    return async (req, res) => {
        if (methodOf(req) !== 'POST')
            return methodNotAllowed(res, 'POST');
        const url = urlOf(req);
        const planId = url.searchParams.get('planId') ?? '';
        const action = url.searchParams.get('action') ?? '';
        if (action === 'cleanup_stale') {
            try {
                return sendJson(res, 200, service.cleanupStalePlans());
            }
            catch (error) {
                return sendJson(res, 400, {
                    ok: false,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        }
        const ACTIONS = ['run', 'resume', 'hold', 'cancel', 'budget', 'replan', 'archive', 'approve', 'reject', 'step', 'create', 'iterate', 'save_template', 'use_defaults', 'answer', 'retry_blueprint', 'ai_test'];
        if (!ACTIONS.includes(action)) {
            return sendJson(res, 400, {
                ok: false,
                error: 'action is required (run/resume/hold/cancel/budget/replan/archive/approve/reject/step/create/iterate/save_template/use_defaults/answer/retry_blueprint/cleanup_stale)',
            });
        }
        if (action === 'create') {
            const task = (url.searchParams.get('task') ?? '').trim();
            if (!task)
                return sendJson(res, 400, { ok: false, error: 'create requires task' });
            let createSessionId = url.searchParams.get('sessionId') ?? '';
            if (!createSessionId) {
                const online = service.listWithLiveness().find((row) => row.sessionOnline);
                createSessionId = service.currentOnlineSession() || online?.sessionId || '';
            }
            const createLive = createSessionId ? ctx.get('agents')?.get(createSessionId) : undefined;
            if (!createSessionId || !createLive) {
                return sendJson(res, 409, {
                    ok: false,
                    error: 'Creating a task needs an open conversation. Open the chat once, then create the task again; the task will be attached to that conversation.',
                });
            }
            try {
                const template = url.searchParams.get('template') ?? undefined;
                const decision = await service.planTask({
                    sessionId: createSessionId,
                    agent: createLive,
                    task,
                    mode: 'force',
                    qualityMode: service.config.qualityMode,
                    economyMode: service.config.economyMode,
                    ...(template ? { templateId: template } : {}),
                });
                if (!decision.plan)
                    return sendJson(res, 400, { ok: false, error: decision.note });
                return sendJson(res, 200, {
                    ok: true,
                    planId: decision.plan.planId,
                    state: decision.plan.state,
                    note: decision.note,
                });
            }
            catch (error) {
                return sendJson(res, 400, {
                    ok: false,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        }
        if (action === 'ai_test') {
            const sessionId = url.searchParams.get('sessionId') || service.currentOnlineSession();
            const live = sessionId ? ctx.get('agents')?.get(sessionId) : undefined;
            if (!live) {
                return sendJson(res, 409, {
                    ok: false,
                    error: 'Open a chat conversation first so the plugin has a live session to test the AI with.',
                });
            }
            try {
                const result = await service.testModel({ sessionId, agent: live });
                return sendJson(res, result.ok ? 200 : 400, result);
            }
            catch (error) {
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
        if (!plan)
            return sendJson(res, 404, { ok: false, error: 'plan not found' });
        const rawValue = url.searchParams.get('value');
        const value = rawValue !== null && Number.isFinite(Number(rawValue)) ? Number(rawValue) : undefined;
        const autoResumeParam = url.searchParams.get('autoResume');
        const autoResume = autoResumeParam === '1' || autoResumeParam === 'true';
        const feedback = url.searchParams.get('feedback') ?? undefined;
        const name = url.searchParams.get('name') ?? undefined;
        const sessionId = plan.sessionId || 'web';
        const live = ctx.get('agents')?.get(sessionId);
        if (action === 'use_defaults') {
            if (!live) {
                return sendJson(res, 409, {
                    ok: false,
                    error: 'The session for this plan is offline; return to the original chat window to continue.',
                });
            }
            try {
                const result = await service.useRecommendedDefaults({
                    sessionId,
                    planId,
                    agent: live,
                    autoRun: false,
                });
                return sendJson(res, result.ok ? 200 : 400, result);
            }
            catch (error) {
                return sendJson(res, 400, {
                    ok: false,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        }
        if (action === 'answer' || action === 'retry_blueprint') {
            if (!live) {
                return sendJson(res, 409, {
                    ok: false,
                    error: 'The session for this plan is offline; open the original chat window (or the conversation this task belongs to) before asking the AI to continue.',
                });
            }
            try {
                if (action === 'answer') {
                    let parsed;
                    try {
                        parsed = JSON.parse(url.searchParams.get('answers') ?? '[]');
                    }
                    catch {
                        return sendJson(res, 400, { ok: false, error: 'answers must be a JSON array of {id, question, answer}' });
                    }
                    const rows = Array.isArray(parsed)
                        ? parsed
                            .filter((item) => typeof item === 'object' && item !== null)
                            .map((item, index) => ({
                            id: typeof item.id === 'string' && item.id ? item.id : 'q' + (index + 1),
                            question: typeof item.question === 'string' ? item.question : '',
                            answer: typeof item.answer === 'string' ? item.answer.trim() : '',
                        }))
                            .filter((item) => item.question && item.answer)
                        : [];
                    if (rows.length === 0) {
                        return sendJson(res, 400, { ok: false, error: 'answers must be a JSON array of {id, question, answer}' });
                    }
                    const result = await service.askClarifications({
                        sessionId,
                        planId,
                        agent: live,
                        autoRun: false,
                        presetAnswers: rows,
                    });
                    return sendJson(res, result.ok ? 200 : 400, result);
                }
                const result = await service.retryBlueprint({ sessionId, planId, agent: live, autoRun: false });
                return sendJson(res, result.ok ? 200 : 400, result);
            }
            catch (error) {
                return sendJson(res, 400, {
                    ok: false,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        }
        if ((action === 'run' || action === 'resume' || action === 'replan' || action === 'step' || action === 'iterate') && !live) {
            return sendJson(res, 409, {
                ok: false,
                error: 'The session for this plan is offline; click "Archive sweep" to clean it up, or return to the original chat window to continue.',
            });
        }
        try {
            const result = await service.control({
                sessionId,
                planId,
                agent: live ?? { id: 'web', session: { id: sessionId, header: {} } },
                action: action,
                decidedBy: 'ui',
                ...(value !== undefined ? { value } : {}),
                ...(autoResume ? { autoResume } : {}),
                ...(feedback !== undefined ? { feedback } : {}),
                ...(name !== undefined ? { name } : {}),
            });
            if (result.ok === false) {
                return sendJson(res, 400, { ok: false, ...result, error: result.note });
            }
            return sendJson(res, 200, result);
        }
        catch (error) {
            return sendJson(res, 400, {
                ok: false,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    };
}
async function readJsonBody(req) {
    const record = req;
    if (record.body !== undefined) {
        return typeof record.body === 'string' ? JSON.parse(record.body) : record.body;
    }
    if (typeof record.json === 'function')
        return record.json();
    if (typeof record.on === 'function') {
        return await new Promise((resolve, reject) => {
            const chunks = [];
            const timer = setTimeout(() => reject(new Error('request body timeout')), 5_000);
            record.on('data', (chunk) => {
                chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
            });
            record.on('end', () => {
                clearTimeout(timer);
                try {
                    resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
                }
                catch (error) {
                    reject(error);
                }
            });
            record.on('error', (error) => {
                clearTimeout(timer);
                reject(error);
            });
        });
    }
    throw new Error('no request body available');
}
function planPatchHandler(service) {
    return async (req, res) => {
        if (methodOf(req) !== 'PATCH')
            return methodNotAllowed(res, 'PATCH');
        const url = urlOf(req);
        const planId = url.searchParams.get('planId') ?? '';
        if (!planId)
            return sendJson(res, 400, { ok: false, error: 'planId is required' });
        let payload;
        try {
            const inline = url.searchParams.get('payload');
            payload = inline ? JSON.parse(inline) : await readJsonBody(req);
        }
        catch {
            return sendJson(res, 400, { ok: false, error: 'Request body is not valid JSON' });
        }
        if (!isRecord(payload))
            return sendJson(res, 400, { ok: false, error: 'Request body must be an object' });
        const rawRevision = payload.baseRevision ?? url.searchParams.get('baseRevision');
        const baseRevision = typeof rawRevision === 'number' ? rawRevision : Number(rawRevision);
        const ops = Array.isArray(payload.ops) ? payload.ops : Array.isArray(payload.edits) ? payload.edits : null;
        if (!ops)
            return sendJson(res, 400, { ok: false, error: 'ops array is required' });
        try {
            const result = await service.edit({ planId, baseRevision, actor: 'ui', ops: ops });
            return sendJson(res, result.ok ? 200 : result.status ?? 400, result);
        }
        catch (error) {
            return sendJson(res, 400, {
                ok: false,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    };
}
function registerRoute(scope, path, handler) {
    scope.effect(() => scope.webServer?.register({
        kind: 'exact',
        path,
        auth: 'required',
        handler,
    }));
}
function installPrompt(ctx, service) {
    ctx.effect(() => ctx.systemPrompt.section({
        name: 'dsh-workplan',
        order: PROMPT_ORDER,
        text: PROMPT_SECTION,
        interpolate: false,
    }));
    ctx.effect(() => ctx.systemPrompt.context({
        name: 'dsh-workplan-state',
        order: PROMPT_ORDER + 1,
        text: (assembly) => service.notice(assembly.session?.id ?? ''),
        interpolate: false,
    }));
}
function installCommands(ctx, service) {
    try {
        ctx.inject(['commands'], (scope) => {
            const commands = scope.commands;
            if (!commands || typeof commands.register !== 'function')
                return;
            const register = commands.register;
            scope.effect(() => {
                try {
                    const disposer = register.call(commands, {
                        name: 'workplan',
                        description: 'Opt-in workplan: plan, approve, step, resume',
                        input: {
                            hint: '<task> [--template id] | approve | reject [reason] | step | hold | resume | status | cancel | iterate [feedback] | templates | save-template <name>',
                        },
                        handler: async (input) => service.command(input.agent, input.rawInput ?? ''),
                    });
                    return typeof disposer === 'function' ? disposer : undefined;
                }
                catch {
                    return undefined;
                }
            });
        });
    }
    catch {
        // Host without a commands service: tools and the rewritten prompt are the fallback.
    }
}
function installTools(ctx, service) {
    for (const tool of createWorkplanTools10(service)) {
        ctx.effect(() => ctx.tools.register(tool));
    }
}
function installRoutes(ctx, service) {
    ctx.inject(['webServer'], (scope) => {
        if (!scope.webServer)
            return;
        registerRoute(scope, '/dsh-workplan/v11/plans', plansHandler(service));
        registerRoute(scope, '/dsh-workplan/v11/control', controlHandler(service, ctx));
        registerRoute(scope, '/dsh-workplan/v11/artifact', artifactHandler(service));
        registerRoute(scope, '/dsh-workplan/v11/plan', planPatchHandler(service));
    });
}
function installHooks(ctx, service) {
    ctx.effect(() => ctx.on('agent/created', (payload) => {
        service.onAgentCreated(payload);
    }));
    ctx.effect(() => ctx.on('agent/pre-step', (payload, next) => service.onPreStep(payload, next)));
    ctx.effect(() => ctx.on('subagent/start', (info) => {
        service.onSubagentStart(info);
    }));
    ctx.effect(() => ctx.on('subagent/end', (info) => {
        service.onSubagentEnd(info);
    }));
    try {
        ctx.effect(() => ctx.on('tools/result', (exec, result) => {
            service.onToolResult(exec, result);
        }));
    }
    catch {
        // Compatible with older hosts that lack the tools/result event
    }
    try {
        ctx.effect(() => ctx.on('agent/turn-stopping', (payload) => {
            service.onTurnStopping(payload);
        }));
    }
    catch {
        // Compatible with older hosts that lack the agent/turn-stopping event
    }
    try {
        ctx.effect(() => ctx.on('agent/disposed', (payload) => {
            service.onAgentDisposed(payload);
        }));
    }
    catch {
        // Compatible with older hosts that lack the agent/disposed event
    }
    if (typeof ctx.tools?.guard === 'function') {
        try {
            ctx.effect(() => ctx.tools.guard((exec) => service.guardChildToolCall(exec)));
        }
        catch {
            // Compatible with older hosts that lack the tools.guard monotonic execution guard
        }
    }
    ctx.effect(() => () => service.dispose());
}
export function apply(ctx, config = {}) {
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
        '/dsh-workplan/v11/plan',
    ],
};

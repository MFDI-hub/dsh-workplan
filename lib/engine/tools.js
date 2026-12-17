// 11.4.0 External tools:
//   - 5 main-agent tools: plan / run / status / control / learn
//   - Subtask proactive report tool: dsh_workplan_report (with the dsh_workplan_subtask compatibility alias,
//     which is automatically hidden from subagents when the host enables tool trimming to save tokens)
//   - dsh_workplan_run waits synchronously by default: even if the question card comes first, once answered it runs all tasks to completion in the same tool call
//     and returns the full deliverables ledger, completely eliminating main-agent idle spinning and trailing 429 cutoffs.
import { isRecord } from './types.js';
function textBlock(text) {
    return { type: 'text', text };
}
function jsonOutput(value) {
    try {
        return [textBlock(JSON.stringify(value))];
    }
    catch {
        return [textBlock('{"ok":false,"error":{"code":"UNEXPECTED","message":"Result could not be serialized"}}')];
    }
}
function fail(code, message) {
    return { ok: false, error: { code, message } };
}
class BadArgs extends Error {
}
function stringArg(args, key, required = false, max = 8_000) {
    const value = args[key];
    if (value === undefined || value === null) {
        if (required)
            throw new BadArgs(`Missing argument ${key}`);
        return undefined;
    }
    if (typeof value !== 'string')
        throw new BadArgs(`Argument ${key} must be a string`);
    const clean = value.trim();
    if (required && !clean)
        throw new BadArgs(`Argument ${key} must not be empty`);
    if (clean.length > max)
        throw new BadArgs(`Argument ${key} exceeds ${max} characters`);
    return clean;
}
function enumArg(args, key, allowed, fallback) {
    const value = args[key];
    if (value === undefined || value === null)
        return fallback;
    if (typeof value !== 'string' || !allowed.includes(value)) {
        throw new BadArgs(`Argument ${key} must be one of ${allowed.join('/')}`);
    }
    return value;
}
function numberArg(args, key, fallback) {
    const value = args[key];
    if (value === undefined || value === null)
        return fallback;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new BadArgs(`Argument ${key} must be a number`);
    }
    return Math.floor(value);
}
function boolArg(args, key) {
    const value = args[key];
    if (value === undefined || value === null)
        return undefined;
    if (typeof value !== 'boolean')
        throw new BadArgs(`Argument ${key} must be true/false`);
    return value;
}
function rootGate(exec) {
    const agent = exec.agent;
    const sessionId = agent?.session?.id;
    const header = agent?.session?.header;
    if (!agent || !sessionId)
        return { ok: false, value: fail('NOT_AUTHORIZED', 'No session identity') };
    if (header?.parentSession || header?.origin === 'subagent') {
        return {
            ok: false,
            value: fail('NOT_AUTHORIZED', 'This tool can only be called by the main agent; subtasks should use dsh_workplan_report'),
        };
    }
    return { ok: true, agent, sessionId };
}
function childGate(exec) {
    const agent = exec.agent;
    const parentSessionId = agent?.session?.header?.parentSession;
    if (!agent || !parentSessionId) {
        return { ok: false, value: fail('NOT_AUTHORIZED', 'This tool can only be called from a subtask session') };
    }
    const childSessionId = agent.session?.id;
    return {
        ok: true,
        agent,
        parentSessionId,
        ...(typeof childSessionId === 'string' && childSessionId ? { childSessionId } : {}),
    };
}
function defineTool(spec) {
    return {
        name: spec.name,
        description: spec.description,
        host: 'independent',
        ...(spec.concurrencySafe ? { isConcurrencySafe: () => true } : {}),
        parameters: {
            type: 'object',
            properties: spec.properties,
            ...(spec.required ? { required: [...spec.required] } : {}),
        },
        output: {
            schema: { type: 'object' },
            render: (_args, value) => jsonOutput(value),
        },
        execute: async (args, exec) => {
            try {
                if (!isRecord(args))
                    return fail('BAD_ARGS', 'Arguments must be a JSON object');
                return await spec.run(args, exec);
            }
            catch (error) {
                if (error instanceof BadArgs)
                    return fail('BAD_ARGS', error.message);
                return fail('UNEXPECTED', error instanceof Error ? error.message : String(error));
            }
        },
    };
}
export function createPlanTool(service) {
    return defineTool({
        name: 'dsh_workplan_plan',
        description: 'Use only when the user explicitly asks for a work plan (for example /workplan or explicitly saying to create a work plan); do not automatically create plans for ordinary messages. Judge the difficulty and create an adaptive plan.',
        properties: {
            task: { type: 'string', description: 'Original task text' },
            mode: { type: 'string', enum: ['auto', 'force'], description: 'Default is auto' },
            qualityMode: { type: 'string', enum: ['quality', 'balanced', 'economy'], description: 'Quality goal' },
            economyMode: { type: 'boolean', description: 'Save tokens: no judge at merge, fewer repairs' },
            template: { type: 'string', description: 'Optional: lifecycle template id (quick-3phase/bugfix/research-report/dsh-plugin/sdlc-full or a user template)' },
        },
        required: ['task'],
        run: async (args, exec) => {
            const gate = rootGate(exec);
            if (!gate.ok)
                return gate.value;
            const task = stringArg(args, 'task', true) ?? '';
            const mode = enumArg(args, 'mode', ['auto', 'force'], 'auto');
            const qualityMode = enumArg(args, 'qualityMode', ['quality', 'balanced', 'economy'], service.config.qualityMode);
            const economyMode = boolArg(args, 'economyMode');
            const template = stringArg(args, 'template');
            const decision = await service.planTask({
                sessionId: gate.sessionId,
                agent: gate.agent,
                task,
                mode,
                qualityMode,
                ...(economyMode !== undefined ? { economyMode } : {}),
                ...(template ? { templateId: template } : {}),
            });
            if (!decision.plan) {
                return { ok: true, decision: decision.decision, triage: decision.triage, note: decision.note };
            }
            const plan = decision.plan;
            const packages = plan.nodes
                .filter((node) => node.kind === 'package')
                .map((node) => ({
                id: node.id,
                title: node.title,
                deliverable: node.deliverable,
                readOnly: node.readOnly,
                effort: node.effort,
                effortReason: node.effortReason.slice(0, 120),
                covers: node.covers ?? [],
                dependsOn: node.dependsOn,
                acceptance: node.acceptance.map((item) => `${item.id} ${item.text}`),
                lanes: plan.nodes
                    .filter((lane) => lane.kind === 'lane' && lane.parentId === node.id)
                    .map((lane) => ({
                    id: lane.id,
                    title: lane.title,
                    deliverable: lane.deliverable,
                    effort: lane.effort,
                    covers: lane.covers ?? [],
                })),
            }));
            if (plan.pendingQuestions.length > 0) {
                const asked = await service.askClarifications({
                    sessionId: gate.sessionId,
                    planId: plan.planId,
                    agent: gate.agent,
                    autoRun: false,
                });
                let approvalNote = '';
                if (plan.state === 'awaiting-approval') {
                    const approval = await service.askApproval({ sessionId: gate.sessionId, planId: plan.planId, agent: gate.agent });
                    approvalNote = approval.note;
                }
                const latest = service.status(gate.sessionId);
                return {
                    ok: asked.ok,
                    decision: decision.decision,
                    planId: plan.planId,
                    state: latest?.state ?? plan.state,
                    strategy: decision.strategy,
                    triage: decision.triage,
                    note: asked.ok
                        ? asked.started
                            ? 'Answers received; the plan has started automatically'
                            : approvalNote
                                ? 'Answers received; ' + approvalNote
                                : latest?.state === 'awaiting-approval'
                                    ? 'Answers received; the plan is waiting for your approval before it runs'
                                    : 'Answers received; the plan is ready'
                        : asked.error,
                    packages,
                    requirements: plan.requirements.slice(0, 12).map((item) => `${item.id} ${item.text.slice(0, 120)}`),
                    pendingQuestions: latest?.pendingQuestions ?? [],
                    answers: asked.answers,
                    started: asked.started,
                    ...(plan.degradation ? { degradation: plan.degradation } : {}),
                };
            }
            let approvalNote = decision.note;
            let approvalApproved;
            if (plan.state === 'awaiting-approval') {
                const approval = await service.askApproval({ sessionId: gate.sessionId, planId: plan.planId, agent: gate.agent });
                approvalNote = approval.note;
                approvalApproved = approval.approved;
            }
            const refreshed = service.store.load(plan.planId);
            return {
                ok: true,
                decision: decision.decision,
                planId: plan.planId,
                state: refreshed?.state ?? plan.state,
                strategy: decision.strategy,
                triage: decision.triage,
                note: approvalNote,
                packages,
                ...(approvalApproved !== undefined ? { approved: approvalApproved } : {}),
                requirements: plan.requirements.slice(0, 12).map((item) => `${item.id} ${item.text.slice(0, 120)}`),
                pendingQuestions: plan.pendingQuestions,
                ...(plan.freshStart ? { freshStart: true, ...(plan.runDir ? { runDir: plan.runDir } : {}) } : {}),
                ...(plan.degradation ? { degradation: plan.degradation } : {}),
            };
        },
    });
}
export function createRunTool(service) {
    return defineTool({
        name: 'dsh_workplan_run',
        description: 'Run an approved plan and wait for full completion in wait mode; if the plan is not approved, returns the awaiting-approval state and does not dispatch subtasks.',
        properties: {
            planId: { type: 'string', description: 'Plan id; defaults to the active plan in the current session' },
            mode: { type: 'string', enum: ['wait', 'async'], description: 'Default is wait' },
        },
        run: async (args, exec) => {
            const gate = rootGate(exec);
            if (!gate.ok)
                return gate.value;
            const planIdArg = stringArg(args, 'planId');
            const mode = enumArg(args, 'mode', ['wait', 'async'], 'wait');
            const current = planIdArg ?? service.currentPlanId(gate.sessionId);
            if (!current)
                return fail('NO_PLAN', 'No active plan in the current session; call dsh_workplan_plan first');
            let askedAnswers = [];
            const pending = service.store.load(current);
            if (pending?.state === 'awaiting-confirm') {
                const asked = await service.askClarifications({
                    sessionId: gate.sessionId,
                    planId: current,
                    agent: gate.agent,
                    autoRun: false,
                });
                if (!asked.ok) {
                    return {
                        ok: false,
                        planId: current,
                        state: service.store.load(current)?.state ?? pending.state,
                        answers: asked.answers,
                        started: false,
                        note: asked.error,
                    };
                }
                askedAnswers = asked.answers;
            }
            if (mode === 'async') {
                void service
                    .runPlanFor({ sessionId: gate.sessionId, planId: current, agent: gate.agent, mode: 'async' })
                    .catch(() => undefined);
                return {
                    ok: true,
                    started: true,
                    planId: current,
                    mode: 'async',
                    ...(askedAnswers.length > 0 ? { answers: askedAnswers } : {}),
                    note: 'Running in the background; call dsh_workplan_run(mode="wait") to wait directly for full completion',
                };
            }
            const run = await service.runPlanFor({
                sessionId: gate.sessionId,
                planId: current,
                agent: gate.agent,
                mode: 'wait',
            });
            const latest = service.store.load(run.planId);
            return {
                ok: true,
                planId: run.planId,
                state: run.state,
                done: run.done,
                total: run.total,
                summary: run.summary.slice(0, 400),
                usage: run.usage,
                deliverables: run.deliverables ?? [],
                ...(latest?.freshStart ? { freshStart: true, ...(latest.runDir ? { runDir: latest.runDir } : {}) } : {}),
                ...(askedAnswers.length > 0 ? { answers: askedAnswers } : {}),
                ...(run.blocked.length > 0 ? { blocked: run.blocked } : {}),
                ...(run.waiting.length > 0 ? { waiting: run.waiting } : {}),
            };
        },
    });
}
export function createStatusTool(service) {
    return defineTool({
        name: 'dsh_workplan_status',
        description: 'Read-only view of progress and next steps.',
        concurrencySafe: true,
        properties: { planId: { type: 'string', description: 'Plan id; defaults to the active plan in the current session' } },
        run: (args, exec) => {
            const gate = rootGate(exec);
            if (!gate.ok)
                return gate.value;
            const planId = stringArg(args, 'planId');
            const view = service.status(gate.sessionId, planId);
            if (!view)
                return { ok: true, plan: null, note: 'No active plan in the current session' };
            return {
                ok: true,
                planId: view.planId,
                state: view.state,
                progress: view.progress,
                next: view.next,
                summary: view.summary.slice(0, 400),
                pendingQuestions: view.pendingQuestions,
                notes: view.notes,
                decisions: view.decisions.map((entry) => ({
                    at: entry.at,
                    nodeId: entry.nodeId,
                    action: entry.action,
                    reason: entry.reason,
                })),
                ...(view.degradation ? { degradation: view.degradation.slice(0, 200) } : {}),
            };
        },
    });
}
export function createControlTool(service) {
    return defineTool({
        name: 'dsh_workplan_control',
        description: 'Pause/resume/cancel/change budget/replan/archive/approve/reject/step/iterate/edit/save as template. The plan must first be approved by the user (user says approve → approve; reject → reject with feedback; step → step; user gives feedback on a completed plan → iterate with feedback; edit requirements/task/stage/gate/budget/risk → edit with baseRevision and edits; save the current plan as a template → save_template with name). On node failure, first use resume to retry; use replan only when the plan structure itself is wrong.',
        properties: {
            planId: { type: 'string', description: 'Plan id; defaults to the active plan in the current session' },
            action: {
                type: 'string',
                enum: ['run', 'hold', 'resume', 'cancel', 'budget', 'replan', 'decide', 'archive', 'approve', 'reject', 'step', 'iterate', 'edit', 'save_template'],
                description: 'Action',
            },
            value: { type: 'number', description: 'Token budget (budget only)' },
            autoResume: { type: 'boolean', description: 'Whether to resume execution immediately after raising the budget (budget only)' },
            feedback: { type: 'string', description: 'Rejection reason (reject only)' },
            question: { type: 'string', description: 'Question for the user to decide when the plan is stuck (decide only)' },
            options: { type: 'array', items: { type: 'string' }, description: 'Decision options (decide only, may be empty)' },
            baseRevision: { type: 'number', description: 'Base revision for editing (edit only)' },
            edits: {
                type: 'array',
                description: 'Array of edit operations (edit only)',
                items: {
                    type: 'object',
                    properties: {
                        op: { type: 'string', enum: ['update', 'add', 'remove', 'reorder'] },
                        target: { type: 'string' },
                        id: { type: 'string' },
                        nodeId: { type: 'string' },
                        value: { description: 'Edited content' },
                    },
                },
            },
            name: { type: 'string', description: 'Template name (save_template only)' },
        },
        required: ['action'],
        run: async (args, exec) => {
            const gate = rootGate(exec);
            if (!gate.ok)
                return gate.value;
            const action = enumArg(args, 'action', ['run', 'hold', 'resume', 'cancel', 'budget', 'replan', 'decide', 'archive', 'approve', 'reject', 'step', 'iterate', 'edit', 'save_template'], 'hold');
            const planId = stringArg(args, 'planId') ?? service.currentPlanId(gate.sessionId) ?? undefined;
            if (!planId)
                return fail('NO_PLAN', 'No active plan in the current session');
            if (action === 'decide') {
                const question = stringArg(args, 'question', true);
                if (!question)
                    return fail('BAD_ARGS', 'decide requires question');
                const rawOptions = args.options;
                const options = Array.isArray(rawOptions)
                    ? rawOptions.map((item) => String(item).trim()).filter(Boolean).slice(0, 6)
                    : [];
                const asked = await service.askDecision({
                    sessionId: gate.sessionId,
                    planId,
                    agent: gate.agent,
                    question,
                    options,
                    autoRun: service.config.autoRun,
                });
                return {
                    ok: asked.ok,
                    planId,
                    state: service.store.load(planId)?.state ?? 'unknown',
                    answers: asked.answers,
                    started: asked.started,
                    note: asked.ok
                        ? asked.started
                            ? 'Decision answer received; the plan has been rebuilt and continues automatically'
                            : 'Decision answer received; the plan is ready'
                        : asked.error,
                };
            }
            const value = numberArg(args, 'value');
            const autoResume = boolArg(args, 'autoResume');
            if (action === 'edit') {
                const baseRevision = numberArg(args, 'baseRevision');
                if (baseRevision === undefined)
                    return fail('BAD_ARGS', 'edit requires baseRevision');
                if (!Array.isArray(args.edits))
                    return fail('BAD_ARGS', 'edit requires an edits array');
                const edited = await service.edit({ planId, baseRevision, actor: 'command', ops: args.edits });
                return { ...edited };
            }
            const feedback = stringArg(args, 'feedback');
            const name = stringArg(args, 'name');
            const result = await service.control({
                sessionId: gate.sessionId,
                planId,
                agent: gate.agent,
                action: action,
                decidedBy: 'command',
                ...(value !== undefined ? { value } : {}),
                ...(autoResume !== undefined ? { autoResume } : {}),
                ...(feedback !== undefined ? { feedback } : {}),
                ...(name !== undefined ? { name } : {}),
            });
            return { ok: result.ok !== false, ...result };
        },
    });
}
const concludedChildren = new WeakSet();
function runReportHandler(service, args, exec) {
    const gate = childGate(exec);
    if (!gate.ok)
        return gate.value;
    const action = enumArg(args, 'action', ['done', 'progress', 'blocked', 'escalate'], 'done');
    const note = stringArg(args, 'note');
    const res = service.handleChildReport({
        parentSessionId: gate.parentSessionId,
        ...(gate.childSessionId ? { childSessionId: gate.childSessionId } : {}),
        action,
        ...(note !== undefined ? { note } : {}),
        reportPayload: args,
    }, exec.agent?.session);
    // DSH 0.3.0-rc.1 zero-tail-turn loop: after on-the-spot machine verification passes, immediately concludeTurn() + attach a guard,
    // completely eliminating the subagent's extra final "OK, I've submitted" model request!
    if (res.accepted === true && res.concludeTurn !== false) {
        try {
            exec.concludeTurn?.();
        }
        catch {
            // If the host does not support concludeTurn, fall back smoothly to a normal finish
        }
        const childAgent = exec.agent;
        if (childAgent && !concludedChildren.has(childAgent)) {
            concludedChildren.add(childAgent);
            try {
                childAgent.ctx?.tools?.guard?.((pending) => `Subtask has been accepted and closed; no need to run \`${pending.name}\``);
            }
            catch {
                // Ignore older hosts that do not support guard
            }
        }
    }
    return {
        ok: res.ok,
        ...(res.accepted !== undefined ? { accepted: res.accepted } : {}),
        ...(res.nodeId ? { nodeId: res.nodeId } : {}),
        ...(res.inlineRepair !== undefined ? { inlineRepair: res.inlineRepair } : {}),
        ...(res.remainingInlineRepairs !== undefined ? { remainingInlineRepairs: res.remainingInlineRepairs } : {}),
        ...(res.gaps ? { gaps: res.gaps } : {}),
        ...(res.grantedCapabilities ? { grantedCapabilities: res.grantedCapabilities } : {}),
        ...(res.message ? { message: res.message } : {}),
        note: res.note,
    };
}
/** dsh_workplan_report: the only official tool for a subordinate to proactively report and submit to the plugin + on-the-spot machine verification + in-place hot repair */
export function createReportTool(service) {
    return defineTool({
        name: 'dsh_workplan_report',
        description: 'After completing a subtask, proactively report and submit to the plugin (action="done") and get the on-the-spot machine verification result; if gaps are returned, fill them in place and resubmit.',
        properties: {
            action: { type: 'string', enum: ['done', 'progress', 'blocked', 'escalate'], description: 'Report type; pass done when finished' },
            nonce: { type: 'string', description: 'Nonce from the task brief (required when action=done)' },
            summary: { type: 'string', description: 'One-sentence summary of the deliverable' },
            checks: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        id: { type: 'string' },
                        result: { type: 'string', enum: ['pass', 'fail', 'unverified'] },
                        evidence: { type: 'string' },
                    },
                },
                description: 'Per-check acceptance results',
            },
            artifacts: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        path: { type: 'string' },
                        bytes: { type: 'number' },
                    },
                },
                description: 'List of real artifacts',
            },
            commands: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        cmd: { type: 'string' },
                        exit: { type: 'number' },
                        source: { type: 'string', enum: ['self', 'executed'] },
                    },
                },
                description: 'Verification commands executed',
            },
            facts: { type: 'object', description: 'Key verification facts as key-value pairs' },
            note: { type: 'string', description: 'Progress or blocked explanation; when permissions are missing, use action="escalate", note="need:web" or "need:shell" to request them' },
        },
        required: ['action'],
        run: (args, exec) => runReportHandler(service, args, exec),
    });
}
/** dsh_workplan_subtask: backward-compatible thin alias (hidden from subagents on hosts with tool trimming enabled) */
export function createSubtaskTool(service) {
    return defineTool({
        name: 'dsh_workplan_subtask',
        description: 'Compatibility alias: same as dsh_workplan_report.',
        properties: {
            action: { type: 'string', enum: ['done', 'progress', 'blocked', 'escalate'], description: 'Report type' },
            nonce: { type: 'string', description: 'Nonce' },
            summary: { type: 'string', description: 'Summary' },
            note: { type: 'string', description: 'Progress or blocked explanation' },
        },
        required: ['action'],
        run: (args, exec) => runReportHandler(service, args, exec),
    });
}
export function createLearnTool(service) {
    return defineTool({
        name: 'dsh_workplan_learn',
        description: 'View historical gaps (most recent failure/pause reasons).',
        concurrencySafe: true,
        properties: { limit: { type: 'number', description: 'Number of entries, default 5' } },
        run: (args, exec) => {
            const gate = rootGate(exec);
            if (!gate.ok)
                return gate.value;
            const limit = numberArg(args, 'limit', 5) ?? 5;
            return { ok: true, lessons: service.learn(Math.max(1, Math.min(20, limit))) };
        },
    });
}
export function createWorkplanTools10(service) {
    return [
        createPlanTool(service),
        createRunTool(service),
        createStatusTool(service),
        createControlTool(service),
        createReportTool(service),
        createSubtaskTool(service),
        createLearnTool(service),
    ];
}

import { EFFORT_LEVELS, isRecord } from './types.js';
import { validateGraph } from './graph.js';
import { safePath } from './verify.js';
import { defaultNodeBudget } from './ledger.js';
import { newNonce, nextAcceptanceId, packageId, stableId } from './ids.js';
import { effectiveGatePolicy, ensureGates, ensureLifecycle } from './lifecycle.js';
export class PlanEditError extends Error {
    status;
    code;
    constructor(message, status = 400, code = 'INVALID_EDIT') {
        super(message);
        this.name = 'PlanEditError';
        this.status = status;
        this.code = code;
    }
}
export const EDITABLE_STATES = ['draft', 'awaiting-confirm', 'awaiting-approval', 'paused', 'gate-pending'];
const WORKLOADS = ['small', 'medium', 'large'];
const TASK_KINDS = ['code', 'data', 'doc', 'analysis', 'mixed'];
const PRIORITIES = ['low', 'medium', 'high'];
const GATE_POLICIES = ['auto', 'notify', 'approve'];
const PHASE_KINDS = ['requirements', 'planning', 'design', 'implementation', 'testing', 'deployment', 'maintenance', 'review', 'custom'];
const FILE_LIKE = /[\/]|.[A-Za-z0-9]{1,8}$/;
function clone(value) {
    return JSON.parse(JSON.stringify(value));
}
function textOf(value) {
    return typeof value === 'string' ? value.trim() : '';
}
function isOneOf(value, options) {
    return typeof value === 'string' && options.includes(value);
}
function normalizeCheck(raw) {
    if (!isRecord(raw))
        return null;
    const kind = textOf(raw.kind);
    const path = textOf(raw.path);
    if (!path)
        return null;
    if (kind === 'file') {
        const minBytes = typeof raw.minBytes === 'number' && Number.isFinite(raw.minBytes) ? Math.max(0, Math.floor(raw.minBytes)) : undefined;
        return { kind: 'file', path, ...(minBytes !== undefined ? { minBytes } : {}) };
    }
    if (kind === 'contains' || kind === 'absent') {
        const text = typeof raw.text === 'string' ? raw.text : '';
        return { kind, path, text };
    }
    if (kind === 'chars' || kind === 'words' || kind === 'lines') {
        const min = typeof raw.min === 'number' && Number.isFinite(raw.min) ? Math.max(0, Math.floor(raw.min)) : 0;
        const maxValue = typeof raw.max === 'number' && Number.isFinite(raw.max) ? Math.max(min, Math.floor(raw.max)) : min;
        return { kind, path, min, max: maxValue };
    }
    if (kind === 'json_keys') {
        const keys = Array.isArray(raw.keys) ? raw.keys.map((item) => String(item)).filter(Boolean) : [];
        return { kind: 'json_keys', path, keys };
    }
    return null;
}
function parseAcceptance(raw, existingIds) {
    if (typeof raw === 'string') {
        const text = raw.trim();
        if (!text)
            throw new PlanEditError('验收标准文本不能为空');
        return { id: nextAcceptanceId(existingIds), text };
    }
    if (!isRecord(raw))
        throw new PlanEditError('验收标准必须是文本或对象');
    const text = textOf(raw.text) || '验收检查';
    const check = raw.check !== undefined ? normalizeCheck(raw.check) : null;
    if (raw.check !== undefined && !check)
        throw new PlanEditError('验收检查格式无效');
    const id = textOf(raw.id) || nextAcceptanceId(existingIds);
    return { id, text, ...(check ? { check } : {}) };
}
function parseChecklist(phaseId, raw) {
    if (!Array.isArray(raw))
        throw new PlanEditError('checklist 必须是数组');
    const items = [];
    raw.forEach((entry, index) => {
        if (typeof entry === 'string') {
            const text = entry.trim();
            if (text)
                items.push({ id: 'chk-' + phaseId + '-' + (index + 1), text, required: false, checked: false });
            return;
        }
        if (!isRecord(entry))
            throw new PlanEditError('checklist 条目格式无效');
        const text = textOf(entry.text);
        if (!text)
            throw new PlanEditError('checklist 条目缺少 text');
        items.push({
            id: textOf(entry.id) || 'chk-' + phaseId + '-' + (index + 1),
            text,
            required: entry.required === true,
            checked: entry.checked === true,
        });
    });
    return items;
}
function ensureRequiredPhaseIds(plan) {
    for (const node of plan.nodes) {
        if (!node.phaseId && plan.phases && plan.phases[0])
            node.phaseId = plan.phases[0].id;
    }
}
function nodeSnapshot(plan, op) {
    if (op.target === 'acceptance')
        return plan.nodes.find((node) => node.id === op.nodeId)?.acceptance;
    if (op.target === 'package' || op.target === 'lane' || op.target === 'task') {
        return plan.nodes.find((node) => node.id === op.id);
    }
    if (op.target === 'phase' || op.target === 'gate' || op.target === 'checklist') {
        return op.target === 'checklist' || op.target === 'gate'
            ? { phases: plan.phases, gates: plan.gates }
            : plan.phases?.find((phase) => phase.id === op.id);
    }
    if (op.target === 'requirement')
        return plan.requirements.find((item) => item.id === op.id) ?? plan.requirements;
    if (op.target === 'risk')
        return (plan.risks ?? []).find((item) => item.id === op.id) ?? plan.risks;
    if (op.target === 'budget')
        return plan.budget;
    if (op.target === 'plan')
        return { name: plan.name, task: plan.task, intent: plan.intent, qualityMode: plan.qualityMode, economyMode: plan.economyMode };
    return undefined;
}
function capture(plan, op) {
    const value = nodeSnapshot(plan, op);
    return value === undefined ? undefined : clone(value);
}
function nextPhaseId(plan) {
    let max = 0;
    for (const phase of plan.phases ?? []) {
        const match = /^phase-(\d+)$/.exec(phase.id);
        if (match?.[1])
            max = Math.max(max, Number(match[1]));
    }
    return 'phase-' + (max + 1);
}
function makeChecklistGateId(phaseId) {
    return 'gate-' + phaseId;
}
function ensureGateForPhase(plan, phaseId) {
    ensureGates(plan);
    const gates = plan.gates ?? [];
    if (!gates.some((gate) => gate.phaseId === phaseId)) {
        gates.push({ id: makeChecklistGateId(phaseId), phaseId, state: 'pending', decidedAt: null, decidedBy: null, feedback: null });
        plan.gates = gates;
    }
}
function newWorkNode(plan, value) {
    let max = 0;
    for (const node of plan.nodes) {
        const match = /^P(\d+)$/.exec(node.id);
        if (match?.[1])
            max = Math.max(max, Number(match[1]));
    }
    const id = packageId(max + 1);
    const title = textOf(value.title) || 'New task';
    const deliverable = textOf(value.deliverable) || ('out/' + id.toLowerCase().replace(/[^a-z0-9]+/gi, '-') + '.md');
    const acceptanceRaw = Array.isArray(value.acceptance) ? value.acceptance : [];
    const acceptanceIds = [];
    const acceptance = acceptanceRaw.map((item) => {
        const parsed = parseAcceptance(item, acceptanceIds);
        acceptanceIds.push(parsed.id);
        return parsed;
    });
    if (acceptance.length === 0 && FILE_LIKE.test(deliverable)) {
        acceptance.push({ id: 'A1', text: 'File exists and is non-empty: ' + deliverable, check: { kind: 'file', path: deliverable, minBytes: 10 } });
    }
    const effort = isOneOf(value.effort, EFFORT_LEVELS) ? value.effort : 'medium';
    const workload = isOneOf(value.workload, WORKLOADS) ? value.workload : 'medium';
    const taskKind = isOneOf(value.taskKind, TASK_KINDS) ? value.taskKind : 'doc';
    const phaseId = textOf(value.phaseId) && (plan.phases ?? []).some((phase) => phase.id === textOf(value.phaseId))
        ? textOf(value.phaseId)
        : (plan.phases?.[0]?.id ?? 'phase-1');
    const priority = isOneOf(value.priority, PRIORITIES) ? value.priority : undefined;
    return {
        id,
        kind: 'package',
        parentId: null,
        title,
        goal: textOf(value.goal) || title,
        inputs: Array.isArray(value.inputs) ? value.inputs.map((item) => String(item)) : [],
        deliverable,
        acceptance,
        quality: Array.isArray(value.quality) ? value.quality.map((item) => String(item)) : [],
        dependsOn: Array.isArray(value.dependsOn) ? value.dependsOn.map((item) => String(item)) : [],
        readOnly: value.readOnly === true,
        workload,
        taskKind,
        steps: Array.isArray(value.steps) ? value.steps.map((item) => String(item)) : [title],
        effort,
        effortReason: textOf(value.effortReason) || 'edited',
        effortSource: 'model',
        covers: Array.isArray(value.covers) ? value.covers.map((item) => String(item)) : [],
        budget: defaultNodeBudget(20_000),
        state: 'pending',
        attempts: 0,
        repairs: 0,
        startedAt: null,
        finishedAt: null,
        report: null,
        verify: null,
        failure: null,
        nonce: newNonce(),
        phaseId,
        ...(priority ? { priority } : {}),
    };
}
function requireNode(plan, id) {
    const node = plan.nodes.find((item) => item.id === id);
    if (!node)
        throw new PlanEditError('找不到任务节点：' + id);
    return node;
}
function updateNode(node, value) {
    if (node.state === 'running')
        throw new PlanEditError('节点正在执行，不能编辑：' + node.id, 423, 'NODE_RUNNING');
    if (typeof value.title === 'string')
        node.title = value.title.trim().slice(0, 60);
    if (typeof value.goal === 'string')
        node.goal = value.goal.trim();
    if (typeof value.deliverable === 'string')
        node.deliverable = value.deliverable.trim();
    if (typeof value.effort === 'string') {
        if (!isOneOf(value.effort, EFFORT_LEVELS))
            throw new PlanEditError('effort 必须是 low/medium/high/xhigh/max');
        node.effort = value.effort;
    }
    if (typeof value.effortReason === 'string')
        node.effortReason = value.effortReason;
    if (typeof value.readOnly === 'boolean')
        node.readOnly = value.readOnly;
    if (typeof value.workload === 'string') {
        if (!isOneOf(value.workload, WORKLOADS))
            throw new PlanEditError('workload 无效');
        node.workload = value.workload;
    }
    if (typeof value.taskKind === 'string') {
        if (!isOneOf(value.taskKind, TASK_KINDS))
            throw new PlanEditError('taskKind 无效');
        node.taskKind = value.taskKind;
    }
    if (typeof value.priority === 'string') {
        if (!isOneOf(value.priority, PRIORITIES))
            throw new PlanEditError('priority 无效');
        node.priority = value.priority;
    }
    if (typeof value.phaseId === 'string')
        node.phaseId = value.phaseId;
    if (Array.isArray(value.steps))
        node.steps = value.steps.map((item) => String(item));
    if (Array.isArray(value.covers))
        node.covers = value.covers.map((item) => String(item));
    if (Array.isArray(value.quality))
        node.quality = value.quality.map((item) => String(item));
    if (Array.isArray(value.inputs))
        node.inputs = value.inputs.map((item) => String(item));
    if (Array.isArray(value.dependsOn))
        node.dependsOn = value.dependsOn.map((item) => String(item));
    if (Array.isArray(value.acceptance)) {
        const ids = node.acceptance.map((item) => item.id);
        node.acceptance = value.acceptance.map((item) => {
            const parsed = parseAcceptance(item, ids);
            ids.push(parsed.id);
            return parsed;
        });
    }
}
function applyOne(plan, op) {
    if (!isRecord(op) || typeof op.target !== 'string' || typeof op.op !== 'string')
        throw new PlanEditError('edit op 格式无效');
    const value = op.value;
    if (op.target === 'plan') {
        if (op.op !== 'update' || !isRecord(value))
            throw new PlanEditError('plan 仅支持 update');
        if (typeof value.name === 'string')
            plan.name = value.name.trim().slice(0, 120);
        if (typeof value.task === 'string' && value.task.trim()) {
            plan.task = value.task.trim();
            plan.fingerprint = stableId(plan.task);
        }
        if (typeof value.intent === 'string')
            plan.intent = value.intent;
        if (isOneOf(value.qualityMode, ['quality', 'balanced', 'economy']))
            plan.qualityMode = value.qualityMode;
        if (typeof value.economyMode === 'boolean')
            plan.economyMode = value.economyMode;
        return;
    }
    if (op.target === 'budget') {
        if (op.op !== 'update' || !isRecord(value))
            throw new PlanEditError('budget 仅支持 update');
        const nums = [];
        for (const key of ['maxTokens', 'maxNodes', 'maxRequests', 'reserveTokens']) {
            if (typeof value[key] === 'number' && Number.isFinite(value[key]))
                nums.push([key, value[key]]);
        }
        for (const [key, num] of nums) {
            if (key === 'maxTokens')
                plan.budget.maxTokens = Math.max(2_000, Math.floor(num));
            if (key === 'reserveTokens')
                plan.budget.reserveTokens = Math.max(0, Math.floor(num));
            if (key === 'maxNodes')
                plan.budget.maxNodes = Math.max(1, Math.floor(num));
            if (key === 'maxRequests')
                plan.budget.maxRequests = Math.max(1, Math.floor(num));
        }
        if (plan.budget.reserveTokens > plan.budget.maxTokens)
            throw new PlanEditError('reserveTokens 不能大于 maxTokens');
        return;
    }
    if (op.target === 'requirement') {
        if (op.op === 'add') {
            if (!isRecord(value))
                throw new PlanEditError('requirement add 需要对象');
            const text = textOf(value.text);
            if (!text)
                throw new PlanEditError('requirement 缺少 text');
            let max = 0;
            for (const item of plan.requirements) {
                const m = /^R(\d+)$/.exec(item.id);
                if (m?.[1])
                    max = Math.max(max, Number(m[1]));
            }
            const id = textOf(value.id) || ('R' + (max + 1));
            if (plan.requirements.some((item) => item.id === id))
                throw new PlanEditError('requirement id 已存在：' + id);
            const source = isOneOf(value.source, ['user', 'answer', 'assumption']) ? value.source : 'user';
            plan.requirements.push({ id, text, source });
            return;
        }
        if (op.op === 'reorder') {
            if (!Array.isArray(value))
                throw new PlanEditError('requirement reorder 需要 id 数组');
            const order = value.map(String);
            const map = new Map(plan.requirements.map((item) => [item.id, item]));
            if (order.length !== map.size || order.some((id) => !map.has(id)))
                throw new PlanEditError('requirement reorder id 不匹配');
            plan.requirements = order.map((id) => map.get(id));
            return;
        }
        const id = textOf(op.id);
        const index = plan.requirements.findIndex((item) => item.id === id);
        if (index < 0)
            throw new PlanEditError('找不到 requirement：' + id);
        if (op.op === 'remove') {
            plan.requirements.splice(index, 1);
            for (const node of plan.nodes) {
                if (node.covers)
                    node.covers = node.covers.filter((cover) => cover !== id);
            }
            return;
        }
        if (op.op === 'update') {
            if (!isRecord(value))
                throw new PlanEditError('requirement update 需要对象');
            if (typeof value.text === 'string' && value.text.trim())
                plan.requirements[index].text = value.text.trim();
            if (typeof value.source === 'string' && isOneOf(value.source, ['user', 'answer', 'assumption']))
                plan.requirements[index].source = value.source;
            return;
        }
        throw new PlanEditError('不支持的 requirement op');
    }
    if (op.target === 'package' || op.target === 'lane' || op.target === 'task') {
        if (op.op === 'add') {
            if (op.target === 'lane')
                throw new PlanEditError('新增车道暂不支持；请编辑现有车道');
            if (!isRecord(value))
                throw new PlanEditError('add 需要节点对象');
            const node = newWorkNode(plan, value);
            plan.nodes.push(node);
            return;
        }
        if (op.op === 'reorder') {
            if (!Array.isArray(value))
                throw new PlanEditError('task reorder 需要 id 数组');
            const order = value.map(String);
            const ids = new Set(plan.nodes.map((node) => node.id));
            if (order.some((id) => !ids.has(id)))
                throw new PlanEditError('task reorder 含未知 id');
            const selected = new Set(order);
            const listed = order.map((id) => plan.nodes.find((node) => node.id === id));
            const rest = plan.nodes.filter((node) => !selected.has(node.id));
            plan.nodes = [...listed, ...rest];
            return;
        }
        const id = textOf(op.id);
        if (!id)
            throw new PlanEditError('缺少节点 id');
        const index = plan.nodes.findIndex((node) => node.id === id);
        if (index < 0)
            throw new PlanEditError('找不到节点：' + id);
        const node = plan.nodes[index];
        if (op.target === 'package' && node.kind !== 'package')
            throw new PlanEditError('目标不是 package：' + id);
        if (op.target === 'lane' && node.kind !== 'lane')
            throw new PlanEditError('目标不是 lane：' + id);
        if (op.op === 'remove') {
            if (node.state === 'running')
                throw new PlanEditError('节点正在执行，不能删除：' + id, 423, 'NODE_RUNNING');
            const removeIds = new Set([id]);
            if (node.kind === 'package') {
                for (const child of plan.nodes) {
                    if (child.parentId === id)
                        removeIds.add(child.id);
                }
            }
            plan.nodes = plan.nodes.filter((item) => !removeIds.has(item.id));
            for (const item of plan.nodes) {
                item.dependsOn = item.dependsOn.filter((dep) => !removeIds.has(dep));
                if (item.laneIds)
                    item.laneIds = item.laneIds.filter((dep) => !removeIds.has(dep));
            }
            return;
        }
        if (op.op === 'update') {
            if (!isRecord(value))
                throw new PlanEditError('节点 update 需要对象');
            updateNode(node, value);
            return;
        }
        throw new PlanEditError('不支持的节点 op');
    }
    if (op.target === 'acceptance') {
        const nodeId = textOf(op.nodeId) || textOf(op.id)?.split(':')[0];
        if (!nodeId)
            throw new PlanEditError('acceptance 需要 nodeId');
        const node = requireNode(plan, nodeId);
        if (op.op === 'add') {
            const id = textOf(op.id) || nextAcceptanceId(node.acceptance.map((item) => item.id));
            if (node.acceptance.some((item) => item.id === id))
                throw new PlanEditError('acceptance id 已存在');
            const parsed = parseAcceptance(value, node.acceptance.map((item) => item.id));
            parsed.id = id;
            node.acceptance.push(parsed);
            return;
        }
        if (op.op === 'reorder') {
            if (!Array.isArray(value))
                throw new PlanEditError('acceptance reorder 需要 id 数组');
            const order = value.map(String);
            const map = new Map(node.acceptance.map((item) => [item.id, item]));
            if (order.length !== map.size || order.some((id) => !map.has(id)))
                throw new PlanEditError('acceptance reorder id 不匹配');
            node.acceptance = order.map((id) => map.get(id));
            return;
        }
        const accId = textOf(op.id);
        const idx = node.acceptance.findIndex((item) => item.id === accId);
        if (idx < 0)
            throw new PlanEditError('找不到 acceptance：' + accId);
        if (op.op === 'remove') {
            node.acceptance.splice(idx, 1);
            return;
        }
        if (op.op === 'update') {
            if (!isRecord(value))
                throw new PlanEditError('acceptance update 需要对象');
            const current = node.acceptance[idx];
            const text = typeof value.text === 'string' && value.text.trim() ? value.text.trim() : current.text;
            const check = value.check === undefined ? current.check : normalizeCheck(value.check) ?? undefined;
            if (value.check !== undefined && !check)
                throw new PlanEditError('验收检查格式无效');
            node.acceptance[idx] = { id: current.id, text, ...(check ? { check } : {}) };
            return;
        }
        throw new PlanEditError('不支持的 acceptance op');
    }
    if (op.target === 'phase' || op.target === 'gate' || op.target === 'checklist') {
        if (!Array.isArray(plan.phases))
            plan.phases = [];
        if (op.op === 'add' && op.target === 'phase') {
            if (!isRecord(value))
                throw new PlanEditError('phase add 需要对象');
            const id = textOf(value.id) || nextPhaseId(plan);
            if (plan.phases.some((phase) => phase.id === id))
                throw new PlanEditError('phase id 已存在：' + id);
            const kind = isOneOf(value.kind, PHASE_KINDS) ? value.kind : 'custom';
            const name = textOf(value.name) || id;
            const exitGate = isOneOf(value.exitGate, GATE_POLICIES) ? value.exitGate : 'auto';
            const checklist = value.checklist !== undefined ? parseChecklist(id, value.checklist) : [];
            plan.phases.push({ id, kind, name, exitGate, checklist });
            ensureGateForPhase(plan, id);
            return;
        }
        if (op.op === 'reorder' && op.target === 'phase') {
            if (!Array.isArray(value))
                throw new PlanEditError('phase reorder 需要 id 数组');
            const order = value.map(String);
            const map = new Map(plan.phases.map((phase) => [phase.id, phase]));
            if (order.length !== map.size || order.some((id) => !map.has(id)))
                throw new PlanEditError('phase reorder id 不匹配');
            plan.phases = order.map((id) => map.get(id));
            return;
        }
        let phaseId = '';
        if (op.target === 'phase')
            phaseId = textOf(op.id);
        else {
            const gate = (plan.gates ?? []).find((item) => item.id === textOf(op.id)) ?? (plan.gates ?? []).find((item) => item.phaseId === textOf(op.id));
            phaseId = gate?.phaseId ?? textOf(op.id);
        }
        const phase = plan.phases.find((item) => item.id === phaseId);
        if (!phase)
            throw new PlanEditError('找不到 phase/gate：' + textOf(op.id));
        if (op.op === 'remove' && op.target === 'phase') {
            if (plan.phases.length <= 1)
                throw new PlanEditError('至少保留一个 phase');
            const index = plan.phases.findIndex((item) => item.id === phase.id);
            const fallback = plan.phases[index - 1] ?? plan.phases[index + 1];
            for (const node of plan.nodes) {
                if (node.phaseId === phase.id)
                    node.phaseId = fallback?.id ?? plan.phases[0].id;
            }
            plan.phases = plan.phases.filter((item) => item.id !== phase.id);
            plan.gates = (plan.gates ?? []).filter((gate) => gate.phaseId !== phase.id);
            if (plan.pendingPhaseGateId && !(plan.gates ?? []).some((gate) => gate.id === plan.pendingPhaseGateId))
                delete plan.pendingPhaseGateId;
            return;
        }
        if (op.op !== 'update' && op.target === 'phase')
            throw new PlanEditError('phase 仅支持 update/add/remove/reorder');
        if (op.op === 'remove')
            throw new PlanEditError('gate 不支持 remove');
        if (!isRecord(value))
            throw new PlanEditError('phase/gate update 需要对象');
        if (op.target === 'checklist') {
            phase.checklist = Array.isArray(value) ? parseChecklist(phase.id, value) : Array.isArray(value.checklist) ? parseChecklist(phase.id, value.checklist) : phase.checklist;
            return;
        }
        if (typeof value.name === 'string' && value.name.trim() && op.target === 'phase')
            phase.name = value.name.trim();
        if (isOneOf(value.kind, PHASE_KINDS) && op.target === 'phase')
            phase.kind = value.kind;
        if (isOneOf(value.exitGate, GATE_POLICIES))
            phase.exitGate = value.exitGate;
        if (value.checklist !== undefined)
            phase.checklist = parseChecklist(phase.id, value.checklist);
        return;
    }
    if (op.target === 'risk') {
        if (!Array.isArray(plan.risks))
            plan.risks = [];
        if (op.op === 'add') {
            if (!isRecord(value))
                throw new PlanEditError('risk add 需要对象');
            const text = textOf(value.text);
            if (!text)
                throw new PlanEditError('risk 缺少 text');
            let max = 0;
            for (const item of plan.risks) {
                const m = /^K(\d+)$/.exec(item.id);
                if (m?.[1])
                    max = Math.max(max, Number(m[1]));
            }
            const id = textOf(value.id) || ('K' + (max + 1));
            if (plan.risks.some((item) => item.id === id))
                throw new PlanEditError('risk id 已存在：' + id);
            const severity = isOneOf(value.severity, ['low', 'medium', 'high']) ? value.severity : 'medium';
            plan.risks.push({ id, text, severity });
            return;
        }
        if (op.op === 'reorder') {
            if (!Array.isArray(value))
                throw new PlanEditError('risk reorder 需要 id 数组');
            const order = value.map(String);
            const map = new Map(plan.risks.map((item) => [item.id, item]));
            if (order.length !== map.size || order.some((id) => !map.has(id)))
                throw new PlanEditError('risk reorder id 不匹配');
            plan.risks = order.map((id) => map.get(id));
            return;
        }
        const id = textOf(op.id);
        const idx = plan.risks.findIndex((item) => item.id === id);
        if (idx < 0)
            throw new PlanEditError('找不到 risk：' + id);
        if (op.op === 'remove') {
            plan.risks.splice(idx, 1);
            return;
        }
        if (op.op === 'update') {
            if (!isRecord(value))
                throw new PlanEditError('risk update 需要对象');
            if (typeof value.text === 'string' && value.text.trim())
                plan.risks[idx].text = value.text.trim();
            if (isOneOf(value.severity, ['low', 'medium', 'high']))
                plan.risks[idx].severity = value.severity;
            return;
        }
        throw new PlanEditError('不支持的 risk op');
    }
    throw new PlanEditError('不支持的 edit target：' + String(op.target));
}
function validateEditedPlan(plan) {
    const problems = validateGraph(plan.nodes);
    if (problems.length > 0)
        throw new PlanEditError(problems.map((item) => item.message).join('；'), 400, 'INVALID_GRAPH');
    ensureRequiredPhaseIds(plan);
    const phaseIds = new Set((plan.phases ?? []).map((phase) => phase.id));
    for (const node of plan.nodes) {
        if (!node.phaseId || !phaseIds.has(node.phaseId))
            throw new PlanEditError('节点 ' + node.id + ' 的 phaseId 无效');
    }
    const reqIds = new Set(plan.requirements.map((item) => item.id));
    for (const node of plan.nodes) {
        for (const cover of node.covers ?? []) {
            if (!reqIds.has(cover))
                throw new PlanEditError('节点 ' + node.id + ' 覆盖了不存在的需求 ' + cover);
        }
    }
    for (const req of plan.requirements) {
        const covered = plan.nodes.some((node) => node.kind !== 'merge' && (node.covers ?? []).includes(req.id));
        if (!covered)
            throw new PlanEditError('需求 ' + req.id + ' 没有被任何任务覆盖');
    }
    const cwd = plan.cwd || process.cwd();
    for (const node of plan.nodes) {
        if (FILE_LIKE.test(node.deliverable) && safePath(cwd, node.deliverable) === null) {
            throw new PlanEditError('节点 ' + node.id + ' 的产物路径越界：' + node.deliverable);
        }
        for (const acceptance of node.acceptance) {
            const check = acceptance.check;
            if (!check)
                continue;
            if (safePath(cwd, check.path) === null) {
                throw new PlanEditError('节点 ' + node.id + ' 的验收路径越界：' + check.path);
            }
        }
        if (node.readOnly && node.acceptance.some((item) => item.check?.kind === 'file')) {
            throw new PlanEditError('只读节点不能使用文件验收检查：' + node.id);
        }
    }
    if (plan.budget.maxNodes < plan.nodes.length)
        throw new PlanEditError('maxNodes 不能小于当前节点数 ' + plan.nodes.length);
    if (plan.budget.maxRequests < 1)
        throw new PlanEditError('maxRequests 必须大于 0');
    if (plan.budget.reserveTokens > plan.budget.maxTokens)
        throw new PlanEditError('reserveTokens 不能大于 maxTokens');
    for (const phase of plan.phases ?? []) {
        ensureGateForPhase(plan, phase.id);
    }
    for (const gate of plan.gates ?? []) {
        if (!phaseIds.has(gate.phaseId))
            throw new PlanEditError('门控 ' + gate.id + ' 指向不存在的阶段');
    }
    for (const node of plan.nodes) {
        if (node.readOnly && FILE_LIKE.test(node.deliverable)) {
            node.readOnly = false;
            plan.notes.push(node.id + ' 继承文件交付，已改为可写');
        }
    }
}
export function applyEditOps(base, ops, actor) {
    if (!Array.isArray(ops) || ops.length === 0)
        throw new PlanEditError('edits 不能为空');
    const plan = clone(base);
    const changes = [];
    for (const op of ops) {
        const before = capture(plan, op);
        applyOne(plan, op);
        const after = capture(plan, op);
        changes.push({
            target: op.target,
            ...(op.id ? { id: op.id } : {}),
            op: op.op,
            ...(before !== undefined ? { before } : {}),
            ...(after !== undefined ? { after } : {}),
        });
    }
    ensureLifecycle(plan);
    const currentRevision = typeof plan.revision === 'number' && Number.isFinite(plan.revision) ? plan.revision : 1;
    plan.revision = currentRevision + 1;
    plan.updatedAt = Date.now();
    validateEditedPlan(plan);
    const record = {
        at: Date.now(),
        actor,
        revision: plan.revision,
        summary: 'Edited ' + ops.length + ' item(s)',
        changes,
    };
    plan.changeLog = [...(plan.changeLog ?? []), record].slice(-100);
    return { plan, record };
}

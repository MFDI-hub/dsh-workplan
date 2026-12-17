// 11.3.0 proactive report-in and evidence protocol + anti-wandering token-saving discipline:
//   - Shared parseChildReportRecord used by both the "proactive report tool dsh_workplan_report" and the "trailing JSON fallback";
//   - Explicitly requires subagents to proactively call dsh_workplan_report(action="done", ...) when finished,
//     never send_message to bother the main agent, achieving a true manager/subordinate closed loop.
import { isRecord, textOf } from './types.js';
import { extractJson } from './planner.js';
export const REPORT_SCHEMA = {
    type: 'object',
    properties: {
        status: { type: 'string', enum: ['done', 'blocked', 'partial'] },
        summary: { type: 'string' },
        checks: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    id: { type: 'string' },
                    result: { type: 'string', enum: ['pass', 'fail', 'unverified'] },
                    evidence: { type: 'string' },
                },
                required: ['id', 'result', 'evidence'],
            },
        },
        artifacts: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    path: { type: 'string' },
                    bytes: { type: 'number' },
                    sha256: { type: 'string' },
                },
                required: ['path'],
            },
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
                required: ['cmd', 'exit', 'source'],
            },
        },
        facts: { type: 'object', additionalProperties: { type: 'string' } },
        openQuestions: { type: 'array', items: { type: 'string' } },
        nonce: { type: 'string' },
        question: { type: 'string' },
        options: { type: 'array', items: { type: 'string' } },
    },
    required: ['status', 'summary', 'checks', 'artifacts', 'nonce'],
};
const CAP = {
    checkId: 20,
    openQuestions: 12,
    options: 6,
    summary: 2_000,
    cmd: 500,
    factKey: 80,
    factValue: 500,
    facts: 40,
};
function asStatus(value) {
    return value === 'done' || value === 'blocked' || value === 'partial' ? value : null;
}
function asCheck(value) {
    if (!isRecord(value))
        return null;
    const id = textOf(value.id).slice(0, CAP.checkId);
    const result = value.result;
    if (!id)
        return null;
    if (result !== 'pass' && result !== 'fail' && result !== 'unverified')
        return null;
    return {
        id,
        criterion: textOf(value.criterion ?? value.text),
        result: result,
        evidence: textOf(value.evidence),
    };
}
function asArtifact(value) {
    if (typeof value === 'string') {
        const path = textOf(value);
        return path ? { path, bytes: null, sha256: null } : null;
    }
    if (!isRecord(value))
        return null;
    const path = textOf(value.path);
    if (!path)
        return null;
    const bytes = typeof value.bytes === 'number' && Number.isFinite(value.bytes)
        ? Math.max(0, Math.floor(value.bytes))
        : null;
    const sha = textOf(value.sha256);
    return { path, bytes, sha256: sha.length > 0 ? sha : null };
}
function asCommand(value) {
    if (!isRecord(value))
        return null;
    const cmd = textOf(value.cmd);
    if (!cmd)
        return null;
    const exit = typeof value.exit === 'number' && Number.isFinite(value.exit) ? Math.floor(value.exit) : null;
    const source = value.source === 'executed' ? 'executed' : 'self';
    const output = textOf(value.output);
    return { cmd: cmd.slice(0, CAP.cmd), exit, source, outputTail: output.length > 0 ? output : null };
}
function asFacts(value) {
    if (!isRecord(value))
        return undefined;
    const facts = {};
    let count = 0;
    for (const [key, raw] of Object.entries(value)) {
        if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean')
            continue;
        facts[key.slice(0, CAP.factKey)] = String(raw).slice(0, CAP.factValue);
        count += 1;
        if (count >= CAP.facts)
            break;
    }
    return Object.keys(facts).length > 0 ? facts : undefined;
}
function asStringList(value, limit) {
    if (!Array.isArray(value))
        return [];
    const result = [];
    for (const item of value) {
        const text = textOf(item);
        if (text.length === 0)
            continue;
        result.push(text);
        if (result.length >= limit)
            break;
    }
    return result;
}
/** Shared parser for the submission object (used by both the dsh_workplan_report tool arguments and the text JSON fallback) */
export function parseChildReportRecord(raw, nonce) {
    const received = textOf(raw.nonce);
    if (!received)
        return { ok: false, report: null, error: 'Submission is missing nonce (evidence token)' };
    if (received !== nonce) {
        return { ok: false, report: null, error: `Submission nonce mismatch (received ${received.slice(0, 12)})` };
    }
    const status = asStatus(raw.status);
    if (!status)
        return { ok: false, report: null, error: 'Submission status must be done/blocked/partial' };
    const checks = [];
    if (Array.isArray(raw.checks)) {
        for (const item of raw.checks) {
            const check = asCheck(item);
            if (check)
                checks.push(check);
        }
    }
    const artifacts = [];
    if (Array.isArray(raw.artifacts)) {
        for (const item of raw.artifacts) {
            const artifact = asArtifact(item);
            if (artifact)
                artifacts.push(artifact);
        }
    }
    const commands = [];
    if (Array.isArray(raw.commands)) {
        for (const item of raw.commands) {
            const command = asCommand(item);
            if (command)
                commands.push(command);
        }
    }
    const facts = asFacts(raw.facts);
    const report = {
        status,
        summary: textOf(raw.summary).slice(0, CAP.summary),
        checks,
        artifacts,
        commands,
        openQuestions: asStringList(raw.openQuestions, CAP.openQuestions),
        question: textOf(raw.question) || null,
        options: asStringList(raw.options, CAP.options),
        ...(facts ? { facts } : {}),
    };
    return { ok: true, report };
}
export function parseChildReport(text, nonce) {
    const json = extractJson(text);
    if (!json)
        return { ok: false, report: null, error: 'No JSON report found in the submission' };
    let raw;
    try {
        raw = JSON.parse(json);
    }
    catch (error) {
        return { ok: false, report: null, error: `Failed to parse submission JSON: ${error instanceof Error ? error.message : String(error)}` };
    }
    if (!isRecord(raw))
        return { ok: false, report: null, error: 'Submission JSON root must be an object' };
    return parseChildReportRecord(raw, nonce);
}
export function reportProtocol(node) {
    return [
        '[Proactive Report-In and Submission Protocol (mandatory)]',
        `1) When the work is done, you must proactively call the dsh_workplan_report tool (action="done", nonce="${node.nonce}") to formally submit to the plugin for acceptance!`,
        '   The tool runs machine verification on the spot: if it returns accepted:false with a list of gaps, fill them right here in this conversation and call dsh_workplan_report(action="done") again to resubmit; once it returns accepted:true, output a one-sentence closing line and finish.',
        '2) Do not call send_message to message the main agent (lead); on a hard blocker, call dsh_workplan_report(action="blocked") instead.',
        '3) Also append a brief submission JSON (no Markdown fences) at the end of your final text reply; if the tool has already accepted it, you may directly append the same JSON or just a one-sentence closing:',
        `{"status":"done|blocked|partial","summary":"one sentence","checks":[{"id":"A1","result":"pass|fail|unverified","evidence":"verifiable evidence"}],"artifacts":[{"path":"relative/path"}],"commands":[{"cmd":"command actually run","exit":0,"source":"self|executed"}],"facts":{"key":"value"},"openQuestions":[],"nonce":"${node.nonce}","question":null,"options":[]}`,
        '4) Never fabricate files, numbers, or command output; read-only tasks must not write files; writable tasks may change only the artifacts declared for this task.',
    ].join('\n');
}
export function buildNodeBrief(node, gaps, attempt, extra) {
    const lines = [];
    lines.push(`[Your Subtask] ${node.id} ${node.title}`);
    lines.push('[Goal]');
    lines.push(node.goal);
    if (node.steps.length > 0) {
        lines.push('[Suggested Steps (follow them, do not skip steps)]');
        lines.push(...node.steps.map((step, index) => `${index + 1}. ${step}`));
    }
    lines.push('[Primary Artifact]');
    lines.push(node.deliverable);
    if (node.covers && node.covers.length > 0) {
        lines.push(`[Requirements That Must Be Covered] ${node.covers.join(', ')}`);
    }
    if (node.inputs.length > 0) {
        lines.push('[Inputs]');
        lines.push(...node.inputs.slice(0, 12));
    }
    lines.push('[Acceptance Criteria (respond to every item; omit none)]');
    lines.push(...node.acceptance.map((item) => {
        const check = item.check ? `[Machine-checked: ${describeCheck(item.check)}]` : '[Human/judge-verified]';
        return `${item.id} ${item.text} ${check}`;
    }));
    if (node.quality.length > 0) {
        lines.push('[Quality Requirements]');
        lines.push(...node.quality.slice(0, 8));
    }
    lines.push('[Discipline]');
    lines.push(node.readOnly ? 'Read-only: do not create, modify, or delete any file; you may only read and search.' : 'Writable: change only the artifacts declared for this task; do not touch unrelated files.');
    if (!node.readOnly) {
        lines.push('Write to disk before reporting: put the full content into the artifact file, then submit a short summary with dsh_workplan_report; do not stuff long content into summary.');
    }
    lines.push('Save tokens and avoid wandering: read only files directly relevant to this node; do not scan unrelated historical directories or files; do not read the same file twice; do not run commands unrelated to acceptance; aim to write to disk within 3–8 steps and immediately call dsh_workplan_report to submit.');
    lines.push('Avoid truncation: keep the final reply under 800 characters.');
    if (gaps.length > 0) {
        lines.push(`[Gaps From the Previous Round (attempt ${attempt}; must be fixed)]`);
        lines.push(...gaps.slice(0, 8));
        if (gaps.some((gap) => /max-tokens|截断|输出过长/.test(gap))) {
            lines.push('The previous round was truncated because the output was too long: this time write a minimal viable version to disk first, then call dsh_workplan_report to submit.');
        }
    }
    if (extra && extra.trim().length > 0)
        lines.push('', extra.trim().slice(0, 4_000));
    lines.push('', reportProtocol(node));
    return lines.join('\n');
}
function describeCheck(check) {
    switch (check.kind) {
        case 'file':
            return `${check.path} exists and is at least ${check.minBytes ?? 1} bytes`;
        case 'contains':
            return `${check.path} contains "${check.text.slice(0, 60)}"`;
        case 'absent':
            return `${check.path} does not contain "${check.text.slice(0, 60)}"`;
        case 'chars':
            return `CJK character count of ${check.path} is between ${check.min}-${check.max}`;
        case 'words':
            return `English word count of ${check.path} is between ${check.min}-${check.max}`;
        case 'lines':
            return `Non-empty line count of ${check.path} is between ${check.min}-${check.max}`;
        case 'json_keys':
            return `${check.path} is JSON and contains top-level keys ${check.keys.join(', ')}`;
        default:
            return 'Machine check';
    }
}

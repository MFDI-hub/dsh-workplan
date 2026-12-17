// 11.4.0 Adaptive planner:
//   1) The fixed static prompt sits first (maximizes the LLM KV Cache prefix hit rate and saves many tokens);
//   2) General intelligent fine-grained decomposition: not tied to any domain, covering arbitrary complex tasks such as code, research, data, and documents;
//   3) Strengthens explicit data-flow and dependency wiring, and works with the underlying automatic topology compiler to completely eliminate assembly racing ahead.
import { EFFORT_LEVELS, MAX_LANES, MAX_PACKAGES, TASK_KINDS, WORKLOADS, isRecord, numOf, oneOf, textOf } from './types.js';
const LIMITS = {
    packages: MAX_PACKAGES,
    lanes: MAX_LANES,
    acceptance: 8,
    inputs: 10,
    quality: 6,
    steps: 8,
    covers: 20,
    requirements: 40,
    assumptions: 6,
    questions: 3,
    questionOptions: 5,
    intent: 300,
    questionText: 300,
    effortWhy: 160,
};
const DEFAULT_TASK_KIND = 'mixed';
const FILE_LIKE = /[\\/]|\.[A-Za-z0-9]{1,8}$/;
const UNSAFE_PATH = /^(?:\/|[A-Za-z]:[\\/]|~)|(?:^|[\\/])\.\.(?:[\\/]|$)/;
/* ───────────────────────── JSON extraction ───────────────────────── */
export function extractJson(text) {
    const source = String(text ?? '');
    let bestStart = -1;
    let bestEnd = -1;
    for (let start = 0; start < source.length; start += 1) {
        const opener = source[start];
        if (opener !== '{' && opener !== '[')
            continue;
        const closers = [opener === '{' ? '}' : ']'];
        let inString = false;
        let escaped = false;
        for (let index = start + 1; index < source.length; index += 1) {
            const char = source[index];
            if (inString) {
                if (escaped)
                    escaped = false;
                else if (char === '\\')
                    escaped = true;
                else if (char === '"')
                    inString = false;
                continue;
            }
            if (char === '"') {
                inString = true;
                continue;
            }
            if (char === '{') {
                closers.push('}');
                continue;
            }
            if (char === '[') {
                closers.push(']');
                continue;
            }
            if (char === '}' || char === ']') {
                if (closers[closers.length - 1] !== char)
                    break;
                closers.pop();
                if (closers.length === 0) {
                    if (index > bestEnd) {
                        bestStart = start;
                        bestEnd = index;
                    }
                    break;
                }
            }
        }
    }
    return bestEnd >= 0 ? source.slice(bestStart, bestEnd + 1) : null;
}
/* ───────────────────────── Pre-flight checks ───────────────────────── */
function pad2(value) {
    return String(value).padStart(2, '0');
}
function ymd(year, month, day) {
    return `${year}-${pad2(month)}-${pad2(day)}`;
}
function utcDay(year, month, day) {
    return Date.UTC(year, month - 1, day);
}
function mentionsOf(source, fallbackYear) {
    const dates = [];
    const full = /(\d{4})\s*[年\-/]\s*(\d{1,2})\s*[月\-/]\s*(\d{1,2})\s*日?/g;
    for (const match of source.matchAll(full)) {
        dates.push({ y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) });
    }
    if (dates.length > 0)
        return dates;
    const short = /(\d{1,2})\s*月\s*(\d{1,2})\s*日/g;
    for (const match of source.matchAll(short)) {
        dates.push({ y: fallbackYear, m: Number(match[1]), d: Number(match[2]) });
    }
    return dates;
}
export function preflightQuestions(task, now = Date.now()) {
    const source = String(task ?? '');
    if (!source.trim())
        return [];
    const today = new Date(now);
    const todayText = ymd(today.getFullYear(), today.getMonth() + 1, today.getDate());
    const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const rawDates = mentionsOf(source, today.getFullYear());
    const valid = rawDates.filter((item) => item.m >= 1 && item.m <= 12 && item.d >= 1 && item.d <= 31);
    if (valid.length === 0)
        return [];
    const future = valid.filter((item) => utcDay(item.y, item.m, item.d) > todayUtc);
    if (future.length === 0)
        return [];
    if (/(?:已发生|已收盘|真实数据|不要预测|无需预测|already happened|already closed|actual data|real data|do not forecast|do not predict|no forecast|no prediction)/i.test(source))
        return [];
    const sorted = [...valid].sort((left, right) => utcDay(left.y, left.m, left.d) - utcDay(right.y, right.m, right.d));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const start = ymd(first.y, first.m, first.d);
    const end = ymd(last.y, last.m, last.d);
    const questions = [];
    const explicitlyForecast = /(?:预测|预判|展望|推演|走势|forecast|predict|projection|outlook|trend|scenario)/i.test(source);
    if (!explicitlyForecast) {
        questions.push({
            id: 'preflight_future_route',
            question: `Some of the dates you gave are still in the future (today is ${todayText}; range ${start} to ${end}), and those days have no real data yet. How would you like to handle them?`,
            options: ['Base them on forecasts/projections', 'Handle only data that has already occurred', 'Both'],
            default: 'Base them on forecasts/projections',
        });
    }
    if (explicitlyForecast) {
        questions.push({
            id: 'preflight_forecast_depth',
            question: 'If forecasting, how detailed should each day be?',
            options: ['List multiple possibilities with probabilities (recommended)', 'Give only the single most likely trajectory'],
            default: 'List multiple possibilities with probabilities (recommended)',
        });
    }
    return questions;
}
/* ───────────────────────── Prompts (static prefix first to hit the KV Cache) ───────────────────────── */
function currentTimeText() {
    try {
        return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'full', timeStyle: 'short' }).format(new Date());
    }
    catch {
        return new Date().toISOString();
    }
}
export const PLANNER_PROMPT = [
    'You are a general-purpose intelligent Task Planner. First understand the essence of the task and the final real deliverables, enumerate every hard requirement, then split the work by real dependencies and independent artifacts into work units that are "highly cohesive, independently machine-verifiable, maximally parallelizable, and free of bureaucratic fluff". Output only one compact JSON object; no explanation and no Markdown fences.',
    'Output structure (keys are fixed; do not change them):',
    '{"intent":"one sentence describing the final purpose","requirements":[{"id":"R1","text":"hard requirement from the source text"}],"assumptions":["engineering defaults not worth asking about"],"questions":[{"id":"q1","question":"question whose answer would change the outcome","options":["Option 1","Option 2"],"default":"default value"}],"packages":[{"title":"≤20 chars","goal":"single goal","deliverable":"real artifact path (e.g. src/a.ts, out/report.md)","readOnly":false,"taskKind":"code|data|doc|analysis|mixed","workload":"small|medium|large","difficulty":1,"effort":"low|medium|high|xhigh|max","effortWhy":"reason for the tier choice, ≤25 chars","covers":["R1"],"mergeCovers":[],"inputs":["upstream input"],"acceptance":[{"text":"definition of done","check":{"kind":"file","path":"out/report.md","minBytes":1}}],"quality":["core quality requirement"],"steps":["key action 1","key action 2"],"dependsOn":[],"lanes":[]}]}',
    'Hard rules:',
    '1) Packages map directly to real deliverables or genuinely necessary upstream research/build/acceptance stages (1-16), compact and concise. Never invent bureaucratic meta-document packages the task text did not ask for (such as a separate "read the requirements baseline", "write workplan.json", or "write req1-evidence.md for each requirement"). If the user named specific target files, the deliverable of the package and its lanes must be exactly those real files.',
    '2) Decompose and parallelize as finely as possible: whenever a package contains genuinely independent, parallelizable slices that do not depend on each other (different dimensions/sources/modules/files/chapters/batches/test sets/scenarios), split it into 2-8 lanes; each lane is responsible only for its own independent slice, with a clear title/goal/deliverable/acceptance/covers/effort (likewise concise to save output tokens).',
    '3) Each lane produces only its own independent slice; the parent package deliverable is the final artifact, automatically assembled or verified by the merge. A parent package requirement must either be covered by a lane\'s covers or placed in mergeCovers.',
    '4) requirements must completely cover every hard requirement in the source text and in the user\'s confirmed answers, with nothing omitted; do not duplicate ids or invent requirements not mentioned in the source.',
    '5) acceptance should use machine-verifiable checks whenever possible (file/contains/absent/chars/words/lines/json_keys), with paths relative to the working directory; absolute paths and .. are forbidden, as are shell commands; omit check only for purely subjective/semantic requirements.',
    '6) Whenever a node writes files, deliverable must be a relative file path and readOnly=false; only purely read-only research may set readOnly=true (and must not declare file writes).',
    '7) effort (five reasoning tiers) and difficulty (1-5) must be judged independently for each item by its true intellectual complexity; never fill every item with the same tier:',
    '   - difficulty=1-2 → effort="low": calendar checks, single-source lookups, format conversion, fixed constants/sample data/config/directory listings/template generation, pure mechanical copying; such simple mechanical subtasks must use difficulty=1 or 2 with effort="low", never mislabeled as 3/medium;',
    '   - difficulty=2-3 → effort="medium": routine multi-step organization, ordinary script/document writing, standard rendering/export, running regular builds and unit tests;',
    '   - difficulty=3-4 → effort="high": multi-source cross-checking analysis, coding core business logic/algorithm modules with boundary tests, multi-constraint copy integration;',
    '   - difficulty=4-5 → effort="xhigh": strongly uncertain multi-scenario projection, complex cross-domain synthesis, hard defect investigation;',
    '   - difficulty=5 → effort="max": truly irreversible high-consequence actions (production release/destructive migration/security audit) or core decisions that are extremely hard to review.',
    '8) Write 2-4 short, concrete steps (no long essays); if a package was not split into lanes, do not mention "merge lanes" in steps.',
    '9) Never omit dependency edges: whenever a later package or lane consumes a file produced by an earlier package (or relies on an upstream conclusion), state the earlier 1-based indices in dependsOn / dependsOnLanes (e.g. "dependsOn":[1] or [1,2]); for tasks with a clear sequence, never leave all packages with empty []. If the user asks to "start completely from scratch and not reference old files", all upstream collection/processing packages must be chained to the final delivery package through inputs and dependsOn. Cycles and forward dependencies are forbidden.',
    '10) Ask only when the answer would materially change the final content (at most 3); if the task requirements are clear or ordinary engineering defaults apply, questions must be []. Never ask defensive filler questions (e.g. "how to handle build/test failure", "should code be changed if there is a conflict", "what is the default language", "where is the working directory").',
    '11) For English tasks, write text fields in English and keep JSON keys unchanged.',
    '12) Your entire reply must be exactly one valid JSON object that starts with { and ends with }. Never return a JSON array at the root. Never wrap the reply in a Markdown code fence and never add commentary before or after the object.',
].join('\n');
export function plannerPrompt(task, previousError) {
    const timeContext = `[Current time (Asia/Shanghai)] ${currentTimeText()}. First determine whether the task dates have already occurred and whether the data is available; if the handling of future dates or missing data is not specified, include it in the first batch of questions.`;
    const error = String(previousError ?? '').trim();
    const retry = error ? `\n\n[Why the previous attempt failed (must be fixed this time)]\n${error.slice(0, 600)}` : '';
    // Put the static PLANNER_PROMPT first so every planning call hits the KV Cache
    return `${PLANNER_PROMPT}\n\n${timeContext}\n\nUser task:\n${String(task ?? '').slice(0, 6_000)}${retry}`;
}
/* ───────────────────────── Parsing helpers ───────────────────────── */
function textList(value, limit) {
    if (!Array.isArray(value))
        return [];
    const result = [];
    for (const item of value) {
        const text = textOf(item);
        if (!text)
            continue;
        result.push(text);
        if (result.length >= limit)
            break;
    }
    return result;
}
function effortOf(value, difficulty) {
    if (typeof value === 'string' && EFFORT_LEVELS.includes(value)) {
        return value;
    }
    if (difficulty <= 2)
        return 'low';
    if (difficulty === 3)
        return 'medium';
    if (difficulty === 4)
        return 'high';
    return 'max';
}
function dependencyNumbers(value) {
    const raw = Array.isArray(value) ? value : [];
    const result = [];
    for (const item of raw) {
        const number = typeof item === 'number'
            ? item
            : typeof item === 'string'
                ? Number(item.trim().replace(/^[PLM]/i, ''))
                : Number.NaN;
        const whole = Number.isFinite(number) ? Math.floor(number) : Number.NaN;
        if (!Number.isInteger(whole) || whole < 1)
            continue;
        if (!result.includes(whole))
            result.push(whole);
    }
    return result;
}
function parseCheck(value, warnings, where) {
    if (!isRecord(value))
        return undefined;
    const kind = textOf(value.kind);
    const path = textOf(value.path);
    if (!path) {
        warnings.push(`${where}: check is missing path; downgraded to human-readable acceptance`);
        return undefined;
    }
    if (UNSAFE_PATH.test(path)) {
        warnings.push(`${where}: check path escapes the workspace (${path}); downgraded to human-readable acceptance`);
        return undefined;
    }
    if (kind === 'file') {
        const minBytes = typeof value.minBytes === 'number' && Number.isFinite(value.minBytes)
            ? Math.max(0, Math.floor(value.minBytes))
            : 1;
        return { kind, path, minBytes };
    }
    if (kind === 'contains' || kind === 'absent') {
        const text = textOf(value.text);
        if (!text) {
            warnings.push(`${where}: ${kind} check is missing text; downgraded`);
            return undefined;
        }
        return { kind, path, text };
    }
    if (kind === 'chars' || kind === 'words' || kind === 'lines') {
        const min = numOf(value.min, 0, 0, 10_000_000);
        const max = numOf(value.max, min, min, 10_000_000);
        return { kind, path, min, max };
    }
    if (kind === 'json_keys') {
        const keys = textList(value.keys, 20);
        if (keys.length === 0) {
            warnings.push(`${where}: json_keys check has no keys; downgraded`);
            return undefined;
        }
        return { kind, path, keys };
    }
    warnings.push(`${where}: unrecognized check.kind=${kind || 'empty'}; downgraded to human-readable acceptance`);
    return undefined;
}
function parseAcceptance(value, warnings, where) {
    if (!Array.isArray(value))
        return [];
    const result = [];
    for (const item of value) {
        if (typeof item === 'string') {
            const text = textOf(item);
            if (text)
                result.push({ id: '', text });
            continue;
        }
        if (!isRecord(item))
            continue;
        const text = textOf(item.text);
        if (!text)
            continue;
        const check = parseCheck(item.check, warnings, `${where} acceptance`);
        result.push({ id: '', text, ...(check ? { check } : {}) });
        if (result.length >= LIMITS.acceptance)
            break;
    }
    return result;
}
function stripPhantomLaneSteps(steps) {
    return steps.map((step) => {
        if (/(?:汇总|合并|整合).{0,8}(?:条|各|三|两|多)?\s*(?:lane|车道)/i.test(step)) {
            return step.replace(/(?:汇总|合并|整合).{0,8}(?:条|各|三|两|多)?\s*(?:lane|车道)(?:结果|产物)?/gi, 'Organize and verify all materials in this work package');
        }
        return step;
    });
}
function parseTaskDraft(value, index, requirementIds, warnings, lane, parentCovers = []) {
    if (!isRecord(value))
        return { error: `${lane ? 'lane' : 'package'} #${index + 1} is not an object` };
    const title = textOf(value.title).slice(0, 60) || (lane ? `Slice ${index + 1}` : '');
    const goal = textOf(value.goal) || (lane && title ? `Complete slice: ${title}` : '');
    if (!title)
        return { error: `${lane ? 'lane' : 'work package'} #${index + 1} is missing title` };
    if (!goal)
        return { error: `${title} is missing goal` };
    let deliverable = textOf(value.deliverable);
    if (!deliverable) {
        if (!lane)
            return { error: `${title} is missing deliverable` };
        // Lane self-healing: do not drop a lane whose artifact path is missing; set it to "in-session" and let plan.ts assign a fragment path automatically
        deliverable = 'in-session';
        warnings.push(`Lane ${title} is missing deliverable; a fragment path was assigned automatically`);
    }
    let acceptance = parseAcceptance(value.acceptance, warnings, `#${index + 1} ${lane ? 'lane' : 'work package'}`);
    if (acceptance.length === 0) {
        if (!lane)
            return { error: `${title} is missing acceptance` };
        // Lane self-healing: automatically fill in acceptance criteria (including a file-existence check); never silently drop a parallel lane
        acceptance = [
            FILE_LIKE.test(deliverable)
                ? { id: '', text: `Slice artifact ${deliverable} exists and is non-empty`, check: { kind: 'file', path: deliverable, minBytes: 1 } }
                : { id: '', text: `Complete slice: ${title}` },
        ];
        warnings.push(`Lane ${title} is missing acceptance; machine-checkable acceptance was filled in automatically`);
    }
    const difficulty = numOf(value.difficulty, 3, 1, 5);
    let effort = effortOf(value.effort, difficulty);
    const minByDifficulty = difficulty >= 5 ? 'xhigh' : difficulty === 4 ? 'high' : difficulty === 3 ? 'medium' : 'low';
    if (EFFORT_LEVELS.indexOf(effort) < EFFORT_LEVELS.indexOf(minByDifficulty)) {
        warnings.push(`${title}: difficulty=${difficulty} is inconsistent with effort=${effort}; raised to ${minByDifficulty}`);
        effort = minByDifficulty;
    }
    let covers = textList(value.covers, LIMITS.covers).filter((id) => requirementIds.has(id));
    if (lane && covers.length === 0 && parentCovers.length > 0) {
        covers = [parentCovers[index % parentCovers.length]];
    }
    const steps = textList(value.steps, LIMITS.steps);
    let readOnly = value.readOnly === true;
    const hasPathCheck = acceptance.some((item) => item.check && 'path' in item.check);
    if (readOnly && (FILE_LIKE.test(deliverable) || hasPathCheck)) {
        warnings.push(`${title} is declared read-only yet produces a file (${deliverable}); changed to writable automatically`);
        readOnly = false;
    }
    return {
        title,
        goal,
        inputs: textList(value.inputs, LIMITS.inputs),
        deliverable,
        acceptance,
        quality: textList(value.quality, LIMITS.quality),
        readOnly,
        workload: oneOf(value.workload, WORKLOADS, 'medium'),
        taskKind: oneOf(value.taskKind, TASK_KINDS, DEFAULT_TASK_KIND),
        difficulty,
        effort,
        effortReason: textOf(value.effortWhy).slice(0, LIMITS.effortWhy),
        covers,
        steps,
        dependsOnLanes: lane ? dependencyNumbers(value.dependsOnLanes) : [],
    };
}
function parsePackage(value, index, requirementIds, warnings) {
    const base = parseTaskDraft(value, index, requirementIds, warnings, false);
    if ('error' in base)
        return { ok: false, error: base.error };
    const record = isRecord(value) ? value : {};
    const dependsOn = dependencyNumbers(record.dependsOn);
    const mergeCovers = textList(record.mergeCovers, LIMITS.covers).filter((id) => requirementIds.has(id));
    for (const dep of dependsOn) {
        if (dep > index)
            return { ok: false, error: `${base.title}: dependsOn may only point to earlier packages (received ${dep})` };
    }
    const lanes = [];
    if (Array.isArray(record.lanes)) {
        if (record.lanes.length === 1) {
            warnings.push(`${base.title} has only 1 lane; splitting canceled`);
        }
        else if (record.lanes.length >= 2) {
            // When over the limit, truncate to the first LIMITS.lanes lanes instead of dropping all lanes
            const slice = record.lanes.length > LIMITS.lanes ? record.lanes.slice(0, LIMITS.lanes) : record.lanes;
            if (record.lanes.length > LIMITS.lanes) {
                warnings.push(`${base.title} has more than ${LIMITS.lanes} lanes; truncated to the first ${LIMITS.lanes}`);
            }
            for (let laneIndex = 0; laneIndex < slice.length; laneIndex += 1) {
                const parsed = parseTaskDraft(slice[laneIndex], laneIndex, requirementIds, warnings, true, base.covers);
                if ('error' in parsed) {
                    warnings.push(`${base.title}: lane #${laneIndex + 1} failed to parse: ${parsed.error}`);
                    continue;
                }
                lanes.push(parsed);
            }
        }
    }
    if (lanes.length < 2) {
        lanes.length = 0;
        base.steps = stripPhantomLaneSteps(base.steps);
    }
    return {
        ok: true,
        value: { ...base, dependsOn, mergeCovers, lanes },
    };
}
function parseRequirements(value, warnings) {
    if (!Array.isArray(value))
        return [];
    const result = [];
    const ids = new Set();
    const seenTexts = new Set();
    for (const item of value) {
        if (!isRecord(item))
            continue;
        const text = textOf(item.text);
        if (!text)
            continue;
        const norm = text.replace(/\s+/g, '');
        if (seenTexts.has(norm))
            continue;
        seenTexts.add(norm);
        let id = textOf(item.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20);
        if (!id || ids.has(id))
            id = `R${result.length + 1}`;
        while (ids.has(id))
            id = `R${result.length + 1 + ids.size}`;
        ids.add(id);
        result.push({ id, text, source: 'user' });
        if (result.length >= LIMITS.requirements) {
            warnings.push(`More than ${LIMITS.requirements} requirements; truncated`);
            break;
        }
    }
    return result;
}
function parseQuestions(value) {
    if (!Array.isArray(value))
        return [];
    const result = [];
    const ids = new Set();
    for (const item of value) {
        if (!isRecord(item))
            continue;
        const id = textOf(item.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
        const question = textOf(item.question).slice(0, LIMITS.questionText);
        if (!id || !question || ids.has(id))
            continue;
        const options = textList(item.options, LIMITS.questionOptions);
        const fallback = textOf(item.default) || options[0] || 'Do as you suggest';
        ids.add(id);
        result.push({ id, question, options, default: fallback });
        if (result.length >= LIMITS.questions)
            break;
    }
    return result;
}
function balancedJsonObjects(source) {
    const results = [];
    for (let start = 0; start < source.length; start += 1) {
        if (source[start] !== '{')
            continue;
        const closers = ['}'];
        let inString = false;
        let escaped = false;
        for (let index = start + 1; index < source.length; index += 1) {
            const char = source[index];
            if (inString) {
                if (escaped)
                    escaped = false;
                else if (char === '\\')
                    escaped = true;
                else if (char === '"')
                    inString = false;
                continue;
            }
            if (char === '"') {
                inString = true;
                continue;
            }
            if (char === '{') {
                closers.push('}');
                continue;
            }
            if (char === '[') {
                closers.push(']');
                continue;
            }
            if (char === '}' || char === ']') {
                if (closers[closers.length - 1] !== char)
                    break;
                closers.pop();
                if (closers.length === 0) {
                    results.push(source.slice(start, index + 1));
                    break;
                }
            }
        }
    }
    return results;
}
function unwrapPlanCandidate(value) {
    let current = value;
    for (let round = 0; round < 3; round += 1) {
        if (typeof current === 'string') {
            const trimmed = current.trim();
            if (!trimmed.startsWith('{'))
                break;
            try {
                current = JSON.parse(trimmed);
                continue;
            }
            catch {
                break;
            }
        }
        if (Array.isArray(current) && current.length === 1 && isRecord(current[0])) {
            current = current[0];
            continue;
        }
        if (isRecord(current) && isRecord(current.plan) && Array.isArray(current.plan.packages)) {
            current = current.plan;
            continue;
        }
        break;
    }
    return current;
}
/** Reasoning models sometimes wrap the real plan object with prose or a trailing JSON array. */
function preferPlanRoot(text, fallback) {
    const initial = unwrapPlanCandidate(fallback);
    if (isRecord(initial) && Array.isArray(initial.packages))
        return initial;
    let chosen = initial;
    for (const candidate of balancedJsonObjects(text)) {
        let value;
        try {
            value = JSON.parse(candidate);
        }
        catch {
            continue;
        }
        value = unwrapPlanCandidate(value);
        if (isRecord(value) && Array.isArray(value.packages))
            chosen = value;
    }
    return chosen;
}
export function parsePlanPayload(text) {
    const json = extractJson(text);
    if (!json)
        return { ok: false, error: 'No JSON object found', detail: [] };
    let raw;
    try {
        raw = JSON.parse(json);
    }
    catch (error) {
        return { ok: false, error: `JSON parse failed: ${error instanceof Error ? error.message : String(error)}`, detail: [] };
    }
    raw = preferPlanRoot(text, raw);
    let packagesOnlyArray = false;
    if (Array.isArray(raw)) {
        const looksLikePackages = raw.length > 0 &&
            raw.every(isRecord) &&
            raw.every((item) => Boolean(textOf(item.title) || textOf(item.deliverable)));
        if (!looksLikePackages)
            return { ok: false, error: 'The JSON root must be an object', detail: [] };
        packagesOnlyArray = true;
        raw = { intent: '', requirements: [], assumptions: [], questions: [], packages: raw };
    }
    if (!isRecord(raw))
        return { ok: false, error: 'The JSON root must be an object', detail: [] };
    const warnings = [];
    let requirements = parseRequirements(raw.requirements, warnings);
    const requirementIds = new Set(requirements.map((item) => item.id));
    const list = Array.isArray(raw.packages) ? raw.packages : [];
    if (list.length < 1 || list.length > LIMITS.packages) {
        return {
            ok: false,
            error: `The number of packages must be between 1-${LIMITS.packages} (received ${list.length})`,
            detail: [],
        };
    }
    const packages = [];
    const detail = [];
    for (let index = 0; index < list.length; index += 1) {
        const parsed = parsePackage(list[index], index, requirementIds, warnings);
        if (parsed.ok)
            packages.push(parsed.value);
        else
            detail.push(parsed.error);
    }
    if (detail.length > 0)
        return { ok: false, error: detail[0] ?? 'package parse failed', detail };
    const seen = new Set();
    for (const pkg of packages) {
        const key = pkg.deliverable.trim();
        if (seen.has(key))
            return { ok: false, error: `Duplicate package artifact: ${key}`, detail: [] };
        seen.add(key);
    }
    if (packagesOnlyArray && requirements.length === 0) {
        requirements = packages.map((pkg, index) => ({
            id: 'R' + (index + 1),
            text: (pkg.title || pkg.deliverable).slice(0, 200),
            source: 'user',
        }));
        packages.forEach((pkg, index) => {
            if (pkg.covers.length === 0)
                pkg.covers.push('R' + (index + 1));
        });
        warnings.push('The model returned only a package array; requirements were derived from the package titles');
    }
    const covered = new Set();
    for (const pkg of packages)
        for (const id of pkg.covers)
            covered.add(id);
    const missingRequirements = requirements.filter((item) => !covered.has(item.id)).map((item) => item.id);
    return {
        ok: true,
        value: {
            intent: textOf(raw.intent).slice(0, LIMITS.intent) || 'Complete the user task',
            requirements,
            packages,
            assumptions: textList(raw.assumptions, LIMITS.assumptions),
            questions: parseQuestions(raw.questions),
            warnings,
            missingRequirements,
        },
    };
}
function emptyUsage() {
    return { requests: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, estimatedTokens: 0 };
}
function addUsage(target, source) {
    if (!source)
        return;
    target.requests += source.requests ?? 0;
    target.inputTokens += source.inputTokens ?? 0;
    target.outputTokens += source.outputTokens ?? 0;
    target.cacheReadTokens += source.cacheReadTokens ?? 0;
    target.cacheWriteTokens += source.cacheWriteTokens ?? 0;
    target.estimatedTokens += source.estimatedTokens ?? 0;
}
function toOutcome(parsed, usage) {
    return {
        ok: true,
        intent: parsed.intent,
        requirements: parsed.requirements,
        packages: parsed.packages,
        assumptions: parsed.assumptions,
        questions: parsed.questions,
        warnings: parsed.warnings,
        missingRequirements: parsed.missingRequirements,
        usage,
    };
}
export async function planWithModel(task, call) {
    const usage = emptyUsage();
    const first = await call(plannerPrompt(task), 'plan');
    addUsage(usage, first.usage);
    if (!first.ok) {
        return {
            ok: false,
            intent: '',
            requirements: [],
            packages: [],
            assumptions: [],
            questions: [],
            warnings: [],
            missingRequirements: [],
            usage,
            error: first.error ?? 'model unavailable',
            ...(first.text ? { rawText: first.text } : {}),
        };
    }
    const parsed = parsePlanPayload(first.text);
    if (!parsed.ok) {
        const retry = await call(plannerPrompt(task, parsed.error), 'plan');
        addUsage(usage, retry.usage);
        if (!retry.ok) {
            return {
                ok: false,
                intent: '',
                requirements: [],
                packages: [],
                assumptions: [],
                questions: [],
                warnings: [],
                missingRequirements: [],
                usage,
                error: retry.error ?? parsed.error,
                ...(retry.text || first.text ? { rawText: retry.text || first.text } : {}),
            };
        }
        const second = parsePlanPayload(retry.text);
        if (!second.ok) {
            return {
                ok: false,
                intent: '',
                requirements: [],
                packages: [],
                assumptions: [],
                questions: [],
                warnings: [],
                missingRequirements: [],
                usage,
                error: second.error,
                ...(retry.text ? { rawText: retry.text } : {}),
            };
        }
        return toOutcome(second.value, usage);
    }
    return toOutcome(parsed.value, usage);
}

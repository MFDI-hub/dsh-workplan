// 11.2.0 Stage 1: understand deeply first, then draw the map — zero-Token environment reconnaissance + 6-dimension Expected Value of Information (EVI) deep understanding and clarification engine.
//
// Innovation highlights:
//   1) Zero-Token lightweight workspace reconnaissance (reconWorkspace): reads the current directory's top-level structure, project manifest, and existing artifacts in milliseconds,
//      so the model no longer asks "blindfolded";
//   2) Objective time/fact clue extraction (detectTemporalFacts): completely retires mechanically forced duplicate questions and hands objective facts such as future dates
//      to the model as clues for unified deep thinking;
//   3) 6-dimension orthogonal information-gain prompt (UNDERSTAND_PROMPT): lets the model focus 100% on deep understanding and asking sharp questions,
//      without drawing any throwaway plan; each question carries a plain-language whyMatters explanation;
//   4) Semantic deduplication (dedupeQuestions): merges colliding questions based on character-bigram Jaccard similarity;
//   5) Compatible with old test mocks: if the underlying mock call directly returns a full plan JSON containing packages, it passes through without an extra call.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord, textOf } from './types.js';
import { extractJson } from './planner.js';
const IGNORED_ENTRIES = new Set([
    '.git',
    'node_modules',
    '.DS_Store',
    'dist',
    'build',
    '.next',
    '.cache',
    '__pycache__',
    '.venv',
    'venv',
]);
const MAX_RECON_CHARS = 1_200;
const MAX_SNIPPET_FILE_BYTES = 4_096;
const MAX_SNIPPET_CHARS = 260;
const PEEK_TEXT_EXT = /\.(?:md|txt|csv|json|ya?ml)$/i;
const MAX_QUESTIONS = 5;
const MAX_FOLLOWUP_QUESTIONS = 2;
/* ───────────────────────── 1. Zero-Token lightweight workspace reconnaissance ───────────────────────── */
/** Read-only millisecond scan of the current workspace and preview of key small files, so the model sees the situation before asking (consumes zero extra LLM tokens) */
export function reconWorkspace(cwd, taskHint = '') {
    const root = String(cwd ?? '').trim();
    if (!root || !existsSync(root))
        return '';
    try {
        const entries = readdirSync(root, { withFileTypes: true })
            .filter((entry) => !IGNORED_ENTRIES.has(entry.name) && !entry.name.startsWith('.'))
            .sort((a, b) => a.name.localeCompare(b.name, 'en'));
        if (entries.length === 0)
            return 'The current workspace is an empty directory (no existing files yet).';
        const dirs = [];
        const files = [];
        for (const entry of entries.slice(0, 30)) {
            if (entry.isDirectory())
                dirs.push(`${entry.name}/`);
            else if (entry.isFile())
                files.push(entry.name);
        }
        const lines = [];
        if (dirs.length > 0)
            lines.push(`Top-level directories: ${dirs.slice(0, 12).join(', ')}`);
        if (files.length > 0)
            lines.push(`Top-level files: ${files.slice(0, 16).join(', ')}`);
        if (entries.length > 30)
            lines.push(`(${entries.length - 30} more items omitted)`);
        // If package.json exists, extract the project name, module type, and script names
        const pkgPath = join(root, 'package.json');
        if (existsSync(pkgPath)) {
            try {
                const stat = statSync(pkgPath);
                if (stat.isFile() && stat.size <= 64 * 1024) {
                    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
                    const name = textOf(pkg.name);
                    const type = textOf(pkg.type);
                    const scripts = isRecord(pkg.scripts) ? Object.keys(pkg.scripts).slice(0, 8) : [];
                    const summary = [
                        name ? `name=${name}` : '',
                        type ? `type=${type}` : '',
                        scripts.length > 0 ? `scripts=[${scripts.join(',')}]` : '',
                    ]
                        .filter(Boolean)
                        .join(', ');
                    if (summary)
                        lines.push(`package.json: ${summary}`);
                }
            }
            catch {
                // Ignore a corrupt package.json
            }
        }
        // Bounded content preview of small files named in the task or common context files (<= 4KB), so the model does not keep asking about known local file contents
        const hint = String(taskHint ?? '');
        const peekCandidates = files
            .filter((name) => name !== 'package.json' && PEEK_TEXT_EXT.test(name))
            .sort((a, b) => {
            const aMentioned = hint.includes(a) ? 0 : 1;
            const bMentioned = hint.includes(b) ? 0 : 1;
            if (aMentioned !== bMentioned)
                return aMentioned - bMentioned;
            const aCommon = /^(?:notes\.md|readme\.md|context\.md)$/i.test(a) ? 0 : 1;
            const bCommon = /^(?:notes\.md|readme\.md|context\.md)$/i.test(b) ? 0 : 1;
            return aCommon - bCommon || a.localeCompare(b, 'en');
        })
            .slice(0, 2);
        for (const fileName of peekCandidates) {
            try {
                const filePath = join(root, fileName);
                const stat = statSync(filePath);
                if (!stat.isFile() || stat.size === 0 || stat.size > MAX_SNIPPET_FILE_BYTES)
                    continue;
                const raw = readFileSync(filePath);
                if (raw.includes(0))
                    continue;
                const snippet = raw.toString('utf8').replace(/\s+/g, ' ').trim().slice(0, MAX_SNIPPET_CHARS);
                if (snippet)
                    lines.push(`File preview (${fileName}): ${snippet}`);
            }
            catch {
                // ignore
            }
        }
        // If out/, docs/, or data/ exists, list a few existing artifacts to avoid reinventing the wheel or overwriting something
        for (const sub of ['out', 'docs', 'data']) {
            const subPath = join(root, sub);
            if (!existsSync(subPath))
                continue;
            try {
                const subEntries = readdirSync(subPath)
                    .filter((name) => !name.startsWith('.'))
                    .slice(0, 6);
                if (subEntries.length > 0)
                    lines.push(`${sub}/ already has: ${subEntries.join(', ')}`);
            }
            catch {
                // ignore
            }
        }
        return lines.join('\n').slice(0, MAX_RECON_CHARS);
    }
    catch {
        return '';
    }
}
/* ───────────────────────── 2. Objective time and fact clue detection ───────────────────────── */
function pad2(value) {
    return String(value).padStart(2, '0');
}
function ymd(year, month, day) {
    return `${year}-${pad2(month)}-${pad2(day)}`;
}
function utcDay(year, month, day) {
    return Date.UTC(year, month - 1, day);
}
/** Extract objective time/future-date fact clues for the model to consider together (never mechanically forcing template questions) */
export function detectTemporalFacts(task, now = Date.now()) {
    const source = String(task ?? '');
    if (!source.trim())
        return [];
    const today = new Date(now);
    const todayText = ymd(today.getFullYear(), today.getMonth() + 1, today.getDate());
    const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const dates = [];
    for (const match of source.matchAll(/(\d{4})\s*[年\-/]\s*(\d{1,2})\s*[月\-/]\s*(\d{1,2})\s*日?/g)) {
        dates.push({ y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) });
    }
    if (dates.length === 0) {
        for (const match of source.matchAll(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)) {
            dates.push({ y: today.getFullYear(), m: Number(match[1]), d: Number(match[2]) });
        }
    }
    const valid = dates.filter((item) => item.m >= 1 && item.m <= 12 && item.d >= 1 && item.d <= 31);
    const future = valid.filter((item) => utcDay(item.y, item.m, item.d) > todayUtc);
    const clues = [];
    if (future.length > 0) {
        const sorted = [...future].sort((a, b) => utcDay(a.y, a.m, a.d) - utcDay(b.y, b.m, b.d));
        const first = sorted[0];
        const last = sorted[sorted.length - 1];
        const firstYmd = ymd(first.y, first.m, first.d);
        const lastYmd = ymd(last.y, last.m, last.d);
        const range = firstYmd === lastYmd ? firstYmd : `${firstYmd} to ${lastYmd}`;
        clues.push(`Objective time fact: today is ${todayText}; the future date(s) referenced by the task (${range}) have not happened yet, so there is no real historical transaction/result data.`);
    }
    return clues;
}
/* ───────────────────────── 3. Semantic deduplication (never ask twice) ───────────────────────── */
function tokenBigrams(text) {
    const clean = String(text ?? '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '');
    const set = new Set();
    if (clean.length <= 2) {
        if (clean)
            set.add(clean);
        return set;
    }
    for (let i = 0; i < clean.length - 1; i += 1) {
        set.add(clean.slice(i, i + 2));
    }
    return set;
}
/** Compute the semantic overlap of two questions (character-bigram Jaccard similarity) */
export function questionSimilarity(a, b) {
    const setA = tokenBigrams(a);
    const setB = tokenBigrams(b);
    if (setA.size === 0 || setB.size === 0)
        return 0;
    let intersection = 0;
    for (const item of setA) {
        if (setB.has(item))
            intersection += 1;
    }
    const union = setA.size + setB.size - intersection;
    return union > 0 ? intersection / union : 0;
}
/** Semantic deduplication: automatically drop colliding questions that are literally identical or highly overlapping semantically (Jaccard ≥ 0.45) */
export function dedupeQuestions(questions, limit = MAX_QUESTIONS) {
    const kept = [];
    for (const candidate of questions) {
        const cleanQ = candidate.question.trim();
        if (!cleanQ)
            continue;
        const duplicate = kept.some((existing) => {
            const a = existing.question.trim();
            if (a === cleanQ || a.includes(cleanQ) || cleanQ.includes(a))
                return true;
            return questionSimilarity(a, cleanQ) >= 0.45;
        });
        if (duplicate)
            continue;
        kept.push(candidate);
        if (kept.length >= limit)
            break;
    }
    return kept;
}
/* ───────────────────────── 4. 6-dimension Expected Value of Information (EVI) deep-understanding prompt ───────────────────────── */
function currentTimeText() {
    try {
        return new Intl.DateTimeFormat('en-US', {
            timeZone: 'Asia/Shanghai',
            dateStyle: 'full',
            timeStyle: 'short',
        }).format(new Date());
    }
    catch {
        return new Date().toISOString();
    }
}
/** Put the fixed static prefix first to maximize LLM KV-cache hits */
export const UNDERSTAND_PROMPT = [
    'You are a top-tier Task Understanding and Requirements Clarification Expert. Right now, do NOT break the work into packages and do NOT draw the execution plan. Focus on one thing only: understand, thoroughly and deeply, the real task the user wants done, and apply the Expected Value of Information (EVI) principle to ask only the key fork questions that would genuinely change the final deliverable. Output only one compact JSON object; no explanation and no Markdown fences.',
    'Output structure (fixed key names):',
    '{"intent":"one-sentence precise summary of the final goal","understanding":"2-4 plain-language sentences of deep understanding (readable even with no math or computer background)","assumptions":["reasonable defaults that need not bother the user"],"questions":[{"id":"q1","question":"a plain-language question aimed at the core fork (no overlap, no rambling)","whyMatters":"one plain-language sentence explaining how different choices change the final result","options":["most recommended default (Recommended)","option A","option B"],"default":"most recommended default (Recommended)"}]}',
    '6-dimension thorough review checklist (ask only about dimensions with a real disagreement; never force questions where there is no disagreement):',
    '1) Facts and time/data boundaries: are there future dates, missing external live data, or choices of basis? If so, combine the basis and granularity into one clear question; never split it into two duplicate questions.',
    '2) Audience and real purpose: who will see the result, and what decision will it support? If the domain is specialized (e.g. finance/law/medicine/architecture), does it need to account for the personal position/current situation/preferences of the user (e.g. whether they already hold a position, risk appetite, usage scenario)?',
    '3) Core methodology and trade-off forks: when the same task has several very different implementation paths or analytical frameworks, which fork would change the final conclusion the most?',
    '4) Boundaries and risk appetite: are action/trading recommendations allowed, is modifying existing files allowed, and what is the bottom line for irreversible actions?',
    '5) Final deliverable form and reading experience: are the medium, length, structure, or device adaptation (e.g. mobile/HTML/code repository/spreadsheet) still undecided?',
    '6) Existing assets in the current workspace: given the "Current Workspace" section below, should work continue from existing files/data/code, or be generated fresh and independently?',
    'Hard rules:',
    '- Sort by information gain from high to low and output 0 to 5 non-overlapping, sharp questions; if the task is already very clear and normal defaults apply, questions must be [] (zero interruption).',
    '- Never ask low-value defensive filler (e.g. "what if tests fail", "Chinese or English", "where is the working directory").',
    '- Never ask the same question twice: two questions must not re-ask the same fork in different words.',
    '- Every question must provide 2-4 mutually exclusive, plain-language options (put the recommended one first) plus 1 plain-language whyMatters sentence.',
    '- For English tasks, write the text fields in English; JSON keys stay unchanged.',
].join('\n');
export const FOLLOWUP_PROMPT = [
    'You are a top-tier requirements clarification expert. The user has just answered the first round of questions. Now judge: did the answers introduce a brand-new major fork that would materially change the final plan?',
    'Rule: in the vast majority of cases the first-round answers are already clear enough, so output {"questions":[]} and move straight to execution!',
    'Only when the user gives a custom new direction or contradictory new requirements that would go the wrong way without confirmation, output 1-2 minimal follow-up questions.',
    'Output only compact JSON: {"questions":[{"id":"f1","question":"question","whyMatters":"why this question matters","options":["recommended option (Recommended)","alternative"],"default":"recommended option (Recommended)"}]}',
].join('\n');
export function buildUnderstandPrompt(task, recon, temporalClues) {
    const sections = [
        UNDERSTAND_PROMPT,
        `[Current time (Asia/Shanghai)] ${currentTimeText()}`,
    ];
    if (temporalClues.length > 0) {
        sections.push(`[Objective fact clues (weave them into your overall deep thinking; do not ask them again)]\n- ${temporalClues.join('\n- ')}`);
    }
    if (recon.trim()) {
        sections.push(`[Current workspace (read-only reconnaissance)]\n${recon.trim()}`);
    }
    sections.push(`[User Task]\n${String(task ?? '').slice(0, 6_000)}`);
    return sections.join('\n\n');
}
export function buildFollowupPrompt(task, understanding, answersText) {
    return [
        FOLLOWUP_PROMPT,
        `[Original Task]\n${task.slice(0, 3_000)}`,
        understanding ? `[Existing Deep Understanding]\n${understanding.slice(0, 800)}` : '',
        `[First-Round Answers From the User]\n${answersText.slice(0, 2_000)}`,
    ]
        .filter(Boolean)
        .join('\n\n');
}
function parseQuestionsList(raw, limit) {
    if (!Array.isArray(raw))
        return [];
    const parsed = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = raw[i];
        if (!isRecord(item))
            continue;
        const question = textOf(item.question).slice(0, 300);
        if (!question)
            continue;
        const id = textOf(item.id) || `q${i + 1}`;
        const whyMatters = textOf(item.whyMatters || item.why || item.detail).slice(0, 220);
        const options = Array.isArray(item.options)
            ? item.options
                .map((opt) => textOf(opt).slice(0, 120))
                .filter(Boolean)
                .slice(0, 5)
            : [];
        const fallbackDefault = options[0] ?? 'Proceed with the recommended option';
        const def = textOf(item.default) || fallbackDefault;
        parsed.push({
            id,
            question,
            ...(whyMatters ? { whyMatters } : {}),
            options: options.length > 0 ? options : [def],
            default: def,
        });
    }
    return dedupeQuestions(parsed, limit);
}
/** Execute stage 1: thorough deep understanding + Expected Value of Information (EVI) questions */
export async function understandWithModel(task, recon, call, now = Date.now()) {
    const clues = detectTemporalFacts(task, now);
    const prompt = buildUnderstandPrompt(task, recon, clues);
    const result = await call(prompt, 'plan');
    if (!result.ok || !result.text.trim()) {
        return {
            ok: false,
            intent: '',
            understanding: '',
            assumptions: [],
            questions: [],
            ...(result.usage ? { usage: result.usage } : {}),
            error: result.error ?? 'Model deep-understanding call failed',
        };
    }
    const jsonText = extractJson(result.text);
    if (!jsonText) {
        return {
            ok: false,
            intent: '',
            understanding: '',
            assumptions: [],
            questions: [],
            ...(result.usage ? { usage: result.usage } : {}),
            error: 'Deep-understanding result is not valid JSON',
        };
    }
    let raw;
    try {
        raw = JSON.parse(jsonText);
    }
    catch {
        return {
            ok: false,
            intent: '',
            understanding: '',
            assumptions: [],
            questions: [],
            ...(result.usage ? { usage: result.usage } : {}),
            error: 'Failed to parse deep-understanding JSON',
        };
    }
    if (!isRecord(raw)) {
        return {
            ok: false,
            intent: '',
            understanding: '',
            assumptions: [],
            questions: [],
            ...(result.usage ? { usage: result.usage } : {}),
            error: 'Deep-understanding result is not a JSON object',
        };
    }
    const intent = textOf(raw.intent).slice(0, 300);
    const understanding = textOf(raw.understanding || raw.deepUnderstanding || raw.summary).slice(0, 800);
    const assumptions = Array.isArray(raw.assumptions)
        ? raw.assumptions.map((x) => textOf(x).slice(0, 200)).filter(Boolean).slice(0, 8)
        : [];
    const questions = parseQuestionsList(raw.questions, MAX_QUESTIONS);
    const hasEmbeddedPackages = Array.isArray(raw.packages) && raw.packages.length > 0;
    return {
        ok: true,
        intent,
        understanding,
        assumptions,
        questions,
        ...(hasEmbeddedPackages ? { embeddedPlanRaw: result.text } : {}),
        ...(result.usage ? { usage: result.usage } : {}),
    };
}
/** Only when the user gave a custom new direction or a change request in round 1, check whether at most 1 round of minimal follow-up questions is needed */
export async function checkFollowupWithModel(task, understanding, answersText, call) {
    const prompt = buildFollowupPrompt(task, understanding, answersText);
    const result = await call(prompt, 'plan');
    if (!result.ok || !result.text.trim()) {
        return { questions: [], ...(result.usage ? { usage: result.usage } : {}) };
    }
    const jsonText = extractJson(result.text);
    if (!jsonText)
        return { questions: [], ...(result.usage ? { usage: result.usage } : {}) };
    try {
        const raw = JSON.parse(jsonText);
        if (!isRecord(raw))
            return { questions: [], ...(result.usage ? { usage: result.usage } : {}) };
        return {
            questions: parseQuestionsList(raw.questions, MAX_FOLLOWUP_QUESTIONS),
            ...(result.usage ? { usage: result.usage } : {}),
        };
    }
    catch {
        return { questions: [], ...(result.usage ? { usage: result.usage } : {}) };
    }
}

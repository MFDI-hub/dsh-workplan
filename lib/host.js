import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
/**
 * Host half of dsh-workplan.
 *
 * Registers:
 *  - the agent/pre-step listener that commits a plan before step 1; dispatch is a model tool;
 *  - a short system-prompt section for the main agent's integration duties;
 *  - dsh_workplan_update and dsh_workplan_dispatch model tools;
 *  - the read-only dashboard route.
 */
import { applyHardeningHeaders, cancelToolOutputSchema, createWorkplanRuntime, dispatchToolOutputSchema, plannerOutputSchema, replanToolOutputSchema, statusToolOutputSchema, updateToolOutputSchema, } from './runtime.js';
import { DEPARTMENT_IDS, isRecord } from './plan.js';
// [3.1.0] Single source of maximum number of people (caps.ts): tool instructions have the same origin as gate/disinfection/prompt.
import { MAX_COMPLEX_DELEGATE_MEMBERS, MIN_COMPLEX_DELEGATE_MEMBERS } from './caps.js';
import { autoResumeEnabledFrom } from './auto-resume.js';
import { pruneJournal } from './dept-journal.js';
// [3.2.9] supplier KV prefix cache read-only measurement: only observe usage, do not modify model requests.
import { cacheMeterEnabled, observeLlmStream, renderCacheSummary } from './cache-meter.js';
import { renderCausalMacotSummary } from './causal-order-macot.js';
import { shouldSuppressDuplicateAnchor } from './plan-policy.js';
import { observeOpenRouterFreeStream, shouldUseNoToolsDirectMode } from './openrouter-free.js';
/*
 * [1.8.14] Identity of the modules this process actually loaded (N1).
 *
 * `version` alone cannot answer "is the running process the build I just
 * shipped": the same version can be rebuilt, and a profile recomposition can
 * leave stale modules in memory while the files on disk are new. Hashing the
 * compiled entry files that make up the plugin at activation time gives a
 * value that changes whenever the loaded bytes change. It is computed once, so
 * it cannot drift during the process's life.
 *
 * [1.8.15] `watchdog.js` was missing from the list even though runtime.ts
 * imports it and the build copies it next to the other entries. Appending a
 * line to it left the fingerprint unchanged (T5c §6.1) — a build identity that
 * ignores a loaded module is a false negative, exactly what it exists to catch.
 *
 * [3.2.4] [Cure the root cause] The fate of handwritten lists is that "new modules will be missed": 1.8.15 added watchdog.js,
 * After 3.2.4 added step-budget.js, the same hole was opened again - the module was really loaded and changed.
 * The fingerprint does not move at all, so the build value reported by status cannot prove "which bytes were run."
 * Now change to **enumerate** all.js modules by directory (hash them one by one after sorting): one more on the disk,
 * If one is missing or changed, the fingerprint will inevitably change. No one will remember to maintain the list anymore.
 *
 * Why exclude client.js: it is a browser-side bundle, the host process never loads it, and the production
 * In the layout, it is located in the package root directory (not dropped with lib/). Counting it in will make dist/ and lib/ two
 * The directory enumerates different collections - the fingerprint will depend on "where it was loaded from", creating false differences.
 */
const LOADED_BUILD = (() => {
    try {
        const entryPath = fileURLToPath(import.meta.url);
        const dir = dirname(entryPath);
        const hash = createHash('sha256');
        /*
         * Only when the enumeration fails (sandbox restriction, unconventional packaging layout) does it fall back to the key entry list: the rollback is still
         * fail-open will never block plugin activation due to fingerprint calculation.
         */
        const modules = (() => {
            try {
                return readdirSync(dir)
                    .filter((name) => name.endsWith('.js') && name !== 'client.js')
                    .sort();
            }
            catch {
                return ['host.js', 'plan.js', 'runtime.js', 'watchdog.js'];
            }
        })();
        for (const file of modules)
            hash.update(readFileSync(join(dir, file)));
        return { entryPath, buildHash: hash.digest('hex').slice(0, 16) };
    }
    catch {
        /*
         * Never fail activation for a diagnostic. An unknown fingerprint is still a
         * truthful answer ("I cannot prove which bytes I am"), and `status` will
         * show `unknown` instead of a fabricated hash.
         */
        return { entryPath: '', buildHash: 'unknown' };
    }
})();
/*
 * Process start time derived from `process.uptime()`, so it is the actual OS
 * process start, not the moment the plugin was constructed. Used to tell
 * "restarted after the fix" from "same process, rebuilt files on disk".
 */
const PROCESS_STARTED_AT = Date.now() - Math.round(process.uptime() * 1000);
/*
 * [3.0.6][Batch 2] Static chart assets are read only once.
 * The old implementation readFileSync 210KB for each request (pulled once for each Kanban load), on the request path
 * There is no need to do disk I/O: the vendor file is shipped with pluginrelease and will not change during runtime. After cache Buffer
 * Subsequent requests are reused directly; if the read fails, it will still be retry next time.
 */
let chartVendorBytes = null;
/*
 * [3.1.6][Save money in three-piece set ①] tool is cut according to the role (only the "statement" is changed, not the judgment).
 *
 * Current situation: 14 workplans tool treats the root / department lead / third layer expert equally and all injection,
 * Among them, only the root session can be used for 10 of them (isRootSession hard rejection in runtime), expert is working for each step.
 * Pay tool manual for unused tool (T8 quantification: tool uncut account can avoid waste 61.6%).
 *
 * Here we first use "structural facts" to narrow the declaration surface: parentSession and delegationDepth by host
 * It is written when the session is established, not dependencyplanledger, so there will be no misjudgment due to the loss/reconstruction of ledger.
 *   - root session (no parentSession, non-origin=subagent, depth=0) → root-only tool +
 *     instruct is in full; but delegate/escalate/verify are bound to be tool that cannot be adjusted based on session
 *     Not injection (see ROOT_UNUSABLE_TOOLS, 3.1.9 below);
 *   - The rest session → first Hide 10 root dedicated tool (including lessons: runtime only allows root session to read);
 *   - depth>=2 (the third layer expert) → then Hide instruct (only for the root/person in charge).
 *
 * [3.1.6 regression correction] delegate must not be used for leaves Hide: the only registration entrance for leaves is
 * `dsh_workplan_delegate(action="self_effort")`, the full position does not have a name
 * Independent tool of `dsh_workplan_self_effort`. The first edition cut it out as "for the person in charge only" tool
 * For depth>=2 Hide, directly block phase-0 gate of the leaf (live performance: only the leaf is left
 * escalate/lessons/verify three tool, cannot register self_effort).
 *
 * The judgment is always fail-open: if you are not sure, keep it. It is better to pay more token than let tool disappear out of thin air.
 * The authoritative permission verification is still inside execute. Here we just give less instructions and do not change any rejection semantics.
 */
const ROOT_ONLY_TOOLS = new Set([
    'dsh_workplan_update',
    'dsh_workplan_replan',
    'dsh_workplan_cancel',
    'dsh_workplan_followup',
    'dsh_workplan_hold',
    'dsh_workplan_release',
    'dsh_workplan_handoff',
    'dsh_workplan_status',
    'dsh_workplan_dispatch',
    'dsh_workplan_lessons',
]);
/** Only to the root and department lead: The person in charge uses instruct to reply to the leaves sent by himself. */
const HEAD_ONLY_SUPPLEMENT_TOOLS = new Set(['dsh_workplan_instruct']);
/*
 * [3.1.9][Save money] Three tool manuals that session will never need.
 *
 * Mechanical facts (not speculation):
 *  - `dsh_workplan_delegate` first looks at `session.header.parentSession` at the execute entry;
 *    Root session has no parent session, and hitting NOT_LEADER_SESSION will never succeed.
 *  - `dsh_workplan_escalate` only serves "child session whose childId has been registered in the plan row" or
 *    "Third layer leaf"; the root session is neither the child session nor has a parent row to request. The call will only get
 *    NO_PLAN/NO_SUBTASK。
 *  - The entry requirement for `dsh_workplan_verify` is `session.header.parentSession` (step 4
 *    The verification is only open to the distributed departmentsubtask), and the root session call will only get NOT_CHILD_SESSION.
 *
 * The old implementation also changed these three instructions to injection and session (according to runtime request/header actual test,
 * The three items total 11,585 characters), pay per step, and will induce the model to call a tool that will inevitably be rejected.
 * 3.1.9 Only on the "declaration side"
 * Hide them, the permission hard check in execute remains unchanged; the sub-session (person in charge/leaf) remains as usual
 * It can be seen that there is zero loss of ability. Still press fail-open: Unknown session without header continues full volume.
 */
const ROOT_UNUSABLE_TOOLS = new Set([
    'dsh_workplan_delegate',
    'dsh_workplan_escalate',
    'dsh_workplan_verify',
]);
/*
 * [3.4.0][KV Prefix Cache cures the root cause] Immutable subsessionphase registration table + session level memoization:
 *
 * The old implementation only scans the first 4 events in each tools.when(); tools.when() in Step 1 of DSH 0.2.x
 * Recorded earlier than user/message, causing the full amount of tool to be released in Step 1 and identified as phase-0/leaf-phase-1 in Step 2
 * Then suddenly Hidetool → host triggers tool-registry addition and deletion + new request/header → KV prefix cache
 * 100% failure; and permanent fail-open misses when seq ≥ 4 or contains <system-reminder>.
 *
 * Fundamental solution:
 *  1. The runtime registers phase according to the sessionId (and the pending queue before creation) when creating an order in startActivation;
 *  2. Relax the scan to the first 16 events and skip pure <system-reminder> packaging messages;
 *  3. Once the same session object is determined to be phase (or hit registration), it will be locked into WeakMap, Step 1 and Step 2+
 *     The tool set is 100% consistent, eliminating request/header reconstruction midway.
 */
const REGISTERED_CHILD_PHASES = new Map();
const REGISTERED_CHILD_ANCHORS = new Map();
const REGISTERED_PARENT_PLAN_ANCHORS = new Map();
const MEMOIZED_SESSION_PHASE = new WeakMap();
export function registerChildToolPhase(sessionId, phase) {
    if (typeof sessionId === 'string' && sessionId.trim() !== '') {
        REGISTERED_CHILD_PHASES.set(sessionId.trim(), phase);
    }
}
export function unregisterChildToolPhase(sessionId) {
    if (typeof sessionId === 'string' && sessionId.trim() !== '') {
        REGISTERED_CHILD_PHASES.delete(sessionId.trim());
        REGISTERED_CHILD_ANCHORS.delete(sessionId.trim());
    }
}
export function registerChildSystemAnchor(sessionId, anchorText) {
    if (typeof sessionId === 'string' && sessionId.trim() !== '' && typeof anchorText === 'string' && anchorText.trim() !== '') {
        REGISTERED_CHILD_ANCHORS.set(sessionId.trim(), anchorText.trim());
    }
}
export function registerPlanSystemAnchor(parentSessionId, anchorText) {
    if (typeof parentSessionId === 'string' && parentSessionId.trim() !== '' && typeof anchorText === 'string' && anchorText.trim() !== '') {
        REGISTERED_PARENT_PLAN_ANCHORS.set(parentSessionId.trim(), anchorText.trim());
    }
}
export function getRegisteredChildToolPhase(sessionId) {
    if (typeof sessionId !== 'string' || sessionId.trim() === '')
        return null;
    return REGISTERED_CHILD_PHASES.get(sessionId.trim()) ?? null;
}
function sessionDelegationDepth(session) {
    const header = session?.header;
    if (!header)
        return 0;
    if (typeof header.delegationDepth === 'number' && Number.isFinite(header.delegationDepth))
        return header.delegationDepth;
    return header.parentSession ? 1 : 0;
}
function extractEventContentText(content) {
    if (typeof content === 'string')
        return content;
    if (Array.isArray(content)) {
        return content
            .filter((part) => part && typeof part.text === 'string')
            .map((part) => part.text)
            .join('\n');
    }
    return '';
}
function firstSessionPromptText(session) {
    if (!session || typeof session.eventAt !== 'function')
        return '';
    const seq = typeof session.seq === 'number' && Number.isFinite(session.seq) ? session.seq : 16;
    const limit = Math.min(16, Math.max(0, seq));
    for (let i = 0; i < limit; i += 1) {
        const ev = session.eventAt(i);
        if (!ev)
            continue;
        /*
         * [3.4.1][RC-4 permanent cure] DSH 0.2.3-alpha.2 in Step 1 tools.collect (seq=6)
         * User/message (seq=8) has not been written yet, and the first task brief is currently located at seq=3
         * `agent/inbox/spliced`(data.inserted[0].content). The old implementation only looked at
         * user/message, causing Step 1 to return an empty string and release the full amount tool, and then Step 2 recognizes it as
         * leader-phase-0 and trigger `tool-removal: dsh_workplan_instruct, dsh_workplan_verify`,
         * Each session breaks approximately 16,468 inputs into token of KV cache. Here user/message and
         * inserted message of agent/inbox/spliced, Step 1 hits the correct phase.
         */
        let candidates = [];
        if (ev.type === 'user/message') {
            candidates = [ev.data?.message?.content ?? ev.data?.content];
        }
        else if (ev.type === 'agent/inbox/spliced' && Array.isArray(ev.data?.inserted)) {
            candidates = ev.data.inserted.map((item) => item?.message?.content ?? item?.content);
        }
        else {
            continue;
        }
        for (const rawContent of candidates) {
            const trimmed = extractEventContentText(rawContent).trim();
            if (!trimmed)
                continue;
            // Skip host or the pure <system-reminder> package message in front of the plug-in to avoid mistaking the reminder for the first task brief.
            if (/^<system-reminder>[\s\S]*<\/system-reminder>$/i.test(trimmed))
                continue;
            return trimmed;
        }
    }
    return '';
}
/**
 * [3.3.0→3.4.1][Extreme province token·zero KV jitter phase cropping] Prioritize reading the immutable registration table and header metadata,
 * Then scan the first task brief (including agent/inbox/spliced) and memorize only the OK result:
 *  - leader-phase-0: only need delegate(review/direct) + escalate, Hide verify + instruct;
 *  - leaf-phase-0: only need delegate(self_effort) + escalate, Hide verify;
 *  - leaf-phase-1: Completed self-configuration and banned dispatch of the fourth layer, Hide delegate (save ~63% per step tool instructions);
 *  - No registration and no first event/unrecognizable: return null (fail-open inherits the existing role whitelist and does not lock cache).
 */
export function detectChildToolPhase(session, depth) {
    const sid = typeof session?.id === 'string' ? session.id.trim() : '';
    if (sid) {
        const registered = REGISTERED_CHILD_PHASES.get(sid);
        if (registered)
            return registered;
    }
    const headerPhase = session?.header?.workplanPhase;
    if (headerPhase === 'leader-phase-0'
        || headerPhase === 'leader-phase-1'
        || headerPhase === 'leader-direct'
        || headerPhase === 'leaf-phase-0'
        || headerPhase === 'leaf-phase-1') {
        return headerPhase;
    }
    if (session && typeof session === 'object' && MEMOIZED_SESSION_PHASE.has(session)) {
        const cached = MEMOIZED_SESSION_PHASE.get(session);
        if (cached)
            return cached;
    }
    const prompt = firstSessionPromptText(session);
    if (!prompt)
        return null;
    let detected = null;
    if (depth >= 2) {
        if (prompt.includes(', phase-0 (configure first and then start operation)'))
            detected = 'leaf-phase-0';
        else if (prompt.includes('Only responsible for the one task at the end [your division of labor]'))
            detected = 'leaf-phase-1';
    }
    else if (depth === 1) {
        if (prompt.includes('Executive person in charge, phase-0 (configure first and then start work)'))
            detected = 'leader-phase-0';
        else if (prompt.includes('[direct execution single sessionmode]'))
            detected = 'leader-direct';
        else if (prompt.includes('You are dsh-workplan department execute Agent'))
            detected = 'leader-phase-1';
    }
    if (detected && session && typeof session === 'object') {
        MEMOIZED_SESSION_PHASE.set(session, detected);
    }
    return detected;
}
/** Whether to hand over the instruction manual of a certain tool to the Agent in this step; fail-open (exceptions will always be visible). */
export function workplanToolAdmitted(toolName, session, agentOptions) {
    try {
        if (agentOptions?.model) {
            const noTools = shouldUseNoToolsDirectMode({
                provider: agentOptions.provider,
                model: agentOptions.model,
            });
            if (noTools.enabled)
                return false;
        }
        else if (/^(1|true|on|yes)$/i.test(String(process.env.DSH_WORKPLAN_NO_TOOLS_MODE ?? '').trim())) {
            return false;
        }
        const header = session?.header;
        if (!header)
            return true;
        const depth = sessionDelegationDepth(session);
        const rootLike = !header.parentSession && header.origin !== 'subagent' && depth === 0;
        if (rootLike)
            return !ROOT_UNUSABLE_TOOLS.has(toolName);
        if (ROOT_ONLY_TOOLS.has(toolName))
            return false;
        const phase = detectChildToolPhase(session, depth);
        if (HEAD_ONLY_SUPPLEMENT_TOOLS.has(toolName)) {
            if (depth > 1)
                return false;
            if (phase === 'leader-phase-0' || phase === 'leader-direct')
                return false;
            return true;
        }
        if (phase === 'leader-phase-0' || phase === 'leaf-phase-0') {
            if (toolName === 'dsh_workplan_verify')
                return false;
        }
        if (phase === 'leaf-phase-1' || phase === 'leader-direct') {
            if (toolName === 'dsh_workplan_delegate')
                return false;
        }
        // The delegate is always reserved in the unknown/phase-0 child session: the leaf phase-0 needs to use action="self_effort" to start registration.
        return true;
    }
    catch {
        return true;
    }
}
/*
 * [3.1.6→3.4.2][Save money + Anti-compression system header anchoring] System prompts segmentation:
 *  1. The main agent exclusive segment is no longer injectionsubagent, but replaced with a static sub-segment protocol that has the same byte as session
 *     (node 0 `system/message` shares the KV prefix across session and is immune to dsh-compaction-basic compression);
 *  2. The shared plan level task anchor point (original requirements + hard constraints + latest re-planning) is registered according to the parent session before startActivation.
 *     Ensure that node 0 `system/message` of all sub-sessions with plan is consistent byte by byte (truly hits KV Cache across session),
 *     At the same time, it eliminates the front-running race that occurs when the anchor point is not yet entered into the table when agent/created.
 */
const PROMPT_SHADOW_ANCHOR_STATE = new WeakMap();
const CHILD_PROMPT_SHADOW = [
    'This session is the child session of dsh-workplan: it is strictly implemented according to task brief and the task anchor point below, and it is not allowed to expand the topic, go off topic or violate hard constraints;',
    'The creation, dispatch, review and final delivery of the master plan are responsible for main agent; during delivery, the complete structured result block is output according to the contract (the platform automatically places and settles the backup, without the need to write another file tool and repeatedly write the settlement JSON).',
].join('');
function shadowWorkplanPromptForChild(agent, runtime) {
    try {
        const session = agent?.session;
        const header = session?.header;
        if (!header)
            return;
        if (!header.parentSession && header.origin !== 'subagent' && sessionDelegationDepth(session) === 0)
            return;
        const scoped = agent?.ctx;
        if (!scoped?.systemPrompt || typeof scoped.systemPrompt.section !== 'function')
            return;
        const sid = typeof session?.id === 'string' ? session.id.trim() : '';
        const parentSid = typeof header?.parentSession === 'string' ? header.parentSession.trim() : '';
        const anchorText = (sid ? REGISTERED_CHILD_ANCHORS.get(sid) : '')
            || (typeof runtime?.childAnchorForSession === 'function' ? runtime.childAnchorForSession(sid) : '')
            || (parentSid ? REGISTERED_PARENT_PLAN_ANCHORS.get(parentSid) : '');
        const hasAnchor = typeof anchorText === 'string' && anchorText.trim() !== '';
        const nextSha = hasAnchor ? createHash('sha256').update(anchorText.trim()).digest('hex').slice(0, 16) : '';
        const prevState = PROMPT_SHADOW_ANCHOR_STATE.get(agent);
        if (prevState) {
            if (prevState.hasAnchor && hasAnchor && shouldSuppressDuplicateAnchor(prevState.sha, nextSha))
                return;
            if (prevState.hasAnchor && !hasAnchor)
                return;
            if (!prevState.hasAnchor && !hasAnchor)
                return;
        }
        const shadowText = hasAnchor
            ? `${CHILD_PROMPT_SHADOW}\n\n${anchorText.trim()}`
            : CHILD_PROMPT_SHADOW;
        scoped.systemPrompt.section({ name, order: PROMPT_ORDER, text: shadowText, interpolate: false });
        PROMPT_SHADOW_ANCHOR_STATE.set(agent, { hasAnchor, sha: nextSha });
    }
    catch {
        /* fail-open: If registration fails, keep the global segment (pay token more, a lot of capabilities). */
    }
}
const toolWhen = (name) => (activation) => workplanToolAdmitted(name, activation?.agent?.session, activation?.agent?.options);
function phaseLabel(phase) {
    if (phase === 'paused')
        return 'The budget for this round has been exhausted and can be continued';
    if (phase === 'blocked')
        return 'stuck';
    if (phase === 'done')
        return 'Completed';
    if (phase === 'executing')
        return 'doing';
    if (phase === 'planning')
        return 'Arranging';
    if (phase === 'integrating')
        return 'Finishing up';
    if (phase === 'cancelled')
        return 'Already Cancel';
    return String(phase ?? '');
}
export const name = 'dsh-workplan';
export const inject = ['tools', 'systemPrompt', 'llm', 'subagents', 'sessions'];
export const PROMPT_ORDER = 40;
/*
 * The only source of [3.1.5] version number: version and meta.version declared externally in prompt must have the same origin.
 *
 * Incident (2026-11-20 troubleshooting wp-cff638b6): The hard code in PROMPT_SECTION is "3.1.0 version...
 * The current version of plugin is 3.1.0", and meta.version is already 3.1.2. main agent Read prompt
 * The user was misled when self-reporting the version, and the user could not get the real version (user requirement 13/G must report version truthfully).
 * The root cause is hard-coded string and meta double-writing, which is changed to the same constant derivation.
 */
export const PLUGIN_VERSION = '3.5.5';
const PROMPT_SECTION = [
    'Automatic task decomposition is enabled for this session. [task decomposition] is generated before the first step of a new task; estimated time consumption must be communicated before assigning tasks (the platform automatically sends the [planning notice] / [dispatch notice] and the fixed texts "Tasks are being assigned, please wait..." and "Task assignment is complete; execution is in progress..."; do not repeat them or alter the original task text). To dispatch, resume, or join in-flight dispatches, call dsh_workplan_dispatch first (the default mode "wait" automatically joins in-flight dispatches and returns immediately; for long tasks use mode "async", then mode "wait" to join, or dsh_workplan_status to check progress). It is strictly prohibited to wait for dispatches from this plugin with wait_agent; wait first during background plan generation).',
    `Quality and atoms gate: subtask must contain qualityRequirements (DISPATCH_QUALITY_REQUIREMENTS_MISSING / DELEGATE_QUALITY_REQUIREMENTS_MISSING is missing, replan is required); single sentence ≤300 words, single target, single product, no co-occurring words (DELEGATE_TASK_NOT_ATOMIC); role only expert; expert submits F10 report, the person in charge submits F11 departmentSummary.${PLUGIN_VERSION} version (user requirement 13): Always write externally ${PLUGIN_VERSION}。`,
    'Five-step main agent start evidenceprotocol (3.0.8): The first dispatch must be accompanied by startPhases - the first step is to comprehensively, comprehensively and in-depth sort out, research and think about your own task; the second step is based on all the results completed in the first step, and then comprehensively, comprehensively and in-depth sorting out, research and thinking (resources, tool and methods, processes and steps to avoid detours and approachBasis); the third step is to prepare all resources tool and prepare evidence (hard rejection START_EVIDENCE_MISSING / START_EVIDENCE_INCOMPLETE due to lack of/not up to standard, re-submission is required for re-planning).',
    'Plan mode prohibits dispatch; greetings, confirmations, "continue", and progress questions do not trigger decomposition; for downgrades, report the reason first and wait for confirmation. Delivery criteria: all items are done and deliveryReady=true (verification="structured", acceptance fully passed and containing verifiable evidence, the product is non-empty and its content is valid); Cancel ≠ complete. When not ready, present is prohibited; write "Not completed: remaining N items and reasons" at the beginning and continue dispatching. Tasks involving Web/UI must go through real-browser acceptance (if objectively limited, explicitly state that "real-browser verification has not yet been performed"; curl/mock impersonation is prohibited). The final answer must closely follow the user\'s original intent and get straight to the conclusion (simple tasks should be brief; complex/research-report tasks must fully present the core conclusions, key data, and product paths without repeating the evidence JSON).',
    'No execution time limit: There is no total duration, single duration, no progress in idle time or hard deadline, and it shall not be suspended only because of long execution, no new events for the time being, or no immediate execution; estimateMinutes, timeNotice, timeSpentMinutes are only used for coordination and notification, extendMs Already disabled (TIME_LIMITS_DISABLED); user explicit Cancel, real execution errors, evidence/quality gate are still valid.',
    'Closed loop: ① To be instructed (escalated), use dsh_workplan_instruct to reply or update to set blocked; ② ackOverdue status first and followup if necessary; ③ If the requirements change or the user clarifies and changes the caliber, replan (add abortRunning: true) must be used and then dispatch (if you really need to ask the user first, you can dsh_workplan_hold first. Do not bypass the built-in subagent of plugin private tuning) causing the progress panel to be out of step), use update.note for supplementary instructions; if individual blocked items are indeed made up by main agent personally, they must be adjusted to dsh_workplan_update (attached with structured + acceptance pass + artifacts) after the placement verification. Done is then dispatched to unlock downstream. It is forbidden to abandon ledger to take over the remaining items of All or scan reports. Historical old directory; ④ "Cross department to be forwarded" (needs) are processed with dsh_workplan_handoff, otherwise present will be blocked; ⑤ The fourth step of the review will automatically drop into permanent memory (dsh_workplan_lessons read-only query, occurrences≥2 write subsequent constraints).',
].join('\n');
/**
 * Seconds a dispatch has been running, from the payload only.
 *
 * `elapsedMs` is authoritative; `startedAt` is the fallback for a payload that
 * carries no elapsed value. Computing this inside the template mixed `??` with
 * a conditional and could silently print the wrong number.
 */
function elapsedSeconds(result) {
    const elapsed = Number(result?.elapsedMs);
    if (Number.isFinite(elapsed) && elapsed >= 0)
        return elapsed;
    const startedAt = Number(result?.startedAt);
    return Number.isFinite(startedAt) && startedAt > 0 ? Date.now() - startedAt : 0;
}
function textContent(text) {
    return [{ type: 'text', text }];
}
function asObject(value) {
    if (isRecord(value))
        return value;
    if (typeof value === 'string' && value.trim() !== '') {
        try {
            const parsed = JSON.parse(value);
            return isRecord(parsed) ? parsed : null;
        }
        catch {
            return null;
        }
    }
    return null;
}
function createUpdateTool(runtime) {
    return {
        name: 'dsh_workplan_update',
        description: 'Update subtask status/evidence (done requires structured + acceptance full pass) or register timeNotice.',
        parameters: {
            type: 'object',
            properties: {
                planId: { type: 'string' },
                subtaskId: { type: 'string' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'done', 'blocked'] },
                progress: { type: 'integer' },
                evidence: { type: 'array', items: { type: 'string' } },
                verification: { type: 'string', enum: ['structured', 'legacy', 'unverified', 'failed'] },
                acceptance: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            criterion: { type: 'string' },
                            result: { type: 'string', enum: ['pass', 'fail', 'unverified'] },
                            evidence: { type: 'string' },
                        },
                        required: ['criterion', 'result'],
                        additionalProperties: false,
                    },
                },
                artifacts: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            kind: { type: 'string', enum: ['file', 'url', 'note'] },
                            ref: { type: 'string' },
                            exists: { type: 'boolean' },
                        },
                        required: ['kind', 'ref'],
                        additionalProperties: false,
                    },
                },
                missingArtifacts: { type: 'array', items: { type: 'string' } },
                expectedRevision: { type: 'integer' },
                force: { type: 'boolean' },
                note: { type: 'string' },
                instruction: { type: 'string' },
                timeNotice: {
                    type: 'object',
                    properties: {
                        declaredMinutes: { type: 'number' },
                        reason: { type: 'string' },
                    },
                    required: ['declaredMinutes'],
                    additionalProperties: false,
                },
            },
            /*
             * [3.2.4] status is no longer unconditionally required: pure start notice (with only timeNotice) is legal
             * When called, the runtime is processed as "record only, do not change the judgment"; for ordinary changes, the status is still determined by
             * The runtime rejected with INVALID_STATUS.
             */
            required: ['subtaskId'],
            additionalProperties: false,
        },
        output: {
            schema: updateToolOutputSchema(),
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                const stats = isRecord(result.stats) ? result.stats : {};
                const text = result.ok
                    ? `Updated subtask ${String(result.subtaskId ?? '')}：${String(result.status ?? '')}`
                        + `(Complete ${Number(stats.done ?? 0)}/${Number(stats.total ?? 0)}, blocked ${Number(stats.blocked ?? 0)}）`
                    : `Update failed${result.code ? `（${String(result.code)}）` : ''}：${String(result.error ?? result.hint ?? 'unknown error')}`;
                return textContent(text);
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args);
            if (!parsed)
                throw new Error('Parameter must be a JSON object');
            const result = await runtime.updateStatus(exec.agent, parsed);
            return result;
        },
    };
}
/**
 * [1.11.0] Requirements change → The only entrance to re-planning (T4 C-11 / T7).
 *
 * The trigger condition is written in the description of tool, because "when should we re-plan" is a semantic judgment, and the code cannot guess:
 *  - During execution, the user puts forward new requirements and the original arrangement is no longer tenable;
 *  - acceptance criteria/deliverable changes, the completion of the old subtask is no longer equal to the result required by the user;
 *  - upstreamThe conclusion overturns the premise of subsequent steps.
 * Do not use this tool when you are just adding explanations and not changing the scope (that will leave a batch of "replanned" old rows in vain).
 * Use the note of `dsh_workplan_update` instead.
 *
 * The old state is not Delete: `planReplan()` writes `supersededAt/replacedBy` on plan definition,
 * `applyReplanStatuses()` writes `closure:'replanned'` + `replannedFrom` on the status bar,
 * The two are two mirror written at the same time; the old row is retained for traceability, is not included in the remaining items, and is no longer scheduled.
 * Replanning itself does not perform new lines - another call to `dsh_workplan_dispatch` must be made.
 */
function createReplanTool(runtime) {
    return {
        name: 'dsh_workplan_replan',
        description: 'Replanning when requirements change (cancel/replace/add); during execution, default returns REPLAN_PLAN_RUNNING, and passing abortRunning:true can gracefully terminate the outdated task in transit and immediately replan; it must be dispatched after success.',
        parameters: {
            type: 'object',
            properties: {
                planId: { type: 'string' },
                reason: { type: 'string' },
                changeText: { type: 'string' },
                abortRunning: {
                    type: 'boolean',
                    description: 'Optional: true to stop the current obsolete in-transit dispatch and apply the replan immediately to avoid continuing to burn token for the old target.',
                },
                changes: {
                    type: 'array',
                    description: '1 to 12 subtask changes (number and structure of backend hard checks)',
                    items: {
                        type: 'object',
                        properties: {
                            subtaskId: { type: 'string' },
                            action: { type: 'string', enum: ['cancel', 'replace', 'add'] },
                            reason: { type: 'string' },
                            replacement: {
                                type: 'object',
                                properties: {
                                    id: { type: 'string' },
                                    title: { type: 'string' },
                                    department: { type: 'string', enum: [...DEPARTMENT_IDS] },
                                    role: { type: 'string' },
                                    objective: { type: 'string' },
                                    method: { type: 'array', items: { type: 'string' } },
                                    inputs: { type: 'array', items: { type: 'string' } },
                                    outputs: { type: 'array', items: { type: 'string' } },
                                    acceptance: { type: 'array', items: { type: 'string' } },
                                    qualityRequirements: { type: 'array', items: { type: 'string' } },
                                    reasoningEffort: { type: 'string', enum: ['low', 'medium', 'high', 'xhigh', 'max'] },
                                    risk: { type: 'string' },
                                },
                                additionalProperties: false,
                            },
                            newSubtask: {
                                type: 'object',
                                properties: {
                                    id: { type: 'string' },
                                    title: { type: 'string' },
                                    objective: { type: 'string' },
                                    department: { type: 'string', enum: [...DEPARTMENT_IDS] },
                                    role: { type: 'string' },
                                    method: { type: 'array', items: { type: 'string' } },
                                    inputs: { type: 'array', items: { type: 'string' } },
                                    outputs: { type: 'array', items: { type: 'string' } },
                                    acceptance: { type: 'array', items: { type: 'string' } },
                                    dependsOn: { type: 'array', items: { type: 'string' } },
                                    qualityRequirements: { type: 'array', items: { type: 'string' } },
                                    reasoningEffort: { type: 'string', enum: ['low', 'medium', 'high', 'xhigh', 'max'] },
                                    risk: { type: 'string' },
                                    reason: { type: 'string' },
                                },
                                required: ['title', 'objective'],
                                additionalProperties: false,
                            },
                        },
                        required: ['subtaskId', 'action'],
                        additionalProperties: false,
                    },
                },
            },
            required: ['reason', 'changes'],
            additionalProperties: false,
        },
        output: {
            schema: replanToolOutputSchema(),
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    return textContent(`Replanning failed${result.code ? `（${String(result.code)}）` : ''}：${String(result.error ?? result.hint ?? 'unknown error')}`
                        + (result.code === 'REPLAN_PLAN_RUNNING'
                            ? '｜The changes have been recorded and will wait until the end of this round (dispatch After returning) use the same group again changes retry.'
                            : ''));
                }
                const marks = Array.isArray(result.marks) ? result.marks : [];
                const added = Array.isArray(result.added) ? result.added : [];
                const changed = marks
                    .map((mark) => `${String(mark?.subtaskId ?? '')}→${Array.isArray(mark?.replacedBy) && mark.replacedBy.length > 0 ? mark.replacedBy.join('、') : 'Cancel'}`)
                    .join('，');
                const fresh = added.map((item) => String(item?.subtaskId ?? '')).filter(Boolean).join('、');
                return textContent(`plan ${String(result.planId ?? '')} Replanned to revision r${Number(result.planRevision ?? 0)}`
                    + (changed ? `|Affected:${changed}` : '')
                    + (fresh ? `｜Newly added:${fresh}` : '')
                    + '｜Old rows are retained as "replanned" (retroactive, not included in remaining items, and no longer scheduled)'
                    + '|Next step: call dsh_workplan_dispatch to execute the new line.');
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.replanPlan(exec.agent, parsed);
        },
    };
}
function createCancelTool(runtime) {
    return {
        name: 'dsh_workplan_cancel',
        description: 'Cancel (cancelled) or replace (superseded, subject to V1-V8 mapping coverage and user confirmation) plan; Cancel≠ completed.',
        parameters: {
            type: 'object',
            properties: {
                planId: { type: 'string' },
                reason: { type: 'string' },
                disposition: { type: 'string', enum: ['cancelled', 'superseded'] },
                supersededBy: {
                    type: 'object',
                    properties: {
                        planId: { type: 'string' },
                        mapping: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    from: { type: 'string' },
                                    to: { type: 'string' },
                                    basis: { type: 'string' },
                                },
                                required: ['from', 'to', 'basis'],
                                additionalProperties: false,
                            },
                        },
                    },
                    required: ['planId', 'mapping'],
                    additionalProperties: false,
                },
            },
            additionalProperties: false,
        },
        output: {
            schema: cancelToolOutputSchema(),
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    return textContent(`Disposal failed${result.code ? `（${String(result.code)}）` : ''}：`
                        + `${String(result.error ?? 'unknown error')}`);
                }
                const stats = isRecord(result.stats) ? result.stats : {};
                if (result.phase === 'superseded') {
                    const by = isRecord(result.supersededBy) ? result.supersededBy : {};
                    return textContent(`plan ${String(result.planId ?? '')} Superseded: inherited from plan ${String(by.planId ?? '')}`
                        + `(Map ${Number(by.coveredCount ?? 0)}/${Number(by.requiredCount ?? 0)}, digest has been recalculated)`
                        + `｜Source plan is still ${Number(stats.done ?? 0)}/${Number(stats.total ?? 0)}: being replaced does not mean completion,`
                        + 'The present source plan must not be present, and only artifacts of the undertaker plan that pass the delivery readiness check can be used.');
                }
                const cancelledIncomplete = result.phase !== 'done';
                return textContent(`Already Cancelplan ${String(result.planId ?? '')}：${String(result.reason ?? 'UserCancel')}`
                    + `(Complete ${Number(stats.done ?? 0)}/${Number(stats.total ?? 0)}）`
                    + (cancelledIncomplete
                        ? '｜The plan is still incomplete: do not present it, do not write "Completed", and begin the reply with "Unfinished: Remaining N items and reasons".'
                        : '｜plan has been All done before.'));
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args);
            if (!parsed)
                throw new Error('Parameter must be a JSON object');
            return runtime.cancelPlan(exec.agent, parsed);
        },
    };
}
function createFollowupTool(runtime) {
    return {
        name: 'dsh_workplan_followup',
        description: 'Submit follow-up instructions to the direct child session (no change in status does not mean completion).',
        parameters: {
            type: 'object',
            properties: {
                sessionId: {
                    type: 'string',
                },
                message: {
                    type: 'string',
                },
            },
            required: ['sessionId', 'message'],
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    sessionId: { type: 'string' },
                    messageId: { type: 'string' },
                    code: { type: 'string' },
                    error: { type: 'string' },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    return textContent(`follow-up undelivered:${String(result.error ?? result.code ?? 'unknown error')}`);
                }
                return textContent(`Already submitted to sub-session ${String(result.sessionId ?? '')} Delivery follow-up`
                    + (result.messageId ? `（messageId ${String(result.messageId)}）` : '')
                    + '. Delivery only means that the message has been received; the interface status will not change until the child\'s own turn ends normally.');
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.followupTool(exec.agent, parsed, exec.signal);
        },
    };
}
/**
 * [1.11.0] Child → Parent's only reverse channel (T4 C-09 / T6 M5).
 *
 * Why do we need to have independent tool instead of letting subagent write `question` in the result block: the result block is only in
 * The child session was only seen by the parent session when it was finished. At that time, the child session had stopped, and the request for instructions could not be distinguished from "Ended".
 * main agent will only find out after the next dispatch that someone is waiting for an answer. Please ask for instructions on this tool
 * Advance to the "still running" moment and leave `closure:'escalated'` on the status bar.
 */
function createEscalateTool(runtime) {
    return {
        name: 'dsh_workplan_escalate',
        description: 'When subagent/expert encounters obstacles, the report is set to "waiting for instructions", and then stops writing and waits for the reply from the parent session instruct (rescheduling is prohibited before the reply).',
        parameters: {
            type: 'object',
            properties: {
                subtaskId: {
                    type: 'string',
                },
                question: {
                    type: 'string',
                },
                options: {
                    type: 'array',
                    items: { type: 'string' },
                },
                needs: {
                    type: 'array',
                    items: { type: 'string' },
                },
            },
            required: ['question'],
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    planId: { type: 'string' },
                    subtaskId: { type: 'string' },
                    status: { type: 'string' },
                    closure: { type: 'string' },
                    question: { type: 'string' },
                    code: { type: 'string' },
                    error: { type: 'string' },
                    message: { type: 'string' },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    return textContent(`Report unregistered:${String(result.error ?? result.code ?? 'unknown error')}`
                        + '｜Instead of writing "status":"blocked" and appending "question" in the result block, it will still be counted as a request.');
                }
                return textContent(`${String(result.subtaskId ?? '')} Registered as "Pending Instruction"`
                    + (result.alreadyEscalated ? '(Already registered before and not submitted again)' : '')
                    + `：${String(result.question ?? '')}`
                    + '｜Stop advancing now and do read-only verification; wait for instructions from main agent/department lead before continuing. The third-level request is prohibited from being reassigned to other clients before being answered.');
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.escalateTool(exec.agent, parsed);
        },
    };
}
/**
 * [2.3.9][T4b] The third layer dispatchtool (user mandatory requirement 4/5): dedicated to department lead.
 *
 * User request 4 Original text: "The person in charge of the relevant department assigned to the relevant task must then assign the task you assigned,
 * After comprehensively, comprehensively, and in-depth sorting out, researching, and thinking, we can then reasonably allocate relevant information to this organization.
 * The world's top expert in related fields (department team member role has been Cancel). "
 *
 * The implementation is a two-step hard process (server-side verification, prompt cannot bypass it):
 *  - `review`: Submit "start work evidence + division of labor table" (step 1/2/3 of the five steps of startPhases +
 *    member/role/task/reasoningEffort of each subordinate); the division of labor table must also contain
 *    ≥1 expert (top expert); department team member role has been changed to Cancel (3.0.0).
 *  - `dispatch`: unregistered review product ⇒ hard gate rejected; derived for each subordinate after registration
 *    The third layer sub-session (leaf layer, the fourth layer is hard rejected by the absolute depth limit of host), the reasoning level is
 *    Legal set of current model family (qwen→low/medium/xhigh; non-qwen→low/high/max)
 *    Clamp and leave traces, take effect throughout the entire process of agentOptions (requirement 5).
 *  - `direct`: [2.5.5][T3] low (including non-configuration is deemed to be low) The person in charge of task will perform the registration in person:
 *    Only startPhases start evidence (problemAnalysis/approach ≥40 words, approachBasis/
 *    resources/prepared/evidence ≥20 words, tools ≥10) + optional reasoningEffort='low',
 *    Reject consolidation/division of work schedule. [3.2.3] Sequential reasoning chain task exception: the person in charge must execute it personally
 *    Self-assessment complex file reasoningEffort (qwen: medium/xhigh; non-qwen: high/max), not allowed
 *    low——Missing/low/non-legal file of this family is hard to reject; after registration, the platform will continue according to this file (execute session again)
 *    Executed personally (documentation synchronized, gate in runtime/llm-rules).
 *
 * The permission model is the same as escalate: registered at the plugin root, visible to all session, `execute` is internally controlled by
 * runtime.delegateTool Press "The caller must be the department lead child session of a certain row in the plan" to perform a hard check.
 */
function createDelegateTool(runtime) {
    return {
        name: 'dsh_workplan_delegate',
        description: `Person in charge/expertdispatchtool: review(startPhases+consolidation), dispatch(send expert,${MIN_COMPLEX_DELEGATE_MEMBERS}-${MAX_COMPLEX_DELEGATE_MEMBERS}person), direct (personal execution: ordinary low/sequence chain complex file), status (check status), self_effort (expert self-configured file + basis + startPhases + timeNotice).`,
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['review', 'dispatch', 'direct', 'status', 'self_effort'], description: 'review/dispatch/direct/status/self_effort (self_effort must be accompanied by a timeNotice estimate before the start of construction)' },
                reasoningEffort: { type: 'string', enum: ['low', 'medium', 'high', 'xhigh', 'max'] },
                complexityRationale: { type: 'string' },
                complexityReason: { type: 'string', enum: ['facts', 'dependencies', 'verification-difficulty'] },
                member: { type: 'string' },
                startPhases: {
                    type: 'object',
                    properties: {
                        planning: {
                            type: 'object',
                            properties: {
                                problemAnalysis: { type: 'array', items: { type: 'string' } },
                                resources: { type: 'array', items: { type: 'string' } },
                                tools: { type: 'array', items: { type: 'string' } },
                                approach: { type: 'array', items: { type: 'string' } },
                                approachBasis: { type: 'array', items: { type: 'string' } },
                            },
                            required: ['problemAnalysis', 'approach', 'approachBasis', 'resources', 'tools'],
                            additionalProperties: false,
                        },
                        preparation: {
                            type: 'object',
                            properties: {
                                prepared: { type: 'array', items: { type: 'string' } },
                                evidence: { type: 'array', items: { type: 'string' } },
                            },
                            required: ['prepared', 'evidence'],
                            additionalProperties: false,
                        },
                    },
                    required: ['planning', 'preparation'],
                    additionalProperties: false,
                },
                timeNotice: {
                    type: 'object',
                    description: 'ESTIMATE_INVALID)',
                    properties: {
                        declaredMinutes: { type: 'integer', description: 'Estimated time (positive integer from 1 to 10080 minutes)' },
                        reason: { type: 'string' },
                    },
                    required: ['declaredMinutes'],
                    additionalProperties: false,
                },
                consolidation: {
                    type: 'object',
                    properties: {
                        taskReasoningEffort: { type: 'string', enum: ['low', 'medium', 'high', 'xhigh', 'max'] },
                        assignments: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    member: { type: 'string' },
                                    role: { type: 'string', enum: ['expert'] },
                                    task: { type: 'string' },
                                    qualityRequirements: { type: 'array', items: { type: 'string' } },
                                    reasoningEffort: { type: 'string', enum: ['low', 'medium', 'high', 'xhigh', 'max'] },
                                    startPhases: {
                                        type: 'object',
                                        description: 'Optional pre-registration (recommended): Comes with planning + preparation to avoid running phase-0, saving 1 independent time',
                                        properties: {
                                            planning: {
                                                type: 'object',
                                                properties: {
                                                    problemAnalysis: { type: 'array', items: { type: 'string' } },
                                                    resources: { type: 'array', items: { type: 'string' } },
                                                    tools: { type: 'array', items: { type: 'string' } },
                                                    approach: { type: 'array', items: { type: 'string' } },
                                                    approachBasis: { type: 'array', items: { type: 'string' } },
                                                },
                                            },
                                            preparation: {
                                                type: 'object',
                                                properties: {
                                                    prepared: { type: 'array', items: { type: 'string' } },
                                                    evidence: { type: 'array', items: { type: 'string' } },
                                                },
                                            },
                                        },
                                    },
                                    timeNotice: {
                                        type: 'object',
                                        description: 'Optional pre-registration: the estimated time consumption of expert (attached with startPhases can be exempted from expert phase-0)',
                                        properties: {
                                            declaredMinutes: { type: 'integer' },
                                            reason: { type: 'string' },
                                        },
                                    },
                                },
                                required: ['member', 'role', 'task', 'qualityRequirements'],
                                additionalProperties: false,
                            },
                        },
                    },
                    required: ['assignments'],
                    additionalProperties: false,
                },
            },
            required: ['action'],
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    planId: { type: 'string' },
                    subtaskId: { type: 'string' },
                    action: { type: 'string' },
                    code: { type: 'string' },
                    error: { type: 'string' },
                    hint: { type: 'string' },
                    consolidation: { type: 'object' },
                    members: { type: 'array', items: { type: 'object' } },
                    delegates: { type: 'array', items: { type: 'object' } },
                    clamped: { type: 'array', items: { type: 'object' } },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    return textContent(`The third layer dispatch is not executed:${String(result.error ?? result.code ?? 'unknown reason')}`);
                }
                if (result.action === 'review') {
                    const members = Array.isArray(result.members) ? result.members : [];
                    const clamped = Array.isArray(result.clamped) ? result.clamped : [];
                    return textContent(`The carding product has been registered (${String(result.subtaskId ?? '')}): division of labor ${members.length} Nameexpert`
                        + `(All are experts; department team member role has been changed to Cancel)`
                        + (clamped.length ? `;The out-of-bounds level has been clamped ${clamped.length} strip(${clamped.map((c) => `${c.member}:${c.requested}→${c.corrected}`).join('、')}）` : '')
                        + '|Next step: action="dispatch" is officially dispatch.');
                }
                if (result.action === 'dispatch') {
                    const delegates = Array.isArray(result.delegates) ? result.delegates : [];
                    return textContent(`The third layer has been dispatch ${delegates.length} Person:`
                        + delegates.map((d) => `${d?.member ?? '?'}(expert/${d?.effort ?? '?'}/${d?.status ?? '?'})`).join('、')
                        + '｜The lower-level conclusions will be sent back to this session; the final result block will be written after the summary is collected and verified. action="status" can check the progress.');
                }
                if (result.action === 'direct') {
                    const effort = String(result.effectiveEffort ?? result.reasoningEffort ?? 'low');
                    return textContent(`${String(result.subtaskId ?? '')} Personally execute the start of work evidence has registered (tier ${effort}）`
                        + (result.continued ? '｜The platform has been connected according to this file phase-1, do not redo the first three steps.' : `｜${String(result.hint ?? 'You can start the fourth step directly.')}`));
                }
                if (result.action === 'self_effort') {
                    const effort = String(result.selfEffort ?? result.effectiveEffort ?? result.reasoningEffort ?? '?');
                    return textContent(`${String(result.subtaskId ?? '')} expert self-matching file has been registered (${String(result.member ?? '')}｜tier ${effort}）`
                        + `｜${String(result.hint ?? 'The platform will continue phase-1 according to the self-configured file. Please wait to continue or end this step.')}`);
                }
                const delegates = Array.isArray(result.delegates) ? result.delegates : [];
                return textContent(`${String(result.subtaskId ?? '')} The third level state: combing${result.consolidation ? 'Registered' : 'Not registered'};Subordinate ${delegates.length} people`
                    + (delegates.length ? `（${delegates.map((d) => `${d?.member ?? '?'}:${d?.status ?? '?'}`).join('、')}）` : '')
                    + `｜${String(result.hint ?? '')}`);
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.delegateTool(exec.agent, parsed, exec?.signal);
        },
    };
}
/**
 * [1.13.0→3.0.8] The fourth step (verify phase) is plugin verification tool (user 2026-11-05; five-step caliber).
 *
 * The five-step working method requires department Agent to first sort out the problem (the first step), then study the resources/tool/solution (the second step),
 * Then prepare everything (the third step), execute and verify each item (the fourth step), and finally wrap up and review (the fifth step).
 * This tool only does one thing: receive the five-step evidence and give a verification conclusion. Missing planning/preparation
 * /execution evidence will be rejected by `runtime.verifySubtask` as `PHASE_GATE` and list the items to be filled.
 * Avoid skipping the first three steps and directly declare that the verification passed.
 *
 * Note (2.0.2 correction): The "first and second phase disabled dsh-workplan plugin" of 2026-11-05 are
 * The process constraints for this optimization session are not product rules for all subsequent sessions; plugin is not globally disabled.
 */
export function createVerifyTool(runtime) {
    return {
        name: 'dsh_workplan_verify',
        description: 'departmentsubagent The fourth step is optional self-check (it is not necessary to adjust, the settlement gate is verified with the same caliber; zero exceptions can be passed retrospective:{"noIssues":true}, checks can be omitted).',
        parameters: {
            type: 'object',
            properties: {
                subtaskId: { type: 'string' },
                phases: {
                    type: 'object',
                    properties: {
                        planning: { type: 'object' },
                        preparation: { type: 'object' },
                        execution: {
                            type: 'object',
                            properties: {
                                steps: { type: 'array', items: { type: 'string' } },
                                deviations: { type: 'array', items: { type: 'string' } },
                            },
                            required: ['steps'],
                        },
                        verification: {
                            type: 'object',
                            properties: {
                                allPassed: { type: 'boolean' },
                                checks: { type: 'array', items: { type: 'object' } },
                                requirementCheck: { type: 'string' },
                                retrospective: {
                                    type: 'object',
                                    properties: {
                                        noIssues: { type: 'boolean' },
                                        problems: { type: 'array', items: { type: 'string' } },
                                        detours: { type: 'array', items: { type: 'string' } },
                                        resolutions: { type: 'array', items: { type: 'string' } },
                                        prevention: { type: 'array', items: { type: 'string' } },
                                    },
                                },
                            },
                            required: ['retrospective'],
                        },
                    },
                    required: ['execution', 'verification'],
                },
            },
            required: ['phases'],
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    passed: { type: 'boolean' },
                    phase: { type: 'string' },
                    planId: { type: 'string' },
                    subtaskId: { type: 'string' },
                    summary: { type: 'string' },
                    gaps: { type: 'array', items: { type: 'string' } },
                    code: { type: 'string' },
                    error: { type: 'string' },
                    message: { type: 'string' },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    const gaps = Array.isArray(result.gaps) ? result.gaps.slice(0, 5).join('；') : '';
                    return textContent(`plugin verification failed (${String(result.code ?? 'FAILED')}）：${String(result.error ?? 'unknown reason')}`
                        + (gaps ? `|Need to complete:${gaps}` : '')
                        + '｜Repair first and then report back, don’t end with done.');
                }
                return textContent(`${String(result.subtaskId ?? '')} Step 4 Verification Passed:${String(result.summary ?? '')}`
                    + '｜Write the same phases into the result block and submit.');
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.verifyTool(exec.agent, parsed);
        },
    };
}
/**
 * [2.0.0] Read-only entrance to permanent lesson memory (self-study requirement of user 2026-11-05).
 *
 * No writing action is provided: the memory can only be written by the chain "Fourth step review passed → Completed judgment".
 * Prevent main agent from handwriting a "lesson" afterwards to bypass the real review evidence.
 */
function createLessonsTool(runtime) {
    return {
        name: 'dsh_workplan_lessons',
        description: 'Read-only query of permanent lesson memory (list/search/stats).',
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['list', 'search', 'stats'] },
                department: { type: 'string' },
                query: { type: 'string' },
                limit: { type: 'number' },
            },
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    file: { type: 'string' },
                    total: { type: 'number' },
                    repeated: { type: 'number' },
                    lessons: { type: 'array', items: { type: 'object' } },
                    departments: { type: 'array', items: { type: 'object' } },
                    error: { type: 'string' },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok)
                    return textContent(`Lesson memory read failed:${String(result.error ?? 'unknown reason')}`);
                const file = String(result.file ?? '');
                if (Array.isArray(result.departments)) {
                    const rows = result.departments.map((item) => `${item.department}:${item.count}`).join('、') || '(empty)';
                    return textContent(`Permanent lesson memory: total ${String(result.total ?? 0)} bar, which occurs repeatedly ${String(result.repeated ?? 0)} class; distribution ${rows};File ${file}`);
                }
                const lessons = Array.isArray(result.lessons) ? result.lessons : [];
                if (lessons.length === 0)
                    return textContent(`The permanent lesson memory is empty (${file}）`);
                const lines = lessons.slice(0, 8).map((item) => `- [${String(item.department ?? '')}] ${String(item.title ?? '')}（${String(item.occurrences ?? 1)} times)`
                    + `|Question:${String((item.problems ?? []).join('；'))}`
                    + `｜Prevention:${String((item.prevention ?? []).join('；'))}`);
                return textContent(`Permanent lesson memory (${lessons.length}/${String(result.total ?? lessons.length)} article, document ${file}）：\n${lines.join('\n')}`);
            },
        },
        async execute(args, exec) {
            return runtime.lessonsTool(exec.agent, asObject(args) ?? {});
        },
    };
}
/**
 * [1.11.0] Master → Sub indication channel (T4 C-10 / T6 M6).
 *
 * Server-side hard check: The caller is the direct parent of the target child session session (root session replies to the first layer department line,
 * department lead replies to the third-layer leaf sent by himself; strictly lineage, non-direct connections will be rejected),
 * Target `closure:'escalated'`, `childId` is the direct child of the caller session, instruction
 * Not empty and ≤4000 characters. The status does not change when delivery fails - "I sent it" and "It was received" are required
 * It's two things, otherwise the interface will be an instruction that no one will execute.
 */
function createInstructTool(runtime) {
    return {
        name: 'dsh_workplan_instruct',
        description: 'Issue the decision to the direct sub-session/original expert "waiting for instructions" and resume execution (reassignment is prohibited while waiting for instructions).',
        parameters: {
            type: 'object',
            properties: {
                planId: {
                    type: 'string',
                },
                subtaskId: {
                    type: 'string',
                },
                member: {
                    type: 'string',
                },
                sessionId: {
                    type: 'string',
                },
                instruction: {
                    type: 'string',
                },
            },
            // subtaskId is an optional omission in runtime.instructTool (omission = speaks to the entire current plan),
            // Forcing the schema to be mandatory will prevent the model from asking questions when it does not know the subtaskId, and will directly replace it with a made-up id.
            required: ['instruction'],
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    planId: { type: 'string' },
                    subtaskId: { type: 'string' },
                    status: { type: 'string' },
                    closure: { type: 'string' },
                    revision: { type: 'number' },
                    messageId: { type: 'string' },
                    deliveryReady: { type: 'boolean' },
                    code: { type: 'string' },
                    error: { type: 'string' },
                    hint: { type: 'string' },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    return textContent(`Instruction not issued:${String(result.error ?? result.code ?? 'unknown error')}`
                        + (result.hint ? `|Next step:${String(result.hint)}` : ''));
                }
                return textContent(`${String(result.subtaskId ?? '')} Instructions received and execution resumed (revision ${String(result.revision ?? '')}）`
                    + (result.messageId ? `，messageId ${String(result.messageId)}` : '')
                    + '｜The bank is now Show "Instruction received"; it is still not allowed to deliver before completion, and it needs to wait for it to report the result.');
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.instructTool(exec.agent, parsed, exec.signal);
        },
    };
}
/**
 * [3.0.1] Approval gate·Explicit press and hold (the half of the double insurance that is not recognized by the dependency keyword).
 * The same permission model as dispatch: registered at the plugin root, execute isRootSession internal hard verification.
 */
function createHoldTool(runtime) {
    return {
        name: 'dsh_workplan_hold',
        description: 'Press and hold the "Authentication Gate" of the unstarted game. It will be prohibited until the user approves it; use release to cancel it.',
        parameters: {
            type: 'object',
            properties: {
                planId: {
                    type: 'string',
                },
                reason: {
                    type: 'string',
                },
            },
        },
        /*
         * [3.0.1-activation hotfix] Mandatory contract for DSH tools.register(): every tool must declare
         * output { schema, render, presentationMeta? }（dsh-tools/src/index.ts
         * register() verification, if output or render is not function, a TypeError will be thrown). Previous articletool
         * Hang render directly on the root of tool, the entire output package is missing, and host will be thrown away after registration.
         * 「tool "dsh_workplan_hold" must declare output { schema, render, presentationMeta? }」，
         * The entire plugin entry enable failed (both web/headless profiles were linked to the same source via symbolic links).
         * This is aligned with the other 12 tool in the file with the same writing style: the schema covers runtime.holdTool
         * All returns the shape (ok/planId/alreadyHeld/hold/code/error), render according to the host contract
         * Receives (args, value) and returns ContentBlock[](textContent).
         */
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    planId: { type: 'string' },
                    alreadyHeld: { type: 'boolean' },
                    hold: { type: 'object', additionalProperties: true },
                    code: { type: 'string' },
                    error: { type: 'string' },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    return textContent(`Failed to hold plan:${String(result.error ?? 'unknown error')}（${String(result.code ?? '')}）`);
                }
                if (result.alreadyHeld)
                    return textContent('plan is already under the approval gate, no need to press it again.');
                return textContent(`plan ${String(result.planId ?? '')} Already set as an approval gate: no access is allowed until the user explicitly approves it.`);
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.holdTool(exec.agent, parsed);
        },
    };
}
/**
 * [3.0.1] Approval gate·Lift and run: the only legal exit for "the user has explicitly approved".
 */
function createReleaseTool(runtime) {
    return {
        name: 'dsh_workplan_release',
        description: 'Lift the "approval gate" trace and immediately dispatch (same as dispatch gate; only root session).',
        parameters: {
            type: 'object',
            properties: {
                planId: { type: 'string' },
                note: { type: 'string' },
                startPhases: { type: 'object' },
                mode: { type: 'string', enum: ['wait', 'async'] },
            },
        },
        /*
         * [3.0.1-activation hotfix] Same contract fix as dsh_workplan_hold: output { schema, render }
         * Mandatory for tools.register(). schema overrides the All return form of runtime.releaseTool
         * (ok/gateReleased/planId/note/hold/dispatch/code/error; dispatch is dispatchTool
         * the complete result object, leaving the open object unclipped). render semantic correction: determine "cannot be released"
         * Subject to gateReleased - the original implementation only looks at ok===false and will interpret "the gate has been released but startPhases
         * "gate reject dispatch" false positive is not cleared (the branch ok is exactly false but the gate has been loosened).
         */
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    gateReleased: { type: 'boolean' },
                    planId: { type: 'string' },
                    note: { type: 'string' },
                    hold: { type: 'object', additionalProperties: true },
                    dispatch: { type: 'object', additionalProperties: true },
                    code: { type: 'string' },
                    error: { type: 'string' },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (result.gateReleased !== true) {
                    return textContent(`Unable to release gate:${String(result.error ?? 'unknown error')}（${String(result.code ?? '')}）`);
                }
                if (result.dispatch && result.dispatch.ok === false) {
                    return textContent(`The approval gate has been lifted, but dispatch failed:${String(result.dispatch.error ?? '')}（${String(result.dispatch.code ?? '')}）`);
                }
                return textContent(`The recognition gate has been lifted (${String(result.hold?.reason ?? '')}), plan has started execution.`);
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.releaseTool(exec.agent, parsed, exec.signal);
        },
    };
}
/**
 * [1.11.0] Processing entrance for cross-department requirements (user m00687).
 *
 * The `needs` proposed by subagent will automatically become an open handoff and enter delivery gate;
 * Only the root session can use this tool to assign requests to department, write replies, or determine that no action is required. This is
 * "Cross-department collaboration must have a beginning and an end" is the only manual exit to avoid the need to just stay in the prompt.
 */
function createHandoffTool(runtime) {
    return {
        name: 'dsh_workplan_handoff',
        description: 'Handle cross-department needs needs (list/assign/resolve/close, only root session); block delivery if not handled.',
        parameters: {
            type: 'object',
            properties: {
                action: {
                    type: 'string',
                    enum: ['list', 'assign', 'resolve', 'close'],
                },
                planId: {
                    type: 'string',
                },
                subtaskId: {
                    type: 'string',
                },
                handoffId: {
                    type: 'string',
                },
                department: {
                    type: 'string',
                    // The runtime only recognizes the DEPARTMENTS closed set. Writing a free string in the schema will cause the model to guess one first.
                    // The non-existent department name will be rejected by INVALID_DEPARTMENT again (one more round of burning).
                    enum: [...DEPARTMENT_IDS],
                },
                response: {
                    type: 'string',
                },
            },
            required: ['action'],
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    ok: { type: 'boolean' },
                    planId: { type: 'string' },
                    subtaskId: { type: 'string' },
                    handoff: { type: 'object' },
                    count: { type: 'number' },
                    handoffs: { type: 'array' },
                    deliveryReady: { type: 'boolean' },
                    code: { type: 'string' },
                    error: { type: 'string' },
                    hint: { type: 'string' },
                },
                required: ['ok'],
                additionalProperties: true,
            },
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                if (!result.ok) {
                    return textContent(`Disposal is not effective:${String(result.error ?? result.code ?? 'unknown error')}`);
                }
                if (Array.isArray(result.handoffs)) {
                    if (result.handoffs.length === 0)
                        return textContent('There are no pending cross-department requests.');
                    return textContent(`Pending cross-department requirements ${result.handoffs.length} Article: \n`
                        + result.handoffs.slice(0, 10).map((item) => `- ${String(item.subtaskId)} ${String(item.id)}｜${String(item.status)}`
                            + `${item.department ? ` → ${String(item.department)}` : ''}｜${String(item.request)}`).join('\n'));
                }
                return textContent(`${String(result.subtaskId ?? '')} ${String(result.handoff?.id ?? '')} has been updated to ${String(result.handoff?.status ?? '')}`
                    + `｜${result.deliveryReady === true ? 'Delivery gate passed' : 'Delivery gate still not passed'}`
                    + `｜${String(result.hint ?? '')}`);
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.handoffTool(exec.agent, parsed, exec.signal);
        },
    };
}
function createStatusTool(runtime) {
    return {
        name: 'dsh_workplan_status',
        description: 'Read-only view the status and progress of plan (do not dispatch, do not change the status).',
        parameters: {
            type: 'object',
            properties: {
                planId: {
                    type: 'string',
                },
            },
            additionalProperties: false,
        },
        output: {
            schema: statusToolOutputSchema(),
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                const stats = isRecord(result.stats) ? result.stats : {};
                const runtimeInfo = isRecord(result.runtime) ? result.runtime : {};
                /*
                 * [1.8.14] Every answer names the loaded build, including the failure
                 * path. The restart verification in the incident report (§14.6 step 2)
                 * called `status` before any plan existed and got bare `NO_PLAN`, so it
                 * could not confirm which build was answering.
                 */
                const startedAt = Number(runtimeInfo.startedAt) || 0;
                const identity = [
                    typeof result.version === 'string' ? `v${result.version}` : '',
                    typeof runtimeInfo.buildHash === 'string' ? `build ${runtimeInfo.buildHash}` : '',
                    Number(runtimeInfo.pid) > 0 ? `pid ${Number(runtimeInfo.pid)}` : '',
                    startedAt > 0
                        ? `start ${new Date(startedAt).toLocaleString('zh-CN', { hour12: false })}`
                        : '',
                ].filter(Boolean).join('｜');
                if (!result.ok) {
                    return textContent(`Query failed:${String(result.error ?? 'unknown error')}`
                        + (identity ? `（${identity}）` : ''));
                }
                const running = result.running === true;
                const planner = isRecord(result.planner) ? result.planner : null;
                const statuses = Array.isArray(result.statuses) ? result.statuses : [];
                /*
                 * [2.2.3][N1] model can be completed: planner and noticeChannel were only structured before.
                 * value, DSH only writes the render text into conversation, causing D5/D1-b to be structurally unreadable.
                 * Only read-only display is done here, the state machine is not changed; missing fields are not fabricated.
                 */
                const plannerLine = planner
                    ? `Planner: Reasoning Level ${String(planner.reasoningEffort ?? 'Not recorded')}`
                        + `｜Source ${String(planner.reasoningEffortSource ?? 'Not recorded')}`
                        + `|Judgment ${String(planner.outcome ?? 'Not recorded')}`
                        + (typeof planner.model === 'string' && planner.model ? `|Model ${planner.model}` : '')
                    : '';
                /*
                 * [3.2.9] KV prefix cache read-only display: Show only if there is real usage; 0 rows will not be refreshed if there is no data.
                 * It also does not imply "KV has been shared" - plugin cannot get the internal tensors of the model and only reports supplier measurements.
                 */
                const cache = isRecord(result.cache) ? result.cache : null;
                const cacheLine = cache && Number(cache.calls ?? 0) > 0
                    ? renderCacheSummary(cache)
                    : '';
                const budget = isRecord(result.budget) ? result.budget : null;
                const budgetLine = budget && Number(cache?.calls ?? 0) > 0
                    ? `Cost tier:${String(budget.costProfile ?? 'balanced')}${budget.usageStage ? `（${String(budget.usageStage)}）` : ''}|plan consumption ${Number(budget.planTokens ?? 0).toLocaleString('en-US')} raw / ${Number(budget.planWeightedTokens ?? 0).toLocaleString('en-US')} Equivalent billing token`
                        + (Number(budget.planWeightedLimit ?? 0) > 0 ? `(Equivalent upper limit ${Number(budget.planWeightedLimit).toLocaleString('en-US')}）` : '')
                    : '';
                const quality = isRecord(result.quality) ? result.quality : null;
                const qualityLine = quality && typeof quality.tier === 'string'
                    ? `Quality assessment:${quality.tier}${typeof quality.message === 'string' && quality.message ? `｜${quality.message}` : ''}`
                    : '';
                const causalMacotLine = isRecord(result.causalMacot) ? renderCausalMacotSummary(result.causalMacot) : '';
                const channelLines = statuses
                    .filter((item) => isRecord(item?.noticeChannel))
                    .slice(0, 12)
                    .map((item) => {
                    const channel = item.noticeChannel;
                    const at = Number(channel.at) > 0
                        ? new Date(Number(channel.at)).toLocaleString('zh-CN', { hour12: false })
                        : '—';
                    const observedAt = Number(channel.observedAt) > 0
                        ? new Date(Number(channel.observedAt)).toLocaleString('zh-CN', { hour12: false })
                        : '—';
                    return `${String(item.subtaskId ?? '')} Channel:${String(channel.state ?? '')}`
                        + `｜target ${String(channel.target ?? '—')}`
                        + `｜caller ${String(channel.caller ?? '—')}`
                        + `｜at ${at}`
                        + `｜observedAt ${observedAt}`
                        + `｜reason ${String(channel.reason ?? '—')}`;
                });
                const deliverableLines = statuses
                    .filter((item) => item && item.closure !== 'replanned')
                    .slice(0, 15)
                    .map((item) => {
                    const sid = String(item.subtaskId ?? '');
                    const st = String(item.status ?? 'pending');
                    const acc = Array.isArray(item.acceptance) ? item.acceptance : [];
                    const accPass = acc.filter((a) => a?.result === 'pass').length;
                    const accTag = acc.length > 0 ? `acceptance ${accPass}/${acc.length}` : '';
                    const ds = isRecord(item.departmentSummary) ? item.departmentSummary : null;
                    const rp = isRecord(item.report) ? item.report : null;
                    const rawConclusion = String(ds?.conclusion ?? ds?.summary ?? rp?.conclusion ?? rp?.summary ?? '').replace(/\s+/g, ' ').trim();
                    const fallbackSummary = rawConclusion || String(item.error ?? item.summary ?? '')
                        .replace(/<!--\s*WORKPLAN_EVIDENCE:BEGIN\s*-->[\s\S]*?<!--\s*WORKPLAN_EVIDENCE:END\s*-->/g, '')
                        .replace(/\s+/g, ' ')
                        .trim();
                    const conclusion = fallbackSummary ? fallbackSummary.slice(0, 110) + (fallbackSummary.length > 110 ? '…' : '') : '';
                    const artifacts = (Array.isArray(item.artifacts) ? item.artifacts : [])
                        .filter((a) => a && a.exists !== false && typeof a.ref === 'string' && a.ref.trim() !== '')
                        .map((a) => String(a.ref).trim())
                        .slice(0, 3);
                    return [
                        `- ${sid} [${st}]${item.title ? ` ${String(item.title).slice(0, 40)}` : ''}`,
                        accTag,
                        conclusion ? `Conclusion:${conclusion}` : '',
                        artifacts.length > 0 ? `Products:${artifacts.join('、')}` : '',
                    ].filter(Boolean).join('｜');
                });
                return textContent([
                    `plan ${String(result.planId ?? '')}｜${running ? 'Executing' : 'Not executing'}`
                        + `｜phase:${phaseLabel(result.phase)}`
                        + `｜Complete ${Number(stats.done ?? 0)}/${Number(stats.total ?? 0)}, blocked ${Number(stats.blocked ?? 0)}`
                        + `｜${result.deliveryReady === true ? 'deliverable' : 'Not ready'}`
                        + (running && Number(result.elapsedMs ?? 0) > 0
                            ? `｜Already ${Math.round(Number(result.elapsedMs) / 1000)}s`
                            : '')
                        + (identity ? `｜${identity}` : ''),
                    plannerLine,
                    cacheLine,
                    budgetLine,
                    qualityLine,
                    causalMacotLine,
                    ...deliverableLines,
                    ...channelLines,
                ].filter(Boolean).join('\n'));
            },
        },
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.statusTool(exec.agent, parsed);
        },
    };
}
function createDispatchTool(runtime) {
    return {
        name: 'dsh_workplan_dispatch',
        description: 'dispatch or continue running plan (wait/async; idempotent). Follow the five steps to start evidenceprotocol: startPhases must be attached for the first time, if it is missing, hard reject START_EVIDENCE_MISSING; if it is not ready, you must continue dispatch.',
        parameters: {
            type: 'object',
            properties: {
                planId: { type: 'string' },
                mode: { type: 'string', enum: ['wait', 'async'] },
                startPhases: {
                    type: 'object',
                    properties: {
                        planning: {
                            type: 'object',
                            properties: {
                                problemAnalysis: { type: 'array', items: { type: 'string' } },
                                resources: { type: 'array', items: { type: 'string' } },
                                tools: { type: 'array', items: { type: 'string' } },
                                approach: { type: 'array', items: { type: 'string' } },
                                approachBasis: { type: 'array', items: { type: 'string' } },
                            },
                            required: ['problemAnalysis', 'approach', 'approachBasis', 'resources', 'tools'],
                            additionalProperties: false,
                        },
                        preparation: {
                            type: 'object',
                            properties: {
                                prepared: { type: 'array', items: { type: 'string' } },
                                evidence: { type: 'array', items: { type: 'string' } },
                            },
                            required: ['prepared', 'evidence'],
                            additionalProperties: false,
                        },
                    },
                    required: ['planning', 'preparation'],
                    additionalProperties: false,
                },
            },
            additionalProperties: false,
        },
        output: {
            schema: dispatchToolOutputSchema(),
            render(_args, value) {
                const result = isRecord(value) ? value : {};
                const stats = isRecord(result.stats) ? result.stats : {};
                const done = Number(stats.done ?? 0);
                const total = Number(stats.total ?? 0);
                const blocked = Number(stats.blocked ?? 0);
                const remaining = Math.max(0, total - done);
                const name = `plan ${String(result.planId ?? '')}`;
                if (!result.ok) {
                    // The hint carries the recovery instruction (resume, or take the work
                    // over directly); showing it in the rendered line keeps it visible
                    // even when only the summary is read.
                    return textContent(`dispatch failed:${String(result.error ?? 'unknown error')}${result.hint ? `|Next step:${String(result.hint)}` : ''}`);
                }
                /*
                 * [1.8.7] The first word decides how the model reads the round.
                 *
                 * Incident: `ok:true` + "Joined the ongoing dispatch and wait for the result (completed 10/13)"
                 * read as "done", so the model presented a half-finished report. Now an
                 * unfinished round starts with unfinished and states the only legal next
                 * move; a finished one is the only place the word finished appears.
                 */
                if (result.mode === 'async' || (result.running === true && result.joined !== true)) {
                    return textContent(`${name} Started, not yet completed: currently completed ${done}/${total}, remaining ${remaining} Item is executed by this round`
                        + `（${Math.round(elapsedSeconds(result) / 1000)}s）`
                        + '|Do not repeat dispatch; the result message will be automatically written at the end of this round. Don\'t give a final reply until the result message arrives and complete=true is confirmed.');
                }
                /*
                 * [1.8.13] All rows done is not the finish line.
                 *
                 * T5-B/D: every row said done, no structured evidence, and this branch
                 * printed completed — the model then presented. Only deliveryReady=true
                 * reaches the completion sentence; every other state names the gaps and
                 * the legal next move (dispatch, fix evidence, or report unfinished).
                 */
                if (result.deliveryReady === true) {
                    return textContent(`${name} Completed and deliverable: Complete ${done}/${total}, evidence passed`
                        + (result.joined ? '｜Already joined the ongoing dispatch and wait for the result' : ''));
                }
                const blockers = Array.isArray(result.deliveryBlockers) ? result.deliveryBlockers.slice(0, 6).join('；') : '';
                const cancelled = result.phase === 'cancelled';
                const next = cancelled
                    ? 'The plan is canceled and not complete: do not dispatch again, do not present, and begin the reply with "Unfinished: Remaining N items and reasons".'
                    : remaining > 0
                        ? 'Next step: call again dsh_workplan_dispatch The remaining items of the continuation; All done Not before present。'
                        : "Although Allsubtask has been done, evidence failed: use dsh_workplan_update to supplement verification='structured' and acceptance (result='pass' for each item), or change the corresponding items back to blocked; do not present.";
                return textContent(`${name} Not ready: Done ${done}/${total}, remaining ${remaining} item, blocked ${blocked}（${phaseLabel(result.phase)}）`
                    + (blockers ? `|evidence gap:${blockers}` : '')
                    + (result.joined ? '｜This round has returned, but plan has not reached the deliverable status' : '')
                    + `｜${next}｜Don’t write “completed/final version/delivered” and don’t give a final reply.`);
            },
        },
        // Not declaring timeoutMs: department and expert execute without tool layer 24 hour or budget derived cutoffs.
        async execute(args, exec) {
            const parsed = asObject(args) ?? {};
            return runtime.dispatchTool(exec.agent, parsed, exec.signal);
        },
    };
}
/*
 * [3.0.1] Legacy limit readers.
 *
 * childTimeoutMs / idleTimeoutMs / totalTimeoutMs and their environment
 * variables are still accepted so old profile configs do not fail validation,
 * but the runtime no longer arms any deadline from them. They must not be
 * documented or used as a way to limit department-lead or expert execution.
 */
/**
 * [1.10.4] Boolean switch: configuration items take precedence, followed by environment variables.
 *
 * Unlike `numericSetting`, explicit `false` must be expressed, so boolean is evaluated first;
 * Environment variables only accept 1/true/yes/on and are not case sensitive. Returns `false` when not configured.
 *
 * [1.10.6] Note: `autoResume` has been changed to use `autoResumeEnabledFrom` (defaultOn,
 * and `0/false/no/off` can be explicitly Off). This function is reserved for switch with the semantics of "defaultOff".
 */
/**
 * Three-state resolution of [1.11.0] `strictCompletion`: explicit configuration > explicit environment variable > default true.
 *
 * Cannot reuse `booleanSetting`: that function "is false if it is not configuration" will turn on default
 * After completing gate, turn it off (the autoResume of 1.10.6 falls on this).
 */
function strictCompletionEnabledFrom(configValue, envValue) {
    if (typeof configValue === 'boolean')
        return configValue;
    const raw = envValue === undefined || envValue === null ? '' : String(envValue).trim();
    if (raw !== '') {
        if (/^(1|true|yes|on)$/i.test(raw))
            return true;
        if (/^(0|false|no|off)$/i.test(raw))
            return false;
    }
    return true;
}
/**
 * Three-state resolution of [1.12.3] `failClosedOnIncomplete`: explicit configuration > explicit environment variable > 'auto'.
 *
 * The difference from `strictCompletionEnabledFrom` is only in the default value: `'auto'` is returned when not configured here,
 * The semantics is "headless is the only hard failure" and cannot degenerate into `false` (that is equivalent to defaultOff, the accident will recur),
 * It cannot degenerate into `true` (which will cause the interactive session to throw an error at the end).
 */
function failClosedOnIncompleteFrom(configValue, envValue) {
    if (typeof configValue === 'boolean')
        return configValue;
    const raw = envValue === undefined || envValue === null ? '' : String(envValue).trim();
    if (raw !== '') {
        if (/^(1|true|yes|on)$/i.test(raw))
            return true;
        if (/^(0|false|no|off)$/i.test(raw))
            return false;
    }
    return 'auto';
}
function booleanSetting(configValue, envName) {
    if (typeof configValue === 'boolean')
        return configValue;
    const raw = typeof process !== 'undefined' ? process.env?.[envName] : undefined;
    if (raw === undefined || raw === '')
        return false;
    return /^(1|true|yes|on)$/i.test(String(raw).trim());
}
/** [1.10.6] reads the environment variables as they are for use in three-state parsing (undefined is returned if not set). */
function settingEnv(envName) {
    return typeof process !== 'undefined' ? process.env?.[envName] : undefined;
}
function numericSetting(configValue, envName, allowZero = false) {
    const positive = (value) => Number.isFinite(value) && (allowZero ? value >= 0 : value > 0);
    if (configValue !== undefined && configValue !== null && configValue !== '') {
        const numeric = Number(configValue);
        if (positive(numeric))
            return numeric;
    }
    const raw = typeof process !== 'undefined' ? process.env?.[envName] : undefined;
    if (raw === undefined || raw === '')
        return undefined;
    const numeric = Number(raw);
    return positive(numeric) ? numeric : undefined;
}
/**
 * Hard, tool-level guards. Kept as a pure function so the contracts can be
 * pinned without mounting the whole plugin:
 *  - plan mode: only blocks dispatch, and other tool remain available (to avoid deadlock);
 *  - `present`: plan was rejected by the runtime when it was not completed (the model in the accident was before the closing gate
 *    present, once the card appears it cannot be withdrawn).
 */
export function toolGuardReason(exec, runtime) {
    if (typeof runtime.budgetGraceToolGuardReason === 'function') {
        const graceDenial = runtime.budgetGraceToolGuardReason(exec);
        if (graceDenial)
            return graceDenial;
    }
    if (exec?.name === 'dsh_workplan_dispatch' || exec?.name === 'dsh_workplan_release') {
        const session = exec?.agent?.session;
        if (session && runtime.planModeActive(session)) {
            return exec?.name === 'dsh_workplan_release'
                ? 'Currently it is plan mode: plan is waiting for user review and cannot be used. dsh_workplan_release Bypass review and start running directly; please log out plan mode and then release the gate/dispatch.'
                : 'The current plan is mode: plan has been generated. Please let the user review/exit plan mode before calling dsh_workplan_dispatch.';
        }
        return undefined;
    }
    if (exec?.name === 'wait_agent' && typeof runtime.waitAgentGuardReason === 'function') {
        return runtime.waitAgentGuardReason(exec?.agent);
    }
    if (exec?.name === 'present')
        return runtime.presentDenialReason(exec?.agent);
    return undefined;
}
export function apply(ctx, config = {}) {
    const runtime = createWorkplanRuntime(ctx, {
        // [1.8.13] The answering version must be visible in status/dispatch output,
        // not inferred from the PID.
        version: meta.version,
        // [1.8.14] ...and so must the exact loaded build (see LOADED_BUILD above).
        build: {
            pid: process.pid,
            startedAt: PROCESS_STARTED_AT,
            entryPath: LOADED_BUILD.entryPath,
            buildHash: LOADED_BUILD.buildHash,
        },
        cwd: typeof config.cwd === 'string' ? config.cwd : undefined,
        plannerTimeoutMs: numericSetting(config.plannerTimeoutMs, 'DSH_WORKPLAN_PLANNER_TIMEOUT_MS'),
        plannerIdleTimeoutMs: numericSetting(config.plannerIdleTimeoutMs, 'DSH_WORKPLAN_PLANNER_IDLE_TIMEOUT_MS'),
        childTimeoutMs: numericSetting(config.childTimeoutMs, 'DSH_WORKPLAN_CHILD_TIMEOUT_MS'),
        idleTimeoutMs: numericSetting(config.idleTimeoutMs, 'DSH_WORKPLAN_IDLE_TIMEOUT_MS'),
        totalTimeoutMs: numericSetting(config.totalTimeoutMs, 'DSH_WORKPLAN_TOTAL_TIMEOUT_MS', true),
        maxResumes: numericSetting(config.maxResumes, 'DSH_WORKPLAN_MAX_RESUMES'),
        /*
         * [1.10.6] three-state resolution: explicit configuration > explicit environment variable > defaultOn.
         * The old implementation uses `booleanSetting(..., false)`, and configuration is equal to Off, so "the budget is reached
         * The ability to "automatically continue running" has never been turned on on the user's machine (the direct reason for the 1h57m empty window).
         */
        autoResume: autoResumeEnabledFrom(config.autoResume, settingEnv('DSH_WORKPLAN_AUTO_RESUME')),
        /*
         * auto-resume.ts:64 explicitly writes "0 disables", but numericSetting default rejects 0,
         * So the person who matched the number of times to 0 got the value default (continue to run = continue to burn money). 0 is explicitly allowed here.
         */
        autoResumeMaxAttempts: numericSetting(config.autoResumeMaxAttempts, 'DSH_WORKPLAN_AUTO_RESUME_MAX', true),
        // Extremely simple action fast path defaultOn, skip the whole round planner LLM call save token (configuration false or DSH_WORKPLAN_DETERMINISTIC_FAST_PATH=0 Off).
        deterministicFastPath: strictCompletionEnabledFrom(config.deterministicFastPath, settingEnv('DSH_WORKPLAN_DETERMINISTIC_FAST_PATH')),
        /*
         * [1.11.0] three-state resolution (explicit configuration > explicit environment variables > default true).
         * Use the same writing method as autoResume: when not configured, the default value will be used instead of quietly equaling false.
         */
        strictEvidence: strictCompletionEnabledFrom(config.strictCompletion, settingEnv('DSH_WORKPLAN_STRICT_COMPLETION')),
        /*
         * [1.12.0] automatic dispatch three states: explicit configuration > explicit environment variable > default true.
         * The same writing method as autoResume / strictCompletion to avoid "without configuration is equal to Off".
         */
        autoDispatch: strictCompletionEnabledFrom(config.autoDispatch, settingEnv('DSH_WORKPLAN_AUTO_DISPATCH')),
        /*
         * [1.12.3] headless "It cannot be concluded successfully if it is not completed". default 'auto': only headless
         * Running context (providing `headlessStartup` service) will fail hard, and interactive session will not be affected.
         */
        failClosedOnIncomplete: failClosedOnIncompleteFrom(config.failClosedOnIncomplete, settingEnv('DSH_WORKPLAN_FAIL_CLOSED_ON_INCOMPLETE')),
        turnStoppingMaxWaitMs: numericSetting(config.turnStoppingMaxWaitMs, 'DSH_WORKPLAN_TURN_STOPPING_MAX_WAIT_MS', true),
        childPhaseHooks: {
            registerPhase: registerChildToolPhase,
            unregisterPhase: unregisterChildToolPhase,
            registerAnchor: registerChildSystemAnchor,
            registerPlanAnchor: registerPlanSystemAnchor,
        },
    });
    /*
     * [3.2.9] supplier KV prefix cache metering mount: llm/stream is a read-only waterfall, the listener only reads
     * usage block and transparently transmit the All block, without calling next() for the second time and without rewriting the freeze request. environment variables
     * DSH_WORKPLAN_CACHE_METER=0 can be Off. Failure of fail-open does not affect model calling.
     */
    if (cacheMeterEnabled()) {
        try {
            ctx.effect(() => observeLlmStream(ctx, runtime.cacheMeter));
        }
        catch {
            // Metering is not a function dependency: The mount failed and only one column of observation data was missing.
        }
    }
    /*
     * [3.5.4+openrouter-free] Full-link llm/stream read-only throttling and error code self-learning mounting:
     * Overrides tool loop inside main planner and all child sessions, never overwrites frozen options, non-free model 0 additional overhead.
     */
    try {
        ctx.effect(() => observeOpenRouterFreeStream(ctx));
    }
    catch {
        // fail-open: Throttle/self-learning mount failure does not block plugin from starting.
    }
    /*
     * [3.0.6][Batch 2] Optional trace cleanup: defaultOff (0 = keep evidence permanently).
     * enable only when explicit configuration is positive; run once at startup, then every 24 hours.
     */
    const journalRetentionDays = (() => {
        const configured = numericSetting(config.journalRetentionDays, 'DSH_WORKPLAN_JOURNAL_RETENTION_DAYS', true);
        return configured !== undefined && configured > 0 ? Math.min(configured, 3650) : 0;
    })();
    if (journalRetentionDays > 0) {
        const prune = () => {
            const result = pruneJournal({ retentionDays: journalRetentionDays, excludePlanIds: activePlanIdSet(runtime) });
            if (!result.ok)
                ctx.logger?.warn?.(`[dsh-workplan] Journal cleaning failed:${result.error}`);
            // Delete fails to warn one by one (ok is still true, errors[] is a weak error channel and must not be silent).
            if (Array.isArray(result.errors) && result.errors.length > 0) {
                for (const line of result.errors)
                    console.warn(`[dsh-workplan] Journal cleaning exception:${String(line)}`);
            }
            return result;
        };
        ctx.effect(() => {
            /*
             * [Review and Fix] The first cleanup is moved from the activation synchronization path to 10 seconds later: the activation is a synchronization path and cannot
             * Scan the disk on the spot (the large readdir/stat directory will hold back the registration of plugin). Clear when uninstalling——
             * JournalRetentionTimer is the same as ctx.effect and cleans up mode.
             */
            const firstPruneTimer = setTimeout(prune, 10_000);
            if (typeof firstPruneTimer?.unref === 'function')
                firstPruneTimer.unref();
            return () => clearTimeout(firstPruneTimer);
        });
        ctx.effect(() => {
            // Hygiene category: only one cleanup will be missed without triggering, and the shutting down host must not be held back.
            const journalRetentionTimer = setInterval(prune, 24 * 60 * 60 * 1000);
            if (typeof journalRetentionTimer?.unref === 'function')
                journalRetentionTimer.unref();
            return () => clearInterval(journalRetentionTimer);
        });
    }
    ctx.effect(() => ctx.systemPrompt.section({
        name: 'dsh-workplan',
        order: PROMPT_ORDER,
        text: PROMPT_SECTION,
        interpolate: false,
    }));
    /*
     * [Save money in three-piece set ② + 3.4.0 anti-compression node 0 anchor] As soon as subagent is created, replace the global segment with the sub-session silent segment
     * And mount the immutable task anchor segment (dsh-workplan-anchor); pre-step.
     */
    ctx.effect(() => ctx.on('agent/created', (payload) => { shadowWorkplanPromptForChild(payload?.agent, runtime); }));
    ctx.effect(() => ctx.tools.register(createUpdateTool(runtime), { when: toolWhen('dsh_workplan_update') }));
    ctx.effect(() => ctx.tools.register(createCancelTool(runtime), { when: toolWhen('dsh_workplan_cancel') }));
    ctx.effect(() => ctx.tools.register(createStatusTool(runtime), { when: toolWhen('dsh_workplan_status') }));
    ctx.effect(() => ctx.tools.register(createFollowupTool(runtime), { when: toolWhen('dsh_workplan_followup') }));
    /*
     * [1.11.0] Two tool channels of closed loop (T4 C-09/C-10).
     *
     * `escalate` must be visible to child session (subagent is its only caller), `instruct`
     * Only root session must be available (server-side `isRootSession` hard check, not dependencyprompt).
     * Registration at the plugin root is consistent with other tool: host by sessioninjection Which tool is determined by the platform, plugin
     * There is no filtering on the side; the judgment of permission always falls inside execute.
     */
    ctx.effect(() => ctx.tools.register(createEscalateTool(runtime), { when: toolWhen('dsh_workplan_escalate') }));
    /*
     * [2.3.9][T4b] The third layer dispatch (user request 4/5): the same permission model as escalate——
     * Registered at the plugin root, visible to all session, runtime.delegateTool internally presses "The caller must be
     * The department lead sub-child session of a certain row in the plan is hard verified; both the root session and the third-layer leaf session will be rejected.
     */
    ctx.effect(() => ctx.tools.register(createDelegateTool(runtime), { when: toolWhen('dsh_workplan_delegate') }));
    /* [1.13.0→3.0.8] The fourth step of verification: the only available plugin working ability of child session, the first three steps will be rejected by PHASE_GATE. */
    ctx.effect(() => ctx.tools.register(createVerifyTool(runtime), { when: toolWhen('dsh_workplan_verify') }));
    /* [2.0.0] Read-only review entry for permanent lesson memory (available for verification in the fourth step). */
    ctx.effect(() => ctx.tools.register(createLessonsTool(runtime), { when: toolWhen('dsh_workplan_lessons') }));
    ctx.effect(() => ctx.tools.register(createInstructTool(runtime), { when: toolWhen('dsh_workplan_instruct') }));
    /*
     * [1.11.0] Replanning entry for requirement changes (T4 C-11 / T7).
     *
     * Root sessiontool:subagent cannot overwrite main plan (execute internal `isRootSession` hard check).
     * It is only used when "the definition of plan needs to be changed"; when called during execution, the change to plan will be rejected but the original text of the change will be retained.
     */
    ctx.effect(() => ctx.tools.register(createReplanTool(runtime), { when: toolWhen('dsh_workplan_replan') }));
    /*
     * [1.11.0] cross-department demand processing (user m00687): registered on the root plug-in, inside `execute`
     * Using `isRootSession` hard verification, the child session cannot handle the demand even if it gets the tool table.
     */
    ctx.effect(() => ctx.tools.register(createHandoffTool(runtime), { when: toolWhen('dsh_workplan_handoff') }));
    ctx.effect(() => ctx.tools.register(createDispatchTool(runtime), { when: toolWhen('dsh_workplan_dispatch') }));
    /* [3.0.1] Approval gate: Explicitly press / release and start running, the same root as dispatch session hard verification. */
    ctx.effect(() => ctx.tools.register(createHoldTool(runtime), { when: toolWhen('dsh_workplan_hold') }));
    ctx.effect(() => ctx.tools.register(createReleaseTool(runtime), { when: toolWhen('dsh_workplan_release') }));
    /*
     * Plan mode produces a plan for review, not department execution. Denying
     * only the dispatch tool keeps every other tool available (no deadlock)
     * and gives the model a precise reason instead of a silent no-op.
     *
     * [1.8.8] `present` is also intercepted before execution: in the accident, the model was unfinished in the middle of the round.
     * After the product is presented, the card cannot be withdrawn if the gate blocks it at the end of the round. When plan is not completed
     * To refuse delivery, the model must continue running or explicitly Cancelplan.
     */
    ctx.effect(() => ctx.tools.guard((exec) => toolGuardReason(exec, runtime)));
    /*
     * [Save money in three-piece set ②] agent/pre-step is the waterfall event: only one listener is retained.
     * Before handing it over to the runtime, give the child session a prompt to shade and node 0 to anchor the patch (cold recovery/creation event leakage),
     * Never add a second listener to interfere with the next() chain.
     */
    ctx.effect(() => ctx.on('agent/pre-step', (payload, next) => {
        shadowWorkplanPromptForChild(payload?.agent, runtime);
        return runtime.onPreStep(payload, next);
    }));
    /*
     * [3.4.0][Anti-compression, anti-deviation and root cause] Monitor the official dsh-compaction-basic compression completion event (fail-open):
     * Once context is compressed, immediately replenish the compact [anchor point recovery after compression] to the root/child session (user's original request anchor point + hard constraint +
     * Current progress/A1–An acceptance list), to prevent compression from erasing task brief and causing attention to return to zero.
     */
    for (const eventName of ['compaction/after', 'session/compacted']) {
        try {
            ctx.effect(() => ctx.on(eventName, (payload) => {
                try {
                    runtime.onCompaction?.(payload);
                }
                catch {
                    /* fail-open: compression hook exceptions must not block the main loop */
                }
            }));
        }
        catch {
            /* fail-open: silently skipping when the event is not declared in the old version of host or the minimal single test stub */
        }
    }
    /*
     * While [3.0.1] is waiting for background planning, the followup/queue may not have entered the next pre-step.
     * Immediately replace the old plan at the official inbox insertion event to prevent the old result from overwriting the new task late.
     */
    ctx.effect(() => ctx.on('agent/inbox/inserted', runtime.onInboxInserted));
    /*
     * [1.8.7] The gate before the end of the round. Official `agent/turn-stopping` is a serial event,
     * is awaited before boundary submission; the machine will reread the inbox after the listener `agent.steer()`, so
     * When "plan is not finished", the round will not be Off. This is the only mandatory point for "output before completion":
     * The copywriting of prompt and tool can only convince the model, this event can stop the closing itself.
     */
    ctx.effect(() => ctx.on('agent/turn-stopping', runtime.onTurnStopping));
    ctx.effect(() => ctx.tools.guard((exec) => fileWriteGuardReason(exec, runtime)));
    ctx.inject(['webServer', 'connection'], (scope) => {
        scope.effect(() => scope.webServer.register({
            kind: 'exact',
            path: '/dsh-workplan/plans',
            auth: 'required',
            handler: (req, res, peer) => runtime.route(req, res, scope, peer),
        }));
        /*
         * Chart.js is vendored (vendor/chart.umd.js, MIT) instead of bundled: the
         * client half is a hand-written module-registry factory with no bundler, so
         * the page loads the library as a same-origin script and falls back to the
         * built-in CSS charts when it cannot load.
         */
        scope.effect(() => scope.webServer.register({
            kind: 'exact',
            path: '/dsh-workplan/vendor/chart.umd.js',
            auth: 'anonymous',
            handler: (req, res) => {
                applyHardeningHeaders(res);
                /*
                 * [1.8.1] Read-only, and it stays read-only: the file path is a
                 * constant (never built from the request URL) and only GET/HEAD are
                 * answered. It deliberately does NOT call
                 * `connection.requestRejection`: this is a public, non-sensitive
                 * static asset with no per-user data. `/dsh-workplan/plans` is the
                 * route that carries data, and that one is auth-checked in
                 * `runtime.route()`. SECURITY.md states this asymmetry explicitly.
                 */
                if (req?.method !== 'GET' && req?.method !== 'HEAD') {
                    res.statusCode = 405;
                    res.setHeader('allow', 'GET, HEAD');
                    res.setHeader('content-type', 'text/plain; charset=utf-8');
                    res.end();
                    return;
                }
                try {
                    if (!chartVendorBytes) {
                        chartVendorBytes = readFileSync(new URL('../vendor/chart.umd.js', import.meta.url));
                    }
                    const body = chartVendorBytes;
                    res.statusCode = 200;
                    res.setHeader('content-type', 'text/javascript; charset=utf-8');
                    res.setHeader('cache-control', 'public, max-age=3600');
                    res.end(req?.method === 'HEAD' ? undefined : body);
                }
                catch (error) {
                    res.statusCode = 404;
                    res.setHeader('content-type', 'text/plain; charset=utf-8');
                    res.end('chart.js not found');
                }
            },
        }));
    });
    ctx.effect(() => () => runtime.dispose());
    /*
     * [3.0.6][Review and fix] Return the runtime handle to the caller: host contract does not consume this return value
     * (Cleaning will always go through the above effect), the arrangement of test and host needs to be observed state.records /
     * When replacing startAutoDispatch, you can get the same instance directly without having to dig through the tool closure.
     */
    return runtime;
}
export const meta = {
    name,
    version: PLUGIN_VERSION,
    promptOrder: PROMPT_ORDER,
    routes: ['/dsh-workplan/plans', '/dsh-workplan/vendor/chart.umd.js'],
};
export { PROMPT_SECTION, createCancelTool, createDelegateTool, createDispatchTool, createEscalateTool, createFollowupTool, createHandoffTool, createHoldTool, createInstructTool, createLessonsTool, createReleaseTool, createReplanTool, createStatusTool, createUpdateTool, plannerOutputSchema };
/**
 * [1.8.18] writes a path-level gate for tools (T7-N2), registered separately from `toolGuardReason`.
 *
 * The semantics of present/dispatch is "plan is not ready and cannot be delivered"; what is managed here is "delivered"
 * The file cannot be overwritten in place while plan is not ready." Both guards return rejection reasons, harness
 * Take the first non-empty reason and do not cover each other.
 */
export function fileWriteGuardReason(exec, runtime) {
    /*
     * [Review and fix] bash write protection bypass: command string of shell tool (redirect /heredoc/
     * tee/sed -i/cp/mv) was previously bypassed because the parameter shape was not recognized (no file_path/path).
     * First parse out the shell write target (null for non-shell calls), the shape gate is at least the same as the shell gate
     * Hit one of them before continuing.
     */
    const shellTargets = shellWriteTargets(exec);
    if (!isWriteShapedCall(exec) && shellTargets === null)
        return undefined;
    // The three historical write tools pass their arguments through untouched, so
    // their behaviour stays exactly as before (argument-shape matching is only an
    // EXTENSION: a tool that used to be denied is still denied the same way).
    const direct = exec?.name === 'write' || exec?.name === 'edit' || exec?.name === 'str_replace_editor';
    const reason = direct ? runtime.presentedWriteDenialReason(exec?.agent, exec?.arguments) : undefined;
    if (typeof reason === 'string')
        return reason;
    // [1.12.2] G2: a single call can touch several files (apply_patch hunks).
    // Deny the call as a whole if any of its targets is a protected deliverable.
    for (const target of runtime.writeTargets(exec?.agent, exec?.arguments) ?? []) {
        const extra = runtime.presentedWriteDenialReason(exec?.agent, { file_path: target });
        if (typeof extra === 'string')
            return extra;
    }
    /*
     * [Review and fix] Shell write target: same judgment exit as above - only blocks "write delivered files",
     * The pure read command (cat/grep/less path) cannot parse the write target and is naturally allowed.
     * Heuristic limitations (conservative mode): only recognize > / >> redirect, tee, sed -i, mv/cp/install/dd
     * target; command splicing variables (cmd=path; $cmd), eval, find -delete and other dynamic writing methods
     * Not within parsing scope - see shellWriteTargets comment.
     */
    if (shellTargets) {
        for (const target of shellTargets) {
            const extra = runtime.presentedWriteDenialReason(exec?.agent, { file_path: target });
            if (typeof extra === 'string')
                return extra;
        }
    }
    return undefined;
}
/*
 * [Review Fix] Active planId collection: pruneJournal only looks at mtime, "active but quiet" plan
 * (No new traces left for a long time, mtime becomes old) will be accidentally deleted; pass the current active planId to excludePlanIds
 * You can keep it. planId has not been cast while planning is in progress (planId is generated after planning is completed, occupying space
 * record planId=null), so runtime.state.records is the source of fact for the active planId of All.
 * Export for direct single testing; read failure returns an empty set - it is better to exclude less than to have the cleanup path throw errors.
 */
export function activePlanIdSet(runtime) {
    const ids = new Set();
    try {
        const records = runtime?.state?.records;
        if (records instanceof Map) {
            for (const record of records.values()) {
                const direct = typeof record?.planId === 'string' ? record.planId.trim() : '';
                const nested = typeof record?.plan?.planId === 'string' ? record.plan.planId.trim() : '';
                const id = direct !== '' ? direct : (nested !== '' ? nested : null);
                if (id)
                    ids.add(id);
            }
        }
    }
    catch {
        // Same as above: Failure to read the list does not block cleanup.
    }
    return ids;
}
/**
 * [1.12.2] G2: recognise write calls by their argument shape, not by a tool-name
 * allow-list. The 1.8.18 version named write/edit/str_replace_editor only, so a
 * fourth write tool such as apply_patch never reached the guard at all.
 *
 * Shape rule: a path/first positional argument PLUS a content-bearing argument
 * (content, file_text, new_str, old_string, patch, input). read/read_image/
 * present/glob/grep carry no such pair, so they stay untouched.
 */
const READ_ONLY_TOOLS = new Set([
    'read', 'read_image', 'glob', 'grep', 'ls', 'list', 'list_dir',
    'present', 'todo_write', 'ask_user_question',
]);
const KNOWN_WRITE_TOOLS = new Set(['write', 'edit', 'str_replace_editor', 'apply_patch']);
const WRITE_CONTENT_KEYS = [
    'content', 'file_text', 'new_str', 'new_string', 'old_string', 'old_str',
    'patch', 'edits', 'text', 'data', 'body', 'value', 'append', 'overwrite',
];
function isWriteShapedCall(exec) {
    const name = exec?.name;
    if (typeof name !== 'string' || !name)
        return false;
    const args = exec?.arguments;
    if (!args || typeof args !== 'object')
        return false;
    // Read-only tools also carry file_path/path; the guard must never touch them.
    if (READ_ONLY_TOOLS.has(name))
        return false;
    // A patch tool names its target(s) inside the patch text, not in an argument.
    if (typeof args.input === 'string' && /\*\*\* (Update|Add|Delete|Move) File/.test(args.input))
        return true;
    const hasTargetPath = typeof args.file_path === 'string' || typeof args.path === 'string';
    if (!hasTargetPath)
        return false;
    // Historical write tools always pass through; unknown tools must also carry a content-bearing arg so read-like tools (stat/cat/read_file) aren't falsely blocked.
    if (KNOWN_WRITE_TOOLS.has(name))
        return true;
    return WRITE_CONTENT_KEYS.some((key) => args[key] !== undefined);
}
/*
 * [Review and fix] Recognition of shell tools: exec.name is bash/shell/exec, or they are
 * Prefix and followed by the [-_] delimiter or end (bash_exec, shell-tool and other hosttool name variants).
 * The delimiter is required to prevent common names like 'executor' from being misinterpreted through the shell gate.
 */
export function isShellLikeToolName(name) {
    if (typeof name !== 'string' || name === '')
        return false;
    if (name === 'bash' || name === 'shell' || name === 'exec' || name === 'pwsh' || name === 'persistent_bash')
        return true;
    return /^(?:bash|shell|exec|pwsh|persistent[-_]bash)(?:[-_]|$)/.test(name);
}
/*
 * [Review and Fix] Parse "write target path" in command string called from shell.
 *
 * Returns null = this is not a shell class call (or has no command parameter) and the caller skips accordingly
 * shell gate; the returned array may be empty (shell call but does not include write mode, such as pure reading
 * cat/grep/less) - Empty arrays are also allowed. Multiple extractions are harmless: each candidate still ends up going
 * "Delivered and plan is not ready" judgment of presentedWriteDenialReason, the ordinary path is direct
 * Release; what is to be guarded against is missed extraction, so it is better to be wide in the analysis.
 *
 * Conservative mode only recognizes these strong write signals:
 *  - `>` / `>>` redirection (including the redirection part of heredoc: `cat <<EOF > path`);
 *  - `tee [-a] files...` (tee is a pure write pipeline and must be checked as a whole group);
 *  - `sed -i[.bak]... files` (All after -i in the section, non-option token);
 *  - `mv/cp/install source...target` (take only last non-option token - source is read, only
 *    The target is writing, and fetching all will mistakenly block "Copy self-protected file" into writing);
 *  - `dd of=path`。
 *
 * Heuristic limitations (intentionally conservative, for future reference):
 *  - Variable indirection (cmd="> $f"; eval, sh -c nested commands) does not do Expand;
 *  - Common writing methods such as find -delete, perl -i, crontab, etc. are not covered;
 *  - Paths with spaces within quotation marks are truncated by whitespace, and full shell lexical analysis is not performed;
 *  - Very long commands only parse the first 20k characters.
 */
const SHELL_COMMAND_PARSE_LIMIT = 20_000;
function shellWriteTargets(exec) {
    if (!isShellLikeToolName(exec?.name))
        return null;
    const command = exec?.arguments?.command;
    if (typeof command !== 'string' || command.trim() === '')
        return null;
    const text = command.length > SHELL_COMMAND_PARSE_LIMIT ? command.slice(0, SHELL_COMMAND_PARSE_LIMIT) : command;
    const targets = new Set();
    const stripQuotes = (token) => token.replace(/^['"]+|['"]+$/g, '');
    const isOption = (token) => token === '-' || token.startsWith('-') || token === '--';
    const add = (token) => {
        const cleaned = stripQuotes(String(token ?? '')).trim();
        if (cleaned !== '')
            targets.add(cleaned);
    };
    // > / >> Redirect (compatible with fd prefix 2>file, 1> file; &> merge redirect skip - big ambiguity).
    for (const match of text.matchAll(/(?<![&\d])\d*>>?\s*([^\s;|&<>]+)/g))
        add(match[1]);
    // Separated by command segments:; | &&. Single & (the merge target of 2>&1) is not split to avoid chopping the fd description.
    for (const segment of text.split(/&&|[;|]/)) {
        const trimmed = segment.trim();
        if (trimmed === '')
            continue;
        // tee [-a] files...: All token after tee to the end of the segment are all write targets.
        const tee = /(?:^|\s)tee(?:\s+-[a-zA-Z]+)*\s+(\S(?:[\s\S]*?))?$/.exec(trimmed);
        if (tee && /\btee\b/.test(trimmed)) {
            for (const token of (tee[1] ?? '').split(/\s+/))
                if (!isOption(token))
                    add(token);
        }
        // sed -i[.bak]...: When the segment contains sed and has the -i option, the subsequent All non-option token is used.
        const sed = /(?:^|\s)sed(?:\s+-[a-zA-Z]+)*\s+(-i\S*)(?:\s+([\s\S]*))?$/.exec(trimmed);
        if (sed) {
            for (const token of (sed[2] ?? '').split(/\s+/))
                if (!isOption(token))
                    add(token);
        }
        // mv/cp/install source... target: only take the last non-option token (target is write, source is read).
        const mover = /(?:^|\s)(?:mv|cp|install)(?:\s+-[a-zA-Z]+)*\s+([\s\S]+)$/.exec(trimmed);
        if (mover) {
            const tokens = (mover[1] ?? '').split(/\s+/).filter((token) => !isOption(token));
            add(tokens[tokens.length - 1]);
        }
        // dd of=path (after of= until blank).
        for (const match of trimmed.matchAll(/(?:^|\s)of=([^\s;|&]+)/g))
            add(match[1]);
    }
    return [...targets];
}

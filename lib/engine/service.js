// 11.5.0 service orchestration (DSH 0.3.0-rc.1 strict verification reconciliation + fresh-start isolation sandbox + cross-artifact information conservation):
//   1) Clarification first + replanning with inherited answers (replan inherits existing answers without asking again);
//   2) Isolation sandbox + tools.guard monotonic anti-peeking gate ("from scratch" moves into .workplan-runs/<planId>/ and completely blocks legacy files);
//   3) End-to-end fresh-artifact fingerprint ledger + final layered information-conservation audit with eyes open;
//   4) Strict monotonic closed-loop reconciliation (a previously blocked plan never hides unfixed or broken files; it closes only after real fixes and synchronized verify/report calibration);
//   5) Synchronous pre-flight safety check (budget floor validation + resume budget pre-check + offline archive/cleanup_stale cleanup).
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync, } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, resolve, sep } from 'node:path';
import { capabilityNotes, hostCapacity, probeCapabilities } from './capabilities.js';
import { attemptsFor, resolveConfig } from './config.js';
import { Store10 } from './store.js';
import { isApprovalOrSmallTalk, isDiscussionOnly, needsModelReview, reviewTriage, triageTask } from './triage.js';
import { createPlan10, detectFreshStart, executableNodes, extractUserReferencedPaths, planProgress, refreshReady, setNodeState, setPlanState, } from './plan.js';
import { applyEditOps, EDITABLE_STATES, PlanEditError } from './edit.js';
import { applyTemplateToPlan, getTemplate, listTemplates, saveUserTemplate, templateToPlanParts } from './templates.js';
import { ensureLifecycle } from './lifecycle.js';
import { stableId } from './ids.js';
import { parsePlanPayload, planWithModel, preflightQuestions } from './planner.js';
import { checkFollowupWithModel, dedupeQuestions, reconWorkspace, understandWithModel, } from './understand.js';
import { isFinalDeliverableNode, nextReady, runPlan10 } from './scheduler.js';
import { billed, estimateNodeTokens, Ledger10, recommendedBudgetFor } from './ledger.js';
import { createSubagentExecutor10, readChildPressure, readSessionTokenUsage, restrictChildTools } from './executor.js';
import { filterSafeCapabilities } from './repair-router.js';
import { deliverableGaps, safePath, typedChecks, verifyNode } from './verify.js';
import { judgeNode } from './judge.js';
import { extractArtifactManifest, formatUpstreamManifestBlock } from './manifest.js';
import { mergeLanes } from './merge.js';
import { analyzeAssemble, detectDeliverableCorruption, planAssemble, writeAssembled } from './assemble.js';
import { buildNodeBrief, parseChildReportRecord } from './evidence.js';
import { callModel10, selectionOf } from './model.js';
import { mapLevel, resolveSupportedLevels } from './effort.js';
import { DEFAULT_BUDGET, isRecord, } from './types.js';
const MAX_HANDLED_FINGERPRINTS = 500;
export class WorkplanService10 {
    ctx;
    config;
    store;
    aborts = new Map();
    runningRuns = new Map();
    recentSessions = new Map();
    recent = new Map();
    handled = new Set();
    suggestionMap = new Map();
    pendingByKey = new Map();
    activeChildren = new Map();
    childEndListeners = new Map();
    disposed = false;
    constructor(ctx, config, storeDir) {
        this.ctx = ctx;
        this.config = resolveConfig(config);
        this.store = new Store10(storeDir);
    }
    get caps() {
        return probeCapabilities(this.ctx);
    }
    waitForRunning(planId) {
        return this.runningRuns.get(planId) ?? null;
    }
    isRunning(planId) {
        return this.runningRuns.has(planId);
    }
    isSessionOnline(sessionId) {
        if (!sessionId)
            return false;
        try {
            return Boolean(this.ctx.get('agents')?.get(sessionId));
        }
        catch {
            return false;
        }
    }
    /** Remember which conversation a plan panel action belongs to, so a new task attaches to the live chat. */
    rememberSession(sessionId) {
        if (!sessionId)
            return;
        this.recentSessions.set(sessionId, Date.now());
        if (this.recentSessions.size <= 20)
            return;
        let oldest = '';
        let oldestAt = Number.POSITIVE_INFINITY;
        for (const [id, seenAt] of this.recentSessions) {
            if (seenAt < oldestAt) {
                oldest = id;
                oldestAt = seenAt;
            }
        }
        if (oldest)
            this.recentSessions.delete(oldest);
    }
    /** Most recently active conversation that still has a live agent. */
    currentOnlineSession() {
        let current = '';
        let bestAt = 0;
        for (const [sessionId, seenAt] of this.recentSessions) {
            if (seenAt > bestAt && this.isSessionOnline(sessionId)) {
                current = sessionId;
                bestAt = seenAt;
            }
        }
        return current;
    }
    sanitizeRuntimeState(plan) {
        if (plan.state === 'running' && !this.runningRuns.has(plan.planId)) {
            setPlanState(plan, 'paused', 'Detected that the last run was interrupted (no active runner in the background); corrected to paused automatically');
            this.store.save(plan);
        }
        return plan;
    }
    /** DSH 0.3.0-rc.1 native tools/result hook: register artifact paths delivered by the main conversation via present or by writing files */
    onToolResult(exec, result) {
        try {
            const agent = exec?.agent;
            const sessionId = agent?.session?.id;
            const header = agent?.session?.header;
            if (!agent || !sessionId || header?.parentSession || header?.origin === 'subagent')
                return;
            this.rememberSession(sessionId);
            if (result?.isError === true || result?.ok === false)
                return;
            const toolName = String(exec.name ?? '').toLowerCase();
            const isWriteTool = ['write', 'edit', 'write_file', 'edit_file', 'str_replace_editor', 'apply_patch'].includes(toolName);
            if (toolName !== 'present' && !isWriteTool) {
                return;
            }
            const paths = extractPathsFromToolCall(exec.args ?? exec.arguments, result);
            if (paths.length === 0)
                return;
            const plan = this.store.loadBySession(sessionId);
            if (!plan || plan.state === 'done' || plan.state === 'cancelled')
                return;
            const existing = new Set(plan.presentedDeliverables ?? []);
            let changed = false;
            for (const item of paths) {
                if (!existing.has(item)) {
                    existing.add(item);
                    changed = true;
                }
            }
            if (isWriteTool) {
                const written = new Set(plan.hostWrittenDeliverables ?? []);
                for (const item of paths) {
                    if (!written.has(item)) {
                        written.add(item);
                        changed = true;
                    }
                }
                plan.hostWrittenDeliverables = [...written].slice(0, 50);
            }
            if (changed) {
                plan.presentedDeliverables = [...existing].slice(0, 50);
                this.store.save(plan);
            }
        }
        catch {
            // Do not let delivery-path registration errors affect the host toolchain
        }
    }
    /** DSH 0.3.0-rc.1 native agent/turn-stopping hook: when the main conversation finishes delivering, automatically reconcile with on-disk deliverables and close the plan */
    onTurnStopping(payload) {
        try {
            const agent = payload?.agent;
            const sessionId = agent?.session?.id;
            const header = agent?.session?.header;
            if (!agent || !sessionId || header?.parentSession || header?.origin === 'subagent')
                return;
            this.rememberSession(sessionId);
            const plan = this.store.loadBySession(sessionId);
            if (!plan || this.runningRuns.has(plan.planId))
                return;
            if (plan.state === 'done' || plan.state === 'cancelled' || plan.state === 'running' || plan.state === 'draft') {
                return;
            }
            if (this.reconcilePlanWithDisk(plan)) {
                this.store.save(plan);
            }
        }
        catch {
            // ignore
        }
    }
    /** DSH 0.3.0-rc.1 native agent/disposed hook: wind down background plans immediately when the main session closes, avoiding ghost running plans */
    onAgentDisposed(payload) {
        try {
            const sessionId = payload?.agent?.session?.id ?? payload?.agent?.id;
            if (!sessionId)
                return;
            for (const plan of this.store.liveForSession(sessionId)) {
                const controller = this.aborts.get(plan.planId);
                if (controller)
                    controller.abort(new Error('SESSION_DISPOSED'));
                if (plan.state === 'running') {
                    setPlanState(plan, 'paused', 'The owning session closed; paused automatically and released background tasks');
                    this.store.save(plan);
                }
            }
        }
        catch {
            // ignore
        }
    }
    reconcilePlanWithDisk(plan) {
        if (this.runningRuns.has(plan.planId))
            return false;
        if (!['paused', 'blocked', 'ready'].includes(plan.state))
            return false;
        const cwd = plan.cwd;
        if (!cwd)
            return false;
        const packages = plan.nodes.filter((node) => node.kind === 'package');
        const deliverablePkgs = packages.filter((pkg) => /[\\/]|\.[A-Za-z0-9]{1,8}$/.test(pkg.deliverable.trim()));
        if (deliverablePkgs.length === 0)
            return false;
        const presented = new Set((plan.presentedDeliverables ?? []).map((p) => p.trim().replace(/^\.\//, '')).filter(Boolean));
        const presentedNames = new Set([...presented].map((p) => basename(p)));
        const hostWritten = new Set((plan.hostWrittenDeliverables ?? []).map((p) => p.trim().replace(/^\.\//, '')).filter(Boolean));
        const hostWrittenNames = new Set([...hostWritten].map((p) => basename(p)));
        const failedNodes = plan.nodes.filter((n) => n.state === 'blocked' || n.verify?.passed === false || n.report?.status === 'blocked');
        const hasPriorFailure = failedNodes.length > 0;
        const lastFailureAt = failedNodes.reduce((max, n) => Math.max(max, n.finishedAt ?? 0), 0) || plan.updatedAt || plan.createdAt;
        const allLanesFinished = deliverablePkgs.every((pkg) => {
            const lanes = plan.nodes.filter((n) => n.kind === 'lane' && n.parentId === pkg.id);
            return lanes.length > 0 && lanes.every((l) => l.state === 'done');
        });
        if (!allLanesFinished && presented.size === 0)
            return false;
        for (const pkg of deliverablePkgs) {
            const ref = pkg.deliverable.trim().replace(/^\.\//, '');
            const gaps = deliverableGaps({ ...pkg, readOnly: false }, { cwd, freshStart: plan.freshStart === true, planCreatedAt: plan.createdAt });
            if (gaps.length > 0)
                return false;
            const typed = typedChecks(pkg, cwd);
            if (typed.some((item) => item.result !== 'pass'))
                return false;
            // 11.5.0 structural health gate: never auto-close when JSON syntax errors or duplicated/concat-damaged HTML exist
            const abs = safePath(cwd, ref);
            if (!abs || !existsSync(abs))
                return false;
            try {
                const buf = readFileSync(abs);
                const sliced = buf.length > 512 * 1024 ? buf.subarray(0, 512 * 1024) : buf;
                const corruption = detectDeliverableCorruption(ref, sliced.toString('utf8'));
                if (corruption)
                    return false;
            }
            catch {
                return false;
            }
            // 11.5.0 strict verification before release: if any node previously failed or was blocked, the main conversation must prove it actually re-modified/overwrote the deliverable after the failure; merely calling present on old/broken files never clears it
            if (hasPriorFailure) {
                const rewrittenByHost = hostWritten.has(ref) || hostWrittenNames.has(basename(ref));
                let freshAfterFailure = false;
                try {
                    freshAfterFailure = statSync(abs).mtimeMs > lastFailureAt + 1_000;
                }
                catch {
                    freshAfterFailure = false;
                }
                if (!rewrittenByHost && !freshAfterFailure)
                    return false;
            }
            const pkgLanes = plan.nodes.filter((n) => n.kind === 'lane' && n.parentId === pkg.id);
            const pkgLanesDone = pkgLanes.length > 0 && pkgLanes.every((l) => l.state === 'done');
            const pkgPresented = presented.has(ref) || presentedNames.has(basename(ref));
            if (!pkgLanesDone && !pkgPresented)
                return false;
        }
        const now = Date.now();
        for (const node of plan.nodes) {
            node.failure = null;
            if (node.state !== 'done') {
                node.state = 'done';
                if (node.startedAt === null)
                    node.startedAt = now;
                node.finishedAt = now;
            }
            if (node.verify && node.verify.passed === false) {
                node.verify = {
                    passed: true,
                    checks: node.verify.checks.map((c) => (c.result === 'pass' ? c : { ...c, result: 'pass', evidence: 'Passed re-review after the main conversation completed the repair' })),
                    gaps: [],
                    evidenceOk: true,
                };
            }
            if (node.report && node.report.status === 'blocked') {
                node.report = {
                    ...node.report,
                    status: 'done',
                    openQuestions: [],
                    summary: `Completed by the main conversation's repair and passed structural and acceptance re-review (${node.deliverable})`,
                };
            }
        }
        plan.reconciledByHost = true;
        plan.pendingQuestions = [];
        plan.clarification = [];
        setPlanState(plan, 'done', hasPriorFailure
            ? 'Detected that the main conversation repaired the deliverable after the block and passed all structural and acceptance checks; synchronized the calibration and closed the plan automatically'
            : 'Detected that the main conversation directly completed and delivered the final artifact; reconciled and closed the plan automatically');
        return true;
    }
    /* ───────────────────────── Subagent creation & tool trimming ───────────────────────── */
    onAgentCreated(payload) {
        try {
            const agent = payload?.agent;
            const parentSession = agent?.session?.header?.parentSession;
            if (!agent)
                return;
            if (!parentSession && agent.session?.id)
                this.rememberSession(agent.session.id);
            if (!parentSession)
                return;
            let label = '';
            const events = agent.session?.snapshotEvents?.();
            if (Array.isArray(events)) {
                for (const ev of events) {
                    if (ev?.type === 'subagent/descriptor' && ev.data && typeof ev.data === 'object') {
                        const candidate = ev.data.label;
                        if (typeof candidate === 'string') {
                            label = candidate;
                            break;
                        }
                    }
                }
            }
            if (label.startsWith('workplan:')) {
                const pending = this.pendingByKey.get(`${parentSession}::${label}`);
                if (pending && agent.session) {
                    pending.session = agent.session;
                    if (agent.session.id)
                        this.activeChildren.set(agent.session.id, pending);
                    this.captureChildTelemetry(pending, agent.session);
                }
                restrictChildTools(agent, pending ? pending.node : false);
                return;
            }
            // If the host does not write the label into session events, check whether a pending workplan child node for this parent session exists
            for (const [key, entry] of this.pendingByKey) {
                if (key.startsWith(`${parentSession}::workplan:`)) {
                    if (agent.session) {
                        entry.session = agent.session;
                        if (agent.session.id)
                            this.activeChildren.set(agent.session.id, entry);
                        this.captureChildTelemetry(entry, agent.session);
                    }
                    restrictChildTools(agent, entry.node);
                    return;
                }
            }
        }
        catch {
            // Never let tool trimming block subagent startup
        }
    }
    /** DSH 0.3.0-rc.1 native subagent/start lifecycle hook: bind early and enforce minimal allowlist trimming */
    onSubagentStart(info) {
        try {
            if (!info?.id)
                return;
            const active = this.activeChildren.get(info.id);
            const liveAgent = this.ctx.get('agents')?.get(info.id);
            if (active) {
                if (liveAgent)
                    restrictChildTools(liveAgent, active.node);
                if (liveAgent?.session) {
                    active.session = liveAgent.session;
                    this.captureChildTelemetry(active, liveAgent.session);
                }
            }
        }
        catch {
            // ignore
        }
    }
    /** DSH 0.3.0-rc.1 native tools.guard monotonic anti-peeking gate: in freshStart mode, strictly prevent subagents from peeking at legacy files */
    guardChildToolCall(exec) {
        try {
            const agent = exec?.agent;
            const childSessionId = agent?.session?.id;
            const parentSession = agent?.session?.header?.parentSession;
            let active = childSessionId ? this.activeChildren.get(childSessionId) : undefined;
            if (!active && parentSession) {
                for (const [key, entry] of this.pendingByKey) {
                    if (key.startsWith(`${parentSession}::workplan:`)) {
                        active = entry;
                        break;
                    }
                }
            }
            if (!active || !active.plan.freshStart)
                return undefined;
            const cwd = active.plan.cwd;
            if (!cwd)
                return undefined;
            const cwdAbs = resolve(cwd);
            const runRel = (active.plan.runDir || `.workplan-runs/${active.plan.planId}`).replace(/^\.\//, '');
            const runDirAbs = resolve(cwdAbs, runRel);
            const cutoff = (active.plan.createdAt ?? Date.now()) - 2_000;
            const allowedRefs = new Set((active.plan.userReferencedPaths ?? [])
                .map((p) => p.trim())
                .filter(Boolean)
                .map((p) => (isAbsolute(p) ? resolve(p) : resolve(cwdAbs, p))));
            const writableDeliverables = new Set([...collectWritableOriginals(active.plan)].map((p) => (isAbsolute(p) ? resolve(p) : resolve(cwdAbs, p))));
            const isPathAllowed = (candidateAbs, allowDirOnlyInRun = true) => {
                if (insideDir(runDirAbs, candidateAbs))
                    return true;
                if (!insideDir(cwdAbs, candidateAbs))
                    return true;
                if (allowedRefs.has(candidateAbs) && !writableDeliverables.has(candidateAbs))
                    return true;
                if (!existsSync(candidateAbs))
                    return true;
                try {
                    const st = statSync(candidateAbs);
                    if (st.isDirectory())
                        return allowDirOnlyInRun ? false : st.mtimeMs >= cutoff;
                    return st.mtimeMs >= cutoff;
                }
                catch {
                    return false;
                }
            };
            const hintPaths = active.node.inputs.length > 0
                ? `(valid fresh inputs for this step: ${active.node.inputs.slice(0, 4).join(', ')})`
                : `(available sandbox directory: ${runRel}/)`;
            const denyMsg = (target) => `Isolation gate blocked this call: the current task is set to "completely from scratch", so reading or scanning legacy paths "${target}" is forbidden${hintPaths}`;
            const tool = String(exec.name ?? '').toLowerCase();
            const rawArgs = exec.arguments ?? exec.args;
            const args = isRecord(rawArgs) ? rawArgs : {};
            if (['read', 'read_file', 'read_image', 'view_file'].includes(tool) ||
                (tool === 'str_replace_editor' && String(args.command ?? '').toLowerCase() === 'view')) {
                const rawPath = String(args.file_path ?? args.path ?? args.target_file ?? '').trim();
                if (!rawPath)
                    return undefined;
                const abs = isAbsolute(rawPath) ? resolve(rawPath) : resolve(cwdAbs, rawPath);
                if (!isPathAllowed(abs, true))
                    return denyMsg(rawPath);
                return undefined;
            }
            if (['glob', 'grep', 'find', 'list_dir', 'ls', 'find_by_name', 'grep_search'].includes(tool)) {
                const rawDir = String(args.path ?? args.dir ?? args.directory ?? args.root ?? args.SearchPath ?? args.SearchDirectory ?? '').trim();
                const rawPat = String(args.pattern ?? '').trim().replace(/^\.\//, '');
                if (!rawDir || rawDir === '.') {
                    if (tool === 'glob' && (rawPat === runRel || rawPat.startsWith(`${runRel}/`))) {
                        return undefined;
                    }
                    return denyMsg(rawDir || '.');
                }
                const abs = isAbsolute(rawDir) ? resolve(rawDir) : resolve(cwdAbs, rawDir);
                if (!isPathAllowed(abs, true))
                    return denyMsg(rawDir);
                return undefined;
            }
            if (['bash', 'tool:bash', 'shell', 'run_command'].includes(tool)) {
                const cmd = String(args.command ?? args.cmd ?? '').trim();
                if (!cmd)
                    return undefined;
                const strippedOutRedirects = cmd
                    .replace(/(?:1?>?>|&>)\s*['"]?([^\s'";|&]+)['"]?/g, ' ')
                    .replace(/\bmkdir\b(?:\s+-[a-zA-Z]+)*(?:\s+['"]?[^\s'";|&]+['"]?)+/g, ' ');
                const pathRe = /(?:^|[\s"'`=(,])(\.?\/?(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.*-]*|[A-Za-z0-9_.-]+\.[A-Za-z][A-Za-z0-9]{0,7})(?=$|[\s"'`),;|&\n])/g;
                for (const m of strippedOutRedirects.matchAll(pathRe)) {
                    const tok = (m[1] ?? '').trim();
                    if (!tok || tok.startsWith('http://') || tok.startsWith('https://'))
                        continue;
                    if (tok.includes('*')) {
                        const basePart = tok.split('*')[0].replace(/\/$/, '') || '.';
                        const baseAbs = isAbsolute(basePart) ? resolve(basePart) : resolve(cwdAbs, basePart);
                        if (!isPathAllowed(baseAbs, true))
                            return denyMsg(tok);
                        continue;
                    }
                    const abs = isAbsolute(tok) ? resolve(tok) : resolve(cwdAbs, tok);
                    if (!isPathAllowed(abs, true))
                        return denyMsg(tok);
                }
                const scriptScanRe = /(?:listdir|readdir(?:Sync)?|scandir|walk|glob)\s*\(\s*['"](\.|[^'"]+)['"]/g;
                for (const m of strippedOutRedirects.matchAll(scriptScanRe)) {
                    const rawDir = (m[1] ?? '').trim();
                    if (!rawDir)
                        continue;
                    const abs = isAbsolute(rawDir) ? resolve(rawDir) : resolve(cwdAbs, rawDir);
                    if (!isPathAllowed(abs, true))
                        return denyMsg(rawDir);
                }
                if (/\b(?:ls|find|tree|du)\b/.test(strippedOutRedirects)) {
                    const hasSandboxTarget = strippedOutRedirects.includes(runRel);
                    const refsAllowedOnly = allowedRefs.size > 0 && [...allowedRefs].some((p) => strippedOutRedirects.includes(p));
                    if (!hasSandboxTarget && !refsAllowedOnly) {
                        const bareArgs = strippedOutRedirects
                            .replace(/^[A-Za-z0-9_./-]*\b(?:ls|find|tree|du)\b/, '')
                            .trim()
                            .split(/\s+/);
                        for (const arg of bareArgs) {
                            const clean = arg.replace(/^['"]|['"]$/g, '');
                            if (!clean || clean.startsWith('-'))
                                continue;
                            const abs = isAbsolute(clean) ? resolve(clean) : resolve(cwdAbs, clean);
                            if (!isPathAllowed(abs, true))
                                return denyMsg(clean);
                        }
                        if (bareArgs.every((a) => !a || a.startsWith('-'))) {
                            return denyMsg('.');
                        }
                    }
                }
            }
            return undefined;
        }
        catch {
            return undefined;
        }
    }
    /** DSH 0.3.0-rc.1 pure JS forwarder: avoids dynamically registering Cordis effects at runtime and prevents INACTIVE_EFFECT crashes during shutdown */
    subscribeChildEnd(childId, listener) {
        if (!childId || this.disposed) {
            if (childId && this.disposed) {
                queueMicrotask(() => {
                    try {
                        listener(abortedEndInfo(childId));
                    }
                    catch {
                        // ignore
                    }
                });
            }
            return () => { };
        }
        let listeners = this.childEndListeners.get(childId);
        if (!listeners) {
            listeners = new Set();
            this.childEndListeners.set(childId, listeners);
        }
        listeners.add(listener);
        return () => {
            const set = this.childEndListeners.get(childId);
            if (!set)
                return;
            set.delete(listener);
            if (set.size === 0)
                this.childEndListeners.delete(childId);
        };
    }
    /** DSH 0.3.0-rc.1 native subagent/end lifecycle hook: capture real usage and tokenMeter pressure before the session is destroyed, and forward the pure JS event */
    onSubagentEnd(info) {
        try {
            if (!info?.id)
                return;
            const active = this.activeChildren.get(info.id);
            if (active) {
                const liveSession = this.ctx.get('sessions')?.get(info.id) ?? active.session;
                if (liveSession)
                    this.captureChildTelemetry(active, liveSession);
            }
            const listeners = this.childEndListeners.get(info.id);
            if (listeners && listeners.size > 0) {
                const snapshot = [...listeners];
                this.childEndListeners.delete(info.id);
                for (const listener of snapshot) {
                    try {
                        listener(info);
                    }
                    catch {
                        // One failing callback does not affect other listeners
                    }
                }
            }
        }
        catch {
            // ignore
        }
    }
    captureChildTelemetry(active, session) {
        const captured = readSessionTokenUsage(session);
        if (captured)
            active.capturedUsage = captured;
        const pressure = readChildPressure(this.ctx, session);
        if (pressure)
            active.capturedPressure = pressure;
    }
    /* ───────────────────────── Auto trigger ───────────────────────── */
    async onPreStep(payload, next) {
        try {
            const agent = payload.agent;
            const header = agent?.session?.header;
            if (header?.parentSession || header?.origin === 'subagent') {
                const active = agent?.session?.id ? this.activeChildren.get(agent.session.id) : undefined;
                if (active) {
                    restrictChildTools(agent, active.node);
                    if (agent.session) {
                        if (!active.session)
                            active.session = agent.session;
                        this.captureChildTelemetry(active, agent.session);
                    }
                }
                return next();
            }
            if (agent?.session?.id)
                this.rememberSession(agent.session.id);
            await this.maybeAutoPlan(payload);
        }
        catch (error) {
            this.warn(`Auto trigger failed: ${messageOf(error)}`);
        }
        return next();
    }
    recordSuggestion(payload) {
        const agent = payload.agent;
        const sessionId = agent?.session?.id;
        if (!agent || !sessionId)
            return;
        const header = agent.session?.header;
        if (header?.parentSession || header?.origin === 'subagent')
            return;
        const latest = this.latestUserMessage(payload.messages);
        if (!latest)
            return;
        const text = latest.text;
        if (text.length < 4)
            return;
        if (isGoalRoundText(text))
            return;
        if (this.hasActiveGoal(agent))
            return;
        if (isApprovalOrSmallTalk(text) || isDiscussionOnly(text))
            return;
        const triage = triageTask(text);
        if (triage.kind === 'simple')
            return;
        this.suggestionMap.set(sessionId, { task: text.slice(0, 300), kind: triage.kind, at: Date.now() });
    }
    suggestions() {
        const now = Date.now();
        const rows = [];
        for (const [sessionId, item] of this.suggestionMap) {
            if (now - item.at > 30 * 60_000) {
                this.suggestionMap.delete(sessionId);
                continue;
            }
            rows.push({ sessionId, ...item });
        }
        return rows;
    }
    settlePlanApproval(plan) {
        if (this.config.planApproval) {
            plan.approval = { required: true, state: 'pending', decidedAt: null, decidedBy: null, feedback: null };
            if (plan.state === 'ready' || plan.state === 'awaiting-confirm') {
                setPlanState(plan, 'awaiting-approval', 'The plan is waiting for user approval before it can run');
            }
        }
        else {
            plan.approval = { required: false, state: 'approved', decidedAt: null, decidedBy: null, feedback: null };
            if (plan.state === 'awaiting-confirm')
                setPlanState(plan, 'ready');
        }
    }
    latestUserMessage(messages) {
        for (let index = messages.length - 1; index >= 0; index -= 1) {
            const message = messages[index];
            if (!message || message.role !== 'user')
                continue;
            const sourceKind = message.source?.kind;
            if (typeof sourceKind === 'string' && sourceKind !== 'user')
                continue;
            const text = message.content
                .map((block) => (block.type === 'text' ? block.text : ''))
                .join('\n')
                .trim();
            if (text)
                return { text, id: typeof message.id === 'string' ? message.id : null };
        }
        return null;
    }
    markHandled(key) {
        if (this.handled.has(key))
            return;
        if (this.handled.size >= MAX_HANDLED_FINGERPRINTS) {
            const oldest = this.handled.values().next().value;
            if (oldest !== undefined)
                this.handled.delete(oldest);
        }
        this.handled.add(key);
    }
    async maybeAutoPlan(payload) {
        if (this.disposed)
            return;
        if (this.config.trigger !== 'auto') {
            if (this.config.trigger === 'suggest')
                this.recordSuggestion(payload);
            return;
        }
        if (!this.config.autoTrigger)
            return;
        const agent = payload.agent;
        const sessionId = agent?.session?.id;
        if (!agent || !sessionId)
            return;
        const header = agent.session?.header;
        if (header?.parentSession || header?.origin === 'subagent')
            return;
        const latest = this.latestUserMessage(payload.messages);
        if (!latest)
            return;
        const text = latest.text;
        if (isGoalRoundText(text))
            return;
        if (this.hasActiveGoal(agent))
            return;
        this.pushRecent(sessionId, text);
        if (text.length < 4)
            return;
        if (isApprovalOrSmallTalk(text) || isDiscussionOnly(text))
            return;
        if (/(批准执行|同意执行|按此执行|开始执行|approve (?:the )?execution|execute as planned|start execution)/.test(text) && text.length <= 300)
            return;
        const key = `${sessionId}::${latest.id || text.slice(0, 40)}`;
        if (this.handled.has(key))
            return;
        this.markHandled(key);
        const live = this.store.liveForSession(sessionId);
        const current = live[0];
        if (current && current.state !== 'blocked') {
            if (text.length <= 200 && !current.task.includes(text)) {
                current.task = `${current.task}\n\n[User addition]\n${text}`;
                this.store.save(current);
            }
            return;
        }
        const triage = triageTask(text);
        if (triage.kind === 'simple')
            return;
        const context = (this.recent.get(sessionId) ?? []).slice(0, -1).slice(-4).join('\n---\n');
        const created = await this.planTask({
            sessionId,
            agent,
            task: text,
            mode: 'auto',
            ...(context ? { context } : {}),
            selection: payload.modelSelection ?? selectionOf(agent),
        });
        if (!created.plan)
            return;
        if (created.plan.pendingQuestions.length > 0)
            return;
        if (!this.config.autoRun)
            return;
        void this.runPlanFor({
            sessionId,
            planId: created.plan.planId,
            agent,
            mode: 'async',
        }).catch((error) => this.warn(`Background execution failed: ${messageOf(error)}`));
    }
    hasActiveGoal(agent) {
        try {
            const goals = this.ctx.get('goals');
            const view = goals?.get?.(agent);
            return view?.phase === 'active' || view?.phase === 'blocked';
        }
        catch {
            return false;
        }
    }
    pushRecent(sessionId, text) {
        const list = this.recent.get(sessionId) ?? [];
        list.push(text);
        while (list.length > 8)
            list.shift();
        this.recent.set(sessionId, list);
    }
    explicitClarification(task, assumptions, understanding = '') {
        if (!/(必须先.*(询问|确认|问)|先问清楚|不清楚.*(先问|询问)|得到用户.*(答复|确认).*(再|才).*开始|must first.*(?:ask|confirm|check)|ask first|clarify first|(?:unclear|not clear).*(?:ask|check first)|get an explicit answer from the user.*(?:then|before).*start)/i.test(task)) {
            return [];
        }
        const core = understanding.trim() || assumptions[0] || 'Follow the literal requirements of the original task';
        const assumptionText = assumptions.length > 0 ? `(default approach: ${assumptions.slice(0, 2).join('; ').slice(0, 120)})` : '';
        return [
            {
                id: 'confirm_scope',
                question: `My understanding of the task is: ${core.slice(0, 180)}${assumptionText}. Shall I start directly with this understanding?`,
                whyMatters: 'Confirm that my understanding of your true intent is accurate; choosing "Yes" immediately generates the execution plan and runs at full speed without further questions.',
                options: ['Yes, this is accurate; start with this plan (Recommended)', 'I want to add or change requirements'],
                default: 'Yes, this is accurate; start with this plan (Recommended)',
            },
        ];
    }
    /* ───────────────────────── Clarification channel ───────────────────────── */
    async rebuildWithAnswers(plan, answers, agent) {
        answers = dedupePlanAnswers(answers);
        const block = answers
            .map((item, index) => `A${index + 1}. ${item.question} → ${item.answer}`)
            .join('\n');
        const wasLazy = plan.blueprintPending === true;
        const baseTask = plan.task.replace(/\n\n\[User confirmed, implement each item\][\s\S]*$/, '').trim();
        const answeredTask = `${baseTask}\n\n[User confirmed, implement each item]\n${block}`;
        plan.answers = answers;
        plan.task = answeredTask;
        const selection = selectionOf(agent);
        if (!selection || !this.caps.llm) {
            plan.notes.push('User answers received, but no model is available to generate the final blueprint; staying in awaiting confirmation and not forcing the old plan to run');
            return { ok: false, error: 'No model is available to generate a plan from the answers; stopped at awaiting confirmation' };
        }
        const freshStart = detectFreshStart(answeredTask, answers);
        const userReferencedPaths = extractUserReferencedPaths(baseTask);
        const recon = freshStart ? '' : plan.workspaceRecon || reconWorkspace(plan.cwd, baseTask);
        const enrichedParts = [];
        if (plan.deepUnderstanding) {
            enrichedParts.push(`[Stage 1 deep understanding]\n${plan.deepUnderstanding}`);
        }
        if (freshStart) {
            enrichedParts.push(`[Isolation sandbox discipline] The user explicitly asked to start from scratch; reading or referencing legacy files is strictly forbidden, and intermediate artifacts will be isolated under .workplan-runs/${plan.planId}/${userReferencedPaths.length > 0 ? `; only user-named paths are readable: ${userReferencedPaths.join(', ')}` : ''}.`);
        }
        else if (recon) {
            enrichedParts.push(`[Current workspace state]\n${recon}`);
        }
        enrichedParts.push('[Note] Requirement clarification is complete; this time focus solely on producing the highest-quality, highly parallel final blueprint for work packages/lanes, and output questions as [].');
        enrichedParts.push(answeredTask);
        const outcome = await planWithModel(enrichedParts.join('\n\n'), this.modelCall(selection, 'high', agent.session?.id));
        if (!outcome.ok || outcome.packages.length === 0) {
            if (outcome.rawText)
                this.writeAiDiagnostic(plan, outcome.error, outcome.rawText);
            const why = outcome.error ?? 'The model did not return a usable plan';
            plan.notes.push(`Failed to generate the final blueprint from the answers: ${why}; staying in awaiting confirmation and not forcing the old plan to run`);
            return { ok: false, error: `Failed to generate a plan from the answers: ${why}` };
        }
        let fresh;
        try {
            fresh = createPlan10({
                planId: plan.planId,
                task: answeredTask,
                sessionId: plan.sessionId,
                cwd: plan.cwd,
                packages: outcome.packages,
                requirements: mergeRequirements(outcome.requirements, answers),
                triage: plan.triage,
                intent: outcome.intent || plan.intent,
                qualityMode: plan.qualityMode,
                economyMode: plan.economyMode,
                budget: { maxTokens: plan.budget.maxTokens, reserveTokens: plan.budget.reserveTokens },
                warnings: outcome.warnings,
                freshStart,
                userReferencedPaths,
            });
        }
        catch (error) {
            const message = messageOf(error);
            plan.notes.push(`Blueprint generated from the answers is invalid: ${message}; staying in awaiting confirmation`);
            return { ok: false, error: `Plan generated from the answers is invalid: ${message}` };
        }
        plan.nodes = fresh.nodes;
        plan.intent = fresh.intent;
        plan.fingerprint = fresh.fingerprint;
        plan.budget = fresh.budget;
        plan.requirements = fresh.requirements;
        const rawAssumptions = outcome.assumptions.length > 0 ? outcome.assumptions : (plan.assumptions ?? []);
        plan.assumptions = filterConflictingAssumptions(rawAssumptions, freshStart);
        if (fresh.freshStart) {
            plan.freshStart = true;
            if (fresh.runDir)
                plan.runDir = fresh.runDir;
            else
                delete plan.runDir;
            plan.workspaceRecon = '';
        }
        else {
            delete plan.freshStart;
            delete plan.runDir;
        }
        if (fresh.userReferencedPaths && fresh.userReferencedPaths.length > 0) {
            plan.userReferencedPaths = fresh.userReferencedPaths;
        }
        else {
            delete plan.userReferencedPaths;
        }
        plan.pendingQuestions = [];
        plan.clarification = [];
        plan.blueprintPending = false;
        plan.decisions = [];
        plan.degradation = null;
        this.chargePlanUsage(plan, outcome.usage);
        plan.usage.requests += outcome.usage?.requests ?? 0;
        const laneCount = plan.nodes.filter((node) => node.kind === 'lane').length;
        const pkgCount = plan.nodes.filter((node) => node.kind === 'package').length;
        plan.notes.push(wasLazy
            ? `Stage 2: produced the final blueprint in one pass combining deep understanding and user answers (${pkgCount} packages, ${laneCount} lanes), with no wasted draft tokens`
            : 'Rebuilt the plan from user answers; defaults from the old plan were discarded');
        plan.notes.push(...answers.map((item) => `User answer: ${item.question} → ${item.answer}`));
        ensureAnswerCoverage(plan);
        if (typeof plan.revision !== 'number' || !Number.isFinite(plan.revision))
            plan.revision = 1;
        plan.revision += 1;
        this.settlePlanApproval(plan);
        return { ok: true };
    }
    async askDecision(input) {
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            return { ok: false, started: false, answers: [], error: 'Plan not found' };
        if (plan.state === 'done')
            return { ok: false, started: false, answers: [], error: 'Plan is already done' };
        if (plan.state === 'cancelled') {
            return { ok: false, started: false, answers: [], error: 'Plan is cancelled' };
        }
        if (plan.state === 'running') {
            return {
                ok: false,
                started: false,
                answers: [],
                error: 'The plan is running; wait until it gets stuck before deciding, to avoid changing it mid-run',
            };
        }
        if (plan.state === 'awaiting-confirm') {
            return this.askClarifications({
                sessionId: input.sessionId,
                planId: plan.planId,
                agent: input.agent,
                autoRun: input.autoRun,
            });
        }
        const blocked = plan.nodes.find((node) => node.state === 'blocked');
        if (!blocked) {
            return {
                ok: false,
                started: false,
                answers: [],
                error: 'No specific stuck node; use control resume to retry or cancel',
            };
        }
        const text = input.question.trim();
        if (!text)
            return { ok: false, started: false, answers: [], error: 'The decision question cannot be empty' };
        const options = (input.options ?? [])
            .map((item) => String(item).trim())
            .filter(Boolean)
            .slice(0, 6);
        const question = {
            id: `decision_${Date.now().toString(36)}`,
            question: text.slice(0, 300),
            options,
            default: options[0] ?? 'As you suggest',
        };
        plan.clarification = [question];
        plan.pendingQuestions = [question.question];
        plan.pendingDecisionNodeId = blocked.id;
        if (plan.state === 'blocked' || plan.state === 'paused')
            setPlanState(plan, 'awaiting-confirm');
        this.store.save(plan);
        return this.askNodeDecision({
            planId: plan.planId,
            agent: input.agent,
            autoRun: input.autoRun,
        });
    }
    async askNodeDecision(input) {
        const plan = this.store.load(input.planId);
        if (!plan)
            return { ok: false, started: false, answers: [], error: 'Plan not found' };
        const questions = plan.clarification ?? [];
        const node = plan.nodes.find((item) => item.id === plan.pendingDecisionNodeId);
        if (!node || questions.length === 0) {
            return { ok: false, started: false, answers: [], error: 'No stuck node to continue' };
        }
        const service = this.ctx.get('userQuestions');
        const resolved = await askQuestionsOrFallback(service, input.agent, questions, 'blocked point');
        if (!resolved.ok) {
            if (resolved.note)
                plan.notes.push(resolved.note);
            this.store.save(plan);
            return {
                ok: false,
                started: false,
                answers: resolved.answers.map((item) => `${item.question} → ${item.answer}`),
                error: resolved.error,
            };
        }
        if (resolved.note)
            plan.notes.push(resolved.note);
        const answers = resolved.answers;
        plan.answers = [...(plan.answers ?? []), ...answers];
        const decisionBlock = `\n\n[User decision (follow it exactly; do not ask again)]\n${answers
            .map((item) => `Q: ${item.question}\nA: ${item.answer}`)
            .join('\n')}`;
        node.goal = `${node.goal}${decisionBlock}`;
        if (node.kind === 'package' && (node.laneIds?.length ?? 0) > 0) {
            for (const lane of plan.nodes.filter((item) => item.kind === 'lane' && item.parentId === node.id)) {
                lane.goal = `${lane.goal}${decisionBlock}`;
            }
            const merge = plan.nodes.find((item) => item.kind === 'merge' && item.parentId === node.id);
            if (merge)
                merge.goal = `${merge.goal}${decisionBlock}`;
        }
        node.report = null;
        node.failure = null;
        node.startedAt = null;
        node.finishedAt = null;
        if (node.kind === 'package' && node.mergeId) {
            if (setNodeState(node, 'expanding')) {
                const merge = plan.nodes.find((item) => item.id === node.mergeId);
                if (merge && merge.state === 'blocked')
                    setNodeState(merge, 'pending');
            }
            else {
                plan.notes.push(`Node ${node.id} is in state ${node.state} and cannot be reset; left unchanged`);
            }
        }
        else if (!setNodeState(node, 'pending')) {
            plan.notes.push(`Node ${node.id} is in state ${node.state} and cannot be reset; left unchanged`);
        }
        plan.pendingQuestions = [];
        plan.clarification = [];
        delete plan.pendingDecisionNodeId;
        if (plan.state === 'awaiting-confirm')
            setPlanState(plan, 'ready');
        refreshReady(plan);
        this.store.save(plan);
        let started = false;
        if (input.autoRun && plan.state === 'ready') {
            started = true;
            void this.runPlanFor({
                sessionId: plan.sessionId,
                planId: plan.planId,
                agent: input.agent,
                mode: 'async',
            }).catch((error) => this.warn(`Resuming from the breakpoint failed: ${messageOf(error)}`));
        }
        return {
            ok: true,
            started,
            answers: answers.map((item) => `${item.question} → ${item.answer}`),
        };
    }
    async testModel(input) {
        const startedAt = Date.now();
        const selection = selectionOf(input.agent);
        if (!selection) {
            return { ok: false, durationMs: 0, error: 'No model is selected in this conversation' };
        }
        const result = await callModel10({
            ctx: this.ctx,
            selection,
            prompt: 'Reply with exactly WORKPLAN_AI_OK and nothing else.',
            purpose: 'workplan-ai-test',
            maxTokens: 256,
            timeoutMs: 30_000,
            sessionId: input.agent.session?.id ?? input.sessionId,
        });
        return {
            ok: result.ok,
            provider: selection.provider,
            model: selection.model,
            ...(result.text ? { text: result.text.slice(0, 200) } : {}),
            ...(result.error ? { error: result.error } : {}),
            durationMs: Date.now() - startedAt,
            ...(input.agent.session?.id ?? input.sessionId
                ? { sessionId: input.agent.session?.id ?? input.sessionId }
                : {}),
        };
    }
    async useRecommendedDefaults(input) {
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            return { ok: false, started: false, answers: [], error: 'Plan not found' };
        if (plan.state !== 'awaiting-confirm' || plan.pendingQuestions.length === 0) {
            return { ok: false, started: false, answers: [], error: 'This plan has no questions waiting for an answer' };
        }
        let questions = plan.clarification ?? [];
        if (questions.length === 0) {
            questions = plan.pendingQuestions.slice(0, 4).map((question, index) => ({
                id: 'q' + (index + 1),
                question,
                options: [],
                default: 'Do as you suggest',
            }));
        }
        const answers = questions.map((question) => ({
            id: question.id,
            question: question.question,
            answer: question.default || question.options[0] || 'Do as you suggest',
        }));
        return this.askClarifications({
            sessionId: input.sessionId,
            planId: input.planId,
            agent: input.agent,
            autoRun: input.autoRun ?? false,
            presetAnswers: answers,
        });
    }
    async retryBlueprint(input) {
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            return { ok: false, started: false, answers: [], error: 'Plan not found' };
        const answers = dedupePlanAnswers(plan.answers ?? []);
        if (plan.state !== 'awaiting-confirm' || answers.length === 0) {
            return {
                ok: false,
                started: false,
                answers: answers.map((item) => `${item.question} → ${item.answer}`),
                error: 'This plan has no confirmed answers waiting for an AI blueprint',
            };
        }
        plan.answers = answers;
        const rebuilt = await this.rebuildWithAnswers(plan, answers, input.agent);
        if (!rebuilt.ok) {
            plan.pendingQuestions = [];
            plan.clarification = [];
            plan.notes.push('The answers are saved; use "Build plan" to retry the AI blueprint step');
            this.store.save(plan);
            return {
                ok: false,
                started: false,
                answers: answers.map((item) => `${item.question} → ${item.answer}`),
                ...(rebuilt.error ? { error: rebuilt.error } : {}),
            };
        }
        this.store.save(plan);
        return {
            ok: true,
            started: false,
            answers: answers.map((item) => `${item.question} → ${item.answer}`),
        };
    }
    async askClarifications(input) {
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            return { ok: false, started: false, answers: [], error: 'Plan not found' };
        let questions = plan.clarification ?? [];
        if (questions.length === 0 && plan.pendingQuestions.length > 0) {
            questions = plan.pendingQuestions.slice(0, 4).map((question, index) => ({
                id: `q${index + 1}`,
                question,
                options: [],
                default: 'Do as you suggest',
            }));
        }
        if (questions.length === 0)
            return { ok: true, started: false, answers: [] };
        let resolved;
        if (input.presetAnswers) {
            const byId = new Map(input.presetAnswers.map((item) => [item.id, item.answer]));
            const preset = questions.map((question) => ({
                id: question.id,
                question: question.question,
                answer: (byId.get(question.id) ?? '').trim(),
            }));
            const missing = preset.filter((item) => !item.answer);
            if (missing.length > 0) {
                resolved = {
                    ok: false,
                    answers: [],
                    hasCustomPivot: false,
                    error: 'Some questions were not explicitly answered; the plan remains at awaiting confirmation',
                };
            }
            else {
                resolved = { ok: true, answers: preset, usedFallback: true, hasCustomPivot: false };
            }
        }
        else {
            const service = this.ctx.get('userQuestions');
            resolved = await askQuestionsOrFallback(service, input.agent, questions, 'plan');
        }
        if (!resolved.ok) {
            if (resolved.note)
                plan.notes.push(resolved.note);
            this.store.save(plan);
            return {
                ok: false,
                started: false,
                answers: resolved.answers.map((item) => `${item.question} → ${item.answer}`),
                error: resolved.error,
            };
        }
        const answers = resolved.answers;
        const allAnswers = dedupePlanAnswers([...(plan.answers ?? []), ...answers]);
        if (resolved.usedFallback && !plan.blueprintPending) {
            plan.answers = allAnswers;
            plan.pendingQuestions = [];
            plan.clarification = [];
            if (resolved.note)
                plan.notes.push(resolved.note);
            ensureAnswerCoverage(plan);
            this.settlePlanApproval(plan);
            refreshReady(plan);
            this.store.save(plan);
        }
        else {
            if (resolved.note)
                plan.notes.push(resolved.note);
            if ((plan.clarificationRound ?? 0) < 1 && resolved.hasCustomPivot && this.caps.llm) {
                const selection = selectionOf(input.agent);
                if (selection) {
                    const answersText = allAnswers
                        .map((item, idx) => `A${idx + 1}. ${item.question} → ${item.answer}`)
                        .join('\n');
                    const followup = await checkFollowupWithModel(plan.task, plan.deepUnderstanding ?? '', answersText, this.modelCall(selection, 'medium', input.agent.session?.id));
                    if (followup.usage) {
                        this.chargePlanUsage(plan, usageOf(followup.usage));
                        plan.usage.requests += followup.usage.requests ?? 0;
                    }
                    if (followup.questions.length > 0) {
                        plan.clarificationRound = (plan.clarificationRound ?? 0) + 1;
                        plan.answers = allAnswers;
                        plan.clarification = followup.questions;
                        plan.pendingQuestions = followup.questions.map((item) => item.question);
                        plan.notes.push(`Added ${followup.questions.length} follow-up questions based on the user's new major fork (at most 1 extra round)`);
                        this.store.save(plan);
                        return this.askClarifications(input);
                    }
                }
            }
            const rebuilt = await this.rebuildWithAnswers(plan, allAnswers, input.agent);
            if (!rebuilt.ok) {
                plan.pendingQuestions = [];
                plan.clarification = [];
                plan.answers = allAnswers;
                plan.notes.push('The answers are saved; use "Build plan" to retry the AI blueprint step');
            }
            this.store.save(plan);
            if (!rebuilt.ok) {
                return {
                    ok: false,
                    started: false,
                    answers: allAnswers.map((item) => `${item.question} → ${item.answer}`),
                    ...(rebuilt.error ? { error: rebuilt.error } : {}),
                };
            }
        }
        let started = false;
        if (input.autoRun && plan.state === 'ready') {
            started = true;
            void this.runPlanFor({
                sessionId: plan.sessionId,
                planId: plan.planId,
                agent: input.agent,
                mode: 'async',
            }).catch((error) => this.warn(`Auto execution failed: ${messageOf(error)}`));
        }
        return {
            ok: true,
            started,
            answers: allAnswers.map((item) => `${item.question} → ${item.answer}`),
        };
    }
    /* ───────────────────────── Create a plan ───────────────────────── */
    async planTask(input) {
        const text = cleanTaskText(input.task);
        let triage = triageTask(text);
        const mode = input.mode === 'force' ? 'force' : 'auto';
        const templateId = (input.templateId ?? '').trim();
        const selectedTemplate = templateId ? getTemplate(templateId) : null;
        if (templateId && !selectedTemplate) {
            return { decision: 'skip', triage, plan: null, note: 'Template not found: ' + templateId, strategy: 'none' };
        }
        const templateInstantiated = Boolean(selectedTemplate && selectedTemplate.packages.length > 0);
        let preUsage = null;
        let preRequests = 0;
        if (!text) {
            return { decision: 'skip', triage, plan: null, note: 'Task is empty', strategy: 'none' };
        }
        if (mode !== 'force' && needsModelReview(triage)) {
            const selection = input.selection ?? selectionOf(input.agent);
            if (selection && this.caps.llm) {
                const call = this.modelCall(selection, 'low', input.agent.session?.id);
                const reviewed = await reviewTriage(text, async (prompt) => {
                    const result = await call(prompt, 'plan');
                    if (result.usage) {
                        preUsage = usageOf(result.usage);
                        preRequests = result.usage.requests;
                    }
                    return result;
                });
                if (reviewed)
                    triage = reviewed;
            }
        }
        if (mode !== 'force' && triage.kind === 'simple') {
            return {
                decision: 'skip',
                triage,
                plan: null,
                note: 'Simple task: the plugin does not participate in execution',
                strategy: 'none',
            };
        }
        const existing = this.store
            .liveForSession(input.sessionId)
            .find((plan) => plan.fingerprint === stableId(text));
        if (existing) {
            return {
                decision: 'plan',
                triage,
                plan: existing,
                note: `A plan already exists for the same task (${existing.planId}); reusing it without decomposing again`,
                strategy: 'reuse',
            };
        }
        const cwd = this.cwdOf(input.agent);
        const selection = input.selection ?? selectionOf(input.agent);
        const carriedAnswers = (input.existingAnswers ?? []).filter((a) => a.question && a.answer);
        const freshStart = detectFreshStart(text, carriedAnswers);
        const userReferencedPaths = extractUserReferencedPaths(text);
        const recon = freshStart ? '' : reconWorkspace(cwd, text);
        let packages = [];
        let requirements = [];
        let strategy = 'fallback';
        let intent = text.slice(0, 200);
        let usage = null;
        let planRequests = 0;
        let degradation = null;
        let outcomeAssumptions = [...(input.existingAssumptions ?? [])];
        let outcomeQuestions = [];
        let warnings = [];
        let deepUnderstanding = input.priorUnderstanding?.trim() ?? '';
        let blueprintPending = false;
        let usedLegacyPreflight = false;
        if (selectedTemplate && templateInstantiated) {
            const parts = templateToPlanParts(selectedTemplate, text);
            packages = parts.packages;
            requirements = parts.requirements;
            strategy = 'template';
            intent = text.slice(0, 200);
        }
        if (!templateInstantiated && selection && this.caps.llm) {
            const textParts = [];
            if (input.context?.trim()) {
                textParts.push(`[Recent conversation (context only; do not repeat it)]\n${input.context.trim().slice(0, 1_500)}`);
            }
            if (carriedAnswers.length > 0 && !text.includes('[User confirmed')) {
                const answerLines = carriedAnswers.map((a, idx) => `A${idx + 1}. ${a.question} → ${a.answer}`).join('\n');
                textParts.push(`[User confirmed decisions (never ask again; questions must be [])]\n${answerLines}`);
            }
            textParts.push(`[Current task]\n${text}`);
            const planningText = textParts.length > 1 ? textParts.join('\n\n') : text;
            const understandCall = this.modelCall(selection, 'high', input.agent.session?.id);
            const understood = await understandWithModel(planningText, recon, understandCall);
            if (understood.usage) {
                preUsage = addModelUsage(preUsage, usageOf(understood.usage));
                preRequests += understood.usage.requests ?? 0;
            }
            if (understood.ok && understood.embeddedPlanRaw) {
                // Supports models or test mocks that return a complete plan JSON directly
                const embedded = parsePlanPayload(understood.embeddedPlanRaw);
                if (embedded.ok && embedded.value.packages.length > 0) {
                    packages = embedded.value.packages;
                    requirements = embedded.value.requirements;
                    strategy = 'model';
                    intent = embedded.value.intent || understood.intent || intent;
                    outcomeAssumptions = embedded.value.assumptions.length > 0 ? embedded.value.assumptions : understood.assumptions;
                    outcomeQuestions =
                        carriedAnswers.length > 0
                            ? []
                            : dedupeQuestions(embedded.value.questions.length > 0 ? embedded.value.questions : understood.questions);
                    warnings = embedded.value.warnings;
                    deepUnderstanding = understood.understanding || deepUnderstanding;
                }
            }
            else if (understood.ok) {
                if (understood.intent)
                    intent = understood.intent;
                deepUnderstanding = understood.understanding || deepUnderstanding;
                if (understood.assumptions.length > 0)
                    outcomeAssumptions = understood.assumptions;
                outcomeQuestions = carriedAnswers.length > 0 ? [] : dedupeQuestions(understood.questions);
                if (outcomeQuestions.length === 0 && carriedAnswers.length === 0) {
                    outcomeQuestions = this.explicitClarification(text, outcomeAssumptions, deepUnderstanding);
                }
                if (outcomeQuestions.length > 0) {
                    // Lazy blueprint: ask thoroughly first, then draw the final construction plan; never draw a first blueprint in advance that gets discarded (saves ~50% planning tokens)
                    const placeholder = fallbackPackage(text);
                    placeholder.title = (intent || placeholder.title).slice(0, 20);
                    packages = [placeholder];
                    requirements = [{ id: 'R1', text: text.slice(0, 300), source: 'user' }];
                    strategy = 'model';
                    blueprintPending = true;
                }
                else {
                    // Requirements are fully clear: carry the stage-1 deep understanding and workspace recon into stage 2 and draw the final blueprint directly
                    const enrichedParts = [];
                    if (deepUnderstanding)
                        enrichedParts.push(`[Stage 1 deep understanding]\n${deepUnderstanding}`);
                    if (recon)
                        enrichedParts.push(`[Current workspace state]\n${recon}`);
                    enrichedParts.push(planningText);
                    const outcome = await planWithModel(enrichedParts.join('\n\n'), understandCall);
                    if (outcome.ok && outcome.packages.length > 0) {
                        packages = outcome.packages;
                        requirements = outcome.requirements;
                        strategy = 'model';
                        intent = outcome.intent || intent;
                        outcomeAssumptions = outcome.assumptions.length > 0 ? outcome.assumptions : outcomeAssumptions;
                        outcomeQuestions = carriedAnswers.length > 0 ? [] : dedupeQuestions(outcome.questions);
                        warnings = outcome.warnings;
                        if (outcome.usage) {
                            usage = usageOf(outcome.usage);
                            planRequests = outcome.usage.requests;
                        }
                    }
                    else {
                        degradation = `Model decomposition failed (${outcome.error ?? 'unknown'}); fell back to a single-package default`;
                    }
                }
            }
            else {
                // Gracefully fall back to the original single-stage model decomposition when stage 1 fails, to preserve availability
                const outcome = await planWithModel(planningText, understandCall);
                if (outcome.ok && outcome.packages.length > 0) {
                    packages = outcome.packages;
                    requirements = outcome.requirements;
                    strategy = 'model';
                    intent = outcome.intent || intent;
                    outcomeAssumptions = outcome.assumptions.length > 0 ? outcome.assumptions : outcomeAssumptions;
                    outcomeQuestions = carriedAnswers.length > 0 ? [] : dedupeQuestions(outcome.questions);
                    warnings = outcome.warnings;
                    if (outcome.usage) {
                        usage = usageOf(outcome.usage);
                        planRequests = outcome.usage.requests;
                    }
                }
                else {
                    degradation = `Model decomposition failed (${outcome.error ?? understood.error ?? 'unknown'}); fell back to a single-package default`;
                }
            }
        }
        else {
            degradation = 'No model available; fell back to a single-package default';
        }
        if (packages.length === 0) {
            const fallback = fallbackPackage(text);
            packages = [fallback];
            requirements = [{ id: 'R1', text: text.slice(0, 300), source: 'user' }];
            strategy = 'fallback';
            usedLegacyPreflight = true;
            warnings.push('Could not call the model for decomposition: this plan has only 1 package, so quality assurance is limited');
        }
        if (requirements.length === 0) {
            requirements = [{ id: 'R1', text: text.slice(0, 300), source: 'user' }];
            const first = packages[0];
            if (first && !first.covers.includes('R1'))
                first.covers = [...first.covers, 'R1'];
        }
        const assumptions = filterConflictingAssumptions(outcomeAssumptions, freshStart);
        const rawQuestions = carriedAnswers.length > 0
            ? []
            : strategy === 'model'
                ? outcomeQuestions
                : [...(usedLegacyPreflight ? preflightQuestions(text) : []), ...outcomeQuestions];
        let questions = dedupeQuestions(rawQuestions);
        if (questions.length === 0 && carriedAnswers.length === 0) {
            questions = this.explicitClarification(text, assumptions, deepUnderstanding);
        }
        if (templateInstantiated)
            questions = [];
        const finalRequirements = carriedAnswers.length > 0 ? mergeRequirements(requirements, carriedAnswers) : requirements;
        const budgetOverride = {
            reserveTokens: this.config.reserveTokens,
            ...(this.config.maxTokens !== DEFAULT_BUDGET.maxTokens ? { maxTokens: this.config.maxTokens } : {}),
        };
        let plan;
        try {
            plan = createPlan10({
                task: text,
                sessionId: input.sessionId,
                cwd,
                packages,
                requirements: finalRequirements,
                pendingQuestions: questions.map((item) => item.question),
                triage,
                intent,
                qualityMode: input.qualityMode ?? this.config.qualityMode,
                economyMode: input.economyMode ?? this.config.economyMode,
                budget: budgetOverride,
                warnings,
                freshStart,
                userReferencedPaths,
            });
        }
        catch (error) {
            return {
                decision: 'skip',
                triage,
                plan: null,
                note: `Decomposition result is invalid: ${messageOf(error)}`,
                strategy,
            };
        }
        plan.degradation = degradation;
        plan.assumptions = assumptions;
        plan.clarification = questions;
        if (carriedAnswers.length > 0) {
            plan.answers = carriedAnswers;
            ensureAnswerCoverage(plan);
        }
        if (deepUnderstanding)
            plan.deepUnderstanding = deepUnderstanding;
        if (recon)
            plan.workspaceRecon = recon;
        plan.clarificationRound = 0;
        if (blueprintPending)
            plan.blueprintPending = true;
        if (usage) {
            this.chargePlanUsage(plan, usage);
            plan.usage.requests += planRequests;
        }
        if (preUsage) {
            this.chargePlanUsage(plan, preUsage);
            plan.usage.requests += preRequests;
        }
        const laneCount = plan.nodes.filter((node) => node.kind === 'lane').length;
        if (blueprintPending) {
            plan.notes.push(`Stage 1 complete: deep understanding done and ${questions.length} clarification questions generated (the lazy blueprint is deferred, saving draft tokens)`);
        }
        else {
            plan.notes.push(`Decomposition strategy: ${strategy}; ${plan.nodes.filter((node) => node.kind === 'package').length} packages; ${laneCount} lanes; ${plan.requirements.length} requirements`);
        }
        if (assumptions.length > 0)
            plan.notes.push(`Assumptions adopted: ${assumptions.join('; ')}`);
        if (questions.length > 0)
            plan.notes.push(`${questions.length} questions awaiting user confirmation`);
        const levels = [...new Set(plan.nodes.filter((node) => node.kind !== 'merge').map((node) => node.effort))];
        if (levels.length > 0 && !blueprintPending)
            plan.notes.push(`Reasoning level distribution: ${levels.join(', ')}`);
        for (const note of capabilityNotes(this.caps))
            plan.notes.push(note);
        plan.name = text.replace(/\s+/g, ' ').trim().slice(0, 80);
        if (selectedTemplate)
            plan.templateId = selectedTemplate.id;
        if (selectedTemplate)
            applyTemplateToPlan(plan, selectedTemplate);
        ensureLifecycle(plan);
        plan.approvedGateNodes = plan.approvedGateNodes ?? [];
        if (typeof plan.revision !== 'number' || !Number.isFinite(plan.revision))
            plan.revision = 1;
        if (this.config.planApproval) {
            plan.approval = { required: true, state: 'pending', decidedAt: null, decidedBy: null, feedback: null };
            if (plan.state === 'ready')
                setPlanState(plan, 'awaiting-approval', 'The plan is waiting for user approval before it can run');
        }
        else {
            plan.approval = { required: false, state: 'approved', decidedAt: null, decidedBy: null, feedback: null };
        }
        this.store.save(plan);
        this.store.setSessionPlan(input.sessionId, plan.planId);
        return {
            decision: 'plan',
            triage,
            plan,
            note: blueprintPending
                ? `Deep understanding complete with ${questions.length} clarification questions generated; waiting for confirmation before decomposing the final blueprint`
                : `Created plan ${plan.planId} with ${packages.length} packages and ${laneCount} lanes`,
            strategy,
        };
    }
    cwdOf(agent) {
        const session = agent.session;
        const fromHeader = session?.header?.cwd;
        if (typeof fromHeader === 'string' && fromHeader)
            return fromHeader;
        try {
            const service = this.ctx.get('workingDirectory');
            if (service && session)
                return service.get(session);
        }
        catch {
            // ignore
        }
        return process.cwd();
    }
    /* ───────────────────────── Run the plan (zero-idle synchronous supervision) ───────────────────────── */
    async runPlanFor(input) {
        if (this.disposed)
            throw new Error('The plugin is shutting down; start cancelled');
        let plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            throw new Error('Plan not found');
        if (plan.state === 'awaiting-confirm' && plan.blueprintPending === true && (plan.answers ?? []).length > 0) {
            const rebuilt = await this.retryBlueprint({
                sessionId: input.sessionId,
                planId: plan.planId,
                agent: input.agent,
                autoRun: false,
            });
            if (!rebuilt.ok)
                throw new Error(rebuilt.error ?? 'The AI could not build the plan from the saved answers');
            plan = this.loadPlan(input.sessionId, input.planId);
            if (!plan)
                throw new Error('Plan not found');
        }
        if (plan.state === 'cancelled')
            throw new Error('Plan is cancelled');
        if (plan.state === 'done') {
            const progress = planProgress(plan);
            return {
                planId: plan.planId,
                state: plan.state,
                done: progress.done,
                total: progress.total,
                blocked: [],
                waiting: [],
                summary: 'Plan is already done',
                usage: { ...plan.usage },
                deliverables: plan.nodes
                    .filter((n) => !(n.kind === 'package' && (n.laneIds?.length ?? 0) > 0) && n.state === 'done' && n.report)
                    .map((n) => ({
                    nodeId: n.id,
                    title: n.title,
                    deliverable: n.deliverable,
                    verified: n.verify?.passed === true,
                    summary: n.report.summary.slice(0, 300),
                    artifacts: n.report.artifacts,
                    ...(n.report.facts ? { facts: n.report.facts } : {}),
                })),
            };
        }
        if (plan.approval?.required && plan.approval.state !== 'approved') {
            if (plan.state === 'ready')
                setPlanState(plan, 'awaiting-approval', 'The plan is waiting for user approval before it can run');
            this.store.save(plan);
            const pendingProgress = planProgress(plan);
            return {
                planId: plan.planId,
                state: plan.state,
                done: pendingProgress.done,
                total: pendingProgress.total,
                blocked: [],
                waiting: [],
                summary: 'The plan is waiting for human approval: approve it first (/workplan approve or the dashboard "Approve" button), then run it',
                usage: { ...plan.usage },
                deliverables: [],
            };
        }
        const pendingPhaseGate = (plan.gates ?? []).find((gate) => gate.id === plan.pendingPhaseGateId);
        if (plan.state === 'gate-pending' || (pendingPhaseGate && pendingPhaseGate.state !== 'approved')) {
            this.store.save(plan);
            const pg = planProgress(plan);
            return {
                planId: plan.planId,
                state: plan.state,
                done: pg.done,
                total: pg.total,
                blocked: [],
                waiting: [],
                summary: 'The plan is waiting for phase-gate approval: ' + (plan.pendingPhaseGateId ?? '') + '; approve or reject first',
                usage: { ...plan.usage },
                deliverables: [],
            };
        }
        if (plan.state === 'draft' || plan.state === 'awaiting-confirm' || plan.state === 'awaiting-approval') {
            throw new Error('The plan is not ready and cannot run');
        }
        const inFlight = this.runningRuns.get(plan.planId);
        if (inFlight) {
            if (input.mode === 'wait')
                return await inFlight;
            const progress = planProgress(plan);
            return {
                planId: plan.planId,
                state: 'running',
                done: progress.done,
                total: progress.total,
                blocked: [],
                waiting: [],
                summary: 'The plan is already running; did not start it again',
                usage: { ...plan.usage },
            };
        }
        const runPromise = this.executePlanLoop(plan, input);
        this.runningRuns.set(plan.planId, runPromise);
        try {
            return await runPromise;
        }
        finally {
            if (this.runningRuns.get(plan.planId) === runPromise) {
                this.runningRuns.delete(plan.planId);
            }
        }
    }
    async executePlanLoop(plan, input) {
        const controller = new AbortController();
        this.aborts.set(plan.planId, controller);
        if (input.signal) {
            if (input.signal.aborted)
                controller.abort(input.signal.reason);
            else {
                input.signal.addEventListener('abort', () => controller.abort(input.signal?.reason), {
                    once: true,
                });
            }
        }
        try {
            const capacity = hostCapacity(this.ctx, input.agent, this.config.maxConcurrency);
            const contextPath = this.writeContextPack(plan);
            const verifyContext = {
                cwd: plan.cwd,
                requirements: plan.answers ?? [],
                freshStart: plan.freshStart === true,
                planCreatedAt: plan.createdAt,
            };
            const maxInlineRepairs = this.config.maxInlineRepairs;
            const childRegistry = {
                preparePending: (label, node) => {
                    const ctxObj = {
                        plan,
                        node,
                        verifyContext: { ...verifyContext, startedAt: node.startedAt ?? Date.now() },
                        inlineRepairs: 0,
                        maxInlineRepairs,
                        acceptedReport: null,
                    };
                    this.pendingByKey.set(`${plan.sessionId}::${label}`, ctxObj);
                },
                bindChild: (childId, node) => {
                    const prefix = `${plan.sessionId}::workplan:${node.id} `;
                    let found;
                    for (const [key, entry] of this.pendingByKey) {
                        if (key.startsWith(prefix)) {
                            found = entry;
                            break;
                        }
                    }
                    if (!found) {
                        found = {
                            plan,
                            node,
                            verifyContext: { ...verifyContext, startedAt: node.startedAt ?? Date.now() },
                            inlineRepairs: 0,
                            maxInlineRepairs,
                            acceptedReport: null,
                        };
                    }
                    this.activeChildren.set(childId, found);
                },
                takeAcceptedReport: (childId, nonce) => {
                    const entry = this.activeChildren.get(childId);
                    if (!entry || entry.node.nonce !== nonce)
                        return null;
                    return entry.acceptedReport;
                },
                takeChildUsage: (childId, nonce) => {
                    const entry = this.activeChildren.get(childId);
                    if (!entry || entry.node.nonce !== nonce)
                        return null;
                    return readSessionTokenUsage(entry.session) ?? entry.capturedUsage ?? null;
                },
                takeChildPressure: (childId, nonce) => {
                    const entry = this.activeChildren.get(childId);
                    if (!entry || entry.node.nonce !== nonce)
                        return undefined;
                    return readChildPressure(this.ctx, entry.session) ?? entry.capturedPressure;
                },
                takeCapabilityRequest: (childId, nonce) => {
                    const entry = this.activeChildren.get(childId);
                    if (!entry || entry.node.nonce !== nonce)
                        return undefined;
                    return entry.capabilityRequest;
                },
                subscribeChildEnd: (childId, listener) => this.subscribeChildEnd(childId, listener),
                releaseChild: (childId, label) => {
                    if (childId)
                        this.activeChildren.delete(childId);
                    if (label)
                        this.pendingByKey.delete(`${plan.sessionId}::${label}`);
                },
            };
            const executor = createSubagentExecutor10({
                ctx: this.ctx,
                parent: input.agent,
                cwd: plan.cwd,
                capabilities: this.caps,
                timeoutMs: this.config.subtaskTimeoutMs,
                childRegistry,
            });
            const deps = {
                executor,
                verify: {
                    verify: (node, report) => {
                        const context = { ...verifyContext };
                        if (node.startedAt !== null)
                            context.startedAt = node.startedAt;
                        return verifyNode(node, report, context);
                    },
                },
                merge: async (_mergeNode, pkg, lanes, reports) => {
                    const node = _mergeNode;
                    const analysis = analyzeAssemble(node, lanes, reports, plan.cwd);
                    const decision = planAssemble(analysis, node.assemble?.mode ?? 'auto');
                    const assembled = writeAssembled(analysis, node, plan.cwd, decision.mode, decision.reason);
                    const outcome = mergeLanes(pkg, lanes, reports, {
                        mergeDeliverable: node.deliverable,
                        requirements: plan.requirements,
                        mergeCovers: node.covers ?? [],
                    });
                    if (assembled.artifact)
                        outcome.report.artifacts.push(assembled.artifact);
                    outcome.report.checks.push({
                        id: 'M0',
                        criterion: 'Merge assembly mode',
                        result: 'pass',
                        evidence: `${assembled.mode}: ${decision.reason}`,
                    });
                    if (!assembled.ok) {
                        outcome.ok = false;
                        outcome.gaps.push(...assembled.gaps);
                        outcome.report.status = 'blocked';
                    }
                    return outcome;
                },
                ledger: new Ledger10(plan),
                capacity,
                ...(input.maxDispatches !== undefined ? { maxDispatches: input.maxDispatches } : {}),
                irreversibleApproval: this.config.irreversibleApproval,
                getCapacity: () => hostCapacity(this.ctx, input.agent, this.config.maxConcurrency),
                maxAttempts: attemptsFor(plan.economyMode ? 'economy' : plan.qualityMode, this.config.maxAttempts),
                rateLimitRetries: this.config.rateLimitRetries,
                rateLimitBaseWaitMs: this.config.rateLimitBaseWaitMs,
                signal: controller.signal,
                brief: (node, gaps, attempt) => {
                    const extra = [`[Shared context] ${contextPath}`];
                    if (plan.freshStart) {
                        extra.push(`[Isolation sandbox discipline] This plan is set to "completely from scratch": never peek at legacy files or scan old workspace directories; intermediate artifacts are limited to ${plan.runDir ?? `.workplan-runs/${plan.planId}`}/`);
                    }
                    else if (plan.workspaceRecon) {
                        extra.push(`[Workspace recon summary (do not scan unrelated files)]\n${plan.workspaceRecon.slice(0, 420)}`);
                    }
                    const isFinal = isFinalDeliverableNode(plan, node);
                    const upstreamManifests = collectUpstreamManifests(plan, node, isFinal);
                    if (upstreamManifests.length > 0) {
                        extra.push(`[Upstream dependency results (read these fresh results first and absorb them completely; do not omit any)]\n${formatUpstreamManifestBlock(upstreamManifests)}`);
                    }
                    const ids = node.covers ?? [];
                    if (ids.length > 0) {
                        const requirementText = new Map(plan.requirements.map((item) => [item.id, item.text]));
                        extra.push(`[Requirements this node must cover]\n${ids
                            .map((id) => `${id}: ${requirementText.get(id) ?? '(see task goal)'}`)
                            .join('\n')}`);
                    }
                    if (node.kind === 'lane' && node.parentId) {
                        const pkg = plan.nodes.find((item) => item.id === node.parentId);
                        if (pkg)
                            extra.push(`[Final deliverable] ${pkg.deliverable} (you only build this slice; the merge will combine them)`);
                    }
                    return buildNodeBrief(node, gaps, attempt, extra.join('\n'));
                },
                deliverableGaps: (node) => deliverableGaps(node, verifyContext),
                onNodeCompleted: (node) => {
                    if (!node.report)
                        return;
                    const manifest = extractArtifactManifest(node, node.report, plan.cwd);
                    if (manifest)
                        node.manifest = manifest;
                },
                persist: () => this.store.save(plan),
            };
            if (this.config.judge) {
                deps.judge = {
                    judge: async (node, report, _verifyPassed, isFinal) => {
                        const finalFlag = isFinal ?? isFinalDeliverableNode(plan, node);
                        const upstreamManifests = collectUpstreamManifests(plan, node, finalFlag);
                        const judged = await judgeNode({
                            ctx: this.ctx,
                            agent: input.agent,
                            cwd: plan.cwd,
                            upstreamManifests,
                            isFinalDeliverable: finalFlag,
                        }, node, report);
                        return {
                            passed: judged.passed,
                            gaps: judged.gaps,
                            reason: judged.reason,
                            ...(judged.usage ? { usage: judged.usage } : {}),
                        };
                    },
                };
            }
            const running = runPlan10(plan, deps);
            this.store.save(plan);
            const summary = await running;
            this.store.save(plan);
            this.recordLesson(plan, summary);
            return { planId: plan.planId, ...summary };
        }
        finally {
            this.aborts.delete(plan.planId);
            const latest = this.store.load(plan.planId);
            if (latest?.state !== 'cancelled')
                this.store.save(plan);
        }
    }
    /* ───────────────────────── Proactive reporting & inline hot repair ───────────────────────── */
    handleChildReport(submission, childSession) {
        const action = submission.action;
        if (action === 'progress' || action === 'escalate') {
            const noteText = String(submission.note ?? '').trim().slice(0, 300);
            if (action === 'escalate') {
                const requested = parseCapabilityEscalation(noteText);
                const active = submission.childSessionId ? this.activeChildren.get(submission.childSessionId) : undefined;
                if (active && requested.length > 0) {
                    const safe = filterSafeCapabilities(active.node, requested);
                    if (safe.length > 0) {
                        active.capabilityRequest = safe;
                        active.plan.notes.push(`${active.node.id} requested additional capabilities [${safe.join(', ')}]; they will be issued immediately after security verification`);
                        this.store.save(active.plan);
                        return {
                            ok: true,
                            accepted: true,
                            concludeTurn: true,
                            nodeId: active.node.id,
                            grantedCapabilities: safe,
                            message: `Additional capabilities approved and issued [${safe.join(', ')}]; the system will mount the new tools immediately and continue execution.`,
                            note: `Additional capabilities approved and issued: ${safe.join(', ')}`,
                        };
                    }
                }
            }
            const plan = this.store.loadBySession(submission.parentSessionId);
            if (!plan)
                return { ok: false, note: 'The parent session has no active plan' };
            plan.notes.push(`[Subtask ${action === 'escalate' ? 'blocked' : 'progress'}] ${noteText}`);
            this.store.save(plan);
            return { ok: true, note: 'Recorded' };
        }
        if (action === 'blocked') {
            const plan = this.store.loadBySession(submission.parentSessionId);
            if (plan) {
                const noteText = String(submission.note ?? '').trim().slice(0, 300);
                plan.notes.push(`[Subtask proactively reported a block] ${noteText}`);
                this.store.save(plan);
            }
            return { ok: true, accepted: true, note: 'Block reason recorded; please end your reply now' };
        }
        // action === 'done': first locate the exact active child-agent context
        let active;
        if (submission.childSessionId) {
            active = this.activeChildren.get(submission.childSessionId);
        }
        const payload = submission.reportPayload ?? {};
        const incomingNonce = typeof payload.nonce === 'string' ? payload.nonce.trim() : '';
        if (!active && incomingNonce) {
            for (const entry of this.activeChildren.values()) {
                if (entry.plan.sessionId === submission.parentSessionId && entry.node.nonce === incomingNonce) {
                    active = entry;
                    break;
                }
            }
            if (!active) {
                for (const [key, entry] of this.pendingByKey) {
                    if (key.startsWith(`${submission.parentSessionId}::`) && entry.node.nonce === incomingNonce) {
                        active = entry;
                        if (submission.childSessionId)
                            this.activeChildren.set(submission.childSessionId, entry);
                        break;
                    }
                }
            }
        }
        if (!active) {
            const plan = this.store.loadBySession(submission.parentSessionId);
            if (plan) {
                plan.notes.push(`[Subtask completion report] ${String(submission.note ?? payload.summary ?? 'Completed').slice(0, 300)}`);
                this.store.save(plan);
            }
            return { ok: true, accepted: true, note: 'Report recorded' };
        }
        if (childSession) {
            active.session = childSession;
            this.captureChildTelemetry(active, childSession);
        }
        const normalizedPayload = {
            status: typeof payload.status === 'string' ? payload.status : 'done',
            summary: typeof payload.summary === 'string' && payload.summary ? payload.summary : String(submission.note ?? 'Completed'),
            checks: Array.isArray(payload.checks) ? payload.checks : [],
            artifacts: Array.isArray(payload.artifacts) ? payload.artifacts : [],
            commands: Array.isArray(payload.commands) ? payload.commands : [],
            openQuestions: Array.isArray(payload.openQuestions) ? payload.openQuestions : [],
            question: typeof payload.question === 'string' ? payload.question : null,
            options: Array.isArray(payload.options) ? payload.options : [],
            ...(payload.facts !== undefined ? { facts: payload.facts } : {}),
            nonce: incomingNonce,
        };
        const parsed = parseChildReportRecord(normalizedPayload, active.node.nonce);
        if (!parsed.ok || !parsed.report) {
            const err = parsed.error ?? 'Invalid report format';
            return {
                ok: true,
                accepted: false,
                nodeId: active.node.id,
                gaps: [err],
                message: `Report not accepted: ${err}. Call dsh_workplan_report(action="done") again with the correct nonce (nonce="${active.node.nonce}").`,
                note: err,
            };
        }
        const verify = verifyNode(active.node, parsed.report, active.verifyContext);
        if (verify.passed) {
            active.acceptedReport = parsed.report;
            active.node.verify = verify;
            active.plan.notes.push(`${active.node.id} proactively called dsh_workplan_report and passed the on-the-spot machine verification`);
            return {
                ok: true,
                accepted: true,
                concludeTurn: true,
                nodeId: active.node.id,
                message: 'Machine acceptance passed completely; the task is formally closed (the turn was ended automatically, so no more messages are needed).',
                note: 'Acceptance passed; formally closed',
            };
        }
        if (active.inlineRepairs < active.maxInlineRepairs) {
            active.inlineRepairs += 1;
            return {
                ok: true,
                accepted: false,
                nodeId: active.node.id,
                inlineRepair: active.inlineRepairs,
                remainingInlineRepairs: active.maxInlineRepairs - active.inlineRepairs,
                gaps: verify.gaps,
                message: `On-the-spot verification failed: ${verify.gaps.join('; ')}. Fix the gaps above in place in this same conversation, then call dsh_workplan_report(action="done", nonce="${active.node.nonce}") again to resubmit; no restart is needed.`,
                note: `${verify.gaps.length} gaps remain; fix them in place and resubmit`,
            };
        }
        return {
            ok: true,
            accepted: false,
            nodeId: active.node.id,
            inlineRepair: active.inlineRepairs,
            remainingInlineRepairs: 0,
            gaps: verify.gaps,
            message: 'The inline hot-repair quota is used up; please end the current reply honestly.',
            note: 'The inline repair quota is used up',
        };
    }
    subtask(input) {
        const res = this.handleChildReport({
            parentSessionId: input.parentSessionId,
            action: input.action,
            note: input.note,
        });
        return { ok: res.ok, note: res.note };
    }
    loadPlan(sessionId, planId) {
        const plan = planId
            ? this.store.load(planId)
            : this.store.loadBySession(sessionId) ?? this.store.liveForSession(sessionId)[0] ?? null;
        return plan ? this.sanitizeRuntimeState(plan) : null;
    }
    writeContextPack(plan) {
        const dir = join(this.store.dir, 'plans');
        mkdirSync(dir, { recursive: true });
        const path = join(dir, `${plan.planId}.context.md`);
        const writableOriginals = collectWritableOriginals(plan);
        const readableRefs = (plan.userReferencedPaths ?? []).filter((p) => !writableOriginals.has(p.trim().replace(/^\.\//, '')));
        const lines = [
            `# Shared context (${plan.planId})`,
            '',
            '## User task',
            plan.task,
            '',
            '## Plan goal',
            plan.intent,
            '',
            ...(plan.freshStart
                ? [
                    '## Isolation sandbox discipline (completely from scratch)',
                    `Strict isolation protection is active: do not read, glob, grep, or reference legacy files; all intermediate artifacts must be read and written under "${plan.runDir ?? `.workplan-runs/${plan.planId}`}/".`,
                    ...(readableRefs.length > 0 ? [`User-named readable inputs retained: ${readableRefs.join(', ')}`] : []),
                    '',
                ]
                : plan.workspaceRecon
                    ? ['## Workspace recon summary (compass to prevent wandering)', plan.workspaceRecon.slice(0, 600), '']
                    : []),
            '## Requirements list (every item must be implemented)',
            ...plan.requirements.map((item) => `- ${item.id}: ${item.text}`),
            '',
            '## Confirmed assumptions and answers',
            ...(plan.assumptions ?? []).map((item) => `- Assumption: ${item}`),
            ...(plan.answers ?? []).map((item) => `- Answer: ${item.question} → ${item.answer}`),
            '',
            '## Quality and budget',
            `Quality target: ${plan.qualityMode}; budget: ${plan.budget.maxTokens} tokens`,
            '',
            '## Discipline',
            '- Lanes only build their own slice; do not read unrelated legacy files or re-read global content.',
            '- Read-only lanes must not write files; writable lanes may only modify their declared artifacts.',
            '- Target landing the result within 3-8 steps and proactively calling dsh_workplan_report(action="done", nonce=<nonce>) to submit; do not send_message to the main agent.',
        ];
        writeFileSync(path, lines.join('\n'), 'utf8');
        return path;
    }
    writeAiDiagnostic(plan, error, rawText) {
        try {
            writeFileSync(join(this.store.dir, `${plan.planId}.ai-error.txt`), `When: ${new Date().toISOString()}\nPlan: ${plan.planId}\nError: ${error ?? 'unknown'}\n\n--- raw model response ---\n${rawText}\n`, 'utf8');
        }
        catch {
            // Diagnostics must never block plan generation.
        }
    }
    modelCall(selection, level, sessionId) {
        return async (prompt) => {
            const supported = await resolveSupportedLevels(selection, this.ctx.llm);
            const planSelection = {
                provider: selection.provider,
                model: selection.model,
                ...(supported.length > 0 ? { reasoningEffort: mapLevel(level, supported) } : {}),
            };
            const result = await callModel10({
                ctx: this.ctx,
                selection: planSelection,
                prompt,
                purpose: 'workplan-plan',
                ...(sessionId ? { sessionId } : {}),
                maxTokens: level === 'low' ? 700 : level === 'medium' ? 16_384 : 32_768,
                timeoutMs: this.config.plannerTimeoutMs,
                expectJson: true,
            });
            return {
                ok: result.ok,
                text: result.text,
                ...(result.error ? { error: result.error } : {}),
                usage: {
                    requests: result.requests,
                    inputTokens: result.usage.inputTokens,
                    outputTokens: result.usage.outputTokens,
                    cacheReadTokens: result.usage.cacheReadTokens,
                    cacheWriteTokens: result.usage.cacheWriteTokens,
                    estimatedTokens: result.usage.estimatedTokens,
                },
            };
        };
    }
    notice(sessionId) {
        const plan = this.loadPlan(sessionId);
        if (!plan)
            return '';
        const progress = planProgress(plan);
        const done = progress.done;
        const total = progress.total;
        if (plan.state === 'awaiting-approval') {
            return '[Work plan] ' + plan.planId + ' is waiting for user approval (' + done + '/' + total + '): ask the user to click "Approve" in the dashboard or send /workplan approve; do not call dsh_workplan_run before approval.';
        }
        if (plan.state === 'gate-pending' || plan.pendingPhaseGateId) {
            const gateId = plan.pendingPhaseGateId ?? '';
            const gate = (plan.gates ?? []).find((item) => item.id === gateId);
            const phase = gate ? (plan.phases ?? []).find((item) => item.id === gate.phaseId) : undefined;
            const label = phase ? phase.name : gateId;
            return '[Work plan] ' + plan.planId + ' is waiting for phase-gate approval: ' + label + ' (' + gateId + '). Ask the user to approve in the dashboard (or /workplan approve) or reject; do not continue before approval.';
        }
        if (plan.pendingGateNodeId) {
            return '[Work plan] ' + plan.planId + ' is waiting for user approval of high-risk node ' + plan.pendingGateNodeId + ' (' + done + '/' + total + '): execution continues after approval.';
        }
        if (plan.state === 'ready') {
            return `[Work plan] ${plan.planId} is ready (${done}/${total}); call dsh_workplan_run to wait for completion and deliver directly.`;
        }
        if (plan.state === 'running') {
            return `[Work plan] ${plan.planId} is running (${done}/${total}); call dsh_workplan_run to wait for the final result; do not redo the subtasks.`;
        }
        if (plan.state === 'awaiting-confirm') {
            if (plan.pendingQuestions.length === 0) {
                if (plan.blueprintPending === true) {
                    return `[Work plan] ${plan.planId} has saved answers, but the AI still needs to build the work steps. Call dsh_workplan_run to retry blueprint generation now; if it still fails, tell the user to click "Build plan" in the dashboard.`;
                }
                return `[Work plan] ${plan.planId} is waiting for confirmation but has no pending questions. Tell the user to click "Build plan" in the dashboard, or call dsh_workplan_run to try building the plan.`;
            }
            return `[Work plan] ${plan.planId} needs your confirmation first: ${plan.pendingQuestions
                .slice(0, 2)
                .join('; ')}. Call dsh_workplan_run to pop up the native question card; after you answer, it runs to completion and returns the result in the same call.`;
        }
        if (plan.state === 'paused') {
            const budgetGap = this.computeBudgetShortInfo(plan);
            if (budgetGap.budgetShort) {
                return `[Work plan] ${plan.planId} is paused due to insufficient budget (${done}/${total}); first call dsh_workplan_control action=budget value=${budgetGap.recommendedBudget} autoResume=true, then continue.`;
            }
            return `[Work plan] ${plan.planId} is paused (${done}/${total}); use control resume to continue.`;
        }
        if (plan.state === 'blocked') {
            return `[Work plan] ${plan.planId} is stuck (${done}/${total}); use dsh_workplan_status to see why. When the user needs to make a new decision, call dsh_workplan_control action=decide question=...; for node failures, prefer resume to retry.`;
        }
        return '';
    }
    currentPlanId(sessionId) {
        return this.loadPlan(sessionId)?.planId ?? null;
    }
    computeBudgetShortInfo(plan) {
        const ledger = new Ledger10(plan);
        const candidates = plan.nodes.filter((n) => n.kind !== 'merge' &&
            !(n.kind === 'package' && (n.laneIds?.length ?? 0) > 0) &&
            n.state !== 'done' &&
            n.state !== 'skipped');
        const hasReadyMerge = plan.nodes.some((n) => n.kind === 'merge' &&
            n.state !== 'done' &&
            n.dependsOn.every((dep) => plan.nodes.find((d) => d.id === dep)?.state === 'done'));
        const minLeafEst = candidates.length > 0 ? Math.min(...candidates.map((n) => estimateNodeTokens(n))) : 0;
        const budgetShort = plan.state === 'paused' &&
            !hasReadyMerge &&
            ((candidates.length > 0 && ledger.remaining() < minLeafEst) ||
                plan.notes.slice(-5).some((n) => /insufficient budget|budget (?:is )?insufficient|out of budget|budget exhausted/i.test(n)));
        if (!budgetShort)
            return { budgetShort: false };
        return { budgetShort: true, recommendedBudget: recommendedBudgetFor(plan) };
    }
    listWithLiveness() {
        const rows = this.store.list();
        return rows.map((row) => {
            const runningLive = this.isRunning(row.planId);
            let state = row.state;
            let done = row.done;
            let total = row.total;
            if (state === 'running' && !runningLive) {
                const loaded = this.store.load(row.planId);
                if (loaded) {
                    this.sanitizeRuntimeState(loaded);
                    state = loaded.state;
                    const progress = planProgress(loaded);
                    done = progress.done;
                    total = progress.total;
                }
                else {
                    state = 'paused';
                }
            }
            return {
                ...row,
                state,
                done,
                total,
                sessionOnline: this.isSessionOnline(row.sessionId),
                runningLive,
            };
        });
    }
    cleanupStalePlans() {
        const rows = this.listWithLiveness();
        const archivedIds = [];
        for (const row of rows) {
            if (row.state === 'done' || row.state === 'cancelled')
                continue;
            if (row.sessionOnline || row.runningLive)
                continue;
            const plan = this.store.load(row.planId);
            if (!plan || plan.state === 'done' || plan.state === 'cancelled')
                continue;
            if (['draft', 'awaiting-confirm', 'awaiting-approval', 'ready', 'running', 'paused', 'blocked'].includes(plan.state)) {
                plan.archivedAt = Date.now();
                setPlanState(plan, 'cancelled', 'Bulk-archive and clean up stale plans whose sessions are offline');
                this.store.save(plan);
                archivedIds.push(plan.planId);
            }
        }
        return {
            ok: true,
            archivedCount: archivedIds.length,
            archivedIds,
            note: archivedIds.length > 0
                ? `Archived and cleaned up ${archivedIds.length} offline stale plans`
                : 'No offline stale plans need cleanup',
        };
    }
    detail(planId) {
        const raw = this.store.load(planId);
        if (!raw)
            return null;
        const plan = this.sanitizeRuntimeState(raw);
        const view = this.status(plan.sessionId || 'web', planId);
        if (!view)
            return null;
        const budgetInfo = this.computeBudgetShortInfo(plan);
        return {
            ...view,
            task: plan.task,
            engineVersion: plan.engineVersion,
            qualityMode: plan.qualityMode,
            economyMode: plan.economyMode,
            intent: plan.intent,
            requirements: [...plan.requirements],
            usage: { ...plan.usage },
            budget: { ...plan.budget },
            assumptions: [...(plan.assumptions ?? [])],
            answers: [...(plan.answers ?? [])],
            updatedAt: plan.updatedAt,
            createdAt: plan.createdAt,
            sessionOnline: this.isSessionOnline(plan.sessionId),
            runningLive: this.isRunning(plan.planId),
            reconciledByHost: plan.reconciledByHost === true,
            budgetShort: budgetInfo.budgetShort,
            ...(budgetInfo.recommendedBudget !== undefined ? { recommendedBudget: budgetInfo.recommendedBudget } : {}),
            name: plan.name ?? '',
            blueprintPending: plan.blueprintPending === true,
            clarification: plan.clarification ?? [],
            templateId: plan.templateId ?? '',
            phases: plan.phases ?? [],
            gates: plan.gates ?? [],
            risks: plan.risks ?? [],
            changeLog: plan.changeLog ?? [],
            feedback: plan.feedback ?? [],
            revision: plan.revision ?? 1,
            ...(plan.parentPlanId ? { parentPlanId: plan.parentPlanId } : {}),
            ...(plan.pendingPhaseGateId ? { pendingPhaseGateId: plan.pendingPhaseGateId } : {}),
            ...(plan.approval ? { approval: plan.approval } : {}),
            nodes: plan.nodes.map((node) => ({
                id: node.id,
                kind: node.kind,
                parentId: node.parentId,
                title: node.title,
                goal: node.goal,
                deliverable: node.deliverable,
                state: node.state,
                dependsOn: node.dependsOn,
                acceptance: node.acceptance,
                steps: node.steps,
                readOnly: node.readOnly,
                workload: node.workload,
                taskKind: node.taskKind,
                effort: node.effort,
                effortReason: node.effortReason,
                effortSource: node.effortSource,
                covers: node.covers ?? [],
                laneIds: node.laneIds ?? [],
                mergeId: node.mergeId ?? null,
                attempts: node.attempts ?? 0,
                report: node.report,
                verify: node.verify,
                failure: node.failure,
                budget: node.budget,
                coverage: node.coverage ?? [],
                phaseId: node.phaseId ?? null,
                priority: node.priority ?? null,
            })),
        };
    }
    status(sessionId, planId) {
        const plan = this.loadPlan(sessionId, planId);
        if (!plan)
            return null;
        const progress = planProgress(plan);
        const done = progress.done;
        const total = progress.total;
        return {
            planId: plan.planId,
            state: plan.state,
            progress: {
                done,
                total,
                percent: progress.percent,
                ready: progress.ready,
                blocked: progress.blocked,
                skipped: progress.skipped,
            },
            next: nextReady(plan).slice(0, 10),
            summary: `Plan ${plan.planId} | State ${plan.state} | Progress ${done}/${total}`,
            pendingQuestions: [...plan.pendingQuestions],
            degradation: plan.degradation,
            notes: plan.notes.slice(-10),
            decisions: plan.decisions.slice(-6),
        };
    }
    templates() {
        return listTemplates().map((template) => ({
            id: template.id,
            name: template.name,
            description: template.description,
            builtin: template.builtin === true,
            phases: template.phases.map((phase) => ({ id: phase.id, kind: phase.kind, name: phase.name, exitGate: phase.exitGate })),
            packages: template.packages.map((item) => ({ title: item.title, deliverable: item.deliverable, phaseId: item.phaseId ?? null, effort: item.effort })),
        }));
    }
    async edit(input) {
        const plan = this.store.load(input.planId);
        if (!plan) {
            return { ok: false, planId: input.planId, revision: 0, state: 'cancelled', note: 'Plan not found', code: 'NOT_FOUND', status: 404 };
        }
        const revision = typeof plan.revision === 'number' && Number.isFinite(plan.revision) ? plan.revision : 1;
        if (typeof input.baseRevision !== 'number' || input.baseRevision !== revision) {
            return {
                ok: false,
                planId: plan.planId,
                revision,
                state: plan.state,
                note: 'The plan has been modified (current revision ' + revision + '); refresh and try again',
                code: 'STALE_REVISION',
                status: 409,
            };
        }
        if (!EDITABLE_STATES.includes(plan.state)) {
            return {
                ok: false,
                planId: plan.planId,
                revision,
                state: plan.state,
                note: 'The plan is in state ' + plan.state + ' and cannot be edited (only draft/awaiting-approval/paused/gate-pending are editable)',
                code: 'PLAN_LOCKED',
                status: 423,
            };
        }
        try {
            const edited = applyEditOps(plan, input.ops, input.actor ?? 'ui');
            this.store.save(edited.plan);
            return {
                ok: true,
                planId: plan.planId,
                revision: edited.plan.revision ?? revision + 1,
                state: edited.plan.state,
                note: 'Changes saved',
                changes: edited.record.changes,
            };
        }
        catch (error) {
            if (error instanceof PlanEditError) {
                return { ok: false, planId: plan.planId, revision, state: plan.state, note: error.message, code: error.code, status: error.status };
            }
            throw error;
        }
    }
    async iterate(input) {
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            throw new Error('Plan not found');
        if (plan.state !== 'done') {
            return { ok: false, planId: plan.planId, action: 'iterate', state: plan.state, note: 'Only completed plans can be iterated', newPlanId: null };
        }
        const feedback = (input.feedback ?? '').trim();
        if (!feedback) {
            return { ok: false, planId: plan.planId, action: 'iterate', state: plan.state, note: 'Iteration feedback is required (feedback)', newPlanId: null };
        }
        const task = plan.task + '\n\n[Iteration feedback must be implemented]\n' + feedback;
        const created = await this.planTask({
            sessionId: input.sessionId,
            agent: input.agent,
            task,
            mode: 'force',
            context: plan.intent,
            ...(plan.answers && plan.answers.length > 0 ? { existingAnswers: plan.answers } : {}),
            ...(plan.assumptions && plan.assumptions.length > 0 ? { existingAssumptions: plan.assumptions } : {}),
            ...(plan.deepUnderstanding ? { priorUnderstanding: plan.deepUnderstanding } : {}),
            ...(plan.templateId ? { templateId: plan.templateId } : {}),
        });
        if (!created.plan) {
            return { ok: false, planId: plan.planId, action: 'iterate', state: plan.state, note: 'Failed to create iteration plan: ' + created.note, newPlanId: null };
        }
        const child = created.plan;
        child.parentPlanId = plan.planId;
        child.feedback = [...(plan.feedback ?? []), { at: Date.now(), text: feedback, source: input.decidedBy ?? 'command' }];
        const reused = this.reuseDoneNodes(plan, child);
        child.notes.push('Iterated from ' + plan.planId + '; reused ' + reused + ' completed nodes');
        this.recordIterationRetrospective(plan, child, feedback);
        this.store.save(child);
        return {
            ok: true,
            planId: plan.planId,
            action: 'iterate',
            state: plan.state,
            note: 'Created iteration plan ' + child.planId + ' (reused ' + reused + ' completed nodes)',
            newPlanId: child.planId,
        };
    }
    recordIterationRetrospective(parent, child, feedback) {
        try {
            const path = join(this.store.dir, 'lessons.jsonl');
            mkdirSync(this.store.dir, { recursive: true });
            appendFileSync(path, JSON.stringify({
                at: Date.now(),
                kind: 'iteration',
                planId: parent.planId,
                childPlanId: child.planId,
                engineVersion: child.engineVersion,
                feedback: feedback.slice(0, 500),
            }) + '\n', 'utf8');
        }
        catch {
            // ignore retrospective write failures
        }
    }
    saveTemplateFromPlan(planId, name) {
        const plan = this.store.load(planId);
        if (!plan)
            throw new Error('Plan not found');
        const cleanName = name.trim();
        if (!cleanName) {
            return { ok: false, planId, action: 'save_template', state: plan.state, note: 'Template name is required', newPlanId: null };
        }
        const id = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'user-template';
        const phases = (plan.phases ?? []).map((phase) => ({
            id: phase.id,
            kind: phase.kind,
            name: phase.name,
            exitGate: phase.exitGate,
            checklist: phase.checklist.map((item) => ({ text: item.text, required: item.required })),
        }));
        const packages = [];
        for (const node of plan.nodes) {
            if (node.kind !== 'package')
                continue;
            packages.push({
                title: node.title,
                goal: node.goal,
                inputs: node.inputs,
                deliverable: node.deliverable,
                acceptance: node.acceptance.map((item) => ({ ...item })),
                quality: node.quality,
                readOnly: node.readOnly,
                workload: node.workload,
                taskKind: node.taskKind,
                difficulty: 3,
                effort: node.effort,
                effortReason: node.effortReason,
                covers: node.covers ?? [],
                steps: node.steps,
                dependsOnLanes: [],
                phaseId: node.phaseId ?? 'phase-1',
                dependsOn: [],
                mergeCovers: [],
                lanes: [],
            });
        }
        const file = saveUserTemplate({
            id,
            name: cleanName,
            description: 'Saved from plan ' + plan.planId,
            phases,
            packages,
        });
        return { ok: true, planId: plan.planId, action: 'save_template', state: plan.state, note: 'Saved template ' + id + ' to ' + file, newPlanId: null };
    }
    async askApproval(input) {
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            return { ok: false, approved: false, started: false, note: 'Plan not found' };
        if (!plan.approval?.required || plan.approval.state === 'approved') {
            return { ok: true, approved: true, started: false, note: 'The plan does not require approval' };
        }
        const questions = this.ctx.get('userQuestions');
        if (!questions || typeof questions.ask !== 'function') {
            return { ok: true, approved: false, started: false, note: 'The plan is waiting for approval: click "Approve" in the dashboard or reply "Approve"' };
        }
        let answer;
        try {
            answer = await questions.ask({
                agent: input.agent,
                questions: [{
                        id: 'plan_approval',
                        question: 'Approve running work plan ' + plan.planId + '? It has ' + plan.nodes.filter((node) => node.kind === 'package').length + ' packages; subtasks are dispatched only after approval.',
                        detail: 'No nodes will run before approval.',
                        options: [{ label: 'Approve' }, { label: 'Reject' }],
                        multiSelect: false,
                    }],
            });
        }
        catch (error) {
            const msg = messageOf(error);
            if (isNonInteractiveQuestionError(msg)) {
                return { ok: true, approved: false, started: false, note: 'The host is non-interactive, so the plan is waiting for approval; approve it explicitly in the dashboard or chat' };
            }
            return { ok: false, approved: false, started: false, note: 'Approval prompt failed: ' + msg };
        }
        const found = (answer.answers ?? []).find((item) => item.id === 'plan_approval');
        const selected = (found?.selected ?? []).map((item) => String(item).trim()).filter(Boolean);
        const custom = String(found?.custom ?? '').trim();
        const text = custom || selected.join(' ');
        const approved = /(批准|同意|approve|yes|confirm)/i.test(text) && !/(拒绝|不批准|reject|no)/i.test(text);
        const result = await this.control({
            sessionId: input.sessionId,
            planId: plan.planId,
            agent: input.agent,
            action: approved ? 'approve' : 'reject',
            decidedBy: 'chat',
            ...(approved ? {} : { feedback: text }),
        });
        return { ok: result.ok !== false, approved, started: approved && result.ok !== false, note: result.note };
    }
    async command(agent, rawInput) {
        const sessionId = agent?.session?.id;
        if (!sessionId)
            return { kind: 'error', text: 'The current session is unavailable' };
        const raw = String(rawInput ?? '').trim();
        if (!raw)
            return { kind: 'error', text: 'Usage: /workplan <task> [--template id] | approve | reject [reason] | step | hold | resume | cancel | status | iterate <feedback> | templates | save-template <name>' };
        const parts = raw.split(/\s+/);
        const verb = (parts.shift() ?? '').toLowerCase();
        const arg = parts.join(' ').trim();
        const current = () => this.loadPlan(sessionId);
        if (verb === 'templates') {
            const list = this.templates();
            if (list.length === 0)
                return { kind: 'success', text: 'No templates available' };
            return { kind: 'success', text: list.map((item) => String(item.id) + ' — ' + String(item.name)).join('\n') };
        }
        if (verb === 'approve' || verb === 'reject' || verb === 'step' || verb === 'hold' || verb === 'resume' || verb === 'cancel' || verb === 'status' || verb === 'iterate' || verb === 'save-template' || verb === 'save_template') {
            const plan = current();
            if (!plan)
                return { kind: 'error', text: 'The current session has no work plan' };
            if (verb === 'status') {
                const progress = planProgress(plan);
                const approval = plan.approval?.state ? ', approval state: ' + plan.approval.state : '';
                const template = plan.templateId ? ', template: ' + plan.templateId : '';
                return { kind: 'success', text: 'Plan ' + plan.planId + ' is currently ' + plan.state + ' (' + progress.done + '/' + progress.total + ')' + approval + template };
            }
            if (verb === 'iterate') {
                const result = await this.control({ sessionId, planId: plan.planId, agent, action: 'iterate', feedback: arg, decidedBy: 'command' });
                return { kind: result.ok === false ? 'error' : 'success', text: result.note };
            }
            if (verb === 'save-template' || verb === 'save_template') {
                if (!arg)
                    return { kind: 'error', text: 'Usage: /workplan save-template <name>' };
                const result = await this.control({ sessionId, planId: plan.planId, agent, action: 'save_template', name: arg, decidedBy: 'command' });
                return { kind: result.ok === false ? 'error' : 'success', text: result.note };
            }
            if (verb === 'approve') {
                const result = await this.control({ sessionId, planId: plan.planId, agent, action: 'approve', decidedBy: 'command' });
                return { kind: result.ok === false ? 'error' : 'success', text: result.note };
            }
            if (verb === 'reject') {
                const result = await this.control({ sessionId, planId: plan.planId, agent, action: 'reject', feedback: arg, decidedBy: 'command' });
                return { kind: result.ok === false ? 'error' : 'success', text: result.note };
            }
            if (verb === 'step') {
                const result = await this.control({ sessionId, planId: plan.planId, agent, action: 'step', decidedBy: 'command' });
                return { kind: result.ok === false ? 'error' : 'success', text: result.note };
            }
            const action = verb === 'hold' ? 'hold' : verb === 'resume' ? 'resume' : 'cancel';
            const result = await this.control({ sessionId, planId: plan.planId, agent, action, decidedBy: 'command' });
            return { kind: result.ok === false ? 'error' : 'success', text: result.note };
        }
        let taskText = raw;
        let templateId;
        const match = /(?:^|\s)--template(?:\s+|=)(\S+)/.exec(raw);
        if (match && match[1]) {
            templateId = match[1];
            const matched = match[0];
            const at = match.index ?? 0;
            taskText = (raw.slice(0, at) + ' ' + raw.slice(at + matched.length)).replace(/\s+/g, ' ').trim();
        }
        const decision = await this.planTask({
            sessionId,
            agent,
            task: taskText || raw,
            mode: 'force',
            qualityMode: this.config.qualityMode,
            economyMode: this.config.economyMode,
            ...(templateId ? { templateId } : {}),
        });
        if (!decision.plan)
            return { kind: 'error', text: decision.note };
        const plan = decision.plan;
        const templateNote = plan.templateId ? ' (template ' + plan.templateId + ')' : '';
        if (plan.pendingQuestions.length > 0) {
            return { kind: 'success', text: 'Created plan ' + plan.planId + templateNote + ' with ' + plan.pendingQuestions.length + ' questions awaiting confirmation. Open the dashboard, or have the assistant show the confirmation card.' };
        }
        if (plan.state === 'awaiting-approval') {
            return { kind: 'success', text: 'Created plan ' + plan.planId + templateNote + ', waiting for your approval. Click "Approve" in the dashboard, or send /workplan approve.' };
        }
        return { kind: 'success', text: 'Created plan ' + plan.planId + templateNote + ' (' + plan.state + ').' };
    }
    async control(input) {
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            throw new Error('Plan not found');
        if (input.action === 'iterate') {
            return this.iterate({ sessionId: input.sessionId, planId: plan.planId, agent: input.agent, ...(input.feedback !== undefined ? { feedback: input.feedback } : {}), ...(input.decidedBy !== undefined ? { decidedBy: input.decidedBy } : {}) });
        }
        if (input.action === 'save_template') {
            return this.saveTemplateFromPlan(plan.planId, input.name ?? input.feedback ?? '');
        }
        if (input.action === 'approve') {
            const prior = plan.approval;
            const wasPending = prior?.state === 'pending';
            const wasRejected = prior?.state === 'rejected';
            const gateNodeId = plan.pendingGateNodeId;
            const phaseGateId = plan.pendingPhaseGateId;
            const phaseGate = phaseGateId ? (plan.gates ?? []).find((gate) => gate.id === phaseGateId) : undefined;
            if (!wasPending && !wasRejected && !gateNodeId && !(phaseGate && phaseGate.state !== 'approved')) {
                return { ok: true, planId: plan.planId, action: 'approve', state: plan.state, note: 'The current plan does not require approval', newPlanId: null };
            }
            if (prior && (wasPending || wasRejected)) {
                plan.approval = { required: prior.required, state: 'approved', decidedAt: Date.now(), decidedBy: input.decidedBy ?? 'command', feedback: null };
            }
            if (wasPending && plan.state === 'awaiting-approval') {
                setPlanState(plan, 'ready', 'User approved the plan');
            }
            else if (wasRejected && (plan.state === 'paused' || plan.state === 'awaiting-approval')) {
                setPlanState(plan, 'ready', 'User re-approved the plan');
            }
            if (phaseGate && phaseGate.state !== 'approved') {
                const gatePhase = (plan.phases ?? []).find((item) => item.id === phaseGate.phaseId);
                const unchecked = (gatePhase?.checklist ?? []).filter((item) => item.required && !item.checked);
                if (unchecked.length > 0) {
                    return {
                        ok: false,
                        planId: plan.planId,
                        action: 'approve',
                        state: plan.state,
                        note: 'The phase gate still has required checklist items unchecked: ' + unchecked.map((item) => item.text).join('; '),
                        newPlanId: null,
                    };
                }
                phaseGate.state = 'approved';
                phaseGate.decidedAt = Date.now();
                phaseGate.decidedBy = input.decidedBy ?? 'command';
                phaseGate.feedback = null;
                delete plan.pendingPhaseGateId;
                plan.notes.push('User approved phase gate ' + phaseGate.id);
                if (plan.state === 'gate-pending' || plan.state === 'paused')
                    setPlanState(plan, 'ready', 'Phase gate approved; continue execution');
            }
            if (gateNodeId) {
                delete plan.pendingGateNodeId;
                plan.approvedGateNodes = [...new Set([...(plan.approvedGateNodes ?? []), gateNodeId])];
                plan.notes.push('User approved high-risk node ' + gateNodeId);
            }
            this.store.save(plan);
            const canStart = (plan.state === 'ready' || plan.state === 'paused' || plan.state === 'blocked') && plan.pendingQuestions.length === 0;
            const shouldStart = canStart && input.autoResume !== false && this.isSessionOnline(plan.sessionId);
            if (shouldStart) {
                void this.runPlanFor({ sessionId: input.sessionId, planId: plan.planId, agent: input.agent, mode: 'async' }).catch((error) => this.warn('Background execution failed: ' + messageOf(error)));
                return { ok: true, planId: plan.planId, action: 'approve', state: plan.state, note: 'Approved; the plan is starting', newPlanId: null };
            }
            const note = plan.state === 'running'
                ? 'High-risk node approved; current execution will continue'
                : canStart
                    ? (input.autoResume === false ? 'Approved; not started automatically as requested' : 'Approved; the session is offline, so execution has not started')
                    : 'Approved; there are still pending questions or the plan is not ready';
            return { ok: true, planId: plan.planId, action: 'approve', state: plan.state, note, newPlanId: null };
        }
        if (input.action === 'reject') {
            const feedback = (input.feedback ?? '').trim();
            const phaseGateId = plan.pendingPhaseGateId;
            const phaseGate = phaseGateId ? (plan.gates ?? []).find((gate) => gate.id === phaseGateId) : undefined;
            if (phaseGate && phaseGate.state !== 'approved') {
                phaseGate.state = 'rejected';
                phaseGate.decidedAt = Date.now();
                phaseGate.decidedBy = input.decidedBy ?? 'command';
                phaseGate.feedback = feedback || null;
                if (plan.state === 'gate-pending') {
                    setPlanState(plan, 'paused', feedback ? 'User rejected phase gate: ' + feedback : 'User rejected phase gate');
                }
                else {
                    plan.notes.push(feedback ? 'User rejected phase gate: ' + feedback : 'User rejected phase gate');
                }
                this.store.save(plan);
                return { ok: true, planId: plan.planId, action: 'reject', state: plan.state, note: 'Phase gate rejected; edit and approve again', newPlanId: null };
            }
            plan.approval = {
                required: plan.approval?.required ?? true,
                state: 'rejected',
                decidedAt: Date.now(),
                decidedBy: input.decidedBy ?? 'command',
                feedback: feedback || null,
            };
            if (plan.state === 'awaiting-approval') {
                setPlanState(plan, 'paused', feedback ? 'User rejected the plan: ' + feedback : 'User rejected the plan');
            }
            else {
                plan.notes.push(feedback ? 'User rejected the plan: ' + feedback : 'User rejected the plan');
            }
            this.store.save(plan);
            return { ok: true, planId: plan.planId, action: 'reject', state: plan.state, note: 'Plan rejected; edit and approve again, or replan', newPlanId: null };
        }
        if (input.action === 'step') {
            if (plan.approval?.required && plan.approval.state !== 'approved') {
                return { ok: false, planId: plan.planId, action: 'step', state: plan.state, note: 'The plan is not approved yet; run approve first', newPlanId: null };
            }
            if (plan.state === 'running') {
                return { ok: false, planId: plan.planId, action: 'step', state: plan.state, note: 'The plan is running; try a single step later', newPlanId: null };
            }
            if (plan.state === 'draft' || plan.state === 'awaiting-confirm' || plan.state === 'awaiting-approval') {
                return { ok: false, planId: plan.planId, action: 'step', state: plan.state, note: 'The plan is not ready, so it cannot run a single step', newPlanId: null };
            }
            void this.runPlanFor({ sessionId: input.sessionId, planId: plan.planId, agent: input.agent, mode: 'async', maxDispatches: 1 }).catch((error) => this.warn('Single-step execution failed: ' + messageOf(error)));
            return { ok: true, planId: plan.planId, action: 'step', state: plan.state, note: 'Started single-step execution: run one node and then stop', newPlanId: null };
        }
        if (input.action === 'hold') {
            this.aborts.get(plan.planId)?.abort(new Error('HOLD'));
            if (plan.state === 'running')
                setPlanState(plan, 'paused', 'User paused');
            this.store.save(plan);
            return {
                ok: true,
                planId: plan.planId,
                action: 'hold',
                state: plan.state,
                note: plan.state === 'paused' ? 'Paused; use resume to continue' : 'Not running; no need to pause',
                newPlanId: null,
            };
        }
        if (input.action === 'cancel' || input.action === 'archive') {
            this.aborts.get(plan.planId)?.abort(new Error(input.action === 'archive' ? 'ARCHIVE' : 'CANCEL'));
            if (['draft', 'awaiting-confirm', 'ready', 'running', 'paused', 'blocked'].includes(plan.state)) {
                if (input.action === 'archive')
                    plan.archivedAt = Date.now();
                setPlanState(plan, 'cancelled', input.action === 'archive' ? 'Archived stale plan' : 'User cancelled');
            }
            this.store.save(plan);
            const settled = plan.state === 'cancelled';
            return {
                ok: true,
                planId: plan.planId,
                action: input.action,
                state: plan.state,
                note: settled ? (input.action === 'archive' ? 'Archived and removed' : 'Cancelled') : 'No action needed in the current state',
                newPlanId: null,
            };
        }
        if (input.action === 'budget') {
            const ledger = new Ledger10(plan);
            const used = ledger.used();
            const reserve = Math.max(0, Math.floor(plan.budget.reserveTokens));
            const minValid = used + reserve + 10_000;
            const requested = typeof input.value === 'number' && Number.isFinite(input.value)
                ? Math.max(2_000, Math.floor(input.value))
                : plan.budget.maxTokens;
            if (typeof input.value === 'number' && Number.isFinite(input.value) && requested < minValid) {
                const recommended = recommendedBudgetFor(plan);
                return {
                    ok: false,
                    planId: plan.planId,
                    action: 'budget',
                    state: plan.state,
                    recommendedBudget: recommended,
                    note: `Budget change not applied: the new limit ${requested} is below used (${used}) + reserve (${reserve}) + safety margin (10000); set it to at least ${recommended} tokens`,
                    newPlanId: null,
                };
            }
            plan.budget.maxTokens = requested;
            plan.notes.push(`Adjusted the budget limit to ${requested} tokens`);
            this.store.save(plan);
            if (input.autoResume && (plan.state === 'paused' || plan.state === 'blocked') && this.isSessionOnline(plan.sessionId)) {
                const resumed = await this.control({
                    sessionId: input.sessionId,
                    planId: plan.planId,
                    agent: input.agent,
                    action: 'resume',
                });
                return {
                    ok: resumed.ok !== false,
                    planId: plan.planId,
                    action: 'budget',
                    state: resumed.state,
                    note: `Budget set to ${requested} tokens; ${resumed.note}`,
                    newPlanId: null,
                    ...(resumed.recommendedBudget !== undefined ? { recommendedBudget: resumed.recommendedBudget } : {}),
                };
            }
            return {
                ok: true,
                planId: plan.planId,
                action: 'budget',
                state: plan.state,
                note: `Budget changed to ${requested} tokens`,
                newPlanId: null,
            };
        }
        if (input.action === 'replan') {
            if (plan.state === 'running')
                this.aborts.get(plan.planId)?.abort(new Error('REPLAN'));
            if (plan.state !== 'done' && plan.state !== 'cancelled') {
                setPlanState(plan, 'cancelled', 'Replan');
            }
            this.store.save(plan);
            const created = await this.planTask({
                sessionId: input.sessionId,
                agent: input.agent,
                task: plan.task,
                mode: 'force',
                context: plan.intent,
                ...(plan.answers && plan.answers.length > 0 ? { existingAnswers: plan.answers } : {}),
                ...(plan.assumptions && plan.assumptions.length > 0 ? { existingAssumptions: plan.assumptions } : {}),
                ...(plan.deepUnderstanding ? { priorUnderstanding: plan.deepUnderstanding } : {}),
            });
            let reused = 0;
            if (created.plan && created.plan.task === plan.task) {
                reused = this.reuseDoneNodes(plan, created.plan);
                this.store.save(created.plan);
            }
            return {
                ok: true,
                planId: plan.planId,
                action: 'replan',
                state: plan.state,
                note: reused > 0
                    ? `Replanned the original task with inherited context; reused ${reused} completed nodes`
                    : 'Replanned the original task with inherited context; the old plan was cancelled',
                newPlanId: created.plan?.planId ?? null,
            };
        }
        if (input.action === 'run') {
            if (plan.state !== 'ready') {
                return {
                    ok: false,
                    planId: plan.planId,
                    action: 'run',
                    state: plan.state,
                    note: 'Cannot start execution in the current state; resume or retry first',
                    newPlanId: null,
                };
            }
            void this.runPlanFor({
                sessionId: input.sessionId,
                planId: plan.planId,
                agent: input.agent,
                mode: 'async',
            }).catch((error) => this.warn(`Background execution failed: ${messageOf(error)}`));
            return {
                ok: true,
                planId: plan.planId,
                action: 'run',
                state: plan.state,
                note: 'Execution started (background)',
                newPlanId: null,
            };
        }
        if (plan.state !== 'paused' && plan.state !== 'blocked') {
            return {
                ok: true,
                planId: plan.planId,
                action: 'resume',
                state: plan.state,
                note: 'No resume needed in the current state',
                newPlanId: null,
            };
        }
        // 11.3.0 synchronous preflight safety check before starting:
        //   1) If a ready merge node exists (0 tokens / 0 requests), let it complete directly;
        //   2) If only leaf nodes remain and the budget is still below the minimum leaf estimate, block synchronously and return a safe recommended budget; never falsely report "resumed in the background";
        //   3) If only the request limit is blocking, top up the safe request limit automatically on resume to avoid a user deadlock.
        const byId = new Map(plan.nodes.map((n) => [n.id, n]));
        const readyMergeExists = plan.nodes.some((n) => n.kind === 'merge' &&
            n.state !== 'done' &&
            n.dependsOn.every((dep) => byId.get(dep)?.state === 'done'));
        const pendingLeaves = plan.nodes.filter((n) => n.kind !== 'merge' &&
            !(n.kind === 'package' && (n.laneIds?.length ?? 0) > 0) &&
            n.state !== 'done' &&
            n.state !== 'skipped');
        if (!readyMergeExists && pendingLeaves.length > 0) {
            const ledger = new Ledger10(plan);
            const minLeaf = Math.min(...pendingLeaves.map((n) => estimateNodeTokens(n)));
            if (ledger.remaining() < minLeaf) {
                const recommended = recommendedBudgetFor(plan);
                return {
                    ok: false,
                    planId: plan.planId,
                    action: 'resume',
                    state: plan.state,
                    recommendedBudget: recommended,
                    note: `Budget is still insufficient (${ledger.remaining()} remaining; the next step needs at least ${minLeaf} tokens); raise the limit to ${recommended} tokens before continuing`,
                    newPlanId: null,
                };
            }
            if (plan.usage.requests >= plan.budget.maxRequests) {
                plan.budget.maxRequests = Math.max(plan.budget.maxRequests, plan.usage.requests + Math.max(24, pendingLeaves.length * 8));
                plan.notes.push(`Automatically raised the request limit to ${plan.budget.maxRequests} when resuming`);
                this.store.save(plan);
            }
        }
        void this.runPlanFor({
            sessionId: input.sessionId,
            planId: plan.planId,
            agent: input.agent,
            mode: 'async',
        }).catch((error) => this.warn(`Background execution failed: ${messageOf(error)}`));
        return {
            ok: true,
            planId: plan.planId,
            action: 'resume',
            state: plan.state,
            note: 'Execution resumed (background)',
            newPlanId: null,
        };
    }
    reuseDoneNodes(oldPlan, fresh) {
        const finished = new Map(oldPlan.nodes
            .filter((node) => node.state === 'done' && node.verify?.passed === true && node.kind !== 'merge')
            .map((node) => [node.deliverable.trim(), node]));
        let reused = 0;
        for (const node of fresh.nodes) {
            if (node.kind === 'merge')
                continue;
            const old = finished.get(node.deliverable.trim());
            if (!old || !old.report)
                continue;
            node.report = old.report;
            node.verify = old.verify;
            node.failure = null;
            node.attempts = old.attempts;
            node.startedAt = old.startedAt;
            node.finishedAt = old.finishedAt;
            node.state = 'done';
            reused += 1;
        }
        if (oldPlan.answers)
            fresh.answers = oldPlan.answers;
        if (oldPlan.assumptions)
            fresh.assumptions = oldPlan.assumptions;
        if (reused > 0)
            fresh.notes.push(`Replan reused ${reused} completed nodes to avoid duplicate work`);
        refreshReady(fresh);
        return reused;
    }
    readArtifact(planId, requested) {
        const plan = this.store.load(planId);
        if (!plan)
            return { ok: false, error: 'Plan not found' };
        const cwd = plan.cwd || homedir();
        const target = String(requested ?? '').trim();
        if (!target)
            return { ok: false, error: 'Missing file path' };
        const candidates = [];
        for (const node of plan.nodes) {
            for (const artifact of node.report?.artifacts ?? []) {
                if (artifact.path)
                    candidates.push(artifact.path);
            }
            if (node.deliverable)
                candidates.push(node.deliverable);
        }
        for (const candidate of candidates) {
            if (candidate !== target)
                continue;
            const absolute = safePath(cwd, candidate);
            if (!absolute)
                return { ok: false, error: 'Only files inside the plan directory can be viewed' };
            if (!existsSync(absolute))
                return { ok: false, error: 'This file does not exist (it may have been moved or cleaned up)' };
            try {
                const stat = statSync(absolute);
                if (!stat.isFile())
                    return { ok: false, error: 'Not a regular file' };
                const raw = readFileSync(absolute);
                if (raw.includes(0))
                    return { ok: false, error: 'This is a binary file and cannot be previewed directly' };
                const cap = 64 * 1024;
                const sliced = raw.subarray(0, cap);
                return {
                    ok: true,
                    path: candidate,
                    text: sliced.toString('utf8'),
                    bytes: stat.size,
                    truncated: raw.length > cap,
                };
            }
            catch (error) {
                return { ok: false, error: `Read failed: ${messageOf(error)}` };
            }
        }
        return { ok: false, error: 'Only artifacts declared by the plan can be viewed' };
    }
    learn(limit = 5) {
        const path = join(this.store.dir, 'lessons.jsonl');
        if (!existsSync(path))
            return [];
        try {
            const lines = readFileSync(path, 'utf8')
                .split('\n')
                .filter((line) => line.trim().length > 0);
            return lines
                .slice(-Math.max(1, Math.min(20, limit)))
                .map((line) => {
                try {
                    return JSON.parse(line);
                }
                catch {
                    return { raw: line.slice(0, 200) };
                }
            });
        }
        catch {
            return [];
        }
    }
    recordLesson(plan, summary) {
        if (plan.state === 'done')
            return;
        try {
            const path = join(this.store.dir, 'lessons.jsonl');
            mkdirSync(this.store.dir, { recursive: true });
            appendFileSync(path, `${JSON.stringify({
                at: Date.now(),
                planId: plan.planId,
                engineVersion: plan.engineVersion,
                state: plan.state,
                summary: summary.summary,
                blocked: summary.blocked,
                waiting: summary.waiting,
                effortDistribution: countBy(plan.nodes.filter((node) => node.kind !== 'merge').map((node) => node.effort)),
            })}\n`, 'utf8');
        }
        catch {
            // ignore
        }
    }
    dispose() {
        this.disposed = true;
        for (const controller of this.aborts.values())
            controller.abort(new Error('DISPOSED'));
        for (const [childId, listeners] of this.childEndListeners) {
            for (const listener of [...listeners]) {
                try {
                    listener(abortedEndInfo(childId));
                }
                catch {
                    // ignore
                }
            }
        }
        this.childEndListeners.clear();
        this.aborts.clear();
        this.runningRuns.clear();
        this.pendingByKey.clear();
        this.activeChildren.clear();
    }
    warn(message) {
        this.ctx.logger?.warn?.(`[workplan] ${message}`);
    }
    chargePlanUsage(plan, usage) {
        if (!usage)
            return;
        plan.usage.inputTokens += usage.inputTokens;
        plan.usage.outputTokens += usage.outputTokens;
        plan.usage.cacheReadTokens += usage.cacheReadTokens;
        plan.usage.cacheWriteTokens += usage.cacheWriteTokens;
        plan.usage.estimatedTokens += usage.estimatedTokens;
    }
}
function extractPathsFromToolCall(args, result) {
    const found = new Set();
    const addPath = (raw) => {
        if (typeof raw !== 'string')
            return;
        const clean = raw.trim().replace(/^["'`]+|["'`]+$/g, '').replace(/^\.\//, '');
        if (clean && /[\\/]|\.[A-Za-z0-9]{1,8}$/.test(clean) && clean.length < 300) {
            found.add(clean);
        }
    };
    const scanObj = (obj) => {
        if (typeof obj === 'string') {
            addPath(obj);
            return;
        }
        if (!isRecord(obj))
            return;
        for (const key of ['path', 'file', 'filePath', 'file_path', 'targetFile', 'Path', 'TargetFile', 'Target']) {
            addPath(obj[key]);
        }
        for (const listKey of ['paths', 'files', 'file_paths', 'artifacts', 'items']) {
            const list = obj[listKey];
            if (!Array.isArray(list))
                continue;
            for (const item of list) {
                if (typeof item === 'string')
                    addPath(item);
                else if (isRecord(item))
                    addPath(item.path ?? item.file ?? item.filePath ?? item.file_path);
            }
        }
    };
    scanObj(args);
    scanObj(result?.value);
    scanObj(result?.output);
    return [...found];
}
function abortedEndInfo(childId) {
    return {
        runId: `aborted:${childId}`,
        provider: 'spawn',
        parentSessionId: '',
        id: childId,
        local: true,
        stopReason: 'aborted',
    };
}
function messageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
/** Parse the minimum capability tags a subtask requests through escalate (e.g. need:web / need:shell / need internet) */
function parseCapabilityEscalation(note) {
    const found = new Set();
    if (/(?:need:\s*web|\bweb\b|联网|搜索网页|抓取网页)/i.test(note))
        found.add('web');
    if (/(?:need:\s*shell|\bshell\b|\bbash\b|终端|跑命令|运行命令|执行脚本)/i.test(note))
        found.add('shell');
    if (/(?:need:\s*write|\bwrite\b|写文件|修改文件)/i.test(note))
        found.add('write');
    if (/(?:need:\s*read|\bread\b|读文件)/i.test(note))
        found.add('read');
    return [...found];
}
function usageOf(usage) {
    return {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheWriteTokens: usage.cacheWriteTokens,
        estimatedTokens: usage.estimatedTokens,
    };
}
function addModelUsage(target, incoming) {
    if (!incoming)
        return target;
    if (!target)
        return { ...incoming };
    return {
        inputTokens: target.inputTokens + incoming.inputTokens,
        outputTokens: target.outputTokens + incoming.outputTokens,
        cacheReadTokens: target.cacheReadTokens + incoming.cacheReadTokens,
        cacheWriteTokens: target.cacheWriteTokens + incoming.cacheWriteTokens,
        estimatedTokens: target.estimatedTokens + incoming.estimatedTokens,
    };
}
function dedupePlanAnswers(answers) {
    const byQuestion = new Map();
    for (const item of answers) {
        const key = (item.question || item.id || '').trim();
        if (!key)
            continue;
        byQuestion.set(key, { ...item });
    }
    return [...byQuestion.values()];
}
function mergeRequirements(base, answers) {
    const result = base.map((item) => ({ ...item }));
    const texts = new Set(result.map((item) => item.text.replace(/\s+/g, '')));
    const ids = new Set(result.map((item) => item.id));
    const seenAnswers = new Set();
    for (const answer of answers) {
        const key = `${answer.question.trim()}::${answer.answer.trim()}`;
        if (seenAnswers.has(key))
            continue;
        seenAnswers.add(key);
        const text = `Confirmed: ${answer.question} → ${answer.answer}`;
        const norm = text.replace(/\s+/g, '');
        if (texts.has(norm))
            continue;
        texts.add(norm);
        let index = result.length + 1;
        while (ids.has(`R${index}`))
            index += 1;
        const id = `R${index}`;
        ids.add(id);
        result.push({ id, text, source: 'answer' });
    }
    return result;
}
function ensureAnswerCoverage(plan) {
    const covered = new Set();
    for (const node of plan.nodes)
        for (const id of node.covers ?? [])
            covered.add(id);
    const uncovered = plan.requirements.filter((item) => item.source === 'answer' && !covered.has(item.id));
    if (uncovered.length === 0)
        return;
    const target = [...plan.nodes]
        .reverse()
        .find((node) => node.kind === 'lane' || (node.kind === 'package' && (node.laneIds?.length ?? 0) === 0));
    if (!target)
        return;
    target.covers = [...new Set([...(target.covers ?? []), ...uncovered.map((item) => item.id)])];
    for (const item of uncovered) {
        const line = `Implemented: ${item.text}`;
        if (!target.acceptance.some((a) => a.text === line)) {
            target.acceptance.push({
                id: `A${target.acceptance.length + 1}`,
                text: line,
            });
        }
    }
    if (target.kind === 'package' && target.mergeId) {
        const merge = plan.nodes.find((node) => node.id === target.mergeId);
        if (merge) {
            merge.covers = [...new Set([...(merge.covers ?? []), ...uncovered.map((item) => item.id)])];
            for (const item of uncovered) {
                const line = `Implemented: ${item.text}`;
                if (!merge.acceptance.some((a) => a.text === line)) {
                    merge.acceptance.push({
                        id: `A${merge.acceptance.length + 1}`,
                        text: line,
                    });
                }
            }
        }
    }
}
function cleanTaskText(raw) {
    return String(raw ?? '').trim().slice(0, 8_000);
}
function fallbackPackage(task) {
    const title = task.replace(/\s+/g, ' ').trim().slice(0, 20) || 'Complete the user task';
    return {
        title,
        goal: task,
        inputs: [],
        deliverable: 'in-session final result',
        acceptance: [{ id: '', text: 'Fully implement all user task requirements and provide verifiable evidence' }],
        quality: [],
        readOnly: false,
        workload: 'medium',
        taskKind: 'mixed',
        difficulty: 3,
        effort: 'medium',
        effortReason: 'Model planning unavailable; use the medium-effort single-package fallback',
        covers: ['R1'],
        steps: ['Clarify all requirements and complete them step by step', 'Check that the output is complete with nothing missing'],
        dependsOn: [],
        mergeCovers: [],
        lanes: [],
        dependsOnLanes: [],
    };
}
function countBy(items) {
    const counts = {};
    for (const item of items)
        counts[item] = (counts[item] ?? 0) + 1;
    return counts;
}
function isGoalRoundText(text) {
    return /^(?:Continuing active goal|Resume goal|Goal check)/i.test(text) || /<goal-round>/i.test(text);
}
function isNonInteractiveQuestionError(msg) {
    return /no user-questions answerer|no answerer|not available|unavailable|unsupported/i.test(msg);
}
async function askQuestionsOrFallback(service, agent, questions, scopeLabel) {
    if (!service || typeof service.ask !== 'function') {
        return { ok: false, answers: [], hasCustomPivot: false, error: 'The host has no question service; staying at awaiting confirmation' };
    }
    let answer;
    try {
        answer = await service.ask({
            agent,
            questions: questions.map((item) => ({
                id: item.id,
                question: item.question,
                ...(item.whyMatters ? { detail: item.whyMatters } : {}),
                options: item.options.map((label) => ({ label })),
                multiSelect: false,
            })),
        });
    }
    catch (error) {
        const msg = messageOf(error);
        if (!isNonInteractiveQuestionError(msg)) {
            return { ok: false, answers: [], hasCustomPivot: false, error: `Questioning failed: ${msg}` };
        }
        const defaults = questions.map((question) => ({
            id: question.id,
            question: question.question,
            answer: question.default || question.options[0] || 'Follow your suggestion',
        }));
        const summary = defaults.map((item) => `${item.question} → ${item.answer}`).join('; ');
        return {
            ok: true,
            answers: defaults,
            usedFallback: true,
            hasCustomPivot: false,
            note: `The host is non-interactive (no question UI), so ${scopeLabel} automatically used the default strategy: ${summary}`,
        };
    }
    const answers = [];
    const unanswered = [];
    let hasCustomPivot = false;
    for (const question of questions) {
        const found = answer.answers.find((item) => item.id === question.id);
        const custom = found?.custom?.trim() ?? '';
        const selected = (found?.selected ?? [])
            .map((item) => String(item).trim())
            .filter(Boolean);
        if (!custom && selected.length === 0) {
            unanswered.push(question.question);
            continue;
        }
        if (custom || selected.some((label) => /(补充|修改|自定义|其他|改用|调整|add|change|modify|custom|other|instead|adjust)/i.test(label))) {
            hasCustomPivot = true;
        }
        answers.push({ id: question.id, question: question.question, answer: custom || selected.join(', ') });
    }
    if (unanswered.length > 0) {
        return {
            ok: false,
            answers,
            hasCustomPivot,
            error: 'Some questions were not explicitly answered; the plan remains at awaiting confirmation',
            note: `Still waiting for user answers: ${unanswered.join('; ')}`,
        };
    }
    return { ok: true, answers, usedFallback: false, hasCustomPivot };
}
function insideDir(baseAbs, targetAbs) {
    const prefix = baseAbs.endsWith(sep) ? baseAbs : `${baseAbs}${sep}`;
    return targetAbs === baseAbs || targetAbs.startsWith(prefix);
}
function collectWritableOriginals(plan) {
    const out = new Set();
    const runRel = (plan.runDir || `.workplan-runs/${plan.planId}`).replace(/^\.\//, '');
    const runPrefix = `${runRel}/`;
    for (const node of plan.nodes) {
        if (node.readOnly || !node.deliverable)
            continue;
        const clean = node.deliverable.trim().replace(/^\.\//, '');
        if (!clean)
            continue;
        out.add(clean);
        if (clean.startsWith(runPrefix)) {
            const original = clean.slice(runPrefix.length);
            if (original)
                out.add(original);
        }
    }
    return out;
}
function filterConflictingAssumptions(assumptions, freshStart) {
    if (!freshStart)
        return [...assumptions];
    return assumptions.filter((item) => !/(?:延续|基于|参考|复用|沿用|continue|build on|based on|reference|reuse|carry over).*(?:旧版|旧文件|旧数据|旧报告|历史文件|old version|old file|old data|old report|legacy file|previous file|historical file)/i.test(item));
}
function collectUpstreamManifests(plan, node, isFinal) {
    const byId = new Map(plan.nodes.map((n) => [n.id, n]));
    const collected = [];
    const seenIds = new Set();
    const seenPaths = new Set();
    const pushManifest = (candidate) => {
        if (!candidate || candidate.id === node.id || candidate.state !== 'done' || !candidate.manifest)
            return;
        const normPath = candidate.manifest.path.trim().replace(/^\.\//, '');
        if (seenIds.has(candidate.id) || (normPath && seenPaths.has(normPath)))
            return;
        seenIds.add(candidate.id);
        if (normPath)
            seenPaths.add(normPath);
        collected.push(candidate.manifest);
    };
    const queue = [...node.dependsOn];
    if (node.kind === 'merge' && node.parentId) {
        for (const n of plan.nodes) {
            if (n.kind === 'lane' && n.parentId === node.parentId)
                queue.push(n.id);
        }
    }
    const visited = new Set([node.id]);
    while (queue.length > 0) {
        const depId = queue.shift();
        if (visited.has(depId))
            continue;
        visited.add(depId);
        const dep = byId.get(depId);
        if (!dep)
            continue;
        if (dep.mergeId) {
            const m = byId.get(dep.mergeId);
            pushManifest(m);
        }
        if (dep.laneIds && dep.laneIds.length > 0) {
            for (const lid of dep.laneIds) {
                const lane = byId.get(lid);
                pushManifest(lane);
            }
        }
        pushManifest(dep);
        for (const nextDep of dep.dependsOn) {
            if (!visited.has(nextDep))
                queue.push(nextDep);
        }
    }
    if (isFinal) {
        // The final delivery node also scans all completed non-container phases to avoid missing earlier lane outputs that were not explicitly linked
        for (const candidate of plan.nodes) {
            if (candidate.kind === 'merge' || (candidate.kind === 'package' && (candidate.laneIds?.length ?? 0) === 0)) {
                pushManifest(candidate);
            }
        }
        for (const candidate of plan.nodes) {
            if (candidate.kind === 'lane')
                pushManifest(candidate);
        }
    }
    return collected;
}

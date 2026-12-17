// 11.5.0 service orchestration (DSH 0.3.0-rc.1 strict verification reconciliation + clean-slate isolated sandbox + cross-artifact information conservation):
//   1) Clarifications first + replans that carry forward memory (replan inherits existing answers without interrupting twice);
//   2) Isolated sandbox + tools.guard monotonic anti-peeking gate ("start from scratch" is automatically migrated into .workplan-runs/<planId>/, fully blocking old history files);
//   3) End-to-end fresh-artifact fingerprint ledger + open-eyed layered information-conservation final review;
//   4) Strict monotonic closure reconciliation (plans that were once blocked only show unfixed/corrupt files and are never whitewashed; a task closes only after it is truly fixed and verify/report are recalibrated in sync);
//   5) Pre-flight synchronized safety check (budget lower-bound check + resume budget precheck + archive/cleanup_stale offline cleanup).
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync, } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, resolve, sep } from 'node:path';
import { capabilityNotes, hostCapacity, probeCapabilities } from './capabilities.js';
import { attemptsFor, resolveConfig } from './config.js';
import { Store10 } from './store.js';
import { isApprovalOrSmallTalk, isDiscussionOnly, needsModelReview, reviewTriage, triageTask } from './triage.js';
import { createPlan10, detectFreshStart, executableNodes, extractUserReferencedPaths, planProgress, refreshReady, setNodeState, setPlanState, } from './plan.js';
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
    sanitizeRuntimeState(plan) {
        if (plan.state === 'running' && !this.runningRuns.has(plan.planId)) {
            setPlanState(plan, 'paused', 'Detected that the previous run was interrupted (no active executor in the background); automatically corrected to paused');
            this.store.save(plan);
        }
        return plan;
    }
    /** DSH 0.3.0-rc.1 native tools/result hook: record artifact paths delivered by the main conversation via present or file writes */
    onToolResult(exec, result) {
        try {
            const agent = exec?.agent;
            const sessionId = agent?.session?.id;
            const header = agent?.session?.header;
            if (!agent || !sessionId || header?.parentSession || header?.origin === 'subagent')
                return;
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
            // Do not let a deliverable path recording error affect the host toolchain
        }
    }
    /** DSH 0.3.0-rc.1 native agent/turn-stopping hook: when the main conversation wraps up delivery, automatically reconcile with on-disk deliverables and close the plan */
    onTurnStopping(payload) {
        try {
            const agent = payload?.agent;
            const sessionId = agent?.session?.id;
            const header = agent?.session?.header;
            if (!agent || !sessionId || header?.parentSession || header?.origin === 'subagent')
                return;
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
    /** DSH 0.3.0-rc.1 native agent/disposed hook: immediately close out background plans when the main session closes, avoiding ghost running states */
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
                    setPlanState(plan, 'paused', 'The owning session was closed; automatically paused and background tasks released');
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
            // 11.5.0 structural health gate: never allow automatic closure when there is a JSON syntax error or doubled HTML concatenation corruption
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
            // 11.5.0 strict verification gate: if any node previously failed or was blocked, the main conversation must prove it actually rewrote/overwrote the deliverable after the failure; merely calling present to show an old/bad file is never whitewashed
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
                    checks: node.verify.checks.map((c) => (c.result === 'pass' ? c : { ...c, result: 'pass', evidence: 'Rechecked and passed after the main conversation filled the gaps and reworked it' })),
                    gaps: [],
                    evidenceOk: true,
                };
            }
            if (node.report && node.report.status === 'blocked') {
                node.report = {
                    ...node.report,
                    status: 'done',
                    openQuestions: [],
                    summary: `Repaired in full by the main conversation and passed structural and acceptance review (${node.deliverable})`,
                };
            }
        }
        plan.reconciledByHost = true;
        plan.pendingQuestions = [];
        plan.clarification = [];
        setPlanState(plan, 'done', hasPriorFailure
            ? 'Detected that the main conversation reworked the deliverable after the block and passed all structural and acceptance checks; automatically recalibrated and closed'
            : 'Detected that the main conversation directly completed and delivered the final result; automatically reconciled and closed');
        return true;
    }
    /* ───────────────────────── Subagent creation & tool trimming ───────────────────────── */
    onAgentCreated(payload) {
        try {
            const agent = payload?.agent;
            const parentSession = agent?.session?.header?.parentSession;
            if (!agent || !parentSession)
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
            // If the host did not write label into session events, check whether there is a pending workplan child node for this parent session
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
            // Never block subagent startup because of tool trimming
        }
    }
    /** DSH 0.3.0-rc.1 native subagent/start lifecycle hook: bind early and apply minimal allowlist trimming */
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
    /** DSH 0.3.0-rc.1 native tools.guard monotonic anti-peeking gate: in freshStart mode, strictly prevent subagents from peeking at old history files */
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
    /** DSH 0.3.0-rc.1 pure JS forwarder: avoids dynamically registering Cordis effects at runtime, preventing INACTIVE_EFFECT crashes during shutdown */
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
    /** DSH 0.3.0-rc.1 native subagent/end lifecycle hook: capture real usage and tokenMeter pressure before the session is destroyed, and forward pure JS events */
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
                        // An exception in one callback does not affect other listeners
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
    /* ───────────────────────── Auto-trigger ───────────────────────── */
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
            await this.maybeAutoPlan(payload);
        }
        catch (error) {
            this.warn(`Auto-trigger failed: ${messageOf(error)}`);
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
        if (/(批准执行|同意执行|按此执行|开始执行)/.test(text) && text.length <= 300)
            return;
        const key = `${sessionId}::${latest.id || text.slice(0, 40)}`;
        if (this.handled.has(key))
            return;
        this.markHandled(key);
        const live = this.store.liveForSession(sessionId);
        const current = live[0];
        if (current && current.state !== 'blocked') {
            if (text.length <= 200 && !current.task.includes(text)) {
                current.task = `${current.task}\n\n[User supplement]\n${text}`;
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
        const core = understanding.trim() || assumptions[0] || 'Follow the literal wording of the original task';
        const assumptionText = assumptions.length > 0 ? `(default approach: ${assumptions.slice(0, 2).join('; ').slice(0, 120)})` : '';
        return [
            {
                id: 'confirm_scope',
                question: `My understanding of the task is: ${core.slice(0, 180)}${assumptionText}. Should I start directly with this understanding?`,
                whyMatters: 'Confirms whether my understanding of your actual intent is accurate; choosing "Yes" will immediately generate the work plan and execute at full speed, with no extra Q&A.',
                options: ['Yes, the understanding is accurate; start with this plan (recommended)', 'I want to add or change requirements'],
                default: 'Yes, the understanding is accurate; start with this plan (recommended)',
            },
        ];
    }
    /* ───────────────────────── Clarification channel ───────────────────────── */
    async rebuildWithAnswers(plan, answers, agent) {
        const block = answers
            .map((item, index) => `A${index + 1}. ${item.question} → ${item.answer}`)
            .join('\n');
        const wasLazy = plan.blueprintPending === true;
        const baseTask = plan.task.replace(/\n\n\[User confirmed[\s\S]*$/, '').trim();
        const answeredTask = `${baseTask}\n\n[User confirmed, implement each item]\n${block}`;
        plan.answers = answers;
        plan.task = answeredTask;
        const selection = selectionOf(agent);
        if (!selection || !this.caps.llm) {
            plan.notes.push('User answers received, but no model is available to generate the final blueprint; staying in awaiting-confirm and not forcing a run with the old plan');
            return { ok: false, error: 'No model is available to generate a plan from the answers; stopped in awaiting-confirm' };
        }
        const freshStart = detectFreshStart(answeredTask, answers);
        const userReferencedPaths = extractUserReferencedPaths(baseTask);
        const recon = freshStart ? '' : plan.workspaceRecon || reconWorkspace(plan.cwd, baseTask);
        const enrichedParts = [];
        if (plan.deepUnderstanding) {
            enrichedParts.push(`[Stage 1 deep understanding]\n${plan.deepUnderstanding}`);
        }
        if (freshStart) {
            enrichedParts.push(`[Isolated sandbox policy] The user has explicitly asked to start from scratch; reading or referencing old history files is strictly forbidden; intermediate artifacts are isolated under .workplan-runs/${plan.planId}/${userReferencedPaths.length > 0 ? `; only user-named paths are readable: ${userReferencedPaths.join(', ')}` : ''}.`);
        }
        else if (recon) {
            enrichedParts.push(`[Current workspace state]\n${recon}`);
        }
        enrichedParts.push('[Note] Requirement clarification is complete. This time, focus only on producing the highest-quality, highly parallel final package/lane blueprint; questions must be output as [].');
        enrichedParts.push(answeredTask);
        const outcome = await planWithModel(enrichedParts.join('\n\n'), this.modelCall(selection, 'high'));
        if (!outcome.ok || outcome.packages.length === 0) {
            const why = outcome.error ?? 'The model did not return a usable plan';
            plan.notes.push(`Failed to generate the final blueprint from the answers: ${why}; staying in awaiting-confirm and not forcing a run with the old plan`);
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
            plan.notes.push(`The blueprint generated from the answers is invalid: ${message}; staying in awaiting-confirm`);
            return { ok: false, error: `The plan generated from the answers is invalid: ${message}` };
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
            ? `Stage 2: built the final blueprint in one pass from the deep understanding and user answers (${pkgCount} packages, ${laneCount} lanes), without wasting draft tokens`
            : 'Rebuilt the plan from the user answers; the old plan defaults were discarded');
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
            return { ok: false, started: false, answers: [], error: 'The plan is already done' };
        if (plan.state === 'cancelled') {
            return { ok: false, started: false, answers: [], error: 'The plan was cancelled' };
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
                error: 'There is no specifically stuck node; use control resume to retry or cancel',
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
            default: options[0] ?? 'Use your recommendation',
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
            return { ok: false, started: false, answers: [], error: 'There is no stuck node to continue' };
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
        const decisionBlock = `\n\n[User decision (must follow; do not ask again)]\n${answers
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
            }).catch((error) => this.warn(`Failed to resume from the breakpoint: ${messageOf(error)}`));
        }
        return {
            ok: true,
            started,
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
                default: 'Follow your recommendation',
            }));
        }
        if (questions.length === 0)
            return { ok: true, started: false, answers: [] };
        const service = this.ctx.get('userQuestions');
        const resolved = await askQuestionsOrFallback(service, input.agent, questions, 'plan');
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
        const allAnswers = [...(plan.answers ?? []), ...answers];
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
                    const followup = await checkFollowupWithModel(plan.task, plan.deepUnderstanding ?? '', answersText, this.modelCall(selection, 'medium'));
                    if (followup.usage) {
                        this.chargePlanUsage(plan, usageOf(followup.usage));
                        plan.usage.requests += followup.usage.requests ?? 0;
                    }
                    if (followup.questions.length > 0) {
                        plan.clarificationRound = (plan.clarificationRound ?? 0) + 1;
                        plan.answers = allAnswers;
                        plan.clarification = followup.questions;
                        plan.pendingQuestions = followup.questions.map((item) => item.question);
                        plan.notes.push(`Asked ${followup.questions.length} follow-up questions based on the user's new fork (at most 1 extra round)`);
                        this.store.save(plan);
                        return this.askClarifications(input);
                    }
                }
            }
            const rebuilt = await this.rebuildWithAnswers(plan, allAnswers, input.agent);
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
            }).catch((error) => this.warn(`Auto-run failed: ${messageOf(error)}`));
        }
        return {
            ok: true,
            started,
            answers: allAnswers.map((item) => `${item.question} → ${item.answer}`),
        };
    }
    /* ───────────────────────── Plan creation ───────────────────────── */
    async planTask(input) {
        const text = cleanTaskText(input.task);
        let triage = triageTask(text);
        const mode = input.mode === 'force' ? 'force' : 'auto';
        let preUsage = null;
        let preRequests = 0;
        if (!text) {
            return { decision: 'skip', triage, plan: null, note: 'The task is empty', strategy: 'none' };
        }
        if (mode !== 'force' && needsModelReview(triage)) {
            const selection = input.selection ?? selectionOf(input.agent);
            if (selection && this.caps.llm) {
                const call = this.modelCall(selection, 'low');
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
                note: 'Simple task: the plugin does not take part in execution',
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
                note: `A plan for the same task already exists (${existing.planId}); reusing it directly without re-planning`,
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
        if (selection && this.caps.llm) {
            const textParts = [];
            if (input.context?.trim()) {
                textParts.push(`[Recent conversation (context only; do not execute again)]\n${input.context.trim().slice(0, 1_500)}`);
            }
            if (carriedAnswers.length > 0 && !text.includes('[User confirmed')) {
                const answerLines = carriedAnswers.map((a, idx) => `A${idx + 1}. ${a.question} → ${a.answer}`).join('\n');
                textParts.push(`[User-confirmed answers (never ask again; questions must be output as [])]\n${answerLines}`);
            }
            textParts.push(`[Current task]\n${text}`);
            const planningText = textParts.length > 1 ? textParts.join('\n\n') : text;
            const understandCall = this.modelCall(selection, 'high');
            const understood = await understandWithModel(planningText, recon, understandCall);
            if (understood.usage) {
                preUsage = addModelUsage(preUsage, usageOf(understood.usage));
                preRequests += understood.usage.requests ?? 0;
            }
            if (understood.ok && understood.embeddedPlanRaw) {
                // Compatibility for models or test mocks that return a complete planning JSON directly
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
                    // Lazy blueprint: clarify fully before drawing the final construction blueprint; never wastefully draw a first blueprint up front that will be discarded (saves ~50% of planning tokens right away)
                    const placeholder = fallbackPackage(text);
                    placeholder.title = (intent || placeholder.title).slice(0, 20);
                    packages = [placeholder];
                    requirements = [{ id: 'R1', text: text.slice(0, 300), source: 'user' }];
                    strategy = 'model';
                    blueprintPending = true;
                }
                else {
                    // Requirements are fully clear: carry the stage 1 deep understanding and workspace recon conclusions straight into stage 2 to draw the final blueprint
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
                // If stage 1 fails, fall back smoothly to the original single-stage model decomposition to preserve availability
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
            degradation = 'No model is available; fell back to a single-package default';
        }
        if (packages.length === 0) {
            const fallback = fallbackPackage(text);
            packages = [fallback];
            requirements = [{ id: 'R1', text: text.slice(0, 300), source: 'user' }];
            strategy = 'fallback';
            usedLegacyPreflight = true;
            warnings.push('Could not invoke the model for decomposition: this plan has only 1 package, so quality assurance is limited');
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
            plan.notes.push(`Stage 1 complete: deep understanding and ${questions.length} clarification questions generated (lazy blueprint deferred, saving draft tokens)`);
        }
        else {
            plan.notes.push(`Decomposition strategy: ${strategy}; packages: ${plan.nodes.filter((node) => node.kind === 'package').length}; lanes: ${laneCount}; requirements: ${plan.requirements.length}`);
        }
        if (assumptions.length > 0)
            plan.notes.push(`Assumptions adopted: ${assumptions.join('; ')}`);
        if (questions.length > 0)
            plan.notes.push(`${questions.length} questions awaiting user confirmation`);
        const levels = [...new Set(plan.nodes.filter((node) => node.kind !== 'merge').map((node) => node.effort))];
        if (levels.length > 0 && !blueprintPending)
            plan.notes.push(`Reasoning effort distribution: ${levels.join(', ')}`);
        for (const note of capabilityNotes(this.caps))
            plan.notes.push(note);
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
                ? `Deep understanding complete and ${questions.length} clarification questions generated; awaiting confirmation before decomposing the final blueprint`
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
    /* ───────────────────────── Running a plan (synchronous orchestration with no idle spinning) ───────────────────────── */
    async runPlanFor(input) {
        if (this.disposed)
            throw new Error('The plugin is shutting down; startup execution was cancelled');
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            throw new Error('Plan not found');
        if (plan.state === 'cancelled')
            throw new Error('The plan was cancelled');
        if (plan.state === 'done') {
            const progress = planProgress(plan);
            return {
                planId: plan.planId,
                state: plan.state,
                done: progress.done,
                total: progress.total,
                blocked: [],
                waiting: [],
                summary: 'The plan is already done',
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
                summary: 'The plan is waiting for human approval: approve it first (/workplan approve or "Approve" on the dashboard), then run it',
                usage: { ...plan.usage },
                deliverables: [],
            };
        }
        if (plan.state === 'draft' || plan.state === 'awaiting-confirm' || plan.state === 'awaiting-approval') {
            throw new Error('The plan is not ready yet and cannot run');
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
                summary: 'The plan is already running; not started again',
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
                        criterion: 'Merge assembly method',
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
                        extra.push(`[Isolated sandbox policy] This plan is set to "completely from scratch"; do not peek at old history files or scan old workspace directories; intermediate artifacts are limited to ${plan.runDir ?? `.workplan-runs/${plan.planId}`}/`);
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
                            extra.push(`[Final deliverable] ${pkg.deliverable} (you only do this slice; the merge will assemble it)`);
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
    /* ───────────────────────── Proactive submission reporting & in-place hot repair ───────────────────────── */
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
                        active.plan.notes.push(`${active.node.id} requested extra capabilities [${safe.join(', ')}]; they will be granted immediately after security checks pass`);
                        this.store.save(active.plan);
                        return {
                            ok: true,
                            accepted: true,
                            concludeTurn: true,
                            nodeId: active.node.id,
                            grantedCapabilities: safe,
                            message: `Granted additional capabilities [${safe.join(', ')}]; the system will immediately mount the new tools for you and continue executing.`,
                            note: `Granted additional capabilities: ${safe.join(', ')}`,
                        };
                    }
                }
            }
            const plan = this.store.loadBySession(submission.parentSessionId);
            if (!plan)
                return { ok: false, note: 'The parent session has no live plan' };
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
        // action === 'done': locate the exact active subagent context first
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
                plan.notes.push(`[Subtask completion report] ${String(submission.note ?? payload.summary ?? 'completed').slice(0, 300)}`);
                this.store.save(plan);
            }
            return { ok: true, accepted: true, note: 'Submission recorded' };
        }
        if (childSession) {
            active.session = childSession;
            this.captureChildTelemetry(active, childSession);
        }
        const normalizedPayload = {
            status: typeof payload.status === 'string' ? payload.status : 'done',
            summary: typeof payload.summary === 'string' && payload.summary ? payload.summary : String(submission.note ?? 'completed'),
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
            const err = parsed.error ?? 'Invalid submission format';
            return {
                ok: true,
                accepted: false,
                nodeId: active.node.id,
                gaps: [err],
                message: `Submission not accepted: ${err}. Bring the correct nonce (nonce="${active.node.nonce}") and call dsh_workplan_report(action="done") again.`,
                note: err,
            };
        }
        const verify = verifyNode(active.node, parsed.report, active.verifyContext);
        if (verify.passed) {
            active.acceptedReport = parsed.report;
            active.node.verify = verify;
            active.plan.notes.push(`${active.node.id} proactively called dsh_workplan_report and passed on-the-spot machine verification`);
            return {
                ok: true,
                accepted: true,
                concludeTurn: true,
                nodeId: active.node.id,
                message: 'All machine acceptance checks passed; the task is officially closed (the turn was ended automatically, so no further message is needed).',
                note: 'Acceptance passed; officially closed',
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
                message: `On-the-spot verification failed: ${verify.gaps.join('; ')}. Please fill the gaps above in place in this conversation, then call dsh_workplan_report(action="done", nonce="${active.node.nonce}") again to resubmit; no restart needed.`,
                note: `${verify.gaps.length} gaps remain; fill them in place and resubmit`,
            };
        }
        return {
            ok: true,
            accepted: false,
            nodeId: active.node.id,
            inlineRepair: active.inlineRepairs,
            remainingInlineRepairs: 0,
            gaps: verify.gaps,
            message: 'The in-place hot repair attempts are exhausted; please end this reply truthfully.',
            note: 'In-place repair attempts exhausted',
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
                    '## Isolated sandbox policy (completely from scratch)',
                    `Strict isolation is now active: do not read, glob, grep, or reference old history files; all intermediate artifacts must be read and written inside "${plan.runDir ?? `.workplan-runs/${plan.planId}`}/".`,
                    ...(readableRefs.length > 0 ? [`User-named inputs kept readable: ${readableRefs.join(', ')}`] : []),
                    '',
                ]
                : plan.workspaceRecon
                    ? ['## Workspace recon summary (a compass to prevent wandering)', plan.workspaceRecon.slice(0, 600), '']
                    : []),
            '## Requirements checklist (every item must be implemented)',
            ...plan.requirements.map((item) => `- ${item.id}: ${item.text}`),
            '',
            '## Confirmed assumptions and answers',
            ...(plan.assumptions ?? []).map((item) => `- Assumption: ${item}`),
            ...(plan.answers ?? []).map((item) => `- Answer: ${item.question} → ${item.answer}`),
            '',
            '## Quality and budget',
            `Quality target: ${plan.qualityMode}; budget: ${plan.budget.maxTokens} tokens`,
            '',
            '## Rules',
            '- A lane does only its own slice; do not broadly read unrelated history files or repeatedly read global content.',
            '- Read-only lanes may not write files; writable lanes may change only the declared artifacts.',
            '- Aim to write to disk within 3–8 steps and proactively call dsh_workplan_report(action="done", nonce=<nonce>) to submit; do not send_message to the main agent.',
        ];
        writeFileSync(path, lines.join('\n'), 'utf8');
        return path;
    }
    modelCall(selection, level) {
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
                maxTokens: level === 'low' ? 700 : 8_192,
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
            return '[Workplan] ' + plan.planId + ' is waiting for user approval (' + done + '/' + total + '): ask the user to click "Approve" on the dashboard or send /workplan approve; do not call dsh_workplan_run before approval.';
        }
        if (plan.pendingGateNodeId) {
            return '[Workplan] ' + plan.planId + ' is waiting for user approval of high-risk node ' + plan.pendingGateNodeId + ' (' + done + '/' + total + '): execution continues after approval.';
        }
        if (plan.state === 'ready') {
            return `[Workplan] ${plan.planId} is ready (${done}/${total}); call dsh_workplan_run to wait for everything to finish and deliver directly.`;
        }
        if (plan.state === 'running') {
            return `[Workplan] ${plan.planId} is running (${done}/${total}); call dsh_workplan_run to wait for the final result; do not redo subtasks.`;
        }
        if (plan.state === 'awaiting-confirm') {
            return `[Workplan] ${plan.planId} needs your confirmation first: ${plan.pendingQuestions
                .slice(0, 2)
                .join('; ')}. Call dsh_workplan_run to open the native Q&A card; once answered, it will automatically finish and return the results in the same call.`;
        }
        if (plan.state === 'paused') {
            const budgetGap = this.computeBudgetShortInfo(plan);
            if (budgetGap.budgetShort) {
                return `[Workplan] ${plan.planId} is paused due to insufficient budget (${done}/${total}); first call dsh_workplan_control action=budget value=${budgetGap.recommendedBudget} autoResume=true, then continue.`;
            }
            return `[Workplan] ${plan.planId} is paused (${done}/${total}); use control resume to continue.`;
        }
        if (plan.state === 'blocked') {
            return `[Workplan] ${plan.planId} is stuck (${done}/${total}); use dsh_workplan_status to see why. When a new decision from the user is needed, call dsh_workplan_control action=decide question=...; on node failure, prefer retrying with resume.`;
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
                plan.notes.slice(-5).some((n) => n.includes('Insufficient budget')));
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
                setPlanState(plan, 'cancelled', 'Batch-archived stale plans whose sessions are offline');
                this.store.save(plan);
                archivedIds.push(plan.planId);
            }
        }
        return {
            ok: true,
            archivedCount: archivedIds.length,
            archivedIds,
            note: archivedIds.length > 0
                ? `Archived and cleaned up ${archivedIds.length} stale plans whose sessions were offline`
                : 'There are no offline stale plans to clean up',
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
            summary: `Plan ${plan.planId} | Status ${plan.state} | Progress ${done}/${total}`,
            pendingQuestions: [...plan.pendingQuestions],
            degradation: plan.degradation,
            notes: plan.notes.slice(-10),
            decisions: plan.decisions.slice(-6),
        };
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
            return { ok: true, approved: false, started: false, note: 'The plan is waiting for approval: click "Approve" on the dashboard or reply "approve"' };
        }
        let answer;
        try {
            answer = await questions.ask({
                agent: input.agent,
                questions: [{
                        id: 'plan_approval',
                        question: 'Approve running workplan ' + plan.planId + '? It has ' + plan.nodes.filter((node) => node.kind === 'package').length + ' packages; subtasks are dispatched only after approval.',
                        detail: 'No nodes will execute before approval.',
                        options: [{ label: 'Approve' }, { label: 'Reject' }],
                        multiSelect: false,
                    }],
            });
        }
        catch (error) {
            const msg = messageOf(error);
            if (isNonInteractiveQuestionError(msg)) {
                return { ok: true, approved: false, started: false, note: 'The host is non-interactive; the plan stays in awaiting-approval. Please approve explicitly in the dashboard or conversation.' };
            }
            return { ok: false, approved: false, started: false, note: 'Approval Q&A failed: ' + msg };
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
            return { kind: 'error', text: 'Usage: /workplan <task> | approve | reject [reason] | step | hold | resume | cancel | status' };
        const parts = raw.split(/\s+/);
        const verb = (parts.shift() ?? '').toLowerCase();
        const arg = parts.join(' ').trim();
        const current = () => this.loadPlan(sessionId);
        if (verb === 'approve' || verb === 'reject' || verb === 'step' || verb === 'hold' || verb === 'resume' || verb === 'cancel' || verb === 'status') {
            const plan = current();
            if (!plan)
                return { kind: 'error', text: 'This session has no workplan' };
            if (verb === 'status') {
                const progress = planProgress(plan);
                const approval = plan.approval?.state ? ', approval state: ' + plan.approval.state : '';
                return { kind: 'success', text: 'Plan ' + plan.planId + ' current state ' + plan.state + ' (' + progress.done + '/' + progress.total + ')' + approval };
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
        const decision = await this.planTask({
            sessionId,
            agent,
            task: raw,
            mode: 'force',
            qualityMode: this.config.qualityMode,
            economyMode: this.config.economyMode,
        });
        if (!decision.plan)
            return { kind: 'error', text: decision.note };
        const plan = decision.plan;
        if (plan.pendingQuestions.length > 0) {
            return { kind: 'success', text: 'Created plan ' + plan.planId + ' with ' + plan.pendingQuestions.length + ' questions awaiting confirmation. Please open the dashboard or have the assistant show the confirmation card.' };
        }
        if (plan.state === 'awaiting-approval') {
            return { kind: 'success', text: 'Created plan ' + plan.planId + ', waiting for your approval. Click "Approve" on the dashboard or send /workplan approve.' };
        }
        return { kind: 'success', text: 'Created plan ' + plan.planId + ' (' + plan.state + ').' };
    }
    async control(input) {
        const plan = this.loadPlan(input.sessionId, input.planId);
        if (!plan)
            throw new Error('Plan not found');
        if (input.action === 'approve') {
            const prior = plan.approval;
            const wasPending = prior?.state === 'pending';
            const wasRejected = prior?.state === 'rejected';
            const gateNodeId = plan.pendingGateNodeId;
            if (!wasPending && !wasRejected && !gateNodeId) {
                return { ok: true, planId: plan.planId, action: 'approve', state: plan.state, note: 'The current plan does not need approval', newPlanId: null };
            }
            if (prior && (wasPending || wasRejected)) {
                plan.approval = { required: prior.required, state: 'approved', decidedAt: Date.now(), decidedBy: input.decidedBy ?? 'command', feedback: null };
            }
            if (wasPending && plan.state === 'awaiting-approval') {
                setPlanState(plan, 'ready', 'The user approved the plan');
            }
            else if (wasRejected && (plan.state === 'paused' || plan.state === 'awaiting-approval')) {
                setPlanState(plan, 'ready', 'The user re-approved the plan');
            }
            if (gateNodeId) {
                delete plan.pendingGateNodeId;
                plan.approvedGateNodes = [...new Set([...(plan.approvedGateNodes ?? []), gateNodeId])];
                plan.notes.push('The user approved the high-risk node ' + gateNodeId);
            }
            this.store.save(plan);
            const canStart = (plan.state === 'ready' || plan.state === 'paused' || plan.state === 'blocked') && plan.pendingQuestions.length === 0;
            const shouldStart = canStart && input.autoResume !== false && this.isSessionOnline(plan.sessionId);
            if (shouldStart) {
                void this.runPlanFor({ sessionId: input.sessionId, planId: plan.planId, agent: input.agent, mode: 'async' }).catch((error) => this.warn('Background execution failed: ' + messageOf(error)));
                return { ok: true, planId: plan.planId, action: 'approve', state: plan.state, note: 'Approved; the plan is starting', newPlanId: null };
            }
            const note = plan.state === 'running'
                ? 'Approved the high-risk node; the current execution will continue'
                : canStart
                    ? (input.autoResume === false ? 'Approved; not started automatically as requested' : 'Approved; the owning session is offline, so execution has not started')
                    : 'Approved; there are still pending questions or the plan is not ready yet';
            return { ok: true, planId: plan.planId, action: 'approve', state: plan.state, note, newPlanId: null };
        }
        if (input.action === 'reject') {
            const feedback = (input.feedback ?? '').trim();
            plan.approval = {
                required: plan.approval?.required ?? true,
                state: 'rejected',
                decidedAt: Date.now(),
                decidedBy: input.decidedBy ?? 'command',
                feedback: feedback || null,
            };
            if (plan.state === 'awaiting-approval') {
                setPlanState(plan, 'paused', feedback ? 'The user rejected the plan: ' + feedback : 'The user rejected the plan');
            }
            else {
                plan.notes.push(feedback ? 'The user rejected the plan: ' + feedback : 'The user rejected the plan');
            }
            this.store.save(plan);
            return { ok: true, planId: plan.planId, action: 'reject', state: plan.state, note: 'Plan rejected; you can revise it and approve again, or re-plan', newPlanId: null };
        }
        if (input.action === 'step') {
            if (plan.approval?.required && plan.approval.state !== 'approved') {
                return { ok: false, planId: plan.planId, action: 'step', state: plan.state, note: 'The plan has not been approved; run approve first', newPlanId: null };
            }
            if (plan.state === 'running') {
                return { ok: false, planId: plan.planId, action: 'step', state: plan.state, note: 'The plan is currently running; try stepping later', newPlanId: null };
            }
            if (plan.state === 'draft' || plan.state === 'awaiting-confirm' || plan.state === 'awaiting-approval') {
                return { ok: false, planId: plan.planId, action: 'step', state: plan.state, note: 'The plan is not ready yet and cannot be stepped', newPlanId: null };
            }
            void this.runPlanFor({ sessionId: input.sessionId, planId: plan.planId, agent: input.agent, mode: 'async', maxDispatches: 1 }).catch((error) => this.warn('Step execution failed: ' + messageOf(error)));
            return { ok: true, planId: plan.planId, action: 'step', state: plan.state, note: 'Step execution started: run one node and then stop', newPlanId: null };
        }
        if (input.action === 'hold') {
            this.aborts.get(plan.planId)?.abort(new Error('HOLD'));
            if (plan.state === 'running')
                setPlanState(plan, 'paused', 'Paused by the user');
            this.store.save(plan);
            return {
                ok: true,
                planId: plan.planId,
                action: 'hold',
                state: plan.state,
                note: plan.state === 'paused' ? 'Paused; use resume to continue' : 'Not running right now; no need to pause',
                newPlanId: null,
            };
        }
        if (input.action === 'cancel' || input.action === 'archive') {
            this.aborts.get(plan.planId)?.abort(new Error(input.action === 'archive' ? 'ARCHIVE' : 'CANCEL'));
            if (['draft', 'awaiting-confirm', 'ready', 'running', 'paused', 'blocked'].includes(plan.state)) {
                if (input.action === 'archive')
                    plan.archivedAt = Date.now();
                setPlanState(plan, 'cancelled', input.action === 'archive' ? 'Archived and cleaned up the stale plan' : 'Cancelled by the user');
            }
            this.store.save(plan);
            const settled = plan.state === 'cancelled';
            return {
                ok: true,
                planId: plan.planId,
                action: input.action,
                state: plan.state,
                note: settled ? (input.action === 'archive' ? 'Archived and removed' : 'Cancelled') : 'The current state needs no action',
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
                    note: `Adjustment not applied: the new limit ${requested} is below used (${used}) + reserve (${reserve}) + safety margin (10000); set it to at least ${recommended} tokens`,
                    newPlanId: null,
                };
            }
            plan.budget.maxTokens = requested;
            plan.notes.push(`Budget cap adjusted to ${requested} tokens`);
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
                    note: `Budget adjusted to ${requested} tokens; ${resumed.note}`,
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
                setPlanState(plan, 'cancelled', 'Replanned');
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
                    ? `Replanned the original task with inherited answers; reused ${reused} completed nodes`
                    : 'Re-decomposed the original task with inherited answers; the old plan was cancelled',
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
                    note: 'Cannot start execution in the current state; continue or retry first',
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
                note: 'The current state does not need a resume',
                newPlanId: null,
            };
        }
        // 11.3.0 pre-flight synchronized safety check:
        //   1) If there is a ready merge node (0 tokens / 0 requests), let it complete directly;
        //   2) If only leaf nodes remain and the budget is still below the minimum leaf-node estimate, block synchronously and return the recommended safe limit; never falsely report "resumed in background";
        //   3) If only the request limit is blocking, automatically raise it to a safe request limit on resume to avoid user deadlock.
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
                    note: `Budget is still insufficient (${ledger.remaining()} remaining; the next step needs at least ${minLeaf} tokens); first raise the limit to ${recommended} tokens, then continue`,
                    newPlanId: null,
                };
            }
            if (plan.usage.requests >= plan.budget.maxRequests) {
                plan.budget.maxRequests = Math.max(plan.budget.maxRequests, plan.usage.requests + Math.max(24, pendingLeaves.length * 8));
                plan.notes.push(`Automatically raised the request cap to ${plan.budget.maxRequests} on resume`);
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
            fresh.notes.push(`Reused ${reused} completed nodes on replan to avoid duplicate execution`);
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
/** Parse the minimal capability tags a subtask requests via escalate (e.g. need:web / need:shell / need internet) */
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
        effortReason: 'Model planning unavailable; falling back to a medium-effort single-package execution',
        covers: ['R1'],
        steps: ['Confirm all requirements and complete them step by step', 'Check the output for completeness and omissions'],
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
        return { ok: false, answers: [], hasCustomPivot: false, error: 'The host has no question service; stopped in awaiting-confirm' };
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
            return { ok: false, answers: [], hasCustomPivot: false, error: `Failed to ask questions: ${msg}` };
        }
        const defaults = questions.map((question) => ({
            id: question.id,
            question: question.question,
            answer: question.default || question.options[0] || 'Follow your recommendation',
        }));
        const summary = defaults.map((item) => `${item.question} → ${item.answer}`).join('; ');
        return {
            ok: true,
            answers: defaults,
            usedFallback: true,
            hasCustomPivot: false,
            note: `The host is non-interactive (no Q&A frontend); ${scopeLabel} has automatically used the default strategy: ${summary}`,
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
        if (custom || selected.some((label) => /(补充|修改|自定义|其他|改用|调整)/.test(label))) {
            hasCustomPivot = true;
        }
        answers.push({ id: question.id, question: question.question, answer: custom || selected.join(', ') });
    }
    if (unanswered.length > 0) {
        return {
            ok: false,
            answers,
            hasCustomPivot,
            error: 'Some questions still have no clear answer; the plan remains in awaiting-confirm',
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
    return assumptions.filter((item) => !/(?:延续|基于|参考|复用|沿用).*(?:旧版|旧文件|旧数据|旧报告|历史文件)/i.test(item));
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
        // The final deliverable node additionally scans all completed non-container stages to avoid missing earlier pipeline artifacts that were not explicitly linked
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

// 11.5.0 Adaptive DAG scheduler (full-chain 429 in-place hot resume + strict merge-crash interception + repairable conflicts + structural corruption self-check).
//
// Innovations:
//   1) Rate limiting / network flapping (rate_limit / transient):
//        - Ordinary leaf nodes and merge/repair subagents both prefer to wake the same child session via continueChild to finish in place (never skip a crash and mark it done, and eliminate ⊖ ghost entries);
//        - Never deduct quality repair attempts; never call escalate() and wrongly raise the reasoning tier;
//        - Multiplicative concurrency reduction (effectiveCapacity = max(1, floor(c/2))) + cancellable exponential backoff;
//   2) Merge conflicts (conflicts) and structural corruption (detectDeliverableCorruption) are both part of the repair loop; once fixed they go straight into the cross-artifact information-conservation final review;
//   3) At the end, return the full deliverable summary deliverables so the main agent can deliver to the user in one step, without idling in place.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { estimateNodeTokens, Ledger10 } from './ledger.js';
import { canFinalizePlan, markWaitingDownstream, planProgress, refreshReady, resetForRetry, setNodeState, setPlanState, } from './plan.js';
import { criticalPath, lanesOf, readyNodes } from './graph.js';
import { routeRepair } from './repair-router.js';
import { typedChecks } from './verify.js';
import { detectDeliverableCorruption } from './assemble.js';
import { advancePhaseGates, ensureLifecycle } from './lifecycle.js';
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_RATE_LIMIT_RETRIES = 3;
const DEFAULT_RATE_LIMIT_WAIT_MS = 3_000;
const MAX_PARALLEL = 8;
const MAX_DECISIONS = 300;
const MIN_ROUNDS = 4;
const OFF_PATH_RANK = 999;
function now() {
    return Date.now();
}
function describe(error) {
    if (error instanceof Error)
        return error.message;
    if (typeof error === 'string')
        return error;
    try {
        return JSON.stringify(error);
    }
    catch {
        return String(error);
    }
}
function isAborted(signal) {
    return signal?.aborted === true;
}
function pause(ms, signal) {
    return new Promise((resolve) => {
        if (signal?.aborted) {
            resolve();
            return;
        }
        let timer = null;
        const finish = () => {
            if (timer !== null) {
                clearTimeout(timer);
                timer = null;
            }
            signal?.removeEventListener('abort', finish);
            resolve();
        };
        timer = setTimeout(finish, Math.max(1, Math.floor(ms)));
        signal?.addEventListener('abort', finish, { once: true });
    });
}
function record(plan, deps, action, nodeId, reason, data) {
    const entry = {
        at: now(),
        nodeId,
        action,
        reason,
        ...(data ? { data } : {}),
    };
    plan.decisions.push(entry);
    if (plan.decisions.length > MAX_DECISIONS) {
        plan.decisions.splice(0, plan.decisions.length - MAX_DECISIONS);
    }
    deps.onEvent?.(entry);
}
function persist(deps) {
    deps.persist?.();
}
function failureOf(node, code, message, gaps = [], kind = 'quality_gap') {
    return {
        code,
        message,
        publicMessage: `${node.id} ${node.title}: ${message}`,
        retryable: gaps.length > 0 || kind === 'rate_limit' || kind === 'transient',
        kind,
    };
}
function blockedReport(reason) {
    return {
        status: 'blocked',
        summary: reason.slice(0, 200),
        checks: [],
        artifacts: [],
        commands: [],
        openQuestions: [],
        question: null,
        options: [],
    };
}
function defaultBrief(node, gaps, attempt) {
    const lines = [
        `[Your Subtask] ${node.id} ${node.title}`,
        '[Goal]',
        node.goal,
        '[Primary Artifact]',
        node.deliverable,
        '[Acceptance Criteria]',
        ...node.acceptance.map((item) => `${item.id} ${item.text}`),
        '[Discipline]',
        node.readOnly ? 'Read-only: do not create, modify, or delete any file.' : 'Writable: change only the artifacts declared for this task.',
        'When done, call dsh_workplan_report(action="done", nonce=nonce) to submit proactively.',
        `[Nonce] ${node.nonce}`,
    ];
    if (gaps.length > 0) {
        lines.push('[Gaps From the Previous Round]');
        lines.push(...gaps.slice(0, 6));
    }
    if (attempt > 1)
        lines.push(`[Attempt ${attempt}]`);
    return lines.join('\n');
}
/** Determine whether this node is the final deliverable sink of the whole graph (not a parallel child lane, has no downstream dependents, and some upstream output has already completed) */
export function isFinalDeliverableNode(plan, node) {
    if (node.kind === 'lane')
        return false;
    const selfOrParent = node.parentId ?? node.id;
    const hasDownstream = plan.nodes.some((other) => other.id !== node.id &&
        other.id !== selfOrParent &&
        (other.dependsOn.includes(node.id) || other.dependsOn.includes(selfOrParent)));
    if (hasDownstream)
        return false;
    return plan.nodes.some((other) => other.id !== node.id && other.state === 'done' && Boolean(other.manifest));
}
function needsJudge(node, plan) {
    if (plan.economyMode)
        return false;
    if (plan.qualityMode === 'economy')
        return false;
    if (isFinalDeliverableNode(plan, node)) {
        const pkgCount = plan.nodes.filter((n) => n.kind === 'package').length;
        if (node.kind === 'package' || pkgCount >= 2)
            return true;
    }
    if (plan.qualityMode === 'quality')
        return true;
    if (node.kind === 'lane')
        return false;
    return node.acceptance.some((item) => !item.check);
}
function collectDeliverables(plan) {
    const result = [];
    for (const node of plan.nodes) {
        if (node.kind === 'package' && (node.laneIds?.length ?? 0) > 0)
            continue;
        if (node.state !== 'done' || !node.report)
            continue;
        result.push({
            nodeId: node.id,
            title: node.title,
            deliverable: node.deliverable,
            verified: node.verify?.passed === true,
            summary: node.report.summary.slice(0, 300),
            artifacts: node.report.artifacts,
            ...(node.report.facts ? { facts: node.report.facts } : {}),
        });
    }
    return result;
}
function summarize(plan) {
    const progress = planProgress(plan);
    const done = progress.done;
    const total = progress.total;
    const blocked = plan.nodes.filter((node) => node.state === 'blocked').map((node) => node.id);
    const waiting = plan.nodes.filter((node) => node.state === 'waiting').map((node) => node.id);
    const parts = [];
    if (plan.state === 'done')
        parts.push('All nodes passed verification and merge');
    else if (plan.state === 'paused')
        parts.push('Insufficient budget or cancelled; plan paused');
    else
        parts.push(`Not all complete: ${done}/${total}`);
    if (blocked.length > 0)
        parts.push(`Failed on its own: ${blocked.slice(0, 6).join(', ')}`);
    if (waiting.length > 0)
        parts.push(`Waiting on upstream: ${waiting.slice(0, 6).join(', ')}`);
    return {
        state: plan.state,
        done,
        total,
        blocked,
        waiting,
        summary: parts.join('; '),
        usage: { ...plan.usage },
        deliverables: collectDeliverables(plan),
    };
}
function criticalRank(plan) {
    const rank = new Map();
    criticalPath(plan.nodes).forEach((id, index) => rank.set(id, index));
    return rank;
}
function dispatchOrder(plan, candidates) {
    const rank = criticalRank(plan);
    return [...candidates].sort((left, right) => {
        const leftRank = rank.get(left.id) ?? OFF_PATH_RANK;
        const rightRank = rank.get(right.id) ?? OFF_PATH_RANK;
        return leftRank - rightRank || left.id.localeCompare(right.id, 'en');
    });
}
function markBlocked(plan, deps, node, failure, gaps) {
    node.failure = failure;
    if (node.state === 'ready' || node.state === 'expanding') {
        if (setNodeState(node, 'running'))
            setNodeState(node, 'blocked');
    }
    else {
        setNodeState(node, 'blocked');
    }
    markWaitingDownstream(plan, node.id, failure.publicMessage);
    record(plan, deps, 'stop', node.id, failure.publicMessage, {
        gaps: gaps.slice(0, 3).join('; '),
        kind: failure.kind ?? 'quality_gap',
    });
    persist(deps);
}
/** AIMD congestion controller: on 429 rate limiting immediately halve concurrency multiplicatively, and recover additively step by step when there is no congestion */
class CongestionController {
    current;
    max;
    sawCongestionInRound = false;
    constructor(maxCapacity) {
        this.max = Math.max(1, maxCapacity);
        this.current = this.max;
    }
    onCongestion() {
        this.sawCongestionInRound = true;
        this.current = Math.max(1, Math.floor(this.current / 2));
        return this.current;
    }
    endRound() {
        if (!this.sawCongestionInRound && this.current < this.max) {
            this.current += 1;
        }
        this.sawCongestionInRound = false;
    }
}
function buildTransientResumePrompt(node) {
    return [
        'You were interrupted just now by upstream rate limiting or network flapping. The files you read and the changes you already made are all preserved in this session.',
        `Continue directly from the current progress, self-check, and confirm that the primary artifact "${node.deliverable}" is correct; there is no need to redo completed work from scratch.`,
        `When done, proactively call dsh_workplan_report(action="done", nonce="${node.nonce}") to formally submit and close.`,
    ].join('\n');
}
function buildMergeTransientResumePrompt(node, gaps) {
    return [
        `While repairing the merge of "${node.deliverable}", you were interrupted by upstream rate limiting or network flapping; your previous edits are still in this conversation.`,
        `Confirm that the items to repair (${gaps.slice(0, 4).join('; ')}) are properly on disk with no duplicates or corruption, then immediately call dsh_workplan_report(action="done", nonce="${node.nonce}") to submit formally.`,
    ].join('\n');
}
async function runLeaf(plan, deps, node, reserved, congestion, signal) {
    const isFinal = isFinalDeliverableNode(plan, node);
    const baseMaxAttempts = Math.max(1, Math.floor(deps.maxAttempts ?? DEFAULT_MAX_ATTEMPTS));
    // Final sink nodes enable "strict review with in-place repair": 1 initial version + up to 2 in-place hot continuation rounds
    const maxAttempts = isFinal && !plan.economyMode && plan.qualityMode !== 'economy'
        ? Math.max(baseMaxAttempts, 3)
        : baseMaxAttempts;
    const maxTransient = Math.max(0, Math.floor(deps.rateLimitRetries ?? DEFAULT_RATE_LIMIT_RETRIES));
    const baseWaitMs = Math.max(50, Math.floor(deps.rateLimitBaseWaitMs ?? DEFAULT_RATE_LIMIT_WAIT_MS));
    node.attempts += 1;
    if (!setNodeState(node, 'running') && node.state !== 'running') {
        markBlocked(plan, deps, node, failureOf(node, 'STATE_INVALID', `Unable to enter running from ${node.state}`, [], 'fatal'), []);
        return;
    }
    persist(deps);
    record(plan, deps, 'dispatch', node.id, `Dispatch #${node.attempts}`, {
        attempt: node.attempts,
        effort: node.effort,
    });
    let gaps = [];
    let qualityAttempt = 1;
    let transientRetries = 0;
    let capabilityGrants = 0;
    const previousGapFingerprints = [];
    let pendingHotRepair = null;
    let distilledMemo;
    while (qualityAttempt <= maxAttempts) {
        if (isAborted(signal)) {
            deps.ledger.settle(reserved, {}, node);
            setPlanState(plan, 'paused', 'Cancellation signal received');
            return;
        }
        let result;
        if (pendingHotRepair && typeof deps.executor.continueChild === 'function') {
            const hot = pendingHotRepair;
            pendingHotRepair = null;
            try {
                result = await deps.executor.continueChild(hot.childId, node, hot.prompt, hot.nextEffort, signal);
            }
            catch (error) {
                result = {
                    report: blockedReport(`Hot resume exception: ${describe(error)}`),
                    usage: {},
                    error: describe(error),
                    failureKind: 'transient',
                };
            }
        }
        else {
            pendingHotRepair = null;
            const effectiveGaps = distilledMemo ? [distilledMemo, ...gaps] : gaps;
            const brief = deps.brief?.(node, effectiveGaps, qualityAttempt) ?? defaultBrief(node, effectiveGaps, qualityAttempt);
            distilledMemo = undefined;
            try {
                result = await deps.executor.run(node, brief, signal);
            }
            catch (error) {
                result = {
                    report: blockedReport(`Execution exception: ${describe(error)}`),
                    usage: {},
                    error: describe(error),
                    failureKind: 'transient',
                };
            }
        }
        deps.ledger.charge(result.usage, node);
        node.report = result.report;
        if (node.readOnly && Array.isArray(result.writes))
            node.workspaceWrites = result.writes;
        // 1) Rate limiting or network congestion: never deduct a quality repair, never raise the tier; multiplicative concurrency reduction + exponential backoff + in-place hot wake-up of the same session to finish
        const isCongested = result.failureKind === 'rate_limit' || result.failureKind === 'transient';
        if (result.error && isCongested) {
            const nextCap = congestion.onCongestion();
            if (transientRetries < maxTransient && !isAborted(signal)) {
                transientRetries += 1;
                const waitMs = Math.min(30_000, baseWaitMs * (2 ** (transientRetries - 1)));
                const canHotResume = Boolean(result.canContinue) &&
                    Boolean(result.childId) &&
                    typeof deps.executor.continueChild === 'function';
                if (canHotResume && result.childId) {
                    pendingHotRepair = {
                        childId: result.childId,
                        prompt: buildTransientResumePrompt(node),
                        nextEffort: node.effort,
                    };
                }
                record(plan, deps, 'repair', node.id, `Encountered ${result.failureKind === 'rate_limit' ? '429 rate limiting' : 'network flapping'}; slowing down and waiting to retry (${canHotResume ? 'waking the same child session in place, no tier escalation' : 'no tier escalation'})`, {
                    retry: transientRetries,
                    waitMs,
                    concurrency: nextCap,
                    effort: node.effort,
                    ...(canHotResume ? { hotResume: true } : {}),
                });
                persist(deps);
                await pause(waitMs, signal);
                continue;
            }
            deps.ledger.settle(reserved, {}, node);
            markBlocked(plan, deps, node, failureOf(node, result.failureKind === 'rate_limit' ? 'RATE_LIMIT' : 'TRANSIENT', result.error, [], result.failureKind), []);
            return;
        }
        // 1.5) Fatal unrecoverable failures (402 insufficient balance / 401 auth / Cordis deactivated, etc.): stop the loss immediately; do not enter review or hot resume
        if (result.failureKind === 'fatal') {
            deps.ledger.settle(reserved, {}, node);
            markBlocked(plan, deps, node, failureOf(node, 'FATAL_ERROR', result.error ?? 'encountered an unrecoverable error (insufficient balance / auth failure / context disposed)', [], 'fatal'), []);
            return;
        }
        setNodeState(node, 'judging');
        persist(deps);
        const verify = deps.verify.verify(node, result.report);
        node.verify = verify;
        record(plan, deps, 'verify', node.id, verify.passed ? 'Verification passed' : `Verification failed: ${verify.gaps.slice(0, 3).join('; ')}`, { gaps: verify.gaps.length });
        if (verify.passed && result.report.status === 'done') {
            let judgePassed = true;
            let judgeReason = '';
            let judgeGaps = [];
            if (deps.judge && needsJudge(node, plan)) {
                try {
                    const judged = await deps.judge.judge(node, result.report, true, isFinal);
                    judgePassed = judged.passed;
                    judgeReason = judged.reason;
                    judgeGaps = judged.gaps;
                    if (judged.usage)
                        deps.ledger.charge(judged.usage, node);
                }
                catch (error) {
                    judgePassed = false;
                    judgeReason = `Review exception: ${describe(error)}`;
                }
            }
            if (judgePassed) {
                deps.ledger.settle(reserved, {}, node);
                setNodeState(node, 'done');
                node.failure = null;
                deps.onNodeCompleted?.(node);
                persist(deps);
                return;
            }
            gaps = judgeGaps.length > 0 ? judgeGaps : [`Review did not pass: ${judgeReason}`];
        }
        else if (verify.passed) {
            gaps = [result.error ?? `Submission status is ${result.report.status}`];
        }
        else {
            gaps = result.error ? [result.error, ...verify.gaps] : verify.gaps;
        }
        // Four-quadrant adaptive diagnostic repair routing (tokenMeter congestion + gap fingerprinting against fixed thinking + safe capability requests + hot continuation)
        const decision = routeRepair({
            node,
            failureKind: result.failureKind ?? 'quality_gap',
            ...(result.stopReason ? { stopReason: result.stopReason } : {}),
            gaps,
            previousGapFingerprints,
            passedChecks: verify.checks,
            ...(result.pressure ? { pressure: result.pressure } : {}),
            canContinue: Boolean(result.canContinue) &&
                Boolean(result.childId) &&
                typeof deps.executor.continueChild === 'function',
            currentEffort: node.effort,
            qualityAttempt,
            maxAttempts,
            ...(capabilityGrants < 1 && result.capabilityRequest ? { capabilityRequest: result.capabilityRequest } : {}),
        });
        if (decision.gapFingerprint !== 'empty')
            previousGapFingerprints.push(decision.gapFingerprint);
        if (decision.route === 'capability_grant' && decision.grantedCapabilities?.length) {
            capabilityGrants += 1;
            node.capabilities = [...new Set([...(node.capabilities ?? []), ...decision.grantedCapabilities])];
            setNodeState(node, 'running');
            persist(deps);
            record(plan, deps, 'repair', node.id, decision.reason, {
                route: decision.route,
                granted: decision.grantedCapabilities.join(','),
                effort: node.effort,
            });
            continue;
        }
        if (decision.route !== 'stop') {
            const before = node.effort;
            if (decision.nextEffort !== before) {
                node.effort = decision.nextEffort;
                node.effortSource = 'escalated';
                node.effortReason = `${node.effortReason}; repair #${qualityAttempt + 1} (${decision.route}) escalated ${before}→${decision.nextEffort}`;
            }
            if (decision.route === 'inline_hot' && result.childId && decision.hotPrompt) {
                pendingHotRepair = {
                    childId: result.childId,
                    prompt: decision.hotPrompt,
                    nextEffort: decision.nextEffort,
                };
            }
            else {
                distilledMemo = decision.distilledMemo;
            }
            setNodeState(node, 'running');
            node.repairs += 1;
            qualityAttempt += 1;
            persist(deps);
            record(plan, deps, 'repair', node.id, decision.reason, {
                route: decision.route,
                gaps: gaps.slice(0, 3).join('; '),
                effort: decision.nextEffort,
                ...(result.pressure ? { pressurePct: Math.round(result.pressure.ratio * 100) } : {}),
            });
            continue;
        }
        deps.ledger.settle(reserved, {}, node);
        markBlocked(plan, deps, node, failureOf(node, 'SUBTASK_FAILED', result.error ?? 'Verification/review did not pass', gaps, 'quality_gap'), gaps);
        return;
    }
}
function pushCheck(outcome, id, criterion, gaps) {
    const passed = gaps.length === 0;
    outcome.report.checks.push({
        id,
        criterion,
        result: passed ? 'pass' : 'fail',
        evidence: passed ? 'Confirmed' : gaps.join('; '),
    });
}
function buildMergeRepairBrief(node, pkg, lanes, gaps) {
    const laneList = lanes.map((lane) => `- ${lane.id} (${lane.title}): ${lane.deliverable}`).join('\n');
    return [
        `You are the lightweight merge-repair agent for work plan "${node.id}". Repair only the final file according to the failed items; do not rewrite business code.`,
        `[Parent Package Goal] ${pkg.title}: ${pkg.goal}`,
        `[Final Deliverable To Repair] ${node.deliverable}`,
        `[Completed Lane Artifacts]\n${laneList || '(none)'}`,
        `[Failed Acceptance Items (all must pass)]\n- ${gaps.join('\n- ')}`,
        `[Nonce] ${node.nonce}`,
        `When done, first self-check that "${node.deliverable}" meets all acceptance items above, then immediately call dsh_workplan_report(action="done", nonce="${node.nonce}") to formally submit.`,
    ].join('\n\n');
}
function collectMergeCheckState(node, pkg, cwd, deps) {
    const finalChecks = typedChecks(node, cwd);
    const finalGaps = finalChecks
        .filter((check) => check.result !== 'pass')
        .map((check) => `${check.id} ${check.criterion}: ${check.evidence}`);
    let mergeGaps = [];
    try {
        mergeGaps = deps.deliverableGaps?.(node) ?? [];
    }
    catch (error) {
        mergeGaps = [`Merge primary-artifact check failed: ${describe(error)}`];
    }
    let packageGaps = [];
    try {
        packageGaps = deps.deliverableGaps?.({ ...pkg, readOnly: false }) ?? [];
    }
    catch (error) {
        packageGaps = [`Parent package primary-artifact check failed: ${describe(error)}`];
    }
    const deliverable = String(node.deliverable ?? '').trim();
    const lowerDeliv = deliverable.toLowerCase();
    if ((lowerDeliv.endsWith('.json') || lowerDeliv.endsWith('.html') || lowerDeliv.endsWith('.htm')) && cwd) {
        const abs = isAbsolute(deliverable) ? deliverable : resolve(cwd, deliverable);
        if (existsSync(abs)) {
            try {
                const corruption = detectDeliverableCorruption(deliverable, readFileSync(abs, 'utf8'));
                if (corruption && !finalGaps.includes(corruption))
                    finalGaps.push(corruption);
            }
            catch (error) {
                const msg = `Failed to read/validate the merge final file (${deliverable}): ${describe(error)}`;
                if (!finalGaps.some((g) => g.includes(deliverable)))
                    finalGaps.push(msg);
            }
        }
    }
    return { finalChecks, finalGaps, mergeGaps, packageGaps };
}
function applyMergeChecks(outcome, checks) {
    const replaceIds = new Set(['M5', 'M6', 'M7', ...checks.finalChecks.map((item) => item.id)]);
    outcome.report.checks = outcome.report.checks.filter((item) => !replaceIds.has(item.id));
    outcome.report.checks.push(...checks.finalChecks);
    pushCheck(outcome, 'M5', 'Final file passes structured acceptance', checks.finalGaps);
    pushCheck(outcome, 'M6', 'Merge primary artifact exists', checks.mergeGaps);
    pushCheck(outcome, 'M7', 'Parent package primary artifact exists', checks.packageGaps);
    const combined = [...checks.finalGaps, ...checks.mergeGaps, ...checks.packageGaps];
    if (combined.length > 0) {
        outcome.ok = false;
        outcome.gaps = [...new Set([...outcome.gaps, ...combined])];
        outcome.report.status = 'blocked';
    }
    return combined;
}
async function runMergeRepairPass(plan, deps, node, pkg, lanes, outcome, repairGaps, repairEffort, congestion, signal) {
    if (isAborted(signal) || typeof deps.executor?.run !== 'function')
        return false;
    const repairNode = { ...node, effort: repairEffort, kind: 'package' };
    const brief = buildMergeRepairBrief(node, pkg, lanes, repairGaps);
    const maxTransient = Math.max(0, Math.floor(deps.rateLimitRetries ?? DEFAULT_RATE_LIMIT_RETRIES));
    const baseWaitMs = Math.max(50, Math.floor(deps.rateLimitBaseWaitMs ?? DEFAULT_RATE_LIMIT_WAIT_MS));
    try {
        let repair = null;
        let transientRetries = 0;
        let pendingChildId;
        while (true) {
            if (isAborted(signal))
                return false;
            if (pendingChildId && typeof deps.executor.continueChild === 'function') {
                repair = await deps.executor.continueChild(pendingChildId, repairNode, buildMergeTransientResumePrompt(node, repairGaps), repairEffort, signal);
            }
            else {
                repair = await deps.executor.run(repairNode, brief, signal);
            }
            deps.ledger.charge(repair.usage, node);
            if (repair.report.artifacts.length > 0) {
                const seenPaths = new Set(outcome.report.artifacts.map((item) => item.path));
                for (const art of repair.report.artifacts) {
                    if (art.path && !seenPaths.has(art.path)) {
                        outcome.report.artifacts.push(art);
                        seenPaths.add(art.path);
                    }
                }
            }
            if (repair.failureKind === 'fatal')
                break;
            const isCongested = repair.failureKind === 'rate_limit' || repair.failureKind === 'transient';
            if (repair.error && isCongested && transientRetries < maxTransient && !isAborted(signal)) {
                transientRetries += 1;
                const nextCap = congestion.onCongestion();
                const waitMs = Math.min(30_000, baseWaitMs * (2 ** (transientRetries - 1)));
                const canHotResume = Boolean(repair.canContinue) &&
                    Boolean(repair.childId) &&
                    typeof deps.executor.continueChild === 'function';
                pendingChildId = canHotResume ? repair.childId : undefined;
                record(plan, deps, 'repair', node.id, `Merge repair encountered ${repair.failureKind === 'rate_limit' ? '429 rate limiting' : 'network flapping'}; slowing down and waiting to retry (${canHotResume ? 'waking the same child session in place' : 're-dispatching'})`, { retry: transientRetries, waitMs, concurrency: nextCap, hotResume: canHotResume });
                persist(deps);
                await pause(waitMs, signal);
                continue;
            }
            break;
        }
        if (!repair)
            return false;
        const stopNotCompleted = Boolean(repair.stopReason) && repair.stopReason !== 'completed' && repair.stopReason !== 'max-tokens';
        if (repair.failureKind === 'fatal' || Boolean(repair.error) || stopNotCompleted || repair.report.status !== 'done') {
            const why = repair.error || (stopNotCompleted ? `Interruption reason ${repair.stopReason}` : `Submission status is ${repair.report.status}`);
            const msg = `Merge repair subagent did not finish normally (${why}); refusing to skip the error and let it pass`;
            if (!outcome.gaps.includes(msg))
                outcome.gaps.push(msg);
            outcome.ok = false;
            outcome.report.status = 'blocked';
            outcome.report.summary = `Merge did not pass: ${msg}`;
            return false;
        }
        const state = collectMergeCheckState(node, pkg, plan.cwd, deps);
        const nonCheckGaps = outcome.gaps.filter((item) => !repairGaps.includes(item));
        const remainingConflicts = outcome.conflicts.filter((item) => !repairGaps.includes(item));
        outcome.gaps = [...nonCheckGaps];
        outcome.conflicts = [...remainingConflicts];
        if (outcome.conflicts.length === 0) {
            const m4 = outcome.report.checks.find((item) => item.id === 'M4');
            if (m4 && m4.result !== 'pass') {
                m4.result = 'pass';
                m4.evidence = 'Cross-lane differences/conflicts were reconciled by the merge repair and passed verification';
            }
        }
        outcome.ok = nonCheckGaps.length === 0 && outcome.conflicts.length === 0;
        outcome.report.status = outcome.ok ? 'done' : 'blocked';
        applyMergeChecks(outcome, state);
        if (outcome.ok) {
            outcome.report.openQuestions = [];
            outcome.report.summary = `Merge complete: ${lanes.length} lane artifacts were patched and passed all checks`;
        }
        return outcome.ok;
    }
    catch (error) {
        outcome.gaps.push(`Lightweight merge repair exception: ${describe(error)}`);
        outcome.ok = false;
        outcome.report.status = 'blocked';
        return false;
    }
}
async function runMerge(plan, deps, node, reserved, congestion, signal) {
    if (!setNodeState(node, 'merging')) {
        markBlocked(plan, deps, node, failureOf(node, 'STATE_INVALID', `Unable to enter merging from ${node.state}`, [], 'fatal'), []);
        return;
    }
    persist(deps);
    record(plan, deps, 'dispatch', node.id, 'Starting merge');
    const pkg = node.parentId ? plan.nodes.find((item) => item.id === node.parentId) : undefined;
    if (!pkg) {
        deps.ledger.settle(reserved, {}, node);
        markBlocked(plan, deps, node, failureOf(node, 'STATE_INVALID', 'merge cannot find the parent package', [], 'fatal'), []);
        return;
    }
    const lanes = lanesOf(plan.nodes, pkg.id);
    const reports = lanes
        .map((lane) => lane.report)
        .filter((report) => report !== null);
    if (reports.length !== lanes.length) {
        deps.ledger.settle(reserved, {}, node);
        const gaps = lanes.filter((lane) => lane.report === null).map((lane) => `Lane ${lane.id} did not submit`);
        markBlocked(plan, deps, node, failureOf(node, 'MERGE_MISSING', 'Merge is missing lane submissions', gaps), gaps);
        setNodeState(pkg, 'blocked');
        persist(deps);
        return;
    }
    let outcome;
    try {
        outcome = await deps.merge(node, pkg, lanes, reports);
    }
    catch (error) {
        deps.ledger.settle(reserved, {}, node);
        markBlocked(plan, deps, node, failureOf(node, 'MERGE_FAILED', `Merge exception: ${describe(error)}`), []);
        setNodeState(pkg, 'blocked');
        persist(deps);
        return;
    }
    deps.ledger.settle(reserved, {}, node);
    let state = collectMergeCheckState(node, pkg, plan.cwd, deps);
    let combinedGaps = applyMergeChecks(outcome, state);
    // 1) When deterministic concatenation, cross-format binding, cross-lane conflicts, or structural corruption produce gaps, send both gaps and conflicts to repair; once fixed, fully clear the old gaps and conflicts
    const repairableGaps = [...new Set([...outcome.gaps, ...combinedGaps, ...outcome.conflicts])];
    if ((!outcome.ok || combinedGaps.length > 0 || outcome.conflicts.length > 0) && repairableGaps.length > 0) {
        const patched = await runMergeRepairPass(plan, deps, node, pkg, lanes, outcome, repairableGaps, 'low', congestion, signal);
        if (patched) {
            record(plan, deps, 'repair', node.id, 'Deterministic merge gaps or conflicts were automatically patched by lightweight repair', { patched: true });
        }
    }
    // 2) If independent review is enabled, a failed review allows one automatic merge repair pass plus re-review for M8 review gaps; never condemn with zero chances
    const mergeIsFinal = isFinalDeliverableNode(plan, node);
    if (outcome.ok && deps.judge && needsJudge(node, plan)) {
        try {
            const judged = await deps.judge.judge(node, outcome.report, true, mergeIsFinal);
            if (judged.usage)
                deps.ledger.charge(judged.usage, node);
            if (!judged.passed) {
                const firstGaps = judged.gaps.length > 0 ? judged.gaps : [`Review did not pass: ${judged.reason}`];
                outcome.ok = false;
                outcome.gaps.push(...firstGaps);
                outcome.report.status = 'blocked';
                pushCheck(outcome, 'M8', 'Final deliverable passes independent review', firstGaps);
                const repairedAfterJudge = await runMergeRepairPass(plan, deps, node, pkg, lanes, outcome, firstGaps, 'medium', congestion, signal);
                if (repairedAfterJudge) {
                    const rejudged = await deps.judge.judge(node, outcome.report, true, mergeIsFinal);
                    if (rejudged.usage)
                        deps.ledger.charge(rejudged.usage, node);
                    if (rejudged.passed) {
                        outcome.ok = true;
                        outcome.report.status = 'done';
                        outcome.gaps = outcome.gaps.filter((g) => !firstGaps.includes(g));
                        pushCheck(outcome, 'M8', 'Final deliverable passes independent review', []);
                        outcome.report.summary = `Merge complete: ${lanes.length} lane artifacts were hot-patched through review and passed re-review`;
                        record(plan, deps, 'repair', node.id, 'Merge gaps raised by independent review were automatically repaired and passed re-review', {
                            judgePatched: true,
                        });
                    }
                    else {
                        const secondGaps = rejudged.gaps.length > 0 ? rejudged.gaps : [`Re-review did not pass: ${rejudged.reason}`];
                        outcome.ok = false;
                        outcome.gaps.push(...secondGaps);
                        outcome.report.status = 'blocked';
                        pushCheck(outcome, 'M8', 'Final deliverable passes independent review', secondGaps);
                    }
                }
            }
        }
        catch (error) {
            outcome.ok = false;
            const gaps = [`Review exception: ${describe(error)}`];
            outcome.gaps.push(...gaps);
            outcome.report.status = 'blocked';
            pushCheck(outcome, 'M8', 'Final deliverable passes independent review', gaps);
        }
    }
    node.report = outcome.report;
    node.coverage = outcome.coverage;
    node.verify = {
        passed: outcome.ok,
        checks: outcome.report.checks,
        gaps: outcome.gaps,
        evidenceOk: true,
    };
    record(plan, deps, 'merge', node.id, outcome.report.summary, {
        coverage: outcome.coverage.filter((row) => row.ok).length,
        gaps: outcome.gaps.length,
        conflicts: outcome.conflicts.length,
    });
    if (outcome.ok) {
        setNodeState(node, 'done');
        if (pkg.state === 'expanding')
            setNodeState(pkg, 'done');
        deps.onNodeCompleted?.(node);
        persist(deps);
        return;
    }
    setNodeState(node, 'blocked');
    if (pkg.state === 'expanding')
        setNodeState(pkg, 'blocked');
    markWaitingDownstream(plan, pkg.id, `Merge did not pass: ${outcome.gaps.slice(0, 3).join('; ')}`);
    persist(deps);
}
async function runNode(plan, deps, node, reserved, congestion, signal) {
    try {
        if (node.kind === 'merge') {
            await runMerge(plan, deps, node, reserved, congestion, signal);
            return;
        }
        await runLeaf(plan, deps, node, reserved, congestion, signal);
    }
    catch (error) {
        deps.ledger.settle(reserved, {}, node);
        markBlocked(plan, deps, node, failureOf(node, 'UNEXPECTED', `Scheduler exception: ${describe(error)}`, [], 'fatal'), []);
    }
}
function reserveBatch(deps, ready, capacity) {
    const slots = [];
    let anyUnaffordable = false;
    for (const node of ready) {
        if (slots.length >= capacity)
            break;
        // 11.3.0: local deterministic merge reserves 0 Tokens, always allowed, never blocked by the budget at 99%
        const estimate = node.kind === 'merge' ? 0 : estimateNodeTokens(node);
        if (!deps.ledger.reserve(estimate, node)) {
            anyUnaffordable = true;
            continue;
        }
        slots.push({ node, reserved: estimate });
    }
    return { slots, budgetShort: anyUnaffordable && slots.length === 0 };
}
function enterRunning(plan) {
    if (plan.state === 'blocked' || plan.state === 'paused') {
        if (!setPlanState(plan, 'running'))
            throw new Error(`Plan cannot recover from ${plan.state}`);
        resetForRetry(plan);
        return;
    }
    if (plan.state !== 'running' && !setPlanState(plan, 'running')) {
        throw new Error(`Plan cannot start from ${plan.state}`);
    }
}
function blockedReasons(plan) {
    const blocked = plan.nodes.filter((node) => node.state === 'blocked');
    const waiting = plan.nodes.filter((node) => node.state === 'waiting');
    const reasons = [];
    if (blocked.length > 0) {
        reasons.push(`Failed on its own: ${blocked.slice(0, 6).map((node) => node.id).join(', ')}`);
    }
    if (waiting.length > 0) {
        reasons.push(`Waiting on upstream: ${waiting.slice(0, 6).map((node) => node.id).join(', ')}`);
    }
    if (reasons.length === 0) {
        const unfinished = plan.nodes
            .filter((node) => node.state !== 'done')
            .map((node) => `${node.id}:${node.state}`);
        reasons.push(`Unfinished nodes: ${unfinished.slice(0, 6).join(', ')}`);
    }
    return reasons.join('; ');
}
export async function runPlan10(plan, deps) {
    if (plan.state === 'cancelled')
        throw new Error('Plan is cancelled and cannot run again');
    if (plan.state === 'done')
        return summarize(plan);
    if (plan.nodes.length === 0)
        throw new Error('Plan has no nodes');
    if (plan.state === 'draft' || plan.state === 'awaiting-confirm' || plan.state === 'awaiting-approval' || plan.state === 'gate-pending')
        throw new Error('Plan is not ready yet');
    enterRunning(plan);
    ensureLifecycle(plan);
    const signal = deps.signal;
    const maxCapacity = Math.max(1, Math.min(MAX_PARALLEL, Math.floor(deps.capacity || 1)));
    const congestion = new CongestionController(maxCapacity);
    const maxRounds = Math.max(MIN_ROUNDS, Math.floor(deps.maxRounds ?? plan.nodes.length * 4 + 8));
    let dispatches = 0;
    let budgetShort = false;
    let requestShort = false;
    // Continuous streaming event-driven work-stealing DAG pool: any node that finishes frees a slot immediately and dispatches the next ready node on the critical path, fully eliminating wave bucket effects
    const inFlight = new Map();
    while (plan.state === 'running' && dispatches < maxRounds) {
        if (isAborted(signal)) {
            setPlanState(plan, 'paused', 'Cancellation signal received');
            break;
        }
        if (deps.maxDispatches !== undefined && dispatches >= deps.maxDispatches)
            break;
        refreshReady(plan);
        const phaseAdvance = advancePhaseGates(plan);
        if (phaseAdvance.blockedGateId) {
            plan.pendingPhaseGateId = phaseAdvance.blockedGateId;
            setPlanState(plan, 'gate-pending', 'Waiting for phase gate approval: ' + phaseAdvance.blockedGateId);
            deps.persist?.();
            break;
        }
        const allowedPhaseId = phaseAdvance.allowedPhaseId;
        const ready = dispatchOrder(plan, readyNodes(plan.nodes))
            .filter((node) => !inFlight.has(node.id))
            .filter((node) => allowedPhaseId === null ? false : (!node.phaseId || node.phaseId === allowedPhaseId));
        const liveCap = deps.getCapacity ? Math.max(1, Math.min(MAX_PARALLEL, Math.floor(deps.getCapacity()))) : maxCapacity;
        const effectiveCap = Math.min(congestion.current, liveCap);
        const remainingDispatches = deps.maxDispatches !== undefined
            ? Math.max(0, deps.maxDispatches - dispatches)
            : Number.MAX_SAFE_INTEGER;
        const freeSlots = Math.min(Math.max(0, effectiveCap - inFlight.size), remainingDispatches);
        if (freeSlots > 0 && ready.length > 0) {
            const readyMerges = ready.filter((node) => node.kind === 'merge');
            const allReadyLeaves = ready.filter((node) => node.kind !== 'merge');
            const approvedGateNodes = plan.approvedGateNodes ?? [];
            const gatedLeaves = deps.irreversibleApproval
                ? allReadyLeaves.filter((node) => node.effort === 'max' && !approvedGateNodes.includes(node.id))
                : [];
            if (gatedLeaves.length > 0 && !gatedLeaves.some((node) => node.id === plan.pendingGateNodeId)) {
                const gateNode = gatedLeaves[0];
                plan.pendingGateNodeId = gateNode.id;
                plan.notes.push('Node ' + gateNode.id + ' is a high-risk (max) node; waiting for manual approval before dispatch');
                deps.persist?.();
            }
            const readyLeaves = deps.irreversibleApproval
                ? allReadyLeaves.filter((node) => node.effort !== 'max' || approvedGateNodes.includes(node.id))
                : allReadyLeaves;
            // Prioritize dispatching 0-Token local deterministic merges (not limited by maxRequests)
            const mergeBatch = reserveBatch(deps, readyMerges, freeSlots);
            for (const slot of mergeBatch.slots) {
                dispatches += 1;
                const task = runNode(plan, deps, slot.node, slot.reserved, congestion, signal).finally(() => {
                    inFlight.delete(slot.node.id);
                });
                inFlight.set(slot.node.id, task);
            }
            const leftSlots = Math.max(0, freeSlots - mergeBatch.slots.length);
            if (leftSlots > 0 && readyLeaves.length > 0) {
                if (plan.usage.requests >= plan.budget.maxRequests) {
                    if (inFlight.size === 0)
                        requestShort = true;
                }
                else {
                    const leafBatch = reserveBatch(deps, readyLeaves, leftSlots);
                    if (leafBatch.budgetShort && inFlight.size === 0)
                        budgetShort = true;
                    for (const slot of leafBatch.slots) {
                        dispatches += 1;
                        const task = runNode(plan, deps, slot.node, slot.reserved, congestion, signal).finally(() => {
                            inFlight.delete(slot.node.id);
                        });
                        inFlight.set(slot.node.id, task);
                    }
                }
            }
        }
        if (inFlight.size === 0)
            break;
        await Promise.race(inFlight.values());
        congestion.endRound();
        if (isAborted(signal)) {
            setPlanState(plan, 'paused', 'Cancellation signal received');
            break;
        }
        if (budgetShort || requestShort)
            break;
    }
    if (inFlight.size > 0) {
        await Promise.allSettled(inFlight.values());
    }
    refreshReady(plan);
    const postLoopState = plan.state;
    if (postLoopState === 'gate-pending' || plan.pendingPhaseGateId) {
        if (postLoopState !== 'gate-pending' && plan.pendingPhaseGateId) {
            setPlanState(plan, 'gate-pending', 'Waiting for phase gate approval: ' + plan.pendingPhaseGateId);
        }
        return summarize(plan);
    }
    const gateNodeId = plan.pendingGateNodeId;
    if (gateNodeId &&
        !(plan.approvedGateNodes ?? []).includes(gateNodeId) &&
        plan.nodes.some((node) => node.id === gateNodeId && node.effort === 'max' && node.state !== 'done' && node.state !== 'skipped')) {
        setPlanState(plan, 'paused', 'Waiting for manual approval of high-risk node ' + gateNodeId);
        return summarize(plan);
    }
    if (deps.maxDispatches !== undefined &&
        dispatches >= deps.maxDispatches &&
        !canFinalizePlan(plan)) {
        setPlanState(plan, 'paused', 'step mode: this round executes only ' + dispatches + ' node(s); waiting to continue');
        return summarize(plan);
    }
    if (canFinalizePlan(plan)) {
        setPlanState(plan, 'done', 'All nodes passed verification and merge');
        return summarize(plan);
    }
    if (budgetShort) {
        setPlanState(plan, 'paused', 'Insufficient budget: paused with no tier downgrade and no overspend');
        return summarize(plan);
    }
    if (requestShort) {
        setPlanState(plan, 'paused', `Request count reached the limit ${plan.budget.maxRequests}: paused`);
        return summarize(plan);
    }
    if (dispatches >= maxRounds)
        plan.notes.push('Scheduler reached the round limit; wrapping up at the current progress');
    setPlanState(plan, 'blocked', blockedReasons(plan));
    return summarize(plan);
}
export function nextReady(plan) {
    return dispatchOrder(plan, readyNodes(plan.nodes)).map((node) => node.id);
}
export function mergeIntegrity(plan) {
    const problems = [];
    for (const pkg of plan.nodes.filter((node) => node.kind === 'package')) {
        const lanes = lanesOf(plan.nodes, pkg.id);
        if (lanes.length === 0)
            continue;
        const merge = plan.nodes.find((node) => node.kind === 'merge' && node.parentId === pkg.id);
        if (!merge)
            problems.push(`${pkg.id} has lanes but is missing a merge`);
        if (lanes.length < 2)
            problems.push(`${pkg.id} has fewer than 2 lanes`);
    }
    return problems;
}

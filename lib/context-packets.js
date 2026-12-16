/**
 * [3.2.9] role context package: assembly layer of RCR + Latent Briefing + ASTC.
 *
 * Only serves the third layer expert (department lead → the world's top expert). This was real before 3.2.8
 * Information gap: experttask brief only has "your task / quality requirements / rule summary" and no original user requirements
 * Anchors, subtaskacceptance criteria, dependency product quotes, historical lessons and cross-department replies; expert can only rely on one sentence
 * task description guess acceptance caliber. This module is most relevant according to expert/planning or expert/execution routing
 * For entries, hard facts are retained verbatim, soft content is compressed into a briefing, and omitted items are retained as refs.
 *
 * This module does not write status or read session; it only receives pure data such as plan/statuses/lessonsBrief.
 */
import { causalMacotEnabled, resolveCostProfile } from './caps.js';
import { compileBrief, renderBrief } from './context-brief.js';
import { renderContextOmissions, routeContext } from './context-router.js';
import { analyzeCausalOrderTriplets, extractMacotCapsule, renderMacotExecutionGuidance } from './causal-order-macot.js';
import { dependencyResultBrief, findSubtask, flattenSubtasks } from './plan.js';
function clip(value, max) {
    const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
function statusOf(statuses, id) {
    if (!Array.isArray(statuses))
        return null;
    return statuses.find((item) => item && String(item.subtaskId) === String(id)) ?? null;
}
function sameDepartment(a, b) {
    return typeof a === 'string' && typeof b === 'string' && a !== '' && a === b;
}
/**
 * Assemble the expertcontext package. Returning an empty string indicates that there is no routing entry (old plan/minimalist plan), the caller
 * It can be ignored directly without changing the original content of task brief.
 */
export function buildExpertContextPacket(input) {
    const plan = input?.plan;
    const subtaskId = String(input?.subtaskId ?? '');
    if (!plan || !subtaskId)
        return '';
    /*
     * [3.2.9] fail-open: Old plan/broken plan may not have stages (or stage.subtasks is not an array).
     * An empty string is returned directly here, and the caller is treated as "no routing entry available"; never because the context package is built
     * Exception interrupted by self_effort continuation or expertdispatch. The call point also has try/catch double insurance.
     */
    if (!Array.isArray(plan.stages) || plan.stages.some((stage) => !Array.isArray(stage?.subtasks)))
        return '';
    const found = findSubtask(plan, subtaskId);
    const subtask = found?.subtask;
    if (!subtask)
        return '';
    const stage = input.stage === 'planning' ? 'planning' : 'execution';
    const profile = resolveCostProfile(plan?.costProfile);
    const defaultBudget = profile === 'ultra-lean'
        ? (stage === 'planning' ? 900 : 1600)
        : profile === 'balanced'
            ? (stage === 'planning' ? 1200 : 2400)
            : (stage === 'planning' ? 1800 : 3600);
    const budgetChars = Number.isFinite(Number(input.budgetChars))
        ? Math.max(400, Math.floor(Number(input.budgetChars)))
        : defaultBudget;
    const current = statusOf(input.statuses, subtaskId);
    const items = [];
    const anchorCap = Math.min(1800, Math.max(600, Math.floor(budgetChars * 0.45)));
    const anchor = clip(plan?.taskAnchor?.text, anchorCap);
    if (anchor) {
        items.push({
            id: 'anchor',
            kind: 'anchor',
            text: `User's original request anchor point (read-only, no rewriting; sha256 ${clip(plan?.taskAnchor?.sha256, 16) || 'Not recorded'}）：${anchor}`,
            priority: 'must',
            role: '*',
            stage: '*',
            relevance: 100,
            ref: 'plan.taskAnchor',
        });
    }
    const replannedReason = clip(subtask?.replannedReason
        || (Array.isArray(plan?.replanHistory) && plan.replanHistory.length > 0
            ? plan.replanHistory[plan.replanHistory.length - 1]?.reason
            : ''), 400);
    if (replannedReason) {
        items.push({
            id: 'replan:reason',
            kind: 'constraint',
            text: `[Re-planning the latest changes (priority is higher than the old caliber)]${replannedReason}`,
            priority: 'must',
            role: '*',
            stage: '*',
            relevance: 99,
            ref: `subtask.${subtaskId}.replannedReason`,
        });
    }
    const acceptance = Array.isArray(subtask.acceptance) ? subtask.acceptance : [];
    acceptance.slice(0, 8).forEach((value, index) => {
        const text = clip(value, 300);
        if (!text)
            return;
        items.push({
            id: `acceptance:A${index + 1}`,
            kind: 'acceptance',
            text: `acceptance A${index + 1}：${text}`,
            priority: 'must',
            role: '*',
            stage: '*',
            relevance: 95,
            ref: `subtask.${subtaskId}.acceptance[${index}]`,
        });
    });
    const understanding = plan?.taskUnderstanding ?? {};
    const constraints = [
        ...(Array.isArray(understanding.constraints) ? understanding.constraints : []),
        ...(Array.isArray(understanding.successCriteria) ? understanding.successCriteria : []),
    ].filter((value) => typeof value === 'string' && value.trim() !== '');
    if (constraints.length > 0) {
        items.push({
            id: 'constraints',
            kind: 'constraint',
            text: `User Constraints/Success Criteria (reserved verbatim):${constraints.slice(0, 10).map((value) => clip(value, 200)).join('；')}`,
            priority: 'must',
            role: '*',
            stage: '*',
            relevance: 92,
            ref: 'plan.taskUnderstanding.constraints',
        });
        if (constraints.length > 10) {
            items.push({
                id: 'constraints:overflow',
                kind: 'constraint',
                text: `Also ${constraints.length - 10} The constraints/success criteria are not included in this context package Expand; the original text is in plan, press ref to retrieve it, and shall not be treated as non-existent.`,
                priority: 'high',
                role: 'expert',
                stage: '*',
                relevance: 80,
                ref: 'plan.taskUnderstanding.constraints',
            });
        }
    }
    const factsAndUnknowns = [
        ...(Array.isArray(understanding.knownFacts) && understanding.knownFacts.length > 0
            ? [`Known facts:${understanding.knownFacts.slice(0, 6).map((v) => clip(v, 160)).join('；')}`]
            : []),
        ...(Array.isArray(understanding.unknowns) && understanding.unknowns.length > 0
            ? [`Items to be confirmed:${understanding.unknowns.slice(0, 4).map((v) => clip(v, 160)).join('；')}`]
            : []),
        ...(Array.isArray(understanding.assumptions) && understanding.assumptions.length > 0
            ? [`Premise:${understanding.assumptions.slice(0, 4).map((v) => clip(v, 160)).join('；')}`]
            : []),
    ];
    if (factsAndUnknowns.length > 0) {
        items.push({
            id: 'understanding:facts',
            kind: 'background',
            text: factsAndUnknowns.join('｜'),
            priority: 'high',
            role: 'expert',
            stage: '*',
            relevance: 76,
            ref: 'plan.taskUnderstanding',
        });
    }
    const dependsOn = Array.isArray(subtask.dependsOn) ? subtask.dependsOn : [];
    const causalAnalysis = causalMacotEnabled(profile) ? analyzeCausalOrderTriplets(plan) : null;
    const doneDepIds = new Set(dependsOn
        .filter((depId) => statusOf(input.statuses, String(depId))?.status === 'done')
        .map((depId) => String(depId)));
    const orderedDepIds = causalAnalysis
        ? [...dependsOn.slice(0, 8)].sort((a, b) => {
            const ra = causalAnalysis.nodes[String(a)]?.causalRank ?? 9999;
            const rb = causalAnalysis.nodes[String(b)]?.causalRank ?? 9999;
            return ra - rb;
        })
        : dependsOn.slice(0, 8);
    for (const depId of orderedDepIds) {
        const dep = findSubtask(plan, String(depId))?.subtask;
        const depStatus = statusOf(input.statuses, String(depId));
        if (!dep && !depStatus)
            continue;
        const shortcut = causalAnalysis && dependsOn.length >= 2 && depStatus?.status === 'done'
            ? causalAnalysis.indirectShortcuts.find((edge) => edge.to === subtaskId
                && edge.from === String(depId)
                && !edge.preservedDirectArtifact
                && edge.via.some((m) => doneDepIds.has(m)))
            : undefined;
        if (shortcut) {
            const via = shortcut.via.filter((m) => doneDepIds.has(m));
            items.push({
                id: `dependency:${String(depId)}`,
                kind: 'dependency',
                text: `dependency ${String(depId)} ${clip(dep?.title, 60)}(Mediated by causal order ${via.join('、')} Absorb, Triplet province token; press ref to retrieve details)`,
                priority: 'normal',
                role: 'expert',
                stage: '*',
                relevance: 45,
                ref: `status.${String(depId)}`,
            });
            continue;
        }
        const artifacts = (Array.isArray(depStatus?.artifacts) ? depStatus.artifacts : [])
            .filter((item) => item && item.exists !== false && typeof item.ref === 'string' && item.ref)
            .map((item) => String(item.ref))
            .slice(0, 4);
        const capsule = depStatus?.status === 'done' ? extractMacotCapsule(depStatus, dep) : null;
        const summary = capsule ? `[MACoT] ${capsule.text}` : dependencyResultBrief(depStatus?.summary);
        const reason = clip(depStatus?.error, 240);
        const text = [
            `dependency ${String(depId)} ${clip(dep?.title, 80)}|Status ${String(depStatus?.status ?? 'pending')}`,
            summary ? (capsule ? summary : `Summary:${summary}`) : '',
            reason ? `Reason:${reason}` : '',
            artifacts.length > 0 ? `Products already placed:${artifacts.join('、')}` : '',
        ].filter(Boolean).join('｜');
        items.push({
            id: `dependency:${String(depId)}`,
            kind: 'dependency',
            text,
            priority: 'must',
            role: 'expert',
            stage: '*',
            relevance: 90,
            ref: `status.${String(depId)}`,
        });
    }
    if (dependsOn.length > 8) {
        items.push({
            id: 'dependency:overflow',
            kind: 'dependency',
            text: `Also ${dependsOn.length - 8} dependency is not included in this context package Expand:${dependsOn.slice(8).map((id) => String(id)).join('、')};See status for complete status.`,
            priority: 'high',
            role: 'expert',
            stage: '*',
            relevance: 85,
            ref: 'plan.stages',
        });
    }
    /*
     * Parallel brothers only give a summary of "completed and directly reusable"; a complete list of pending/blocked brothers
     * Still in charge task brief. expert does not need to see the parallel progress of All, otherwise RCR will degenerate into a broadcast.
     */
    const siblings = [];
    if (Array.isArray(input.statuses)) {
        for (const { subtask: sibling } of flattenSubtasks(plan)) {
            if (!sibling || String(sibling.id) === subtaskId)
                continue;
            if (dependsOn.some((id) => String(id) === String(sibling.id)))
                continue;
            const siblingStatus = statusOf(input.statuses, String(sibling.id));
            if (siblingStatus?.status !== 'done')
                continue;
            const summary = dependencyResultBrief(siblingStatus?.summary);
            const artifacts = (Array.isArray(siblingStatus?.artifacts) ? siblingStatus.artifacts : [])
                .filter((item) => item && item.exists !== false && typeof item.ref === 'string' && item.ref)
                .map((item) => String(item.ref))
                .slice(0, 2);
            if (!summary && artifacts.length === 0)
                continue;
            siblings.push({
                id: `sibling:${String(sibling.id)}`,
                kind: 'sibling',
                text: `brother ${String(sibling.id)} ${clip(sibling.title, 60)}（${String(siblingStatus.status)}）：${summary || 'No abstract'}${artifacts.length ? `;product ${artifacts.join('、')}` : ''}`,
                priority: sameDepartment(sibling.department, subtask.department) ? 'high' : 'normal',
                role: 'expert',
                stage: 'execution',
                relevance: sameDepartment(sibling.department, subtask.department) ? 72 : 55,
                ref: `status.${String(sibling.id)}`,
            });
        }
    }
    items.push(...siblings);
    if (typeof input.lessonsBrief === 'string' && input.lessonsBrief.trim() !== '') {
        items.push({
            id: 'lessons',
            kind: 'lesson',
            text: input.lessonsBrief.trim(),
            priority: 'high',
            role: 'expert',
            stage: '*',
            relevance: 70,
            ref: 'lessons.jsonl',
        });
    }
    const handoffs = Array.isArray(current?.handoffs) ? current.handoffs : [];
    const answered = handoffs.filter((item) => item?.status === 'answered' && item?.response);
    const waiting = handoffs.filter((item) => item?.status === 'open' || item?.status === 'routed');
    if (answered.length > 0) {
        items.push({
            id: 'handoffs:answered',
            kind: 'handoff',
            text: `Cross-department demand reply (fact, not advice):${answered.slice(0, 4).map((item) => `${String(item.id)}：${clip(item.response, 400)}`).join('；')}`,
            priority: 'must',
            role: 'expert',
            stage: '*',
            relevance: 88,
            ref: 'status.handoffs',
        });
    }
    if (waiting.length > 0) {
        items.push({
            id: 'handoffs:waiting',
            kind: 'handoff',
            text: `Cross-department requirements are still waiting (do not report again; do not dependency its part first):${waiting.slice(0, 4).map((item) => `${String(item.id)}：${clip(item.request, 240)}`).join('；')}`,
            priority: 'high',
            role: 'expert',
            stage: '*',
            relevance: 60,
            ref: 'status.handoffs',
        });
    }
    const instruction = current?.instruction;
    if (instruction && typeof instruction.text === 'string' && instruction.text.trim() !== '') {
        items.push({
            id: 'instruction',
            kind: 'instruction',
            text: `main agent/The instructions from the person in charge of your last request (decision, not suggestion):${clip(instruction.text, 1200)}`,
            priority: 'must',
            role: 'expert',
            stage: '*',
            relevance: 100,
            ref: 'status.instruction',
        });
    }
    const risk = clip(subtask.risk, 300);
    if (risk) {
        items.push({
            id: 'risk',
            kind: 'risk',
            text: `Risks of thistask:${risk}`,
            priority: 'high',
            role: '*',
            stage: '*',
            relevance: 65,
            ref: `subtask.${subtaskId}.risk`,
        });
    }
    const macotGuidance = causalAnalysis ? renderMacotExecutionGuidance(causalAnalysis, subtaskId) : '';
    if (macotGuidance) {
        items.push({
            id: 'macot:causal-guidance',
            kind: 'strategy',
            text: macotGuidance,
            priority: 'high',
            role: 'expert',
            stage: '*',
            relevance: 86,
            ref: `plan.causalMacotAudit.${subtaskId}`,
        });
    }
    if (items.length === 0)
        return '';
    const routed = routeContext(items, {
        role: 'expert',
        stage,
        chars: budgetChars,
        maxItems: 24,
        perKind: { sibling: 3, dependency: 8, lesson: 1, handoff: 2 },
    });
    if (routed.selected.length === 0)
        return '';
    const hardKinds = new Set(['anchor', 'acceptance', 'constraint', 'artifact', 'handoff', 'instruction', 'risk']);
    const sources = routed.selected.map((item) => ({
        id: item.id,
        text: item.text,
        ...(item.ref ? { ref: item.ref } : {}),
        hard: hardKinds.has(item.kind),
    }));
    const brief = compileBrief(sources, { budgetChars: Math.max(600, budgetChars - 200) });
    const mergedOmissions = [
        ...routed.omitted,
        ...brief.omitted.map((item) => ({
            id: item.id,
            kind: 'background',
            reason: (item.reason === 'absorbed' ? 'budget' : item.reason),
            ...(item.ref ? { ref: item.ref } : {}),
        })),
    ];
    const omittedLines = renderContextOmissions(mergedOmissions, 12);
    const body = renderBrief(brief, {
        omitHeader: true,
        includeRefs: false,
        includeOmitted: false,
    });
    return [
        `【RCR role context package｜expert/${stage}｜${clip(input.member, 40)}｜hash ${brief.hash}|Select ${routed.selected.length} Article/${brief.chars} word]`,
        body,
        ...(omittedLines ? [omittedLines] : []),
        'Rules: Follow the hard facts verbatim; use the soft summary as a clue, press ref to get the original text; do not repeatedly collect products that have been placed or repeatedly report answered requests.',
    ].filter(Boolean).join('\n');
}

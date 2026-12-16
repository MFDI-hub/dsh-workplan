/**
 * [3.5.0] Causal Order / Triplet Prompting + MACoT (multiple agent collaborative synthesis thinking chain) underlying engine (zero dependency pure function core).
 *
 * Combining two core methodologies:
 *  1. Causal Order & Triplet Prompting（arXiv:2310.15117《Causal Order: The Key to Leveraging Imperfect Experts》）：
 *     - Use strict acyclic "Causal Order" as a stable output interface, instead of letting the large model be polished by hand in one go;
 *     - During pre-verification, phase automatically returns and inverts plan in a loop-free topological order (0 times of regeneration to retry, directly cutting off the entire rework overhead);
 *     - Use triples (antecedents
 *     - Only when the causal entropy score ≥ 40 (implied cross-task mutual reference, shared write file conflict, multi-branch unchecked convergence, root cause tier inversion, etc.),
 *       Only reuse Attempt 1 KV cache and issue 1 micro-patch Triplet disambiguation (only return `{"ok":true}` or minimal side patch, never rewrite the entire plan).
 *  2. MACoT（AAAI 2026《MACoT: Synthesizing Chains of Thought for Small Models via Multi-Agent Collaboration》）：
 *     - Extract upstream's accepted "conclusion + reasoning step chain + verification facts + product path + anti-pit rules" to form a ≤240-word structured MACoT capsule;
 *     - downstreamexpert and department directly stand on the capsule to advance incrementally and do a moderate fixed-point review, eliminating the need to re-read long prose and high-priced idle long thinking chains.
 *       At extremely low cost, the delivery quality is far beyond that of a single soldier.
 *
 * Design red line: Do not import plan.ts / runtime.ts / llm-rules.ts, maintain zero-cycle dependency and byte-level OK properties.
 */
const EFFORT_WEIGHT = {
    low: 1,
    medium: 1.5,
    high: 2,
    xhigh: 2.5,
    max: 3,
};
const ORDERED_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const CONVERGENCE_GUARD_RE = /consistent|Check|Alignment|conflict|Contradiction|Integrate|Verification|Summary|Contrast|cross|reconcil|consisten|conflict|integrat|verify/i;
const LEAF_MECHANICAL_RE = /Organize|Summary|Format|polish|Typesetting|Checklist|Summary|Copy|Archive|documentation|README|CHANGELOG|format|summary|copy|list/i;
// [3.5.3] Protect hard-core engineering, security authentication, financial investment research decisions, legal compliance and in-depth research and judgment closing leaf nodes, and never weaken the quality silently downgrade
const HARD_ENGINEERING_RE = /architecture|Refactor|root cause|safe|loopholes|ultra vires|Authentication|audit|Concurrency|algorithm|core|diagnostics|troubleshooting|Repair|investment|Valuation|Strategy|Risk control|decision making|Research and judge|legal affairs|Compliance|deduction|Final review|debug|architect|refactor|security|vuln|auth|audit|root.?cause|strategy|valuation|decision|compliance/i;
const ARTIFACT_PATH_RE = /(?:^|[\s(（"'`\[,;：:])((?:\.{0,2}\/|reports\/|src\/|docs\/|tests\/)?[A-Za-z0-9_.\-\/]+\.[A-Za-z][A-Za-z0-9]{0,7})(?=$|[\s,，。；、)）\]"'`])/g;
const EVIDENCE_STRIP_RE = /<!--\s*(?:WORKPLAN_EVIDENCE|DSH-WORKPLAN[^\s>]*)\s*:?(?:START|BEGIN)?\s*-->[\s\S]*?(?:<!--\s*(?:WORKPLAN_EVIDENCE|DSH-WORKPLAN[^\s>]*)\s*:?END\s*-->|$)/gi;
function clipText(value, max) {
    const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    if (!text)
        return '';
    return text.length > max ? `${text.slice(0, Math.max(1, max - 1))}…` : text;
}
function asStringList(value) {
    if (!Array.isArray(value))
        return [];
    return value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
}
function normalizeArtifactToken(raw) {
    return raw.trim().replace(/^\.\//, '');
}
function extractArtifactPathTokens(items) {
    const tokens = new Set();
    const list = Array.isArray(items) ? items : (typeof items === 'string' ? [items] : []);
    for (const item of list) {
        if (typeof item !== 'string' || !item.trim())
            continue;
        ARTIFACT_PATH_RE.lastIndex = 0;
        for (const match of item.matchAll(ARTIFACT_PATH_RE)) {
            const candidate = normalizeArtifactToken(String(match[1] ?? ''));
            if (candidate.length < 4)
                continue;
            if (!candidate.includes('/') && /^v?\d+\./i.test(candidate))
                continue;
            tokens.add(candidate);
        }
    }
    return tokens;
}
function activeSubtasks(plan) {
    if (!plan || !Array.isArray(plan.stages))
        return [];
    const items = [];
    let orderIndex = 0;
    for (let stageIndex = 0; stageIndex < plan.stages.length; stageIndex += 1) {
        const stage = plan.stages[stageIndex];
        const subtasks = Array.isArray(stage?.subtasks) ? stage.subtasks : [];
        for (const subtask of subtasks) {
            if (!subtask || typeof subtask.id !== 'string' || !subtask.id.trim())
                continue;
            if (subtask.supersededAt)
                continue;
            items.push({ stageIndex, orderIndex, subtask });
            orderIndex += 1;
        }
    }
    return items;
}
function kahnTopologicalSort(ids, orderIndexOf, parentsOf, childrenOf) {
    const inDegree = new Map();
    const queue = [];
    for (const id of ids) {
        const deg = parentsOf(id).length;
        inDegree.set(id, deg);
        if (deg === 0)
            queue.push(id);
    }
    queue.sort((a, b) => orderIndexOf(a) - orderIndexOf(b));
    const sorted = [];
    while (queue.length > 0) {
        const curr = queue.shift();
        sorted.push(curr);
        for (const child of childrenOf(curr)) {
            const nextDeg = (inDegree.get(child) ?? 0) - 1;
            inDegree.set(child, nextDeg);
            if (nextDeg === 0) {
                queue.push(child);
                queue.sort((a, b) => orderIndexOf(a) - orderIndexOf(b));
            }
        }
    }
    return sorted.length === ids.length ? sorted : null;
}
function emptyAnalysis() {
    return {
        nodeCount: 0,
        edgeCount: 0,
        minimalEdgeCount: 0,
        maxDepth: 0,
        causalOrder: [],
        criticalPath: [],
        nodes: {},
        fanoutRoots: [],
        mediators: [],
        convergences: [],
        indirectShortcuts: [],
        implicitGaps: [],
        issues: [],
        tripletEntropyScore: 0,
        needsTripletPrompt: false,
    };
}
/**
 * [3.5.0] pre-verification causal topology homing (0 additional model calls, executed before runPlanner calls validatePlan):
 *  1. For dependsOn that has an inverted linear order but is acyclic, it is automatically rearranged according to the Kahn causal topological order (keeping the original phase non-empty slot number unchanged),
 *     Completely eliminate the waste of the entire order retry caused by "the relationship between dependency is correct but the arrays are written backwards" in large models;
 *  2. When a true loop (Kahn cannot fully cover) or an unknown/illegal structure is detected, it will be transparently passed to validatePlan and rejected as usual;
 *  3. Based on Triplet (X, Z, Y), eliminate the redundant dependency edges that have been completely absorbed by the intermediary Z and have no unique direct connection products of X.
 */
export function canonicalizePlanCausalOrder(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.stages) || raw.stages.length === 0) {
        return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
    }
    const stageSizes = [];
    const subtasks = [];
    const linearIndex = new Map();
    for (const stage of raw.stages) {
        if (!stage || typeof stage !== 'object' || !Array.isArray(stage.subtasks) || stage.subtasks.length === 0) {
            return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
        }
        stageSizes.push(stage.subtasks.length);
        for (const sub of stage.subtasks) {
            if (!sub || typeof sub !== 'object' || typeof sub.id !== 'string' || !sub.id.trim()) {
                return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
            }
            const id = sub.id.trim();
            if (linearIndex.has(id)) {
                return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
            }
            linearIndex.set(id, subtasks.length);
            subtasks.push(sub);
        }
    }
    if (subtasks.length < 2) {
        return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
    }
    const ids = subtasks.map((s) => String(s.id).trim());
    const parentsMap = new Map();
    const childrenMap = new Map();
    const subById = new Map();
    for (const sub of subtasks) {
        const id = String(sub.id).trim();
        subById.set(id, sub);
        parentsMap.set(id, []);
        childrenMap.set(id, []);
    }
    let inverted = false;
    for (const sub of subtasks) {
        const id = String(sub.id).trim();
        const deps = Array.isArray(sub.dependsOn)
            ? sub.dependsOn
            : (typeof sub.dependsOn === 'string' && sub.dependsOn.trim() ? [sub.dependsOn.trim()] : []);
        const uniqueParents = [];
        for (const rawDep of deps) {
            if (typeof rawDep !== 'string' || !rawDep.trim()) {
                return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
            }
            const dep = rawDep.trim();
            if (!linearIndex.has(dep) || dep === id) {
                // Unknown dependency or self-loop is handed over to validatePlan to explicitly report the error without silent coverage.
                return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
            }
            if (!uniqueParents.includes(dep)) {
                uniqueParents.push(dep);
                childrenMap.get(dep).push(id);
                if ((linearIndex.get(dep) ?? 0) >= (linearIndex.get(id) ?? 0)) {
                    inverted = true;
                }
            }
        }
        parentsMap.set(id, uniqueParents);
    }
    const kahnOrder = kahnTopologicalSort(ids, (id) => linearIndex.get(id) ?? 0, (id) => parentsMap.get(id) ?? [], (id) => childrenMap.get(id) ?? []);
    if (!kahnOrder) {
        // If there is a true loop: leave it as is and let validatePlan reject it and return the loop with an error.
        return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
    }
    // Compute ancestor sets and Triplet redundant edges on the complete Kahn causal order
    const ancestorsMap = new Map();
    const outputPaths = new Map();
    const inputPaths = new Map();
    for (const id of kahnOrder) {
        const sub = subById.get(id);
        outputPaths.set(id, extractArtifactPathTokens(sub?.outputs));
        inputPaths.set(id, extractArtifactPathTokens(sub?.inputs));
        const anc = new Set();
        for (const p of parentsMap.get(id) ?? []) {
            anc.add(p);
            for (const a of ancestorsMap.get(p) ?? [])
                anc.add(a);
        }
        ancestorsMap.set(id, anc);
    }
    const stripEdges = new Map();
    let prunedShortcuts = 0;
    for (const v of kahnOrder) {
        const parents = parentsMap.get(v) ?? [];
        if (parents.length < 2)
            continue;
        const vInputs = inputPaths.get(v) ?? new Set();
        for (const p of parents) {
            const mediators = parents.filter((m) => m !== p && ancestorsMap.get(m)?.has(p));
            if (mediators.length === 0)
                continue;
            const pOutputs = outputPaths.get(p) ?? new Set();
            const mOutputs = new Set();
            for (const m of mediators) {
                for (const tok of outputPaths.get(m) ?? [])
                    mOutputs.add(tok);
            }
            const hasDirectExclusiveArtifact = [...pOutputs].some((tok) => vInputs.has(tok) && !mOutputs.has(tok));
            if (!hasDirectExclusiveArtifact) {
                if (!stripEdges.has(v))
                    stripEdges.set(v, new Set());
                stripEdges.get(v).add(p);
                prunedShortcuts += 1;
            }
        }
    }
    if (!inverted && prunedShortcuts === 0) {
        return { raw, reordered: false, prunedShortcuts: 0, notes: [] };
    }
    const out = JSON.parse(JSON.stringify(raw));
    const notes = [];
    const orderedSubtasks = (inverted ? kahnOrder : ids).map((id) => {
        const cloned = JSON.parse(JSON.stringify(subById.get(id)));
        const toRemove = stripEdges.get(id);
        if (toRemove && toRemove.size > 0 && Array.isArray(cloned.dependsOn)) {
            cloned.dependsOn = cloned.dependsOn.filter((dep) => !toRemove.has(String(dep).trim()));
        }
        return cloned;
    });
    if (inverted) {
        let offset = 0;
        out.stages = out.stages.map((stage, idx) => {
            const size = stageSizes[idx];
            const slice = orderedSubtasks.slice(offset, offset + size);
            offset += size;
            return { ...stage, subtasks: slice };
        });
        notes.push(`causal-order-reorder:${kahnOrder.join('≺')}`);
    }
    else {
        let offset = 0;
        out.stages = out.stages.map((stage, idx) => {
            const size = stageSizes[idx];
            const slice = orderedSubtasks.slice(offset, offset + size);
            offset += size;
            return { ...stage, subtasks: slice };
        });
    }
    if (prunedShortcuts > 0) {
        for (const [to, fromSet] of stripEdges.entries()) {
            notes.push(`triplet-prune-indirect:${[...fromSet].join(',')}->${to}`);
        }
    }
    return { raw: out, reordered: inverted, prunedShortcuts, notes };
}
/**
 * [3.5.0] Causal Order & Triplet Prompting structural analysis:
 * Identify the causal sequence of each node, fan-out source/intermediary/convergence role, triple indirect transmission shortcut,
 * Hidden file broken links, conflicting disordered triples and MACoT tier optimization points.
 */
export function analyzeCausalOrderTriplets(plan) {
    const entries = activeSubtasks(plan);
    if (entries.length === 0)
        return emptyAnalysis();
    const entryById = new Map();
    const linearIds = [];
    for (const entry of entries) {
        const id = String(entry.subtask.id).trim();
        if (!entryById.has(id)) {
            entryById.set(id, entry);
            linearIds.push(id);
        }
    }
    const parentsMap = new Map();
    const childrenMap = new Map();
    for (const id of linearIds) {
        parentsMap.set(id, []);
        childrenMap.set(id, []);
    }
    let edgeCount = 0;
    for (const id of linearIds) {
        const entry = entryById.get(id);
        const deps = asStringList(entry.subtask?.dependsOn);
        const uniqueParents = [];
        for (const dep of deps) {
            const parentEntry = entryById.get(dep);
            if (!parentEntry || dep === id)
                continue;
            if (parentEntry.orderIndex >= entry.orderIndex)
                continue;
            if (!uniqueParents.includes(dep)) {
                uniqueParents.push(dep);
                childrenMap.get(dep).push(id);
                edgeCount += 1;
            }
        }
        parentsMap.set(id, uniqueParents);
    }
    const causalOrder = kahnTopologicalSort(linearIds, (id) => entryById.get(id)?.orderIndex ?? 0, (id) => parentsMap.get(id) ?? [], (id) => childrenMap.get(id) ?? []) ?? [...linearIds];
    const ancestorsMap = new Map();
    const depthMap = new Map();
    for (const id of causalOrder) {
        const parents = parentsMap.get(id) ?? [];
        const anc = new Set();
        let maxParentDepth = -1;
        for (const p of parents) {
            anc.add(p);
            for (const a of ancestorsMap.get(p) ?? [])
                anc.add(a);
            const pd = depthMap.get(p) ?? 0;
            if (pd > maxParentDepth)
                maxParentDepth = pd;
        }
        ancestorsMap.set(id, anc);
        depthMap.set(id, parents.length === 0 ? 0 : maxParentDepth + 1);
    }
    const descendantsMap = new Map();
    for (let i = causalOrder.length - 1; i >= 0; i -= 1) {
        const id = causalOrder[i];
        const desc = new Set();
        for (const child of childrenMap.get(id) ?? []) {
            desc.add(child);
            for (const d of descendantsMap.get(child) ?? [])
                desc.add(d);
        }
        descendantsMap.set(id, desc);
    }
    const cpWeightMap = new Map();
    for (let i = causalOrder.length - 1; i >= 0; i -= 1) {
        const id = causalOrder[i];
        const sub = entryById.get(id).subtask;
        const children = childrenMap.get(id) ?? [];
        const minsRaw = Number(sub?.estimateMinutes);
        const mins = Number.isFinite(minsRaw) && minsRaw > 0 ? Math.min(240, minsRaw) : 5;
        const effort = typeof sub?.reasoningEffort === 'string' ? sub.reasoningEffort : 'high';
        const weight = mins * (EFFORT_WEIGHT[effort] ?? 2) + children.length * 4;
        let maxChild = 0;
        for (const c of children) {
            const cw = cpWeightMap.get(c) ?? 0;
            if (cw > maxChild)
                maxChild = cw;
        }
        cpWeightMap.set(id, Math.round((weight + maxChild) * 100) / 100);
    }
    const criticalPath = [];
    const criticalSet = new Set();
    const roots = causalOrder.filter((id) => (parentsMap.get(id) ?? []).length === 0);
    if (roots.length > 0) {
        let curr = roots.reduce((best, cand) => (cpWeightMap.get(cand) ?? 0) > (cpWeightMap.get(best) ?? 0) ? cand : best, roots[0]);
        while (curr && !criticalSet.has(curr)) {
            criticalPath.push(curr);
            criticalSet.add(curr);
            const children = childrenMap.get(curr) ?? [];
            if (children.length === 0)
                break;
            curr = children.reduce((best, cand) => (cpWeightMap.get(cand) ?? 0) > (cpWeightMap.get(best) ?? 0) ? cand : best, children[0]);
        }
    }
    const nodes = {};
    const fanoutRoots = [];
    const mediators = [];
    const convergences = [];
    let maxDepth = 0;
    causalOrder.forEach((id, rankIdx) => {
        const entry = entryById.get(id);
        const parents = parentsMap.get(id) ?? [];
        const children = childrenMap.get(id) ?? [];
        const inDegree = parents.length;
        const outDegree = children.length;
        const depth = depthMap.get(id) ?? 0;
        if (depth > maxDepth)
            maxDepth = depth;
        const roles = [];
        if (outDegree >= 2) {
            roles.push('root-fanout');
            fanoutRoots.push(id);
        }
        if (inDegree >= 2) {
            roles.push('convergence');
            convergences.push(id);
        }
        if (inDegree >= 1 && outDegree >= 1) {
            roles.push('mediator');
            mediators.push(id);
        }
        if (inDegree === 0)
            roles.push('root');
        if (outDegree === 0)
            roles.push('leaf');
        const primaryRole = inDegree >= 2
            ? 'convergence'
            : outDegree >= 2
                ? 'root-fanout'
                : (inDegree >= 1 && outDegree >= 1)
                    ? 'mediator'
                    : inDegree === 0
                        ? 'root'
                        : 'leaf';
        const effort = typeof entry.subtask?.reasoningEffort === 'string' && entry.subtask.reasoningEffort
            ? entry.subtask.reasoningEffort
            : 'high';
        const minsRaw = Number(entry.subtask?.estimateMinutes);
        const estimateMinutes = Number.isFinite(minsRaw) && minsRaw > 0 ? Math.min(240, Math.floor(minsRaw)) : 5;
        const descendants = causalOrder.filter((cand) => descendantsMap.get(id)?.has(cand));
        const unlocksDownstream = outDegree > 0 || descendants.length > 0;
        nodes[id] = {
            id,
            title: String(entry.subtask?.title ?? ''),
            stageIndex: entry.stageIndex,
            orderIndex: entry.orderIndex,
            causalRank: rankIdx + 1,
            parents,
            children,
            ancestors: causalOrder.filter((cand) => ancestorsMap.get(id)?.has(cand)),
            descendants,
            inDegree,
            outDegree,
            depth,
            unlockWeight: unlocksDownstream ? (cpWeightMap.get(id) ?? 0) : 0,
            roles,
            primaryRole,
            isCriticalPath: criticalSet.has(id),
            effort,
            estimateMinutes,
        };
    });
    // Triplet (X, Z, Y) direct vs indirect redundancy identification
    const indirectShortcuts = [];
    const outputPathsById = new Map();
    const inputPathsById = new Map();
    for (const id of causalOrder) {
        const sub = entryById.get(id).subtask;
        outputPathsById.set(id, extractArtifactPathTokens(sub?.outputs));
        inputPathsById.set(id, extractArtifactPathTokens(sub?.inputs));
    }
    for (const v of causalOrder) {
        const parents = parentsMap.get(v) ?? [];
        if (parents.length < 2)
            continue;
        const vInputs = inputPathsById.get(v) ?? new Set();
        for (const p of parents) {
            const via = parents.filter((m) => m !== p && ancestorsMap.get(m)?.has(p));
            if (via.length === 0)
                continue;
            const pOutputs = outputPathsById.get(p) ?? new Set();
            const viaOutputs = new Set();
            for (const m of via) {
                for (const tok of outputPathsById.get(m) ?? [])
                    viaOutputs.add(tok);
            }
            const preservedDirectArtifact = [...pOutputs].some((tok) => vInputs.has(tok) && !viaOutputs.has(tok));
            indirectShortcuts.push({ from: p, via, to: v, preservedDirectArtifact });
        }
    }
    // Implicit causal link breaking + mutually ambiguous disordered triple detection
    const implicitGaps = [];
    const issues = [];
    const gapSeen = new Set();
    for (let i = 0; i < causalOrder.length; i += 1) {
        const earlierId = causalOrder[i];
        const eOutputs = outputPathsById.get(earlierId) ?? new Set();
        const eInputs = inputPathsById.get(earlierId) ?? new Set();
        for (let j = i + 1; j < causalOrder.length; j += 1) {
            const laterId = causalOrder[j];
            if (ancestorsMap.get(laterId)?.has(earlierId))
                continue;
            const lOutputs = outputPathsById.get(laterId) ?? new Set();
            const lInputs = inputPathsById.get(laterId) ?? new Set();
            const forwardShared = [...eOutputs].filter((tok) => lInputs.has(tok));
            const backwardShared = [...lOutputs].filter((tok) => eInputs.has(tok));
            const sameOutputCollision = [...eOutputs].filter((tok) => lOutputs.has(tok));
            if (sameOutputCollision.length > 0 || (forwardShared.length > 0 && backwardShared.length > 0)) {
                const shared = sameOutputCollision.length > 0 ? sameOutputCollision : [...forwardShared, ...backwardShared];
                issues.push({
                    code: 'AMBIGUOUS_MUTUAL_TRIPLET',
                    severity: 'high',
                    triplet: [earlierId, laterId],
                    message: `Triple ambiguity: unordered nodes ${earlierId} with ${laterId} There is a collision with the same product or two-way mutual reference (${shared.slice(0, 2).join('、')}), the sequence of cause and effect needs to be clarified.`,
                    weight: 40,
                });
            }
            if (forwardShared.length > 0) {
                const key = `${earlierId}->${laterId}`;
                if (!gapSeen.has(key)) {
                    gapSeen.add(key);
                    implicitGaps.push({
                        from: earlierId,
                        to: laterId,
                        sharedTokens: forwardShared,
                        exactFilePath: true,
                        reason: `${laterId} The inputs refer to the preorder ${earlierId} product (${forwardShared.slice(0, 3).join('、')}), but dependsOn misses the declaration of causal order.`,
                    });
                }
            }
        }
    }
    for (const gap of implicitGaps) {
        issues.push({
            code: 'IMPLICIT_CAUSAL_GAP',
            severity: 'high',
            triplet: [gap.from, gap.to],
            message: gap.reason,
            weight: 35,
        });
    }
    if (causalOrder.length >= 2) {
        for (const id of convergences) {
            const sub = entryById.get(id).subtask;
            const guardProbe = [
                ...asStringList(sub?.acceptance),
                ...asStringList(sub?.method),
                ...asStringList(sub?.qualityRequirements),
            ].join('\n');
            if (!CONVERGENCE_GUARD_RE.test(guardProbe)) {
                const parents = parentsMap.get(id) ?? [];
                issues.push({
                    code: 'UNGUARDED_CONVERGENCE',
                    severity: 'medium',
                    triplet: [...parents.slice(0, 2), id],
                    message: `convergence node ${id} Integrate ${parents.join('、')} There are multiple branches, but the acceptance/method lacks cross-consistency checking standards.`,
                    weight: 25,
                });
            }
        }
        for (const id of fanoutRoots) {
            const node = nodes[id];
            if (node.effort !== 'low')
                continue;
            const hasHeavyChild = node.children.some((cId) => ['high', 'xhigh', 'max'].includes(nodes[cId]?.effort ?? ''));
            if (hasHeavyChild) {
                issues.push({
                    code: 'ROOT_EFFORT_INVERSION',
                    severity: 'high',
                    triplet: [id, ...node.children.slice(0, 2)],
                    message: `key antecedent node ${id} fan out ${node.outDegree} If the heavy duty is configured as a low gear, the antecedent error will be amplified along the causal chain.`,
                    weight: 30,
                });
            }
        }
        const prunable = indirectShortcuts.filter((s) => !s.preservedDirectArtifact);
        if (prunable.length >= 2) {
            issues.push({
                code: 'INDIRECT_SHORTCUT_REDUNDANCY',
                severity: 'low',
                triplet: [prunable[0].from, prunable[0].via[0] ?? '', prunable[0].to].filter(Boolean),
                message: `exist ${prunable.length} A triple indirect shortcut that can be absorbed by the intermediary and can be pruned to save token in the above downstreamcontext pass.`,
                weight: 10,
            });
        }
        for (const id of causalOrder) {
            const node = nodes[id];
            if (node.outDegree !== 0)
                continue;
            if (!['xhigh', 'max'].includes(node.effort))
                continue;
            const sub = entryById.get(id).subtask;
            const obj = [sub?.title, sub?.objective].filter((s) => typeof s === 'string').join(' ');
            if (HARD_ENGINEERING_RE.test(obj))
                continue;
            const isMechanical = node.inDegree <= 1 && obj.length <= 100 && LEAF_MECHANICAL_RE.test(obj);
            const hasMethod = asStringList(sub?.method).length > 0;
            const isMacotScaffolded = node.inDegree >= 1 && asStringList(sub?.dependsOn).length >= 1 && hasMethod;
            if (isMechanical || isMacotScaffolded) {
                issues.push({
                    code: 'MACOT_EFFORT_OVERPROVISION',
                    severity: 'low',
                    triplet: [...node.parents.slice(0, 1), id],
                    message: isMechanical
                        ? `Tail end mechanical leaf node ${id} No downstreamdependency but matched as ${node.effort}, downgrading one gear can significantly save output token with zero quality loss.`
                        : `downstream leaf node ${id} There is already upstream MACoT synthetic capsule escort and it is not a core attack, you can use ${node.effort} Accurately lower the one-stop thinking chain token.`,
                    weight: 10,
                });
            }
        }
    }
    const tripletEntropyScore = Math.min(100, issues.reduce((sum, item) => sum + item.weight, 0));
    const prunableCount = indirectShortcuts.filter((s) => !s.preservedDirectArtifact).length;
    const minimalEdgeCount = Math.max(0, edgeCount - prunableCount);
    const needsTripletPrompt = causalOrder.length >= 2 && tripletEntropyScore >= 40;
    return {
        nodeCount: causalOrder.length,
        edgeCount,
        minimalEdgeCount,
        maxDepth,
        causalOrder,
        criticalPath,
        nodes,
        fanoutRoots,
        mediators,
        convergences,
        indirectShortcuts,
        implicitGaps,
        issues,
        tripletEntropyScore,
        needsTripletPrompt,
    };
}
/** Construct a single round KV cache Triplet disambiguation micro-patch user prompt (do not let the model rewrite the entire plan, only return {"ok":true} or micro-patch). */
export function buildTripletDisambiguationPrompt(analysis) {
    const issueLines = analysis.issues
        .slice(0, 5)
        .map((item, i) => `${i + 1}. [${item.code}/${item.severity}] (${item.triplet.join(',')}) ${clipText(item.message, 110)}`);
    return [
        `[Causal Order/Triplet Disambiguation Micro-check] Current causal order:${analysis.causalOrder.join(' ≺ ')}`,
        'Please only answer the following triplet (antecedent X, intermediary Z, consequence Y) hidden dangers (rewriting the entire plan is prohibited):',
        ...issueLines,
        'If the current causal sequence and acceptance are complete, only reply `{"ok":true}` (end of 5 token); when correction is really needed, only the minimum patch JSON will be replied:'
            + '{"addEdges":[["Source ID","Target ID"]],"dropEdges":[["Ancestral ID absorbed by the intermediary","Target ID"]],"addGuards":[{"id":"Convergence ID","acceptance":"Cross-check the conclusions of each branch of upstream are consistent"}]}',
    ].join('\n');
}
export function isTripletPromptApproved(text) {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!trimmed)
        return false;
    if (/^ok[.!！。]?$/i.test(trimmed))
        return true;
    const cleaned = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    if (!cleaned.startsWith('{') || cleaned.length > 80)
        return false;
    try {
        const parsed = JSON.parse(cleaned);
        return Boolean(parsed && parsed.ok === true && !Array.isArray(parsed.stages));
    }
    catch {
        return false;
    }
}
export function parseTripletPatch(text) {
    const raw = typeof text === 'string' ? text.trim() : '';
    if (!raw)
        return null;
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start)
        return null;
    try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
            return null;
        if (Array.isArray(parsed.stages))
            return null; // The micro-patch channel does not go through the full plan rewrite
        const addEdges = Array.isArray(parsed.addEdges)
            ? parsed.addEdges
                .filter((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && typeof e[1] === 'string')
                .map((e) => [e[0].trim(), e[1].trim()])
                .filter(([a, b]) => a !== '' && b !== '' && a !== b)
                .slice(0, 10)
            : [];
        const dropEdges = Array.isArray(parsed.dropEdges)
            ? parsed.dropEdges
                .filter((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && typeof e[1] === 'string')
                .map((e) => [e[0].trim(), e[1].trim()])
                .filter(([a, b]) => a !== '' && b !== '' && a !== b)
                .slice(0, 10)
            : [];
        const addGuards = Array.isArray(parsed.addGuards)
            ? parsed.addGuards
                .filter((g) => g && typeof g.id === 'string' && typeof g.acceptance === 'string' && g.id.trim() && g.acceptance.trim())
                .map((g) => ({ id: g.id.trim(), acceptance: clipText(g.acceptance, 200) }))
                .slice(0, 10)
            : [];
        if (addEdges.length === 0 && dropEdges.length === 0 && addGuards.length === 0)
            return null;
        return { addEdges, dropEdges, addGuards };
    }
    catch {
        return null;
    }
}
/**
 * OKPerfectly apply the Triplet micropatch to the plan and verify it with canonicalizePlanCausalOrder again without loops.
 * If the patch introduces a loop or has zero effective changes, it will be rejected (fail-open retains the original plan).
 */
export function applyTripletPatch(plan, patch) {
    if (!plan || !patch)
        return { plan, applied: false, changes: 0, notes: [] };
    const cloned = JSON.parse(JSON.stringify(plan));
    const entries = activeSubtasks(cloned);
    const subById = new Map(entries.map((e) => [String(e.subtask.id).trim(), e.subtask]));
    const preAnalysis = analyzeCausalOrderTriplets(cloned);
    const protectedDirect = new Set(preAnalysis.indirectShortcuts
        .filter((s) => s.preservedDirectArtifact)
        .map((s) => `${s.from}->${s.to}`));
    let changes = 0;
    const notes = [];
    for (const [from, to] of patch.addEdges ?? []) {
        const target = subById.get(to);
        if (!subById.has(from) || !target || from === to)
            continue;
        if (!Array.isArray(target.dependsOn))
            target.dependsOn = [];
        if (!target.dependsOn.includes(from) && target.dependsOn.length < 14) {
            target.dependsOn.push(from);
            changes += 1;
            notes.push(`triplet-patch-add:${from}->${to}`);
        }
    }
    for (const [from, to] of patch.dropEdges ?? []) {
        if (protectedDirect.has(`${from}->${to}`))
            continue;
        const target = subById.get(to);
        if (!target || !Array.isArray(target.dependsOn))
            continue;
        const before = target.dependsOn.length;
        target.dependsOn = target.dependsOn.filter((d) => String(d).trim() !== from);
        if (target.dependsOn.length < before) {
            changes += 1;
            notes.push(`triplet-patch-drop:${from}->${to}`);
        }
    }
    for (const guard of patch.addGuards ?? []) {
        const target = subById.get(guard.id);
        if (!target)
            continue;
        if (!Array.isArray(target.acceptance))
            target.acceptance = [];
        if (!target.acceptance.some((item) => String(item).includes(guard.acceptance))) {
            target.acceptance.push(guard.acceptance);
            changes += 1;
            notes.push(`triplet-patch-guard:${guard.id}`);
        }
    }
    if (changes === 0)
        return { plan, applied: false, changes: 0, notes: [] };
    // Use Kahn to check whether the patch introduces a loop; if there is a loop, revert to the original plan
    const reordered = canonicalizePlanCausalOrder(cloned);
    const patchedEntries = activeSubtasks(reordered.raw);
    const idxMap = new Map();
    patchedEntries.forEach((e, idx) => idxMap.set(String(e.subtask.id).trim(), idx));
    for (const e of patchedEntries) {
        const myIdx = idxMap.get(String(e.subtask.id).trim()) ?? 0;
        for (const dep of asStringList(e.subtask?.dependsOn)) {
            if ((idxMap.get(dep) ?? 0) >= myIdx) {
                return { plan, applied: false, changes: 0, notes: [] };
            }
        }
    }
    return {
        plan: reordered.raw,
        applied: true,
        changes,
        notes: [...notes, ...reordered.notes],
    };
}
/** OK sexual completion line (0 model calls): Automatically complete the exact file path dependency dependsOn (strictly observe topological order and no loops). */
export function autoWireTripletCausalGaps(plan, analysisInput) {
    const analysis = analysisInput ?? analyzeCausalOrderTriplets(plan);
    if (analysis.implicitGaps.length === 0)
        return { wired: [] };
    const entries = activeSubtasks(plan);
    const subById = new Map(entries.map((e) => [String(e.subtask.id).trim(), e.subtask]));
    const wired = [];
    for (const gap of analysis.implicitGaps) {
        if (!gap.exactFilePath)
            continue;
        const fromNode = analysis.nodes[gap.from];
        const toNode = analysis.nodes[gap.to];
        const targetSubtask = subById.get(gap.to);
        if (!fromNode || !toNode || !targetSubtask)
            continue;
        if (fromNode.orderIndex >= toNode.orderIndex)
            continue;
        if (toNode.ancestors.includes(gap.from))
            continue;
        if (!Array.isArray(targetSubtask.dependsOn))
            targetSubtask.dependsOn = [];
        if (targetSubtask.dependsOn.includes(gap.from))
            continue;
        if (targetSubtask.dependsOn.length >= 14)
            continue;
        targetSubtask.dependsOn.push(gap.from);
        wired.push({ from: gap.from, to: gap.to, tokens: gap.sharedTokens });
    }
    return { wired };
}
/**
 * [3.5.0] MACoT Causal Adaptive Inference tier Calibration (0 model calls):
 *  - Common antecedent guard: outDegree ≥ 2 When the source low-level causes error diffusion, it is raised to the family medium-level (balanced/full);
 *  - MACoT downstreamdowngrade: Mechanical leaf nodes or non-core attack leaf nodes escorted by a complete upstream MACoT capsule are reduced by 1 level, and 5× high-priced thinking chain output is cut off.
 */
export function calibrateMacotEfforts(plan, options = {}) {
    const analysis = options.analysis ?? analyzeCausalOrderTriplets(plan);
    if (analysis.nodeCount < 2)
        return [];
    const costProfile = options.costProfile ?? 'balanced';
    const allowed = Array.isArray(options.allowedEfforts) && options.allowedEfforts.length > 0
        ? options.allowedEfforts
        : null;
    const isAllowed = (level) => !allowed || allowed.includes(level);
    const entries = activeSubtasks(plan);
    const subById = new Map(entries.map((e) => [String(e.subtask.id).trim(), e.subtask]));
    const calibrations = [];
    if (costProfile !== 'ultra-lean') {
        for (const id of analysis.fanoutRoots) {
            const node = analysis.nodes[id];
            if (!node || node.effort !== 'low')
                continue;
            const hasHeavyChild = node.children.some((cId) => ['high', 'xhigh', 'max'].includes(analysis.nodes[cId]?.effort ?? ''));
            if (!hasHeavyChild)
                continue;
            const sub = subById.get(id);
            if (!sub)
                continue;
            const target = isAllowed('medium') ? 'medium' : isAllowed('high') ? 'high' : '';
            if (!target)
                continue;
            sub.reasoningEffort = target;
            calibrations.push({
                subtaskId: id,
                from: node.effort,
                to: target,
                direction: 'guard-root',
                reason: `Causal source node ${id} decide ${node.outDegree} Heavy-duty downstream to avoid low-level error amplification`,
            });
        }
    }
    if (costProfile !== 'full') {
        for (const issue of analysis.issues) {
            if (issue.code !== 'MACOT_EFFORT_OVERPROVISION')
                continue;
            const id = issue.triplet[issue.triplet.length - 1];
            const node = analysis.nodes[id];
            const sub = subById.get(id);
            if (!node || !sub || !['xhigh', 'max'].includes(node.effort))
                continue;
            const candidates = ORDERED_EFFORTS.filter((lvl) => isAllowed(lvl));
            const curIdx = candidates.indexOf(node.effort);
            let target = '';
            if (curIdx > 0) {
                target = candidates[curIdx - 1];
            }
            else if (node.effort === 'max') {
                target = isAllowed('high') ? 'high' : isAllowed('xhigh') ? 'xhigh' : isAllowed('medium') ? 'medium' : '';
            }
            else if (node.effort === 'xhigh') {
                target = isAllowed('medium') ? 'medium' : isAllowed('high') ? 'high' : '';
            }
            if (!target || target === node.effort)
                continue;
            const obj = [sub?.title, sub?.objective].filter((s) => typeof s === 'string').join(' ');
            const isMechanical = node.inDegree <= 1 && obj.length <= 100 && LEAF_MECHANICAL_RE.test(obj);
            const direction = isMechanical
                ? 'macot-downshift-leaf'
                : 'macot-downshift-scaffolded';
            sub.reasoningEffort = target;
            calibrations.push({
                subtaskId: id,
                from: node.effort,
                to: target,
                direction,
                reason: isMechanical
                    ? `mechanical leaf node ${id} Nonedownstreamdependency, by ${node.effort} calibrated to ${target} Save thinking chain consumption`
                    : `downstreamnode ${id} There is upstream MACoT capsule escort, by ${node.effort} Decrease 1 notch to ${target} Save high-priced output token`,
            });
        }
    }
    return calibrations;
}
function stripEvidenceMarkers(text) {
    return String(text ?? '')
        .replace(EVIDENCE_STRIP_RE, '')
        .replace(/\s+/g, ' ')
        .trim();
}
/**
 * [3.5.0] extracts structured MACoT thinking chain capsules (≤240 words) from the completed department/expert status line:
 * report / phases.execution / acceptance / retrospective)
 * When generated, the plain text old test fixture returns null (to maintain 100% backwards compatibility).
 */
export function extractMacotCapsule(row, subtask) {
    if (!row || typeof row !== 'object')
        return null;
    const ds = row.departmentSummary && typeof row.departmentSummary === 'object' ? row.departmentSummary : null;
    const rp = row.report && typeof row.report === 'object' ? row.report : null;
    const phases = row.phases && typeof row.phases === 'object' ? row.phases : null;
    const execSteps = asStringList(phases?.execution?.steps);
    const accList = Array.isArray(row.acceptance)
        ? row.acceptance.filter((a) => a && a.result === 'pass' && typeof a.evidence === 'string' && a.evidence.trim())
        : [];
    const retro = phases?.verification?.retrospective && typeof phases.verification.retrospective === 'object'
        ? phases.verification.retrospective
        : null;
    const preventions = retro && retro.noIssues !== true ? asStringList(retro.prevention) : [];
    const hasStructured = Boolean(ds || rp || execSteps.length > 0 || accList.length > 0 || preventions.length > 0);
    if (!hasStructured)
        return null;
    const keyResults = [
        ...asStringList(ds?.keyResults),
        ...asStringList(rp?.keyResults),
    ];
    const rawConclusion = keyResults.slice(0, 2).join('；')
        || clipText(ds?.conclusion ?? ds?.summary ?? rp?.conclusion ?? rp?.summary ?? stripEvidenceMarkers(row.summary), 110);
    const conclusion = clipText(rawConclusion, 110);
    const reasoningSteps = execSteps.slice(0, 2).map((step) => clipText(step, 45)).filter(Boolean);
    const infoList = [
        ...asStringList(ds?.keyInfo),
        ...asStringList(ds?.importantInfo),
        ...asStringList(rp?.keyInfo),
        ...asStringList(rp?.importantInfo),
    ];
    const verifiedFacts = (infoList.length > 0
        ? infoList.slice(0, 2).map((v) => clipText(v, 55))
        : accList.slice(0, 2).map((a) => clipText(`${String(a.criterion ?? '')}:${String(a.evidence ?? '')}`, 55))).filter(Boolean);
    const artifacts = (Array.isArray(row.artifacts) ? row.artifacts : [])
        .filter((a) => a && a.exists !== false && typeof a.ref === 'string' && a.ref.trim())
        .map((a) => String(a.ref).trim())
        .slice(0, 3);
    const guardrail = preventions.length > 0 ? clipText(preventions[0], 60) : '';
    const segs = [];
    if (conclusion)
        segs.push(`Conclusion:${conclusion}`);
    if (reasoningSteps.length > 0)
        segs.push(`Chain:${reasoningSteps.join('→')}`);
    if (verifiedFacts.length > 0)
        segs.push(`Certificate:${verifiedFacts.join('；')}`);
    if (guardrail)
        segs.push(`Anti-pit:${guardrail}`);
    const text = clipText(segs.join('｜'), 240);
    if (!text)
        return null;
    return {
        id: String(row.subtaskId ?? subtask?.id ?? ''),
        title: String(row.title ?? subtask?.title ?? ''),
        conclusion,
        reasoningSteps,
        verifiedFacts,
        artifacts,
        guardrail,
        text,
    };
}
/**
 * [3.5.0] upstream MACoT collaborative chain synthesis + Triplet indirect redundancy pruning:
 *  - Arrange upstreamdependency in causal order and help downstream establish the correct order relationship first;
 *  - Redundant ancestors (unique file products without direct connection) that have been transmitted through the intermediary are compressed into a 1-line Triplet pointer to eliminate duplicate artifacts;
 *  - Directly connected upstream with structured products is compressed into a ≤240-word `[MACoT]` capsule, replacing the 800-word redundant journal;
 *  - Old test fixture with only plain text summary left as is, 0 broken.
 */
export function synthesizeMacotUpstreamChain(plan, subtaskId, dependencyResults, statuses, analysisInput) {
    const results = Array.isArray(dependencyResults) ? [...dependencyResults] : [];
    if (!plan || !subtaskId || results.length === 0) {
        return { results, prunedIds: [], capsuleIds: [] };
    }
    const analysis = analysisInput ?? analyzeCausalOrderTriplets(plan);
    const ordered = [...results].sort((a, b) => {
        const ra = analysis.nodes[String(a?.id ?? '')]?.causalRank ?? 9999;
        const rb = analysis.nodes[String(b?.id ?? '')]?.causalRank ?? 9999;
        return ra - rb;
    });
    const doneIds = new Set(ordered
        .filter((item) => item && item.status === 'done' && typeof item.id === 'string')
        .map((item) => String(item.id)));
    const shortcutByFrom = new Map();
    if (ordered.length >= 2) {
        for (const sc of analysis.indirectShortcuts) {
            if (sc.to !== subtaskId || sc.preservedDirectArtifact)
                continue;
            if (!sc.via.some((m) => doneIds.has(m)))
                continue;
            shortcutByFrom.set(sc.from, sc);
        }
    }
    const statusById = new Map();
    if (Array.isArray(statuses)) {
        for (const s of statuses) {
            if (s && typeof s.subtaskId === 'string')
                statusById.set(s.subtaskId, s);
        }
    }
    const prunedIds = [];
    const capsuleIds = [];
    const out = ordered.map((item) => {
        const id = String(item?.id ?? '');
        if (item?.status !== 'done')
            return item;
        const shortcut = shortcutByFrom.get(id);
        if (shortcut) {
            const activeVia = shortcut.via.filter((m) => doneIds.has(m));
            if (activeVia.length > 0) {
                prunedIds.push(id);
                // When pruning [3.5.3] to save token, if the ancestor carries key anti-pit constraints and has not been repeated by the intermediary, it will still be transparently transmitted in a single sentence of ≤50 words to prevent distortion.
                const ancestorCapsule = extractMacotCapsule(statusById.get(id) ?? item);
                const ancestorGuard = ancestorCapsule?.guardrail ? clipText(ancestorCapsule.guardrail, 50) : '';
                const viaCoveredGuard = ancestorGuard !== '' && activeVia.some((m) => {
                    const viaRow = statusById.get(m);
                    const viaCapsule = viaRow ? extractMacotCapsule(viaRow) : null;
                    return Boolean(viaCapsule?.text && viaCapsule.text.includes(ancestorGuard.slice(0, 12)));
                });
                const guardSuffix = ancestorGuard && !viaCoveredGuard ? `｜Inheritance to prevent pitfalls:${ancestorGuard}` : '';
                return {
                    ...item,
                    summary: `mediated by causal sequence ${activeVia.join('、')} Absorb (Triplet passes pruning province token; check status. for details as needed.${id}）${guardSuffix}`,
                    artifacts: [],
                };
            }
        }
        const capsule = (item.macotCapsule && typeof item.macotCapsule.text === 'string')
            ? item.macotCapsule
            : extractMacotCapsule(statusById.get(id) ?? item);
        if (capsule) {
            capsuleIds.push(id);
            const nextArtifacts = Array.isArray(item.artifacts) && item.artifacts.length > 0
                ? item.artifacts
                : capsule.artifacts;
            return {
                ...item,
                summary: `[MACoT] ${capsule.text}`,
                artifacts: nextArtifacts,
            };
        }
        return item;
    });
    return { results: out, prunedIds, capsuleIds };
}
/**
 * [3.5.0] is the final result message synthesized in causal order into a compact summary of each department delivery chain (≤maxChars words):
 * Directly extract `departmentSummary.keyResults` / `report.keyResults` + key steps and product paths,
 * Let main agent be integrated and delivered at a glance, eliminating the need to read the detailed text of each sub-session.
 */
export function synthesizeMacotDeliveryChain(planOrStatuses, statusesInput, analysisInput, maxChars = 2200) {
    const isStatusArray = Array.isArray(planOrStatuses);
    const plan = isStatusArray ? null : planOrStatuses;
    const statuses = isStatusArray ? planOrStatuses : (Array.isArray(statusesInput) ? statusesInput : []);
    if (statuses.length === 0)
        return [];
    const analysis = analysisInput ?? (plan ? analyzeCausalOrderTriplets(plan) : null);
    const doneRows = statuses.filter((row) => row && row.status === 'done');
    if (analysis && analysis.nodeCount > 0) {
        doneRows.sort((a, b) => {
            const ra = analysis.nodes[String(a?.subtaskId ?? '')]?.causalRank ?? 9999;
            const rb = analysis.nodes[String(b?.subtaskId ?? '')]?.causalRank ?? 9999;
            return ra - rb;
        });
    }
    const lines = [];
    let budget = Math.max(200, maxChars);
    for (const row of doneRows) {
        const sid = String(row.subtaskId ?? '');
        const capsule = extractMacotCapsule(row);
        const fallbackSummary = stripEvidenceMarkers(String(row.summary ?? ''));
        const conclusion = capsule?.conclusion || clipText(fallbackSummary, 140);
        const stepsTag = capsule && capsule.reasoningSteps.length > 0
            ? `Steps:${clipText(capsule.reasoningSteps.join('→'), 60)}`
            : '';
        const artifacts = (Array.isArray(row.artifacts) ? row.artifacts : [])
            .filter((a) => a && a.exists !== false && typeof a.ref === 'string' && a.ref.trim() !== '')
            .map((a) => String(a.ref).trim())
            .slice(0, 3);
        const parts = [
            `- ${sid}${row.title ? ` ${clipText(String(row.title), 40)}` : ''}`,
            conclusion ? `Conclusion:${clipText(conclusion, 140)}` : '',
            stepsTag,
            artifacts.length > 0 ? `Products:${artifacts.join('、')}` : '',
        ].filter(Boolean);
        const line = parts.join('｜');
        if (line.length <= budget) {
            lines.push(line);
            budget -= line.length + 1;
        }
        else if (lines.length < 2) {
            lines.push(clipText(line, Math.max(80, budget)));
            break;
        }
        else {
            break;
        }
    }
    return lines;
}
/**
 * [3.5.0] causal order bottleneck priority scheduling: the bottleneck with downstream blocking chain (outDegree>0 or descendants is not empty) starts first,
 * Purely parallel leaf nodes (edgeCount===0 or no downstream) strictly maintain the original declaration order to avoid breaking the equal weight test expectation.
 */
export function orderReadySubtasksByCausalOrder(plan, ready, analysisInput) {
    if (!Array.isArray(ready) || ready.length <= 1)
        return Array.isArray(ready) ? [...ready] : [];
    const analysis = analysisInput ?? analyzeCausalOrderTriplets(plan);
    if (analysis.nodeCount < 2 || analysis.edgeCount === 0)
        return [...ready];
    return ready
        .map((item, idx) => {
        const node = analysis.nodes[String(item?.id ?? '')];
        const unlockPriority = node?.unlockWeight ?? 0;
        return { item, idx, node, unlockPriority };
    })
        .sort((a, b) => {
        if (b.unlockPriority !== a.unlockPriority)
            return b.unlockPriority - a.unlockPriority;
        const oa = a.node?.outDegree ?? 0;
        const ob = b.node?.outDegree ?? 0;
        if (ob !== oa)
            return ob - oa;
        const ra = a.node?.causalRank ?? a.idx;
        const rb = b.node?.causalRank ?? b.idx;
        return ra - rb;
    })
        .map((row) => row.item);
}
/**
 * [3.5.0] generates MACoT dynamic tail execution guidance (≤210 words) with "moderate reflection cap" for key causal roles:
 *  - Emphasis is placed on incremental advancement directly on the upstream MACoT chain and a moderate 1 fixed-point review to conclude, and lengthy idle thinking is strictly prohibited;
 *  - Single task and isolated unconnected edge leaf nodes return an empty string (0 byte overhead); only the dynamic tail is written, and the static KV prefix is never destroyed.
 */
export function renderMacotExecutionGuidance(analysis, subtaskId) {
    if (!analysis || analysis.nodeCount < 2 || !subtaskId)
        return '';
    const node = analysis.nodes[subtaskId];
    if (!node)
        return '';
    const isConvergence = node.inDegree >= 2;
    const isFanoutRoot = node.outDegree >= 2;
    const isMediator = node.inDegree >= 1 && node.outDegree >= 1;
    if (!isConvergence && !isFanoutRoot && !isMediator)
        return '';
    const parents = node.parents.slice(0, 4).join('、');
    const children = node.children.slice(0, 4).join('、');
    if (isConvergence && isFanoutRoot) {
        return `【Causal-Order/MACoT｜Causal-Order/MACoT${node.causalRank}/${analysis.nodeCount}·Meet${parents}→${node.id}→${children})] Directly reuse the upstream MACoT collaboration chain to advance and freeze this layer of contracts; the upper limit for moderate reflection: only one fixed-point ruling on cross-branch conflicts will be made before submission, and repeated self-doubts and idling of the thinking chain are strictly prohibited.`;
    }
    if (isConvergence) {
        return `【Causal-Order/MACoT｜Convergence of multiple branches (order${node.causalRank}/${analysis.nodeCount}←${parents})] Directly reuse the upstream MACoT chain for advancement; the upper limit of moderate reflection: only one cross-branch caliber/factual fixed-point verification will be done before submission. Conflicts will be subject to a hard evidence ruling, and lengthy circular reflections are prohibited.`;
    }
    if (isFanoutRoot) {
        return `【Causal-Order/MACoT｜The total source of cause and effect (Order)${node.causalRank}/${analysis.nodeCount}→${children})】Your definition determines downstream ${node.outDegree} Branch line: Freeze the core caliber, data structure and path at a time for direct reuse by the downstream MACoT chain; Moderate reflection upper limit: Only one boundary self-check is performed before handing in, and idling is prohibited.`;
    }
    return `【Causal-Order/MACoT｜Causal Intermediary(Order${node.causalRank}/${analysis.nodeCount}·${parents}→${node.id}→${children})] Stand directly on the upstream MACoT chain and advance incrementally, without recalculating the certified steps; the upper limit of moderate reflection: only one self-check of integrity is performed before handing in, and the precise path and value required by downstream are retained.`;
}
export function compactCausalMacotAudit(analysis, meta = {}) {
    const analysisPruned = analysis.indirectShortcuts.filter((s) => !s.preservedDirectArtifact).length;
    const totalPruned = analysisPruned + Math.max(0, Number(meta.extraPrunedShortcuts ?? 0) || 0);
    return {
        version: 1,
        engine: 'causal-order-macot',
        nodeCount: analysis.nodeCount,
        edgeCount: analysis.edgeCount,
        minimalEdgeCount: analysis.minimalEdgeCount,
        maxDepth: analysis.maxDepth,
        causalOrder: [...analysis.causalOrder],
        criticalPath: [...analysis.criticalPath],
        fanoutRoots: [...analysis.fanoutRoots],
        mediators: [...analysis.mediators],
        convergences: [...analysis.convergences],
        prunedShortcuts: totalPruned,
        implicitGaps: analysis.implicitGaps.length,
        tripletEntropyScore: analysis.tripletEntropyScore,
        tripletPrompted: Boolean(meta.tripletPrompted),
        tripletPatchApplied: Boolean(meta.tripletPatchApplied),
        reorderedToCausalOrder: Boolean(meta.reorderedToCausalOrder),
        wiredPaths: Math.max(0, Number(meta.wiredPaths ?? 0) || 0),
        effortCalibrations: Math.max(0, Number(meta.effortCalibrations ?? 0) || 0),
    };
}
export function renderCausalMacotSummary(audit) {
    if (!audit || typeof audit !== 'object')
        return '';
    const nodeCount = Number(audit.nodeCount ?? 0);
    if (!Number.isFinite(nodeCount) || nodeCount < 2)
        return '';
    const edgeCount = Number(audit.edgeCount ?? 0);
    const pruned = Number(audit.prunedShortcuts ?? 0);
    const order = Array.isArray(audit.causalOrder) && audit.causalOrder.length > 0
        ? `${audit.causalOrder.slice(0, 6).join('≺')}${audit.causalOrder.length > 6 ? '…' : ''}`
        : '—';
    const rCount = Array.isArray(audit.fanoutRoots) ? audit.fanoutRoots.length : 0;
    const mCount = Array.isArray(audit.mediators) ? audit.mediators.length : 0;
    const cCount = Array.isArray(audit.convergences) ? audit.convergences.length : 0;
    const reorderTag = audit.reorderedToCausalOrder ? '｜Automatic causal rearrangement' : '';
    const wiredTag = Number(audit.wiredPaths ?? 0) > 0 ? `｜Automatic thread replenishment ${Number(audit.wiredPaths)}` : '';
    const effTag = Number(audit.effortCalibrations ?? 0) > 0 ? `|tier calibration ${Number(audit.effortCalibrations)}` : '';
    const tripletTag = audit.tripletPrompted
        ? (audit.tripletPatchApplied ? '｜TripletMicropatch has taken effect' : '｜Triplet verification passed')
        : '';
    return `Causal-Order/MACoT：${nodeCount} node/${edgeCount} Edge (Triplet streamlined ${pruned} indirect redundancy)｜causal order ${order}｜Source ${rCount}·Intermediary ${mCount}·Meet ${cCount}${reorderTag}${wiredTag}${effTag}${tripletTag}`;
}

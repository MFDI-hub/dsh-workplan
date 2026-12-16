/**
 * Department capability catalog (T10 / M2).
 *
 * Before 1.12.0 a department was nothing but a `{zh, en}` label: the planner
 * prompt listed twelve names and `validatePlan` only checked that the value was
 * one of the twelve keys. Nothing described what a department is responsible
 * for, what it produces, or which task vocabulary belongs to it — so "departmentdistribution
 * "Whether it deviates" was not a question the code could answer.
 *
 * This module is the single source of truth for that missing semantic layer:
 *
 *   - `responsibilities` — what the department owns (used by the planner prompt
 *     and by the child-agent prompt, so a department actually changes execution);
 *   - `outputs` — the typical deliverables (used to explain a match);
 *   - `keywords` — the vocabulary that identifies the department's work. These
 *     are deliberately concrete nouns/verbs, not generic words, because the
 *     matcher must be explainable and must not fire on every task.
 *
 * The catalog is pure data: no model call, no I/O, no configuration. That keeps
 * the audit deterministic and testable, which is exactly what the acceptance
 * criterion ("The allocation reason is traceable and rerunable") requires.
 *
 * Important boundary: a match is *evidence*, not authority. The model still
 * chooses the department. The runtime only uses this catalog to detect a
 * contradiction that is strong enough to be worth a retry (e.g. a picture-book
 * task growing a penetration-testing subtask).
 */
/**
 * [2.1.5] Expert-persona standard: personnel who receive assigned work are top
 * global experts in their field, not ordinary department staff.
 *
 * Single source of truth for the persona, consumed by the planner prompt (how
 * the planner must staff and grade a subtask) and by the child-agent prompt
 * (how the executing agent must hold itself). Keeping it here means both
 * prompts cannot drift apart — the same rule the 1.12.0 catalogue applies to
 * responsibilities.
 */
export const DEPARTMENT_EXPERT_STANDARD = Object.freeze({
    /** Shown to the planner: who receives each assignment and how to grade it. */
    planner: 'The executors of each department are top leaders from relevant fields around the world in the department (not ordinary people):'
        + 'When assigning, fill in the role according to the expert positioning. When accepting, the root cause, evidence and reviewability are required according to the expert level.',
    /** Shown to the executing child agent: the persona it must act as. */
    child: 'You represent the world\'s top level in this field: first grasp the root cause and the overall situation, and the conclusion must be reviewable, withstand peer review, and leave no shallow patches.',
});
/**
 * Twelve departments, same ids and labels as `DEPARTMENTS` in plan.ts.
 * A unit test asserts the two tables never drift.
 */
export const DEPARTMENT_CAPABILITIES = Object.freeze([
    {
        id: 'engineering',
        zh: 'Engineering R&D',
        en: 'Engineering',
        responsibilities: ['Code implementation and defect fix', 'Building, compiling and static checking', 'Patch application and regression use case'],
        outputs: ['code or patch', 'Build product', 'regressiontest results'],
        keywords: [
            'code', 'realize', 'Repair', 'patch', 'patch', 'rebase', 'Build', 'compile', 'Refactor',
            'function', 'interface', 'module', 'dependency', 'Submit', 'merge', 'branch', 'bug', 'tsc', 'Unit test',
        ],
    },
    {
        id: 'research',
        zh: 'research analysis',
        en: 'Research',
        responsibilities: ['Research and root cause analysis', 'evidence collection and cross-checking', 'Conclusion evaluation and plan comparison'],
        outputs: ['diagnostics report', 'evidenceindex', 'Analysis and Conclusion'],
        keywords: [
            'Research', 'Research', 'analysis', 'diagnostics', 'evidence', 'Assessment', 'root cause', 'audit', 'Contrast',
            'hypothesis', 'comb', 'read', 'troubleshooting', 'Qualitative', 'Judgment', 'Walkthrough',
        ],
    },
    {
        id: 'design',
        zh: 'design',
        en: 'Design',
        responsibilities: ['Interaction and information architecture design', 'Vision, layout and style', 'Prototype and usability verification'],
        outputs: ['Design draft or prototype', 'Interactive instructions', 'visual norms'],
        keywords: [
            'design', 'interaction', 'Vision', 'Layout', 'prototype', 'style', 'color matching', 'UI', 'UX',
            'screenshot', 'red circle', 'collapse', 'Expand', 'Collapse', 'Click', 'button', 'Page', 'component', 'rendering',
        ],
    },
    {
        id: 'product',
        zh: 'Products',
        en: 'Product',
        responsibilities: ['Requirements clarification and scoping', 'Priorities and trade-offs', 'acceptance criteria and user issues'],
        outputs: ['Demand order', 'acceptance criteria', 'decision question sheet'],
        keywords: [
            'demand', 'scope', 'priority', 'acceptance criteria', 'Products', 'decision making', 'User issues', 'Plan',
            'trade-off', 'border', 'Schedule', 'target',
        ],
    },
    {
        id: 'data',
        zh: 'data',
        en: 'Data',
        responsibilities: ['data collection and cleaning', 'Indicator definition and statistics', 'Data sets and reproducibility'],
        outputs: ['Dataset', 'Indicator table', 'Statistics script'],
        keywords: [
            'data', 'indicator', 'Statistics', 'Collect', 'Clean', 'CSV', 'Quotes', 'backtest', 'Quantify',
            'Dataset', 'sample', 'Caliber', 'weight', 'Yield',
        ],
    },
    {
        id: 'qa',
        zh: 'Quality verification',
        en: 'QA',
        responsibilities: ['test design and implementation', 'regression and acceptanceevidence', 'defectReproduction and Qualitygate'],
        outputs: ['test report', 'use case set', 'defectList'],
        keywords: [
            'test', 'use case', 'regression', 'acceptance', 'Recurrence', 'defect', 'quality', 'assert',
            'pass rate', 'gate', 'npm test', 'fail', 'end-to-end', 'deduction', 'drill',
        ],
    },
    {
        id: 'security',
        zh: 'safe',
        en: 'Security',
        responsibilities: ['security audit and threat modeling', 'Vulnerabilities and unauthorized verification', 'Key and permission hardening'],
        outputs: ['security report', 'Vulnerability list', 'Reinforcement suggestions'],
        keywords: [
            'safe', 'loopholes', 'penetration', 'attack', 'ultra vires', 'permission', 'key', 'Encryption',
            'Threat', 'Reinforcement', 'Audit log',
            // [P0-1 recall] Naming an evaluation standard (ISO/IEC 15408 = CC) is a
            // security ask the catalog could not see: MS2 T05-05 was planned without
            // any security subtask.
            'ISO', '15408', 'CC', 'equal protection', 'security assessment',
        ],
    },
    {
        id: 'devops',
        zh: 'Operation and maintenance',
        en: 'DevOps',
        responsibilities: ['Build release and product management', 'Pipeline and deployment', 'Monitoring and rollback'],
        outputs: ['releaseRecord', 'Pipelineconfiguration', 'Rollback scenario'],
        keywords: [
            'release', 'deploy', 'Go online', 'CI', 'assembly line', 'Monitor', 'rollback', 'mirror', 'Products',
            'npm', 'registry', 'tag', 'release', 'publish', 'index source',
            // [P0-1 recall] Release nouns: the Chinese word for a release tag was
            // missing entirely, so MS2 T05-06 ("tag v1.5.1") named devops work
            // the catalog could not see.
            'label', 'Tag', 'Release', 'Tag',
        ],
    },
    {
        id: 'writing',
        zh: 'documentationWriting',
        en: 'Writing',
        responsibilities: ['documentation and report writing', 'Structure, phrasing and layout', 'version description and external copywriting'],
        outputs: ['documentation or report', 'README or CHANGELOG', 'Explanation to the outside world'],
        keywords: [
            'documentation', 'report', 'Description', 'writing', 'polish', 'README', 'CHANGELOG',
            'Typesetting', 'phrasing', 'Summary', 'Change description', 'Reconciliation', 'comparison table', 'acceptance table',
        ],
    },
    {
        id: 'operations',
        zh: 'Operation',
        en: 'Operations',
        responsibilities: ['Operation plan and event planning', 'User growth and channels', 'Customer service and retention'],
        outputs: ['Operation plan', 'Activityplan', 'Channel analysis'],
        keywords: ['Operation', 'Activities', 'growth', 'channel', 'customer service', 'retain', 'Recruit', 'Convert'],
    },
    {
        id: 'legal',
        zh: 'Legal compliance',
        en: 'Legal',
        responsibilities: ['Contracts and Termsreview', 'Copyright, Licensing and Compliance', 'Privacy and authorization risks'],
        outputs: ['Legal advice', 'Contract terms', 'Compliance Checklist'],
        // [P0-2 recall] An evaluation/certification standard is a compliance claim,
        // not just a security one: MS2 T05-05 named "ISO/IEC 15408 (CC) International Standard"
        // and got legal as a single incidental hit. These add the standard-level
        // wording only — no single CJK character, so a lone Chinese character still matches nothing.
        //
        // No ordered pair here on purpose: 'International...standard' was tried and removed because it
        // fires on the same span as the existing 'international standard' ("Refer to international standards for typesetting"
        // went from 1 hit to 2 and crossed REQUIRED_DEPARTMENT_MIN_HITS). T05-05 still
        // hits 5 keywords without it.
        keywords: [
            'legal affairs', 'contract', 'Copyright', 'permission', 'Compliance', 'Terms', 'law', 'Privacy', 'authorization', 'infringement', 'international standards',
            'ISO/IEC 15408', '15408', 'ISO/IEC', 'ISO standard', 'CC standards',
            // [P0-4 recall] T05-12 "Will it steal files and data from users' computers and mobile terminals?" is a
            // privacy/authorisation claim and matched nothing: the list had privacy/authorization but
            // not the verbs a user actually writes. These are plain words, so the
            // intrusion guard keeps legal out of unrelated plans.
            // "Leak" alone would also fire on "memoryLeak" (a memory leak is engineering,
            // not legal); "information leakage" keeps the privacy sense and the keyword count at 22.
            'steal', 'information leakage', 'personal information', 'Data security', 'privacy risk', 'mobile terminal',
        ],
    },
    {
        id: 'finance',
        zh: 'Finance',
        en: 'Finance',
        responsibilities: ['Budgeting and Costing', 'Settlement and Fund Management', 'Financial Compliance and Credentials'],
        outputs: ['budget table', 'cost accounting', 'settlement record'],
        keywords: ['Finance', 'budget', 'Cost', 'Settlement', 'invoice', 'reimbursement', 'funds', 'profit', 'cash flow'],
    },
]);
/** Departments whose domain keywords are strong enough to detect intrusion. */
export const DEPARTMENT_INTRUSION_GUARDED = Object.freeze([
    'security',
    'legal',
    'finance',
    'operations',
]);
const CAPABILITY_MAP = Object.freeze(Object.fromEntries(DEPARTMENT_CAPABILITIES.map((entry) => [entry.id, entry])));
export const DEPARTMENT_CAPABILITY_IDS = Object.freeze(DEPARTMENT_CAPABILITIES.map((entry) => entry.id));
export function departmentCapability(id) {
    if (typeof id !== 'string')
        return null;
    return CAPABILITY_MAP[id] ?? null;
}
/** Max characters allowed between the two halves of an ordered-pair keyword. */
const KEYWORD_PAIR_MAX_GAP = 12;
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
/**
 * Keyword match that understands the difference between a CJK substring and a
 * short ASCII token. `ui` must not match inside `build`; `rebase` may match
 * inside `rebased` because that is still the same concept.
 */
export function keywordHit(text, keyword) {
    if (typeof text !== 'string' || typeof keyword !== 'string')
        return false;
    const haystack = text.toLowerCase();
    const needle = keyword.trim().toLowerCase();
    if (!needle)
        return false;
    // Ordered pair ("tag..."): CJK inserts objects between verb and noun, so a
    // substring match cannot see "tag v1.5.1". Both parts must occur in
    // order and within a short window, otherwise it is not the same sentence.
    if (needle.includes('…')) {
        const parts = needle.split('…').filter(Boolean);
        if (parts.length < 2)
            return false;
        let from = 0;
        for (const [index, part] of parts.entries()) {
            const at = haystack.indexOf(part, from);
            if (at < 0)
                return false;
            if (index > 0 && at - from > KEYWORD_PAIR_MAX_GAP)
                return false;
            from = at + part.length;
        }
        return true;
    }
    if (/^[a-z0-9+#./-]+$/.test(needle) && needle.length <= 3) {
        return new RegExp(`(^|[^a-z0-9])${escapeRegExp(needle)}([^a-z0-9]|$)`).test(haystack);
    }
    return haystack.includes(needle);
}
/** All catalog keywords of one department that occur in `text`, in catalog order. */
export function matchDepartmentKeywords(text, departmentId) {
    const capability = departmentCapability(departmentId);
    if (!capability)
        return [];
    return capability.keywords.filter((keyword) => keywordHit(text, keyword));
}
/**
 * Rank every department against one piece of text.
 *
 * The score is the number of distinct catalog keywords found. It is a
 * deliberately simple, explainable number: every point maps to a keyword the
 * reader can see in the output. No weights are hidden.
 */
export function scoreDepartments(text) {
    return DEPARTMENT_CAPABILITIES
        .map((capability) => {
        const matched = capability.keywords.filter((keyword) => keywordHit(text, keyword));
        return {
            id: capability.id,
            zh: capability.zh,
            en: capability.en,
            score: matched.length,
            matched,
        };
    })
        .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

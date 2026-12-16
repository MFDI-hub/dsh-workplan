/**
 * The **unique write path** for [1.9.2] `superseded` (responsibility has been transferred).
 *
 * Source of the rules (documentation, the full text will not be repeated in this document):
 * - `_rerun_20261101/GATE_rule_design.md` §6.1 (Field schema: tool input parameter vs
 *   runtime storage), §6.2 (V1–V8 verification and failure code), §7.2 (requirements for migrating evidence),
 *   §7.4 (idempotent/undo/batch/unchanged on failure).
 * - `docs/postmortem-1.8.7-20261031.md` §16 "remnant: superseded write path".
 *
 * Why do we need this file: 1.9.0/1.9.1 only does the reading side (replay reading
 * `cancel.disposition === 'superseded'`, present coverage chain determination, dispatch
 * `PLAN_SUPERSEDED`), the write side does not exist at all. Any "change it on the spot record.phase"
 * Shortcuts will cause live and replay to bifurcate - UI says it is replaced, and after restarting it says unfinished/completed Cancel,
 * This is exactly the kind of bypass that we want to prevent. Therefore writes are only allowed through this module:
 *
 *   1. First do full verification of V1–V8 (any failure: return `ok:false` + `SUPERSEDE_*` code,
 *      **No changes to memory, no log writing**);
 *   2. Compute `coverage` and `digest` by runtime (the model can only give mapping intentions and cannot self-report
 *      count/summary);
 *   3. Use `buildCancelMessage(..., {disposition:'superseded' })` - the only one in the world
 *      Assembling `workplan-cancel` envelope function - writing durable records;
 *   4. Only after the append is successful, the memory record is translated into `phase='superseded'`.
 *
 * Semantic boundary (must be stated clearly): What runtime can test is the machine fact (existence, timing, etc.) on the side of plan
 * status, structured evidence, acceptance, product); "the two tasks are semantically equivalent" is a human judgment and can only
 * Carried by User Message Acknowledgment (V8). This is not the implementation of defect, but the structural nature of RC-2 (self-certifying closed loop)
 * Line of defense.
 */
import { appendUserMessage, buildCancelMessage, derivePlanSnapshot, flattenSubtasks, isRecord, isTerminalPhase, messageText, parseWorkplanMessage, truncate, } from './plan.js';
import { withMappingDigest } from './supersede-digest.js';
/** Failure code for V1–V8. External contracts: tool results, test and audit logs are asserted literally. */
export const SUPERSEDE_CODES = {
    TARGET_UNKNOWN: 'SUPERSEDE_TARGET_UNKNOWN',
    ORDER_INVALID: 'SUPERSEDE_ORDER_INVALID',
    SOURCE_NOT_CANCELLED: 'SUPERSEDE_SOURCE_NOT_CANCELLED',
    SOURCE_DONE: 'SUPERSEDE_SOURCE_DONE',
    /** Design §7.1: Empty plan is not a delivery object and cannot be superseded (U6). */
    SOURCE_EMPTY: 'SUPERSEDE_SOURCE_EMPTY',
    MAPPING_INCOMPLETE: 'SUPERSEDE_MAPPING_INCOMPLETE',
    TARGET_ITEM_UNKNOWN: 'SUPERSEDE_TARGET_ITEM_UNKNOWN',
    EVIDENCE_GAP: 'SUPERSEDE_EVIDENCE_GAP',
    TARGET_TERMINAL: 'SUPERSEDE_TARGET_TERMINAL',
    NOT_CONFIRMED: 'SUPERSEDE_NOT_CONFIRMED',
    /** Envelope construction failed (including digest that cannot be recalculated): fail-closed, no log is written. */
    WRITE_FAILED: 'SUPERSEDE_WRITE_FAILED',
};
/** The confirmation words of V8 are taken verbatim from the rule design §6.2; negative leading words ("disagree", "disconfirm", "cannot", etc.) must be excluded. */
const CONFIRMATION_WORDS = /Confirm|Agree|OK|Click here to execute/u;
const NEGATED_CONFIRMATION = /(?:No|Don't|Don't|Never|Not|Not really|Not yet|No|No|reject|object)\s*(?:Confirm|Agree|OK|Click here to execute)/u;
/** The upper limit of mapping: plan has a maximum of 15 items, leaving an audit margin to prevent abnormal input from exploding the log. */
const MAX_MAPPING_ENTRIES = 100;
function messageOf(event) {
    return event?.data?.message ?? event?.data;
}
/** The position where plan is defined in the session log; if not found, returns -1 (input of V2, fail-closed). */
export function planDefinitionSeq(session, planId) {
    if (!planId || typeof session?.eventAt !== 'function')
        return -1;
    for (let i = 0; i < session.seq; i += 1) {
        let event;
        try {
            event = session.eventAt(i);
        }
        catch {
            continue;
        }
        if (!event || event.type !== 'user/message')
            continue;
        const plan = parseWorkplanMessage(messageOf(event))?.plan;
        if (plan && String(plan.planId ?? '') === planId)
            return i;
    }
    return -1;
}
/**
 * V8: **real user messages** (non-tool results, non-plugin notifications) in this session must contain both source and reception
 * Two planIds, including confirmation words; returns the seq of the message (unconfirmed returns -1).
 *
 * Only recognize messages where `role==='user'` and `source.kind` is `user` or omitted: messages written by the plugin itself
 * plan/result/cancel/update notifications are also role user, but contain `source.kind`, which must be excluded.
 * Otherwise, "two planIds appearing in the text of plan at the same time" will be mistaken for user confirmation.
 */
export function confirmationSeq(session, sourcePlanId, successorPlanId) {
    if (!sourcePlanId || !successorPlanId || typeof session?.eventAt !== 'function')
        return -1;
    for (let i = session.seq - 1; i >= 0; i -= 1) {
        let event;
        try {
            event = session.eventAt(i);
        }
        catch {
            continue;
        }
        if (!event || event.type !== 'user/message')
            continue;
        const message = messageOf(event);
        if (!message || message.role !== 'user')
            continue;
        const kind = message.source?.kind;
        if (kind !== undefined && kind !== 'user')
            continue;
        const text = messageText(message);
        if (!text || !text.includes(sourcePlanId) || !text.includes(successorPlanId))
            continue;
        if (NEGATED_CONFIRMATION.test(text))
            continue;
        if (CONFIRMATION_WORDS.test(text))
            return i;
    }
    return -1;
}
function definedSubtasks(plan) {
    try {
        /*
         * The [3.2.7] replanned dead line (subtask.supersededAt has a value) is not "subtask defined":
         * The old implementation counts them together, so the denominator of migration mapping and coverage is inflated, and migration will be forced
         * Scraping up goals for a dead end that will never be performed again.
         */
        return flattenSubtasks(plan)
            .map((entry) => entry.subtask)
            .filter((subtask) => !subtask?.supersededAt);
    }
    catch {
        return [];
    }
}
/**
 * V6: Accept the machine fact gap of a certain target item in plan (empty array = passed).
 *
 * The criteria are taken verbatim from the rule design §6.2: `status==='done'` ∧ `verification==='structured'`
 * ∧ `acceptance` is not empty and item-by-item `result==='pass'` ∧ `missingArtifacts` is empty ∧
 * Declare the product `exists!==false`.
 */
export function mappedEvidenceGaps(item) {
    const gaps = [];
    if (item?.status !== 'done')
        gaps.push(`The status is ${String(item?.status ?? 'Missing')}`);
    const verification = typeof item?.verification === 'string' ? item.verification : '';
    if (verification !== 'structured')
        gaps.push(`verification=${verification || 'Missing'}`);
    const acceptance = Array.isArray(item?.acceptance) ? item.acceptance : [];
    if (acceptance.length === 0)
        gaps.push('The acceptance item was not provided (acceptance is empty)');
    for (const entry of acceptance) {
        if (entry?.result !== 'pass') {
            gaps.push(`acceptance failed:${truncate(String(entry?.criterion ?? 'Unnamedacceptanceitem'), 60)}`);
        }
    }
    const missing = Array.isArray(item?.missingArtifacts) ? item.missingArtifacts.filter(Boolean) : [];
    if (missing.length > 0)
        gaps.push(`Missing declaration product:${missing.slice(0, 3).join('、')}`);
    const artifacts = Array.isArray(item?.artifacts) ? item.artifacts : [];
    for (const artifact of artifacts) {
        if (artifact?.exists === false) {
            gaps.push(`Declare that the product does not exist:${truncate(String(artifact?.ref ?? 'unnamed product'), 80)}`);
        }
    }
    return gaps;
}
/**
 * The only superseded write is function.
 *
 * The return value is directly the tool result (`ok/code/error/hint`). **Any failure branch will not write a log,
 * Do not change record** (§7.4 "no change if failed"); only V1-V8 all pass and append is successful.
 * Turn status. Idempotent: already superseded, calling again returns `ok:true, alreadySuperseded:true`,
 * No records are appended and the status is not changed.
 */
export function supersedePlanRecord(session, record, args, deps) {
    const planId = String(record?.plan?.planId ?? '');
    const snapshot = derivePlanSnapshot(record?.statuses ?? []);
    const stats = snapshot.stats;
    const deny = (code, detail, extra = {}) => ({
        ok: false,
        code,
        planId,
        phase: String(record?.phase ?? 'cancelled'),
        stats,
        error: detail,
        hint: 'The status has not changed: it is still canceled and not completed. Do not call present, do not claim to be "completed/final/delivered";'
            + 'After correcting the gap, call dsh_workplan_cancel({ disposition:"superseded", supersededBy:{...} }).',
        ...extra,
    });
    // §7.4 Idempotent: being replaced is the final state, and records cannot be appended by repeated calls.
    if (record?.phase === 'superseded' || record?.superseded === true) {
        return {
            ok: true,
            planId,
            phase: 'superseded',
            alreadySuperseded: true,
            supersededBy: record?.supersededBy ?? null,
            stats,
            hint: 'The plan has been superseded: this call is idempotent no-op (no records appended, no state changed). Being replaced does not equal completion.',
        };
    }
    // V3: The source plan must be canceled and not All done.
    if (record?.phase !== 'cancelled') {
        return deny(SUPERSEDE_CODES.SOURCE_NOT_CANCELLED, `Source plan ${planId} Currently ${String(record?.phase ?? 'unknown')}, not canceled: disable silent replacement of running/uncancelled plan`);
    }
    if (record?.cancelRecorded === false) {
        return deny(SUPERSEDE_CODES.SOURCE_NOT_CANCELLED, `Source plan ${planId} The Cancel record was not successfully downloaded (cancelRecorded=false): retryCancel first, and then consider overwriting the migration.`);
    }
    if (Number(stats.total) > 0 && Number(stats.done) === Number(stats.total)) {
        return deny(SUPERSEDE_CODES.SOURCE_DONE, `Source plan ${planId} Already ${stats.done}/${stats.total} All done: The completion state must not be replaced (should remain done and cannot be washed into superseded)`);
    }
    const sourceItems = definedSubtasks(record?.plan);
    if (sourceItems.length === 0) {
        return deny(SUPERSEDE_CODES.SOURCE_EMPTY, `Source plan ${planId} No subtask is defined: empty plan is not a delivery object and cannot be superseded`);
    }
    // Input parameters: Only "mapping intent" is accepted, and the count and summary are recalculated by runtime.
    const byInput = isRecord(args?.supersededBy) ? args.supersededBy : null;
    const successorPlanId = typeof byInput?.planId === 'string' ? byInput.planId.trim() : '';
    if (!successorPlanId) {
        return deny(SUPERSEDE_CODES.TARGET_UNKNOWN, 'Missing supersededBy.planId: Unable to specify take on plan');
    }
    if (!Array.isArray(byInput?.mapping)) {
        return deny(SUPERSEDE_CODES.MAPPING_INCOMPLETE, 'Missing supersededBy.mapping: the source→inheritance mapping and basis must be given item by item');
    }
    // V1: It inherits the existence of plan, is the real plan definition in the same session log, and defines subtask.
    const successor = deps.reconstruct(session, successorPlanId);
    if (!successor?.plan || String(successor.plan.planId ?? '') !== successorPlanId) {
        return deny(SUPERSEDE_CODES.TARGET_UNKNOWN, `Undertake plan ${successorPlanId} Does not exist in this session log`);
    }
    const successorItems = definedSubtasks(successor.plan);
    if (successorItems.length === 0) {
        return deny(SUPERSEDE_CODES.TARGET_UNKNOWN, `Undertake plan ${successorPlanId} No subtask is defined and cannot be used as an override for plan`);
    }
    // V2: The successor plan must be defined later than the source plan (to prevent historical plan from overwriting the current plan).
    const sourceSeq = planDefinitionSeq(session, planId);
    const successorSeq = planDefinitionSeq(session, successorPlanId);
    if (sourceSeq < 0 || successorSeq < 0) {
        return deny(SUPERSEDE_CODES.ORDER_INVALID, `Unable to locate plan definition in session log (source ${planId}=seq ${sourceSeq}, undertake ${successorPlanId}=seq ${successorSeq}）：`
            + 'The overwriting timing cannot be reviewed and is rejected as fail-closed.');
    }
    if (successorSeq <= sourceSeq) {
        return deny(SUPERSEDE_CODES.ORDER_INVALID, `Undertake plan ${successorPlanId} defined in seq ${successorSeq}, no later than source plan ${planId} seq ${sourceSeq}`);
    }
    // V7: The inherited plan must not be in the final state (cannot be overwritten by another canceled/superseded).
    if (isTerminalPhase(successor.phase)) {
        return deny(SUPERSEDE_CODES.TARGET_TERMINAL, `Undertake plan ${successorPlanId} Itself is the final state (${String(successor.phase)}): A terminated plan cannot be used to assume delivery responsibility`);
    }
    // V4: mapping.from exactly covers the source planAll definition subtask, once each, with no redundant items.
    const sourceIds = sourceItems.map((item) => String(item.id));
    const sourceIdSet = new Set(sourceIds);
    const successorIds = new Set(successorItems.map((item) => String(item.id)));
    const seen = new Map();
    const mappingProblems = [];
    const mapping = [];
    byInput.mapping.slice(0, MAX_MAPPING_ENTRIES).forEach((raw, index) => {
        if (!isRecord(raw)) {
            mappingProblems.push(`No. ${index + 1} item is not an object`);
            return;
        }
        const from = typeof raw.from === 'string' ? raw.from.trim() : '';
        const to = typeof raw.to === 'string' ? raw.to.trim() : '';
        const basis = typeof raw.basis === 'string' ? raw.basis.trim() : '';
        if (!from || !to) {
            mappingProblems.push(`No. ${index + 1} Item missing from/to`);
            return;
        }
        if (!basis)
            mappingProblems.push(`${from} Missing basis (override basis)`);
        if (!sourceIdSet.has(from)) {
            mappingProblems.push(`from=${from} Not the source plan ${planId} Definition of subtask`);
        }
        else if (seen.has(from)) {
            mappingProblems.push(`from=${from} Duplicate mapping`);
        }
        else {
            seen.set(from, 1);
        }
        mapping.push({ from, to, basis: truncate(basis, 500) });
    });
    if (byInput.mapping.length > MAX_MAPPING_ENTRIES) {
        mappingProblems.push(`Mapping items exceed ${MAX_MAPPING_ENTRIES} bar upper limit`);
    }
    const missingFrom = sourceIds.filter((id) => !seen.has(id));
    if (mappingProblems.length > 0 || missingFrom.length > 0) {
        return deny(SUPERSEDE_CODES.MAPPING_INCOMPLETE, 'Incomplete or illegal mapping: source planAll definitions subtask must be overridden item by item (once each)', {
            requiredCount: sourceIds.length,
            coveredCount: seen.size,
            missingFrom,
            problems: mappingProblems.slice(0, 20),
        });
    }
    // V5: Each mapping target must be the definition subtask of the undertaking plan.
    const unknownTargets = mapping.filter((entry) => !successorIds.has(entry.to)).map((entry) => entry.to);
    if (unknownTargets.length > 0) {
        return deny(SUPERSEDE_CODES.TARGET_ITEM_UNKNOWN, `Mapping target does not exist in undertaker plan ${successorPlanId}`, { unknownTargets: [...new Set(unknownTargets)].slice(0, 20) });
    }
    // V6: Item-by-item machine facts (done + structured + acceptance full pass + complete products).
    const successorStatus = new Map((Array.isArray(successor.statuses) ? successor.statuses : []).map((item) => [String(item?.subtaskId ?? ''), item]));
    const evidenceGaps = [];
    const normalizedMapping = mapping.map((entry) => {
        const item = successorStatus.get(entry.to);
        const gaps = mappedEvidenceGaps(item);
        if (gaps.length > 0)
            evidenceGaps.push(`${entry.from}→${entry.to}：${gaps.join('；')}`);
        return {
            ...entry,
            evidence: { status: 'done', verification: 'structured', acceptance: 'all-pass', artifacts: 'ok' },
        };
    });
    if (evidenceGaps.length > 0) {
        return deny(SUPERSEDE_CODES.EVIDENCE_GAP, `Undertake plan ${successorPlanId} There is a evidence gap in the mapping target: being replaced does not mean it is completed. If the gap is not filled up, migration will not be allowed.`, { gaps: evidenceGaps.slice(0, 20) });
    }
    // V8: User confirmation (real user message, containing both planId and confirmation word).
    const confirmedAtSeq = confirmationSeq(session, planId, successorPlanId);
    if (confirmedAtSeq < 0) {
        return deny(SUPERSEDE_CODES.NOT_CONFIRMED, `User confirmation not found: This session requires a user message that also contains ${planId} with ${successorPlanId}，`
            + 'And contains one of "confirm/agree/can/click here to execute"; the model readme does not count as confirmation.');
    }
    // runtime recalculates coverage and digest (models are not allowed to report themselves), and then writes durable records.
    const verifiedAt = Date.now();
    let supersededBy;
    try {
        supersededBy = withMappingDigest({
            planId: successorPlanId,
            requiredCount: sourceIds.length,
            coveredCount: normalizedMapping.length,
            coverage: normalizedMapping.length === sourceIds.length ? 'full' : 'partial',
            mapping: normalizedMapping,
            verifiedAt,
            verifiedBy: 'runtime-recompute',
            successorSeenAtSeq: successorSeq,
            confirmedAtSeq,
        });
    }
    catch (error) {
        return deny(SUPERSEDE_CODES.WRITE_FAILED, `Unable to calculate coverage summary:${error?.message ?? String(error)}`);
    }
    const reason = typeof args?.reason === 'string' && args.reason.trim()
        ? truncate(args.reason.trim(), 300)
        : 'Responsibility has been transferred to verifiable undertaking plan';
    let message;
    try {
        message = buildCancelMessage(planId, reason, {
            disposition: 'superseded',
            supersededAt: verifiedAt,
            supersededBy,
        });
    }
    catch (error) {
        return deny(SUPERSEDE_CODES.WRITE_FAILED, `Constructing the replacement record failed:${error?.message ?? String(error)}`);
    }
    try {
        appendUserMessage(session, message);
    }
    catch (error) {
        record.errors = [...(Array.isArray(record?.errors) ? record.errors : []),
            `Failed to write superseded record:${error instanceof Error ? error.message : String(error)}`].slice(-20);
        record.supersedeRecorded = false;
        return {
            ok: false,
            code: SUPERSEDE_CODES.WRITE_FAILED,
            planId,
            phase: String(record?.phase ?? 'cancelled'),
            stats,
            error: `Failed to write replacement record to session log:${error instanceof Error ? error.message : String(error)}`,
            hint: 'The log is not written and the status remains unchanged (still canceled/incomplete): present must not be called.'
                + 'Fix retry after log writing; do not use memory to change the judgment of forged superseded.',
        };
    }
    // Only after the durable record is successfully written, the memory state is allowed to be changed (live and replay have the same origin).
    record.phase = 'superseded';
    record.superseded = true;
    record.supersededBy = supersededBy;
    record.cancelled = false;
    record.supersedeRecorded = true;
    record.supersededAt = verifiedAt;
    record.updatedAt = verifiedAt;
    return {
        ok: true,
        planId,
        phase: 'superseded',
        reason,
        supersededAt: verifiedAt,
        supersededBy,
        coverage: supersededBy.coverage,
        requiredCount: supersededBy.requiredCount,
        coveredCount: supersededBy.coveredCount,
        successorSeenAtSeq: successorSeq,
        confirmedAtSeq,
        supersedeRecorded: true,
        stats,
        hint: 'A superseded record has been written (still superseded after replay). Being replaced does not equal completion:'
            + `Source plan is still ${stats.done}/${stats.total}, delivery can only be done through plan ${successorPlanId} Products that pass delivery readiness checks.`,
    };
}

/**
 * [1.11.0] subtask Level re-planning: Turn "requirement changes" into a replayable and traceable state migration.
 *
 * Why a separate file: re-planning to change two things at the same time - plan definition (add/replace subtask) and
 * Status entry (old line label `closure:'replanned'`). If the real-time path is changed to memory, the playback path is changed to
 * When the plan message is re-parsed, the two paths will inevitably diverge (old rows are resurrected and the denominator drifts). Therefore:
 *
 *   1. `planReplan()` is pure function: input the old plan + old status + change table, and output "revised
 *      "Complete plan + old line marker + new line list", do not read the clock and do not touch session;
 *   2. Both the real-time path and the playback path call the same `applyReplanStatuses()`;
 *   3. The durable record `workplan-replan` contains **complete revision plan**, which can be used directly for playback.
 *      There is no need to re-derive, so Refresh/ will see the same definition after restarting.
 *
 * The old row is not Delete: it is retained in plan `supersededAt/replacedBy`, retained in the state
 * `closure:'replanned'`. The display layer renders "replanned → revised rN" accordingly and grays it out, counting and
 * The scheduler excludes it (see `isReplannedStatus`, `definedSubtaskCount` of plan.ts).
 */
import { createHash } from 'node:crypto';
import { DEPARTMENTS, MAX_STAGES, MAX_SUBTASKS, PLAN_VERSION, REASONING_EFFORTS, applyStatus, flattenSubtasks, isRecord, makeUserMessage, messageText, truncate, } from './plan.js';
import { normalizeQualityRequirements } from './v3-contract.js';
export const REPLAN_MARKER_BEGIN = '<!-- DSH-WORKPLAN-REPLAN:BEGIN -->';
export const REPLAN_MARKER_END = '<!-- DSH-WORKPLAN-REPLAN:END -->';
export const REPLAN_ACTIONS = Object.freeze(['cancel', 'replace', 'add']);
export const MAX_REPLAN_CHANGES = 12;
/**
 * The [1.11.0] re-planning is the second entry point to write the definition of plan. The legality of department must be the same as the first planning.
 * Before repair, replace/add accepted any value (number, object, injection text) and would bypass
 * `validatePlan` goes directly to prompt.
 */
function replanDepartment(value) {
    if (typeof value !== 'string')
        return null;
    return Object.prototype.hasOwnProperty.call(DEPARTMENTS, value) ? value : null;
}
/** The upper limit for a single change reason prevents the model from stuffing the entire conversation into durable messages. */
export const MAX_REPLAN_REASON_CHARS = 2000;
export const REPLAN_CODES = {
    NO_PLAN: 'REPLAN_NO_PLAN',
    REASON_REQUIRED: 'REPLAN_REASON_REQUIRED',
    NO_CHANGES: 'REPLAN_NO_CHANGES',
    TOO_MANY_CHANGES: 'REPLAN_TOO_MANY_CHANGES',
    UNKNOWN_SUBTASK: 'REPLAN_UNKNOWN_SUBTASK',
    ALREADY_SUPERSEDED: 'REPLAN_ALREADY_SUPERSEDED',
    INVALID_ACTION: 'REPLAN_INVALID_ACTION',
    DUPLICATE_CHANGE: 'REPLAN_DUPLICATE_CHANGE',
    INVALID_REPLACEMENT: 'REPLAN_INVALID_REPLACEMENT',
    INVALID_SUBTASK: 'REPLAN_INVALID_SUBTASK',
    GRAPH_INVALID: 'REPLAN_GRAPH_INVALID',
    WRITE_FAILED: 'REPLAN_WRITE_FAILED',
};
function fail(code, error) {
    return { ok: false, code, error };
}
function clone(value) {
    return JSON.parse(JSON.stringify(value));
}
/** The linear position of subtask in the revision plan for sequential verification of dependency. */
function orderMap(plan) {
    const order = new Map();
    let next = 0;
    for (const entry of flattenSubtasks(plan)) {
        order.set(String(entry.subtask?.id ?? ''), next);
        next += 1;
    }
    return order;
}
function hasSubtasks(plan) {
    try {
        return flattenSubtasks(plan).length > 0;
    }
    catch {
        return false;
    }
}
function subtaskOf(plan, id) {
    for (const entry of flattenSubtasks(plan)) {
        if (String(entry.subtask?.id ?? '') === id)
            return entry;
    }
    return null;
}
/**
 * The last gate in the figure: the ID is unique, dependency exists and is in front, and the total number and phase do not exceed the limit.
 *
 * Do not reuse `validatePlan()`: it rebuilds subtask according to the fixed schema and will `supersededAt` /
 * `replacedBy` This type of audit field is lost, and re-planning marker will be invalid. Here we only check the structure,
 * Objects are not rewritten.
 */
function checkReplanGraph(plan) {
    const errors = [];
    const stages = Array.isArray(plan?.stages) ? plan.stages : [];
    if (stages.length < 1)
        errors.push('The revised plan requires at least 1 phase');
    if (stages.length > MAX_STAGES)
        errors.push(`phasenumber ${stages.length} Exceed the upper limit ${MAX_STAGES}`);
    const order = orderMap(plan);
    /*
     * The capacity of [1.11.0] only counts "rows still in plan" (T4 D-T4-04).
     *
     * superseded old rows are history reserved for auditing, not backlog; counting them in 15 would make
     * Manbian plan hit a wall for the first time replace, and the user was forced to delete the history to change plan.
     */
    const active = flattenSubtasks(plan).filter((entry) => !entry.subtask?.supersededAt).length;
    if (active > MAX_SUBTASKS)
        errors.push(`subtaskTotal ${active} Exceed the upper limit ${MAX_SUBTASKS}`);
    for (const entry of flattenSubtasks(plan)) {
        const subtask = entry.subtask ?? {};
        const id = String(subtask.id ?? '');
        if (!id) {
            errors.push('There is subtask with empty id');
            continue;
        }
        const dependencies = Array.isArray(subtask.dependsOn) ? subtask.dependsOn : [];
        for (const dependency of dependencies) {
            if (!order.has(String(dependency))) {
                errors.push(`${id} Depends on non-existent subtask ${String(dependency)}`);
                continue;
            }
            if (Number(order.get(String(dependency))) >= Number(order.get(id))) {
                errors.push(`${id} dependency ${String(dependency)} not before it`);
            }
        }
    }
    return errors;
}
function nextId(plan, base) {
    const taken = new Set(orderMap(plan).keys());
    if (!taken.has(base))
        return base;
    for (const suffix of 'bcdefghijklmnopqrstuvwxyz') {
        const candidate = `${base}${suffix}`;
        if (!taken.has(candidate))
            return candidate;
    }
    let index = 2;
    while (taken.has(`${base}${index}`))
        index += 1;
    return `${base}${index}`;
}
const REPLACEMENT_FIELDS = [
    'title',
    'department',
    'role',
    'objective',
    'method',
    'inputs',
    'outputs',
    'acceptance',
    /*
     * [3.2.4][Cure the root cause] The replacement row can explicitly change the quality requirements; if not given, the old row will be inherited (mergeReplacement semantics).
     * The same sanitizer as add ensures that both paths of replan can be satisfied
     * DISPATCH_QUALITY_REQUIREMENTS_MISSING gate.
     */
    'qualityRequirements',
    'risk',
    // [2.2.0][T13b/Inference Level] The replacement row can be explicitly changed to tier; when not given, mergeReplacement inherits the old row.
    // [2.2.7][T4/Fifth gear+G1] tier legal set = REASONING_EFFORTS (low/medium/high/
    // xhigh / max), for entry verification, see reasoningEffort branch of replanFieldError - illegal value
    // It is rejected in the replan period and is no longer transparently transmitted to the plan object. It is silently dropped back in the dispatch period.
    'reasoningEffort',
];
/** Overwrite the same-named field of the old subtask with the replacement content given by the caller; ungiven fields are inherited as is. */
function mergeReplacement(old, replacement, id, reason) {
    const next = clone(old);
    for (const key of REPLACEMENT_FIELDS) {
        if (replacement?.[key] === undefined)
            continue;
        /*
         * [2.2.7][T4/G1] reasoningEffort explicit null is treated as "missing" (the same as plan.ts
         * hasEffort semantic alignment of readSubtasks): the replacement line inherits the old line tier,
         * Do not overwrite it with null to avoid the semantic bifurcation between high and "inherit the old row" in dispatch period.
         */
        if (key === 'reasoningEffort' && replacement[key] === null)
            continue;
        // [3.2.4] The quality requirements are the same as those for the first planning of the sterilizer: emptying, duplication, and upper limit of number/length.
        next[key] = key === 'qualityRequirements'
            ? normalizeQualityRequirements(replacement[key])
            : clone(replacement[key]);
    }
    next.id = id;
    delete next.supersededAt;
    delete next.supersededRevision;
    delete next.replacedBy;
    next.replaces = old.id;
    next.insertedBy = 'replan';
    next.replannedReason = reason;
    return next;
}
/**
 * Pure re-planning: change the definition of plan + produce the old row marker.
 *
 * @param plan - current plan definition.
 * @param changes - table of changes given by the model (one subtaskId for each item).
 * @param options - `reason` is required; `revision` is the new revision number; `at` is given by the caller,
 *   Ensure that playback and real-time do not use two clocks.
 */
/**
 * [1.11.0] replan is the second entry to write the definition of plan. The field strength must be aligned with validatePlan
 * (T4D-T4-03). Before the fix, add accepted 14 dependency, 200 inputs and 160,000 characters
 * payload, these plan can no longer be fed back into validatePlan, but they can be real dispatch.
 */
function replanFieldError(raw, allowedEfforts) {
    const list = (key, max, itemMax, required = false) => {
        const value = raw?.[key];
        if (value === undefined)
            return required ? `${key} cannot be empty` : null;
        if (!Array.isArray(value))
            return `${key} Must be an array`;
        if (value.length > max)
            return `${key} most ${max} Article`;
        if (required && value.length === 0)
            return `${key} At least 1 required`;
        for (const item of value) {
            if (typeof item !== 'string')
                return `${key} Each item of must be a string`;
            if (item.length > itemMax)
                return `${key} The longest single item ${itemMax} character`;
        }
        return null;
    };
    const one = (key, max, required = false) => {
        const value = raw?.[key];
        if (value === undefined)
            return required ? `${key} cannot be empty` : null;
        if (typeof value !== 'string')
            return `${key} Must be a string`;
        if (required && value.trim() === '')
            return `${key} cannot be empty`;
        if (value.length > max)
            return `${key} longest ${max} character`;
        return null;
    };
    /*
     * [2.2.7][T4/Fifth gear+G1] reasoningEffort entrance whitelist (replace/add shared by both channels function):
     * [2.3.9][T3/synchronization point] Press REASONING_EFFORTS here **Storage the complete set in five levels** The verification is a deliberate decision:
     * The input for re-planning may come from replay/other models plan. Deleting files will destroy the zero-migration contract; the model family is narrowed
     * Unification occurs at the dispatch entrance (runtime.ts static narrowing + qwen-rule/non-qwen-rule leaving traces) and
     * Plan verification (validatePlan options.allowedEfforts), see the plan.ts L214-231 comment for the caliber.
     * Semantically aligned with plan.ts readSubtasks - missing/explicit nulls are legal (replace inherits old rows,
     * add is left for dispatch period to fall back to high), the non-missing value must be one of the five levels of REASONING_EFFORTS
     * (low / medium / high
     * Any string can be passed transparently into the plan object, and it will not be silently dropped by the runtime whitelist until the dispatch stage.
     */
    const effort = raw?.reasoningEffort;
    const effortError = effort === undefined || effort === null
        ? null
        : typeof effort !== 'string' || !REASONING_EFFORTS.includes(effort)
            ? 'reasoningEffort must be one of low / medium / high / xhigh / max (missing is legal: replace inherits the old row, add dispatch falls back; illegal values are rejected and are not overwritten; when the model family set is passed in, it is further narrowed to the set)'
            /*
             * [2.3.9][T3] model aware narrowing aperture (user requirement 1/2; same as plan.ts validatePlan,
             * The same true source on the runtime dispatch side): When the caller passes in the current model family level set, the fifth level is compliant
             * However, tier whose family has crossed the line (such as high/max of the qwen family) also refuses and collects them by name without rewriting.
             */
            : Array.isArray(allowedEfforts) && allowedEfforts.length > 0 && !allowedEfforts.includes(effort)
                ? `reasoningEffort "${effort}"A set of inference levels not in the current model family {${allowedEfforts.join(' / ')}} Within (qwen system is only low / medium / xhigh; non-qwen system is only low / high / max), you must use tier within the set instead`
                : null;
    // The same caliber as { itemMax: 16, max: MAX_SUBTASKS - 1 } of src/plan.ts:
    // The order of parameters is list(key, maxItems, itemMaxLen).
    return list('dependsOn', MAX_SUBTASKS - 1, 16)
        ?? list('qualityRequirements', 8, 400)
        ?? list('method', 8, 800)
        ?? list('inputs', 12, 800)
        ?? list('outputs', 12, 800)
        ?? list('acceptance', 8, 800)
        ?? one('role', 200)
        ?? one('title', 200)
        ?? one('objective', 2000)
        ?? one('risk', 1000)
        ?? effortError;
}
export function planReplan(plan, changes, options = {}) {
    const planId = String(options.planId ?? plan?.planId ?? '');
    const reason = truncate(String(options.reason ?? '').trim(), MAX_REPLAN_REASON_CHARS);
    const revision = Number(options.revision);
    const at = Number(options.at);
    if (!planId)
        return fail(REPLAN_CODES.NO_PLAN, 'Currently there is no generated plan for session');
    if (!hasSubtasks(plan))
        return fail(REPLAN_CODES.NO_PLAN, 'Currently there is no reschedulable subtask for plan');
    if (!reason)
        return fail(REPLAN_CODES.REASON_REQUIRED, 'Re-planning must explain the reason (why the original arrangement failed)');
    if (!Number.isInteger(revision) || revision < 1) {
        return fail(REPLAN_CODES.GRAPH_INVALID, 'revision must be a positive integer');
    }
    if (!Number.isFinite(at) || at <= 0)
        return fail(REPLAN_CODES.GRAPH_INVALID, 'at must be a timestamp in milliseconds');
    if (!Array.isArray(changes) || changes.length === 0) {
        return fail(REPLAN_CODES.NO_CHANGES, 'changes requires at least 1 item');
    }
    if (changes.length > MAX_REPLAN_CHANGES) {
        return fail(REPLAN_CODES.TOO_MANY_CHANGES, `changes the most ${MAX_REPLAN_CHANGES} item`);
    }
    const next = clone(plan);
    next.planId = plan.planId;
    next.sessionId = plan.sessionId;
    next.createdTurn = plan.createdTurn;
    next.createdAt = plan.createdAt;
    next.sourceMessageIds = Array.isArray(plan.sourceMessageIds) ? [...plan.sourceMessageIds] : [];
    next.planRevision = revision;
    next.replannedAt = at;
    const marks = [];
    const added = [];
    const additions = [];
    const seen = new Set();
    for (const raw of changes) {
        if (!isRecord(raw))
            return fail(REPLAN_CODES.INVALID_ACTION, 'Each item of changes must be an object');
        const subtaskId = String(raw.subtaskId ?? '').trim();
        const action = String(raw.action ?? '').trim();
        if (!subtaskId)
            return fail(REPLAN_CODES.UNKNOWN_SUBTASK, 'Each item of changes must have subtaskId');
        if (seen.has(subtaskId))
            return fail(REPLAN_CODES.DUPLICATE_CHANGE, `subtask ${subtaskId} Appears twice in changes`);
        seen.add(subtaskId);
        if (!REPLAN_ACTIONS.includes(action)) {
            return fail(REPLAN_CODES.INVALID_ACTION, `subtask ${subtaskId} The action must be cancel/replace/add`);
        }
        if (action === 'add') {
            if (!isRecord(raw.newSubtask)) {
                return fail(REPLAN_CODES.INVALID_SUBTASK, `add(${subtaskId}) requires newSubtask (title/objective required)`);
            }
            additions.push(raw.newSubtask);
            continue;
        }
        const entry = subtaskOf(next, subtaskId);
        if (!entry)
            return fail(REPLAN_CODES.UNKNOWN_SUBTASK, `There is no subtask in plan ${subtaskId}`);
        if (entry.subtask.supersededAt) {
            return fail(REPLAN_CODES.ALREADY_SUPERSEDED, `subtask ${subtaskId} has been reprogrammed (revised r${String(entry.subtask.supersededRevision ?? '?')}）`);
        }
        const changeReason = truncate(String(raw.reason ?? reason).trim(), MAX_REPLAN_REASON_CHARS);
        const stage = entry.stage;
        const index = stage.subtasks.indexOf(entry.subtask);
        const old = clone(entry.subtask);
        old.supersededAt = at;
        old.supersededRevision = revision;
        old.replannedReason = changeReason;
        stage.subtasks[index] = old;
        if (action === 'cancel') {
            old.replacedBy = [];
            marks.push({ subtaskId, action: 'cancel', replacedBy: [], reason: changeReason });
            continue;
        }
        const replacement = isRecord(raw.replacement) ? raw.replacement : null;
        if (!replacement) {
            return fail(REPLAN_CODES.INVALID_REPLACEMENT, `replace(${subtaskId}) requires replacement: at least give the modified objective or title`);
        }
        if (replacement.department !== undefined && replanDepartment(replacement.department) === null) {
            return fail(REPLAN_CODES.INVALID_REPLACEMENT, `replacement.department is not legal department:${String(replacement.department)}`);
        }
        const replacementError = replanFieldError(replacement, options?.allowedEfforts);
        if (replacementError)
            return fail(REPLAN_CODES.INVALID_REPLACEMENT, `The replacement field is not compliant:${replacementError}`);
        const requestedId = typeof replacement.id === 'string' ? replacement.id.trim() : '';
        if (requestedId && (requestedId === subtaskId || orderMap(next).has(requestedId))) {
            return fail(REPLAN_CODES.INVALID_SUBTASK, `id of replacement row ${requestedId} Already occupied`);
        }
        const newId = requestedId || nextId(next, `${subtaskId}b`);
        if (newId.length > 16)
            return fail(REPLAN_CODES.INVALID_SUBTASK, `subtask id can be up to 16 characters:${newId}`);
        const successor = mergeReplacement(old, replacement, newId, changeReason);
        successor.dependsOn = Array.isArray(old.dependsOn) ? [...old.dependsOn] : [];
        old.replacedBy = [newId];
        stage.subtasks.splice(index + 1, 0, successor);
        /*
         * Downstream dependsOn must be changed at the same time, otherwise they will wait forever for an old row that is no longer scheduled.
         * (Contract §7.2 Hard Rule 3). Only the one pointing to subtaskId is changed, and the others remain unchanged.
         */
        for (const other of flattenSubtasks(next)) {
            const list = Array.isArray(other.subtask.dependsOn) ? other.subtask.dependsOn : [];
            if (!list.includes(subtaskId))
                continue;
            other.subtask.dependsOn = list.map((dependency) => (dependency === subtaskId ? newId : dependency));
        }
        marks.push({ subtaskId, action: 'replace', replacedBy: [newId], reason: changeReason });
        added.push({
            subtaskId: newId,
            stageId: String(stage.id ?? ''),
            title: String(successor.title ?? ''),
            department: String(successor.department ?? ''),
            role: String(successor.role ?? ''),
            replaces: subtaskId,
        });
    }
    /*
     * add works in a separate array: it doesn't replace any old rows, it just appends the new work to the new round.
     * Put in independent phase to avoid disturbing the position/dependency order of the original stage.
     */
    /*
     * Multiple additions of [3.2.7] in one replan share one "add phase this round".
     * The old implementation puts the recalculation of stageId in the loop, and opens a new phase every time a subtask is added:
     * When adding 5 items in batches, the number of phase skyrocketed, and the entire order was rejected, and the user could only order one item.
     */
    let replanStageId = `replan-r${revision}`;
    for (let suffix = 0; next.stages.some((item) => item?.id === replanStageId); suffix += 1) {
        replanStageId = `replan-r${revision}${suffix === 0 ? 'x' : `x${suffix}`}`;
    }
    for (const [index, raw] of additions.entries()) {
        if (!isRecord(raw))
            return fail(REPLAN_CODES.INVALID_SUBTASK, 'newSubtask must be an object');
        /*
         * When the phase ID collides with the user's existing phase name, the new task cannot be inserted into the middle of the plan (T4 counterexample V):
         * The position will determine the dependency order. If there is a name conflict, change the suffix to ensure that the new phase is always appended to the end.
         */
        const stageId = replanStageId;
        const requestedId = typeof raw.id === 'string' ? raw.id.trim() : '';
        const newId = requestedId || nextId(next, `R${revision}-${index + 1}`);
        if (newId.length > 16)
            return fail(REPLAN_CODES.INVALID_SUBTASK, `subtask id can be up to 16 characters:${newId}`);
        if (orderMap(next).has(newId))
            return fail(REPLAN_CODES.INVALID_SUBTASK, `subtask id Duplicate:${newId}`);
        const department = raw.department === undefined ? 'engineering' : replanDepartment(raw.department);
        if (department === null) {
            return fail(REPLAN_CODES.INVALID_SUBTASK, `newSubtask.department is not legal department:${String(raw.department)}`);
        }
        const fieldError = replanFieldError(raw, options?.allowedEfforts);
        if (fieldError)
            return fail(REPLAN_CODES.INVALID_SUBTASK, `newSubtask field is not compliant:${fieldError}`);
        const goal = typeof raw.objective === 'string' ? raw.objective.trim() : '';
        const title = typeof raw.title === 'string' ? raw.title.trim() : '';
        if (!goal || !title) {
            return fail(REPLAN_CODES.INVALID_SUBTASK, 'newSubtask requires at least title and objective');
        }
        let stage = next.stages.find((item) => item?.id === stageId);
        if (!stage) {
            if (next.stages.length >= MAX_STAGES) {
                return fail(REPLAN_CODES.GRAPH_INVALID, `Adding phase will exceed the upper limit ${MAX_STAGES}`);
            }
            stage = {
                id: stageId,
                name: `Replanning revision r${revision}`,
                goal: truncate(reason, 400),
                checkpoint: 'Only the newly added/replaced items in this round are executed; the old rows are retained as replanned and will no longer be scheduled.',
                subtasks: [],
            };
            next.stages.push(stage);
        }
        const subtask = {
            id: newId,
            title: truncate(title, 200),
            department,
            role: truncate(String(raw.role ?? 'executive engineer'), 200),
            objective: truncate(goal, 2000),
            method: Array.isArray(raw.method) && raw.method.length > 0 ? raw.method.map((item) => truncate(String(item), 800)) : ['Execute directly according to the target'],
            inputs: Array.isArray(raw.inputs) ? raw.inputs.map((item) => truncate(String(item), 800)) : [],
            outputs: Array.isArray(raw.outputs) && raw.outputs.length > 0 ? raw.outputs.map((item) => truncate(String(item), 800)) : ['Result explanation'],
            dependsOn: Array.isArray(raw.dependsOn) ? raw.dependsOn.map((item) => String(item)) : [],
            acceptance: Array.isArray(raw.acceptance) && raw.acceptance.length > 0
                ? raw.acceptance.map((item) => truncate(String(item), 800))
                : ['Retell the work completed and give a checkable evidence'],
            /*
             * [3.2.4][Cure the root cause] replan New rows must be able to carry qualityRequirements.
             *
             * defect live (2026-11-23 wp-32bee059 T6): replan's newSubtask constructor
             * The whole block does not map qualityRequirements, and plan.ts:1457 also stipulates "After the activation time
             * The new plan is required to fill in the quality requirements. If it is missing, it will be rejected."
             * The two rules superimpose into a deadlock: the row built by replan will never pass dispatchgate, and it will be impossible to replan it again.
             * Can't make it up - because this function doesn't read this field at all.
             * Now press the same sterilizer as the first plan (normalizeQualityRequirements: remove empty, remove duplicates,
             * Number/length limit) will be accepted; if missing, leave it blank, and the same caliber gate of validatePlan will still be rejected.
             * (Don't silently create a fake request here to avoid disguising "not written" as "written").
             */
            ...(normalizeQualityRequirements(raw.qualityRequirements).length > 0
                ? { qualityRequirements: normalizeQualityRequirements(raw.qualityRequirements) }
                : {}),
            risk: truncate(String(raw.risk ?? 'Added after the requirement changes, the original plan is not covered'), 1000),
            // [2.2.0][T13b/Inference level] Only register field names: explicit tier via replanFieldError five-level whitelist
            // Transmit as it is after verification (low / medium / high / xhigh / max); if missing, the bank will not handle it.
            // readSubtasks, dropped from dispatch runtime to DEFAULT_REASONING_EFFORT (high).
            ...(typeof raw.reasoningEffort === 'string' ? { reasoningEffort: raw.reasoningEffort } : {}),
            insertedBy: 'replan',
            replannedReason: truncate(String(raw.reason ?? reason), MAX_REPLAN_REASON_CHARS),
        };
        stage.subtasks.push(subtask);
        added.push({
            subtaskId: newId,
            stageId,
            title: subtask.title,
            department: subtask.department,
            role: subtask.role,
            replaces: null,
        });
    }
    if (marks.length === 0 && added.length === 0) {
        return fail(REPLAN_CODES.NO_CHANGES, 'No re-planning changes have occurred; if the original plan is still valid, please dispatch directly');
    }
    const graphErrors = checkReplanGraph(next);
    if (graphErrors.length > 0) {
        return fail(REPLAN_CODES.GRAPH_INVALID, `The revised plan is illegal:${graphErrors.slice(0, 5).join('；')}`);
    }
    /*
     * [3.4.0][Anti-heavy planning anchor point contradictions and root causes]
     * The old implementation re-planning only changed stages/subtasks and did not update plan.taskAnchor at all, causing the person in charge of downstream to
     * The "user's original request anchor point" read by expert is still the old caliber, which directly conflicts with the new goal and leads to biased implementation.
     * Now retain the original anchor text (and originalSha256 for auditing purposes) and append the explicit
     * `[Replanning revision rN]` incremental block with new sha256, and record the reason for the change in `plan.replanHistory`.
     */
    const changeText = typeof options.changeText === 'string' ? truncate(options.changeText.trim(), 1200) : '';
    const history = Array.isArray(next.replanHistory) ? [...next.replanHistory] : [];
    history.push({
        revision,
        at,
        reason,
        ...(changeText ? { changeText } : {}),
    });
    next.replanHistory = history.slice(-12);
    const deltaSummary = changeText && changeText !== reason
        ? `[Revised planning r${revision}] Reason:${reason}; Latest change requirements:${changeText}`
        : `[Revised planning r${revision}] ${reason}`;
    if (isRecord(next.taskAnchor) && typeof next.taskAnchor.text === 'string' && next.taskAnchor.text.trim() !== '') {
        const originalSha = typeof next.taskAnchor.originalSha256 === 'string' && next.taskAnchor.originalSha256
            ? next.taskAnchor.originalSha256
            : String(next.taskAnchor.sha256 ?? '');
        const updatedText = truncate(`${next.taskAnchor.text.trim()}\n${deltaSummary}`, 8000);
        next.taskAnchor = {
            ...next.taskAnchor,
            text: updatedText,
            sha256: createHash('sha256').update(updatedText, 'utf8').digest('hex'),
            ...(originalSha ? { originalSha256: originalSha } : {}),
            planRevision: revision,
        };
    }
    return {
        ok: true,
        payload: {
            kind: 'workplan-replan',
            version: PLAN_VERSION,
            planId,
            revision,
            reason,
            at,
            plan: next,
            marks,
            added,
        },
    };
}
/**
 * Drop the replan marker into the status array. Commonly used in real-time and playback, and idempotent.
 *
 * Old line: `closure:'replanned'` + `status:'pending'` (used to display "pending replanning", not involved
 * Scheduling/counting); `replannedFrom` retains the state before the judgment is changed to facilitate auditing. New line: pending.
 */
export function applyReplanStatuses(statuses, payload) {
    let next = Array.isArray(statuses) ? statuses : [];
    const revision = Number(payload.revision) || 1;
    for (const mark of payload.marks ?? []) {
        const current = next.find((item) => item?.subtaskId === mark.subtaskId);
        if (!current)
            continue;
        try {
            next = applyStatus(next, mark.subtaskId, {
                status: 'pending',
                progress: 0,
                summary: truncate(`Replanned:${mark.reason}`, 3000),
                error: null,
                closure: 'replanned',
                replannedReason: mark.reason,
                replannedAt: payload.at,
                replacedBy: mark.replacedBy,
                replannedFrom: String(current.status ?? 'pending'),
                replannedFromClosure: typeof current.closure === 'string' ? current.closure : null,
                revision,
                updatedBy: 'agent',
            });
        }
        catch {
            // A single malformed history line should not interrupt the entire reprogramming playback; the remaining lines are used as normal.
        }
    }
    for (const added of payload.added ?? []) {
        if (next.some((item) => item?.subtaskId === added.subtaskId))
            continue;
        next = [
            ...next,
            {
                subtaskId: added.subtaskId,
                stageId: added.stageId,
                title: added.title,
                department: added.department,
                role: added.role,
                status: 'pending',
                progress: 0,
                childId: null,
                startedAt: null,
                finishedAt: null,
                summary: '',
                error: null,
                closure: 'pending',
                insertedBy: 'replan',
                replaces: added.replaces,
                planRevision: revision,
            },
        ];
    }
    /*
     * [1.11.1] D-13: cancel cannot leave downstream pending.
     *
     * The old implementation only marked canceled rows as replanned; downstream had neither blocked nor error codes.
     * After the scheduler determines that "dependency is not completed", it will never be dispatch again - what the user sees is "stuck but without any reason".
     * Here, the transitive closure is done according to the dependency diagram: the directly downstream blockedBy points to the canceled upstream (or blocked
     * middle row), the indirect downstream error must be traced back to the root Cancel item and Cancel cause, rather than just saying
     * "upstream B blocked". The real-time path and the playback path share this function, so the conclusions are consistent after refreshing.
     */
    const cancelled = new Map();
    for (const mark of payload.marks ?? []) {
        if (mark.action !== 'cancel')
            continue;
        cancelled.set(String(mark.subtaskId), String(mark.reason ?? payload.reason ?? ''));
    }
    if (cancelled.size > 0 && payload.plan) {
        const deps = new Map();
        const order = [];
        for (const { subtask } of flattenSubtasks(payload.plan)) {
            const id = String(subtask?.id ?? '');
            if (!id)
                continue;
            deps.set(id, Array.isArray(subtask.dependsOn) ? subtask.dependsOn.map(String) : []);
            order.push(id);
        }
        const cascaded = new Map();
        for (const id of order) {
            if (cancelled.has(id))
                continue;
            const direct = (deps.get(id) ?? []).filter((dep) => cancelled.has(dep));
            if (direct.length > 0)
                cascaded.set(id, { direct: direct[0], roots: new Set(direct) });
        }
        let grew = true;
        while (grew) {
            grew = false;
            for (const id of order) {
                if (cancelled.has(id) || cascaded.has(id))
                    continue;
                const direct = (deps.get(id) ?? []).filter((dep) => cascaded.has(dep));
                if (direct.length === 0)
                    continue;
                const roots = new Set();
                for (const dep of direct) {
                    for (const root of cascaded.get(dep)?.roots ?? [])
                        roots.add(root);
                }
                cascaded.set(id, { direct: direct[0], roots });
                grew = true;
            }
        }
        for (const [id, info] of cascaded) {
            const current = next.find((item) => item?.subtaskId === id);
            if (!current || current.closure === 'replanned')
                continue;
            if (current.status !== 'pending')
                continue;
            const rootText = [...info.roots].join('、');
            const cause = [...info.roots]
                .map((root) => cancelled.get(root))
                .filter((value) => value && value.length > 0)[0] ?? String(payload.reason ?? '');
            try {
                next = applyStatus(next, id, {
                    status: 'blocked',
                    closure: 'blocked',
                    blockedBy: [{ id: info.direct, reason: `upstream ${info.direct} Unable to complete due to replanning Cancel` }],
                    error: `dependency chainupstream ${rootText} Has been rescheduled Cancel (Cancel reason:${cause || 'Not filled in'}), this item cannot continue; please use dsh_workplan_replan(action=replace) to reschedule, or cancel it explicitly.`,
                    updatedBy: 'system',
                    revision,
                });
            }
            catch {
                // Single-line conflicts do not interrupt playback; the next round of readiness will still prevent dangling items from being delivered.
            }
        }
    }
    return next;
}
/** durable `workplan-replan` Message: The visible text of [T7] is blanked (process event, C2), and the full envelope is dropped with source.durable (option A). */
export function buildReplanMessage(payload) {
    const changed = payload.marks.map((mark) => `${mark.subtaskId}→${mark.replacedBy.length ? mark.replacedBy.join('、') : 'Cancel'}`);
    const summary = truncate(`【Replanning r${payload.revision}】${changed.join('，') || 'Added subtask'}`, 300);
    /*
     * [T7] replanning is a process event: main agent returns from tool of dsh_workplan_replan (on demand
     * Channel, not clipping) has known the new line and subsequent actions; the injection text is left blank, and the envelope is still placed with the event.
     * parseReplanMessage reads metadata first and rolls back the old text marker (old message zero migration, C4).
     */
    return makeUserMessage('', { kind: 'workplan-replan', form: 'notice', summary, durable: payload });
}
export function parseReplanMessage(message) {
    /* [T7] Read metadata envelope first (source.durable, option A), fallback to old text marker. */
    const durable = message?.source?.durable;
    if (isRecord(durable) && durable.kind === 'workplan-replan'
        && durable.plan && Array.isArray(durable.marks) && Array.isArray(durable.added)) {
        return durable;
    }
    const text = messageText(message);
    const begin = text.indexOf(REPLAN_MARKER_BEGIN);
    const end = text.indexOf(REPLAN_MARKER_END);
    if (begin < 0 || end <= begin)
        return null;
    const body = text.slice(begin + REPLAN_MARKER_BEGIN.length, end).trim();
    try {
        const payload = JSON.parse(body);
        if (!isRecord(payload) || payload.kind !== 'workplan-replan')
            return null;
        if (!payload.plan || !Array.isArray(payload.marks) || !Array.isArray(payload.added))
            return null;
        return payload;
    }
    catch {
        return null;
    }
}
/** The number of rows replaced/undone by replanning in the plan definition; used in the denominator (definedSubtaskCount). */
export function supersededSubtaskCount(plan) {
    try {
        return flattenSubtasks(plan).filter((entry) => Boolean(entry.subtask?.supersededAt)).length;
    }
    catch {
        return 0;
    }
}
/* ------------------------------------------------------------------------- *
 * Requirement changes received during execution (C-12): record first, then notify, never discard silently.
 * ------------------------------------------------------------------------- */
export const CHANGE_MARKER_BEGIN = '<!-- DSH-WORKPLAN-CHANGE:BEGIN -->';
export const CHANGE_MARKER_END = '<!-- DSH-WORKPLAN-CHANGE:END -->';
/**
 * Durable "changes received during execution" record.
 *
 * This is not an ordinary user message: it writes the original text and serial number of the change into session, and restores them accordingly during playback
 * `record.changeRequest`. The text seen by the model can only do three things - confirm that it has not been lost, and indicate that it will not be lost this round.
 * Interrupt the running subtask and give the implementation method (replan / update).
 */
export function buildChangeRequestMessage(payload, context = {}) {
    const active = Array.isArray(context?.activeSubtasks) ? context.activeSubtasks : [];
    const afterRound = context?.afterRound === true;
    const lines = [
        afterRound
            ? `[Requirement changes to be implemented #${payload.seq}】The requirements recorded in the previous round of execution have not yet fallen into plan and cannot be ended silently.`
            : `[Requirement changes have been recorded #${payload.seq}】This round of plan is being executed, and this change has not been discarded.`,
        '',
        `Changes:${truncate(payload.text, 1200)}`,
        active.length > 0
            ? `Executing:${active.slice(0, 6).join('、')}(will not be rewritten; their products are still valid)`
            : 'There is no running subtask.',
        '',
        afterRound ? 'Implementation method (process it now, do not start a new round of plan to cover it up):' : 'Implementation method (executed after the end of this round of dispatch, do not end silently):',
        '1. Change the scope of impact: call dsh_workplan_replan, use cancel/replace/add to describe the affected subtask item by item; the old row will be retained as "replanned" and can be traced.',
        '2. Just add explanation without changing the scope: call dsh_workplan_update to write the explanation into the note of the corresponding subtask.',
        '3. The change is not yet clear: confirm with the user first, and then re-plan; do not use the old plan for direct delivery.',
    ];
    /*
     * [T7] Change the original text to be user input instead of plugin noise: the text is retained (gate to workplan-change
     * exemption cap), move only the JSON envelope from the body into source.durable (option A);
     * parseChangeRequestMessage reads metadata first and rolls back the old text marker (old message zero migration).
     */
    return makeUserMessage(lines.join('\n'), {
        kind: 'workplan-change',
        form: 'notice',
        summary: truncate(`Requirement changes have been recorded #${payload.seq}`, 200),
        durable: payload,
    });
}
export function parseChangeRequestMessage(message) {
    /* [T7] Read metadata envelope first (source.durable, option A), fallback to old text marker. */
    let payload = message?.source?.durable;
    if (!isRecord(payload) || payload.kind !== 'workplan-change') {
        const text = messageText(message);
        const begin = text.indexOf(CHANGE_MARKER_BEGIN);
        const end = text.indexOf(CHANGE_MARKER_END);
        if (begin < 0 || end <= begin)
            return null;
        try {
            payload = JSON.parse(text.slice(begin + CHANGE_MARKER_BEGIN.length, end).trim());
        }
        catch {
            return null;
        }
    }
    if (!isRecord(payload) || payload.kind !== 'workplan-change')
        return null;
    if (typeof payload.text !== 'string' || !payload.text.trim())
        return null;
    return {
        kind: 'workplan-change',
        planId: String(payload.planId ?? ''),
        seq: Number.isInteger(Number(payload.seq)) ? Number(payload.seq) : 1,
        at: Number(payload.at) || Date.now(),
        turn: Number.isInteger(Number(payload.turn)) ? Number(payload.turn) : null,
        text: truncate(payload.text, 4000),
    };
}
/**
 * Read the replan revision number from the plan definition (put it in plan.planRevision when writing, see this document
 * next.planRevision = revision of planReplan(); the runtime consumer side also reads
 * plan.planRevision, see Number(plan?.planRevision?? 0)) of runtime.ts.
 */
export function planRevisionOf(plan) {
    const revision = Number(plan?.planRevision ?? 0);
    return Number.isFinite(revision) && revision > 0 ? revision : 0;
}

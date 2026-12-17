// 11.5.0 core contract: strict closure (in-place hot wake-up on 429 / no skipping through crashes) -> deduplicated final lane assembly -> distilled semantic merge -> strict verification and reconciliation.
//
// 11.5.0 architectural principles:
//   1) All core types live in this file, guaranteeing strictly one-way acyclic dependencies between layers;
//   2) schemaVersion stays at 11, ensuring full compatibility with legacy plans and the existing web dashboard;
//   3) Failure classes explicitly separate "rate limiting / network congestion (no effort escalation, no repair penalty, in-place hot wake-up)" from "quality gaps" and "fatal unrecoverable failures";
//   4) Automatic dataflow topology + isolated sandbox + final lane assembly + distilled fact fusion + information-conservation review + strict monotonic reconciliation;
//   5) Native integration with DSH 0.3.0-rc.1 tools.guard, sendMessage hot continuation, and lifecycle reconciliation.
/** Schema version; 11.5.0 keeps 11 for compatibility with the existing dashboard and legacy archives */
export const SCHEMA_VERSION = 12;
/** Engine version: written into the plan to identify the engine version used for this planning and execution */
export const ENGINE_VERSION = '11.5.0';
/* ───────────────────────── Defaults and limits ───────────────────────── */
/** Under real usage accounting (including all subagent steps), the default total billable budget is a full 600k with 30k reserved */
export const DEFAULT_BUDGET = {
    maxNodes: 48,
    maxRequests: 120,
    maxTokens: 600_000,
    reserveTokens: 30_000,
};
export const MAX_PACKAGES = 16;
export const MAX_NODES_PER_PACKAGE = 9;
export const MIN_LANES = 2;
export const MAX_LANES = 8;
export const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
export const TASK_KINDS = ['code', 'data', 'doc', 'analysis', 'mixed'];
export const WORKLOADS = ['small', 'medium', 'large'];
/* ───────────────────────── Lenient parsing utilities ───────────────────────── */
export function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function textOf(value) {
    return typeof value === 'string' ? value.trim() : '';
}
export function numOf(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
    if (typeof value !== 'number' || !Number.isFinite(value))
        return fallback;
    return Math.min(max, Math.max(min, Math.floor(value)));
}
export function boolOf(value, fallback) {
    if (typeof value === 'boolean')
        return value;
    if (typeof value === 'number')
        return Number.isFinite(value) ? value !== 0 : fallback;
    if (typeof value === 'string') {
        const clean = value.trim().toLowerCase();
        if (clean === 'true' || clean === '1' || clean === 'yes' || clean === 'on')
            return true;
        if (clean === 'false' || clean === '0' || clean === 'no' || clean === 'off' || clean === '')
            return false;
    }
    return fallback;
}
export function oneOf(value, allowed, fallback) {
    return typeof value === 'string' && allowed.includes(value) ? value : fallback;
}

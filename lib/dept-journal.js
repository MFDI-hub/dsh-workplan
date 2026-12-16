/**
 * [2.5.4][T5] department messageLeave a trace (journal) - the persistence base for user decision-making D5/D6.
 *
 * The only authoritative contract: _t5_channel_20261112/00-contract-v1.md (FROZEN, frozen by the person in charge of T5).
 * This file strictly implements the contract between §1 message structure and §2 frozen export; others only import and do not change.
 * Any field/semantic changes must be refrozen by the person in charge of T5 and may not be modified privately.
 *
 * Design discipline (contract §2/§6):
 *   - Pure function + synchronous fs, no dependency harness service, no import runtime/plan (to avoid loops);
 *     To download mode, refer to src/lessons.ts (JSONL appends writes, fault-tolerant reads, and bad rows are not swallowed silently).
 *   - fail-closed: Unknown kind/role, missing fields, and exceeding the limit will be rejected (validateDeptMessage).
 *   - All failures will be returned explicitly (JOURNAL_WRITE_FAILED / JOURNAL_READ_FAILED), never silently;
 *     planId only allows [A-Za-z0-9_-]{1,120}, illegal throw INVALID_PLAN_ID (anti-path crossing).
 *   - Directory: env DSH_WORKPLAN_JOURNAL_DIR || ~/.dsh/workplan/journal; file: <planId>.jsonl.
 *   - This module is only responsible for writing/reading/verifying the traces, and does not make any delivery or status determination (routing belongs to runtime.ts,
 *     Implemented by channel-expert by contract §3).
 */
import { randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
/** Interface version (contract §1: literal 1). */
export const DEPT_MESSAGE_VERSION = 1;
/** 7 key types of communication (frozen array, contract §1/§2; daily chat does not belong to any kind and is not stored in the library). */
export const DEPT_MESSAGE_KINDS = Object.freeze([
    'dispatch',
    'instruction',
    'escalation',
    'estimate',
    'completion',
    'need',
    'receipt',
]);
/**
 * Role enum (frozen array, contract §1/§2).
 *
 * [3.0.0][User request 9] The department group member role has been changed to Cancel: New writes only use root/head/expert.
 * `member` is retained in the enumeration and is only used to read the history journal** (append-only history is not available)
 * Retroactively rewritten, refusing to read will cause playback of the old session to fail directly); existing code no longer produces this value.
 */
export const DEPT_ROLES = Object.freeze([
    'root',
    'head',
    'expert',
    'member',
]);
/* —— Boundary constant of contract §1 (private; the value All comes from the frozen contract and cannot be changed privately) —— */
const MAX_ID_CHARS = 80;
const MAX_TS = 8.64e15;
const MAX_PLAN_ID_CHARS = 120;
/** The subtaskId contract does not give an upper limit; the defense boundary is the same width as planId (the row ID is in the shape of T5/R1-2, which is much smaller than this). */
const MAX_SUBTASK_ID_CHARS = 120;
const MAX_SESSION_ID_CHARS = 200;
const MAX_MEMBER_CHARS = 80;
const MAX_BODY_CHARS = 4000;
const MAX_DATA_JSON_CHARS = 4000;
const MAX_DELIVERY_MESSAGE_ID_CHARS = 200;
const MAX_DELIVERY_CODE_CHARS = 80;
const MAX_DELIVERY_ERROR_CHARS = 4000;
const DEFAULT_READ_LIMIT = 500;
const MAX_READ_LIMIT = 5000;
const PLAN_ID_PATTERN = /^[A-Za-z0-9_-]{1,120}$/;
function isRecord(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}
/** Same caliber as lessons.ts: remove invisible control characters and retain \t \n \r. */
function cleanBody(value) {
    return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}
function errorText(error) {
    const text = error instanceof Error ? error.message : String(error);
    return text.slice(0, 500);
}
function isNonEmptyString(value, maxChars) {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= maxChars;
}
/**
 * Generate message id: msg-<ts36>-<rand6> (contract §1).
 * Fallback to Date.now() when now is illegal (default/non-limited/out of bounds); the total length is always ≤80.
 */
export function makeDeptMessageId(now) {
    const ts = typeof now === 'number' && Number.isFinite(now) && now > 0 && now <= MAX_TS
        ? Math.floor(now)
        : Date.now();
    return `msg-${ts.toString(36)}-${randomBytes(3).toString('hex')}`;
}
function validateEndpoint(value, label) {
    if (!isRecord(value))
        return `${label} Must be an object`;
    const sessionId = value.sessionId;
    if (!isNonEmptyString(sessionId, MAX_SESSION_ID_CHARS)) {
        return `${label}.sessionId is required and ≤${MAX_SESSION_ID_CHARS} character`;
    }
    const role = value.role;
    if (typeof role !== 'string' || !DEPT_ROLES.includes(role)) {
        return `${label}.role illegal (expects ${DEPT_ROLES.join('/')}）`;
    }
    const member = value.member;
    const needsMember = role === 'expert' || role === 'member';
    if (needsMember && !isNonEmptyString(member, MAX_MEMBER_CHARS)) {
        return `${label}.member required (expert/member role) and ≤${MAX_MEMBER_CHARS} character`;
    }
    if (member !== undefined && !isNonEmptyString(member, MAX_MEMBER_CHARS)) {
        return `${label}.member if provided must be non-empty and ≤${MAX_MEMBER_CHARS} character`;
    }
    const endpoint = { sessionId, role: role };
    if (member !== undefined)
        endpoint.member = member;
    return endpoint;
}
function validateDelivery(value) {
    if (!isRecord(value))
        return 'delivery must be an object';
    const status = value.status;
    if (status !== 'sent' && status !== 'failed') {
        return 'delivery.status illegal (expected sent/failed)';
    }
    const delivery = { status };
    if (value.messageId !== undefined) {
        if (!isNonEmptyString(value.messageId, MAX_DELIVERY_MESSAGE_ID_CHARS)) {
            return `delivery.messageId if provided must be non-empty and ≤${MAX_DELIVERY_MESSAGE_ID_CHARS} character`;
        }
        delivery.messageId = value.messageId;
    }
    if (value.code !== undefined) {
        if (!isNonEmptyString(value.code, MAX_DELIVERY_CODE_CHARS)) {
            return `delivery.code if provided must be non-empty and ≤${MAX_DELIVERY_CODE_CHARS} character`;
        }
        delivery.code = value.code;
    }
    if (value.error !== undefined) {
        if (typeof value.error !== 'string' || value.error.length > MAX_DELIVERY_ERROR_CHARS) {
            return `delivery.error if provided must be a string and ≤${MAX_DELIVERY_ERROR_CHARS} character`;
        }
        delivery.error = value.error;
    }
    if (value.latencyMs !== undefined) {
        if (typeof value.latencyMs !== 'number' || !Number.isFinite(value.latencyMs) || value.latencyMs < 0) {
            return 'delivery.latencyMs If provided a finite number must be ≥0';
        }
        delivery.latencyMs = value.latencyMs;
    }
    return delivery;
}
/**
 * The only verification entry for contract §2 (fail-closed): unknown kind/role, missing fields, and over-limits will be rejected.
 * When passed, the DeptMessage normalized by the whitelist is returned (the body has been cleaned of control characters).
 */
export function validateDeptMessage(value) {
    const fail = (error) => ({ ok: false, error: `INVALID_MESSAGE: ${error}` });
    if (!isRecord(value))
        return fail('Message must be an object');
    if (value.v !== DEPT_MESSAGE_VERSION)
        return fail(`v must be ${DEPT_MESSAGE_VERSION}`);
    if (!isNonEmptyString(value.id, MAX_ID_CHARS))
        return fail(`id is required and ≤${MAX_ID_CHARS} character`);
    const ts = value.ts;
    if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0 || ts > MAX_TS) {
        return fail('ts must be a finite epoch ms of >0 and ≤8.64e15');
    }
    if (!isNonEmptyString(value.planId, MAX_PLAN_ID_CHARS)) {
        return fail(`planId is required and ≤${MAX_PLAN_ID_CHARS} character`);
    }
    if (!isNonEmptyString(value.subtaskId, MAX_SUBTASK_ID_CHARS)) {
        return fail(`subtaskId is required and ≤${MAX_SUBTASK_ID_CHARS} character`);
    }
    const kind = value.kind;
    if (typeof kind !== 'string' || !DEPT_MESSAGE_KINDS.includes(kind)) {
        return fail(`kind is illegal (expects ${DEPT_MESSAGE_KINDS.join('/')}）`);
    }
    const from = validateEndpoint(value.from, 'from');
    if (typeof from === 'string')
        return fail(from);
    const to = validateEndpoint(value.to, 'to');
    if (typeof to === 'string')
        return fail(to);
    if (typeof value.body !== 'string')
        return fail('body must be a string');
    if (value.body.length > MAX_BODY_CHARS)
        return fail(`body exceeds limit (≤${MAX_BODY_CHARS} characters)`);
    const body = cleanBody(value.body);
    let data;
    if (value.data !== undefined) {
        if (!isRecord(value.data))
            return fail('data must be an object if provided');
        let json;
        try {
            json = JSON.stringify(value.data);
        }
        catch {
            return fail('data must be JSON serializable');
        }
        if (typeof json !== 'string' || json.length > MAX_DATA_JSON_CHARS) {
            return fail(`data JSON exceeds limit (≤${MAX_DATA_JSON_CHARS} characters)`);
        }
        data = value.data;
    }
    const delivery = validateDelivery(value.delivery);
    if (typeof delivery === 'string')
        return fail(delivery);
    const message = {
        v: DEPT_MESSAGE_VERSION,
        id: value.id,
        ts,
        planId: value.planId,
        subtaskId: value.subtaskId,
        kind: kind,
        from,
        to,
        body,
        delivery,
    };
    if (data !== undefined)
        message.data = data;
    return { ok: true, value: message };
}
/** Trace directory: env DSH_WORKPLAN_JOURNAL_DIR || ~/.dsh/workplan/journal (contract §2). */
function resolveJournalDir() {
    const override = typeof process.env.DSH_WORKPLAN_JOURNAL_DIR === 'string'
        ? process.env.DSH_WORKPLAN_JOURNAL_DIR.trim()
        : '';
    if (override)
        return override;
    return join(homedir(), '.dsh', 'workplan', 'journal');
}
/**
 * Trace file path: <directory>/<planId>.jsonl.
 * planId only allows [A-Za-z0-9_-]{1,120}; illegal throw explicit error INVALID_PLAN_ID (anti-path crossing).
 */
export function deptJournalPath(planId) {
    if (typeof planId !== 'string' || !PLAN_ID_PATTERN.test(planId)) {
        throw new Error(`INVALID_PLAN_ID: planId only allows [A-Za-z0-9_-]{1,120}, received ${JSON.stringify(String(planId)).slice(0, 100)}`);
    }
    return join(resolveJournalDir(), `${planId}.jsonl`);
}
/**
 * Append a trace (contract §2): validate first, then mkdirSync(recursive)+appendFileSync.
 * Any failure (validation failed/planId is illegal/disk writing failed/readback inconsistent) is returned explicitly
 * JOURNAL_WRITE_FAILED
 */
export function appendDeptMessage(msg) {
    const verdict = validateDeptMessage(msg);
    if (!verdict.ok)
        return { ok: false, code: 'JOURNAL_WRITE_FAILED', error: verdict.error };
    let path;
    try {
        path = deptJournalPath(verdict.value.planId);
    }
    catch (error) {
        return { ok: false, code: 'JOURNAL_WRITE_FAILED', error: errorText(error) };
    }
    try {
        /*
         * [Security hardening] Anti-symbolic link poisoning: If the journal file is a symbolic link, writing will be skipped and an alarm will be issued——
         * Never follow the link and write the audit content to any path pointed by the link; return explicitly on failure (never silently).
         * lstatSync throws an error (the file does not exist, etc.), which is a normal first-write scenario and is left to appendFileSync for processing.
         */
        try {
            if (lstatSync(path).isSymbolicLink()) {
                console.warn(`dsh-workplan: The journal file is a symbolic link, skip writing path=${path}`);
                return {
                    ok: false,
                    code: 'JOURNAL_WRITE_FAILED',
                    error: `JOURNAL_WRITE_FAILED: The journal file is a symbolic link and writing path= has been skipped.${path}(Anti-link poisoning).`,
                };
            }
        }
        catch {
            /* The file does not exist (first write) or lstat fails: continue writing normally, and the error is reported explicitly by appendFileSync. */
        }
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        appendFileSync(path, `${JSON.stringify(verdict.value)}\n`, { encoding: 'utf8', mode: 0o600 });
        try {
            // The existing file permission is tightened to 0o600 (best-effort; the new file has been overwritten by mode).
            chmodSync(path, 0o600);
        }
        catch {
            /* best-effort: permission tightening failure does not block addition. */
        }
    }
    catch (error) {
        return { ok: false, code: 'JOURNAL_WRITE_FAILED', error: errorText(error) };
    }
    /* [T3][Readback Verification] Read back and compare key fields after writing (see helper comments below). Inconsistencies will never be silent. */
    const readback = verifyJournalAppendReadback(path, verdict.value);
    if (!readback.ok)
        return { ok: false, code: 'JOURNAL_READBACK_FAILED', error: readback.error };
    return { ok: true, path };
}
/*
 * [T3][readback verification] journal reads back after appending write. Based on: reports/wp-member-expert-persist-call-T1.json
 * Write inventory ⑦ (dept-journal.ts:290-308; 2026-11-17 review mkdirSync:302, appendFileSync:303
 * No drift) and reports/wp-member-expert-storage-T1-storage.json (drop path
 * <journalDir>/<planId>.jsonl, event stream append, non-whole file snapshot).
 * After appendFileSync succeeds, read back the file end window, JSON parses and compares the key fields (v/id/planId/
 * subtaskId/kind/ts/body first 120 words summary). No matching line found → return explicit error code
 * JOURNAL_READBACK_FAILED (This module's "Never Silent" contract = explicit error code + handling guidance, and
 * JOURNAL_WRITE_FAILED Same caliber; the "throwing explicit error" required by the person in charge ③ is not included in this module.
 * Explicit error code implementation, error message includes file path and expected/actual summary and guidance: retry or let main agent
 * Manually specify plan). Pure read verification, no disk writing → idempotent (hard requirement ④).
 *
 * [Review and Fix][O(n²)→O(Window)] journal default is permanently retained, and the file will increase to MB level; the old implementation is implemented every time
 * After appending readFileSync, the entire file is parsed line by line, and the hot path will parse the entire file every time it is requested/instructed/completed/estimated.
 * Reread. Change to read-only last window (JOURNAL_READBACK_WINDOW_BYTES):
 *   - O_APPEND ensures that the line just written must be at the end of the file; window ≥ the maximum size of a single line (body ≤ 4000 characters +
 *     data JSON ≤4000 characters, a single line is far less than 64KB) can be hit;
 *   - The starting point of the window may fall in the middle of the line → if parse fails on the first line, skip the bad line and continue;
 *   - Concurrent append interleaving will not squeeze new rows out of the window (this requires 64KB update rows to be written at the same instant,
 *     The probability is negligible; and failure is explicitly possible (retry).
 */
function deptMessageKeyDigest(record) {
    return JSON.stringify({
        v: record?.v,
        id: record?.id,
        planId: record?.planId,
        subtaskId: record?.subtaskId,
        kind: record?.kind,
        ts: record?.ts,
        bodyHead: String(record?.body ?? '').slice(0, 120),
    });
}
/** Readback window bytes: 64KB. The maximum size of a single row (body 4000 + data JSON 4000 + structure overhead) is much smaller than this. */
const JOURNAL_READBACK_WINDOW_BYTES = 64 * 1024;
/** Only a window (in bytes) from the end of the file is read; if the file is smaller than the window, the entire file is read. Read failures are caught by the caller. */
function readJournalTailWindow(path, windowBytes) {
    const { size } = statSync(path);
    const start = Math.max(0, size - windowBytes);
    const length = size - start;
    if (length <= 0)
        return '';
    const buffer = Buffer.alloc(length);
    const fd = openSync(path, 'r');
    try {
        let offset = 0;
        while (offset < length) {
            const read = readSync(fd, buffer, offset, length - offset, start + offset);
            if (read <= 0)
                break;
            offset += read;
        }
    }
    finally {
        closeSync(fd);
    }
    return buffer.toString('utf8');
}
function verifyJournalAppendReadback(path, expected) {
    let text;
    try {
        text = readJournalTailWindow(path, JOURNAL_READBACK_WINDOW_BYTES);
    }
    catch (error) {
        return {
            ok: false,
            error: `dsh-workplan: The journal readback verification cannot read the file path=${path}（${errorText(error)}）。`
                + 'Please retry; if it fails multiple times, please ask main agent to manually formulate plan.',
        };
    }
    const lines = text.split('\n').filter((line) => line.trim() !== '');
    const want = deptMessageKeyDigest(expected);
    /*
     * Only scan the last window: the first line of the window may be truncated (the window starts from the middle byte of the line), and parse will skip the window if it fails.
     * Bad lines continue; newly appended lines (digest matches) are guaranteed by O_APPEND to be at the end of the file and within the window.
     */
    for (const line of lines) {
        let parsed = null;
        try {
            parsed = JSON.parse(line);
        }
        catch {
            continue;
        }
        if (deptMessageKeyDigest(parsed) === want)
            return { ok: true };
    }
    const tail = lines.slice(-5);
    const actual = tail
        .map((line) => {
        try {
            return deptMessageKeyDigest(JSON.parse(line));
        }
        catch {
            return '<unparseable line>';
        }
    })
        .join(' | ');
    return {
        ok: false,
        error: `dsh-workplan: journal disk readback verification failed path=${path}: The key fields of the written content and the read back content are inconsistent.`
            + `Expectation=${want.slice(0, 300)} Actual (last${tail.length}OK)=${actual.slice(0, 300)}。`
            + 'Please retry; if it fails multiple times, please ask main agent to manually formulate plan.',
    };
}
/**
 * Play back traces in appending order (contract §2):
 *   - File does not exist → empty list (ok:true);
 *   - Bad rows (JSON is damaged or cannot be verified) are counted as skipped and will not be swallowed silently;
 *   - After kind/since filtering, intercept according to limit: default 500, upper limit 5000; latest=true takes the latest, otherwise takes the earliest;
 *   - planId is illegal or disk reading failed → explicit JOURNAL_READ_FAILED.
 */
export function readDeptMessages(planId, filter) {
    let path;
    try {
        path = deptJournalPath(planId);
    }
    catch (error) {
        return { ok: false, code: 'JOURNAL_READ_FAILED', error: errorText(error) };
    }
    if (!existsSync(path))
        return { ok: true, messages: [], skipped: 0 };
    let text;
    try {
        text = readFileSync(path, 'utf8');
    }
    catch (error) {
        return { ok: false, code: 'JOURNAL_READ_FAILED', error: errorText(error) };
    }
    const kind = filter?.kind;
    const since = typeof filter?.since === 'number' && Number.isFinite(filter.since)
        ? filter.since
        : null;
    const rawLimit = Number(filter?.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(Math.floor(rawLimit), MAX_READ_LIMIT)
        : DEFAULT_READ_LIMIT;
    const matched = [];
    let skipped = 0;
    for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed)
            continue;
        let parsed;
        try {
            parsed = JSON.parse(trimmed);
        }
        catch {
            skipped += 1;
            continue;
        }
        const verdict = validateDeptMessage(parsed);
        if (!verdict.ok) {
            skipped += 1;
            continue;
        }
        const message = verdict.value;
        if (kind !== undefined && message.kind !== kind)
            continue;
        if (since !== null && message.ts < since)
            continue;
        matched.push(message);
    }
    return { ok: true, messages: filter?.newest ? matched.slice(-limit) : matched.slice(0, limit), skipped };
}
/**
 * [3.0.6][Batch 2] Optional retention policy for trace directories (defaultOff).
 *
 * Auditing evidence should not be defaultDelete, so this function is only used in explicit configuration
 * `journalRetentionDays > 0` (or environment variable
 * `DSH_WORKPLAN_JOURNAL_RETENTION_DAYS`) is called. It only Delete simultaneously satisfies the following
 * Conditional file: Direct `.jsonl` ordinary file in the directory, the file name is a legal planId,
 * mtime is older than the retention days. Active plan will continue to be added, and mtime will remain new, so it will not be deleted accidentally.
 *
 * A maximum of `maxFiles` (default 200, upper limit 1000) oldest files can be deleted at a time to avoid one startup
 * Long-term blocking; Delete failure is no longer silently skipped - console.warn one line at a time and collected
 * `errors[]` of return value (ok remains true, compatible with existing callers).
 *
 * [Review fix] `excludePlanIds` (optional): file names (removed from.jsonl) are always consistent within the collection
 * Skip Delete to prevent plan that is "active but quiet" (no new messages for a long time, mtime becomes old) from being accidentally deleted.
 */
export function pruneJournal(options) {
    const days = Number(options?.retentionDays);
    if (!Number.isFinite(days) || days <= 0)
        return { ok: true, scanned: 0, deleted: [] };
    const dir = resolveJournalDir();
    let names;
    try {
        names = readdirSync(dir);
    }
    catch (error) {
        if (error?.code === 'ENOENT')
            return { ok: true, scanned: 0, deleted: [] };
        return { ok: false, scanned: 0, deleted: [], error: errorText(error) };
    }
    const now = Number.isFinite(options?.now) ? Number(options.now) : Date.now();
    const cutoff = now - days * 24 * 60 * 60 * 1000;
    const maxFiles = Math.max(0, Math.min(1000, Math.trunc(options?.maxFiles ?? 200)));
    const exclude = options?.excludePlanIds;
    const candidates = [];
    for (const name of names) {
        if (!name.endsWith('.jsonl'))
            continue;
        const planId = name.slice(0, -'.jsonl'.length);
        if (!PLAN_ID_PATTERN.test(planId))
            continue;
        // Active but quiet protection list: The registered plan will not be deleted even if the mtime expires.
        if (exclude?.has(planId))
            continue;
        const path = join(dir, name);
        try {
            const stat = lstatSync(path);
            // Only ordinary files are deleted; symbolic links are skipped (to prevent cross-border Delete).
            if (!stat.isFile() || stat.isSymbolicLink())
                continue;
            if (stat.mtimeMs >= cutoff)
                continue;
            candidates.push({ name, path, mtimeMs: stat.mtimeMs });
        }
        catch {
            // Failure of a single file's stat will not affect other files, and the total number will be faithfully reflected as scanned in the end.
            continue;
        }
    }
    candidates.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const deleted = [];
    const errors = [];
    for (const candidate of candidates.slice(0, maxFiles)) {
        try {
            unlinkSync(candidate.path);
            deleted.push(candidate.name);
        }
        catch (error) {
            // Single unlink failure is no longer silent: collect reasons + warn one by one (ok remains true compatible).
            const reason = `${candidate.name}: ${errorText(error)}`;
            errors.push(reason);
            console.warn(`dsh-workplan: Journal retention cleanup Delete failed ${reason} path=${candidate.path}`);
        }
    }
    const result = {
        ok: true,
        scanned: names.length,
        deleted,
    };
    if (errors.length > 0)
        result.errors = errors;
    return result;
}

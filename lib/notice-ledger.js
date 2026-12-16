/**
 * [3.0.6][Batch 3②] dsh-workplan dedicated notification ledger (notice ledger).
 *
 * Audit root cause: plugin notification that the only persistently visible channel is user/message, which is mixed with the user’s real input
 * In an event stream (source.kind can be distinguished, there is no plugin side authority ledger available for tool/front-end
 * direct consumption).
 *
 * Official constraints (dsh-agent-preset/skills/dsh-doc/references/practices.md:21):
 *  1. It is forbidden to add custom event types to Session - live Session.append cannot be opened.
 *     ignorable marker, the Session will refuse to be reopened after restart;
 *  2. appendPluginRecord() is reserved for the DSH experimental package and must not be used by this plugin;
 *  3. plugin’s own data should be placed in plugin’s own storage.
 *
 * Therefore v1 dedicated channel = plugin owns JSONL ledger (default ~/.dsh/workplan/notices.jsonl，
 * Can be overridden by DSH_WORKPLAN_NOTICES_FILE):
 *  - appendUserMessage: Each time a workplan notification is successfully placed, a line of ledger will be appended simultaneously;
 *  - The ledger line comes with sessionId/planId/kind/form/summary/text, which is machine-readable authority.
 *    Notification flow (different from user real input - real input will never enter this file);
 *  - Writing failure will not slow down notification delivery (user/message is the authoritative channel of the model and has passed
 *    Readback verification): Failed to proceed to memory ring buffer, make up for it when writing next time, try our best
 *    Never lose it, and never be silent.
 *
 * Discipline consistent with lessons.ts (batch 1): synchronous reads and writes, whole rows JSON, bad rows read-side skip/write-side
 * Leave it as is. Audit evidencedefault is retained permanently and does not rotate (with journalRetentionDays default 0
 * unanimous decision).
 *
 * [Review Fix][Batch 4] Governance and Security Hardening:
 *  - The upper limit of the number of lines NOTICE_LEDGER_MAX_LINES (default 5000, can be positive integer environment variable
 *    DSH_WORKPLAN_NOTICES_MAX_LINES coverage): If the limit is exceeded, it will be rewritten as "the latest N lines"
 *    (read all → take the last N → tmp+rename atomic replacement), rewrite failure best-effort does not drag down the write;
 *  - permission: Directory 0o700, file 0o600 (newly created in mode, existing files best-effort chmod);
 *  - Anti-symbolic link poisoning: lstatSync target file before writing/rewriting, if it is a symbolic link, skip writing and
 *    console.warn (no error thrown), never follow the link and write any path.
 */
import { appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
export const NOTICE_LEDGER_VERSION = 1;
/** The upper limit of the memory ring buffer when writing fails (try your best to make up for it, never empty it and discard it). */
export const NOTICE_LEDGER_OVERFLOW_MAX = 100;
/** The upper limit of ledger rows: if exceeded, it will be rewritten as "the latest N rows". Can be overridden by DSH_WORKPLAN_NOTICES_MAX_LINES (positive integer). */
export const NOTICE_LEDGER_MAX_LINES = 5000;
/** Maximum size of [3.5.3] ledger (default 4 MB): Even if a single row of durable is large, the total file size will not expand infinitely. Can be overridden by DSH_WORKPLAN_NOTICES_MAX_BYTES. */
export const NOTICE_LEDGER_MAX_BYTES = 4 * 1024 * 1024;
function errorText(error) {
    const text = error instanceof Error ? error.message : String(error);
    return text.slice(0, 500);
}
/** The upper limit of the number of parsed lines (env takes precedence, following the parsing style of resolveNoticeLedgerFile). */
function resolveNoticeLedgerMaxLines(env = process.env) {
    const raw = typeof env?.DSH_WORKPLAN_NOTICES_MAX_LINES === 'string'
        ? env.DSH_WORKPLAN_NOTICES_MAX_LINES.trim()
        : '';
    if (!raw)
        return NOTICE_LEDGER_MAX_LINES;
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : NOTICE_LEDGER_MAX_LINES;
}
function resolveNoticeLedgerMaxBytes(env = process.env) {
    const raw = typeof env?.DSH_WORKPLAN_NOTICES_MAX_BYTES === 'string'
        ? env.DSH_WORKPLAN_NOTICES_MAX_BYTES.trim()
        : '';
    if (!raw)
        return NOTICE_LEDGER_MAX_BYTES;
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed >= 1024 ? parsed : NOTICE_LEDGER_MAX_BYTES;
}
/** Count the number of lines in the text (calculated according to line breaks; the write disk of this module always ends with \n, and the number of lines == \n number). */
function countNewlines(text) {
    let count = 0;
    for (let i = 0; i < text.length; i += 1) {
        if (text.charCodeAt(i) === 10)
            count += 1;
    }
    return count;
}
/**
 * Double upper limit management on the number of rows and volume: If the total number of rows or the total number of bytes exceeds the upper limit after writing, it will be rewritten to "the latest N rows that are within the size budget".
 * Best-effort in the whole process: Any failure will only cause errors, never throw errors, and never drag down successful writes.
 */
function enforceNoticeLedgerCap(file, maxLines, maxBytes = resolveNoticeLedgerMaxBytes()) {
    if (!Number.isSafeInteger(maxLines) || maxLines <= 0)
        return;
    let text;
    try {
        text = readFileSync(file, 'utf8');
    }
    catch (error) {
        console.warn(`dsh-workplan: notice ledger row count failed (not rewritten) file=${file}（${errorText(error)}）`);
        return;
    }
    const total = countNewlines(text);
    const byteLen = Buffer.byteLength(text, 'utf8');
    const overBytes = Number.isSafeInteger(maxBytes) && maxBytes > 0 && byteLen > maxBytes;
    if (total <= maxLines && !overBytes)
        return;
    // Anti-symbolic link poisoning: Confirm that the target is an ordinary file before rewriting (TOCTOU reduces the scope; rename only changes the link itself and does not follow it, but it is skipped according to discipline).
    try {
        if (lstatSync(file).isSymbolicLink()) {
            console.warn(`dsh-workplan: notice ledger is a symbolic link, skip rewriting file=${file}`);
            return;
        }
    }
    catch (error) {
        console.warn(`dsh-workplan: notice ledger lstat failed before rewriting (not rewriting) file=${file}（${errorText(error)}）`);
        return;
    }
    const allLines = text.split('\n').filter((line) => line.trim() !== '');
    let kept = allLines.slice(-maxLines);
    if (overBytes && kept.length > 1) {
        let accBytes = 0;
        const trimmedByBytes = [];
        for (let i = kept.length - 1; i >= 0; i -= 1) {
            const lineBytes = Buffer.byteLength(kept[i], 'utf8') + 1;
            if (trimmedByBytes.length > 0 && accBytes + lineBytes > maxBytes)
                break;
            trimmedByBytes.push(kept[i]);
            accBytes += lineBytes;
        }
        kept = trimmedByBytes.reverse();
    }
    /*
     * An alarm must be left for [3.2.7][P1] overflow.
     */
    if (allLines.length > kept.length) {
        console.warn(`dsh-workplan: notice ledger exceeds the upper limit, the oldest is cropped ${allLines.length - kept.length} row (keep latest ${kept.length} OK, upper limit ${maxLines} row / ${Math.round(maxBytes / 1024)} KB）file=${file}`);
    }
    const body = kept.length > 0 ? `${kept.join('\n')}\n` : '';
    const tmp = `${file}.tmp-${process.pid}`;
    try {
        writeFileSync(tmp, body, { encoding: 'utf8', mode: 0o600 });
        renameSync(tmp, file);
    }
    catch (error) {
        console.warn(`dsh-workplan: notice ledger over-limit rewrite failed (retain original file) file=${file}（${errorText(error)}）`);
        try {
            unlinkSync(tmp);
        }
        catch {
            /* Temporary file cleanup failures can be ignored. */
        }
    }
}
/** ledger file location: default user home directory, retained across projects; test can be overridden by environment variables. */
export function resolveNoticeLedgerFile(env = process.env) {
    const override = typeof env?.DSH_WORKPLAN_NOTICES_FILE === 'string'
        ? env.DSH_WORKPLAN_NOTICES_FILE.trim()
        : '';
    if (override)
        return override;
    return join(homedir(), '.dsh', 'workplan', 'notices.jsonl');
}
function isRecord(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}
function coerceRecord(raw) {
    if (!isRecord(raw))
        return null;
    return {
        version: Number(raw.version) || NOTICE_LEDGER_VERSION,
        at: Number(raw.at) || 0,
        sessionId: typeof raw.sessionId === 'string' ? raw.sessionId : '',
        planId: typeof raw.planId === 'string' ? raw.planId : '',
        kind: typeof raw.kind === 'string' ? raw.kind : '',
        form: typeof raw.form === 'string' ? raw.form : '',
        summary: typeof raw.summary === 'string' ? raw.summary : '',
        text: typeof raw.text === 'string' ? raw.text : '',
        surfaceSeq: Number.isSafeInteger(Number(raw.surfaceSeq)) ? Number(raw.surfaceSeq) : -1,
        // [3.1.7][P1 U-43] additive optional key: no durable for old rows, zero read-side migration.
        ...(isRecord(raw.durable) ? { durable: raw.durable } : {}),
    };
}
/** Reading side: skipping bad lines does not bring down the entire copy ledger. */
export function readNoticeLedger(file = resolveNoticeLedgerFile()) {
    if (!existsSync(file))
        return [];
    let text = '';
    try {
        text = readFileSync(file, 'utf8');
    }
    catch {
        return [];
    }
    const out = [];
    for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed)
            continue;
        try {
            const parsed = coerceRecord(JSON.parse(trimmed));
            if (parsed)
                out.push(parsed);
        }
        catch {
            // Single-line corruption skipping: append-only files are not rewritten, and bad lines remain on the disk as they are.
        }
    }
    return out;
}
/** memory complement buffer: temporary storage when file writing fails, and the next write will be complemented first. */
let overflow = [];
/** Get the current backlog of missing rows (for observability/test). */
export function noticeLedgerOverflowSize() {
    return overflow.length;
}
function textOfMessage(message) {
    const content = message?.content;
    if (typeof content === 'string')
        return content;
    if (Array.isArray(content)) {
        return content
            .map((block) => (typeof block?.text === 'string' ? block.text : ''))
            .filter(Boolean)
            .join('\n');
    }
    return '';
}
/**
 * Append a line to notify ledger (synchronous, best effort).
 *
 * Whether writing (including patching) to @returns is successful; failed lines are left in the memory ring buffer to wait for the next patching.
 */
export function appendNoticeLedger(sessionId, message, file = resolveNoticeLedgerFile(), now = Date.now()) {
    const source = isRecord(message?.source) ? message.source : {};
    const record = {
        version: NOTICE_LEDGER_VERSION,
        at: now,
        sessionId: String(sessionId ?? ''),
        planId: typeof source.planId === 'string' ? source.planId
            : (typeof message?.planId === 'string' ? message.planId : ''),
        kind: typeof source.kind === 'string' ? source.kind : 'workplan',
        form: typeof source.form === 'string' ? source.form : 'notice',
        summary: typeof source.summary === 'string' ? source.summary : '',
        text: textOfMessage(message),
        surfaceSeq: typeof message?.seq === 'number' ? message.seq : -1,
        // [3.1.7][P1 U-43] pre-write log: durable payload is placed to disk (ledger in the buffer is updated here
        // Obtain a persistent copy within the crash window; consume monotonically on the playback side, never advance repeatedly).
        ...(isRecord(source.durable) ? { durable: source.durable } : {}),
    };
    return flushNoticeLedger(file, [JSON.stringify(record)]);
}
/**
 * Special entrance for [3.1.7][P1 U-43] ledger pre-write log: put a ** that has not yet been dropped into user/message**
 * workplan-update durable payload writes plugin's own JSONL synchronously. with appendNoticeLedger
 * Share the same file/permission/anti-link/line management/failure compensation discipline; failure only returns false (the caller
 * The buffer of memory is still there, and the user/message channel is then dumped), which will never bring down dispatch.
 */
export function appendWorkplanUpdateWAL(sessionId, durable, file = resolveNoticeLedgerFile(), now = Date.now()) {
    if (!isRecord(durable) || durable.kind !== 'workplan-update')
        return null;
    const walId = `wal-${now}-${Math.random().toString(36).slice(2, 10)}`;
    const record = {
        version: NOTICE_LEDGER_VERSION,
        at: now,
        sessionId: String(sessionId ?? ''),
        planId: typeof durable.planId === 'string' ? durable.planId : '',
        kind: 'workplan-update',
        form: 'wal',
        summary: '',
        text: '',
        surfaceSeq: -1,
        durable: { ...durable, walId },
    };
    return flushNoticeLedger(file, [JSON.stringify(record)]) ? walId : null;
}
/**
 * [3.1.7][P1 U-43] WAL Confirm marker: After the merged archive is actually in user/message, add each message in this batch
 * The updated walId is written as a form='wal-ack' line. The playback side only consumes** and does not correspond to ack**
 * wal line - that is, an update that is "buffered but crashed before being downloaded". ack and wal have the same file and discipline;
 * If it fails, it will only return false (the worst case scenario is that the replay will make up for one more revision of the same revision, and the monotonic gate will still be guarded).
 */
export function appendWorkplanUpdateWALAck(sessionId, planId, walIds, file = resolveNoticeLedgerFile(), now = Date.now()) {
    const ids = (Array.isArray(walIds) ? walIds : []).filter((id) => typeof id === 'string' && id !== '');
    if (ids.length === 0)
        return true;
    const record = {
        version: NOTICE_LEDGER_VERSION,
        at: now,
        sessionId: String(sessionId ?? ''),
        planId: String(planId ?? ''),
        kind: 'workplan-update',
        form: 'wal-ack',
        summary: '',
        text: '',
        surfaceSeq: -1,
        durable: { kind: 'workplan-update-wal-ack', planId: String(planId ?? ''), walIds: ids, at: now },
    };
    return flushNoticeLedger(file, [JSON.stringify(record)]);
}
/** First fill in the backlog of lines, and then write new lines; clear the buffer only after all are successful. */
function flushNoticeLedger(file, freshLines) {
    const pending = [...overflow, ...freshLines];
    // Anti-symbolic link poisoning: If the target is a symbolic link, writing will be skipped and an alarm will be issued (no error will be thrown, and the line will be buffered for next time).
    try {
        if (lstatSync(file).isSymbolicLink()) {
            console.warn(`dsh-workplan: notice ledger target is a symbolic link, skip writing file=${file}`);
            overflow = pending.slice(-NOTICE_LEDGER_OVERFLOW_MAX);
            return false;
        }
    }
    catch {
        /* File does not exist (ENOENT, first write) or lstat failed: hand over to appendFileSync for explicit success or failure. */
    }
    try {
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
        appendFileSync(file, `${pending.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 });
        try {
            // The existing file permission is tightened to 0o600 (best-effort; the new file has been overwritten by mode).
            chmodSync(file, 0o600);
        }
        catch {
            /* best-effort: permission tightening failure does not block addition. */
        }
        overflow = [];
        // Row number management (best-effort): If the limit is exceeded, it will be rewritten as "the latest N rows". If it fails, it will only warn and not delay the writing.
        enforceNoticeLedgerCap(file, resolveNoticeLedgerMaxLines());
        return true;
    }
    catch {
        overflow = pending.slice(-NOTICE_LEDGER_OVERFLOW_MAX);
        return false;
    }
}

// 11.5.0 Universal cross-format deterministic assembler (0 tokens):
//   - DAG terminal-lane auto-selection (intermediate slices already consumed by downstream lanes in the same package are no longer stacked twice);
//   - HTML section/body overlap dedup guard + generic deliverable duplicate/corruption self-check (detectDeliverableCorruption);
//   - Supports JSON / CSV / HTML / cross-format (CSV+MD → JSON lossless transcoding) + smart summary metadata key backfill.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
function looksLikePath(value) {
    return /[\\/]|\.[A-Za-z0-9]{1,8}$/.test(value);
}
function firstFileArtifact(report, fallbackDeliverable) {
    for (const artifact of report?.artifacts ?? []) {
        const path = String(artifact.path ?? '').trim();
        if (path && looksLikePath(path))
            return { ...artifact, path };
    }
    const cleanFallback = String(fallbackDeliverable ?? '').trim();
    if (cleanFallback && looksLikePath(cleanFallback)) {
        return { path: cleanFallback, bytes: null, sha256: null };
    }
    return null;
}
function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function deepMergeInto(target, source) {
    for (const [key, value] of Object.entries(source)) {
        const current = target[key];
        if (isPlainObject(current) && isPlainObject(value))
            deepMergeInto(current, value);
        else if (Array.isArray(current) && Array.isArray(value))
            target[key] = [...current, ...value];
        else
            target[key] = value;
    }
    return target;
}
function mergeJsonValues(values) {
    if (values.length === 0)
        return {};
    if (values.every(isPlainObject)) {
        const out = {};
        for (const value of values)
            deepMergeInto(out, value);
        return out;
    }
    if (values.every((value) => Array.isArray(value)))
        return values.flatMap((value) => value);
    return values;
}
function tryParse(text) {
    try {
        return { ok: true, value: JSON.parse(text) };
    }
    catch {
        return { ok: false };
    }
}
function normRelAssemble(raw) {
    return String(raw ?? '')
        .trim()
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/\\/g, '/')
        .replace(/^\.\//, '');
}
export function analyzeAssemble(mergeNode, lanes, reports, cwd) {
    // 11.5.0 same-package DAG terminal-lane detection: if lane A has been consumed by another lane B in the same package (B.dependsOn includes A.id or B.inputs includes A's artifact),
    // then B is already the integrated artifact; merge assembles terminal lanes only, completely eliminating "the main report being stuffed with duplicate fragments".
    const consumedLaneIds = new Set();
    const laneOutputs = lanes.map((lane, index) => {
        const outSet = new Set();
        const deliv = normRelAssemble(lane?.deliverable ?? '');
        if (deliv)
            outSet.add(deliv);
        const art = firstFileArtifact(reports[index], lane?.deliverable ?? '');
        if (art?.path) {
            const nArt = normRelAssemble(art.path);
            if (nArt)
                outSet.add(nArt);
        }
        return outSet;
    });
    for (let i = 0; i < lanes.length; i += 1) {
        const laneA = lanes[i];
        if (!laneA)
            continue;
        const outA = laneOutputs[i];
        for (let k = 0; k < lanes.length; k += 1) {
            if (i === k)
                continue;
            const laneB = lanes[k];
            if (!laneB)
                continue;
            if (laneB.dependsOn.includes(laneA.id)) {
                consumedLaneIds.add(laneA.id);
                break;
            }
            const bInputs = new Set(laneB.inputs.map(normRelAssemble).filter(Boolean));
            for (const outPath of outA) {
                if (bInputs.has(outPath)) {
                    consumedLaneIds.add(laneA.id);
                    break;
                }
            }
            if (consumedLaneIds.has(laneA.id))
                break;
        }
    }
    const terminalIndices = lanes
        .map((lane, idx) => (lane && !consumedLaneIds.has(lane.id) ? idx : -1))
        .filter((idx) => idx >= 0);
    const useTerminalSubset = terminalIndices.length > 0 && terminalIndices.length < lanes.length;
    const activeIndices = useTerminalSubset ? terminalIndices : lanes.map((_, idx) => idx);
    const skippedConsumedLanes = useTerminalSubset
        ? lanes.filter((lane) => lane && consumedLaneIds.has(lane.id)).map((lane) => lane.id)
        : [];
    const chunks = [];
    const gaps = [];
    for (const index of activeIndices) {
        const lane = lanes[index];
        const artifact = firstFileArtifact(reports[index], lane?.deliverable ?? '');
        if (!artifact) {
            gaps.push(`Lane ${lane?.id ?? index + 1} has no file artifact to concatenate`);
            continue;
        }
        const absolute = isAbsolute(artifact.path) ? artifact.path : resolve(cwd, artifact.path);
        if (!existsSync(absolute)) {
            gaps.push(`Lane ${lane?.id ?? index + 1} artifact does not exist: ${artifact.path}`);
            continue;
        }
        try {
            const text = readFileSync(absolute, 'utf8');
            const parsed = tryParse(text);
            chunks.push({
                lane: lane?.id ?? String(index + 1),
                path: artifact.path,
                bytes: statSync(absolute).size,
                text,
                parsed: parsed.ok,
                ...(parsed.ok ? { value: parsed.value } : {}),
            });
        }
        catch (error) {
            gaps.push(`Lane ${lane?.id ?? index + 1} artifact read failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    const deliverable = String(mergeNode.deliverable ?? '').trim();
    const extMatch = /\.[A-Za-z0-9]{1,8}$/.exec(deliverable);
    const goalText = `${mergeNode.goal} ${mergeNode.acceptance.map((item) => item.text).join(' ')}`;
    const allParsed = chunks.length > 0 && chunks.every((chunk) => chunk.parsed);
    return {
        chunks,
        gaps,
        allJson: allParsed,
        allObjects: allParsed && chunks.every((chunk) => isPlainObject(chunk.value)),
        allArrays: allParsed && chunks.every((chunk) => Array.isArray(chunk.value)),
        anyHtml: chunks.some((chunk) => /<!doctype|<html|<section|<div|<body/i.test(chunk.text.slice(0, 400))),
        deliverableExt: (extMatch?.[0] ?? '').toLowerCase(),
        goalMentionsJson: /json/i.test(goalText),
        ...(skippedConsumedLanes.length > 0 ? { skippedConsumedLanes } : {}),
    };
}
export function planAssemble(analysis, requested) {
    const mode = String(requested ?? 'auto');
    const describe = () => {
        const total = analysis.chunks.length;
        const kinds = analysis.allObjects
            ? 'valid JSON object'
            : analysis.allArrays
                ? 'valid JSON array'
                : analysis.allJson
                    ? 'valid JSON'
                    : analysis.anyHtml
                        ? 'HTML text'
                        : 'text';
        const skipNote = analysis.skippedConsumedLanes && analysis.skippedConsumedLanes.length > 0
            ? ` (skipped ${analysis.skippedConsumedLanes.join(', ')} already absorbed by terminal lanes)`
            : '';
        return `${total} terminal artifacts, all ${kinds}${skipNote}`;
    };
    if (mode === 'none') {
        return { mode: 'none', reason: 'The model explicitly requested no assembly (the lanes already produced the final files directly)', conflict: false, question: '' };
    }
    if (analysis.gaps.length > 0) {
        return { mode: mode === 'json' ? 'json' : 'concat', reason: `Lane artifacts are missing (${analysis.gaps.length} places)`, conflict: false, question: '' };
    }
    if (mode === 'csv' || analysis.deliverableExt === '.csv' || analysis.deliverableExt === '.tsv') {
        return {
            mode: 'csv',
            reason: `${describe()}, merged by column headers (one header row kept)`,
            conflict: false,
            question: '',
        };
    }
    if (!analysis.allJson) {
        const expectsJsonFile = analysis.deliverableExt === '.json' || analysis.goalMentionsJson;
        if (mode === 'json' || (mode === 'auto' && expectsJsonFile)) {
            return {
                mode: 'json',
                reason: `${describe()}, transcoded deterministically cross-format with 0 tokens into valid JSON`,
                conflict: false,
                question: '',
            };
        }
        return { mode: 'concat', reason: `${describe()}, concatenated in text order`, conflict: false, question: '' };
    }
    if (mode === 'json' || mode === 'auto') {
        return { mode: 'json', reason: `${describe()}, merged as JSON`, conflict: false, question: '' };
    }
    const expectsJsonFile = analysis.deliverableExt === '.json' || analysis.goalMentionsJson;
    if (!expectsJsonFile) {
        return { mode: 'concat', reason: `${describe()}, concatenated as text per the model's opinion`, conflict: false, question: '' };
    }
    return {
        mode: 'json',
        reason: `${describe()} and the final artifact is JSON, automatically merging as valid JSON`,
        conflict: false,
        question: '',
    };
}
const FULL_HTML_DOC = /<!doctype\s+html|<html\b/i;
function pickHtmlShellIndex(chunks) {
    let best = -1;
    let bestScore = -1;
    for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i];
        if (!FULL_HTML_DOC.test(chunk.text))
            continue;
        const hasSlots = /\bid=["']slot-[^"']+["']/i.test(chunk.text) ? 1 : 0;
        const score = hasSlots * 10_000_000 + chunk.text.length;
        if (score > bestScore) {
            bestScore = score;
            best = i;
        }
    }
    return best;
}
function stripFragmentWrappers(html) {
    const styles = [];
    const scripts = [];
    let rest = html
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (block) => {
        styles.push(block);
        return '';
    })
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (block) => {
        scripts.push(block);
        return '';
    });
    // If a fragment unexpectedly carries an outer shell, extract the body contents to avoid duplicate <html>/<body>
    const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(rest);
    if (bodyMatch) {
        rest = bodyMatch[1] ?? '';
    }
    else {
        rest = rest
            .replace(/<!doctype[^>]*>/gi, '')
            .replace(/<\/?(?:html|head|body)\b[^>]*>/gi, '');
    }
    return { styles, scripts, body: rest.trim() };
}
function slotCandidateIds(fragmentPath, fragmentBody) {
    const text = `${fragmentPath} ${fragmentBody.slice(0, 240)}`.toLowerCase();
    const ids = [];
    if (/scenario|base|optimistic|pessimistic|情景|走势/.test(text))
        ids.push('slot-scenarios');
    if (/trigger|condition|触发/.test(text))
        ids.push('slot-triggers');
    if (/risk|风险/.test(text))
        ids.push('slot-risks');
    if (/gap|缺口|数据不足/.test(text))
        ids.push('slot-gaps');
    if (/glossary|term|术语|名词/.test(text))
        ids.push('slot-glossary');
    if (/assumption|假设|不确定/.test(text))
        ids.push('slot-assumptions');
    return ids;
}
function injectIntoSlot(shell, slotId, content) {
    const escapedId = slotId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Match an empty slot (containing only comments, whitespace, or an empty child placeholder div), keep the outer container tag and replace the inner placeholder
    const pattern = new RegExp(`(<(?:div|section)\\b[^>]*\\bid=["']${escapedId}["'][^>]*>)([\\s\\S]*?)(<\\/(?:div|section)>)`, 'i');
    const match = pattern.exec(shell);
    if (!match)
        return { html: shell, inserted: false };
    const inner = match[2] ?? '';
    const innerWithoutPlaceholders = inner
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<div\b[^>]*>\s*<\/div>/gi, '')
        .trim();
    if (innerWithoutPlaceholders.length > 0)
        return { html: shell, inserted: false };
    const replaced = `${match[1]}\n${content}\n${match[3]}`;
    return {
        html: `${shell.slice(0, match.index)}${replaced}${shell.slice(match.index + match[0].length)}`,
        inserted: true,
    };
}
function stripHtmlTagsCompact(html) {
    return html
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/\s+/g, ' ')
        .trim();
}
function extractNormalizedHtmlHeadings(html, maxTagLevel = 3) {
    const re = maxTagLevel === 2
        ? /<h[1-2]\b[^>]*>([\s\S]*?)<\/h[1-2]>/gi
        : /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi;
    const out = [];
    let m;
    while ((m = re.exec(html)) !== null) {
        const clean = stripHtmlTagsCompact(m[1] ?? '').toLowerCase();
        if (clean.length >= 2)
            out.push(clean);
    }
    return out;
}
/**
 * 11.5.0 Generic structural-corruption self-check (0 tokens):
 * - .json: validate strict JSON syntax;
 * - .html/.htm: catch multiple <!DOCTYPE>/<html> shells or highly duplicated sets of major headings (double-stacked corruption).
 */
export function detectDeliverableCorruption(filePath, rawText) {
    const cleanPath = String(filePath ?? '').trim().toLowerCase();
    const text = String(rawText ?? '');
    if (!cleanPath || !text.trim())
        return null;
    if (cleanPath.endsWith('.json')) {
        try {
            JSON.parse(text);
            return null;
        }
        catch (error) {
            return `JSON syntax is corrupted (${filePath}): ${error instanceof Error ? error.message : String(error)}`;
        }
    }
    if (cleanPath.endsWith('.html') || cleanPath.endsWith('.htm')) {
        const doctypeCount = (text.match(/<!doctype\s+html\b/gi) ?? []).length;
        const htmlTagCount = (text.match(/<html\b/gi) ?? []).length;
        if (doctypeCount > 1 || htmlTagCount > 1) {
            return `HTML structure is corrupted (${filePath}): detected ${Math.max(doctypeCount, htmlTagCount)} <html> document shells concatenated repeatedly`;
        }
        const majorHeadings = extractNormalizedHtmlHeadings(text, 2).filter((h) => h.length >= 4);
        if (majorHeadings.length >= 4) {
            const counts = new Map();
            for (const h of majorHeadings)
                counts.set(h, (counts.get(h) ?? 0) + 1);
            const totalDistinct = counts.size;
            const duplicatedDistinct = [...counts.values()].filter((c) => c >= 2).length;
            if (duplicatedDistinct >= 2 && duplicatedDistinct / totalDistinct >= 0.5) {
                return `HTML structure is corrupted (${filePath}): ${duplicatedDistinct}/${totalDistinct} sets of major headings appear repeatedly; the whole document appears to have been concatenated twice`;
            }
        }
    }
    return null;
}
/**
 * Smart merge of HTML documents and fragments:
 * Always use the complete `<!DOCTYPE html>` shell as the trunk, skipping overlapping fragments already embedded in the shell,
 * then extract each fragment's `<style>` and inject it into `<head>`, inject `<script>` before `</body>`, and place the HTML body safely by semantic slot or before `</main>`/`</body>`,
 * never concatenating `<style>` raw before `<!DOCTYPE html>`, and never stacking already-absorbed fragments again.
 */
export function assembleHtmlChunks(chunks) {
    const shellIndex = pickHtmlShellIndex(chunks);
    if (shellIndex < 0) {
        return chunks.map((chunk) => chunk.text).join('\n');
    }
    let doc = chunks[shellIndex].text;
    const shellHeadings = new Set(extractNormalizedHtmlHeadings(doc, 3));
    const shellPlain = stripHtmlTagsCompact(doc).toLowerCase();
    const allStyles = [];
    const allScripts = [];
    const unplacedBodies = [];
    for (let i = 0; i < chunks.length; i += 1) {
        if (i === shellIndex)
            continue;
        const chunk = chunks[i];
        const extracted = stripFragmentWrappers(chunk.text);
        if (!extracted.body)
            continue;
        // HTML section/body overlap dedup guard: if the shell already contains ≥60% of the fragment's core headings or its full signature passage, the terminal shell has already embedded the fragment, so skip injection
        const fragHeadings = extractNormalizedHtmlHeadings(extracted.body, 3);
        let matchedHeadings = 0;
        for (const h of fragHeadings) {
            if (shellHeadings.has(h) || shellPlain.includes(h))
                matchedHeadings += 1;
        }
        const headingOverlap = fragHeadings.length > 0 && matchedHeadings / fragHeadings.length >= 0.6;
        const fragPlain = stripHtmlTagsCompact(extracted.body).toLowerCase();
        const leadNeedle = fragPlain.slice(0, Math.min(140, fragPlain.length));
        const textOverlap = leadNeedle.length >= 80 && shellPlain.includes(leadNeedle);
        if (headingOverlap || textOverlap) {
            continue;
        }
        allStyles.push(...extracted.styles);
        allScripts.push(...extracted.scripts);
        let placed = false;
        for (const slotId of slotCandidateIds(chunk.path, extracted.body)) {
            const attempt = injectIntoSlot(doc, slotId, extracted.body);
            if (attempt.inserted) {
                doc = attempt.html;
                placed = true;
                break;
            }
        }
        if (!placed)
            unplacedBodies.push(extracted.body);
    }
    if (allStyles.length > 0) {
        const styleBlock = `${allStyles.join('\n')}\n`;
        if (/<\/head>/i.test(doc)) {
            doc = doc.replace(/<\/head>/i, (tag) => `${styleBlock}${tag}`);
        }
        else if (/<body\b[^>]*>/i.test(doc)) {
            doc = doc.replace(/<body\b[^>]*>/i, (tag) => `${styleBlock}${tag}`);
        }
        else {
            doc = `${styleBlock}${doc}`;
        }
    }
    if (unplacedBodies.length > 0) {
        const bodyBlock = `\n${unplacedBodies.join('\n')}\n`;
        if (/<\/main>/i.test(doc)) {
            doc = doc.replace(/<\/main>/i, (tag) => `${bodyBlock}${tag}`);
        }
        else if (/<\/body>/i.test(doc)) {
            doc = doc.replace(/<\/body>/i, (tag) => `${bodyBlock}${tag}`);
        }
        else {
            doc = `${doc}${bodyBlock}`;
        }
    }
    if (allScripts.length > 0) {
        const scriptBlock = `\n${allScripts.join('\n')}\n`;
        if (/<\/body>/i.test(doc)) {
            doc = doc.replace(/<\/body>/i, (tag) => `${scriptBlock}${tag}`);
        }
        else {
            doc = `${doc}${scriptBlock}`;
        }
    }
    return doc;
}
function coerceCell(raw) {
    const trimmed = raw.trim();
    if (trimmed === 'true')
        return true;
    if (trimmed === 'false')
        return false;
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed))
            return parsed;
    }
    return raw;
}
/** RFC-4180-compatible CSV/TSV parser (supports quoted commas and newlines; 0-token structured JSON conversion) */
export function parseDelimitedTable(rawText, delimiter = ',') {
    const text = String(rawText ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
    if (!text)
        return null;
    const matrix = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    cell += '"';
                    i += 1;
                }
                else {
                    inQuotes = false;
                }
            }
            else {
                cell += ch;
            }
            continue;
        }
        if (ch === '"') {
            inQuotes = true;
        }
        else if (ch === delimiter) {
            row.push(cell.trim());
            cell = '';
        }
        else if (ch === '\n') {
            row.push(cell.trim());
            if (row.some((item) => item.length > 0))
                matrix.push(row);
            row = [];
            cell = '';
        }
        else {
            cell += ch;
        }
    }
    row.push(cell.trim());
    if (row.some((item) => item.length > 0))
        matrix.push(row);
    if (matrix.length < 1)
        return null;
    const rawHeaders = matrix[0];
    if (rawHeaders.length < 2 && matrix.length < 2)
        return null;
    const headers = rawHeaders.map((h, idx) => h || `col_${idx + 1}`);
    const rows = [];
    for (let r = 1; r < matrix.length; r += 1) {
        const line = matrix[r];
        const obj = {};
        for (let c = 0; c < headers.length; c += 1) {
            obj[headers[c]] = coerceCell(line[c] ?? '');
        }
        rows.push(obj);
    }
    return { headers, rows };
}
function parseMarkdownOrTextChunk(chunk) {
    const lines = chunk.text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const headings = lines
        .map((line) => /^#{1,6}\s+(.+)$/.exec(line.trim())?.[1]?.trim())
        .filter((item) => Boolean(item));
    return {
        format: chunk.path.toLowerCase().endsWith('.md') ? 'markdown' : 'text',
        sourcePath: chunk.path,
        bytes: chunk.bytes,
        ...(headings.length > 0 ? { headings } : {}),
        text: chunk.text,
    };
}
function looksDelimited(chunk) {
    const lower = chunk.path.toLowerCase();
    if (lower.endsWith('.tsv'))
        return '\t';
    if (lower.endsWith('.csv'))
        return ',';
    const firstLine = chunk.text.replace(/^\uFEFF/, '').split(/\r?\n/)[0] ?? '';
    if (firstLine.includes('\t'))
        return '\t';
    if ((firstLine.match(/,/g) ?? []).length >= 1 && /\n/.test(chunk.text.trim()))
        return ',';
    return null;
}
function transcodeChunksToJson(chunks) {
    const lanes = {};
    for (const chunk of chunks) {
        if (chunk.parsed) {
            lanes[chunk.lane] = {
                format: 'json',
                sourcePath: chunk.path,
                bytes: chunk.bytes,
                data: chunk.value,
            };
            continue;
        }
        const delim = looksDelimited(chunk);
        const table = delim ? parseDelimitedTable(chunk.text, delim) : null;
        if (table && table.headers.length >= 2) {
            lanes[chunk.lane] = {
                format: delim === '\t' ? 'tsv' : 'csv',
                sourcePath: chunk.path,
                bytes: chunk.bytes,
                headers: table.headers,
                rowCount: table.rows.length,
                rows: table.rows,
            };
            continue;
        }
        lanes[chunk.lane] = parseMarkdownOrTextChunk(chunk);
    }
    return {
        schema: 'dsh-workplan/assembled-v1',
        assembledAt: new Date().toISOString(),
        laneCount: chunks.length,
        lanes,
    };
}
function enrichMergedJsonMetadata(payload, mergeNode, chunks) {
    const requiredKeys = new Set();
    for (const acc of mergeNode.acceptance ?? []) {
        if (acc.check?.kind === 'json_keys') {
            for (const key of acc.check.keys)
                requiredKeys.add(key);
        }
    }
    if (requiredKeys.has('sources') && !('sources' in payload)) {
        const sources = [];
        const seen = new Set();
        for (const chunk of chunks) {
            if (chunk.path && !seen.has(chunk.path)) {
                seen.add(chunk.path);
                sources.push(chunk.path);
            }
            if (isPlainObject(chunk.value)) {
                for (const key of ['source', 'data_source_note']) {
                    const v = chunk.value[key];
                    if (typeof v === 'string' && v.trim() && !seen.has(v.trim())) {
                        seen.add(v.trim());
                        sources.push(v.trim());
                    }
                }
            }
        }
        if (sources.length > 0)
            payload.sources = sources;
    }
    if (requiredKeys.has('as_of') && !('as_of' in payload)) {
        const dates = [];
        for (const chunk of chunks) {
            if (!isPlainObject(chunk.value))
                continue;
            for (const key of ['as_of', 'date', 'generated_at']) {
                const v = chunk.value[key];
                if (typeof v === 'string' && v.trim())
                    dates.push(v.trim());
            }
        }
        if (dates.length > 0) {
            dates.sort((a, b) => b.localeCompare(a));
            payload.as_of = dates[0];
        }
    }
}
export function writeAssembled(analysis, mergeNode, cwd, mode, reason) {
    const deliverable = String(mergeNode.deliverable ?? '').trim();
    if (mode === 'none' || !deliverable || !looksLikePath(deliverable)) {
        return { ok: true, gaps: [], artifact: null, mode: 'none', reason };
    }
    if (analysis.gaps.length > 0) {
        return { ok: false, gaps: analysis.gaps, artifact: null, mode: 'none', reason };
    }
    if (analysis.chunks.length === 0) {
        return { ok: false, gaps: ['No lane artifacts to assemble'], artifact: null, mode: 'none', reason };
    }
    let body;
    if (mode === 'json') {
        const payload = analysis.allJson
            ? mergeJsonValues(analysis.chunks.map((chunk) => chunk.value))
            : transcodeChunksToJson(analysis.chunks);
        if (isPlainObject(payload)) {
            enrichMergedJsonMetadata(payload, mergeNode, analysis.chunks);
        }
        body = `${JSON.stringify(payload, null, 2)}\n`;
    }
    else if (mode === 'csv') {
        const merged = mergeCsv(analysis.chunks);
        if (!merged.ok) {
            return { ok: false, gaps: merged.gaps, artifact: null, mode: 'none', reason };
        }
        body = merged.body;
    }
    else {
        const separator = mergeNode.assemble?.separator ?? '\n';
        const isHtmlTarget = analysis.deliverableExt === '.html' ||
            analysis.deliverableExt === '.htm' ||
            analysis.anyHtml;
        const hasShell = isHtmlTarget && pickHtmlShellIndex(analysis.chunks) >= 0;
        body = hasShell
            ? assembleHtmlChunks(analysis.chunks)
            : analysis.chunks.map((chunk) => chunk.text).join(separator);
    }
    const outAbs = isAbsolute(deliverable) ? deliverable : resolve(cwd, deliverable);
    try {
        mkdirSync(dirname(outAbs), { recursive: true });
        writeFileSync(outAbs, body, 'utf8');
        return { ok: true, gaps: [], artifact: { path: deliverable, bytes: statSync(outAbs).size, sha256: null }, mode, reason };
    }
    catch (error) {
        return {
            ok: false,
            gaps: [`Failed to write the assembled merge file: ${error instanceof Error ? error.message : String(error)}`],
            artifact: null,
            mode: 'none',
            reason,
        };
    }
}
function mergeCsv(chunks) {
    const text = (chunk) => String(chunk.text ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
    const first = chunks[0];
    if (!first)
        return { ok: false, gaps: ['No lane artifacts to assemble'] };
    const firstLines = text(first).split('\n').filter((line) => line.trim().length > 0);
    const header = firstLines[0]?.trim() ?? '';
    if (!header)
        return { ok: false, gaps: [`Lane ${first.lane} CSV has no header`] };
    const rows = [];
    const gaps = [];
    for (const chunk of chunks) {
        const lines = text(chunk).split('\n').filter((line) => line.trim().length > 0);
        const chunkHeader = lines[0]?.trim() ?? '';
        if (chunkHeader !== header) {
            gaps.push(`Lane ${chunk.lane} CSV column headers do not match the first: ${chunkHeader.slice(0, 120)}`);
            continue;
        }
        rows.push(...lines.slice(1));
    }
    if (gaps.length > 0)
        return { ok: false, gaps };
    return { ok: true, body: `${header}\n${rows.join('\n')}\n` };
}

// 11.4.0 Host contract: built for DSH 0.3.0-rc.1 native capabilities (minimal structural declarations, safe degradation).
//
// Design discipline:
//   1) Declare only the fields actually used; do not copy host internals; ignore any extra fields the host provides;
//   2) Mark optional capabilities explicitly with `?`; capabilities/adapters degrade gracefully when they are missing;
//   3) Native integration with DSH 0.3.0-rc.1: exec.concludeTurn(), tools.restrict({ allow }), tools.guard(),
//      subagents.sendMessage/selectModel/maxDepth, tokenMeter.contextPressure,
//      subagent/start|end, agent/turn-stopping, agent/disposed, tools/result;
//   4) Do not use as never to force type escape hatches.
/* ───────────────────────── XI. Plain-text extraction ───────────────────────── */
function isTextBlock(block) {
    if (!block || typeof block !== 'object')
        return false;
    const record = block;
    return record.type === 'text' && typeof record.text === 'string';
}
export function extractTextContent(content) {
    if (typeof content === 'string')
        return content;
    if (!Array.isArray(content))
        return '';
    const pieces = [];
    for (const block of content) {
        if (isTextBlock(block))
            pieces.push(block.text);
    }
    return pieces.join('\n');
}

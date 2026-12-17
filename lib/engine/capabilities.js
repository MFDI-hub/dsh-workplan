// 11.2.0 Host capability probing: never assume a host version; use whatever capabilities are available and degrade robustly when they are missing.
function hasMethod(value, name) {
    return !!value && typeof value === 'object' && typeof value[name] === 'function';
}
export function probeCapabilities(ctx) {
    const subagents = ctx.get('subagents');
    const questions = ctx.get('userQuestions');
    const sandbox = ctx.get('sandbox');
    const changes = ctx.get('workspaceChanges');
    const tokenMeter = ctx.get('tokenMeter');
    const hasSubagents = hasMethod(subagents, 'startActivation');
    let spawnCaps;
    if (hasSubagents && typeof subagents?.getProvider === 'function') {
        try {
            spawnCaps = subagents.getProvider('spawn')?.capabilities;
        }
        catch {
            spawnCaps = undefined;
        }
    }
    return {
        subagents: hasSubagents,
        capacity: hasMethod(subagents, 'capacityOf'),
        outputSchema: hasSubagents && (spawnCaps === undefined || spawnCaps.outputSchema === true),
        agentOptions: hasSubagents && (spawnCaps === undefined || spawnCaps.agentOptions === true),
        depthLimit: hasSubagents && spawnCaps?.depthLimit === true,
        sendMessage: hasMethod(subagents, 'sendMessage'),
        selectModel: hasMethod(subagents, 'selectModel'),
        tokenMeter: hasMethod(tokenMeter, 'contextPressure') || hasMethod(tokenMeter, 'measure'),
        toolRestrict: hasMethod(ctx.tools, 'restrict'),
        toolGuard: hasMethod(ctx.tools, 'guard'),
        userQuestions: hasMethod(questions, 'ask') || hasMethod(questions, 'askTimed'),
        sandbox: hasMethod(sandbox, 'confine'),
        workspaceChanges: hasMethod(changes, 'summary') || hasMethod(changes, 'diff'),
        sessions: hasMethod(ctx.get('sessions'), 'get'),
        llm: hasMethod(ctx.llm, 'stream'),
        webServer: hasMethod(ctx.get('webServer'), 'register'),
        systemPrompt: hasMethod(ctx.systemPrompt, 'section'),
        tools: hasMethod(ctx.tools, 'register'),
    };
}
export function hostCapacity(ctx, agent, configured, max = 8) {
    const subagents = ctx.get('subagents');
    let available = 2;
    if (agent && subagents && typeof subagents.capacityOf === 'function') {
        try {
            const capacity = subagents.capacityOf(agent);
            available = Math.max(1, Math.floor(capacity.limit) - Math.max(0, Math.floor(capacity.running)));
        }
        catch {
            available = 2;
        }
    }
    if (typeof configured === 'number') {
        available = Math.min(available, Math.max(1, Math.floor(configured)));
    }
    return Math.max(1, Math.min(max, available));
}
export function capabilityNotes(caps) {
    const notes = [];
    if (!caps.subagents)
        notes.push('Host has no subagents service: subagents cannot be dispatched; plans can only wait at pending execution');
    if (!caps.capacity)
        notes.push('Host has no capacityOf: concurrency uses configured/conservative values');
    if (!caps.outputSchema)
        notes.push('Host does not support outputSchema: subagent completion falls back to active check-in and the text-evidence protocol');
    if (!caps.userQuestions)
        notes.push('Host has no questions service: plans stop at awaiting-confirm when confirmation is required');
    if (!caps.sandbox)
        notes.push('Host has no sandbox: tool restriction and parent-level auditing provide the fallback');
    if (!caps.workspaceChanges)
        notes.push('Host has no workspaceChanges: read-only audits inspect only declared artifacts');
    if (!caps.sessions)
        notes.push('Host has no sessions: subtasks fall back to character estimates for usage accounting');
    return notes;
}
export function canUseOutputSchema(caps) {
    return caps.subagents && caps.outputSchema;
}
export function canUseAgentOptions(caps) {
    return caps.subagents && caps.agentOptions;
}

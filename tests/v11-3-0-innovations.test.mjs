// 11.3.0 Seven-innovation regression acceptance test:
//   1) Evidence-reading reviewer (feeds excerpts of real on-disk HTML/JSON/CSV deliverables to the judge)
//   2) Generic cross-format 0-token binder (CSV/TSV/Markdown auto lossless transcode and merge into valid JSON)
//   3) Merge-repair gaps truly cleared (fixes the assembled.gaps deadlock and JSON syntax validation)
//   4) Monotonic incremental watermark accounting (continueChild hot continuation never double-bills)
//   5) 0-token local merge permanently exempt from budget/request caps (never falsely paused at 99%)
//   6) Pre-flight synchronous safety check + memory inheritance on replan (budget lower-bound validation / resume synchronous precheck / replan never asks twice)
//   7) DSH 0.3.0-rc.1 lifecycle auto-reconciliation (present + turn-stopping auto-close / disposed release / offline cleanup & unified progress)

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

import { apply, PLUGIN_VERSION } from '../lib/host.js';
import { judgeNode } from '../lib/engine/judge.js';
import { analyzeAssemble, planAssemble, writeAssembled } from '../lib/engine/assemble.js';
import { classifyFailure, createSubagentExecutor10 } from '../lib/engine/executor.js';
import { createPlan10, planProgress } from '../lib/engine/plan.js';
import { billed, CACHE_READ_WEIGHT, estimateNodeTokens, Ledger10 } from '../lib/engine/ledger.js';
import { runPlan10 } from '../lib/engine/scheduler.js';
import { WorkplanService10 } from '../lib/engine/service.js';
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs';

function makeNode(overrides = {}) {
  return {
    id: 'M1',
    kind: 'merge',
    parentId: 'P1',
    title: 'Merge main report',
    goal: 'Synthesize the final report',
    inputs: ['L1.1', 'L1.2'],
    deliverable: 'out/report.html',
    acceptance: [{ id: 'A1', text: 'Includes the full analysis body' }],
    quality: [],
    dependsOn: ['L1.1', 'L1.2'],
    readOnly: false,
    workload: 'small',
    taskKind: 'doc',
    steps: [],
    effort: 'low',
    effortReason: '',
    effortSource: 'model',
    budget: { maxTokens: 10_000, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
    state: 'ready',
    attempts: 0,
    repairs: 0,
    startedAt: null,
    finishedAt: null,
    report: null,
    verify: null,
    failure: null,
    nonce: 'NONCE123',
    ...overrides,
  };
}

function makeReport(deliverable, bytes) {
  return {
    status: 'done',
    summary: 'Merge complete: both branches synthesized',
    checks: [{ id: 'M1', criterion: 'All lanes complete', result: 'pass', evidence: 'ok' }],
    artifacts: [{ path: deliverable, bytes, sha256: null }],
    commands: [],
    openQuestions: [],
    question: null,
    options: [],
  };
}

test('11.3.0 Innovation 1: version is bumped to 11.5.0 and the "evidence-reading judge" directly reads HTML/JSON/CSV evidence from disk', async () => {
  assert.equal(PLUGIN_VERSION, '11.5.0');
  const cwd = mkdtempSync(join(tmpdir(), 'wp113-judge-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });
    const htmlBody = [
      '<!DOCTYPE html><html><head><title>002555 Mobile-Only Trend Report</title></head><body>',
      '<h1>Core Conclusions and Action Ranges</h1><section><h2>Three-Scenario Projection</h2><p>Optimistic 17.50 yuan, neutral 16.20 yuan.</p></section>',
      '<script>console.log("chart")</script></body></html>',
    ].join('');
    writeFileSync(join(cwd, 'out/report.html'), htmlBody, 'utf8');

    const ctx = fakeCtx(cwd);
    const agent = makeAgent(cwd);
    const node = makeNode({ deliverable: 'out/report.html' });
    const report = makeReport('out/report.html', statSync(join(cwd, 'out/report.html')).size);

    const verdict = await judgeNode({ ctx, agent, cwd }, node, report);
    assert.equal(verdict.passed, true);

    const judgePrompts = ctx.prompts.filter((p) => p.includes('independent reviewer'));
    assert.equal(judgePrompts.length, 1);
    const prompt = judgePrompts[0];
    assert.ok(prompt.includes('Actual file content excerpts'), 'The judge prompt must include the actual file content excerpt section');
    assert.ok(prompt.includes('002555 Mobile-Only Trend Report'), 'Must extract the real HTML title');
    assert.ok(prompt.includes('Core Conclusions and Action Ranges'), 'Must extract HTML outline headings');
    assert.ok(prompt.includes('Optimistic 17.50 yuan'), 'Must include real body text');
    assert.ok(prompt.includes('you must not reject on the grounds of'));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Innovation 2: generic cross-format 0-token binder losslessly merges CSV (with quoted commas) + Markdown into valid JSON', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp113-crossfmt-'));
  try {
    mkdirSync(join(cwd, 'data'), { recursive: true });
    writeFileSync(join(cwd, 'data/quotes.csv'), 'date,city,close\n2026-12-11,"Shenzhen, CN",16.05\n2026-12-12,Shanghai,16.40\n', 'utf8');
    writeFileSync(join(cwd, 'data/notes.md'), '# Analysis Summary\n\nOverall stable.\n', 'utf8');

    const lanes = [
      makeNode({ id: 'L1.1', kind: 'lane', deliverable: 'data/quotes.csv' }),
      makeNode({ id: 'L1.2', kind: 'lane', deliverable: 'data/notes.md' }),
    ];
    const reports = [
      makeReport('data/quotes.csv', statSync(join(cwd, 'data/quotes.csv')).size),
      makeReport('data/notes.md', statSync(join(cwd, 'data/notes.md')).size),
    ];
    const mergeNode = makeNode({
      deliverable: 'out/assembled.json',
      assemble: { mode: 'json' },
    });

    const analysis = analyzeAssemble(mergeNode, lanes, reports, cwd);
    const decision = planAssemble(analysis, 'json');
    assert.equal(decision.mode, 'json');

    const assembled = writeAssembled(analysis, mergeNode, cwd, decision.mode, decision.reason);
    assert.equal(assembled.ok, true, `Cross-format JSON binding must not fail: ${assembled.gaps.join('; ')}`);
    assert.ok(assembled.artifact);

    const written = JSON.parse(readFileSync(join(cwd, 'out/assembled.json'), 'utf8'));
    assert.equal(written.schema, 'dsh-workplan/assembled-v1');
    assert.equal(written.laneCount, 2);
    assert.equal(written.lanes['L1.1'].format, 'csv');
    assert.equal(written.lanes['L1.1'].rowCount, 2);
    assert.equal(written.lanes['L1.1'].rows[0].city, 'Shenzhen, CN');
    assert.equal(written.lanes['L1.1'].rows[0].close, 16.05);
    assert.equal(written.lanes['L1.2'].format, 'markdown');
    assert.deepEqual(written.lanes['L1.2'].headings, ['Analysis Summary']);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Innovation 3: after a successful merge repair, assembled.gaps is fully cleared and never loops in blocked', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp113-mergerepair-'));
  try {
    const plan = createPlan10({
      task: 'Sample in parallel, then synthesize JSON',
      sessionId: 's-gapfix',
      cwd,
      requirements: [{ id: 'R1', text: 'Final JSON exists and is valid' }],
      packages: [
        {
          title: 'Merge package',
          goal: 'Synthesize valid JSON',
          inputs: [],
          deliverable: 'out/final.json',
          acceptance: [{ id: 'A1', text: 'File exists', check: { kind: 'file', path: 'out/final.json', minBytes: 2 } }],
          quality: [],
          readOnly: false,
          workload: 'small',
          taskKind: 'data',
          difficulty: 2,
          effort: 'low',
          effortReason: '',
          covers: ['R1'],
          steps: [],
          dependsOn: [],
          mergeCovers: ['R1'],
          dependsOnLanes: [],
          lanes: [
            {
              title: 'Lane 1', goal: '1', inputs: [], deliverable: 'out/l1.txt', acceptance: [], quality: [],
              readOnly: false, workload: 'small', taskKind: 'data', difficulty: 1, effort: 'low', effortReason: '',
              covers: ['R1'], steps: [], dependsOnLanes: [],
            },
            {
              title: 'Lane 2', goal: '2', inputs: [], deliverable: 'out/l2.txt', acceptance: [], quality: [],
              readOnly: false, workload: 'small', taskKind: 'data', difficulty: 1, effort: 'low', effortReason: '',
              covers: [], steps: [], dependsOnLanes: [],
            },
          ],
        },
      ],
      triage: { kind: 'complex', confidence: 0.9, reason: 'test', source: 'rule' },
    });

    const summary = await runPlan10(plan, {
      executor: {
        async run(node) {
          const abs = join(cwd, node.deliverable);
          mkdirSync(dirname(abs), { recursive: true });
          writeFileSync(abs, node.id === 'M1' ? '{"repaired":true,"lanes":2}' : 'lane content', 'utf8');
          return {
            report: makeReport(node.deliverable, statSync(abs).size),
            usage: { requests: 1, inputTokens: 100, outputTokens: 50 },
          };
        },
      },
      verify: {
        verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }),
      },
      merge: async () => ({
        // Simulate the assembled.gaps reported by the old writeAssembled
        ok: false,
        report: { status: 'blocked', summary: 'Initial binding failed', checks: [], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
        coverage: [{ acceptanceId: 'R1', text: 'Final JSON exists and is valid', coveredBy: ['L1.1'], ok: true }],
        conflicts: [],
        gaps: ['The requirement is to merge into valid JSON, but the lane artifacts cannot be parsed: L1.1, L1.2'],
      }),
      ledger: new Ledger10(plan),
      capacity: 2,
      maxAttempts: 2,
    });

    assert.equal(summary.state, 'done', 'After the merge repair writes valid JSON, the old assembled.gaps must be cleared and the state set to done');
    const mergeNode = plan.nodes.find((n) => n.kind === 'merge');
    const pkgNode = plan.nodes.find((n) => n.kind === 'package');
    assert.equal(mergeNode.state, 'done');
    assert.equal(pkgNode.state, 'done');
    assert.deepEqual(mergeNode.verify.gaps, []);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Innovation 4: monotonic incremental watermark accounting — continueChild hot continuation charges only the delta and never counts twice', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp113-watermark-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });
    writeFileSync(join(cwd, 'out/doc.md'), 'hello world', 'utf8');

    let step = 1;
    let endCb = null;
    const events = [
      { type: 'assistant/message', seq: 1, data: { turn: 1, step: 1, usage: { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 5000 } } },
    ];

    const ctx = {
      get: (key) => {
        if (key === 'sessions') return { get: () => ({ id: 'child-wm', snapshotEvents: () => events }) };
        if (key === 'subagents') {
          return {
            startActivation: async () => ({
              childId: 'child-wm',
              result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text: '{"status":"partial","summary":"need fix","checks":[],"artifacts":[],"commands":[],"openQuestions":[],"nonce":"N1"}' }] }),
              dispose: async () => {},
            }),
            sendMessage: async () => {
              step += 1;
              // Round 2 event stream adds up: totals become 1500/350/9000 (this round actually adds 500/150/4000)
              events.push({ type: 'assistant/message', seq: 2, data: { turn: 2, step, usage: { inputTokens: 500, outputTokens: 150, cacheReadTokens: 4000 } } });
              setImmediate(() => {
                endCb?.({
                  id: 'child-wm',
                  stopReason: 'completed',
                  lastAssistantMessage: [{ type: 'text', text: '{"status":"done","summary":"ok","checks":[],"artifacts":[],"commands":[],"openQuestions":[],"nonce":"N1"}' }],
                });
              });
              return 'msg-2';
            },
          };
        }
        return undefined;
      },
      on: (ev, fn) => {
        if (ev === 'subagent/end') endCb = fn;
        return () => {};
      },
      llm: { stream: async function* () {} },
    };

    const executor = createSubagentExecutor10({
      ctx,
      parent: makeAgent(cwd),
      cwd,
      capabilities: {
        subagents: true, capacity: false, outputSchema: false, agentOptions: true, depthLimit: true,
        sendMessage: true, selectModel: false, tokenMeter: false, toolRestrict: false, toolGuard: false,
        userQuestions: false, sandbox: false, workspaceChanges: false, sessions: true, llm: true,
        webServer: false, systemPrompt: false, tools: false,
      },
    });

    const node = makeNode({ id: 'P1', kind: 'package', parentId: null, nonce: 'N1', deliverable: 'out/doc.md' });
    const res1 = await executor.run(node, 'brief');
    assert.equal(res1.usage.inputTokens, 1000);
    assert.equal(res1.usage.outputTokens, 200);
    assert.equal(res1.usage.cacheReadTokens, 5000);
    assert.equal(res1.usage.requests, 1);

    const res2 = await executor.continueChild('child-wm', node, 'fix', 'medium');
    // Key check: only the incremental deltas 500 / 150 / 4000 / 1 req may be charged, not the cumulative totals 1500 / 350 / 9000 / 2 reqs!
    assert.equal(res2.usage.inputTokens, 500);
    assert.equal(res2.usage.outputTokens, 150);
    assert.equal(res2.usage.cacheReadTokens, 4000);
    assert.equal(res2.usage.requests, 1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Innovation 5: 0-token local merge is permanently exempt from budget and request-cap blocking and never falsely pauses at 99%', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp113-zeromerge-'));
  try {
    const plan = createPlan10({
      task: 'Merge two lanes',
      sessionId: 's-zerom',
      cwd,
      requirements: [{ id: 'R1', text: 'Merge complete' }],
      budget: { maxTokens: 5_000, reserveTokens: 500, maxRequests: 2 },
      packages: [
        {
          title: 'Merge package', goal: 'Merge', inputs: [], deliverable: 'out/all.md',
          acceptance: [{ id: 'A1', text: 'Exists', check: { kind: 'file', path: 'out/all.md', minBytes: 5 } }],
          quality: [], readOnly: false, workload: 'small', taskKind: 'doc', difficulty: 1, effort: 'low', effortReason: '',
          covers: ['R1'], steps: [], dependsOn: [], mergeCovers: [], dependsOnLanes: [],
          lanes: [
            { title: '1', goal: '1', inputs: [], deliverable: 'out/1.md', acceptance: [], quality: [], readOnly: false, workload: 'small', taskKind: 'doc', difficulty: 1, effort: 'low', effortReason: '', covers: ['R1'], steps: [], dependsOnLanes: [] },
            { title: '2', goal: '2', inputs: [], deliverable: 'out/2.md', acceptance: [], quality: [], readOnly: false, workload: 'small', taskKind: 'doc', difficulty: 1, effort: 'low', effortReason: '', covers: [], steps: [], dependsOnLanes: [] },
          ],
        },
      ],
      triage: { kind: 'complex', confidence: 0.9, reason: 'test', source: 'rule' },
    });

    const mergeNode = plan.nodes.find((n) => n.kind === 'merge');
    assert.equal(estimateNodeTokens(mergeNode), 0, 'A deterministic merge must be estimated at 0 tokens');
    assert.equal(CACHE_READ_WEIGHT, 0.02);

    const summary = await runPlan10(plan, {
      executor: {
        async run(node) {
          const abs = join(cwd, node.deliverable);
          mkdirSync(dirname(abs), { recursive: true });
          writeFileSync(abs, `content-${node.id}`, 'utf8');
          // Deliberately consume 4,450 tokens after both lanes finish (only 50 remain < 800) and exhaust maxRequests=2!
          return {
            report: makeReport(node.deliverable, statSync(abs).size),
            usage: { requests: 1, inputTokens: 2_000, outputTokens: 225, cacheReadTokens: 0 },
          };
        },
      },
      verify: { verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }) },
      merge: async (_m, pkg, lanes, reports) => {
        const abs = join(cwd, pkg.deliverable);
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, 'merged ok content', 'utf8');
        return { ok: true, report: makeReport(pkg.deliverable, statSync(abs).size), coverage: [], conflicts: [], gaps: [] };
      },
      ledger: new Ledger10(plan),
      capacity: 2,
    });

    assert.equal(summary.state, 'done', 'Even when the remaining budget is below the leaf estimate and requests hit the cap, the 0-token local merge must still complete successfully');
    assert.equal(summary.done, 3);
    assert.equal(summary.total, 3);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Innovation 6: pre-flight synchronous safety check + memory inheritance on replan (budget validation / resume synchronous precheck / replan never asks twice)', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp113-preflight-'));
  try {
    let askCount = 0;
    const planJson = planPayload({
      questions: [{ id: 'q1', question: 'Output style?', options: ['Plain-language edition'], default: 'Plain-language edition' }],
    });
    const ctx = fakeCtx(cwd, {
      understandJson: JSON.stringify({
        intent: 'Complete the task',
        understanding: 'Clear understanding',
        assumptions: ['Chinese'],
        questions: [{ id: 'q1', question: 'Output style?', options: ['Plain-language edition'], default: 'Plain-language edition' }],
      }),
      planJson,
      ask: async () => {
        askCount += 1;
        return { answers: [{ id: 'q1', selected: ['Plain-language edition'] }] };
      },
    });
    const liveAgents = new Map([['session-root', makeAgent(cwd)]]);
    const origGet = ctx.get;
    ctx.get = (k) => (k === 'agents' ? { get: (id) => liveAgents.get(id) } : origGet(k));

    const service = new WorkplanService10(ctx, { autoRun: false, planApproval: false }, join(cwd, '.store'));
    const agent = liveAgents.get('session-root');

    const d = await service.planTask({ sessionId: 'session-root', agent, task: 'Test replanning and prechecks', mode: 'force' });
    await service.askClarifications({ sessionId: 'session-root', planId: d.plan.planId, agent, autoRun: false });
    assert.equal(askCount, 1);

    // Simulate heavy consumption and pausing due to insufficient budget
    const loaded = service.store.load(d.plan.planId);
    loaded.usage.inputTokens = 550_000;
    loaded.budget.maxTokens = 560_000;
    loaded.budget.reserveTokens = 30_000;
    loaded.state = 'paused';
    service.store.save(loaded);

    // 1) lowering the budget is blocked
    const badBudget = await service.control({
      sessionId: 'session-root', planId: loaded.planId, agent, action: 'budget', value: 400_000,
    });
    assert.equal(badBudget.ok, false);
    assert.ok(badBudget.recommendedBudget >= 750_000);
    assert.equal(service.store.load(loaded.planId).budget.maxTokens, 560_000);

    // 2) resume is synchronously rejected when the budget is insufficient; never claim it resumed in the background
    const badResume = await service.control({ sessionId: 'session-root', planId: loaded.planId, agent, action: 'resume' });
    assert.equal(badResume.ok, false);
    assert.match(badResume.note, /insufficient/i);
    assert.ok(badResume.recommendedBudget >= 750_000);

    // 3) replan must inherit the answered q1 and never trigger a second question prompt
    const replanned = await service.control({ sessionId: 'session-root', planId: loaded.planId, agent, action: 'replan' });
    assert.equal(replanned.ok, true);
    assert.ok(replanned.newPlanId);
    const freshPlan = service.store.load(replanned.newPlanId);
    assert.equal(freshPlan.state, 'ready', 'After inheriting the answers, replan must be ready directly and never return to awaiting-confirm');
    assert.equal(freshPlan.pendingQuestions.length, 0);
    assert.equal(askCount, 1, 'Never ask a second question');
    assert.ok((freshPlan.answers ?? []).some((a) => a.answer === 'Plain-language edition'));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Innovation 7: DSH lifecycle auto-reconciliation + ghost-state self-healing + offline archive + unified frontend/backend progress', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp113-lifecycle-'));
  try {
    const liveAgents = new Map();
    const handlers = {};
    const baseCtx = fakeCtx(cwd, {
      planJson: JSON.stringify({
        intent: 'Merge two lanes into HTML',
        requirements: [{ id: 'R1', text: 'Produce out/final.html' }],
        packages: [
          {
            title: 'Main report',
            goal: 'Synthesize out/final.html',
            deliverable: 'out/final.html',
            readOnly: false,
            taskKind: 'doc',
            workload: 'medium',
            difficulty: 2,
            effort: 'low',
            effortReason: '',
            covers: ['R1'],
            mergeCovers: ['R1'],
            acceptance: [{ text: 'File exists', check: { kind: 'file', path: 'out/final.html', minBytes: 5 } }],
            lanes: [
              { title: 'A', goal: 'A', deliverable: 'out/a.md', covers: [], acceptance: ['A complete'], effort: 'low' },
              { title: 'B', goal: 'B', deliverable: 'out/b.md', covers: [], acceptance: ['B complete'], effort: 'low' },
            ],
          },
        ],
      }),
    });
    const origGet = baseCtx.get;
    baseCtx.get = (k) => (k === 'agents' ? { get: (id) => liveAgents.get(id) } : origGet(k));
    const origOn = baseCtx.on;
    baseCtx.on = (ev, fn) => {
      handlers[ev] = fn;
      return origOn(ev, fn);
    };

    const service = apply(baseCtx, { storeDir: join(cwd, '.store'), autoTrigger: false, autoRun: false, planApproval: false });
    const rootAgent = makeAgent(cwd);
    liveAgents.set('session-root', rootAgent);

    const d = await service.planTask({ sessionId: 'session-root', agent: rootAgent, task: 'Test reconciliation', mode: 'force' });
    const p = service.store.load(d.plan.planId);

    // 1) Verify unified progress: 2 lanes + 1 merge = 3 stages
    assert.deepEqual({ done: planProgress(p).done, total: planProgress(p).total }, { done: 0, total: 3 });

    // Simulate 2 lanes completed while the plan stays paused, then the main conversation delivers the final out/final.html through present
    for (const n of p.nodes.filter((x) => x.kind === 'lane')) n.state = 'done';
    p.state = 'paused';
    service.store.save(p);

    mkdirSync(join(cwd, 'out'), { recursive: true });
    writeFileSync(join(cwd, 'out/final.html'), '<html><body>Official report completed by the main conversation</body></html>', 'utf8');
    handlers['tools/result']?.({ name: 'present', args: { path: 'out/final.html' }, agent: rootAgent }, { ok: true });
    handlers['agent/turn-stopping']?.({ agent: rootAgent, turn: 1 });

    const reconciled = service.store.load(p.planId);
    assert.equal(reconciled.state, 'done', 'turn-stopping must reconcile with the on-disk deliverable and automatically close as done');
    assert.equal(reconciled.reconciledByHost, true);

    // 2) Ghost running self-healing + offline list + archive & cleanup_stale
    const stalePlan = createPlan10({
      task: 'Stalled task from an old session',
      sessionId: 'session-dead',
      cwd,
      requirements: [{ id: 'R1', text: 'done' }],
      packages: [{
        title: 'Old package', goal: 'g', inputs: [], deliverable: 'out/old.md', acceptance: [], quality: [],
        readOnly: false, workload: 'small', taskKind: 'doc', difficulty: 1, effort: 'low', effortReason: '',
        covers: ['R1'], steps: [], dependsOn: [], mergeCovers: [], dependsOnLanes: [], lanes: [],
      }],
      triage: { kind: 'complex', confidence: 0.9, reason: 't', source: 'rule' },
    });
    stalePlan.state = 'running'; // Pretend a ghost running state was left on disk by the previous crash
    service.store.save(stalePlan);

    const rows = service.listWithLiveness();
    const row = rows.find((r) => r.planId === stalePlan.planId);
    assert.equal(row.state, 'paused', 'A ghost running state with no active executor must self-heal to paused');
    assert.equal(row.sessionOnline, false);

    // Test through the HTTP route that archive / cleanup_stale can still clean up when the session is offline
    const controlRoute = baseCtx.routes.find((r) => r.path === '/dsh-workplan/v11/control');
    let resBody = '';
    await controlRoute.handler(
      { method: 'POST', url: `/dsh-workplan/v11/control?action=cleanup_stale` },
      { statusCode: 0, setHeader: () => {}, end: (b) => { resBody = String(b); } },
    );
    const cleaned = JSON.parse(resBody);
    assert.equal(cleaned.ok, true);
    assert.equal(cleaned.archivedCount, 1);
    assert.equal(service.store.load(stalePlan.planId).state, 'cancelled');

    // 3) Verify the compiled client.js countsOf and primaryActionOf (offers archive when offline)
    const clientCode = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
    let loaded = null;
    const sandbox = {
      window: { __ModuleLoader__: { load: (spec) => { loaded = spec; } } },
    };
    vm.runInNewContext(clientCode, sandbox);
    const uiMod = loaded.factory((id) => {
      if (id === 'react') return { createElement: () => null, Component: class {} };
      throw new Error(`unexpected ${id}`);
    });
    const counts = uiMod.internals.countsOf([
      { id: 'P1', kind: 'package', parentId: null, state: 'expanding', laneIds: ['L1.1', 'L1.2'] },
      { id: 'L1.1', kind: 'lane', parentId: 'P1', state: 'done', laneIds: [] },
      { id: 'L1.2', kind: 'lane', parentId: 'P1', state: 'done', laneIds: [] },
      { id: 'M1', kind: 'merge', parentId: 'P1', state: 'ready', laneIds: [] },
    ]);
    assert.equal(counts.total, 3, 'The frontend countsOf must include the merge stage (2+1=3) to avoid showing 2/2 paused');
    assert.equal(counts.done, 2);

    const offlineAction = uiMod.internals.primaryActionOf({ state: 'paused', sessionOnline: false });
    assert.equal(offlineAction.action, 'archive');
    assert.match(offlineAction.label, /archive/i);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Hardening 8: 402 insufficient balance/auth/INACTIVE_EFFECT are immediately classified fatal to stop losses; never blindly hot-continue', async () => {
  assert.equal(classifyFailure('402 QUOTA: Insufficient Balance (request_id: 2e6ec354)'), 'fatal');
  assert.equal(classifyFailure('401 Unauthorized: invalid_api_key'), 'fatal');
  assert.equal(classifyFailure('CordisError: cannot create effect on inactive context (INACTIVE_EFFECT)'), 'fatal');
  assert.equal(classifyFailure('429 temporarily rate-limited / quota exceeded'), 'rate_limit');

  const cwd = mkdtempSync(join(tmpdir(), 'wp113-fatal-'));
  try {
    const plan = createPlan10({
      task: 'Test immediate stop-loss on insufficient balance',
      sessionId: 's-fatal',
      cwd,
      requirements: [{ id: 'R1', text: 'Complete the task' }],
      packages: [
        {
          title: 'Main package',
          goal: 'Complete the main task',
          inputs: [],
          deliverable: 'out/result.md',
          acceptance: [{ id: 'A1', text: 'Generate the result' }],
          quality: [],
          readOnly: false,
          workload: 'small',
          taskKind: 'doc',
          difficulty: 1,
          effort: 'low',
          effortReason: '',
          covers: ['R1'],
          steps: [],
          dependsOn: [],
          mergeCovers: [],
          dependsOnLanes: [],
          lanes: [],
        },
      ],
      triage: { kind: 'complex', confidence: 0.9, reason: 'test', source: 'rule' },
    });

    let runCalls = 0;
    let continueCalls = 0;
    const summary = await runPlan10(plan, {
      executor: {
        async run() {
          runCalls += 1;
          return {
            report: { status: 'blocked', summary: '402 Insufficient Balance', checks: [], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
            usage: { requests: 1, inputTokens: 20, outputTokens: 0 },
            error: 'Subagent did not complete normally (error): 402 QUOTA: Insufficient Balance',
            failureKind: 'fatal',
            childId: 'child-402',
            canContinue: true,
          };
        },
        async continueChild() {
          continueCalls += 1;
          return {
            report: makeReport('out/result.md', 10),
            usage: {},
          };
        },
      },
      verify: { verify: () => ({ passed: false, checks: [], gaps: ['Missing artifact'], evidenceOk: false }) },
      merge: async () => ({ ok: true, report: makeReport('out/result.md', 10), coverage: [], conflicts: [], gaps: [] }),
      ledger: new Ledger10(plan),
      capacity: 1,
      maxAttempts: 3,
      rateLimitRetries: 3,
    });

    assert.equal(runCalls, 1, 'A fatal error is attempted only once before stopping losses');
    assert.equal(continueCalls, 0, 'A fatal error never enters continueChild hot continuation');
    assert.equal(summary.state, 'blocked');
    const pkg = plan.nodes.find((n) => n.kind === 'package');
    assert.equal(pkg.state, 'blocked');
    assert.equal(pkg.failure?.kind, 'fatal');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Hardening 9: continueChild prefers the resident JS relay (zero dynamic Cordis Effect) and exits gracefully when inactive without crashing the process', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp113-noeffect-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });
    writeFileSync(join(cwd, 'out/doc.md'), 'ok', 'utf8');

    const childListeners = new Map();
    let ctxOnCalls = 0;
    const ctxWithDeadEffect = {
      get: (key) => {
        if (key === 'sessions') return { get: () => ({ id: 'child-js', snapshotEvents: () => [] }) };
        if (key === 'subagents') {
          return {
            sendMessage: async () => {
              setImmediate(() => {
                const set = childListeners.get('child-js');
                if (set) {
                  for (const fn of [...set]) {
                    fn({
                      id: 'child-js',
                      stopReason: 'completed',
                      lastAssistantMessage: [{ type: 'text', text: '{"status":"done","summary":"Completed through the JS relay","checks":[],"artifacts":[],"commands":[],"openQuestions":[],"nonce":"N2"}' }],
                    });
                  }
                  childListeners.delete('child-js');
                }
              });
              return 'msg-ok';
            },
          };
        }
        return undefined;
      },
      on: () => {
        ctxOnCalls += 1;
        const err = new Error('cannot create effect on inactive context');
        err.code = 'INACTIVE_EFFECT';
        throw err;
      },
      llm: { stream: async function* () {} },
    };

    const node = makeNode({ id: 'P1', kind: 'package', parentId: null, nonce: 'N2', deliverable: 'out/doc.md' });

    // Scenario A: through childRegistry.subscribeChildEnd, no dynamic ctx.on Effect is triggered at all
    const execViaRelay = createSubagentExecutor10({
      ctx: ctxWithDeadEffect,
      parent: makeAgent(cwd),
      cwd,
      capabilities: {
        subagents: true, capacity: false, outputSchema: false, agentOptions: true, depthLimit: true,
        sendMessage: true, selectModel: false, tokenMeter: false, toolRestrict: false, toolGuard: false,
        userQuestions: false, sandbox: false, workspaceChanges: false, sessions: true, llm: true,
        webServer: false, systemPrompt: false, tools: false,
      },
      childRegistry: {
        preparePending: () => {},
        bindChild: () => {},
        takeAcceptedReport: () => null,
        subscribeChildEnd: (id, fn) => {
          const set = childListeners.get(id) ?? new Set();
          set.add(fn);
          childListeners.set(id, set);
          return () => set.delete(fn);
        },
        releaseChild: () => {},
      },
    });
    const okRes = await execViaRelay.continueChild('child-js', node, 'Complete the delivery', 'medium');
    assert.equal(ctxOnCalls, 0, 'When subscribeChildEnd is injected, ctx.on must never be called again to create a dynamic Effect');
    assert.equal(okRes.report.status, 'done');

    // Scenario B: with no relay and ctx.on throwing INACTIVE_EFFECT, exit gracefully without an uncaught crash
    const execFallback = createSubagentExecutor10({
      ctx: ctxWithDeadEffect,
      parent: makeAgent(cwd),
      cwd,
      capabilities: {
        subagents: true, capacity: false, outputSchema: false, agentOptions: true, depthLimit: true,
        sendMessage: true, selectModel: false, tokenMeter: false, toolRestrict: false, toolGuard: false,
        userQuestions: false, sandbox: false, workspaceChanges: false, sessions: true, llm: true,
        webServer: false, systemPrompt: false, tools: false,
      },
    });
    const failRes = await execFallback.continueChild('child-dead', node, 'Complete the delivery', 'medium');
    assert.equal(ctxOnCalls, 1);
    assert.equal(failRes.failureKind, 'fatal');
    assert.equal(failRes.canContinue, false);
    assert.match(failRes.error ?? '', /Hot continuation listener failed/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('11.3.0 Hardening 10: MISSING_CREDENTIAL is immediately classified fatal, and a signal abort during sendMessage never leaks an UnhandledPromiseRejection', async () => {
  assert.equal(classifyFailure('Subagent failure (code: MISSING_CREDENTIAL)'), 'fatal');
  assert.equal(classifyFailure('llm-pi-ai: no credential for provider route "muse"; apiKeyEnv not set'), 'fatal');

  const cwd = mkdtempSync(join(tmpdir(), 'wp113-raceabort-'));
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const ctx = {
      get: (key) => {
        if (key === 'sessions') return { get: () => undefined };
        if (key === 'subagents') {
          return {
            sendMessage: () => new Promise((resolve) => setTimeout(() => resolve('late-msg'), 25)),
          };
        }
        return undefined;
      },
      on: () => () => {},
      llm: { stream: async function* () {} },
    };

    const exec = createSubagentExecutor10({
      ctx,
      parent: makeAgent(cwd),
      cwd,
      capabilities: {
        subagents: true, capacity: false, outputSchema: false, agentOptions: true, depthLimit: true,
        sendMessage: true, selectModel: false, tokenMeter: false, toolRestrict: false, toolGuard: false,
        userQuestions: false, sandbox: false, workspaceChanges: false, sessions: true, llm: true,
        webServer: false, systemPrompt: false, tools: false,
      },
      childRegistry: {
        preparePending: () => {},
        bindChild: () => {},
        takeAcceptedReport: () => null,
        subscribeChildEnd: () => () => {},
        releaseChild: () => {},
      },
    });

    const node = makeNode({ id: 'P1', kind: 'package', parentId: null, nonce: 'N3', deliverable: 'out/doc.md' });

    // Scenario 1: a cancel signal arrives while sendMessage is awaiting asynchronously (at 5 ms)
    const ac = new AbortController();
    setTimeout(() => ac.abort(new Error('SESSION_DISPOSED')), 5);
    const resMidAbort = await exec.continueChild('child-abort-mid', node, 'fix', 'medium', ac.signal);
    await new Promise((r) => setTimeout(r, 35)); // Wait for the sendMessage timer to settle and flush the microtask queue

    assert.equal(resMidAbort.failureKind, 'fatal');
    assert.equal(resMidAbort.canContinue, false);
    assert.equal(unhandled.length, 0, 'A signal abort while awaiting sendMessage must never produce an UnhandledPromiseRejection');

    // Scenario 2: pass an already-aborted signal
    const preAc = new AbortController();
    preAc.abort(new Error('PRE_ABORTED'));
    const resPreAbort = await exec.continueChild('child-abort-pre', node, 'fix', 'medium', preAc.signal);
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(resPreAbort.failureKind, 'fatal');
    assert.equal(resPreAbort.canContinue, false);
    assert.equal(unhandled.length, 0);
  } finally {
    process.removeListener('unhandledRejection', onUnhandled);
    rmSync(cwd, { recursive: true, force: true });
  }
});

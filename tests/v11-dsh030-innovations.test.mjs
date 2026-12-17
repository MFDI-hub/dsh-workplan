// 11.2.0 Dedicated acceptance tests for DSH 0.3.0-rc.1 native deep innovations:
//   1) Zero-tail-turn loop: exec.concludeTurn() + tools.guard();
//   2) Dynamic minimal capability allowlist (allowlist + ToolGuidance hiding) + safe capability requests (prevents read-only privilege escalation);
//   3) Four-quadrant adaptive diagnostic repair router (congestion/hot continuation/memory crowding/fixation/max-tokens/capability requests);
//   4) Native hot continuation (continueChild + selectModel + sendMessage);
//   5) Continuous streaming event-driven Work-Stealing DAG pool (removes the wave barrel effect);
//   6) DSH 0.3.0-rc.1 native contracts (host:'independent' / isConcurrencySafe / maxDepth:0 / tokenMeter).

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  computeChildAllowlist,
  createSubagentExecutor10,
  readChildPressure,
  restrictChildTools,
} from '../lib/engine/executor.js';
import { gapFingerprint, routeRepair } from '../lib/engine/repair-router.js';
import { runPlan10 } from '../lib/engine/scheduler.js';
import { Ledger10 } from '../lib/engine/ledger.js';
import { createPlan10 } from '../lib/engine/plan.js';
import { WorkplanService10 } from '../lib/engine/service.js';
import { createWorkplanTools10 } from '../lib/engine/tools.js';

function makeNode(overrides = {}) {
  return {
    id: 'P1',
    kind: 'package',
    parentId: null,
    title: 'Write documentation',
    goal: 'Write the API docs to out/doc.md',
    inputs: [],
    deliverable: 'out/doc.md',
    acceptance: [{ id: 'A1', text: 'out/doc.md exists', check: { kind: 'file', path: 'out/doc.md', minBytes: 1 } }],
    quality: [],
    dependsOn: [],
    readOnly: false,
    workload: 'small',
    taskKind: 'doc',
    steps: ['Organize key points', 'Write the document to disk'],
    effort: 'low',
    effortReason: 'Documentation task',
    effortSource: 'model',
    budget: { maxTokens: 20000, reserveTokens: 2000, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
    state: 'ready',
    attempts: 0,
    repairs: 0,
    startedAt: null,
    finishedAt: null,
    report: null,
    verify: null,
    failure: null,
    nonce: 'nonce-test-123',
    ...overrides,
  };
}

test('DSH 0.3.0-rc.1 innovation 1: dsh_workplan_report verification immediately calls concludeTurn() + installs a monotonic guard', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wp-conclude-'));
  try {
    writeFileSync(join(dir, 'ok.txt'), 'verified content', 'utf8');
    const ctx = {
      get: () => undefined,
      effect: () => () => {},
      inject: () => {},
      on: () => () => {},
      systemPrompt: { section: () => () => {}, context: () => () => {} },
      tools: { register: () => () => {} },
      llm: { stream: async function* () {} },
    };
    const service = new WorkplanService10(ctx, { storeDir: join(dir, 'store'), planApproval: false }, join(dir, 'store'));
    const tools = createWorkplanTools10(service);

    // Verify that every tool declares host: 'independent' and that read-only tools declare isConcurrencySafe
    for (const tool of tools) {
      assert.equal(tool.host, 'independent', `${tool.name} must declare host: 'independent'`);
    }
    const statusTool = tools.find((t) => t.name === 'dsh_workplan_status');
    const learnTool = tools.find((t) => t.name === 'dsh_workplan_learn');
    assert.equal(statusTool.isConcurrencySafe({}), true);
    assert.equal(learnTool.isConcurrencySafe({}), true);

    const reportTool = tools.find((t) => t.name === 'dsh_workplan_report');
    const node = makeNode({
      deliverable: 'ok.txt',
      acceptance: [{ id: 'A1', text: 'ok.txt exists', check: { kind: 'file', path: 'ok.txt', minBytes: 5 } }],
      nonce: 'nonce-ok',
    });
    const plan = {
      planId: 'wp-test',
      sessionId: 'parent-1',
      cwd: dir,
      notes: [],
    };
    service.activeChildren.set('child-1', {
      plan,
      node,
      verifyContext: { cwd: dir, requirements: [] },
      inlineRepairs: 0,
      maxInlineRepairs: 2,
      acceptedReport: null,
    });

    let concluded = false;
    let installedGuard = null;
    const childAgent = {
      id: 'child-1',
      session: { id: 'child-1', header: { parentSession: 'parent-1', origin: 'subagent' } },
      ctx: {
        tools: {
          register: () => () => {},
          guard: (fn) => {
            installedGuard = fn;
            return () => {};
          },
        },
      },
    };

    const res = await reportTool.execute(
      { action: 'done', nonce: 'nonce-ok', summary: 'Completed', artifacts: [{ path: 'ok.txt', bytes: 16 }] },
      {
        agent: childAgent,
        concludeTurn: () => {
          concluded = true;
        },
      },
    );

    assert.equal(res.ok, true);
    assert.equal(res.accepted, true);
    assert.equal(concluded, true, 'A passing verification must immediately call exec.concludeTurn() to save the tail turn');
    assert.equal(typeof installedGuard, 'function', 'A passing verification must install a monotonic guard');
    assert.match(installedGuard({ name: 'bash' }), /accepted/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DSH 0.3.0-rc.1 innovation 2: dynamic minimal capability allowlist (including skipping run_code, read-only isolation, and safe escalate requests)', () => {
  const hostUniverse = [
    'read',
    'write',
    'edit',
    'bash',
    'web_search',
    'web_fetch',
    'dsh_workplan_report',
    'dsh_workplan_plan',
    'agent_team_create',
    'ralph',
    'send_message',
    'run_code',
  ];

  // 1) Pure document-writing node: allow only read/write/edit/dsh_workplan_report; do not give bash/web/agent_team/run_code
  const docNode = makeNode({ taskKind: 'doc', readOnly: false });
  const docAllow = computeChildAllowlist(docNode, hostUniverse);
  assert.deepEqual(docAllow, ['dsh_workplan_report', 'edit', 'read', 'write']);

  // 2) Read-only online research node: allow read/web_search/web_fetch/dsh_workplan_report; physically strip write/edit/bash
  const researchNode = makeNode({
    taskKind: 'analysis',
    readOnly: true,
    title: 'Search online for the latest financial reports',
    goal: 'Search the official site for the latest announcements and compile a summary',
    deliverable: 'research-summary',
  });
  const researchAllow = computeChildAllowlist(researchNode, hostUniverse);
  assert.deepEqual(researchAllow, ['dsh_workplan_report', 'read', 'web_fetch', 'web_search']);

  // 3) restrictChildTools prefers to call tools.restrict({ allow })
  let capturedPolicy = null;
  const mockAgent = {
    id: 'child-allow',
    ctx: {
      tools: {
        getAll: () => hostUniverse.map((name) => ({ name })),
        restrict: (policy) => {
          capturedPolicy = policy;
          return () => {};
        },
      },
    },
  };
  assert.equal(restrictChildTools(mockAgent, docNode), true);
  assert.deepEqual(capturedPolicy, { allow: ['dsh_workplan_report', 'edit', 'read', 'write'] });
});

test('DSH 0.3.0-rc.1 innovation 3: the four-quadrant adaptive diagnostic repair router covers all 6 routing paths', () => {
  const node = makeNode({ readOnly: true });

  // Quadrant 0: 429 rate limiting → congestion_backoff, no tier increase
  const r0 = routeRepair({
    node,
    failureKind: 'rate_limit',
    gaps: ['429 too many requests'],
    previousGapFingerprints: [],
    canContinue: true,
    currentEffort: 'low',
    qualityAttempt: 1,
    maxAttempts: 3,
  });
  assert.equal(r0.route, 'congestion_backoff');
  assert.equal(r0.nextEffort, 'low');

  // Capability request: a read-only node asks for web+write → approve only web, reject write, and do not raise the tier
  const rCap = routeRepair({
    node,
    failureKind: 'quality_gap',
    gaps: ['needs internet access'],
    previousGapFingerprints: [],
    canContinue: false,
    currentEffort: 'low',
    qualityAttempt: 1,
    maxAttempts: 3,
    capabilityRequest: ['web', 'write'],
  });
  assert.equal(rCap.route, 'capability_grant');
  assert.deepEqual(rCap.grantedCapabilities, ['web']);
  assert.equal(rCap.nextEffort, 'low');

  // Quadrant 1: local gaps + memory usage 28% (<55%) + continuable → inline_hot
  const r1 = routeRepair({
    node,
    failureKind: 'quality_gap',
    gaps: ['missing key field summary'],
    previousGapFingerprints: [],
    pressure: { pressureTokens: 28_000, contextWindow: 100_000, ratio: 0.28 },
    canContinue: true,
    currentEffort: 'low',
    qualityAttempt: 1,
    maxAttempts: 3,
  });
  assert.equal(r1.route, 'inline_hot');
  assert.equal(r1.nextEffort, 'medium');
  assert.ok(r1.hotPrompt?.includes('In-place repair'));

  // Quadrant 2a: memory usage 68% (≥55%) → clean_slate_distilled (distill a pitfall memo and restart)
  const r2a = routeRepair({
    node,
    failureKind: 'quality_gap',
    gaps: ['missing key field summary'],
    previousGapFingerprints: [],
    pressure: { pressureTokens: 68_000, contextWindow: 100_000, ratio: 0.68 },
    canContinue: true,
    currentEffort: 'low',
    qualityAttempt: 1,
    maxAttempts: 3,
  });
  assert.equal(r2a.route, 'clean_slate_distilled');
  assert.ok(r2a.distilledMemo?.includes('Pitfalls hit before'));

  // Quadrant 2b: the same gap fingerprint repeats (fixation) → force clean_slate_distilled even when memory usage is low
  const fp = gapFingerprint(['missing key field summary']);
  const r2b = routeRepair({
    node,
    failureKind: 'quality_gap',
    gaps: ['missing key field summary'],
    previousGapFingerprints: [fp],
    pressure: { pressureTokens: 15_000, contextWindow: 100_000, ratio: 0.15 },
    canContinue: true,
    currentEffort: 'medium',
    qualityAttempt: 2,
    maxAttempts: 3,
  });
  assert.equal(r2b.route, 'clean_slate_distilled');
  assert.match(r2b.reason, /fixation/i);

  // Quadrant 3: max-tokens truncation → escalate_budget
  const r3 = routeRepair({
    node,
    failureKind: 'quality_gap',
    stopReason: 'max-tokens',
    gaps: ['output truncated'],
    previousGapFingerprints: [],
    canContinue: true,
    currentEffort: 'medium',
    qualityAttempt: 1,
    maxAttempts: 3,
  });
  assert.equal(r3.route, 'escalate_budget');
  assert.equal(r3.nextEffort, 'high');
});

test('DSH 0.3.0-rc.1 innovation 4: continuous streaming Work-Stealing scheduling removes the barrel effect + hot-continuation end-to-end loop', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wp-stream-'));
  try {
    const plan = createPlan10({
      sessionId: 's-stream',
      cwd: dir,
      task: 'Run A/B in parallel; C depends on A',
      intent: 'Verify Work-Stealing continuous streaming scheduling',
      requirements: [
        { id: 'R1', text: 'Complete A', source: 'user' },
        { id: 'R2', text: 'Complete B', source: 'user' },
        { id: 'R3', text: 'Complete C', source: 'user' },
      ],
      packages: [
        {
          title: 'Task A',
          goal: 'Fast task A',
          inputs: [],
          deliverable: 'a.txt',
          acceptance: [{ id: 'A1', text: 'Complete A' }],
          quality: [],
          readOnly: false,
          workload: 'small',
          taskKind: 'doc',
          difficulty: 1,
          effort: 'low',
          effortReason: 'Fast task',
          covers: ['R1'],
          steps: [],
          dependsOn: [],
          mergeCovers: [],
          lanes: [],
          dependsOnLanes: [],
        },
        {
          title: 'Task B',
          goal: 'Slow task B',
          inputs: [],
          deliverable: 'b.txt',
          acceptance: [{ id: 'A1', text: 'Complete B' }],
          quality: [],
          readOnly: false,
          workload: 'small',
          taskKind: 'doc',
          difficulty: 1,
          effort: 'low',
          effortReason: 'Slow task',
          covers: ['R2'],
          steps: [],
          dependsOn: [],
          mergeCovers: [],
          lanes: [],
          dependsOnLanes: [],
        },
        {
          title: 'Task C',
          goal: 'Fast task C that depends on A',
          inputs: ['a.txt'],
          deliverable: 'c.txt',
          acceptance: [{ id: 'A1', text: 'Complete C' }],
          quality: [],
          readOnly: false,
          workload: 'small',
          taskKind: 'doc',
          difficulty: 1,
          effort: 'low',
          effortReason: 'Downstream fast task',
          covers: ['R3'],
          steps: [],
          dependsOn: [0],
          mergeCovers: [],
          lanes: [],
          dependsOnLanes: [],
        },
      ],
      triage: { kind: 'complex', confidence: 0.9, reason: 'test', source: 'rule' },
    });
    plan.state = 'ready';

    const timeline = [];
    let hotContinueCalled = false;

    const executor = {
      async run(node) {
        timeline.push(`start:${node.id}`);
        if (node.id === 'P1') {
          await new Promise((r) => setTimeout(r, 15));
          timeline.push(`end:${node.id}`);
          return {
            childId: 'child-p1',
            canContinue: true,
            pressure: { pressureTokens: 10_000, contextWindow: 100_000, ratio: 0.1 },
            report: {
              status: 'partial',
              summary: 'missing one item',
              checks: [],
              artifacts: [],
              commands: [],
              openQuestions: [],
              question: null,
              options: [],
            },
            usage: { requests: 1, inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 0, estimatedTokens: 0 },
          };
        }
        if (node.id === 'P2') {
          await new Promise((r) => setTimeout(r, 140));
          timeline.push(`end:${node.id}`);
          return {
            report: { status: 'done', summary: 'B completed', checks: [{ id: 'A1', criterion: 'Complete B', result: 'pass', evidence: 'ok' }], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
            usage: { requests: 1, inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 0, estimatedTokens: 0 },
          };
        }
        await new Promise((r) => setTimeout(r, 15));
        timeline.push(`end:${node.id}`);
        return {
          report: { status: 'done', summary: 'C completed', checks: [{ id: 'A1', criterion: 'Complete C', result: 'pass', evidence: 'ok' }], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
          usage: { requests: 1, inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 0, estimatedTokens: 0 },
        };
      },
      async continueChild(childId, node, repairPrompt, nextEffort) {
        hotContinueCalled = true;
        assert.equal(childId, 'child-p1');
        assert.equal(node.id, 'P1');
        assert.equal(nextEffort, 'medium');
        assert.ok(repairPrompt.includes('In-place repair'));
        return {
          childId,
          report: { status: 'done', summary: 'A hot in-place repair completed', checks: [{ id: 'A1', criterion: 'Complete A', result: 'pass', evidence: 'ok' }], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
          usage: { requests: 1, inputTokens: 50, outputTokens: 30, cacheReadTokens: 80, cacheWriteTokens: 0, estimatedTokens: 0 },
        };
      },
    };

    const summary = await runPlan10(plan, {
      executor,
      verify: {
        verify: (_node, report) =>
          report.status === 'done'
            ? { passed: true, checks: report.checks, gaps: [], evidenceOk: true }
            : { passed: false, checks: [], gaps: ['missing key summary'], evidenceOk: false },
      },
      merge: () => {
        throw new Error('no merge expected');
      },
      ledger: new Ledger10(plan),
      capacity: 2,
      maxAttempts: 2,
    });

    assert.equal(summary.state, 'done');
    assert.equal(hotContinueCalled, true, 'P1 should take the hot in-place continuation rather than dispatching new work');
    const cStart = timeline.indexOf('start:P3');
    const bEnd = timeline.indexOf('end:P2');
    assert.ok(cStart >= 0 && bEnd >= 0 && cStart < bEnd, `Work-Stealing should let P3 start before the slow task P2 finishes: ${timeline.join(' -> ')}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DSH 0.3.0-rc.1 innovation 5: startActivation explicitly passes maxDepth:0 to prevent nesting + tokenMeter pressure read', async () => {
  let capturedSpec = null;
  const mockSession = { id: 'child-depth', snapshotEvents: () => [] };
  const ctx = {
    get: (key) => {
      if (key === 'subagents') {
        return {
          startActivation: async (spec) => {
            capturedSpec = spec;
            return {
              childId: 'child-depth',
              result: Promise.resolve({
                stopReason: 'completed',
                output: [{ type: 'text', text: '{"status":"done","summary":"ok","nonce":"n-1","checks":[],"artifacts":[],"commands":[],"openQuestions":[],"question":null,"options":[]}' }],
              }),
              dispose: async () => {},
            };
          },
        };
      }
      if (key === 'tokenMeter') {
        return {
          contextPressure: () => ({ pressureTokens: 40_000, contextWindow: 128_000 }),
        };
      }
      if (key === 'sessions') {
        return { get: () => mockSession };
      }
      return undefined;
    },
    llm: { stream: async function* () {} },
  };

  const pressure = readChildPressure(ctx, mockSession);
  assert.equal(pressure.pressureTokens, 40_000);
  assert.equal(pressure.contextWindow, 128_000);
  assert.ok(Math.abs(pressure.ratio - 40_000 / 128_000) < 1e-6);

  const executor = createSubagentExecutor10({
    ctx,
    parent: { id: 'root-1', session: { id: 'root-1', header: {} } },
    cwd: tmpdir(),
    capabilities: {
      subagents: true,
      capacity: true,
      outputSchema: false,
      agentOptions: true,
      depthLimit: true,
      sendMessage: true,
      selectModel: true,
      tokenMeter: true,
      toolRestrict: true,
      toolGuard: true,
      userQuestions: false,
      sandbox: false,
      workspaceChanges: false,
      sessions: true,
      llm: true,
      webServer: false,
      systemPrompt: true,
      tools: true,
    },
  });

  const res = await executor.run(makeNode({ nonce: 'n-1' }), 'brief');
  assert.equal(capturedSpec.maxDepth, 0, 'When depthLimit is supported, maxDepth: 0 must be passed to prevent nesting at the kernel level');
  assert.equal(res.pressure?.pressureTokens, 40_000);
});

// 11.4.0 Regression test for five general innovations and information conservation (covers text/report tasks and multi-module TypeScript code engineering tasks):
//   T1: Automatic data-flow topology compiler (cross-package dependsOn + in-package lane dependsOnLanes + auto-linking of isolated final deliverables, preventing premature runs)
//   T2: "Start from scratch" intent detection, user-referenced path extraction, and atomic path rewriting in the physically isolated sandbox (preserving the final deliverable and user-referenced files)
//   T3: DSH tools.guard monotonic anti-peeking gate (blocks read/glob/grep/bash from peeking at legacy files; allows sandbox/user-referenced/new files and non-fresh-start tasks)
//   T4: Deliverable timestamp staleness protection (mtimeMs) and automatic calibration of subagent-supplied artifact.bytes to avoid false failures
//   T5: 0-token end-to-end ArtifactManifest extraction (HTML/JSON/CSV/Markdown/TypeScript exports and imports), auto-injected into downstream briefs and final review
//   T6: Stratified whole-document sampling and deduplication + mandatory cross-artifact information-conservation review of final deliverables with hot repair
//   T7: Parent-package covers auto-roll up parallel lane requirement coverage, eliminating pointless plain-text empty checks dumped into the final deliverable
//   T8: JSON merge auto-fills sources / as_of metadata + clean summary after successful merge repair

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { apply, PLUGIN_VERSION } from '../lib/host.js';
import { createPlan10, detectFreshStart, extractUserReferencedPaths } from '../lib/engine/plan.js';
import { readyNodes } from '../lib/engine/graph.js';
import { verifyNode } from '../lib/engine/verify.js';
import { extractArtifactManifest, formatUpstreamManifestBlock, stratifiedDocumentDigest } from '../lib/engine/manifest.js';
import { analyzeAssemble, planAssemble, writeAssembled } from '../lib/engine/assemble.js';
import { runPlan10 } from '../lib/engine/scheduler.js';
import { Ledger10 } from '../lib/engine/ledger.js';
import { judgeNode } from '../lib/engine/judge.js';
import { ENGINE_VERSION } from '../lib/engine/types.js';
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs';

function pkgDraft(overrides = {}) {
  return {
    title: 'Default package',
    goal: 'Complete the goal',
    inputs: [],
    deliverable: 'out/default.txt',
    acceptance: [{ id: '', text: 'Deliverable exists' }],
    quality: [],
    readOnly: false,
    workload: 'medium',
    taskKind: 'mixed',
    difficulty: 3,
    effort: 'medium',
    effortReason: 'Standard medium difficulty',
    covers: [],
    steps: ['Execute', 'Verify'],
    dependsOn: [],
    mergeCovers: [],
    lanes: [],
    dependsOnLanes: [],
    ...overrides,
  };
}

function laneDraft(overrides = {}) {
  return {
    title: 'Default lane',
    goal: 'Complete the slice',
    inputs: [],
    deliverable: 'out/lane.txt',
    acceptance: [{ id: '', text: 'Slice exists' }],
    quality: [],
    readOnly: false,
    workload: 'small',
    taskKind: 'mixed',
    difficulty: 2,
    effort: 'low',
    effortReason: 'Single-lane slice',
    covers: [],
    steps: ['Process'],
    dependsOnLanes: [],
    ...overrides,
  };
}

function makeReport(deliverable, bytes, extra = {}) {
  return {
    status: 'done',
    summary: 'Completed and wrote the deliverable',
    checks: [{ id: 'A1', criterion: 'Deliverable exists', result: 'pass', evidence: 'verified' }],
    artifacts: deliverable ? [{ path: deliverable, bytes, sha256: null }] : [],
    commands: [],
    openQuestions: [],
    question: null,
    options: [],
    ...extra,
  };
}

test('T1 Generic automatic data-flow topology compiler: auto-links when the model leaves dependsOn=[] everywhere, preventing premature final-deliverable runs (document pipeline + TS code pipeline)', () => {
  // A) Five-stage multi-format research/report pipeline (reproduces the root cause where P5 left dependsOn empty and started prematurely at second 0)
  const reportPlan = createPlan10({
    task: 'Research data from scratch and write the final web report',
    sessionId: 's-t1-a',
    cwd: '/tmp/wp-t1-a',
    triage: { complex: true, reason: 'Multi-stage pipeline' },
    requirements: [
      { id: 'R1', text: 'Source draft and factual data' },
      { id: 'R2', text: 'Recent news events' },
      { id: 'R3', text: 'Synthesis calculation' },
      { id: 'R4', text: 'Plain-language write-up' },
      { id: 'R5', text: 'Final web report' },
    ],
    packages: [
      pkgDraft({ title: 'Source verification', deliverable: 'data/facts.json', covers: ['R1'], dependsOn: [] }),
      pkgDraft({ title: 'News supplement', deliverable: 'data/news.json', covers: ['R2'], dependsOn: [] }),
      pkgDraft({
        title: 'Three-scenario calculation',
        inputs: ['data/facts.json', 'data/news.json'],
        deliverable: 'data/calc.json',
        covers: ['R3'],
        dependsOn: [],
      }),
      pkgDraft({
        title: 'Report copywriting',
        inputs: ['data/calc.json'],
        deliverable: 'src/copy.md',
        covers: ['R4'],
        dependsOn: [],
      }),
      pkgDraft({
        title: 'Final page assembly',
        inputs: ['data/calc.json', 'src/copy.md'],
        deliverable: 'out/final.html',
        covers: ['R5'],
        dependsOn: [],
      }),
    ],
  });

  const p1 = reportPlan.nodes.find((n) => n.title === 'Source verification');
  const p2 = reportPlan.nodes.find((n) => n.title === 'News supplement');
  const p3 = reportPlan.nodes.find((n) => n.title === 'Three-scenario calculation');
  const p4 = reportPlan.nodes.find((n) => n.title === 'Report copywriting');
  const p5 = reportPlan.nodes.find((n) => n.title === 'Final page assembly');

  assert.equal(ENGINE_VERSION, '11.5.0');
  assert.ok(p3.dependsOn.includes(p1.id));
  assert.ok(p3.dependsOn.includes(p2.id));
  assert.ok(p4.dependsOn.includes(p3.id));
  assert.ok(p5.dependsOn.includes(p3.id));
  assert.ok(p5.dependsOn.includes(p4.id));
  // Isolated P1/P2 with no dependents are also controlled via topology or the sink; the first wave may only schedule P1 and P2 and must never let P5 run early
  const wave1Ids = readyNodes(reportPlan.nodes).map((n) => n.id).sort();
  assert.deepEqual(wave1Ids, [p1.id, p2.id].sort());
  assert.equal(wave1Ids.includes(p5.id), false);

  // B) Multi-module TypeScript code development pipeline (verify automatic RAW lane linking within a package + cross-package linking)
  const codePlan = createPlan10({
    task: 'Develop a cache module and write tests',
    sessionId: 's-t1-b',
    cwd: '/tmp/wp-t1-b',
    triage: { complex: true, reason: 'Modular code development' },
    requirements: [
      { id: 'R1', text: 'Types and core implementation' },
      { id: 'R2', text: 'Unit tests' },
    ],
    packages: [
      pkgDraft({
        title: 'Core code development',
        deliverable: 'src/index.ts',
        taskKind: 'code',
        covers: ['R1'],
        dependsOn: [],
        lanes: [
          laneDraft({
            title: 'Type definitions',
            deliverable: 'src/cache-types.ts',
            taskKind: 'code',
            covers: ['R1'],
            dependsOnLanes: [],
          }),
          laneDraft({
            title: 'Cache implementation',
            inputs: ['src/cache-types.ts'],
            deliverable: 'src/cache-store.ts',
            taskKind: 'code',
            covers: ['R1'],
            dependsOnLanes: [],
          }),
        ],
      }),
      pkgDraft({
        title: 'Integration test suite',
        inputs: ['src/index.ts'],
        deliverable: 'tests/cache.test.ts',
        taskKind: 'verify',
        covers: ['R2'],
        dependsOn: [],
      }),
    ],
  });

  const laneTypes = codePlan.nodes.find((n) => n.kind === 'lane' && n.deliverable === 'src/cache-types.ts');
  const laneImpl = codePlan.nodes.find((n) => n.kind === 'lane' && n.deliverable === 'src/cache-store.ts');
  const pkgCore = codePlan.nodes.find((n) => n.kind === 'package' && n.title === 'Core code development');
  const pkgTest = codePlan.nodes.find((n) => n.kind === 'package' && n.title === 'Integration test suite');
  assert.ok(laneImpl.dependsOn.includes(laneTypes.id));
  assert.ok(pkgTest.dependsOn.includes(pkgCore.id));
});

test('T2 "Start from scratch" intent detection (avoid misclassifying question text) + path extraction (filters pure decimals) + isolated sandbox path rewriting', () => {
  // 1) The question mentions "start from scratch" but the user chooses to continue from the old version -> must never falsely trigger freshStart
  const answeredContinue = 'Write an analysis report\n\n[User confirmed, implement each item]\nA1. Should we completely discard the old version and start over from zero? → Continue modifying based on existing version';
  assert.equal(
    detectFreshStart(answeredContinue, [{ question: 'Should we completely discard the old version and start over from zero?', answer: 'Continue modifying based on existing version' }]),
    false,
  );

  // 2) The user answers "start completely from scratch and do not reference any old files" -> freshStart triggers accurately
  assert.equal(
    detectFreshStart('Write a summary', [{ question: 'What should we do with old files?', answer: 'Start completely from scratch and do not reference any old files' }]),
    true,
  );

  // 3) Extract user-referenced input paths: keep real files and filter out the decimal 14.35
  const refs = extractUserReferencedPaths('Use 14.35 yuan as the reference price; read only data/notes.md and src/schema.ts, and generate out/final_report.html.');
  assert.deepEqual(refs.sort(), ['data/notes.md', 'out/final_report.html', 'src/schema.ts'].sort());

  // 4) applyFreshStartSandbox: even when intermediate artifacts are mentioned in the task text, they still move into .workplan-runs/<planId>/ if consumed downstream; the final out/final_report.html and user-referenced readable inputs keep their original paths
  const sandboxPlan = createPlan10({
    planId: 'wp-sandbox-001',
    task: 'Start completely from scratch; read only data/notes.md and produce out/final_report.html as the final output through data/calc.json',
    sessionId: 's-t2',
    cwd: '/tmp/wp-t2',
    freshStart: true,
    userReferencedPaths: ['data/notes.md', 'data/calc.json', 'out/final_report.html'],
    triage: { complex: true, reason: 'Multi-step test' },
    requirements: [
      { id: 'R1', text: 'Fact extraction' },
      { id: 'R2', text: 'Final-deliverable rendering' },
    ],
    packages: [
      pkgDraft({
        title: 'Intermediate cleanup',
        inputs: ['data/notes.md'],
        deliverable: 'data/calc.json',
        covers: ['R1'],
        goal: 'Read data/notes.md to generate data/calc.json (do not change the 14.35 version number)',
        acceptance: [{ id: '', text: 'Generate calculation results', check: { kind: 'file', path: 'data/calc.json', minBytes: 10 } }],
      }),
      pkgDraft({
        title: 'Final-deliverable rendering',
        inputs: ['data/calc.json'],
        deliverable: 'out/final_report.html',
        covers: ['R2'],
        dependsOn: [1],
        goal: 'Read data/calc.json and produce out/final_report.html',
        acceptance: [{ id: '', text: 'Final deliverable exists', check: { kind: 'file', path: 'out/final_report.html', minBytes: 20 } }],
      }),
    ],
  });

  assert.equal(sandboxPlan.runDir, '.workplan-runs/wp-sandbox-001');
  const pMid = sandboxPlan.nodes.find((n) => n.title === 'Intermediate cleanup');
  const pEnd = sandboxPlan.nodes.find((n) => n.title === 'Final-deliverable rendering');
  assert.equal(pMid.deliverable, '.workplan-runs/wp-sandbox-001/data/calc.json');
  assert.deepEqual(pMid.inputs, ['data/notes.md']); // User-referenced files keep their original paths
  assert.equal(pEnd.deliverable, 'out/final_report.html'); // The final deliverable stays in the user's expected directory
  assert.deepEqual(pEnd.inputs, ['.workplan-runs/wp-sandbox-001/data/calc.json']);
  assert.ok(pEnd.goal.includes('.workplan-runs/wp-sandbox-001/data/calc.json'));
});

test('T3 DSH tools.guard monotonic anti-peeking gate: blocks scanning legacy files/directories; allows sandbox/user-referenced/new files and non-fresh-start tasks', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp114-guard-'));
  try {
    mkdirSync(join(cwd, 'data'), { recursive: true });
    mkdirSync(join(cwd, 'out'), { recursive: true });
    const oldBaseline = join(cwd, 'data/old_baseline.json');
    const oldReport = join(cwd, 'out/final_report.html');
    const userNote = join(cwd, 'data/notes.md');
    writeFileSync(oldBaseline, '{"trap":999999}\n', 'utf8');
    writeFileSync(oldReport, '<html>OLD_REPORT_999999</html>\n', 'utf8');
    writeFileSync(userNote, '# User whitelist input\nLatest scope 2026-12-13\n', 'utf8');

    // Set old_baseline.json and the old out/final_report.html to yesterday's timestamp
    const yesterday = new Date(Date.now() - 86_400_000);
    utimesSync(oldBaseline, yesterday, yesterday);
    utimesSync(oldReport, yesterday, yesterday);
    utimesSync(userNote, yesterday, yesterday);

    const registeredGuards = [];
    const customPlanJson = planPayload({
      packages: [
        {
          title: 'Final deliverable directly from scratch',
          goal: 'Read data/notes.md and write a brand-new out/final_report.html',
          deliverable: 'out/final_report.html',
          readOnly: false,
          taskKind: 'doc',
          workload: 'medium',
          difficulty: 3,
          effort: 'medium',
          effortWhy: 'Summary output',
          covers: ['R1'],
          mergeCovers: [],
          inputs: ['data/notes.md'],
          acceptance: [{ text: 'Final deliverable exists', check: { kind: 'file', path: 'out/final_report.html', minBytes: 10 } }],
          quality: [],
          steps: ['Generate the final deliverable'],
          dependsOn: [],
          lanes: [],
        },
      ],
    });

    const guardResults = {};
    let createdPlanId = '';
    const baseCtx = fakeCtx(cwd, { planJson: customPlanJson });
    const runMockGuardSubagent = async (req) => {
      await Promise.resolve();
      const brief = req.prompt?.[0]?.text ?? '';
      const childAgent = {
        id: 'child-1',
        session: { id: 'child-guard-sess-1', header: { cwd, parentSession: 'session-root', origin: 'subagent' } },
      };
      const guardFn = registeredGuards[0];
      assert.equal(typeof guardFn, 'function');

      guardResults.readOldData = guardFn({ name: 'read', arguments: { file_path: 'data/old_baseline.json' }, agent: childAgent });
      guardResults.readOldDeliverableBeforeWrite = guardFn({ name: 'read', arguments: { file_path: 'out/final_report.html' }, agent: childAgent });
      guardResults.globRoot = guardFn({ name: 'glob', arguments: { pattern: '*.json' }, agent: childAgent });
      guardResults.grepOldDir = guardFn({ name: 'grep', arguments: { pattern: '999999', path: 'data' }, agent: childAgent });
      guardResults.bashCatOld = guardFn({ name: 'bash', arguments: { command: 'cat data/old_baseline.json' }, agent: childAgent });
      guardResults.bashLs = guardFn({ name: 'bash', arguments: { command: 'ls -la' }, agent: childAgent });
      guardResults.bashMkdir = guardFn({ name: 'bash', arguments: { command: 'mkdir -p out/sub' }, agent: childAgent });
      guardResults.readUserRef = guardFn({ name: 'read', arguments: { file_path: 'data/notes.md' }, agent: childAgent });

      const sandboxRel = `.workplan-runs/${createdPlanId}/scratch.json`;
      mkdirSync(join(cwd, `.workplan-runs/${createdPlanId}`), { recursive: true });
      writeFileSync(join(cwd, sandboxRel), '{"fresh":true}\n', 'utf8');
      guardResults.readSandbox = guardFn({ name: 'read', arguments: { file_path: sandboxRel }, agent: childAgent });

      // After writing a brand-new final deliverable, reading it should be allowed
      const outAbs = join(cwd, 'out/final_report.html');
      writeFileSync(outAbs, '<html>FRESH_NEW_REPORT_2026-12-13</html>\n', 'utf8');
      guardResults.readFreshDeliverableAfterWrite = guardFn({ name: 'read', arguments: { file_path: 'out/final_report.html' }, agent: childAgent });

      const nonce = /"nonce":"([A-F0-9]+)"/.exec(brief)?.[1] ?? /\[Nonce\] ?([A-F0-9]+)/.exec(brief)?.[1] ?? '';
      return {
        output: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'done',
              summary: 'Wrote a brand-new report from scratch',
              checks: [{ id: 'A1', result: 'pass', evidence: 'fresh write' }],
              artifacts: [{ path: 'out/final_report.html', bytes: statSync(outAbs).size, sha256: null }],
              commands: [],
              facts: {},
              openQuestions: [],
              nonce,
            }),
          },
        ],
        stopReason: 'completed',
      };
    };

    const ctx = {
      ...baseCtx,
      tools: {
        ...baseCtx.tools,
        guard(fn) {
          registeredGuards.push(fn);
          return () => {};
        },
      },
      get(key) {
        if (key === 'subagents') {
          return {
            async startActivation(req) {
              return {
                childId: 'child-guard-sess-1',
                result: runMockGuardSubagent(req),
                dispose: async () => {},
              };
            },
            capacityOf: () => ({ running: 0, limit: 4 }),
          };
        }
        return baseCtx.get(key);
      },
    };

    const service = apply(ctx, { storeDir: join(cwd, '.store'), judge: false, planApproval: false });
    const agent = makeAgent(cwd);
    const planRes = await service.planTask({
      sessionId: 'session-root',
      agent,
      task: 'Start completely from scratch; do not reference any old files; read only data/notes.md and generate out/final_report.html',
      mode: 'force',
    });
    assert.equal(planRes.decision, 'plan');
    assert.equal(planRes.plan.freshStart, true);
    createdPlanId = planRes.plan.planId;

    const runRes = await service.runPlanFor({ sessionId: 'session-root', planId: createdPlanId, agent, mode: 'wait' });
    assert.equal(runRes.state, 'done');

    assert.match(String(guardResults.readOldData), /Isolation gate blocked this call/);
    assert.match(String(guardResults.readOldDeliverableBeforeWrite), /Isolation gate blocked this call/);
    assert.match(String(guardResults.globRoot), /Isolation gate blocked this call/);
    assert.match(String(guardResults.grepOldDir), /Isolation gate blocked this call/);
    assert.match(String(guardResults.bashCatOld), /Isolation gate blocked this call/);
    assert.match(String(guardResults.bashLs), /Isolation gate blocked this call/);
    assert.equal(guardResults.bashMkdir, undefined);
    assert.equal(guardResults.readUserRef, undefined);
    assert.equal(guardResults.readSandbox, undefined);
    assert.equal(guardResults.readFreshDeliverableAfterWrite, undefined);

    // Non-fresh-start task: the gate must not block reading data/old_baseline.json
    const planNormal = await service.planTask({
      sessionId: 'session-normal',
      agent: makeAgent(cwd),
      task: 'Based on existing file data/old_baseline.json, generate a new summary to out/final_report.html',
      mode: 'force',
    });
    assert.equal(Boolean(planNormal.plan.freshStart), false);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('T4 Verification staleness protection and tolerance: freshStart rejects stale files that were not rewritten + automatically calibrates a wrong subagent-supplied bytes value without false failure', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp114-verify-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });
    const target = join(cwd, 'out/report.html');
    const content = '<html><body><h1>New Fresh Content</h1><p>Body text sufficient to pass the minimum size check</p></body></html>';
    writeFileSync(target, content, 'utf8');
    const realBytes = statSync(target).size;

    const planCreatedAt = Date.now();
    const yesterday = new Date(planCreatedAt - 86_400_000);
    utimesSync(target, yesterday, yesterday);

    const node = {
      id: 'P1',
      kind: 'package',
      parentId: null,
      title: 'Generate final deliverable',
      goal: 'Write the final deliverable',
      inputs: [],
      deliverable: 'out/report.html',
      acceptance: [{ id: 'A1', text: 'Exists', check: { kind: 'file', path: 'out/report.html', minBytes: 20 } }],
      quality: [],
      dependsOn: [],
      readOnly: false,
      workload: 'medium',
      taskKind: 'doc',
      steps: [],
      effort: 'medium',
      effortReason: '',
      effortSource: 'model',
      budget: { maxTokens: 10_000, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
      state: 'running',
      attempts: 1,
      repairs: 0,
      startedAt: planCreatedAt + 100,
      finishedAt: null,
      report: null,
      verify: null,
      failure: null,
      nonce: 'N1',
    };

    // 1) Without an overwrite, mtimeMs is yesterday -> rejected by the freshStart timestamp gate
    const staleVerdict = verifyNode(node, makeReport('out/report.html', realBytes), {
      cwd,
      freshStart: true,
      planCreatedAt,
    });
    assert.equal(staleVerdict.passed, false);
    assert.ok(staleVerdict.gaps.some((g) => g.includes('stale file')));

    // 2) Freshly overwritten, with the subagent wrongly reporting bytes=12 -> auto-calibrated to the real on-disk byte count and allowed
    const nowTime = new Date(planCreatedAt + 500);
    utimesSync(target, nowTime, nowTime);
    const wrongByteReport = makeReport('out/report.html', 12);
    const freshVerdict = verifyNode(node, wrongByteReport, {
      cwd,
      freshStart: true,
      planCreatedAt,
    });
    assert.equal(freshVerdict.passed, true);
    assert.equal(wrongByteReport.artifacts[0].bytes, realBytes);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('T5 0-token ArtifactManifest extraction across all formats (HTML/JSON/CSV/Markdown/TypeScript) and automatic injection into downstream briefs and final review', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp114-manifest-'));
  try {
    mkdirSync(join(cwd, 'src'), { recursive: true });
    mkdirSync(join(cwd, 'data'), { recursive: true });
    writeFileSync(
      join(cwd, 'src/cache.ts'),
      [
        "import type { CacheConfig } from './types.js';",
        'export interface CacheEntry { key: string; value: unknown; }',
        'export function createCacheStore(cfg: CacheConfig): Map<string, CacheEntry> { return new Map(); }',
        'export const DEFAULT_TTL = 60_000;',
      ].join('\n'),
      'utf8',
    );
    writeFileSync(
      join(cwd, 'data/events.json'),
      JSON.stringify({ as_of: '2026-12-13', items: [{ date: '2026-12-10' }, { date: '2026-12-13' }] }),
      'utf8',
    );

    const tsNode = { id: 'P1', kind: 'package', title: 'Cache source code', deliverable: 'src/cache.ts', parentId: null, goal: '', inputs: [], acceptance: [], quality: [], dependsOn: [], readOnly: false, workload: 'small', taskKind: 'code', steps: [], effort: 'low', effortReason: '', effortSource: 'model', budget: { maxTokens: 1, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 }, state: 'done', attempts: 1, repairs: 0, startedAt: 1, finishedAt: 2, report: null, verify: null, failure: null, nonce: 'A' };
    const tsManifest = extractArtifactManifest(tsNode, makeReport('src/cache.ts', 180), cwd);
    assert.equal(tsManifest.kind, 'code');
    assert.ok(tsManifest.headings.some((h) => h.includes('CacheEntry')));
    assert.ok(tsManifest.headings.some((h) => h.includes('createCacheStore')));
    assert.ok(tsManifest.keyMetrics.some((m) => m.includes('codeLines=4')));

    const jsonNode = { ...tsNode, id: 'P2', title: 'News events table', deliverable: 'data/events.json', taskKind: 'data' };
    const jsonManifest = extractArtifactManifest(jsonNode, makeReport('data/events.json', 80), cwd);
    assert.equal(jsonManifest.kind, 'json');
    assert.deepEqual(jsonManifest.topKeys, ['as_of', 'items']);
    assert.equal(jsonManifest.itemCount, 2);
    assert.ok(jsonManifest.dates.includes('2026-12-13'));

    // Full-flow check: after P1 completes, its manifest is extracted automatically; both the brief and judge prompt for P2 (the final convergence node) receive the upstream list
    const planJson = planPayload({
      requirements: [
        { id: 'R1', text: 'Generate the latest news JSON' },
        { id: 'R2', text: 'Summarize and cite the latest date' },
      ],
      packages: [
        {
          title: 'Collect news data',
          goal: 'Produce data/news_fresh.json',
          deliverable: 'data/news_fresh.json',
          readOnly: false,
          taskKind: 'data',
          workload: 'small',
          difficulty: 2,
          effort: 'low',
          effortWhy: 'Single-source collection',
          covers: ['R1'],
          mergeCovers: [],
          inputs: [],
          acceptance: [{ text: 'File exists', check: { kind: 'file', path: 'data/news_fresh.json', minBytes: 10 } }],
          quality: [],
          steps: ['Write the output'],
          dependsOn: [],
          lanes: [],
        },
        {
          title: 'Final draft synthesis',
          goal: 'Synthesize out/summary.html',
          deliverable: 'out/summary.html',
          readOnly: false,
          taskKind: 'doc',
          workload: 'medium',
          difficulty: 3,
          effort: 'high',
          effortWhy: 'Final synthesis',
          covers: ['R2'],
          mergeCovers: [],
          inputs: ['data/news_fresh.json'],
          acceptance: [{ text: 'Web page exists', check: { kind: 'file', path: 'out/summary.html', minBytes: 10 } }],
          quality: [],
          steps: ['Summarize'],
          dependsOn: [1],
          lanes: [],
        },
      ],
    });

    const ctx = fakeCtx(cwd, {
      planJson,
      subagent: async (brief) => {
        const nonce = /"nonce":"([A-F0-9]+)"/.exec(brief)?.[1] ?? /\[Nonce\] ?([A-F0-9]+)/.exec(brief)?.[1] ?? '';
        if (brief.includes('[Your Subtask] P1')) {
          const out = join(cwd, 'data/news_fresh.json');
          writeFileSync(out, JSON.stringify({ as_of: '2026-12-13', events: ['Released 12-10', 'Latest update 12-13'] }), 'utf8');
          return {
            output: [{ type: 'text', text: JSON.stringify({ ...makeReport('data/news_fresh.json', statSync(out).size), nonce }) }],
            stopReason: 'completed',
          };
        }
        const htmlOut = join(cwd, 'out/summary.html');
        mkdirSync(dirname(htmlOut), { recursive: true });
        writeFileSync(htmlOut, '<html><body><h1>Summary</h1><p>Covers the latest developments as of 2026-12-13.</p></body></html>', 'utf8');
        return {
          output: [{ type: 'text', text: JSON.stringify({ ...makeReport('out/summary.html', statSync(htmlOut).size), nonce }) }],
          stopReason: 'completed',
        };
      },
    });
    const service = apply(ctx, { storeDir: join(cwd, '.store'), planApproval: false });
    const agent = makeAgent(cwd);
    const created = await service.planTask({ sessionId: 'session-root', agent, task: 'Summarize the latest developments step by step and produce the final draft', mode: 'force' });
    const res = await service.runPlanFor({ sessionId: 'session-root', planId: created.plan.planId, agent, mode: 'wait' });
    assert.equal(res.state, 'done');

    // The downstream P2 brief includes the upstream dependency results, and the independent review prompt includes the master list of fresh upstream results
    assert.equal(ctx.subagentRequests.length, 2);
    const p2Brief = ctx.subagentRequests[1].prompt[0].text;
    assert.ok(p2Brief.includes('[Upstream dependency results'));
    assert.ok(p2Brief.includes('data/news_fresh.json'));
    assert.ok(p2Brief.includes('2026-12-13'));

    const judgePrompts = ctx.prompts.filter((p) => p.includes('independent reviewer'));
    assert.ok(judgePrompts.some((p) => p.includes('[Master list of fresh upstream results') && p.includes('2026-12-13')));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('T6 Stratified whole-document sampling and dedup (keeps the unique latest chapter in the middle) + mandatory information-conservation review of the final deliverable sends it back and hot repair fills the gaps', async () => {
  // 1) Build an extra-long HTML document (> 6,500 characters) with 80 repeated card modules + a unique latest event in the middle + the core conclusion at the end
  const repeatedCards = Array.from({ length: 80 }, (_, i) =>
    `<div class="card"><h3>Routine historical record entry #${i + 1}</h3><p>Structurally identical routine inspection description paragraph used to test the template deduplication mechanism.</p></div>`,
  ).join('\n');
  const html = [
    '<!DOCTYPE html><html><body>',
    '<h1>Annual Comprehensive Research Master Report</h1>',
    '<section><h2>Chapter 1: Background and Baseline Assumptions</h2><p>Starting baseline assumptions and preliminary explanatory text.</p></section>',
    repeatedCards,
    '<section><h2>Chapter 5: Review of the Major Breaking Announcement on 2026-12-13</h2><p>Exclusive core incremental event: the key upgrade was completed on 2026-12-13 and the new metric of 18.42% was published.</p></section>',
    '<section><h2>Final Chapter: Overall Conclusions and Actionable Checklist</h2><p>Synthesizing all chapters above, this section gives the definitive execution conclusions.</p></section>',
    '</body></html>',
  ].join('\n');
  assert.ok(html.length > 6_500);

  const digest = stratifiedDocumentDigest('out/report.html', html, 6_000);
  assert.ok(digest.length <= 6_000);
  assert.ok(digest.includes('isomorphic sequence blocks'));
  assert.ok(digest.includes('Review of the Major Breaking Announcement on 2026-12-13'));
  assert.ok(digest.includes('Overall Conclusions and Actionable Checklist'));

  // 2) runPlan10: the final convergence node is still forced through the judge even with effort=low; the first omission is rejected by the judge, and the second attempt hot-repairs the gaps and passes
  const cwd = mkdtempSync(join(tmpdir(), 'wp114-final-repair-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });
    const plan = createPlan10({
      task: 'Collect data and then summarize the final draft',
      sessionId: 's-t6',
      cwd,
      qualityMode: 'balanced',
      economyMode: false,
      triage: { complex: true, reason: 'Test strict final review' },
      requirements: [{ id: 'R1', text: 'Collect' }, { id: 'R2', text: 'Summarize' }],
      packages: [
        pkgDraft({ title: 'Collect upstream data', deliverable: 'out/up.json', covers: ['R1'], effort: 'low' }),
        pkgDraft({
          title: 'Final draft compilation',
          inputs: ['out/up.json'],
          deliverable: 'out/final.html',
          covers: ['R2'],
          dependsOn: [1],
          effort: 'low',
        }),
      ],
    });

    const p2Node = plan.nodes.find((n) => n.title === 'Final draft compilation');
    let p2Attempts = 0;
    const judgeCalls = [];

    const summary = await runPlan10(plan, {
      ledger: new Ledger10(plan),
      capacity: 1,
      maxAttempts: 2,
      deliverableGaps: () => [],
      onNodeCompleted: (node) => {
        if (node.report) {
          const m = extractArtifactManifest(node, node.report, cwd);
          if (m) node.manifest = m;
        }
      },
      executor: {
        async run(node, brief) {
          if (node.id === 'P1') {
            const p = join(cwd, 'out/up.json');
            writeFileSync(p, JSON.stringify({ as_of: '2026-12-13', event: 'Key upgrade' }), 'utf8');
            return { report: makeReport('out/up.json', statSync(p).size), usage: { inputTokens: 10, outputTokens: 10 } };
          }
          p2Attempts += 1;
          const p = join(cwd, 'out/final.html');
          if (p2Attempts === 1) {
            writeFileSync(p, '<html><body><h1>Final draft v1 (contains only old news, does not integrate the latest developments)</h1></body></html>', 'utf8');
          } else {
            assert.ok(brief.includes('2026-12-13'));
            writeFileSync(p, '<html><body><h1>Final draft v2</h1><p>The key 2026-12-13 upgrade has been added.</p></body></html>', 'utf8');
          }
          return { report: makeReport('out/final.html', statSync(p).size), usage: { inputTokens: 10, outputTokens: 10 } };
        },
      },
      verify: {
        verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }),
      },
      judge: {
        async judge(node, report, _vp, isFinal) {
          judgeCalls.push({ nodeId: node.id, isFinal });
          const text = readFileSync(join(cwd, node.deliverable), 'utf8');
          if (!text.includes('2026-12-13')) {
            return {
              passed: false,
              gaps: ['The final draft omitted the key 2026-12-13 upgrade event from upstream out/up.json'],
              reason: 'The final draft omitted key fresh upstream content',
            };
          }
          return { passed: true, gaps: [], reason: 'Information conservation passed' };
        },
      },
      merge: async (_m, pkg) => ({
        ok: true,
        coverage: [],
        conflicts: [],
        gaps: [],
        report: makeReport(pkg.deliverable, 100),
      }),
    });

    assert.equal(summary.state, 'done');
    assert.equal(p2Attempts, 2);
    assert.equal(judgeCalls.some((c) => c.nodeId === p2Node.id && c.isFinal === true), true);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('T7 rollupPackageCovers automatically rolls parallel lane covers back up to the parent package instead of dumping empty checks into the final package', () => {
  const plan = createPlan10({
    task: 'Generate 10 reports in parallel and build the final index',
    sessionId: 's-t7',
    cwd: '/tmp/wp-t7',
    triage: { complex: true, reason: 'Multi-branch concurrency' },
    requirements: [
      { id: 'R1', text: 'Subdomain 1' },
      { id: 'R2', text: 'Subdomain 2' },
      { id: 'R3', text: 'Subdomain 3' },
      { id: 'R4', text: 'Overview index' },
    ],
    packages: [
      pkgDraft({
        title: 'Concurrent submodules',
        deliverable: 'out/modules.md',
        covers: [], // The model often writes covers only on lanes and leaves the parent package empty
        dependsOn: [],
        lanes: [
          laneDraft({ title: 'Module 1', deliverable: 'out/m1.md', covers: ['R1'] }),
          laneDraft({ title: 'Module 2', deliverable: 'out/m2.md', covers: ['R2'] }),
          laneDraft({ title: 'Module 3', deliverable: 'out/m3.md', covers: ['R3'] }),
        ],
      }),
      pkgDraft({
        title: 'Final summary index',
        inputs: ['out/modules.md'],
        deliverable: 'out/index.md',
        covers: ['R4'],
        dependsOn: [1],
      }),
    ],
  });

  const p1 = plan.nodes.find((n) => n.id === 'P1');
  const p2 = plan.nodes.find((n) => n.id === 'P2');
  assert.deepEqual([...p1.covers].sort(), ['R1', 'R2', 'R3']);
  assert.equal(p2.acceptance.some((a) => a.text.includes('Implemented: Subdomain')), false);
  assert.equal(plan.notes.some((n) => n.includes('The model missed')), false);
});

test('T8 0-token JSON merge auto-fills sources/as_of metadata + a successful merge-repair summary no longer retains the "Merge did not pass" prefix', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp114-assemble-'));
  try {
    mkdirSync(join(cwd, 'lanes'), { recursive: true });
    writeFileSync(join(cwd, 'lanes/a.json'), JSON.stringify({ as_of: '2026-12-10', score: 80 }), 'utf8');
    writeFileSync(join(cwd, 'lanes/b.json'), JSON.stringify({ as_of: '2026-12-13', rating: 'A' }), 'utf8');

    const mNode = {
      id: 'P1.M1',
      kind: 'merge',
      parentId: 'P1',
      title: 'JSON summary',
      goal: 'Merge results',
      inputs: ['L1.1', 'L1.2'],
      deliverable: 'out/bundle.json',
      acceptance: [{ id: 'A1', text: 'Contains metadata fields', check: { kind: 'json_keys', path: 'out/bundle.json', keys: ['as_of', 'sources', 'score', 'rating'] } }],
      quality: [],
      dependsOn: ['L1.1', 'L1.2'],
      readOnly: false,
      workload: 'small',
      taskKind: 'mixed',
      steps: [],
      effort: 'low',
      effortReason: '',
      effortSource: 'model',
      budget: { maxTokens: 0, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
      state: 'ready',
      attempts: 0,
      repairs: 0,
      startedAt: null,
      finishedAt: null,
      report: null,
      verify: null,
      failure: null,
      nonce: 'M1',
    };
    const lanes = [
      { ...mNode, id: 'L1.1', kind: 'lane', deliverable: 'lanes/a.json' },
      { ...mNode, id: 'L1.2', kind: 'lane', deliverable: 'lanes/b.json' },
    ];
    const reports = new Map([
      ['L1.1', makeReport('lanes/a.json', statSync(join(cwd, 'lanes/a.json')).size)],
      ['L1.2', makeReport('lanes/b.json', statSync(join(cwd, 'lanes/b.json')).size)],
    ]);

    const analysis = analyzeAssemble(mNode, lanes, reports, cwd);
    const plan = planAssemble(analysis, 'auto');
    const assembled = writeAssembled(analysis, mNode, cwd, plan.mode, plan.reason);
    assert.equal(assembled.ok, true);
    const mergedJson = JSON.parse(readFileSync(join(cwd, 'out/bundle.json'), 'utf8'));
    assert.equal(mergedJson.as_of, '2026-12-13');
    assert.deepEqual(mergedJson.sources, ['lanes/a.json', 'lanes/b.json']);

    // Verify that the summary after a successful runMergeRepairPass no longer retains the "Merge did not pass:" prefix
    const repairPlan = createPlan10({
      task: 'Lightweight repair summary after parallel work',
      sessionId: 's-t8-repair',
      cwd,
      triage: { complex: true, reason: 'Concurrent merging' },
      requirements: [{ id: 'R1', text: 'Summary exists' }],
      packages: [
        pkgDraft({
          title: 'Concurrent tasks',
          deliverable: 'out/repaired.md',
          covers: ['R1'],
          mergeCovers: ['R1'],
          lanes: [
            laneDraft({ title: 'Lane A', deliverable: 'lanes/r1.md', covers: ['R1'] }),
            laneDraft({ title: 'Lane B', deliverable: 'lanes/r2.md', covers: ['R1'] }),
          ],
        }),
      ],
    });
    const mergeNode = repairPlan.nodes.find((n) => n.kind === 'merge');
    mergeNode.acceptance = [{ id: 'A1', text: 'Contains the main title', check: { kind: 'contains', path: 'out/repaired.md', text: 'Main title' } }];

    const repairSummary = await runPlan10(repairPlan, {
      ledger: new Ledger10(repairPlan),
      capacity: 2,
      deliverableGaps: () => [],
      executor: {
        async run(node) {
          if (node.kind === 'lane') {
            const p = join(cwd, node.deliverable);
            writeFileSync(p, `Slice ${node.id}\n`, 'utf8');
            return { report: makeReport(node.deliverable, statSync(p).size), usage: { inputTokens: 1, outputTokens: 1 } };
          }
          // The lightweight merge-repair path writes the repaired final deliverable
          const mp = join(cwd, mergeNode.deliverable);
          writeFileSync(mp, '# Main title\nBoth branch slices have been filled in and integrated.\n', 'utf8');
          return { report: makeReport(mergeNode.deliverable, statSync(mp).size), usage: { inputTokens: 1, outputTokens: 1 } };
        },
      },
      verify: {
        verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }),
      },
      merge: async () => {
        const mp = join(cwd, mergeNode.deliverable);
        writeFileSync(mp, 'Initial merged content missing the title\n', 'utf8');
        return {
          ok: false,
          coverage: [{ id: 'R1', ok: true, evidence: 'ok' }],
          conflicts: [],
          gaps: ['A1 Contains the main title did not match'],
          report: makeReport(mergeNode.deliverable, statSync(mp).size, { summary: 'Merge did not pass: missing title' }),
        };
      },
    });
    assert.equal(repairSummary.state, 'done');
    assert.equal(mergeNode.report.summary.startsWith('Merge did not pass'), false);
    assert.ok(mergeNode.report.summary.includes('passed all checks'));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

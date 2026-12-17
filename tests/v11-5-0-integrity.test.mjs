// 11.5.0 regression acceptance tests for eight general-purpose underlying hardening items (covering both the research/HTML pipeline and the multi-module TypeScript code pipeline):
//   I1: M1 merge backfill hitting a 429 crash must never pass directly; use AIMD backoff + continueChild in-place hot wake to finish; if retries are exhausted and it still crashes, strictly blocked
//   I2: On a 429, runLeaf first prefers continueChild to wake the same childId in place: no tier escalation, no quality attempt deducted, no extra cold subagent
//   I3: DAG terminal-lane assembly (skip intermediate lanes already absorbed by downstream lanes in the same package) + HTML section overlap dedup guard (shared by multi-step web pages and TS code)
//   I4: Semantic fact refinement inclusion ("002555" ⊂ "002555 37 Interactive Entertainment") does not false-positive; a real contradiction enters the merge repair channel, breaks the deadlock, and passes final review
//   I5: Strict monotonic auto-reconciliation: after blocked, present alone with an unchanged/corrupt file refuses to whitewash; only a genuine overwrite that passes health checks synchronously recalibrates verify & report
//   I6: materializeLanes renaming/allocating lane paths synchronously updates acceptance[].check.path (seamless freshStart sandbox integration)
//   I7: detectDeliverableCorruption precisely catches double-concatenated HTML and broken JSON, with zero false positives on normal long web pages
//   I8: When continueChild sees subagent/end(error) without a diagnostic, it reconstructs the 429 RATE_LIMIT from the child session's turn/end, never misclassifying it as quality_gap

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { apply, PLUGIN_VERSION } from '../lib/host.js';
import { createPlan10 } from '../lib/engine/plan.js';
import {
  analyzeAssemble,
  assembleHtmlChunks,
  detectDeliverableCorruption,
  planAssemble,
  writeAssembled,
} from '../lib/engine/assemble.js';
import { mergeLanes } from '../lib/engine/merge.js';
import { runPlan10 } from '../lib/engine/scheduler.js';
import { Ledger10 } from '../lib/engine/ledger.js';
import { ENGINE_VERSION } from '../lib/engine/types.js';
import { probeCapabilities } from '../lib/engine/capabilities.js';
import { createSubagentExecutor10 } from '../lib/engine/executor.js';
import { fakeCtx, makeAgent } from './v11-helpers.mjs';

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
    effortReason: 'Standard difficulty',
    covers: [],
    steps: ['Execute'],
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
    effortReason: 'Slice',
    covers: [],
    steps: ['Process'],
    dependsOnLanes: [],
    ...overrides,
  };
}

function makeReport(deliverable, bytes, extra = {}) {
  return {
    status: 'done',
    summary: 'Submission complete',
    checks: [{ id: 'A1', criterion: 'Pass', result: 'pass', evidence: 'ok' }],
    artifacts: deliverable ? [{ path: deliverable, bytes, sha256: null }] : [],
    commands: [],
    openQuestions: [],
    question: null,
    options: [],
    ...extra,
  };
}

test('I1 M1 merge backfill interrupted by 429 never falsely passes; supports continueChild in-place wake to finish, and strictly judges blocked if it still crashes after exhaustion', async () => {
  assert.equal(ENGINE_VERSION, '11.5.0');
  assert.equal(PLUGIN_VERSION, '11.5.0');

  const cwd = mkdtempSync(join(tmpdir(), 'wp115-i1-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });

    const buildRepairPlan = () => {
      const plan = createPlan10({
        task: 'Merge two lanes and complete the final draft',
        sessionId: 's-i1',
        cwd,
        triage: { complex: true, reason: 'Parallel' },
        requirements: [{ id: 'R1', text: 'Final draft contains the target key' }],
        packages: [
          pkgDraft({
            title: 'Concurrent summary',
            deliverable: 'out/model.json',
            covers: ['R1'],
            mergeCovers: ['R1'],
            lanes: [
              laneDraft({ title: 'Lane 1', deliverable: 'out/a.json', covers: ['R1'] }),
              laneDraft({ title: 'Lane 2', deliverable: 'out/b.json', covers: ['R1'] }),
            ],
          }),
        ],
      });
      const merge = plan.nodes.find((n) => n.kind === 'merge');
      merge.acceptance = [{ id: 'A1', text: 'Contains the summary key', check: { kind: 'json_keys', path: 'out/model.json', keys: ['summary'] } }];
      return { plan, merge };
    };

    // A) The first repair is interrupted by 429 right after fixing the files on disk (canContinue: true); the crash must never be skipped, and after backoff the same child session must be woken in place via continueChild to finish
    const caseA = buildRepairPlan();
    let repairHotChildId = '';
    const summaryA = await runPlan10(caseA.plan, {
      ledger: new Ledger10(caseA.plan),
      capacity: 2,
      rateLimitRetries: 2,
      rateLimitBaseWaitMs: 50,
      deliverableGaps: () => [],
      executor: {
        async run(node) {
          if (node.kind === 'lane') {
            const p = join(cwd, node.deliverable);
            writeFileSync(p, JSON.stringify({ [node.id]: true }), 'utf8');
            return { report: makeReport(node.deliverable, statSync(p).size), usage: { inputTokens: 5, outputTokens: 5 } };
          }
          // The merge repair already fixed the file, but a 429 crash interrupted it before submission
          writeFileSync(join(cwd, 'out/model.json'), JSON.stringify({ summary: 'Backfill succeeded' }), 'utf8');
          return {
            childId: 'child-merge-429',
            canContinue: true,
            error: '429: rate limit exceeded',
            failureKind: 'rate_limit',
            stopReason: 'error',
            report: { status: 'blocked', summary: 'Interrupted by 429', checks: [], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
            usage: { requests: 1, inputTokens: 10, outputTokens: 5 },
          };
        },
        async continueChild(childId, node) {
          repairHotChildId = childId;
          return {
            childId,
            stopReason: 'completed',
            report: makeReport('out/model.json', statSync(join(cwd, 'out/model.json')).size, { summary: 'Hot-wake self-check submission succeeded' }),
            usage: { requests: 1, inputTokens: 5, outputTokens: 5 },
          };
        },
      },
      verify: { verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }) },
      merge: async () => {
        writeFileSync(join(cwd, 'out/model.json'), JSON.stringify({ onlyOld: true }), 'utf8');
        return {
          ok: false,
          coverage: [{ id: 'R1', ok: true, evidence: 'ok' }],
          conflicts: [],
          gaps: ['Missing summary key'],
          report: makeReport('out/model.json', 20, { summary: 'Merge did not pass' }),
        };
      },
    });
    assert.equal(summaryA.state, 'done');
    assert.equal(repairHotChildId, 'child-merge-429');
    assert.equal(caseA.merge.state, 'done');

    // B) After exhausting 429 retries it still ends with an error (even if the file happens to be correct on disk): it must never falsely pass; it must strictly remain blocked!
    const caseB = buildRepairPlan();
    const summaryB = await runPlan10(caseB.plan, {
      ledger: new Ledger10(caseB.plan),
      capacity: 2,
      rateLimitRetries: 1,
      rateLimitBaseWaitMs: 50,
      deliverableGaps: () => [],
      executor: {
        async run(node) {
          if (node.kind === 'lane') {
            const p = join(cwd, node.deliverable);
            writeFileSync(p, JSON.stringify({ [node.id]: true }), 'utf8');
            return { report: makeReport(node.deliverable, statSync(p).size), usage: { inputTokens: 5, outputTokens: 5 } };
          }
          writeFileSync(join(cwd, 'out/model.json'), JSON.stringify({ summary: 'Crashed midway but the disk file happened to be right' }), 'utf8');
          return {
            childId: 'child-merge-dead',
            canContinue: false,
            error: '429 persistent error',
            failureKind: 'rate_limit',
            stopReason: 'error',
            report: { status: 'blocked', summary: 'Failed', checks: [], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
            usage: { requests: 1, inputTokens: 10, outputTokens: 5 },
          };
        },
      },
      verify: { verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }) },
      merge: async () => {
        writeFileSync(join(cwd, 'out/model.json'), JSON.stringify({ onlyOld: true }), 'utf8');
        return {
          ok: false,
          coverage: [{ id: 'R1', ok: true, evidence: 'ok' }],
          conflicts: [],
          gaps: ['Missing summary key'],
          report: makeReport('out/model.json', 20, { summary: 'Merge did not pass' }),
        };
      },
    });
    assert.equal(summaryB.state, 'blocked');
    assert.equal(caseB.merge.state, 'blocked');
    assert.equal(caseB.merge.verify.passed, false);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('I2 when an ordinary node hits 429 rate limiting, it prefers continueChild to wake the same child session in place: no tier escalation, no quality attempt deducted, no extra cold subagent', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp115-i2-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });
    const plan = createPlan10({
      task: 'Execute a single-package task and recover in place on 429',
      sessionId: 's-i2',
      cwd,
      triage: { complex: true, reason: 'test' },
      requirements: [{ id: 'R1', text: 'Write out/doc.md' }],
      packages: [
        pkgDraft({
          title: 'Write the analysis body',
          deliverable: 'out/doc.md',
          effort: 'high',
          covers: ['R1'],
          acceptance: [{ id: '', text: 'File exists', check: { kind: 'file', path: 'out/doc.md', minBytes: 5 } }],
        }),
      ],
    });
    const p1 = plan.nodes[0];
    let coldRuns = 0;
    let hotResumes = 0;

    const summary = await runPlan10(plan, {
      ledger: new Ledger10(plan),
      capacity: 1,
      rateLimitRetries: 2,
      rateLimitBaseWaitMs: 50,
      deliverableGaps: () => [],
      executor: {
        async run() {
          coldRuns += 1;
          writeFileSync(join(cwd, 'out/doc.md'), '# Draft\nBody writing complete.', 'utf8');
          return {
            childId: 'child-leaf-hot',
            canContinue: true,
            error: '429 rate limited upstream',
            failureKind: 'rate_limit',
            stopReason: 'error',
            report: { status: 'blocked', summary: 'Interrupted by 429', checks: [], artifacts: [], commands: [], openQuestions: [], question: null, options: [] },
            usage: { requests: 2, inputTokens: 100, outputTokens: 40 },
          };
        },
        async continueChild(childId, node, prompt, nextEffort) {
          hotResumes += 1;
          assert.equal(childId, 'child-leaf-hot');
          assert.equal(nextEffort, 'high', '429 wake must not wrongly raise the tier');
          assert.ok(prompt.includes('rate limit') && prompt.includes(node.nonce));
          return {
            childId,
            stopReason: 'completed',
            report: makeReport('out/doc.md', statSync(join(cwd, 'out/doc.md')).size),
            usage: { requests: 1, inputTokens: 20, outputTokens: 15 },
          };
        },
      },
      verify: { verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }) },
      merge: async () => {
        throw new Error('no merge');
      },
    });

    assert.equal(summary.state, 'done');
    assert.equal(coldRuns, 1, 'Must never cold-start a second new subagent');
    assert.equal(hotResumes, 1, 'Should call continueChild to wake the same session in place');
    assert.equal(p1.effort, 'high');
    assert.equal(p1.repairs, 0, '429 must not count as a quality repair');
    assert.equal(p1.attempts, 1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('I3 DAG terminal-lane assembly (skips intermediate lanes already absorbed downstream in the same package) + HTML heading/body overlap dedup guard (shared by web pages and code)', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp115-i3-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });
    mkdirSync(join(cwd, 'src'), { recursive: true });

    // A) Scenario reproduction L3.1 + L3.2 -> L3.3: L3.3 already embeds the contents of L3.1 and L3.2 and is written as complete HTML
    const seg1 = '<section><h2>Chapter 1: Daily price ranges</h2><p>All 14 daily ranges from 2026-12-14 to 12-31 are shown.</p></section>';
    const seg2 = '<section><h2>Chapter 2: Plain-language explanation</h2><p>This is a plain-language paragraph that explains what range probability means using everyday analogies.</p></section>';
    const fullL33 = `<!DOCTYPE html><html><head><title>Complete report</title></head><body>\n${seg1}\n${seg2}\n</body></html>`;
    writeFileSync(join(cwd, 'out/data.html'), seg1, 'utf8');
    writeFileSync(join(cwd, 'out/text.html'), seg2, 'utf8');
    writeFileSync(join(cwd, 'out/L3.3.html'), fullL33, 'utf8');

    const mNode = {
      id: 'P3.M3', kind: 'merge', parentId: 'P3', title: 'Merged deliverable', goal: 'Output',
      inputs: ['L3.1', 'L3.2', 'L3.3'], deliverable: 'out/final.html',
      acceptance: [], quality: [], dependsOn: ['L3.1', 'L3.2', 'L3.3'],
      readOnly: false, workload: 'small', taskKind: 'mixed', steps: [],
      effort: 'low', effortReason: '', effortSource: 'model',
      budget: { maxTokens: 0, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
      state: 'ready', attempts: 0, repairs: 0, startedAt: null, finishedAt: null, report: null, verify: null, failure: null, nonce: 'M3',
    };
    const lanes = [
      { ...mNode, id: 'L3.1', kind: 'lane', dependsOn: [], inputs: [], deliverable: 'out/data.html' },
      { ...mNode, id: 'L3.2', kind: 'lane', dependsOn: [], inputs: [], deliverable: 'out/text.html' },
      { ...mNode, id: 'L3.3', kind: 'lane', dependsOn: ['L3.1', 'L3.2'], inputs: ['out/data.html', 'out/text.html'], deliverable: 'out/L3.3.html' },
    ];
    const reports = [
      makeReport('out/data.html', statSync(join(cwd, 'out/data.html')).size),
      makeReport('out/text.html', statSync(join(cwd, 'out/text.html')).size),
      makeReport('out/L3.3.html', statSync(join(cwd, 'out/L3.3.html')).size),
    ];

    const analysis = analyzeAssemble(mNode, lanes, reports, cwd);
    assert.deepEqual(analysis.skippedConsumedLanes, ['L3.1', 'L3.2']);
    assert.equal(analysis.chunks.length, 1);
    assert.equal(analysis.chunks[0].lane, 'L3.3');

    const assembled = writeAssembled(analysis, mNode, cwd, 'concat', 'terminal-only');
    assert.equal(assembled.ok, true);
    const outHtml = readFileSync(join(cwd, 'out/final.html'), 'utf8');
    assert.equal((outHtml.match(/Daily price ranges/g) ?? []).length, 1);
    assert.equal((outHtml.match(/Plain-language explanation/g) ?? []).length, 1);
    assert.equal(detectDeliverableCorruption('out/final.html', outHtml), null);

    // B) Even without an explicit dependsOn, assembleHtmlChunks's heading/body overlap dedup guard still automatically skips already-embedded fragments
    const dedupedHtml = assembleHtmlChunks([
      { lane: 'L1', path: 'out/data.html', bytes: seg1.length, text: seg1, parsed: false },
      { lane: 'L2', path: 'out/text.html', bytes: seg2.length, text: seg2, parsed: false },
      { lane: 'L3', path: 'out/L3.3.html', bytes: fullL33.length, text: fullL33, parsed: false },
    ]);
    assert.equal((dedupedHtml.match(/Daily price ranges/g) ?? []).length, 1);
    assert.equal((dedupedHtml.match(/Plain-language explanation/g) ?? []).length, 1);

    // C) General code scenario verification: L1 outputs a types module -> L2 outputs an aggregating entry module; merge uses only the terminal L2 and does not append types.ts code after index.ts
    writeFileSync(join(cwd, 'src/types.ts'), 'export interface Item { id: string; }\n', 'utf8');
    writeFileSync(join(cwd, 'src/index.ts'), "import type { Item } from './types.js';\nexport const makeItem = (id: string): Item => ({ id });\n", 'utf8');
    const tsMerge = { ...mNode, id: 'P1.M1', deliverable: 'src/bundle.ts', taskKind: 'code', inputs: ['L1', 'L2'], dependsOn: ['L1', 'L2'] };
    const tsLanes = [
      { ...tsMerge, id: 'L1', kind: 'lane', dependsOn: [], inputs: [], deliverable: 'src/types.ts' },
      { ...tsMerge, id: 'L2', kind: 'lane', dependsOn: ['L1'], inputs: ['src/types.ts'], deliverable: 'src/index.ts' },
    ];
    const tsReports = [makeReport('src/types.ts', 38), makeReport('src/index.ts', 95)];
    const tsAnalysis = analyzeAssemble(tsMerge, tsLanes, tsReports, cwd);
    assert.deepEqual(tsAnalysis.skippedConsumedLanes, ['L1']);
    assert.equal(tsAnalysis.chunks.length, 1);
    assert.equal(tsAnalysis.chunks[0].lane, 'L2');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('I4 semantic refinement fact equivalence (002555 vs 002555 37 Interactive Entertainment) does not false-positive; real conflicts enter the repair channel, break the deadlock, and pass final review', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp115-i4-'));
  try {
    mkdirSync(join(cwd, 'out'), { recursive: true });
    const dummyPkg = { id: 'P1', deliverable: 'out/final.txt', covers: ['R1'] };
    const l1 = { id: 'L1.1', kind: 'lane', state: 'done', covers: ['R1'] };
    const l2 = { id: 'L1.2', kind: 'lane', state: 'done', covers: ['R1'] };

    // A) Refinement inclusion consistency: 002555 vs "002555 37 Interactive Entertainment", "2026-12-11" vs "2026-12-11 close" -> no conflict
    const okMerge = mergeLanes(
      dummyPkg,
      [l1, l2],
      [
        makeReport('out/a.txt', 10, { facts: { symbol: '002555', asOfDate: '2026-12-11' } }),
        makeReport('out/b.txt', 10, { facts: { symbol: '002555 37 Interactive Entertainment', asOfDate: '2026-12-11 close' } }),
      ],
      { requirements: [{ id: 'R1', text: 'ok' }] },
    );
    assert.equal(okMerge.ok, true);
    assert.deepEqual(okMerge.conflicts, []);

    // B) Boundary false-positive guard: symbol="S5" vs "S15" and "5 CNY" vs "15 CNY" must never be mistakenly treated as substring refinement!
    const numConflict = mergeLanes(
      dummyPkg,
      [l1, l2],
      [
        makeReport('out/a.txt', 10, { facts: { symbol: 'S5', unit_price: '5 CNY' } }),
        makeReport('out/b.txt', 10, { facts: { symbol: 'S15', unit_price: '15 CNY' } }),
      ],
      { requirements: [{ id: 'R1', text: 'ok' }] },
    );
    assert.equal(numConflict.conflicts.length, 2);

    // C) runPlan10 end-to-end: a real fact conflict (14.35 vs 16.80) triggers runMergeRepairPass; after the repair unifies them, conflicts are cleared and final review runs in full!
    const plan = createPlan10({
      task: 'Merge, repair, and re-review after a two-lane conflict',
      sessionId: 's-i4',
      cwd,
      qualityMode: 'quality',
      triage: { complex: true, reason: 'Parallel' },
      requirements: [{ id: 'R1', text: 'Content is consistent' }],
      packages: [
        pkgDraft({
          title: 'Merge reconciliation',
          deliverable: 'out/reconciled.md',
          covers: ['R1'],
          mergeCovers: ['R1'],
          lanes: [
            laneDraft({ title: 'A', deliverable: 'out/l1.md', covers: ['R1'] }),
            laneDraft({ title: 'B', deliverable: 'out/l2.md', covers: ['R1'] }),
          ],
        }),
      ],
    });
    let judgeCalled = false;
    let mergeRepairCalled = false;

    const summary = await runPlan10(plan, {
      ledger: new Ledger10(plan),
      capacity: 2,
      deliverableGaps: () => [],
      executor: {
        async run(node) {
          if (node.kind === 'lane') {
            const p = join(cwd, node.deliverable);
            writeFileSync(p, `lane ${node.id}`, 'utf8');
            return {
              report: makeReport(node.deliverable, 8, { facts: { currency: node.id === 'L1.1' ? 'CNY' : 'USD' } }),
              usage: { inputTokens: 1, outputTokens: 1 },
            };
          }
          mergeRepairCalled = true;
          writeFileSync(join(cwd, 'out/reconciled.md'), '# Unified conclusion\nUnified both lanes to CNY.\n', 'utf8');
          return { report: makeReport('out/reconciled.md', 42), usage: { inputTokens: 5, outputTokens: 5 } };
        },
      },
      verify: { verify: () => ({ passed: true, checks: [], gaps: [], evidenceOk: true }) },
      judge: {
        async judge() {
          judgeCalled = true;
          return { passed: true, gaps: [], reason: 'Caliber unified' };
        },
      },
      merge: async (_m, pkg, lanes, reports) => {
        writeFileSync(join(cwd, 'out/reconciled.md'), '# Conflict draft\n', 'utf8');
        return mergeLanes(pkg, lanes, reports, { mergeDeliverable: 'out/reconciled.md', requirements: plan.requirements });
      },
    });
    assert.equal(summary.state, 'done');
    assert.equal(mergeRepairCalled, true, 'A fact conflict must trigger merge repair instead of an in-place deadlock');
    assert.equal(judgeCalled, true, 'After conflicts are repaired, it must enter the final review judge');
    const merge = plan.nodes.find((n) => n.kind === 'merge');
    const m4 = merge.report.checks.find((c) => c.id === 'M4');
    assert.equal(m4.result, 'pass');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('I5 strict monotonic auto-reconciliation contract: after blocked, present alone with a bad or unchanged file never clears it; only a genuine overwrite of a healthy file synchronously recalibrates the closure', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp115-i5-'));
  try {
    const handlers = {};
    const liveAgents = new Map();
    const baseCtx = fakeCtx(cwd, {
      planJson: JSON.stringify({
        intent: 'Strict reconciliation test',
        requirements: [{ id: 'R1', text: 'No duplicates and exists' }],
        packages: [
          {
            title: 'Web page delivery',
            goal: 'Assemble out/final.html',
            deliverable: 'out/final.html',
            readOnly: false,
            taskKind: 'doc',
            workload: 'small',
            difficulty: 2,
            effort: 'low',
            effortReason: '',
            covers: ['R1'],
            mergeCovers: ['R1'],
            acceptance: [{ text: 'File exists', check: { kind: 'file', path: 'out/final.html', minBytes: 20 } }],
            lanes: [
              { title: 'A', goal: 'A', deliverable: 'out/a.html', covers: [], acceptance: ['A is good'], effort: 'low' },
              { title: 'B', goal: 'B', deliverable: 'out/b.html', covers: [], acceptance: ['B is good'], effort: 'low' },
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

    const dec = await service.planTask({ sessionId: 'session-root', agent: rootAgent, task: 'Test strict reconciliation', mode: 'force' });
    const plan = service.store.load(dec.plan.planId);
    const merge = plan.nodes.find((n) => n.kind === 'merge');
    for (const l of plan.nodes.filter((x) => x.kind === 'lane')) l.state = 'done';

    const failTime = Date.now();
    merge.state = 'blocked';
    merge.finishedAt = failTime;
    merge.verify = { passed: false, checks: [{ id: 'M4', criterion: 'Consistent', result: 'fail', evidence: 'Conflict' }], gaps: ['Conflict'], evidenceOk: true };
    merge.report = makeReport('out/final.html', 100, { status: 'blocked', summary: 'Merge did not pass' });
    plan.state = 'blocked';
    plan.updatedAt = failTime;
    service.store.save(plan);

    mkdirSync(join(cwd, 'out'), { recursive: true });
    // Case A: the disk file is a doubly concatenated, corrupt HTML; the main conversation did not write it, only called present -> must refuse to clear it
    const doubleHtml = '<!DOCTYPE html><html><body><h2>Chapter 1 summary</h2><p>a</p><h2>Chapter 2 conclusion</h2><p>b</p><h2>Chapter 1 summary</h2><p>a</p><h2>Chapter 2 conclusion</h2><p>b</p></body></html>';
    writeFileSync(join(cwd, 'out/final.html'), doubleHtml, 'utf8');
    handlers['tools/result']?.({ name: 'present', args: { files: [{ path: 'out/final.html' }] }, agent: rootAgent }, { ok: true });
    handlers['agent/turn-stopping']?.({ agent: rootAgent, turn: 1 });
    assert.equal(service.store.load(plan.planId).state, 'blocked', 'A corrupt file with no rework must never be cleared by present');

    // Case B: even if the disk file is healthy, as long as it was not written/edited again after the failure (only the pre-block file was presented) -> it must still refuse to clear it!
    const cleanHtml = '<!DOCTYPE html><html><body><h1>Complete report</h1><h2>Core conclusions</h2><p>Healthy body content over twenty bytes.</p></body></html>';
    writeFileSync(join(cwd, 'out/final.html'), cleanHtml, 'utf8');
    // Manually align mtimeMs to failTime (a file from before the failure moment) with no host write record
    const { utimesSync } = await import('node:fs');
    utimesSync(join(cwd, 'out/final.html'), new Date(failTime - 500), new Date(failTime - 500));
    handlers['agent/turn-stopping']?.({ agent: rootAgent, turn: 2 });
    assert.equal(service.store.load(plan.planId).state, 'blocked', 'A file not genuinely rewritten after the failure must not be cleared by present');

    // Case C: the main conversation genuinely calls write to overwrite the healthy file and then present -> strict verification passes, and M1.verify.passed and M1.report.status are recalibrated synchronously
    writeFileSync(join(cwd, 'out/final.html'), cleanHtml, 'utf8');
    handlers['tools/result']?.({ name: 'write', args: { file_path: 'out/final.html' }, agent: rootAgent }, { ok: true });
    handlers['agent/turn-stopping']?.({ agent: rootAgent, turn: 3 });

    const reconciled = service.store.load(plan.planId);
    const reconciledMerge = reconciled.nodes.find((n) => n.kind === 'merge');
    assert.equal(reconciled.state, 'done');
    assert.equal(reconciled.reconciledByHost, true);
    assert.equal(reconciledMerge.verify.passed, true, 'A split-brain state=done with verify.passed=false must never be allowed');
    assert.equal(reconciledMerge.report.status, 'done');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('I6 materializeLanes renaming/allocating lane paths synchronously updates acceptance[].check.path and seamlessly fits the freshStart sandbox', () => {
  const plan = createPlan10({
    planId: 'wp-i6-sync',
    task: 'Start completely from scratch; final output out/report.html',
    sessionId: 's-i6',
    cwd: '/tmp/wp-i6',
    freshStart: true,
    triage: { complex: true, reason: 'Multiple lanes' },
    requirements: [{ id: 'R1', text: 'Charts' }, { id: 'R2', text: 'Final check' }],
    packages: [
      pkgDraft({
        title: 'Web page deliverable',
        deliverable: 'out/report.html',
        covers: ['R1', 'R2'],
        acceptance: [{ id: '', text: 'Exists', check: { kind: 'file', path: 'out/report.html', minBytes: 100 } }],
        lanes: [
          laneDraft({ title: 'Charts', deliverable: 'out/chart.html', covers: ['R1'] }),
          laneDraft({
            title: 'Terminal layout',
            deliverable: 'out/report.html', // Intentionally collides with the parent package name, triggering dedupeLaneDeliverable to change it to out/report.L1.2.html
            covers: ['R2'],
            acceptance: [{ id: '', text: 'Terminal output exists', check: { kind: 'contains', path: 'out/report.html', text: 'viewport' } }],
          }),
        ],
      }),
    ],
  });

  const l2 = plan.nodes.find((n) => n.id === 'L1.2');
  assert.equal(l2.deliverable, '.workplan-runs/wp-i6-sync/out/report.L1.2.html');
  assert.equal(l2.acceptance[0].check.path, '.workplan-runs/wp-i6-sync/out/report.L1.2.html');
});

test('I7 detectDeliverableCorruption precisely catches double-stacked HTML and broken JSON, with zero false positives on normal multi-section web pages', () => {
  const healthyHtml = [
    '<!DOCTYPE html><html><head><title>Report</title></head><body>',
    '<h1>Overview heading</h1>',
    '<section><h2>1. Core data definitions and background</h2><p>Content one</p></section>',
    '<section><h2>2. Three-scenario probability range calculation details</h2><p>Content two</p></section>',
    '<section><h2>3. Risk signals and failure boundary table</h2><p>Content three</p></section>',
    '<section><h2>4. Fourteen-day daily trend tracking cards</h2><p>Content four</p></section>',
    '</body></html>',
  ].join('\n');
  assert.equal(detectDeliverableCorruption('out/clean.html', healthyHtml), null);

  // 1) Multiple <!DOCTYPE>/<html> shells
  assert.match(String(detectDeliverableCorruption('out/dup-shell.html', `${healthyHtml}\n${healthyHtml}`)), /concatenated repeatedly/);

  // 2) Single <html> shell but the whole internal body of h2s is concatenated twice (exact reproduction of the 60KB wp-lqhj32-ca5b corruption)
  const doubleBodyHtml = [
    '<!DOCTYPE html><html><body>',
    '<h1>Overview heading</h1>',
    '<section><h2>1. First explain in plain language what is going on</h2><p>Paragraph</p></section>',
    '<section><h2>2. Daily price ranges and probability card table</h2><p>Card</p></section>',
    '<section><h2>1. First explain in plain language what is going on</h2><p>Paragraph 2</p></section>',
    '<section><h2>2. Daily price ranges and probability card table</h2><p>Card 2</p></section>',
    '</body></html>',
  ].join('\n');
  assert.match(String(detectDeliverableCorruption('out/dup-sections.html', doubleBodyHtml)), /appear repeatedly/);

  // 3) Invalid JSON
  assert.match(String(detectDeliverableCorruption('data/bad.json', '{"broken": ')), /JSON syntax is corrupted/);
  assert.equal(detectDeliverableCorruption('data/ok.json', '{"ok":true}'), null);
});

test('I8 continueChild reconstructs the 429/RATE_LIMIT diagnostic from the child session turn/end; back-to-back rate limiting is never misjudged as quality_gap', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp115-i8-'));
  try {
    const childId = 'child-hot-429';
    const endListeners = [];
    const events = [
      {
        type: 'turn/end',
        seq: 20,
        data: {
          turn: 2,
          reason: {
            kind: 'error',
            error: {
              code: 'RATE_LIMIT',
              status: 429,
              message: '429: meta/muse-ember-1.1:free rate-limited upstream',
            },
          },
        },
      },
    ];
    const subagents = {
      async startActivation() {
        throw new Error('Must not cold-start again');
      },
      async sendMessage(_parent, targetId) {
        assert.equal(targetId, childId);
        queueMicrotask(() => {
          for (const cb of [...endListeners]) {
            cb({
              runId: 'run-2',
              provider: 'spawn',
              parentSessionId: 'root',
              id: childId,
              local: true,
              stopReason: 'error',
              lastAssistantMessage: [],
            });
          }
        });
        return 'msg-2';
      },
      getProvider() {
        return { continuable: true, capabilities: { depthLimit: true, outputSchema: false, agentOptions: false } };
      },
    };
    const sessions = { get: (id) => (id === childId ? { id: childId, snapshotEvents: () => events } : undefined) };
    const ctx = {
      get: (key) => {
        if (key === 'subagents') return subagents;
        if (key === 'sessions') return sessions;
        return undefined;
      },
      on(event, cb) {
        if (event === 'subagent/end') endListeners.push(cb);
        return () => {};
      },
    };
    const executor = createSubagentExecutor10({
      ctx,
      parent: makeAgent('root'),
      capabilities: probeCapabilities(ctx),
      timeoutMs: 10_000,
    });
    const outcome = await executor.continueChild(
      childId,
      {
        id: 'L1.1',
        kind: 'lane',
        title: 'Hot continuation hits a second 429',
        goal: 'Write the report',
        deliverable: 'out/a.md',
        inputs: [],
        acceptance: [],
        quality: [],
        readOnly: false,
        workload: 'medium',
        difficulty: 3,
        effort: 'medium',
        effortWhy: 'Test',
        covers: ['R1'],
        dependsOn: [],
        state: 'running',
        attempts: 1,
        maxAttempts: 2,
        repairAttempts: 0,
        maxInlineRepairs: 2,
        nonce: 'ABCDEF12',
      },
      'Please continue and finish the task that was just interrupted',
    );
    assert.equal(outcome.failureKind, 'rate_limit');
    assert.equal(outcome.canContinue, true);
    assert.match(outcome.error ?? '', /RATE_LIMIT/);
    assert.match(outcome.error ?? '', /429/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

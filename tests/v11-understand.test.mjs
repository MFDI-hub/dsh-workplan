// 11.2.0 Phase 1: unit tests for two-stage EVI deep understanding, zero-token workspace recon, semantic dedupe, and the lazy blueprint.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  dedupeQuestions,
  detectTemporalFacts,
  reconWorkspace,
} from '../lib/engine/understand.js';
import { assembleHtmlChunks } from '../lib/engine/assemble.js';
import { createPlan10 } from '../lib/engine/plan.js';
import { Ledger10 } from '../lib/engine/ledger.js';
import { runPlan10 } from '../lib/engine/scheduler.js';
import { WorkplanService10 } from '../lib/engine/service.js';
import { fakeCtx, makeAgent, planPayload } from './v11-helpers.mjs';

test('EVI Innovation 1: reconWorkspace quickly scans directories, package.json, and existing artifacts with zero tokens while skipping sensitive hidden directories', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wp-recon-'));
  try {
    mkdirSync(join(dir, '.git'), { recursive: true });
    mkdirSync(join(dir, 'node_modules/lodash'), { recursive: true });
    mkdirSync(join(dir, 'src'), { recursive: true });
    mkdirSync(join(dir, 'out'), { recursive: true });
    writeFileSync(join(dir, '.secret'), 'hidden', 'utf8');
    writeFileSync(join(dir, 'notes.md'), 'existing background notes', 'utf8');
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'demo-app', type: 'module', scripts: { test: 'node --test' } }),
      'utf8',
    );
    writeFileSync(join(dir, 'out/old-report.html'), '<html></html>', 'utf8');

    const summary = reconWorkspace(dir, 'Analyze the data using notes.md');
    assert.ok(summary.includes('notes.md'));
    assert.ok(summary.includes('File preview (notes.md): existing background notes'));
    assert.ok(summary.includes('src/'));
    assert.ok(summary.includes('demo-app'));
    assert.ok(summary.includes('out/ already has: old-report.html'));
    assert.equal(summary.includes('.git'), false);
    assert.equal(summary.includes('node_modules'), false);
    assert.equal(summary.includes('.secret'), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('EVI Innovation 2: detectTemporalFacts only provides objective time clues + dedupeQuestions semantically deduplicates colliding questions', () => {
  const now = Date.UTC(2026, 11, 13);
  const clues = detectTemporalFacts('Analyze 002555 37 Interactive Entertainment daily trading trend from 2026-12-14 to 2026-12-31', now);
  assert.equal(clues.length, 1);
  assert.match(clues[0], /2026-12-14 to 2026-12-31/);
  assert.match(clues[0], /Objective time fact/);

  const deduped = dedupeQuestions([
    {
      id: 'q1',
      question: '12-14 through 12-31 are all future dates and actual prices are unavailable; which projection methodology and granularity should be used?',
      whyMatters: 'Determines whether the output is a three-scenario range + probabilities or a single-path projection',
      options: ['Three-scenario range + probabilities (Recommended)', 'Most likely scenario only'],
      default: 'Three-scenario range + probabilities (Recommended)',
    },
    {
      id: 'q2',
      question: '12-14 through 12-31 are all future dates and actual prices are unavailable; which methodology and granularity should the projection use?',
      options: ['Three-scenario range'],
      default: 'Three-scenario range',
    },
    {
      id: 'q3',
      question: 'Do you currently hold this stock, and do you lean toward short-term trading or medium-term defense?',
      whyMatters: 'Directly determines how position sizing and stop-loss wording are written in the buy/sell advice',
      options: ['No position yet (Recommended)', 'Already holding'],
      default: 'No position yet (Recommended)',
    },
  ]);

  assert.equal(deduped.length, 2, 'Two highly overlapping future-date questions must be merged semantically into one');
  assert.equal(deduped[0].id, 'q1');
  assert.equal(deduped[1].id, 'q3');
});

test('EVI Innovation 3: two-stage lazy blueprint — when phase 1 has questions, never waste draft tokens early; after the answers, draw the final blueprint once and pass detail', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-lazy-evi-'));
  try {
    writeFileSync(join(cwd, 'existing-data.csv'), 'date,close\n2026-12-11,15.2\n', 'utf8');
    let seenAskRequest = null;

    const ctx = fakeCtx(cwd, {
      understandJson: JSON.stringify({
        intent: 'Generate an iPhone-readable analysis report for 37 Interactive Entertainment future trading days in December 2026',
        understanding: 'The user wants to understand 37 Interactive Entertainment possible price movement and corresponding action ranges for each trading day through year-end, in language a complete beginner can understand.',
        assumptions: ['Start from the actual close on 2026-12-11'],
        questions: [
          {
            id: 'q1',
            question: 'Do you currently hold shares, and are you more conservative or balanced-growth oriented?',
            whyMatters: 'This directly changes the reference buy/sell prices and the tone and focus of risk warnings in the report.',
            options: ['No position yet; looking for a safe entry point (Recommended)', 'Already holding; focused on take-profit and stop-loss'],
            default: 'No position yet; looking for a safe entry point (Recommended)',
          },
          {
            id: 'q2',
            question: 'Future trading days have not happened yet; how would you like each day\'s movement and probability to be shown?',
            whyMatters: 'Determines whether each trading day gets a single speculative price or optimistic/neutral/pessimistic ranges with probabilities.',
            options: ['Three-scenario price ranges + probabilities + plain-language explanation (Recommended)', 'Show only the most likely path'],
            default: 'Three-scenario price ranges + probabilities + plain-language explanation (Recommended)',
          },
        ],
      }),
      planJson: planPayload({
        requirements: [
          { id: 'R1', text: 'Historical data collection' },
          { id: 'R2', text: 'Three-case projection HTML report' },
        ],
        packages: [
          {
            title: '37 Interactive Entertainment report',
            goal: 'Generate a complete HTML report',
            deliverable: 'out/report.html',
            readOnly: false,
            taskKind: 'doc',
            workload: 'medium',
            difficulty: 3,
            effort: 'medium',
            effortWhy: 'Aggregation and layout',
            covers: ['R1', 'R2'],
            inputs: [],
            acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/report.html', minBytes: 10 } }],
            quality: [],
            steps: ['Collect and project', 'Summarize the report'],
            dependsOn: [],
            lanes: [
              {
                title: 'Market data collection',
                goal: 'Collect historical closing data',
                deliverable: 'out/data.json',
                readOnly: true,
                taskKind: 'data',
                workload: 'small',
                difficulty: 1,
                effort: 'low',
                effortWhy: 'Simple lookup',
                covers: ['R1'],
                inputs: [],
                acceptance: [{ text: 'Data verification passed' }],
                quality: [],
                steps: ['Check closing prices'],
              },
              {
                title: 'HTML rendering',
                goal: 'Output a single-file report',
                deliverable: 'out/report.html',
                readOnly: false,
                taskKind: 'doc',
                workload: 'medium',
                difficulty: 3,
                effort: 'high',
                effortWhy: 'Interactive layout and plain-language explanation',
                covers: ['R2'],
                inputs: [],
                acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/report.html', minBytes: 10 } }],
                quality: [],
                steps: ['Render the page'],
              },
            ],
          },
        ],
      }),
      ask: async (request) => {
        seenAskRequest = request;
        return {
          answers: [
            { id: 'q1', selected: ['No position yet; looking for a safe entry point (Recommended)'] },
            { id: 'q2', selected: ['Three-scenario price ranges + probabilities + plain-language explanation (Recommended)'] },
          ],
        };
      },
    });

    const service = new WorkplanService10(ctx, { autoRun: false, planApproval: false }, join(cwd, '.store'));
    const agent = makeAgent(cwd);
    const decision = await service.planTask({
      sessionId: 's-lazy',
      agent,
      task: 'Analyze 37 Interactive Entertainment (002555) from 2026-12-14 to 12-31 and produce an iPhone report',
      mode: 'force',
    });

    assert.ok(decision.plan);
    assert.equal(decision.plan.state, 'awaiting-confirm');
    assert.equal(decision.plan.blueprintPending, true, 'The lazy blueprint flag must be enabled');
    assert.ok(decision.plan.deepUnderstanding?.includes('complete beginner'));
    assert.ok(decision.plan.workspaceRecon?.includes('existing-data.csv'));

    // Key verification: phase 1 questions must feed the current workspace state to the model, and the Task Planner must not be called early to draw a throwaway draft!
    const understandPrompts = ctx.prompts.filter((p) => p.includes('Task Understanding and Requirements Clarification Expert'));
    const plannerPromptsBeforeAnswer = ctx.prompts.filter((p) => p.includes('Task Planner'));
    assert.equal(understandPrompts.length, 1);
    assert.ok(understandPrompts[0].includes('existing-data.csv'));
    assert.ok(understandPrompts[0].includes('Objective time fact'));
    assert.equal(plannerPromptsBeforeAnswer.length, 0, 'Before the answers, never waste tokens drawing a first draft');

    // After the answers, enter phase 2 once to draw the final blueprint and inject whyMatters into the native question card detail
    const asked = await service.askClarifications({
      sessionId: 's-lazy',
      planId: decision.plan.planId,
      agent,
      autoRun: false,
    });
    assert.equal(asked.ok, true);
    assert.equal(seenAskRequest.questions[0].detail, 'This directly changes the reference buy/sell prices and the tone and focus of risk warnings in the report.');

    const plannerPromptsAfterAnswer = ctx.prompts.filter((p) => p.includes('Task Planner'));
    assert.equal(plannerPromptsAfterAnswer.length, 1, 'After the answers, the Task Planner must be called exactly once to produce the final blueprint');
    assert.ok(plannerPromptsAfterAnswer[0].includes('Stage 1 deep understanding'));
    assert.ok(plannerPromptsAfterAnswer[0].includes('existing-data.csv'));

    const saved = service.store.load(decision.plan.planId);
    assert.equal(saved.state, 'ready');
    assert.equal(saved.blueprintPending, false);
    assert.equal(saved.nodes.filter((n) => n.kind === 'lane').length, 2);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('EVI Innovation 4: clear tasks get a blueprint immediately with zero interruptions by default; when the user explicitly asks to "ask before starting," show the deep-understanding confirmation card', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-clear-evi-'));
  try {
    // A) Normal clear task → 0 questions, go straight to phase 2 and produce the blueprint
    const ctxClear = fakeCtx(cwd, {
      understandJson: JSON.stringify({
        intent: 'Write a Beijing-Shanghai comparison report',
        understanding: 'Need to collect data for Beijing and Shanghai and merge it into one comparison report.',
        assumptions: ['Output to out/final.md by default'],
        questions: [],
      }),
      planJson: planPayload({
        requirements: [
          { id: 'R1', text: 'Historical data collection' },
          { id: 'R2', text: 'Three-case projection HTML report' },
        ],
        packages: [
          {
            title: '37 Interactive Entertainment report',
            goal: 'Generate a complete HTML report',
            deliverable: 'out/report.html',
            readOnly: false,
            taskKind: 'doc',
            workload: 'medium',
            difficulty: 3,
            effort: 'medium',
            effortWhy: 'Aggregation and layout',
            covers: ['R1', 'R2'],
            inputs: [],
            acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/report.html', minBytes: 10 } }],
            quality: [],
            steps: ['Collect and project', 'Summarize the report'],
            dependsOn: [],
            lanes: [
              {
                title: 'Market data collection',
                goal: 'Collect historical closing data',
                deliverable: 'out/data.json',
                readOnly: true,
                taskKind: 'data',
                workload: 'small',
                difficulty: 1,
                effort: 'low',
                effortWhy: 'Simple lookup',
                covers: ['R1'],
                inputs: [],
                acceptance: [{ text: 'Data verification passed' }],
                quality: [],
                steps: ['Check closing prices'],
              },
              {
                title: 'HTML rendering',
                goal: 'Output a single-file report',
                deliverable: 'out/report.html',
                readOnly: false,
                taskKind: 'doc',
                workload: 'medium',
                difficulty: 3,
                effort: 'high',
                effortWhy: 'Interactive layout and plain-language explanation',
                covers: ['R2'],
                inputs: [],
                acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/report.html', minBytes: 10 } }],
                quality: [],
                steps: ['Render the page'],
              },
            ],
          },
        ],
      }),
    });
    const svcClear = new WorkplanService10(ctxClear, { autoRun: false, planApproval: false }, join(cwd, '.store1'));
    const d1 = await svcClear.planTask({
      sessionId: 's-clear',
      agent: makeAgent(cwd),
      task: 'Please write a Beijing-Shanghai comparison report',
      mode: 'force',
    });
    assert.equal(d1.plan.state, 'ready');
    assert.equal(d1.plan.pendingQuestions.length, 0);
    assert.equal(ctxClear.prompts.filter((p) => p.includes('Task Planner')).length, 1);

    // B) The user explicitly asks to "ask first if anything is unclear" and the model judges the task clear → show 1 confirmation card with the deep understanding
    const ctxConfirm = fakeCtx(cwd, {
      understandJson: JSON.stringify({
        intent: 'Write a Beijing-Shanghai comparison report',
        understanding: 'I will compare the core metrics of Beijing and Shanghai and write them up in plain language in a report for you.',
        assumptions: ['Use the latest publicly available definitions to compare the two cities\' metrics'],
        questions: [],
      }),
      planJson: planPayload({
        requirements: [
          { id: 'R1', text: 'Historical data collection' },
          { id: 'R2', text: 'Three-case projection HTML report' },
        ],
        packages: [
          {
            title: '37 Interactive Entertainment report',
            goal: 'Generate a complete HTML report',
            deliverable: 'out/report.html',
            readOnly: false,
            taskKind: 'doc',
            workload: 'medium',
            difficulty: 3,
            effort: 'medium',
            effortWhy: 'Aggregation and layout',
            covers: ['R1', 'R2'],
            inputs: [],
            acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/report.html', minBytes: 10 } }],
            quality: [],
            steps: ['Collect and project', 'Summarize the report'],
            dependsOn: [],
            lanes: [
              {
                title: 'Market data collection',
                goal: 'Collect historical closing data',
                deliverable: 'out/data.json',
                readOnly: true,
                taskKind: 'data',
                workload: 'small',
                difficulty: 1,
                effort: 'low',
                effortWhy: 'Simple lookup',
                covers: ['R1'],
                inputs: [],
                acceptance: [{ text: 'Data verification passed' }],
                quality: [],
                steps: ['Check closing prices'],
              },
              {
                title: 'HTML rendering',
                goal: 'Output a single-file report',
                deliverable: 'out/report.html',
                readOnly: false,
                taskKind: 'doc',
                workload: 'medium',
                difficulty: 3,
                effort: 'high',
                effortWhy: 'Interactive layout and plain-language explanation',
                covers: ['R2'],
                inputs: [],
                acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/report.html', minBytes: 10 } }],
                quality: [],
                steps: ['Render the page'],
              },
            ],
          },
        ],
      }),
    });
    const svcConfirm = new WorkplanService10(ctxConfirm, { autoRun: false, planApproval: false }, join(cwd, '.store2'));
    const d2 = await svcConfirm.planTask({
      sessionId: 's-confirm',
      agent: makeAgent(cwd),
      task: 'Please write a Beijing-Shanghai comparison report. If anything is unclear, you must first ask the user and get an explicit answer before starting!',
      mode: 'force',
    });
    assert.equal(d2.plan.state, 'awaiting-confirm');
    assert.equal(d2.plan.blueprintPending, true);
    assert.equal(d2.plan.clarification.length, 1);
    assert.equal(d2.plan.clarification[0].id, 'confirm_scope');
    assert.match(d2.plan.clarification[0].question, /plain language/);
    assert.ok(d2.plan.clarification[0].whyMatters);
    assert.equal(ctxConfirm.prompts.filter((p) => p.includes('Task Planner')).length, 0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('EVI Innovation 5: a custom pivot in the user\'s first-round answer triggers at most 1 round of minimal follow-up questions, then one blueprint and the two rounds of answers are merged', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'wp-followup-evi-'));
  try {
    let askCallCount = 0;
    const ctx = fakeCtx(cwd, {
      understandJson: JSON.stringify({
        intent: 'Create a plan',
        understanding: 'Need to clarify the desired output format.',
        assumptions: [],
        questions: [
          {
            id: 'q1',
            question: 'What format would you like for the output?',
            whyMatters: 'Determines the later layout and delivery method.',
            options: ['Single-file HTML (Recommended)', 'Markdown document'],
            default: 'Single-file HTML (Recommended)',
          },
        ],
      }),
      followupJson: JSON.stringify({
        questions: [
          {
            id: 'f1',
            question: 'You added that you want a WeChat long-image poster; should the focus be on charts or on written explanation?',
            whyMatters: 'Determines the long-image layout proportions and font sizes.',
            options: ['Charts primary, concise text (Recommended)', 'Detailed written explanation primary'],
            default: 'Charts primary, concise text (Recommended)',
          },
        ],
      }),
      planJson: planPayload({
        requirements: [
          { id: 'R1', text: 'Historical data collection' },
          { id: 'R2', text: 'Three-case projection HTML report' },
        ],
        packages: [
          {
            title: '37 Interactive Entertainment report',
            goal: 'Generate a complete HTML report',
            deliverable: 'out/report.html',
            readOnly: false,
            taskKind: 'doc',
            workload: 'medium',
            difficulty: 3,
            effort: 'medium',
            effortWhy: 'Aggregation and layout',
            covers: ['R1', 'R2'],
            inputs: [],
            acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/report.html', minBytes: 10 } }],
            quality: [],
            steps: ['Collect and project', 'Summarize the report'],
            dependsOn: [],
            lanes: [
              {
                title: 'Market data collection',
                goal: 'Collect historical closing data',
                deliverable: 'out/data.json',
                readOnly: true,
                taskKind: 'data',
                workload: 'small',
                difficulty: 1,
                effort: 'low',
                effortWhy: 'Simple lookup',
                covers: ['R1'],
                inputs: [],
                acceptance: [{ text: 'Data verification passed' }],
                quality: [],
                steps: ['Check closing prices'],
              },
              {
                title: 'HTML rendering',
                goal: 'Output a single-file report',
                deliverable: 'out/report.html',
                readOnly: false,
                taskKind: 'doc',
                workload: 'medium',
                difficulty: 3,
                effort: 'high',
                effortWhy: 'Interactive layout and plain-language explanation',
                covers: ['R2'],
                inputs: [],
                acceptance: [{ text: 'Report exists', check: { kind: 'file', path: 'out/report.html', minBytes: 10 } }],
                quality: [],
                steps: ['Render the page'],
              },
            ],
          },
        ],
      }),
      ask: async () => {
        askCallCount += 1;
        if (askCallCount === 1) {
          return { answers: [{ id: 'q1', selected: [], custom: 'I want to change it to a mobile WeChat long-image poster' }] };
        }
        return { answers: [{ id: 'f1', selected: ['Charts primary, concise text (Recommended)'] }] };
      },
    });

    const service = new WorkplanService10(ctx, { autoRun: false, planApproval: false }, join(cwd, '.store'));
    const agent = makeAgent(cwd);
    const decision = await service.planTask({
      sessionId: 's-followup',
      agent,
      task: 'Help me create a quarterly summary plan',
      mode: 'force',
    });

    const asked = await service.askClarifications({
      sessionId: 's-followup',
      planId: decision.plan.planId,
      agent,
      autoRun: false,
    });

    assert.equal(asked.ok, true);
    assert.equal(askCallCount, 2, 'After a custom new fork, at most 1 additional round of minimal follow-up questions is allowed');
    assert.equal(ctx.prompts.filter((p) => p.includes('brand-new major fork')).length, 1);
    assert.equal(ctx.prompts.filter((p) => p.includes('Task Planner')).length, 1);

    const saved = service.store.load(decision.plan.planId);
    assert.equal(saved.state, 'ready');
    assert.equal(saved.clarificationRound, 1);
    assert.equal(saved.answers.length, 2);
    assert.equal(saved.answers[0].answer, 'I want to change it to a mobile WeChat long-image poster');
    assert.equal(saved.answers[1].answer, 'Charts primary, concise text (Recommended)');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('EVI Innovation 6: assembleHtmlChunks detects a complete HTML shell and safely injects fragment style/div/script blocks into the matching slots', () => {
  const merged = assembleHtmlChunks([
    {
      lane: 'L2.1',
      path: 'out/fragments/report_scenarios.html',
      bytes: 120,
      parsed: false,
      text: '<style>.sc-card{color:#111}</style>\n<div class="sc-card">Baseline scenario content</div>',
    },
    {
      lane: 'L2.2',
      path: 'out/fragments/report_risks.html',
      bytes: 120,
      parsed: false,
      text: '<style>.rk-item{color:#b91c1c}</style>\n<section class="rk-list">Risk list body</section>\n<script>console.log("ok")</script>',
    },
    {
      lane: 'L2.4',
      path: 'out/fragments/report_shell.html',
      bytes: 300,
      parsed: false,
      text: [
        '<!DOCTYPE html>',
        '<html lang="zh-CN">',
        '<head><title>Report</title></head>',
        '<body>',
        '<main>',
        '<div id="slot-scenarios"><!-- placeholder --></div>',
        '<div id="slot-risks"><!-- placeholder --></div>',
        '</main>',
        '</body>',
        '</html>',
      ].join('\n'),
    },
  ]);

  assert.match(merged, /^<!DOCTYPE html>/i, 'The merged result must start with <!DOCTYPE html>; style must never be concatenated bare at the very front');
  const headClose = merged.indexOf('</head>');
  assert.ok(merged.indexOf('.sc-card{color:#111}') < headClose, 'Fragment styles must be injected before </head>');
  assert.ok(merged.indexOf('.rk-item{color:#b91c1c}') < headClose);
  assert.ok(merged.includes('<div id="slot-scenarios">\n<div class="sc-card">Baseline scenario content</div>\n</div>'));
  assert.ok(merged.includes('<div id="slot-risks">\n<section class="rk-list">Risk list body</section>\n</div>'));
  const bodyClose = merged.indexOf('</body>');
  assert.ok(merged.indexOf('<script>console.log("ok")</script>') < bodyClose);
});

test('EVI Innovation 7: when a merge node fails its first independent review, automatically trigger 1 repair and pass re-review instead of immediately condemning it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wp-merge-judge-repair-'));
  try {
    const plan = createPlan10({
      sessionId: 's-judge-repair',
      cwd: dir,
      task: 'Merge the two-lane HTML report and pass independent review',
      intent: 'Test merge review repair',
      requirements: [
        { id: 'R1', text: 'Chapter 1', source: 'user' },
        { id: 'R2', text: 'Chapter 2', source: 'user' },
      ],
      packages: [
        {
          title: 'Merged report',
          goal: 'Produce out/final.html',
          inputs: [],
          deliverable: 'out/final.html',
          acceptance: [{ id: 'A1', text: 'out/final.html exists' }],
          quality: [],
          readOnly: false,
          workload: 'small',
          taskKind: 'doc',
          difficulty: 2,
          effort: 'medium',
          effortReason: 'doc',
          covers: ['R1', 'R2'],
          mergeCovers: [],
          steps: [],
          dependsOn: [],
          dependsOnLanes: [],
          lanes: [
            {
              title: 'Chapter 1',
              goal: 'Write Chapter 1',
              inputs: [],
              deliverable: 'out/p1.html',
              acceptance: [{ id: 'A1', text: 'Complete 1' }],
              quality: [],
              readOnly: false,
              workload: 'small',
              taskKind: 'doc',
              difficulty: 1,
              effort: 'low',
              effortReason: 'low',
              covers: ['R1'],
              steps: [],
              dependsOnLanes: [],
            },
            {
              title: 'Chapter 2',
              goal: 'Write Chapter 2',
              inputs: [],
              deliverable: 'out/p2.html',
              acceptance: [{ id: 'A1', text: 'Complete 2' }],
              quality: [],
              readOnly: false,
              workload: 'small',
              taskKind: 'doc',
              difficulty: 1,
              effort: 'low',
              effortReason: 'low',
              covers: ['R2'],
              steps: [],
              dependsOnLanes: [],
            },
          ],
        },
      ],
      triage: { kind: 'complex', confidence: 0.9, reason: 'test', source: 'rule' },
    });
    plan.state = 'ready';
    plan.qualityMode = 'quality';

    let repairedMergedFile = false;
    let mergeJudgeCalls = 0;

    const summary = await runPlan10(plan, {
      executor: {
        async run(node) {
          if (node.kind === 'lane') {
            return {
              report: {
                status: 'done',
                summary: `${node.id} ok`,
                checks: [{ id: 'A1', criterion: 'ok', result: 'pass', evidence: 'ok' }],
                artifacts: [{ path: node.deliverable, bytes: 20, sha256: null }],
                commands: [],
                openQuestions: [],
                question: null,
                options: [],
              },
              usage: { requests: 1, inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0, estimatedTokens: 0 },
            };
          }
          // Lightweight merge repair call: fix gaps in the final deliverable
          repairedMergedFile = true;
          writeFileSync(join(dir, 'out/final.html'), '<!DOCTYPE html><html><body>repaired</body></html>', 'utf8');
          return {
            report: {
              status: 'done',
              summary: 'Merge gaps repaired',
              checks: [{ id: 'M8', criterion: 'ok', result: 'pass', evidence: 'fixed' }],
              artifacts: [{ path: 'out/final.html', bytes: 48, sha256: null }],
              commands: [],
              openQuestions: [],
              question: null,
              options: [],
            },
            usage: { requests: 1, inputTokens: 15, outputTokens: 12, cacheReadTokens: 0, cacheWriteTokens: 0, estimatedTokens: 0 },
          };
        },
      },
      verify: {
        verify: () => ({ passed: true, checks: [{ id: 'A1', criterion: 'ok', result: 'pass', evidence: 'ok' }], gaps: [], evidenceOk: true }),
      },
      judge: {
        async judge(node) {
          if (node.kind !== 'merge') {
            return { passed: true, gaps: [], reason: 'lane ok' };
          }
          mergeJudgeCalls += 1;
          if (mergeJudgeCalls === 1) {
            return { passed: false, gaps: ['Need to add a semantic consistency explanation'], reason: 'First review found merge gaps' };
          }
          return { passed: true, gaps: [], reason: 'Passed re-review' };
        },
      },
      merge: (mergeNode) => {
        mkdirSync(join(dir, 'out'), { recursive: true });
        writeFileSync(join(dir, mergeNode.deliverable), '<!DOCTYPE html><html><body>initial</body></html>', 'utf8');
        return {
          ok: true,
          report: {
            status: 'done',
            summary: 'Initial merge complete',
            checks: [],
            artifacts: [{ path: mergeNode.deliverable, bytes: 46, sha256: null }],
            commands: [],
            openQuestions: [],
            question: null,
            options: [],
          },
          coverage: [
            { acceptanceId: 'R1', text: 'Chapter 1', coveredBy: ['L1.1'], ok: true },
            { acceptanceId: 'R2', text: 'Chapter 2', coveredBy: ['L1.2'], ok: true },
          ],
          conflicts: [],
          gaps: [],
        };
      },
      ledger: new Ledger10(plan),
      capacity: 2,
    });

    assert.equal(repairedMergedFile, true, 'After the first independent review fails, a merge repair must be started automatically');
    assert.equal(mergeJudgeCalls, 2, 'After the merge node is repaired, it must be re-reviewed 1 more time');
    assert.equal(summary.state, 'done', 'After passing re-review, the merge package and the whole plan must both reach done');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

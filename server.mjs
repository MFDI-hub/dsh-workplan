import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 3000
const HOST = '0.0.0.0'

const now = Date.now()

const DEMO_SESSIONS = [
  {
    sessionId: 'demo-active-1',
    planId: 'wp-demo-329-active',
    title: 'dsh-workplan v3.2.9 Multi-department Coordinated Release and Regression Acceptance',
    phase: 'executing',
    running: true,
    createdAt: now - 42 * 60 * 1000,
    updatedAt: now,
    createdTurn: 1,
    resumeAvailable: true,
    resumeCount: 0,
    resumeLimit: 3,
    stats: { total: 6, done: 3, blocked: 1, inProgress: 1, pending: 1, progress: 60 },
    departments: ['research', 'engineering', 'qa', 'writing'],
    taskUnderstanding: {
      deliverable: 'Complete the v3.2.9 architecture review, core patch verification, regression test report, and release notes',
      successCriteria: [
        'All key subtasks have structured acceptance evidence',
        'The full regression test suite passes with no new warnings',
      ],
      constraints: ['Do not break replay compatibility for historical sessions', 'Keep zero external runtime dependencies'],
      knownFacts: ['The current version is 3.2.9, with context optimization and cache accounting already completed'],
      unknowns: ['Edge-case replay behavior of old logs after multiple replans'],
      assumptions: ['Local build artifacts lib/ and client.js are in sync with the latest source'],
    },
    contradictions: {
      primary: {
        statement: 'Tension between high-strictness evidence gates and a low-latency execution experience',
        evidence: ['Both start registration and settlement replay require strict records', 'Stages run in series, which tends to increase wait time'],
        whyPrimary: 'Directly determines delivery credibility and overall throughput',
      },
      secondary: ['Trade-off between compatibility with legacy fields and growing code complexity'],
      transformationConditions: ['A single source of truth can reduce both complexity and the false-block rate'],
    },
    risks: [
      {
        risk: 'Multiple experts writing concurrently to a shared path overwrite evidence',
        likelihood: 'medium',
        impact: 'High',
        mitigation: 'Isolate artifact file names by plan and subtask member',
        trigger: '≥3 experts dispatched concurrently for the same subtask',
      },
    ],
    verification: [
      { item: 'Type-checking and build-artifact consistency', method: 'npm run check && npm run build', evidence: 'Zero TypeScript errors and lib/client in sync' },
    ],
    practiceLoop: {
      plan: 'Split into three phases: current-state triage, implementation verification, and documentation wrap-up',
      do: 'Dispatch department leads in dependency order and assign domain experts',
      check: 'Verify structured acceptance evidence and on-disk artifacts item by item',
      act: 'Turn blockers into lessons and update regression tests',
    },
    stages: [
      {
        id: 'S1',
        name: 'Current-State Triage and Issue Investigation',
        goal: 'Map existing module dependencies and key boundary conditions',
        checkpoint: 'Deliver a complete dependency list and issue localization report',
        subtasks: [
          {
            id: 'T1',
            title: 'Map the core state machine and replay pipeline',
            department: 'research',
            role: 'Architecture Researcher',
            reasoningEffort: 'high',
            estimateMinutes: 15,
            objective: 'Map state transitions and persistent replay logic in runtime and plan',
            method: ['Read through the state transitions and the applyStatus implementation', 'Verify the live and replay field whitelists'],
            acceptance: ['Deliver a complete state-transition matrix', 'List all potential branching points'],
            outputs: ['reports/state-matrix-audit.md'],
            inputs: ['src/plan.ts', 'src/runtime.ts'],
            risk: 'Long files make it easy to miss edge branches',
            dependsOn: [],
          },
          {
            id: 'T2',
            title: 'Verify dashboard metrics definitions and accessible interactions',
            department: 'design',
            role: 'Interaction Designer',
            reasoningEffort: 'medium',
            estimateMinutes: 10,
            objective: 'Check consistency of grouped statistics, progress rings, and collapsible panels',
            method: ['Compare server-derived statistics with client presentation functions'],
            acceptance: ['Completion rates and stage labels match across cards, group headers, and the overview'],
            outputs: ['reports/ui-consistency.md'],
            inputs: ['src/client.ts'],
            risk: 'Missing legacy payload fields cause display anomalies',
            dependsOn: [],
          },
        ],
      },
      {
        id: 'S2',
        name: 'Implementation Verification and Regression Testing',
        goal: 'Complete key fixes and pass the full test suite',
        checkpoint: 'Build artifacts validated and core cases passing',
        subtasks: [
          {
            id: 'T3',
            title: 'Verify the build pipeline and artifact integrity',
            department: 'engineering',
            role: 'Frontend/Node Engineer',
            reasoningEffort: 'high',
            estimateMinutes: 12,
            objective: 'Confirm TypeScript compilation, artifact copying, and the runtime entry work',
            method: ['Run npm run build', 'Verify consistency between lib/ and client.js'],
            acceptance: ['Zero compilation errors', 'Entry service responds normally'],
            outputs: ['client.js', 'lib/host.js'],
            inputs: ['package.json', 'tsconfig.json'],
            risk: 'Node version differences cause module resolution failures',
            dependsOn: ['T1'],
          },
          {
            id: 'T4',
            title: 'Verify multi-expert dispatch gates and atomic-task rules',
            department: 'qa',
            role: 'Quality Assurance Expert',
            reasoningEffort: 'xhigh',
            estimateMinutes: 20,
            objective: 'Verify boundary behavior for highly coupled serial chains and multi-person parallel dispatch',
            method: ['Construct single-channel and multi-expert boundary cases', 'Verify interception error codes and pass conditions'],
            acceptance: ['No deadlock conflicts among gate rules'],
            outputs: ['reports/delegate-gate-verify.md'],
            inputs: ['src/llm-rules.ts', 'src/v3-contract.ts'],
            risk: 'Coupling-score threshold inconsistent with prompt suggestions',
            dependsOn: ['T1'],
          },
          {
            id: 'T5',
            title: 'Run end-to-end replay and long-session stress tests',
            department: 'qa',
            role: 'Test Engineer',
            reasoningEffort: 'high',
            estimateMinutes: 18,
            objective: 'Verify rebuild and refresh recovery for long sessions with more than 2000 events',
            method: ['Replay historical session event streams', 'Verify revision monotonicity and artifact paths'],
            acceptance: ['Dashboard counts and status are identical before and after restart'],
            outputs: ['reports/replay-regression.md'],
            inputs: ['src/runtime.ts'],
            risk: 'Old-format snapshots miss fields',
            dependsOn: ['T3'],
          },
        ],
      },
      {
        id: 'S3',
        name: 'Documentation Wrap-Up and Release Delivery',
        goal: 'Summarize verification conclusions and complete release records',
        checkpoint: 'Release notes and acceptance checklist are ready',
        subtasks: [
          {
            id: 'T6',
            title: 'Prepare release notes and change list',
            department: 'writing',
            role: 'Technical Documentation Expert',
            reasoningEffort: 'low',
            estimateMinutes: 8,
            objective: 'Summarize each stage\'s artifacts and verification conclusions into an external-facing document',
            method: ['Consolidate prior reports and verify version information'],
            acceptance: ['Change log is clear and consistent with the source'],
            outputs: ['CHANGELOG.md'],
            inputs: ['reports/replay-regression.md'],
            risk: 'Breaking-change notes may be omitted',
            dependsOn: ['T4', 'T5'],
          },
        ],
      },
    ],
    statuses: [
      {
        subtaskId: 'T1',
        status: 'done',
        closure: 'reported',
        progress: 100,
        startedAt: now - 40 * 60 * 1000,
        finishedAt: now - 28 * 60 * 1000,
        summary: 'Finished mapping the core state machine and replay pipeline; artifacts are on disk.',
        timeNotice: { declaredMinutes: 15, reason: 'Covers the main plan.ts and runtime.ts paths' },
        noticeChannel: { state: 'observed' },
      },
      {
        subtaskId: 'T2',
        status: 'done',
        closure: 'reported',
        progress: 100,
        startedAt: now - 38 * 60 * 1000,
        finishedAt: now - 26 * 60 * 1000,
        summary: 'Completed the visual and statistics-definition consistency check for the dashboard.',
        noticeChannel: { state: 'observed' },
      },
      {
        subtaskId: 'T3',
        status: 'done',
        closure: 'reported',
        progress: 100,
        startedAt: now - 25 * 60 * 1000,
        finishedAt: now - 14 * 60 * 1000,
        summary: 'All build artifacts are synced and the entry service responds normally.',
        noticeChannel: { state: 'observed' },
      },
      {
        subtaskId: 'T4',
        status: 'blocked',
        closure: 'escalated',
        progress: 65,
        startedAt: now - 22 * 60 * 1000,
        error: 'A discrepancy was found between the single-channel recommendation and the minimum-3-person gate; awaiting the lead agent\'s decision on policy priority.',
        handoffs: [
          {
            id: 'H1',
            request: 'Confirm whether the high-coupling single-expert exemption threshold should be unified in the policy module',
            department: 'engineering',
            status: 'routed',
          },
        ],
        delegates: [
          { member: 'Gate Rule Expert', role: 'expert', effort: 'high', selfEffort: 'high', status: 'done', summary: 'Located the coupling-score decision boundary' },
          { member: 'Atomic Contract Expert', role: 'expert', effort: 'high', selfEffort: 'high', status: 'done', summary: 'Reproduced the 300-character and conjunction interception conditions' },
          { member: 'Policy Routing Expert', role: 'expert', effort: 'medium', selfEffort: 'high', status: 'blocked', escalation: { question: 'Should we unify the exemption at couplingScore >= 1?' } },
        ],
        delegateCompletion: { done: 2, total: 3, awaitingLeaderSummary: false },
        leaderEstimate: { expected: 3, reported: 3, totalMinutes: 22, missing: [], failed: [] },
        noticeChannel: { state: 'observed' },
      },
      {
        subtaskId: 'T5',
        status: 'in_progress',
        closure: 'acknowledged',
        progress: 55,
        startedAt: now - 12 * 60 * 1000,
        summary: 'Replaying the long-session event stream and comparing revision monotonicity.',
        delegates: [
          { member: 'Replay Verification Expert', role: 'expert', effort: 'high', selfEffort: 'high', status: 'running' },
          { member: 'Persistence Audit Expert', role: 'expert', effort: 'high', selfEffort: 'high', status: 'done', summary: 'WAL and main-log consistency check passed' },
          { member: 'Edge Case Expert', role: 'expert', effort: 'medium', selfEffort: 'medium', status: 'done', summary: 'Replan replacement line-count check completed' },
        ],
        delegateCompletion: { done: 2, total: 3, awaitingLeaderSummary: false },
        leaderEstimate: { expected: 3, reported: 3, totalMinutes: 18, missing: [], failed: [] },
        noticeChannel: { state: 'observed' },
      },
      {
        subtaskId: 'T6',
        status: 'pending',
        closure: 'pending',
        progress: 0,
      },
    ],
    errors: [],
  },
  {
    sessionId: 'demo-done-1',
    planId: 'wp-demo-329-done',
    title: 'Vendor KV Cache Hit-Rate Accounting Integration (v3.2.9)',
    phase: 'done',
    running: false,
    createdAt: now - 180 * 60 * 1000,
    updatedAt: now - 95 * 60 * 1000,
    createdTurn: 1,
    stats: { total: 3, done: 3, blocked: 0, inProgress: 0, pending: 0, progress: 100 },
    departments: ['engineering', 'qa'],
    taskUnderstanding: { deliverable: 'Complete the read-only cache accounting module and unit tests' },
    contradictions: { primary: null, secondary: [], transformationConditions: [] },
    risks: [],
    verification: [],
    practiceLoop: null,
    stages: [
      {
        id: 'S1',
        name: 'Implementation and Acceptance',
        goal: 'Integrate read-only usage observation and status aggregation',
        checkpoint: 'Tests pass without affecting the main path',
        subtasks: [
          {
            id: 'T1',
            title: 'Implement the cache-meter',
            department: 'engineering',
            role: 'Backend Engineer',
            reasoningEffort: 'medium',
            objective: 'Aggregate cacheRead and cacheWrite metrics per session',
            method: ['Write a sliding-capacity Map counter'],
            acceptance: ['Missing fields are faithfully recorded as 0'],
            outputs: ['src/cache-meter.ts'],
            inputs: [],
            risk: 'Unbounded memory growth',
            dependsOn: [],
          },
          {
            id: 'T2',
            title: 'Wire into the status tool output',
            department: 'engineering',
            role: 'Backend Engineer',
            reasoningEffort: 'low',
            objective: 'Expose a cache accounting summary in the status query API',
            method: ['Inject the summary into the runtime status snapshot'],
            acceptance: ['status returns complete fields'],
            outputs: ['src/runtime.ts'],
            inputs: ['src/cache-meter.ts'],
            risk: 'None',
            dependsOn: ['T1'],
          },
          {
            id: 'T3',
            title: 'Add unit tests and run the full regression suite',
            department: 'qa',
            role: 'Test Engineer',
            reasoningEffort: 'low',
            objective: 'Cover zero values, capacity eviction, and exceptional event scenarios',
            method: ['Add cache-meter.test.ts'],
            acceptance: ['All tests pass'],
            outputs: ['tests/cache-meter.test.ts'],
            inputs: ['src/cache-meter.ts'],
            risk: 'None',
            dependsOn: ['T2'],
          },
        ],
      },
    ],
    statuses: [
      { subtaskId: 'T1', status: 'done', closure: 'reported', progress: 100, finishedAt: now - 130 * 60 * 1000, summary: 'Implemented the bounded cache meter.' },
      { subtaskId: 'T2', status: 'done', closure: 'reported', progress: 100, finishedAt: now - 110 * 60 * 1000, summary: 'Wired cache hit statistics into the status summary.' },
      { subtaskId: 'T3', status: 'done', closure: 'reported', progress: 100, finishedAt: now - 95 * 60 * 1000, summary: 'All newly added unit tests pass.' },
    ],
    errors: [],
  },
]

const HOST_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>dsh-workplan — Workplan Dashboard</title>
  <meta name="description" content="Automatic task decomposition, real department subagents, and a responsive workplan dashboard for DeepSeek Harness." />
  <meta property="og:title" content="dsh-workplan — Workplan Dashboard" />
  <meta property="og:description" content="Automatic task decomposition, real department subagents, and a responsive workplan dashboard for DeepSeek Harness." />
  <style>
    :root {
      --dsw-alias-bg-base: #ffffff;
      --dsw-alias-bg-elevated: #ffffff;
      --dsw-alias-bg-layer-1: #f7f8fa;
      --dsw-alias-bg-layer-2: #eff2f6;
      --dsw-alias-border-l1: #e2e6ec;
      --dsw-alias-border-l2: #d3d9e2;
      --dsw-alias-brand-primary: #3b6cf6;
      --dsw-alias-label-primary: #16191d;
      --dsw-alias-label-secondary: #55606e;
      --dsw-alias-label-tertiary: #8a94a3;
      --dsw-alias-line-1: #e2e6ec;
      --dsw-alias-state-error-primary: #e5484d;
      --dsw-alias-state-idle-primary: #9aa3b2;
      --dsw-alias-state-warn-primary: #d97706;
      color-scheme: light;
    }
    html, body, #root {
      margin: 0;
      padding: 0;
      height: 100%;
      background: var(--dsw-alias-bg-base);
      color: var(--dsw-alias-label-primary);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", system-ui, sans-serif;
    }
    .dsh-host-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 16px;
      border-bottom: 1px solid var(--dsw-alias-border-l1);
      background: var(--dsw-alias-bg-layer-1);
      font-size: 13px;
    }
    .dsh-host-brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
    }
    .dsh-host-controls {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .dsh-host-btn {
      border: 1px solid var(--dsw-alias-border-l2);
      background: var(--dsw-alias-bg-elevated);
      color: var(--dsw-alias-label-primary);
      border-radius: 6px;
      padding: 4px 10px;
      font-size: 12px;
      cursor: pointer;
    }
    .dsh-host-btn:hover {
      background: var(--dsw-alias-bg-layer-2);
    }
    .dsh-host-shell {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .dsh-host-main {
      flex: 1;
      min-height: 0;
      overflow: auto;
    }
  </style>
</head>
<body>
  <div id="root"></div>
  <script src="/vendor/react.js"></script>
  <script src="/vendor/react-dom.js"></script>
  <script>
    (function () {
      var loadedSpec = null;
      window.__ModuleLoader__ = {
        load: function (spec) {
          loadedSpec = spec;
        },
      };
      window.__dshHostBoot = function () {
        if (!loadedSpec) {
          document.getElementById('root').textContent = 'Failed to load dsh-workplan client bundle.';
          return;
        }
        var React = window.React;
        var ReactDOM = window.ReactDOM;
        var mod = loadedSpec.factory(function (id) {
          if (id === 'react') return React;
          throw new Error('Unsupported module: ' + id);
        });

        var locales = {};
        var currentLang = 'zh';
        var mainSlot = null;
        var iconSlot = null;

        var ctx = {
          effect: function (fn) {
            return fn();
          },
          locale: {
            register: function (_ns, lang, table) {
              locales[lang] = table;
              return function () {};
            },
            bind: function () {
              return function (key) {
                var table = locales[currentLang] || locales.zh || {};
                return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : key;
              };
            },
          },
          slots: {
            inject: function (_name, fn) {
              fn();
            },
            register: function (spec, component) {
              if (spec && spec.name === 'main') mainSlot = { spec: spec, component: component };
              if (spec && spec.name === 'sidebar.panellist') iconSlot = { spec: spec, component: component };
              return function () {};
            },
          },
        };

        mod.apply(ctx);

        function HostApp() {
          var langState = React.useState('zh');
          var lang = langState[0];
          var setLang = langState[1];
          currentLang = lang;

          var MainComponent = mainSlot ? mainSlot.component : null;
          var IconComponent = iconSlot ? iconSlot.component : null;
          var props = mainSlot && typeof mainSlot.spec.inject === 'function' ? mainSlot.spec.inject() : {};

          return React.createElement(
            'div',
            { className: 'dsh-host-shell' },
            React.createElement(
              'div',
              { className: 'dsh-host-bar' },
              React.createElement(
                'div',
                { className: 'dsh-host-brand' },
                IconComponent ? React.createElement('span', { style: { width: 18, height: 18, display: 'inline-flex' } }, React.createElement(IconComponent)) : null,
                React.createElement('span', null, 'dsh-workplan v3.2.9')
              ),
              React.createElement(
                'div',
                { className: 'dsh-host-controls' },
                React.createElement(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-host-btn',
                    onClick: function () { setLang(lang === 'zh' ? 'en' : 'zh'); },
                  },
                  lang === 'zh' ? 'English' : 'Chinese'
                )
              )
            ),
            React.createElement(
              'div',
              { className: 'dsh-host-main' },
              MainComponent ? React.createElement(MainComponent, props) : null
            )
          );
        }

        var container = document.getElementById('root');
        if (typeof ReactDOM.createRoot === 'function') {
          ReactDOM.createRoot(container).render(React.createElement(HostApp));
        } else {
          ReactDOM.render(React.createElement(HostApp), container);
        }
      };
    })();
  </script>
  <script src="/client.js" onload="window.__dshHostBoot()"></script>
</body>
</html>
`

async function serveFile(res, filePath, contentType) {
  try {
    const content = await readFile(filePath)
    res.writeHead(200, {
      'content-type': contentType,
      'cache-control': 'no-store',
    })
    res.end(content)
  } catch (error) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end(`Not found: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ ok: true }))
    return
  }

  if (url.pathname === '/dsh-workplan/plans') {
    const sessionId = url.searchParams.get('sessionId')
    const sessions = sessionId
      ? DEMO_SESSIONS.filter((item) => item.sessionId === sessionId)
      : DEMO_SESSIONS
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    })
    res.end(JSON.stringify({ ok: true, sessions }))
    return
  }

  if (url.pathname === '/client.js') {
    await serveFile(res, path.join(__dirname, 'client.js'), 'application/javascript; charset=utf-8')
    return
  }

  if (url.pathname === '/vendor/react.js') {
    await serveFile(
      res,
      path.join(__dirname, 'node_modules', 'react', 'umd', 'react.production.min.js'),
      'application/javascript; charset=utf-8',
    )
    return
  }

  if (url.pathname === '/vendor/react-dom.js') {
    await serveFile(
      res,
      path.join(__dirname, 'node_modules', 'react-dom', 'umd', 'react-dom.production.min.js'),
      'application/javascript; charset=utf-8',
    )
    return
  }

  if (url.pathname === '/icon.svg') {
    await serveFile(res, path.join(__dirname, 'icon.svg'), 'image/svg+xml')
    return
  }

  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
  res.end(HOST_HTML)
})

server.listen(PORT, HOST, () => {
  console.log(`dsh-workplan host preview listening on http://${HOST}:${PORT}`)
})

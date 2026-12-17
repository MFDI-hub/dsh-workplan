/**
 * Generate a "before / after" visual preview (T8 evidence material).
 *
 * Why it exists: automated tests can only prove DOM attributes and text are correct,
 * not that the result "looks prominent". This script uses the exact same React stub as
 * `tests/*.test.ts` to really render `client.js` into HTML, then extracts the real CSS
 * from `src/client.ts` and produces a self-contained HTML page (no external requests,
 * no CDN, no third-party dependencies) so anyone can double-click it and compare the
 * 1.4.3 and 1.5.0 card headers under the same styles.
 *
 * Constraints (must not violate):
 * 1. All data comes from real render output; the script hand-writes no progress numbers;
 * 2. CSS is extracted directly from `src/client.ts`; if extraction fails, throw immediately,
 *    never fall back to built-in styles;
 * 3. DSH design tokens (`--dsw-alias-*`) are injected by the host in the plugin; a set of
 *    light-theme values is supplied explicitly here only so the offline preview is legible;
 *    it does not change how the plugin picks colors in the real host.
 */
import path from 'node:path'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const ROOT = process.cwd()
const OUT_DIR = path.join(ROOT, 'docs', 'preview')
const OUT_FILE = path.join(OUT_DIR, 'progress-visual-1.5.0.html')

type Stage = {
  id: string
  name: string
  goal: string
  checkpoint: string
  subtasks: Array<{ id: string; title: string; department: string; role: string }>
}

function stage(id: string, name: string, tasks: Array<[string, string]>): Stage {
  return {
    id,
    name,
    goal: `${name} goal`,
    checkpoint: `${name} checkpoint`,
    subtasks: tasks.map(([tid, title]) => ({ id: tid, title, department: 'engineering', role: 'Engineer' })),
  }
}

function session(input: {
  sessionId: string
  title: string
  phase: string
  stats: Record<string, number>
  stages: Stage[]
  statuses: Array<{ subtaskId: string; status: string }>
}) {
  return {
    ...input,
    planId: `plan-${input.sessionId}`,
    createdAt: 1,
    updatedAt: Date.now(),
    departments: [],
    taskUnderstanding: { deliverable: 'A visualization overhaul result' },
    contradictions: { primary: null, secondary: [], transformationConditions: [] },
    risks: [],
    verification: [],
    practiceLoop: null,
    errors: [],
  }
}

const zeroStages = [
  stage('S1', 'Current-state assessment', [['T1', 'Locate plugin source'], ['T2', 'Compile clarifying questions']]),
  stage('S2', 'Design', [['T3', 'Design chart form'], ['T4', 'Define version strategy']]),
  stage('S3', 'Implementation and verification', [['T5', 'Implement chart rendering'], ['T6', 'Bump version in sync'], ['T7', 'Write unit tests'], ['T8', 'Capture comparison evidence']]),
]

const midStages = [
  stage('S1', 'Current-state assessment', [['T1', 'Locate plugin source'], ['T2', 'Compile clarifying questions']]),
  stage('S2', 'Design', [['T3', 'Design chart form'], ['T4', 'Define version strategy']]),
  stage('S3', 'Implementation and verification', [['T5', 'Implement chart rendering'], ['T6', 'Bump version in sync'], ['T7', 'Write unit tests'], ['T8', 'Capture comparison evidence']]),
]

const fixtures = [
  session({
    sessionId: 's-zero',
    title: 'Check whether 1.1.9 has entered the CDN plugin index',
    phase: 'executing',
    stats: { total: 8, done: 0, blocked: 0, inProgress: 1, pending: 7, progress: 0 },
    stages: zeroStages,
    statuses: [{ subtaskId: 'T1', status: 'in_progress' }],
  }),
  session({
    sessionId: 's-mid',
    title: 'dsh plugin multi-channel release consistency plan',
    phase: 'executing',
    stats: { total: 8, done: 3, blocked: 1, inProgress: 1, pending: 3, progress: 38 },
    stages: midStages,
    statuses: [
      { subtaskId: 'T1', status: 'done' },
      { subtaskId: 'T2', status: 'done' },
      { subtaskId: 'T3', status: 'done' },
      { subtaskId: 'T4', status: 'blocked' },
      { subtaskId: 'T5', status: 'in_progress' },
    ],
  }),
  session({
    sessionId: 's-empty',
    title: 'A wrapped-up plan with no work items',
    phase: 'done',
    stats: { total: 0, done: 0, blocked: 0, inProgress: 0, pending: 0, progress: 0 },
    stages: [],
    statuses: [],
  }),
]

let localeTable: any = null
let mainComponent: any = null

/** Same render semantics as tests/group-summary.test.ts: only primitive attributes are emitted. */
function makeRenderer() {
  const render = (node: any): string => {
    if (node === null || node === undefined || node === false || node === true) return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(render).join('')
    if (typeof node.type === 'function') {
      const isClass = node.type.prototype && node.type.prototype.render
      if (isClass) return render(new node.type(node.props).render())
      return render(node.type(node.props))
    }
    let attrs = ''
    for (const [key, value] of Object.entries(node.props || {})) {
      if (key === 'children' || value === undefined || value === null) continue
      if (key === 'style' && value && typeof value === 'object') {
        attrs += ` style="${styleToText(value).replace(/"/g, '&quot;')}"`
        continue
      }
      if (typeof value === 'function' || typeof value === 'object') continue
      attrs += ` ${key}="${String(value).replace(/"/g, '&quot;')}"`
    }
    return `<${node.type}${attrs}>${(node.children || []).map(render).join('')}</${node.type}>`
  }
  // In the real DOM React writes the style object as inline styles; the test stub
  // deliberately drops it. The preview must keep it, otherwise composition bars would
  // be equal-width and stage fills would disappear, looking worse than production.
  const styleToText = (style: Record<string, any>): string =>
    Object.entries(style)
      .map(([key, value]) => `${key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}:${String(value)}`)
      .join(';')

  // The test stub emits props verbatim as attributes; browsers do not understand
  // className / key / camelCase SVG attributes, so convert them to real DOM attribute
  // names here; no markup is changed other than attribute names.
  const toDom = (html: string): string =>
    html
      .replace(/\sclassName="/g, ' class="')
      .replace(/\skey="[^"]*"/g, '')
      .replace(/\sstrokeWidth="/g, ' stroke-width="')
      .replace(/\sstrokeDasharray="/g, ' stroke-dasharray="')
      .replace(/\sstrokeLinecap="/g, ' stroke-linecap="')
      .replace(/\sstrokeLinejoin="/g, ' stroke-linejoin="')
      .replace(/\sstrokeOpacity="/g, ' stroke-opacity="')
      .replace(/\sfillOpacity="/g, ' fill-opacity="')

  return (node: any) => toDom(render(node))
}

async function renderDashboard(sessions: any[]): Promise<string> {
  let loaded: any = null
  ;(globalThis as any).window = { __ModuleLoader__: { load: (spec: any) => { loaded = spec } } }
  ;(globalThis as any).document = {
    getElementById: () => null,
    createElement: () => ({ id: '', textContent: '', setAttribute: () => {} }),
    head: { appendChild: () => {} },
  }

  const stateFixture = { loading: false, sessions, error: null, updatedAt: Date.now() }
  let firstState = true
  class Component {
    props: any
    constructor(props: any) { this.props = props }
    render() { return this.props?.children ?? null }
  }
  const ReactStub: any = {
    Component,
    createElement: (type: any, props: any, ...children: any[]) => {
      const next = { ...(props || {}) }
      if (children.length === 1) next.children = children[0]
      else if (children.length > 1) next.children = children
      return { type, props: next, children }
    },
    useState: (init: any) => {
      if (firstState) { firstState = false; return [stateFixture, () => {}] }
      return [init, () => {}]
    },
    useEffect: () => {},
    useCallback: (fn: any) => fn,
    useMemo: (fn: any) => fn(),
  }

  const clientPath = path.resolve(ROOT, 'client.js')
  await import(`${pathToFileURL(clientPath).href}?preview=${Date.now()}${Math.random()}`)
  if (!loaded) throw new Error('client.js was not registered through window.__ModuleLoader__')
  const mod = loaded.factory(() => ReactStub)
  const locales: any = {}
  let main: any = null
  const t = (key: string) => (localeTable?.zh?.[key] ?? key)
  const ctx: any = {
    effect(fn: any) { return fn() },
    locale: {
      register(_ns: string, lang: string, obj: any) {
        locales[lang] = obj
        if (lang === 'zh') localeTable = { zh: obj }
        return () => {}
      },
      bind() { return t },
    },
    slots: {
      inject(_name: string, fn: any) { fn() },
      register(spec: any, component: any) { if (spec.name === 'main') main = component; return () => {} },
    },
  }
  mod.apply(ctx)
  if (!main) throw new Error('The main panel component was not registered')
  mainComponent = main
  return makeRenderer()(ReactStub.createElement(main, { t }))
}

/** Extract the real CSS from client.ts; fail if it cannot be extracted, never silently substitute. */
async function extractCss(): Promise<string> {
  const source = await readFile(path.join(ROOT, 'src', 'client.ts'), 'utf8')
  const openMarker = 'const CSS = `'
  const start = source.indexOf(openMarker)
  if (start === -1) throw new Error('Could not find the `const CSS = ` declaration')
  const bodyStart = start + openMarker.length
  const end = source.indexOf('\n`\n', bodyStart)
  if (end === -1) throw new Error('Could not find the closing backtick of the CSS template string')
  const css = source.slice(bodyStart, end)
  for (const selector of ['.dsh-wp-planviz', '.dsh-wp-stepper', '.dsh-wp-mini-fill--done', '.dsh-wp-group-ring-track']) {
    if (!css.includes(selector)) throw new Error(`Extracted CSS is missing selector ${selector}`)
  }
  return css
}

function sliceSession(html: string, sessionId: string): string {
  const start = html.indexOf(`data-session-id="${sessionId}"`)
  if (start === -1) throw new Error(`Could not find ${sessionId} in the rendered output`)
  const articleStart = html.lastIndexOf('<article', start)
  // Plan cards do not nest <article>, so pair directly with their own </article>.
  // Do not "slice to the next <article>": session order is data-driven, and slicing would
  // swallow the whole group's closing tags and produce invalid HTML.
  const articleEnd = html.indexOf('</article>', start)
  if (articleEnd === -1) throw new Error(`The </article> for ${sessionId} is not closed`)
  return html.slice(articleStart, articleEnd + '</article>'.length)
}

function sliceGroup(html: string, group: 'live' | 'done'): string {
  const start = html.indexOf(`data-group="${group}"`)
  if (start === -1) throw new Error(`Could not find the ${group} group in the rendered output`)
  const sectionStart = html.lastIndexOf('<section', start)
  // Pair by depth to find the group's own </section>: each plan card inside the group
  // is also a <section>, so taking the first </section> would truncate the group's closing
  // tags and produce invalid HTML.
  let depth = 0
  let cursor = sectionStart
  while (cursor < html.length) {
    const openAt = html.indexOf('<section', cursor)
    const closeAt = html.indexOf('</section>', cursor)
    if (closeAt === -1) throw new Error(`The ${group} group is not closed`)
    if (openAt !== -1 && openAt < closeAt) { depth += 1; cursor = openAt + '<section'.length; continue }
    depth -= 1
    cursor = closeAt + '</section>'.length
    if (depth === 0) return html.slice(sectionStart, cursor)
  }
  throw new Error(`The ${group} group has unmatched tags`)
}

const TOKENS: Array<[string, string]> = [
  ['--dsw-alias-bg-base', '#ffffff'],
  ['--dsw-alias-bg-elevated', '#ffffff'],
  ['--dsw-alias-bg-layer-1', '#f7f8fa'],
  ['--dsw-alias-bg-layer-2', '#eff2f6'],
  ['--dsw-alias-border-l1', '#e2e6ec'],
  ['--dsw-alias-border-l2', '#d3d9e2'],
  ['--dsw-alias-brand-primary', '#3b6cf6'],
  ['--dsw-alias-label-primary', '#16191d'],
  ['--dsw-alias-label-secondary', '#55606e'],
  ['--dsw-alias-label-tertiary', '#8a94a3'],
  ['--dsw-alias-line-1', '#e2e6ec'],
  ['--dsw-alias-state-error-primary', '#e5484d'],
  ['--dsw-alias-state-idle-primary', '#9aa3b2'],
  ['--dsw-alias-state-warn-primary', '#d97706'],
]

function page(css: string, oldBlock: string, newBlock: string, meta: { generatedAt: string }): string {
  const tokenBlock = TOKENS.map(([name, value]) => `  ${name}: ${value};`).join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>dsh-workplan 1.4.3 → 1.5.0 Progress Visualization Comparison</title>
<style>
:root {
${tokenBlock}
  color-scheme: light;
}
body {
  margin: 0;
  padding: 24px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: 14px/1.6 -apple-system, "PingFang SC", "Segoe UI", system-ui, sans-serif;
}
.wrap { max-width: 760px; margin: 0 auto; }
h1 { font-size: 20px; margin: 0 0 6px; }
.lead { color: var(--dsw-alias-label-secondary); margin: 0 0 18px; }
.compare { display: grid; gap: 14px; margin: 18px 0 22px; }
.pane { border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; padding: 12px; background: var(--dsw-alias-bg-layer-1); }
.pane h2 { font-size: 13px; margin: 0 0 10px; color: var(--dsw-alias-label-secondary); font-weight: 600; }
.badge { display: inline-block; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; margin-left: 6px; }
.badge-old { background: #fde8e8; color: #9b1c1c; }
.badge-new { background: #e3f5ec; color: #10643f; }
.note { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.note code { background: var(--dsw-alias-bg-layer-2); padding: 1px 5px; border-radius: 5px; }
</style>
<style>
/* ===== The CSS below is extracted verbatim from src/client.ts by scripts/render-preview.ts, with no rewriting ===== */
${css}
</style>
</head>
<body>
<div class="wrap">
  <h1>dsh-workplan progress visualization: 1.4.3 → 1.5.0</h1>
  <p class="lead">Same CSS, same data. At the top left is what the 1.4.3 collapsed card looks like (at 0% the bar width is 0 and only gray text remains); below is the actual rendered output of 1.5.0.</p>

  <div class="compare">
    <div class="pane">
      <h2>Before <span class="badge badge-old">v1.4.3</span></h2>
      <div class="dsh-wp">${oldBlock}</div>
      <p class="note">The collapsed card has only 12px gray text + a 54×5px mini bar; at 0% the mini-bar fill width is 0 and the track color is nearly the same as the card background, so there is effectively no chart; the percentage only appears in the <code>title</code> hover.</p>
    </div>
    <div class="pane">
      <h2>After <span class="badge badge-new">v1.5.0</span> (actual render output)</h2>
      <div class="dsh-wp">${newBlock}</div>
      <p class="note">44px ring chart + 24px percentage + four-segment composition bar + status legend + stage stepper, all visible while collapsed; at 0% the ring track is thicker, the composition bar is entirely gray ("not started"), and the current stage has a dashed slot outline.</p>
    </div>
  </div>

  <p class="note">Generated at ${meta.generatedAt}; the after block is produced by <code>node scripts/render-preview.ts</code> rendering <code>client.js</code>, and the before block is reconstructed from the 1.4.3 <code>meta</code> structure (same <code>Collapse</code> skeleton and old class names).</p>
</div>
</body>
</html>
`
}

async function main() {
  const emit = process.argv.includes('--emit')
  const html = await renderDashboard(fixtures)
  const zeroCard = sliceSession(html, 's-zero')
  const midCard = sliceSession(html, 's-mid')
  const doneGroup = sliceGroup(html, 'done')

  if (!emit) {
    console.log('=== zeroCard ===')
    console.log(zeroCard.slice(0, 2600))
    console.log('\n=== doneGroup ===')
    console.log(doneGroup.slice(0, 1200))
    return
  }

  const css = await extractCss()
  const oldBlock = await readFile(path.join(ROOT, 'scripts', 'fixtures', 'old-header-1.4.3.html'), 'utf8')
  const newBlock = `${zeroCard}\n${midCard}`
  const htmlPage = page(css, oldBlock.trim(), newBlock, { generatedAt: new Date().toISOString() })
  await mkdir(OUT_DIR, { recursive: true })
  await writeFile(OUT_FILE, htmlPage, 'utf8')
  const groupNote = doneGroup.includes('No completion rate data') ? 'BAD: still contains the old sentence' : 'OK: the 0/0 group no longer shows the old "no completion rate data" sentence'
  console.log(`wrote ${OUT_FILE} (${htmlPage.length} bytes) — ${groupNote}`)
  void mainComponent
}

await main()

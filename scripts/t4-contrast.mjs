#!/usr/bin/env node
/**
 * T4 contrast and font-size measurement — zero dependencies, read-only.
 *
 * How values are obtained (important, do not simplify):
 *  1) Theme token values: parsed from the design_platform.css literal in the host theme package @deepseek-ai/dsh-client-ui-theme
 *     (that package belongs to the same npx installation as the running server,
 *     and the `/assets/index-BXV-oxvX.js` served bytes match the local SHA-256 exactly).
 *     Measured selectors are `body{...}` and `body[data-ds-dark-theme]{...}`, **not** :root.
 *  2) Component declared values: extracted by selector from the CSS literal in plugins/dsh-workplan/client.js
 *     (bytes dispatched by the server, same hash locally); extraction failure throws rather than guessing.
 *  3) Translucent compositing: per CSS Compositing and Blending Level 1, source-over compositing in **sRGB non-linear channels**
 *     (smaller α is closer to the background, exactly as browsers actually do).
 *  4) Luminance/contrast: WCAG 2.x relative luminance formula (c/12.92 when c<=0.03928, else ((c+0.055)/1.055)^2.4).
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const NPX = '<npm-cache>/_npx/_npx/c8633a242642d858/node_modules/@deepseek-ai'
const THEME = path.join(NPX, 'dsh-client-ui-theme/lib/client.js')
const CLIENT = path.join(ROOT, 'client.js')

/* ---------- Colors ---------- */
const clamp = (v, a = 0, b = 255) => Math.min(b, Math.max(a, v))
const hex2rgb = (h) => {
  h = h.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a }
}
function parseColor(input, vars, depth = 0) {
  const s = String(input).trim()
  if (depth > 8) throw new Error('var() nested too deeply: ' + input)
  if (/^#([0-9a-f]{3,8})$/i.test(s)) return hex2rgb(s)
  if (/^rgba?\(/i.test(s)) {
    const nums = s.replace(/^rgba?\(|\)$/gi, '').split(/[,\s/]+/).filter(Boolean).map(Number)
    return { r: clamp(nums[0]), g: clamp(nums[1]), b: clamp(nums[2]), a: nums.length > 3 ? nums[3] : 1 }
  }
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  if (s === 'white') return { r: 255, g: 255, b: 255, a: 1 }
  if (s === 'black') return { r: 0, g: 0, b: 0, a: 1 }
  let m = s.match(/^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%\s*,\s*(.+?)\s+([\d.]+)%\s*\)$/i)
  if (m) {
    const A = parseColor(m[1], vars, depth + 1), B = parseColor(m[3], vars, depth + 1)
    const wa = Number(m[2]) / 100, wb = Number(m[4]) / 100, w = wa + wb
    // When both are opaque, interpolate by weight in sRGB space (premultiplied alpha reduces to plain weighting)
    return { r: (A.r * wa + B.r * wb) / w, g: (A.g * wa + B.g * wb) / w, b: (A.b * wa + B.b * wb) / w, a: (A.a * wa + B.a * wb) / w }
  }
  m = s.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/)
  if (m) {
    const name = m[1]
    if (vars[name] !== undefined && String(vars[name]).trim() !== '') return parseColor(vars[name], vars, depth + 1)
    if (m[2] !== undefined) return parseColor(m[2], vars, depth + 1)
    throw new Error('Undefined custom property with no fallback: ' + name)
  }
  throw new Error('Cannot parse color: ' + input)
}
/* source-over compositing (sRGB non-linear channels) */
const over = (fg, bg) => ({
  r: fg.r * fg.a + bg.r * (1 - fg.a),
  g: fg.g * fg.a + bg.g * (1 - fg.a),
  b: fg.b * fg.a + bg.b * (1 - fg.a),
  a: 1,
})
const lin = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }
const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const rgbStr = (c) => `rgb(${Math.round(c.r)} ${Math.round(c.g)} ${Math.round(c.b)})`
const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

/* ---------- Theme tokens ---------- */
const themeSrc = fs.readFileSync(THEME, 'utf8')
const lit = themeSrc.match(/var design_platform_css_default = "((?:[^"\\]|\\.)*)"/)
if (!lit) throw new Error('design_platform_css_default not found')
const themeCss = JSON.parse('"' + lit[1] + '"')
const blocks = [...themeCss.matchAll(/(body(?:\[data-ds-dark-theme\])?)\{([^}]*)\}/g)].map((m) => ({
  sel: m[1], decls: Object.fromEntries([...m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((d) => [d[1], d[2].trim()])),
}))
if (blocks.length < 4) throw new Error('Unexpected theme CSS block count: ' + blocks.length)
const merge = (...xs) => Object.assign({}, ...xs)
const LIGHT = merge(blocks[0].decls, blocks[2].decls)
const DARK = merge(blocks[1].decls, blocks[3].decls)

/* ---------- Component CSS declarations ---------- */
const clientSrc = fs.readFileSync(CLIENT, 'utf8')
function rule(sel) {
  // The full selector must start at the beginning of a line, otherwise `.dsh-wp-section-title` would falsely match
  // as a substring inside compound selectors like `.dsh-wp-chart-card .dsh-wp-section-title { ... }`
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp('(?:^|\\n)' + esc + ' \\{').exec(clientSrc)
  if (!m) throw new Error('Selector not found in the dispatched bundle: ' + sel)
  const start = m.index + m[0].length
  const j = clientSrc.indexOf('}', start)
  const body = clientSrc.slice(start, j)
  return Object.fromEntries([...body.matchAll(/([a-z-]+)\s*:\s*([^;]+)(?:;|$)/g)].map((d) => [d[1].trim(), d[2].trim()]))
}
const decl = (sel, prop) => { const r = rule(sel); if (r[prop] === undefined) throw new Error(`${sel} is missing ${prop}`); return r[prop] }

/* ---------- Scenarios ---------- */
function scene(theme, vars) {
  const pageBg = parseColor(decl('.dsh-wp', 'background'), vars)          // --dsw-alias-bg-base
  // --dsw-alias-bg-elevated does not exist in the host CSS → falls back to rgba(148,163,184,.05)
  const groupBgDecl = decl('.dsh-wp-group', 'background')
  const groupBg = over(parseColor(groupBgDecl, vars), pageBg)
  const chartDecl = decl('.dsh-wp-chart-card', 'background')
  // Gradient ends: 0% is rgba(148,163,184,.10) (most opaque, worst for the text on this card), 100% is .02
  const g0 = chartDecl.match(/linear-gradient\(\s*[^,]+,\s*((?:rgba?|hsla?)\([^)]*\)|#[0-9a-fA-F]{3,8})/)[1]
  const cardBg = over(parseColor(g0, vars), pageBg) // take the gradient's most opaque end (worst case)
  const badgeBg = over(parseColor(decl('.dsh-wp-group--live .dsh-wp-group-count', 'background'), vars), groupBg)
  const badgeBgDone = over(parseColor(decl('.dsh-wp-group--done .dsh-wp-group-count', 'background'), vars), groupBg)
  const alertBg = over(parseColor(decl('.dsh-wp-group-alert', 'background'), vars), groupBg)
  // Canvas ink: at runtime the plugin reads --dsw-alias-label-primary via getComputedStyle(document.documentElement);
  // the token is defined only on body and is not inherited by html → the value is '' and falls back to '#e2e8f0' (the literal fallback in client.js)
  const inkFallback = '#e2e8f0'
  const items = [
    ['Group title .dsh-wp-group-title', '.dsh-wp-group-title', 'color', groupBg],
    ['Count badge .dsh-wp-group-count (in progress)', '.dsh-wp-group-count', 'color', badgeBg],
    ['Count badge .dsh-wp-group-count (completed)', '.dsh-wp-group-count', 'color', badgeBgDone],
    ['Group header summary .dsh-wp-group-sub', '.dsh-wp-group-sub', 'color', groupBg],
    ['Completion ring label .dsh-wp-group-ring-label', '.dsh-wp-group-ring-label', 'color', groupBg],
    ['Needs-attention badge .dsh-wp-group-alert', '.dsh-wp-group-alert', 'color', alertBg],
    ['Empty group hint .dsh-wp-group-empty', '.dsh-wp-group-empty', 'color', groupBg],
    ['Chart card title .dsh-wp-chart-title', '.dsh-wp-chart-title', 'color', cardBg],
    ['Chart fallback legend .dsh-wp-fallback-legend', '.dsh-wp-fallback-legend', 'color', cardBg],
    ['Chart card section title .dsh-wp-section-title', '.dsh-wp-section-title', 'color', cardBg],
    ['Donut legend .dsh-wp-legend-item', '.dsh-wp-legend-item', 'color', cardBg],
    ['Donut center caption .dsh-wp-donut-center span', '.dsh-wp-donut-center span', 'color', cardBg],
  ]
  const rows = items.map(([label, sel, prop, bg]) => {
    // The same property may appear twice (fallback value + color-mix); rule() takes the latter, which is what the browser ultimately applies
    const fgDecl = decl(sel, prop)
    const fg = parseColor(fgDecl, vars)
    const fs = rule(sel)['font-size'] ?? rule(sel)['font'] ?? '14px'
    const fw = rule(sel)['font-weight'] ?? '400'
    const px = parseFloat(fs)
    const bold = Number(fw) >= 700
    const large = px >= 24 || (bold && px >= 18.66)
    const r = ratio(fg, bg)
    return { label, theme, fgDecl, fg: hex(fg), bg: hex(bg), fontSizePx: px, fontWeight: Number(fw), large, ratio: +r.toFixed(2), threshold: large ? 3 : 4.5, pass: r >= (large ? 3 : 4.5) }
  })
  // Canvas text (Chart.js legend / ticks): unrelated to computed style, must be listed separately
  for (const [what, bg] of [['Chart legend/ticks (Chart.js canvas text)', cardBg]]) {
    const fg = parseColor(inkFallback, vars)
    const r = ratio(fg, bg)
    rows.push({ label: what, theme, fgDecl: `'${inkFallback}' (fallback literal)`, fg: hex(fg), bg: hex(bg), fontSizePx: 12, fontWeight: 400, large: false, ratio: +r.toFixed(2), threshold: 4.5, pass: r >= 4.5 })
  }
  // Donut center percentage: 24px, WCAG "large text", threshold 3:1; no explicit color → inherits label-primary from .dsh-wp
  {
    const sel = '.dsh-wp-donut-center strong'
    const fg = parseColor(decl('.dsh-wp', 'color'), vars)
    const r = ratio(fg, cardBg)
    rows.push({ label: `Donut center percentage ${sel} (24px large text)`, theme, fgDecl: 'inherits var(--dsw-alias-label-primary) from .dsh-wp', fg: hex(fg), bg: hex(cardBg), fontSizePx: 24, fontWeight: 400, large: true, ratio: +r.toFixed(2), threshold: 3, pass: r >= 3 })
  }
  // Interactive state: group header button hover background rgba(148,163,184,.10) over the group card
  const hoverBg = over(parseColor('rgba(148,163,184,.10)', vars), groupBg)
  for (const sel of ['.dsh-wp-group-title', '.dsh-wp-group-sub']) {
    const fg = parseColor(decl(sel, 'color'), vars)
    const r = ratio(fg, hoverBg)
    rows.push({ label: `${sel} (group header hover state)`, theme, fgDecl: decl(sel, 'color'), fg: hex(fg), bg: hex(hoverBg), fontSizePx: parseFloat(rule(sel)['font-size'] ?? '12'), fontWeight: Number(rule(sel)['font-weight'] ?? '400'), large: false, ratio: +r.toFixed(2), threshold: 4.5, pass: r >= 4.5 })
  }
  // Non-text graphics: completion ring arc (WCAG 1.4.11, threshold 3:1)
  {
    const fg = parseColor('#0284c7', vars) // --dsh-wp-done-ink
    const r = ratio(fg, groupBg)
    rows.push({ label: 'Completion ring arc --dsh-wp-done-ink (non-text 3:1)', theme, fgDecl: 'var(--dsh-wp-done-ink) = #0284c7', fg: hex(fg), bg: hex(groupBg), fontSizePx: 0, fontWeight: 0, large: false, ratio: +r.toFixed(2), threshold: 3, pass: r >= 3 })
  }
  return { theme, pageBg: hex(pageBg), groupBg: hex(groupBg), cardBg: hex(cardBg), rows }
}

/* ---------- Method self-check (back-derived from the design doc §6.1 historical baselines) ---------- */
const v = LIGHT
const white = parseColor('#ffffff', v)
const selfTest = [
  ['black / white (theoretical 21.00)', ratio(parseColor('#000', v), white), 21.0],
  ['#767676 / white (WCAG AA boundary 4.54)', ratio(parseColor('#767676', v), white), 4.54],
  ['old: orange #f97316 / white (design doc records 2.80)', ratio(parseColor('#f97316', v), white), 2.8],
  ['old: blue #0ea5e9 / white (design doc records 2.77)', ratio(parseColor('#0ea5e9', v), white), 2.77],
]
for (const [name, got, want] of selfTest) {
  if (Math.abs(got - want) > 0.02) throw new Error(`Method self-check failed: ${name} got ${got.toFixed(2)}, expected ${want}`)
}
// Design doc §6.1 records "old: error color #ec1313 / 12% red background 3.70:1". That number implies an unstated background assumption:
// the same recipe on a pure white background yields 3.85:1, a gap of 0.15. The gap is too large to pass self-check, so it is only recorded and the criterion is left unchanged.
const docRedCase = ratio(parseColor('#ec1313', v), over(parseColor('rgba(239,68,68,.12)', v), white))
const selfTestNote = `Design doc 3.70:1 vs pure-white background with the same recipe here ${docRedCase.toFixed(2)}:1 (gap ${(docRedCase - 3.7).toFixed(2)}, the design doc's background assumption is not reproduced)`

const out = {
  generatedAt: new Date().toISOString(),
  targets: { themePackage: THEME, componentBundle: CLIENT },
  method: { compositing: 'CSS Compositing L1, source-over in sRGB gamma space', luminance: 'WCAG 2.x relative luminance', thresholds: '4.5:1 normal text / 3:1 large (>=24px, or >=18.66px bold)' },
  tokens: {
    light: { 'label-primary': LIGHT['--dsw-alias-label-primary'], 'label-secondary': LIGHT['--dsw-alias-label-secondary'], 'label-tertiary': LIGHT['--dsw-alias-label-tertiary'], 'bg-base': hex(parseColor(LIGHT['--dsw-alias-bg-base'], LIGHT)), 'bg-elevated': 'undefined → fallback rgba(148,163,184,.05)', 'line-1': 'undefined → fallback rgba(148,163,184,.22)' },
    dark: { 'label-primary': DARK['--dsw-alias-label-primary'], 'label-secondary': DARK['--dsw-alias-label-secondary'], 'label-tertiary': DARK['--dsw-alias-label-tertiary'], 'bg-base': hex(parseColor(DARK['--dsw-alias-bg-base'], DARK)), 'bg-elevated': 'undefined → fallback rgba(148,163,184,.05)', 'line-1': 'undefined → fallback rgba(148,163,184,.22)' },
  },
  selfTest: selfTest.map(([n, g]) => `${n} = ${g.toFixed(2)}:1`),
  scenes: [scene('light', LIGHT), scene('dark', DARK)],
}
fs.writeFileSync(path.join(ROOT, 'docs/t4-contrast-measurement.json'), JSON.stringify(out, null, 2))

const pad = (s, n) => String(s) + ' '.repeat(Math.max(0, n - String(s).length))
console.log('Self-check:', out.selfTest.join(' | '))
for (const s of out.scenes) {
  console.log(`\n=== ${s.theme} === page=${s.pageBg} group=${s.groupBg} card=${s.cardBg}`)
  console.log(pad('Element', 42) + pad('Foreground', 10) + pad('Background', 10) + pad('px/w', 8) + pad('Ratio', 8) + 'Verdict')
  for (const r of s.rows) console.log(pad(r.label, 42) + pad(r.fg, 10) + pad(r.bg, 10) + pad(`${r.fontSizePx}/${r.fontWeight}`, 8) + pad(r.ratio + ':1', 8) + (r.pass ? 'PASS' : 'FAIL (threshold ' + r.threshold + ')'))
}

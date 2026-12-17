// Layer guard: only "higher layers call lower layers" is allowed, and file-level circular dependencies are forbidden.
// Implemented with a static scan; no runtime dependency. Any violation fails the build (part of npm run check).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const srcRoot = join(root, 'src')

const LAYERS = [
  ['src/core/', 0],
  ['src/economy/', 1],
  ['src/adapt/', 2],
  ['src/triage/', 3],
  ['src/plan/', 3],
  ['src/persist/', 4],
  ['src/exec/', 5],
  ['src/service.ts', 6],
  ['src/tools/', 6],
  ['src/ui/', 6],
  ['src/host.ts', 7],
]

function layerOf(relPath) {
  for (const [prefix, layer] of LAYERS) {
    if (relPath.startsWith(prefix) || relPath === prefix) return layer
  }
  return null
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name)
    const stat = statSync(abs)
    if (stat.isDirectory()) walk(abs, out)
    else if (name.endsWith('.ts') && !name.endsWith('.d.ts') && name !== 'client.ts') out.push(abs)
  }
  return out
}

function importsOf(text) {
  const found = []
  const pattern = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g
  let match
  while ((match = pattern.exec(text)) !== null) {
    const spec = match[1]
    if (spec.startsWith('.')) found.push(spec)
  }
  return found
}

function resolveSpecifier(fromFile, spec) {
  const base = resolve(fromFile, '..', spec)
  const candidates = [base.replace(/\.js$/, '.ts'), base, `${base}.ts`, join(base, 'index.ts')]
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return candidate
    } catch {
      // Try the next candidate
    }
  }
  return null
}

const files = walk(srcRoot)
const graph = new Map()
const violations = []

for (const file of files) {
  const rel = relative(root, file).split('\\').join('/')
  const layer = layerOf(rel)
  const text = readFileSync(file, 'utf8')
  const targets = []
  for (const spec of importsOf(text)) {
    const target = resolveSpecifier(file, spec)
    if (!target) {
      violations.push(`${rel}: cannot resolve import "${spec}"`)
      continue
    }
    targets.push(target)
    const targetRel = relative(root, target).split('\\').join('/')
    const targetLayer = layerOf(targetRel)
    if (layer !== null && targetLayer !== null && targetLayer > layer) {
      violations.push(`${rel}(L${layer}) reverse-depends on ${targetRel}(L${targetLayer})`)
    }
  }
  graph.set(file, targets)
}

// Cycle detection (DFS three-color marking)
const color = new Map()
const stack = []
function visit(node) {
  const state = color.get(node)
  if (state === 1) {
    const cycle = [...stack.slice(stack.indexOf(node)), node].map((item) => relative(root, item))
    violations.push(`circular dependency: ${cycle.join(' → ')}`)
    return
  }
  if (state === 2) return
  color.set(node, 1)
  stack.push(node)
  for (const next of graph.get(node) ?? []) visit(next)
  stack.pop()
  color.set(node, 2)
}
for (const file of files) visit(file)

if (violations.length > 0) {
  console.error('[layers] Layer check failed:')
  for (const item of violations) console.error(`  - ${item}`)
  process.exit(1)
}
console.log(`[layers] Passed: ${files.length} files, no reverse dependencies, no circular dependencies`)

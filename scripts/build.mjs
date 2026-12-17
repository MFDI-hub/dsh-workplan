// Build: strict TypeScript compilation → lib/ (the host loads lib/host.js);
// The browser UI is compiled separately → client.js (classic script format required by the DSH module loader).
// Uses "compile to a temp directory first, then replace as a whole", so a failure at any step never breaks the live usable artifacts.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc')
const pid = process.pid
const libDir = join(root, 'lib')
const staging = join(root, `lib.staging-${pid}`)
const previous = join(root, `lib.prev-${pid}`)

function run(label, args) {
  const result = spawnSync(process.execPath, [tsc, ...args], { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) {
    console.error(`\n[build] ${label} failed (tsc exit code ${result.status})`)
    cleanup()
    process.exit(result.status ?? 1)
  }
  console.log(`[build] ${label} passed`)
}

function cleanup() {
  rmSync(staging, { recursive: true, force: true })
  rmSync(previous, { recursive: true, force: true })
}

if (!existsSync(tsc)) {
  console.error('[build] Local tsc not found; install dependencies first (npm install)')
  process.exit(1)
}

rmSync(staging, { recursive: true, force: true })
rmSync(previous, { recursive: true, force: true })

run('Host code (src → lib)', ['-p', 'tsconfig.json', '--outDir', staging])

if (!existsSync(join(staging, 'host.js'))) {
  console.error('[build] Compiled output is missing host.js')
  cleanup()
  process.exit(1)
}

// Replace as a whole: rename the old lib first, then put the new artifacts in place
if (existsSync(libDir)) renameSync(libDir, previous)
renameSync(staging, libDir)
rmSync(previous, { recursive: true, force: true })

if (existsSync(join(root, 'src', 'client.ts'))) {
  run('Browser UI (src/client.ts → client.js)', ['-p', 'tsconfig.client.json'])
  const client = join(root, 'client.js')
  if (!existsSync(client)) {
    console.error('[build] UI artifact client.js is missing')
    process.exit(1)
  }
  const clientBody = readFileSync(client, 'utf8')
  if (clientBody.length < 100) {
    console.error('[build] client bundle is too small, likely empty: ' + clientBody.length + ' bytes')
    process.exit(1)
  }
  if (!clientBody.startsWith('(function () {')) {
    const nl = String.fromCharCode(10)
    writeFileSync(client, '(function () {' + nl + clientBody + nl + '})();' + nl, 'utf8')
  }
  console.log('[build] client bundle: ' + statSync(client).size + ' bytes (wrapped for HMR safety)')
}

const hostSize = statSync(join(libDir, 'host.js')).size
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
console.log(`[build] artifact lib/host.js: ${hostSize} bytes`)
console.log(`[build] done, plugin version ${version}`)

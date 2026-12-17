// Regression tests for the DSH host crashes logged on 2026-12-16:
//  - window.prompt() is not supported in the Web GUI and our plugin called it
//  - hot-reloading client.js re-declared top-level lexicals (ReactImpl etc.)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const clientUrl = new URL('../client.js', import.meta.url)

test('client bundle is prompt-free and wrapped against HMR redeclaration', () => {
  const code = readFileSync(clientUrl, 'utf8')
  assert.equal(/window\.prompt\b/.test(code), false, 'window.prompt is unsupported by the DSH Web GUI')
  assert.equal(/\.prompt\s*\(/.test(code), false, 'client must use the in-app PromptDialog instead of prompt()')
  assert.ok(code.startsWith('(function () {'), 'client bundle must be wrapped in an IIFE for safe HMR re-evaluation')
})

test('client bundle can be evaluated twice in the same global context (HMR reload)', () => {
  const code = readFileSync(clientUrl, 'utf8')
  let loads = 0
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load: () => {
          loads += 1
        },
      },
    },
  }
  assert.doesNotThrow(() => vm.runInNewContext(code, sandbox))
  assert.doesNotThrow(() => vm.runInNewContext(code, sandbox))
  assert.equal(loads, 2)
})

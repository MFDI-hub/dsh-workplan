// 11.1 Structured verification: file/contains/chars/json_keys are run by the plugin itself, not taken on the subagent's word.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { runAcceptanceCheck, verifyNode } from '../lib/engine/verify.js'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'wp11-verify-'))
}

function node(overrides = {}) {
  return {
    id: 'P1',
    kind: 'package',
    parentId: null,
    title: 'Write report',
    goal: 'Write report',
    inputs: [],
    deliverable: 'out/report.md',
    acceptance: [],
    quality: [],
    dependsOn: [],
    readOnly: false,
    workload: 'medium',
    taskKind: 'doc',
    steps: [],
    effort: 'high',
    effortReason: '',
    effortSource: 'model',
    budget: { maxTokens: 1000, reserveTokens: 0, reserved: 0, used: 0, estimated: 0, requests: 0, cacheRead: 0, cacheWrite: 0 },
    state: 'judging',
    attempts: 1,
    repairs: 0,
    startedAt: null,
    finishedAt: null,
    report: null,
    verify: null,
    failure: null,
    nonce: 'N',
    ...overrides,
  }
}

function report(overrides = {}) {
  return {
    status: 'done',
    summary: 'Done',
    checks: [],
    artifacts: [],
    commands: [],
    openQuestions: [],
    question: null,
    options: [],
    ...overrides,
  }
}

test('file check: exists / non-empty / minimum bytes are judged from the real file', () => {
  const cwd = tempDir()
  mkdirSync(join(cwd, 'out'), { recursive: true })
  writeFileSync(join(cwd, 'out/report.md'), 'Hello world')
  assert.equal(runAcceptanceCheck({ kind: 'file', path: 'out/report.md', minBytes: 4 }, cwd).result, 'pass')
  assert.equal(runAcceptanceCheck({ kind: 'file', path: 'out/report.md', minBytes: 999 }, cwd).result, 'fail')
  assert.equal(runAcceptanceCheck({ kind: 'file', path: 'out/none.md' }, cwd).result, 'fail')
})

test('contains/absent: judged from the real text, not from what the subagent claims', () => {
  const cwd = tempDir()
  mkdirSync(join(cwd, 'out'), { recursive: true })
  writeFileSync(join(cwd, 'out/report.md'), 'Beijing and Shanghai are both congested')
  assert.equal(runAcceptanceCheck({ kind: 'contains', path: 'out/report.md', text: 'Beijing' }, cwd).result, 'pass')
  assert.equal(runAcceptanceCheck({ kind: 'contains', path: 'out/report.md', text: 'Guangzhou' }, cwd).result, 'fail')
  assert.equal(runAcceptanceCheck({ kind: 'absent', path: 'out/report.md', text: 'Guangzhou' }, cwd).result, 'pass')
})

test('chars/lines/json_keys: Han character count, non-empty lines, JSON top-level keys', () => {
  const cwd = tempDir()
  mkdirSync(join(cwd, 'out'), { recursive: true })
  writeFileSync(join(cwd, 'out/report.md'), '一二三四\n\n五六\n')
  assert.equal(runAcceptanceCheck({ kind: 'chars', path: 'out/report.md', min: 6, max: 6 }, cwd).result, 'pass')
  assert.equal(runAcceptanceCheck({ kind: 'lines', path: 'out/report.md', min: 2, max: 2 }, cwd).result, 'pass')
  writeFileSync(join(cwd, 'out/data.json'), '{"a":1,"b":2}')
  assert.equal(runAcceptanceCheck({ kind: 'json_keys', path: 'out/data.json', keys: ['a', 'b'] }, cwd).result, 'pass')
  assert.equal(runAcceptanceCheck({ kind: 'json_keys', path: 'out/data.json', keys: ['c'] }, cwd).result, 'fail')
})

test('words: English word count splits on whitespace', () => {
  const cwd = tempDir()
  mkdirSync(join(cwd, 'out'), { recursive: true })
  writeFileSync(join(cwd, 'out/en.md'), 'hello brave new world')
  assert.equal(runAcceptanceCheck({ kind: 'words', path: 'out/en.md', min: 4, max: 4 }, cwd).result, 'pass')
  assert.equal(runAcceptanceCheck({ kind: 'words', path: 'out/en.md', min: 5, max: 9 }, cwd).result, 'fail')
})

test('out-of-bounds paths always fail; files outside the plan directory are not read', () => {
  const cwd = tempDir()
  assert.equal(runAcceptanceCheck({ kind: 'file', path: '../secret.txt' }, cwd).result, 'fail')
  assert.equal(runAcceptanceCheck({ kind: 'file', path: '/etc/passwd' }, cwd).result, 'fail')
})

test('a symlink pointing outside the directory also fails; a link cannot bypass the path constraint', () => {
  const cwd = tempDir()
  mkdirSync(join(cwd, 'out'), { recursive: true })
  symlinkSync('/etc/passwd', join(cwd, 'out/link.txt'))
  assert.equal(runAcceptanceCheck({ kind: 'file', path: 'out/link.txt' }, cwd).result, 'fail')
})

test('verifyNode: when the structured checks pass, it passes even if the subagent wrote no checks', () => {
  const cwd = tempDir()
  mkdirSync(join(cwd, 'out'), { recursive: true })
  writeFileSync(join(cwd, 'out/report.md'), '一二三四')
  const target = node({
    acceptance: [
      { id: 'A1', text: 'Report exists', check: { kind: 'file', path: 'out/report.md', minBytes: 1 } },
      { id: 'A2', text: 'Four Han characters', check: { kind: 'chars', path: 'out/report.md', min: 4, max: 4 } },
    ],
  })
  const outcome = verifyNode(target, report(), { cwd })
  assert.equal(outcome.passed, true)
  assert.equal(outcome.checks.length, 2)
})

test('verifyNode: human acceptance with no checks response fails', () => {
  const cwd = tempDir()
  const target = node({ acceptance: [{ id: 'A1', text: 'Content is easy to understand' }] })
  const outcome = verifyNode(target, report(), { cwd })
  assert.equal(outcome.passed, false)
  assert.match(outcome.gaps.join('; '), /no response/i)
})

test('verifyNode: a report whose status is not done always fails', () => {
  const cwd = tempDir()
  const outcome = verifyNode(node(), report({ status: 'partial' }), { cwd })
  assert.equal(outcome.passed, false)
})

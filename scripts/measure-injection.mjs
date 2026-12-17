#!/usr/bin/env node
/**
 * [3.2.4][cost-saving R10] Reproducible "injection surface" measurement script (measured per real role set).
 *
 * Usage: npm run build && node scripts/measure-injection.mjs
 *
 * The old version hardcoded 11 tool factories, including delegate/verify/
 * escalate that the root session never sees, while omitting the actually injected
 * followup/hold/release — so the cross-version "how much was saved" baseline
 * was distorted (root overcounted by ~4,982 characters, and the two largest subagent
 * tools were never measured). It now measures all 14 tools and uses the same
 * production `workplanToolAdmitted()` to compute role visibility
 * (root 11 / leader 4 / expert 3), matching tests/fixtures/tool-surface.json
 * instead of hand-copied lists.
 *
 * Definitions (fixed for cross-version comparison; measures characters, not billed tokens):
 *  - promptSection: the system prompt section registered for the root session;
 *  - toolSchemas.*: serialized length of each tool's description + parameters;
 *  - toolSurface.roles.*: total character count of tools actually visible to each role (production definition);
 *  - plannerPrompt / leaderTaskBook / expertTaskBook: lengths produced by the real assembly functions;
 *  - weightedExample: weighted example sum of 1 system prompt + 1 root tool surface + 1 planner + 5 leader
 *    task books + 5 expert task books (weights scale with actual dispatch).
 * This script is read-only, writes no files, and needs no network. Historical versions can run the same script at the corresponding git tag.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  PROMPT_SECTION,
  createCancelTool,
  createDelegateTool,
  createDispatchTool,
  createEscalateTool,
  createFollowupTool,
  createHandoffTool,
  createHoldTool,
  createInstructTool,
  createLessonsTool,
  createReleaseTool,
  createReplanTool,
  createStatusTool,
  createUpdateTool,
  createVerifyTool,
  workplanToolAdmitted,
} from '../dist/host.js'
import { buildChildPrompt, buildPlannerPrompt } from '../dist/plan.js'
import { buildDelegateePrompt, buildLlmRulesBrief } from '../dist/llm-rules.js'
import { fiveStepPromptLines, fiveStepContinuationPromptLines } from '../dist/five-step.js'
import { renderCommFormatSpec } from '../dist/comm-format.js'

const here = dirname(fileURLToPath(import.meta.url))
const version = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8')).version

const factories = {
  cancel: createCancelTool,
  delegate: createDelegateTool,
  dispatch: createDispatchTool,
  escalate: createEscalateTool,
  followup: createFollowupTool,
  handoff: createHandoffTool,
  hold: createHoldTool,
  instruct: createInstructTool,
  lessons: createLessonsTool,
  release: createReleaseTool,
  replan: createReplanTool,
  status: createStatusTool,
  update: createUpdateTool,
  verify: createVerifyTool,
}
const toolNames = {
  cancel: 'dsh_workplan_cancel',
  delegate: 'dsh_workplan_delegate',
  dispatch: 'dsh_workplan_dispatch',
  escalate: 'dsh_workplan_escalate',
  followup: 'dsh_workplan_followup',
  handoff: 'dsh_workplan_handoff',
  hold: 'dsh_workplan_hold',
  instruct: 'dsh_workplan_instruct',
  lessons: 'dsh_workplan_lessons',
  release: 'dsh_workplan_release',
  replan: 'dsh_workplan_replan',
  status: 'dsh_workplan_status',
  update: 'dsh_workplan_update',
  verify: 'dsh_workplan_verify',
}
const toolSchemas = {}
for (const [key, factory] of Object.entries(factories)) {
  const tool = factory({})
  toolSchemas[key] = JSON.stringify({ description: tool.description, parameters: tool.parameters }).length
}

/*
 * Role session shapes match production: the root session has no parentSession, depth=0; the leader
 * has a parentSession, depth=1; the leaf has depth=2. Visibility is decided by calling the production
 * function directly, preventing the script and host.ts from drifting apart again.
 */
const roleSessions = {
  root: { header: { origin: 'user' } },
  leader: { header: { origin: 'subagent', parentSession: 'root', delegationDepth: 1 } },
  leaf: { header: { origin: 'subagent', parentSession: 'leader', delegationDepth: 2 } },
}
const toolSurface = {}
for (const [role, session] of Object.entries(roleSessions)) {
  const visible = Object.keys(factories).filter((key) => workplanToolAdmitted(toolNames[key], session))
  toolSurface[role] = {
    count: visible.length,
    names: visible.map((key) => toolNames[key]),
    chars: visible.reduce((sum, key) => sum + toolSchemas[key], 0),
  }
}

/*
 * A realistically shaped plan: 2 stages, 15 subtasks, 12 parallel siblings, 2 dependencies. The old
 * script had only 1 subtask, 0 siblings, and 12-character placeholder briefs, so task books were half
 * the size of real dispatches (official 7,293 vs measured 12,718). This keeps determinism while including
 * the real injection surface: sibling status, real rule briefs, and 1,200 characters of conversation context.
 */
const departments = ['engineering', 'research', 'design', 'product', 'data', 'quality', 'security', 'ops', 'writing', 'operations', 'legal', 'finance']
const subtasks = Array.from({ length: 15 }, (_, index) => ({
  id: `T${index + 1}`,
  title: `Subtask ${index + 1}: produce a single verifiable result`,
  department: departments[index % departments.length],
  role: 'leader',
  objective: `Complete work item ${index + 1} and provide a reviewable conclusion plus a single artifact path`,
  method: ['First map inputs and constraints', 'Then execute and verify each item'],
  acceptance: ['Conclusion is reviewable', 'Artifact has been written to disk'],
  qualityRequirements: ['Evidence must be reviewable', 'Artifact path must be unique'],
  inputs: index === 0 ? [] : ['User-provided checklist'],
  outputs: [`reports/T${index + 1}/out.md`],
  dependsOn: index === 0 ? [] : ['T1'],
}))
const plan = {
  version: 1,
  planId: 'wp-measure',
  taskAnchor: { text: 'Organize an existing checklist and provide a verifiable conclusion', sha256: 'a'.repeat(64) },
  taskUnderstanding: { originalRequest: 'Organize an existing checklist and provide a verifiable conclusion' },
  contradictions: { primary: { statement: 'Quality versus cost' } },
  stages: [{
    id: 'S1',
    name: 'Execution',
    goal: 'Complete',
    subtasks: subtasks.slice(0, 10),
  }, {
    id: 'S2',
    name: 'Review',
    goal: 'Accept',
    subtasks: subtasks.slice(10),
  }],
}
const statuses = subtasks.map((item, index) => ({
  subtaskId: item.id,
  status: index < 6 ? 'done' : (index < 8 ? 'in_progress' : 'pending'),
  summary: index < 6 ? `Work item ${index + 1} is complete; see artifact at ${item.outputs[0]}.`.repeat(6) : '',
  artifacts: index < 6 ? [{ kind: 'file', ref: item.outputs[0], exists: true }] : [],
}))
const dependencyResults = [{
  id: 'T1',
  title: 'Subtask 1: produce a single verifiable result',
  status: 'done',
  summary: `Work item 1 is complete.${'Key conclusion and artifact path.'.repeat(60)}`,
  artifacts: ['reports/T1/out.md', 'reports/T1/table.csv'],
}]
const conversationContext = 'User: organize an existing checklist. Assistant: scope confirmed.'.repeat(60).slice(0, 1200)
const target = plan.stages[0].subtasks[1]
const common = {
  plan,
  subtask: target,
  stage: plan.stages[0],
  dependencyResults,
  cwd: '/tmp',
  statuses,
  conversationContext,
  llmRulesBrief: buildLlmRulesBrief({ model: 'deepseek-flash', effort: 'max', tier: 'department' }),
  compactBackground: true,
}
const plannerPrompt = buildPlannerPrompt('Organize an existing checklist and provide a verifiable conclusion', '/tmp', conversationContext, {})
const leaderTaskBook = buildChildPrompt(common)
const leaderTaskBookContinuation = buildChildPrompt({ ...common, phaseZeroContinuation: 'phase-0 registered (continuation)' })
const expertTaskBook = buildDelegateePrompt({
  departmentLabel: 'Quality Verification',
  leaderSubtaskId: 'T1',
  leaderSubtaskTitle: 'Subtask 1: produce a single verifiable result',
  member: { member: 'E1', task: 'Review the report and give an acceptance conclusion for each item', qualityRequirements: ['Has evidence', 'Conclusion is reviewable'] },
  rulesBrief: buildLlmRulesBrief({ model: 'deepseek-flash', effort: 'high', tier: 'delegate', memberName: 'E1', memberRole: 'expert' }),
  cwd: '/tmp',
  continuation: true,
})

const components = {
  promptSection: PROMPT_SECTION.length,
  toolSchemas,
  toolSchemasAll: Object.values(toolSchemas).reduce((a, b) => a + b, 0),
  toolSurface,
  plannerPrompt: plannerPrompt.length,
  leaderTaskBook: leaderTaskBook.length,
  leaderTaskBookContinuation: leaderTaskBookContinuation.length,
  expertTaskBook: expertTaskBook.length,
  fiveStepFull: fiveStepPromptLines().join('\n').length,
  fiveStepContinuation: fiveStepContinuationPromptLines().join('\n').length,
  commSpecLeader: renderCommFormatSpec('leader').length,
}
const weights = { system: 1, toolSurface: 1, planner: 1, leaderTaskBooks: 5, expertTaskBooks: 5 }
const weightedExample = components.promptSection
  + toolSurface.root.chars
  + weights.planner * components.plannerPrompt
  + weights.leaderTaskBooks * components.leaderTaskBook
  + weights.expertTaskBooks * components.expertTaskBook

process.stdout.write(JSON.stringify({ version, note: 'character counts, not billed tokens', components, weights, weightedExample }, null, 2) + '\n')

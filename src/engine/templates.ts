// M2 lifecycle templates: built-in skeletons plus user JSON templates.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
  Acceptance,
  ChecklistItem,
  Gate,
  GatePolicy,
  PackageDraft,
  Phase,
  PhaseKind,
  Plan10,
  Requirement,
} from './types.js';

export interface TemplatePhaseDef {
  id: string;
  kind: PhaseKind;
  name: string;
  exitGate: GatePolicy;
  checklist?: Array<string | { text: string; required?: boolean; checked?: boolean }>;
}

export interface WorkplanTemplate {
  id: string;
  name: string;
  description: string;
  phases: TemplatePhaseDef[];
  packages: PackageDraft[];
  builtin?: boolean;
}

const PHASE_KINDS: readonly PhaseKind[] = ['requirements', 'planning', 'design', 'implementation', 'testing', 'deployment', 'maintenance', 'review', 'custom'];
const GATE_POLICIES: readonly GatePolicy[] = ['auto', 'notify', 'approve'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fileAcceptance(path: string, text?: string, minBytes = 10): Acceptance {
  return {
    id: 'A1',
    text: text ?? ('File exists and is non-empty: ' + path),
    check: { kind: 'file', path, minBytes },
  };
}

function pkg(phaseId: string, title: string, goal: string, deliverable: string, over: Partial<PackageDraft> = {}): PackageDraft {
  const base: PackageDraft = {
    title,
    goal,
    inputs: [],
    deliverable,
    acceptance: [fileAcceptance(deliverable)],
    quality: [],
    readOnly: false,
    workload: 'medium',
    taskKind: 'doc',
    difficulty: 3,
    effort: 'high',
    effortReason: 'Template package',
    covers: ['R1'],
    steps: [title],
    dependsOnLanes: [],
    phaseId,
    dependsOn: [],
    mergeCovers: [],
    lanes: [],
  };
  return { ...base, ...over };
}

const REVIEW_CHECK = [{ text: 'Deliverable reviewed', required: true }];
const DESIGN_CHECK = [{ text: 'Design reviewed', required: true }];
const DEPLOY_CHECK = [{ text: 'Release approved', required: true }];

const BUILTIN: readonly WorkplanTemplate[] = [
  {
    id: 'quick-3phase',
    name: 'Quick 3-phase',
    description: 'Requirements, implementation, and a review gate.',
    phases: [
      { id: 'requirements', kind: 'requirements', name: 'Requirements', exitGate: 'auto' },
      { id: 'implementation', kind: 'implementation', name: 'Implementation', exitGate: 'auto' },
      { id: 'review', kind: 'review', name: 'Review', exitGate: 'approve', checklist: REVIEW_CHECK },
    ],
    packages: [
      pkg('implementation', 'Deliver the result', '{{TASK}}', 'out/result.md', {
        effort: 'high',
        acceptance: [fileAcceptance('out/result.md', 'Result file exists and is non-trivial', 40)],
      }),
    ],
    builtin: true,
  },
  {
    id: 'bugfix',
    name: 'Bug fix',
    description: 'Investigate and fix a defect, verify it, then review.',
    phases: [
      { id: 'requirements', kind: 'requirements', name: 'Requirements', exitGate: 'auto' },
      { id: 'implementation', kind: 'implementation', name: 'Implementation', exitGate: 'auto' },
      { id: 'testing', kind: 'testing', name: 'Testing', exitGate: 'notify' },
      { id: 'review', kind: 'review', name: 'Review', exitGate: 'approve', checklist: REVIEW_CHECK },
    ],
    packages: [
      pkg('implementation', 'Fix the defect', '{{TASK}}', 'out/fix-report.md', { effort: 'high' }),
      pkg('testing', 'Verify the fix', 'Verify the fix and record the result for: {{TASK}}', 'out/test-report.txt', { effort: 'medium' }),
    ],
    builtin: true,
  },
  {
    id: 'research-report',
    name: 'Research report',
    description: 'Research a question and produce a reviewed report.',
    phases: [
      { id: 'requirements', kind: 'requirements', name: 'Requirements', exitGate: 'auto' },
      { id: 'planning', kind: 'planning', name: 'Planning', exitGate: 'auto' },
      { id: 'implementation', kind: 'implementation', name: 'Research and writing', exitGate: 'auto' },
      { id: 'review', kind: 'review', name: 'Review', exitGate: 'approve', checklist: REVIEW_CHECK },
    ],
    packages: [
      pkg('implementation', 'Write the report', '{{TASK}}', 'out/report.md', {
        effort: 'high',
        acceptance: [fileAcceptance('out/report.md', 'Report exists and has content', 100)],
      }),
    ],
    builtin: true,
  },
  {
    id: 'dsh-plugin',
    name: 'DSH plugin',
    description: 'Design, implement, test, and release a DeepSeek Harness plugin.',
    phases: [
      { id: 'requirements', kind: 'requirements', name: 'Requirements', exitGate: 'auto' },
      { id: 'design', kind: 'design', name: 'Design', exitGate: 'approve', checklist: DESIGN_CHECK },
      { id: 'implementation', kind: 'implementation', name: 'Implementation', exitGate: 'notify' },
      { id: 'testing', kind: 'testing', name: 'Testing', exitGate: 'notify' },
      { id: 'deployment', kind: 'deployment', name: 'Deployment', exitGate: 'approve', checklist: DEPLOY_CHECK },
      { id: 'review', kind: 'review', name: 'Review', exitGate: 'approve', checklist: REVIEW_CHECK },
    ],
    packages: [
      pkg('design', 'Write the plugin design', 'Design the plugin: {{TASK}}', 'out/design.md', { effort: 'high' }),
      pkg('implementation', 'Implement the host entry', 'Implement the plugin host for: {{TASK}}', 'out/plugin-host.js', { effort: 'high', taskKind: 'code' }),
      pkg('implementation', 'Implement the settings UI', 'Implement the plugin settings UI for: {{TASK}}', 'out/plugin-ui.md', { effort: 'medium' }),
      pkg('testing', 'Test the plugin', 'Test and build the plugin for: {{TASK}}', 'out/test-report.txt', { effort: 'medium' }),
      pkg('deployment', 'Prepare the release', 'Prepare the plugin release for: {{TASK}}', 'out/deploy.md', { effort: 'high' }),
      pkg('review', 'Final review', 'Review the finished plugin against the design for: {{TASK}}', 'out/review.md', { effort: 'medium' }),
    ],
    builtin: true,
  },
  {
    id: 'sdlc-full',
    name: 'Full SDLC',
    description: 'Eight-phase SDLC skeleton with design, release, and review gates.',
    phases: [
      { id: 'requirements', kind: 'requirements', name: 'Requirements', exitGate: 'auto' },
      { id: 'planning', kind: 'planning', name: 'Planning', exitGate: 'auto' },
      { id: 'design', kind: 'design', name: 'Design', exitGate: 'approve', checklist: DESIGN_CHECK },
      { id: 'implementation', kind: 'implementation', name: 'Implementation', exitGate: 'auto' },
      { id: 'testing', kind: 'testing', name: 'Testing', exitGate: 'notify' },
      { id: 'deployment', kind: 'deployment', name: 'Deployment', exitGate: 'approve', checklist: DEPLOY_CHECK },
      { id: 'maintenance', kind: 'maintenance', name: 'Maintenance', exitGate: 'auto' },
      { id: 'review', kind: 'review', name: 'Review', exitGate: 'approve', checklist: REVIEW_CHECK },
    ],
    packages: [
      pkg('requirements', 'Write requirements', 'Write the requirements for: {{TASK}}', 'out/requirements.md'),
      pkg('planning', 'Write the plan', 'Write the delivery plan for: {{TASK}}', 'out/plan.md'),
      pkg('design', 'Write the design', 'Write the design for: {{TASK}}', 'out/design.md'),
      pkg('implementation', 'Implement the solution', 'Implement the solution for: {{TASK}}', 'out/implementation.md', { effort: 'high' }),
      pkg('testing', 'Test the solution', 'Test the solution for: {{TASK}}', 'out/test-report.txt', { effort: 'medium' }),
      pkg('deployment', 'Prepare deployment', 'Prepare the deployment for: {{TASK}}', 'out/deployment.md'),
      pkg('maintenance', 'Write the maintenance note', 'Write the maintenance notes for: {{TASK}}', 'out/maintenance.md'),
      pkg('review', 'Write the final review', 'Write the final review for: {{TASK}}', 'out/final-report.md'),
    ],
    builtin: true,
  },
];

export function userTemplatesDir(): string {
  return join(homedir(), '.dsh', 'workplan', 'templates');
}

function normalizeChecklist(phaseId: string, raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ChecklistItem[] = [];
  raw.forEach((entry, index) => {
    if (typeof entry === 'string') {
      if (entry.trim()) items.push({ id: 'chk-' + phaseId + '-' + (index + 1), text: entry.trim(), required: false, checked: false });
    } else if (isRecord(entry) && typeof entry.text === 'string' && entry.text.trim()) {
      items.push({
        id: 'chk-' + phaseId + '-' + (index + 1),
        text: entry.text.trim(),
        required: entry.required === true,
        checked: entry.checked === true,
      });
    }
  });
  return items;
}

function normalizePhaseDef(raw: unknown, index: number): TemplatePhaseDef | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : 'phase-' + (index + 1);
  const kind = PHASE_KINDS.includes(raw.kind as PhaseKind) ? (raw.kind as PhaseKind) : 'custom';
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
  const exitGate = GATE_POLICIES.includes(raw.exitGate as GatePolicy) ? (raw.exitGate as GatePolicy) : 'auto';
  return {
    id,
    kind,
    name,
    exitGate,
    ...(raw.checklist !== undefined ? { checklist: raw.checklist as NonNullable<TemplatePhaseDef['checklist']> } : {}),
  };
}

function normalizeTemplatePackage(raw: unknown, phaseIds: readonly string[]): PackageDraft | null {
  if (!isRecord(raw)) return null;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '';
  const deliverable = typeof raw.deliverable === 'string' && raw.deliverable.trim() ? raw.deliverable.trim() : '';
  if (!title || !deliverable) return null;
  const phaseId = typeof raw.phaseId === 'string' && phaseIds.includes(raw.phaseId) ? raw.phaseId : phaseIds[0];
  if (!phaseId) return null;
  const fallback = pkg(phaseId, title, typeof raw.goal === 'string' && raw.goal.trim() ? raw.goal.trim() : title, deliverable);
  const merged: Record<string, unknown> = { ...fallback, ...raw, phaseId };
  merged.title = title;
  merged.deliverable = deliverable;
  if (!Array.isArray(merged.acceptance) || merged.acceptance.length === 0) merged.acceptance = [fileAcceptance(deliverable)];
  if (!Array.isArray(merged.steps) || merged.steps.length === 0) merged.steps = [title];
  return merged as unknown as PackageDraft;
}

function normalizeTemplate(raw: unknown, fallbackId: string): WorkplanTemplate | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : fallbackId;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
  const description = typeof raw.description === 'string' ? raw.description : '';
  if (!Array.isArray(raw.phases) || raw.phases.length === 0) return null;
  const phases: TemplatePhaseDef[] = [];
  raw.phases.forEach((item, index) => {
    const phase = normalizePhaseDef(item, index);
    if (phase) phases.push(phase);
  });
  if (phases.length === 0) return null;
  const ids = phases.map((phase) => phase.id);
  const packages: PackageDraft[] = [];
  if (Array.isArray(raw.packages)) {
    for (const item of raw.packages) {
      const parsed = normalizeTemplatePackage(item, ids);
      if (parsed) packages.push(parsed);
    }
  } else {
    raw.phases.forEach((phaseRaw, phaseIndex) => {
      if (!isRecord(phaseRaw) || !Array.isArray(phaseRaw.packages)) return;
      const phaseId = phases[phaseIndex]?.id;
      if (!phaseId) return;
      for (const item of phaseRaw.packages) {
        const withPhase = isRecord(item) ? { ...item, phaseId } : item;
        const parsed = normalizeTemplatePackage(withPhase, ids);
        if (parsed) packages.push(parsed);
      }
    });
  }
  return { id, name, description, phases, packages };
}

export function listTemplates(): WorkplanTemplate[] {
  const map = new Map<string, WorkplanTemplate>();
  for (const template of BUILTIN) map.set(template.id, template);
  const dir = userTemplatesDir();
  try {
    if (existsSync(dir)) {
      for (const file of readdirSync(dir)) {
        if (!file.toLowerCase().endsWith('.json')) continue;
        try {
          const raw = JSON.parse(readFileSync(join(dir, file), 'utf8')) as unknown;
          const template = normalizeTemplate(raw, file.replace(/\.json$/i, ''));
          if (template) map.set(template.id, template);
        } catch {
          // ignore invalid user template files
        }
      }
    }
  } catch {
    // ignore unreadable template dir
  }
  return [...map.values()];
}

export function getTemplate(id: string): WorkplanTemplate | null {
  return listTemplates().find((template) => template.id === id) ?? null;
}

function fillTask(value: unknown, task: string): unknown {
  if (typeof value !== 'string') return value;
  return value.split('{{TASK}}').join(task);
}

export interface TemplatePlanParts {
  phases: Phase[];
  gates: Gate[];
  packages: PackageDraft[];
  requirements: Requirement[];
}

export function templateToPlanParts(template: WorkplanTemplate, task: string): TemplatePlanParts {
  const phases: Phase[] = [];
  const gates: Gate[] = [];
  const usedIds = new Set<string>();
  template.phases.forEach((def, index) => {
    let id = def.id || 'phase-' + (index + 1);
    while (usedIds.has(id)) id = id + '-' + (index + 1);
    usedIds.add(id);
    const checklist = normalizeChecklist(id, def.checklist);
    phases.push({ id, kind: def.kind, name: def.name, exitGate: def.exitGate, checklist });
    gates.push({ id: 'gate-' + id, phaseId: id, state: 'pending', decidedAt: null, decidedBy: null, feedback: null });
  });
  const requirements: Requirement[] = [{ id: 'R1', text: (task || template.name).slice(0, 300), source: 'user' }];
  const firstPhaseId = phases[0]?.id ?? 'phase-1';
  const packages: PackageDraft[] = template.packages.map((item) => {
    const cloned = JSON.parse(JSON.stringify(item)) as PackageDraft;
    cloned.title = String(fillTask(cloned.title, task));
    cloned.goal = String(fillTask(cloned.goal, task));
    cloned.steps = (cloned.steps ?? []).map((step) => String(fillTask(step, task)));
    cloned.acceptance = (cloned.acceptance ?? []).map((acc, index) => ({
      ...acc,
      id: acc.id || 'A' + (index + 1),
      text: String(fillTask(acc.text, task)),
    }));
    if (cloned.acceptance.length === 0) cloned.acceptance = [fileAcceptance(cloned.deliverable)];
    cloned.covers = cloned.covers && cloned.covers.length > 0 ? cloned.covers : ['R1'];
    cloned.phaseId = cloned.phaseId && usedIds.has(cloned.phaseId) ? cloned.phaseId : firstPhaseId;
    return cloned;
  });
  return { phases, gates, packages, requirements };
}

export function applyTemplateToPlan(plan: Plan10, template: WorkplanTemplate): void {
  const parts = templateToPlanParts(template, plan.task);
  plan.templateId = template.id;
  plan.phases = parts.phases;
  plan.gates = parts.gates;
  const phaseIds = new Set(parts.phases.map((phase) => phase.id));
  for (const node of plan.nodes) {
    if (!node.phaseId || !phaseIds.has(node.phaseId)) {
      const fallback = parts.phases.find((phase) => phase.kind === 'implementation') ?? parts.phases[0];
      node.phaseId = fallback ? fallback.id : 'phase-1';
    }
  }
}

export function saveUserTemplate(template: WorkplanTemplate): string {
  const dir = userTemplatesDir();
  mkdirSync(dir, { recursive: true });
  const safeId = template.id.replace(/[^A-Za-z0-9_.-]+/g, '-');
  const file = join(dir, safeId + '.json');
  writeFileSync(file, JSON.stringify(template, null, 2), 'utf8');
  return file;
}

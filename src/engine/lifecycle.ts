// M2 lifecycle: phase grouping, exit gates, and phase-aware scheduling helpers.
import type { Gate, GatePolicy, Phase, Plan10, WorkNode } from './types.js';

const DESTRUCTIVE = /(deploy|publish|release|delete|remove|destroy|rollout|部署|发布|删除|销毁)/i;

export function defaultPhase(): Phase {
  return { id: 'phase-1', kind: 'implementation', name: 'Implementation', exitGate: 'auto', checklist: [] };
}

export function ensureGates(plan: Plan10): void {
  if (!Array.isArray(plan.phases) || plan.phases.length === 0) return;
  if (!Array.isArray(plan.gates)) plan.gates = [];
  for (const phase of plan.phases) {
    if (!plan.gates.some((gate) => gate.phaseId === phase.id)) {
      plan.gates.push({
        id: 'gate-' + phase.id,
        phaseId: phase.id,
        state: 'pending',
        decidedAt: null,
        decidedBy: null,
        feedback: null,
      });
    }
  }
}

export function ensureLifecycle(plan: Plan10): void {
  if (!Array.isArray(plan.phases) || plan.phases.length === 0) plan.phases = [defaultPhase()];
  const phaseIds = new Set(plan.phases.map((phase) => phase.id));
  for (const node of plan.nodes) {
    if (!node.phaseId || !phaseIds.has(node.phaseId)) node.phaseId = plan.phases[0]!.id;
  }
  ensureGates(plan);
}

export function nodesOfPhase(plan: Plan10, phaseId: string): WorkNode[] {
  return plan.nodes.filter((node) => node.phaseId === phaseId);
}

export function effectiveGatePolicy(phase: Phase, nodes: readonly WorkNode[]): GatePolicy {
  if (phase.exitGate === 'approve') return 'approve';
  const text = phase.kind + ' ' + phase.name + ' ' + nodes.map((node) => node.title + ' ' + node.deliverable).join(' ');
  if (DESTRUCTIVE.test(text)) return 'approve';
  if (phase.exitGate === 'notify') return 'notify';
  return 'auto';
}

export interface PhaseAdvanceResult {
  allowedPhaseId: string | null;
  blockedGateId?: string;
  note?: string;
}

/** Advance completed phase gates (auto/notify) and report the first phase gate that needs a human. */
export function advancePhaseGates(plan: Plan10): PhaseAdvanceResult {
  if (!Array.isArray(plan.phases) || plan.phases.length === 0) return { allowedPhaseId: null };
  ensureGates(plan);
  const gates = plan.gates ?? [];
  for (const phase of plan.phases) {
    const nodes = nodesOfPhase(plan, phase.id);
    const gate = gates.find((item) => item.phaseId === phase.id);
    if (nodes.length === 0) {
      if (!gate) continue;
      const emptyPolicy = effectiveGatePolicy(phase, nodes);
      if (emptyPolicy === 'approve') {
        if (gate.state !== 'approved') return { allowedPhaseId: null, blockedGateId: gate.id };
      } else if (gate.state !== 'approved') {
        gate.state = 'approved';
        gate.decidedBy = 'auto';
        gate.decidedAt = Date.now();
        plan.notes.push('Phase ' + phase.name + ' has no nodes; gate auto-approved');
      }
      continue;
    }
    const done = nodes.every((node) => node.state === 'done' || node.state === 'skipped');
    if (!done) return { allowedPhaseId: phase.id };
    if (!gate) continue;
    const policy = effectiveGatePolicy(phase, nodes);
    if (policy === 'approve') {
      if (gate.state !== 'approved') return { allowedPhaseId: null, blockedGateId: gate.id };
    } else if (gate.state !== 'approved') {
      gate.state = 'approved';
      gate.decidedBy = 'auto';
      gate.decidedAt = Date.now();
      plan.notes.push('Phase ' + phase.name + ' complete; ' + policy + ' gate auto-approved');
    }
  }
  return { allowedPhaseId: null };
}

export function gateForPhase(plan: Plan10, phaseId: string): Gate | undefined {
  return (plan.gates ?? []).find((gate) => gate.phaseId === phaseId);
}

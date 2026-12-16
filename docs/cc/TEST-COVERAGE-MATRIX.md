# test coverage matrix (ATE_COV/DPT/FUN alignment)/Test Coverage Matrix

> Object: dsh-workplan v1.12.0 ｜ baseline: git HEAD `5fe47a1` ｜ Date: 2026-11-03 ｜ Author: T5
> evidencebaseline: T3 real run `npm test --silent` → **tests 462 / pass 462 / fail 0** (2026-11-03, Node; note that 188/459 in the historical documents are all expired numbers). Review command: `npm test`.
> Note: This warehouse workspace has unsubmitted changes during the T4 repair; this number corresponds to the HEAD `5fe47a1` status, and the T6 re-inspection should be based on the actual run at the time of re-inspection.
> Nature: Open self-assessment documentation, does not claim CC certification; ATE_IND.1 (accredited laboratory independent test) is an inherent residue, see the end of the article.

## 0. Covered gap number

G-20 (no formal coverage matrix), G-21 (test layering is not documented), G-22 (failed paths are covered, documented and confirmed).

## 1. test layering (ATE_DPT)/Test layers

| Hierarchy | scope | stands for test |
|---|---|---|
| unit level | Single module function/data structure | plan、derived-counts、phase-percent-invariant、supersede-digest |
| module level | Inter-module contract | workplan-host、workplan-host-schema、runtime-replay、version-sync、build-artifacts |
| Integrated/end-to-end | The whole process of tool and gate | workplan-w5-cancel-e2e、workplan-dispatch-modes、workplan-supersede、delivery-gate |
| failure path | Error, timeout, stuck, retry | workplan-budget-pause、workplan-stuck-recovery、timeout-artifact-evidence、workplan-replay-errors、workplan-retry-feedback |

There are 65 test files in total (`ls tests | grep -c '\.test\.ts'`; also including the fixtures directory).

## 2. Security function (TSF) ↔ test mapping (ATE_COV) / TSF ↔ test mapping

| TSF（SFR） | test file (evidence) |
|---|---|
| Audit traces FAU_GEN (evidence contract) | workplan-evidence-contract、plan-anchor、derived-counts |
| Access control FDP_ACC/ACF | workplan-presented-write-guard、session-reference-safety、security-headers |
| Security management FMT (gate/status lock/root session restriction) | delivery-gate、present-gate-evidence、workplan-status-lock、present-deny-code、workplan-turn-stop-gate |
| Domain isolation FPT_SEP | session-reference-safety、security-headers、workplan-team-brief |
| session timeout FTA_SSL | timeout-artifact-evidence、workplan-budget-pause、workplan-budget-preserve |
| Fault tolerance FRU_FLT | auto-resume-policy、workplan-stuck-recovery、workplan-auto-retry、workplan-retry-feedback、session-end-convergence |
| Replan/Replace (Change Control) | workplan-replan-progress、workplan-supersede、workplan-closure-ack-escalation、workplan-closure-n1-n5、workplan-crossdept-hardening |
| tool interface behavior | workplan-followup-tool、workplan-dispatch-modes、workplan-1815-guards、plan-id-symmetry、plan-mode |

## Coverage statement

- Each SFR maps at least 2 test files (see §2), and the mapping can be verified by the file name (`ls tests`).
- Undeclared line coverage percentage: This warehouse has no configuration coverage tool. This is a truthful disclosure and no numerical claims are made.
- Residue (cannot be repaired by this project): ATE_IND.1 requires accredited laboratories to be independent test; the alternative fact provided by this warehouse is "anyone can rerun with one click" - `npm test` / `npm run verify` + CI for each submission execution.

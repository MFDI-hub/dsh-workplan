# TOE Design (ADV_TDS.1 alignment) / TOE Design

> Object: dsh-workplan v1.12.0 ｜ baseline: git HEAD `5fe47a1` ｜ Date: 2026-11-03 ｜ Author: T5
> Nature: Public self-evaluation documentation, non-certification evidence; does not claim CC certificate.

## 0. Covered gap number

G-09 (no independent TOE design documentation), G-10 (source code ↔ design mapping). Verification method: `wc -l src/*.ts` (17,430 lines in total, actual measurement on 2026-11-03).

## Module structure

The TS source code has a total of **12 files (11 modules + globals.d.ts)**, with a total of 17,430 lines:

| module | Number of lines | Responsibilities | Whether it contains TSF (security function) |
|---|---|---|---|
| `src/plan.ts` | 3820 | plan data model and state machine | Yes (status and completion criteria) |
| `src/runtime.ts` | 6071 | Execution orchestration: scheduling, child session life cycle, status writeback, HTTP service and reinforcement header | Yes |
| `src/host.ts` | 1278 | host side definitions and prompt rules of 9 tools (responsible person/expert no execution time limit clause) | Yes |
| `src/client.ts` | 3367 | Panel front-end rendering | No |
| `src/replan.ts` | 708 | Re-planning when requirements change (cancel/replace/add) | Yes |
| `src/understanding.ts` | 901 | Result understanding and verification assistance | No |
| `src/supersede.ts` | 429 | Cross plan replacement (V1–V8 recalculation) | Yes |
| `src/supersede-digest.ts` | 116 | replace summary | No |
| `src/auto-resume.ts` | 275 | Automatic continuation strategy | Yes (fault tolerant) |
| `src/watchdog.ts` | 207 | Watchdog/stuck detection | Yes (fault tolerant) |
| `src/departments.ts` | 244 | department enumeration | No |
| `src/globals.d.ts` | 14 | type declaration | No |

## 2. Security domain isolation (FPT_SEP Chengwen, also answered G-07/G-30)／Security domains

```
┌─ host environment (identified, TOE assumption A-1)
│ ┌─ TOE: main agent session ── 9 tool + prompt rules + delivery gate
│ │ └─ subagent session × N (independent context, independent working directory, reported with dsh_workplan_escalate)
│ └─ panel: GET /dsh-workplan/plans (read-only, hardened response headers)
└─ File sandbox: DSH file policy limits the writable range (workspace-write, etc.)
```

Boundary rules: subagent cannot be dispatch, cannot serve install, permission is solidified at startup; `tests/session-reference-safety.test.ts` and `tests/workplan-presented-write-guard.test.ts` regression guard this boundary. The host's dispatch tool does not declare `timeoutMs`, and toolregistry does not establish a deadline accordingly; the responsible person and expert execution are only limited by real results, real errors, evidence/quality gate, or user explicit Cancel.

## 3. TSF and module mapping (also answer G-26/27/29/30/31/32 adult culture)

| TSF（SFR） | implementation position | regressiontest |
|---|---|---|
| FAU_GEN audit traces | runtime status writeback + evidence contract (WORKPLAN_EVIDENCE block) | workplan-evidence-contract |
| FDP_ACC/ACF access control | DSH file policy + presented-write-guard | workplan-presented-write-guard、session-reference-safety |
| FMT_MOF/MSA Security Management | deliveryReady gate + status-lock + only root session can handoff | workplan-status-lock、delivery-gate、present-gate-evidence |
| FPT_SEP domain isolation | Child session isolation model (§2) | session-reference-safety、security-headers |
| FTA_SSL session timeout | host.ts clear person in charge/expert has no execution time limit; the old timeout constant is read-only, and local windows such as the planner are individually limited | timeout-artifact-evidence |
| FRU_FLT fault tolerance | auto-resume, watchdog, blocked/replanning and retaining files | auto-resume-policy、workplan-stuck-recovery、workplan-auto-retry |

## 4. Construction and implementation of representation (supplemented by ADV_IMP)

The source code is release object: `npm run build` produces `lib/`, `dist/`; `tests/build-artifacts.test.ts` verifies the consistency of the build product, `tests/version-sync.test.ts` verifies the version number is synchronized in five places (package.json / CHANGELOG / documentation, etc.). No packaging confusion, no external code points.

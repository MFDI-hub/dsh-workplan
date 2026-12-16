# Security Target—dsh-workplan v1.12.0

> **v1.12.0 Refresh record (2026-11-03, T5, corresponding gap G-01/02/05/06/25/26~32)**: This ST starts from v1.8.0 baselineRefresh——TOE version, module composition, tool list (4 → 9) and testbaseline (188 → 462) have been updated; §10 is the security statement of the new functions of 1.9–1.12 (SFR idiom) and ACO determination. The original compliance claim (NONE) remains unchanged.

ST draft structured per ISO/IEC 15408-3:2026 class ASE.**

> ## Conformance claim: NONE
>
> This document does not claim compliance with ISO/IEC 15408(CC). It is a **Self-Assessment Draft** for:
> 1. Write "What does this plug-in protect" into text that can be checked;
> 2. Provides a draft that can be revised directly for possible future formal evaluations.
>
> This plugin has not been evaluated by any accredited laboratory (ISO/IEC 18045 / CEM), and does not have a certificate issued by any certification system.
> "Meet" in this article always means "this implementation meets the requirements stated in this article", not "verified by a third party".
>
> This document makes **no** CC conformance claim. It is a self-assessment draft. The TOE has **not** been evaluated by an accredited laboratory under ISO/IEC 18045 and holds **no** certificate. "Meets" below means "the implementation matches what this document states", not "independently verified".

| Field | value |
|---|---|
| ST logo | `dsh-workplan-ST-1.12.0` (draft rev 2; rev 1 = 1.8.0) |
| TOE logo | `dsh-workplan` plugin 1.12.0, npm package `dsh-workplan@1.12.0` (git HEAD `5fe47a1`) |
| Basis | ISO/IEC 15408-1/-2/-3:2026 |
| target assurance level | None (If evaluated in the future, **EAL1** will be selected) |
| Date | rev1 2026-10-30 | rev2 (this time Refresh) 2026-11-03 |

---

## 1. ASE_INT — ST Introduction

### 1.1 ST Quote
See table above. This ST comes with pluginversionrelease, and the version number and `package.json` are forcibly synchronized by test.

### 1.2 TOE Quote
`dsh-workplan@1.12.0`. Distribution channel: npm public registry; source code: <https://github.com/abbaababa/dsh-workplan>.

### 1.3 TOE Overview
`dsh-workplan` is a plugin of DeepSeek Harness (DSH). It allows the AI ​​to split task into phase and subtask before taking action, give planShow to the user, then press plandispatch sub-proxy, and write the results, verification status and evidence of each sub-task back to session.

In plain English: **It is a process lock installed for AI that "writes construction drawings first, then starts construction, and completes reconciliation." **

### 1.4 TOE Description

**Physical/logical composition** (within TOE boundaries):

| parts | File | Responsibilities |
|---|---|---|
| hostruntime | `src/runtime.ts` (line 6071) | plandispatch, sub-proxy life cycle, status writeback, HTTP routing and reinforced response headers |
| plan model | `src/plan.ts` (line 3820) | plan structure, verification, statistical derivation |
| Browserpanel | `src/client.ts` (line 3367) → `client.js` | The same source pulls plan data and renders panel (including charts) |
| plugin entrance | `src/host.ts` (line 1278) | Register HTTP routing, **9 models tool**, configuration schema, prompt rules, version metadata |
| Understanding the results | `src/understanding.ts` (line 901) | Result understanding and verification assistance |
| Heavy planning | `src/replan.ts` (line 708) | Requirement change determination (cancel/replace/add) |
| replaced by plan | `src/supersede.ts` (line 429) + `src/supersede-digest.ts` (line 116) | Cross plan replaces V1–V8 Recalculation and summary |
| Automatically continue running | `src/auto-resume.ts` (line 275) | Interrupt follow-up run strategy |
| department enumeration | `src/departments.ts` (line 244) | department key definition |
| watchdog | `src/watchdog.ts` | Progress observation of sub-proxy; the formal execution of default does not end due to time-consuming |
| Included third party | `vendor/chart.umd.js` | Chart.js 4.6.1 (MIT), local distribution |

(The number of lines is v1.12.0 in `wc -l src/*.ts` of git HEAD `5fe47a1` Actual measurement, 2026-11-03; see `docs/SBOM.md` §5 for the complete list, see §5 for module-level design `docs/cc/ADV-TDS-TOE-DESIGN.md`).

**External interface (TSF interface, fully enumerated)**:

| interface | Type | direction | Description |
|---|---|---|---|
| `/dsh-workplan/plans` | HTTP GET/HEAD | enter | Returns the current sessionplan JSON; non-GET/HEAD returns 405 |
| `/dsh-workplan/vendor/chart.umd.js` | HTTP GET/HEAD | enter | Returns the static file of the chart library fixed with the package; the path is a constant, if it is not GET/HEAD, 405 will be returned; **without `connection.requestRejection`** (public static resources, no user data, the risk has been declared in this file §9) |
| `dsh_workplan_dispatch` | Modeltool | Two-way | dispatchplan; rejected by guard in plan mode |
| `dsh_workplan_status` | Modeltool | Two-way | Read-only query progress |
| `dsh_workplan_update` | Modeltool | Two-way | Update subtask status, requires `expectedRevision` |
| `dsh_workplan_cancel` | Modeltool | Two-way | Cancelplan (or transfer responsibility to plan according to disposition=superseded) |
| `dsh_workplan_replan` | Modeltool | Two-way | Re-planning when requirements change (cancel/replace/add), old rows remain traceable |
| `dsh_workplan_followup` | Modeltool | Two-way | Reissue instructions to direct subsession only; non-direct subsession rejects |
| `dsh_workplan_escalate` | Modeltool | Two-way | subagent reports when encountering obstacles, subtask sets "waiting instructions" |
| `dsh_workplan_instruct` | Modeltool | Two-way | Only issue the main agent decision to the "pending instruction" line and resume execution. |
| `dsh_workplan_handoff` | Modeltool | Two-way | Cross-department requirement handling; only available for root session |
| `dsh_workplan_verify` | Modeltool | Two-way | subagent submits three phaseevidence in phase three for verification; phase one/two returns `PHASE_GATE` |
| `dsh_workplan_lessons` | Modeltool | read out | Read-only view of permanent lesson memory (list/search/stats); do not write plan status |
| `dsh_workplan_delegate` | Modeltool | Two-way | The third layer of department leaddispatch (2.3.9): `review` registers the combing product and division of labor table, `dispatch` derives a lower-level sub-child session; only the department lead sub-child session within the plan is available, if the combing is not registered, dispatch will be rejected, and the subordinate is the leaf layer (the fourth layer consists of host `maxDepth` Hard rejection) |

(1.9–2.0 adds 7 new tool (including 1.13.0’s three phase verifications and 2.0.1’s lesson memory) and replacement/replanning capabilities; see the complete enumeration of interface parameters and failure behaviors `docs/cc/ADV-FSP-FUNCTIONAL-SPEC.md`).

**Not included in TOE**: DSH ontology (identity authentication, session storage, model reasoning), Node.js runtime, operating system, browser.

**Capabilities required by TOE to run but not provided by itself**: Authentication and access control (provided by `connection.requestRejection` of DSH).

---

## 2. ASE_CCL — Conformity Claim

| Project | content |
|---|---|
| CC Compliance | **no claim** |
| Protective Profile (PP) Compliance | **Does not claim** compliance with any PP (including ISO/IEC 15408-5:2026 predefined PP) |
| Package compliance | **Not claimed** to conform to any EAL package; EAL1 is only a proposed target for future evaluation |
| method conformity | The structure and terminology of this article refer to ISO/IEC 15408-3:2026, but have not been evaluated by CEM |

**Why it’s written**: CC’s claims of conformity must be verified by the evaluator before they are established. Developers making "claims" without evaluation are tantamount to false statements. This ST therefore retains the structure and abandons the claim.

---

## 3. ASE_SPD — Definition of security issues

### 3.1 Threats

| No. | Threat | Attacker capability assumptions |
|---|---|---|
| **T-01 not read** | Requests that fail DSH authentication read session plan content | Can send HTTP request to the local port |
| **T-02 Data Leak** | plugin sends plan content/session information to a third party | Can induce plugin to initiate outbound requests |
| **T-03 injection and path crossing** | Construct the request to cause plugin to execute code or return an out-of-bounds file | Can construct any request path and method |
| **T-04 Status Tampering** | The non-main party proxy modifies the status of subtask, causing "Complete" to be distorted | Can call model tool or write concurrently |
| **T-05 Resource exhausted** | Extremely long plan or subproxy that never returns drags session to death | Able to construct an extremely large plan or let the child proxy hang |
| **T-06 Supply Chain Poisoning** | Third-party dependency was implanted with malicious code | Able to control a certain upstream package or its release channel |
| **T-07 False Completion Report** | subtask is not completed but is reported as completed, misleading the operation and maintenance personnel to make decisions | AI’s own hallucinations or overly optimistic self-reports |

> T-07 is the key threat that distinguishes this TOE from general tools: the "attacker" here is the model itself.

### 3.2 Assumptions

| No. | hypothesis | If not established |
|---|---|---|
| **A-01** | The running environment (DSH) performs identity authentication and access control for each HTTP request, and returns a rejection decision through `connection.requestRejection` | T-01 cannot be mitigated and reverse proxy authentication must be completed by the deployer |
| **A-02** | TOE is deployed on a trusted host and is oriented to trusted operators; multi-tenant isolation is not assumed | Scenarios shared by multiple people require additional isolation on the DSH side |
| **A-03** | Runs on supported Node.js (≥22) and supported browsers | Behavior may be abnormal |

### 3.3 Organizational Security Policies (OSPs)

| No. | Strategy | Reason |
|---|---|---|
| **P-01** | TOE **MUST NOT** actively send any data to external networks | The plan content includes task and code context, which is sensitive information. |
| **P-02** | TOE **should** remain zero runtime third party dependency | Reduce T-06 attack surface and facilitate auditing |
| **P-03** | Each status change of TOE **should** be traceable in the session record | Support the discovery and accountability of T-04 and T-07 |

---

## 4. ASE_OBJ — Security Target

### Security goals for 4.1 TOE

| No. | target | Respond to threats/strategies |
|---|---|---|
| **O-01 Access Controlled** | Only requests that pass environment authentication can obtain plan data | T-01, A-01 |
| **O-02 No outbound data flow** | The TOE code does not initiate any external network requests; the browser only requests from the same source | T-02, P-01 |
| **O-03 Input and methods are constrained** | The route is an exact match; non-GET/HEAD will always be 405; the static file path is hard-coded | T-03 |
| **O-04 Write Controlled** | Status writing needs to carry matching `expectedRevision`. If it does not match, it will fail. | T-04, P-03 |
| **O-05 Resources are bounded** | The response body exceeds 2.5 MB truncation, concurrency limit, user explicit Cancel; there is no hard limit for the execution time of the person in charge/expert | T-05 |
| **O-06 Supply Chain Minimization** | runtime zero dependency; the only third-party file is fixed with the package and the hash is recorded | T-06, P-02 |
| **O-07 progress can be verified** | The completion statement must be accompanied by evidence and acceptance grades; other than `structured` cannot be accepted directly. | T-07, P-03 |

### Security goals for the 4.2 environment

| No. | target | Responsible party |
|---|---|---|
| **OE-01 certified with authorization** | Make identity determination for each HTTP request and reject unauthorization requests | DSH |
| **OE-02 Session Complete Storage** | Ensure that session records are not silently rewritten by external parties | DSH |
| **OE-03 Transmission Protection** | If accessed across hosts, it will be provided by the deployer TLS | deployer |

---

## 5. ASE_ECD — extended definition of component

**This ST does not use any extended components. **

The All security function requirements are all taken from ISO/IEC 15408-2:2026 component has been defined; only the operations allowed by the standard (assignment, refinement, selection) are used for adaptation, and are marked one by one in §6.

---

## 6. ASE_REQ — Security Function Requirements

Total **5 functional requirement families / 8 component**. Each entry gives: standard component → assignment/refinement of this TOE → justification.

### 6.1 information flow control (FDP_IFC / FDP_IFF)

**FDP_IFC.1 subset information flow control**
TOE should enforce the following information flow control policy: * Protected plan data can only flow to the same origin, environment-authenticated HTTP response and browser panel. *
- Assignment: controlled subject = {hostruntime, browser panel}; controlled information = {plan data, subtask results, evidence}; controlled operation = {HTTP response, model tool returned}.
- Reason: Directly supports O-02 and counteracts T-02.

**FDP_IFF.1 Simple security attribute**
TOE should allow information flow based on the following attributes: request origin, method ∈ {GET, HEAD}, environment authentication passed.
- Scope of application: `/dsh-workplan/plans`。`/dsh-workplan/vendor/chart.umd.js` carrying protected plan data returns a fixed third-party library file that does not contain any session data. Its information flow attribute is "same source + method ∈ {GET, HEAD}" and does not contain authentication attributes (see §9 residual risk).
- Reason: Turn "who can see" into a decidable Boolean condition rather than a strategic slogan.

### 6.2 identification (FIA_UID)

**FIA_UID.1 recognition timing**
TOE The dependency environment should complete identification and obtain an allow/deny decision **before** performing any data return operations.
- Refinement: TOE does not implement the user library itself, but instead calls `connectionCtx.connection.requestRejection(req)` and terminates processing when it returns a rejection.
- Reason: O-01 + A-01; avoid reinventing the certification wheel.

### FMT_SMF / FMT_SMR)

**FMT_MOF.1 Management of security function behavior**
TOE should only allow the master proxy (Lead) to change the plan state through `dsh_workplan_dispatch / update / cancel`; read-only queries must not change the state.
**FMT_SMF.1 Security Management Function Specification**
TOE should provide: viewing plan, dispatchplan, updating subtask status and evidence, Cancelplan, a total of 4 management functions.
**FMT_SMR.1 Security Role**
Two roles should be distinguished for TOE: master proxy (writable) and browser observer (read-only, GET/HEAD only).
- Reason: O-04 + P-03, versus T-04.

### 6.4 audit (FAU_GEN)

**FAU_GEN.1 Audit data generation**
TOE should generate traceability records when the following events occur: plan is created, dispatch starts, subtask is completed (including verification and acceptance), dispatchCancel, status write is rejected by `STALE_WRITE`.
- Assignment: Record carrier = DSH session event and tool return value (TOE does not create another log file).
- Reason: P-03, supports T-04/T-07’s subsequent accountability.

### 6.5 TSF from test (FPT_TST)

**FPT_TST.1 TSF from test**
TOE should provide reproducible self-test, covering: plan model verification, dispatch and Cancel semantics, watchdog pure observation compatibility, old time record playback, failure recovery, version consistency, security response headers, source code level assertions of routing method constraints.

- Assignment: test suite = `npm run verify` (31 files / 188 items test, CI executed per commit).
- **Known gaps (recorded truthfully, not concealed)**: `route()` internal authentication branch (401/403), 405 branch and 2.5 MB truncation branch Currently **no** automated use cases for branch, only source code level assertions (`tests/security-headers.test.ts` Assert that hardening headers are registered, 405 and method restrictions for graph routing exist). Completing these use cases requires constructing the DSH `connection` stub, which is a to-do item rather than a completed item, so this section does not list "authentication branch, method restrictions, and response truncation" as covered.
- Reason: The reproducible evidence source of O-05 and O-07; corresponding to the self-test part of the ATE class.

---

## 7. ASE_TSS — TOE security function specifications (how to implement it)

| request | implementation position | Specific practices | Review order |
|---|---|---|---|
| FDP_IFC.1 / FDP_IFF.1 | `src/runtime.ts` `route()`、`src/host.ts` | Only 2 registered `exact` routing; both answers only GET/HEAD (the rest → 405); `/plans` response with `cache-control: no-store` | `grep -n "no-store" src/runtime.ts; grep -n "405" src/host.ts` |
| FDP_IFC.1 (no outbound) | Full warehouse | There is no network call except the browser origin `fetch('/dsh-workplan/plans')` | See §8 scan command |
| FIA_UID.1 | `src/runtime.ts` `route()` starts (only `/plans`） | First `await connectionCtx.connection.requestRejection(req)`, if rejected, return directly; chart routing is not called (public static resources) | `grep -n requestRejection src/runtime.ts src/host.ts` |
| FMT_MOF.1 / FMT_SMF.1 | `src/host.ts` tool registration | 4 tool; `update` forces `expectedRevision`, if not matched, returns `STALE_WRITE`; `dispatch` is rejected by guard in plan mode | `grep -n "expectedRevision" src/*.ts` |
| FMT_SMR.1 | Same as above + routing | The browser role can only be GET/HEAD; the write operation can only be done through the model tool | Same as FMT_MOF.1 |
| FAU_GEN.1 | session event + tool return value | Each dispatch/completion/Cancel/rejection event will fall into the session event, including the evidence field. | Read `dsh_workplan_status` return structure |
| FPT_TST.1 | `tests/` + `npm run verify` | 65 test files, 462 items (v1.12.0 baseline; 2026-11-03 real run 462/462 pass); CI is executed each time it is submitted | `npm run verify` |
| O-05 Resources are bounded | `src/runtime.ts`、`src/watchdog.ts` | Response > 2.5 MB truncated; responsible/expert execution without time limit, old time value does not arm timer; concurrency with explicit Cancel still limited | `grep -n "2_500_000" src/runtime.ts` |
| O-02/O-03 hardened head | `src/runtime.ts` `HARDENING_HEADERS` | `x-content-type-options: nosniff`、`referrer-policy: no-referrer` | `grep -n HARDENING_HEADERS src/runtime.ts` |
| P-02 zeroruntimedependency | `package.json` | `dependencies` is an empty object | `npm ls --omit=dev` |

**Why are these evidence "basic" enough**: EAL1 only requires "functional specification understandable + independent test passed" and does not require formal proof. The table above puts each security requirement into a single line of executable grep/command, allowing readers to check it themselves without trusting this article.

---

## 8. Review method (executable by anyone)

```bash
git clone https://github.com/abbaababa/dsh-workplan.git && cd dsh-workplan
npm ci
npm run verify # Expect: tests 188 / pass 188 / fail 0

# No danger API
grep -RInE "child_process|execSync|eval\(|new Function|writeFileSync|appendFileSync|mkdirSync|https?\.request" src || echo "0 hits (expected)"

# No outbound requests (the only hit should be the browser same-origin fetch)
grep -RIn "fetch(" src

# Authentication, hardened header, truncation, optimistic locking
grep -n "requestRejection\|HARDENING_HEADERS\|2_500_000\|expectedRevision" src/runtime.ts src/host.ts
```

---

## 9. Boundaries of declarations

1. This ST is a **draft** and has not been reviewed by the evaluator and does not constitute any conclusion of compliance.
2. §6's SFR is optional and is used to write implementation constraints as checkable terms; it is not a declaration of conformity to any PP.
3. The "how to implement it" of §7 only covers the requirements listed in this article, and does not cover the security attributes of DSH ontology, Node.js, and OS.
4. When it is found that this document is inconsistent with the implementation, **the implementation and testing shall prevail** and reported through the `SECURITY.md` channel - this itself is also the application of T-07 (false completion) on this project.
5. **Declared Residual Risk R-07**: `/dsh-workplan/vendor/chart.umd.js` does not call `connection.requestRejection`, anyone with a connection to the DSH port can read this fixed file (Chart.js 4.6.1, MIT, 210078 bytes, sha256 see `docs/SBOM.md`). It does not contain any session data, and reading it does not reveal any user information; its existence itself does not constitute a secret. If your deployment requires "any response must be authenticated first", please uniformly intercept `/dsh-workplan/*`。 on the front reverse proxy
6. **Declared test Gap**: Authentication rejection for `route()` branch, 405 branch, response truncation branch without branch automated use case (see §6.5). These behaviors are currently supported by code reading and source-level assertions, not by test; supplementary testing requires constructing the DSH `connection` stub.

---

## 10. v1.12.0 Supplement: Security statement and judgment of new functions (T5 Refresh, 2026-11-03)

### 10.1 Added/written SFR statement (corresponding to gap G-26/27/28/29/30/31/32)

| SFR (refined) | statement | Implemented with regressiontest |
|---|---|---|
| FAU_GEN.1 (audit traces, adult culture) | Each dispatch/status writeback/Cancel/replacement/rejection will generate a session trace containing the evidence field, which will be persisted in the session record and can be read-only reviewed by `dsh_workplan_status` and panel | runtime state machine + evidence contract; `tests/workplan-evidence-contract.test.ts`, `tests/plan-anchor.test.ts` |
| FDP_ACF.1 (access control, adult culture) | TOE itself does not add any unauthorized write paths: all write operations are executed through the host file sandbox (DSH file policy); subagent permission is solidified when started | `tests/workplan-presented-write-guard.test.ts`、`tests/session-reference-safety.test.ts` |
| FIA (identification): environmental assumptions | TOE is not authenticated, dependencyhost has been authenticated (A-01); no self-established account system is required | See §6.2 (FIA_UID.1 refinement) and `docs/cc/AGD-OPS-SECURE-OPERATION.md` §4 |
| FMT_MOF.1 (security management role table, adult culture) | Role: User (read panel/Cancel), main agent (All 9 tool, delivered to gate holder), subagent (only escalate/update own line); only root session can use `handoff`, only "to be instructed" line can be restored by `instruct` | `tests/workplan-status-lock.test.ts`、`tests/workplan-team-brief.test.ts` |
| FPT_SEP.1 (domain isolation, adult culture) | subagent runs in an independent session/independent working directory; cross-session references are rejected by verification | `tests/session-reference-safety.test.ts`、`docs/cc/ADV-TDS-TOE-DESIGN.md` §2 |
| FTA_SSL.4 (session terminated, adult culture) | department lead and expert execute **No total duration, single shot, idle or no receipt hard deadline**; old configuration/old deadline read-only replay, no timer rearming. Planner and local transport health protection do not apply to the execution role; users can explicitly Cancel. | `src/host.ts` (prompt and schema), `src/runtime.ts` (no execution timer), `tests/no-fixed-deadline-semantics.test.ts`, `tests/expert-time-mechanism-2-3-0.test.ts` |
| FRU_FLT.2 (fault-tolerant, adult culture) | Real error/user Cancel → product placement + resumption; execution will not be automatically judged as blocked due to time consuming; demand changes → replan old rows can be retained and traced | `tests/auto-resume-policy.test.ts`、`tests/workplan-auto-retry.test.ts`、`tests/no-fixed-deadline-semantics.test.ts` |

### 10.2 ACO judgment (corresponding to gap G-25)

TOE is **not** a cascade development against any evaluated component (certified product): npm has zero dependencies on runtimedependency, and only ships with third parties Chart.js 4.6.1 (does not claim any evaluation status, see SBOM §3). Therefore, ACO_DEV/ACO_REL/ACO_COR is judged as **N/A**, and there is no cascade declaration obligation.

### 10.3 ADV documentation chain (corresponding to gap G-07/08/09/10)

Starting from v1.12.0, this ST is supported by the following supporting packages documentation (all are public self-evaluations):
- Functional specification (ADV_FSP.1 alignment): `docs/cc/ADV-FSP-FUNCTIONAL-SPEC.md`
- TOE design (ADV_TDS.1 alignment, with security domain isolation G-07): `docs/cc/ADV-TDS-TOE-DESIGN.md`
- configuration management plan (ALC_CMC/CMS/DVS/LCD): `docs/cc/CM-PLAN.md`
- test covering matrix (ATE_COV/DPT/FUN): `docs/cc/TEST-COVERAGE-MATRIX.md`
- Security operation and install verification (AGD_OPS/PRE.1): `docs/cc/AGD-OPS-SECURE-OPERATION.md`

### 10.4 version caliber statement (corresponding to the gap G-00, use the true caliber at both ends)

The structure of this ST is based on **ISO/IEC 15408-1/-2/-3:2026**; the currently accepted version of the certification system is CC:2022. The claim of the version account is ultimately subject to online confirmation on the official catalog page (as of 2026-11-03, it failed to be reviewed twice online and was truthfully registered as "unverified").

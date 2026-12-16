# dsh-workplan Compliance self-assessment report for ISO/IEC 15408:2026

**Self-Assessment Report against ISO/IEC 15408:2026**

| Project | content |
|---|---|
| Evaluation object (TOE) | dsh-workplan plugin v1.8.1 (**This article is the evaluation record at the time point of 1.8.1, the original text will be retained without changing the history; v1.12.0 documentation link Refresh see the end of the article §11**) |
| Assessment nature | **Public self-assessment, not CC certification** |
| According to standards | ISO/IEC 15408-1/-2/-3/-4/-5:2026；ISO/IEC 18045:2026（CEM） |
| Report date | 2026-10-30 |
| reporter | Project maintainer (abbaababa) |
| Conclusion summary | **Does not claim to have passed CC; Complete category-by-category self-evaluation according to the 15408-3 structure, identify 8 gaps, 1.8.x repaired 7 items, and the reasons for the remaining items have been listed** |
| Version time difference reminder | ISO/IEC 15408:2026 is already the current international standard, but various certification systems (JISEC / NASK / EU CC) are still accepting **CC:2022 Release 1** as of 2026. This article refers to the structure of the 2026 version, and the real evaluation must be carried out according to the version required by the acceptor. |

---

## 0. Read in one page (for non-technical readers)

**What is Common Criteria (CC)? **
It is an international standard (number ISO/IEC 15408), used to answer a question: "What can a software do in terms of security, and why should people believe it?"

**The most important sentence: The software cannot declare "I passed CC" by itself. **
The rules of CC are a tripartite division of labor: the person who writes the code submits materials (Security Target, security target) → the independent laboratory tests according to ISO/IEC 18045 → the national certification agency issues a certificate. **There is no "passing" without a certificate**. Anyone who says "completely satisfied" is telling lies. This plugin does not have a certificate, so this article will not write "passed" or "fully satisfied" from beginning to end.

**So what did we do? **
Make the set of materials required by CC according to a standard structure, make them public, and be able to be reviewed by anyone:

| what we do | Corresponds to things in CC | File |
|---|---|---|
| Write clearly what this plugin protects, who it protects against, and where its boundaries are. | Security Goal ST | [SECURITY-TARGET.md](SECURITY-TARGET.md) |
| List attack surfaces, threats, and existing countermeasures | Vulnerability assessment AVA | [AVA-VULNERABILITY-ANALYSIS.md](AVA-VULNERABILITY-ANALYSIS.md) |
| List all third parties component and license | Life cycle ALC | [../SBOM.md](../SBOM.md) |
| Fill in missing security response headers | implement repair | `src/runtime.ts` |
| Public vulnerability reporting channels and time limits | life cycle/response | [../../SECURITY.md](../../SECURITY.md) |
| 188 items of automation test can be rerun with one click | test ATE | `npm run verify` |

**Conclusion (three sentences)**:
1. **Engineering practices** for plugins are already close to the material requirements for CC minimum level EAL1;
2. However, the certification itself requires external laboratories and costs, which cannot be solved by changing the code;
3. Therefore, we publicly self-certify the "self-certifying" items and clearly spell out the "unself-certifying items" one by one - **This is the most honest usage of "international standards"**.

---

## 1. review based on verification with version

### 1.1 version verification results

| Standard | version | Description |
|---|---|---|
| ISO/IEC 15408-1 | **2026** | Introduction and general model (terminology, assessment objects, assurance levels) |
| ISO/IEC 15408-2 | **2026** | Security function component (SFR) |
| ISO/IEC 15408-3 | **2026** | Security Guaranteecomponent (SAR) |
| ISO/IEC 15408-4 | **2026** | Assessment methods and activity framework |
| ISO/IEC 15408-5 | **2026** | Predefined protection profile (PP) |
| ISO/IEC 18045 | **2026** | Evaluation method (CEM), the laboratory shall follow this |

**Why not the 2022 version? ** From May to June 2026, ISO/IEC has replaced the 2026 version of the entire release 15408 series, replacing the 2022 version (CC: 2022 Release 1). The directory pages of many national member bodies are clearly marked "Replaced standards ISO/IEC 15408-2:2022".

**version and structure verification source** (publicly available):
- ISO/IEC 15408-3:2026 Table of contents (DIN release, including chapter structure): <https://www.din.de/de/mitwirken/normenausschuesse/nia/veroeffentlichungen/wdc-beuth:din21:402972060/toc-3703455/download>
- This directory confirms version 2026 ASE Class family structure: `ASE_INT`(9.2), `ASE_CCL`(9.3), `ASE_SPD`(9.4), `ASE_OBJ`(9.5), `ASE_ECD`(9.6), `ASE_REQ`(9.7), `ASE_COMP`(9.9.4); `ADV_FSP` Located at 10.3, the composite class `ACO_REL` is located at 15.4.
- CC:2022 Part 5 (EAL and component tables, IPA mirror): <https://www.ipa.go.jp/security/jisec/about/cdk3vs000000240h-att/CC2022PART5R1.pdf>

### 1.2 Known limitations of censorship (must be stated)

1. `www.commoncriteriaportal.org` returns **HTTP 403** on this machine, and the portal text cannot be read directly; the family/component number of this article is based on the official release directory (listed above). If there are slight adjustments to the 2026 official text, the official text shall prevail.
2. This article is not an evaluator's report (ETR), does not contain laboratory conclusions, does not contain penetration test, and does not contain a certificate number.
3. The scope of review is **publicly visible All materials**: source code, test, CI, documentation, release records.

---

## 2. Definition of evaluation object (TOE)

**TOE = dsh-workplan The part of plugin that runs in the DSH Web process**, specifically including:

| composition | File | function |
|---|---|---|
| hostruntime | `src/runtime.ts` (line 2384) | plan generation, dispatch, watchdog, HTTP routing, authentication |
| Host plugin entrance | `src/host.ts` | Register 2 items HTTP routing, 4 models tool, configuration schema |
| Browserpanel | `src/client.ts` (line 2881) → `client.js` | Render planpanel (source pull `/dsh-workplan/plans`） |
| plan model | `src/plan.ts` (line 2158) | plan structure, verification, derived statistics |
| watchdog | `src/watchdog.ts` (line 207) | Subproxy timeout and budget monitoring |
| type declaration | `src/globals.d.ts` | Type supplement of host API |
| Included third-party files | `vendor/chart.umd.js` | Chart.js 4.6.1 (MIT), local distribution, do not go CDN |

**Not in TOE** (belongs to the running environment, that is, "environment" in the CC context):
- DSH ontology and model services (identity authentication, session storage, model reasoning);
- Node.js runtime and operating system;
- The user's browser.

**TOE security boundary**: plugin code in the process + 2 HTTP routing and 4 models tool that it exposes to the outside world.
- `GET/HEAD /dsh-workplan/plans`
- `GET/HEAD /dsh-workplan/vendor/chart.umd.js`
- `dsh_workplan_dispatch` / `dsh_workplan_status` / `dsh_workplan_update` / `dsh_workplan_cancel`

---

## 3. Core conclusion: Why "complete satisfaction" cannot be claimed

CC compliance has three **indispensable** hard prerequisites:

| # | Premise | This plugin status | Can it be solved by changing the code? |
|---|---|---|---|
| 1 | A **Security Target** that conforms to the ASE structure and declares compliance | **There is a draft** (this repository `docs/cc/SECURITY-TARGET.md`), but it clearly states "no conformance claim" | Part of it is OK (documentation), but the statement itself needs to be endorsed by the evaluator |
| 2 | Evaluation completed and issued by **accredited laboratory** ISO/IEC 18045 ETR | **None** | ❌ Can’t |
| 3 | Certificate issued by **national/regional certification system** (such as CCRA member system) | **None** | ❌ Can’t |

Therefore, any statement that "this plug-in fully meets ISO/IEC 15408" is an untrue statement. This project refuses to write this.
What this report can undertake is the preparation of materials for item 1, and the quantification, disclosure, and reviewability of the gaps between items 2 and 3.

> In a word: Compliance is not an adjective, it is a chain. We lay out each link of the chain and say which link is missing. **

---

## 4. Press ISO/IEC 15408-3:2026 to ensure class-by-class determination.

Judgment caliber: ✅ Materials are complete and can be reviewed ｜ 🟡 Partially available, with clear gaps ｜ ❌ Missing ｜ ➖ Not applicable

| Guarantee class | What does this class prove? | Current status of this plugin | Judgment | evidence / gap |
|---|---|---|---|---|
| **ASE** Security Goal Assessment | Is ST self-consistent, measurable, and conflict-free? | The ST draft has been written according to the INT/CCL/SPD/OBJ/ECD/REQ/TSS structure, and explicitly stated "no compliance claims" | 🟡 | `docs/cc/SECURITY-TARGET.md`; Gap: Not reviewed by an independent evaluator, not covered ASE_COMP (non-combination product) |
| **ADV** Development | Whether the design is completely and correctly described to implementation | The All source code is public (5 TS modules + 1 type declaration, 8044 lines in total); the TSF interface is only 2 routing + 4 tool, which can be enumerated | 🟡 | Gap: No independent "Functional Specification (ADV_FSP)"documentation and "Implementation Representation (ADV_TDS)"documentation; Sections 2 and 5 of this report are minimal replacements |
| **AGD** Instructionaldocumentation | Can users/administrators deploy and use it correctly and securely? | README (Chinese and English), SECURITY.md deployment suggestions, FAQ | ✅ | `README.md`, `README.md`, `SECURITY.md`; including "We do not do/do not claim" list |
| **ALC** Lifecycle support | Is the development and delivery process controlled and traceable? | git full history (13 commits), CI (`npm ci` → `npm run verify` → build product consistency check), version five places synchronization test | 🟡 | Gap: No formal "configuration management plan" documentation, no reproducible build certificate |
| **ATE** test | Has the functionality been independently verified? | 31 test files / **188 items test**All passed, `npm run verify` can be re-run with one click, CI is executed every time it is submitted | 🟡 | Existing automated test and failed path coverage; gap: no laboratory independent test (ATE_IND.1), no formal test coverage matrix |
| **AVA** Vulnerability Assessment | Are there vulnerabilities that can be exploited? | 7 threat models, attack surface enumeration, source code signature scanning (danger API 0 hits), zero runtimedependency | 🟡 | `docs/cc/AVA-VULNERABILITY-ANALYSIS.md`; Gap: No third-party penetration test |
| **ACO** combination | dependency and trust transfer between combined products | plugin is not a combination product (no underlying layer TOE dependency) | ➖ | Not applicable |
| **AMA** Guaranteed Maintenance | How to maintain your guarantee after publishing | There are CHANGELOG, semantic version, npm `latest`, vulnerability response time limit | 🟡 | Gap: No official AMA plandocumentation (CC's AMA class is usually only required in guaranteed maintenance scenarios) |

**Category-by-category summary**: ✅ Category 1 ｜ 🟡 Category 6 ｜ ➖ Category 1 ｜ ❌ Category 0.
No category is "completely missing", and no category can be called "passed."

---

## 5. EAL1 readiness matrix (minimum assurance level)

EAL1 = "Function test" level, which is the lowest level in CC and the only level that is realistically accessible to small tool.
The following table evaluates each of the 14 guarantees component usually contains.

| component | Meaning (in vernacular) | Status | evidence | What's missing |
|---|---|---|---|---|
| ASE_INT.1 | Explain clearly what this product is | ✅ | Section 2 of this report, Draft ST §1 | — |
| ASE_CCL.1 | Explain clearly "what standards it meets" | 🟡 | ST draft §2 explicitly writes "no conformance claim" - **Honest, but not the conformance claim the evaluator wants** | When doing the evaluation, you must select a PP or indicate that it is not targeted at any PP, and it must be approved by the evaluator. |
| ASE_SPD.1 | Tell me who to guard against and what to guard against | ✅ | ST Draft §3 (7 Threats / 3 Hypotheses / 3 Organizational Strategies) | — |
| ASE_OBJ.1 | State security goals clearly | ✅ | ST draft §4 | — |
| ASE_ECD.1 | If there are custom requirements, define them | ✅ | ST draft §5 (states that extension component is not used) | — |
| ASE_REQ.1 | Explain what safety requirements have been adopted | ✅ | ST draft §6 (5 feature request families / 8 component + justification) | — |
| ASE_TSS.1 | Explain clearly "how to achieve it" | ✅ | ST draft §7 (mapping to files and behaviors item by item) | — |
| ADV_FSP.1 | Have basic functional specifications | 🟡 | The routing/tool interface has been fully enumerated (§2, §5 in this report) | Lack of an independent interface specification documentation |
| AGD_OPE.1 | Has user guide | ✅ | README Chinese and English bilingual, panel instruction manual | — |
| AGD_PRE.1 | There is install/preparation guide | ✅ | README install chapter, SECURITY.md deployment suggestions | — |
| ALC_CMC.1 | There is version identification and unique identification | ✅ | `package.json` version synchronizes test, npm release records, git tag in five places | — |
| ALC_CMS.1 | There is a list of configuration items | ✅ | `docs/SBOM.md` + `package-lock.json` + file list | Formal evaluation proposal supplement CM plan |
| ATE_IND.1 | independenttest | ❌ | This warehouse has 188 items of automationtest, but it is not an independent laboratorytest** | Requires external laboratory |
| AVA_VAN.1 | Basic Vulnerability Analysis | 🟡 | AVA documentation + threat model | It is recommended that third parties penetrate test |

**Total readiness**: ✅ 10 items ｜ 🟡 3 items (ASE_CCL.1 has no compliance claim, ADV_FSP.1 lacks independent interface specifications, AVA_VAN.1 lacks third-party assessment) ｜ ❌ 1 item (ATE_IND.1 independent test).

> Note: **"Ready" ≠"Passed"**. The above table illustrates "the materials are all available", not "the laboratory test has not been tested".

---

## 6. Gap repaired in this round (v1.8.0 / v1.8.1)

| No. | gap | Severity | Repair | Verify |
|---|---|---|---|---|
| D-01 | The response lacks `x-content-type-options: nosniff` and `referrer-policy: no-referrer`, and there is a theoretical risk that the browser will parse the response as another type. | in | `src/runtime.ts` adds new frozen constants `HARDENING_HEADERS` and `applyHardeningHeaders()`; both `route()` and chart routing are called | `tests/security-headers.test.ts` (5 items) + all 188 items passed |
| D-02 | There is no public, verifiable vulnerability reporting channel and response time limit | in | Added root directory `SECURITY.md`: private reporting entry, time commitment, attack surface, 7 threat models, deployment recommendations, "do not do/do not declare" list | File exists + README link |
| D-03 | There is no security goal that conforms to the ASE structure and cannot answer "what exactly do you protect?" | high | Added `docs/cc/SECURITY-TARGET.md` (organized by the 7 ASE families in the 2026 version) | Consistent with this report §4/§5 cross-reference (xref) |
| D-04 | No dependency with supply chain list | in | Added `docs/SBOM.md` (runtime 0 dependency + 3 development dependency + 1 vendored files, including sha256) | Consistent with `package.json`, `package-lock.json` |

After fix regression: `npm run verify` → **188 tests / 188 pass / 0 fail** (2026-10-30, Node see CI configuration).

### 6.1 v1.8.1: Change "documentation sounds nice" to "documentation is consistent with the implementation"

After v1.8.0 was released, an independent review found three inconsistencies between documentation and its implementation. They do not affect the functionality, but **a documentation that talks about security saying the wrong thing is worse than no documentation at all**, so a patch version correction is issued separately, and a record is left:

| No. | gap | Correction |
|---|---|---|
| D-05 | `SECURITY.md` / `SECURITY-TARGET.md` calls the chart library routing "same as authentication", but does not actually call `requestRejection` | documentation changed to clearly state "No authentication: public static resources, no user data, only answer GET/HEAD"; at the same time, add GET/HEAD method restrictions (not GET/HEAD → 405) and HEAD to routing No response body processing, and add test to fix this behavior |
| D-06 | `SECURITY-TARGET.md` claims that the self-test covers "authentication branch, method restrictions, response truncation" | Change to list the covered items truthfully and indicate the gaps: 401/403, 405, 2.5 MB truncation of `route()`. Currently, there are only source code level assertions and no use cases for branch. |
| D-07 | The EAL1 matrix determines `ASE_CCL.1` as ✅ (contradictory to "Conformance claim: NONE" at the beginning of ST) | Changed to 🟡; total readiness changed from 11 items to **10 items** |

---

## 7. Gaps not fixed and why (honest list)

| No. | gap | Why not repair it? | influence |
|---|---|---|---|
| N-01 | No CC certificate | Requires accredited laboratory evaluation + certification by certification body + cost and cycle, non-code can be solved | Cannot declare "passed/completely satisfied" externally |
| N-07 | The certification system is still using the 2022 version | As of 2026, JISEC, NASK and EU CC certificates still require **CC/CEM:2022 Release 1** (including errata v1.2); the 2026 version of ISO has not been widely adopted by various certification systems. | This article refers to the structure of the 2026 version of ISO, but **any real evaluation will be accepted according to the 2022 version first**; this is the time difference between the standard version and the certification practice, not the defect of this plug-in |
| N-02 | No independent laboratory test (ATE_IND.1) | Same as above | testThe conclusion is only for self-test |
| N-03 | No third-party penetration test (AVA_VAN.1 depth part) | An external security team is required and there is no budget for this project | Vulnerability analysis as self-assessment |
| N-04 | Informal/semi-formal functional specification (ADV_FSP full version) | The 8,000-line plugin is overinvested; the used interface enumeration + source code public replacement | Material strength is below official EAL1 requirements |
| N-05 | No multi-tenant isolation, no independent audit log service | **Design boundary**: plugin runs within the DSH session, and authentication and auditing are undertaken by DSH | Scenes shared by multiple people must dependency DSH side configuration |

**These five items will not disappear because of versionupgrade**. They are written here so that everyone who reads the words "international standards" can immediately see where the boundaries are.

---

## 8. If you want to actually get the certificate: EAL1 road map (for reference)

| phase | what to do | who does | Common cycles (industry range, non-quotation) |
|---|---|---|---|
| 0 | Complete ST (change "no conformance claim" in the draft article to an actual claim) | Developer | 2–4 weeks |
| 1 | Supplement ADV_FSP/ADV_TDS documentation, CM plan | Developer | 2–6 weeks |
| 2 | Select a laboratory, sign a contract, and submit TOE and evidence pack | Developer + Lab | 2–4 weeks |
| 3 | Lab execution ATE_IND.1 and AVA_VAN.1 | laboratory | 4–12 weeks |
| 4 | Certification body review and certification | certification body | 4–12 weeks |
| 5 | Certificate maintenance (AMA) | Developer | continue |

The cycle and cost vary greatly depending on the national system (CCRA / EUCC / JISEC, etc.). This article does not give specific figures to avoid misleading.

---

## 9. evidenceindex

| evidence | location | Review method |
|---|---|---|
| Security Objectives (ST Draft) | `docs/cc/SECURITY-TARGET.md` | Read, compare §4 |
| vulnerability analysis | `docs/cc/AVA-VULNERABILITY-ANALYSIS.md` | Read + run §10 command |
| dependencyList | `docs/SBOM.md` | Compare with `package.json` |
| Security Policy and Disclosure Channels | `SECURITY.md` | read |
| Hardened response header implementation | `src/runtime.ts`（`HARDENING_HEADERS`） | `grep -n HARDENING_HEADERS src/runtime.ts` |
| Hardened response header test | `tests/security-headers.test.ts` | `npm run verify` |
| Full amount test results | Terminal output | `npm run verify` |
| CI pipeline | `.github/workflows/verify.yml` | Read + GitHub Actions running record |
| version consistency | `tests/version-sync.test.ts` | `npm run verify` |
| releaseRecord | npm `dsh-workplan`、GitHub Releases | `npm view dsh-workplan version` |

---

## 10. Reproduction method (anyone can run)

```bash
# 1) Get code
git clone https://github.com/abbaababa/dsh-workplan.git
cd dsh-workplan

# 2) Install dependency (only develop dependency)
npm ci

# 3) One-click rerun: type check + build + Alltest
npm run verify
# Expect to see last: tests 188 / pass 188 / fail 0

# 4) Review the item "No danger API"
grep -RInE "child_process|execSync|eval\(|new Function|writeFileSync|appendFileSync|mkdirSync|https?\.request" src || echo "0 hits (expected)"

# 5) Review hardened response headers
grep -n "x-content-type-options" src/runtime.ts
```

---

## 11. Disclaimers and Limitations

1. This report is a **developer’s self-assessment**, not an evaluator’s report (ETR), and does not constitute any certification conclusion.
2. "✅/🟡/❌" in the article only means **material completeness**, but does not mean that the safety has been verified by a third party.
3. The 2026 version of the standard shall prevail; if the official text is revised, the official text shall prevail, and this report will be accompanied by release notes.
4. This report does not constitute a promise of immunity against any specific attack; please report vulnerabilities through the `SECURITY.md` channel.
5. **This project will not and should not use "passed ISO/IEC 15408" as a marketing word** - unless you really get the certificate in the future, then the certificate number will be written on this line.

---

*End of report. Either conclusion may be reviewed by 5 orders in Section 10. *

---

## 11. v1.12.0 documentation chain Refresh record (2026-11-03, T5 completed; corresponding to T3 gap G-01/02/06/08/09/11/12/13/14/17/20/21/24/26~32)

The text of this report (§0–§10) is the historical evaluation record at the time point of **v1.8.1 and shall be retained without modification**. v1.12.0 of Refresh incrementally:

### 11.1 Number correction (subject to actual measurement)
| item | Historical value (1.8.x) | v1.12.0 actual measurement (git HEAD `5fe47a1`, 2026-11-03) |
|---|---|---|
| test | 31 documents / 188 items | **65 files / 462 items** (`npm test` running 462/462 pass / 0 fail; CHANGELOG once wrote 459 and expired) |
| own code | 5 modules / 8044 lines | **12 files (11 modules + type declarations) / 17,430 lines** (`wc -l src/*.ts`) |
| Modeltool | 4 | **9** (see `docs/cc/ADV-FSP-FUNCTIONAL-SPEC.md` for full enumeration) |
| SECURITY.md support table | 1.8.x | 1.12.x (already Refresh) |

### 11.2 Added independent written document documentation (filling the R3 root cause gap)
| documentation | Alignment categories | fill the gap |
|---|---|---|
| `docs/cc/ADV-FSP-FUNCTIONAL-SPEC.md` | ADV_FSP.1 | G-08 |
| `docs/cc/ADV-TDS-TOE-DESIGN.md` (including security domain isolation documentation) | ADV_TDS.1 / ADV_ARC | G-07/G-09/G-10 |
| `docs/cc/CM-PLAN.md` | ALC_CMC/CMS/DVS/LCD/TAT | G-13/G-16/G-18/G-19 |
| `docs/cc/TEST-COVERAGE-MATRIX.md` (SFR↔test mapping + layering) | ATE_COV/DPT/FUN | G-20/G-21/G-22 |
| `docs/cc/AGD-OPS-SECURE-OPERATION.md` (pre-installation verification + safety operation) | AGD_OPS.1/AGD_PRE.1 | G-11/G-12/G-31 |

### 11.3 Refresh the existing documentation in place
- `docs/cc/SECURITY-TARGET.md` → rev 2 (TOE 1.12.0, 9 tool, new §10 SFR culture and ACO N/A determination).
- `docs/cc/AVA-VULNERABILITY-ANALYSIS.md` → Added §8 (5 new tool entries are included in the attack surface).
- `docs/SBOM.md` → v1.12.0 (code/test numeric recalculation).
- `SECURITY.md` → Support version table update to 1.12.x.

### 11.4 caliber (unchanged)
This plugin is still a **public self-evaluation** and does not claim CC certification; the inherent residue remains unchanged: ATE_IND.1 (laboratory independent test), AVA_VAN.2+ (higher attack potential assessment) requires external laboratories and is disclosed truthfully. The version caliber continues: the structure refers to **ISO/IEC 15408:2026**, the certification system currently accepts **CC:2022**; the online secondary confirmation of the latest version number of CC has not been completed as of 2026-11-03 (web_search continues 503), truthfully registered as "unverified", submit to main agent for review (G-00).

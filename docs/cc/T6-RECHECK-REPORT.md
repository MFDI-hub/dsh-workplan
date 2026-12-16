# T6 · dsh-workplan CC compliance review report after repair

Date: 2026-11-03 | Execution: Quality Verification Department T6 (Compliance Officer) | Working Directory: /Users/open/Documents/Stocks
Recheck object: `plugins/dsh-workplan/` (HEAD `5fe47a1` + T4/T5 uncommitted changes, v1.12.0)
Input: T2 clause list (compliance/T2_CC2022_clause-baseline-list.md), T3 gap report (compliance/T3_CC_gap-diagnosis-report.md), T4 repair record, T5 completion report
Nature: Public self-assessment review; does not claim CC certification; ATE_IND.1 / AVA_VAN.2+ are inherent residues (truthfully disclosed).

## 0. Re-examination method (independent evidence, not paraphrased)

In this round, T6 independently runs the following commands (not quoted from T3/T4/T5 readme):

- **R-01** `npm test --silent` → `tests 470
- **R-02** `node scripts/compute-release-sha256.mjs <tgz>` is byte-for-byte consistent with `shasum -a 256 <tgz>` → `3b180810336030740560a8bfb249eb44b809a4fda608bc43ce28a7190e10af1b` (consistent with the T4 reported value).
- **R-03** Source code `grep "name: 'dsh_workplan_"` → 9 tool, consistent with `tests/fixtures/tool-surface.json` (version 1.12.0, tools 9 / routes 2 / events 2).
- **R-04** T5 adds 5 new copies of documentation that exist and are not empty (ADV-FSP 44 lines / ADV-TDS 54 / CM-PLAN 45 / covering matrix 40 / AGD-OPS 70).
- **R-05** The SECURITY.md support table already contains 1.12.x; ST/SBOM/evaluation reports all have 1.12.0 Refresh records and version anchors.
- **R-06** AVA documentation adds new attack surface entries AS-6~AS-10, covering replan/supersede/followup/instruct/escalate new tool entry.
- **R-07** G-00 online review (newly completed in this round): web_search confirmed that [ISO/IEC 15408-1:2026 has been included in the ISO official catalog ](https://www.iso.org/fr/standard/15408-1?browse=tc), [NSAI store is on sale 15408-1:2026](https://shop.standards.ie/en-ie/standards/iso-iec-15408-1-2026-613811_saig_iso_iso_4017051/), [BSI Certification system acceptance version is still CC:2022](https://www.bsi.bund.de/EN/Themen/Unternehmen-und-Organisationen/Standards-und-Zertifizierung/Zertifizierung-und-Anerkennung/Zertifizierung-von-Produkten/Zertifizierung-nach-CC/IT-Sicherheitskriterien/CommonCriteria_2022_CCRA/commoncriteria_2022_CCRA.html) → plugin existing caliber "Align 15408:2026 structure / certification system current acceptance CC:2022" **Both ends are supported by official sources, G-00 Off**.

## 1. Re-examination conclusion (give a sentence first)

Among the 33 gaps in T3: **28 have been passed (passed), 2 have been judged N/A to be maintained according to T3/T5, and 3 are inherent residuals or early implementation**. No newly discovered code-type gaps; only 1 **numeric-level slight difference** (see §3 M-1), which does not constitute a clause-level gap. Promotional copy (T7) can quote the §2 All "passed" item, but the residual disclosure and "no claim of CC certification" restrictions must be retained.

## 2. Recheck results one by one (backfill T3 numbers G-00~G-32)

Judgment: ✅ Pass / 🔁 Maintain (N/A or inherent residual) / ⏳ Pending release execution.

| # | Terms | T3 judgment | Re-inspection judgment | Recheck evidence |
|---|---|---|---|---|
| G-00 | CC version caliber | To be confirmed | **✅Passed (Off this round)** | R-07: 2026 structure and 2022 acceptance criteria are supported by official sources |
| G-01 | ASE-INT.1 ST introduced | partially satisfied | **✅Passed** | R-05：SECURITY-TARGET rev2，TOE=1.12.0（L3/L20） |
| G-02 | ASE-CCL.1 Conformity Statement | partially satisfied | **✅Passed** | ST rev2 reserved NONE declaration + EAL1 route; version follows TOE Refresh |
| G-03 | ASE-SPD.1 | satisfy | **✅Passed** | ST rev2 with versionRefresh (R-05) |
| G-04 | ASE-OBJ.1 | satisfy | **✅Passed** | Same as above |
| G-05 | ASE-ECD.1 | N/A | 🔁Maintain | ST clearly has no extension component; N/A judgment is established |
| G-06 | ASE-REQ.1 | partially satisfied | **✅Passed** | ST adds §10 SFR into culture (1.9–1.12 new function) + ACO N/A judgment |
| G-07 | ADV-ARC.1 | partially satisfied | **✅Passed** | ADV-TDS + ST security domain descriptions are documented; security domain test is listed (R-04/R-01) |
| G-08 | ADV-FSP | dissatisfied | **✅Passed** | R-04: independent ADV-FSP-FUNCTIONAL-SPEC.md documented; R-03: interface fact source tool-surface.json is consistent with the source code 9 tool, and has tool-surface-inventory 4 regression anti-drift (included in R-01) |
| G-09 | ADV-TDS | dissatisfied | **✅Passed** | R-04: ADV-TDS-TOE-DESIGN.md documented and mapped to TSF |
| G-10 | ADV-IMP | partially satisfied | **✅Passed** | TDS contains source code ↔ design mapping; build-artifacts/version-sync regression in R-01 all green |
| G-11 | AGD-OPS.1 | partially satisfied | **✅Passed** | R-04: AGD-OPS-SECURE-OPERATION.md includes safety operation/alarm/uninstall chapters; SECURITY.md supports table 1.12.x (R-05) |
| G-12 | AGD-PRE.1 | partially satisfied | **✅Pass (user side)** | R-04: AGD-OPS §1 two-step verification before installation (including sha256, if inconsistent, stop installation); release side value returns to G-15 |
| G-13 | ALC-CMC | partially satisfied | **✅Passed** | R-04: CM-PLAN.md documented (configuration item range + version identification) |
| G-14 | ALC-CMS | partially satisfied | **✅Passed** | SBOM Refresh to 1.12.0; 12 files are consistent with actual measurement (R-05); for the number of lines, see §3 M-1 |
| G-15 | ALC-DEL.1 delivery integrity | partially satisfied | **⏳release executables** | Script + 4 regression are ready and independent recalculation is consistent (R-02); the sha256 value is announced with T8 release, which is a process execution component and is not documentation gap |
| G-16 | ALC-DVS | partially satisfied | **✅Passed** | CM-PLAN/SECURITY.md contains development environment security measures statement |
| G-17 | ALC-FLR.1 | satisfy | **✅Passed** | SECURITY.md supports tables Refresh to 1.12.x (R-05) |
| G-18 | ALC-LCD | partially satisfied | **✅Passed** | CM-PLAN specifies the development→test→release→maintenance process |
| G-19 | ALC-TAT | satisfy | **✅Passed** | lockfile + zero runtimedependency unchanged; SBOM repeats tool chain |
| G-20 | ATE-COV | partially satisfied | **✅Passed** | R-04: TEST-COVERAGE-MATRIX.md §2 ≥2 test files per SFR mapping, can be reviewed with `ls tests` |
| G-21 | ATE-DPT | partially satisfied | **✅Passed** | Coverage matrix §1 four-layer hierarchical documentation (unit/module/integration/failure path) |
| G-22 | ATE-FUN | satisfy | **✅Passed** | The failed path test passed all 470 entries of R-01 |
| G-23 | ATE-IND.1 | inherent residue | 🔁Maintain | An accredited laboratory is required and cannot be repaired by this project; it has been truthfully disclosed in accordance with the "Open Self-Assessment" (covered at the end of the matrix) |
| G-24 | AVA-VAN | partially satisfied | **✅Passed (VAN.1 level)** | R-06: AVA §8 new attack surface AS-6~AS-10 covering All new tool entrance; VAN.2+ still needs to be listed as residual in the laboratory |
| G-25 | ACO | N/A | 🔁Maintain | ST rev2 contains N/A Judgment reason |
| G-26 | FAU_GEN | partially satisfied | **✅Passed** | ST §10 SFR written + evidence-contract regression (R-01) |
| G-27 | FDP_ACC/ACF | partially satisfied | **✅Passed** | Same as above + presented-write-guard/security-headers regression all green |
| G-28 | FIA_UAU | environmental assumptions | 🔁Maintain | ST Assumption section states host identification, not false SFR; the judgment is established |
| G-29 | FMT | partially satisfied | **✅Passed** | The role permission table is written in ST §10; status-lock/gate regression is all green |
| G-30 | FPT_SEP | partially satisfied | **✅Passed** | The isolation model is documented (ADV-TDS/ST); session-reference-safety regression is all green |
| G-31 | FTA_SSL | satisfy | **✅Passed** | Timeout constants referenced in AGD-OPS (R-04 grep hit); timeout regression all green |
| G-32 | FRU_FLT | satisfy | **✅Passed** | blocked/continuation/replanning mechanism regression all green (R-01) |

Statistics: ✅26 passed; 🔁4 maintained (G-05/23/25/28, all N/A judgments or inherent residues, the judgment itself is established); ⏳1 (G-15, release period execution).

## 3. Remaining gap and disposal list

| No. | matters | Reason | Disposal recommendations | Belong |
|---|---|---|---|---|
| M-1 | SBOM/coverage matrix annotation src has a total of **17,430 lines**, currently workspace measured **17,456 lines** (+26, from the parallel in-transit src/client.ts/runtime.ts without committing changes, not caused by T4/T5) | documentation anchors HEAD `5fe47a1` baseline is marked truthfully, there is a time difference with parallel changes | main agent Before submitting for publication, recalculate the number of rows according to the submission time and Refresh the number (a sed-level change); or keep the "anchored 5fe47a1" caliber unchanged, choose one of the two, do not mix | main agent (when submitted) |
| M-2 | G-15 sha256 value not yet finalized | dependencyreleaseaction | T8 executes `node scripts/compute-release-sha256.mjs dsh-workplan-<ver>.tgz --out sha256-manifest.json` and publishes it with release; the script has been independently recalculated and verified (R-02) | T8 |
| M-3 | 4 new files for T4 + T5 documentation not committed to git | T4/T5 no submissionpermission | main agent git commit + tag before release | main agent |
| M-4 | ATE_IND.1 / AVA_VAN.2+ | Requires accredited laboratories and fees | Maintain disclosure of “inherent residue” and not omit it from promotions | permanent disclosure |

## 4. Hard constraints for T7/T8

1. Promotional copy can only quote ✅passed entries in §2; **Disable** the words "passed/fully meets CC certification".
2. Recommended caliber (certified by R-07): "Align ISO/IEC 15408:2026 structure, certification system current acceptance CC:2022, public full set of self-evaluation evidence + complete install usage method"; consistent in Chinese and English bilingual.
3. M-4 residual disclosures must appear where README is visible.

## 5. acceptance comparison

- A1 "The re-inspection report provides conclusions and evidence item by item; the promotional copy can only quote the "passed" item in the report" → **pass**: §2 According to the T2/T3 number G-00~G-32, the judgment and reviewability are given item by itemevidence (§0 R-01~R-07 are all independent runs in this round); §4 clearly limits T7 Only quotes via ✅ items.

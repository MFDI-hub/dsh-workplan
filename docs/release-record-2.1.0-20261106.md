# Release record — dsh-workplan 2.1.0 (2026-11-06)

## 1. Change theme

Establish a **Unified Communication Format Contract** between main agent and department personnel: dispatch comes with the same format requirements as task when doing tasks; department personnel will self-check based on this before submitting, and submit it in full after full compliance; main agent will use the same format to check item by item after receiving it. If it is not compliant, it will be returned immediately and the non-compliant items will be written down, and they will be notified to re-check the format before resubmitting. Planner JSON structural fixes that also preserve draft 2.0.5.

Key points of the user’s original words (2026-11-06):

1. Establish a complete and sound communication mechanism with relevant government personnel.
2. The work of dispatch is accompanied by a unified communication format requirement; department personnel self-check according to this format, and then deliver it in full; when main agent receives results that do not meet the requirements, they will be returned immediately and informed to re-check the format.
3. After everything is completed perfectly, the new source code of release and the new version will be automatically released to the outside world according to the previous rules.

## 2. Mechanism landing position

| link | code location | behavior |
|---|---|---|
| Issue | `src/comm-format.ts#renderCommFormatSpec` → `src/plan.ts#buildChildPrompt` end | Each subtask prompt comes with nine specifications F1-F9 and a "self-check before submission (mandatory)" instruction |
| self-test | Same as above (mandatory instructions within the prompt) | department personnel check each item before submission F1–F9 |
| Verify | `src/comm-format.ts#checkCommFormatCompliance` → `src/plan.ts#adjudicateResult` | main agent Use the same specification to check F1–F8 one by one (F9 is integrity constraint) |
| return | `adjudicateResult` returns `blockedKind: 'comm-format'` + `renderCommFormatRejection` | Non-compliance will result in obstruction, and the return notice will specify the non-compliance items and correction requirements item by item. |
| Re-delivery | `lastFailure` of `src/runtime.ts#executeSubtask` injection (`COMM_FORMAT_REJECTED`) | The reason for return will be returned to the sub-prompt and subagent with the next activation. Only the gap will be filled and no redo will be done. |

Nine specifications: F1 evidence block mark is paired, F2 status is legal, F3 three phase are complete, F4 pass must bring evidence, F5 acceptance number is not less than plan, F6 product entry is legal (kind ∈ file/url/note and ref is not empty), F7 review four items, F8 blocked must bring question, F9 Don’t make it up.

`BLOCKED_KINDS` in `src/plan.ts` is synchronously added to `'comm-format`` (line 145).

## 3. Design boundaries (do not exaggerate)

- Only the `done` path is blocked: parsing failure, acceptance gap, and three phase missing have been blocked by the earlier gate, and the original more targeted diagnostics is retained.
- `requirePhases:false` (history replay / clear Off new contract) does not retroactively veto done in the old log that is legal according to the rules at that time.
- F6 only verifies the legality of the product declaration, and whether documents must be delivered is decided by each company to avoid misjudgment of writing types as non-compliance.
- F9 does not make automatic determination: fabrication detection requires semantic understanding rather than structural verification, and is written as a prompt level integrity constraint, which is borne by three phasegate and manual review.

## 4. version and submission

| Project | value |
|---|---|
| package.json version | 2.1.0 |
| meta.version（src/host.ts） | 2.1.0 |
| git commit | c7e8f64 |
| git tag | v2.1.0 |
| remote | `git@github.com:abbaababa/dsh-workplan.git`（main） |

Version synchronization points (consistent with `tests/version-sync`): `package.json`, `package-lock.json` in two places, `meta.version` of `src/host.ts`, `tests/fixtures/tool-surface.json`, README Trilingual install commands and badges, CHANGELOG’s `## 2.1.0 — 2026-11-06` title.

## 5. Verification

- `npm run check` (tsc -p tsconfig.json --noEmit): Exit code 0.
- `npm test`: tests 578
- New use case coverage: specification delivery consistency (prompt includes the full text of renderCommFormatSpec and F1–F9), F1–F8 item-by-item rejection, F6 boundary (pure note is legal), compliance with zero violations, return of blocked/comm-format and notification copy, `requirePhases:false` compatibility, version contract stability.
- Existing use cases are moved forward by 1 item according to the new contract: C-19 of `tests/workplan-evidence-contract.test.ts` is changed from "empty evidence pass downgrade unverified is still done" to "press F4 to return to blocked/comm-format".
- `npm run build` regenerates `lib/`, `dist/`, `client.js`, `lib/comm-format.js` is added, the version in `lib/host.js` is 2.1.0.

## 6. release channel

| channel | Status | evidence |
|---|---|---|
| npm | Already released | registry metadata `dist-tags.latest` = 2.1.0, `versions["2.1.0"]` exists (`https://registry.npmjs.org/dsh-workplan`, queried directly, not from CLI cache) |
| GitHub Release | Already release | https://github.com/abbaababa/dsh-workplan/releases/tag/v2.1.0 |
| Release products | Uploaded and verified to be consistent | `dsh-workplan-2.1.0.tgz`, sha256 `0f015202575999b4be428bd55f2349f676a88ad48c605727cbd6e8494c9ac261`; After re-downloading with `gh release download`, the local recalculation is consistent; GitHub Side record `digest: sha256:0f015202...` Same |
| npm tarball sha1 | Consistent with local pack | `afc59da063e210f03eb0424b00da6e594f8536eb` (npm publish output is the same as native `npm pack` output) |

Note: The local CLI cache used by `npm view` may still return 2.0.4 for a short time, subject to the original response of the registry (the evidence of this record is taken from this). After cache is refreshed, CLI will be consistent.

## 7. Retest command

```bash
# 1) Latest version on npm registry (original metadata, bypasses CLI cache)
curl -s https://registry.npmjs.org/dsh-workplan | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(j['dist-tags'].latest, !!j.versions['2.1.0'])})"

# 2) Remote tag
git ls-remote --tags origin | grep v2.1.0

# 3) Products can be downloaded and verified to be consistent
gh release download v2.1.0 -p 'dsh-workplan-2.1.0.tgz' -D /tmp/recheck --clobber
shasum -a 256 /tmp/recheck/dsh-workplan-2.1.0.tgz # Expect 0f015202...

# 4) Local reproduction verification
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
npm run check && npm test
```

## 8. Rollback plan

- Code: `git revert c7e8f64` and then push `main`; when the tag needs to be revoked, `git tag -d v2.1.0 && git push origin: refs/tags/v2.1.0`.
- npm: You can use `npm unpublish dsh-workplan@2.1.0` within 72 hours (the released version cannot be withdrawn for more than 72 hours, use `npm deprecate dsh-workplan@2.1.0 "..."` instead to mark the problem and release the repaired version).
- User side: install old version `npm i dsh-workplan@2.0.4`; GitHub Release can Delete v2.1.0 assets.

Risk warning: Once a version is downloaded and installed, the rollback cannot disappear from the installed environment. The rollback should be based on "publishing a repaired version". `unpublish` is only used for serious errors discovered immediately after release.

## 9. Known issues (recorded truthfully)

In this session, dsh-workplan's **automatic task decomposition** (departmentsubagent driven by itself) failed continuously, plan `wp-b7750256` (10 items) and `wp-80e484d9` (9 items) All subtasks are blocked, the errors are all Basic facility layer: `cannot get required service "subagents" in inactive context` and `subagent end status is error`. The subagent does not produce any code changes; all implementation of 2.1.0, test and release are completed directly by the main agent in this session.

This does not affect the code correctness of 2.1.0 (578 use cases include the dedicated gate use case All passed), but it means that the "subagent scheduling link" is not available in the current environment of this machine and needs to be separately investigated in the subsequent version or deployment side.

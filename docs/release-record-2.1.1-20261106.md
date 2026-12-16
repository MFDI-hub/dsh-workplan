# Release record — dsh-workplan 2.1.1 (2026-11-06)

## 1. Change theme

Fix three "said but not done" issues of 2.1.0:

1. **Format return notification cannot be sent to department personnel during continuation** (function defect, the "notification" link of user request 2 is broken).
2. The install command of `README.md:72` is still `dsh-workplan@1.12.3` (the same file badge is a new version, and users will install it incorrectly).
3. `docs/cc/AGD-OPS-SECURE-OPERATION.md` The install verification step reads "currently 1.12.0", which is the only expired "currently version" statement for users.

## 2. Root cause and repair of defect 1 (treating the root cause, not the symptoms)

### Root cause (in order of execution)

| # | link | actual behavior of 2.1.0 |
|---|---|---|
| 1 | subagent Return non-compliant results | `adjudicateResult` determines `blocked`, and writes `blockedKind:'comm-format'` + non-compliant items one by one into `error` (this step is correct) |
| 2 | main agent again dispatch | `dispatchPlan` first calls `resetBlockedStatuses` to clear the blocked rows together with `blockedKind` / `error` to be run. |
| 3 | `executeSubtask` wants to read "Was the format returned last time?" | The information has been cleared by step 2, `lastFailure` is always `null` |
| 4 | result | The prompt activated for the second time is word-for-word identical to the first time (measured average is 4374 characters). The subagent does not know which formats need to be changed, so it can only submit the same error again → only one mark is left in the status line. |

### Fix(`src/runtime.ts`, two places)

- `dispatchPlan`: Scan the line of `blockedKind === 'comm-format'` before `resetBlockedStatuses` ****, and copy the return reason into `record.commFormatRejections` of this round.
- `executeSubtask`: Reread this record when the inline `blockedKind` has been cleared, construct `{attempt:1, code:'COMM_FORMAT_REJECTED', message:return reason}` and hand it over to `previousFailure` of `buildChildPrompt`; delete it after consuming it once to avoid repeated entry of irrelevant retry in the future.

### Fix evidence

- End-to-end probe (real `createWorkplanRuntime` + fake subsession, 2 rounds):
  - Round 1: `status=blocked`, `blockedKind=comm-format`, `error` Roll call F4;
  - Round 2: `status=done`, `blockedKind=null`;
  - The second activation of prompt contains the "last attempt failed" segment, `COMM_FORMAT_REJECTED`, and non-compliant items one by one; the length is 4374 → 4584.
- Added `tests/workplan-comm-format-e2e.test.ts` (2 items) to solidify the above assertions: non-compliance → return will not be counted as completion, compliance → pass, and the second activation must have a return segment and failure type.

## 3. Criteria for two other amendments

- `README.md:72`: `dsh-workplan@1.12.3` → `dsh-workplan@2.1.1`. Reason for missed detection: `tests/version-sync.test.ts` only verifies `README.md` and `README.md`, but does not verify Chinese README - this is the test coverage gap, and the test has not been expanded this time (to avoid out-of-range changes).
- `docs/cc/AGD-OPS-SECURE-OPERATION.md`: The expired assertion of Delete "current 1.12.0" is changed to "the latest version number consistent with the README badge"; add a version description with date at the beginning of the article, and declare the rest of the text 1.12.0 is v1.12.0 evaluates snapshot without rewriting history. **Not** batch replacement of 31 1.12.0: Those are historical evidence with dates, and rewriting will falsify the evaluation records.

## 4. version and submission

| Project | value |
|---|---|
| package.json version | 2.1.1 |
| meta.version（src/host.ts） | 2.1.1 |
| git commit | d3a3b32 |
| git tag | v2.1.1 |
| remote | `git@github.com:abbaababa/dsh-workplan.git`（main） |

version synchronization points: `package.json`, `package-lock.json` two places, `src/host.ts`, `tests/fixtures/tool-surface.json`, README trilingual (badge + install command), CHANGELOG’s `## 2.1.1 — 2026-11-06`.

## 5. Verification

- `npm run check` (tsc -p tsconfig.json --noEmit): Exit code 0.
- `npm test`: tests 580
- `npm run build`: `version: '2.1.1'` in `lib/host.js`, `lib/runtime.js` contains this fix.

## 6. release channel (all verified)

| channel | Status | evidence |
|---|---|---|
| npm | Already release | registry original metadata `dist-tags.latest = 2.1.1`, `versions` list contains `2.1.1`; `https://registry.npmjs.org/-/package/dsh-workplan/dist-tags` → `{"latest":"2.1.1"}` |
| GitHub Release | Already release | https://github.com/abbaababa/dsh-workplan/releases/tag/v2.1.1 |
| git tag | Pushed | `git ls-remote --tags origin` → `refs/tags/v2.1.1` (tag object 72f5992, peel to d3a3b32) |
| Release products | Uploaded and verified to be consistent | `dsh-workplan-2.1.1.tgz`, GitHub records `digest: sha256:9db23eed0c22a8f38b7a2aeef892f1d8277d1469605cf5518577e634f3071d03`, with native `npm pack` Recalculation is consistent |
| npm tarball sha1 | Consistent with local pack | `c9a8a627648477a28837583ca388a4f6f673fba4` |

Note: npm publish returns `202 Accepted` (asynchronous processing), and it takes about 4 minutes for 2.1.1 to appear in the registry; based on the original response of the registry, the local cache of `npm view` may be slower.

## 7. Retest command

```bash
# 1) The latest version of registry and version list
curl -s https://registry.npmjs.org/dsh-workplan | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(j['dist-tags'].latest, Object.keys(j.versions).includes('2.1.1'))})"

# 2) dist-tags
curl -s https://registry.npmjs.org/-/package/dsh-workplan/dist-tags

# 3) Remote tag
git ls-remote --tags origin | grep v2.1.1

# 4) Product summary (GitHub side record)
gh release view v2.1.1 --json assets | grep -o 'sha256:[0-9a-f]*'

# 5) Local reproduction
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
npm run check && npm test
```

## 8. Rollback plan

- Code: `git revert d3a3b32` and push; undo tag: `git tag -d v2.1.1 && git push origin:refs/tags/v2.1.1`.
- npm: release can be `npm unpublish dsh-workplan@2.1.1` within 72 hours; if it times out, `npm deprecate dsh-workplan@2.1.1 "Please upgrade to repair version"` and send another repair version.
- User side: You can fall back to `dsh-workplan@2.1.0`, but please note that 2.1.0 has defect with "bounce notification not delivered".

## 9. Known issues (recorded truthfully, not resolved)

In this session, dsh-workplan's own automatic task decomposition (departmentsubagent schedule) continues to be unreliable:

- plan `wp-b7750256` (10 entries): All blocked, error `cannot get required service "subagents" in inactive context` / `subagent ended with status error`.
- plan `wp-80e484d9` (9 items): 3 items done, 6 items blocked (T4/T5 subagent end status is error, the rest are upstream cascade), and leaves a cross-department requirement H1 (docs/cc version anchor synchronization).
- plan `wp-295e0e44` (5 items): This round of execution is in progress.

There are real usable parts of these subagent products (T1 change inventory, T2 test review, T3 version reference list, T4's e2e test file), main agent has been checked one by one and merged into 2.1.1; but the reason for the failure of the scheduling link itself (`subagents` service is in the inactive context Unable to obtain, subagent frequently ends with error) is a running environment/host layer problem, which has not been fixed this time and needs to be investigated separately. **Do not** read the above plan as "completed".

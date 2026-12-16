# dsh-workplan 3.2.2 input/output token optimization audit and implementation record (baseline 3.2.1)

Date: 2026-11-22
Scope: /Users/open/Documents/Stocks/plugins/dsh-workplan (baseline 3.2.1; this session uses modified version 3.2.2; release products are subject to GitHub Release and npm registry registration)
Conclusion: ** There is no function of Delete, and the delivery semantics of dispatch/acceptance/ are not changed; the "same paragraph of text repeatedly copied and received repeatedly by the model" is changed to one-time generation by plugin code or carried on demand, and the tool instructions that must be carried at every step of each session are reduced. Full quantity regression 1454 passed / 0 failed / 1 todo. **

> Note: This report uses "number of characters" for comparable measurements. Real bills are billed by the model tokenizer, which is about 1–2 characters/token for Chinese, and is affected by vendor cache hits; the character count goes down in the same direction as the token cost, but the ratio won't be exactly equal to the bill.

---

## 1. Understand in one sentence: where the money is spent

This plugin** does not directly call the department model**. It only calls the model (`ctx.llm.stream`) directly once when "generating plan", and the rest of department/expert are all subagent pulled up by host (DeepSeek Harness).

Therefore, plugin can only save token in four categories:

1. **Input to be read by the planner**: task, conversation background, rules, department table, output format.
2. **Output to be written by the planner**: The entire plan JSON.
3. **Every department/expert must bring tool instructions + system prompts + task brief** for every step.
4. **Recurring notification/result messages in session** (they will remain in context permanently, and will be billed repeatedly at each step thereafter).

This change focuses on 1, 2, 3, and type 4 output of "repeatedly writing the same acceptance table in the result block".

---

## 2. Comparison before and after the change (same fixture, same measuring caliber)

| Project | before change | After changes | change |
|---|---:|---:|---:|
| Plannerprompt (600 wordsconversation) | 7,526 characters | 7,694 characters | Slightly added (added two lines "output streamlining/do not write back the original text"); the real savings are in the super long conversation and output |
| Planner prompt (7,000 words conversation, task no references) | 13,926 characters (calculated based on the same caliber) | 9,475 characters | Approximately 4,451 characters saved |
| Planner prompt (7,000 words conversation, task have references) | 13,926 characters | 13,474 characters | Keep the complete background and save only a small amount of fixed text |
| departmenttask brief (600 words conversation, benchmark fixture) | 16,128 characters | 14,293 characters | Save 1,835 characters (-11.4%) |
| departmenttask brief (7,000 words conversation, same fixture) | 17,403 characters (only after removing duplicate authorization segments) | 11,593 characters (only the most recent 1,200 words on demand) | Save 5,810 characters (-33.4%) |
| `buildLlmRulesBrief` department layer | 2,854 characters | 2,201 characters | Save 653 characters (-22.9%) |
| `delegate` tool manual | 7,280 characters | 4,121 characters | Save 3,159 characters (-43.4%) |
| `update` tool manual | 3,471 characters | 2,895 characters | Save 576 characters (-16.6%) |
| `dispatch` tool manual | 2,386 characters | 2,053 characters | Save 333 characters (-14.0%) |
| All export tool instructions total | 24,061 characters | 19,760 characters | Save 4,301 characters (-17.9%) |
| Duplicate person in charge authorization segment in task brief | Approximately 1,300 characters | 0 (real dispatch with `llmRulesBrief`) | Save about 1,300 characters/department |
| Result block `phases.verification.checks` | The model copies the acceptance table again | The platform is automatically generated according to the top-level `acceptance` | Save about 100–300 characters/results |
| plan message "global task" | Duplicates the user's original anchor | When repeating, just write "same as the user's original text above" | 15 tasksample 1,662 -> 1,557 characters |
| Planner retelling `originalRequest` | Up to 8,000 characters output | The platform backfills the original text from the user | Save up to 8,000 characters/plan (typically 500–2,000) |

Again: these are character counts for the same code and type of fixture, not a commitment to a particular user's bill.

---

## 3. What exactly has been changed and why is it safe?

### 3.1 The planner no longer repeats the user's original text (the biggest output savings)

**Old logic**: The planner should copy user task again in `taskUnderstanding.originalRequest`; the platform then saves the same paragraph into `taskAnchor`. The same paragraph of text paid for "input -> output -> task brief input" three times.

**New logic**:

- `readTaskUnderstanding` allows `originalRequest` to be missing (`src/plan.ts:833`, `src/plan.ts:842` area);
- `fillOriginalRequestFromTask` is backfilled with the user's original text (`src/runtime.ts:1055`) before auditing, and is called by both the normal path and the timeout rescue path;
- The planner prompt clearly writes "The platform automatically writes, do not output this field" (`src/plan.ts:1775` area).

**Safety Boundary**: If there is an `originalRequest` in the old plan or old replay, keep it as it is; only if it is missing, it will be backfilled. Auditing still sees text that is consistent with the user's original text.

### The 3.2 result block no longer writes the acceptance table twice

**Old logic**: The model must write the top-level `acceptance[{criterion,result,evidence}]` and `phases.verification.checks[{criterion,method,evidence}]` at the same time, and the validator will also check whether the two cover the same table.

**New logic**:

- `synthesizeVerificationFromAcceptance` (`src/plan.ts:4596`) is generated one by one according to the top-level `acceptance` when `checks` is missing;
- When `allPassed` is missing, use `acceptance.every(result==='pass')` to generate (if any unverified/fail is false, keep the original gate semantics);
- `checks/allPassed` written by the model itself is not overridden; when `acceptance` is empty, the behavior is exactly the same as the old version (still fails).

**Security boundary**: The final `phases.verification`, `validateFiveStepEvidence` and communication format gate read structure is consistent with the old version; the old plan/old playback is not affected.

### 3.3 subagent task briefNo longer repeat the same person in chargeauthorization

`buildLlmRulesBrief({tier:'department'})` already contains All rules such as "review/dispatch/direct/self_effort, low ban party, upper and lower limit of number of people, configure first and then start construction, leaf layer". The old version is written again in `buildChildPrompt`, about 1,300 characters.

**New logic**: When the real dispatch brings `llmRulesBrief`, `buildChildPrompt` omits the local copy; it is only retained when the old caller/test passes an empty brief (`src/plan.ts:7718` area).

**Safety Boundary**: No rules are deleted, but the "same source of fact" is changed from two copies to one; the key strings (`low/unconfiguration...direct`, `complex task...`, `startPhases={...}`) are still retained verbatim in the brief and are pinned by regressiontest.

### 3.4 conversationBackgroundGive on demand: Pay only once for the "most recent words"

The old version crammed up to 7,000 words into each page and every plan. Most task brief are already self-contained, department Agent won't read that old pleasantry.

**New logic**:

- Planner: If there are references such as "it/this/B/previous item" in task -> keep 7,000 words; if there is none -> only bring the latest 3,000 words (`src/plan.ts:1775` area).
- departmenttask brief: True dispatch passes `compactBackground: true` (`src/runtime.ts:2905`); has reference -> 7,000 words; does not have -> last 1,200 words (`src/plan.ts:7718` area).
- Use `truncateTail` to keep the "latest" instead of the "front" to avoid throwing away the latest conversation.

**Safety Boundary**: `compactBackground` of `buildChildPrompt` default is `false`, the direct caller/old test is still "original text is not truncated twice"; only the real dispatch chain On. The old `tests/workplan-team-brief.test.ts` therefore still passes.

### 3.5 toolInstructions streamlining: Bring less “instructions” for every step

tool JSON will be injection with every model request. The root session has about 11 tool, and the root departmentsession has about 4 tool. The old version of `delegate` was 7,280 characters long.

**New logic**: Compress repeated explanations, examples, and long sentences that have been covered by runtime error codes; retain parameter names, types, required items, enumerations, key error codes, and key action semantics.

- `delegate` 7,280 -> 4,121
- `update` 3,471 -> 2,895
- `dispatch` 2,386 -> 2,053
- `verify` 3,426 -> 3,193

**Safety Boundary**: No schema field name/type/required/enum has been changed; test `workplan-t6-estimate-gate` (timeNotice, ESTIMATE_MISSING/ESTIMATE_INVALID) and `workplan-251-main-deep-think` (startPhases, START_EVIDENCE_MISSING) are all green.

### 3.6 plan message deduplication

The "user original text anchor" in the plan message and the "global task" of `renderPlanOutline` are often the same paragraph. Now only one copy of the anchor point (`src/plan.ts:2992`) is retained when repeating, and 15 tasksample saves about 100 characters; the longer the user task, the more it saves.

---

## 4. Can the code/RPA replace the fixed process model call?

### It can be done and has been done (safe and verifiable)

| Fixed process | old practice | Now |
|---|---|---|
| Write the user's original text into plan | Have the planner output `originalRequest` | Code backfill from user message |
| Generate itemized verification records | Let the model copy it again `verification.checks` | Code generated from `acceptance` |
| Decide how many conversation backgrounds to bring | Fixed 7,000 words in full | Select the code according to "Does it have reference"? |
| plan message global task | Repeat with anchor point | After code detection, only one copy is left |
| tool manual | Each session full length text | Code is cut according to roles + copywriting is compressed |
| Status/Results/Summary Format | Model free play | Unified code rendering (original mechanism) |

These all belong to "** format, assembly, deduplication, gate judgment**". Using code will not reduce the quality of judgment, but will make it more stable.

### Parts that cannot be safely replaced (untouched this time)

1. **Planner itself**: How to split task into department, several subtask, how to set up dependency, and what are the main contradictions are judgments, not fixed processes. Replacing it with template code will sacrifice the quality of plan, and will also violate the product requirements of "concrete analysis of specific problems".
2. **department/expert execution**: The real Search, file reading, code modification, and verification must be done by the model.
3. **Review/lesson content**: `problems/detours/resolutions/prevention` is a summary of experience. The code can only be saved, not compiled.
4. **Phase-0 Complexity Self-Assessment**: This is "subagent determines the level of reasoning by oneself" required by the user rules. It is not a fixed process that can be deleted silently. Using code to directly inherit `reasoningEffort` will violate the requirement of "prohibition of inheritance of main agent level".
5. **Notification merge/batch**: Estimate and completion notifications can be merged, but the semantics of "when to let main agent see it" will be changed. This time, there is no unauthorized change to save token.

### Conclusion

**What can be replaced is "fixed format and fixed assembly", but what cannot be replaced is "judgment and execution". ** This time, all the parts that can be safely replaced are changed into code; planner, department execution, review or model call, this is the product capability itself, not a waste.

---

## 5. Verify evidence

- `npx tsc -p tsconfig.json --noEmit`: Passed.
- `npm run build`: passed, `lib/*.js` has been updated.
- `npm test`: **pass=1454 / fail=0
- Added `tests/token-economy-321.test.ts` 6 examples:
  1. plan can omit `originalRequest`;
  2. If there is no reference, only the most recent 3,000 words will be included; if there is reference, the complete background will be retained;
  3. When `llmRulesBrief` is used, the authorization segment is not repeated, and the old caller is still retained;
  4. Top-level `acceptance` can automatically generate `verification.checks/allPassed`;
  5. Budget limit: planner<=10,500, child<=13,000, delegate tool<=4,500 characters to prevent future increases.
  6. The wire limit of `originalRequest` is 8,000, which is consistent with the platform backfill limit. If it is too long, it will be explicitly rejected.
- The original 1,448 cases of All were retained and passed. After 6 new cases, 1,454 were passed and 1 original todo was passed.

---

## 6. How to make the changes take effect (the user needs to manually restart)

The pluginhost code has been written to disk and built to `lib/`, but the running DSH process still loads the old code. plugin will not restart on his own, and I will not restart for you.

Please manually restart DSH (or disable enable dsh-workplan in plugin management). After restarting:

1. Open new session and call `dsh_workplan_status`;
2. The new build fingerprint should appear in the return: `build 671153c0b0afcc98` (the old process is the old fingerprint);
3. The version number has been unified to `v3.2.2` (local build, not release npm).

If the build fingerprint in the status is still old, it means that the process has not been restarted successfully. Please try again.

---

## 7. Optimizations that have not been done yet but are worth scheduling (to avoid making this change too big)

These are not omissions, but behavioral/contract changes that need to be evaluated individually:

1. **Planner prompt prefix rearrangement**: Put the static rule/department table/output schema before the dynamic "conversation/task" to make the supplier's prefix cache easier to hit. You can save further money, but you need to compare real bills.
2. **Estimation/completion notification merge**: Currently each expert estimate is one message; it can be merged according to subtask/time window to reduce the number of additional processing steps for main agent. The visible rhythm will change and product confirmation is required.
3. **Quick path for minimalist tasks**: For "one action, one file, one verification", use code to generate a single task, completely skipping the planner call. It saves the most money, but it will lose the decomposition/contradiction analysis of the planner, which requires the user to clearly understand and do quality control. **[3.2.3 Update]** The user has clarified authorization; has been implemented but defaultOff (`deterministicFastPath: true` or `DSH_WORKPLAN_DETERMINISTIC_FAST_PATH=1` enable), if any of the qualification predicates is not satisfied, the planner will fall back, and the same set of plan/context check gates will still be used.
4. **More compact wire format for the result block** (short key/single line format): It can save the output of token, but it will affect the result contract and a large number of regression. The risk is high, so we will not do it for now.

---

## 8. Risks and Boundaries (explain truthfully)

- Character count is not bill amount; real savings depend on model tokenizer, supplier cache hits, task length, and subtask quantity.
- The on-demand background truncation of conversation may make task, which is "extremely dependency's original words a long time ago, but has no reference to task", less background; this is the biggest quality trade-off this time. The retention policy is: if there is a reference, keep all the words; if there is no reference, only keep the most recent 1,200/3,000 words. If there is a quality regression in real task, you can turn off `compactBackground` (change it back to `false`) or increase the upper limit.
- After tool instructions are compressed, the model can still see all fields/enumerations/required items and error codes; if a long explanation is found on site that really affects the call success rate, it should be filled in by specific fields instead of rolled back as a whole.
- This time there is no version number change, no git submission, no release npm; it is up to the user to decide whether to release the version.

---

## 9. Consistency/conflict review (this modification vs. original logic)

Conclusion: ** Within the scope of the current static inspection, complete regression and manual call point verification, no unhandled logical conflicts were found. ** During the review, 5 real "boundary inconsistencies" were found and fixed, and 2 more were product trade-offs rather than logical contradictions.

### 9.1 Real inconsistency found and fixed

1. **`originalRequest` backfills 16,000 characters, but the wire check limit is 8,000 characters. **
   Old planner fields were originally maxed out at 8,000; our first version backfill used `MAX_TASK_ANCHOR_CHARS` (16,000). If there is any path to re-validatePlan this plan in the future, it will fail with "The length cannot exceed 8000".
   Fix: Added unique constant `MAX_ORIGINAL_REQUEST_CHARS = 8000` (`src/plan.ts:121`), which is used for both verification and backfilling; added regression with "8,000 legal / 8,001 rejected".

2. **The deduplication pointer "same as the user's original text above" may point to a truncated anchor point. **
   The anchor blocks in the plan message and task brief only display the first 4,000 words; the old deduplication method uses the entire 16,000-word anchor block to determine "contains". When the `originalRequest` exceeds 4,000 words, the pointer tricks the reader into thinking there is the full text above, but only the first 4,000 are shown above.
   Fix: Only deduplicate if the first 4,000 words of visible anchors do contain the full `originalRequest`; otherwise keep your own global task text (`renderPlanOutline` and `buildChildPrompt` of `src/plan.ts`).

3. **`compactBackground` conflicts with the old contract "Complete background no longer truncates twice". **
   The test/old code that directly calls `buildChildPrompt` requires the original text to be entered; the real dispatch needs to be truncated as needed.
   Fix: `compactBackground` default `false`, only the real dispatch passes `true`; the old `tests/workplan-team-brief.test.ts` passes unchanged.

4. **"If brief is not empty, omit the local authorization segment" may delete the capability by mistake. **
   If a future caller passes in a brief that is not empty but is not `buildLlmRulesBrief({tier:'department'})`, the local authorization section will be incorrectly omitted.
   Fix: Omit it only if the briefing does contain the `department lead forced process` tag; otherwise fail-open and keep the local segment. And add back the two compressed sentences of "avoid detours" and "action=status to check progress".

5. **`recentConversation` The original implementation of "keep the most recent conversation" is head truncation. **
   It collects from the latest message forward, but uses `truncate` to keep the beginning at the end; when the window exceeds one line, the latest message will be discarded. This is not new this time around, but would set the new "on demand only last 1,200/3,000 words" in the wrong direction.
   Fix: `recentConversation` uses `truncateTail` instead, retaining the latest content; fail-open retains the complete background when reference detection fails.

### 9.2 Check the links one by one and confirm that there is no conflict.

| checkpoint | Conclusion | Basis/mechanism |
|---|---|---|
| Old plan/old replay does not have `originalRequest` | Compatible | The field is changed to optional, and the missing value is `''`; the old value is retained as it is; `reconstructFromSession` is read directly and durable, without re-according to the new schema, rejects the old plan |
| Planner audit `summaryCoverage` | Not blocking | Backfilling occurs before `validatePlanContext`; the audit still compares the user's original text, only the indicator field |
| `verification.checks/allPassed` automatically generated | Compatible | Only the missing parts are filled; the model is retained; `acceptance` is empty and still fails; in the end, ledger is still a complete phase |
| Five steps gate/communication format F3/F4/F7 | consistent | The generated `phases.verification` structure is the same as the old version; F3 still requires the `verification` object and will not release "phases are not written at all" |
| planMessage deduplication and user visibility | No conflict | The user's original message is still in session; the plan message anchor can be up to 4,000 words; only the first 4,000 words are removed if they indeed contain the full text. |
| tool manual compression | No conflict | Field name/type/required/enum has not been changed; `timeNotice`, `startPhases`, `ESTIMATE_*`, `DELEGATE_*` key contracts are retained; full tool schema test passed |
| Responsible person briefing compression | No conflict | The key string pinned by test is retained verbatim; "Leave detours/status" is added; `low` banned faction, direct, upper and lower limit of number of people, startPhases structure remains unchanged |
| Estimated value/completion notification | unchanged | There is no need to change the notification frequency, settlement, or order for the sake of saving token |
| promptcache | unbroken | The dynamic timestamp is not inserted into the static prefix; the planner dynamic content is still around task/conversation |
| version/release | Unified | version has been changed to 3.2.2; not submitted, not release; confirm the new code with the build fingerprint after restarting |

### 9.3 There are still trade-offs (not logical contradictions)

1. **Extra long task over 8,000 words**: `originalRequest` only retains the first 8,000 words (which is the original wire limit); the full 16,000 words are still in `taskAnchor`, and the full user message is still in session. The `summaryCoverage` in the audit may be low for extremely long task, but it will not block dispatch.
2. **No reference to task, only the most recent 1,200/3,000 words conversation**: This is the biggest quality trade-off this time. If there is a fallback in the real task that "dependency was originally spoken a long time ago, but there is no reference in task", just change `compactBackground` back to `false` or increase the upper limit; this is not a logical conflict, but a cost/quality knob.
3. **version has been changed to 3.2.2**: running DSH is still the old code until manually restart. This is the deployment status, not a source code conflict; the build fingerprint changes to `671153c0b0afcc98` after restarting.

### 9.4 final verification

- `npx tsc -p tsconfig.json --noEmit`: Passed.
- `npm test`: **pass=1454 / fail=0
- Added 6 new examples of token economical regression (including 8,000/8,001 boundary, visible anchor point deduplication, brief sentry, automatic generation of checks, and budget upper limit).

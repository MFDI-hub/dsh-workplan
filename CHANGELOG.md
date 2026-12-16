## 3.5.5 — 2026-12-03 (OpenRouter fully free model deep adaptation + complex task adaptive planning + direct execution compact prompt extremely Token-saving)

- **OpenRouter full `:free` and `openrouter/free` deep adaptation ([src/openrouter-free.ts](src/openrouter-free.ts) + [src/host.ts](src/host.ts) + [src/runtime.ts](src/runtime.ts)))**:
  - Expand the model portrait to fully cover `gemma-4` (automatically merge `system` instructions into the first `user`), `lfm-3-1.7b` (lightweight free tool candidate), `nemotron-3-ultra-550b` / `nemotron-3.5-super-vl` (flagship large parameter `:free` recognition) and any future `:free` / `openrouter/free` model, the free model automatically serializes 1-way parallel Hide does not support the `dsh_workplan_*` tool surface of the tool model;
  - `noReasoningEffort` / `noToolCalling`;
  - `extractJsonWithMeta` + top-level ~200 Token incremental patch (`extractTopLevelPatchKeys` / `mergeTopLevelPlanPatch`) is normalized to the lossless line format to avoid rewriting the entire JSON.
- **Complex task adaptive depth planning with real crash repair ([src/openrouter-free.ts](src/openrouter-free.ts) + [src/test-time-boost.ts](src/test-time-boost.ts) + [src/plan.ts](src/plan.ts))]**:
  - `buildCompactFreePlannerSystemPrompt` is adaptively expanded according to "task complexity × model output window": complex and large output free models are released 2–4 phase 3–6 atoms subtask and require independent verification at the end phase, small output windows (such as `openrouter/free` 4K upper limit) convergence to 2–4 A high-density short item is prevented from truncation; it is retained once when it is complex and has low score (<50) or high causal entropy KV cache Refinement (Triplet / Best-of-2);
  - Added string-aware balanced JSON object extractor (`extractBalancedJsonObjects`) and lossless evidence normalization (`normalizeEvidencePayload`) to eliminate crashes caused by text or redundant `}` after closed brackets in the model, while strictly guarding empty/hole evidence to intercept gate.
- **Extremely Token-saving and 169-word three-channel introduction ([src/caps.ts](src/caps.ts) + [src/plan.ts](src/plan.ts))]**:
  - Added direct execution single session compact subtaskprompt (`compactDirectPrompt` / `compactDirectChildPromptEnabled`), direct executionmodesubtask measured book volume reduction **54.9%** (planned system prompt reduction **51.4%–52.3%**), cross-brother subtask static KV prefix 100% byte consistent;
  - Added [tests/openrouter-free-and-economy.test.ts](tests/openrouter-free-and-economy.test.ts), synchronized `3.5.5` version number and bilingual introduction in Chinese and English within 169 words.

## 3.5.4 — 2026-12-02 (test-time boost and inference scaling engine during weak model testing + 169-word refined introduction)

- **Weak model test time test-time boost core engine ([src/test-time-boost.ts](src/test-time-boost.ts) + [src/caps.ts](src/caps.ts) + [src/plan.ts](src/plan.ts) + [src/runtime.ts](src/runtime.ts)])**: without changing the static KV shared prefix (100% Under the premise of changing the boundary across subtaskcache) and zero weight modification, the reasoning test-time boost mechanism that is most suitable for the plugin layer among the four routes is implemented:
  - **Verifier coupling adaptive escalate (`escalateEffortOnVerifierFailure`)**: Only if planner (`INVALID_PLAN` / `CONTEXT_GUARD` / `INVALID_JSON`) or subtask execution (`EVIDENCE_UNPARSABLE` / `EVIDENCE_MISSING` / `EVIDENCE_INCOMPLETE` / `ARTIFACT_INVALID`) was actually intercepted by the OK consistency checker and failed along the current model family rung +1 escalate (`balanced` defaultOn, `ultra-lean` and `full` old lock files defaultOff), first pass **0 additional Token overhead**;
  - **Programmed planphysical + bounded KV cache Best-of-2 Monotonic Choice (`scorePlanVerifiability` / `shouldTriggerBestOfNPlanning` / `selectBetterPlanCandidate`) **: zero LLM Call to evaluate acceptance for machine checkability, product step specificity, cause and effect cleanliness, anchor point alignment and weak model atomic granularity; when the first version of the weak model < 65 points and does not conflict with the Triplet micro-patch, it is triggered once KV cache refinement, only replaced with high scores;
  - **On-Policy tracecourse correction and content product on-disk self-repair (`buildOnPolicyCorrectionDirective` / `ARTIFACT_INVALID` / `buildOnPolicyVerifierRetrospective`) **: Intercept purely to be added draft/missing tag or truncated HTML, give 1 first Accurate in-situ self-repair without redoing the existing work. After successful repair, the verification failure trace will be automatically extracted and written into the review lessons;
  - **Lightweight model RAT read test microprotocol + same as plan real-time adaptation (`classifyModelCapacityTier` / `renderTestTimeExecutionTail` / `recordSessionVerifierSignal`) ** and **T1 tool physical examination enhancement (`dsh_workplan_verify` return `verifierHints` with `artifactAudit`)**: Only write the `buildChildPrompt` dynamic tail, the main model first passes 0 bytes redundant.
- **Three channel refining introduction updates**: `package.json`, `locale/zh.json`, `locale/en.json`, GitHub and plugin market directories are unified and narrowed to 169 words or less for precise introductions; `tests/test-time-boost.test.ts` is added for a full set of single tests.

## 3.5.3 — 2026-12-02 (Planner three-tier intelligent adaptive reasoning tier + substantial quality and budget closed loop + actual machine panel renderings)

- **Planner three-tier intelligent adaptive classification (`classifyPlanningComplexity` + `runPlanner`, `src/runtime.ts`)**: In the default `balanced` money-saving balancing mode, upgrade the original second-order cap to `light / moderate / heavy` three-tier adaptive classification - light single domain task goes `low` (or 0 Token Fast path), ordinary complex task capped family medium-range (non-`qwen` is `high`, `qwen` is `medium`), ** ultra-complex full-link architecture, span ≥3 department, concurrency/security root cause audit and in-depth research report level task are automatically released to `max` (`qwen` is `xhigh`, if the user selects a lower profile, respect the user upper limit)**; also fix the problem of `DSH_WORKPLAN_PLANNER_REASONING_EFFORT` being obscured in `balanced` mode, and record `planningComplexity` in telemetry, and add `tests/planner-adaptive-effort-3tier.test.ts`.
- **Substantive quality, targeted verification and budget closed-loop strengthening**:
  - `src/plan-policy.ts`
  - `src/runtime.ts` (`onPreStep`
  - `src/causal-order-macot.ts`
- **Introduction to plugin and real machine execution renderings are stored in the database**: Synchronously update `package.json`, `locale/zh.json`, `locale/en.json`, trilingual README and release descriptions, and store real execution screenshots in `docs/screenshots/`.

## 3.5.2 — 2026-12-01 (Fixed: the explicitly selected inference file was silently reduced to low)

(2026-12-01 Additional corrections in response to actual user testing on the same day·Global expanded version) **No matter which large model is used, the planner will execute according to the inference level initially selected by the user** (The original repair only covers the tier table of the two preset models): `runPlanner` adds the highest authority of the user initial file (user file → `DSH_WORKPLAN_PLANNER_REASONING_EFFORT` knob → Family default), and save the user files when task is submitted. department lead and the third-layer expert sub-child session** maintain the self-determination tier** according to their respective complexity (self-allocation file/division table file → plan file → default file), and do not inherit the user/main agent tier - its "high is clamped to low" by phase-0 of 3.5.2 Repair and tier table repair cure. The family whitelist and host capability clamping are still unified according to the user rule 20 (qwen has no max→xhigh, etc.), and files are not changed silently across families. **v4pro／4.1 The final table of tier is low/high/xhigh/max**: Fill in the missing high to cure "high is clamped to low", keep low - low-end can be used as usual for mild task, and subtask at all levels should use the most appropriate tier according to their own complexity.

User feedback from actual testing "If the max inference level is selected, it will automatically become low during execution." Eliminate two hard-coded phase-0 forced lows:

- **The first activation of the person in charge session (`src/runtime.ts` dispatch chain)**: `phaseZeroActivation? 'low': resolveTaskEffort(...)` changed to `resolveTaskEffort({ override, planned })` Single criterion (self-configured file → plan file → default file) - tier (max/high, etc.) explicitly selected by the user will take full effect from the first round of activation, and will no longer be silenced by phase-0 downgrade.
- **The third layer expert is activated for the first time (`src/runtime.ts` W4 expertdispatch)**: `leafPhaseZero? 'low': priorSelf` Instead, the tier (`assignment.effort`) explicitly configured by the person in charge in the division of labor table will be used first, and it will fall back to low only when the division of labor table is not allocated.
- **Copy synchronization**: The phase-0 description of `src/plan.ts` / `src/llm-rules.ts` has been changed from "low start" to "start by plan file / division of labor table file", which is consistent with the actual dispatch caliber.
- **Semantics remain unchanged**: The light taskplan file is originally low (the semantics of token are unchanged); family whitelist clamping, host capability clamping, self-configuration file authority, low prohibition of decentralization, etc. gateAll remain unchanged.

Also found out (not a plugin problem, but the behavior of the DSH interface itself): Switch the model at the top of the DSH web page to a model without reasoning (reasoning file) metadata (such as `yb/vanchin/deepseek-r1`), the interface will reset the previously selected inference file to the default file of the model or directly remove the field, and session will then be run at the low level of default. Countermeasure: Select the inference file back to Max each time after switching models.

## 3.5.1 — 2026-11-30 (budget management source code: three-stage threshold / continuation short word guard / quality tier)

The four sets of rules reviewed on 2026-11-30 session `session-274e5dab` have been completed into **compilable, test, and one-click Off** source code changes. All new behavior is defaultOn but retains `=0` Offswitch, which is exactly the same as 3.5.0 when turned off.

- **Continuation short word guard (the root cause, `src/plan-policy.ts` + `src/runtime.ts`)**: `retry / continue / still / retry...` Such short words no longer serve as the original text of task alone. When the previous anchor point of task can be connected, it will be automatically merged into "original task + continue command"; if it cannot be connected (context has been compressed), it will **stop the automatic decomposition** of this round and ask the user to add a sentence to prevent "short words becoming task, and the whole round of running with the wrong label". switch `DSH_WORKPLAN_CONTINUATION_GUARD=0`.
- **plan consumption three-stage threshold (`src/step-budget.ts`)**: Add **80% shrinkage file** (stop extended analysis) and **100% only supplementary file** (only acceptanceevidence, prohibit delivery of products that have not passed the gate) between the original "soft upper limit reminder → hard upper limit circuit breaker"; newly added `hardStopRatio` (default 1.0 maintains the old behavior, setting 1.2 can leave only a supplementary window), and write the melting breakpoint into the prompt copy.
- **One-time +10% certificate replenishment grace (`src/plan-policy.ts`)**: When the gate falls on the cliff of "all done but acceptance has not passed", a maximum of `cap
- **Quality tier and four bottom lines (`src/plan-policy.ts`)**: Added `evaluateQualityTier()` to encode the "bottom line file L1 / standard file L2 / perfect file L3" and four impenetrable bottom lines (correct target, unique caliber, traceable evidence, failure must be explained) into a list of defensible missing items; missing bottom lines are directly judged `L0`, any tier wrapper is not allowed.
- **Budget tier table (`src/plan-policy.ts`)**: S/M/L/XL four levels (1.2M / 1.6M / 2.1M / 2.7M equivalent billing) are bound to the default quality level and provide `resolveBudgetTier()` / `estimateCalls()` converts the upper limit into "how many more runs can be done".
- **Anchor point deduplication switch (`src/plan-policy.ts`)**: `shouldSuppressDuplicateAnchor()` provides the judgment of "the same anchor point does not duplicate injection" for injection side wiring; `DSH_WORKPLAN_ANCHOR_DEDUP=0` can Off.
- **Cost control switch table (`src/plan-policy.ts`)**: `resolveCostControls()` uniformly parses the On status of five switches, default On, explicit `0/false/off/no` Off.
- **version and manifest**: `PLUGIN_VERSION` / three copies of README install commands of `package.json` / `package-lock.json` / `src/host.ts` are unified upgraded to **3.5.1**; new `src/plan-policy.ts` and `tests/plan-policy.test.ts`.

## 3.5.0 — 2026-11-29 (Causal Order / Triplet Prompting + MACoT multi-agent collaborative thinking chain engine)

This version fully adopts **Causal Order / Triplet Prompting (Causal Ordering and Triplet Prompting) + MACoT (Multiple agent Collaborative Synthesis Thought Chain)** underlying engine ([src/causal-order-macot.ts](src/causal-order-macot.ts)), replacing the previous `DAG-Think-Twice` implementation, for users with extremely sensitive budgets to achieve **"Extremely high completion quality + extremely low Token consumption throughout the process"**:

- **Pre-verification automatic homing of acyclic causal order (`canonicalizePlanCausalOrder`, 0 additional model calls)**: `runPlanner` performs Kahn topological causal ordering before calling `validatePlan`; even if the large model reverses the order of subtask, as long as there is no true loop inside, it will be directly returned to pass (and the redundant shortcut edges absorbed by the intermediary will be automatically cut out), **directly eliminate tens of thousands of returns and reruns of the entire order Token is a waste**; if there is a real ring, it will still be strictly intercepted.
- **Single-round KV cache Triplet disambiguation micro-patch (`tripletPrompting`, 95%+ output compression)**: Use triplet `(antecedent Only then will Attempt 1 KV cache be reused to do 1 round of extremely lightweight disambiguation - no problem, just return 5 Token `{"ok":true}`, if defect only returns dozens of Token mini-patch JSON (`addEdges`/`dropEdges`/`addGuards`), **never rewrite the entire plan** (`ultra-lean` off by default, additional call).
- **MACoT structured collaborative thinking chain capsule (`extractMacotCapsule` + `synthesizeMacotUpstreamChain`)**: a compact MACoT capsule of `≤240 words` extracted from the accepted department/expert results (conclusion + key reasoning step chain + empirical facts + product path + Anti-pit rules), downstreamexpert and department stand directly on the capsule and advance incrementally; the indirect redundant ancestors identified by the triple are compressed into a 1-line pointer (unique direct file products are strictly reserved); the final result message is synchronized through `synthesizeMacotDeliveryChain` to synthesize each department delivery summary in causal order.
- **MACoT causal adaptive reasoning tier calibration (`calibrateMacotEfforts`)**: Guard high fan-out sources that are not worthy of the `low` gear to prevent error diffusion; at the same time, let the mechanical leaf nodes and **non-core downstream leaf nodes that have upstream MACoT capsule escort** be calibrated downward by 1 gear, while ensuring the accuracy of the results while cutting off the high-priced thinking chain output of `5×` billing weight.
- **Order-order bottleneck priority scheduling + moderate reflection upper limit (`orderReadySubtasksByCausalOrder` + `renderMacotExecutionGuidance`)**: downstream unlocks bottlenecks with large areas to start first (purely parallel leaf nodes remain in the original order); only prompts "moderate 1 fixed-point review, no idling reflection" at the dynamic tail of key nodes, static shared prefix and Node-0 anchor **1 Bytes remain unchanged**, completely preserving 90%+ hit rate across session KV cache.

## 3.4.3 — 2026-11-29 (mobile phone and MacBook task progress interface collapse interaction and typesetting upgrade version)

This version focuses on the **task progressinterface multi-end reading and interactive experience** (adapted to vertical screen touch on mobile phones, MacBook widescreen and narrowsidebardrawers), and builds a comprehensive interfaceupgrade under the premise of keeping the zero third-partydependency and single-source contract for status data unchanged:

- **The specific work in each step can be default (three-level collapse)**: Each `SubtaskRow` in `StageCard` reuses the native `<button>` `Collapse` component and defaultCollapse; collapse summary row directly displays the work title, responsible team/role, reasoning level, real-time percentage in progress, left status color bar and status badge; when there are 2 or more pieces of work, the "Expand/CollapseAll work" shortcut capsule button for this step is automatically provided (omitted for 1 piece), supports 4 After second polling with the parent of collapse, the existing item Expand and the new re-planned item defaultCollapse are retained.
- **Mobile version and MacBook narrow sidebar responsive layout upgrade**:
  - Introducing `@container dsh-wp (...)` container query and `@media` dual adaptation: MacBook sidebar (360px–560px) and mobile phone screen automatically switch, no longer forced three-column extrusion because the browser window is larger than 600px;
  - Widescreen (MacBook) `.dsh-wp` content area is centered and limited in width (`max-width: 1080px`), task list is changed to single column vertical layout to avoid being squeezed into narrow columns after expansion, `Guide` automatically flows into columns;
  - On mobile phones and narrow screens, `.dsh-wp-planrow-toggle` automatically switches to two-line layout, and the complete line wrapping of step names is no longer cut into four or five characters; the `SessionCard` summary is changed to a grid layout so that `PlanViz` takes up 100% of the card width; the last item of the 5-grid statistics bar is aligned left and right in full width, the group summary is naturally wrapped, and the narrow screen redundant `scrollbar-gutter` is removed.
- **Touch and keyboard and mouse details polished**: specific work items can be clicked in the entire row (desktop `46px` / mobile phone `48px`, batch button mobile phone `44px`), eliminate iOS click delay and gray box flickering, MacBook hover/press and non-cropping focus ring (`outline-offset: -2px`), and separate the visual hierarchy of phase introduction card and result/blocking prompt box.
- **version is consistent everywhere and the new layout test**: synchronously update `package.json`, `package-lock.json`, `src/host.ts`, `CHANGELOG.md`, trilingual README, `tests/fixtures/tool-surface.json` to `3.4.3`, new `tests/subtask-collapse.test.ts` Static/interactive assertions with responsive typography.

## 3.4.2 — 2026-11-28 (Full-process high-quality delivery and ultimate Token saving version)

This version is based on the mainstream large model billing and inference mechanism (output/thinking chain high weight, KV prefix cache byte-by-byte continuity, Test-time Compute allocated by difficulty), DeepSeek Harness `0.2.3-alpha.2` runtime contract, and `T7` / `T7R` / `T7D` Multiple rounds of real machine running tests and evidence collection have completed full-link quality assurance and cost reduction without sacrificing the final delivery quality of the difficult and complex task:

- **Third level cost modeswitch (`DSH_WORKPLAN_COST_PROFILE`, default `balanced`)**:
  - `balanced` (default): zero quality loss to waste fully open + planner adaptive selection according to task real complexity + subtask reserved according to real difficulty configuration + equivalent billing weight and full plan total budget double fuse;
  - `ultra-lean`: extremely poor mode, forced `low` file + tighter number of steps/budget (single session 300,000 / plan 500,000) + defaultOff automatic continuation;
  - `full` (compatible with old alias `DSH_WORKPLAN_LEAN_MODE=0`): Keep the `3.4.1` heavy three-tier process intact.
- **Really open up the cross-session KV prefix cache (the root cause)**: `buildChildSystemAnchor` (Node-0 `system/message`) strips off single-subtask/single-expert private fields, retaining only the original user requirements, hard constraints and latest re-planning changes shared by all plan, ensuring that the same plan parallel person in charge and expert have the same prefix from `system/message` to Static-First `user/message`; add `registerPlanSystemAnchor` in Pre-register before `startActivation` to eliminate `agent/created` race condition; subtask private target and A1–An acceptance manifest are changed to `buildChildRecoveryAnchor` to fully replenish during compression recovery.
- **Skip redundant Phase-0 secondary construction session + `leader-direct` tool tailoring**: `maybePlan` directly starts work for all subtask pre-registration compliance baseline under `balanced`/`ultra-lean` and retains their respective difficulty files (`balanced` does not lower the high difficulty task inference file); `leader-direct` Single sessionmode is reduced by 71% from Step 1 Hide `dsh_workplan_delegate` (3,098 words) and `dsh_workplan_instruct` (302 words).
- **Eliminate invalid steps and root expansion**: default eliminates the estimated time-consuming steps of `send_message` before the start of sub-session (save 1–2 steps per subtask), and the silent 45s chat heartbeat refresh screen (to prevent early triggering of Compaction Blow up the root sessioncache, the progress of the sidebar is not affected), and do not force low `maxTokens` to avoid the inference model truncation of retry; expertdispatch automatically inherits pre-registration to skip expert Phase-0 when `timeNotice` is missed.
- **Circuit breaker based on real spending weight + Added hard upper limit for full plan total budget + High cache hits avoid accidental killing**: Added `computeWeightedTokens` (`cacheRead×0.1 + input×1 + cacheWrite×1.25 + output×5`) and plan level total budget (`DSH_WORKPLAN_PLAN_TOKEN_BUDGET` / `DSH_WORKPLAN_PLAN_WEIGHTED_BUDGET`), `resolveProfileBudgets` dynamically expands according to the number of subtask and raises the upper limit of the original token to `6,000,000` (`balanced`) / `2,000,000` (`ultra-lean`), without accidentally killing high-quality cache (such as 93% `cacheRead` of `T7R`), accurately stopping high-output infinite loops.
- **Afterwards evidencesalvage + 1-step graceful submission grace window (complete cure 99% completed and all previous efforts wasted)**: `executeSubtask`, `settleContinuation` and `delegateTool` added `extractLatestEvidenceTextFromSession` to automatically salvage generated `WORKPLAN_EVIDENCE` evidence block direct settlement (`T7R` `d3d69363` root cause); `onPreStep` adds a 1-step budget grace window (`subtaskGraceUsed` / `delegateGraceUsed` / `graceStepsUsed`) and links `budgetGraceToolGuardReason` Lock the Alltool call (if `dsh_workplan_verify` waits for tool by mistake, it will be intercepted in 0ms and then given 1 step of plain text recovery), let `T7D` wait for the 99% completion of `BUILD OK`, and task will be handed in immediately with zero waste.
- **expert reports top-level `execution`/`verification` automatic homing + active Leader precise notification and Phase-0 emptying**: `adjudicateExpertReport` automatically returns top-level `execution` / `verification` into `phases` (fixes `T7D` expert `866b2c37` false positive `phases Missing`); `settleContinuation` and `delegateTool` dynamically parse the active leader `current?.childId` (no longer sent to the ended Phase-0 old session); `executeSubtask` drains the in-transit Phase-0 expert and salvageevidence before starting Phase-1.
- **Replanning (`replanPlan`) switch peer, UI instant placement and `directMode` persistent replay**: Extract `applyBalancedDirectPreRegistration` for `maybePlan` and `replanPlan` to share and immediately `flushPendingWorkplanUpdates(session)` at the end; `buildUpdateMessage` / `applyStatus` persists and replays `directMode`, which eliminates the problem of re-planning subtask `FIRST_STEP_MUST_BE_TIME_NOTICE` and blocking old rows.
- **main agent Asynchronous wake-up (`workplan-wake`) and death prevention, etc. `wait_agent` interception**: Incorporate `'workplan-wake`` into `PLAN_CONTINUATION_KINDS`, `notifyRootAgentInboxOnAsyncEnd` and `armAutoResume` at the end through `rootAgent.inject` / `followup` Actively wake up the main session, and use `waitAgentGuardReason` to intercept the blind 15 minutes of `wait_agent` during the active period of the background dispatch`.
- **Accurately relax zero-overhead direct access and safe fast lane**: `isDirectReadOnlyQuestion` covers read-only within 260 words, check files/explain codes/compare differences/configuration Q&A; `evaluateFastPathEligibility` Support short single-domain explicit changes without explicit file paths (while strictly rejecting root cause investigation/architecture reconstruction/cross-module task, and maintaining the bottom line of complex task quality).
- **Fix DSH `0.2.3-alpha.2` multi-round repair crash and long Chinese ban manslaughter**: Complete the `{ kind: 'model', provider, model }` `source` metadata for the synthetic `assistant` message of `runPlanner` multi-round repair, and completely eliminate the problem caused by `@deepseek-ai/dsh-llm` reading `source.replayState` `0.0s UNKNOWN` crashes and automatically downgrades the single-round attached manuscript retry when host rejects the synthesized `assistant` message; at the same time, the `elementPresent` is expanded to check the synonymous rewriting of verbs such as `reference/read/read/cite/use/reuse` and long Chinese prohibited items to prevent high-quality plan from being eliminated in the first round `CONTEXT_GUARD` Missing miscalculation.
- **Fix task progress interface anomaly and multi-subtask budget adaptive by scale**: Hard fuse plan-level runtime budget (`BUDGET_HARD_ABORT`) and user active Cancel (`CANCELLED`) isolation (`abortBudget` vs `abortDispatch`), when the budget is blown, only the currently in-transit subtask will be stopped and downstream `pending` will be juxtaposed with `phase='blocked'`, and `cancelled` will no longer be mislabeled, causing the "task progress" card on the left to disappear and the inline card conflict; `balanced` / `ultra-lean` The budget will dynamically expand with the number of subtask (`balanced` default single session 600,000 equivalent / 6 million original upper limit, full plan 1.20-4 million equivalent); in `client.ts` `plainError` and `watchdog.ts` `describeError` strip the OK sexual error internal `[stack:...]` call stack; and in `skipChildTimeNoticeEnabled` will be synchronized to skip the `noticeChannel` mount when it takes effect, and eliminate the `NOT_OBSERVED_IN_SESSION_LOG` false alarm; strengthen the anti-redundant test script and anti-large-scale `ls -R reports` discipline; clarify that the caliber change is given priority in the `PROMPT_SECTION` enhanced operation `hold` / `replan` Keep progress panel in sync.

## 3.4.1 — 2026-11-27 (macOS 27 + DSH 0.2.3-alpha.2 real machine running full forensics repair version)

This version is based on macOS 27 + DeepSeek Harness `0.2.3-alpha.2` (`deepseek-flash`) real machine running plan `wp-c04490d4-71f2-4b69-a0fa-87cdfc52ae09` 12 A complete session log was collected for evidence, and the eight underlying code root causes of All that caused subtask to repeatedly report `EVIDENCE_INCOMPLETE`, `EMPTY_CHILD_OUTPUT`, `CHILD_NOT_COMPLETED (MALFORMED_RESPONSE)` and Step-2 `tool-removal` cache breakdown were made one-time to fix the root cause:

- **RC-1 (fatal main reason) cashes in `verification.checks` synonymous field normalization and top-level `acceptance` automatic completion + F7 `noIssues:true` same-origin release**: `normalizePhaseCheckFields` (`src/five-step.ts`) and `synthesizeVerificationFromAcceptance` (`src/plan.ts`) automatically complete `{check/item/id, command/how/tool, actual/output/result}` and other synonymous fields are normalized to `{criterion, method, evidence}`, and the top-level `acceptance` that has passed the coverage verification is used to automatically complete the missing fields and uncovered numbers; `checkCommFormatCompliance` (`src/comm-format.ts` F7) and `validateRetrospective` are aligned and released. `retrospective: {"noIssues": true}`; `buildChildPrompt` results template completion `departmentSummary` example.
- **RC-2 (High) salvage `reasoning` block in final result block, cures `EMPTY_CHILD_OUTPUT`**: `resultText` and `latestAssistantText` (`src/runtime.ts`) automatically change from containing `WORKPLAN_EVIDENCE` (or Extract short conclusions (≤180 words) and complete evidence blocks from the end of the `reasoning` block of `BLOCKED:`) to prevent `deepseek-flash` from being mistakenly judged as empty output when writing the closing delivery to the thinking area.
- **RC-3 (High) Eliminate redundant large sections before handover JSON calls `dsh_workplan_verify` to trigger `MALFORMED_RESPONSE`**: `retrospective` schema of `createVerifyTool` (`src/host.ts`) supports `noIssues: boolean` and removes mandatory four-item long array `required`; The five-step prompt makes it clear that the tool is not required, and it is forbidden to repeatedly output the entire large segment of escape JSON before handing it in.
- **RC-4 (high KV cache protection) Step 1 is to read `agent/inbox/spliced`, identify sub-sessionphase, eliminate Step 2 `tool-removal`**: `firstSessionPromptText` (`src/host.ts`) and parse `user/message` and `agent/inbox/spliced` (`seq=3`, earlier than Step 1 `tools.collect`), and `detectChildToolPhase` only cache is not empty, completely eliminating the `tool-removal: dsh_workplan_instruct, dsh_workplan_verify` and 1.6 of each Phase-0 child session Step 2 token cache is invalid.
- **RC-5 (Medium) Fix plan level validation requirement rendering `[object Object]`**: `buildChildPrompt` (`src/plan.ts`) formats `{item, method, evidence}` object array into a readable Chinese description.
- **RC-6 (medium) 0 expert `direct` person in charge `report` automatically compatible + retry retains the observed `noticeChannel` + dual generation `send_message` Parameter description**: `adjudicateResult` pair 0 expert person in charge mistakenly writes `report` automatically mapped to `sources: []` `departmentSummary`; `executeSubtask` archives the first observed `noticeChannel` before retrying with subtask to avoid being mistakenly brushed when retry sub-session skips repeated notices `NOT_OBSERVED_IN_SESSION_LOG`; `leadNoticeCallForm` added DSH 0.2.3+ `agent` parameter compatibility prompt.
- **RC-7 (medium) `dsh_workplan_handoff` unique `handoffId` automatic reverse check `subtaskId` + `autoDispatch` to continue running without repeated submission `startPhases`**: `handoffTool` automatically completes `subtaskId` when `subtaskId` is not passed but `handoffId` is the only one hit; `dispatchTool` pair has been passed `autoDispatch` started with the same `planId` in the first round and plan continues to run without the second interception of `START_EVIDENCE_MISSING`.
- **RC-8 (medium) evidence notch retry feedback comes with `previousOutputDraft` and verified on-board product list**: `EVIDENCE_INCOMPLETE` / `EVIDENCE_UNPARSABLE` retryprompt directly attaches the submitted draft results and the path to the on-disk product. Sub-session only needs to repair the gap fields to submit the paper in one step, without the need to rerun the command or rewrite the product.

## 3.4.0 — 2026-11-27 (Prevent attention deviation and cure the root cause + KV prefix cache rearrangement + Extreme Province Token full-link modified version)

This version performs a full-link transformation of the underlying core module of `dsh-workplan` All (10 source code files), and solves two core pain points at the same time: **① Loss of attention in long links and context compression (Compaction) scenarios and task execution deviation**; **② KV Prefix Cache breakdown, extra session round-trips and high prices Output Token is a waste**. DSH 0.2.3-alpha.2 is compatible with the Allevidencegate system and remains unchanged.

### 1. Full-link anti-attention deviation and anti-compression amnesia (Attention & Drift Root-Fixes)

- **Node-0 immutable child session system anchor + automatic re-keying after compression**: `shadowWorkplanPromptForChild` Merge child session immutable task anchor point injection single scoped `systemPrompt.section` (strictly observe DSH 0.2.3 two paragraphs `interpolate: false` host contract), making the child session Polaris anchor physically immune to `dsh-compaction-basic` history collapse; at the same time, fail-open is connected to the compression event hook and `onPreStep` sequence number detection, and automatic re-injection after compression occurs to prevent deviation from the anchor point.
- **Eliminate planning→Execution faults and missed detection of hard prohibited items**: `extractTaskElements` upgrades the user's explicit prohibited items (`Don't/Prohibited/Must Not/Strictly Prohibited/Can't/Can't/Don't/Not Allowed`) to `hard: true` hard constraints and supports negative polarity and synonymous verb normalization verification; `buildPhaseZeroLeaderPrompt` is fully expanded (`taskAnchor` `360→1600`, `deliverable` `160→400`, `acceptance` `6×120→12×240`, `qualityRequirements` `4×120→8×240`) and complete `constraints`/`successCriteria`/`dependencyBrief`/`lessonsBrief`/`replannedReason`；`buildChildPrompt` and `buildExpertContextPacket` (budget increased to `1800/3600`) Complete transparent transmission of `knownFacts/unknowns/assumptions`, `verification`, `replanHistory` and phase target, the tail `[Anti-deviation anchoring]` is expanded to `260` characters with hard constraint reminder.
- **Replan anchor point synchronization and in-transit task abort**: `planReplan` adds `changeText` to incrementally write `taskAnchor.text` (retains `originalSha256`, recalculates `sha256`, and appends `replanHistory`); `dsh_workplan_replan` adds `abortRunning` to support directly aborting outdated in-transit dispatch.
- **Zero truncation of final postback and automatic comprehensive closing**: `appendUserMessage` will include `workplan-result` into the upper limit of length exemption; `buildResultMessage`, `emitSubtaskDoneNotice` and `dsh_workplan_status` come with each department delivery conclusion and implementation file index (the original evidence is excluded JSON); `onTurnStopping` waits for dispatch on the way to reach `deliveryReady` and automatically triggers `workplan-synthesis` once to guide main agent to output the final reply and eliminate silence to end the round.

### 2. KV Prefix Cache full health reuse and extreme Token saving (Token Economy Overhaul)

- **Lock the sub-sessiontool set, eliminate Step 1/Step 2 flip through cache**: Add sub-sessiontoolphase immutable registry (`registerChildToolPhase`) + `WeakMap` session memorization + 16 event scanning window (automatically skipped `<system-reminder>` package), tool defines zero jitter during the lifetime of the subsession.
- **Full prompt Static-First rearrangement**: Rearrange `buildPhaseZeroLeaderPrompt`, `buildPhaseZeroDelegateePrompt`, `buildChildPrompt` and `buildDelegateePrompt`, and move all dynamic department labels, subtask IDs and single effort/expert lines back to the dynamic segment. The same batch of Leaders was measured Phase-0 prefix overlap rate jumps from **0.3% to 97.7%**, across department Expert Phase-0 jumps from **0.3% to 86.6%**, and remains **>85%** with department Expert Phase-1.
- **Planner fixes retry multi-round continuation multiplexing cache**: `runPlanner`'s `useRepairDraft` is changed to 4-message multi-round continuation (`system` + original `user` + `assistant` draft + compact error list), 100% hits the first round of super long prefix KV Cache.
- **Pure concept Q&A direct + OKUnique fast lane**: Added `isDirectReadOnlyQuestion` to directly answer pure concept read-only questions; broaden the coverage of `evaluateFastPathEligibility` and prefill the legal `startPhases` and `effortOverride='low'`, skip Phase-0 lightly Direct monad session closed loop.
- **Zero Output Token automatic settlement backup + clean review**: `persistRuntimeSettlementBackup` will automatically place the complete evidence as it is (0 model Output Token) by Node runtime during `done` settlement; `validateRetrospective` supports explicit submission of clean task `{"noIssues":true}` Eliminate word-for-word review; for expert pre-registration, just pass `timeNotice.declaredMinutes` to automatically inherit the person in charge `startPhases`; eliminate `emitDelegateDoneNotices` and duplicate messages injection and `autoDispatch` are combined and mistakenly rejected.
- **Real-time steps + Token hard fuse guardrail**: Added `DSH_WORKPLAN_TOKEN_BUDGET` (default `2,000,000`) and `evaluateRuntimeBudget`, soft upper limit reminder convergence, hard upper limit forced fuse out of control cycle; added 4 new `DSH_WORKPLAN_*` capabilities switch enabled by default.

### 3. Verification and synchronization with version

- Added `tests/workplan-340-deep-overhaul.test.ts` (11 full-link transformations regressiontest), and simultaneously updated `tests/token-economy-323.test.ts`, `tests/workplan-replan-progress.test.ts` and two version assertions.
- `npm run check`, `tsc -p tsconfig.test.json --noEmit`, full test and built product consistency check All passed.
- version synchronization: `package.json` / `package-lock.json` / `src/host.ts` / CHANGELOG / three copies README / `tests/fixtures/tool-surface.json` All updated to `3.4.0`.

## 3.3.2 — 2026-11-27 (DSH 0.2.3-alpha.2 fully adapted + settlement misjudgment correction version)

This version does two things: one is to make item-by-item low-level adaptation to the destructive changes of All in DeepSeek Harness `0.2.3-alpha.2` (100% backward compatible with `0.2.2-rc.x`); the other is to fix the root cause of a settlement chain defect that will judge "evidence that has been handed over" as "evidence that has not been handed in" and freeze the entire plan. The ultimate token saving of 3.3.1 and the high-quality evidencegate system remain intact.

### 1. The root cause of settlement misjudgment (2026-11-26 session `session-ad9066eb-5ea0-45c7-9e95-4544e734e4b7` / plan `wp-6cf42e5b...` actual measurement)

Accident scene: T1 sub-session closing text has been handed over `execution` / `verification` (including review), the real gap is only acceptance item A2; but the last thing written into the ledger by the platform is "five steps evidence incomplete: phases missing", and T1 is blocked once, T2-T11 All "upstream blocked", 11 items 0 completed. Three levels of root causes, treating the root cause step by step:

- **① The on-disk settlement backup must not cover the better current return (fundamental solution)**: The old logic uniformly reads the on-disk backup first for the three types of failures "result block cannot be parsed/missing block/settlement gate returns", and as long as the backup itself is not "missing block/unparsable", it will be adopted accordingly. The backup of T1 is summary (only status/summary/artifacts/acceptance, no phases and evidence blocks), so the worse backup covers the better return: sub-session gets "phases missing" that is not related to the real gap, ledger summary is replaced with a backup JSON, and the bounded refeed (EVIDENCE_INCOMPLETE) that could have been saved is skipped directly. Now only backups with "independent settlement value" - `status=done` (equivalent to a complete legal evidence) or `blocked` with `question` (clear request, the original text of the question needs to be preserved) are accepted; the rest (`unverified` / `failed` / `comm-format` / `partial`) will be rejected and will fall back to the bounded feedback of the message path, and will be reported according to the real gap. The strictness remains unchanged, diagnostics is no longer overridden.
- **② Disambiguation of settlement backup writing instructions**: The old prompt writes "write the same JSON (with planId/subtaskId at the top level) before sending...", which is actually understood as "write a summary JSON and count it as a backup", so the backup will never pass the settlement gate, and local recovery is in vain. Now it is clearly required: Save the copy of JSON in the final result block **as is** (there are a lot of fields, including `phases`/`acceptance`/`artifacts`/`departmentSummary`); add only `planId` and `subtaskId` at the outermost level; the summary backup platform does not adopt it.
- **③ The gap prompt for successful homing is changed to the truthful copy**: When there is one less `}` at the end of the result block, `acceptance`/`artifacts` will be swallowed into `phases`; the platform has automatically returned them and read 5 acceptance, but the old prompt reads "If acceptance" "It is located after the error point and will be cut out together", which makes the subtitle session think that evidence has been cut off, and tends to rewrite the entire block (which costs token and expands the error area), and also covers up the gap that "only A2 is missing" that really needs to be filled. Now when the homing is successful, it will be truthfully stated which fields have been honed, how many acceptance have been read, and only the missing number is required.

### 2. DeepSeek Harness 0.2.3-alpha.2 deep compatibility repair

- **Fixed 100% error reporting in the Kanban interface (503 authentication service unavailable)**: DSH `0.2.3-alpha.2` removed `connection.requestRejection(req)` and replaced it with `WebServer.register({ auth })` through `webserver/authorize` to complete the Host/Origin/Cookie/Token verification and release it `peer: PeerScope` is passed to `handler(req, res, peer)` as the third parameter. This version explicitly declares `auth: 'required'` in `/dsh-workplan/plans` and transparently transmits `peer`, and explicitly declares `auth: 'anonymous'` in `/dsh-workplan/vendor/chart.umd.js`; `runtime.route()` is sequentially compatible with the old version `requestRejection`, the new version `PeerScope` and `connection.admit(request)` Direct adjustment, strict fail-closed when no authenticator is available or rejected; front-end `fetchPlans` explicitly comes with `credentials: 'same-origin'` to ensure stable delivery of `HttpOnly; SameSite=Strict` session Cookie.
- **Fix tool JSON Schema strict subset verification error**: DSH `0.2.3-alpha.2` `dsh-tools` enforces a streamlined JSON Schema subset (only `type/oneOf/properties/required/additionalProperties/items/enum/const`, plus the annotations `description/title/default/examples`). Removed non-subset keywords (`minItems`/`maxItems` and `minimum`/`maximum`) from the parameters and output schemas of `dsh_workplan_replan.changes` and `dsh_workplan_delegate.timeNotice.declaredMinutes`; the 14 tools and `plannerOutputSchema` all have zero violations under this subset, and the runtime hard checks on upper and lower bounds remain unchanged.
- **Adapt `planMode` detection under preset isolation domain (Agent Presets)**: DSH `0.2.3-alpha.2` Web profile will move `dsh-plan-mode` into the `isolate: { planMode: true }` isolation domain preset for each session. `isPlanModeActive` automatically falls back to sessionpreset domain `planMode.get(agent)` and session persistence `plan/mode` events when `sessionProjections.snapshot(session, ['plan'])` is missing. Plan mode is no longer missed in cold recovery and preset switching scenarios.
- **system prompt literal protection and new Shell tool write protection**: Explicitly declare `interpolate: false` for the main session global segment and sub-session shadow segment to prevent DSH `0.2.3-alpha.2` `dsh-system-prompt` template interpolator from unexpected `{{...}}` Throw an error and ensure that the sub-sessionprompt masking and extreme saving Token strategies continue to take effect; `isShellLikeToolName` extends to cover the new `pwsh` and `persistent_bash` of 0.2.3 preset.

### 3. Verification and synchronization with version

- Added `tests/dsh-023-compat.test.ts`: five branches for dual-generation authentication (old `requestRejection` reject/release, new `PeerScope` release/reject, `connection.admit` three results, and fail-closed when no authenticator is present), three-layer detection for `isPlanModeActive`, zero strict-subset keyword violations across the 14 tools and the planner, `isShellLikeToolName` coverage of `pwsh`/`persistent_bash`, and static assertions for the three host contracts `interpolate: false`, `auth: 'required'/'anonymous'`, and `credentials: 'same-origin'`.
- Added `tests/workplan-332-backup-quality.test.ts`: summary backup must not cover the better report of this time (refuse to adopt → feed back with real gap → done after supplementary report), blocked backup is only adopted when `question` is included, and full legal backup is still adopted once.
- The full amount of regressiontest, type check and build product passed simultaneously.
- version synchronization: `package.json` / `package-lock.json` / `src/host.ts` / CHANGELOG / three copies README / `tests/fixtures/tool-surface.json` All updated to `3.3.2`.

## 3.3.1 — 2026-11-26 (Full process anti-deviation anchoring + phase tailoring to save Token version)

This version completes the full-link anti-deviation anchoring and the second round of deep token saving optimization based on 3.3.0; the Allevidence chain (F1–F11, startPhases), anti-hallucination, write protection, approvalgate, and non-execution time limit contract remain intact.

### 1. Prevent loss of attention and deviation throughout the entire process

- **phase 0 planning visible north star anchor**: department supervisor phase 0 (`buildPhaseZeroLeaderPrompt`) with first-line expertphase 0 (lightweight `planning` context package, zero disk I/O) all carry the user's original requirements, deliverables, design and quality requirements, completely avoiding early estimation and design.
- **phase 1 Execution and final anti-deviation reminder**: department supervisor task brief (`buildChildPrompt`) and first-line experttask brief (`buildDelegateePrompt`) are added with proximate cause anti-deviation anchor reminder at the end; the final summary of the general manager (`buildResultMessage`) comes with original requirement anchor point comparison prompt.
- **Clear internal notifications crowding out conversationcontext**: `recentConversation` automatically filters all `workplan` / `workplan-*` internal notifications and no longer squeezes real user needs out of the context window.

### 2. Ultimate Token Saving Optimization

- **Cut useless tool definition according to immutable phase (KV cache zero jitter)**: Determine phase based on the first immutable prompt of sub-session, first-line expert execution period Hide `dsh_workplan_delegate` (toolinjection reduced from 4,981 words to 1,392 words, **-72.1%**), responsible for the planning period Hide `dsh_workplan_verify`/`dsh_workplan_instruct`（**-48.4%**）。
- **Static prefix maximizes reuse of KV prefix cache**: Rearrange department supervisor task book to "general protocol and plan level static prefixes in the front, single task dynamic tail in the back", shared across department parallel supervisors >3,000 Bytes have the same prefix; expert execution period rule briefing is omitted and completed phase 0 rules and expert names ensure that the prefixes of experts in the same group are consistent.
- **Streamline prompt, tool Schema and invalid historical experience**: system prompt is reduced by 17.4%, 14 tool Schema is reduced by 15.6% in total, filtering cross-department/cross-project zero relevant historical lessons and eliminating RCR context package duplicate titles and redundant reference lists; phase 0 Skip unnecessary disk reads.

### 3. Consistency and Verification

- `tests/audit-fixes-and-token-economy.test.ts` added regressiontest, and all test, type checks and built products passed simultaneously.
- version synchronization: `package.json` / `package-lock.json` / `src/host.ts` / CHANGELOG / three copies README / `tests/fixtures/tool-surface.json` All updated to `3.3.1`.

## 3.3.0 — 2026-11-25 (Underlying logic conflicts cleared + Ultimate Token-saving version)

This version has made systematic improvements to address deadlocks, race conditions, policy fights, and duplicate overhead issues exposed by auditing the underlying logic of the full source code; All quality gate, anti-fabrication evidence, and no-execution timeout contracts are retained as they are without changing the persistence schema, and the old plan can be played back as they are.

### 1. Underlying logical contradictions, deadlocks and race conditions clearing

- **Eliminate deadlocks and strategy fights**: `MIN_COMPLEX_DELEGATE_MEMBERS` default is adjusted from `3` to `1` (the `DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS` environment variable and `planDelegations({ minHeadcount })` are still supported to be increased as needed), completely eliminating `15×3=45 > MAX_TOTAL_EXPERTS_PER_PLAN(30)` The budget deadlock and the antinomy between strong coupling task and the lower limit of the number of people.
- **Fix concurrent coverage and infinite loop during runtime**: `persistStartEvidenceFile` superimposes SHA-256 short hash file by `member` name (to avoid the same subtask multiple names expert and pure Chinese expert names from stepping on each other); `auditClarifyNeed` Instead isolate clarification rounds by session and clear them when building plans; `maybePlan` puts user confirmation replies before greeting interceptions; `canResumePlan` skips `takeoverRequired===true` items; `armAutoResume` ignores `closure==='replanned'` old lines; remove redundant back-end polling and dead code after no execution timeout.
- **Fix ledger and envelope truncation**: `appendUserMessage` exempts `workplan-cancel` / `CANCEL_MARKER_BEGIN` from the 500 character limit to prevent long Cancel envelopes from being truncated; `flushPreHeadNotices` synchronizes mirror to write to the `notices.jsonl` ledger when reissuing.
- **Fix context, tool and kanban details**: `extractHardFacts` is changed to extract by type quota (to prevent a large number of paths from crowding out percentages and hashes); `deriveLeaderEstimate` relaxes the member list to `MAX_COMPLEX_DELEGATE_MEMBERS(25)` and retains the `>120960` minute fail-closed upper bound; `buildTeamBrief` Lowered single-row minimum budget from `96` to `36` to preserve All parallel sibling; `fileWriteGuardReason` relaxes unknown read-only tool with `path` no write content key; `createReplanTool` pads `reasoningEffort` field, `createDelegateTool` pads `direct`/`self_effort` Rendering branch, `createLessonsTool` fixes "prevention" typos; `client.ts` filters replanned old rows, retains detailed error summaries, fixes tier fallback and removes duplicate charts at the bottom.

### 2. Ultimate Token Saving Transformation

- **Static injection total benchmark drop 32.3%**: `scripts/measure-injection.mjs` Weighted injection dropped from **106,954 characters** to **72,415 characters** (system prompt `-42.7%`, 14 tool schema `-42.3%`, phase-1 followed by five steps `-59.6%`, experttask brief `-37.4%`).
- **experttask brief cache prefix hit >85%**: Before moving the static `rulesBrief` forward to the dynamic [your division of labor], the proportion of prefixes shared by multiple expert with department exceeds 85%, which significantly amplifies the hit of the supplier KV prefix cache.
- **Dynamic execution cost reduction**: defaultenable `deterministicFastPath` (skip simple task additional planning model call, support configuration or environment variable Off), default does not force to split 3 times expert, tighten RCR Role context package default budget (`planning=1200`, `execution=2400`).

### 3. Consistency and Verification

- Added regressiontest `tests/audit-fixes-and-token-economy.test.ts` (12 items), covering the above Alldefect fixes and saving token gatekeeping.
- version sync: `package.json` / `package-lock.json` / `src/host.ts` / original CHANGELOG / three copies README / `tests/fixtures/tool-surface.json` All 3.3.0.

## 3.2.9 — 2026-11-25 (Five context optimizations: isolation / compression / RCR / Latent Brief / ASTC equivalent implementation)

According to the five requirements of users on 2026-11-25, this version changes the plugin source code to achieve unified optimization of context cost and decision-making quality; all are incremental capabilities, no new tool is added, no persistence schema is changed, and the old plan can be played back as it is.

### 1. When to dismantle the subproxy and when to compress it in the main context

- Added `src/context-strategy.ts`: do OK independence evaluation on task text (sequential chain +3, cross-source conflict resolution +3, single final decision +3, shared variable state +3, serial dependency +1, extremely simple action +1, independent parallel -2~-4, exploration weight 0), output `lane=split|single-expert|leader-direct` with `contextMode=isolate|compressed-main`.
- The person in charge task brief added a new line [context strategy]: multiple expert must be split independently and in parallel; for strong coupling/single thread, it is clear that "it must not be split among multiple independent expert", and the person in charge `direct` or only send one expert to complete it at once.
- `planDelegations` adds a new hard gate `DELEGATE_COUPLED_SPLIT`: cross-source conflict resolution/single final decision/shared variable state and coupling score ≥3, rejection when multiple people are planned to be dispatched, and two possible routes are given: "one expert can be completed at once / person in charge direct"; this channel also exempts the minimum number of people from complex task, avoiding the unsolvable deadlock of "one person is rejected by the lower limit, and multiple people are rejected by the coupling gate".

### 2. Isolation of subproxycontext

- The exploration/retrieval/summarization category task prompts in the strategy line "First send 1 read-only scout expert, and return a briefing with ≤800 words and containing accurate reference/product paths. Other expert will reuse the briefing without repeated collection."
- dependency abstracts and brother abstracts are compressed in the same ASTC style: hard facts are retained verbatim first (single sentence ≤ 600 words, total amount ≤ budget; if exceeded, it will be returned to the precise value list + ref), and soft content is compressed into abstracts; the original text can still be retrieved by pressing `ref`, without Delete unique information.

### 3. RCR (role condition contextrouting)

- Added `src/context-router.ts`: filter by `role` (planner/leader/expert/verifier/root) and `stage` (planning/preparation/execution/verification/retro), then by must/high/normal/low, role/phase matching, relevance scoring, select entries in the character budget; `must` will never be discarded due to budget, overflow is allowed and explicit accounting is allowed.
- Omitting the entry only enters `omitted` index (id/kind/ref/reason), and the original text can still be retrieved in plan/status/product.
- Added `src/context-packets.ts#buildExpertContextPacket`: expert previously only had "task + quality requirements", now it is obtained by expert/execution (3200 words) (phase-0 only does complexity evaluation, not injection execution period package) user anchor point, acceptance A1..An, constraints, dependency products, completed brother summary, historical lessons, cross-department replies and main agent instructions; do not repeat the existing quality requirement blocks of task brief.

### 4. Latent Briefing / KV prefix cache (plugin level equivalent implementation)

- Added `src/context-brief.ts`: Sentence level distinction between hard facts (number/percent/path/hash/number/command/error code/must/must not/acceptance number) and soft content; hard facts are retained verbatim first (single sentence ≤ 600, total amount ≤ budget; exceeds the withdrawal precision value list + ref), soft content is compressed into a summary; only content that has been absorbed/duplicated/over budget is retained id/ref; the same input is reused to compile cache (up to 256 entries), and the content hashing and rendering results are stable (cache hitting marker only stays in the structured field and does not enter prompt).
- Added `src/cache-meter.ts`: read-only mount `llm/stream`, observe the `cacheReadTokens/cacheWriteTokens` actually returned by the supplier, and accumulate call/input/cache read/cache write/hit rate according to session; `dsh_workplan_status` added `cache` The field is displayed with a line "KV prefix cache"; `DSH_WORKPLAN_CACHE_METER=0` can be Off.
- This is not the KV share within the model: plugin cannot get the KV tensor; this version only does a verifiable equivalent implementation of "structured briefing + stable prefix + supplier cache metering". For the literal implementation, see `docs/literal-kv-astc-kernel-design.md`.

### 5. ASTC type soft/hard information compression

- `dependencyResultBrief` was changed from directly truncating 800 words to "hard facts first + soft summary + original citation" to avoid truncating the unique product path in the middle.
- Brothers done summary also goes soft/hard compression; `compileBrief`/`condenseText` both guarantee stable output of the same input, easy to reuse with cache hits.

### 6. Consistency and Verification

- Add/update test: `context-strategy`, `context-router`, `context-brief`, `cache-meter`, `workplan-context-329`, covering coupling gate, role/phaserouting, must overflow, hard fact retention, cache hit, llm/stream transparent transmission and only call next once.
- All `npm test` passed; the built products `lib/` and `client.js` have been synchronized.
- version sync: `package.json` / `package-lock.json` / `src/host.ts` / original CHANGELOG / triple README All 3.2.9.

## 3.2.8 — 2026-11-25 (Ending: the last 4 entries of panel caliber)

3.2.7 has completed the audit of 49 out of 53 items, and the remaining 4 are purely front-end Show caliber (does not affect the cost and accuracy), this version has been completed.

- **The replaced plan is no longer counted as "in progress"**: `superseded` and `cancelled` are both in the final state (`src/plan.ts:59 TERMINAL_PHASES`). The old implementation only filters `cancelled`, and the replaced plan is still included in the "in progress" quantity and lowers the completion rate.
- **Three "unknown value fallback" fixes**: `t()` returns `'—'` (not key) for missing keys, and the comparison of `value === key` in `deptName`/`handoffStatusText`/`levelText` never holds - unknown department is actually Show `'—'` instead of "unknown department", and the handover status is the same as tier. Now both deficiencies are covered.
- **No longer flashes "No task progress yet" when opening for the first time**: When the data has not arrived (`loading=true`), it is changed to Show "Reading task progress...". It will only say empty when it is really empty.
- **The ring and the card give the same conclusion about "unknown completion rate"**: When there is no work item, the card Show `'—'`, but the ring says `0%`. Unified as `'—'`.

Verification: `npm test` → 1513 cases passed / 0 failed. The H20 assertion of `tests/t9-hunk-contract.test.ts` is updated with the implementation (it originally locked the comparison that never holds).

## 3.2.7 — 2026-11-25 (Full audit: 53 contradictions/conflicts/overlapping/unreasonable items, root cause will be addressed one by one)

> The 6 read-only children proxy read 24 source files (38,362 lines) line by line, and used file:line to obtain 53 questions. This version has repaired the parts that can be implemented safely, and the remaining three (reasoning tier downgrade, `originalRequest` self-comparison, and clock jitter) are explained truthfully at the end of the article.

### 1. It will directly cost you more money

- **expertThe budget is written into the planner**: The planner did not know before that "the upper limit of all plan experts is 30 people", and 15 subtask × the lower limit of 3 people = 45 people. In the second half of the order, the entire order will be rejected by `DELEGATE_PLAN_EXPERTS_EXCEEDED` (the previous money is all wasted). Now prompt directly gives the budget and the algorithm of "number of phase × number of people per phase ≤ 30".
- **Exemption of single phaseplan clearly**: The person in charge’s briefing previously only said “hard blocking for less than 3 people”, but the code automatically exempts single phaseplan. The person in charge used the meaningless independent expertsession to gather the number of people. The briefing now states exemptions simultaneously.
- **`departmentRationale` no longer requires "semantic consistency"**: The platform only performs length truncation and does not perform semantic verification. The old copywriting makes the model write about 9,000 words in vain in each round.
- **Auto-resume can really be turned off**: `autoResumeMaxAttempts` used to reject `0`, writing 0 will be discarded and fall back to the default value - people who want to turn it off will get several rounds of continuation instead. Now 0 is off.
- **`step-budget` caliber alignment**: Comment "null = Off (default)", the real default is 60 steps; add `no` to the value of Off (the same caliber as auto-resume).
- **The stagnation notification is no longer misleading**: The hard-written "120 seconds" in the notification is changed to be linked to the real threshold (600 seconds). Otherwise, the person in charge will be reassigned in advance, and the same expert will be run twice in vain.

### 2. It will get stuck/it will be a waste of time

- **Five steps for real verification of expert settlement**: Added `validateLeafExecutionEvidence()`. In the past, expert only needed to submit `status:"done"` + the reporting format was compliant and it would be recorded as completed. The fourth step of execution, verification and review could be left empty - the five-step contract completely failed at the third level.
- **The handover of marker no longer hangs permanently**: `continuationPending` used to skip the death sentence forever as long as it fell into durable. After the process is restarted, the memory table is empty. The member neither fails nor sends a notification, and the person in charge waits indefinitely. There must now be a background connection waiting for this process.
- **`escalate` no longer rolls back concurrent settlement**: During the wait period of the request message, other members have been judged to be completed. The old implementation uses the old snapshot to write back the entire table, and done is rolled back to running → redispatch → the same expert is run twice. Now read ledger, only patch please ask members.
- **Concurrent dispatch no longer leaves orphan session**: Two batches of dispatch on the same tick will assign two session to the same member; the old implementation just does not cover ledger, session still burns money, and cannot find the row during settlement. Now recycle on site.
- **`self_effort` Direct paths are also recycled**: The old implementation only detects null in the background path, and the direct path still returns "Started".
- **department summary `sources` changed to exact matching**: the old implementation uses substrings, `W1` is replaced by `W10`, and the expert that misses the summary is passed.
- **`allPassed` is verified using the acceptance table**: When the model writes `allPassed:true` in `verification`, but the acceptance table retains `unverified`, the old implementation is still ignored.
- **The upper limit of 6000 words is supplemented by `checks` and review**: These two pieces could completely bypass the upper limit in the past.
- **Only one additional phase is opened in one replan**: The old implementation opens a new phase for every additional item, and a batch of 5 items hits `MAX_STAGES` and is rejected by the whole order.
- **`replan`’s `dependsOn` upper limit is 12 → 16**, which has the same origin as `plan.ts`.
- **`hold` is available under automatic dispatch**: the old implementation rejected `dispatchedAt` as long as it existed, while automatic dispatch will write it immediately - the gate must fail in the scenario it is stated to solve. Now I only refuse if "something really takes off".
- **Replanned dead rows are no longer counted as defined subtask** (the migration denominator is no longer inflated).
- **`sources` / `keywords`

### 3. Inconsistent caliber (model is misled)

- `meta.version` directly takes `PLUGIN_VERSION` (single source, no longer hard-coded in two places).
- `subtaskId` of `dsh_workplan_instruct` is no longer mandatory (runtime is allowed to be omitted).
- The `mode` enumeration of `release` is unified into `wait/async` (originally one for each of `dispatch`).
- `handoff.department` is changed to department closed set enumeration.
- The list of parallel words for the main prompt words has been completed to 9, and it is noted that "merge/concurrency/parallel" does not count as parallel words.
- The minimalist task gate Delete is "merged", and is changed to only hit at the conjunction position (`merge duplicate codes of the login module` will no longer be mistakenly rejected).
- Comprehension layer `C1`: The short reply "Agree..." will no longer be asked back when the question has been given above, and the reason copy is consistent with the real reason.
- Comprehension layer `C3`: Chinese target names (such as "Predict the trend of Kweichow Moutai next month") are no longer judged as "no target".
- The typo in the understanding layer's `/\s/` has been fixed (it was originally written `/s/`, so the letter s was treated as a space).
- The root cause of the quality requirements access control is fixed in **prompt**: `qualityRequirements` is now a mandatory field in the planner, and there will no longer be "create approved, rejected only by dispatch, and must replan".
- Planner auditing has been changed to `originalRequest` before backfilling** is executed, and the user's original text is no longer compared to the user's original text (the old problem of always having 100% coverage).
- panel: The tool result of `{ok:false}` is displayed as failure (no longer Show green "Done"); the completed subtask no longer prompts "Wait until the previous work is completed".
- `notice` ledger Write a warning when pruning the oldest row (no longer silently discard audit rows).
- `watchdog` documentation changed to truthfully state that "the production call point is only observed, not enforced, and stalled by `markStalledDelegates` convergence".

### 4. Three things to explain truthfully

1. **Non-qwen family `medium` is still downgraded to `low`**: This is the existing downgrade rule of `correctEffortForModel` (out-of-bounds files are downgraded to the nearest in order of strength), and is locked by test. This version only writes the rules into the inference rule copy (2.1 items), so that the model does not need to write out-of-bounds files, and does not change it to escalate** (escalate will increase the cost).
2. **`criterion` Clock jitter is washed to 0**: test clearly asserts that "clock jitter is not negative ⇒ 0", which is an intentional contract. The audit criterion is wrong and will not be changed.
3. **Repair manuscript 24,000 word threshold**: This is a deliberate cost trade-off (overlong manuscripts will not be reissued in full), not defect.

## 3.2.6 — 2026-11-24 (cost-based solution: minimum number of people, false death and manslaughter, expert start of construction evaluation round)

> **Background (measured, not estimated)**: session `session-da5b9915-9fcb-4d90-8948-72f7c2c04316` (plan `wp-2b766146-c360-4644-b677-38c652fa13e2`) opened in 59 minutes **32 session** (1 master + 31 sub), **846 model calls**, 978 tool calls, the cumulative resend of context is about **218 MB** (converted to about 80 million input token based on 2.6 bytes/token), and finally due to `402 Insufficient Balance` broke, deliverable not generated. The province of 3.2.3–3.2.5 token All is prompt literal reduction (root tool surface −476 characters, phase-1 briefing −115 characters, repeat self-check sentence −48 characters), which is three orders of magnitude worse than this bill. This edition has been changed to dynamic ** structural root causes **, no more word-cutting.

### 1. The minimum number of people for complex task is 8 → 3 (the first main reason for cost)

- `src/caps.ts`: `MIN_COMPLEX_DELEGATE_MEMBERS` default **8 → 3** (`DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS` can be overridden). Each member is billed independently at one time; it was actually measured that the company opened **18 customers** (2 persons in charge + 16 customers), **541 steps = 64% of the total customer service with only T3. Manpower should be determined according to the job, not according to the "lower limit".
- `MAX_TOTAL_EXPERTS_PER_PLAN` default **40 → 30**: Pressing it to 12 will reject the normal plan whole order like "5 phase × 3 people = 15", which is a similar error to 3.0.6 department summary deadlock.
- `MAX_COMPLEX_DELEGATE_MEMBERS` **Maintain 25**: The lower limit is the main reason for the cost; lowering the upper limit will only change the legal 7–25 person division of labor from "allowed" to "forbidden".
- The gate code and error code (`DELEGATE_HEADCOUNT_MIN`) remain unchanged, only the default value and copy are changed.

### 2. Faking death and manslaughter to cure the root cause (source of duplication of work)

- Actual measurement: The first wave of 7 expert (64 moves) in T3 was sentenced to "the child session has disappeared for more than 120s and has no end snapshot" after dispatch **226 seconds**, and the 7 session were immediately `turn/end reason {kind:"aborted", reason:{kind:"parent"}}` Cut off - and they continued to write session records for up to 40 seconds** after being sentenced to death (that is, they were still alive at the time); then the platform started 9 more expertsession reruns **393 steps**.
- `DELEGATE_STALL_MS` default **120s → 600s** (`DSH_WORKPLAN_DELEGATE_STALL_SECONDS` can be covered, the lower limit is 60s).
- `markStalledDelegates` adds **forward survivalevidence**: `getAgent(childId)`. If the living executable is obtained, it will never be sentenced to death; if it cannot be obtained (throws an error/unknown), it will not be moved, and "not found" will not be regarded as "dead".
- `delegateStalledReason()` takes a commission from the error copy after stagnation, renders it uniformly, and reports the actual threshold.

### 3. The person in charge pre-registers (one time for each province)

- `leaderPreRegisterEnabled()` default **false → true** (`DSH_WORKPLAN_LEADER_PRE_REGISTER=0/false/off` Off); the judgment implementation is moved to `src/caps.ts` single source, `src/runtime.ts` only modulates to avoid bifurcation of the two judgments.
- When the person in charge opens the switch, task brief adds a pre-registration note (`src/llm-rules.ts`): the member entry is accompanied by `startPhases` + `timeNotice`, and the member is exempted from running the phase-0 evaluation round and directly enters the execution section.
- The semantics are still **fail-open**: the person in charge has not filled in, filled in incorrectly or the number of words is insufficient ⇒ The member is still going through phase-0, no new reasons for rejection are added; there is no change in the platform side disinfection and word count gate.
- Basis: Actual measurement of 7 pairs of "evaluate session + execute session", the evaluation segment is **111/382 steps (29%)**, and the deliverable files produced by the model itself for evaluating session are **0**, and the only product is the start-up evidence generated by the platform (7 copies totaling 47,767 bytes, average 6.8KB); when executing session, the exploration process of the evaluation session cannot be seen and can only be redone (the same batch of T1 quotes URL is captured once in each of the two paragraphs).

### 4. Verification and version

- fail=0 / cancelled=0 / todo=1, exit=0**.
- Synchronously updated gate test: `tests/token-economy-324.test.ts` (minimum number of people, pre-registration is open), `tests/workplan-254-min-headcount.test.ts`, `test s/workplan-254-t3-deep-gate.test.ts`, `tests/workplan-low-delegation-gate.test.ts`, `tests/workplan-318-t2-defects.test.ts` (600s threshold offset from `630_000`).
- `tests/fixtures/tool-surface.json`.
- Running DSH will not automatically load new code: please **manually restart DSH** (or disable enable in plugin management). After restarting, calling `dsh_workplan_status` on the new session should call `v3.2.6` on Show.
- Fallback switch (environment variable): `DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS=8`, `DSH_WORKPLAN_DELEGATE_STALL_SECONDS=120`, `DSH_WORKPLAN_LEADER_PRE_REGISTER=0`.

## 3.2.5 — 2026-11-24 (Attention red line alignment: zero loss of unique information, only deletion of duplicates/dead codes/invisible)

> **Zqx14qzx scope description (facts, not modified)**: 3.2.3, 3.2.4 have never been submitted or published separately - the remote tag ends at `v3.2.2`, npm `latest` is `3.2.2`, and there are no submissions of these two versions in the warehouse. Their All changes only exist in the form of uncommitted workspaces, mixed in the same batch of files as 3.2.5 changes; they cannot be reconstructed without making up history. According to the user's ruling on 2026-11-24 (Plan A), the entire contents of this version of release 3.2.3 + 3.2.4 + 3.2.5 are unified, and the version number is unified **3.2.5**; the following 3.2.3/3.2.4 chapters are retained as development records.

### 1. Red line (user 2026-11-24 is destined to die, write gate test)

- All subtask perform the entire process of their own task **no loss of attention**: any content that is "the only information" will not be deleted. Recently, the conversation background and pending brother targets were token Delete and have been rolled back to All.
- Only three types of Delete are allowed: ① word-for-word repetition within the same prompt; ② dead code that will never be executed; ③ interface/disk content that the model cannot see at all. Phase copy (phase-0 residue) and contradictory sentences are not the only information, and the facts are retained by the continuation block after deletion.
- Added `tests/attention-red-line.test.ts` (4 examples) to nail four invariants: the background is still injection, the pending target is still visible, only one copy of the complete self-check sentence is left and there is a short reminder at the submission location, phase-1 does not have phase-0 obsolete process but phase-0 is still complete. Any subsequent changes to province token that violate one of the following test failures.

### 2. Save token and close consistency (P0 batch; semantics gate unchanged)

**User 2026-11-24 Red line: All subtask are prohibited from losing attention during the entire process of executing their own task. ** All deletions that are "unique information" will be rolled back (recent conversation background, pending brother targets); only three types of Delete will be retained: ① word-for-word repetitions in the same prompt; ② dead code that will never be executed; ③ interface/disk content that cannot be seen by the model at all. Phase copy (phase-0 residue) and contradictory sentences are not the only information, and the facts are retained by the continuation block after deletion.

- The schema of `dsh_workplan_update` removes `extendMs` and `criterionApproval`: `criterionV2Active()` in the production path is always false, deferred transactions and criterion v2 approval gate are not reachable, `extendMs` always returns `TIME_LIMITS_DISABLED`. The root tool surface is therefore **10,098→9,622 characters (−476/request)** and no longer induces the model to call tool which is destined to be rejected; the runtime retains the old fields for compatible reading (old logs/old clients and existing test are not affected).
- The phase-1 rule brief no longer reiterates the "first three steps must be completed first / phase-0 low activation" of phase-0: the old copy conflicts directly with the continuation block "the first three steps have been completed, do not redo", and also requires each phase-1 activation to be repaid (−115 characters/book); `buildLlmRulesBrief` adds `phase1` switch, dispatch side-passes `phaseZeroCompleted`.
- The person in charge task brief deleted the duplicate 66-word copy of "Self-check before submission" (the same sentence appears twice word for word without adding constraints), and added a **19-word** short reminder after the result template "Check yourself again before submitting with F1-F11 above" - the duplicate copy Delete does not lose information, but the position "before submission" has a short-term effect, and 30% of the cost is used to replenish the attention of this position (net −48 characters/this).
- [Rolled back according to the red line] The 1,200-word "recent conversation background" of the self-contained task was omitted in its entirety (−1,191 characters/book), but "self-contained" is just a literal inference: "it" is not written in task, but the user may have just changed the request above. The only information Delete is that attention is lost, and now it is restored to "self-contained and the most recent 1,200 words are retained, and only 7,000 words are released when reference is detected."
- [Rolled back according to the red line] The 60-word target of the pending brother has been omitted (about −64 characters/piece), but the target is the only information: it determines whether the executor should wait for this brother and whether he will repeatedly collect the same batch of input with him. Now reverted to the same line format as other states; the product visibility contract of `tests/sibling-visibility.test.ts` is not affected.
- The planner fixes the upper limit for retrying manuscripts: when `lastText` exceeds 24,000 words, the entire manuscript will no longer be resent as it is, and will be regenerated with "complete rules + error list" (the verification limit is 60,000 words, and at worst, retry can save up to 60,000 input characters each time); the manuscript is still short when it is normal size, and is fixed to prevent the model from filling in non-existent subtask out of thin air.
- `scripts/measure-injection.mjs` rewritten to measure by real role set: export `createFollowupTool` / `createHoldTool` / `createReleaseTool`, use the same `workplanToolAdmitted()` to obtain visibility (**root 11 / person in charge 4 / expert 3, total 14**), no longer count delegate/verify/escalate that cannot be seen by root session into baseline, and no longer miss hold/release/followup; at the same time, replace plan fixture with 15 subtask, real rules briefing, 1,200 words background and brother status. The old caliber 15,080 (11 parts, 3 parts with roots not visible) is thus obsolete.
- documentation Correction (README.md / README.md / README.md): 14 tool with role visibility, `hold`/`release`/`followup` Complete, split the automatic continuation (`DSH_WORKPLAN_AUTO_RESUME_MAX`) and manual continuation (`DSH_WORKPLAN_MAX_RESUMES`) into two lines, wait for default infinite at the end of the round (milliseconds can be configured explicitly), lessons injection 6 items / 2200 words, add two types of writing to the project directory `reports/` in the privacy section and correct the grep self-test.
- Actual measurement after the red line rollback of this batch (new measurement script, OK sex 15 subtask fixture): person in charge task brief **12,797 characters**, phase-1 continuation **11,524 characters**, root tool surface **9,622 characters** (direct measurement).
  The old caliber of the same fixture is the estimated value (new value + deletion amount that has been independently verified item by item, −19 new reminders have been deducted): person in charge 12,845 (+67 repeated self-examination, −48, −0.4%), phase-1 11,687 (+115 phase-0 again) Residual copy, −163, −1.4%), root tool surface 10,098 (+476 deleted schema, −4.7%). subagent tool surface (responsible person 7,389 / expert 6,886) This batch has not been moved.
  Note: "13,088 / 11,930" in the earlier draft estimated the pending target as 7 lines (the actual fixture is about 3 lines), which is an estimation error and has been corrected based on the actual measured difference; after this rollback, the net income of this batch in the subtask book is very small (only repeated self-examination), which is the inevitable price of the red line.
- fail=0 / cancelled=0 / todo=1, exit=0**.


### 3. Verification

- `npm run build` (including tsc) passed; `npm test`: **1514 cases, pass=1513 / fail=0 / canceled=0 / todo=1, exit=0** (including 4 new cases of red line gatekeeping).
- CI: The first tag run on Node 22 exposed a test nesting problem (the two children test of `tests/workplan-unparsable-retry.test.ts` are written in the parent use case callback, and Node 22 will Cancel the unawaited child test), they have been promoted to top-level use cases; repair submission `226b367` Afterwards, the tag runs Build/Test (Node 22 and 26) of `45334519374` and Release All successfully.
- Final actual measurement (`node scripts/measure-injection.mjs`, the number of characters is not the bill token): root tool surface **9,622** (11 tool, Delete 2 −476 after disabled parameters), person in charge task brief **12,797**, phase-1 continued **11,524**, experttask brief **4,813**, PROMPT_SECTION **3,663**, planner prompt **5,757**, weighted sample **107,092**.
- `tests/fixtures/tool-surface.json`.
- The running DSH will take effect after the user manually restarts it; the release product is subject to GitHub Release and npm registry registration.

## 3.2.4 — 2026-11-23 (tier security root cause + input/output token renewal; user ruling "All implemented as recommended" the second batch of the day)

baseline 3.2.3. There are two main lines in this version: ① Reasoning about the root cause of the tier link - upgrading "tier is really sent to the model and really accepted" from "guessing by model name" to "clamping by host declaration list", and the expert path completes the last two gates; ② In 3.2.3 Basically, the input/output billing area continues to be compressed, and all changes are reviewed by the same set of regressiontest (9 new gatekeepers are added).

### 1. Reasoning about tier security (treating the root cause, no more "sent but rejected")

- expert continuation (phase-1, W3) and expertdispatch (phase-0/self-configuration continuation, W4) complement host capability clamping: the old implementation only makes static family corrections based on the model name, and host is thrown before the first request when tier is not in the model declaration list `UNSUPPORTED_REASONING_EFFORT` (final state, retry does not heal itself), the entire formal execution of expert failed; now it is the same as the planner/department lead - use `llm.resolveModelInfo` to read the tier list (`resolveSupportedEfforts`) of the target model **actual declaration** before sending, the equivalent clamping in the list; the model has no reasoning Metadata (empty list) ⇒ tier field is not sent. Fixed the issue where expert would inevitably fail on the default model `tx/minimax-m3` (without inference metadata). ledger/prompt retain the original value of "Member Self-allocation File", and use the clamped value for actual sending. If it is inconsistent, console.warn will leave a trace and inform prompt truthfully.
- `supportedEffortsCache` adds 30 minutes and has a maximum capacity of 128 items: the old implementation is permanent according to `${provider}/${model}`. After the model is changed, the process will always take the old list; now it is rechecked after expiration and the oldest is eliminated when it exceeds the limit, and query failure is still not blocked.
- Planner unknown model backlog: When the model name is not in the static whitelist and the knob is not set, the backend is changed from bare `max` to "do not send the tier field" - `max` is only bare when the capability query fails at the same time. Models such as qwen4-max do not support max, and one plan will be rejected by the final state. `DSH_WORKPLAN_PLANNER_REASONING_EFFORT` explicit knobs are not affected; `DEFAULT_PLANNER_REASONING_EFFORT='max'` constants remain exported but are no longer used as runtime backends.
- `leafPhaseZero` Three-in-one judgment supplement visibility and reuse: When a member has registered a self-allocated file but reruns phase-0 due to missing evidence/estimate, console.warn will leave traces, and the registered tier will be used as a prompt reuse suggestion (if the complexity judgment remains unchanged, the same file can be submitted directly again without changing the judgment).

### 2. Input side extension

- The planner requests to split the two roles: static methodology/constraints/department table/output reduction/JSON structure into `role:'system'` (each retry in the same session is the same as multiple planning byte levels, the upstream prefix cache is a stable hit, each retry saves ~4.3K Character input); working directory/recent conversation/task original text into `role:'user'`. Directed repair requests remain a single user message; the total number of characters is consistent with the old single message caliber (`buildPlannerPrompt` spliced ​​view for test/telemetry).
- The person in charge task brief's "Communication Format Specification" was advanced to after the rules briefing (originally at the very end): the text of the specification is fixed and separated from the dynamic block (background/dependency/Brothers' Progress/Failure Feedback), and the front section is requested to be byte-level stable across retry; not a word of the text has been changed (same source of fact as verification gate).
- Complexity basis supports minimalist enumeration: `complexityReason`, choose one of three (facts=task facts are many and complex / dependencies=cross-module and cross-system dependency / verification-difficulty=high verification difficulty) and prose `complexityRationale`, choose one of two; ledger uniformly falls into `complexityRationale` (prose first, no prose) The original text of the enumeration), the sterilizer has zero modifications; if both are missing, it will be rejected. The fixed output of self_effort is pressed from a paragraph to a word each time.

### 3. Output side extension

- F11 department summary sources Just write the expert name (formerly "expert name: a key result"): the result sentence is automatically completed by the platform from each member's settlement line summary in the completion notice (the entries with matching member names and colon descriptions are retained as they are; ledger departmentSummary is archived as it is, and only the notice of main agent is returned). Based on a division of labor of 25 people, each settlement saves ~1,000 characters of model output.
- Final result reply length limit (prompt side): text ≤800 words (conclusion, product path, legacy items), details should be placed in product files and result blocks, and evidence JSON will not be repeated - the final summary of the old implementation is completely unrestricted.

### 4. Full budget gate (O6/O8, the behavior remains unchanged)

- Added the upper limit of the total number of planexpert `MAX_TOTAL_EXPERTS_PER_PLAN` (default 40, environment variable `DSH_WORKPLAN_MAX_TOTAL_EXPERTS_PER_PLAN` adjustable): old implementation 15 subtask × 25 expert = 375 expert ⇒ about 781 LLM round, without any global gate. Before distribution, the total number of registered delegates of all plan is counted + the members who really want to be newly activated in this round. If the over-limit order is rejected (`DELEGATE_PLAN_EXPERTS_EXCEEDED`, two ways out are given: "streamlined division of labor / split into multiple rounds of plan").
- Complex task ≥8 people lower limit open environment variable `DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS` (default is still 8, the behavior remains unchanged; illegal/default falls back to 8); single phaseplan (stages.length === 1) automatically exempts the lower limit - "can be split in parallel" 8 The lower limit of people's order phasetask will only create an unsolvable deadlock.

### 5. Optional person in charge pre-registration (O1, defaultOff)

- Environment variable `DSH_WORKPLAN_LEADER_PRE_REGISTER=1` (or true/on) enable: The entry in the division of labor table can be accompanied by the member's `startPhases` (step 1/2/3 of the five steps evidence) and `timeNotice` (pre-start estimate). The platform will register the member when dispatching (the information is written by the person in charge, and delivery is deemed to have been delivered). Members are exempted from running phase-0. Evaluation round, direct continuation of phase-1 with division of labor table - one full round for each province (accounting for about half of the total output). evidence is sanitized by `sanitizeStartPhaseEvidence`, and the estimate is verified according to the same criteria as self_effort; any one is missing/illegal ⇒ The member still goes to phase-0 (fail-open, no new rejection reason is added). Register and write three advanced channels (delegateSelfEfforts/delegateStartPhases/delegateEstimates), restart/playback is not lost; consolidation.assignments disinfection whitelist and delegate tool schema expand fields simultaneously. defaultOff is an intentional choice: the pre-registration changes from "Member self-allocation" to "Responsible person allocating files", which is a behavioral change and leaves the user with an explicit choice.

### 6. Make it clear not to do it (retain/give up after evaluation, with reasons)

- The team briefing omits the pending sibling: tests/token-economy-320.test.ts. Pin the "parallel sibling must still be visible" contract (the executor needs to know that the parallel department has not started yet to avoid idle waiting or repeated collection), and cancel the pruning.
- tool output.schema "Clean": After verification, it is confirmed that it is not dead code - host dsh-tools uses it to do tool result verification (INVALID_TOOL_OUTPUT) and rendering projection, keep it.
- Comprehensive static pre-rearrangement of subtask: only communication specification pre-rearrangement is completed; the benefits of comprehensive re-arrangement are not as large as OK but regression (73 test references, two "upper/lower" self-references), so it will not be done.
- STOP_STEER_LIMIT Adjustment: The original suggestion that "the second steer only sends tool calls" requires host capability support. Simply downgrade will change the delivery semantics and is not implemented.

### 7. Verification

- `npm run check` (tsc --noEmit) passes.
- `npm test`: **1491 cases, pass=1490 / fail=0 / canceled=0 / todo=1, exit=0**; 9 new cases gatekeeping (tests/token-economy-324.test.ts): single phase exemption ≥8 people minimum limit, MIN environment variable coverage and illegal fallback, planner system+user split (content/role/spliced view), planner two role request real assertion, capability cache same key hit and capacity elimination, empty list return, pre-registration switch analysis, F11 expert name contract, pre-registration payload transparent transmission.
- `node scripts/measure-injection.mjs` Actual measurement of the final state (the number of characters is not the bill token): PROMPT_SECTION 3,663 (+84: Add a new line of final reply length constraint); the total of 11 tool schema is 14,797 (delegate 3,980, +O1/after enumerating fields, it is still ≤4,500 Budget); Planner prompt 4,551 (unchanged, but the static part has been moved to the system role); Leader task brief 7,081 (communication specification transposed); experttask brief 3,276 (unchanged); Five-step full text/continuation 2,587/1,323 (unchanged); Weighted sample 74,796.
- version unified **3.2.4**: `package.json` / `package-lock.json` (two places) / `PLUGIN_VERSION` / `meta.version` / three copies README badges and install commands / `tests/fixtures/tool-surface.json` / version asserts test.
- The running DSH will take effect after the user manually restarts it.


## 3.2.3 — 2026-11-23 (Province token: input side prompt compression + output side template streamlining; gate semantics unchanged)

baseline 3.2.2. This version only compresses the "duplicate, polite, and omissible" prompt and output templates, and does not change any check fields, enumerations, thresholds, error codes, and dispatch/acceptance/delivery semantics; changes are reviewed by the same set of regressiontest, guard assertions, and boundary probes.

### 1. Input side (7 src files, +195/−512 lines)

- System prompt segment (PROMPT_SECTION): 5,314 → 3,579 characters.
- 14 tool schema behavior long text: 22,621 → 16,124 characters (required/enumeration/threshold/error code All reserved).
- Planner description: 6,548 → 4,622; person in charge task brief (including §5.5 reporting sentence): 11,119 → 8,676; experttask brief: 5,006 → 3,678.
- phase-0 two copies of task brief: 2,301 → 1,799; five-step full text version/continuation version: 3,659/1,876 → 2,601/1,325; communication format F1–F11: 1,993/1,815/551/726 → 1,304/1,223/359/445.
- The actual measurement of the final state of this version injection (`node scripts/measure-injection.mjs`, the number of characters is not the bill token): PROMPT_SECTION 3,579; 11 tool schemas total 13,855 (delegate 3,038 / verify 2,454 / replan 2,044 / update 1,999); planner prompt 4,551; person in charge task brief 6,961; experttask brief 3,276 (3.2.3 added shared file discipline 128 characters); five-step full text/continuation 2,587/1,323; a weighted example of 5 persons in charge + 5 experts 73,170. **44,060 → 31,352, `reports/t5-probes/measure-injection.cjs`, 317/251 assertions and 20/20 probes in the previous draft are not reproduced in this repository without scripts/reports and are not used as actual measurements. **

### 2. Output side (3 src files + 1 regression use case, +67/−26 lines)

- Result block template: 452 → 293 characters for continuation, 903 → 458 characters for non-continuation; submission instructions 1,164 → 622 characters.
- There is no consumer optional field demonstration and done empty placeholder in the Delete template; `criterion` is changed to a numbered demonstration, and evidence still relies on the top-level `acceptance` for each item.
- Correct the real conflict: `dsh_workplan_verify` self-check path also automatically generates checks based on the planacceptance entry, using the same set of completion logic as the settlement gate; checks/allPassed written in the model will not be overwritten.
- Unify three "checks can be omitted" copywriting (`src/five-step.ts` two places, `src/plan.ts` one place) to eliminate the contradiction of "prompt says it can be omitted, but verify is rejected".
- The upper limit of the report text is 600 → 200 words (3 sentences).

### 3. Cure the root cause of the failed path (newly added in this round, All remains the original gate)

- W1 planner verification failed: the entire rule/department table/conversation background will no longer be resent from the second time, and the directional repair of "to-be-repaired issues + previous round of original text + repair of the roll call field only" will be changed prompt; three gates, 3 times upper limit, CLARIFY/CONTEXT one final state, DEVIATION Strictness and final hard failures are left intact; transport/timeout/abort class failure fallbacks are intact prompt.
- W2 child session failed to settle: unparsable / result block is missing / settlement gate returns to the three types of shared disks. The settlement backup is checked first (freshness `mtimeMs >= startedAt` + planId/subtaskId ownership + strict re-judgment + reject bad backup). If the hit is successful, it will be settled in place, and a new child session will no longer be created in vain; if the hit is not hit, the original EVIDENCE_* bounded feed will still be used. `verification:'failed'` does not trigger a rereport.
- W3 has planned to undispatch: same as task (sha256 + sourceMessageIds comparison of buildTaskAnchor) and phase pending / no hold / no SALVAGED / no pending changeRequest, reuse the original plan, only send a lightweight notification and dispatch; `DSH_WORKPLAN_REUSE_UNSENT_PLAN=0` But Off, plan-first (autoDispatch:false) only prompts and does not replace dispatch; any gate does not satisfy the preservation of the old "Cancel parallel planning" semantics.
- W5 automatic continuation amplifier: dispatchPlan records the `subtaskId:status:revision` fingerprint before resetting the state; if the fingerprint does not change at the end of a round, `NO_PROGRESS` will stop continuation to avoid "restarting session repeatedly without writing anything"; old records have no fingerprint fail-open, and the upper limit of 2/4 remains unchanged.
- W6 starts evidence and repeats injection: retry feedback and leaf self-continuation give priority to only injection file reference + blueprint/index summary (`renderStartEvidenceBrief`). If writing fails, it will automatically fall back to the verbatim full text; not a word of the evidence content will be lost.
- Extremely simple action fast path (user has authorization, defaultOff): configuration `deterministicFastPath: true` or `DSH_WORKPLAN_DETERMINISTIC_FAST_PATH=1` only enable; only if "no active plan/non-planMode/non-approved gate/8–400" When "word/single action verb/single file path/no reference contradiction/single department/non-analysis request" All is satisfied, the code directly generates the single subtaskplan, completely skipping the planner LLM; still going through the same `validatePlan` + `validatePlanContext` three gates, any doubtful points will fail-closed and fall back to regular planning. defaultOff is an intentional trade-off: it omits the decomposition and conflict analysis capabilities of the planner, and is only suitable for simple task explicitly authorized by the user.
- Gate phrase recovery: restore "To execute your own task, you must first complete the first three steps of the "five-step work method" above" "The first three steps evidence have been reviewed by startPhases Submit and register together, and it is prohibited to enter execution and redistribution without registering qualified evidence. "Based on all the results completed in the first step, what resources, what tool, and specific implementation plans are needed to study" three user-mandated original text caliber (old regressiontest verbatim assertion).
- Sequential reasoning chain radical cure (new in this round): Add pure function `detectSequentialChainTask` (first...then / sequentially / step by step / Nth step / serial / chain / based on the previous step / last step, machine can be recalculated, no semantic guessing). `planDelegations` adds a new hard gate in the same entry of review/dispatch: the chained parent task cannot be split to multiple independent expert (`DELEGATE_SEQUENTIAL_CHAIN_SPLIT`), and only one person can be completed from beginning to end at one time (exempting the lower limit of complex task ≥8 people - the lower limit is a parallel split design, otherwise "≥8 people will be rejected by the chain gate and 1 person will be rejected"). "MIN gate rejection" will cause a deadlock without solution); low/unconfiguration files can still be executed personally by the person in charge with `action="direct"`. The gate position is before the upper and lower limits of the number of people to avoid misleading rejection reasons; the person in charge /experttask brief simultaneously informed that only references to products that have been placed are transmitted across subtask, and no reasoning summary is used to replace the conclusion.
- Chained direct executiontier (new in this round): When the sequential reasoning chain task is executed by the person in charge, it must not start in the low file - the person in charge must first evaluate the complexity by himself, and then submit the self-assessment complex file `reasoningEffort` (qwen model: medium/xhigh; non-qwen: high/max, with `allowedEffortsForModel` The legal gathering of the family shall prevail). Missing → `DELEGATE_DIRECT_CHAIN_EFFORT_REQUIRED`; Explicit low / illegal value / non-legal file of this family → `DELEGATE_DIRECT_CHAIN_EFFORT_INVALID`; After hit, `effortOverride` is set according to the self-evaluation file durable, and the platform uses this file to continue phase-1 to execute the whole chain in person. The empty division of labor table direct executionmarker and "no more splitting (chain gate still blocks multi-person splitting)" remain unchanged. The original low direct execution semantics of non-chained tasks remain unchanged; the description of delegate tool and the briefing line of person in charge/department are updated simultaneously.
- Shared variable state cure (new in this round): `dispatchPlan` adds a mutex lock according to the normalized absolute path (`inputs` + `outputs`, `resolveArtifactPath` has the same origin) in the outer layer of `runSubtask`: subtask of overlapping products is strictly serial, no overlapping keys are released directly, and the original concurrency is with `MAX_CONCURRENT=5` Unchanged; `dependsOn`, single writer to prevent duplication, quality gate and All original rejection reason remain unchanged. experttask brief has added a hard rule of "write only the products declared in this task outputs and your own reports/wp-member-*.json, and do not write shared files concurrently".

### 4. Verification

- `npm run check` (tsc --noEmit) passes.
- `npm test`: **1482 cases, pass=1481/fail=0/cancelled=0/todo=1, exit=0**; 23 new cases gatekeeping: long anchor point deduplication, no repetition/no repetition of caliber, verify schema (tests/token-economy-321.test.ts), 5 cases of unparsable dispatchplan (tests/workplan-324-reuse-unsent-plan.test.ts), 2 cases of W2 fresh/stale backup (tests/workplan-unparsable-retry.test.ts), fast path qualification + W1 Directed repair + W5 fingerprint + W6 summary 4 cases (tests/token-economy-323.test.ts), sequence chain is not broken (including two cases of chain exemption ≥8 people minimum limit and exemption not expanded) + shared status mutual exclusion 7 Example (tests/workplan-323-chain-and-shared-state.test.ts), chained direct executiontier 5 examples (tests/workplan-low-delegation-gate.test.ts D2b-1...D2b-5: missing file rejection / low rejection / four-family combination release and effortOverride placement / out-of-boundary file rejection / non-chain semantics unchanged). Corrected the conflict between the two fixtures of the old quality gate test and the same product (changed to different products, keeping the test only inspecting the quality gate).
- `node scripts/measure-injection.mjs` can reproduce the actual measurement; output to stdout, the number of characters is not token.
- version unified **3.2.3**: `package.json` / `package-lock.json` (two places) / `PLUGIN_VERSION` / `meta.version` / three copies README (README.md, README.md, README.md) badges and install commands / `tests/fixtures/tool-surface.json` / Two hardcoded version assertions.
- The running DSH will take effect after it is manually restarted by the user (the user has confirmed that the restart is completed on 2026-11-23).

## 3.2.2 — 2026-11-22 (Save money: no longer let the model copy/repeat the same text; consistency solves the root cause)

This version changes "the same text copied repeatedly by the model and received repeatedly" to be generated once by the platform or carried on demand; it does not change the function or delivery semantics. The baseline is 3.2.1, and this session is modified to unified version 3.2.2.

### 1. Savings by entering token

- The planner no longer outputs `taskUnderstanding.originalRequest`; the platform backfills from the user's original text (maximum 8,000 words, same constant as wire check).
- Planner conversation background on demand: task takes 7,000 words when there are references such as "it/this/B/previous item", and only the latest 3,000 words when there is no reference.
- department/experttask brief: 7,000 words are referenced when actually distributed, and only the most recent 1,200 words are included without reference; direct call/old test still defaults to the complete background, without destroying the old contract.
- When `buildLlmRulesBrief({tier:'department'})` is included, task brief no longer repeats the approximately 1,300-word responsible person paragraph; only the briefing does contain "department leadmandatory process" marker is omitted, otherwise it is automatically retained.
- tool manual streamlining (schema field/type/required/enumeration/error code unchanged): `delegate` 7,280→4,121 characters, `update` 3,471→2,895, `dispatch` 2,386→2,053, `verify` 3,426→3,193; export tool total 24,061→19,760.
- Only one copy of the "global task" of the plan message is duplicated with the user's original text anchor; only the first 4,000 words of visible anchors are deduplicated when they indeed contain the full text, to avoid "same as above" but unable to see the full text.

### 2. Savings from outputting token

- The subagent result block only writes the top-level `acceptance`; the platform automatically generates `phases.verification.checks` and `allPassed`, and the model is no longer required to write the same acceptance table twice. The model has been written by itself; if `acceptance` is empty, it will still fail according to the old rules.
- The planner output adds "simplification" hard requirements: each string is ≤ 200 words, and only one key point for each of contradictions/risks/verification/practiceLoop of simple tasks can be written.

### 3. Consistency cures the root cause (the root cause sessionreview is discovered and repaired)

- Unify `MAX_ORIGINAL_REQUEST_CHARS = 8000`, backfilling and verification have the same source; 8,001 characters are explicitly rejected to avoid "long task playback only explodes".
- Deduplication only looks at the actual visible 4,000-word anchor points; super-long task no longer loses global task text.
- `compactBackground` defaultOff, real dispatchOn; retain the old "complete background without double truncation" contract.
- `recentConversation` is changed to retain the latest content (originally, header truncation is used, and the latest news will be lost if the window exceeds one line).
- When the reference detection fails, fail-open retains the complete background; the task brief build will not fail due to detection exceptions.
- The two sentences "avoid taking detours" and "action=status to check the progress" that were lost when compressing the briefing were replaced.

### 4. Code/RPA Conclusion

- The fixed format/assembly has been handed over to the code: user original text backfill, acceptance table generation, conversation window selection, plan message deduplication, tool manual declaration page.
- Retain model calls: planner (task decomposition judgment), department/expert execution, review and final synthesis; phase-0 complexity self-evaluation is the "subagent own judgment" required by user rules and is not replaced by code.
- There is no need to change notification frequency, order, concurrency semantics or concurrency semantics.

### 5. Verification

- `npx tsc -p tsconfig.json --noEmit` passed.
- `npm test`: **pass=1454 / fail=0
- Added `tests/token-economy-321.test.ts` 6 Examples: Missing `originalRequest`, on-demand background, briefing deduplication, automatic generation of checks, budget cap, 8,000/8,001 boundary.
- version unifies **3.2.2**: package.json/package-lock.json (two places)/`PLUGIN_VERSION`/`meta.version`/README (Chinese and English)/tool-surface fixtures.
- The running DSH needs to be manually restarted by the user to take effect; after the restart, the build fingerprint of `dsh_workplan_status` is checked against the actual build.

## 3.2.1 — 2026-11-22 (T4 root cause: let brother department be seen, let dependency gap be named, let termination be collectible)

3.2.0 solves the problem of "repeated payment for the same text"; this version solves the problem of "repeated collection of the same batch of facts". Real incident `wp-33c002f6/T4`: T3 has delivered market information/funding facts, but T4's `status` only returns the delegates of its own department, and you cannot see which step the brother has completed or which file the product is in; in plan, T4's `inputs` also says "Open policy and industry data (to be confirmed)", but `dependsOn` only lists T2. T4 can only be collected again by myself. 3.2.1 does not add model calls directly initiated by plugin, but only changes the information visibility and reuse rules; when the brother completes the prompt, it will enter the person in charge context, which may allow it to process one more step. It has been capped by "Each person in charge can have at most one plan":

### 1. Brother department is visible in real time (treating "don't know")

- When subtask is done, the platform will automatically send a **one-line** notification to other department lead that are still running: who has completed it, 1 placed product path, reusable; no summary attached, no confirmation required; each person in charge can have at most one plan (only responsible for waking people up, complete index still has status), to avoid 13 department notifying each other and generating 150+ resident message.
- `dsh_workplan_delegate(action="status")` Added `siblingSubtasks`: up to 12 brothers plan and index, done first, with status, title, up to 2 placed products, done line 80-word summary; if there are done brothers, `siblingHint` is attached.
- The brother briefing of the task book uses the `status.artifacts` real path for the done brother (return the plan product only when there is no registration); when there is a done brother, there is an additional "brother reuse" rule: first look at the status, and if you can read and use it, don't repeat the collection.
- When a member is still running, the status returns `runningHint`: Do not rewrite its layer, collect/collect it first, and then rewrite it after confirming failed.

### 2. The dependency gap is named in planphase (to cure "dependency less settings")

- Planner hard rules: downstream inputs require shared facts such as market/fund/share/policy/industry data, etc., and when there is a sub-task specifically producing this data in the plan, it must be written to `dependsOn`.
- The plan message adds a read-only "dependency self-check": when subtask inputs contain undetermined items such as "to be confirmed/pending/TBD/unknown", and the prequel contains data-type products, the reusable prequel ID is named and `dependsOn` is prompted; it only warns, does not automatically change plan, and does not block dispatch.

### 3. The termination notice can be incorporated (to treat "whole layer rewriting")

- The termination notification of third-layer failure/interruption/empty round/stagnation/abnormal settlement has added "placed settlement backup (can be compiled and verified first, rewriting of the entire layer is prohibited)"; when there is no settlement backup, clearly write "not found", and the person in charge will no longer be asked to rewrite from scratch based on impressions.
- Reuse the existing `probeDelegateLandedArtifacts` read-only probe, do not add new writes, and do not change the termination decision.

### 4. The replacement queue is visible (fixing "all 8 rows are running and no new members are seen")

- When there are not enough concurrency slots, new members will be queued with a placeholder entry of `childId=null`; the old status shows both "queuing" and "really running" as running, and the person in charge mistakenly thinks that the replacement has failed or been reset.
- Now status only adds `queued: true` (no change to storage, no change to gate), and returns `runningHint` (session is really running) and `queuedHint` (queued, not failed, and will not start automatically when the budget is exhausted; dispatch again will give priority to starting new members, and then retry failed Old members (old members may still queue up when there are many)); new members in ledger are no longer "invisible".
- When a mixture of "new members + old members who failed last time" is dispatched, the new members will be started first, and the old members will still be queued up; this will prevent the old failed members from occupying the concurrent slots in the original order, and the new members to be replaced this time will continue to be squeezed back into the queue.
- What this solves is "misjudgment" and "replacement being squeezed out by old members", rather than relaxing dispatch: the actual placement/activation is still determined by the original concurrency budget and dispatch gate.

### 5. Cost Boundary

- Each brother notification is ≤320 words, and each person in charge can have at most one; status brother index can have a maximum of 12; task brief reuse rules only appear when there are done brothers; plan self-test only appears when "undetermined input + data type preamble".
- The queued/running split only reads derived fields and does not add persistence; plugin does not directly initiate model calls.
- plugin does not directly initiate model calls; the brother completion prompt may allow the person in charge to handle one more step, and has been capped at one per person; there are no changes to dispatch rules, acceptance, settlement, timeout, concurrency, permission semantics; only the startup order of new members is adjusted during replacement (new members failed before the old ones, and the old members are still retry).

### Verify

- `npx tsc -p tsconfig.json --noEmit` passed.
- `npm test`: **1449 cases, pass=1448 / fail=0 / canceled=0 / todo=1, exit 0** (added `tests/sibling-visibility.test.ts` 8 cases; tail `[run-tests] pass=1448 fail=0 canceled=0 exit=0`).
- version unifies **3.2.1**: package.json/package-lock.json (two places)/`PLUGIN_VERSION`/`meta.version`/README (Chinese and English)/tool-surface fixtures.
- This change only affects the plugin source code and built products; running DSH needs to be manually restarted by the user to take effect (plugin does not automatically restart).

## 3.2.0 — 2026-11-22 (Remove derivable, reusable, and already on-disk content from PPC)

This round continues the structural savings of 3.1.9: no new model calls are added, no changes are made to dispatch, acceptance, and delivery semantics; only three types of content that are still paid repeatedly are processed - the evidence that has been registered in phase-0, the brothers/lessons/templates that can be cut off in task brief, and the lengthy text for main agent.

### 1. Submit the paper and start working evidence without re-copying it (save output token, and solve the problem of "too little copying is returned")

Starting from 3.1.1, the `phases.planning / phases.preparation` registered in phase-0 is required to be copied word for word during settlement. The phases of the real sample `wp-33c002f6/T4` have a total of 6,240 characters, of which planning 1,928 + preparation 879 = **2,838 characters (45%) are re-copies**; thin copies will also be returned for re-crossing by consistency comparison. From 3.2.0:

- The platform uses the durable registration evidence as the default value: only write `execution/verification` (and top-level acceptance/artifacts/report) when submitting the application, and the missing planning/preparation is automatically filled in at the **field level**; the fields written by the submission itself are retained as they are, and the platform will merge and settle the account again, and no registration content will be lost.
- Settlement verification, `dsh_workplan_verify` fourth step verification, communication format F3 are all of the same caliber; old plan/old playback without registration evidence still requires four complete groups, zero migration.
- The registration evidence automatically incorporated into the platform will no longer count towards the upper limit of "phases totaling 6,000 words" to avoid saving output and creating new sources of returns.
- It is actually measured that the same sample can output **2,838 characters/department**; based on 13 department, it is estimated to be about 3.6 10,000 characters.

### 2. Compression of task brief structure (save input token, pay less for each step)

- dependency result summary 1,200→**800** words, product citations 8→**5**; the complete original text can still be read from products/session.
- Brother briefing: target 120→**60** words, product 120→**80** words, completion summary 200→**80** words, the whole block 2,000→**1,500** words; dependency items are still listed separately from the upper dependency block without duplication.
- Historical lessons: 8→**6** items, 3,200→**2,200** words; add the same deduplication as theme (take the first 30 words of the prevention hard rule as the key), and the same rule will no longer be paid twice for multiple approximate memories.
- When the global task and the "original user request" anchor point are duplicated, only one copy of the anchor point is retained (saving about 500–1,200 words/task brief).
- phase-1 settlement template 992→**541** Words: Omit the planning/preparation example, leaving only the execution/verification and top-level fields; it is clearly written at the top of the template that "the platform will be automatically incorporated, do not copy again."

### 3. Text report length limit (provincial output token)

Phase-1 task brief requires the visible text of main agent **≤600 words**, details of the product and structured evidence blocks, and repetition of evidence JSON is prohibited. T4 The text of the real person in charge is 9,780 characters (including the evidence block). The problem that the narrative part is repeated in three copies of the departmentSummary/evidence block is convergence.

### 4. Unify the local and overall calibers (revise the epicycle together)

- The five places of connection prompts, five-step streamlined version, settlement template, verify success prompt, and F3 gate used to imply "must be copied again" or "return if planning is missing". Now they are unified into "with registration ⇒ can be omitted, and the platform will automatically incorporate it; without registration ⇒ four sets are complete".
- When handing in only half a group of planning (for example, only writing problemAnalysis), fill it in by field. It will no longer be mistakenly rejected due to `planning:{}` empty objects or half a group of contents.
- The copywriting of the "renderStartEvidenceBrief", "buildPhaseZeroContinuationHint", and feedback message paths have been changed simultaneously, so that the model will no longer be charged repeatedly for registered content.
- Preserve safety net: if the registration entry cannot be accommodated when the union is capped at 20 entries, the thinning will still be used to return and the original registration text will be fed back; the history playback semantics of `requirePhases:false` remain unchanged.

### Verify

- `npx tsc -p tsconfig.json --noEmit` passed.
- `npm test`: **pass=1440 / fail=0
- version unifies **3.2.0**: package.json/package-lock.json (two places)/`PLUGIN_VERSION`/`meta.version`/README (Chinese and English)/tool-surface fixtures.
- This change only affects the plugin source code and built products, and does not add new model calls; the running DSH needs to reload the bundle (restart DSH, or disable enable in the plugin management) before it takes effect (plugin does not automatically restart).

## 3.1.9 — 2026-11-22 (Structured province token: plan envelope migration + root tool surface cropping + task brief deduplication + continued five-step streamlining)

This round does not add new model calls, does not change any dispatch/acceptance semantics, and only deals with the structural waste of "the same information is repeatedly sent to the model context". The four changes first quantify the real sample, and then fall to the source code.

### 1. plan news: The complete plan has moved into source.durable, and the visible text has been changed to a compact skeleton.

The old version of `buildPlanMessage` puts the whole package of `{planId, sessionId, plan}` JSON into the visible text of the chat message. realsample
The plan message of `session-93ffa230` is **23,071 characters** (including JSON 22,108). This message is permanently left in the main session.
The payment is repeated for each model step thereafter.

Starting from 3.1.9: the complete plan is entered as is in `source.durable` (same envelope mechanism as result/cancel); only visible text is retained
Summary, user task original text anchor, phase/subtask goal/dependency/acceptance/quality skeleton and next step. The same real plan visible text
**23,071 → 5,262 characters (-77%)**. `parseWorkplanMessage` reads durable first, old messages fall back to old text markers,
There is zero migration of session; planmode, approval gate, and automatic dispatch copywriting remain unchanged.

### 2. The root sessiontool surface: Hide and the three roots session will inevitably fail to adjust tool

`dsh_workplan_delegate` requires `parentSession` (root session does not have it), `dsh_workplan_escalate` needs to be registered
childId or third-level leaf context, `dsh_workplan_verify` needs `parentSession` to check the parent plan. The three are at the root session
The call will be hard rejected by the runtime, but the old version still replaces the instructions injection with session. 3.1.9 Only on the "declaration side" Hide:
Root session can see tool 14→11; press runtime `request/header` actual measurement, the workplan tool description of the real injection model
**26,631 → 15,046 characters (-11,585, about -43%)**. department lead/The third-level expert’s tool surface remains unchanged.
The permission hard check inside execute is also unchanged. The judgment is still fail-open (the unknown session without header continues to be full).

### 3. department leadtask brief: The dependency result is removed from the evidence block, and the brother briefing does not duplicate the dependency item.

The old version of `buildChildPrompt` renders the entire `status.summary` of the dependency item (the real sample two dependency blocks are 6,673 characters,
It often contains upstream `WORKPLAN_EVIDENCE` JSON), and then "Brothers department Progress" lists the same batch of dependency items again.
Starting from 3.1.9:

- The dependency summary first removes the `WORKPLAN_EVIDENCE` block, flattens the blanks, and cuts each line to **1,200 characters**; the product refs are retained.
  The complete original text can still be read from products/session without losing any information.
- `buildTeamBrief` adds `excludeIds` to exclude the IDs that appear in the "Known results of the dependency subtask" above;
  If there are no parallel brothers after exclusion, keep the sentence "dependency item is already in a single column above", and the block will not disappear out of thin air.

The dependency block of the same real owner task book dropped from about 6.7KB to about 2.6KB (based on the upper limit of two dependency, each 1.2KB).

### 4. Continuation of phase-1: Only the fourth/fifth steps will be discussed, and the first three completed steps will not be repeated.

The old version of each person in charge/expert phase-1 task brief comes with the complete `fiveStepPromptLines()` (3,583 characters), of which a large number
The length is to teach "how to do the first/second/third step"; these steps have been completed and registered in phase-0. 3.1.9 New
`fiveStepContinuationPromptLines()` (1,611 characters, **-1,972**), phase-1 continuation uses this instead, retained:
The fourth step is execution/verification, review, the fifth step is JSON delivery, start of construction/settlement gate, All hard lower limit/hard upper limit number, and
`START_EVIDENCE_MISSING/INCOMPLETE` and other key strings. Phase-0, main agent, and the old plan path without a continuation block continue to be used.
Full version, zero migration of old plan.

### 5. The contradiction between the part and the whole (revise the epicycle together)

- Based on sessiontool surface's claim that "it can be dispatch third level/can be requested/can be verified", the actual execute must be rejected - the statement and permission are two sets of facts;
- The plan message is still the last piece of the whole package JSON, and result/cancel/replan has long been moved to durable - the same plugin two sets of envelope calibers;
- The dependency result repeats the same content as the brother's briefing - the two builders do their own thing;
- phase-1 task brief not only said "the first three steps have been completed, do not redo them", but also used 3.6KB to reiterate the first three steps - the contradiction between the local copywriting and the overall phase.
- The plan skeleton sets a 6,000-word upper limit to save token, but when the field is full, the old implementation will cut off the entire subtask section behind——
  "Province token" conflicts with "Plan is fully visible". It has now been changed to "Allsubtaskindex" (retaining each ID,
  Title, target abbreviation, dependency, acceptance/number of quality items), 15 long fields measured 4,135 words, Alltask visible; 14 true
  plan is still 5,262 words.

### Verify

- `npx tsc -p tsconfig.json --noEmit` passed.
- `npm test`: **pass=1436 / fail=0
  `tests/token-economy-319.test.ts`; version assertion comes with the final version upgrade).
- version unified **3.1.9**: package.json/package-lock.json (two places)/`PLUGIN_VERSION`/`meta.version`/
  README (Chinese-English)/tool-surface fixture.
- This change only affects the plugin source code and built products, and does not add any new model calls; running DSH needs to reload the bundle
  (restart DSH, or disable enable in plugin management) before the new build is loaded (plugin does not automatically restart).

## 3.1.8 — 2026-11-22 (concurrency bit self-locking root cause: connection does not occupy tool call + dispatch queuing budget + full pre-registration)

Live: plan of `session-93ffa230-1caf-4f8d-bb05-ed6f890a64b3`
`wp-d3448f95-3f8d-4bd4-8565-935f417de150` in T3 dispatch 10 experts,
`dsh_workplan_delegate` has not returned since 14:40:40; 7 expert were created at the same second,
Then 7 times `self_effort` All stopped at "No tool results", and 3 expert were never created.

Root cause (two levels, amplifying each other):

1. **Logical self-locking**: `selfEffortTool` first interrupts its own phase-0 round in the same tool call,
   Resync `await` new activation (phase-1). The host's concurrency bit will not be released until the end of the phase-0 round.
   In the round, we have to wait for tool to return, and tool is waiting for an empty position ⇒ The three parties are equal. host `dsh-tools` after abort
   Still await is flying tool, so it can only wait until the queue limit is reached (default 10 minutes, retry 1 time internally,
   It takes about 20 minutes at most) before an error is reported.
2. **Design Contradiction**: Complex task requires at least 8 expert, while hostdefault only has 8 session tree
   Concurrency bit, department lead itself also occupies 1 ⇒ 9 > 8. Normal execution according to plugin rules will inevitably fill up the space.
   So every time complex task will stably reappear "long time no response".

Repair (treat the root cause, do not change the content of the phase-1 task book, and do not add any new model calls):

- **Self-matching connection no longer occupies tool call**: Make an activation attempt without queuing first; if the space is available, it will be continued immediately
  (Consistent with the old behavior); when the slot is full, return `ok` immediately (`continuation: "scheduled"`), and replace the true
  The phase-1 activation is handed over to the background task after the round, and the vacancy will be automatically connected as soon as it is released.
- **Handover transition marker `continuationPending`**: When phase-0 ends and phase-1 has not yet been connected,
  dispatch settlement callback only waits, does not write `failed`, and does not send termination notification; `markStalledDelegates` is in
  The handover period also does not stop. Clear marker after the connection is completed.
- **dispatch full pre-registration**: First write all members of the division of labor table into ledger (`running` and `childId` is empty
  = Queuing), and then fight for concurrent positions one by one; after the 8th one, there will be no more members who "do not even have ledger".
- **Shared queuing budget for dispatch in this round**: `DSH_WORKPLAN_DISPATCH_QUEUE_MAX_WAIT_MS` (default
  120 seconds); when the budget is used up, it will immediately return to the `queued` list and executable re-distribution prompts, never according to each member
  Wait until the host limit is reached.
- **Relaxation of supplementary sending gate**: Only if "all subordinates have been truly activated (all have childIds)" will the duplicate dispatch be rejected;
  Replacement is allowed when there are queued members. Members who are already running are skipped according to their childId and will never be pulled up again. Added return field
  `queued` and `skippedRunning`.
- **Change the queuing prompt to executable diameter**: Increase `subagent.maxActiveSubagents` or wait for the lower level to settle
  Replace dispatch; no longer prompt for old environment variables that are no longer applicable to dispatch.

Impact of token: No new model calls will be added, phase-1 task brief will not be changed; the longest waiting time of about 20 minutes will be eliminated.
Failure retry (retry will rerun phase-0, that is the real waste of token). The queuing prompt is only displayed when there is a real queue.
Add a user-visible notification; only unactivated members will be activated for replacement.

Verification: Add two new regression (`self_effort` returns immediately and automatically continues when the space is full; dispatch returns when the budget is exhausted
`queued`, replenishment is not repeated), all test 1430 items passed; version unified **3.1.8**.

## 3.1.7 — 2026-11-21 (continued from evidence layering: full blueprint + audit trailindex + original text of placement)

3.1.6 allows expert to connect with the **complete** registration evidence (previously only the first 300 characters of approach). The evidence is complete,
However, approximately 2,374 words need to be posted repeatedly at one time (actually 5 copies of real sample: 1,775 / 2,234 / 3,420 words), of which
**About 73% are audit trail** (task sorting, resources, tool, prepared list, ready evidence), which really guide the implementation
`approach + approachBasis` only accounts for about 27%.

Cutting the upper limit from 6,000 to 3,000 is **losing evidence** (the model will be redone or guessed if it cannot be seen), not a permanent solution. 3.1.7 changed to
"**evidenceDon't lose anything, but you only pay for what you must do**":

- **Full blueprint**: `approach` (method process steps) + `approachBasis` (basis) word by word prompt——
  These two paragraphs directly determine how to execute and must be visible to the model.
- **audit trailindex**: `problemAnalysis/resources/tools/prepared/evidence` only gives
  The size of "N items / M words" is index, and the text will not be repeated.
- **Complete original text placement**: When continuing, write the original registration text after disinfection to workspace
  `reports/wp-start-evidence-<planId>-<subtaskId>.md`（`persistStartEvidenceFile`），
  prompt gave the path and noted "Read when checking verbatim, do not rewrite from memory."
- **Safety valve**: Unable to get cwd, directory read-only, evidence illegal ⇒ Return null ⇒ Call point **Return to full text injection**
  (3.1.6 behavior), evidence will not be lost due to this path under any circumstances.

Actual measurement results (recalculated for the same batch of 5 real registrations evidence): Following prompt, the average number dropped from **2,656 words to 1,048 words**,
**Save 1,608 words (approximately 997 token)** for each successive round; 8 expertdepartment save approximately **7,975 token** for each round.
Files written to disk are purely local writes and do not generate model calls; reading only occurs when the execution really needs to check the original text.

fail=0 / cancelled=0 / todo=1**
(Four new gatekeeping cases are added: hierarchical summary only contains blueprint and index, full text is returned when there is no reference, the downloaded file contains the complete original text, and illegal input returns null); anchor point 82/82.
`package-lock.json` / `PLUGIN_VERSION` / `meta.version` /
README / tool surface fixture unified **3.1.7**.

## 3.1.6 — 2026-11-21 (Covering "Contest of Responsible Person Identity" and "Phase-0/Phase-1 Caliber Conflict")

On-site review: After verifying T2 and T3 in plan each failed once (`SELF_EFFORT_MISSING`), retry, `noticeChannel`
Remember `NOT_OBSERVED_IN_SESSION_LOG`. After returning to the source code, I found two root causes of the conflict between local logic and overall logic.
This cycle is completed once and for all.

### 1. The identity of the person in charge is only in memory. As soon as ledger is rebuilt, "this person is not found" (the root cause)

- **Phenomenon**: The first thing to do after department lead is started in phase-0 (low file) is to adjust
  `dsh_workplan_delegate(action="review"/"direct")` registers the reasoning level; but the entrance press
  `childId` will check its own row. If it cannot be found, it will report `NO_SUBTASK` (childId is not registered) → the level cannot be registered.
  → Phase-0 settlement gate report `SELF_EFFORT_MISSING` → Platform retry once, one round is in vain.
- **Root cause**: `writeSubtaskStatus` only changes memoryledger (`record.statuses`), **does not write durable logs**.
  Any ledger reconstruction during the round (manual dispatch, `update` change of judgment, restart replay) will use durable
  The log is reconstructed and the `childId` in memory is lost.
- **Revision** (`src/runtime.ts`):
  1. Added **dispatch instance table** `activationRegistry` (`WeakMap<ctx, Map<childId, {planId, subtaskId}>>`),
     Register at three dispatch points: the first-level person in charge (`executeSubtask`), the third-level expert (`delegateTool`),
     self_effort Continuation(`newChildId`). It is an objective fact within the same process and will not be lost when the ledger object is rebuilt.
  2. The `delegateTool` entrance adds two steps to identify relatives: first press the dispatch instance table to retrieve the row corresponding to this session, and then press
     `childIdHistory` (change the main file) recognize the old session; immediately adjust `persistChildIdentity` after recognizing it
     **Additionally write `childId` into the durable log**, and it will be self-certified next time it is rebuilt.
  3. `buildUpdateMessage` payload adds `childId` (additive), the main playback and WAL consumption channels
     Everyone recognizes it ⇒ The identity has the same origin as ledger, no longer two sets.
- **Effect**: ledger reconstruction no longer results in "no such person found"; `SELF_EFFORT_MISSING` and the subsequent unnecessary retry
  Disappears from the root; the old log does not have this key, and the read side has zero migration.

### 2. Phase-1 was told at the same time “Don’t redo it” and “You must do the first three steps first” (uniform caliber)

- **Phenomenon**: At the top of the phase-1 task book is the `phase-0→phase-1 continuation` block, which clearly says "Do not redo the work completed in phase-0";
  The first item in the "Execution Requirements" below reads "To execute your own task**, you must first complete the first three steps of the five-step working method." The same copy task brief
  The two instructions here are in direct conflict, and the model can only choose one of the two: redo the first three steps (burning token in vain, and may also overwrite the registered evidence),
  or breach of enforcement requirements.
- **Amendment**:
  - `src/plan.ts` `buildChildPrompt`: press `phaseZeroContinuation` to shunt - clear when continuing
    "The first three steps have been completed and registered in phase-0. Do not redo or re-register. Perform directly from the fourth step."
    Only verification and incremental addition are done; if the continuation block (old plan/no phase-0 product) cannot be obtained, the original caliber is retained.
  - `src/llm-rules.ts` `buildDelegateePrompt`: experttask briefSimilarly, the first item is changed to "The first three steps have been registered.
    Don’t redo it, just start from step four.”
  - "The platform will immediately continue session** with your self-configured file** to enter phase-1" that appears everywhere (including phase-0 task brief, low direct execution rejection copy, continuation block text, runtime hint) is changed to
    "Continue (host** executes session** again and carries this phase product, not the current evaluation session)" - host
    spawn is a new session every time (`manager.ts` every time `randomUUID()`). The old statement is inconsistent with the mechanism.
    It will make the person in charge mistakenly think that "I am still the same session" and thus not write the phase-0 product into the follow-up briefing.
- **Effect**: A sentence appears only once, and a phase has only one caliber; phase-1 does not redo the first three steps.
  Also no longer fights with phase-0 registration evidence.

### Second supplement: How much do you know about the results of the first three steps when continuing?

Since it is required to "do not redo", the executor must be allowed to see the results of the first three steps, otherwise it is equivalent to letting him jump with his eyes closed.

- **Responsible person (phase-1)**: Continuation block carries **Register evidence original text in full** (`renderStartPhaseEvidence(sanitizeStartPhaseEvidence(effortRow.startPhases))`, subject to the unified upper limit of 20 items × 800 characters, total 6000 characters) + phase-0 spoken summary (truncated at 600 characters, saved existing design of token).
- **expert (phase-1)**: The old implementation only backnotes the first 300 characters of the second step `approach`; this round is changed to also carry **register evidence original text in full** (`renderStartPhaseEvidence(leafStartPhases)`), and indicate at the beginning "host executes session again, not the phase-0 just now Evaluate session".
- **Honesty Boundary**: `all results ≠ Allcontext` of phase-0 session. host does not inherit the parent sessionconversation, phase-0 what has been read or thought cannot be moved in its entirety; what can be moved is the registered written evidence**. Therefore, the scope is limited to "**Do not redo the parts covered by the registration evidence; gaps in details that are outside the scope of the registration and are really needed for implementation shall be filled first and then executed (only the gaps will be filled, not reinvented)**" - This is also the reason why the wording "absolutely do not redo" was also changed in this round.

### 3. Verification

- `npx tsc -p tsconfig.json --noEmit` passed.
- `npm test`: **pass=1416 / fail=0
- `package-lock.json` / `src/host.ts` `PLUGIN_VERSION` / `meta.version`
  Unified to **3.1.6**; tool surfacebaseline fixture synchronization.

## 3.1.5 — 2026-11-20 (The third level of completion homologous projection: expert completed and department rows not summarized are no longer inconsistent with each other)

### 2026-11-21 Late supplement (according to the T12 range decision order, All 39 must be changed: P0 stuck 7 + P1 lost data 4 + P2 gate 16 + P3 repeated injection 12)

In this round, 39 All items that were determined to be “must be changed” in the second round of all-round review (87 issues = 42 true contradictions + 20 redundancy + 4 documentation inconsistencies + 21 design trade-offs) were dropped into the source code. After each modification, `npx tsc --noEmit` + `npm test`, finally **1409 passed / 0 failed / 1 todo** (baseline 1394 + 15 new gatekeeping cases), anchor script 78/78 was established.

**P0 dispatchledger and entrance snapshot (7 items, cure "stuck/backward")**
- U-63/U-64/U-68 (src/runtime.ts + src/plan.ts): `delegateTool` adds `liveRow()`, revisions and delegates of `persist` are all based on the current ledger** instead of the closure old snapshot; new `mergeDelegateEntriesMonotonic` (entry-level monotonic merge: low rank does not cover high rank, same rank only recognizes later timestamps, entries to be instructed will never be covered, sent notification marker does not fall back, childId is stable; **Exception for new round of attempts** - different childId + running is regarded as explicit reassignment by the person in charge, replacing the old final state, and failed members can run again). dispatch no longer covers the entire table for settlement in transit.
- U-65/U-61: Change the return body of gate and status to read `liveRow()`, and no longer hard reject/return to the old value of expired snapshot.
- U-71 (src/plan.ts): The person in charge changed the owner and kept the file `childIdHistory` (≤8 items, disinfected and rejected as illegal), the old person in charge session no longer lost contact out of thin air.
- U-37 (src/runtime.ts + src/host.ts + src/llm-rules.ts): `self_effort` adds a new member name to identify relatives (`member` parameter + ledger matches by member name when childId is not registered), phase-0 task brief indicates that member is required; leaves must no longer report "childId" for first registration Not registered".
- U-50/U-16 (src/runtime.ts): Zombie recycling no longer writes naked - added closure/blockedKind/finishedAt/revision/updatedBy, blocked+instructed zombie lines can be reset by continuation.

**P1 playback and placement (4 items, cure "restart lost data")**
- U-38: Playback update whitelist completes 13 closed-loop fields (question/options/blockedKind/escalatedAt/escalationSeq/instruction/instructionSeq/assignedAt/ackedAt/ackEvidence/ackOverdue/instructionOverdue/reportedAt) + childIdHistory.
- U-43 (src/notice-ledger.ts + src/plan.ts + src/runtime.ts): **ledger pre-write log (WAL)** - synchronize the plugin own JSONL (`appendWorkplanUpdateWAL`, form='wal', carry walId/walSeq/planCreatedAt); write ack (`appendWorkplanUpdateWALAck`) after flush success; four gates for playback consumption: ack skip + planCreatedAt plan instance ownership + walSeq session instance ownership + revision strictly advance. Updates that only enter memory within the crash window are no longer permanently lost, and will never pollute other plan/session instances.
- U-15: Playback self-healing only adds closure/report/reportedAt, **no additional revision** (applyStatus done branch has been revised, and +1 will destroy the "durable and tool/result only write once" invariant).
- U-52: ResumeCount is automatically incremented and dropped on the spot (buildUpdateMessage increments resumeCount), and playback of Math.max only advances; crashes no longer lose the resume count.

**P2 status single truth (16 items, cure "two sets of accounts/gate bypass")**
- U-05: Added `STATUS_TRANSITIONS` migration guard, done→in_progress is rejected (rework must be reset by pending), same value/legal edge/old value is allowed.
- U-06: Entering done from non-done is a new completion, closing returns to 'done' intermediate state, etc. markReported, and does not inherit the old reported (blocking "new results after rework will never be reported").
- U-08: settleStaleInflight projection complement closure/blockedKind/finishedAt + staleProjection explicit marker, no revision (read-only projection does not pretend to be persistent state).
- U-12/U-13: cancel all done branch first markReported idempotent and then reconcilePhase, return the body with reportPending and a clear way out hint; **do not change supersede V3 freeze guard** (all done must not supersede is a contract, the rule is to give no-op a way out).
- U-14: Blocked must leave a reason for giving up the request (ESCALATION_ABANDON_REASON_REQUIRED), and the two-step bypass of "blocked first, silently giving up and then done" is blocked.
- U-19: blocked (not escalated) moved report/reportedAt into lastReport/lastReportedAt, "stuck" and "reported" are no longer on the same screen.
- U-18: normalizeStatusEntry conservatively normalizes 'Done'/'DONE' dirty values, and no longer accidentally drops pending and loses progress.
- U-11: canResumePlan supplements replanned filtering, which is the same as the other 5.
- U-17: markReported for lines that are not done but have reported projection record.errors + reportPending=true (fail-closed can be located).
- U-10: blockCancelledDependents changes to pass closure, and the A→B→C chain no longer keeps C pending forever.
- U-20: The fourth bypass of pure time-limited transactions is closed by applyStatus (no more naked revision).
- U-39: Two instructions receipt (scheduleInstructionAck/scheduleDelegateInstructionAck) write to the memory and are lost at the same time, restart does not lose receipt.
- U-40: Playback identifies assignedNoticeKey/preAnnouncedPlanId sentinel, and will no longer refresh the screen repeatedly after reconstruction.
- U-21: The closure migration table comment "19" is corrected to the actual measured 40 edges.
- U-61: Covered at P0 (status reads liveRow).

**P3 Delete duplicate injection (12 items, cure "the same sentence is paid twice token")**
- U-24/U-26 (src/llm-rules.ts): The full text of the five steps and startPhases structure Expand of the expert rule briefing will no longer be reissued, and the pointer will be changed to "See the bottom of the task book for the complete protocol"; it is expected that only the obligation statement will be left in gate. Key string keep alive.
- U-27: The first line of buildDelegateePrompt execution requirements will no longer reissue the full text of the first three steps of the five steps verbatim (fiveStepPromptLines are included below), and the obligations + fourth step discipline will be retained.
- U-32: The summary field list of the person in charge is no longer reissued in the briefing (it is included in the F11 contract below), and the pointer has been changed.
- U-28 (src/host.ts): PROMPT_SECTION The second gate code bracket is changed to "the same group of gate codes, see above".
- U-25/U-34 (src/plan.ts): At the end of the second round, steer shortens the reminder (headline + remaining amount + only recovery action + footer), and no longer resends the entire text verbatim; attempt=1 still sends the complete copy, and the key string All is kept alive.
- U-29/U-31 (src/runtime.ts): Completion/termination notification of the second change pointer (the summary/reason text only appears once in the sendMessage path).
- U-30 (src/plan.ts): When quality requirements are missing, the single line pointer is changed to "Quality requirements = the following acceptance criteria", and the original text of acceptance is no longer rendered twice.
- U-36 (src/runtime.ts): Kanban payloadDelete plan entire package (client read only stages+statuses, plan is the third purely redundant copy).
- U-62 (src/runtime.ts): The status response body delegateReconciliation is changed to reconciledCount + unresolved, and the existing details of the entire group of Copy delegates are no longer available.

**Package**: delegates disinfection fix queuedMs (previously written but discarded by whitelist); buildUpdateMessage payload added planCreatedAt/resumeCount/childIdHistory; added `tests/workplan-317-fix-guards.test.ts` 16 cases of gatekeeping (monotonous merge/change owner and file/migration guard/new completion not inherited reported/dirty value normalization/blocked Clear report/playback whitelist/WAL closed loop and attribution gate/zombie recycling finishedAt correction/second steer short reminder).

**Additional correction after restart (2026-11-21 20:03, U-50 correction)**: When the user did read-only verification after restart, it was found that the `finishedAt` recovered by the zombie still stopped at null - the root cause is that `!Number.isFinite(Number(row.finishedAt))` misjudged null as "existing timestamp" (`Number(null)===0` and `isFinite(0)===true`). It has been changed to "If it is not a finite positive number, make up for the current time", and a new goalkeeper test has been added. Full regression **1410 passed / 0 failed**. This correction requires manual restart again before entering the running process (the running process build e3648adf9c543aaa during verification contains 39 main repairs, but does not include this correction).

**regression**: `npx tsc --noEmit` passed; `npm test` **1410 passed / 0 failed / 1 todo** (todo is the verification gap of the existing GAP-T6-2 multi-master product, not introduced in this round; including finishedAt supplementary gatekeeping 1 added to the actual test after restarting) Example); `reports/T7_anchors_check.js` 78/78 is established (line number unchanged 25, drift 53, missing 0). **The user needs to manually restart DSH to take effect** (plugin does not restart by itself).

### 2026-11-20 Late supplement (defect 22 "expert stopped, the person in charge is always waiting" cures the root cause + saves money three-piece set)

- **defect 22 The first solution to the root cause (src/runtime.ts, move reconciliation forward when reading)**: The old version of `reconcileEndedDelegateSessions` has only one call point (`action="status"`). The person in charge will never see "leaf session has ended" unless he takes the initiative to check. Now `delegate` first reconciles the three entries in `status/dispatch/direct` and then uses the original logic (entry block `entryReconciliation`). `status` branch no longer collects repeatedly; if reconciliation fails, it is written back to `reconciledFrom` for playback to distinguish.
- **defect 22 Second resolution (src/runtime.ts / src/plan.ts, terminate event push)**: Added `classifyDelegateTermination` (failed / interrupted / empty-turn / reconciled / settlement-error Five categories), `buildDelegateTerminationBody` (five sets of independent copywriting, unified ending "This is a termination notice, does not mean task completion; this judgment does not include any timeout"), `emitDelegateTerminationNotices` / `deliverDelegateTerminationNotices` (delivered to the person in charge session, skip pending instructions and completed, `delegates[].termination` Idempotent marker, write failure does not cover settlement). There are three connections: `delegate` and `self_effort` settlement callbacks, two self-matching file connection failures, and reconciliation writeback during reading. `termination` is added to the delegates whitelist of `plan.ts` for disinfection (illegal shapes are discarded as a whole), and marker is not lost in durable playback. The termination notice is not written to department journal: The kind of journal is a T5 freezing contract (7 types, guarded by test to prevent drift), which is neither forced nor privately expanded.
- **Three-piece set to save money ① (src/host.ts, tool is cut according to role declaration)**: 14 workplans tool are changed to session structure (`parentSession` / `origin=subagent` / `delegationDepth`) declares: the full amount of root session; the remaining 10 roots sessionHide are dedicated to tool (`lessons` is also included, and the runtime only allows root session to read); `instruct` only gives depth≤1; it determines fail-open (it can be seen if you are not sure). The actual measurement results are injection ≥11,331 characters (person in charge) and ≥12,250 characters (expert) per step, and the permission hard check is retained as it is. The 51 non-workplans host comes with, toolplugin, have no rights to cut (no public API), and are not included in this scope.
- **Save money in three-piece set ① regression correction (2026-11-21)**: The first version of the crop treats `dsh_workplan_delegate` as "responsible person only" for depth≥2 Hide, but the only registration entry for Ye Zi is `delegate(action="self_effort")`, and the full position does not exist `dsh_workplan_self_effort` Independenttool. On-site consequences: The leaf tool surface only has escalate/lessons/verify, phase-0 cannot be registered, and many third-layer task such as T2 are directly stuck. Now it has been changed to: `delegate` is reserved for all children, `instruct` is still exclusive to the root/responsible person, `lessons` is classified as exclusive to the root; `tests/tool-role-trimming.test.ts` adds a gatekeeping assertion of "leaves must see delegate". Full regression 1394 passed / 0 failed.
- **Three pieces to save money ② (src/host.ts, system prompts segmentation)**: Register the section with the same name in `agent.ctx` of subagent to shadow the global "main agent exclusive section" (official semantics: scoped section shadows global). The original text of root session remains unchanged; each step of sub-session replaces 5,354 characters into about 60 characters. Sub-session prompts; `agent/created` registration + `agent/pre-step` single listener is in full use, WeakSet is idempotent, and exceptions fail-open. The `@deepseek-ai/dsh-system-prompt` field experiment has been used to verify the masking semantics (subtext is obtained within the scope, but the original text is still obtained globally).
- **Three-piece set to save money ③ (src/plan.ts, task brief deduplication)**: `renderDepartmentSummarySpec()` and `renderCommFormatSpec('leader')` in `buildChildPrompt` are repeated adjacently (the latter already contains the former, OV-08), delete the former, and each leader task brief has 726 fewer characters.
- **regression**: `npx tsc --noEmit` passed; `npm test` 1394 passed / 0 failed (new `tests/tool-role-trimming.test.ts` 5 examples; `T8-4` assertion updated to "failed Don't generate completion notifications, but must generate termination notifications and are idempotent"); `reports/T7_anchors_check.js` is changed to positioning by content and subtracts the fixed OV-08 anchor point, 78/78 is established (line number unchanged 42, drift 36, missing 0).

- **Accident Caliber**: T4 has sent agent-2/agent-3 (industry boom, financial situation), and two experts have completed the bulletin one by one; however, the T4 row/status query is still unfinished, and the user sees two conclusions: "Completed" and "Not Completed".
- **Source code level root cause**: Not the second state, nor cache. Kanban reads `delegates[].status`, plan row progress and `dsh_workplan_status` with the row-level `status` as the authority; the old version does not have a homologous aggregation field that states "subordinate All done, but department lead has not yet been aggregated and completed", so the facts at two different levels are read as conflicts at the same level.
- **Source code level root cause 2 (target session actual measurement)**: The two leaves of industry prosperity/funding session have `turn/end`, and even ordinary text conclusions have been output; but the end lacks qualified `WORKPLAN_EVIDENCE` result block, and strict settlement cannot be recorded as done. If the asynchronous settlement callback is swallowed again, `delegates[].status` will permanently stop at `running`, which conflicts with the "ended/completed" look and feel on the session side.
- **Fixed (src/plan.ts / src/runtime.ts / src/client.ts, marker [3.1.5])**: Added `deriveDelegateCompletion` when reading pure function and hooked in `normaliseStatusEntry` and `modelStatusLines`, output `delegateCompletion={total,done,failed,running,rejected,blocked,timeout,escalated,allDone,awaitingLeaderSummary}`; When the row is not completed but the subordinates are all done, the client clearly states that "the subordinates have been completed and are waiting for verification and summary by the person in charge of the bank." If T4 is not automatically changed to done, the summary of department, F11 and evidencegate will still be completed by the person in charge.
- **Fix 2 (src/runtime.ts `reconcileEndedDelegateSessions`, marker [3.1.5])**: When the person in charge `delegate action="status"`, press the leaf session log replay last assistant text: qualified F10 report supplement settlement done; normal text/missing result block press real convergence failed; phase-0 There is no accidental kill when the tool call is completed, waiting for instructions, or still open without session/round.
- **regression**: Added 4 examples of `tests/delegate-completion-projection.test.ts` and 4 examples of `tests/delegate-ended-session-reconcile.test.ts` (all done/in_progress, partial failure, no division of labor and replanned old lines, snapshot has the same origin as the model readable surface, and ends without block convergence failed, phase-0 does not misjudge, pending instructions do not overwrite, unknown/open remains unchanged); version declares the same 3.1.5.

## 3.1.4 — 2026-11-20 ("The user has agreed, but plugin has no response" Secondary cure: Confirm recognition of modified sentence template + Gate silent bottom prompt + version self-report + tool execution mid-execution notification to 400 INVALID_REQUEST Fundamental cure: mid-exchange notification temporary storage and reissue)

- **Accident (2026-11-20, session session-aa38d8c0-e197-4e5e-bf1c-55c96fdab089 actual measurement archive)**: During main agent calling `dsh_workplan_replan`, plugin directly wrote the [Replanning] notification to session, which fell on the assistant Between tool call and tool/result. The DSH core projects messages in 1:1 order and pi-ai forwards them as they are. Kimi/OpenAI is compatible. API rejects the sequence: `messages with role 'tool' must be a response to a preceeding message with 'tool_calls'` (400 INVALID_REQUEST), and the whole round crashes.
- **Root cause (double)**: ①plugin `appendUserMessage` does not distinguish the timing, tool interrupts and destroys the wire sequence during execution (assistant tool_calls → user → tool violation); ②DSH core `deriveMessages()` has no sorting, and the illegal sequence goes directly to API.
- **Fixed (src/plan.ts, marker [3.1.4])**: ① Added `surfaceAwaitingToolResult` timing detection + mid-exchange notification memory temporary queue - automatic reissue after tool result lands (100ms×6000 bounded unref fuse `midExchangeFlushPoll`, stops automatically after timeout and forced reissue; has been registered in the handle-policy whitelist according to the health category and attached with classification reasons); ② Idle/settled session remains synchronously written, zero regression.
- **Core-side supporting**: `@deepseek-ai/dsh-session` added `repairDerivedHistory` to sort the derived history (PR has been submitted to deepseek-ai/deepseek-harness), misordering from any source cannot reach API - a two-layer root cause.
- **regression**: New function test (tool is not written immediately during execution / the result is reissued after landing and the position is after tool/result / idle and settled session are written simultaneously, a total of 5 cases); the reproduction script is transcribed with real archives to verify that the repaired sequence is legal; full 1365 passed / 0 failed.

- **Accident (2026-11-20 actual measurement of this session, plan wp-cff638b6)**: main agent is generated based on the total task "First come out plan, and then start execution after user approval" and press the gate. The user replied "All will be implemented as you suggested" - plugin did not receive any notification, plan stopped at 0/13 and hung up; the user could only ask "Why did the allocation not start?".
- **Source code level root cause (the first root cause, the method is wrong)**: `isUserConfirmation` is judged by "signal word + filling word list exhaustively, stripped to empty string". If the remaining two words "All" cannot be eaten, it will be judged as false. Actual test of 27 daily agreement sentences **25 missed judgments** ("All agree", "all agree", "completely agree", "no problem at all", "I completely agree", etc.). Using a closed vocabulary to exhaustively enumerate open sentence patterns will inevitably keep recurring.
- **Second reason (silent)**: `onPreStep` directly `return downstream` when encountering "accept gate hold down", neither dispatch nor prompt - the user never knows where the gate is stuck, and even if the classifier misses the decision again, it should not be silent.
- **The third reason (self-reported version error)**: `src/host.ts` prompt is hard-coded "The current version of this plugin is 3.1.0", which is out of touch with `meta.version`, misleading main agent and users.
- **Fixed (src/plan.ts / src/runtime.ts / src/host.ts, marker [3.1.4])**: ① Added `CONFIRMATION_TEMPLATES` four anchored whole sentence templates (pure agreement / follow the suggestions / just do it / Listen to you), and merged with the vocabulary channel, any substantive content in the sentence ("Yes, but the range is changed to Single source of version number `PLUGIN_VERSION = '3.1.4'`, prompt is rendered by constant, new test lock `meta.version === PLUGIN_VERSION`.
- **Behavior Control**: When the gate is pressed, it will reply "All as you suggest" → automatically unlock the gate and issue the dispatch command; reply "I have other ideas for this plan" → keep pressing and give a visible prompt (the same sentence will only be prompted once).
- **regression**: Added `tests/workplan-confirmation-natural-phrases-3-1-4.test.ts` (30 positive examples, the original 3.0.7 positive examples are not degraded, 20 negative examples are still excluded, the gate is unlocked/prompted/removed, version single source); 1366 cases in total.

## 3.1.2 — 2026-11-19 ("plugin will no longer run after user approval" The root cause of the deadlock: confirm identification of a single caliber + inbox stamp + replacement exemption)

- **Accident (2026-11-19 night, this session actual test)**: The user replied "Approve" to task, plugin had no response, task decomposition repeated restart and never landed (notices/journal double evidence: none of the four background decompositions survived, and no confirmation was received). The previous session (wp-b26c6d56 and the same type task) had the same miscarriage.
- **Source code level root cause (first root cause)**: The two calibers of message classification are contradictory - `onInboxInserted` is judged by [single message] (can recognize "approval"), `onPreStep`'s confirmation routing and replacement logic are judged by [full user message splicing text] (`taskTextFromMessages`), the single confirmation is overwhelmed by the original task text, and the classifier collectively fails. The 3.0.7 comment promised that "the confirmation reply will be pre-step marker userConfirmed", but it was never fulfilled under the splicing interface.
- **Deadlock chain**: The confirmation message falls on the "real task" path → replaces (kills) the background decomposition in transit → the decomposition is never completed → the approval gate (approval gate, legally intercepted according to the user's general requirements "execution after approval") cannot wait for the confirmation signal → restarts the new decomposition → is killed again by the next message, and the cycle is deadlocked.
- **Repair three-piece set (src/runtime.ts, marker [3.1.2])**: ① The inbox recognition confirmation is on the spot `planning.userConfirmed = true`, stamp and reply to the user, the planning is completed and the settlement is automatically released dispatch; ② Confirm that the trigger condition of routing is changed to the latest single human message (`lastHumanText`), and the original text quoted in the notification is changed to the single message simultaneously; ③ Replace the logic and add a single exemption - greetings/empty continuation/status questions/confirmation replies shall not replace the in-transit background planning.
- **Behavior Control**: Send "Approve/Continue/Thank you/How is the progress" halfway through the decomposition → All is released for decomposition without killing (kill all before repair); send a real new task ("Regenerate plan and execute" "Yes, but change the scope to...") → Normal replacement (no exemption, repair is not expanded).
- **regression**: Added 5 new cases of `tests/workplan-confirmation-single-message-3-1-2.test.ts` (inbox stamping, deadlock replay release, follow-up message exemption for three consecutive times, new task to replace the control, conditional reply to determine new requirements); total 1358 Example zero regression; version asserts with the final version upgrade 3.1.2.

## 3.1.1 — 2026-11-19 (cross-session registration defect root cause: automatic settlement merger + registration original text backnote)

- **Accident (2026-11-19 night, plan wp-b26c6d56 T2/T3, EVIDENCE_INCOMPLETE serial return)**: department lead registered and started evidence through `action="direct"` on his own session (T2 problemAnalysis 8 items/1242 words), the platform opened a new execution sub-session** to take over - the continuation prompt only stated "registered", the registration** verbatim original text never entered the submitter context**; the executor rewrote a shorter summary (6 items/471 words) with task brief → The settlement gate started - the settlement consistency comparison judged "thinned" → Returned; retry only returns numbers but not the original text, and the supplementary report degenerates into a word count game (retrysession original text readme "I don't have the exact startPhases text"), retry is still likely to be returned again. Root cause: The registrant (person in charge session) ≠ the submitter (executor session), the compared data source is the wrong object.
- **Automatic settlement merge (five-step.ts `mergeStartEvidenceIntoSettlement`)**: Before the settlement consistency comparison, first merge the row-level registration startPhases and submission phases into the account (the submission entries are first, the registration entries are filled in in the original order, the duplications are removed verbatim after trimming, and each list is capped at 20 items) - the registration content is the durability of the task The facts will not be reduced because the submitter did not repeat them; the semantics of "tolerance for new additions" remain unchanged, and "prohibition of thinning" is guaranteed by the platform side, and comparison is retained as a safety net (it will only be returned if the registration entry cannot be accommodated by capping and truncating).
- **Three ways to register the original text backnote**: ① phase-1 continuation prompt (`buildPhaseZeroContinuationHint` adds a fourth parameter, runtime.ts call point passes `effortRow.startPhases`); ② EVIDENCE_INCOMPLETE feedback message (runtime.ts lastFailure adds a `registeredStartPhases` field, `buildChildPrompt` Rendering "copied verbatim" registration of the original text block); ③ The person in charge's self-matching file continuation prompt (runtime.ts is upgraded from truncated 200/300-word abstract to full-text rendering). The direct path banned copywriting (llm-rules.ts) simultaneously adds the ending Copy discipline. The five links to prompt and All clearly stated "Include the registration entries as they are and then add them, do not copy them and rewrite them."
- **regression**: Added 10 new cases of `tests/workplan-start-evidence-merge.test.ts` (M1–M3 merged single test, R1 original text rendering, A1 thin submission + registration judgment done and the account contains registration entries, A2 missing block zero regression, A3 capped safety net is still blocked, P1/P2 prompt backnote, E1 direct The first run across session is done); the full 1354 examples are zero regression; the version assertion will be finalized with the final version of upgrade 3.1.1.

## 3.1.0 — 2026-11-19

- Expert limit 12→25 Full set of synchronization (sources 30, archive disinfection, prompt, test); dispatch Judgment by clamping statement is complicated (silent truncation cures the root cause); upper limit rejection replaces silent truncation (HEADCOUNT_MAX); reassignment skips completed members; queuing visibility (notification + queuedMs + waiting upper limit configurable); upper limit/planned concurrency environment variableization; downgrade message actionable guidance; test global ledger isolation
- Restore Cancel/replace the text of the envelope marker block double writing: after T7 (v3.0.0) moves the envelope out of the visible text, 1.8.19 and other old version readers only have the text marker channel, the old playback cannot read the final state, and the security downgrade contract is broken (v3.0.0–v3.0.9 latent regression); 3.1.0 Double write, W5 crosses version probe six assertions all PASS

## 3.0.9 — 2026-11-19

- 3.0.9: Five-step work method full audit repair - result block template supplement approachBasis field, All settlement threshold rendering into prompt (eliminate "40/40/20" abbreviation occlusion resources/tools/prepared/evidence four lower limits), five-step evidence incomplete access bounded feedback (EVIDENCE_INCOMPLETE gate), summary of the person in charge F11 Verification wiring takes effect, missing block/return structured flag (no longer dependency error copy regular); expert report callback to force structured JSON settlement (illegal JSON will never be counted as done); Cancel engines.dsh version threshold, each version DSH Can be used by install

## 3.0.8 — 2026-11-18 (Abolition of two rounds of in-depth thinking, single framework of five-step work method)

- **Abolition of "two rounds of deep thinking" gate**: The two rounds of deepThink products introduced by 2.5.1/2.5.2 (main agent dispatch / person in charge review+direct / expert self_effort three hard things gate) and the five-step work method (2026-11-17 Introduction) Long-term dual-track coexistence - the two rounds of content are originally a subset of steps 1 and 2 of the five steps. The same content is submitted in two copies, there is no consistency comparison, and the module name/error message still stays in the three calibers. This version completely abolishes the deepThink dual-track according to the user's decision, and the five-step working method becomes the only framework.
- **Start of construction upgrade**: The three places have started gate to uniformly change the five-step step 1/2/3evidence `startPhases` (the first step taskcombing ≥40 words, the second step resources ≥20 words/tool ≥10 words/method ≥40 words/basis ≥20 words, the third step of preparation and ready evidence ≥20 words each); error code `DEEP_THINK_*` / `MAIN_DEEP_THINK_*` → `START_EVIDENCE_MISSING` / `START_EVIDENCE_INCOMPLETE` (direct action is `DELEGATE_DIRECT_START_*`).
- **Start-Settlement Consistency Comparison (New)**: If startPhases has been registered at the row level during settlement, the number of entries in each list of `phases.planning` and the total number of characters must be ≥ the start-of-construction registration value - the closing evidence must not dilute the 1/2/3 steps evidence registered at the time of start-of-construction. Violation will result in blocked (error text "Start-Settlement evidence is inconsistent").
- **consolidation streamlining**: The division of labor table no longer embeds the start of work evidence, and `ConsolidationInput` is left with only `taskReasoningEffort(+Declared)` + `assignments`; `planDelegations` Delete has three two-wheel character gates, and start of work evidence must be submitted for registration through `startPhases`.
- **Three phase→Five steps full name change**: `three-phase.ts` Delete, new module `five-step.ts` (contract version 4); status field `mainDeepThink→mainStartPhases`, `delegateDeepThinks→delegateStartPhases`, `delegates[].deepThink→delegates[].startPhases` (durable key synchronization, zero migration of historical archives: revert to phase-0 if not read); verify The calibers of tool and Allprompt are unified into "fourth-step verification/five-step evidence".
- **regression**: Start gate (START_EVIDENCE_* missing/too thin/boundary 40-40-20-20-10-20), start-settlement consistency comparison, consolidation streamlining, rename playback full chain test full rewrite alignment; version assertion with final version upgrade 3.0.8.

## 3.0.7 — 2026-11-18 (User confirmation reply: automatically released and dispatch corresponds to task)

- **Incident Background**: The user replied "Implement as you suggested" to plan. The old three-category classifier (social message/empty question/progress question) did not recognize the confirmation reply, so it was regarded as a new task - first, the background decomposition and suspension of the original task in progress was stopped, and then a new round of decomposition was started for the confirmation itself; the next message replaced this round, and task could never start running (infinite replacement loop). This session 2026-11-18 actual measurement reproduction.
- **User's thoughts (original words)**: "After receiving the user's confirmation reply, you should combine all context with comprehensive and in-depth analysis, thinking, and research, and then start allocating task based on all the results obtained."
- **New `isUserConfirmation`(plan.ts)**: pure function determination at the same level as three existing classifiers. Three conditions for being conservative and provable - text ≤24 characters; contains at least one recognized signal word; does not contain any negative words, and no All signal words and filler words must be left. Any substantive content will fail: such as "Yes, but the range is changed to
- **User's Supplementary Ruling (2026-11-18, absorbed by version)**: "After the user confirms, regardless of whether task has been generated, it must be combined with all context and user responses, comprehensive and in-depth analysis, thinking, and research, and then start allocating task based on all the results obtained" - **Analysis first, dispatch now**. Based on this, maybePlan confirms that branch (runtime.ts) can be divided into three situations according to the actual status at that time: ① There is already plan but not dispatch (including those held by the approved gate) → Release the hold (`gateHistory` file `by:'user'`), Refresh `conversationContext` It is the full amount of context containing the confirmation message, and issues the **Analysis-dispatch command** to main agent (`workplan_dispatch` must be registered after deepThink complete analysis; if the analysis finds that plan needs to be adjusted, first `replan` and then dispatch); this round marker activeTurns, main agent If there is no dispatch within the round, the closing gate will stop the steer, leaving no tail of "no one after confirmation dispatch". plugin does not start running automatically without analysis at the hook layer. ② Background decomposition is in progress → marker `planningEntry.userConfirmed`, the original decomposition will not be replaced and stopped; the background decomposition itself is an in-depth analysis combined with the full context. Once plan is generated, it will skip the approval gate and automatically dispatch after refreshing the context (= task is allocated based on the analysis results). ③ The rest (under execution/no plan/social scene) → Release as is, never treat the confirmation as a new one and re-decompose it. Under plan mode (review first and then execute), it is confirmed that only dispatch is recorded, and the protection remains unchanged.
- **Double insurance**: The replacement guard of `onInboxInserted` synchronously excludes confirmation replies. The confirmation message will not abort the original plan first; repeated confirmations will only be notified once.
- **regression**: Added 7 examples of `tests/workplan-user-confirmation.test.ts` (original sentence of the accident, complete set of Chinese and English positive examples, counterexamples with substantial content, length/type/punctuation boundaries); version assertion (package.json / tool-surface fixture / host meta) will be released with the final version upgrade 3.0.7.

## 3.0.6 — 2026-11-18 (Batch 1–4 after audit: data security, concurrent queuing, kanban overhead, closing gate and review fixes)

- **It is no longer possible to completely clear the permanent memory**: `recordLesson` will directly throw `LESSONS_READ_FAILED` when it fails to read a file (the EACCES/EMFILE/EIO/ path is occupied by a directory) and refuse to write. It will no longer treat "read failure" as an "empty file" and then overwrite it; when rewriting, the unparsable bad lines will be brought back to the end of the file as they are; and `<file>.bak` will be left one generation before overwriting.
- **Journal readback no longer falsely reports success as failure**: The post-write verification is changed from "only looking at the last 5 lines" to positioning the write in the entire file to avoid false positives of `JOURNAL_READBACK_FAILED` after concurrent appending squeezes the newly written line out of the window, and the caller retry writes another line repeatedly.
- **The upper limit of Kanban response is calculated in bytes**: `body.length` is changed to `Buffer.byteLength`, truncated and then rechecked; first reduce the session number, then lose the single session large block details, and finally only keep the summary, any level will return legal JSON.
- **Authentication fail-closed**: 503 is returned when `connection.requestRejection` does not exist, and Allsessionplan is no longer silently allowed due to the optional chain.
- **documentation Correction**: README no longer claims "no disk writing" and "concurrency fixed at 5"; truthfully states the two types of journal/lessons disk files, and the real concurrency boundary of 5/round + host `maxActiveSubagents` (default 8).
- **regression**: 4 new cases added (rejection of write on read failure, retention of bad lines + `.bak`, byte truncation, and return without exceeding the limit); total **1218 cases: pass 1217 / fail 0 / canceled 0** (1 case todo).

### Batch 2: Concurrency upper limit queuing, Kanban polling and merging, static resources cache, optional cleaning of traces

- **Bumping into the concurrency upper limit of host will no longer directly result in failure**: Added `startActivationQueued`, three `subagents.startActivation` (leading dispatch, self-matching continuation, member dispatch) when hitting `ACTIVATION_LIMIT_REACHED` according to the exponential backoff (1s→15s) + global cooling waiting for vacancies, up to 10 waits Minutes; during the waiting period, no failure status is written, no subtask attempt is consumed, `ABORTED` is thrown when cancelled, and the message "Not yet waiting for a slot" will be truthfully reported after the wait is full.
- **Kanban polling is shared by session**: The same `sessionId` (or "Allsession") only retains a 4-second poller and a group of subscribers, and stops when the last subscriber is unloaded; no longer sends a request to each `TurnCard`.
- **The chart library only reads once**: `/dsh-workplan/vendor/chart.umd.js` After the first read of cache Buffer, subsequent requests will no longer read `readFileSync` 210KB each time; if the read fails, it will still be retry.
- **Remaining Optional Cleanup (defaultOff)**: Added `journalRetentionDays` / `DSH_WORKPLAN_JOURNAL_RETENTION_DAYS`, default 0 = permanent retention; start when positive number and every 24 hours Delete Legal `<planId>.jsonl` that has not been updated for more than this number of days (skip symbolic links, up to 200 oldest files at a time).
- **regression**: Added 4 cases of concurrent queuing + 5 cases of trace cleaning + handle-policy whitelist registration; full **1227 cases: pass 1226 / fail 0 / canceled 0** (1 case todo), `npm run build` has synchronized `lib/`.

### Batch 3: End wait cap, dedicated notification ledger, structured gate deadlock fix

- **No more infinite waiting at the end of the turn**: `agent/turn-stopping` Waiting in transit planning/dispatch New upper limit `turnStoppingMaxWaitMs` / `DSH_WORKPLAN_TURN_STOPPING_MAX_WAIT_MS` (default 60 minutes, 0 = infinite old behavior). Don't kill task when the point is reached: plan is still executing in the background, and the results are placed on the market as usual; interactively press "Wait for budget exhaustion" to release but leave traces (`releasedIncomplete.reason='wait-exhausted'` + at most one notification per round), fail-closed (headless) throw `WORKPLAN_WAIT_EXHAUSTED` and end with an error. It only constrains the wait for completion and does not constitute the execution time limit of department/expert.
- **Special notification ledger**: host prohibits plugin from adding new Session event types (restart will refuse to open) and `appendPluginRecord` is reserved for experimental packages, so the notification authority is in plugin's own JSONL (default `~/.dsh/workplan/notices.jsonl`，`DSH_WORKPLAN_NOTICES_FILE` can override): `appendUserMessage` is successfully placed every time The workplan notification is to record a line synchronously (sessionId/planId/kind/form/summary/text + corresponding surface seq), which is completely separated from the user's actual input; writing failure will not slow down the delivery, and the failure will be supplemented next time in the memory ring buffer (upper limit 100), and will never be silently discarded.
- **Structured gate deadlock fix**: Complex task enforces ≥8 expert by ruling (capped at 12), while department aggregate `sources` must be overwritten by All already dispatchexpert - old implementation also stuck `sources` with 6 streamlined caps, 7–12 People's department can never hand over legal summary. Now `sources` alone is relaxed to 16 items (the remaining three arrays are still 6 items), and the contract copy is synchronized.
- **regression**: Added 4 cases to the final waiting limit + 5 cases to notify ledger + 1 case of sources coverage (12 people passed / the remaining array is still limited to 6 entries / the 17th person is still rejected); test process global isolation ledger path; full amount **1237 cases: pass 1236 / fail 0 / canceled 0** (1 case todo), `npm run build` has synchronized `lib/`.

### Batch 4: Review and repair (self-introduced regression + high-risk gap + medium-risk reinforcement)

**Since the introduction of regression (end of batches 1–3)**
- **journal readback O(n²) → O(window)**: Post-write verification no longer rereads the entire file, and only reads the last 64KB window to locate this write (O_APPEND guarantees that the new line must be at the end); in the extreme case of a single-line volume super window, the last 5 lines of summary will be faithfully displayed in the error message.
- **Notification that ledger is bounded and reinforced**: Added `NOTICE_LEDGER_MAX_LINES = 5000` (`DSH_WORKPLAN_NOTICES_MAX_LINES` can be overwritten), over-limit atoms are rewritten to the latest N lines; directory 0o700, file 0o600, lstat prevents symbolic link poisoning before writing (skip + warn, no error is thrown).
- **The wait exhaustion flag is reset per dispatch instance**: the three `dispatchPromise` values are cleared before assignment, and `turnWaitExhausted`/`waitExhaustedNotifiedTurn` are no longer released as if in "zero budget" seconds when the same record is dispatched again; the upper-limit notification is also no longer mistakenly sent every round.
- **F11 copywriting has the same origin as gate**: The comm-format text issued to the person in charge of department is changed to "keyResults/keyInfo/importantInfo, each item can have up to 6 items; sources can have up to 16 items and must be covered one by one", which is no longer inconsistent with the relaxed gate.

**High Risk Gap**
- **Zombie in_progress recycling**: During restart/crash replay, the unscheduled and disconnected in_progress line is downgraded to blocked (trace + warn). The existing reset/redispatch path can take over and is no longer "doing" forever; the historical trace playback of canceled/superseded plans is not affected.
- **salvaged half plan no longer automatically dispatch**: The planner only pauses automatic execution when salvaged incomplete results, gives the user a visible notification, and then `workplan_dispatch` after confirmation.
- **bash write protection bypass blocking**: `fileWriteGuardReason` added shell command heuristics (`>`/`>>`/heredoc、`tee`、`sed -i`, `mv`/`cp`/`install` target bit, `dd of=`, segment by `&&`/`;`/`|`, remove quotes, 20k truncation), delivered files cannot be reused with bash Rewrite in place; read-only commands are not blocked.
- **Approval Gate Negation/Quotation Recognition**: When negative words (no/no/no/no/no/forbidden...), system paraphrases (original text/system/regulations/terms) or quotation marks appear in the 40-character window before the hit point, it will no longer be accidentally triggered. "Execution without user approval" and the original text of pasted regulations will no longer hold down plan.
- **Maximum number of clarification rounds**: The same session triggers clarification for 2 consecutive rounds and then is released into the plan (automatic zeroing without triggering in 30 minutes + `resetClarifyRounds` export). There is no longer a livelock of "the shorter the answer, the less likely it is to ask plan".
- **Three dashboard fixes**: the 15-second `/plans` polling timeout now takes an error path plus a warning banner instead of freezing permanently; background tabs pause polling and catch up one round when returning to the foreground; and server-side truncation flags (`truncated`/`omittedSessions`/`omittedDetail`) are no longer dropped by the frontend, so the dashboard shows a "Some data has been omitted" prompt when data is truncated.

**Medium risk reinforcement**
- **lessons only for root session**: `dsh_workplan_lessons` Adds root session hard check, subagent (including session pulled up by other plugin) can no longer read global cross-project experience files.
- **Local file permission tightened**: journal/lessons/notice-ledger write path unified 0o600 file + 0o700 directory + symbolic link verification before writing (lessons throw `LESSONS_WRITE_REFUSED` when encountering symbolic links).
- **English blind spot of Atomic Gate**: Complete the English period at the end of the sentence (only if it is followed by a blank/end, version number a.ts/1.12.0 will not be accidentally damaged), and the parallel word complement and/then/then/then (negative/frequency context will not be accidentally damaged); error reporting will truthfully report the length after truncation.
- **acceptance wording normalization**: full-width collapse for acceptance items and subagent text before coverage, completion state prefix stripping (completed/completed/already/done/yes), punctuation whitespace normalization, infinite return to Off for "change the wording and you will always be missing"; three-phase private copy synchronization.
- **prune enhancement**: Clean up and exclude the currently active plan (no longer accidentally delete "active but quiet" audit traces), unlink failure one by one warn + `errors` traces, first clean up and move out the activation path (10 seconds after startup, it will be cleared with pluginuninstall).
- **regression**: 77 new cases (journal/ledger 9, wait-cap 1, comm-format 1, client polling 7, approval gate 14, clarification gate 14, atomic gate 6, acceptance normalization 8, lessons guard 9, zombie 2, salvaged 2, bash guard 22, prune 4, etc.); full volume **1327 Example: pass 1326 / fail 0 / canceled 0** (1 example todo), `npm test` built-in build has synchronized `lib/`.

## 3.0.5 — 2026-11-17

- **Mechanism improvement (user four-step closed loop)**: When the third layer expert encounters obstacles, he must ask department lead for instructions through `dsh_workplan_escalate`; the person in charge must comprehensively sort out the problem and the departmentAll implementation status and research plan before replying, and use `dsh_workplan_instruct` Return the decision to the original expert; the original expert continues to execute.
- **Hard gate**: When any third-level member is waiting for instructions, the `review/dispatch/direct` of `dsh_workplan_delegate` will always refuse to reassign/reassign/downgrade (`DELEGATE_ESCALATION_OPEN`); `dsh_workplan_instruct` can only reply to the requested member (`NOT_ESCALATED`), and the original expert will resume execution after the delivery is successful.
- **regression**: Add `tests/workplan-305-escalation-owner-continuity.test.ts`, and synchronize the person in charge brief, experttask brief, tool description and version caliber to 3.0.5.

## 3.0.3 — 2026-11-17

- release v3.0.3: latest source + version publish

## 3.0.2 — 2026-11-17

- **Fix**: GitHub Actions Release pipeline completion `NPM_TOKEN` secret + `gh release create` is idempotent (if it already exists, upload --clobber), npm release is no longer ENEEDAUTH/E403.
- **version**: The full position version number is aligned with 3.0.2.

## 3.0.1 — 2026-11-16

### Activation hotfix: `dsh_workplan_hold` / `dsh_workplan_release` missing output contract causes pluginenable to fail (host register hard check)

> **Incident**: v3.0.1 failed to enable in the DSH Web GUI, with banner error `TypeError: tool "dsh_workplan_hold" must declare output { schema, render, presentationMeta? }` (`file:///…/dsh-workplan/lib/host.js`). The host `ToolsService.register()` (dsh-tools) requires each tool to declare `output { schema, render, presentationMeta? }`; the two new 3.0.1 tools put `render` directly at the tool root and did not have the `output` wrapper at all. A TypeError was thrown during registration and activation of the entire plugin entry failed (both web and headless profiles are symlinked to the same source, and the error banner stops at the first failed tool; the same latent issues are fixed together in this release). The plugin itself had 1195 passing cases but could not pass host registration: the test suite had no earlier cases that verified tool definitions against the host contract. This time a permanent defense line is added.

**Purpose change (`src/host.ts`)**:

- Two tool complete `output { schema, render }`: schema covers the runtime All return shape (hold: `ok/planId/alreadyHeld/hold/code/error`; release: `ok/gateReleased/planId/note/hold/dispatch/code/error`), aligned with the other 12 tool with the same writing method in the file; render Receives `(args, value)` according to the host contract and returns `ContentBlock[]` (the previous implementation returned a bare string, which did not comply with the contract).
- By the way, the render judgment order of release is corrected: "Failed to release" is subject to `gateReleased!== true` - the original implementation only looks at `ok === false`, which will falsely report "the gate has been released but deepThink gate rejected dispatch" as not released (the branch `ok` is exactly `false` But the gate has been loosened, which is inconsistent with tool's description of "the gate remains unlocked").

fail 0 / cancelled 0**.

**Effectiveness method**: `npm run build` has been run and `lib/` has been synchronized (web and headless profiles have the same origin through symbolic links to take effect), **must be manually restart dsh** by the user to take effect (Agent is prohibited from restart by itself).

### Conflict repair with DSH 0.2.2-rc.3 built-in subagent plug-in (4 true conflicts after full audit, 3 corrected + 1 documentation statement)

> **Audit conclusion**: There is no collision in tool name/configuration key/event, and the 4 true conflicts All are located at the boundary of "plugin ↔ built-in subagent host API/settings". This article repairs 3 items, and the 4th item (dual dispatch channel) ends with the documentation statement (the built-in tool has no per-agent switch, and the preset toolFilter changes are too large).

**Purpose change (`src/runtime.ts` + `package.json` + `README.md`)**:

- **[P0] `interruptByParent` has been removed in the new version of host ⇒ phase-0 and the old session will no longer be interrupted (it will be useless to burn token and repeat the work with phase-1)**. Added `interruptChildContinuable()` (runtime.ts): give priority to the new version `subagents.interrupt(target, { kind:'ancestor', agent })` (authority carries the living ancestor Agent, semantically equivalent to the old 'continuable': interrupt the current round, keep the inbox and continue); the old version host automatically falls back to `interruptByParent`. Three call points (selfEffortTool continuation, delegateTool direct/review registration) All changed this helper. The old test fixture only mocks the old API ⇒ The fallback path remains available, All and the old test will not be changed back.
- **[P1a] settings page `subagent.maxDepth` (default 1) is semantically misaligned with the three-tier system (requires 2)**. After verification of the host source code, the two depth channels are unrelated to each other: the settings page slider only constrains the built-in subagent/subagent_fork tool (via `resolveMaxDepth()`), and plugindispatch only recognizes `spec.maxDepth` (manager.ts `resolveChildDepth`), any position of the slider will not affect the person in charge →expert process. Added `detectDepthOverrideConflict()` + `notifyDepthOverrideConflict()`: When the three dispatch points detect the setting <2, they will send a **one-time** explanation to plansession (explain clearly the two-channel design, no operation required, and how to maintain consistency), and will not block dispatch.
- **[P1b] host concurrency upper limit `ACTIVATION_LIMIT_REACHED` is revealed as is**. Added `describeSubagentActivationError()`: identify this error (code or message dual-caliber) and translate it into an actionable Chinese prompt (later retry / "Settings → Sub-proxy" increase `maxActiveSubagents`); non-such errors will be returned as they are without error. Three `startActivation` wrong path accesses.
- **[P2] `package.json` added `engines.dsh: ">=0.2.2-rc.3"`**: There was no version guardrail at all before, and no one knew about the drift failure of `interruptByParent`; after that, host plugin-compatibility explicitly intercepted version that was too low.
- **[P2] README added a new chapter "What is the relationship with the built-in sub-proxy of DSH"**: declare the fact of dual dispatch channels (the built-in subagent/subagent_fork is still visible in the plugin subagent session, and is bypassed without any gate), and explains the different impacts of the two setting items on this plug-in.

**regression**: Added `tests/workplan-301-subagent-api-compat.test.ts` (8 use cases: new API priority/old version fallback/silent failure/exception swallowing, deep conflict one-time alarm and each non-conflict branch, concurrent upper limit translation and non-upper limit return as is).

## 3.0.0 — 2026-11-14

### 2026-11-15 Local mechanism repair patch (approval gate + deadlock self-healing; version number remains 3.0.0, and the version upgrade will be determined after user confirmation)

> **Incident**: wp-e745a477 - The original text of user task stated "If you have any questions, ask the user first, and then start execution after user approval." However, plugin automatically generated plan on the first user message and immediately dispatch due to `autoDispatch` default true; T1 The sub-session lacks contextupgrade and the sub-session loses contact after waiting for instructions. `NO_CHILD` / `ESCALATION_OPEN` / dispatch is blocked by the line waiting for instructions. All three exits are blocked. The entire system is stuck and can only be manually Cancel.

**Purpose change (`src/approval-gate.ts` + `src/runtime.ts` + `src/plan.ts` + `src/host.ts`)**:

1. **Approval gate (keyword half, default open)**: When plan is created, detect the "first approved/approved/confirmed by the user before executing" threshold language (8 types of regular rules) in the task anchor point when plan is created. If it hits, plan will be taken out, and if pressed, it will not be dispatched (`dispatchHold`, durable Both replay and restart reconstruction are restored) until the user explicitly approves and main agent calls `dsh_workplan_release`. `DSH_WORKPLAN_APPROVAL_GATE=0/false/off` only turns off this half.
2. **Approved gate (manual half)**: Added `dsh_workplan_hold` / `dsh_workplan_release` tool, main agent can be explicitly pressed/released when the keyword is not hit; unregister `gateHistory` to leave traces and dispatch All existing gate. Release and dispatch in plan mode are rejected by toolGuard.
3. **dispatch/Ending linkage**: `dsh_workplan_dispatch` rejects `DISPATCH_HELD` when the gate is held; the hard failure of steer and headless at the end of the round exempts held plan (no longer urges dispatch); if dispatch held plan is not automatically Cancel by the next user message.
4. **Deadlock self-healing**: `dsh_workplan_instruct` no longer hard fails when encountering `NO_CHILD` / `NOT_DIRECT_CHILD` - reset the escalated row to `pending` (legal migration edge) and register `reviveInstruction` (durable passthrough + `buildChildPrompt` when rebuilding the child session injectionprompt), the next dispatch Rebuild the new subsession with the issued decision.
5. **Hemostasis configuration**: `cordis.patch.yml` once set `autoDispatch:false`, and restored `config:{}` after the full amount of regression passed (default automatic dispatch + keyword gate protection).

**regression**: Added 19 cases of `tests/approval-gate.test.ts` (threshold language 8 hits/3 no accidental damage/global switch/isDispatchHeld/revive patch and applyStatus integration/prompt injection/durable transparent transmission); `tests/fixtures/tool-surface.json` registration 2 A new tool; full amount **1195 Example: pass 1194 / fail 0 / canceled 0** (baseline 1175 all green). `docs/cc/ADV-FSP` (tool 12→14) is synchronized with `AVA` (AS-14/15).

**Effectiveness method**: `npm run build` has been run and `lib/` has been synchronized (web and headless profiles have the same origin through symbolic links to take effect), **must be manually restart dsh** by the user to take effect (Agent is prohibited from restart by itself).


> **Basis for finalization**: User 2026-11-14 clearly requested that "After all optimizations are completed, this pluginversion will be designated as 3.0.0", and the release method was determined to be **local only** (change version number + build + regression + change description, not external release, no tag). The paragraph "low task prohibits third-level delegation" at the bottom of this section was originally a candidate change of 2.5.5. After the user's decision, it was **remained as part of the 3.0.0 baseline**, so it was merged into this section and will no longer be finalized separately.
>
> **baseline Principle**: 2.5.4 The existing All enforcement mechanism (four roles and two rounds of in-depth thinking gate, complex task ≥8 people, reporting of subordinates' start-up estimate, single task ≤10 minutes criterion, F1-F9 communication format) **not one reduction**, the 13 changes in this section are only superimposed.

### Thirteen underlying mechanism optimizations (user’s original words on 2026-11-14 corresponding to each item)

1. **The task content that the user just entered must be Show within the session** (Original defect: Switch to session while waiting for allocation and then switch back, you cannot see the task you just entered). Root cause (`reports/T4b-Session content loss root cause report-20261114.md`, 3497 session / 4034 rounds of comparison): host claims user messages before pre-step, human `user/message` is only placed in the first model step; plugin is `awaited in pre-step runPlanner`, postpone this step to the minute level (including planning round p50=58.4s / p90=250s, excluding planning round p50=0.04s). During this time, there is no task text that can be rendered in the log. The only copy on the screen is the client echo, and the client unconditionally retires the echo after receiving the receipt → it will be empty if you switch away and then switch back. **Cure the root cause**: pre-step no longer waits for planning - first release this step synchronously and injection "is being allocated, don't do it yourself" instructions, the planning is transferred to the background (`src/runtime.ts`'s `runPlanningInBackground`, the same as session idempotent, continue to use this step signal Cancel semantics), plan is written to session via the only compliant writer `appendUserMessage` and is automatically dispatch as usual; host immediately places human messages after the first step-second startup. **Reinforcement**: `buildPlanMessage` of `src/plan.ts` additionally writes `taskAnchor.text` (truncated by 4000) into the plan message with "the task original text the user just entered (read-only anchor point, consistent with your initial input verbatim):" verbatim, and the original text can be read in any playback.

2. **Output fixed copy after receiving task**: `task is being allocated, please wait a moment...`. session (`maybePlan` of `src/runtime.ts`, `appendUserMessage(..., { deferUntilHead: true })`) is written by the platform before the planning notice, and the constant is defined in `STATUS_ASSIGNING_TEXT` of `src/v3-contract.ts` (6 half-points, frozen verbatim).
3. **Each task submitted by dispatch to the person in charge of department must be accompanied by quality requirements**: Add the `qualityRequirements` field and set it to **required** (schema of `src/host.ts`, `DelegationAssignment` of `src/llm-rules.ts`), if it is missing, it will be rejected `DELEGATE_QUALITY_REQUIREMENTS_MISSING`; The person in charge, task brief, uses `renderQualityRequirementsBlock` to render each item and indicate the issuing party.
4. **The fixed copy will be output when the allocation is completed**: `task has completed the allocation and is being executed...`. Written by `dispatchPlan` of `src/runtime.ts` after `record.phase='executing'` (`STATUS_ASSIGNED_TEXT`). Each of the two pieces of copy will only be posted once, and retry/continue running will not refresh the screen repeatedly (prompt synchronizes to prohibit subagent from repeating these two sentences by himself).
5. **Each task sent by the person in charge must be minimalist (1+1=2)**: New hard threshold `checkAtomicAssignment` (`src/v3-contract.ts`): single sentence, ≤300 characters, ≥8 characters, parallel multiple target words are prohibited (and/at the same time/in addition/also/and/respectively/by the way), semicolons and multiple sentences are prohibited, and quality requirements must be included; if not met, rejection `DELEGATE_TASK_NOT_ATOMIC`, refused because of the attached demolition instructions that can be followed (hard threshold, user ruling A).
6. **dispatch must explain the results requirements and quality to the world's top experts: `buildDelegateePrompt` and `buildPhaseZeroDelegateePrompt` of `src/llm-rules.ts` The fixed role label is "the world's top company in this field", and the quality requirements block and the full text of the report contract are inserted.
7. **Expert results must be minimalist, JSON structured report**: Added F10 gate and `checkExpertReport` - the fields are only `keyResults` / `keyInfo` / `importantInfo` / `leadRequirements`, each ≤200 characters, each field ≤6, extra fields will be directly judged as non-compliant; repeated content shall be deemed as "identical" / The short bar is included in the long bar (≥12 characters) / bigram Dice ≥ 0.85 near-duplication / the same deduplication key" four-way interception.
8. **The person in charge must comprehensively and in-depth summarize this departmentAllexpert report**: F11 gate Use `expectedExperts` to check by name whether `sources` covers Allexpert. If one is missing, it will be returned.
9. **Canceldepartment member role**: `role` enumeration only has `['expert']`; the history `member` is normalized to `expert` when reading (no error reporting, no migration, no change of historical logs); `ROLE_MIX_REQUIRED` is matched with gateDelete and changed to "at least 1 expert"; client Copywriting, three-phase prompt, journal new writing All remove team members.
10. **The summary report of the person in charge must be streamlined, redundant and repeated, and JSON structured**: Added F11 and `checkDepartmentSummary` - the fields are only `keyResults` / `keyInfo` / `importantInfo` / `sources`, the same set of four-way deduplication rules; if it is too long or repeated, it will be returned.
11. **After the summary report is completed, it must be handed directly to main agent**: `settleFromOutput` persists `departmentSummary` to the task line, `emitSubtaskDoneNotice` attaches "department summary report (JSON, directly to main agent):" + complete in the completion notification JSON, without secondary generalization or clipping.
12. **After Alltask is handed back, main agent will summarize the final results**: `PROMPT_SECTION` of `src/host.ts` adds R12 hard rules (collect Alldepartment, summarize JSON, and then main agent Unified and in-depth summary, department summary must not be directly regarded as the final result).
13. **version is set to 3.0.0**: `package.json` / `package-lock.json` / `src/host.ts` meta / `tests/fixtures/tool-surface.json` / `README(.md/.en.md)` install example All synchronizes 3.0.0.

### Compatible with regression

- **Communication format specification upgrade**: `COMM_FORMAT_VERSION` 1 → 2, new F10/F11, **F1–F9 original text unchanged**; only when `status==='done'` and the level (`tier:'expert'|'leader'`) is declared, the corresponding entry will be added, historical replay and old log zero regression (with special use case lock).
- **Added regression**: `tests/workplan-v3-contract.test.ts` 24 examples (fixed copy verbatim, task original text visible, quality requirements normalization and rendering, minimalist threshold various rejections, expert/department JSON verification includes Dice near-synonym duplication and deduplication keys, F10/F11 Hierarchical wiring, role=member normalization, version 3.0.0).
- **Effectiveness method**: What is changed is `src/`, the running process is not hot loaded - `npm run build` has been synchronized with `lib/`, **must be manually restart dsh web** by the user to take effect (Agent is prohibited from restart by itself).

- **low task disables third-level delegation (user ruling D1–D6; plan wp-43d5099c; implementation spec `reports/wp-T3-impl-spec-20261114.md`)**:
  - **D1/D3 judgment chain (before clamping)**: low judgment = self-configured by the person in charge `consolidation.taskReasoningEffort` (original statement before clamping, `taskReasoningEffortDeclared` persistent memory) → when missing, record the level as task line `subtask.reasoningEffort` to cover up → missing both = "not configuration" **deemed as low** Ban all factions. The decision chain is **completely decoupled** from the `complexTask` (deciding ≥8 man gates and 6/12 man caps) (`src/llm-rules.ts:348` `banDeclared =...?? declaredEffort?? input.taskRowEffort`).
  - **D2/D4 exit and interception**: review and dispatch share the only entrance `planDelegations` (`src/llm-rules.ts:352-360`), low (including deemed low) will be rejected `DELEGATE_LOW_TASK_FORBIDDEN`, the rejection reason includes "the person in charge personally executes + `action="direct"` registration + 40/40/20 words + no exception channel + "History dispatch does not go back" five elements; the person in charge changed the course and added a new action `dsh_workplan_delegate(action="direct")`. After registering the two rounds of deep thinking products, the platform will continue to execute it in low file (`src/runtime.ts:8853`, schema `src/host.ts:862`). direct Anti-bypass: complex file/illegal file ⇒ `DELEGATE_DIRECT_EFFORT_INVALID`; carry division of labor table ⇒ `DELEGATE_DIRECT_ASSIGNMENTS_FORBIDDEN`; missing/thin thinking product ⇒ `THINK_MISSING`/`THINK_INCOMPLETE` (unified 40/40/20 criterion for the main Agent and leaf); leaf adjustment to direct ⇒ `NOT_LEADER_SESSION`/`NO_PLAN` routing isolation.
  - **D5 Effective Range**: The criterion is calculated "when a new request is dispatched", no migration, no backtracking, **no independent configurationswitch** (inferred from "no exception channel", marked as an inference item); rollback = restore the old version of lib + user manual restart.
  - **D6 baseline and path**: baseline dsh-workplan@2.5.4, source code `plugins/dsh-workplan` (symbolic link to web/headless dual profile, changing the source code will take effect on both ends). The changes are concentrated in `src/llm-rules.ts` (new gate + optional `taskRowEffort` parameter + `taskReasoningEffortDeclared`), `src/runtime.ts` (direct branch, review/dispatch parameter passing, review injection field stripping, `gateAudit` Leave traces, `SELF_EFFORT_MISSING` copywriting direct), `src/plan.ts` (consolidation disinfection whitelist + person in charge task brief/continuation prompt copywriting), `src/host.ts` (schema enum and description); `src/three-phase.ts` has zero changes.
  - **Verification with evidence**: Dedicated regression `tests/workplan-low-delegation-gate.test.ts` 30 examples (A decision chain
  - **Effective handover**: `node node_modules/typescript/bin/tsc -p tsconfig.json` has been built and `cp dist/*.js lib/`, `lib/` has been changed; the running process is not hot loaded, **the user must manually restart dsh web** and then press `/Users/open/Documents/Stocks/reports/T5-low-no-delegation-mechanism-vs-original-requirements-acceptance-report_20261114.md` § Five commands to review (Agent is prohibited) Self restart). The changes are in the working tree and have not been committed/push/tag (release is decided by the user).
  - **Known issues (registered truthfully, not handled without authorization)**: ① The increment number of version is waiting for user finalization; ② The upper limit of `slice(0,6)` of `delegateSelfEfforts`/`delegateDeepThinks`` and `slice(0,12)` of `delegates`/`estimates` is asymmetrical (Chapter 7 Named ledger truncation, decision-record §5-2 "O2"); ③ `allowBanned` exemption (expert is expected to be reported to the master session). The conflict with the rules of the internal noise ban list is subject to user decision (F3).

## 2.5.4 — 2026-11-12

- **Mechanism defect cures the root cause (user 2026-11-12 this session is a real hammer, ③④⑥ has been implemented; ②⑤ has been verified to be an intentional security contract, not loosening)**:
  - **③ The late settlement of sub-session shall not weaken the manual judgment change of main agent**: After main agent has been ruled as structured evidence done, the late settlement of sub-session will no longer cover the manual evidence when it carries weaker verification/acceptance (plan.ts applyStatus retains the manual structured acceptance).
  - **④ Timeout "Pending Adjudication" marker is cleared with done ruling**: After executing the ruling done with `pendingAdjudication=false`, the interface/playback no longer treats the completed row Show "Pending Adjudication" (plan.ts applyStatus done branch).
  - **⑥ The parent completion caliber is explicit when the leaf is aborted/failed**: When the parent line is done but contains failed/aborted leaves, the summary automatically names these leaves and explains that the parent completion basis is the remaining evidence+main agent review, and the non-leaf self-reports completion (plan.ts applyStatus), eliminating the caliber ambiguity of "the leaf is not completed but is said to be fully completed".
  - **②/⑤ Contract clarification (do not change migration table/overwrite guard)**: The rejection of reported→done/assigned and "only return half/reverse negative words without overwriting" are plugin's intentional anti-false completion contracts (existing 204/Q6/U-16/T4 test lock). The fault of this session is actually blocked because the child session was late for settlement and wrote an illegal closure; remedy is on the writing side (the settlement does not write illegal closures, manual supplementary certificates have A numbers), and does not loosening the state machine and gate. Added tests/workplan-254-closure-gate.test.ts 7 cases of locking ③④⑥ + original contract + 2.5.3 front gate regression.
  - **version conformance**: package.json/package-lock (two places)/host.ts meta/tool-surface fixture/README(.en) install command/this CHANGELOG unifies 2.5.4.
- **Effective handover**: npm run build has been executed; the running process is not hot loaded, and the user must manually restart dsh web and then review.
- **T6 Subordinates report hard time estimates before starting work (User D9: "The estimated time is not informed department lead, intercept it first, and then inform this person. You must estimate the time yourself and report it to the corresponding person in charge before you can retry or continue execution"; Contract _t6_estimate_20261112/00-contract-estimate-v1.md FROZEN)**:
  - **Zqx1qzx atomic pair is required to add timeNotice**: `timeNotice={declaredMinutes: positive integer minutes (Number.isInteger and 1–10080), reason?: ≤300 characters }`; verification sequence reasoningEffort → complexityRationale → deepThink → timeNotice (last verification), missing intersection hard rejection `ESTIMATE_MISSING`, illegal shape hard rejection `ESTIMATE_INVALID` (errors all contain D9 original words + shape/illegal reason), do not register, do not continue phase-1; successfully return with `estimate:{declaredMinutes,reason?,delivery}`.
  - **kind=estimate is delivered to the person in charge (reuse T5 channel, no new queue is created)**: After registration (persistSelf) and before interrupt/connection, the [third layer start estimate] message is delivered to the person in charge of department line session (row.childId, missing fallback leaderId) through `ctx.subagents.sendMessage`; channelJournal kind is jointly expanded to 'escalation'|'instruction'|'estimate', from.member/to attribution traces; both are missing or delivery fails ⇒ `ESTIMATE_DELIVERY_FAILED` (delivery:'failed' is dropped, not continued, retry is re-delivered and overwritten; sent is idempotent and does not re-deliver); journal writing failure does not cover the delivery result (ok: true attached journal:{ok:false,...}).
  - **delegateEstimates dual-channel persistence**: `delegates[].estimate` + task level `delegateEstimates: Record<member,estimate>` (same paradigm as selfEffort/deepThink); applyStatus fail-closed disinfection (illegal sub-object discard, illegal map throw `INVALID_DELEGATE_ESTIMATES`), try to reset retention, durable The playback whitelist is complete (buildUpdateMessage/reconstruct consumer/persistSelf/modelStatusLines/derivePlanSnapshot); the upper limit of delegates follows the T8 synchronization value slice(0,12), and 8 people estimate that All will survive.
  - **Redispatch unestimated back to phase-0**: `leafPhaseZero =!priorSelf ||!stashedThink ||!stashedEstimate` - the old leaf has been configured/thought but not estimated ⇒ Return to phase-0 to resubmit the complete atomic pair; the selfContinuation copy is attached with "Estimated registered (including minutes)".
  - **schema has the same origin as task brief**: host.ts delegate schema adds timeNotice attribute and T6/D9 description; llm-rules.ts phase-0 submission list synchronizes with leaf brief "integer minutes, no continuity if not reported"; plan.ts The person in charge task brief added that "subordinates' estimates will be delivered immediately and leave traces (kind=estimate), and those who have not reported will be intercepted and started to work" (the sum of the duration belongs to T7, and T6 only saves does not count; T7 reads the sum of delegateEstimates/journal estimate).
  - **Verification and Validation Handover (D8)**: The test and full regression numbers are subject to the full regression log of the person in charge (reports/T6-lead-independent-verification-20261112.md); for mechanism description and smoke steps, see reports/T6-estimate-gate-mechanism-20261112.md. There is no need for install/upgradeplugin bundle, the integration build is executed by the person in charge; the running process is not hot-loaded, and the user must manually restart dsh web** and then review according to the smoke steps (send 1 subordinate → self_effort missing timeNotice should be intercepted by ESTIMATE_MISSING → after the resubmission, the person in charge receives the estimated message and continues execution).

- **Seven underlying mechanisms are fully optimized (user 2026-11-12 seven requirements R1–R7; plan wp-437e264b, T1–T11＋T10R All structured acceptance passed; user decision D1–D10 see reports/wp-user-decisions-20261112.md)**:
  - **R1/T3 person in charge assigns the first two rounds of deep combing hard gate**: department lead review/dispatch share the same quality gate - problemAnalysis ≥ 40 words, approach ≥ 40 words, approachBasis ≥ 20 words (the same constant as main agent/leaf three-phase.ts MIN_PLANNING_*), missing/thin products are hard rejected `DELEGATE_CONSOLIDATION_INCOMPLETE` (the actual number of words and the lower limit for roll call due to rejection), and the candidate will be released only if he/she is qualified; each rejection/release will be recorded in gateAudit ledger (bounded to 20 items, durable playback, status can be checked). marker [2.5.4][T3R1]. evidence reports/T3-gate-audit-20261112.md.
  - **R2/T4 complex task≥8 people hard gate**: `DELEGATE_HEADCOUNT_MIN`——Declaration file medium/high/xhigh/max (`COMPLEX_DECLARED_EFFORTS`, complex prejudgment of clamping, xhigh is not exempt) total ≥8 people (`MIN_COMPLEX_DELEGATE_MEMBERS=8`) hard block, the upper limit of complex is relaxed to 12, non-complex keeps 6+silent truncation; still ≥1 expert+≥1 member; the upper limit of persistent disinfection is synchronized 6→12 (plan.ts `slice(0,12)`, the access control is the only number of people criterion). Focus on tests/workplan-254-min-headcount.test.ts 11/11. evidence reports/T4-min-headcount-final-20261112.md.
  - **R3/T5 person in charge ↔expert↔two-way communication channel for team members**: Leaf dsh_workplan_escalate is registered by delegate to check department line (no longer NO_PLAN broken link), instruct delegates authority to direct parent session (lineage hard verification); new dept-journal.ts JSONL Leave a trace (bad line skipped); message interface contract v1 frozen (_t5_channel_20261112/00-contract-v1.md). 20 round trip 40 delivery 0 loss, failure injection 10/10 DELIVERY_FAILED explicitly available retry, contract test 17/17. evidence reports/T5-message-interface-v1-20261112.md.
  - **R4/T6 Subordinates report the estimated time before starting work gate**: See the previous article T6 (self_effort atomic pair is required to fill in timeNotice, ESTIMATE_MISSING/INVALID/DELIVERY_FAILED, D9 original interception).
  - **R5/T7 Responsible person's task duration = sum of subordinates' estimates**: When reading, derive pure function `deriveLeaderEstimate` (plan.ts) with three reading planes (serialisePlan→normaliseStatusEntry/modelStatusLines/delegate status), only count the declaredMinutes of each member's latest delivery='sent' The arithmetic sum does not include the time spent by the person in charge; the client only renders the sum and does not add persistence (D3 caliber). tests/workplan-t7-duration-sum.test.ts 23 examples. evidence reports/T7-final-acceptance-agent27.md.
  - **R6/T9 person in charge completed the instant report main agent perfectly**: `emitSubtaskDoneNotice` enhancement——acceptance conclusion Leave traces; wait/async both notifyCompletion:true. evidence reports/T9-final-verification-20261112.md.
  - **R7/T8 subordinates perfectly complete the immediate report to the person in charge**: `emitDelegateDoneNotices`/`deliverDelegateDoneNotices`——done-only filtering, sent idempotent, reread on write to prevent race conditions, DELIVERY_FAILED explicit + failed trace + next settlement reissue; two settlement connections. evidence reports/t8-full-suite-r3-20261112.log.
  - **T11 Two running states defect cure the root cause (T6/T7 actual measurement exposure)**: ① When restart early leader session is not visible, selfEffortTool no longer falsely reports `SELF_EFFORT_NOT_LEAF` - lazily load rollback scan according to childId state.records (still rejected if it is not a leaf); ② deliverDelegateDoneNotices and extendMs/escalate/estimate have the same path as sendMessage All carries a valid signal (`new AbortController().signal`), eliminating "Cannot read properties of undefined (reading 'throwIfAborted')", recovery requirement 7 completes reporting of real delivery (normal Cancel semantics retained). tests/workplan-t11-runtime-defects.test.ts 6 examples. evidence reports/T11-acceptance-20261113.md.
  - **T10R Final regressionacceptance**: 7 mechanism positive and negative examples anchor the current source code + full amount of green; full amount of regression **1035 pass / 0 fail / 0 canceled / exit 0** (baseline 983→1006→1029→1035), tsc zero error. evidence reports/T10R-final-acceptance-20261113.md,_t11_runtime_defects_20261113/full-test.log.
  - **Effective handover (D8)**: npm run build has been executed, lib has included All changes; the running process is not hot-loaded, **the user must manually restart dsh web** and then press T10R to report the smoke step review (Agent is prohibited from restart by itself). The changes are in the working tree and have not been committed/push/tag (release is decided by the user).

## 2.5.3 — 2026-11-12

- **Root cause of session corruption after restart (user report on 2026-11-12: Harness reported SessionFormatError: system/message requires a protected first surface head after restarting multiple sessions)**: The root cause is that planning-period notices such as [planning notice] / [Planning in progress] were appended by the only writer, appendUserMessage, using user/message append events that landed before the first system/message (protected head) on the host surface. Nothing verified this at runtime, but foldSurface considers the session damaged. Fix: a single protected-head pre-gate in appendUserMessage (buffer while the head is not ready, reissue in order once the head is ready; plan.ts surfaceHeadExists/flushPreHeadNotices/preHeadNoticeQueue), with zero schema changes and no changes to system/message. The supporting scripts/repair-prehead-notices.mjs first backs up damaged old logs with .bak-pre253, notifies the workplan to write only the log, and makes offline copies only after foldSurface verification passes; in this session 4 damaged logs were repaired and backups kept. Regression test: the write-side deferral case (zero leak before the header / reissue after the header / first surface=system/message).
- **Effective handover**: The user must manually restart dsh web; use the repair script to process the live session log after it is quiesced.

## 2.5.2 — 2026-11-11

- **"No response for a long time after submitting the task" defect cures the root cause (user 2026-11-12 hard requirements: must be repaired, legacy is prohibited; stall-fix three root causes, all verified by this session running state)**:
  - **R1 person in charge phase-1 re-review triggers an unconditional interruption (the most fatal)**: The old code will `interruptByParent` as long as the review registers the entire file, and the connection logic after the interruption only exists in phase-0 settlement branch - the person in charge has reviewed again during phase-1 execution (even if the level remains unchanged) will be interrupted and no one can continue, the sub-session aborted, product loss, ledger blocked, users see long pauses. The T1 leaders of the two plans of session died in this way (wp-e5ea8772 T1 was aborted 15ms after revision7 review, and the running state reappeared). Fix: snapshot `hadEffortOverride` (runtime.ts:7497) before interruption, only if the entire file has not been registered before review (true phase-0 → registration change) will be interrupted (runtime.ts:7529); phase-1 re-review only updates the combing products, and never interrupts the execution of the round.
  - **R2 planner default takes the highest inference file in the family → Single planning test takes 12-13 minutes**: After the preview, there is only heartbeat but no results for a long time, and the user experience is "crash". Fix: The default file is changed to the family medium range (qwen⇒medium, non-qwen⇒high, runtime.ts:855). When the medium range is not in the legal set, it falls back to the highest level (the family whitelist semantics remain unchanged), `DSH_WORKPLAN_PLANNER_REASONING_EFFORT` is explicitly overwritten and retained; the plan is structured decomposition (medium complexity), the medium range ensures quality and significantly shortens the first screen wait.
  - **R3 Zero session output during the dispatch execution round**: The planning heartbeat only covers runPlanner, and no progress is visible during the execution round (maybe more than ten minutes). Repair: Execution period progress heartbeat - createPlanningHeartbeat factory adds buildMessage injection, dispatchPlan starts immediately when start (runtime.ts:3590), finally must stop (runtime.ts:3863), default 45s, `DSH_WORKPLAN_DISPATCH_HEARTBEAT_MS` Adjustable (≥5000ms), the only compliance writer sends "elapsed time + completion progress + not stuck" (buildDispatchHeartbeat, plan.ts:1797); no new event type, maxNotices fuse, pause silence, and the same discipline as the planned heartbeat.
  - **Verification**: Added 7 cases of tests/workplan-252-stall-fix.test.ts (R1 behavior-level interrupt count: still interrupted after first registration, same gear/shift/without gear after registration, re-review zero new interrupts; R3 copy/fake clock cycle/stop closing/fuse/abort silence/wiring source code anchoring; R2 Source code anchoring; four roles gate smoke but not regression); existing 5 examples of planner default file assertions are adapted according to the new contract (effort-rules A3c changes env explicit max triggers correction rail, planner-effort-clamp two examples, planner-salvage Two examples, asserting the intention of "not inheriting main agent/family whitelist/capability clamping" (zero deletion). Root cause and evidence chain: reports/stall-fix-root-cause.md.
  - **Effective handover (requires main agent/user to execute)**: npm run build has been completed with full regression; **The running process is not hot-loaded, and the user must manually restart dsh web**, and the task recurrence verification will be truly submitted after restart (submission is preview, planning speed-up, execution period heartbeat, re-review will no longer be interrupted); the main sessiontool surface is missing dsh_workplan_* is an exposure problem on the host side (the sub-session can be called). It will be reviewed after restarting and is not within the repairable scope of this plugin source code. The running state defect is not claimed to have been eliminated before the real link verification is passed.
- **The root cause of the heartbeat during planning (user report on 2026-11-11: This session turn 1 planning 12.5 minute has zero session output throughout the entire process, the user thought it crashed and manually interrupted, turn/end reason=interrupted) **: The root cause is runPlanner The failure retry reporter (createPlannerProgressReporter) only sends notifications when "failed and will retreat retry"; an attempt to continue streaming output but is very slow (inference chunks constantly reset the idle window, up to the absolute upper limit of 900s) neither fails nor triggers idle, so the entire period of silence after the [Planning Notice] makes it impossible for users to distinguish between "generating" and "stuck". This version adds a planning heartbeat that is **orthogonal** to the failed retry: As long as the runPlanner is still running, a [Planning in Progress] notification will be sent to session via the only compliant writer appendUserMessage at a fixed interval (default 45s, DSH_WORKPLAN_PLANNING_HEARTBEAT_MS adjustable, ≥5000ms) - including the elapsed time (minutes/seconds) and the current attempt sequence number (N/M times, >1 Only Show), and make it clear that "waiting for the model to return, not stuck; Show[task decomposition] immediately after completion; failure will automatically retry and prompt separately." The plans triggered by goal go through the same maybePlan entrance and benefit from the same.
- **Implementation and security**: The copywriting is pure function buildPlanningHeartbeat / interval normalization planningHeartbeatIntervalMs / dependencyinjection factory createPlanningHeartbeat falls plan.ts (can be separated from host unit regression); runtime.ts maybePlan start, try/catch before runPlanner In addition, finally stop (success/downgrade/abortion are all closed, no timer is left, learn from the 2.2.8/2.2.9 timer lesson); the onProgress package incidentally records the current attempt sequence number for heartbeat Show. Writing is still user/message (surfaceOp:'append', shape verification), **no new event types are added, and no system/message is touched**, so session log damage will not be introduced; maxNotices fuse (default 40) prevents loss of control, and the real control depends on finally. Do not change any schema, tool parameters/output, retry/timeout semantics, and the old plan will be migrated zero.
- **main agent Two rounds of deep thinking protocol hard gate (user 2026-11-11 additional requirements: plugin underlying mechanism must ensure that main agent can do it himself) **: 2.5.1 It has covered department lead/the world's top expert/three-tier executors of team members; this version forces the same protocol to main agent - to implement your own task, you must first comprehensively, comprehensively, and deeply sort out, research, and think about your own task (First round), and then based on all the results completed in the first round, conduct comprehensive, comprehensive and in-depth sorting, research and thinking, clarify your own ideas and specific methods, processes and steps for step-by-step implementation and perfect completion of the task (second round), and finally start specific implementation based on the methods, processes and steps of the second round. Mechanism landing point: `dsh_workplan_dispatch` The first time dispatch must be accompanied by `deepThink{problemAnalysis, approach, approachBasis}` (three-phase.ts `validateMainDeepThink` pure logical criteria, the same as the executor layer 40/40/20 word minimum), unsubmitted hard rejection `MAIN_DEEP_THINK_MISSING`, unqualified hard rejection `MAIN_DEEP_THINK_INCOMPLETE`, refuse to start any subagent, do not refresh dispatch preview; register plan record + durable workplan-update (plan level subtaskId=null) after passing the test, persist /retry/join/restart playback file release (reconstruct consumer side) `sanitizeMainDeepThink` Same caliber disinfection, G1 write/consume bilateral wiring); accounting according to planId - the new plan of the re-planning is the new task, and must be rethought for two rounds; the NO_PLAN/PLAN_ID_MISMATCH/final state rejection sequence remains unchanged. PROMPT_SECTION main agent Hard rules and dispatch tool schema/description homologous notification (prompt persuasion model, code keeps boundaries). Added tests/workplan-251-main-deep-think.test.ts 13 examples regression + tests/helpers/main-deep-think.ts shared fixture; there are 17 test files and 48 dispatch calls to unified the qualified fixtures to pass the gate. There will be zero migration of old plan playback (no error will be reported if there are no new fields; dispatch requires supplementary submission when the product is not registered, which is a protocol mandatory standard).
- **Two rounds of hard thinking before leaf execution gate + four roles to avoid detours (user 2026-11-12 request: you/person in charge/top expert/team members must first two rounds of in-depth thinking before executing their tasks, maximum efficiency and less detours throughout the process)**: 2.5.1/2.5.2 has been covered by main agent (dispatch gate) and the person in charge (review gate), but expert/team member Ye Zi only has task briefinjection+ check during settlement - the thinking product is only forced to be completed "after execution", which does not satisfy the "think first and then execute". This version upgrades leaf phase-0 submissions to atomic pairs: `self_effort` must also carry qualified `deepThink{problemAnalysis, approach, approachBasis}` (the same `validateMainDeepThink` criterion and the same 40/40/20 word caliber as main agent), and hard rejection for lack of submission `DEEP_THINK_MISSING` and hard rejection for unqualification `DEEP_THINK_INCOMPLETE`, no registration, no continuation; register only when both are complete and continue with self-matching phase-1 - formal execution can only occur after two rounds of registration, and the continuation of task brief comes with the second round of execution blueprint. Persistence: `delegates[].deepThink` + `delegateDeepThinks` ledger disinfected by applyStatus (illegal/tampered discard, `INVALID_DELEGATE_DEEP_THINKS`) + try to reset the reservation + durable workplan-update playback bilateral wiring (G1); reassign the file reading directly phase-1 (prompt declares "self-configuration file continuation·two rounds of thinking file reading" + Do not resubmit), only the old leaf routing that does not have a reflection product in the self-configured file will be completed in phase-0 (think first and then execute without leaving a bypass; the old plan will have zero migration). The four-character protocol copywriting comes from the same source and adds "execute with the highest efficiency to ensure perfect completion" and "avoid detours in the whole process: check historical lessons first, verify first, then start, do not repeat trial and error" (threePhasePromptLines / PROMPT_SECTION / buildLlmRulesBrief two tiers / phase-0 and phase-1 task brief / dispatch and delegate tool schema), historical lessons automatically injection (lessons) provide the underlying support to avoid detours. Added tests/workplan-252-leaf-deep-think.test.ts 8 examples regression + helpers to pre-register thinking products; existing self-effort use cases are adapted according to the new contract (asserting the intention of zero modification). T1 gap diagnostics placement reports/T1-four-role-gate-diagnosis.md (including four-role matrix and file:line evidence). The number version will be used as 2.5.2 (the user has not yet determined whether the version will be incremented, and no unauthorized changes are allowed).
- **version unified 2.5.2 (customer version)**: package.json / package-lock.json×2 / src/host.ts meta / tests/fixtures/tool-surface.json / README trilingual badge and install line (README.zh missing changes will be filled in this round) / versionregression assertion (workplan-250-head-delegation requires 5 assertions with the final version upgrade). Added tests/planning-heartbeat-2-5-2.test.ts regression (copywriting/interval/fake clock cycle trigger/stop closing/aborting silence/fuse/source code anchoring). To take effect, npm run build must be run by the user manually restart dsh web (there is no hot loading on the host side).

- **Real link verification conclusion after restart (2026-11-12, T6 added; stall-fix takes effect and handover closed loop)**: The user has manually restart dsh web (11:29:53, pid 16910, build b5a6fc479711c210, load 11:23:20 build; three certificates: lsof/libproc The startup time/plugin self-report is consistent + the startup is later than the build + the realpath link is the same, reports/t2-restart-state-check.md). After restarting, this session (wp-cb91f412) will actually submit the task link, and the handover items will be live evidence one by one (parent session log seq/time, for details, see reports/post-restart-verification-report.md §2): **Submission is a preview**✓ (seq8 planning preview @11:31:23, within 14 seconds after the round starts; seq301 dispatch preview @11:57:02); **Planning speedup (R2)**✓ (status line default-medium, seq33; measured planning 305.6 seconds (about 5 minutes) including the 2nd attempt, compared to 12–13 minutes before repair); **Heartbeat during planning period**✓ (seq9–14 in total) 6, the interval is exactly 45s); **Execution period heartbeat (R3)**✓ (57 [dispatch is executing], 54 intervals within the round are exactly 45s, and pressing finally to stop between rounds is expected); **expert start estimate report**✓ (seq73/106/365–367/370); **Main session dsh_workplan_* tool surface**✓ (the main session was directly called 11 times, and it was missing and did not reappear before restarting). **Truthfully marked**: "re-review will no longer be interrupted (R1)" There are no live cases in this session, which are covered by workplan-252-stall-fix 7 cases of behavioral level test, and will be observed in vivo after restarting; the live evidence of the registration link of the access control is established after Ye Zi thinks first, but the connection link is killed by D1 during the running process (see the next article), and is repaired by D1-1/2/3 test coverage, in vivo re-examination to be repeated restart. **Fresh full retest after restart (T5b, runner actual measurement caliber)**: npm run verify **850 pass / 0 fail / 0 canceled / exit 0** (including 7 new cases of D1/D2; stall-fix final round baseline 843/0/0 before restart), tsc zero error (CHECK_EXIT=0), directed 5 files 39/39 (FOCUSED_EXIT=0), full log not ok=0; evidence reports/T5b-verify-full.log / T5b-check.log / T5b-focused.log and reports/T5b-regression-acceptance.md.
- **D1 leaf succession death + D2 stale settlement backup mistakenly adopted (user 2026-11-12 hard requirement: identify and must repair T1/T2 four leaves subtask automatically stops; diagnostics reports/D1-D2-root-cause-diagnosis.md, repair T4b, independent acceptance T5b)**:
  - **D1 Phenomenon/Root Cause**: Four third-layer leaves All aborted 12–16ms after self_effort registration, the continuation session was never created, and the failed ledger path was not executed. Root cause: selfEffortTool uses attribute access `(ctx as any).agents?.get?.(leaderId)` to get the responsible agent, but the inject list (host.ts:82) does not contain `agents`, Cordis contextproxy directly throws `cannot get property "agents" without Cordis contextproxy for attribute access without injection service inject` (the optional chain cannot prevent the proxy getter from throwing an error); the exception occurs after interrupt, before startActivation and without try/catch → the leaf is permanently dead (leaf cffc015b seq18 error original text, 11:38–11:46 no new session directory, projcache `(self:` zero hit evidence).
  - **D1 repair (T4b, minimal root cause)**: The person in charge agent parsing is moved before interrupt, and the same security accessor as host is changed to `ctx.get('agents')` + overall try/catch (the old fixture fallback attribute access is also protected); parsing fails ⇒ No interruption phase-0, self-configuration and two-round thinking product registration retention, explicit `SELF_EFFORT_CONTINUATION_FAILED` (direct phase-1 path for redistributing files is available); the signal connected to startActivation is changed to independent `new AbortController().signal` (platform driver reactivation must not be affected by phase-0 round interruption). The landing point is src/runtime.ts:7365-7382, 7420; the two retry/failed ledger/childId update/settlement callbacks are retained as they are.
  - **D2 Phenomenon/Root Cause**: The on-disk backup recovery path when the result block is missing reads the fixed file name `reports/wp-settlement-<subtaskId>.json` without ownership/freshness check, mistakenly adopts stale wp-settlement-T1.json (screenshot task) → T1 false completion, wp-settlement-T2.json (fund task) → T2 Blocked by mistake, T3/T4/T5 cascade freezes; reusing files with the same name across plan makes stale copies inevitable.
  - **D2 Fix (T4b)**: Adopt double gates before adoption - freshness `mtimeMs >= startedAt` + ownership (the backup top-level planId/subtaskId must be consistent with the current plan/subtask, bare JSON and evidencemarker block dual entry); any one is not satisfied ⇒ not adopted, record.errors Audit traces (including ISO values of file mtime and startedAt), falling back to the existing EVIDENCE_MISSING bounded feedback (the absence of never counting the strictness of done remains unchanged); prompt synchronization requires the backup to perform new writing to overwrite the old file, and the top level must have planId/subtaskId (childId is also included if known). Drop point src/runtime.ts:2577-2640, src/plan.ts:5645.
  - **Verification (T5b independent acceptance, All runner actual test)**: Added tests/workplan-253-continuation-settlement.test.ts 7 cases (D1-1/2/3 + D2-1/2/3/4, full ok646–652, directed ok17–23); full 850/850/0/0 exit 0. tsc zero error, orientation 39/39; 14 existing four-character gate/stall-fix/settlement suite were verified one by one without regression; the repair point was read line by line to verify All hit; exactly 5 tracked files were changed (211+/24-）+1, test was added, no entrainment; pre-test = post-test HEAD/worktree/sha256 consistent (evidence binding is built exactly). Fixture contract adaptation disclosure: evidence-missing-retry A2 use case uses utimesSync to set future mtime simulation "try new write", semantic assertion zero change (new contract directly requires, non-relaxing gate).
- **Effective handover (D1/D2, needs to be executed by the user)**: Running host (pid 16910, started at 11:29:53) is loaded at 11:23:20 to build, not hot-loaded lib/; lib/ on the disk already contains D1/D2 repair (12:24:43 rebuild, hash is bound by T5b), ** the user must manually restart again dsh web only takes effect in the running state** (Rule 18, self-restart is prohibited). **Transition discipline before restart**: The third-layer leaf dispatch will still trigger the death of the old D1 during the running process - each department lead will be executed directly, and delegate dispatch leaves will be prohibited (the review division table will register and leave traces as usual but will not dispatch); the person in charge's own phase-0→phase-1 connection will not be affected (proven survival). Settlement backup discipline (D2 lesson): Each subtask backup must be newly written this time and have planId/subtaskId on the top level. After restarting, use the same three-proof method of T2b to review and load the new build, and re-examine the leaf in vivo to continue and re-review without interruption. The number version will be used as 2.5.2 (the user has not yet determined whether the version will be incremented, and no unauthorized changes are allowed).

## 2.5.1 — 2026-11-11

- **Two rounds of in-depth thinking protocol (user requirement 1, underlying mechanism upgrade)**: Planning of the three phase working methods phase upgraded to users 2026-11-11 Compulsory "two rounds of deep thinking" protocol, department lead, department The world's top expert, department team members and three-level executors in the relevant fields have the same caliber when performing their tasks: ① The first round · task in-depth research - first comprehensively, comprehensively, in-depth sorting out, researching, and thinking about their own task (→ phases.planning.problemAnalysis); ② Second round: Clarify the method and process steps - Based on all the results completed in the first round, conduct comprehensive, comprehensive and in-depth sorting, research and thinking, clarify your own ideas, clarify how you should implement step by step, and achieve the final and perfect completion of your own tasks, methods, processes and steps (→ phases.planning.approach); ② Execution - Finally, based on all the methods, processes and steps just clarified in the second round, start the specific execution work. The sequence of the three steps cannot be reversed: the second round must consume the results of the first round, and the execution must consume the methods, processes, and steps of the second round.
- **The second round basis becomes structured and required evidence (new approachBasis)**: "Based on all the results completed in the previous step" is no longer just prompt - phases.planning.approachBasis (at least 1 item, total ≥20 words). It is required to write down which facts/constraints/contradictions in the first round determine which methods/processes/steps in the second round. The dependency between the two rounds is auditable; lack of basis/too thin basis ⇒ Planning phase is not completed (PHASE_GATE feeds back items to be filled), and done cannot be remembered. THREE_PHASE_VERSION 1→2; problemAnalysis/approach field names are retained and semantics are upgraded to two rounds of products. When the approachBasis is missing in the old settlement evidence, it will be filled according to the requirements of the existing bounded feedback channel (mandatory caliber, not silent release).
- **The person in charge reassigns the hard gate with the same caliber**: planDelegations adds two rounds of product gates after the role matching verification - approach (the second round of methods, processes, steps) and approachBasis (the second round of basis) at least 1 each. If one is missing, DELEGATE_CONSOLIDATION_INCOMPLETE and dispatch will not be released; the order of the old rejection factors missing problemAnalysis/assignments/role matching remains unchanged. dsh_workplan_delegate tool consolidation schema simultaneously adds approachBasis and lists approach/approachBasis as required; applyStatus disinfection and durable workplan-update playback write/consume bilateral wiring (approachBasis Refresh/restart is not lost). The old plan status playback does not report an error (the new field is empty by default); when the old combing product lacks the second round of evidence, dispatch requires re-review and completion (protocol mandatory caliber).
- **Three-layer task briefinjection single source of truth**: threePhasePromptLines rewritten as two rounds of deep thinking protocol (first round / second round / execution dependency + approachBasis self-check), the second-level task brief (buildChildPrompt) and the third-level task brief (buildDelegateePrompt) share the same injection; the buildLlmRulesBrief person in charge tier is rewritten as "execute your own task first two rounds of deep thinking, then execution and redistribution", expert/team member tier The full text of protocol is added; the implementation requirements of the two task books are each added with a mandatory line of two rounds of in-depth thinking. dsh_workplan_verify tool planning schema is added simultaneously. approachBasis is required.
- **version unified 2.5.1 (user request 3 final version)**: package.json/package-lock.json×2/src/host.ts meta/tests/fixtures/tool-surface.json/README trilingual badge and install line/ versionregression assertion (workplan-250-head-delegation requires 5 assertions with the final version upgrade). Added tests/workplan-251-deep-think.test.ts regression; existing fields and verifications are retained as they are. To take effect, the user must manually restart dsh web after npm run build (there is no hot loading on the host side).

## 2.5.0 — 2026-11-11

- **department lead redistribution permission root cause fix (user request 1)**: 2.3.9 has delivered `dsh_workplan_delegate` tool, but the execution requirement of the secondary task brief `buildChildPrompt` still says "Do not derive new Agent" "You don't have dispatchpermission" - The person in charge received two sets of contradictory instructions at the same time, "redistribution is required" (llmRulesBrief) and "no dispatchpermission" (execution requirements), and generally did not dare to exercise redistribution. This version rewrites the ban as a precise boundary: the person in charge ** owns the reassignment within the department permission** (dsh_workplan_delegate, review first and then dispatch), the ban only targets main plandispatch, restart/install and fourth-level derivation; and a new paragraph "This department redistributes permission and inference level configuration" authorization. Planner prompt is rewritten simultaneously (the old "subtask is independently executed by subagent: they do not have dispatchpermission" → led by the person in charge + permission is reassigned within the department).
- **The reasoning level of three-tier executors has been upgraded from configuration (user requirement 2, mechanism upgrade)**: from "the overall level of the person in charge, inherited when subordinates are not allocated separately" to **configure first and then start construction, each self-configured for self-use throughout the process, and the platform is forced to continue**. ① Configure first and then start (mandatory by the platform): department lead and the third-layer expert/team member session will all start phase-0 with low when the self-configuration file is not registered - the only responsibility is to evaluate the complexity of the own task and submit the self-configuration; the person in charge has passed `delegate(action="review")` to `consolidation.taskReasoningEffort` Submit (that is, the person in charge configures the overall file by himself), expert/team member has added `delegate(action="self_effort")` Submit (`reasoningEffort`+`complexityRationale` Required: Missing basis rejection `SELF_EFFORT_RATIONALE_MISSING`, illegal file rejection `SELF_EFFORT_INVALID`, non-third-layer leaf rejection `SELF_EFFORT_NOT_LEAF`, settled rejection `ALREADY_DONE`); Phase-0 has ended and the self-configuration has not been registered yet. ⇒ Clear the `SELF_EFFORT_MISSING` feedback (bounded retry), and prohibit silently continuing the official task at low level. ② Self-assigned as authoritative: Members’ self-assigned files are authoritative, and the per-member file in the division of labor table is reduced to recommendations; subordinates no longer inherit the overall file of the person in charge, and each layer is self-assigned for its own use throughout the process. ③ Forced connection by the platform: host parses the inference level when the child session is created, and it is not feasible to change gears with session. Therefore, after registration, the platform immediately `interruptByParent(continuable)` interrupts the phase-0 round, and the new activation carries the phase-0 product and the complete task brief, and continues the same task with self-configuration. phase-1 (continue without redoing; childId ledger is updated synchronously, and the old settlement callback is automatically mismatched according to the old childId); the connection is not retry - does not consume the attempt budget; if the connection fails retry 1 time and still fails, it will be reported clearly `SELF_EFFORT_CONTINUATION_FAILED`, disable silent downgrade; each activation (first launch/retry/continuation/new activation after interruption) reads the file with a single criterion of `resolveTaskEffort`, and the self-allocated file takes precedence over the planner tier; after a reset is attempted, `delegateSelfEfforts` is retained, and the reassignment directly continues phase-1 with the self-allocated file (no longer phase-0). ④ Persistence and playback: The person in charge writes the status line `effortOverride`, and the member writes `delegates[].selfEffort` (out-of-bounds clamping trace `selfEffortRequested`) and `delegateSelfEfforts` fallback source, all of which have been disinfected by the applyStatus five-level whitelist (illegal `delegateSelfEfforts` is rejected `INVALID_DELEGATE_SELF_EFFORTS`) + durable workplan-update playback (bilateral wiring for writing and consumption, G1 lesson), Refresh/restart is not lost; out-of-bounds files are clamped and traced according to the legal set of the model family, and illegal overall files are still rejected `DELEGATE_TASK_EFFORT_INVALID`. The old inheritance fallback caliber of "when the subordinate level is not allocated separately, the overall level will be inherited, and the overall level will fall back to low" is abolished; the old plan playback without new fields will be migrated zero.
- **Easier decomposition, multi-person responsibility (user requirement 3)**: New hard rules are added to the planner - each employee has a single goal, a single main product, and can be independent. The execution details are transferred to the division of labor within the department; the description of the person in charge and delegate requires that each subordinate only undertakes a simple job, and each expert and member should be at least 1 and at most 6 people.
- **version unified 2.5.0 (final version, including version unified description)**: The original "2.5.1" is only a change of the version label without any functional differences. The finalized version 2.5.0 is incorporated into this article according to the user's final instructions and no longer has a separate section. The version number is unified into 2.5.0: package.json/package-lock.json×2 (top-level version and packages[""].version)/src/host.ts meta/lib/ compiled products (lib/host.js, etc., regenerated by npm run build)/tests/fixtures/tool-surface.json/ The README trilingual badge is in line with install (the trilingual badge was previously stuck in 2.3.9, revised together)/versionregression assertion (tests/version-sync.test.ts consistency assertion, tests/workplan-250-head-delegation.test.ts requires 5 version assertion). In this round, plugin execution is disabled throughout the entire process according to user requirements, and the user needs to manually restart dsh web to re-enable it.
- Added `tests/workplan-250-head-delegation.test.ts` regression; Requirement 2 Self-configuration mechanism added `tests/workplan-250-self-effort.test.ts` 9 Example regression; Existing fields and verification remain unchanged, old plan zero migration. To take effect, `npm run build` is required and the user must manually restart dsh web (there is no hot loading on the host side).

## 2.3.10 — 2026-11-11

- **In-session time-consuming notice before allocation (user requirement 1, T2 minimum mechanism patch)**: Previously, time-consuming notice was only reported by timeNotice after expert started construction, and there was zero output in the session before planning and distribution. This version adds additional mechanisms at three locations (all are append notice/prompt, without changing any schema and tool parameters/output): P1 `runtime.ts maybePlan` sends [Planning Notice] through the only compliant writer `appendUserMessage` before runPlanner - estimated caliber = single planning window (normalisePlannerWindow Same-origin resolution, including configuration/environment variable coverage) half rounded up, at least 1 minute, default window 300s → about 3 minutes, copywriting with window/retry caliber and O-5b "for reference only, non-commitment" annotation; P2 `runtime.ts dispatchTool` starts any subagent after passing the All rejection gate Previously published [dispatch preview] - reuse `estimatePlanMinutes` lower bound estimation (estimateMinutes + concurrency), idempotent guard according to planId (repeat dispatch/continue/join without refreshing the screen in the round in progress, re-planning the new planId and naturally re-preview); P3 `host.ts PROMPT_SECTION` appends main agent Hard rule "Before calling dsh_workplan_dispatch, the user must first inform the user of the estimated time (including numerical value and unit minute, non-commitment label) in the session." Pure copywriting function `planningEstimateMinutes` / `buildPlanningPreAnnouncement` / `buildDispatchPreAnnouncement` dropped `plan.ts`, added `tests/preannounce-2-3-10.test.ts` 6 examples regression; `workplan-stuck-recovery` The round result message count excludes new advance notifications according to the original intention of this use case. Existing fields such as estimateMinutes / reasoningEffort and verification remain unchanged, and the old plan has zero migration. To take effect, `npm run build` must be run by the user manually restart dsh web (there is no hot loading on the host side).

## 2.3.9 — 2026-11-11

- **LLM family detection + inference level prior constraint (user requirement 1/2)**: Add a single source of fact `src/llm-rules.ts` - the model ID is converted to lowercase after removing blanks and using the `qwen` prefix to determine the family; the qwen system is a legal inference level set `{low, medium, xhigh}`, and the non-qwen system `{low, high, max}`, and mapped by task complexity (light=low; medium qwen=medium/non-qwen=high; very complex qwen=xhigh/non-qwen=max). The constraint takes effect **before sending**: the planner default file takes the highest level of the current family legal set, dispatch side subtasktier is first narrowed according to the family static set, and then declares tier with host to obtain intersection clamping, each of the two gates `console.warn` Leave a trace (model/family/requested/corrected/allowed/reason). `plan.ts` verification, `replan.ts` entry, `client.ts` rendering caliber are consumed from the same source; the fifth level still stores the complete set, and the old plan/other model plan playback has zero migration. Out-of-bounds files do not interrupt dispatch, and are automatically degraded in order of intensity and leave traces (error reporting track `validateReasoningEffort` + correction track `correctEffortForModel`).
- **The third layer dispatchtool `dsh_workplan_delegate` (user request 3/4/5)**: dedicated to department lead sub-session. `review` first submits the "comprehensive, comprehensive and in-depth sorting" product + division of labor table (problemAnalysis/constraints/unknowns/approach + each subordinate member/role/task/reasoningEffort), then `dispatch` is released - unregistered sorting products are hard gate rejected (`DELEGATE_CONSOLIDATION_MISSING`), the division of labor table must also contain ≥1 Name top expert (expert) and ≥1 team member (member) (`DELEGATE_ROLE_MIX_REQUIRED`). Each subordinate is based on task complexity configuration reasoning level, clamped and left traces by the family legal set, and takes full effect with spawn `agentOptions`. Level boundary: Only the department lead child session within the plan can be called (root session `NOT_LEADER_SESSION`, the third layer leaf `NO_PLAN`/`NO_SUBTASK`); subordinate spawns use `maxDepth:2`, and the fourth layer is hard-rejected by the host's absolute depth limit. The full `buildLlmRulesBrief` text is required as the single source of truth injected into both the department-layer and expert/member-layer task briefs, eliminating two drifts.
- **The third layer of the Kanban board is visible**: `client.ts` task card rendering "main agent → department → expert/team member" The third layer ledger (each subordinate role, reasoning level includes cross-border clamp traces, real-time status), the data source is the status line `delegates`, disinfected by `applyStatus` + durable `workplan-update` Playback, Refresh/restart is not lost. Combining gate criteria `consolidation` also persists playback.
- **tool surface synchronized with secure documentation**: Added the 12th model tool `dsh_workplan_delegate`, `tests/fixtures/tool-surface.json` and `docs/cc` (ADV-FSP functional specification / AVA attack surface AS-13 / SECURITY-TARGET) Refresh within the same change.
- Note: 2.3.3–2.3.8 is not separated from release (the version number will jump directly to 2.3.9 according to user requirements).

## 2.3.2 — 2026-11-10

- **D1 user attachments are visible in all links** (Fix the blind spot of "Planner/subagent cannot see user pictures", commit 8b48796): `messageText` renders the image/file/document block as an annotation line containing attachment-id, task text → anchor → dispatch prompt → playback context same origin coverage; the receiver uses attachment-id Read the attachment directly without asking for instructions. Full quantity regression 718/0/0.
- **D2 planner JSON syntax three-layer cover** (repair "INVALID_JSON×3, 86.9 downgrade in seconds", commit b49a395): P0 `repairJsonStructure` expansion - string external complement missing commas, full-width punctuation normalization, empty stack empty closing brackets are discarded, six types of high-frequency damage local repair is no longer re-rolled; P1 `parseFailureHint`——When an error is thrown that cannot be repaired, it carries "error position + breakpoint±60 original text + only fixes the grammar" directed back to retry (no longer full blind throw); P2 planner prompt half-width/comma/bracket self-test hard constraints. regression 724/0/0, T3 passed two rounds of independent reviews.
- **QA-1 value tampering red line repair**: The existing `stripTrailingCommas` regular does not sense string boundaries and will eat `", }"` within the value - change to string boundary aware implementation and add regression lock (probe TAMPER-3 turns green).
- Note: 2.3.1 is not separate from release (its modification is the above-mentioned D1, which will be launched together with this version).

## 2.3.0 — 2026-11-10

- Optimization of expert execution time mechanism (requested by user 2026-11-10, four points):
  - **Estimated reporting**: After subtask is dispatched, expert reports the estimated execution time to main agent; main agent informs the user of the estimate (the estimate is for reference only, not a commitment, and the actual time is determined through negotiation).
  - **Timeout relaxation and notification**: When the execution of expert exceeds the estimated time, main agent will continue to relax the time limit and inform the expert of the latest execution time. At the same time, it is required to execute efficiently while ensuring the quality of the work, so that expert can be prepared; the relaxation is bounded and auditable.
  - **Second timeout main agent takes over**: After the estimated time times out twice in a row, main agent will take over the unfinished work of expert; it is forbidden to discard the parts that expert has completed perfectly, and Basic must continue to make up for it with existing products and evidence.
  - **version and release**: Allversion logo synchronized to 2.3.0 (package.json/package-lock.json×2/src/host.ts/lib/host.js/tool-surface fixture/README Trilingual install lines and badges); this version will be automatically released to the official GitHub and index sources after completion.

## 2.2.9 — 2026-11-10

- The root cause of the red letter recurrence family (user 2026-11-10 screenshot evidence): the closing timer goes to unref classification management (exactly 3 health whitelists survive); the missing settlement result block and the parsing failure are bounded and fed back + the on-disk settlement backup is automatically adopted (EVIDENCE_MISSING); the four-piece anti-regression set (handle-policy static guard, global event loop test anchor, run-tests canceled===0 hard assertion, CI node22+26 double matrix).

## 2.2.8 — 2026-11-10

- Fix the root cause of CI red cross (2.2.6/2.2.7 submission canceled→exit 1): the attempt upper limit timer unref causes the naked event loop process to be emptied and the bottom chain cannot be closed; the timer is changed to ref, and the finally closing is still clearTimeout.

## 2.2.7 — 2026-11-09

**Fixed in this version: Planner/dispatch side inference tiercompatibility - qwen class model automatically decomposes the root cause of downgrade at the beginning and interruption at the beginning of departmentexpertdispatch (reported by user 2026-11-09); at the same time, the instant notification of execution interruption is completed (user 2026-11-09 Reported Core Experience defect). **

### root cause

host dsh-llm Before initiating a network request, combine the `reasoningEffort` of the request with the one declared by the target model.
`reasoning.efforts` list comparison, throw `UNSUPPORTED_REASONING_EFFORT` if it is not in the list
(Local failure, retry will not heal itself). Planner default file `max`, subtasktier whitelist `low/high/max`
It is assumed that the main link model supports these three levels; once running on qwen, only `low/medium/xhigh` is declared
On the model: the first planning call was rejected by host → the entire process was automatically decomposed and downgraded (PLANNER_LLM_ERROR);
The same mine is on the side of dispatch - the `high/max` line in plan is assigned to qwen sub-session, which is also thrown, expert
One of the causes of "interruption during execution".


### Immediate notification of execution interruption ([dsh-workplan·Execution interruption])

User report: When the execution of departmentexpert was interrupted, the main session did not report the result message until the entire round - period
Only the progress remains unchanged on the interface, and users cannot distinguish between "working slowly" and "already failed". Existing instant channels only
Coverage completion (emitSubtaskDoneNotice) and point warning, interrupt event All only write
record.errors (main agent will not be visible until the next time the record is read).

This version treats interrupt events and completion events equally. Once they occur, plain text user/message is written to the main session.
The copywriting has three fixed paragraphs: what happened (error code + excerpt of the true cause), how the system is processing it (automatic retry/closing/
To be decided), what does it mean to users (not the outcome of task failure). Covers five silent points:

- Execution fails automatically retry (interrupted for the Nth time + reason + feeding back retry);
- The final failure of retry exhaustion/non-retry (real reason + on-board product clues + disposal destination);
- Unexpected exceptions in the execution link (truthfully keep the file and report it immediately);
- No-ack after dispatch (nature: suspected not to start at all, non-execution failure);
- subagent requested escalate (added human-readable excerpt; structured update still written as written).

Discipline: Each subtask can have up to 3 entries in the whole round (interruptNoticeCount cap); if writing fails, only the file will be left
record.errors, will never affect the execution; the user actively Cancel (parentSignal.aborted) and the whole round
Timeout (guard.timedOut) silent. regression `tests/interrupt-announce.test.ts` (unit
cap + integrates "the first error ends → real-time notification with the true cause and retry explanation → the second successful settlement");
The A4 use case is upgraded to the mirror contract: zero false alarms are completed, but the interruption must be reported truthfully; the result message of the stall use case
Count explicitly excludes interrupt notifications. All 678 use cases passed.

### Repair: Clamp tier according to the model ability before sending (removing the root cause, not guessing the list according to the model name)

- Added `clampEffortToSupported` + `resolveSupportedEfforts` (`src/runtime.ts`):
  Before sending any requests with stalls, use the host public capability surface `llm.resolveModelInfo` to read out the target model.
  The actual declared list of tier clamps the request tier to the equivalent file in the list - if the list contains it, it will be as is; otherwise, it will be taken
  The highest supported file that is not higher than the requested file (max→xhigh, high→medium); if All is stronger, the weakest supported file will be used;
  If the model has no reasoning metadata, this field will not be sent; if the capability query is not available, the old behavior will be maintained.
- Planner (`runPlanner`): After clamping, tier is actually sent, and the telemetry records the actual value and
  `reasoningEffortSource` annotation `clamped(original)`; console.warn stays on site when clamping occurs.
- dispatch side (department sub-session `agentOptions`): same clamp; maintain synchronization path when capabilities cannot be queried
  (Without introducing additional await micro-task, the notice-channel runtime integrated use case passed with zero changes).
- regression: `tests/planner-effort-clamp.test.ts` 10 examples in total (pure function rules, compatible with old host,
  qwen clamping, no reasoning metadata, dispatch three-level mapping); all 676 use cases passed.

## 2.2.6 — 2026-11-08

**Three fixes in this version: D-1 restart playback discards the manually modified closure field; cross-department requirement placement changes to `[object Object]` (handoff serialization); zero prompts on the interface during task automatic decomposition (progress visibility). **

### Fix D-1: restart playback discards the closure field that was manually modified - confirmation that the "waiting for instructions" line is permanently stuck after restarting defect (originally 1.7.0, not introduced by 2.2.5)

### Repair

- The playback patch adds `closure: update.closure`: the durable `workplan-update` carries closure since 1.11.0, but the `reconstructFromSession` playback patch never passes it to `applyStatus`; when the line stops at escalated, the change of `status=done` is rejected by "illegal closed-loop migration escalated→done", and the entire update is caught naked Swallow. Empirical evidence: wp-3c8c84b2 T2 (change chain blocked/escalated→instructed→done→reported, durable rev4→rev10 All is monotonic and legal), restart reconstruction=blocked/escalated/rev5 (artifacts/2.2.5-post-restart-regression.md §4 D-1).
- Naked catch changed to `console.warn` leaving trace (fail-closed instead of fail-silent): a single bad record no longer disappears silently and playback continues.

### Verification (red-green)

- New regressiontest `Manual correction chain (escalated→instructed→done→reported) restart is completely retained after playback` (tests/runtime-replay.test.ts):
  - **Red**: Remove the repair and run the full amount → Exactly 1 of the 651 items failed, the failure point = "closure chain escalated→instructed→done→reported must be played back completely";
  - **Green**: Recovery fix → **651/651 passed**; `npm run check` 0 errors.

### Repair (2): Cross-department demand placement changes to `[object Object]` (handoff serialization)

- **Root cause**: There are 4 points on the handoff/needs/options storage path that use implicit `String(object)` to convert the object-shaped requirements into literals `[object Object]`, and the department information is also lost (wrote bad points W1–W4: `src/plan.ts` `readEvidenceNeeds` / `mergeHandoffsFromNeeds` / `readEvidenceOptions`, `src/runtime.ts` escalate; root cause report `_t1_dualdefect_rootcause_20261108/root-cause-and-boundary-report.md` §2.2).
- **Fixed**: 4 points All were changed to object-aware controlled serialization - the object shape requirements are assembled into readable text "department: requirements (purpose)" according to `{department, need, purpose}`, and the legal department keys are stored in `handoff.department`; nested objects are controlled for circular reference safety and undefined safety JSON (`safeJsonText`); the string shape needs to be unchanged word for word; the history `[object Object]` record loading will not throw errors, and the stock will not be rewritten field by field. All changes to `[2.2.6][T4]` anchor point marker, src corresponds to lib one by one. Empirical evidence: The four requirements T1–T4 of the main plan wp-db6de2f0 are all written as `request="[object Object]", department:null`.
- **evidence**: `_t4_need_serialization_fix/fix-report.md`; special regression **10/10** (evidence/01, including idempotence and history coexistence use case); bad mode `String(item?? '')` **0 hits** in src and lib.

### Fix (3): Zero prompts on the interface during task automatic decomposition (progress visibility)

- **Root cause**: The entire decomposition process (`runPlanner`, up to 3 attempts × 300s window + backoff) occurs in the pre-step hook synchronized await, during which plugin zero `session.append`, zero `records.set` - Sidebar 4 The second polling and "scheduling" vocabulary already exist, but the data has never been received (breakpoint layer = not sent, plugin layer, non-host limit, non-front-end rendering defect).
- **Fix** (zero new component, zero new routing, zero push mechanism):
  - **In progress**: Enter the decomposition and write the placeholder progress card first, and the "Arranging" logo + "Generating task decomposition..." title will appear in the sidebar within 4 seconds of polling;
  - **Retrying**: Each time retry fails, the card error area is appended with "Nth attempt failed (reason code): true reason; retry (about X seconds later), (N+1)/3 time", and only sends a chat notification when it will back off and retry (**Maximum 2 messages per round**, the third failure will directly promote and downgrade the copy without overlapping);
  - **Failure with true cause**: All 3 failures will remove the existing downgrade banner (including successive true cause chains), the true cause will be truncated to ≤120 characters, and the error code (such as `ECONNREFUSED`) will be retained as it is;
  - **Waiting for info**: Scene logos that require clarification if there is insufficient information will no longer echo the original key name `clarify` (zh"Waiting for info"/en "Waiting for info");
  - **User abort**: completely silent, no false "in progress" remains, no last final state progress is lost; retry semantics have zero changes (`onProgress` is a read-only observation point, and the back-off execution block is not moved word by word).
- **evidence**: `_t5_visibility_impl_20261108/implementation-notes.md`; special project regression **5/5** (compare to interaction specification `_t3_visibility_spec_20261108/interaction-spec.md` C2/C3 template assertion).

### Verification (merged state unified regression)

T4 (serialization) and T5 (visibility) modify the same batch of files in parallel, and perform unified physical examination on the merged build. **Total judgment GO, product-level failure items = 0** (`_t6_dualfix_regression_20261108/T6_dual-fix-regression-test-report.md`):

- Merge product consistency: double-check hash before and after construction 15/15 + root client.js consistent; `npm run check` exit 0;
- Full kit **666/666 passed** (= 661 + 5, count exactly; full-test-666.log);
- The last round of guards and bidirectional regression do not fall back: guard 6/6, jitter positive example 8/8 assertion, AUTH counterexample 4/4, cause chain 3/3, Cancel propagation 3/3, true fault counterexample 7/7 (1564–1678ms, in-band with the same magnitude as baseline 1.454s);
- Execution deviation disclosure: The first run of the true fault counterexample group 3 asserted that the failure was due to the missing injection placeholder key (execution deviation rather than the product regression). After filling it up 3 times on 7/7, the first run log file was kept (negative-result.attempt1-missing-env.txt).

### border

- Two double defect repaired **production environment retest** (new session triggers automatic decomposition after manual restart dsh web, checks the four states of "in progress/retrying/failure with true cause/waiting information") to be executed by the user; whether the visibility chat notification (channel B) can be displayed on the screen immediately during the decomposition waiting period is host running state behavior (H-1), sidebar card (4 second polling) is a guaranteed channel, not dependency it.
- The original text of the four historical damaged records of wp-db6de2f0 has been extracted from the sub-session log (minimal-change-points.json `extractedSamples`), which can be recovered; `dsh_workplan_update` is backfilled, and the existing data remains unchanged.
- **D-3 is not fixed in this version** (only memory and restart are completed in the middle of the round and the current plan status is lost): Each subtask settlement needs to be changed to mid-round durable writing. This is a round life cycle transformation and the risk is greater than this version can bear; SG4 registration is maintained, and special processing of 2.2.7 is recommended. Mitigation: Do not restart immediately after an important node; main agent will recommend restart after the entire round is completed.
- Conditional items such as G1–G10 and SG1/SG3 remain unchanged; the overall delivery is still subject to 2.2.3 gate NO-GO.

### install

```bash
npm install dsh-workplan@2.2.6
```

## 2.2.5 — 2026-11-08

** Round budget defaultOff: No longer use "this round budget exhausted" to cut off the entire round before subtask negotiation ends; subtask's own estimate/negotiation/extension/warning is still the only time management. **

### Repair

- `TOTAL_TIMEOUT_MS` default is changed to **0** (no hard budget for the whole round); `totalTimeoutMs=0` now means "Off round budget", a positive number (configuration/`DSH_WORKPLAN_TOTAL_TIMEOUT_MS`) is safe for enable, the minimum is 60s.
- `dispatchPlan` uses a 10-year sentinel value when shutting down to avoid `Infinity` participating in timers/differences; `staleAfter` synchronization relaxation; host tool call timeout uses 24h when shutting down.
- The messages of the planners prompt and plan no longer say "Total budget for this round is 20 minutes/requires N rounds"; instead, it is changed to "There is no fixed total budget for this round, subtask is subject to estimateMinutes and negotiation deadline/deferred execution".
- The budget end prompt will only appear when the budget of enable is positive; when it is closed, "The budget for this round is exhausted, waiting to continue" will not appear.
- The negotiation mechanism of subtask remains unchanged: `estimateMinutes` and `timeoutMs`/`deadlineAt`、`extendMs`、`timeNotice`、`timeWarning`、`pendingAdjudication` still work according to the original logic.

### version Description

- By user request, skip 2.2.4 and use **2.2.5** directly.
- N1 (status text plane planner/channel) and N2 (kanban "negotiation upper limit (derivative)") of 2.2.3 are retained; 2.2.5 only changes the round budget.

### Hot fix (on the same day on 2026-11-08, fix the flash kill bug of the first version of 2.2.5)

- **On-site accident**: The unbudgeted sentinel value of the first version of 2.2.5 is **10 years**, which exceeds the upper limit of Node `setTimeout` (2³¹−1 ≈ 24.8 days). Node forces the delay to **1 millisecond** (TimeoutOverflowWarning). Result: The full round timer was triggered 1ms after plan was dispatched, and Allsubtask was instantly killed by the "total execution timeout" (17:36 batch 38ms, 18:01 batch 8ms, 6/6 and 3/3 were completely destroyed).
- **Fix**: Sentinel value changed to **20 days** (1,728,000,000ms < 2³¹−1, safe and equivalent to "no budget" for a single round); `dispatchPlan`'s full round timer is additionally clamped at `ROUND_TIMER_MAX_MS = 2,000,000,000ms`, double insurance.
- **Verification**: `npm run check` 0; `npm test` 650/650; build build `e04e7c26f277e71a` (lib four-entry complex calculation). Line number of the root cause of the accident: `src/runtime.ts` Original `setTimeout(..., Math.max(1000, deadline - Date.now()))`.

### Verify

### border

- After the round budget is turned off, each subtask's own `timeoutMs`/expiry settlement still applies; there is no "whole-round hard cutoff". If a subtask itself is stuck, subtask-level negotiation/extension or main Agent handling is still required.
- The D2 Console/D6-e/F1-R1/F4 negative equal gap of 2.2.3 is still CONDITIONAL/UNKNOWN, and does not automatically change to PASS due to 2.2.5.

### install

```bash
npm install dsh-workplan@2.2.5
```

## 2.2.3 — 2026-11-08

**Add the D1/D5 observable fields of 2.2.2 that only enter the structured return value to the visible text side of the model, and make the "negotiation upper limit" of D2 observable; do not change the state machine. **

### New/Fixed

- **N1 (status text side)**: The render text of `dsh_workplan_status` is added:
  - `planner:inference_level/source/decision/model` (source can be `default-max` or `env`);
  - Each line `channel: state|target|caller|at|observedAt|reason`.
  These two types of fields were previously only in structured `value`, and DSH only wrote the render text into conversation, causing D5 planner and D1-b awaiting snapshot to be structurally unreadable on the model side.
- **N2 (D2 negotiation upper limit)**: The front-end `TimeNegotiation` uses `deadlineAt - startedAt - deferred` to derive a read-only upper limit when plan does not declare `timeoutMs`, and marks it as "derived"; it does not write back plan and does not impersonate the user authorization value. plan Explicit `timeoutMs` still takes precedence.
- **N3 (optional log) is not implemented**: stdout/stderr is started by starting configuration, which is not within the scope of this version of code modification, avoid exaggeration.

### Verify

- `npm run check` 0 error; `npm test` **650/650 passed** (including version synchronization, state rendering, time negotiation UI existing use cases).
- 2.2.3 requires the user to manually restart DSH to load; the running state is still 2.2.2 before restarting.
- Need to collect again after restarting: D5 planner, D1-b awaiting, D2 negotiation upper limit screenshots; the running state of 2.2.2 is not inherited by evidence.

### border

- The Console of D2 is still UNKNOWN (the user does not see the Console); screenshot-only is up to CONDITIONAL.
- The true negative receipt of D6-e is still 0; D6 is still CONDITIONAL unless a real event occurs.
- F1/F4 running state negative branch is still unreachable; it can only accept the residue according to the actual standard UNKNOWN/.

### install

```bash
npm install dsh-workplan@2.2.3
```

## 2.2.2 — 2026-11-08

**Fix F1/F4 replay boundaries and allow the planner's inference tier telemetry to enter the status readable surface (D5 real environment forensics). **

### Repair

- **F1 (noticeChannel null-value playback boundary)**: `noticeChannel:null`/invalid values no longer cause the entire result row to be skipped (the done line in the payload was played back as pending, losing all summary/acceptance data); values are validated before playback, invalid values are treated as "no field", and null is not written back during reconstruction.
- **F4 (Target fallback when no live Agent)**: `injected` is empty and no live `agent.id` is fail-closed to `TARGET_NOT_INJECTED`, no longer falling back to `plan.sessionId` as message target.
- **D5 (Planner telemetry readable)**: `dsh_workplan_status` adds a new `planner` field (provider/model/reasoningEffort/source/outcome/at). Successful plan can also check "Planner does not inherit main agent" in the real running state.
- Contains 2.2.1's broken hotfix for session (`appendUserMessage` + repair script), 2.2.2 is an overlay of version.

### Verify

- F1/F4: The first 5 failed repairs, 19/19 after repair; the total number of isolated copies is 650/650; the production source code `tsc --noEmit` 0.
- After 2.2.2 is built, the full amount of test and D5/E2E evidence are collected after restarting; this version does not pretend that source code level verification is running state verification.

### border

- F3 is still part of Off (no conclusion is written in the timeout status line, and the caliber needs to be determined by the product).
- 2.2.2 requires the user to manually restart DSH to load; the running state is still 2.2.1 before restarting.

### install

```bash
npm install dsh-workplan@2.2.2
```

## 2.2.1 — 2026-11-08

**Fix: Complete instant notifications and arrival warnings to write pure strings into `user/message`, causing session history to fail to load (`failed to project session... Cannot read properties of undefined (reading 'kind')`). **

### question

2.2.0 The two new "instant notification" paths write **pure string** directly into session as `user/message` event payload:

- `emitSubtaskDoneNotice()` of `runtime.ts`: When the subtask is completed, write `[dsh-workplan] subtask... Completed and settled:...`;
- Watchdog timeout warning: When `timeoutMs ≥ 120000`, write `subtask... About to reach the time:...`.

`Session.append()` of DSH 0.2.2-rc.1 only performs message verification (`isRecord(data)` branch) on **object**payload, so the string is persisted unchanged. During playback, the `goal` projection reads `event.data.source.kind` for each `user/message`, the string does not have a `source`, and a `TypeError` is thrown; DSH wraps it as `SESSION_QUERY_CORRUPT_SESSION`, the web client Show:

```
History loading failed: failed to project session "session-...": Cannot read properties of undefined (reading 'kind') (gateway/internal)
```

Site evidence (2026-11-08, workspace root directory):

- `session-a404d49d-86b2-448d-8b3d-648423ffa146`: Projected cache water level seq 1035 (written at 12:42); 12:43:11 first bad event seq 1036 (T2 completion notification); 7 in total as of fix script dry-run (seq 1036/1038/1046/1047/1049/1054/1055, including two arrival warnings).
- Same as workspace `session-4ce46ec9-236e-46f6-978b-c5fe7f52815f`: seq 2002/2003/2007/2008, a total of 4 similar bad events.

### What has been changed

- Added `appendUserMessage(session, payload, source?)` (`src/plan.ts`):
  - String automatically wrapped to complete DSH `UserMessage`: stable `id`, `role:'user'`, `content:[{type:'text',text}]`, non-empty `source.kind`, and fixed `surfaceOp:'append'`;
  - The object first checks the DSH `user/message` contract (id/role/content/source.kind); if it is unqualified, an error will be thrown before `session.append()`, and bad events will no longer have the opportunity to enter the appended log.
- `runtime.ts` All 10 places, `supersede.ts` 1 place `user/message` is written to uniformly change this helper; the two pure string paths are completely eliminated.
- Added regressiontest `tests/workplan-user-message-shape.test.ts`:
  - String notification must be implemented as a valid UserMessage;
  - The payload with missing id / missing source / empty `source.kind` must be rejected before append;
  - `runtime.ts` and `supersede.ts` are no longer allowed to directly `append('user/message',...)` to prevent the helper from being bypassed in the future.

### One-time fix for corrupted sessions

2.2.1 only blocks **new** bad events; string events that have already been written to disk still need to be fixed. Added `scripts/repair-malformed-user-messages.mjs`:

- default dry-run; `--write` is placed on the market;
- Only rewrite the string payload of `user/message` to a legal UserMessage, **do not change seq/time/surfaceOp/sourceEventSeqs, and do not lose events**; when encountering other abnormal shapes, abort and require manual confirmation, no guessing;
- The original file is first backed up to `*.bak-<timestamp>` and then replaced atomically;
- After writing, re-decompress and verify line by line: the total number of events remains unchanged, seq is continuous, and all `user/message` shapes are legal;
- Support `--scan-recent [--hours 24]`: scan again according to the latest modification time after shutdown to prevent other running session from writing similar bad events before shutdown;
- Only when the projected water level of cache falls in the repaired interval, the cache file is moved (to avoid treating cache after a bad event as baseline);
- When it is detected that the log is still occupied by a process (for example, DSH is running), `--write` is rejected and the service must be stopped first.

### border

- The append verification of DSH 0.2.2-rc.1 does not report an error for non-object payload, which is a prerequisite for this incident to be implemented; plugin side has self-verified, and it is recommended that upstream directly reject the non-record message payload in `validateSessionEventData()` (not within the scope of this plugin change).
- The repair script processes all strings `user/message` payload: known dsh-workplan copywriting mark `workplan`, unknown copywriting mark `recovered`, the original text is retained verbatim; other abnormal shapes are aborted and manual confirmation is required. If other objects are written to objects but are missing fields, they still need to be repaired individually.
- `session-a404d49d...` is still held by the DSH process during repair, and must be stopped before executing `--write`; stopping the service/restart is done manually by the user.

### Verify

- `npm run check` and `npm test` all passed (including the new regressiontest).
- The repair script passed dry-run on the two affected sessions; recheck after executing `--write` on the closed `session-4ce46ec9...`: 2018 events, seq consecutive, All `user/message` shape is legal, and the original file has been backed up.
- version number synchronization: `package.json` / `package-lock.json` (two places) / `src/host.ts` meta / README×3 / `tests/fixtures/tool-surface.json` are all 2.2.1.

### upgrade

This repository is currently install in local link mode: `~/.dsh/profiles/web/node_modules/dsh-workplan → <workspace>/plugins/dsh-workplan`. After rebuilding, **manual restart DSH** can load 2.2.1; before restarting, please stop and repair the running session according to the previous section.

## 2.2.0 — 2026-11-08

**Flexible duration negotiation: time changes from "fixed gate" to "negotiation upper limit + safety margin"; immediate notification of sub-task completion; subagent inference level self-determination; sub-→main start notification channel repaired and entered into the dashboard. **

### question

2.1.x and subtask share a hard-coded execution time limit, which is processed by clicking "Forced End": expert has no start notice, no over-estimate warning, and no channel to apply for extension; main agent cannot be relaxed during operation. At the same time, the reasoning tier of departmentsubagent follows main agent, and the planner also inherits main agent tier - main agent When using low-end to save costs, decomposition and execution will be integrated downgrade. The real environment also reproduces the structural unreachability of the "child → master start notification" channel: plugin uses `delivery:'caller'` dispatch, host does not append the parent session id, but plugin allows subagent to send a message to the non-existent target `"lead"`, and the notification is silently lost.

### What has been changed

- **Time semantics**: `estimateMinutes` is relaxed to an integer of 1–240 (out-of-bounds rejection, no longer silently clamped to 15); new optional `timeoutMs` is added; by default, `clamp(estimated minutes × 2.0 × 60000, 1000, 7200000)` is used to derive the upper limit for negotiation; explicit `timeoutMs` takes precedence. The upper limit is 7,200,000ms (120 minutes) determined by the user on 2026-11-07.
- **expertprotocol**: dispatchprompt adds "Flexible Duration Negotiation protocol" - report an estimate before the start of construction, immediately report a new estimate and apply for an extension if the estimate exceeds the estimate, and report the core conclusion upon completion; it is clear that there is no fixed completion time.
- **main agent Relaxation**: `dsh_workplan_update` adds `extendMs` / `timeNotice`; pure time-limited transactions do not require `force` during operation; cumulative relaxation ≤ initial negotiation upper limit × 1, over limit rejection and prompting for ruling; only available for main agent.
- **Ending at the point**: At the point the point is no longer "forced end", it is changed to "reached the negotiated execution limit, settled according to the safety margin (pending ruling)"; the placed product is retained, the automatic retry is once, and the status line is written `pendingAdjudication`; `escalated` takes priority and will not be covered by timeout.
- **Complete instant notification**: In the background/automatic dispatch round, subtask will push a notification containing summary, acceptance count, and time to the main session immediately after subtask is truly `done` (≤5 seconds, idempotent, prior to the entire round of batch results; only `done` will be pushed, no false alarms).
- **Point warning**: The watchdog will remind once when the remaining value is ≤ max (negotiation upper limit 20%, 2 minutes). Write `timeWarning` and `timeJournal`, and will not intercept or automatically extend; you can re-arm after the extension to remind again.
- **Reasoning Level**: subtask supports `reasoningEffort: low/high/max` (default falls back to high); checks illegal values; re-plans replace/add to retain or explicitly overwrite; department child session only takes subtask's own tier, never inherits main agent; when the planner does not have a dedicated knob, it takes default `max`, no longer inherits main agent (user 2026-11-08 decision 5); planner telemetry records actually take effect tier and source.
- **Sub→Main Construction Announcement Channel**: From the real parent session id of plugininjection, prompt uses the `send_message({agent_id, message})` of the host contract, and completely removes `target:"lead"`; the status line is added `noticeChannel` (target/targetSource/caller/at/observedAt/reason), when settling, the parent session log will be verified as "observed/unobserved". If it fails, four logs will be left and will no longer be lost silently.
- **Kanban**: The task line displays the reasoning level, estimated time, negotiation upper limit, negotiation deadline, postponement record, construction start notice, arrival warning, sub→main channel status and pending decision marker; when the fields are missing, the entire block will be downgraded and will not be rendered.
- **version number**: package.json / package-lock (two places) / `src/host.ts` meta.version / README×3 / tool surface fixture is fully synchronized with 2.2.0.

### compatibility and borders

- The time field is advisory (for reference only) and does not participate in deliverable determination; when the old plan lacks the new field, it runs according to the old path (explicit `timeoutMs` → estimated derivation → global guarantee).
- `wait` (synchronous) mode does not push completion immediate notification: main agent is blocked in the tool call, and the round result message is the completion channel. Automatic dispatch/automatic continuation/async mode push.
- While running, Refresh/restart may still lose the `deadlineAt` of "Attempt while running"; the end-of-round result message will be restored. This boundary is consistent with Decision Sheet Item 5.
- The child → main channel is still subject to the host lineage verification constraint: plugin only has the parent session id of injection this round, does not provide any target transmission, and does not add plugintool surface.

### Verify

- All test `npm test` passed (including new notice-channel, kanban negotiation display, planner stop inheritance, time negotiation/extension/early warning use cases).
- In the real environment, e2e needs to be executed manually by the user (this is not done automatically). For verification items and requirements, please see the decision sheet, implementation record and post-restart verification report under `docs/`.

### install

```bash
npm install dsh-workplan@2.2.0
```

### Incorporated 2.1.7 WIP: Planner timeout rescue (original 2026-11-07 unrelease segment, decided to merge into 2.2.0 according to user 2026-11-08)


**Fix the root cause of the fourth recurrence of planner timeout: timer abort no longer invalidates the entire 900 seconds of output (salvage + telemetry fill word count + two optional knobs). **

#### question

2.1.6 changed the timing to "according to whether there is output", but when the absolute upper limit (900s) is hit, it is still **total discard**:
2026-11-07 `PLANNER_TIMEOUT_HARD` appears 4 times in a row in the same session, and the scene is
"Model mimo-v2.6-flash｜Time consuming 900.0s｜Received 11694 output blocks｜prompt 5102 words".
The model apparently continued to produce output for 15 minutes, and in the end there was nothing left. Three structural defect:

- **Text evaporates with local variables**: `text` of `collectStream` is a local variable, timer one abort,
  for-await throws an error directly, and the text that flows out in 900 seconds disappears together with `lastText` - plan that has been written
  (Even if only All is ready except for the finishing `}`) it will be thrown away as a whole and can only be downgraded.
- **Telemetry is always missing "output N words"**: When abort, `lastText` is always an empty string, `textChars` is recorded as 0,
  It is impossible to judge afterwards whether "the model has been written or not", and the failure site cannot be replayed.
- **Unbounded generation + no independent inference file**: The planner call does not pass `maxTokens` (slow models can spit infinitely),
  And unconditionally inherits the inference file of the main agent - slow model + high tier is the amplifier that cannot be completed within 900 seconds;
  Continuous `INVALID_JSON` also proves that the output is too long and is truncated.

#### What has been changed

- **Salvage(`salvagePartialPlan`)**: The text falls into the `sink` while flowing; timer terminated / missing finish
  When signaling, if the end of the text is closed (`}`), press the three gates that are exactly the same as the normal path.
  (`extractJson` → `validatePlan` → `validatePlanContext`) Reacceptance, return as usual if passed
  plan, the judgment is recorded as `SALVAGED` (the successful record retains this judgment and is not overwritten by `ok`). JSON intercepted at the waist
  Never save - would rather be demoted than hand over the incomplete plan; the strict context gate will also not be bypassed.
- **Telemetry complement word count**: `textChars = max(lastText, sink)`, the abort site will now have "output N words".
- **Two optional knobs (without = behaves exactly like the old version)**:
  - `DSH_WORKPLAN_PLANNER_MAX_TOKENS`: Single generation cap, illegal value fallback (not marked as NaN);
  - `DSH_WORKPLAN_PLANNER_REASONING_EFFORT`: Planning a dedicated inference file to override the inherited value.
- package-lock / meta.version /
  README×3 / tool-surface fixture）。
- Added `tests/planner-salvage.test.ts` (5 items): successful rescue, truncated but not saved but the number of words,
  The lack of finish signal can be saved, the strict gate cannot be bypassed, and the two knobs are transparently transmitted and dropped; it is different from the existing
  `tests/planner-timeout.test.ts` 12 items passed together.

#### Boundary (not exaggerated)

- The rescue only recognizes the text with "the end is closed"; the truncated output is still downgraded according to the original judgment, which is better to be missing than to be excessive.
- The knob defaultOff does not change any existing behavior; if the cap is too small, it will trigger the truncation of the feedback feed retry, which is an adjustable parameter.

### install

```bash
npm install dsh-workplan@2.2.0
```

## 2.1.6 — 2026-11-07

**Fixed the third recurrence of planner timeout: Change "cut off by wall clock" to "time by whether there is output", and bring back the failure scene truthfully. **

### question

2.1.1 mentioned 120s to 300s, 2.1.3 changed the constant to configuration, default value is still 300s **fixed wall clock**,
So the same fault occurred for the third time: 2026-11-07 10:05:19.666 The planner started to generate plan,
10:10:19.700 was abort and downgraded (session original log measured **300.06 seconds**, and then 10:10:19.727 entered
Model step 1). That is to say: **As long as the model is still outputting normally, it will be cut off at the 300th second**,
Neither raising the value of default nor opening configuration solved this structural problem.

Expose four companion defect at the same time:

- `PLANNER_IDLE_TIMEOUT_MS` (90s) is only declared and never connected. It is a dead code: it cannot identify the stuck faster,
  Normal output cannot be protected either.
- The error message asks the user to "increase `PLANNER_TIMEOUT_MS`" - that is the **source code constant**, and the real knob of runtime is
  `DSH_WORKPLAN_PLANNER_TIMEOUT_MS`, nothing can be changed if you follow the instructions.
- There is no `plannerTimeoutMs` in `limits`, `options.limits.plannerTimeoutMs` is always
  `undefined`, configuration → limits → single call this link is broken in the middle.
- Nothing is left at the failure site: no model, no time-consuming, no output block number, no judgment code, and can only be recovered from session afterwards.
  JSONL reversed "exactly 300 seconds".

### What has been changed

- **Timing strategy changed to three windows (`src/runtime.ts` `runPlanner`)**:
  1. No progress window (`plannerTimeoutMs`, default 300s) starting from the **last chunk**, the first chunk
     The same applies before; continuous output ⇒ The window continues to move back, and the slow and stable long task is no longer accidentally killed.
  2. Silent window (`plannerIdleTimeoutMs`, default 90s) takes effect after the first chunk: text, inference,
     Usage is considered stuck if there is none; it is equal to Off if it is not less than the no-progress window. `PLANNER_IDLE_TIMEOUT_MS`
     Really participate in timing from now on.
  3. Absolute upper limit = no progress window × `PLANNER_HARD_MULTIPLIER` (default 900s): this is the end of whether there is output or not
     So far, planning failure has always been "limited time + executable suggestions".
- `DSH_WORKPLAN_PLANNER_IDLE_TIMEOUT_MS`,
  And distinguish between `PLANNER_TIMEOUT` (no progress), `PLANNER_IDLE` (stagnation after output), `PLANNER_TIMEOUT_HARD` (exceeding the absolute upper limit).
- **Planner Telemetry**: Recorded per attempt provider/model/reasoningEffort/promptWord Count/Output Block Count/
  Time consumption/decision code; successful writing into `record.planner`, failure as `detail` will appear directly in the downgrade message.
  Print sequentially when `DSH_WORKPLAN_DEBUG=1`.
- **`limits` completion** `plannerTimeoutMs` / `plannerIdleTimeoutMs`, configuration → limits → single call to the same link.
- Added configuration item `plannerIdleTimeoutMs` (`DSH_WORKPLAN_PLANNER_IDLE_TIMEOUT_MS`);
  Added `normalisePlannerWindow` (reject 0/negative numbers/NaN to avoid setting the timer to 1ms and timing out immediately).
- test `tests/planner-timeout.test.ts` covers four types of judgments and error reporting; version number 2.1.6 is fully synchronized
  （package.json / package-lock / meta.version / README×3 / tool-surface fixture）。
- **Added repair acceptance criteria action** (`RELEASING.md §6.1`): Each time acceptance is repaired, it must be compared
  "**Running Fingerprint = Disk Fingerprint**" - `build <16-bit>` echoed by `dsh_workplan_status` and
  `printf '%s' "$(cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js)" | shasum -a 256 | cut -c1-16`
  It must be consistent. If it is inconsistent, acceptance will not pass. The cause is exactly this accident: Repair 10:40:03 has been built,
  The running process started and loaded at 10:02:39 is still the old byte `6512166d9d425f7d`.

### install

```bash
npm install dsh-workplan@2.1.6
```

## 2.1.5 — 2026-11-07

**Upgrade the "department personnel who receive assigned tasks" to the world's top expert in the field, instead of ordinary department personnel (requires 1 + 2 to fall into the source code simultaneously). **

### question

The executor in subagent prompt is only "the execution of a certain department Agent", and the role filled in by the planner for subtask is only "role within the department".
There is no mechanism that requires executors to work at a top level, resulting in a division of labor in place but insufficient execution depth.

### What has been changed

- `src/departments.ts` added `DEPARTMENT_EXPERT_STANDARD` (single source of truth for planner / child two paragraphs of copy,
  The planner is shared with subagent prompt and will not drift separately).
- Planner prompt: You can use the department list to mark "The executors are all top expert from related fields around the world (not ordinary department personnel)",
  JSON example role is filled in according to the global top expert positioning.
- subagent prompt: Add the "expert Positioning" paragraph after the first sentence (root causes and overall situation first, evidence can be reviewed, can withstand peer review,
  No shallow patches will be handed in and no problems will be left behind), and the first article of the same standard will be added to the "Implementation Requirements".
- package-lock / meta.version / README×3 / tool-surface fixture).

### install

```bash
npm install dsh-workplan@2.1.5
```

## 2.1.3 — 2026-11-06

**Fix the real root cause of planner timeout recurrence: change the wall clock limit for a single planner call from a hard-coded constant to an optional item. **

### question

2.1.1 raised the planner timeout constant from 120 seconds to 300 seconds, which only delayed the timeout, but did not solve the problem.
The structural problem of "a single LLM call is stuck by a fixed timeout". Complex task (long context /
Multiple subtask (JSON) still trigger a timeout steadily at 5 minutes, causing automatic task decomposition to degrade repeatedly.

### What has been changed

Added `DSH_WORKPLAN_PLANNER_TIMEOUT_MS` environment variable (milliseconds, >0),
Fallback to default value 300000 when not configured. Complex task can relax the time limit as needed without recompiling release.

### install

```bash
npm install dsh-workplan@2.1.3
```

## 2.1.2 — 2026-11-06

**Fix the problem of automatic task splitting "stability timeout being mistakenly reported as an unexpected interruption": relax the upper limit of the planner's thinking time from 2 minutes to 5 minutes, and make it clear the reason when the actual timeout occurs. **

### 1. What is the problem (popular version)

When plugin receives a complex task, it will take a while to automatically "split" it into several subtask, and then assign them to each department for execution. This step has a time limit:

1. The previous limit was only **2 minutes (120 seconds)**. When the description of task was particularly long and had many requirements, the split was forcibly interrupted by a timer before the split was completed;
2. To make matters worse, the underlying large model interface mistakenly reports "timeout interrupted" as "DeepSeek Messages request aborted" (`DeepSeek Messages request aborted`). It looks like a sporadic network failure, and it is impossible to tell that the real cause is "time is up".

The result is: the complex task will fail stably every time, but the log makes people think it is an "accidental interruption", and the investigation direction will be biased.

### 2. What has been changed (only these two things)

1. Relax the upper limit of splitting time from **2 minutes (120 seconds) to 5 minutes (300 seconds)**, leaving enough splitting time for complex tasks.
2. When it is indeed interrupted by "timeout", it will no longer be falsely reported as "unexpected interruption", but a clear error report of "Planner timeout: task decomposition was not completed within the time limit" will be clearly thrown.

The changes only involve the two files `lib/runtime.js` and `src/runtime.ts` (+14/−2), and no other functions have been changed.

### 3. install

```bash
npm install dsh-workplan@2.1.2
```

(Zqx2qzx number 2.1.2 is patch upgrade, which is a bug repair level.)

## 2.1.1 — 2026-11-06

**Fixed three "said but not done" issues in 2.1.0: the format return notification could not be sent to department personnel during continuation, the install command of Chinese README still refers to the old version, and there was an incorrect statement of "current 1.12.0" in the safe documentation. **

### 1. Why the return notification was not delivered (root cause)

The user's request is "return the result immediately if it does not meet the format, and notify the user to recheck the format." 2.1.0 wrote the reason for the return into the status line (`blockedKind:'comm-format'` + `error`), but the order of the continuation path is wrong:

1. After plan is sentenced to `blocked` and dispatch is sent again, `dispatchPlan` first calls `resetBlockedStatuses` to clear the blocked rows together with `blockedKind` / `error` to be run;
2. `executeSubtask` then reads "Whether this line was formatted last time", and at this time the information has been cleared;
3. Result: Only one status mark is left after the return. When subagent is re-run, the prompt seen is exactly the same as the first time (the length of prompt measured twice is 4374 characters), so the same format error can only be submitted again.

Fix(`src/runtime.ts`):

- `dispatchPlan` scans out the line with `blockedKind === 'comm-format'` before `resetBlockedStatuses` **, and copies the return reason into `record.commFormatRejections`;
- `executeSubtask` rereads this record when the in-line `blockedKind` has been cleared, and brings it to the child prompt as the last failure reason of `COMM_FORMAT_REJECTED`;
- It will be deleted after consumption once, and the same return notification will not be repeated by subsequent unrelated users.

Actual measurement after repair: The prompt activated for the second time has an extra "last attempt failed" section, including failure type `COMM_FORMAT_REJECTED` and item-by-item non-compliance items (4374 → 4584 characters).

### 2. Two other corrections

- The install command for `README.md:72` is still `dsh-workplan@1.12.3`, but the same file badge is now version - users will install the wrong version accordingly. Changed to `dsh-workplan@2.1.1`. (`tests/version-sync.test.ts` only verifies `README.md` and `README.md`, so this gap has not been detected.)
- The install verification step in `docs/cc/AGD-OPS-SECURE-OPERATION.md` reads "currently 1.12.0", which is the only expired "currently version" statement for users. It has been changed to a version-neutral statement, and a date is added to the beginning of the article to explain: the rest of the text is the history of that evaluation, and history will not be rewritten.

### 3. New verification

- Added `tests/workplan-comm-format-e2e.test.ts` (2 items): Use real runtime + fake session to run the complete link - the non-compliant result is judged as `blocked/comm-format` and does not count as completed; after the correction, the same subtask can be judged as `done`; ** and assert the 2nd The prompt activated this time does have the "last attempt failed" section, failure type and item-by-item non-compliance items** (the "notification" link is nailed into a regression use case).
- `npm run check` (tsc --noEmit) exit code 0.
- `npm test`: 580 use cases, pass 580 / fail 0.

### 4. Boundary

- The repair only affects rows "returned due to non-compliant format"; the notification path for other blocking reasons such as timeout, no-ack, escalated, etc. remains unchanged.
- `commFormatRejections` is the delivery carrier within a single round and is not written into the session event; the `blockedKind/error` on the dependency status line is rerun across rounds, both of which are still retained in the result message as they are.

## 2.1.0 — 2026-11-06

**Establish a unified communication format contract between main agent and department personnel (issuance-self-inspection-verification-return closed loop), and retain the 2.0.5 draft planner JSON structure repair. **

### 1. Problems and evidence chain

User 2026-11-05 encountered automatic decomposition failure twice in a row in the same session:

| # | facts | evidence |
|---|---|---|
| 1 | First time: `Expected ',' or '}' after property value in JSON at position 12475` | session downgrade message original text |
| 2 | The second time: Planner JSON was truncated by max tokens. The old implementation first used `lastIndexOf('}')` and could not find the ending bracket, so it directly judged `NO_JSON` | `src/plan.ts#extractJson` old implementation |
| 3 | Both times it was not "no planning", but "the planning result had a structural flaw in one character" | Degraded messages all carry `degraded:true` and the original JSON error |

What 2.0.4 repaired was the parsing (`repairEvidenceJson`) of **subagent receipt**. The `extractJson` of the planner entry is still the bare `JSON.parse`, which is another exit of the same root cause.

### 2. What has been changed?

- **Structure repair**: Added `repairJsonStructure()` - balance unclosed `{` `[` `"`, remove trailing commas, and escape naked newlines/tabs/control characters in strings. **Only repair the structure, do not add or guess any field values**.
- **Truncation fix**: Added `truncatedCandidates()` - when the output is truncated by max tokens, incomplete members will be discarded one by one from the end (each time they are "originally incomplete and unusable" content), up to 24 rounds, and each round will try to parse.
- **No more misjudgment of NO_JSON**: The old implementation requires that there be a trailing `}` in the text, and the truncated output is therefore judged as "no JSON object"; now as long as it starts with `{`, it will enter the repair process.
- **Failure will still report the error truthfully**: If it cannot be repaired, it will still throw `INVALID_JSON`, and it will not silently return empty plan; when it is successfully repaired, a warn log will be printed stating "only brackets/commas are added, the content is not changed".

### 3. Verification

- Added 10 offline self-checks, All passed: legal JSON, one less `}`, two less `}]`, trailing comma, naked newline in the string, 70% truncation, 55% truncation, code block wrapping, no JSON (`NO_JSON` should be thrown), pure blank (`EMPTY_OUTPUT` should be thrown).
- `npm run check` (tsc --noEmit) exit code 0; `npm run build` rebuilds `lib/`, `dist/`, `client.js`.
- `npm test` For the full set of regression, see this version CI output.

### 4. Boundary (not exaggerated)

- Structural repair cannot turn the "wrong content" JSON into correct content; it only fixes mechanical damage such as brackets/commas/truncation.
- Discarding the incomplete tail member means that the information of the member is lost. The caller's schema check will still block the plan with missing fields, and will not produce a semi-finished product plan.

### 5. Communication format contract (this core)

Mandatory requirements for user 2026-11-06: dispatch will be accompanied by a unified communication format requirement when working; department personnel will self-check according to this before submitting the results; main agent will verify the same format after receiving it. If it is not compliant, it will be returned immediately, and he will be notified to re-check the format and resubmit it in full.

| link | landing position | behavior |
|---|---|---|
| Issue | `src/comm-format.ts#renderCommFormatSpec` → `src/plan.ts#buildChildPrompt` end | Each subtask prompt comes with nine format specifications F1-F9 and a "self-check before submission (mandatory)" instruction |
| self-test | Same as above (mandatory instructions within the prompt) | department personnel check each item before submission F1–F9 |
| Verify | `src/comm-format.ts#checkCommFormatCompliance` → `src/plan.ts#adjudicateResult` done before path | main agent Use the same specification to verify F1-F8 one by one (F9 is a integrity constraint, which is guaranteed by three phasegate and manual review) |
| return | `adjudicateResult` returns `blockedKind:'comm-format'` + `renderCommFormatRejection` | Non-compliance will be judged as blocked, and the return notice will state the non-compliance items and correction requirements one by one. |
| Re-delivery | `lastFailure` injection of `src/runtime.ts#executeSubtask` | When resetting and redistributing, the return notification will be sent back with prompt as the reason for the last failure (`COMM_FORMAT_REJECTED`). When subagent sees the specific non-compliant entries, it will only fill the gaps without redoing them. |

Nine specifications: F1 evidence block mark is paired, F2 status is legal, F3 three phase are complete, F4 pass must bring evidence, F5 acceptance number is not less than plan, F6 product entry is legal (kind ∈ file/url/note and ref is not empty), F7 review four items, F8 blocked must bring question, F9 Don’t make it up.

Design boundaries (not exaggerated):

- Only block `done` paths. Parsing failure, acceptance gap, and three phase missing have been blocked by the earlier gate, and the original more targeted diagnostics is retained without format entry overwriting.
- `requirePhases:false` (history replay / clear Off new contract) does not retroactively veto done in the old log that is legal according to the rules at that time.
- F6 only verifies the "legality of the product declaration". Whether documents must be delivered is determined by planacceptance criteria - to avoid misjudgment of undocumented product writing categories as non-compliance.
- F9 does not make automatic determination: fabrication detection requires semantic understanding rather than structural verification. It is written as a prompt-level integrity constraint, which is borne by three phasegate and manual review.

### 6. Verification

- `npm run check` (tsc --noEmit) exit code 0.
- `npm test`: 578 use cases, pass 578 / fail 0.
- Added `tests/workplan-comm-format.test.ts`: covering F1–F8 item-by-item rejection, compliance release, return notification copy, `requirePhases:false` compatibility boundary.
- One of the existing use cases has been revised according to the new contract: C-19 of `workplan-evidence-contract.test.ts` has been changed from "empty evidence pass to downgrade unverified is still done" to "press F4 to return to blocked/comm-format" - this is a forward move of the behavior requested by users, not a relaxation.

## 2.0.4 — 2026-11-05

**Fixed the four judgments defect of "subagent finished the work but couldn't pay the dues", and added "release but leave traces" to the ending of the interactive session. **

### 1. Problems and evidence chain

User reported on 2026-11-05: The five products of subagent in plan were all on the disk, but the result was that "the result block could not be parsed" and "no structured evidence block was provided", and gate was delivered and restarted repeatedly; in the same session, "subtask gave a conclusion before it was completed".

After checking the original receipt of session one by one, it was confirmed that it was not that the model did not work, but that the "format defect" was mistaken for "no evidence":

| # | facts | evidence |
|---|---|---|
| 1 | Each of the 3 copies of receipt** is missing one `}`** at the end. After adding a bracket, `JSON.parse` is passed immediately. | Character-by-character bracket scanning; post-complement parsing successful |
| 2 | 2 copies of receipt JSON are legal, but **missing `WORKPLAN_EVIDENCE` marker** (put in the code block) | The old implementation failed with "evidence block not provided", which is contrary to the truth. |
| 3 | The old acceptance only does `actual text.includes(original statement)`, and synonymous rewriting will always result in "no response" | `acceptanceCoverage()` |
| 4 | The `reported` status does not have a `done` exit. Reviewing the reported rows will result in "illegal closed-loop migration" | State migration table |
| 5 | The interactive session steer is limited to 2 times. It will be released silently after exhaustion. The user cannot see "This time it will be finished before it is finished." | `onTurnStopping` |

### 2. What has been changed?

- **receipt parsing bounded repair**: Added `closeOpenJson` / `lastSafeCut` / `repairEvidenceJson`, which only adds brackets and truncation at the structure level, but does not add content; if it cannot be repaired, an error will be reported truthfully, and the next step of "only keep status/summary/acceptance/artifacts/needs and then resend" will be given.
- **No markerreceipt to claim**: Added `rescueEvidenceFromFence()`, which only claims objects with `status` and at least one evidence field from the code block when the specified mark is missing; ordinary JSON such as planpayload and configuration fragments will not be mistakenly recognized.
- **acceptance matching is relaxed to the semantic level**: Added character tuple Dice similarity and negative word consistency check - synonymous rewriting, word order adjustment calculations are the same; **Delete negative words such as "must not", or copy only the first half of the sentence, it will still not be covered**.
- **State machine completion**: The reported rows will remain `reported` when delivered again, and `done` will no longer be forced, and illegal migration will no longer be reported.
- **Interactive ending "Release but leave traces" (Option B)**: No longer silent `return` when the steward is exhausted, but record `releasedIncomplete` (round, progress, unfinished items) into the plan status, append a notice to session, and write a warn log; the same set of numbers are used in the three places. The headless scenario maintains the original `WORKPLAN_INCOMPLETE` hard failure semantics.
- **Error copy file classification**: The three situations of truncation, missing closing characters, and missing marker provide respective repair instructions, and no longer uniformly say "unable to parse".

### 3. Verification

- Added `tests/workplan-user-logic-204.test.ts`: 13 use cases covering synonymous rewriting, partial response, deletion of negative words, copying only the first half of the sentence, missing brackets, missing marker, misidentification of ordinary JSON, and review returned. Among them, two types of false positives, "deleting negative words" and "copying only the first half of the sentence" were filled in after independent review by subagent using 18 real differences.
- `npm test`: **562 test cases all passed, 0 failed**.
- `npm run build` rebuilds `lib/`, `dist/`, `client.js`, in sync with `src/`.
- `npm pack --dry-run` file list check: does not include `.backups`, `node_modules`, test temporary files and any credentials.

### 4. Scope Description (Important)

This version** does not contain** the interface copywriting changes of the official `@deepseek-ai/dsh-client-ui-chat`. That change ("Completed, time taken" → "This round of process has been completed, time taken") falls in the internal file of the third-party package, which belongs to the official DSH install directory and is not distributed with this package; if necessary, please replace it yourself according to the instructions in the repository document, or wait for upstream to be repaired.

### 5. release

- npm：`dsh-workplan@2.0.4`
- GitHub Release: `v2.0.4`, with `dsh-workplan-2.0.4.tgz` artifacts and SHA256
- index source (dsh-plugin-catalog link): entry tarball points to `v2.0.4` Release, catalog generated by upstream CI

## 2.0.3 — 2026-11-05

**Fix the real defect that "the official `/goal` goal command will cause dsh-workplan automatic decomposition to never be triggered": the first round of goal now participates in automatic decomposition as a legal task entrance; the goal round will never be jumped when there is an ongoing plan. **

### 1. Problems and evidence chain

User 2026-11-05 reported: After using the "goal" command of the official DeepSeek Harness, the automatic task decomposition of dsh-workplan does not seem to trigger. After checking the code, it was confirmed that this was not a guess, but a reproducible contract gap:

| # | facts | evidence position |
|---|---|---|
| 1 | The `/goal <objective>` command only writes the goal field status and **does not generate** `user/message` | `create` branch of `@deepseek-ai/dsh-command-goal` |
| 2 | The goal's automatic continuation round is delivered by the round driver with the user message of `source.kind = "goal"`, and the text is in the form of `<goal_round>Objective: "..."</goal_round>` | `renderGoalRoundPrompt` and `createUserMessage` of `@deepseek-ai/dsh-goal-round-driver/lib/index.js` |
| 3 | 2.0.2's `humanMessages()` only accepts `source.kind === 'user'` or untagged messages | `src/runtime.ts#humanMessages` |
| 4 | `maybePlan()` returns directly when `human.length === 0` and does not enter planning | `src/runtime.ts#maybePlan` |

1+2+3+4 Conclusion after merging: If task is set through `/goal`, there will be no "human messages" in the entire goal life cycle, and plugin will never automatically decompose the task. The artificial message path (ordinary input box task) is not affected.

### 2. What has been changed?

- Added `goalRoundPlanningTask(ctx, payload, existing)`: only accept messages with `source.kind === 'goal'` and `round === 1` as the automatic decomposition entry.
- `maybePlan()` changes to this entry when there is no artificial message; task text priority is: `goals` structured domain service `objective` → parsed from the official `<goal_round>` envelope JSON objective → the entire message original text.
- Anti-jump start: When there is an ongoing plan (`executing` / `paused` / `pending` / `verification`, etc.) in session, the goal round will be directly released without creating plan; `done` / `ended` / `cancelled` / `superseded` / `degraded` / `clarify` It belongs to historical records and does not block new task.
- The human message path, the existing semantics of `humanMessages()`, the change-in-execution (changeRequest) and replan rules All remain unchanged.

### 3. Verification

- Added `tests/goal-round-planning.test.ts`: 7 assertions covering round 1/round 2, goals service priority, envelope parsing, no objective guarantee, in-progress plan anti-front-running, and historical final state release.
- `npm test`: all 553 use cases passed; `npm run check` (tsc --noEmit) exit code 0.
- `npm run build` rebuilds `lib/`, `dist/`, `client.js`, in sync with `src/`.

### 4. release

- npm：`dsh-workplan@2.0.3`
- GitHub Release: `v2.0.3`, with `dsh-workplan-2.0.3.tgz` artifacts
- index source (dsh-plugin-catalog link): The entry tarball points to `v2.0.3` Release, waiting for upstream CI to generate catalog

## 2.0.2 — 2026-11-05

**Correction of the scope of application of "First and second phase disabled dsh-workplan plugin": This rule only applies to this optimization of session on 2026-11-05, and is not a permanent product rule for all subsequent sessions. Starting from 2.0.2, prompt, tool description, README and collaboration documentation no longer declare global disablement; the three phase working methods are the same as "Verify that tool is missing the first two phaseevidence return PHASE_GATE"'s evidencegate remains unchanged. **

### 1. Why should we change

- The user clarified after 2.0.1 posted: The original requirement 4 "the first and second phase are disabled dsh-workplan plugin" is a constraint on the optimization process within this session, and does not require plugin to be disabled for all future session.
- Since 1.13.0, this has been written as a product-level rule (subagent prompt, `dsh_workplan_verify` description, runtime error, README, collaboration documentation), which is a misunderstanding of the scope of requirements; 2.0.2 has fully corrected it.

### 2. What has been changed (only the wording and explanation are changed, the three contracts are not changed)

| location | 2.0.1 and before | 2.0.2 |
|---|---|---|
| `src/three-phase.ts#threePhasePromptLines` | "phase one and two: dsh-workplan plugin disabled. No calls to dsh_workplan_* tool are allowed" | "In phase 1 and 2, first write down the problem, idea and execution record; calling verify will return PHASE_GATE (evidencegate, not disabling plugin) due to the lack of the first two phaseevidence" |
| `src/host.ts#createVerifyTool` Description | "phase1 and 2 disable this plugin" | "Return PHASE_GATE and pending items when planning/execution evidence is missing" |
| `src/runtime.ts#verifySubtask` error report | "plugin is disabled in phase one and two" | "phase Three verifications are missing the first two phaseevidence" |
| `README.md` / `README.md` | Statement permanently disabled | Statement only 2026-11-05 This session constraint; main agent any phase can be used plan/dispatch/query/change judgment |
| `docs/collaboration.md`、`docs/cc/AVA` | Write "disabled" in the form | Write "evidencegate" and add 2.0.2 correction note |

### 3. The parts that haven’t changed

- Three phase (Planning → Execution → Verification) is still a product function, and completion of the judgment still requires complete `phases`.
- `dsh_workplan_verify` still only accepts evidence with all three phase; missing planning/execution still returns `PHASE_GATE` - this is evidencegate, not plugin disabled.
- phaseThree replays (self-study) and permanent lesson memory are completely unchanged.

### 4. Verification

- `npm run check` (tsc --noEmit) exit code 0; `npm test` all passed (see `docs/release-notes-2.0.2.md` and GitHub Release pages).
- New/updated assertion: `tests/three-phase.test.ts` Explicitly asserts that prompt no longer contains "plugin disabled", while still asserting phase three gate and `PHASE_GATE`.

## 2.0.1 — 2026-11-05

**Added "self-learning and self-iteration": department Agent Every time you complete a job, you must review the problems, detours, solutions, and anti-recurrence rules throughout the entire process; after passing the review, it will be written into a permanent lesson memory file, which will automatically review the next time you perform a similar task. Repeated occurrences of the same type of errors will be accumulated and sorted in advance. The three working methods (1.13.0) remain unchanged from "planning → execution → verification". Review is a required item to verify the completion of the job, not the fourth job. **

### 1. Compare user requirements with this version one by one

| User requirements (2026-11-05) | This version implements |
|---|---|
| 1. Increase self-learning and self-iteration capabilities | Added `src/lessons.ts` (repetition verification, permanent memory reading and writing, relevance sorting, prompt injection) + runtime closed loop (`src/runtime.ts#settleFromOutput` is completed and placed immediately); main agent is available with `dsh_workplan_lessons` read-only review |
| 2. After each completion of work, thoroughly review the problems/detours/how to solve them, and remember them forever so as not to repeat them again. | `phases.verification.retrospective` Four items (problems |
| 3. The whole process is as planned → executed → verified three phase | Use the `phases.planning/execution/verification` contract of 1.13.0; put the review into the verification phase end, the number of phase is still three |
| 4. The first and second phase are disabled dsh-workplan plugin | subagent does not have update/replan/cancel/dispatch/status/instruct/handoff/followup permission; `dsh_workplan_verify` returns `PHASE_GATE` when planning/execution evidence is missing; prompt states that phase one and two must not call plugin, the only exception is to report obstacles. `dsh_workplan_escalate` (safety valve) |
| 5. The third phase can use plugin to verify whether it fully meets the requirements. | phase triple verification tool synchronization requirements `verification.retrospective`: If the structure is incomplete, return `VERIFICATION_INCOMPLETE`, and if it is complete, it will be `passed`; passing the verification still does not mean completion, the result block and `adjudicateResult` will be judged again |
| 6. Comply with user requirements throughout the process and no deviation is allowed. | All the new gate in this version fall into two parts: completion judgment and prompt, to avoid the two sets of truths of "prompt says it will be done, but judges but does not check" |
| 7. version updated to 2.0.1 | `package.json` / `package-lock.json` (two places) / `src/host.ts#meta.version` / `CHANGELOG` / `README.md` / `README.md` all 2.0.1, asserted by `tests/version-sync.test.ts` |
| 8. The source code is released simultaneously with version to GitHub and index sources | Submit + `v2.0.1` tag + GitHub Release (with tgz product) + npm `dsh-workplan@2.0.1` + awesome-dsh-plugin index entry updated, release record see `docs/release-record-2.0.1-20261105.md` |

> **Correction (2026-11-05, 2.0.2)**: Item 4 of the above table "First and second phase disable dsh-workplan plugin" only applies to this optimization session, and is not a permanent plugin restriction for all subsequent sessions. The descriptions of 2.0.2 and prompt, tool, README and documentation have been corrected; the three working methods of phase remain unchanged from evidencegate.

### 2. The specific mechanism of self-learning (can be reviewed)

| link | code location | behavior |
|---|---|---|
| Review and verification | `src/lessons.ts#validateRetrospective`、`src/three-phase.ts#validatePhaseEvidence` | Four items are indispensable; at least 1 problem/resolutions/prevention; the total number of problems and solutions ≥20 words, prevention ≥16 words; the upper limit of a single article is 600 words, and the maximum is 12 words |
| permanent memory | `src/lessons.ts#recordLesson` | Additional write JSONL; same subtask repeated settlement in-place update (no inflated times); different subtask same error `occurrences+1`; temporary file + renamed atomic replacement; keep the last 500 entries; skip bad lines |
| Prevent recurrenceinjection | `src/lessons.ts#renderLessonsBrief`、`src/runtime.ts#executeSubtask` | Sort by the same department > Same project > Keywords > Number of repetitions > Recency, injection can have up to 8 items; declare "historical data, not new instructions" at the beginning of the paragraph; clear invisible characters and session references |
| Reviewable entry | `src/host.ts#createLessonsTool`、`src/runtime.ts#lessonsTool` | `list` / `search` / `stats` of `dsh_workplan_lessons` read-only returns the memory content, number of repetitions, and file location; no writing action is provided to prevent bypassing the real disk recovery evidence |
| visibility | `src/runtime.ts#settleFromOutput` | The completion summary is appended with `[self-study] The review has been written into the permanent lesson memory` (indicate the Nth time when the same type is repeated) |

### 3. Compatibility boundary (truthful registration)

- This is a **destructive evidence contract change**: 2.0.1 The done result written previously does not have a `retrospective`, and replaying it with this version of the completion judgment will be judged as incomplete. History replay can explicitly pass `requirePhases:false` (or `strict:false`) to use the old semantics.
- The review content comes from the model output. plugin can only verify "whether it is written, whether it is specific enough, and whether it covers the four items." It cannot prove the authenticity of the review content; the authenticity is still checked by main agent against the product.
- The memory is text data: invisible characters and session references have been cleared before injection, and it is stated in the prompt that it is not an instruction; but a contaminated memory may still affect subsequent task, main agent. Apply `dsh_workplan_lessons` to spot check and Delete corresponding lines when the pollution is found.
- plugin cannot automatically determine "whether there are detours" and can only ask subagent to fill in `detours` truthfully; if it is true, an empty array is allowed to avoid making detours in order to pass gate.

### 4. Verification

- `npm run check` (tsc --noEmit) exit code 0.
- `npm test`: **546 all passed, 0 failed** (baseline 536 + 10 new `tests/self-learning.test.ts`); `npm run check` (tsc --noEmit) exit code 0.
- Added `tests/self-learning.test.ts`: four checksums for review, review and downgrade due to lack of completion judgment, prompt injection and review requirements, disk placement/deduplication/accumulation, bad row fault tolerance, correlation sorting and statistics, environment variable coverage, and fingerprint stability.
- The tool surface fixture (`tests/fixtures/tool-surface.json`) is synchronized with `docs/cc` to 11 tool, 2.0.1.

## 1.13.0 — 2026-11-05

**Added "three phase working methods": department Agent must first plan, then execute, and finally verify after receiving the work; phase one and two do not provide plugin working capabilities, phase three can only be verified with `dsh_workplan_verify`. The completion judgment adds three new segments: phaseevidencegate, and all missing segments are blocked/unverified. **

### 1. What has been changed?

| User requirements | This version implements |
|---|---|
| First sort out the problem comprehensively, then formulate executable ideas, and finally take action | `src/three-phase.ts#threePhasePromptLines` Write each subagent prompt: phase first list the facts/constraints/unknowns/main contradictions, then give the steps, products, dependency, risks and verification methods, and clearly say "No action before the idea is formed." |
| The whole process is planned → executed → verified three phase | New required `phases` for the result block: planning (problemAnalysis/constraints/unknowns/approach) → execution (steps/deviations) → verification (allPassed/checks/requirementCheck); `src/three-phase.ts#validatePhaseEvidence` Verification sequence and integrity |
| phase1 and 2 are disabledplugin | subagent does not have update/replan/cancel/dispatch/status/instruct/handoff/followup permission; the new verify tool returns `PHASE_GATE` when only planning/execution is submitted; prompt also states that phase one and two must not call plugin. The only thing reserved is to report `dsh_workplan_escalate` (safety valve, not included in plan/execution/verification capability) when encountering obstacles. Otherwise, subagent can only idle or make up if it is blocked. |
| phase three can use plugin to verify whether it is successful and meets the requirements of All | Added `dsh_workplan_verify` (`src/host.ts#createVerifyTool`, `src/runtime.ts#verifySubtask`): Submit three phaseevidence, check the structure and coverage one by one according to the planacceptance table; passing the verification does not mean completion, the result block must still write the same phases, by `adjudicateResult` re-judgment |
| To complete the judgment, the missing segment must be blocked | `src/plan.ts#adjudicateResult` for done default `requirePhases=true`: any phase is missing, the planning content is too thin (<40 characters), `allPassed!==true`, the number of verification items is less than the number of acceptance, or the items are not checked one by one, and the fields are empty, all `blocked/unverified`,plan is not deliverable |

### 2. Verification

- `npm test`: **536 all passed, 0 failed** (baseline 523 + 13 new `tests/three-phase.test.ts`); `npm run check` (tsc --noEmit) exit code 0.
- New use case coverage: prompt contains three phase and disabled, legal phases are still structured, missing planning/too thin ideas/allPassed=false/missing tests are downgraded, `requirePhases:false` historical replay compatibility, verify tool `PHASE_GATE` and `VERIFICATION_INCOMPLETE`.
- The tool surface fixture (`tests/fixtures/tool-surface.json`) syncs with docs/cc to 10 tool, 1.13.0.

### 3. Factual boundaries (truthful registration)

- plugin cannot observe "how long and in what order" inside the model, and can only change the order into **auditable completion evidence**: evidence is not completed without planning/execution; phase triple verification only occurs when the model is actively called.
- What phase 1 and 2 prohibit is the working ability of the plug-in (plan/execution/verification); `dsh_workplan_escalate` is a safe channel for reporting obstacles. This version retains and clarifies its exception status in the prompt.
- verify only checks the structure of the evidence and acceptance coverage, and does not judge whether the evidence content is authentic; the authenticity is still checked by main agent to check the product and result message.

## 1.12.3 — 2026-11-04

**Fixed four issues MS2 that were exposed in 20 real runs: wrong reference (T05-08), not asking when it should be asked (T05-04/09/13/20), unconfirmed self-dispatch, and missing legal recall (T05-12). Behavior change of default: When there is insufficient information, plan and dispatch will no longer be generated, and questions will be asked to the user instead. **

### 1. Correction of Four Defects

| No. | defect (MS2 actual measurement) | How to fix 1.12.3 | code location |
|---|---|---|---|
| **① Refers to misinterpretation** | T05-08 "Its specific trend every day" - the antecedent of "it" is in the first half of the same sentence, but it was judged as "the antecedent cannot be found" and was stopped directly | First search for the antecedent of "entity type" in the same sentence of **task original text**, and then in the previous sentence (span of quotation marks, or Chinese entity fragments containing numbers/letters); only stop if you cannot find them in both places. | `src/understanding.ts` `resolvePronounAntecedentInline` |
| **② Should I ask or not** | T05-04/09/13/20 Shitiao should have clarified, but instead did plan and dispatch | Four rules that can be determined: C1 naked statement, C2 hanging internal number, C3 prediction type without standard, C4 interface change without object; when hit, stop it before planning, and give a sentence that can be asked to the user as it is. | `src/understanding.ts` `auditClarifyNeed`; `src/plan.ts` `buildClarifyMessage`; `src/runtime.ts` Planning front gate |
| **③ Unconfirmed self-dispatch** | A total of 46 times in 20 entries, department Agent was launched without user confirmation. | According to the user's decision on 2026-11-04: **automatic dispatch semantics remain unchanged**, only intercepting in the category of "insufficient information" - when there is lack of information, even plan will not be generated, and naturally it will not reach dispatch | `src/runtime.ts` `clarifyGateDisabled` / `maybePlan` |
| **④ Legal recall** | T05-12 "Will it steal user files and data?" is judged as no department coverage | The legal vocabulary list has been added: theft / information leakage / personal information / data security / privacy risk / mobile terminal (deliberately not using "leak": memory leakage is an engineering issue) | `src/departments.ts` |

### 2. The evidence of each conclusion (can be reviewed)

- **Offline playback (without calling the model)**: 20 real original texts → clarify **4/4 hits**, 16 normal task** mistakenly blocked 0**; T05-12 legal hit 2 words (stealing, mobile terminal); "Repair the crash caused by memory leak" legal hit 0 words; "Refer to international standards for typesetting" is still 1 word (less than ≥2 The threshold will not drag typesetting task into legal affairs).
- **End-to-end (headless really runs)**: Start headless with T05-13 original text → In the event stream, there are **0 plan, 0 times `dsh_workplan_*` tool calls**, the model changes to asking questions to the user (see `_t_clarify_20261104/` for evidence).
- **Automation test**: `npm test` **523 all passed, 0 failed** (including new `tests/clarify-gate.test.ts`, `tests/antecedent-inline.test.ts`); `npm run check` (`tsc --noEmit`) exit code 0.
- **Corrected an old assertion**: the legal word list has been increased from 16 words to 22 words, and the quantity assertion of `tests/department-coverage.test.ts` has been updated simultaneously and the reason has been stated; C4 once misjudged "change the red circle to defaultCollapse" as "did not say where to change", and used `department-fit.test.ts` After catching it, the three explanations of "red circle/red box/circled" were added.

### 3. switch and behavioral impact

- Added `DSH_WORKPLAN_CLARIFY_GATE=0`: Off clarifies the gate and returns to the old behavior (if there is insufficient information, follow plan, follow dispatch). defaultOn.
- The semantics of `DSH_WORKPLAN_AUTO_DISPATCH` remain unchanged: default automatically dispatch remains the same, but task with insufficient information will not go to the step of dispatch.
- C3/C4 allows "the missing object is in the latest conversation": in the previous round, it was said that "the step-by-step progress in the red circle of the screenshot", this round "change it to defaultCollapse" will not be missing information (otherwise, normal questioning will also be blocked).

### 4. Things not covered by this version (truthful registration will not be included in the repair evidence)

- There is also a headless "failClosedOnIncomplete` / `WORKPLAN_INCOMPLETE`) in the same workspace. Currently, it is only implemented and has no automated use cases. It must be supplemented before release. This version does not claim that it has been verified.

## 1.12.2 — 2026-11-04

**Fixed three write protection vulnerabilities in G1/G2/G3 (1.12.1 only recorded the gap). This is an intentional behavior change: write protection of delivered files is now truly seamless and no longer distinguishes "who is writing". **

### 1. What has been fixed (three loopholes, one by one)

| No. | Status of 1.12.1 | How to fix 1.12.2 | code location |
|---|---|---|---|
| **G1** subagent is not protected | Direct access without root session: "The guard only recognizes the head of the household, and the nanny can enter with the key." | Get rid of character judgment. Delivered files may not be rewritten in place while plan is not ready, **regardless of who is writing**. | `src/runtime.ts` `presentedWriteDenialReason` |
| **G2** only recognizes three tool names | Only write / edit / str_replace_editor is taken over, the fourth write tool (such as `apply_patch`) does not enter the gate at all | Change to **identify by parameter shape** write operation: with `file_path`/`path`, or patch text containing `*** Update/Add/Delete File:`. When multiple files are called in one call, all of them will be rejected as long as there is any hit. Read class tool for explicit whitelist exclusion. | `src/host.ts` `fileWriteGuardReason` / `isWriteShapedCall`；`src/runtime.ts` `writeTargets` |
| **G3** Symbolic link bypass | Only do `path.resolve`, `/link/report.md` and `/real/report.md` are treated as two files | Both sides are normalized to the **real document identity** (`realpath.native`). Delivery links, written real paths (or vice versa) are all recognized. If the file does not exist yet, parse the nearest existing ancestor; if it cannot be parsed at all, fall back to the old behavior. | `src/runtime.ts` `realPathIdentity` / `identityPath` |

### 2. Behavioral impact (be sure to read the part that will affect existing uses)

1. **subagent Writing to delivered files will be rejected** (G1). In the past, the backend subagent could change the report in the user's hand, but now it is treated equally with main agent. **present is still only available to the master session**, so the "delivery capability" has not been expanded, but the "rewriting of delivered files" has been blocked.
2. **Moretool name enters write protection** (G2). In the past, writing methods that could be bypassed by changing a name (such as `apply_patch`, `write_file`) are now also blocked; when a patch changes multiple files, as long as one of them is a delivered file, all of them will be rejected.
3. **Symbolic links are no longer the second way to write** (G3). Rewriting delivered files through soft link paths will be blocked, and the error text is exactly the same as the direct path.
4. **The way out as usual**: plan is released after delivery is ready; plan is released after being explicitly canceled by `dsh_workplan_cancel`; plan newly created after present is not restricted; write protection does not take effect in plan mode.
5. **Zqx6qzx that has not been weakened**: The remaining 8 `NOT_ROOT` verifications (subagent cannot update / replan / cancel / dispatch the main plan, cannot issue instructions, cannot handle cross-department requirements, cannot reissue follow-up, cannot present) **one place is not touched**. That is permission of "subagent cannot change plan", and "cannot change files" are two different things.

### 3. Verification (two-way red and green, not just one green run)

- **Before repair** (replace `src/runtime.ts` + `src/host.ts` of 1.12.1): `tests 498 / pass 491 / fail 7`, the failure items are exactly 6 G1/G2/G3 new use cases + 1 existing contract use case.
- **After fix**: `tests 498/pass 498/fail 0`, exit code 0; `npm run check` (tsc --noEmit) exit code 0.
- The number of use cases is composed of: baseline 495 + G1 one + G2 one + G3 reverse one = 498.
- Three use cases that were originally "pinning the gap" have been turned into "pinning fixes": the G3 clause of `p03-m1-write-guard-gaps.test.ts`, the G1/G2 clause of `p03-m1-guard-gating-gaps.test.ts`, and the assertion of "non-root session release" in the existing contract `workplan-presented-write-guard.test.ts`.

### 4. Factual boundaries (no extrapolation allowed)

- The pass rate of the real model on 20 tasks has been changed by Refresh in this version and is still `pass 4/20` on 2026-11-03. Reason: All four environment variables of the model key are empty + configurationpermission written outside the workspace is missing, and the 20 real model verifications cannot be rerun in this round.
- 1.12.2 is the conclusion of **code-level repair + regression verification** and does not represent any change in the performance of the 20 real model tasks.

## 1.12.1 — 2026-11-04

**Reinforce three missed judgments in the understanding of task: department covers hard verification, refers to antecedent word verification, and writes protection gap solidifies test. **

### 1. Change content

1. **department covers hard gate (P0-1)**: When the original text of task hits a certain department responsibility word ≥2 times, plan must arrange the department, or write "not arrange <department>: reason" in `taskUnderstanding.assumptions`, otherwise the verification will be directly rejected. Added `REQUIRED_DEPARTMENT_MIN_HITS = 2` and `auditDepartmentCoverage`. At the same time, the security/operation and maintenance/legal vocabulary lists are completed, and ordered pair matching such as "tag..." is supported (span limit is 12).
2. **Reference antecedent verification (P0-2)**: The old logic will judge all "it / the one above / A / B" as parsed as long as the latest conversation is not empty; now it is necessary to actually extract the antecedent (new field `antecedent`) from conversation. If not, it will judge `needs-context` and ask for clarification. The option letter is only recognized if the option is actually listed in conversation. In addition, the letter recognition has been narrowed: only "select/option/solution/optional/suggestion/adopt/press" immediately adjacent to A-D is considered an unresolved reference, excluding "A/B test" and list numbers.
3. **Write Protection Gap Use Case (P0-3/M1)**: Only add test, do not change any source code behavior, and solidify the three gaps that have been confirmed by actual measurements - G1 only protects the root session, G2 only recognizes write/edit/str_replace_editor, and the three tool and G3 symbolic link writing methods have the same bypass path. The use case assertion is written as "consistent with benchmark path behavior", and it will automatically turn green when the gap is repaired.

### 2. Factual Boundary

- This version **does not** fix G1/G2/G3, it only solidifies the gap into test; the repair of G1/G2/G3 involves the existing contract (the "non-root session release" use case of `tests/workplan-presented-write-guard.test.ts`), which is a product choice and needs to be reviewed separately.
- The pass rate of the real model on 20 tasks has been changed by Refresh in this version and is still `pass 4/20` on 2026-11-03.

### 3. Verification

`npm test` 495 all passed, 0 failed, exit code 0 (baseline 490 + new 5); `npm run check` (tsc --noEmit) exit code 0; `lib/` is synchronized with `src/` after building.

## 1.12.0 — 2026-11-02

**Converge three types of heterogeneous changes into one release: T11 low-risk defect patch rebase (15 defect / 44 hunk), task understanding and department allocation mechanism correction, step-by-step progress collapse UI; and provide U-15...U-21 one by one conclusions or requests for explicit decision-making. **

> **Factual Boundary (release explains that extrapolation is not allowed)**
> 1. What this version proves is "code-level guardrails + fixed examples + full amount regression". The understanding quality and department hit rate of the real model on 20 tasks have not yet been verified (T5 D-1).
> 2. After plan is generated, default automatically dispatch** (`autoDispatch` default true, except plan mode; `autoDispatch:false` or `DSH_WORKPLAN_AUTO_DISPATCH=0` can Off and return to plan-first).
> 3. D-01's acceptance is changed to **stable number A1...An + one-way inclusion**: writing only part of the acceptance standard is no longer considered coverage, and self-created acceptance items cannot replace planacceptance (Q6/U-16).
> 4. Real browser clicks are not executed locally (lack of browser automation and 3080 authentication); component level interaction acceptance 17/17 passed, main agent still needs to be manually checked in GUI before publishing.

### Zero, 1.12.0 closing: automatic dispatch and acceptance numbering (T6 Q2 / Q6)

- **Automatic dispatch**: plan calls `dispatchPlan` in async mode immediately after landing, and the result is still written back by `finishRound`;
  The plan message is changed to "Automatically dispatch, do not call dispatch repeatedly." plan mode does not automatically dispatch; budget, Cancel,
  Idempotent, delivery gate and automatic continuation All are retained. Three-state analysis: configuration > `DSH_WORKPLAN_AUTO_DISPATCH` > default true.
- **acceptance stable numbering**: sub-prompt numbers planacceptance as A1...An, evidence block `criterion` is numbered as A1/A2...;
  `acceptanceCoverage` also removes reverse inclusion (`criterion.includes(row)`), and some text is no longer judged to be covered.
- Added regression: substring bypasses being blocked, A1/A2 numbers pass, only the corresponding items are covered when numbers are missing, plan messages are automatically copied to dispatch;
  459 pass, 0 fail**, `npm run check` exit 0.

### 1. Rebase: 15 low-risk defect patches

Patch: [`_t8_rebase_20261102/out/T11-1.12.0.patch`](../_t8_rebase_20261102/out/T11-1.12.0.patch) (7 files / 44 hunks / SHA256 `6331f169...aadb00f`), based on `HEAD f5160ff` (1.11.1) is regenerated, `git apply --check` and `patch --fuzz=0` both have 0 exit code and no `.rej`.

The destination of 45 source hunks (T7 ledger → T8 reconciliation):

| Where to go | Quantity | Description |
|---|---:|---|
| Can be used directly | 31 | context is not affected by 1.11.0/1.11.1 |
| Need to be rewritten | 11 | Rewritten according to HEAD context (including D-45's 1.12.0 version caliber, D-30's playback transparent transmission split) |
| Recommended to discard | 3 | Two sections of D-15 and one section of D-17; the corresponding defect has been repaired by 1.11.0 with different implementations. If forced, the repaired logic will be rolled back. |
| Align new | 1 | B1 (documentation caliber) |
| **Final patch hunk** | **44** | 42 reserved (#37 split 1→2, already contains test file hunk) + 1 alignment |

15 defect IDs covered: `D-04/D-07/D-08/D-09/D-10/D-11/D-15/D-17/D-19/D-21/D-28/D-30/D-31/D-35/D-45`. See `_t8_rebase_20261102/out/T11-1.12.0.map.json` and `source_decisions.csv` for hunk-by-hunk placement points; the assertions of D-15/D-17 are retained in `tests/t11-lowrisk-patches.test.ts`, which is used to prevent the fix of 1.11.0 from being rolled back, but it is not counted as this new fix.

regression coverage (see `_t9_regression_20261102/T9_regression-case-backfill-and-actual-run-record_20261102.md` for details):

- 44/44 patch hunks correspond to at least 1 executable use case, and the gap is 0;
- 52 new items added: 13 items of `tests/t11-lowrisk-patches.test.ts` included in the patch + 34 items of `tests/t9-hunk-contract.test.ts` + 5 items of `tests/t13-gap-cases.test.ts`;
- Unpatched baseline same batch comparison: 43/44 hunks are fail-before; the only exception hunk 33 (D-19, baseline inherently rejects the ring) has been marked as "complementary independent baseline", which does not pretend to be discriminating;
- The five padding use cases of T13 have been adapted to the 1.12.0 version caliber (the original assertion 1.11.0 is hard-coded, and direct reuse will falsely fail).

### 2. Understanding task and assigning department (T10)

Before the transformation: `validatePlan(raw)` cannot get the original user text. The 12 department only have Chinese and English names, and department only appears in the first line of subagent prompt; "whether the allocation is reasonable" cannot be determined mechanically.

After transformation (pure function, no model, no network, no clock, no file system):

- **task anchor** `taskAnchor`: Save user original text + `sha256` + length + source message; if the hash is inconsistent, it will be downgraded to `null` and will not pass the verification with the rewritten "original requirement";
- **Element extraction** `extractTaskElements()`: number, date, number, path, quantity, numerical boundary, explicit negation, reference, contradiction; bare "it" and other non-reference judgment `needs-context`, no guessing;
- **department capability directory** `src/departments.ts`: Each of the 12 department has `responsibilities / outputs / keywords`; `departmentFit()` outputs `fit / weak / mismatch`, hit keywords, `bestAlternative` and `intrusion` of the protected department;
- **Deviation from self-check** `auditTaskUnderstanding()`: Missing hard elements, missing delivery actions, repeat coverage, department contradiction; in strict mode, use `DEVIATION:` / `CLARIFY:` / `CONTEXT:` prefix to block and downgrade the existing retry/downgrade, not dispatch;
- **prompt**: Planning prompt requires each subtask to write `departmentRationale`; subagent prompt injectiondepartment responsibility, typical product and read-only anchor point (including the first 12 digits of the hash);
- **Rollback switch**: When `DSH_WORKPLAN_CONTEXT_GUARD=off`, the audit is still running and writing to the disk, but only alarms are issued but not blocked.

Real historical plan replay (41 subtask): `fit 41/41`, `mismatch 0`; 7 hard elements of S3 0 are lost. This result proves that "the old plan will not be accidentally injured by the new guardrail", but it does not prove the quality of the real model's understanding of the new task.

### 3. Automatic closed-loop caliber correction (T11)

This version corrects 4 groups of defect that will cause the automated closed loop to "appear to be running but actually lose status", all of which have fail-before / pass-after:

1. When the budget is reached, the three types of closed rows `escalated` / `instructed` / `replanned` will no longer be reset to `pending` (originally, the request will be cleared, `INVALID_TRANSITION` will be triggered, or an old historical row will ruin the entire round of dispatch);
2. Added `liveResumeCounts`: `replanned` Old rows are no longer treated as pending, to avoid live rows being completely done and still being queued for an empty round and writing misleading stop rows;
3. `HAS_BLOCKED` will no longer be preempted by `NOTHING_PENDING`, `paused + blocked + 0 pending` will answer truthfully "has been blocked", and will no longer answer "evidence gap";
4. Corrected 3 incorrect copywriting of "Automatically resume running defaultOff" (implementing defaultOn) and 1 non-existent `tools.guard` forced dispatch comment.

This version has implemented default automatically dispatch (see §zero); plan mode and `DSH_WORKPLAN_AUTO_DISPATCH=0` retain plan-first.

### 4. Step-by-step progress collapse UI (T12)

Each line of the "Step-by-step progress" of `PlanOverview` is changed to clickable Expand/Collapse, **defaultCollapse**:

- The Collapse state only has the Show status point, the Nth step name, the progress bar, done/total, the status word and the collapse arrow;
- Click on the line or keyboard Enter/Space ExpandSummary of the step (goal, checkpoint, subtask status); trigger Collapse again;
- `aria-expanded`
- The Expand status is stored as session `dsh-workplan:planrow-open:v1:<sessionId>`, and restored after refreshing; when localStorage throws an error, it is downgraded to pure memory, which does not affect clicks;
- The statistics remain unchanged from the existing phase card, and the "Do it in several steps" list below has not been deleted (D-6 has not decided yet).

Limitations: `stage id` may be reused after replanning, and the old Expand state may be inherited by the new phase (T13 observes O-2, no data is lost, no clicks are affected, and no blocking).

### 5. U-15...U-21 Conclusion

| ID | Conclusion | evidence / pending |
|---|---|---|
| U-15 | **This version has been updated by Off** | 1.12.0 integration tree `npm test` 459/459, `fail 0`, exit code 0; see the original log in T14 release package `logs/t14final2_npm_test.log` |
| U-16 | **Revised (1.12.0)** | acceptance is changed to stable number A1...An + one-way inclusion; evidence only writes "via login test" and no longer covers "via login test and override test". Rerun probe `BYPASS=BLOCKED` (`logs/t14final2_u16_probe.log`); regression see `tests/workplan-crossdept-hardening.test.ts` |
| U-17 | **UnOff, please do not write "Revised N/42"** | Among the 42 present, T11 use case covers 12, D-01/D-13 has been retested, and there are still 28 that have not been retested; the 44 hunk coverage of T9 is not equal to the full coverage of 42 defect |
| U-18 | **Already Off** | `v1.11.0` clean tree rerun `npm test`: 363/363, `fail 0`, exit code 0 (T14 log `logs/v110_npm_test.log`) |
| U-19 | **Content has been closed, please keep instructions** | The 1.12.0 map is generated by `gen_map.py` from the final patch, and 45/45 source hunk is consistent; the conflict between `createdAt` and mtime of the old map is still recorded truthfully, and is no longer used as the authoritative mapping of 1.12.0 |
| U-20 | **Already Off** | `_t12_high_risk_patches_20261102/ROLLBACK.md` already exists; this P0 patch (D-01/D-13) does not go into 1.12.0 |
| U-21 | **Requires main agent/user confirmation** | Based on `T14_diagnosis-and-correction-final-report_20261102.md` + evidence index, `dsh-workplan-1.11.0-final-report.md` is reduced to reference |

### 6. test

| Check | result |
|---|---|
| `npm run check`（tsc --noEmit） | exit 0 |
| `npm test` | **459 tests / 459 pass / 0 fail |
| `version-sync` | 2/2 passed; `verify_version.mjs` 10 claim points (including README version badge) All 1.12.0 |
| baseline control (unpatched) | 43/44 hunk fail-before; baseline original kit 364/364 passed, eliminating environmental faults |
| `v1.11.0` rerun | 363/363，exit 0（U-18） |

459 = Mechanism that has been incorporated after 1.11.1/UI use case 404 + this rebase 52 + 1.12.0 closure added 3 (U-16 / automatic dispatch copywriting).

### 7. Destructive changes

**None. ** Reasons for review:

1. `PLAN_VERSION` is still `1` (`src/plan.ts:16`), and the plan message contract has not changed;
2. No fields have been changed or renamed; the new `taskAnchor`, `understandingAudit`, and `departmentRationale` are all optional fields;
3. `STATUSES` is still four values, and the semantics of counting and delivering gate remain unchanged;
4. When the old log/old plan lacks new fields, the 1.11.1 semantics are degraded (`degraded`, not blocked), and the Refresh playback does not turn red.

### 8. upgrade

```bash
dsh plugin --profile web add dsh-workplan@1.12.0
```

After installing restart DSH Web (or reload the page). There is no need to migrate configuration; if the new guardrail mistakenly rejects normal plan, you can temporarily set `DSH_WORKPLAN_CONTEXT_GUARD=off` to only alert but not block, and feed back the sample.

### 9. Known gaps (listed truthfully, not converted into repaired)

- U-16 acceptance substring bypass: **Fixed** (A1...An stable number + one-way inclusion), rerun `BYPASS=BLOCKED`;
- U-17 28 items present defect have not been re-examined one by one;
- Automatic dispatch: **has been implemented and defaultOn** (except plan mode, `DSH_WORKPLAN_AUTO_DISPATCH=0` can Off); the real host end-to-end automatic dispatch is not run separately, the evidence is code level + single test;
- Real model understanding quality/department hit rate of 20 tasks: not verified;
- Real browser click: not executed (component level 17/17 passed);
- index source: This repository can only mention upstream entry PR, catalog npm is rebuilt by upstream CI; PR must not write "index already" before merging.

## 1.11.1 — 2026-11-02

Fixed a problem in 1.11.0 that "the data layer has been claimed but the data layer has not taken effect":

- **D-13 downstream suspension of replanning cancel**: 1.11.0 only adds closure in dispatch/readiness phase, and `applyReplanStatus` shared by real-time and playback is still only marker executed by itself; downstream still stops at `pending` (T12) when going directly to the data layer The probe is actually measured as FAIL on the `lib/` of 1.11.0). 1.11.1 puts the transitive closure into `applyReplanStatus`: the direct downstream `blockedBy` points to the canceled upstream, and the indirect downstream `error` traces back to the root Cancel item and Cancel reason, which is consistent with real-time after refreshing.
- regression: Added Cancel cascade use case of A→B→C; `npm test` **364 / 364 passed**.
- The remaining contents of 1.11.0 remain unchanged.

## 1.11.0 — 2026-11-02

**Closed-loop contract v1: Add receipt, upward request for instructions and re-planning channels for "dispatch → Execution → Obstruction → Request → Instruction → Report → Progress → Re-planning"; and truthfully mark the lower depth limit that this version has not yet implemented. **

> This version directly responds to 8 questions from users. The judgment follows T3: **3 items are true (③④⑥), 5 items are partially true (①②⑤⑦⑧), and 0 items are not true**.
> 1.11.0 has completed the "missing mechanisms" in ①-⑧: dispatchreceipt, uplink request, downlink instruction and receipt timeout, completion must return (silence is no longer considered a success), acceptance item-by-item evidence lower limit, in-place re-planning, left column closed-loop logo. **Only SSE push (D1), independent review (D3) and budget/concurrency parameter adjustment (D4) are still postponed as designed** - what they change is the delay and cost, not whether the closed loop exists.

### 8 questions solved one by one

| # | Question | T3 judgment | 1.11.0 disposal | Code placement point | Still more |
|---|---|---|---|---|---|
| ① | Issue decomposition | Partially established | **Fixed (receipt and OK issues)**: plan message roll call "must call `dsh_workplan_dispatch`"; dispatch writes `closure:'assigned'` + `dispatchSeq`; the first progress event of child session writes `acknowledged`; 90s is not marked by receipt `ackOverdue`, if there is still no event in 180s, it will be judged as `blocked/no-ack` and the attempt will be aborted. | `src/plan.ts:1038-1039`；`src/runtime.ts:903`（assigned）、`996`（acknowledged）、`929`（90s）、`941-955`（180s） | Fully automatic dispatch delay without model participation (D2: will bypass budget/permission judgment) |
| ② | execution depth | Partially established | **Fixed (lower depth limit)**: Delete "Report immediately if evidence is enough" and change it to "Each acceptance criteria can be reviewed at least once for evidence"; `acceptance[].result==='pass'` but without `evidence` is downgraded to `unverified` (C-19), and the delivery gate continues to be blocked accordingly; `strictCompletion` defaultOn, you can use `DSH_WORKPLAN_STRICT_COMPLETION=0` to return to the relaxed file | `src/plan.ts` (`readEvidenceAcceptance` downgrade, `deliveryReadiness` evidence blocker), sub-prompt "execution requirements" section; `src/host.ts` (`strictCompletion` three-state analysis) | Independent review postponement (D3), budget/concurrency parameter adjustment postponement (D4); these two items are cost strategies, not depth limits |
| ③ | Take the initiative to report any obstacles and ask for instructions | established | **Fixed**: Added child sessiontool `dsh_workplan_escalate` (question required, press `childId` to check plan, write `blocked + closure:'escalated'` and append to parent session `workplan-update`); the child prompt is forced to "report obstacles first, and then stop waiting"; when tool is unavailable, the `question` of the result block is left in the text; the parent layer prompts Article 8 to require that the items to be instructed be processed in the current round | `src/host.ts:593`；`src/runtime.ts:3761`、`3814`；`src/plan.ts:3204-3210`、`1705-1717`；`src/host.ts:115` | After 300s of idle time, it will still be terminated as failure, and the judgment will not be automatically changed to `escalated` (only subagent actively reports or the result block contains question) |
| ④ | Whether to execute instructions after receiving them | Established (sub-layer) | **Fixed**: Added root sessiontool `dsh_workplan_instruct` (only root session, only `closure:'escalated'`, only direct child session; `sendMessage` writes `closure:'instructed'` + `instruction` + `instructionSeq` after successful delivery; returns if delivery fails `DELIVERY_FAILED` and **do not change the status**); no progress indicator `instructionOverdue` for 60s, no event judgment `blocked/no-ack` for 180s; when the child session is reactivated, `buildChildPrompt` will `instruction.text` injectionprompt (without relying on the model to recall); the continuation reset will no longer `instructed` is washed into `pending` | `src/host.ts` (`createInstructTool`); `src/runtime.ts` (`instructSubtask`, `scheduleInstructionAck`); `src/plan.ts` (`buildChildPrompt` instructs injection, `resetBlockedStatuses` to skip instructions) | Automatic re-delivery after delivery failure is still performed by main agent retry (the status remains `escalated` and will not pretend to have been instructed) |
| ⑤ | Proactively report back after completion | Partially established | **Fixed**: Structured evidence block becomes a necessary condition for completion - without evidence block and without writing `BLOCKED:`, the result is judged as `blocked/unverified` (C-05, silence no longer counts as success); only after the result message is successfully written, `markReported` sets the `done` line mark to `closure:'reported'' + `report{state,at,ref,turn}`; `closure:'done'` and `updatedBy:'child'` progress delivery blocker; record-level `reportPending` also blocks delivery; when the old log has no `closure`, press 1.10.6 semantic playback (done is regarded as reported), to avoid all historical plan being undeliverable after the upgrade | `src/plan.ts` (`adjudicateResult` strictbranch, `deliveryReadiness`); `src/runtime.ts` (`markReported`, `closure:'done'` of `settleFromOutput`); `src/host.ts` (`strictCompletion`) | None |
| ⑥ | Timely re-planning when requirements change | established | **Fixed**: Added root sessiontool `dsh_workplan_replan` (`cancel`/`replace`/`add`); new requirements that arise during execution are no longer dropped: they are first stored as `changeRequest` and the main agent is notified before the step; the old row is retained with `closure:'replanned'` + `supersededAt`/`replacedBy`, excluded from the remaining denominator, no longer dispatched, and no longer part of the delivery gate; `planRevision` is incremented with the revision; unimplemented changes are delivered to blocker | `src/host.ts:308` (registered `1013`); `src/runtime.ts:2973`, `5153`, `5212`; `src/replan.ts`; `src/plan.ts:2820`, `2888` | Change semantics are still determined by main agent, and the code is only detected and temporarily stored (E7, as designed) |
| ⑦ | Left column progress synchronization | Partially established | To be executed" "Delivered · To be responded to" "Responded · Executing" "Completed · To be reported" "Reported" "Replanned"; still does not maintain the local state machine, and is still the same polling chain ≤4s after writing | `src/runtime.ts` (`serialisePlan`); `src/client.ts` (closure branch and copywriting of `SubtaskRow`) | SSE Real-time push delay (D1): The current situation is ≤4s bounded delay, not out of sync |
| ⑧ | Underlying mechanism/logic | Partially established | **Partial fix**: Add nine `closure` states orthogonal to the four-value `status` (`pending/assigned/acknowledged/instructed/escalated/blocked/done/reported/replanned`), `STATUSES` is still a four-value; the only write entry is still `applyStatus`; illegal `closure` throws `INVALID_CLOSURE`; out-of-contract migration throws `INVALID_TRANSITION` (`CLOSURE_TRANSITIONS` whitelist, `replanned` is the final state); `escalated` must be `blocked` at the same time; the server-side permission hard check of the four new tools (child session/root session, direct child session, pending indication status) does not dependencyprompt | `src/plan.ts:110` (STATUSES not expanded), `123-133` (CLOSURES), `1976-1980`, `2278-2281`; `src/host.ts:1005-1013` | D1–D4 are delayed; the above gaps in ②⑤ are still not closed by the mechanism - see G1–G3 |

### Cross-department collaboration closed loop (new in this version, in response to additional user requests)

> Original additional requirement: ** "When cross-department collaboration is required, whether the existing plugin has a corresponding perfect mechanism, you must be equally comprehensive, in-depth, comprehensive, in-depth investigation, diagnostics and correction. Unreasonable and imperfect cross-department collaboration mechanisms are strictly prohibited."**

There are only three things in the cross-department collaboration of 1.10.6: subtask brings `department`, brother department progress passes `buildTeamBrief` read-only display, `needs` appears as a piece of text in the "cross-department to be conveyed" in the result message. It has no life cycle and does not deliver gate: main agent. Forget a requirement, plan can still be `present`.

1.11.0 Complete it into a traceable, disposable, and verifiable closed loop:

- **Automatic registration of requirements**: `applyStatus` generates `handoffs` (`H1`, `H2`...) synchronously when writing `needs`. The fields are `{id, request, department, status, response, at, updatedAt, by}`, and the deduplication key is the original text of the requirement. Any writing path (subagent settlement, result message playback, manual correction) cannot leave only a paragraph of text without leaving a traceable record.
- **Four-state life cycle**: `open` (raised, not disposed) → `routed` (department assigned) → `answered` (written reply or product reference given) / `closed` (no action required). Only `answered` / `closed` unblocks delivery; `open` / `routed` will generate a "cross-department requirement is not implemented" blocker in `deliveryReadiness`, and `present` is rejected.
- **The only disposal entry**: Add root sessiontool `dsh_workplan_handoff` (`list` / `assign` / `resolve` / `close`), server-side `isRootSession` hard verification; subagent can only put forward requirements and cannot claim that the requirements have been resolved. The disposition result is written back to the same status line and appended with the replayable `workplan-update`. If the line making the request is "waiting for instruction", `resolve` will reuse the delivery of `instructSubtask` and the receipt link to send the reply directly to the sub-session - a "closed loop" that only changes the plan table and does not wake up the waiting party is not considered a closed loop.
- **The reply is returned to the proposer**: When the subtask is activated next time, `buildChildPrompt` will combine the answered requirements (including the reply text) with the requirements that are still waiting; the explicit requirements in the waiting "do not report again, do not dependency other parts first".
- **The handover is consumable**: The dependency result injected into downstream when dispatching no longer only has the status and summary, but also contains the product reference of upstream `artifacts[].exists===true` (the `dependencyResults` mapping of `runtime.ts`). The cross-department handover changes from "knowing that it is done" to "knowing where the product is."
- **Progress bar visible**: `SubtaskRow` renders the number, original text, assignment department, four-state copy and reply of each request. Users do not have to guess "who is handling this request" from the result message.
- **test**: `tests/workplan-closure-n1-n5.test.ts` covers "needs automatic registration → unprocessed block delivery → block after assignment → release after reply" with deduplication and playback; `npm test` 363 / 363 passed.

### Delivery gate tightening (blocking items across department audit T4/T5/T8/T10)

The second round of carpet audits (`_t5_contract_20261102/`, `_t8_scenario_20261102/`, `_t10_defect_triage_20261102/`, 79 sources defect deduplicated to 54) confirmed that there are still two **blocking level** gaps in this version. They are not new features, but the release path of "plan said it was completed, but it was not completed". This version blocks them all:

- **acceptance is not self-certifying (D-01)**: `adjudicateResult` originally only checked evidence's own `result/evidence`, but the 5 acceptance written by plan can be bypassed by a "self-created acceptance item: pass" All. Now the ruling and the delivery gate share `acceptanceCoverage`: evidence must respond to planacceptance item by item (wording differences are allowed, short text only accepts equivalent values), one missing one is `blocked/unverified`, and the delivery blocking states "acceptance item is not responded to item by item (N/M)".
- **Unacceptanceupstream must not unlock downstream (D-02)**: The `dependencyOk` of the scheduling gate originally only looked at `status==='done'` and missing products; downstream ran as usual when upstream `unverified/failed`. Now `unverified/failed` will not be released (`legacy` old logs and `structured` will still be released to avoid the overall history plan being stuck).
- **cancel pending downstream (D-13)**: `replan cancel` does not override downstream `dependsOn`, downstream will be permanently `pending`. Now dispatch and delivery are determined by `blockCancelledDependents` to explicitly mark such downstream as `blocked` and write "Please use replan to reschedule or Cancel".
- **Cascade no longer hits illegal migrations (F6-01)**: `markDependentsBlocked` skips the history line of `closure:'replanned'` to avoid `replanned → blocked` throwing `INVALID_TRANSITION` to pollute the whole round.
- **replan has the same intensity as the first plan (D-T4-03/04)**: `add/replace` checks `dependsOn≤12`, `method/inputs/outputs≤12`, `acceptance 1–8`, string length; the capacity only counts active rows with less than `superseded`, and can also be replaced when 15 items are fully compiled; new phase ID When naming, add a suffix to ensure that the new task is always at the end.
- **Child session cannot be delivered directly (T7 P9)**: The guard of `present` will no longer release the non-root session, and returns `NOT_ROOT` "subagent cannot be delivered directly"; the delivery only belongs to the root session.

The above 6 items all have code value contract updates of `tests/workplan-crossdept-hardening.test.ts` regression (9 items) and `tests/present-deny-code.test.ts`.

### Walkthrough fixes (T10 end-to-end reports N1–N5)

The end-to-end walkthrough (`_t10_walkthrough_20261102/`) found 5 more "the mechanism is correct, but the reading is wrong" on the completed mechanism. This version has fixed them together:

- **N1 phase denominator double diameter**: `planStageRows` now filters `supersededAt` old rows; "head 100%, phase bar 1/2" no longer appears after replanning.
- **N2 and other instructions are regarded as resumable**: `canResumePlan` skips the line of `closure:'escalated'`; "to be decided by you" is no longer displayed as resumable, and the continuation quota is not consumed.
- **Zqx1qzx stuck after N3 instruction**: `reconcilePhase` allows `blocked` to reconcile `executing` when there are active rows, `instructSubtask` recalculates `record.phase` immediately after writing.
- **N4 indicates that the receipt field is discarded**: `applyStatus` adds `instructionOverdue` branch and can be played back; `scheduleInstructionAck` adds 5s polling, sub-session writes `acknowledged` as soon as there is a new event and cancels 60s/180s Timer (normally working but slower child session will no longer be misjudged as no-ack); a new "Instruction has not been executed" logo is added to the progress bar.
- **N5 change text does not enter the progress bar**: The card adds a "Requirement change to be implemented" banner, the original text of the Show change and the explanation of "Replanning after the end of this round will not be lost".

### Mechanism change details

- **dispatchreceipt**: `runtime.ts:903` writes `closure:'assigned'`, `assignedAt`, `dispatchSeq` after starting the child session; the first progress event of the same `dispatchSeq` writes `acknowledged` (`runtime.ts:996`) and cancels both timers; 90s writes `ackOverdue` (`runtime.ts:929`), 180s write `blocked/blockedKind:'no-ack'` and abort (`runtime.ts:941-955`). retry is a new attempt, and the old `ackedAt`/`escalatedAt`/`question` will be cleared.
- **Upline request**: `dsh_workplan_escalate` only accepts child session, press `childId` to check the parent plan (if you don’t believe it, report `subtaskId`), `question` is required, `options` can have up to 6 items; write `blocked + closure:'escalated' + blockedKind:'escalated'` and add one to the parent session `workplan-update` (`runtime.ts:3814-3862`). When sub-session cannot get the tool, the `question` in the result block is parsed by `adjudicateResult` and uses the same `escalated` projection (`plan.ts:1705-1717`, `runtime.ts:739-750`).
- **Download instructions**: `dsh_workplan_instruct` verifies root session, `closure==='escalated'`, direct child session, `sendMessage` writes `status:'in_progress' + closure:'instructed'` after success, and appends the same update for playback (`runtime.ts:3883-3985`); failure path `DELIVERY_FAILED` clearly prompts "status has not changed".
- **Complete report**: `markReported` is the only write point (`runtime.ts:3489`), only rows with `status:'done'` are processed, and `reported` is not written repeatedly; `deliveryReadiness` adds two categories: "`closure:'done'` and `updatedBy:'child'`" and record-level `reportPending` blocker(`plan.ts:2842`, `2892`).
- **Replanning**: `src/replan.ts` (line 569) carries pure function of `cancel/replace/add`; `replanPlan` of `runtime.ts:2973` is responsible for permission, revision number and persistence. The call during execution returns `REPLAN_PLAN_RUNNING` and retains it. `changeText`; `plan.ts:2820` removes the `replanned` row from the remaining denominator, and `runtime.ts:95-108` prevents it from entering scheduling.
- **Complete judgment tightened**: `!parsed.found` branch of `adjudicateResult` is changed from `done/legacy` to `blocked/unverified`; `readEvidenceAcceptance` downgrades "claimed pass but no evidence" to `unverified`; `deliveryReadiness` records a new blocker for pass without evidence. Strict files defaultOn, `strictCompletion:false` / `DSH_WORKPLAN_STRICT_COMPLETION=0` can replay old behavior.
- **State machine gate**: `CLOSURE_TRANSITIONS` lists legal outgoing edges state by state, `applyStatus` rejects out-of-contract migration before projection verification; `blocked→assigned` for retry and `pending→reported` for result playback are two explicit exceptions.
- **Instruction closed loop**: `instructSubtask` starts the 60s/180s two-level receipt timer after successful delivery; `buildChildPrompt` sets `instruction.text` injection child prompt when `closure:'instructed'`; `resetBlockedStatuses` will no longer reset `instructed` OK, to avoid continuing to run and silently erasing the instructions.
- **Progress reading**: Field All comes from the same snapshot of `serialisePlan`; HTTP still has only one `/dsh-workplan/plans` GET; the client polls for 4s, renders the logo according to the server `closure`, and does not do state derivation (`SubtaskRow` of `client.ts`).

### Behavioral changes (non-destructive)

- If there is no event within 180s after subtask is dispatched, the status will be Show `blocked` (reason `no-ack`) instead of always `in_progress`, and the secondary child session will be terminated; the retry strategy remains unchanged (still at most once).
- After subagent's initiative to report is blocked, the line remains `blocked + escalated`; the parent session must answer with `instruct` or explicitly change the judgment to `blocked`, and the delivery gate will not regard it as completed.
- The `done` line only becomes `reported` after the result message is actually written to the session; when the writing fails, `reportPending` is recorded in the whole round, and the next delivery is blocked.
- New requests received during execution will generate `changeRequest` and prompt in the pre-step. main agent must `replan` /`dispatch`/`cancel` to choose one of the three, and can no longer be silently skipped.

### breaking changes

**None. **

- `PLAN_VERSION` remains `1` (`src/plan.ts:14`), the message format remains unchanged;
- If you do not Delete or rename any existing fields/tool, new fields are optional;
- `STATUSES` is still `pending/in_progress/done/blocked` four-value (`src/plan.ts:110`), the four-value semantics and counting remain unchanged from gate;
- When the old log does not have `closure`, press `null` to play back, and the `done` line will be regarded as reported according to 1.10.6 semantics (`src/plan.ts:1890`);
- The new `escalate`/`instruct`/`replan` is a pure incremental tool, and the parameters of the old tool remain unchanged.

### Migration with install

**No need to migrate data or change history plan. ** After the upgrade, the old session will be played back according to the original semantics when reopened; old lines with empty `closure` will not be misjudged as "unreported".

```bash
dsh plugin --profile web add dsh-workplan@1.11.0
```

After installing restart once DSH Web (or reload the page).

### test

instruct / replan / handoff).

### Not included (listed in the entry of 1.12)

- **D1** SSE push: The left column continues to poll for 4s (visible ≤4s after writing, not "out of sync").
- **D2** Fully automatic dispatch: It will bypass the budget/permission judgment and maintain "plan message roll call + closing gate".
- **D3** Independent review/lower depth limit: A second set of model budget and review criteria are required.
- **D4** Budget/Concurrency/maxDepth parameter adjustment: 900s/1200s/5 Concurrency is the existing safety boundary and needs to be benchmarked before moving.

### The closed-loop semantics of this version are solidified (self-examination before release)

- **The state machine has gates**: `applyStatus` rejects out-of-contract migration (`INVALID_TRANSITION`), `replanned` is the final state; retry path (`blocked → assigned`) and result playback (`pending → reported`) are two exceptions that are explicitly allowed.
- **Completion must have evidence**: None evidence block → `blocked/unverified`; `pass` None `evidence` → downgrade `unverified`; Completed but not returned → Deliver blocker.
- **The instruction must be able to arrive and be confirmed**: The `instructed` line will subdivide the instruction injection to prompt the next time it is activated; 60s/180s two-level receipt timeout; continuation reset skips `instructed`/`escalated`。
- **The progress bar has the same origin as the server**: The client only renders the `closure` issued by `serialisePlan` and does not deduce the state.

### Still delayed as designed (not notched)

- **D1** SSE push: "Visible within ≤4s after writing" is a bounded delay; changing to push is a performance optimization, 1.12 entry.
- **D3** Independent review: A second set of model budget and review criteria are required.
- **D4** Budget/Concurrency/maxDepth parameter adjustment: 900s/1200s/5 Concurrency is a safety boundary and needs to be benchmarked before moving.

## 1.10.6 — 2026-11-01

**Fix: "Automatically retry once" after a single subtask times out is dead code in the real link; automatic continuation of switchdefaultOff means it has never been opened. **

> User's original words at 19:40: "Won't the allocated subtask that times out automatically perfect retry? Isn't this serious defect?"
> In the last round, 1.10.3 claimed to have been repaired, but the probe of T6 in this round actually measured: `CHILD_TIMEOUT` scenario
> `activationCalls=1` (policy function returns true, but the actual scheduling only runs once).

### Root cause (two places, one is indispensable)

1. In `src/runtime.ts`, the 900s upper limit timer is set first `guard.timedOut=true`, the first line of `catch`
   `if (guard.timedOut) break` breaks out of the loop before calling the retry strategy; the same timer
   Returns `abort` to `child.controller`, so `isAbort` is always true. The policy is correct, but the link is unreachable.
2. "Product verification before retry" was **read twice at the same instant** (recorded / current back-to-back) before the repair.
   The production environment can never be inconsistent - "conflicts are not covered" only hold true in test of fake `stat` in injection.

### Repair

- Move retry from the inner loop** of `executeSubtask` to the outer layer** of `runSubtask` (new
  `runSubtaskAttempt`), each time you try to get a brand new `child controller`, it will no longer be used last time
  The `abort` is blocked with `guard.timedOut`; at most retry once (`attemptOffset: 2` for double gates).
- The product fingerprint is changed to take snapshot at the moment when the upper limit is triggered, and read the comparison again before retrying; if they are inconsistent, skip retry,
  Write `artifactConflict` on the line to never overwrite files just written by others.
- Treat `CHILD_TIMEOUT` as `priorFailure` before retrying injectionsubagent prompt, and append
  "The list of products already on the disk, check first and then fill in the gaps" (1.8.19's resumeHint reuse).
- **Automatically continue defaultOn**: `AUTO_RESUME_DEFAULTS.enabled` is changed from `false` to `true`,
  Added `autoResumeEnabledFrom()` three-state analysis on the host side (configuration > environment variables > defaultOn),
  `autoResume: false` or `DSH_WORKPLAN_AUTO_RESUME=0` can make Off explicit.
  In the old implementation, `=0` is also equivalent to "no match", and the only result is defaultOff - this is the reason for switch of the 1h57m empty window.

### test

`npm test` 331 → 332 all green; add `tests/workplan-auto-retry.test.ts` (2 real schedules
Link use case with negative control: swapping back to old code → `2!== 1` failed) with `autoResumeEnabledFrom`
11 parsing use cases.

## 1.10.5 — 2026-11-01

**Fix: 1.10.4 missed copying `lib/auto-resume.js`, causing the entire plugin package to fail to load (`ERR_MODULE_NOT_FOUND`). **

> Phenomenon (user's terminal after restarting at 19:32): `dsh: warning: 1 entry did not activate`
> `dsh-workplan-plugin ... failed to import: Cannot find module
> '.../lib/auto-resume.js' imported from '.../lib/runtime.js'` —— workbenchtool in
> All is not available in this process (`unknown tool "dsh_workplan_status"`).

### root cause

`npm run build` uses a **hard-coded file name list** `cp dist/plan.js dist/runtime.js... lib/`.
After 1.10.4 added `src/auto-resume.ts`, `tsc` generated `dist/auto-resume.js`, but it was not added to the list.
So `import './auto-resume.js'` in `lib/runtime.js` failed to parse in runtime.
Neither `tsc` nor single test can be found: they only compile and do not parse `lib/` according to the relative path in the package.

### Repair

- The build of `package.json` is changed to `cp dist/*.js lib/ && cp dist/client.js client.js`——
  There will be no leakage when adding modules later.
- Added `tests/build-artifacts.test.ts` (2 examples): **Each.js in dist must have a file with the same name in lib**,
  And `client.js` is bytes consistent with `dist/client.js`. Missing copy will make `npm test` directly red.
- After reconstruction, `lib/` has a total of 8 js; use the real profile soft link `import('~/.dsh/profiles/web/node_modules/dsh-workplan/lib/host.js')`
  Actual measurement **HOST IMPORT OK**, export 13 symbols.
- Full `npm test`: **329 pass / 0 fail**.

## 1.10.4 — 2026-11-01

**Newly added: auto-resume - after the round ends, you will start another round until you finish or hit the stop code. **

> Background: The user asked three times in a row "Wouldn't the timed-out allocated subtask automatically perfect retry?" "Can't it be fully prevented?"
> "It won't take the initiative to tell the person in charge what happened, and the person in charge can't ask questions." Evidence collection conclusion: plugin has
> `dispatch` (4 quotas), `followup` (no quota, reserved sub-sessioncontext), `turn-stopping`
> There are three types of manual entry points, but there is no drive to "open a round after the round ends" - this is a gap in implementation.
> (T3 qualitative), severity S2 (T4, scenarios A/B have occurred, 4/4 abort subsession relies on manual recovery).

### New

- `src/auto-resume.ts` (new module, pure function): `decideAutoResume()` determines "whether to open another round",
  NO_PLAN / CANCELLED /
  SUPERSEDED / ALREADY_RUNNING / PLAN_MODE / PHASE_NOT_PAUSED / NOTHING_PENDING /
  HAS_BLOCKED / BUDGET_EXHAUSTED
- `src/runtime.ts`: round end hook accounting + timer + 5 undo paths; upper limit per round
  `maxAttempts=2`, hard upper limit 4, and existing `MAX_PLAN_RESUMES=4` (only blocked fix accounting,
  paused is not counted) **orthogonal**. Timer `unref()` will not prevent the process from exiting.
- `src/host.ts`: switchdefault**Off** (`autoResume:true` or `DSH_WORKPLAN_AUTO_RESUME=1`),
  Grayscale first and then defaultOn.
- **D6 Fix**: Normally completed rounds (All done, no pending/blocked) are no longer written
  "[auto-resume] Stop (PHASE_NOT_PAUSED)" noise line.
- **D1 Fix**: The five-step review after the timer expires is no longer naked `return`, and a stop code is written for each branch
  （`SCHEDULE_REVOKED_*` / `CANCELLED` / `PHASE_TERMINAL` / `PLAN_MODE` /
  `PHASE_NOT_PAUSED`

### regression

- Added 9 new pure function single tests (`tests/auto-resume.test.ts`) + existing packages: **327 pass / 0 fail**.
- `qa/replay_check.py` 64 read-only assertions (including T12 crash replay) passed; `design/verify_retry_patch.py` 12/12.
- Unverified: The timer to actually pull up subagent across rounds requires build + restart + actual measurement after turning on grayscale (main agent is required).

## 1.10.3 — 2026-11-01

**Fix: When a single subtask hits the 900 second hard limit, it will automatically retry as long as the entire round budget is enough to run again. **

> Background: The user asked "Won't the timed-out allocated subtask automatically complete retry? Isn't this serious defect?"
> Check the source code: `shouldRetryAttempt` is unconditionally `return false` for `CHILD_TIMEOUT`,
> Even if there are still more than ten minutes available in the whole 20-minute round - so "it's just this step that's slow" is judged as blocked.
> You must wait for main agent to manually change the judgment or re-dispatch. `CHILD_STALLED` (no event) would have automatically retry,
> The hard timeout is not retry, and the caliber is inconsistent.

### Repair

- `src/runtime.ts` `shouldRetryAttempt`: `CHILD_TIMEOUT` changed to "remaining budget>
  max (idle window, 120s), "automatically retry once", still try at most two times (`attempt >= 2` stop directly),
  There will be no retry storm; retry follows 1.7.0’s “with one failure reason” prompt.
- The description "Insufficient remaining budget, not retry" originally explicitly excluded `CHILD_TIMEOUT`, but now it is also covered.
- `TOTAL_TIMEOUT` (the entire round budget is used up) and `ABORTED` (someone decides to stop) still **not automatically retry**:
  The former retry will be cut off by the same knife, while the latter retry is tantamount to violating the decision.
- `tests/workplan-retry-feedback.test.ts`: Add two new assertions (10 minutes remaining→retry;
  Second timeout → not retry). Full **318 pass / 0 fail**.

### Boundaries (truthfully)

- This only solves "single subtask timeout". **If the entire round of budget is exhausted, it will still be paused + a continue command is required**,
  There is no "automatic restart" - that will continue to consume time and resources without the user knowing.
- If a timeout occurs when there is less than 2 minutes left in the entire round of budget, it will still be directly judged as blocked and the reason will be stated.

## 1.10.2 — 2026-11-01

**Tackling: Even if the caller explicitly passes `error`, the `done` result will always clear `error`; and add a real rendering A/B regression and a single line consistency gate. **

> Background: 1.10.1 is only cleared when `patch.error === undefined/null`, and the sub-session result is played back
> `done+error`, or any write that explicitly passes the string error, can still write the "done+failure text"
> Persistence record (actual test writing `{"status":"done","error":"HOSTILE-1"}` is established). Reading side self-healing ability
> Pocketed for display, but recording layer still dirty. This version converges the write entry to unconditional clearing, and the old text is archived first with `lastError`.

### Repair

- `src/plan.ts` `applyStatus`: done branch is changed to **unconditional** `next.error = null` (non-empty text is replaced by
  The above logic is archived into `lastError/lastErrorAt`), covering the two entries of `applyStatus` and `applyResultStatuses`.
- Added the "done of explicit error must also be cleared" use case in `tests/status-truth.test.ts`.

### regression

- Added `tests/client-done-error-render.test.ts` (4 examples): build product with **real `client.js`** +
  Minimal dirty data fixture rendering and A/B comparison of 1.9.1 old bundle with `DSH_WP_CLIENT_BUNDLE`
  ——Old version 3 failed (done line Show reason, no file left, text duplication), new version 4/4 passed, and both versions of the pending control group passed.
- Full `npm test`: **318 pass / 0 fail** (1.10.1 is 313).

### gate

- `fix/progress_gate.py` added **GC-08**: after normalizing subtask of any `status=done`, `error` will be blocked if it is not empty.
  (Does not apply 100% preconditions). Self-certifying use cases 7→9 (V8/V9), 85% true midway snapshot `_result_step_76.json`
  Hit the previously missed T7.

### Known to be unrepaired

- `src/client.ts:1112` `plainError` will rewrite the whole sentence of subtask summary containing "unfinished" as
  "This matter is not finished." (2 false positives measured on the home page); It is independent defect and has not been modified in this version.

## 1.10.1 — 2026-11-01

**Fix: `error` remains in the `done` line, causing "Completed 13/13 (100%)" and "Stuck reason: Budget exhausted for this round" to appear on the same screen. **

> Background: User screenshot Show T12 sub-session has been aborted (27 seconds, no final reply), but the sidebar of panel is
> Completed on 13/13. The root cause is not the percentage calculation error, but the difference between `status=done` and
> `error="This round's budget is exhausted, waiting to continue"` Coexistence: done branch of `applyStatus` is never cleaned up
> `error`, the change path is passed `undefined` (interpreted as "keep the old value"), and the client is unconditional
> Render `error` as "stuck reason". Similar defect See also equal-revision secondary playback,
> The denominator is `statuses.length` (write 5 lines to get 100%), `deliveryReady` is delivered but no one consumes it.

### Repair

- `plan.ts` `applyStatus`: When `done` moves the old `error` into `lastError` and clears it
  `error` (I12: The completed line has no "stuck reason"); explicit `error: null` also leaves the file first;
  attemptOutcome / attemptEndedAt / priorOutcome`.
- `plan.ts` `normaliseStatusEntry`: Migrate historical dirty data on the read side (`done+error` →
  `done+lastError`), Refresh is clean and there is no need to rewrite the session log.
- `plan.ts` `applyResultStatuses`: The results of equal `revision` snapshot are no longer applied twice.
  (Previously, T1–T7 were upgraded by one revision each time for each playback).
- `plan.ts` `deriveAggregates`
  `N`, missing rows are counted as pending; `progress` is capped at 99 when not all completed.
- `plan.ts` `aggregateInvariantViolations`: I1 is changed to "not less than" and added
  I12 (the done line must not contain error), I13 (the progress and count must be consistent).
- `runtime.ts` `serialisePlan`: Pass the number of definitions when delivering; plan `done/cancelled`
  Level plan `errors` are archived as `archivedErrors` and are no longer on the same screen as 100%.
- `client.ts`: `error` only renders non-done lines (blocked → "Stuck reason",
  The rest → "The reason why it has not been completed yet"), the done row is changed to gray "Failure record of the previous round (only files remain)";
  Added "Not yet delivered" banner to consume `deliveryReady/deliveryBlockers` that have never been read before;
  `100%` must also meet the weighted progress of 100 (`cappedPercent`).
- lastErrorNote / notDeliverable / notDeliverableHint`.
- **1.10.1 append (DF-05, P0)**: `deliveryReadiness` reconciliation denominator - when the status details are less than plan definition
  Mark it as blocking, and fix the release loophole of "define 13 items, write only 5 lines, and all done ⇒ `ready=true`".

### regression

- Added `tests/status-truth.test.ts` (7 examples): done to clear errors and save files, read-side migration,
  I12, denominator reconciliation, I13, playback idempotence, fully done consistency.
- Full `npm test`: **313 pass / 0 fail** (1.9.1 is 306).

## 1.9.1 — 2026-11-01

**Newly added: `dsh_workplan_followup` - After user authorization, follow-up will be reissued to the direct child session. **

> Background: Accident Night Santiaozi session (`a0d5b134` / `031225ef` / `7934905a`) was budgeted and
> The upper limit of 900s is suspended, and the final round `turn/end = aborted/parent`, DSH interface will always be Show accordingly.
> idle (gray dot); they are already done/structured on the ledger side. User 2026-11-01 expressly agrees
> "Reissue follow-up to make the three lines of the circle truly turn green" - the correct approach is to let the subsession finish another one by himself
> Normal turn, instead of fake turn/end, change projection cache or manual brushing UI.

### New

- `dsh_workplan_followup({ sessionId, message })`: Call the official
  `subagents.sendMessage(agent, childId, [{type:'text',text}], {signal})`，
  Submit the description to the **direct** child session registered in the parent session `subagent/catalog`.
  - Only root session is allowed; subagent session calls return `NOT_ROOT`.
  - Targets that are not registered in the catalog return `NOT_DIRECT_CHILD` and do not perform guessing delivery.
  - Empty message / more than 4000 characters are directly rejected; sub-session service is missing and returned
    `NO_SUBAGENT_SERVICE`; In case of delivery exception, return `DELIVERY_FAILED` and retain the original text.
  - tool only delivers: does not write plan status, does not trigger present, does not change `lastTurnCompleted`;
    Whether the interface turns green or not is determined by the child session’s next round of `turn/end`.
- `src/runtime.ts` adds `followupTool`; `src/host.ts` adds `createFollowupTool`
  And registered at the plugin assembly office; `tests/workplan-followup-tool.test.ts` 3 items.
- This submission (followup single item) `npm test` **277/277**; `npm run check` without diagnostics; built twice
  5 The product is sha256 consistent. The release state after merging the four items below is **306/306**, 7 and the products are consistent.

### border

- This tool is not a shortcut to "complete subtask's goal": it does not produce deliverables for session, nor can it
  Bypass the `present`/`deliveryReady` gate; you still need to check the result of subsession's own turn after submission.
- The target must be a direct child session; the grandson session and other history session with the same label are not allowed.

### Together with release: the four items left by 1.9.0 (superseded write profile / P1 rejection code / W1 digest / W5 joint test)

> Background: 1.9.0's "Known Residual (Next Batch)" leaves four items for the next batch. This version puts the four items into practice and
> 1.9.1 merged into **the same artifact** release: the latest on npm was 1.8.18, `1.9.0` and `1.9.1`
> are never published to npm, and the local `v1.9.1` tag is never pushed (`git ls-remote --tags` None
> `v1.9` entry), so 1.9.1 is the first user to get 1.9.0, 1.9.1 and the four-fixed version at the same time;
> Before release, the label is re-attached to the release submission after the four items were merged. The label points to the same tree as the npm product.

#### superseded write side: the only write entry

- `src/supersede.ts` (new): `supersedePlanRecord()` is the **only** for `superseded`
  Write path. The writing order is fixed as "V1–V8 full verification → runtime recalculation `coverage`/`digest` →
  `buildCancelMessage(..., { disposition:'superseded' })` writes durable records →
  After the append is successful, the memory record is translated into `phase='superseded'`"; if any step fails, it will be returned
  `ok:false` + failure code, **do not change memory, do not write logs** (eliminate "UI said it was replaced, and it said it was not completed after restarting"
  live/replay fork).
- `dsh_workplan_cancel` added optional parameter `disposition: 'cancelled' | 'superseded'`
  (The default is still `cancelled`, the old calling behavior remains unchanged) and `supersededBy { planId, mapping[] }`;
  `mapping` Each item contains `from`/`to`/`basis`/`evidence`; it expresses only mapping intent,
  `requiredCount`/`coveredCount`/`coverage`/`digest` will always be recalculated by runtime, and self-reporting will not be accepted.
- Failure code (external contract, asserted by literal value): `SUPERSEDE_TARGET_UNKNOWN`,
  `SUPERSEDE_ORDER_INVALID`、`SUPERSEDE_SOURCE_NOT_CANCELLED`、
  `SUPERSEDE_SOURCE_DONE`、`SUPERSEDE_SOURCE_EMPTY`、
  `SUPERSEDE_MAPPING_INCOMPLETE`、`SUPERSEDE_TARGET_ITEM_UNKNOWN`、
  `SUPERSEDE_EVIDENCE_GAP`、`SUPERSEDE_TARGET_TERMINAL`、
  `SUPERSEDE_NOT_CONFIRMED`、`SUPERSEDE_WRITE_FAILED`。
- runtime side: `superseded` and `cancelled` final states are mutually exclusive; automatic overwriting path **only allows** writing
  `cancelled`, never write `superseded`; the replaced plan is not allowed to be silently changed back by the ordinary Cancel
  `cancelled`。
- Semantic boundary: runtime only accepts the machine facts on the side of plan (existence, timing, status, structured evidence,
  acceptance, product); "Two tasks are semantically equivalent" is a human judgment and can only be confirmed and carried by the user (V8: one
  A user message that contains two planIds at the same time and contains one of "confirm/agree/can/click here to execute").

#### P1 unified rejection code (`EVIDENCE_GAP`)

- `src/plan.ts` added `PRESENT_DENY_CODES` and `activeDenyCode()`: `remaining` is empty
  And `blockers` is non-empty ⇒ `EVIDENCE_GAP`, and the rest ⇒ `ACTIVE_NOT_READY`. of `present`
  Two unfinished branch (All done but evidence gap / still subtask unfinished) share the same code value source,
  There is no longer a need to write one judgment each; the rejection copy remains unchanged word for word, and the code value can be asserted externally.
- gate scan: scattered string of `EVIDENCE_GAP` at **0**, the rejection point only refers to a constant or
  `activeDenyCode()`。

#### W1 digest: Override mapping digest

- `src/supersede-digest.ts` (new): `canonicalMappingJson()` fixed normalization caliber
  (Object keys are in ascending order of Unicode code points, delimiters `,`/`:` no whitespace, non-ASCII not escaped, array preservation
  Storage order); `computeMappingDigest()` output `sha256:<64-bit lowercase hexadecimal>`;
  `verifyMappingDigest()` only works when "mapping is an array + digest in the form of `sha256:<64hex>` +
  Returns true when the recalculated values are equal character by character, otherwise it is false (fail-closed, the caller determines stale accordingly).
- The writer writes the digest first and then writes the envelope; the reader (replay/present recheck) only recalculates and does not trust
  cache value.

#### W5: Real Cancel envelope joint test

- `tests/workplan-w5-cancel-e2e.test.ts` (5 new examples): Do not use stubs, go directly to the real
  `buildCancelMessage` envelope → durable record → replay read back, overwrite `cancelled` with
  `superseded` The write/readback links and final states of both dispositions are mutually exclusive.

#### test and gate

- Four orientations in total **29 Example**: `tests/workplan-supersede.test.ts` 9.
  `tests/present-deny-code.test.ts` 10、`tests/supersede-digest.test.ts` 5、
  `tests/workplan-w5-cancel-e2e.test.ts` 5; `tests/workplan-host.test.ts`
  The tool parameter set assertion is updated with the write side convergence (1 case replacement).
- Full amount `npm test` **306/306** (1.9.0 baseline 277, net increase 29); `npm run check` no diagnostics;
  The 7 products built twice are byte consistent; `npm pack --dry-run` product contains `lib/supersede.js`,
  `lib/supersede-digest.js` corresponds to `src/*.ts`.

## 1.9.0 — 2026-11-01

**Fixed: The final state plan no longer blocks the door infinitely; Cancel/ is replaced and decoupled from "call roll call this round"; present only blocks the final state plan called roll call this round. **

> Background: After `wp-bea31753` was replaced by Cancel (0/8), `present` still regards it as "finally decidable plan"
> Hard block; the same plan `dispatch` returns `PLAN_CANCELLED`, forming "cannot deliver, cannot dispatch,
> At the end, the steer also said that it could not do two things, a two-way deadlock (log seq 7167 → 7174 → 7175).
> The earlier T5-C semantics equated "Cancel" with "undeliverable", but the full session union of 1.8.16 equated
> Cancelplan is excluded from the unfinished set - the two judgments are contradictory, which is the source of the deadlock.

### Repair

- `src/plan.ts` added `TERMINAL_PHASES` / `isTerminalPhase`: `cancelled` and
  `superseded` is unified into the final state, and `reconcilePhase` no longer changes the final state back to `active`.
- `src/runtime.ts`：
  - The candidate set of `present` excludes the final state plan; the final state plan is only determined during "structured roll call of this round"
    (D2 hard block will not be relaxed), it will no longer be automatically written back to live, and it will no longer block the door permanently (D1).
  - When Cancelplan is named, the copy text remains verbatim as "Cancel + completed N/M + present must not be called".
  - Added read-only `superseded` Judgment: `supersededBy.successorPlanId` missing/terminated/not ready
    ⇒ `SUPERSEDED_STALE`; it will be released only when plan is ready. **Write path (V1–V8 verification, coverage mapping,
    User confirmation) is not in this version**, `dsh_workplan_cancel` still only writes `cancelled`.
  - `dispatch` returns `PLAN_SUPERSEDED` for `superseded`; `cancelled` returns the body verbatim.
  - `stopGateApplies`: The final state plan no longer automatically triggers the closing steer (the roll call of `cancelled` is still reminded once).
- The patch produced by T10 is applied by `git apply`: 3 files +120/−12; `tsc --noEmit` passed;
  Update A6/A8 of `tests/present-gate-evidence.test.ts`, `tests/delivery-gate.test.ts`
  The old assertion with "Cancel is always rejected" in `tests/workplan-turn-stop-gate.test.ts` is
  "Release without roll call / hard stop by roll call"; total amount **274/274**.
- Known remnants (next batch): `superseded` write path, P1 `EVIDENCE_GAP` rejection code unity,
  W1 digest normalization, W5 replay and real Cancel envelope joint test, full regression except A6/A8.

## 1.8.19 — 2026-10-31

**Fix: When subtask times out/the entire round of budgeting is terminated, the products and running traces that have been placed on the disk are no longer erased. **

> Background (2026-10-31 gap filling round): T11, T12 were forced to end by the 900 second hard cap at 23:23:38,
> But their deliverables were available at 23:22–23:23 (T11 32,996 bytes reported + 140 lines index;
> T12 51,547 bytes report), the parent session only sees "Execution limit reached", and the existence of the product is completely irrelevant.
> Status; T10 was aborted by the 20-minute round budget at 23:07:25 and cleared as designed when reset to pending
> `childId/startedAt`, the card Show "never started", the user can only ask "why T10 stopped by itself".
> Neither path detects products on the disk, and re-running is 15 minutes of repetitive work.

### Repair

- `src/runtime.ts` added `findSubtaskById`, `timeoutBlockedPatch`, `budgetResetError`:
  - The `blocked` patch for hard timeouts now detects the `outputs` declared by subtask and blocks the ones already on disk.
    The file is written to `error` ("The product declared in this step is already on the disk:... (check first, do not treat it as never running)")
    With `artifacts/missingArtifacts`; the judgment is still `blocked` and does not automatically retry.
  - The `error` of the entire round of budget reset retains the `childId` (first 8 digits), runtime length and placed order of the previous round.
    Products, such as "This round's budget has been exhausted, waiting to continue; the previous round session a0d5b134; running 526s;
    Declaring that the product is on the disk:..."; it is still reset to `pending` as designed and can continue running.
- `buildChildPrompt` of `src/plan.ts` adds `resumeHint`: the last round was aborted and the status is
  When there is `artifacts[].exists=true`, the next time prompt tries to list these files first, the request
  Read/grep check, keep the covered and accepted parts as they are, and only fill in the missing parts.
- `PROMPT_SECTION` of `src/host.ts` added item 7: timeout/budget abort does not mean "nothing"
  "Do", main agent must first check the products on the disk; use `dsh_workplan_update` to cover the acceptance standard
  The judgment shall be changed and it is prohibited to ignore the product and re-run the whole step.
- Added 4 new `tests/timeout-artifact-evidence.test.ts` (timeout products are entered into error/artifacts,
  No product, no system, budget reset save sub-session and duration, prompt continuation segment), total amount **274/274**.

## 1.8.18 — 2026-10-31

**Fixed: `present` determines the boundaries between empty plan and "restart after cancellation", and adds write protection to the delivered file. **

> Background: The `present` gates of 1.8.16 have been checked one by one according to plan, but the boundary recheck of T5/T7 found two places
> Decision deviation: An empty plan (`stages: []`, which can only come from malformed historical messages) will never arrive.
> `ready` and `present` will permanently reject incorrect copywriting such as "0 subtask are all done"; conversely,
> Cancel an unfinished plan and then restarthost, there is neither live record nor plan of this round during playback,
> The gate will be released - this is consistent with Canceltool's own contract. "If there are still unfinished items or gaps after cancellation,
> present will still be rejected" is a direct contradiction. There is another delivery integrity gap: `present` does not Copyfile,
> `write`/`edit` also does not verify the path. The late turn of the accident rewrote the same copy in place after the card was issued.
> Report.

### Repair

- `src/runtime.ts` added `definedSubtaskCount(plan)`: the gate press "plan defines several subtask"
  Determine whether it is the target of delivery. Empty plan no longer enters the forbidden list (eliminating U6 false rejection), but malformed plan
  (`flattenSubtasks` throws an error) Still fails with "undeterminable" Off.
- The candidate set of `presentDenialReason` is increased by `lastGateablePlanRecord(session)`: after restarting
  When neither the live record nor plan of this round exists, fall back to the latest plan that "defined the job";
  Cancel but not completed by plan so `present` is still rejected. Newer ready plan is not affected by historical Cancel entries
  Blocking; empty plan cannot be used as a shield (A8).
- Added write protection: When `present`, nail "the then defined plan id + delivery path" into the session event snapshot;
  New `fileWriteGuardReason` (`src/host.ts`, registered in `ctx.tools.guard`) at root session
  Check on `write`/`edit`/`str_replace_editor` requests to the same path, as long as these plan have not yet
  If it passes the delivery readiness check, it will be rejected and three exits will be given to continue / Cancel / re-present. `present`
  The new plan defined later is not in snapshot, so "user requested revision → new plan" will not be stuck;
  Plan mode, sub-session, and other paths are all allowed.
- The two guards are parallel monotonic rejections (the `guardReason` of `tools.guard` is evaluated one by one, taking the first
  non-null reason), do not cover each other.

### test

- `tests/present-gate-evidence.test.ts`: A1–A8 (not completed must be rejected, all done must be rejected without evidence,
  Empty plan release, plan mode anti-deadlock, filter by definition rather than status, restart still rejected after cancellation, old planCancel
  Do not block new plan, empty plan shield is invalid).
- `tests/workplan-presented-write-guard.test.ts`: 7 (deny and egress, relative/absolute paths
  After normalization, present, new plan release, ready release, Cancel release, non-root session/plan mode release,
  Only take over three writes tool).
- Full `npm test` = 270 pass / 0 fail; `npm run check` without diagnostics; 5 built twice
  The product is sha256 consistent.

## 1.8.17 — 2026-10-31

**Fixed: The playback record lacks the `errors` field. When the budget is reached and the subtask is cleared, the entire round crashes, and the remaining subtask are jointly judged as blocked. **

> Background: 17:51:37 dispatch for `wp-40ce5eee` aborts on 20 minute budget boundary. host just restart,
> There is no record in memory, `dispatchTool` uses `reconstructFromSession` to reconstruct from the session log;
> The reconstructed record has `plan/statuses/phase/...`, but no `errors`. When the budget is suspended
> `disposeActivation` chases a cleanup failure message in `record.errors`, Expand
> `[...record.errors]` throws `TypeError: record.errors is not iterable`,
> An exception occurs to the current round scheduler, and T5-T10 that has not yet been run is marked as blocked (6 items), three of which
> In fact, implementation has already begun. This is not a failure of subagent, but a false obstruction caused by inconsistent record shapes.

### Repair

- Each snapshot of `reconstructFromSession` adds `errors: string[]`: when playing back the result message
  Merge the failed rows of durable (`result.errors`, keep the latest 20), and the records returned are always
  With `errors` array; `ReplaySnapshot` interface synchronization.
- All `[...record.errors,...]` Expand point supplement `?? []` guard (dispose failed, subtask
  retry description, insufficient remaining budget, subtask timeout, timeout status writing failure, budget end, subtask
  error record), the reconstructed record is aligned with the field shape of the memory record.
- test: Added 2 new `tests/workplan-replay-errors.test.ts` - replay records are always available
  `errors` array and retain durable failure lines; when replaying the record and redistributing it, only errors will be remembered if subtask fails.
  No more wrong throws blowing up the entire round.

Verification: `npm run check` without diagnostics; `npm test` 255/255; `npm run build` before and after
The 5 products are sha256 consistent.

## 1.8.16 — 2026-10-31

**Fix: The `present` gate checks all unfinished plan in session, no longer only the one in "this round/last definition". **

> Background: 1.8.15's living body E2E directly exposed the gap - `wp-6753e19f` in this session stopped at
> 13/14, and the last defined plan is ready, `present` still delivers the root cause report successfully. 1.8.15
> Only connect "Called by this round's message" into the gate, but one session can have multiple plan at the same time (this time
> There are four before and after the accident session), and judging only one of them is equivalent to not judging at all.

### Repair

- `present` gate adds `sessionPlanRecords()`: collect all defined data from session log
  `planId`, rebuild according to the explicit planId one by one (each with a sweep window), and then do it one by one
  `deliveryReadiness` check.
- When there are multiple unready plans, the rejection copy lists "plan / number of completions / remaining items / evidence gaps" item by item.
  It also explains that `dispatch` is used to continue running, and `update` is used to supplement evidence; All must not be `present` before it is ready.
- **Cancel is not an escape hatch to bypass the delivery gate**: Cancel only stops the execution and does not change the "unfinished" conclusion;
  `present` is still rejected for Cancel that is not ready and happens to be the plan pointed to by this round/current record.
  (T5-C semantics remain unchanged). The canceled plan will not be regarded as a delivery blocking item that will block other plan for a long time.
- test: Added "present" cannot be released when there are unfinished plans in session, even if the last defined plan
  Ready" and still refuses after asserting Cancel.

Verification: `npm run check` no diagnostics; `npm test` 253/253; `npm run build` before and after products
sha256 consistent.

## 1.8.15 — 2026-10-31

**Fixed: Cancel becomes the real final state; long sessiondefault replay no longer loses plan; `present` is judged according to the plan of this round; build fingerprint coverage `watchdog.js`. **

> Background: Independent review of 1.8.13 / 1.8.14 bytes (T4e, T5c, T3 reports) actual measurement
> Type four defect: `dispatch` will still actually start department Agent after Cancel; Cancel for the second time on the way to dispatch
> Will write another Cancel message; the result message of the Cancel round still teaches the model "continue dispatch"; more than 2000
> The playback of default in session of the event returns null, and `present` is silently allowed because plan cannot be seen. In addition
> `buildHash` does not cover `lib/watchdog.js`, `/dsh-workplan/plans` payload does not cover version
> Identity, UI Unable to tell if the process is loading an old build.

### Repair

- **Cancel is the final state**: `dispatch` returns directly when encountering `phase: 'cancelled'` plan
  `ok: false / code: 'PLAN_CANCELLED'`, do not start any department Agent; already Cancel round
  The result summary and text were changed to "Already Cancel... shall not be delivered, and do not dispatch again", and the model will no longer be taught.
  "Call dispatch again to continue running."
- **Cancel idempotent overrides dispatch in progress**: dispatch records `abortRequested` when cancellation is received in progress,
  The second time Cancel returns `alreadyCancelled: true`, only one durable Cancel message is written.
- **Long sessiondefault playback**: The starting point of the window will sweep forward to the last defined plan message to avoid
  `reconstructFromSession` returns null in long session and silently fails the delivery gate.
- **`present` is determined based on plan of this round**: Added `currentTurnOf`, `present` gate priority
  Rebuild with the `planId` named in this round's message; default playback maintains the "last defined plan" contract,
  Because the same default answer is also fed to `dispatch`, changing it to "last activity" will cause the old plan to intercept the new task
  The defaultdispatch target.
- **Build fingerprint**: The hash file of `buildHash` is added to `lib/watchdog.js`.
- **UI identity**: `/dsh-workplan/plans` payload returns `version` and `runtime`
  （pid / startedAt / entryPath / buildHash）。
- **test**: Added 6 new `tests/workplan-1815-guards.test.ts` items; revised 1.8.14 release
  The N5 description in the description is inconsistent with the implementation.

Verification: `npm run check` without diagnostics; `npm test` 252/252; `npm run build` 5 before and after
The product sha256 is consistent; `git diff --exit-code -- lib client.js` is empty.

## 1.8.14 — 2026-10-31

**Fix: Fixed the running/persistence gaps (N1, N5, N8, N12, N13) that are still open in the incident report §12.6 table A, and made "which build was loaded after the restart" self-verifiable. **

> Background: 1.8.13 converges "completion" into a predicate, but restart can still only rely on retesting
> `ps`/`lsof`/file mtime infer what the process has loaded; reproducible gaps still exist in the three persistence boundaries of replay, Cancel, and result writing.
> In this round, the revision follows the order "running-state self-certification → persistence consistency →
> observability," and everything is pinned down by tests.

### Repair

- **N1 running state self-certification**: `dsh_workplan_status` (and `dispatch`) adds `runtime`
  pid / startedAt / uptimeMs / entryPath / buildHash`.
  host does sha256 on the actual loaded `host.js + runtime.js + plan.js` when activated
  (Take the first 16 digits), so the same version number is rebuilt, or the old module is still in memory after profile reorganization.
  will be distinguished by fingerprints; `startedAt` is derived from `process.uptime()` and is the real process
  Startup time, not plugin construction time.
- **Also answer the identity when there is no plan**: The `NO_PLAN` branch of `status` used to have only wrong copywriting, resulting in
  Report §14.6 Step 2 (call `status` in new session to confirm version) cannot be executed. Now the branch same
  Return `version` and `runtime`, the rendering line is also Show `v...｜build...｜pid...｜start...`.
- **N5 closing gate is recognized as plan according to the settlement message of this round**: `onTurnStopping` is used in this round first.
  The `planId` named in the message is reconstructed, and then the tail check is returned. default playback** still maintains "the last defined
  plan" contract** - it is also the default target of `dispatch`. Changing it to "Last Activity" will make the old plan
  Intercept the dispatch target of the new task. The first draft of 1.8.14 release description was written as "default replay to change the final activity",
  Inconsistent with implementation, corrected in 1.8.15.
- **N8 Cancel idempotent**: The second time Cancel no longer appends the second Cancel message, but returns
  `alreadyCancelled: true`; the state has been canceled in playback by cancel message ** or **
  The resulting message's `phase: 'cancelled'` is acknowledged by either party.
- **dispatch on the way to Cancel persistence**: 1.8.13 directly `return` when aborting branch, without writing anything durable
  message; if subsequent writing of the result message fails, restart will treat plan as still executing. Now abort branch also write
  Cancel message and report `cancelRecorded` in the return value.
- **N12 Cancel writing failure can be reported**: `session.append` of Cancel message added `try/catch`,
  Failure enters `record.errors` and returns `cancelRecorded: false`, leaving behind no longer throwing
  The split state of "UI has been Cancel, and there is no log".
- **N13 result writing failure can be reported**: the result message `append` fails except for host log,
  At the same time, `pushRecordError`, `status.errors` and UI can all see that the results of this round have not been settled.
- **Replay on the way to Cancel**: Result message `phase: 'cancelled'` will now cause replay snapshot to enter
  Already Cancel, no longer dependency Whether there is a cancel message.

### test

- Added 6 new regression: default playback follows the last activity plan; Cancel (result phase) playback on the way is still Cancel;
  Cancel only writes one message twice in a row; abort branch write durable Cancel; Cancel write failure report
  `cancelRecorded:false`; if the result fails to write, enter `errors`; if there is no plan, `status` returns
  version with build fingerprint.
- `npm run check` has no diagnostics; `npm test` is all green (see release record).

## 1.8.13 — 2026-10-31

**Fix: The four sets of "Complete" judgments are independent of each other - all done can still be delivered without evidence, can still be present after cancellation, and the replacement certificate cannot be persisted. **

> Background: 1.8.9 claims to have fixed "account splitting by planId/settlement round identification/present evidence gate",
> However, the behavioral probes (T5, T6, T6b) after restarting proved that there are still four reproducible gaps:
> B (all done but legacy/empty acceptance/missing products only partially blocked), C (after Cancel 1/3
> `planIncomplete` is directly false, present is released), D (structured result acceptance is empty)
> Still sentenced to structured), A1 (the budget reset clears `childId` and the settlement round is not armed).
> The root cause is not that a certain branch was written incorrectly, but the three facts of "plan completed", "evidence passed" and "can be delivered"
> There is no single source of truth: result messages, turngates, present, dispatch snapshot are all separate.

### Repair

- Added unique `deliveryReadiness(plan snapshot, { phase })` (`src/plan.ts`):
  Each subtask must have `status=done`, `verification=structured`, `acceptance` non-empty
  And each item has `result=pass`, no `missingArtifacts`, and no `artifacts[].exists=false`;
  Unfinished items go into `remaining`, the rest into nameable `blockers`.
  `ready = total > 0 && remaining is empty && blockers is empty`.
- Cancel is no longer exempt: `cancelled` When there are still unfinished items, `blockers` is written in the header
  "plan has Cancel but only completed X/Y: Cancel only stopped execution, not completed."
- `adjudicateResult`: empty `acceptance` downgraded from `structured` to `unverified`
  (No acceptance item does not mean acceptance passed, T5-D root cause).
- Use `deliveryReadiness` in all four judgments:
  - Result message: All done but evidence failed, item 3 is changed to
    "[evidence failed, delivery is prohibited]", Article 4 gives the way to supplement the certificate/change blocked;
    If it is not completed, it will still be "[Unfinished, delivery prohibited]";
  - Round ending gate: no longer only look at pending/in_progress, Cancel, all blocked,
    evidence gaps will be injection steer; Cancel/blocked branch clearly requires "don't dispatch,
    Don’t present and end as unfinished”;
  - `present` tool gate: `ready` is released; the rejection copy no longer writes cancel as delivery permission;
  - `dispatch` snapshot / `status` tool: Added `deliveryReady`,
    `deliveryBlockers`, `deliveryRemaining` and plugin `version`, model and UI
    I see the same conclusion.
- `dsh_workplan_update` added `verification`, `acceptance`, `artifacts`,
  `missingArtifacts` parameter; these fields are written to the `workplan-update` message and entered into playback,
  After manual supplementation, Refresh/restart will still be valid (previously, only the string evidence was received and the order was not placed).
- Article 5 of prompt is changed to "All done **and** deliveryReady=true"; clear
  "User Cancel ≠ Completed"; Cancel copywriting, dispatch render, status render are synchronized.
- Incidentally fixed: `present` repeated sentences in Cancel branch; `modelStatusLines` added
  `acceptance` summary, main agent can see the criterion/result of each acceptance.

### Verify

- `npm run check` no diagnostics; `npm test`: **238 tests / 238 pass / 0 fail**
  (1.8.12 baseline 233, 5 new items: `tests/delivery-gate.test.ts` 4 items +
  The evidence contract has 1 new "empty acceptance→unverified" item; compared to the 220 items of 1.8.8, the total is +18).
- Behavior probe `docs/rca-99984ebd-20261031/probes/T6b-delivery-gate-probes.mjs`
  Reproduce item by item on the build product: B0–B5 All rejected; C0/C1 rejected; D0=
  `done/unverified`; G0/G1 released; S0/S1/S2 each steer 1 time, S3 steer 0;
  After U0 supplements the certificate, `deliveryReady` changes from false to true and the playback is still true;
  V0 `status` returns `version` and `deliveryReady`.
- **The running process is still 1.8.9 (PID 16366), and the above behavior will only occur after restart `dsh web`
  Valid in real session**; use after restart
  `node docs/rca-99984ebd-20261031/probes/T6b-delivery-gate-probes.mjs`
  Review with the `version` field of `dsh_workplan_status`.

## 1.8.12 — 2026-10-31

**Fix: departmentsubagent first round of "processing failure" - `Package name: line number` in prompt is treated by Harness as a cross-session reference. **

> Phenomenon: 4 pieces session (`0d55b72d`, `37e6b366`, `5964c07d`, `538a8fef`) are sent in the same round
> All end within 37ms of `turn 1`, the reason of `turn/end` is
> `invalid session reference URI "dsh-session:1980"`, without any model step.
> To the user, this is a "processing failure", and the main agent side only sees subtask ending immediately.
>
> Cause: Harness's `@deepseek-ai/dsh-session-reference` in `agent/pre-step`
> Scan the text block of each `source.kind === 'user'` message, bare
> `dsh-session:<payload>` will be used as a reference candidate for base64url decoding + `JSON.parse`;
> `1980` The decoded byte is not legal UTF-8 JSON, throw `SessionReferenceError`, the whole
> turn aborts before the first model call. This text comes from the completion summary of the previous subtask - it is in
> In the report, the source code location of `ctx.sessions.get()` is written as `dsh-session:1980` - again
> "Brother department progress" enters the subsequent sub-task prompt. The first message of subagent is exactly
> `source.kind === 'user'`, so it will explode.

### Repair

- The only exit of `buildChildPrompt` calls the new
  `defuseSessionReferenceText()`: Unable to normalize naked token escaped to
  `dsh-session\:<payload>` (the text and line numbers are retained, but the reference regularity is no longer hit);
  Canonical URI (true cross-session reference) is left as is; explicit Markdown reference
  The semantics of `@[label](dsh-session:…)` remain unchanged and are still strictly verified by Harness.
- Disinfection covers the entire prompt: global task, conversation background, dependency results, brother department summary,
  Description of failed retry; any occurrence of citation will no longer cause subtask to die in the first round.
- Added `isCanonicalSessionUri()` to standardize judgment and Harness
  `encodeSessionReferenceUri` is consistent byte by byte.

### Verify

- `npm run check` No diagnostics.
- `npm test`: 233 tests
  Specification URI reserved, idempotent, background sanitized, original request/dependency result sanitized).
- With the incident's original prompt (23,098 characters, `/tmp/t9_prompt.txt`), replaying the patched
  Harness parser: no more errors thrown, `references` is 0, text unchanged.
- Comes with Harness local hotfix (see
  `docs/rca-99984ebd-20261031/harness-hotfix/`) Passed 5/5 at module level verification;
  **Requires restart DSH process to take effect**, upgrade Harness requires re-running the apply script.

## 1.8.11 — 2026-10-31

**Fixed two issues that were still missed in the real life cycle: pedigree recognition in the settlement round and repeated playback of manual judgment changes. **

> Background: The post-restart verification of 1.8.10 (wp-91b6a96b) used real bytes and real logs to conduct 8 probes.
> Two of these prove that the 1.8.7–1.8.10 gate is still vulnerable:
>
> 1. `subagent-settled` reaches the parent session when the child session has been
>    `finishDisposal` dispose of `dsh-subagent` (dispose in notifySettlement
>    before), `ctx.sessions.get(senderId)` is always undefined, 1.8.9
>    `isChildSessionOf` never holds in the real life cycle - the path to accident turn 2 still
>    Levels can be bypassed.
> 2. Once `dsh_workplan_update` will leave a durable `workplan-update` message in session
>    Record two copies of `tool/result` paired with them; playback applies both copies, the second time as `system`
>    Raise revision one level and overwrite summary. The author and evidence suffix of manual revision will be lost.

### Repair

- `turnCarriesPlanWork`'s `subagent-settled` adds a third source for family recognition: parentsession's own
  `subagent/catalog` event (added when spawning, will not be overwritten by restart, replay, and budget reset).
  The judgment order is still childId → live session pedigree → spawn record; it will be released only if all three places are not hit.
  Irrelevant background task will not accidentally activate the gate. The scan results are as `session.seq` cache.
- `reconstructFromSession` records the seq and status of each durable `workplan-update`;
  If the paired `tool/result` follows it and has the same status, `applyStatus` will not be repeated.
  In the absence of durable messages, `tool/result` still takes effect independently (maintaining the fault-tolerant semantics of 1.6.0).

### Verify

- `npm run check` No diagnostics.
- `npm test`: 228 tests
  Recognition of relatives, no record in three places, no activation, manual modification of judgment only written once).
- Real Lifecycle Probe (T7) reports A1a as steered:0 on 1.8.9; "dispose on
  The sequence before notifySettlement has been independently reviewed by me `dsh-subagent/lib/index.js`
  Confirm (`:2026` dispose → `:2040` notify). The corresponding semantics of this version are covered by new use cases:
  When there are only catalog records left in the parent session event and the live session is empty, the gate still steers once.

## 1.8.10 — 2026-10-31

**Fix: The playback window of long sessions crossed the plan message and the old plan could not be rebuilt by planId. **

> Background: After 1.8.9 goes online and restarts, `dsh_workplan_status({planId: "wp-6753e19f..."})`
> Still returns the latest generated plan. The reason is that the playback window is fixed to the last 2000 events, and this session
> There have been 2256 events, and the plan message of `wp-6753e19f` is in seq 22, which has long fallen outside the window;
> Rebuild according to planId to get `null`, `status` and `dispatch` together return to the new plan in memory.

### Repair

- `reconstructFromSession(session, targetPlanId)` When the target plan is not found in the window,
  Scan forward from the starting point of the window until the plan message of the plan is found, and then move the playback starting point forward there.
  This scan will only be triggered if planId is explicitly specified, and the playback behavior of default remains unchanged.
- Real log verification: Replay the session log of the same 2256 event `wp-6753e19f` and get 13/14
  (T1–T4, T6–T14 done, only T5 blocked), consistent with before restart.

### Verify

- `npm run check` No diagnostics.
- `npm test` → **224 tests
  Old plan outside the window can still be rebuilt by planId).

### remnant

- The playback of default without specifying planId still ensures that only the latest plan is available; when multiple plans coexist in the same session,
  Card default shows the latest one. To continue running the old plan, you must explicitly pass `planId`.

## 1.8.9 — 2026-10-31

**Fixed: plan progress rollback after restart, and evidence gate of settlement round recognition and `present`. **

> Background: After 1.8.8 went online, restart Web service, `wp-6753e19f` returned from 13/14 to 5/14.
> The investigation found that the playback only retains the status of "the last plan": after the second plan appears in session, the previous one
> The late result of plan and update All are discarded. At the same time, the T5 audit pointed out two remaining bypass paths,
> Repair together.

### Repair

- **Playback is divided by planId**: The old `reconstructFromSession` only has one set of `plan/statuses`.
  When "continue" is misjudged to generate the second plan (`wp-dd26f206` in the accident), the previous plan is pushed in
  Freeze snapshot, subsequent `result.planId` / `update.planId` do not match and are discarded, forever after restarting
  Back to 5/14 when it was frozen. Now each plan is independent snapshot, press `planId` routing in payload;
  When `targetPlanId` is passed in explicitly, the plan will be returned first. Real session log replay has been restored from 5/14 to
  13/14, same as before restart.
- **The settlement round is based on session genealogy**: Budget suspension will reset unfinished items to `pending`, and
  `normaliseStatusEntry` forces `childId: null` on `pending` (not allowed in invariant I6
  `pending` carries `childId`), T11 in the accident therefore disappears from `planChildIds`, turn 2
  Still able to bypass the closing gate. Added `isChildSessionOf()`: sender of `subagent-settled`
  As long as `header.parentSession` points to the current session, it is still considered a child session of this plan.
- **evidence hard gap of `present`: planAll `done` but there is a self-test failure
  (`verification === 'failed'`), acceptance item failed (`acceptance[].result === 'fail'`)
  Or when the declared artifact is missing (`missingArtifacts` is not empty), `present` is rejected before tool is executed,
  And prompts to use `dsh_workplan_update` to review and supplement the certificate first, or change the corresponding subtask back to `blocked`.
  `legacy`/Soft gaps without structured evidence are not intercepted at this level: blocking will make all old plan permanently inoperable
  Delivery, only `cancel` is left as an escape route, but creates a new deadlock; the soft gap is still caused by prompt and the result
  Message constraints.

### Verify

- `npm run check` No diagnostics.
- `npm test` → **223 tests
  The second plan must not freeze the result/update and `childId` of the previous plan and settle the round after they are cleared.
  Still intercepted, all `done` but `present` is still rejected when there is a evidence hard gap).
- Replay `wp-6753e19f` with real session log of 1657 events: 13 `done` (T1–T4, T6–T14),
  T5 `blocked` only.

### remnant

- After Cancel planning `planIncomplete` is `false`, `present` will be released. The current semantics are
  "Cancel means that the remaining products can only be delivered as intermediate results." The rejection copy also requires Cancel first and then in the main text
  Note: Whether to disable `present` after cancellation is a product decision and has not been changed in this round.
- `payload.status === 'done'` But when `acceptance` is empty, it is still received according to the structured evidence,
  The clear error can only be stopped by self-test failure.

## 1.8.8 — 2026-10-31

**Patch: Add the final gate of 1.8.7 to the "round of settlement awakening" and `present` tool layer. **

> Background: When auditing T7 of plan `wp-6753e19f`, when reviewing incident turn 2, it was found that 1.8.7 still had two
> detour paths, and these two are the real paths of the second round of the accident: it ended on 11/13, but was
> The `subagent-settled` message wakes up, neither manually taskmarker nor blocked by the `present` layer.

### Repair

- **H9 bypasses the gate during the awakening round**: `humanMessages()` only recognizes human `user` messages,
  Rounds awakened by subagent settlement notification (`subagent-settled`) or workplan result messages will not
  Write `activeTurns` and the first line of `onTurnStopping` is released directly. New
  `turnCarriesPlanWork()`: Scan back events of this round from `session.seq - 1`, identify
  `subagent-settled`
  For `subagent-settled` it is also required that `senderSessionId` belongs to subsession of this plan,
  Settlement unrelated to subagent will not accidentally activate the gate.
- **H10 `present` does not have tool level gate**: 1.8.7 only writes "no delivery until completed"
  `PROMPT_SECTION`, the model can still be `present` mid-turn. New
  `presentDenialReason()` and access `ctx.tools.guard`: when plan of the root session is not completed,
  `present` is rejected before execution. The rejection copy lists the remaining items and gives two ways out -
  First `dsh_workplan_dispatch` to continue running, or first `dsh_workplan_cancel` when it is confirmed that it cannot continue.
- **All No longer idles when the remaining items are blocked steer**: When there are no executable subtasks, each round
  steer only consumes turns without advancing; now it only blocks `present`, no longer steers.
- The gate is still counted according to the round, with a maximum limit of 2 times to avoid an infinite loop.

### Verify

- `npm run check` No diagnostics.
- `npm test` → **220 tests
  Settlement wake-up interception, irrelevant settlement activation without error, `present` rejection/release, fully blocked behavior).
- `npm run build` OK properties: `lib/host.js`, `lib/runtime.js`, `lib/plan.js`,
  The sha256 of the five products `lib/watchdog.js` and `client.js` is consistent before and after construction.

### Description

- version synchronization: `package.json`, `package-lock.json`, `README.md` / `README.md`
  The install command and `meta.version` of `src/host.ts` are both 1.8.8.
- `client.ts` has not been changed this time; the running `dsh web` needs to be restarted before loading the new `lib/*.js`.

## 1.8.7 — 2026-10-31

**Fix: plan delivered the intermediate results as finished products before completing the work - the root cause of "output before completion". **

> Incident (2026-10-31, session `session-99984ebd-7d13-47d5-87a0-e9ba7271b883`,
> plan `wp-66f57fa3...`, 13 items subtask): 11:48:54 main agent tune
> `dsh_workplan_dispatch({mode:"wait"})`; 12:02:54 plan with "The budget for this round has been exhausted and can continue to run.
> (Completed 10/13, blocked 0)｜Joined the ongoing dispatch and waited for the result" to return, injected in the same second
> Article 3 of "department execution result" says "give final reply", and item 4 says "call again"
> dsh_workplan_dispatch"; the model is executed according to Article 3, and the report is `present` at 12:04:22.
> 12:04:25 `turn/end` means `completed`. In the second round at 12:13, the progress is written as
> "11/13, you can continue running, it's not a failure" and ended again, T12/T13 never ran again. What the user sees is one copy
> Semi-finished product "finished product report".

### Root cause (five layers, even if one layer is missing, it can’t stop it)

1. **The result message is contradictory**: When it is not completed, it still writes "3. Give the final answer" and "4. Continue dispatch"
   Direct conflict (`src/plan.ts` `buildResultMessage`); the summary is also fixedly written "Please main agent"
   Verify and integrate" (`buildResultSummary`), packaging pauses into deliveries.
2. **tool returns misleading**: `ok: true` + "Joined the ongoing dispatch and waited for the result" reads like success,
   And there is no `complete` field for the model to judge (`src/host.ts` dispatch render,
   `dispatchToolOutputSchema`）。
3. **prompt only has soft constraints**: only says "don't claim unverified completion", no "uncompleted prohibition"
   present/no writing completed" hard rule.
4. **The end of the round is not constrained**: plugin only subscribes to `agent/pre-step`, and the model can be ended at any time;
   Budget suspension only prompts "can continue", there is no mandatory point.
5. **There is no use case for regression**: The previous version of 1.8.4 only revised "Ended ∧ In Progress" and did not cover it.
   "Ended ∧ Still pending/blocked".

### Repair

- **Result message forked**: `buildResultSummary` / `buildResultMessage` in
  When `done < total`, the first sentence is "Unfinished: completed d/t, N items remaining", and the responsibility list is changed to
  "[Unfinished, delivery prohibited]" + resume action; "Give final reply" will appear only if All done.
- **toolSeparation of copywriting**: three calibers of dispatch render - "already started, not yet completed" / "Unfinished:
  completed d/t, N items remaining" / "Completed: completed d/t"; the schema adds `complete` and
  `remaining`; tool description states that `complete=false` must be continued.
- **prompt hard rules**: `PROMPT_SECTION` Added Articles 5 and 6: The only criterion for completion is All done;
  `ok:true` is not equal to completion; `present` is prohibited when it is not completed, "completed/final version/delivered" is prohibited,
  Final replies are prohibited and must be continued first; if there are any obstacles, the reply must begin with "Unfinished: N items remaining."
- **Round ending gate**: `src/runtime.ts` Added `onTurnStopping`, in the official
  Check this sessionplan in `agent/turn-stopping` (serial, await before boundary submission): there is still
  When the item is not completed, first wait for the running dispatch, and then use `agent.steer()` injection "plan is not finished, this round
  "Not Off" and attached with the running command; up to 2 times per round, all done/Cancel/non-task round will be released directly.

### test

- Added `tests/workplan-turn-stop-gate.test.ts` (6 items): Summary/result messages are not completed with
  Forking at completion, ending instruction copy, steward interception and upper limit, all done/Cancel/not released in this round,
  While dispatch is still running in the background, wait for the result before making a decision.
- `npm test` → **215 tests

### upgrade

```bash
dsh plugin --profile web add dsh-workplan@1.8.7
```

plugin is loaded when `dsh web` starts. **After the upgrade, restart is required once for `dsh web` to take effect** (restart will interrupt the current
running session).

---

## 1.8.6 — 2026-10-30

**Fix: "evidence is on the disk but not recognized" when subagent is interrupted, and "to be run" is disguised as "stuck". **

> In the accident (2026-10-30 21:34:54, ETF plan `wp-008107ca...`), subagent of T6 is writing
> The 38,140-byte product is interrupted (`turn/end` is denoted as `aborted`, `reason.kind = "user"`).
> plan determines it as blocked, and cascades T7–T12 and six downstream into blocked; main agent can only be blocked by itself
> Check item by item that "the document is actually on the disk." There is another point in the same round: all pending when `ready` is empty
> Rewritten as blocked, budget pauses and true failures look exactly the same on the card.

### Repair

- **D5 interrupts should also be kept evidence**: Added `probeInterruptedEvidence()`, and when interrupting, put the "declared product"
  The `artifacts` / `missingArtifacts` of the step are written to the union of the files checked on disk (no longer just
  Enter the error string); the status is still `blocked`, and the judgment is not relaxed.
- **D5 is no longer connected downstream**: `dispatchPlan` uses `interruptedIds` to remember the interrupted steps when cascading
  Skip them and write in `errors` "Interrupted but the product has been checked and not automatically cascaded downstream; please change the judgment based on the facts
  Or keep running."
- **D8 no longer writes pending as blocked**: Added `describePendingCause()`, according to upstream status,
  The reasons for missing products and legacy receipt are given respectively; at the end of this round, pending remains pending and the stage is
  `paused` (when there is no true failure item) is no longer overridden to `blocked`.

### test

- 4 new items added: interruption writes `artifacts`/`missingArtifacts`, downstream stays `pending`, and the stage is
  `blocked` (when there is a failure item), when the upstream product is missing downstream `pending` + phase `paused`, all completed
  Don’t write too much explanation copy.
- `npm test` → **209 tests

### upgrade

```bash
dsh plugin --profile web add dsh-workplan@1.8.6
```

plugin is loaded when `dsh web` starts. **After the upgrade, restart is required once for `dsh web` to take effect** (restart will interrupt the current
running session).

---

## 1.8.4 — 2026-10-30

**Fixed: "task progress" in the left column has "Ended" and "In Progress" at the same time. **

> Phenomenon (user screenshot, 2026-10-30 20:06:33, session `session-b83e4a75-...`):
> The same card is in the "Ended" group, and the logo says "Ended, can continue · In progress",
> Step 4 also says "doing"; and the text of session has already given the result. The same card also gives two degrees of completion
> (Counting 73% / Weighting 80%), and promises "resumable running" but does not provide a method to continue running.

### root cause

The result of plan is settled by asynchronous dispatch, **dispatch can cross the end of host round** (`turn/end` in the accident
At 19:58:39, dispatch continued to run to 20:22:50). `serialisePlan` determines "whether this round is over"
Only the last `turn/start|turn/end` event is looked at, and plugin's own survival signal is not looked at.
`record.dispatchPromise`, so "end of round" was regarded as "nothing is running", and phase was rewritten as
`ended`, while the status of subtask is still `in_progress` - from now on, the two sentences are separate.

There are three secondary contradictions in the same place: the client `planPhaseOf` overwrites the server phase with count; `resumeHint`
Only give instructions when `phase === 'blocked'` (the logo promises `ended` to continue running); Expand page uses
`stats.progress` (weighted) while grouping/ringing uses count percentage.

### Repair

- **Live facts take priority**: `serialisePlan` reads first `record.dispatchPromise`; when there is live dispatch
  Do not enter `ended`, and deliver `running` with the load (`src/runtime.ts`).
- **convergence residual item**: When the round is really over and there is no live distribution, the remaining `in_progress` will be changed to a new sentence
  `blocked` is accompanied by the explanation "This step is not completed at the end of this round...you can continue running" - only the issued copy is changed,
  The record of memory does not move, and the continued run continues from the same place (`settleStaleInflight`).
- **Uniform caliber**: The Expand page and the group/ring use the same counting percentage, and the "weighted" numbers are no longer juxtaposed.
- **The commitment is consistent with the operation**: `ended`/`paused` and when the original phase can be continued, a continue command is also given.
- **New invariant I11**: When `phase=ended` and there is still `in_progress`, the self-test will be red.
- **regressiontest**: Added `tests/ended-live-dispatch.test.ts` (6 examples, including playback path and
  "convergence does not change memory records"), `tests/client-resume-hint.test.ts` added 2 examples (logo and
  The continuation instructions must be established at the same time; when payload says "still running", the interface must not Show "has ended").

### upgrade

```bash
dsh plugin --profile web add dsh-workplan@1.8.4
```

plugin is loaded when `dsh web` starts. **After the upgrade, restart is required once for `dsh web` to take effect** (restart will be interrupted
running session). Historical data plan does not require data correction: panel can be recalculated according to the new rules. In the old records
The combination of "Ended + In Progress" will no longer be rendered.

### Known limitations

- "Ended" only means "no activity", but does not mean that the plan is completed; unfinished items will still go to "Ended"
  Grouping and marking the number of blocks is intentional: the user needs to see that "the round is over, but the work is not done."
- The dispatch survival signal is only valid within the same process. When a process is killed during dispatch, it will not be left in the record.
  `dispatchPromise`, at this time, the convergence according to "End of Round + Residual in_progress" is blocked.

---

## 1.8.3 — 2026-10-30

**documentation version: Change the first sentence of the home page to the wording selected by the user. Don't change the code. **

> The first sentence on the home page is set as: **"ISO/IEC 15408:2026 Full set of security evidence, 5 commands to verify by yourself; install one command, zero third party runtimedependency."**
> There is still no certificate, and it still does not write "passed/fully satisfied" - the reason is in the next section "Why dare to use ISO/IEC 15408 as a selling point", one sentence can be self-certified.

### upgrade

```bash
dsh plugin --profile web add dsh-workplan@1.8.3
```

---

## 1.8.2 — 2026-10-30

**documentation version: Put the two selling points in the first sentence of the home page, and delete the layout on the first screen. Do not change the runtime code. **

> The feedback is very direct: after reading the homepage of repository, I still don’t know what the selling point is, and it talks too much. This version only uses documentation:
> The first sentence points out two selling points at the same time, and the first screen is "one slogan + one positioning + three key points".
> All long explanations are moved down or collapse. The technical conclusions, compliance stance, and test quantities remain unchanged.

### Change (documentation)

- `README.md` / `README.md`: **The first sentence** is two selling points - ①Safe evidence press ISO/IEC 15408:2026 (CC)
  It is public and can be checked by yourself (it is stated that there is no certificate, and it does not claim to be "passed"); ②install only needs one command, and there is no third party runtimedependency.
- The first screen has been reduced from "badge + two paragraphs of quotation + long paragraph of standard science popularization" to less than 5 lines; the explanation of CC's tripartite division of labor has been changed from 4 long bullet points to 1 paragraph.
- `1.5.0 changed something` / `1.4.3 changed something` Two sections collapse entered `<details>`, defaultCollapse, and not a word of the content was deleted.
- The calculated readiness statement is unified as "EAL1 of 14 items: 10 Ready / 3 Parts / 1 External Lab".

### test

- `npm run verify`: 188 tests

### upgrade

```bash
dsh plugin --profile web add dsh-workplan@1.8.2
```

---

## 1.8.1 — 2026-10-30

**Patch version: Change the three places in v1.8.0 that "documentation says more than code" to be consistent, and add a real method restriction. **

> After v1.8.0 was released, we conducted an independent review and found that documentation had three inconsistencies with the implementation. Saying the wrong thing about safety documentation is worse than not writing documentation at all.
> Therefore, the patch version correction is issued separately, and the correction process itself is also written into the repair record of `docs/cc/CC-2026-ASSESSMENT.md` (D-05/D-06/D-07).
> This version has **no** new claims on security features, nor has it changed its stance on CC: there is still no certificate, and it still does not claim to be "passed".

### Correction (documentation aligns with implementation)

- `SECURITY.md`, `docs/cc/SECURITY-TARGET.md`: Previously, the chart library routing was called "same authentication", but actually the routing has never been called
  `connection.requestRejection`. Now change it to a clear statement: `/dsh-workplan/vendor/chart.umd.js` is a **public static resource**
  (Chart.js 4.6.1, MIT, MIT fixed with the package, do not contain session data), only answer GET/HEAD, no authentication; with data
  `/dsh-workplan/plans` is used for authentication. The difference between the two is clearly written in documentation and is no longer ambiguous.
- `docs/cc/SECURITY-TARGET.md`: It was previously said that the self-test covers "authentication branch, method restrictions, response truncation", the actual `route()`
  401/403, 405, 2.5 MB Truncate branch** without** by branch use case. Now instead list the covered items truthfully and register the gap as
  Declared gap of ST §9 (supplementary testing requires constructing DSH `connection` stub).
- `docs/cc/CC-2026-ASSESSMENT.md`: `ASE_CCL.1` in the EAL1 matrix is changed from ✅ to 🟡 (ST writes it himself
  "Conformance claim: NONE", contradicting "Conformance claim is ready"), the total readiness level was changed from 11 items to **10 items**.
- `README.md` / `README.md`
- `docs/cc/CC-2026-ASSESSMENT.md`: Added "version time difference reminder" and gap N-07 - ISO/IEC 15408:2026 is the current international standard,
  However, as of 2026, JISEC / NASK / EU CC certification will still be accepted **CC:2022 Release 1**, and the real evaluation will be accepted first according to the 2022 version.

### Change (implementation)

- `src/host.ts`: The chart library routing adds method restrictions - non-GET/HEAD returns `405` with `allow: GET, HEAD`; HEAD returns a header without a response body.
  The path remains constant (not spliced by request URL), and no writes, subprocesses, or outbound requests are introduced.

### test

- Added 1 new item: `tests/security-headers.test.ts` asserts that the 405 and method restrictions of graph routing exist to prevent documentation and implementation from drifting again.
- `npm run verify` → **188 tests / 188 pass / 0 fail**。

## 1.8.0 — 2026-10-30

**This time release only does one thing: turn "security" from an adjective into a verifiable evidence chain - publish self-assessment materials according to the structure of ISO/IEC 15408:2026 (CC), and fill in two implementation gaps. **

> Clear statement: **This plugin does not have a CC certificate, nor has it passed any laboratory evaluation. ** We do not claim to "fully satisfy ISO/IEC 15408".
> What we disclose is materials organized according to a standard structure, rerunable test, and clearly stated boundaries. See `docs/cc/CC-2026-ASSESSMENT.md` for details.

### New (standard material)

- `docs/cc/CC-2026-ASSESSMENT.md`: press ISO/IEC 15408-3:2026 Guaranteed classes (ASE/ADV/AGD/ALC/ATE/AVA/ACO/AMA) are determined class by class,
  And gives the **EAL1 readiness matrix** (14 items: 11 items are ready, 2 items are partially available, 1 item is completely dependent on external laboratories) and a list of unfixed gaps.
- `docs/cc/SECURITY-TARGET.md`: Draft security goals written according to the ASE family structure (INT/CCL/SPD/OBJ/ECD/REQ/TSS),
  Contains 7 threats, 3 assumptions, 3 organizational strategies, 5 functional requirement families, a total of 8 component, and mapping from item to implementation.
  The first line explicitly declares **"Conformance claim: NONE"**.
- `docs/cc/AVA-VULNERABILITY-ANALYSIS.md`: Exhaustive attack surface (2 read-only routing + 4 models tool + 1 package file),
  Threats → Countermeasures → Residual risk table, 8 items identified defect (5 items fixed in this version, 3 items stated reasons for acceptance).
- `docs/SBOM.md`: Software bill of materials. runtime **0** dependency, 6 development dependency (including transfer), 1 included third-party file
  （Chart.js 4.6.1，MIT，sha256 `338399fb…f67fbf`）。
- `SECURITY.md`: Private vulnerability reporting channel, response time limit, attack surface summary, deployment recommendations, and
  **5 "statements we don't make/claim"** (no CC certificate, not multi-tenant, no replacement for DSH authentication, etc.).

### Change (implementation)

- `src/runtime.ts`: Added frozen constant `HARDENING_HEADERS` (`x-content-type-options: nosniff`,
  `referrer-policy: no-referrer`) and `applyHardeningHeaders(res)` are applied uniformly at the `route()` entrance.
- `src/host.ts`: The chart static file routing also calls `applyHardeningHeaders` to avoid inconsistency in the policies of the two routes.
- `package.json`: `files` adds `SECURITY.md` and `docs` so that compliance materials can be viewed in the npm package.

### test

- Added `tests/security-headers.test.ts` (4 items): assertion response header constant value, write behavior,
  Remain silent for objects without `setHeader`, and both routing indeed call the reinforcement assistant.
- `npm run verify`: **187 tests

### upgradeInstructions

- No destructive changes, no new runtimedependency; `dsh plugin --profile web add dsh-workplan@1.8.0` is enough.
- If you deploy behind a reverse proxy, please still press `SECURITY.md` §6 to add TLS and authentication yourself - this plugin does not come with it.

## 1.7.1 — 2026-10-30

**Fix: 1.7.0 could not be activated on the host (the entire plugin was skipped). **

Phenomenon: After upgrading to 1.7.0 and restart DSH Web, the terminal appears

```
dsh: warning: 1 entry did not activate
dsh-workplan-plugin: JsonSchemaError: unsupported JSON schema:
  schema.properties.elapsedMs.type must be a single type string (type arrays are not supported)
```

The result is that task progresspanel and four tool**All disappear** - it is not that the function is degraded, but that the plugin entry throws an error and is skipped when activating phase.

Root cause: `statusToolOutputSchema()` uses `type: ['number', 'null']` to express "nullable time consumption", and the host's
`assertSupportedJsonSchema` only accepts **single type string**; the same `progress` of `dsh_workplan_update`
Also used `minimum` / `maximum` which is not supported by host subset.

Fix:

- `elapsedMs` is changed to `oneOf: [{ type: 'number' }, { type: 'null' }]`;
- `progress` removes `minimum` / `maximum`, and writes the range into `description`;
- The output schema of `cancel` is extracted as `cancelToolOutputSchema()`, which accepts the same set of checks as the other schemas;
- Added `tests/workplan-host-schema.test.ts`: recursively check the `parameters` and All tool according to the host subset rules
  `output.schema`, and lock "nullable scalars can only be expressed through `oneOf`, and cannot be written into type arrays";
- In addition, use the real `assertSupportedJsonSchema` of host to run each of the 4 tool (for verification during the development period, do not enter testdependency).

Verification: `npm test` 183 passed, `npm run check` passed, and all four tool schemas passed host verification.

## 1.7.0 — 2026-10-30

**"Collaboration Contract" version: Let main agent and each department share the same fact throughout the process. **

Collaboration by 1.6.0 review ([docs/review-collaboration-20261030.md](docs/review-collaboration-20261030.md), 17 items breakpoint C1–C17)
The same root cause was exposed: there was no verifiable contract between department and main agent sent out**. During dispatch main agent is completely blind;
subagent will be considered complete if it returns any non-empty text; dependency only looks at the status but not the product; the change of judgment of main agent will be overwritten by the settlement of subagent.
I can't survive even onceRefresh. This version condenses "who is doing what, why is it considered completed, and who is the basis for changing the judgment" into the only judgment table in the code.

### New

- **Structured Result Contract** (`src/plan.ts#adjudicateResult`, `#parseEvidenceBlock`): subagent Posted at the end of the output
  `blockedReason` / `acceptance[]` / `artifacts[]` / `needs[]`.
  Eight situations are written in `adjudicateResult`: `blocked` / `partial` → blocked; any acceptance `fail` → blocked (`failed`);
  Full `pass` → complete (`structured`); with `unverified` → complete but marked with `unverified`; no block but first line `BLOCKED:` → old format blocked;
  Bad block → blocked (`unparsable`). Only `structured` can be accepted directly, and the rest are listed item by item in the "acceptance Verification" section of the result message and handed over to main agent for review.
- **Asynchronous dispatch and read-only observation**: `dsh_workplan_dispatch` added `mode: "wait" | "async"` (default `wait`). `async` returns immediately
  `running: true` and real-time status, durable result message will be automatically written at the end of this round; add read-only tool `dsh_workplan_status`,
  You can reconstruct plan from session records, Refresh or after restarting, you can also answer "Where did you do it?" `wait` will **join** when encountering dispatch in progress (`joined: true`)
  And return the complete result instead of just `alreadyRunning: true`.
- **Write protection**: `dsh_workplan_update` added `expectedRevision` and `force`. Writes based on old snapshot return `STALE_WRITE`;
  The judgment changed during the execution of plan and subtask during the operation return `TASK_RUNNING` (only overridden by `force: true` and recorded as manual change). increment on each write
  `revision`, manually change the judgment to the durable `workplan-update` message, and it will still take effect after refreshing.
- **Product gate**: The `file` products declared by subagent are verified one by one during settlement, and the missing ones are recorded in `missingArtifacts`; dependency and its downstream are not unlocked.
  The blocked copywriter names upstream `T1 "Title"`, reasons and missing files. Available `artifactGate: false` Off (troubleshooting/old plan replay).
- **Conveyed across department brief and needs**: subagent prompt brings "brother department progress" (who, what, what is produced, completed summary),
  And it is clear that "if you need cooperation, please write needs, and it will be conveyed by main agent"; the result message adds a "Cross department to be conveyed" section, and the requirements are processed one by one.
- **retry Feedback**: retry only occurs once and the rule is OK - hard timeout/abort/budget is not reached, it is stalled or incomplete and the remaining time is enough;
  The second attempt of prompt brought the `code` and reason from the first time, and no longer hit the same wall again.
- **Time budget estimate**: The planner must write `estimateMinutes` for each subtask, and the plan card prompts whether the budget for this round is sufficient.

### Correction

- The output of subagent is no longer truncated twice: the background is changed from "sampling at planned time and truncated to 5000 words" to the 7000 words of `recentConversation` before dispatch.
  `buildChildPrompt` uses input parameters directly.
- The blocked copy of dependency was changed from "dependency is not completed or upstream is blocked" to include the title, reason and missing product of upstream.
- Structured evidence block parsing failures are no longer done by default, but explicitly `blocked/unparsable`.

### Compatibility and migration

- The old session does not need to be migrated: the old results without structured blocks are read as "completed but not verified" by `legacy`, and the result message will prompt main agent for review;
  `strict: false` retains the judgment of 1.6.0 for old plan playback.
- `update` The original parameters and semantics remain unchanged, and the new parameter All is optional.
- `PLAN_VERSION` remains 1; old plan messages can be played back unchanged.

### documentation

- Added [collaboration contract ](docs/collaboration.md) (role, data contract, state machine, failure recovery, writer ownership) and
  [departmentResponsibility and handover agreement](docs/departments.md); Added [RELEASING.md](RELEASING.md) release list;
  Update Chinese and English README to 1.7.0 and remove the outdated test digital hardcoding.

### acceptance

- `npm test` 179 use cases are all green; 7 new test files are added, covering evidence contract, dispatchmode, write protection, product gate,
  Across department brief, retry refeeding and host tool schema; `npm run check` passed.
- The originally planned 1.6.1 (pure documentation repair) has been incorporated into this version and will no longer be issued separately.

## 1.6.0 — 2026-10-29

**"session terminated"convergence version**. The user circled `session-7129faea-d4bd-4ed5-a081-769496e07ceb` in the screenshot:
This round of conversation has ended long ago (nothing is running), the group in the red circle of panel still says **"In Progress"**, and the card is still stuck
"When the budget is exhausted, you can continue running." This time, **hostsession life cycle** becomes the only source of truth about "whether it is running or not", and
This conclusion completes the new independent phase `ended` / independent group "Ended", and also fixes the problem of counting failed writes as completed on the playback path.
The second fighting point.

### Accidents and root causes

Key facts from the incident session (from session log replay):

1. plugin** only subscribes to `agent/pre-step`** (`src/host.ts:286`), `turn/end`, `session/event`,
   `session/disposed` consumes none → **session ends this matter and is not visible to plugin**;
2. planphase is only written by "dispatch action" (`executing` / `paused` / `blocked`...), after dispatch ends
   There is no code to change it back, so phase permanently stops at the value written by the last dispatch;
3. The only safety net that exists only covers one situation: **never dispatch** and `pending` exceeds 10 minutes before the decision is changed to `cancelled`
   (`STALE_PENDING_MS` branch of `src/runtime.ts`), completely invalid for "distributed, session ended";
4. The client puts everything phase** except done into the "in progress" group
   `blocked` / `pending` /
   `executing` / `degraded` All is displayed as "in progress";
5. The playback path `reconstructFromSession` sees `dsh_workplan_update` and calls `applyStatus`.
   **Ignore `message.isError`** of host `tool/result` → A failed write in this session is recorded as completed
   (panelShow 7/12, actual completion 6/12), there was another "data source fight" before and after the refresh.

Conclusion: This is **plugindefect**, not upstream missing - host side `turn/start` / `turn/end` (inclusive
The `user` / `parent` / `hook` / `disposed`) events of `aborted.reason.kind` are complete and have been placed.

### Change

- **`src/runtime.ts`**
  - Add and export `sessionTurnState(session)`: scan the last 200 entries from the end of session log forward
    (`TURN_BOUNDARY_SCAN`), encounter `turn/start` first ⇒ This round is still open, encounter `turn/end` first ⇒
    Ended and brought out `reason.kind` and `aborted` sub-reasons; cannot scan ⇒ `unknown` (**never guess**).
    Read logs instead of adding event subscriptions: logs are both real-time facts and playback facts, and real-time and refreshed facts must come from the same source.
  - `serialisePlan()` (the only outlet shared by real-time and playback) after the existing expired `pending` has been cleared,
    Before invariant self-check convergence: `planPhase` is not `done` / `cancelled` and the round has ended ⇒
    phase was changed to `ended`, and the original phase was written into `suspendedPhase`, with `endReason` /
    `endReasonDetail`
  - **`turn/end` is not equal to "Cancel" or "complete"**: You can continue running at any time after the end of the round, so just put
    "Nothing is running" is expressed and does not move `record.phase` - the user says "continue" and the log appears
    After the new `turn/start`, the next copy of payload will naturally return to the original dispatchphase, without reverse migration logic.
  - Playback is changed to **Register first, finalize later**: `tool/call` only remembers `callId → parameter` and waits for matching
    `tool/result` will be accepted only when it arrives; `message.isError === true` will be discarded, and it will not be adopted if there is no result.
    (Conservatism takes precedence over optimism). Late results across plans are rejected by `planId` and do not pollute new plan.
- **`src/client.ts`**
  - Added phase `ended` (Chinese "ended, can continue" / English "Ended (resumable)") and ** the third independent group
    "Ended"**, the position is between "In Progress" and "Completed"; groups, group head counts, and card capsules continue to be shared
    `planPhaseOf` Single conclusion.
  - Added `phaseLabel()`: two-part logo expression "final state + original phase" (such as
    "It has ended, you can continue running · The budget has been exhausted, you can continue running" "It has ended, you can continue running · Stuck"),
    No more words are used to imply that it is still running, and the key message of "where to stop" is not lost.
  - The "Ended" group retains the "Needs Processing" corner mark (determined using the `suspendedPhase` issued by the backend),
    The group header is sorted by `endedAt` (most recently ended first); "Completed" group defaultCollapse when there are ongoing/ended plans.
  - The chart caliber was subsequently renamed: the ring chart is "Unfinished/Completed", the column chart is "Completion of Unfinished Plans",
    The completed but unfinished plan are also counted as "unfinished".
  - New `.dsh-wp-group--ended` styles: gray dot, **no pulse** - "nothing is running" does not allow animation expression.
- **version**: `1.5.2 → 1.6.0` (minor). The new fields in payload and the new groups in the client are backward compatible externally.
  Extension** rather than pure bugfix: when the old client reads the new payload, it will only ignore the `ended` related fields and regard plan as `pending`.
  It will not crash, but you can't see "Ended", so it is recommended to synchronize upgrade.

### test (17 new entries, All can be run again)

- `tests/session-end-convergence.test.ts` (12 items, backend/payload level): normal end, abnormal interruption
  (`aborted/user`), process-level interrupt (`aborted/disposed`), **running without misjudgment**, all completed or not
  `done` and no invariant violations, say "continue" after the end, phase rollback, Refresh idempotent, double session isolation,
  The upper limit of the scan returns `unknown`, and playback only accepts successful writes (isError/no result/success tri-state).
- `tests/ended-group.test.ts` (5 items, rendering level): `ended` plan only enters the "Ended" group, and the group name no longer appears
  "In progress", the logo is two-stage, the stuck plan still reports "needs processing", the empty group is not rendered when there is no `ended`,
  "Completed" group collapse rule.

```
npm test   # 137 tests / 137 pass / 0 fail
```

### Verification method (anyone can rerun)

```bash
# 1) Complete regression (including 17 new use cases this time)
cd plugins/dsh-workplan && npm test
# 2) Only run the two new use case files this time
node --test dist-tests/tests/session-end-convergence.test.js dist-tests/tests/ended-group.test.js
# 3) panelacceptance (manual): Open a "ended, unfinished" session,
# task progresspanel It should be placed in the "Ended" group, and the logo should read "Ended, can continue...";
# After saying "Continue", the same card should return to "In Progress".
```

### Compatible with upgrade

- Users who have installed 1.5.x: After upgrading, the Refresh page is ready, and the "Ended" group is takes effect immediately;
- If panel is still "in progress" after upgrading to Show: first confirm that hostversion has placed `turn/end` (1.6.0 dependency it,
  When the order is not placed, the original judgment will be maintained instead of a misjudgment), and then confirm that the browser has loaded the new `client.js`.

## 1.5.2 — 2026-10-29

**Unified version of "Completion Semantics"**. The user took a screenshot and circled a plan card with `14/14` All completed and a circular progress of `100%`.
The status capsule on the right says "Finishing", and this card is still in the "In Progress" group. This time, **progress** and **status**
Convergence to the same source of fact, and eliminate 8 types of contradictions with the same root cause in the state matrix.

### Accidents and root causes

The screenshot session is `session-c3852c31-f6cd-4fc5-8cff-d8a3932e9feb`. Event playback Show:

1. The last dispatch ended when the budget was exhausted, and the result message was `12/14 done, phase: paused`;
2. After that, main agent directly calls `dsh_workplan_update` and marks the remaining `T13` and `T14` as done
   (Two tool calls in session, `seq 263` / `seq 269`), **no more dispatch rounds**;
3. `updateStatus` uses `planPhase(statuses)` to recalculate phase, while `planPhase` uses
   "Whether the result message has been placed (`resultSeen`)" is the final state gate → it will still return to `integrating` after all is completed;
4. The result message is only written at the end of the dispatch round, taking the path of the update tool will never write it,
   So the phase permanently stops at `integrating`, and `stats.progress` is already `100`;
5. `serialisePlan` gives priority to `record.phase` in memory, and plays back `reconstructFromSession`
   Use `resultSeen = true` to recalculate `done` - the same record "is finishing before refreshing and has been completed after refreshing";
6. The client also has three independent sets of "whether it is completed" judgments: the circular progress depends on `percent >= 100`,
   "It's all done" looks at `done === total`, and the status capsule looks at `phase'. Each of the three can have their own say.

So it's not a copywriting issue, it's that completion facts have two sources of truth (count vs. side effect gate).

### Change

- **`src/plan.ts`**
  - `planPhase()`: All subtask `done` always returns `done`** and no longer looks at `resultSeen`
    (Parameters reserved for compatibility with existing calls, marked as legacy); `integrating` only for old payloads
    Compatible values exist.
  - Added `reconcilePhase(phase, statuses)`: the final state is only determined by the count; `done` / `integrating`
    `cancelled` / `blocked` / `degraded`
    Keep your respective sources of facts.
  - `deriveAggregates()`: When not all completed, the total progress is capped at 99** (`Math.min(99, raw)`),
    Put an end to "11 done + 1 blocked@95 → overall progress 100".
  - `applyStatus()`: `in_progress`'s `progress` is clamped to `99`, "doing" is not allowed to claim 100%.
  - `aggregateInvariantViolations(snapshot, phase?)`: New
    **I8** (`done === total` must be `phase === 'done'`, bidirectional),
    **I9** (all completed must be 100%, incomplete completion cannot >= 100),
    **I10** (`in_progress` must not `progress >= 100`).
- **`src/runtime.ts`**
  - `serialisePlan()`: `phase` changed to `reconcilePhase(record.phase?? derived value, statuses)`;
    payload comes with a `violations` array to facilitate locating when there is an invariant violation instead of silently Show.
  - `updateStatus()`: changed to `reconcilePhase(record.phase, record.statuses)`
    ——Direct entrance to screenshot contradiction.
  - dispatch Tail: The final state promotion no longer has the side effect of dependency "result message writing", and also uses `reconcilePhase`.
  - Playback `reconstructFromSession()`: unify `reconcilePhase` after paused/cancelled overwriting,
    Ensure the same origin before and after refreshing**.
  - `cancelPlan()`: changed to no-op when plan has been completed (returns `alreadyDone: true`),
    Eliminate "100% + Cancel".
  - Budget reaches the point branch: If everything has been completed at this time, remember `done` instead of `paused` (defensive, unreachable under normal cycles).
- **`src/client.ts`** (self-contained bundle, cannot import `plan.ts`, so the same semantics are replicated on the client)
  - Three unique calculation formulas: `planPercent(done, total)`, `planPhaseOf(rawPhase, counts)`,
    `planWeightedPercent(stats, counts)`; card ring, badge, group, group ring, phase bar,
    Session inline cards, `rank`, `liveBars` All changed them.
  - New copy: `helpWaitActive` (wait until this step is completed before continuing to the next one),
    `helpNoPlan` (no work is scheduled yet), `nowRemaining` ({n} items remain).
- **test**
  - Added `tests/phase-percent-invariant.test.ts` (13 examples): final state semantics, count capping,
    I8/I9 bidirectional, update completes the last item, empty update does not roll back, Cancel has completed plan,
    Client rendering old payload.
  - Added `tests/completion-semantics.test.ts` (8 examples): `in_progress@100` clamping,
    I10, single task will no longer be announced as completed during execution, partial completion "N items left", 0/0 downgrade will not be announced as completed,
    The width of the phase bar is only calculated according to done, the phase card has the same caliber as "now", 0% has not started and is no longer marked as active.
  - Update `tests/plan.test.ts`, `tests/workplan-budget-pause.test.ts`
    "Stop in progress after all is completed" is an assertion of expected value; `tests/derived-counts.test.ts`
    The blocked use case expects 99 instead.
- **version**: `1.5.1 → 1.5.2` (patch, corrects completion semantics, does not add external interface).

### Similar contradiction (from `docs/state-progress-matrix.md`)

| No. | phenomenon | This time |
| --- | --- | --- |
| C1 | 100% + "Finishing" + Stay "In Progress" | Fixed |
| C2 | During execution, it says "There is no next step, this matter has been completed" | Fixed |
| C5 | Partially completed but written "Not started yet" | Fixed |
| C7 | phaseThe article counts blocked as reached (ring 50%, article 100%) | Fixed |
| C8 | Allow `in_progress + 100%` | Fixed |
| C9 | phase line says "working on it", phase card says "not started yet" | Fixed |
| C11 | 0/0 Downgrade plan also said "This matter has been completed" | Fixed |
| C12 | Two mutually exclusive "nows" on the same screen | Fixed |
| C13 | 0% unstarted card labels `data-state="active"` | Fixed |
| C3 | Canceled cards are filtered on the front end and cannot be seen by users (inconsistent with `dsh_workplan_cancel` description copy) | Unchanged: Existing design, `tests/client-render.test.ts` explicitly asserts no rendering; records to be unified with tool description |
| C10 | stale pending is serialized into canceled, and playback returns `pending + stale:true` | Unchanged: Record as next step |
| C14 | `planning` is a dead enumeration | Unchanged: Recorded as cleanup item |

### Verify

- `npm run build` → exit 0；`npm run check`（`tsc --noEmit`）→ exit 0。
- `npm test` → **120/120 passed**, 0 fail (original 99 + new 13 + 8).
- `node scripts/repro-phase-percent-integrating.mjs --expect-fixed` → 7/7 PASS，
  `payload.phase = done`、`stats = { total: 2, done: 2, progress: 100 }`、
  Badge "Completed", `live = done`, `replay = done`, no `violations`.
  (The same script run without parameters will now produce 3 FAIL - this is evidence where the old bug no longer exists and the fix has taken effect.)
- version consistency 7 places: `package.json`, `package-lock.json` two places, `src/host.ts`,
  `lib/host.js`, `dist/host.js`, top of this file, All `1.5.2`.
- This time **restart DSH service** is not available: `lib/*.js` (host side) will not be loaded until the DSH process starts next time;
  `client.js` takes effect with page Refresh.

### release

- Two channels, the same product (2026-10-29 13:22–13:25 +08:00 actual measurement, release completed):
  - git: annotated tag `v1.5.2` → `666b0fe` of `https://github.com/abbaababa/dsh-workplan.git``;
  - npm: `1.5.2` (`dist-tags.latest`) of public registry `https://registry.npmjs.org/dsh-workplan``.
- **Status**:
  - `git push origin main` → `b0e0b76..666b0fe main -> main` (fast forward, exit 0);
  - `git push origin v1.5.2` → `* [new tag]  v1.5.2 -> v1.5.2`（exit 0）；
  - Remote review (`git ls-remote`): `refs/heads/main` = `666b0fee483b...`,
    `refs/tags/v1.5.2` = `155c601c73d7…` → `^{}` = `666b0fee483b…`；
  - `npm publish ./dsh-workplan-1.5.2.tgz --access public --ignore-scripts`
    (First `npm pack` on a clean snapshot of `git worktree add --detach /tmp/dsh-wp-1.5.2 v1.5.2`,
    Then releasethe `.tgz`, 22 files All taken from tag submission) → `+ dsh-workplan@1.5.2` (exit 0);
  - `https://registry.npmjs.org/dsh-workplan/1.5.2` → **HTTP 200**，
    `time['1.5.2']` = `2026-10-29T05:24:48.346Z`（13:24:48 +08:00），`dist-tags.latest` = `1.5.2`；
  - Consumer Perspective: Blank Directory `npm i dsh-workplan@1.5.2` →
    `meta = {"name":"dsh-workplan","version":"1.5.2",...}` (22 files).
- **Check value of release product** (actually measured by registry, consistent with local `.tgz` byte by byte):
  - npm `shasum`（SHA-1）：`2159024d69c05b3aeeefd5e7ff2f208ec05c67a2`
  - npm `integrity`（SHA-512 SRI）：`sha512-sY7UgT09JwfRFe61HKCOCH7wLz0xbdAxyLla3WO8xoyZ/T6Yxb6H/IqRFf9LEX9EsnW7+z4jcHICms6RKPmTzQ==`
  - Local `.tgz` SHA-256: `4482f202d098bbaec35051e54440d0d2be6e0099b6d6606e3c582b88e1aee9fa`
    (269 264 bytes, 888 135 bytes unpacked, 22 files)
- The order of release: first branch, then tag, then npm, to avoid the semi-state release that "the remote end has a tag but npm does not".
- The measured propagation delay of the registry is about 45 seconds (direct connection 404×3 → 200).
- **CI Note**: Tag commit `666b0fe`'s verify run `40823115340` is failure - 20 use cases in
  Canceled by `cancelledByParent` on Node 22 (`Promise resolution is still pending but the event loop
  has already resolved`), which are exactly the same as the push failure reasons of 1.5.1 / 1.5.0 / 1.4.3 (20 each),
  The existing CI defect** has nothing to do with this change and does not affect the product (test is not included). The root cause is that runtime budgets the round/
  After the idle timer `unref` goes off, Node 22 hangs Cancel test while the event loop clears. Already in
  `9f0de34` (only change the two files `tests/`, `git diff v1.5.2 --. ':!tests' ':!docs' ':!scripts'` is empty)
  Use "hold a ref handle during test, `after` hook release" to fix it; the corresponding running `40823694198` will be all green.
- Original text of the command and post-release verification: see `docs/release-record-1.5.2-20261029.md`.

### rollback

- Upgrade a copy of the first four files: `.backups/pre-1.5.2-20261029-125724/`
  （`package.json`、`package-lock.json`、`CHANGELOG.md`、`src/host.ts`）。
- You must re-run `npm run build` after rollback; the running DSH process will not automatically reload `lib/host.js`.

## 1.5.1 — 2026-10-28

**Patch version with the positions of "Read these three sentences first" and "Step-by-step progress" reversed**. The user took a screenshot to circle the two sections in the Expand status plan card.
It is required to swap their layout positions. This time only the rendering order is adjusted, **data, interfaces, styles and existing test assertions have zero changes**.

### Change

- **Expand state panel sequence swap** (`src/client.ts`): Original "Look at these three sentences first (`Guide`) → Downgrade banner →
  Step-by-step progress (`PlanOverview`)" was changed to "Step-by-step progress (`PlanOverview`) → Downgrade banner → Read these three sentences first (`Guide`)".
  The two panelcomponent themselves and their internal logic remain unchanged; `PlanOverview` is still only mounted when the plan card is expanded (`open === true`),
  The collapse state is still not mounted.
- **version**: `1.5.0 → 1.5.1` (patch, only the layout order is exchanged, no new capabilities are added, and the external payload is not changed); `package.json`,
  `package-lock.json` two places, `meta.version` of `src/host.ts` synchronized; `lib/host.js`, `dist/host.js`,
  `client.js` is rebuilt from `npm run build`.

### Verify

- `npm run build` → exit 0；`npm run check` → exit 0。
- `npm test` → **99/99 passes** (0 fail).
- 7 places version consistency check → `[PASS] 7 places version are all 1.5.1` (`package.json`, `package-lock.json` two places,
  `src/host.ts`, `lib/host.js`, `dist/host.js`, `CHANGELOG.md` top).
- Submit `fbe467b` (2026-10-28 22:27:53 +08:00) with annotated tag `v1.5.1`
  (taggerdate 2026-10-28 22:28:51 +08:00) is ready and **exposed release** (see "release" below).
- This time **restart DSH service** is not available; the interface order change in the running instance is triggered by the Refresh page (client bundle hot reloading).

### release

- Two channels, the same product:
  - git: annotated tag `v1.5.1` → `fbe467b` of `https://github.com/abbaababa/dsh-workplan.git``;
  - npm: `1.5.1` (`dist-tags.latest`) of public registry `https://registry.npmjs.org/dsh-workplan``.
- **Status (2026-10-28 22:46–22:50 +08:00 actual measurement, release completed)**:
  - `git push origin refs/heads/main` → `db74d44..fbe467b main -> main` (fast forward, exit 0);
  - `git push origin refs/tags/v1.5.1` → `* [new tag]  v1.5.1 -> v1.5.1`（exit 0）；
  - Remote review (`git ls-remote`, independent network query): `refs/heads/main` = `fbe467b4a632...`,
    `refs/tags/v1.5.1` = `120dc2cb...` → `^{}` = `fbe467b4a632...`, local `ahead/behind` = `0/0`;
  - `npm publish --ignore-scripts` (executed on a clean snapshot of `git worktree add --detach... v1.5.1`)
    → `+ dsh-workplan@1.5.1`（exit 0）；
  - `https://registry.npmjs.org/dsh-workplan/1.5.1` → **HTTP 200**，`time['1.5.1']` =
    `2026-10-28T14:49:36.697Z`（22:49:36 +08:00），`dist-tags.latest` = `1.5.1`；
  - Consumer perspective: Blank directory `npm i dsh-workplan@1.5.1 --prefer-online` → install to 1.5.1
    (22 files, `client.js` 138 195 bytes, `version: '1.5.1'` in `lib/host.js`).
- **Check value of release product** (actually measured by registry, consistent with local `.tgz` byte by byte):
  - npm `shasum`（SHA-1）：`a6f35bd1b3d2630e3a2cf9e9555b58e51b20eaba`
  - npm `integrity`（SHA-512 SRI）：`sha512-AmpYMx55Y0ea2tAc14C4V7t/Pxrho+9nZXZqxz7JtdPYvFRyxS+wzEIUCfATRgq5cogT22lTSf0pEwUYOlgdqw==`
  - Note: The `shasum` of the same content when packaging the original work tree is `ecb39f0...`, and the `shasum` on the clean `git worktree` snapshot is `ecb39f0...`
    `a6f35bd1...`, the difference only comes from the mtime recorded by tar; **The blob hashes of the 22 files are the same as the tag `v1.5.1` one by one**
    (`checked 22 / mismatch 0`, the other 44 repository files not released with the package are correctly excluded according to the `files` whitelist).
    What is actually released is the clean snapshot, so the above two acts shall prevail.
- The order of release: first branch, then tag, then npm, to avoid the semi-state release that "the remote end has a tag but npm does not".
- The registry has about 60–90 seconds propagation delay (22:48:58, 22:49:20 direct connection still 404, 22:49:41 forward 200);
  In this window, `npm i` needs to be added with `--prefer-online` to bypass the local metadata cache.
- Original command text, failed branch, post-release verification and rollback: see `docs/release-record-1.5.1-20261028.md`.

### rollback

- Upgrade a copy of the first four files: `.backups/pre-1.5.1-20261028-221343/`
  （`package.json`、`package-lock.json`、`CHANGELOG.md`、`src/host.ts`）。
- You must re-run `npm run build` after rollback; the running process will not automatically reload `lib/host.js`.
- Pushed (the remote end already has `fbe467b` and `v1.5.1`): `git push origin:refs/tags/v1.5.1` to delete the remote tag,
  `git revert fbe467b` rolls back the commit (do not `push --force` to change the remote `main` history).
- Published to npm: First use `npm deprecate dsh-workplan@1.5.1 "Rollback Instructions"` to guide the user; when deletion is really needed
  `npm unpublish dsh-workplan@1.5.1 --force`——Subject to npm official unpublish policy (cancellable time window,
  "It cannot be undone when there are package dependencies"), check `npm unpublish --help` and npm official documentation before execution.

## 1.5.0 — 2026-10-28

**"Progress must be visible at a glance" graphic version**. 1.4.3 converges numbers into a single source, but plan still only has one row after the card is collapsed
12px gray text (`This plan 0/8 is done` + 54×5px mini bar + `0 stuck`), the width of the mini bar is 0 at 0%, and the track color is the same as
The background color of collapse button is the same as token, which is equivalent to **no picture**; the percentage only exists in the `title` hover prompt; the group header is printed at 0/0
`Not completed 0 / Completed 0 (completion rate no data yet)`. The user pointed out in the screenshot that the three circled areas were "not intuitive, not clear at a glance, and not eye-catching."
The requirement is that "Show must be highlighted through charts and other forms."

### Change (only the display layer is moved, `plan.ts` / `runtime.ts` / `host.ts` logical zero changes)

- **collapse card summary changed to chart** (`src/client.ts`, default view can be read, no need for Expand, no need to hover):
  44px SVG ring + 24px percentage number + `This plan X/Y is done` + a line of "What are you doing now" (stuck priority→Doing→
  All is finished/has not started yet, with the name task) + 8px four-section bar (width divided by number of pieces, `done/active/blocked/pending`) +
  11px status legend (`Done 0 · Doing 1 · Stuck 0 · Not started yet 7`) + 6px phase step bar
  `data-tone` / `data-current`).
- **Added "step-by-step progress" after expansion**: line by line (name, `done/total`, 4px thin bar, status) + weighted overall progress,
  Replace the old plan level progress bar; the collapse state is not mounted to keep the card head compact.
- **0% no longer equals "no picture"**: Four layers of signals exist at the same time - the zero orbit of the ring is bolded to `rgba(100,116,139,.80)` (≈3.14:1,
  `data-zero="true"`), 24px "0%", the entire gray "not started yet" composition bar, dotted line phase slot + current phase stroke;
  0% does not draw the SVG arc to avoid leaving a small dot at the 12 o'clock direction at the end of the round head that can be confused with "completed".
- **Group header closing**: 0% group ring zero track is also bolded (`data-zero="true"`); when 0/0 (no work item) **Delete**
  `Unfinished 0 / Completed 0 (completion rate no data yet)` The whole sentence, only the `—` on the ring and the empty state in the group are retained; 100% group
  (`Incomplete 0 / Completed 3 (Completion rate 100%)`) Leave the entire sentence because that is the conclusion the user wants.
- **Zero new dependency**: Progress All is derived from the existing `session.stats` / `session.stages` / `session.statuses`,
  Pure functioncomponent, no `useEffect`, no timer, no reference to chart.js; `package.json` has no `dependencies`.
  Note that `chart.js@zqx0qzx` and `@kurkle/color@0.3.4` can still be seen in `node_modules` and are marked as extraneous:
  They are the remnants of the `npm prune` change that was not executed after the "remove chart.js dependency" change after 1.4.3, and do not appear in
  `package.json`, does not participate in `npm run build`, runtime chart library comes from `vendor/chart.umd.js` routing.
- **version**: `1.4.3 → 1.5.0` (minor, new user visibility capability); `package.json` / `package-lock.json` two places /
  `meta.version` synchronization of `src/host.ts`, `lib/host.js`, `dist/host.js` generated by `npm run build`.

### Verify

- `npm run check` → exit 0（strict + noImplicitAny）。
- `npm test` → **99/99 passed** (1.4.3 baseline 90 items + new `tests/progress-visual.test.ts` 8 items +
  `tests/version-sync.test.ts` 1 item).
  New use case locking: four visible signals of 0/8, 3/8→38% and the sum of the condition numbers is equal to total, stuck items
  `data-alarm="true"` and phase `data-tone="blocked"`, exactly one of the three phase `data-current="true"`,
  The legend has exactly four items and the order is fixed. The collapse state does not mount the step-by-step panel. Dirty data does not generate NaN/Infinity/undefined and does not exceed 100%.
  Cardhead does not introduce canvas or charting libraries. `version-sync` locks `package.json` = `package-lock.json` in two places =
  `meta.version` of `src/host.ts`, there is no need to change test when upgrading.
- Existing assertions that are synchronously modified: `tests/group-summary.test.ts` (two places `Completion rate has no data` were changed to "Never appear again"),
  `tests/session-collapse.test.ts` (`0 stuck` → legend `stuck 0` + visible `100%`).

### rollback

- The entire tree snapshot before transformation: `.backups/v1.4.3-pre-progress-viz-20261028-133958.tar.gz`
  （SHA-256 `b8ccc0efa7c307160739ffecdb4af44daab44b3a0f0c779c74d9d0783f6993c7`）。
- The intermediate snapshot when the code is completed and the version number has not increased: `.backups/v1.4.3-progress-viz-code-20261028-142153.tar.gz`
  （SHA-256 `c79513f5c0279e3bb291d536fba7a631fa8018e27bc7d4fca500fbabd9e602da`）。
- After recovery, you must run `npm run build` and restart DSH web profile (host loads `lib/host.js` when starting, Refresh browser is not enough).

## 1.4.3 — 2026-10-28

**The radical version of "The same number can only have one source"**. In 1.4.2 and earlier version, there are two sets of truth sources for the same plan number:
Live status list of `record.statuses` and cache on record `record.stats`. cache only **after each batch of subtaskAll is run**
Refresh once, and the header of the board reads cache, phase logo and card details read list, so the same card will appear at the same time
"0 is doing" and "doing"; subtask whose budget has been exhausted and reset to pending still carries the `progress: 100` of the previous round.
So next to the phase of "0/3 Done" there is "Doing", plan progress bar Show 100% and the completion number is 0.

stats / departments`,
There is no second number that can be written bad.

### defect (4 items, All has reproducible evidence)

User report (session `session-91ec3273-...`, screenshot at 19:02): The top summary is "0 doing", while the 3rd step in the plan card has "doing" hanging there.
Replay the same session data to confirm that the difference is **real defect** and not a perception problem:

- **D1 count cache frozen** (root cause): `writeSubtaskStatus()` only writes `record.statuses`, not `record.stats`;
  `record.stats` is only recalculated in the `while(true)` batch loop after the entire batch of subtask has been run. During the batch run, cache has always been the old value.
  `serialisePlan()` reads cache first (`record.stats?? computeStats(statuses)`, and `stats` has been initialized,
  Fallback branch never fires). Actual measurement: The real state is `done 2 / Doing 1 / To be done 0`, cache still reports `done 1 / Doing 0 / To be done 2`,
  Progress bar 33% and real progress 70%.
- **D2 The same message is contradictory**: `stats` in `serialisePlan()` is taken from cache, `departments` but is aggregated on-site by `statuses`.
  `stats.inProgress = 0` coexists with `design.inProgress = 1` in a GET response.
- **D3 reset bypass state machine**: When the budget is exhausted, use the naked object Expand to reset to pending (`progress: item.progress?? 0`),
  Bypasses the accompanying field sanitization of `applyStatus()`, leaving `pending + progress: 100 + childId + startedAt`.
  Associated consequences: The old formula directly averages each `progress` (disregarding status), and 11 out of 12 items are completed and calculated as **100%**.
- **D4 Two semantics for the same failure**: Exception convergencebranch writes blocked as `progress: item.progress?? 0`,
  The remaining 4 blocked write points are written with `progress: 100`.

### Repair

- **Single Derived Source**: `src/plan.ts` Added `StatusEntry / Stats / DepartmentSummary / PlanSnapshot` with
  `normaliseStatuses`、`deriveAggregates`、`derivePlanSnapshot`、`aggregateInvariantViolations`。
  The rules are hard-coded in one place: unknown status is downgraded to pending, pending forces `progress=0` and clears `childId/startedAt/finishedAt`,
  done forced 100, progress weighted done=100, blocked/in_progress=clamp of own progress, pending=0.
- **Delete `record.stats`**: `src/runtime.ts` Remove All write and read points (16 places), `serialisePlan` /
  `buildRoundResult`
  `grep 'record.stats' src/runtime.ts` Now there is only one comment left.
- **State machine closing**: The budget exhaustion reset is changed to item-by-item `applyStatus(..., { status: 'pending', error: 'This round's budget is exhausted, waiting to continue' })`;
  The pending branch of `applyStatus` also clears `progress/startedAt/finishedAt/childId` (retaining the explicitly passed in error).
- **blocked is unified to 100**: the exception convergencebranch is aligned with the remaining write points, and the same failure no longer has two progresses.
- **Build hygiene**: `build` first `rm -rf dist`, `test` first `rm -rf dist-tests`, and add the `clean` script.
  The remnants of the old compilation once caused `npm test` to report `ERR_MODULE_NOT_FOUND... dist-tests/src/state.js` (this time it has been reproduced and repaired in actual testing).
- **Remove runaway artifacts**: subagent legacy `src/state.ts` and `tests/state-machine.test.ts` that are not referenced by any production code
  Moved to `docs/design-proposals/` for reference (it repeats the same semantics as `applyStatus`, and accessing it means recreating the double-truth source);
  `docs/design-derived-counts.reference.ts` After the design is implemented, Delete, `scripts/prove-derived-counts.ts`
  Instead, import `src/plan.ts` directly to avoid "design and implementation are separate."

### Verify

- `npm run check`：exit 0。
- `npm test`: **90 / 90 passed** (79 original + 11 new `tests/derived-counts.test.ts`).
  New use cases include **variation test**: manually `stats.done +1`, `total +1`, `pending -1`, `progress=101`, department `done/total`
  Changed, the invariant checker must report an error - proving that the assertion is valid, rather than restating the current behavior.
- `node --experimental-strip-types scripts/repro-inconsistent-counts.ts --expect-fixed`: **All invariant PASS**
  (Scenario A Top 2 Done / 1 Doing, Card 70% / Doing 1 / To Do 0, Donut 67; Scenario B Pause Item `progress=0`,
  `childId=null`, `stats.progress=0` are consistent with donuts; blocked=0 after scenario C resume).
  The same script for defaultmode (which asserts that the old defect exists) now fails with 12 All - as expected, defect has been eliminated.
- `node --experimental-strip-types scripts/prove-derived-counts.ts`: All 13 assertions passed, including 500 sets of random status sequences.
  Invariants and idempotent checks.

### compatibility

- External payload fields remain unchanged: `statuses`, `stats` (`total/done/blocked/inProgress/pending/progress`),
  `departments` has the same name and synonyms; tool JSON Schema has not been changed.
- The numerical semantics of `stats` may be different from the historical numbers of 1.4.2 after correction (this is exactly the defect fix itself), and old result messages can still be read back.
- `computeStats()` of `src/plan.ts` is reserved as an alias for `derivePlanSnapshot()` (annotated `@deprecated`),
  No changes are required for external callers to obtain correct results.

### rollback

**1.4.3 is the first public release of release** in this project. The earlier 1.0.0–1.4.2 were only developed locally and were not published to npm, nor did they have corresponding git tags.
Therefore, there is no rollback version of 1.4.2 in public repository. If you upgraded from a local development copy, just roll back to the copy before the upgrade:

```bash
npm ci && npm test # Return to the behavior before the upgrade, first confirm that it can still be built and test passes
dsh plugin --profile web add /path/to/the/older/copy
```

Installed running instances require restart DSH (or reload the `web` profile) to use this version of the code.

## 1.4.2 — 2026-10-27

A round of corrections driven by the running state acceptance (real page review after user restart, 7 subtask), all of which are the closures under **reproducible evidence**.

- **The chart text is almost invisible under the light theme (1.14:1)**: `getComputedStyle(document.documentElement)` is used to pick the color, and `--dsw-alias-*` The theme variable is defined by the theme package on `<body>`. `<html>` returns an empty string when it cannot read the custom attribute, so it always returns `#e2e8f0` - only **1.14:1** on white (WCAG requires ≥4.5:1). After reading `document.body`, the actual measurement is **17.43:1 (light)/15.01:1 (deep)**. This is the only functional level defect in this round.
- **Two "completion rate" calibers are fighting**: the chart is calculated based on the **plan number** (1/7 → 14%), the group head summary is calculated based on the **work item** (1/2 → 50%), and the two percentages on the same screen slap each other in the face. Correction: The title of the chart states "the proportion of the number of two types of plan" and "the degree of completion of the ongoing plan (by work item)". The caliber is written into the title, and it is no longer up to the reader to guess.
- **The word "in progress" is self-contradictory**: The group header summary originally read "In progress N", but N is actually "the number of unfinished items" (including those that have not been started), which conflicts with "0 items in progress, 3 items not yet started" in the aria-label of the same button. Changed to **"Uncompleted N / Completed M (Completion rate x%)"**, which is consistent with the three-state detail caliber of aria.
- **The chart text does not change color after switching to theme**: `ink` is only read once at the moment when the chart is created. After switching to the dark theme, the chart text is still the color of the light theme. Use `MutationObserver` instead to monitor the `data-ds-dark-theme` attribute of `body` to rebuild the chart (zero dependency) and switch the text color of theme or Refresh.
- **Automatically Expand (design draft §7.3 completed)**: ① When the last ongoing task is completed, the completed group automatically Expand once; ② When the card that the user is expanding is moved into the completed group, the group automatically Expand. dependency are all Boolean values, and the 4-second polling will not bounce back repeatedly.

- **Small print contrast is not up to standard (2.77 / 2.80:1)**: The 18px statistics and 12px status capsules directly use the brand color, with only 2.80:1 (orange) / 2.77:1 (blue) on the white background, which is lower than WCAG 4.5:1. Change to theme adaptive mixed color `color-mix(in srgb, brand color 70%, main text color)`: light color measured **#b35616 4.93:1 / #0e79a9 4.85:1**, dark color **#f99c5b 7.82:1 / #55beee 7.86:1**, hue is preserved.
- **Dark arc theme invalid**: `--dsh-wp-done-ink` hard-coded `#0284c7`, about 2.4:1 for dark background; change to the same adaptive color.
- **Focus ring 2.66:1**: Use `--dsh-wp-done` for the group header button `:focus-visible`; change it to the main text color (light 18.12 / dark 16.30).
- **The task card cannot be seen on the first screen (completed according to user selection B)**: `GroupCharts` The two cards are about 246px each, the overview block (completion rate ring + each plan progress bar) is also ranked before the two groups, and the first screen is filled with three pieces of content. The current sequence is: 5-cell numerical statistics bar → one line of caliber description → "in progress" group → "completed" group → overview block → two charts. The first screen when opening panel is the task card in progress, and all charts are moved down to behind the two groups.
- **Old Browser Tips**: `color-mix` is not available in Safari <16.2 / Chrome <111. The original writing method will make `--dsh-wp-done-text` an invalid value. Instead, declare the main text color first and then overwrite it with `@supports (color: color-mix(...))`. The old browser only loses the hue but not the readability.
- **host metadata version lag**: `src/host.ts` and `lib/host.js` still write `1.4.1`, inconsistent with 1.4.2 of `package.json`; synchronized to 1.4.2.
- **The bar chart silently swallows the 7th and subsequent plan**: `groups.live.slice(0, 6)` There is no prompt after truncation, and the reader will think that the picture is All. Instead, it is noted below the chart that "there are N more ongoing plan that are not included in the chart" (bilingual in Chinese and English, zero new dependency).
**Verification**: `npm test` **79/79 passed**; `npm run build` has no TS error.

## 1.4.1 — 2026-10-27

"Clear at a glance + exquisite" closing version. The problem of 1.4.0 All is corrected by the **actual measurement evidence** driver of this round.

- liveBarTitle: 1`.
- **Contrast meets standard (WCAG AA)**: The group header count badge was originally 12px white text pressed on the orange/blue hard-coded gradient, actual measurement **2.26–2.80:1 (in progress)/2.14–4.10:1 (completed)**, All failed; group header subtitle tertiary actual measurement 3.56:1 is also not qualified. Change it to "main text color + translucent brand base + 1px inner stroke", and the brand color will only be used as the base and stroke. The measured group header title is **18.15:1 (light)/16.28:1 (dark)**, which is qualified and the main text color is maintained.
- **Group header completion summary**: Added `groupSummary` / `groupSummaryNoRate` and `groupAria` copywriting. The group header gives "In Progress N / Completed M (Completion Rate x%)" in plain text. When the denominator is 0, it outputs "Completion Rate No Data" instead of NaN; screen reading can read out the plan number, number of pieces, completion rate and three-state details. The collapse state is also readable.
- **collapse reserved DOM**: collapse goes `hidden` (boolean true, not empty string) + `--folded` CSS class Hide, card node is not uninstall; `aria-expanded` / `aria-controls` points to the real node.
- **HTML content model correction**: The collapse status group header is `<button>`, the original `<h2>` is illegal when embedded in a button; use `<span role="heading" aria-level="2">` instead, and the documentation outline semantics remain unchanged.
- **Visual refinement** (only add details, do not change the structure): 3px vertical gradient emphasis bar in the left column of the group (position + shape encoding, not unique color), inner shadow and top highlight of the card, group header hover feedback, chart title color block, unified number `tabular-nums`; decorative animation All under `prefers-reduced-motion` Off.

**Verification**: `npm test` **73/73 passed** (6 new cases for T5/T6); `npm run build` has no TS error; see the rendering probe above.

**Unverified**: Real browser visual inspection, narrow sidebar line wrapping, dark mode look and feel - requires restart `dsh web` and then manual confirmation.

## 1.4.0 — 2026-10-27

The sidebar "task progress" can distinguish "in progress/completed" at a glance. (User confirmation standards: strictly two groups; introduction of chart libraries is allowed.)

- **Group**: panel is changed into two groups - "In progress" (orange, orange vertical bar on the left + breathing dot) and "Completed" (blue). The judgment only recognizes `phase === 'done'` as "completed"; `blocked / degraded / paused` as the top and Show "Requires processing N" red badge; `planning / executing / integrating` as the second one; `pending` as the last one. Already Cancelplan continues to not Show (consistent with 1.3.7).
- **Chart**: `chart.js@zqx0qzx` is introduced and distributed with the package as `vendor/chart.umd.js` (MIT, without bundler - this plugin client is handwritten `window.__ModuleLoader__` module factory, without bundler). Newly added "two types of task proportion" ring chart (gradient) and "in-progress plan completion degree" horizontal bar chart, both with numerical values ​​and accessibility labels.
- **collapse** (aligned design draft `docs/status-grouping-ia.md` §6.4 #1/#6): When there are ongoing tasks, the "Completed" group defaultcollapse (the group header can be clicked, `aria-expanded` synchronized, chevron Shape encoding) to avoid historical task taking away visual weight; when there is no ongoing task defaultExpand. The collapse state is only in this component memory. If no preference is written, Refresh will return to default.
- **Downgrade**: When the chart script is not loaded or host is not restarted, the first frame will render the pure CSS two-color proportion bar + legend, and no empty canvas will appear; `prefers-reduced-motion` will use Off animation and pulse.
- **host**: Added read-only routing `/dsh-workplan/vendor/chart.umd.js`（`text/javascript`，1 hourly cache); the remaining routing, tool, and data structures remain unchanged.
- **Compatibility fix**: `GroupCharts` originally used `useRef`, but the React compatibility layer injected by host did not provide this hook. `npm test` actually threw `TypeError: useRef is not a function` (3 rendering cases failed). Changed to "state is ref" (`useState` + callback ref, updated only when the node changes), no longer dependency `useRef`; after the change, `npm test` **67/67 passed**.
- **Unverified**: This version only completes compilation and product verification (`client.js` includes grouping/charts/downgraded marker, `lib/host.js` version is `1.4.0`). **Real interface rendering requires restart `dsh web` and Refresh page to see**. Visual inspection and browser screenshot verification have not yet been done.

## 1.3.7 — 2026-10-26

After the real machine was restarted, it reappeared on the spot, and 1.3.6 was only half repaired.

- **Recurrence**: After restarting, dispatch old plan `wp-8bc5c900` returns `Error: planId does not match the current plan`.
- **Root cause**: 1.3.6 is only rebuilt when "there is no record in memory". However, after restarting, the planner of the next round will immediately generate a new plan, and memory will immediately have another record of plan, so `if (!record?.plan)` is false, and the reconstruction will not run at all, and the planId comparison will fail directly. The empty memory state in the restart window only exists for a few seconds, and actual users will never hit that half.
- **Fixed**: `dispatchTool` now rebuilds when "memory has no record"** or** "the caller named another copy of plan" (dispatch is running during the rebuild but it does not move), press planId to accurately retrieve from the session archive. Name a plan that exists in the archive and should be able to dispatch at any time.
- **Verification**: Added use case "When memory contains another plan, press planId dispatch and the old plan will still be rebuilt and continue running"; `node --test` **67/67 passed**. Replay with real session archive (2677 events): do not pass planId → latest plan `wp-0fd49b2d`, `pending`; pass `wp-8bc5c900` → `paused`, 9 completed / 2 incomplete (T10, T11); pass non-existent planId → `null`.

## 1.3.6 — 2026-10-26

The new defect exposed after the real machine is restarted: **The old plan that was paused before restarting will become unavailable dispatch**.

- Phenomenon (code inference + single test recurrence): `reconstructFromSession` only plays back "the latest plan message". After restarting, a new plan is automatically generated in the next round. At this time, dispatch is paused before dispatch is restarted. The new plan is rebuilt, and `dispatchTool` immediately throws `PLAN_ID_MISMATCH`. There is still unfinished work on the disk, but there is no entry to continue it - another kind of "stuck".
- Fix: `reconstructFromSession(session, targetPlanId?)` now retains a copy of snapshot (status, `resultPhase`, `resumeCount`, Cancelmarker) for each plan, and retrieves it accurately according to `planId` when dispatching; do not pass `planId` The behavior remains unchanged (the latest plan is still taken, and the semantics of the dashboard remain unchanged).
- test: Added the use case "can still dispatch the old plan that was paused before restarting after restarting" (two plan are in session, the memory is empty, dispatch old plan and subtask has been run to be continued). `node --test` **66/66 passed**.

## 1.3.5 — 2026-10-26

Real process (PID 7752, 1.3.4) 11 subtaskdispatch: ** Completed 9, Blocked 0, To be continued 2**, `phase: "paused"`, `resumeAvailable: true`, `errors` There is only one budget description - pause semantics and payload fields are established again in the 1.3.4 real process. In the same round, subtask found two real problems:

- **Call point mutation survival (T4 actual measurement)**: Change `buildRoundResult(record,...)` to `buildRoundResult({...record, phase: undefined },...)`, 65/65 are still all green - all use cases directly adjust the function ontology, and there is no assertion "the result message really appended to the session". Now add the end-to-end assertion: after dispatching the restart reconstruction use case, retrieve the `workplan-result` message from session, assert `phase === 'integrating'` and the key exists. The same mutation now turns the use case red (measured 64 pass / 1 fail).
- **Repair point 1 has not been triggered in the real process (T7 actual measurement)**: The dispatch object in this round is the newly created plan after restart** (built at 20:54:05, process started at 20:48:23), memory is already hot, `if (!record?.plan) reconstructFromSession(...)` branch did not enter at all. The timeline proves that "NO_PLAN was not reported" ≠ "reconstruction takes effect". This fix currently only has the code + single test evidence, which requires "first building plan, then restart, and then dispatch" to verify; the verification action is scheduled for the next round.
- **Fix point 2 Obtained runtimeevidence (T8)**: Replay with real event stream + `lib/runtime.js` actually loaded by the process 20:54:18 dispatch boundary → new plan `phase: pending`, `resumeCount: 0`; feed the same event stream to the control product of "delete reset three lines" → return immediately `phase: paused`, `resumeAvailable: true`. The control group accurately reproduced the old symptoms, indicating that these three lines are load-bearing.
- **documentation fact check (T2)**: `plugins/.backups/dsh-workplan-1.3.4-20261026-2042.tar.gz` file name is written as 20:42, the creation/modification time of the file system record is 20:32:15 (build window 20:32:07), the naming is inconsistent with the actual disk placement time; the content itself is the same byte-for-byte as the current disk tree (`lib/host.js` sha256 `3eea645b...`). Only facts are recorded here and history is not rewritten.

test: 65 cases of All passed, among which one case of "restart reconstruction" added an end-to-end payload assertion.

## 1.3.4 — 2026-10-26

The 11 subtaskdispatch results of the real process (PID 96748, 1.3.3) prove that the three corrections of 1.3.3 All take effect: `phase: "paused"` entered payload, `resumeAvailable: true`, `errors` only one budget description left, ** blocked 0 / completed 9 / To be continued 2**. In the same round of subtask, three new defect were found, and this version has fixed them:

- **After the pause, restart `dsh web`, plan can no longer dispatch**: `dispatchTool` only reads the memory record. After restarting, if the memory is empty, it will directly report `NO_PLAN` "There is currently no plan that can be dispatched" - and the card is still on the interface. The user followed our instructions once and turned the resumable device into a permanently non-renewable device. Before dispatch, `reconstructFromSession` will now reconstruct the record from the session archive and register it back to memory.
- **The suspension of the previous plan will pollute the next plan**: The `resultPhase` of `reconstructFromSession` is not cleared when the new plan message arrives, so the newly created plan in the same session is "budgeted out" before the first dispatch. `resultPhase`/`resultSeen`/`resumeCount`。 is now reset when a new plan arrives
- **The wiring where the result is written is not test**: the mutation test of 1.3.3 (B2: change `phase: record.phase` to `undefined`) survives, 62 test are all green - no use case covers the call point. Now the result message structure is exported `buildRoundResult(record, sessionId, limits)`, and a new use case is added; the same mutation will now make test turn red (tested).

test: Added 3 new cases (results payload must carry phase, new plan does not inherit the pause, dispatch automatically rebuilds plan after restart), all passed **65/65**.

## 1.3.3 — 2026-10-26

The real process (PID 29790, 1.3.2) end-to-end dispatch has proven that "budget reaches the point = suspension rather than failure": 4 of 8 subtasks are completed, 0 are blocked, and the remaining 4 remain pending. panelShow "The budget of this round is exhausted and can be continued", and there is no more cascading blockage. This round of dispatch exposed three more endings: defect:

- **Pause plan is said to be "not resumable"**: `canResumePlan` only recognizes `blocked`, and what is left in the pause is `pending`, so in payload `resumeAvailable: false`, the card prompts "The automatic continuation quota has been exhausted, and main agent needs to take over directly" - contrary to the fact (dispatch can continue after one more time). Now `paused` is also considered resumable, and pausing does not consume the resumption quota (it is a time slice, not rework).
- **The result message does not contain phase, and the pause will be played back as "doing" after refreshing**: The result payload lacks the `phase` field, and `reconstructFromSession` can only guess `executing`. Now the result message is written to this round of `phase`, and it will be played back as it is in `paused` after refreshing.
- **Pause still writes the "total execution timeout" of the killed subtask into the failure list**: panel Although Show is normal, payload `errors` contains `["T4: Total execution timeout", "Total execution timeout",...]`, and the model will read "failure". Now the budget branch will eliminate these timeout lines, leaving only the description "This round of execution budget (N minutes) has arrived...".

test: Added 3 new cases (can continue running after suspension without deducting the quota, result message carries phase back and forth, failure list does not include timeout), all passed **62/62**.

## 1.3.2 — 2026-10-26

The real process (PID 24118, 1.3.1) end-to-end dispatch exposed remaining defect, All from the "plan total budget" path:

- **The 20-minute total budget judged the normal long task as a failure**: T1 actually ran for 840 seconds to complete (1.2.1 will die under the 300-second upper limit), T2 137 seconds, and then the total budget reached the point. The running T3 was recorded as "total execution timeout", the T4–T9 cascade was blocked, and panel again Show "0~2/N Done, N is stuck."
- Fix: The budget is no longer considered failed when the budget is reached - unfinished subtask remains `pending` (completed ones are not rerun), planphase is marked as new `paused`, and the error text states "This round of execution budget (N minutes) has arrived: X/Y has been completed, and the remaining Z items remain unfinished. Repeat dispatch to continue running."
- The output of panel and tool supports `paused`: Chinese "Budget is exhausted, you can continue running" (warn color, not displayed as "stuck"), the phase will still be maintained after refreshing (playback according to the result message).
- Automatic continuation quota 2 → 4: A maximum of 20 minutes is allowed for one run. Slow runs are continued in multiple rounds to avoid the entire run being stuck for 20 minutes.
- Planner constraints: subtask must not write "call dsh_workplan_dispatch / restart or stop dsh web / installupgradeplugin" such actions that only main agent can perform (this round of T3 "execute real dispatch" is not executable for subagent at all and will inevitably fail); a single subtask should be in Done in 10 minutes.
- subagent Tip: Make it clear that "there is no dispatchpermission, restart service is not available". When encountering such steps, it is directly stated that main agent needs to be executed, and empty waiting is prohibited.

## 1.3.1 — 2026-10-26

Let "stuck" become a prompt that you can understand and go through, rather than a dead end.

- The dashboard directly gives continuation guidance on the blocked plan: `Say to main agent "Continue running this plan", it will continue from the blocked point (completed runs will not be repeated)', and the remaining quota of Show (such as "can continue running 2 times").
- When the continuation quota is exhausted, the text is changed to `The automatic continuation quota has been exhausted, and main agent needs to directly take over to complete it', instead of just Show being "stuck".
- **Fix fake Cancel**: plan that has not been dispatched for more than 10 minutes will originally be re-marked as `cancelled`, and `cancelled` can never be continued - an untouched plan will "die" by itself. Now keep `pending`, and only give additional `stale: true` marker, prompting instead of shutting down.
- The payload of `reconstructFromSession` is supplemented with `resumeLimit`, which is consistent with the real-time plan.
- Added `tests/client-resume-hint.test.ts` (3 use cases): there is a quota, the quota is exhausted, and pending will not be mistakenly displayed as Cancel.

## 1.3.0 — 2026-10-26

Systematic fix for stuck issues. All changes correspond to the reproducible "plan stuck" path in 1.2.1 and earlier versions, see `tests/workplan-stuck-recovery.test.ts` for regressiontest.

### Root cause and repair

1. **Fixed 300 second wall clock killing healthy subtask** (Historical evidence: 22 times `subtask T? timeout (300000ms)`).
   - Now separate the "absolute upper limit" and the "no progress window": default has an absolute upper limit of 900 seconds (can configuration 1s–30min), and default has a no progress window of 300 seconds (can configuration 1s–15min).
   - As long as the session log of subagent is still growing, it is not stuck; only when the log stops growing will it be judged wedged.
   - Added `src/watchdog.ts` (`pickTimeoutReason` / `createProgressWatchdog`), the polling interval automatically scales according to the window length.
   - Failure caused by no progress will be automatically reset once (replaced with a new one). When the absolute upper limit is reached, it will not be reset to avoid burning the entire budget.

2. **Zqx1qzx is blocked again and plan is a "false success"** (History of evidence: about 12 dispatches completed 0 subtask).
   - In the past, all subtask were `blocked`, `readySubtasks()` returned empty, the dispatch processor directly `ok: true`, the model thought it was successful, and plan could no longer move.
   - Now `canResumePlan()` / `resetBlockedStatuses()` supports resuming from the blocked point: only the blocked/in-progress subtask will be reset, the completed plan will not be rerun, and each plan can be continued up to 2 times (configuration 0–5 available).
   - When the continuation quota is exhausted, `dsh_workplan_dispatch` returns `ok: false` + clear reason + `hint`, allowing main agent to take over directly instead of repeating dispatch.
   - The plan of Cancel (cancelled) will never be automatically continued.

3. **Cancel cannot be executed** (`plan is being executed, Cancel cannot be`).
   - Now Cancel will abort the running dispatch: `abortedRunning: true`, plan enters `cancelled`, and the result in transit will still be written as durable message.

4. **`dispatchPromise` will always answer already running** after hanging forever.
   - When "plan budget + 120 seconds" has not been returned yet, dispatchtool returns `ok: false`, `stale: true`, and prompts main agent to take over directly, no longer infinite wait-for-success.

5. **`[object Object]` replaces real error** (history evidence: 1 time).
   - Added `describeError()` to uniformly render Error / string / nested object envelope / Envelope text into readable text; `record.errors` and subtask `error` All use it.

6. **The lack of metadata will directly blow up subagent prompt**.
   - `buildChildPrompt()` performs defensive reading of fields such as `taskUnderstanding` / `contradictions` / `method`; previously rebuilt or old files with missing fields will cause each file to fail instantaneously and the entire file to be blocked.

7. **Build product missing copy `watchdog.js`**: After `npm run build`, the lack of new modules in `lib/` will directly cause plugin to fail to load. The build script has been corrected.

8. **No longer write durable result messages after continuing the run**: Resume the run will clear `resultWritten` to ensure that you see the latest results after the Refresh page, not the old blocked snapshot.

### Observability

- The result message adds `resumeCount` / `resumeAvailable`, and directly tells main agent "can be dispatched again (N times remaining)" or "the quota has been exhausted, please take over directly".
- Dashboard payload adds `heartbeatAt`, `resumeCount`, `resumeLimit`, `resumeAvailable`, `dispatchElapsedMs`.
- The rendering text of the dispatch tool will bring up `still executing (has Ns)` and a "next step" prompt in case of failure.

### Available items

| configurationkey | environment variables | default | scope |
| --- | --- | --- | --- |
| `childTimeoutMs` | `DSH_WORKPLAN_CHILD_TIMEOUT_MS` | 900000 | 1000–1800000 |
| `idleTimeoutMs` | `DSH_WORKPLAN_IDLE_TIMEOUT_MS` | 300000 | 1000–900000 |
| `totalTimeoutMs` | `DSH_WORKPLAN_TOTAL_TIMEOUT_MS` | 1200000 | ≥ 60000 |
| `maxResumes` | `DSH_WORKPLAN_MAX_RESUMES` | 2 | 0–5 |

### test

- Added `tests/workplan-stuck-recovery.test.ts` (11 use cases): continuation determination, status reset, result copy, timeout classification, watchdog growth/stagnation, error rendering, end-to-end "stuck→blocked→continue→complete", quota exhausted, executing Cancel, stale dispatch.
- Full `npm test`: 51 use cases All passed.

## 1.2.1 — 2026-10-26

- "Done/Completed" now uses sky blue (`#0ea5e9`); "Doing" uses orange (`#f97316`) across the summary strip, donut, legend, task bars, mini bars, cards, pills and tool-turn accents.
- Other status colors (blocked/pending) are unchanged; no layout, interaction or dependency changes.
- Added a static regression test for the two status color mappings.

## 1.2.0 — 2026-10-26

- Task progress rows in “Progress of each task” are now buttons: one click expands the matching task card and scrolls it into view.
- Task cards expose a stable DOM anchor; scrolling uses `scroll-margin-top` so the fixed header does not cover the title.
- Keyboard users can Tab to a task row and press Enter/Space; focus moves to the expanded card.
- No new dependency; theme tokens and responsive layout are unchanged.

## 1.1.1 — 2026-10-26

- Plan mode no longer skips decomposition. The plugin now generates a plan in plan mode and explicitly defers dispatch until the user leaves plan mode.
- While plan mode is active, only `dsh_workplan_dispatch` is denied, with a clear reason; every other tool stays available, so there is no guard deadlock.
- A plan produced in plan mode is preserved across turns instead of being cancelled before the user can approve it.

# Changelog

## 1.1.0 — 2026-10-26

- Dashboard now shows a fifth `task` cell in the circled summary strip, so the plan count is visible next to work-item and status counts.
- Added a status donut and per-task progress bars (SVG/CSS, no new dependency) for a more visual, less text-heavy overview.
- Added a compact progress bar to each collapsed task card, so progress is visible without expanding.
- Mobile: five-cell strip becomes a readable 2-column grid, with the task cell spanning the full width; the charts stack in one column.
- Version metadata is now `1.1.0` in the plugin manifest and host `meta`.

## 1.0.0

- Initial TypeScript implementation: pre-step task decomposition, real department subagents, durable plan/result messages, `dsh_workplan_update`

### 8. Additional fixes for 3.2.4 (2026-11-23 19:25, found during verification after restarting)

- **replan adds/replaces line-filling `qualityRequirements` transparent transmission (resolving the root problem)**: `src/replan.ts`’s `newSubtask` constructor and `REPLACEMENT_FIELDS` do not contain quality requirements fields, while `src/plan.ts:1457-1458` It stipulates that "new plan after the activation time must fill in the quality requirements, if missing, the `DISPATCH_QUALITY_REQUIREMENTS_MISSING` will be rejected." The two rules superimpose into a deadlock: **Any new row created by replan will be rejected by dispatchgate, and it cannot be filled again by replan - because the constructor does not read this field at all**. The scene is reproduced by the T6 actual measurement of `wp-32bee059`. Repair: Both `add` and `replace` paths receive `qualityRequirements` and are uniformly disinfected by `normalizeQualityRequirements` (remove empty, duplicate, ≤8 items, each item is ≤400 words); `replanner` entry `replanFieldError` adds the same caliber verification; `src/host.ts`’s replan tool schema is in `newSubtask` and `newSubtask` `replacement` exposes this field in two places. If it is missing, do not silently create a false request, but it will still be rejected by the existing gate - "not written" will not be disguised as "written".
- Related diagnostics report: `reports/wp-diagnosis-token-and-expert-stop-20261123.md` (token constitutes actual measurement, expert interruption root cause is located as verify parameter JSON missing root object right curly brace, T4/T5 expert product list, 6 optimization suggestions).

### 9. The second round of additional repairs for 3.2.4 (2026-11-23 19:40, implemented one by one according to the diagnostics report recommendations)

Among the 6 suggestions of diagnostics report `reports/wp-diagnosis-token-and-expert-stop-20261123.md`, the sixth one (replan and qualityRequirements) has been fixed in Section 8, and the remaining executable items are implemented in this section:

- **H1 Write "placed products" into ledger `error`** when H1 terminates abnormally (suggestion 3): Add pure function `failedErrorWithHarvestNote(text, cwd, member)` (`src/runtime.ts`, next to `probeDelegateLandedArtifacts`), at two member settlement points (self_effort Continue settlement, department distributes member settlement) to replace the original naked error copy. defect scene: expertsession ends with error/interruption, ledger only writes "subsession end status error", main agent and the person in charge cannot see that the product has actually been written, and can only rerun the entire layer - paying twice for the same job. The termination notification originally contains `landedRefs`, but no one received it when the person in charge session was released; ledger is the only reliable trace channel. No new fields, no changes to the whitelist, no changes to durable compatibility (still ≤300 words).
- **H2 product root directory simplification** (recommendation 4): departmenttask brief (`buildChildPrompt` of `src/plan.ts`), experttask brief and phase-0 task brief (`src/llm-rules.ts`) uniformly writes the hard convention "product root directory (unique, mandatory): <working directory>/reports/; do not write any sub-repository (such as plugins/...)". defect scene: 8 expert of the same subtask wrote the products separately in `reports/` and `plugins/dsh-workplan/reports/`. The mechanism can be found, but human verification requires flipping back and forth between the two directories, and it is unclear which one is the official product. The root cause is not path resolution, it's that task brief never specifies a unique product root.
- **H3 dispatch soft constraints in batches** (recommendation 5): department lead mandatory process adds a new line "expert has more than 5 people, each batch is ≤5 people". The concurrency bit of host sub-proxy is shared by the entire session tree. Once pushed full, the last member of the team will not be able to get up within the 120-second queuing budget of this round, resulting in the entire round being judged as `CHILD_NOT_COMPLETED`, and no one has settled the completed members (T4/T5 twice on-site).
- **H4 tool parameters JSON discipline and security** (Suggestion 2): expert implementation requires a new parameter - `dsh_workplan_verify`. Parameters only write necessary fields (each ≤200 words, each array ≤20), do not splice long strings, and do not handwrite more than four levels of nesting; if host is used as "parameter JSON" "Illegal" reject, **don't leave it as it is, give the result block directly in the text and submit it (the settlement reads the text evidence block, verify is just a self-test channel). The parser on the host side cannot be changed from plugin. This is the only way to truly stop the loss on the plugin side. defect scene: The verify parameter of session `93fc515d` ends at the 3293rd character, the root object lacks a right curly brace, and the whole round ends with error.
- Suggestion 1 (replace token budget with step budget) **Not done in this round**: It is a new scheduling mechanism that needs to be realigned with host tokenMeter/interruption semantics, and the risk is higher than the benefit of this round; the current situation has been measured in the diagnostics report (number of steps 124 vs 13 ⇒ total token difference 25 times), can be used as the next round of independent design.
- Size impact (`scripts/measure-injection.mjs`): `leaderTaskBook` 7,081 → 7,218, `expertTaskBook` 3,276 → 3,585, `delegate` tool 3,980 (still ≤4,500 cap), `replan` tool 2,044 → 2,327 (new qualityRequirements parameter).

### 10. Step budget (additional implementation of 3.2.4, 2026-11-23 20:10; user specified to continue advancing previously postponed suggestions 1)

- **Positioning**: The actual measurement in the second section of the diagnostics report, the total token is approximately linear with the number of steps (124 steps ⇒ 13.26 million; 13 steps ⇒ 540,000; 95% of the same paragraph conversation is reread repeatedly). The first lever to control money is the number of steps. However, directly adding the "step limit" will conflict with the frozen "expert execution has no total duration, single duration, idle or receipt hard deadline" contract.
- **Implementation (`src/step-budget.ts`, new module)**: settlement-time caliber, **never interrupt the round, never change success to failure**——
  - defaultOn: soft 60 steps / hard 75 steps (`DSH_WORKPLAN_STEP_BUDGET` positive integer n ⇒ soft n/hard ceil(n×1.25); `0|false|off` ⇒ full Off; illegal value ⇒ default);
  - The result is done and the number of steps ≥ soft upper limit ⇒ Only console.warn will leave traces and the status will not change;
  - The result is done and the contact line ⇒ durable ledger message is attached with "number of steps ledger:... N steps in total (soft M/hard K) - settled successfully, leaving only traces for reference in the next round";
  - The result is not done ⇒ failed error. Add "step budget: this session N steps (soft M/hard K, super hard upper limit time mark), has been settled and backed up..." to make the reassignment decision well-founded (same paragraph as the product collection description of 3.2.4);
  - session cannot be obtained ⇒ Count 0 ⇒ No operation (fail-open).
- **Connection point**: Two third-tier member settlements (`src/runtime.ts` self_effort continued settlement + department distributes member settlement); experttask brief adds a transparent notice - the wording is written according to the implementation facts: **There is no point urging, no interruption, and no failure due to the number of steps** during the execution. It only states that "every more one "Read the entire paragraph again", and clearly prohibit cutting the number of steps, skipping verification or submitting the paper in advance to save steps (if the number of steps is not relaxed, the submission will only be returned and redone, which will make it more expensive).
- **Honesty Boundary**: This is not a running kill - plugin cannot safely abort host sub-session (cannot get its abort signal), v1's hard cap only leaves a mark at settlement, not mid-stop. The actual cost control during the operation period still relies on the guidance of "≤5 people per batch" and task brief.
- **test**: Added 8 examples of `tests/step-budget.test.ts` (parsing table, decision boundary, counter afterSeq/countCap/fail-open, failed context splicing, environment variable name anti-drift), all green.

### 11. Build fingerprint coverage All loaded module (fundamental solution, 2026-11-23 20:32)

- **defect**: `LOADED_BUILD` of `src/host.ts` only hashes the handwritten four files (`host.js / runtime.js / plan.js / watchdog.js`). This is exactly the kind of false negative noted by `[1.8.15]` in its own docblock - "the module is loaded and modified, but the fingerprint remains unchanged". After 3.2.4 added `step-budget.js`, the same hole opened again: the `build` value reported by `status` cannot prove "which step-budget bytes were run."
- **Fix**: Changed to **enumerate by directory** all `.js` modules (hash them one by one after sorting). If there is one more, one less, or one changed on the disk, the fingerprint will inevitably change. No longer dependency Someone remembers to maintain the list. Exclude `client.js`: it is a browser-side bundle, the host process is never loaded, and the production layout is located in the package root directory (not dropped with `lib/`) - counting it will cause `dist/` and `lib/` to enumerate different sets, and the fingerprint depends on "where it is loaded from". Only when the enumeration fails (sandbox restrictions, unconventional packaging layout) will it fall back to the key entry list, it will still fail-open, and will never be blocked due to fingerprint counting.
- **coverage**: 22 modules All under `lib/` are hashed (including `step-budget.js`); the current disk recalculation value is `b086d3b822d4bbdf`.
- **regression**: `tests/step-budget.test.ts` Added the 9th example "build fingerprint overwrites All loaded module (including step-budget.js)" - asserts that `src/host.ts` contains `readdirSync(dir)` and `name!== 'client.js'`, and asserts that the `lib/` enumeration set contains `step-budget.js`, `host.js`, `runtime.js`; this will fail if new modules are missed in the future.

### 12. Static priority rearrangement: let prompt, the same expert as department, share the prefix (purely saving money, zero quality changes, 2026-11-23 21:30)

- **defect (actual measurement)**: The first line of each expert's task brief** contains the member's name**, and the second and third lines contain their respective task. The prompt of the 8 experts diverges from the first character. The actual shared prefix of the old layout is only **24 characters** - which means that everyone has to buy the same five-step plan, execution requirements, and reporting specifications at full price every time. And 95% of session token is spent on "the same paragraph is read repeatedly", cache hit is the only way to save money without sacrificing quality.
- **Fix**: `buildDelegateePrompt` and `buildPhaseZeroDelegateePrompt` were changed to **static priority** - static header (department name) → Five steps protocol → Execution requirements → Reporting specifications → [Your division of labor] (member name/person in charge task/your task/working directory/product root/quality requirements/retry briefing/rule summary). **No word of the content has been deleted, only the position has been changed**.
- **Actual income** (8 people with the same name as departmentexpert):
  - experttask brief 4,870 characters, pairwise minimum shared prefix **3,678 characters ≈ 2,164 token (75.5%)**, previously ≈24 characters;
  - phase-0 task brief 1,366 characters, shared prefix **1,137 characters ≈ 669 token (83.2%)**.
  - Meaning: The hittable part of cache changes from "0" to "more than three-quarters", and the prefixes of the same group of experts are exactly the same - the supplier-side prefix cache (OpenAI automatic prefix cache / Anthropic cache_control) has a chance to hit. Hit or miss is still vendor dependent, but shared prefixes are a requirement and are now available.
- **Quality zero changes**: The words have not changed, gate has not changed, the five steps protocol still precedes the execution requirements (`tests/taskbook-static-first.test.ts` 4 examples of gatekeeping: shared prefix ≥3000 characters, the difference must fall within the dynamic segment, the five steps precede the execution requirements, and the key task string has zero loss).
- **By the way**: The prompt of `phases.verification.checks` has been changed from "Only write verified entries" to "Not required - the platform will use top-level acceptance to generate them one by one", encouraging the model to omit this repeated output destined to be rebuilt by the platform (**Do not change** the verification caliber, `tests/token-economy-321.test.ts:220`'s "checks" Can be omitted and should only appear once" gate still passes).
- **Verification**: `npm run check` has no errors; full **1503 passed / 0 failed / 0 Cancel** (+4 = new gatekeeping example); `expertTaskBook` 3,889 characters, `leaderTaskBook` 7,293, `delegate` tool 3,980 (still ≤4,500).


### 13. The third round of additional repairs for 3.2.4 (2026-11-23 21:50, product path double base verification; on-site wp-bb6cee17)

- **defect (onsite)**: T1/T2 has finished writing the product according to task brief, but the settlement reports "Declaration of product missing/does not exist", dependency doorknob 11 downstreamAll blocked into `blocked`, `dispatch` zero dispatch returns "this round budget exhausted", the entire plan seems stuck. The refs in settlement JSON are written as `T1/...`, `t2-closed-20261123/...`, and the real files are in `reports/T1/...`, `reports/t2-closed-20261123/...`.
- **Root cause**: task brief (`buildChildPrompt`, `src/llm-rules.ts` of `src/plan.ts`) forces "the product root directory is unique: `<cwd>/reports/`, and the report path is written relative to this root directory"; and `checkArtifacts` of `src/runtime.ts` / `probeInterruptedArtifacts` / `fingerprintArtifacts` are resolved by only one base of `<cwd>`. The base is inconsistent ⇒ The real product is judged to be missing ⇒ The dependency gate (`runtime.ts:4334/4345`) cascades to block downstream. It's not subagent's writing error, nor is it dependency's gate strategy.
- **Fixed (only changes the parsing, not any gate semantics)**: Added `artifactPathCandidates(ref, cwd)` - the absolute path remains as it is; the relative path first presses the working directory (compatible with old reports), then `<cwd>/reports/` (current contract), reports with `reports/` prefix are stripped of the prefix first to avoid spelling out `reports/reports/...`, and candidates are deduplicated. `checkArtifacts`, `probeInterruptedArtifacts`, and `fingerprintArtifacts` uniformly go through the candidate list, and hits are counted; `resolveArtifactPath` retains single base semantics and is only used by `sharedStateKeysForSubtask` (the outputs/inputs declared by plan are the working directory paths, not subagent In return, the caliber of the lock key remains unchanged to avoid unnecessary serialization).
- **Quality and Cost**: Zero character changes to prompt (no additional input to token); only one more file system detection when the first base misses, no change to the billing surface of token; no new fields, no change to the whitelist, old message playback and `strict:false`/`artifactGate:false` rollback channel are not affected.
- **regression**: Added `tests/workplan-324-artifact-root.test.ts` 6 examples (product root relative path, working directory priority, `reports/` prefix deduplication, absolute path single, text product identification, fingerprint dual base); the detection sequence of `tests/workplan-dependency-artifacts.test.ts` is synchronized to dual base. Full `npm test`: **1509 passed / 0 failed / 0 Cancel**. `lib/` has been rebuilt (`npm run build`), and the host process needs to reload the plug-in to take effect.
- **On-site backfill**: `dsh_workplan_update` has been used to change the registration of `artifacts` of T1/T2 to the real `reports/...` path concatenation `exists:true`, `missingArtifacts:[]`, plan has been restored; remove the temporary symbolic link (`T1`, `t2-closed-20261123`) after the running plan is finished.

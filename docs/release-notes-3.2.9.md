# dsh-workplan 3.2.9 release Description

releaseDate: 2026-11-25

In a word: This version allows plugin to "dismantle sub-agents when it's time to dismantle them, and don't dismantle them randomly when it's time for the master context to think clearly", and accurately deliver the small piece of context that expert really needs to context; at the same time, it turns "which information must be unchanged and which can be compressed" into code rules to reduce repeated payments without losing key numbers and paths.

## 1. Let me make it clear first: this version does not do anything

There is a hard boundary between the 4th item (KV Cache level memory sharing) and the 5th item (soft token compression within the model) proposed by the user: **dsh-workplan is the plugin of DSH. It can only send text requests to the model, and cannot get the KV tensor inside the model, nor can it generate a real soft token. ** DSH's `llm/stream` only provides text/tool call/usage fields. The main loop request is still deep frozen and plugin cannot be rewritten.

Therefore, what this version does for items 4 and 5 is **plugin level equivalent implementation**, not "KV shared/soft token within the model":

- Item 4 = Structured Latent Brief (select memory according to task, retain exact reference, stable prefix, reuse and compile cache) + `cacheRead/cacheWrite` measurement actually returned by the supplier;
- Item 5 = hard facts retained verbatim (number/path/hash/number/command/acceptancenumber) + soft content compressed into summary + omitted items retained ref.

Literal implementation requires changing the DSH kernel and building your own local inference (loading model weights, changing the attention/KV interface), and a separate design documentation `docs/literal-kv-astc-kernel-design.md` has been attached; This version **does not claim** that the literal implementation has been completed.

## What do the two and five abilities do respectively?

### 1. When it needs to be dismantled, it should be dismantled; when it needs to be put together, it should be put together.

Added a new "execution channel determination": read the task text and determine whether it is an independent parallel task or a strongly coupled task such as sequential chaining/cross-source conflict resolution/single final decision/shared variable state.

- Independent parallelism: can be split among multiple experts; for heavy exploration tasks, 1 read-only scout will be sent first, and the response will not exceed 800 words, with a briefing with precise reference/product path, and other experts will reuse the briefing.
- Strong coupling/single thread: The person in charge's task brief will clearly state "not to be split among multiple independent experts", and the person in charge will execute it personally (`direct`) or only send one expert to complete it at once.
- If the person in charge insists on dismantling it, the platform will reject it with the error code `DELEGATE_COUPLED_SPLIT` and provide two ways out; there will be no "prompt says it can be dismantled, but the code says it cannot be dismantled".

### 2. Child proxycontext isolation

The sub-proxy originally has an independent window; what this version adds is that "after isolation, the expert can still get the minimum sufficient information required to complete the task", instead of broadcasting the entire plan to each expert.

### 3. RCR: Send context by role and phase

New role condition routing: Press the "expert/responsible person/planner/verifier" and "planning/preparation/execution/verification/review" filter entries, and then select by required/high/normal/low, relevance, and budget.

- Items marked as "must" are never thrown out of the budget; if the budget is insufficient, they are allowed to be exceeded and accounted for.
- The omitted entries only leave the id/ref/reason, and the original text is still in plan/status/product and can be retrieved at any time.

### 4. Latent Brief + cache metering

- Press the parent trace/brother's conclusions into a structured briefing of "hard facts + soft summary + quotes"; reuse the same compilation result for the same input.
- Read-only observation of the usage of `llm/stream`, statistics of the supplier's actual cache read/write; `dsh_workplan_status` will have one more line "KV prefix cache: call/input/cache read/cache write/hit".
- If there is no real usage, the row will not be shown, the structured `cache` field is 0, and the hit rate will not be fabricated; only the current process will be counted, and restart will return to zero; available `DSH_WORKPLAN_CACHE_METER=0` Off.

### 5. ASTC type soft/hard information compression

- Hard facts such as numbers, percentages, paths, hashes, numbers, commands, error codes, acceptance numbers, must/must not be kept verbatim first (single sentence ≤ 600 words, total amount ≤ budget; exceed the list of exact values + ref).
- Narrative and repetitive content are suppressed into soft summaries; content that is absorbed/duplicated/over budget only remains for quotations.
- dependencyThe abstract is no longer cut off to 800 words across the board to avoid cutting the unique product path in the middle; the original text is still available in the status.

## 3. The changes you will see

1. The person in charge has an extra line [context strategy] in task brief, directly telling it "should this task be split or combined".
2. There is an additional [RCR role context package] in the experttask brief, including acceptance criteria, constraints, dependency products, historical lessons, cross-department replies, etc.; there is no longer just one sentence description of the task.
3. If the person in charge hard-distributes the cross-source judgment class task to multiple people, he will receive `DELEGATE_COUPLED_SPLIT` and two ways out, instead of waiting until the end to find that the conclusion is not correct.
4. `dsh_workplan_status` adds one more line after the actual call, KV prefix cache measurement (if you cannot see this line, it means there is no usage data, or the measurement is Off; only this process is counted, and restart will return to zero).

## 4. Upgrade and rollback

upgrade:

```bash
dsh plugin --profile web add dsh-workplan@3.2.9
```

After installation, you must **manually restartDSH Web** (or reload the page) before the running process will load new bytes.

Rollback:

```bash
dsh plugin --profile web add dsh-workplan@3.2.8
```

Or press the npm/GitHub Release rollback process of repository `RELEASING.md`. Rollback will not change the plan data; 3.2.9 does not change the persistence schema.

## 5. Verification caliber

- Type check: `npm run check` passed.
- Full test: `npm test` → 1541 examples, 1540 passed / 0 failed / 1 todo; 5 new test files were added.
- Build: `lib/` and `client.js` have been rebuilt with the source; CI will assert that the build product is in sync with the source.
- Running state (after user restarts):
  - `dsh_workplan_status` Show `v3.2.9` with build hash;
  - The progress of plan/dispatch/panel is normal;
  - After the real model is called, the KV prefix cache measurement line appears;
  - The disk fingerprint is consistent with the running fingerprint (this fingerprint will be given in the release record).

## 6. Honest explanation and known boundaries

1. Item 4/5 is an equivalent implementation of plugin level, not KV/soft token in the model; do not promote it as "the original method of the paper has been implemented".
2. The budget of RCR is the character budget, not the exact tokenizer; plugin does not introduce tokenizer dependency to avoid making the install package larger.
3. Coupling judgment is a literal rule of OK. We would rather be conservative (not hard-core) than pursue semantic perfection; the real semantic judgment is still made by the person in charge/main agent.
4. The cache measurement dependency supplier returns `cacheReadTokens/cacheWriteTokens`; when not returned, it is 0, which does not affect task; no usage does not Show this row, only counts this process.
5. Literally KV/ASTC requires self-built local inference and DSH kernel changes, see design documentation; this version does not include this part of the code.

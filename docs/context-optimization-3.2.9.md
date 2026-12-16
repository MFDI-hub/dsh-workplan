# 3.2.9 context optimizes architecture (plugin level implementation of five abilities)

This article explains how 3.2.9 implements the five context optimizations proposed by users into the plugin source code of dsh-workplan, as well as the boundaries, budgets, switch and acceptance calibers of each capability. Let’s give the conclusion first:

- Items 1, 2, and 3 are **real implementation**: execution channel determination, sub-proxycontext isolation, role condition contextrouting.
- Items 4 and 5 are **plugin-level equivalent implementation**: plugin runs in the API text layer of DSH, and cannot get the internal KV tensor of the model, nor can it generate a real soft token; so the 4th item is implemented as "structured Latent Brief + stable prefix + supplier cache measurement", 5th The item implementation is "hard facts retained verbatim + soft summary + detectable". Literal implementation needs to be changed to DSH kernel and build your own local inference, see also `docs/literal-kv-astc-kernel-design.md`.
- All new capabilities are incremental: **No new model tool will be added, no changes to the plan persistence schema, and the old plan can be played back as is**.

## 1. Overall process

```text
Usertask
  │
  ├─ The planner outputs plan (unchanged)
  │
  ├─ main agent / department leadtask brief
  │ ├─ context-strategy: Determine "split subproxy" or "main context compression"
  │ ├─ planDelegations: Hard gate (sequential chain/cross-source coupling/number of people/quality)
  │ └─ buildChildPrompt: Write the strategy line into the person in charge task brief
  │
  ├─ dispatchexpert
  │ ├─ context-packets: Assemble the role context package according to expert/execution (phase-0 only does complexity evaluation, not injection)
  │ ├─ context-router: select items by role, phase, budget
  │ ├─ context-brief: hard facts kept verbatim + soft summary + ref index
  │ └─ buildDelegateePrompt: task brief + context package + quality requirements
  │
  └─ Observation
       ├─ cache-meter: read-only usage of llm/stream
       └─ dsh_workplan_status: Display KV prefix cache measurement
```

## 2. Item 1: When to split the subproxy and when to compress it in the main context

Implementation files: `src/context-strategy.ts:97` (`assessIndependence`), `src/context-strategy.ts:178` (`decideDelegationStrategy`).

Determine signals and weights:

| signal | weight | Description |
|---|---:|---|
| sequential reasoning chain | +3 | First...then / step by step / based on the previous step / Nth step |
| Cross-source conflict resolution | +3 | Multiple sources are contradictory and need to be adjudicated/unified |
| single final decision | +3 | Final decision / decision / finalization |
| Shared mutable state | +3 | Concurrent writing of the same file/configuration/ledger |
| serialdependency | +1 | Based on the conclusion of the previous step, first...then (non-chain) |
| Very simple action | +1 | Text is short and no parallel/coupled signals |
| independent parallel | -2～-4 | separately/respectively/independent/parallel/multiple |
| A lot of exploration | 0 | Does not change the coupling score, only prompts to send reconnaissance first |

Output:

- `lane=split`: independent and intended to send multiple people, can be split;
- `lane=single-expert`: only send 1 expert to complete the task at one time;
- `lane=leader-direct`: Strong coupling/single thread, the person in charge executes it personally (`action="direct"`);
- `contextMode=isolate|compressed-main`: isolate context or main context compression.

Hard gate in `src/llm-rules.ts:361` (`planDelegations`): Add `DELEGATE_COUPLED_SPLIT` after the sequential chain gate - the coupling score is ≥3 and when multiple people are planned to be sent, the entire order is rejected, and two ways out are given: only send 1 expert to complete it at once, or the person in charge `direct`. This channel also exempts the complex task from the minimum number of people, avoiding the unsolvable deadlock of "one person being rejected by the lower limit and multiple people being rejected by the coupling gate".

prompt side: `src/plan.ts:7719` (`buildChildPrompt`) inserted after "current phase" `[context Strategy | Degree of Independence... | Coupling... | Signal...]`, uses the same judgment as gate, function, and there will be no two sets of calibers "prompt says it can be disassembled, but the code says it cannot be disassembled".

## 3. Item 2: Isolation of subproxycontext

The child proxy originally had an independent session; 3.2.9 added that "after isolation, expert can still obtain the minimum sufficient information required to complete task":

- The exploration-heavy task is clearly stated in the strategy line: first send 1 read-only reconnaissance expert, and return a briefing of ≤800 words and containing accurate references/product paths; other expert reuse the briefing without repeated collection.
- The expertcontext package only contains the anchors, acceptance, constraints, dependency products, completed sibling summaries, lessons, cross-department replies, and main agent instructions required by this expert; the entire plan is not broadcast to each expert.
- dependency summary/brother summary use both soft and hard compression. The original text can still be retrieved by pressing `ref`; it is not the only information of Delete.

## 4. Item 3: RCR role condition contextrouting

Implementation file: `src/context-router.ts:121` (`routeContext`).

Enter `ContextItem`:

```ts
{
  id, kind, text,
  role?: 'planner'|'leader'|'expert'|'verifier'|'root'|'*',
  stage?: 'planning'|'preparation'|'execution'|'verification'|'retro'|'*',
  priority?: 'must'|'high'|'normal'|'low',
  relevance?: 0..100,
  ref?, dedupeKey?
}
```

routing order:

1. First filter by `role`/`stage`, and those that do not match are entered into `omitted` (with reason and ref);
2. Sort by `priority` + role/phase matching + `relevance` + original order score;
3. Deduplication (`dedupeKey` or normalized text);
4. Select within the character budget; `must` entries will never be discarded due to the budget or the upper limit of the number of entries, and overflow is allowed and accounted for when the budget is insufficient;
5. The remaining entries are omitted according to the kind upper limit/budget, and only index is entered, not the original text of Delete.

Rendering: `renderContextOmissions` only lists `id/kind/reason/ref`, does not repeat the text, and avoids secondary payment.

## 5. Item 4: Latent Briefing / KV prefix cache (equivalent implementation)

Implementation files: `src/context-brief.ts:180` (`compileBrief`), `src/cache-meter.ts:95` (`createLlmCacheMeter`), `src/cache-meter.ts:166` (`observeLlmStream`).

### 5.1 Latent Brief

- Enter several `BriefSource{id,text,ref?,absorbed?,hard?}`;
- Sentence-level segmentation, hard facts are retained verbatim, and soft content is compressed into summaries;
- The caller can pass `absorbed:true` to leave only `ref` for the items that have been absorbed by settlement; the current production path is not automatically determined to avoid accidentally deleting unique information;
- The same input reuses compilation results by content hash (up to 256 entries); content hash, hard/soft entries and rendering results are stable (cache hits marker but does not enter prompt);
- The rendering order is fixed: hard facts → soft summary → checkable → omitted.

### 5.2 supplier KV prefix cache metering

- Read-only mount `llm/stream`: includes a layer of asynchronous iterator, transparently transmits All blocks, and only accumulates `cacheReadTokens/cacheWriteTokens` on `usage` blocks;
- Never call `next()` twice and never overwrite the deep-frozen main loop request;
- Accumulate `calls/inputTokens/outputTokens/cacheReadTokens/cacheWriteTokens/hitRate` according to session; hit rate denominator = sum of the three (host counts are mutually exclusive, `inputTokens` is not input by cache and cannot be used as the denominator alone);
- `dsh_workplan_status` adds a `cache` field and a line "KV prefix cache: call/input/cache read/cache write/hit"; when there is no usage, the line is not Show, the structured field is 0, no false report; only this process is counted, restart is reset to zero;
- `DSH_WORKPLAN_CACHE_METER=0` can be Off.

**Boundary**: This is not an intra-model KV share, plugin cannot get the KV tensor; it only proves whether the "stable prefix + reuse brief" actually hits the provider cache. Data should not be forged when the hit rate is low, nor should the task status be changed accordingly.

## 6. Item 5: ASTC-style soft/hard information compression (equivalent implementation)

Implementation file: `src/context-brief.ts:279` (`condenseText`).

Hard fact determination (OK gender word rules, no adjustment model):

- number/percentage/date;
- File path (`/…`、`./…`、`reports/…`、Windows drive letter);
- Hash (more than 8 hexadecimal digits), number (T1/S1/A1/H2/wp-...);
- Command(npm/node/git/pnpm/python/curl/grep/rg/sed/awk/tsc/dsh);
- Error code/uppercase constant;
- Constraint original sentence (must/must not/prohibited/at least/at most/verbatim/exact).

Compression rules:

- Hard facts should be retained verbatim first: single sentence ≤ 600 words, total amount ≤ max (600, budget); when exceeded, fall back to the exact value list (path/hash/number/command/number/constraint original sentence) + ref, inline summaries strictly adhere to the budget;
- Soft content is reserved for remaining budget, with a maximum of 180 words per article;
- Only `id/ref` is left for content that is absorbed/duplicated/over budget (soft sentences over budget also have source ref);
- `dependencyResultBrief` was changed from "directly truncate 800 words" to "hard facts first + soft summary + original citation" to avoid truncating the unique product path in the middle;
- Brothers done summary also uses `condenseText(...,80)`.

## 7. Integration points and budget

| location | change | budget/default |
|---|---|---|
| `src/plan.ts:7707 dependencyResultBrief` | Soft and hard compression instead of direct truncation | Strictly ≤800 words; hard facts exceeding the limit will be returned to the exact value list + ref |
| `src/plan.ts` brother done summary | `condenseText(...,80)` | 80 words |
| `src/plan.ts:7719 buildChildPrompt` | Insert context policy row | No extra budget |
| `src/llm-rules.ts:361 planDelegations` | Added coupling split hard gate + `contextStrategy` return | no budget |
| `src/llm-rules.ts:710 buildDelegateePrompt` | Added `contextPacket` | Controlled by package budget |
| `src/context-packets.ts:47 buildExpertContextPacket` | expert character pack | execution 3200 words; phase-0 is not injection |
| `src/runtime.ts:9400 statusTool` | Add root/responsible person/expert `cache` summary | Read only; find hit rate based on mutual exclusion count |
| `src/host.ts` (`PLUGIN_VERSION` | version 3.2.9; mount cache measurement; status display | Available environment variables Off |

## 8. Red lines and consistency constraints

1. **Not Delete unique information**: must not discard entries due to budget; omitted entries must have a `ref` or an explicit id; the original text is still in plan/status/products.
2. **Not forged**: cache hit rate only comes from the supplier's real usage; no field is 0; does not claim to have implemented KV/soft token in the model.
3. **No dual caliber**: prompt and hard gate share `decideDelegationStrategy`; the quality requirements of expertcontext package and task brief do not overlap.
4. **OK**: The routing/compression/hash output of the same input is stable, making it easy to reuse test and cache.
5. **Playback compatibility**: The plan schema is not changed; `contextStrategy` is an optional return field; when the old plan does not have the context package, task brief remains unchanged word for word.
6. **fail-open**: cache metering mount failure, lesson reading failure, and context package construction exception do not block dispatch.

## 9. switch

| environment variables | function | default |
|---|---|---|
| `DSH_WORKPLAN_CACHE_METER=0` | Off llm/stream cache metering | On |
| `DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS` | ComplextaskMinimum number of people (existing) | 3 |
| `DSH_WORKPLAN_MAX_COMPLEX_DELEGATE_MEMBERS` | ComplextaskMaximum number of people (existing) | 25 |
| `DSH_WORKPLAN_LEADER_PRE_REGISTER=0` | Off person in charge pre-registration (existing) | On |

## 10. Verification

- `npm run check`: Type check passed.
- `npm test`: 1541 cases, 1540 passed / 0 failed / 1 todo; 5 new test files covering coupling gate, RCR, hard facts, cache metering and end-to-end task brief.
- Build products: `lib/` and `client.js` are regenerated and submitted by `npm run build`, CI will assert that there is no difference in workspace.
- Running state: After the user restarts, `dsh_workplan_status` should Show `v3.2.9` and build the hash; panel progresses normally; after a real call, the line "KV prefix cache" appears.

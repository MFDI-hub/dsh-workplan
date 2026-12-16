# dsh-workplan v3.3.0

releaseDate: 2026-11-25

In one sentence: clear the logical deadlocks, race conditions and policy conflicts discovered by combing the underlying source code, and at the same time reduce the static prompt/toolinjectionbenchmark **32.3%**, dynamic multi-child proxy and planning call overhead. **60%–90%**, no quality reduction whatsoever gate and anti-fabrication evidence contract.

## 1. Core logic conflict and defect repair

1. **Eliminate deadlocks in the number of people and strategic fights**: `MIN_COMPLEX_DELEGATE_MEMBERS` default is adjusted from `3` to `1` (it can still be increased on demand through `DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS`), completely eliminating the `15×3=45 > 30` upper limit deadlock in the entire plan, as well as the conflict between the strongly coupled single expert and the lower limit of the number of people.
2. **Fix concurrency coverage and runtime infinite loop**:
   - `persistStartEvidenceFile` is divided into files according to expert name + SHA-256 short hash. The same name subtask and multiple names expert (including pure Chinese names) will no longer step on each other;
   - `auditClarifyNeed` isolates the clarification round by session and resets when building a plan;
   - `maybePlan` allows users to prioritize reply confirmations over greeting interceptions;
   - `canResumePlan` skips `takeoverRequired === true` task, `armAutoResume` ignores `closure === 'replanned'` old line;
   - `appendUserMessage` exempts long Cancel envelopes from 500 character clipping, and `flushPreHeadNotices` writes `notices.jsonl` synchronously when reissuing.
3. **Fix context, tool and kanban details**:
   - `extractHardFacts` is changed to extract by category quota, 60 paths no longer crowd out hard facts such as percentages/hashes;
   - `deriveLeaderEstimate` relaxes list to 25 people and remains fail-closed for `>120960` minutes;
   - `fileWriteGuardReason` no longer mistakenly blocks unknown read-only tool with only `path`;
   - `replan` completes `reasoningEffort`, `delegate` completes `direct`/`self_effort` rendering, `lessons` corrects the "prevention" copy;
   - `client.ts` filters old rows that have been replanned, retains complete error descriptions, fixes tier fallback and removes duplicate charts.

## 2. Measured indicators of Extreme Province Token

- **static injection weighted benchmark**: `106,954` → **`72,415` characters (-32.3%)**
  - system prompt: `2,845` → `1,629` (**-42.7%**)
  - Total length of 14 tool Schema: `21,956` → `12,663` (**-42.3%**)
  - Phase-1 continues five steps prompt: `1,291` → `522` (**-59.6%**)
  - experttask brief: `4,297` → `2,688` (**-37.4%**), static shared prefix proportion **>85%** (maximize KV prefix cache hit)
- **Dynamic execution overhead**: defaultOn `deterministicFastPath` skips simple task planning model calls, complex taskdefault does not force 3 times the proxy, and tightens the RCR context package default budget.

## 3. upgrade and rollback

```bash
dsh plugin --profile web add dsh-workplan@3.3.0
```

After installation, please manually restart once DSH Web; if you need to roll back, you can execute `dsh plugin --profile web add dsh-workplan@3.2.9`.

- tag: v3.3.0
- date: 2026-11-25
- npm: https://www.npmjs.com/package/dsh-workplan/v/3.3.0

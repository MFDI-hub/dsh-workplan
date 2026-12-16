# dsh-workplan v3.4.0 - Prevent attention deviation and cure the root cause + KV prefix cache rearrangement + Ultimate Token saving full link modified version

This version carries out full-link in-depth modifications to the underlying core modules of `dsh-workplan` (`caps` / `step-budget` / `lessons` / `understanding` / `replan` / `context-packets` / `llm-rules` / `plan` / `host` / `runtime`), systematically eradicates the problem of attention loss/task deviation in long link execution, and will The hit rate of KV Prefix Cache and the cost of a single task Token are optimized to the extreme.

## 1. Full-link anti-attention deviation and anti-compression amnesia

- **Node-0 immutable sub-session system anchor point + automatic re-injection after compression**: sub-session immutable task anchor point directly follows scoped `systemPrompt.section` injectionsystem prompt (keeps DSH 0.2.3 two paragraphs `interpolate: false` contract), is not affected by `dsh-compaction-basic` conversationcollapse affects; and automatically re-injects the anchor point to prevent deviation after the compression event.
- **Planning→Execution of all elements**: Clear prohibited items (`don’t/forbidden/must not/strictly prohibited/cannot/cannot/do not/not allowed`) are upgraded to hard constraint audits; Phase-0/Phase-1 supervisor and expertcontext fully expanded and completed `constraints`, `successCriteria`, `knownFacts/unknowns/assumptions`, `verification`, `replanHistory` With the phase checkpoint, the tail `[Anti-deviation anchoring]` is increased to `260` characters.
- **Replan true Refresh anchor and support abort old task in transit**: `planReplan` writes revision increments to `taskAnchor.text` with `replanHistory`; `dsh_workplan_replan` supports `abortRunning: true`.
- **Zero truncation of final postback and anti-silent end**: `workplan-result` is exempt from length compression and comes with `[delivery summary of each department]`; `onTurnStopping` waits for the background dispatch to be ready and automatically boots main agent to comprehensively output the final reply.

## 2. KV Prefix Cache full health reuse and extreme Token saving

- **The sub-sessiontool set is fully locked**: immutable phaseregistry + `WeakMap` session memory elimination Step 1 / Step 2 The entire KV Cache is invalidated due to the flipping of the tool set.
- **Full prompt Static-First rearrangement**: The prefix overlap rate of Leader Phase-0 in the same batch is from **0.3% → 97.7%**, across department Expert Phase-0 is from **0.3% → 86.6%**, and the same as department Expert Phase-1 **>85%**.
- **Planner fixes retry multi-round continuation**: `useRepairDraft` is changed to 4-message multi-round continuation, and 100% reuses the first round of super long prefix cache.
- **Pure concept Q&A direct answer + light task single session fast lane**: Read-only concept Q&A zero session direct answer; single file/light task skips Phase-0 single session closed loop.
- **Zero Output Token automatic placement backup + clean recovery**: Node runtime automatically places the original settlement backup (0 Output Token); zero problem task supports `{"noIssues":true}`; expert pre-registration only passes `timeNotice` and automatically inherits `startPhases`.
- **Real-time step count + Token budget hard circuit breaker**: `DSH_WORKPLAN_TOKEN_BUDGET` (default `2,000,000`) and step count hard upper limit double insurance to prevent out-of-control loops.

## install and upgrade

```bash
dsh plugin --profile web add dsh-workplan@3.4.0
```

After installation, please **manually restart once DSH Web**, and then use `dsh_workplan_status` to confirm `version=3.4.0`.

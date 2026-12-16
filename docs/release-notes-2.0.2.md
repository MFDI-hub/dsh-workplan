# dsh-workplan 2.0.2 — Correct the scope of application of "the first and second phase disable plugin"

releaseDate: 2026-11-05 (Asia/Shanghai)

## a word

2.0.2 only does one thing: correct "the first and second phase disabled dsh-workplan plugin" to **only applies to 2026-11-05 this optimization session**, and will no longer be a permanent product rule for all subsequent sessions. The three working methods, three verifications and self-study review remain unchanged.

## install / upgrade

```bash
dsh plugin --profile web add dsh-workplan@2.0.2
```

After installing restart once DSH Web (or reload the page).

There is no need to migrate data when upgrading from 2.0.1: `phases` evidence format, `phases.verification.retrospective`, and lesson memory file `~/.dsh/workplan/lessons.jsonl` have not changed.

## Why should we publish 2.0.2

The user clarified after 2.0.1 posted: The original requirement 4 "the first and second phase are disabled dsh-workplan plugin" is a constraint on the optimization process within this session, and does not require plugin to be disabled for all future session. Since 1.13.0, this article has been written as a product-level rule (subagent prompt, `dsh_workplan_verify` description, runtime error, README and collaboration documentation), which is a misunderstanding of the scope of requirements, and has been fully corrected by 2.0.2.

## What has been changed

| location | 2.0.1 and before | 2.0.2 |
|---|---|---|
| subagent prompt | "phase one and two: dsh-workplan plugin disabled. No calls to dsh_workplan_* tool are allowed" | "In phase 1 and 2, first write down the problem, idea and execution record; calling verify will return PHASE_GATE (evidencegate, not disabling plugin) due to the lack of the first two phaseevidence" |
| `dsh_workplan_verify` Description | "phase1 and 2 disable this plugin" | "Return PHASE_GATE and pending items when planning/execution evidence is missing" |
| runtime error report | "plugin is disabled in phase one and two" | "phase Three verifications are missing the first two phaseevidence" |
| README (Chinese/English) | Statement permanently disabled | It is stated that only this session constraint; main agent and any phase can be used for plan, dispatch, query and modification tool |
| Collaboration documentation and security documentation | Write "disabled" in the form | Write "evidencegate" and add 2.0.2 correction note |

## The parts that haven’t changed

- Three phase "Planning → Execution → Verification" is still a product function; completing the judgment still requires complete `phases`.
- `dsh_workplan_verify` still only accepts evidence with all three phase; missing planning/execution still returns `PHASE_GATE` - this is evidencegate, not plugin disabled.
- phaseThree reviews (problems/detours/solutions/prevention of recurrence) and permanent lesson memory are completely unchanged.
- There are no new or Delete models tool, tool surface is still 11.

## Verify

- `npm run check` (tsc --noEmit) exit code 0.
- `npm test`: All passed (for specific numbers, see repositoryrelease records and CI output).
- `tests/three-phase.test.ts` Added new assertion: prompt must no longer have "plugin disabled", while still requiring phase three gate and `PHASE_GATE`.

## compatibility

- 2.0.2 is a corrected version of 2.0.1. The evidence contract is fully compatible with the data format and can be directly upgrade.
- Replay of old results is still available `requirePhases: false` takes away the old semantics before 1.13.0 (same as 2.0.1).

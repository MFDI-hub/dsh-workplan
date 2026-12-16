# dsh-workplan 3.2.6 release Description (2026-11-24)

Cost-effective version. baseline 3.2.5; This version does not add, Delete, or modify any tool, schema or behavioral contract.
Only change three structural default values, and add "no misjudgment" evidence in two places.

## Why is this version released (according to actual measurement)

session `session-da5b9915-9fcb-4d90-8948-72f7c2c04316` (plan `wp-2b766146-c360-4644-b677-38c652fa13e2`):
59 minutes, **32 session** (1 master + 31 sub), **846 model calls**, 978 tool calls, the total number of reissues context is about
**218 MB** (converted to about 80 million input token based on 2.6 bytes/token), ultimately due to `402 Insufficient Balance`
Interrupted, deliverable not generated. 3.2.3–3.2.5 The province of token All is the prompt literal reduction (root tool surface −476 characters,
phase-1 briefing -115 characters, repeated self-examination sentence -48 characters), three orders of magnitude worse than the bill.

## What has been changed

| item | olddefault | newdefault | Coverage method |
| --- | --- | --- | --- |
| `MIN_COMPLEX_DELEGATE_MEMBERS` | 8 | **3** | `DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS` |
| `MAX_TOTAL_EXPERTS_PER_PLAN` | 40 | **30** | `DSH_WORKPLAN_MAX_TOTAL_EXPERTS_PER_PLAN` |
| `MAX_COMPLEX_DELEGATE_MEMBERS` | 25 | 25 (unchanged) | `DSH_WORKPLAN_MAX_COMPLEX_DELEGATE_MEMBERS` |
| `DELEGATE_STALL_MS` | 120s | **600s** | `DSH_WORKPLAN_DELEGATE_STALL_SECONDS` |
| `leaderPreRegisterEnabled()` | false | **true** | `DSH_WORKPLAN_LEADER_PRE_REGISTER=0` |

- **Minimum number of people**: Each member is billed independently; in actual measurement, only one T3 account opened 18 accounts (2 persons in charge + 16 accounts), and 541 steps accounted for 64% of the total number of accounts.
- **Suspended Death Judgment**: The first wave of 7 expert (64 steps) in T3 was judged to be "the child session has disappeared for more than 120s" after dispatch 226 seconds and was cut off. However, they continued to write records for up to 40 seconds after being judged dead (that is, they were still alive at the time); then they started 9 more session and re-ran 393 steps. This version raises the threshold to 600s, and adds the `getAgent(childId)` living probe - if you get the living executor, you will never be sentenced to death.
- **Pre-registration default is open**: Let the person in charge register `startPhases` + `timeNotice` for members, and members will be exempted from running the phase-0 evaluation round. Actual measurement 7 pairs 111/382 steps (29%) in the evaluation section of "Assessment + Execution", and the deliverable documents output by the evaluation session are 0. The semantics are still fail-open: if the person in charge does not fill it in, the member will still go to phase-0.

## Verify

- fail=0 / cancelled=0 / todo=1, exit=0**.
- CI (tag `v3.2.6`, run `45412794351`): Build (Node 22

## Products and fingerprints (both have been downloaded for review)

- Commit `5e44e4c`; Git tag `v3.2.6` (annotated).
- GitHub Release：`https://github.com/abbaababa/dsh-workplan/releases/tag/v3.2.6`
  - Artifact `dsh-workplan-3.2.6.tgz`: 2,071,602 bytes, sha256 `9ad342402d82a1019f3cb9ab347b5a4cae2ddc23867f07e14a2785c92a522b2a`.
- npm：`dsh-workplan@3.2.6`，`dist-tags.latest = 3.2.6`（2026-11-24T14:26:49Z），
  tarball `https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.2.6.tgz`，
  sha1 `a905b9958ea9fab2d14d46d7085a532f26b7eee5`, 162 files / 6,181,388 bytes (unpacked);
  The bytes are consistent with the GitHub Release artifact (same 2,071,602 bytes, same sha256).
- index source: `https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/18401`
  (The original 3.2.5 PR is updated in place to 3.2.6, `tarball` points to `v3.2.6`; status is OPEN, to be merged by the maintainer).
  market catalog `dsh-plugin-catalog` The latest snapshot `2026.1124.26844` (2026-11-24T12:48:42Z) is earlier than this
  npm release (14:26:49Z), so the market entry will not be Show 3.2.6 until the next directory reconstruction + the PR merge.

## upgrade way

```bash
dsh plugin --profile web add dsh-workplan@3.2.6
```

Already running DSH will not automatically load new code: please **manually restart DSH** (or disable enable in plugin management).
After restarting, calling `dsh_workplan_status` in the new session should be called `v3.2.6` in Show.

## rollback

```bash
DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS=8
DSH_WORKPLAN_DELEGATE_STALL_SECONDS=120
DSH_WORKPLAN_LEADER_PRE_REGISTER=0
```

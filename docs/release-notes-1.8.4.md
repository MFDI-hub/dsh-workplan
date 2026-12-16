# v1.8.4 — "Ended" is no longer on the same screen as "Doing"

## a word

In the left column "task progress" once wrote the same card as "Ended, can be continued · In progress" at the same time, and the same run was still actually advancing the script.
This version allows "end" to be determined only by **real survival facts**: as long as dispatch is still running, the card will not declare the end.

## What changes will you see?

| before | Now |
|---|---|
| Logo "Ended, can continue running · In progress" | When dispatch is running, Show is really phase (such as "doing"); when it is really over, Show is "finished" |
| The "task progress" card declares the end, but after expansion, the fourth step still says "working on" | At the end, it will be written "This step is not completed at the end of this round, you can continue running", and there will no longer be "working on". |
| Two completions for the same card: Count 73% / Weight 80% | There is only one degree of completion, and the group, ring, and Expand pages take the same number. |
| The logo promises "continuable running", but the card doesn't give any instructions. | Wherever it says "you can continue running", "Say to main agent "continue running this plan"..." and the remaining number of times. |

## Root cause (for those who need a review)

The plan result is settled by the asynchronous dispatch, and **dispatch can cross the host round end**: accident session in `turn/end` occurred
At 19:58:39, dispatch continues to run until 20:22:50 before writing the result. `serialisePlan` only reads the last one
`turn/start|turn/end` event determines "whether this round is over" and never reads plugin's own survival signal
`record.dispatchPromise`, so I mistook "end of round" as "nothing is running", and rewritten phase as
`ended`, while the status of subtask is still `in_progress` - the two sentences on the same screen slap each other in the face.

There are three other things on the client that exacerbate the contradiction: `planPhaseOf` will overwrite the server phase with the count; `resumeHint` will only
When `phase === 'blocked'`, the continuation instruction is given, and the logo also promises "continuation" for `ended`; the Expand page uses weighting
Percentage, grouping and loop count percentages.

## Fix content

- `src/runtime.ts`: `serialisePlan` read first `record.dispatchPromise`; do not enter when there is live distribution
  `ended`, and `running` is delivered with the load.
- `src/runtime.ts`: When the round is really over and no life is distributed, use `settleStaleInflight` to remove the remaining
  `in_progress` changes the judgment to `blocked` with explanation; **Only the issued copy is changed**, memory record does not move, and the continuation continues from the same place.
- `src/client.ts`: Added `sessionPhaseOf`, when `running === true` returns to the original phase, the display layer is no longer
  Just `phase` says "finished".
- `src/client.ts`: `resumeHint` covers `blocked` / `paused` / resumable `ended`; Expand page and
  Grouping uniformly uses count percentage (Delete `planWeightedPercent`).
- `src/plan.ts`: Added new invariant I11 - self-test will be red when `phase=ended` and there is still `in_progress`.
- test: Added `tests/ended-live-dispatch.test.ts` (6 examples, including playback path, only change the copy),
  `tests/client-resume-hint.test.ts` Added 2 examples (logo and continuation instructions must be established at the same time; payload said "still running"
  "Ended" must not appear on the interface at this time). All **196 items test passed**.

## upgrade

```bash
dsh plugin --profile web add dsh-workplan@1.8.4
```

plugin is loaded when `dsh web` starts. **After the upgrade, restart is required once for `dsh web` to take effect** (restart will interrupt the running session).
Historical data plan does not require data correction: panel is recalculated according to the new rules, and the combination of "Ended + In Progress" in the old record will no longer be rendered.

## Known limitations

- "Ended" only means that there is no activity dispatch**, it does not mean that the plan is completed. The unfinished plan will still enter the "Ended" group and
  Mark the number of blocks - this is intentional, the user needs to see "the round is over, but the work is not done".
- The alive signal is only valid within the same process. If the process is killed during dispatch, `dispatchPromise` will not be left in the record.
  At this time, press "End of Round + Residual `in_progress`" to converge to blocked.

## Review

```bash
npm run check && npm test # 196 items test
npm run build && git diff --exit-code -- lib client.js # The generated product can be reproduced
```

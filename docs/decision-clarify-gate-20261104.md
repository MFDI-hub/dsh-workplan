# Decision: Clarify the boundaries between gates and automatic distribution (2026-11-04)

## 1. User’s decision

> "In addition, DSH_WORKPLAN_AUTO_DISPATCH changed to intercept on the "Insufficient Information" category, and other All will do as you recommended."
> ——2026-11-04 20:53, user original text

Meaning (according to the original text, not extended):

1. **Automatic dispatch itself does not change**: plan will still start running automatically after being generated, and the user will not be required to click confirmation every time.
2. **There is only one category to block**: When task has insufficient information (missing key input, missing reference, missing standard, missing interface object), do not dismantle plan or dispatch, and instead ask the user questions.
3. The remaining three items (①referential relaxation, ②clarification questions, and ④legal recall) are implemented as recommended by main agent.

## 2. Why stop “before planning” instead of “before dispatch”

The 20 items of MS2 are the entire sessiontask: the agent under test will decide "dispatchplan first" after receiving the original text.
If you stop at the dispatch step, plan has been generated, and a planId based on guessing has appeared in the plan list.
What users see is still "Work has started, but it has not started yet." If it is blocked before planning, even plan will not be generated——
Without a planId, there is no object that can be dispatched by mistake.

## 3. Judgment rules (can be recalculated and do not rely on feeling)

| rules | Trigger condition | Corresponding MS2 use case |
|---|---|---|
| C1 naked statement | The beginning of the sentence is "agree/agree/according to what you said..." and include a number not defined in task or the entire sentence ≤24 words | T05-04"...Agree to move in" |
| C2 floating internal number | A number like `R-W5-01`/`W5`/`T4 draft` appears, and it is not defined in task or the latest conversation | T05-09 "Click T4 Draft to start the continuation" |
| C3 prediction class unscripted | Prediction/forecast/trend/rise/fall/market appears, and neither the original text nor context has a 6-digit code, letter + number, or quotation mark name. | T05-20 "Accurately predict detailed and specific trends for the whole month of November" |
| C4 interface changes have no objects | collapse/Expand/button/Show/layout... appears, and there is neither the original text nor context left column/panel/screenshot/red circle... | T05-13"Display content hope collapse" |

"Zqx0qzx counts" is deliberate: in the last round, I said "the step-by-step progress in the red circle of the screenshot", this round "change it to defaultCollapse"
This is a normal question and should not be blocked (the strict use case of `tests/plan-anchor.test.ts` nails this).

## 4. evidence

- Offline playback (20 real original texts, without adjusting the model): 4/4 clarify hits, 16 normal task and 0 false intercepts.
- End-to-end headless (T05-13 original text): 0 plan, 0 `dsh_workplan_*` calls, the model asks questions to the user.
- Automation: `npm test` 523/523 passed; `npm run check` exit code 0.

## 5. Fallback method

`DSH_WORKPLAN_CLARIFY_GATE=0` Off gate, returning to the behavior of 1.12.2.

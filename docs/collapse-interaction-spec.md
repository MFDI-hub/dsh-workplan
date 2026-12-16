# dsh-workplan two-level collapse interaction specification (T2 · Interaction Design)

> Status: Design finalized (can be directly used as the basis for T3/T4)
> Applicable code snapshot: `plugins/dsh-workplan/src/client.ts` sha256 first 16 bits `5533bf7293ef57b2`, 1384 lines, read at 2026-10-25 22:37.
> Note: During the T2 survey, the file was changed from line 1367 to line 1384 by the parallel workflow. The collapse connection between `SessionCard` and `StageCard` was implemented during the survey. This specification is defined according to the target form. If the subsequent line number changes, the component name/class name will be used to locate, not the line number.
> This specification only covers the task card and step card of the Dashboard; it does not cover the `TurnCard` and tool call cards in the session.

---

## 0. Conclusion first

1. **Two levels collapse**: The first level is "task card" (`SessionCard`), and the second level is "every step" (`StageCard`, that is, the line "Step N:..."). The summary lines for both levels are default and collapse.
2. **No third level**: Do not add a layer of collapse to the entire section of "Do it in several steps", nor add collapse to a single "specific work" (`SubtaskRow`); the latter retains the `<details>` of the existing "More details". See §2.2 for the reason.
3. **defaultcollapse**: When the page is opened for the first time, each card has only one line of summary; after the task, each step has only one line of summary; click the step again to see the goal, checkpoint and specific work text.
4. **collapse is a pure display layer**: only changes `hidden`, `aria-expanded`, and arrow direction; **does not recalculate any numbers, does not re-judge the status, does not send requests, and does not write storage**. The top statistics bar, task summary, and step summary each have a unique data source, see §5.
5. **No cross-Refresh memory**: Return to Allcollapse after refresh; but during the survival of the page, the automatic Refresh** once every 4 seconds may not** Collapse the card that the user has expanded. See §8.
6. **Accessibility**: Summary row is native `<button>` with `aria-expanded` / `aria-controls`, panel uses native `hidden` Hide; keyboard Enter/Space is switchable, focus ring is visible; touch target is no smaller than 44px.

---

## 1. Current situation and design basis

| facts | evidence (currently snapshot) |
|---|---|
| There is already a reusable collapse container `Collapse`, default `defaultOpen=false`, the summary contains `title`, `meta`, `badge`, and the panel is `hidden` | `src/client.ts:802-873` |
| collapse style: full row of buttons `min-height: 44px`, `touch-action: manipulation`, focus ring, `[hidden]{display:none}`, arrow 160ms and respect `prefers-reduced-motion` | `src/client.ts:494-540` |
| The task card is wired: `article.dsh-wp-session` contains `Collapse.dsh-wp-session-collapse`, the summary uses `session.stats`, and panel contains the rest of the content | `src/client.ts:1050-1111` (summary 1061-1069, panel 1070-1109) |
| The step card has been wired: `section.dsh-wp-stage` contains `Collapse.dsh-wp-stage-collapse`, the summary uses this step `statuses`, and panel contains goals/checkpoints/specific work | `src/client.ts:961-989` (abstract 977-983, panel 984-986) |
| "Do it in several steps" is just a group title, not the third layercollapse | `src/client.ts:1092-1100` |
| The `totals` summarized at the top continue to traverse only the `session.stats` of `activeSessions` and have nothing to do with collapse | `src/client.ts:1113-1133`, statistics bar starting from 1147 |
| The only algorithm of `stats` is on the server side: `computeStats(statuses)`; `phase` is determined by `planPhase` alone (fully completed but the result is not written is `integrating`, not `done`) | `src/plan.ts:1052-1061`、`1064-1070` |
| `Collapse` unit test has covered defaultcollapse, click to open and close, prevent bubbling, native button keyboard, controlled/uncontrolled, 44px and `[hidden]` style | `tests/collapse.test.ts` (line 359, at the time of this survey) |

**Not yet verified**: `http://127.0.0.1:3080` needs to be logged in (T1 actual test returns 401 without logging in), so this specification has not been verified online with pixels/real devices; all conclusions come from the source code and unit testsnapshot, and do not pretend to be visual results that have been seen.

---

## 2. Definition of two-level folding

### 2.1 hierarchy and DOM relationship

```
Dashboard (statistical bar + summary description, not participating in collapse)
└─ div.dsh-wp-sessions
   └─ article.dsh-wp-session (retain tone left border/rounded corners/padding)
      └─ section.dsh-wp-collapse.dsh-wp-session-collapse ← Level 1
         ├─ button.dsh-wp-collapse-toggle (task summary line)
         └─ div.dsh-wp-collapse-panel (Hide when hidden)
            ├─ Updated in / Guide / Downgrade Tips / Progress Bar / Responsible Team
            ├─ div.dsh-wp-section
            │ ├─ div.dsh-wp-section-title "Do it in several steps" (static title, but the collapse entrance is not it)
            │  └─ section.dsh-wp-stage
            │ └─ section.dsh-wp-collapse.dsh-wp-stage-collapse ← Second level
            │ ├─ button.dsh-wp-collapse-toggle (step summary line)
            │        └─ div.dsh-wp-collapse-panel
            │ ├─ What to do / Check first after completing this step
            │ └─ div.dsh-wp-subtask × N (text, no longer collapse)
            ├─Analysis (original details, keep as is)
            └─ Error text
```

- **Level 1 (task layer)**: One task card = one collapse unit.
- **Second level (step level)**: One step = one collapse unit; the step list consists of multiple independent collapse units.
- The two-level states are independent of each other: Collapsetask will not reset the Expand state of its internal steps; a certain step of Expand/Collapse does not affect other steps of the same task, nor does it affect the Expand state of task itself.

### 2.2 Why is it not Level 3 (clearly rejected plan)

| Rejected proposal | Reason for rejection |
|---|---|
| Apply another layer of collapse outside the entire section of "Do it in several steps" | The user needs to click three times from "see task" to "see a certain step"; and the step names are unknown, the user cannot first glance at how many steps there are and which step is stuck. Belongs to over-specification design. |
| Each "specific work" is separated collapse | After the steps are expanded, it is the content that the user actively wants to see; then collapse will turn one click into multiple clicks, and duplicate the existing "More details" `<details>` function. |
| Add "AllExpand/AllCollapse" at the top | This time the user only requires defaultcollapse and on-demand Expand; the global switch adds state coupling and misoperation surfaces, which will not be done in this issue. |
| Add height animation to collapse | It requires measuring height, processing asynchronous content and reduced-motion, with low benefits and high risks; only 160ms of arrow rotation is retained in this issue. |

### 2.3 default status

| scene | defaultstatus | Description |
|---|---|---|
| First load / Refresh | Alltaskcardcollapse | `defaultOpen=false` |
| ExpandAfter a certain task | Each step within the task is still separate | Only Show step summary line |
| CollapsesometaskthenExpand | Each step in the task remains in its previous state | panel uses `hidden` Hide but keeps it mounted, component state is not lost |
| 4 seconds automatic Refresh (same as session) | Expanded remains Expand, collapsed remains Collapse | The card has stable `key` (`session.sessionId`, `stage.id`) and is not used by uninstall |
| Refresh browser / re-enter the page | Back to Allcollapse | This issue does not do cross-Refresh memory, see §8 |

> defaultcollapse is **first rendering** semantics, not "force Collapse every time data Refresh". These two things must be separated, otherwise the user will be automatically Collapse 4 seconds after expansion, which will be regarded as a failure.

---

## 3. Clicking and opening and closing behaviors

| behavior | Specifications |
|---|---|
| Click anywhere in the summary row of task | Expand the task; click Collapse again. The entire row is a button (`button.dsh-wp-collapse-toggle`), not just a small arrow to click. |
| Click anywhere in the step summary row | ExpandThis step; click Collapse again. Only affects this step. |
| Click on the text/link/button in the Expand panel | To execute the content's own behavior normally, collapse must not be triggered (the content is outside the button; the click of the collapse container is only bound to the summary button). |
| click arrow | It is equivalent to clicking the entire row and is not processed individually. |
| Event bubbling | The click / Enter / Space of the summary button must be `stopPropagation()` to prevent double triggering when clicking on the outer layer of the card in the future. Currently `Collapse` is implemented. |
| Focus position when collapsed | The focus stays on the summary button (the user clicks it to close it); the focus is not dropped into the Hide area. If a scenario occurs in the future where "the code is active and the focus is in the panel", the focus must be moved back to the summary button; there is no such calling path in this issue. |
| focus when expanded | The focus is not automatically moved to panel; the user presses Tab to naturally enter the first focusable element of panel. |
| Network/data side effects when switching | Forbidden: do not send fetch, do not call plan update, do not change URL, do not write localStorage/sessionStorage, do not reorder session, do not change `activeSessions` filtering. |
| Visual feedback when switching | Arrow rotation (160ms; no animation under `prefers-reduced-motion`); panel instantaneous Show/Hide, no height animation. |
| Double click/connect dots | Each click flips once, and the final state is based on the last one; there must be no state misalignment of "click once to open, then click again to open" (state is managed by React, screenshot/test is based on `aria-expanded`). |

---

## 4. Summary field specifications

The summary line must be: **Be able to answer "What is this/which step, how much has been done, and what is the current status"** without writing.

### 4.1 First level: task card summary line

| Field | required | Accurate copy/source | When missing |
|---|---|---|---|
| taskName | Yes | `session.title` | Fallback `t('panel')`("task progress") |
| Completed/total | Yes | `This plan ${stats.done ?? 0}/${stats.total ?? 0} is ready`, read only `session.stats` | Missing values are treated as 0, not Hide |
| Status | Yes | `Pill(tone=phaseTone(session.phase), t('phase.' + session.phase))`, such as "Completed / Doing / Stuck / Finishing / Already Cancel" | `phase` default `pending` |
| Number of stuck | Retain (existing information, no regression) | `${stats.blocked ?? 0} stuck` | Show `0` |
| updated on | Optional | The current implementation is placed on the first line of the expanded panel (`dsh-wp-session-updated`), which is acceptable; it does not require the summary to be inserted to avoid congestion on narrow screens. | No rendering if there is no time |
| Content that does not enter the abstract | — | Progress percentage, number in progress/not started, responsible team, three sentences of Guide, downgrade prompt, error text, Analysis | All stays in the panel |

Example of accessible names (screen readers will concatenate the text within the button):
`Single sentence description 1+1=2 Benplan 1/1 Done 0 Stuck Completed`.

### 4.2 Level 2: Step Card Summary Row

| Field | required | Accurate copy/source | When missing |
|---|---|---|---|
| step name | Yes | `Step N: ${stage.name}` (existing `stageLabel`) | Name missingShow"Step N" |
| Completed/total | Yes | `${done}/${items.length} is done`, `done` is the number of `done` in `statuses` in this step, `items` is this step `stage.subtasks` | `subtasks` is missing by empty array, Show `0/0` |
| Status | Yes | `Pill(tone, stateText)`; `stateText` follows the existing rules before folding: `blocked>0 → "${blocked} is stuck"`; all completed → "all done"; there is `in_progress` → "doing"; otherwise → "not started yet" | Click "Not Started Yet" |
| Step goals/checkpoints/specific work | No (enter panel) | `stage.goal`, `stage.checkpoint`, `SubtaskRow` list | Not shown in abstract |
| Content that does not enter the abstract | — | Responsible person, method, acceptance, delivery, risk, progress bar of a single specific work | All stays in the panel |

**Caliber statement (written into UI semantics to prevent misreading)**: The second level `x/y` is the completion number of **this step**, not the entire task; the summary must retain the "Nth step" prefix, and it is prohibited to place the number of this step in a position without step context. Only `session.stats` (§5) is recognized for task level numbers.

### 4.3 The iron law of data sources (summary layer)

1. The `done/total/blocked` of task summary **can only** be `session.stats`, which has the same origin as the top statistics bar and the header "N task, split into M pieces of specific work".
2. The `done/items.length` of the step summary can only** follow the algorithm of `StageCard` before folding (this step `subtasks` × `statuses`), and must not be changed to read `session.stats`, nor can the task summary be backfilled after adding up each step.
3. `phase` always transparently transmits server-side results; it is prohibited to use `done === total` to re-derive "completed" on the client, otherwise "integrating" will be misjudged as "completed".
4. It is not allowed to add, Hide, filter or rearrange session before and after folding; `activeSessions` still only filters `phase === 'cancelled'`.

---

## 5. Statistics and state invariants (hard)

**Definition**: collapse is a pure display layer. The only changes allowed are `hidden`, `aria-expanded`, `data-open`, arrow direction, and focus ring. In addition, no number, status, sequence, or request may be changed.

| invariant | request | Counterexample (forbidden) |
|---|---|---|
| Top statistics bar | Before and after any combination of collapse/Expand, the four numbers remain unchanged word by word. | Reaccumulate based on expanded cards |
| Header summary | "The current summary of the latest tasks: N units, divided into M pieces of specific work" remains unchanged | Exclude collapsetask from the summary |
| task summary | Each card's `this plan x/y` is equal to the session `session.stats`; the sum of all valid cards is equal to the statistics bar | Recalculate using `stages.length`, `statuses.length`, DOM numbers |
| Summary of steps | Each step `x/y` is equal to the existing algorithm result of this step; the status judgment is not changed. | Add up each step and display it as task total |
| Status | `phase` and `stateText` completely use the pre-folding logic | Override `integrating` with "all done" |
| data request | Switching collapse does not send requests, does not reset polling, and does not lose loaded data. | Lazy loading plan when expanded |
| mount | panelThe content is still mounted when hidden (`hidden`), not uninstall | Conditionally rendering uninstallpanel results in `<details>` status loss and statistical recalculation. |

**acceptance caliber**: Based on the premise of "the same interface data, at the same time", the `statbar` text before and after recording folding and the summary text of each card must be equal verbatim; not "look similar".

---

## 6. Accessibility Requirements

| item | request | Current situation |
|---|---|---|
| Control semantics | The summary line must be native `<button type="button">`, without `div role=button`, without `<summary>` emulation | Satisfied (`client.ts:846-864`) |
| Expandstatus | `aria-expanded="true/false"` synchronizes with visual state | Satisfied |
| Related panel | `aria-controls` points to panel `id`; panel id is stable during the life cycle of component (`useState` is generated once) | Satisfied (`client.ts:816-818`) |
| Hide way | panel uses the native `hidden` attribute; when folded, the content cannot be focused and will not be read aloud by the screen reader. | Satisfied (`client.ts:867-871`) |
| Button accessible name | Composed of title + count + status text; no additional fixed `aria-label` coverage is required | Generated naturally from content |
| keyboard | Tab focus; Enter / Space fire once and only once (native button behavior; `onKeyDown` only prevents bubbling, not `preventDefault`) | Satisfied, covered by test |
| Focus is visible | `:focus-visible` Show 2px brand color stroke, offset 2px | Satisfied (CSS 516) |
| Tab order after collapse | HideLinks/buttons within the panel do not enter the Tab sequence | Guaranteed by `hidden` |
| Nested buttons | No buttons/links are allowed inside the summary button; `Pill` is `span`, which is allowed | Satisfied (`Pill` see `client.ts:727-729`) |
| arrow | Pure decoration, `aria-hidden="true"` | Satisfied |
| Screen reading report | When focusing, it reads "<task name>...collapse/Expand button"; no additional live region is required | dependency `aria-expanded` |
| Color | The status cannot rely on color alone: there must be status text in `Pill`; the count must have numbers. | Satisfied |
| Dynamic updates | When polling for 4 seconds to update numbers, it does not interrupt the user's focus, does not automatically Expand/Collapse, and does not move the focus. | Requires regression verification (see AC9) |
| Escape | **Not required** Use Escape Collapse (native disclosure mode does not have this convention; adding it will confuse it with the elastic layer habit) | Not doing this issue |

---

## 7. Mobile terminal and touch requirements

| item | request |
|---|---|
| touch target | Summary button `min-height ≥ 44px`, the entire line can be clicked, and the width fills the card content area; no small arrows are required. |
| touch delay | Buttons retain `touch-action: manipulation` to avoid double-click scaling delays. |
| hover | "Only hover can discover collapse" designs are not allowed; arrows and summary lines are recognized in a static state. |
| Narrow screen line wrapping | Under the width of 320px / 375px, task name, count, and status pills are allowed to wrap; horizontal scrolling and text truncation are not allowed (do not use `text-overflow: ellipsis` to truncate key counts/status). |
| Two level spacing | Maintain the existing ≥10px spacing between step rows and between step rows and taskpanel edges to avoid accidentally touching adjacent rows. |
| Nested accidental touch | Clicking the step summary must not be Collapse the parent task; clicking task summary must not be Expand any step. |
| long text | Title and abstract `overflow-wrap: anywhere`; enlarge to 200% font size without cropping or overlapping. |
| animation | `prefers-reduced-motion: reduce` when Off arrow transition; panel height animation is not introduced. |
| safe zone | Do not change the existing `env(safe-area-inset-bottom)` and scrolling container; collapse does not change the overall scrolling method of the page. |

---

## 8. collapse state memory (conclusion of "to be confirmed" item)

**Conclusion: This issue does not do cross-Refresh persistence; only the component status within the page is retained. **

| scope | behavior | Reason |
|---|---|---|
| within the same page session | The Expand/Collapse status is retained, including after 4 seconds of polling and re-rendering | component `key` is stable, uncontrolled and the state is not lost; this is the minimum requirement for "not interrupting the user" |
| Browser Refresh / re-enter | All returns to collapse | The user explicitly requested "defaultcollapse"; persistence will make "default" invalid, and the old Expand state will cover up the new task |
| Cross-device/cross-tab | Out of sync | No such requirement |
| storage | Do not write localStorage, sessionStorage, cookie, URL | Avoid state version/cleanup/multiple session crosstalk issues; reduce regression surfaces |

If the product really needs to be "remembered after refreshing" in the future, it should be a separate item. The key suggestion is `dsh-workplan:collapsed:<sessionId>:<level>`, with version number and expiration cleanup; **does not belong to the scope of this acceptance**.

---

## 9. acceptance condition (can be executed directly)

| No. | scene | pass standard |
|---|---|---|
| AC1 | first load | All cards: every `.dsh-wp-collapse-panel` is `hidden`; every summary button `aria-expanded="false"`; the page only has the summary line, not the Guide/ProgressBar/Team/Step body. |
| AC2 | task summary field | Visible for each card: task name, `This plan x/y is ready`, `z is stuck`, status pill; the number is exactly the same as session `session.stats`; the status text is consistent with `phase`. |
| AC3 | task opening and closing | Click the summary line → `aria-expanded="true"`, panel `hidden=false`, and the arrow points upward; then click → All to restore. Clicking on the arrow has the same effect as clicking on the entire line. |
| AC4 | Step layerdefaultcollapse | After Expand task, each step only Show `Step N: name`, `x/y done`, status pill; step paneldefault `hidden`. |
| AC5 | Steps open and close independently | ExpandStep 1 does not affect step 2; click step 1 again Collapse; the same as taskThe status of other steps remains unchanged. |
| AC6 | Nesting is not accidentally touched | When the step summary is clicked, task does not trigger Collapse (`stopPropagation` takes effect); when the step summary is clicked, task does not trigger collapse. |
| AC7 | keyboard | Only Tab, Enter, and Space can be used to complete two-level opening and closing; the focus ring is visible; each key is only flipped once; the controls in the collapse panel cannot be tabbed. |
| AC8 | Screen reading semantics | The accessible name of the summary button includes the task name/step name, count, and status; the panel pointed to by `aria-controls` actually exists; the arrow is not read aloud. |
| AC9 | Statistics remain unchanged | Taking "Allcollapse" as baseline, after any combination of Expand/Collapse: the four numbers of the statistical bar, the page header summary, the summary number of each card, and the summary number of each step remain unchanged word for word; the status text remains unchanged. |
| AC10 | automaticRefresh | After waiting for ≥2 polling cycles (about 8s) for Expand, the status of Expand is maintained; the number only changes with the interface data; the focus is not taken away. |
| AC11 | No side effects | There are no network requests, no URL changes, and no storage writes during the switch to collapse; the plan/status interface data is not modified. |
| AC12 | Mobile terminal | 320px and 375px viewports: summary row height ≥44px, full row clickable, no horizontal scrolling, count and status are not truncated, 200% font size does not overlap; no arrow animation under reduced-motion. |
| AC13 | Refresh semantics | After Refresh the browser returns to the full collapse state of AC1 (this issue is explicitly not remembered). |

**Suggested implementation of test**:

1. component level: Use the hook-aware harness of `tests/collapse.test.ts` (supports lazy initial value and function-style `setState`), mounts the `Dashboard` fixture, asserts all panel `hidden === true`, summary text, state flip after click, and statistical text remains unchanged.
2. Interactive level: Use full-page rendering of `client-render.test.ts` to assert that the defaultcollapse text is still there (panel `hidden` but the content is mounted), but be aware of its simple `useState` stub Do not perform lazy initialization/function-style updates (`tests/client-render.test.ts:83-89`). If you want to test clicks in this file, you must upgrade stub, otherwise the id generated by `Collapse` will become function, and the click will not be re-rendered.
3. Manual level (login required): After logging in, open panel in `http://127.0.0.1:3080`; DevTools executes `Array.from(document.querySelectorAll('.dsh-wp-collapse-panel')).every(p => p.hidden)` should be `true`; record the text of the statistical bar, and compare it after repeated opening and closing; cut 320px Device emulation; just use the keyboard to go through it; turn on VoiceOver and spot check the two summary buttons.

---

## 10. Key wiring points for the implementer (currently snapshot has been implemented according to this)

- task layer: `SessionCard` (`client.ts:1050`) retains `article.dsh-wp-session` (tone border/rounded corners/padding) in the outer layer, and uses `Collapse` in the inner layer, passing `className='dsh-wp-session-collapse'`, `panelClassName='dsh-wp-session-body'`, `title`, `meta=[this plan count, stuck number]`, `badge=status pill`, `defaultOpen=false`; the rest of the content is used as children.
- Step layer: `StageCard` (`client.ts:961`). The outer layer retains `section.dsh-wp-stage` (tone border), and the inner `Collapse` is passed. `className='dsh-wp-stage-collapse'`, `panelClassName='dsh-wp-stage-body'`, `title=Step N: name`, `meta=this step x/y`, `badge=this step status`, `defaultOpen=false`; `goal/checkpoint/SubtaskRow` as children.
- Unmoved part: `SubtaskRow` body and `<details>`, `Analysis`, `TurnCard`, `Dashboard`'s `activeSessions`/`totals`/stat bar, `plan.ts`'s `computeStats`/`planPhase`, and `host.ts`/`runtime.ts`.
- Found boundaries (**not introduced by collapse**, for deciding whether to repair separately): `StageCard` When `stage.subtasks` is empty, `done === items.length` is `0 === 0`, and Show `0/0 done` + tone `done` + status "all done". This is the logic that existed before folding; if you want to repair it, you should open defect separately and do not use collapse to change the status caliber.
- Parallel modification reminder: During this survey 22:33→22:37, `client.ts` changed from 1367 lines to 1384 lines, and the wiring was implemented in parallel; re-confirm the current wiring with `shasum` and `grep` before implementation/review, do not just believe in this line number.

---

## 11. Don’t make a list (to prevent over-design)

- Do not perform cross-Refresh/cross-tab memory.
- Don't do "AllExpand/AllCollapse".
- Do not do the third level (the entire step list, individual specific tasks).
- No panel height animation, no scroll positioning/ceiling.
- The statistical caliber is not changed, the `phase` judgment is not changed, the interface is not changed, and new dependency is not added.
- No new locale copy is added (this specification reuses existing keys: `panel`, `scopeThis`, `stats.done`, `stats.blocked`, `phase.*`, `steps`, `stepPrefix/stepSuffix`, `updatedAt`, `helpDone`); if Show is to be "N steps in total" in the future, it is necessary to supplement Chinese and English and handle English singular and plural numbers at the same time, which is not required in this issue.

---

## 12. Unverified and Risks

| item | Status |
|---|---|
| Online real DOM / Pixel / iPhone real machine | **Unverified** (panel needs to log in, T1 measured 401 without login) |
| The Expand status is maintained under 4 seconds of polling. | The code is deduced to be maintained (stable key + uncontrolled state) and has not been verified on the real page. |
| Screen reading software actual broadcast | Not tested using VoiceOver/NVDA, only checked according to ARIA specification and component structure |
| Parallel workflow continues to modify files | It may exist; subject to the final `shasum` and test results |
| empty step boundary | Found, it belongs to existing logic and has not been modified. |

**Risk Control**: The core of this specification is to decouple "collapse" from "Statistics/Status" - the summary only reads the existing data source, and collapse only changes the visibility. As long as §4.3 and §5 are complied with, the previous "4 pieces / 5 pieces / 12 pieces" mixed caliber regression will no longer appear.

# dsh-workplan Progress area graphic design (T3)

- Date: 2026-10-28
- Role: Designdepartment T3 (Interaction/Visual Design)
- Target version: **1.5.0** (follow T4’s version solution)
- Status: **Design draft, no source code has been changed**; Q1–Q3 are still to be confirmed by the user. This article is designed according to the recommended caliber of T2, and the impact of the changes is given.
- upstream: [T1 positioning report ](./progress-visualization-locate-20261028.md), [T2 clarification list ](./progress-visualization-clarify-20261028.md)
- Constraint source: [Visual refinement specification ](./visual-refinement-spec.md), [1.5.0 versionupgrade and rollback ](./version-upgrade-rollback-1.5.0-20261028.md)

---

## 0. One sentence plan

Replace "only the 0% + 54×5px, completely invisible mini bar at 0% written in the `title` attribute" in the collapse card with **resident chart area**:

> **44px donut chart + 24px percentage + "This plan X/Y is done" + one line of current step + 8px four-segment bar + 11px status legend + 6px phase step bar**

After expansion, add **"step-by-step progress"** details (each 4px progress bar + status text). At 0%, the composition bar is not empty (the "not yet started" segment covers the entire bar), the ring track is bolded, and the phase block is outlined with a dotted line groove + the current phase, so "0%" itself can be seen, instead of being blank.

---

## 1. Preliminary confirmation and design assumptions

### 1.1 hypothesis (from T2 recommended caliber)

| No. | hypothesis | If the user changes the answer, the impact on this design will be |
|---|---|---|
| Q1 | Three red circles = ① card meta row, ② group header summary, ③ empty group "0/0 + completion rate no data yet" | If Q1=No, the target area changes and this plan needs to be redone. |
| Q2 | **2C: Scale + What you are currently doing** | If 2A (only look at the proportion): Delete the "Current Step" line, and the card height is −18px; If 2B: Reduce the large percentage to 16px |
| Q3 | **3A: Only upgradecollapse header, chart remains after two groups** | If 3B/3C: The card part of this plan remains unchanged, just put the same chart component into the overview area; if 3B removes the two subsequent charts at the same time, another evaluation of `client-render.test.ts` is required |
| Q4 | **4A: Inline SVG** (SVG is used for donut charts, CSS is used for composition bars/step bars, canvas charts are not introduced) | If 4B: Need to add Chart.js instance and destruction logic, change test method to canvas snapshot, not recommended |
| Q5 | **5A: Empty groups no longer render summary sentences** | This design is refined to "only delete the text summary and keep the `—` ring", see §7.6 |
| Q6 | **1.5.0, the top statistics bar does not move** | If 1.4.4: only change the `package.json` version strategy without affecting the vision |

### 1.2 This design has two refinements of T2 (test needs to be synchronized during implementation)

1. **The "0 stuck" badge is no longer rendered when blocked = 0**. This number is borne by the new status legend "0 is stuck"; the red badge only appears when blocked > 0 to avoid the noise of "0 is also red". Therefore, the `0 stuck` assertion in `tests/session-collapse.test.ts:298` needs to be changed to the legend text `stuck 0`.
2. **Card mini bar size changed from 54×5px to “full line width × 8px”**. 54px width cannot serve as a chart at 0%; the entire line width can accommodate the four-segment composition and phase color block. This value is different from the "56×4 four segments" target of `docs/visual-refinement-spec.md` §2, and a 1.5.0 exception needs to be added to the documentation §2 (see §12.2). test locked `.dsh-wp-mini-fill--done { background: var(--dsh-wp-done) }` **remains unchanged**, `tests/status-colors.test.ts` does not need to be changed.

### 1.3 This design does not

- No changes to the server: `src/runtime.ts`, `src/plan.ts`, `src/host.ts` (except T4’s `meta.version`) zero changes.
- Data semantics are not changed: `stats.progress` is still weighted progress, and the maximum percentage of cards is still `done/total`.
- No new dependency: `chart.js` already exists and this solution does not add new usage; no new network requests, timers, and global status are added.
- `TaskBars` / `GroupCharts`.
- The geometry and copy of `GroupRing` are not changed (only `data-zero` and the zero track are bolded).

---

## 2. Design goals (7 acceptable items)

| No. | target | Measurable diameter |
|---|---|---|
| G1 | 0% visible | At 0/8: the large percentage "0%", the entire gray "Not started yet" component bar, the bold ring track, and the current phase stroke, all four appear at the same time |
| G2 | scale readable | Percent font size ≥24px, font weight 700; ring chart diameter ≥44px; component bar height ≥8px, width ≥200px |
| G3 | Current step is visible | The collapse status is Show "working · task title · department"; when there is no progress, Show "has not started yet" or "all is done" |
| G4 | Extraordinarily eye-catching | When blocked > 0: red component segment + "N is stuck" badge + red phase block + `data-alarm="true"`; when blocked = 0, no red will appear |
| G5 | Don't rely on color | Both rings/bars are `aria-hidden`; the same information appears as text (percentage, count, legend, status words); still readable by people with color vision impairment |
| G6 | Do not add dependency, do not change the data source | `package.json` dependencies remain unchanged; new code only uses existing React/SVG/CSS; zero changes to the server |
| G7 | No rewinding above the fold | Under the 440×888 viewport, the chart areas of the two plan cards in the real-time group appear completely on the first screen (subject to actual measurement by DevTools) |

---

## 3. Visual hierarchy

### 3.1 hierarchy table

| layer | content | Font size/weight | Color | function |
|---|---|---|---|---|
| L0 container | plan card (existing tone top edge 3px) | — | Existing | card identity |
| **L1 Protagonist** | **24px percentage + 44px ring** | 24 / 700 | `label-primary`; arc `done-ink` | Read "How much did you do" in 3 seconds |
| **L1 Protagonist** | **8px four-section bar** | — | done/active/error/idle | See the volume of "completed/in progress/stuck/to be done" at a glance |
| **L1 Protagonist** | **6px phase step bar** | — | four states | See "How many steps to take" at a glance |
| L2 support | "This plan X/Y is ready" | 12 / 400 | `label-secondary` | Restore percentages to verifiable quantities |
| L2 support | Current step line | 12 / 400 | `label-secondary` + 6px status point | Answer "What are you doing now?" |
| L3 annotation | Status legend (4 items) | 11 / 400 | `label-secondary` | Explain the four sections of color and quantity |
| L3 annotation | phase title / legend title | 11–12 | — | Hover to add, not the only entrance |
| L4 abnormality | "N is stuck" badge | 12 / 650 (reuse existing alert class) | Mixed red 5.16:1 | Exception must be thrown |
| L5 meta information | phase card title, logo, Expandpanel | 16/650、11–16 | Existing | Don’t steal the protagonist |

### 3.2 Why is this level

- **Maximum percentage**: The core of the user's circle drawing is "0/8 can't see the progress", and numbers are the most direct answer.
- **Answer one question for each of the three graphics of ring + bar + step bar**: ring = total proportion, bar = composition, step bar = phase position. The three do not repeat the same code.
- **Text always coexists with graphics**: Graphics are accelerators, not the only source of information; this also satisfies the project's principle of "color is not the only encoding".
- **Exception only occurs when there is a true exception**: 0 There is no longer a red badge when stuck, and red returns to a "meaningful color".

---

## 4. Data mapping (sole source, front-end derivation)

### 4.1 input

`SessionCard` has obtained `session` (including `stats`, `statuses`, `stages`, `phase`). The All data has been delivered in `serialisePlan`, **no need to add new fields on the server side**.

### 4.2 calculation rules

```ts
// Total progress (by piece, non-weighted)
total   = max(0, Number(stats.total) || 0)
done    = clamp(Number(stats.done) || 0, 0, total)
blocked = clamp(Number(stats.blocked) || 0, 0, total - done)
active  = clamp(Number(stats.inProgress) || 0, 0, total - done - blocked)
pending = max(0, total - done - blocked - active)
percent = total > 0 ? Math.round((done / total) * 100) : null   // 0..100
```

- When `percent === null` (total = 0) is "-", no arc, composition bar or step bar is drawn; the card still has the title and logo.
- Dirty data in `done > total` is clamped, never 101% / NaN / Infinity.

### Derivation of 4.3 phase

```ts
// Each stage:
stageTotal   = stage.subtasks.length
stageDone    = Σ(status === 'done')
stageBlocked = Σ(status === 'blocked')
stageActive  = Σ(status === 'in_progress' || status === 'running')
stagePercent = stageTotal > 0 ? Math.round(stageDone / stageTotal * 100) : 0

tone = stageBlocked > 0 ? 'blocked'
     : stageTotal > 0 && stageDone === stageTotal ? 'done'
     : (stageActive > 0 || stageDone > 0) ? 'active'
     : 'pending'
```

- Missing subtasks in `statuses` are counted as `pending`; when `stages` is missing or empty, the step bar is not rendered, and the rest is as usual.
- The order of phase strictly follows the original order of `session.stages`; the width of each section of the step bar is **equal** (one section = one step), and is not weighted by the number of task - to avoid "step 2 being wider than step 1" being misinterpreted as workload.
- `currentStageId`: the first phase with `stageActive > 0`; if not, then the first phase with `stageDone < stageTotal`; if all are completed, there will be no current phase. Only add `data-current="true"` to one phase.

### 4.4 "Current step" state machine

| Conditions | copywriting | data-state | Colorful |
|---|---|---|---|
| There is `in_progress` status (take the latest one from `startedAt`; if it is missing, the first one) | `Doing · {title} · {dept}` | `active` | active orange |
| Nothing in progress, but has `blocked` status | `Stuck · {title} · {dept}` | `blocked` | error red |
| Nothing in progress/stuck, `done === total && total > 0` | `It's all done` | `done` | done-ink blue |
| None in progress, but `stats.inProgress > 0` (details not synchronized) | `Doing {n}` | `active` | active orange |
| The rest (including total = 0) | `Not started yet` (this line is not rendered when total = 0) | `idle` | idle gray |

- The delimiters should always be ` · `, and Chinese colons should not be written to ensure that the English interface is also valid.
- If `title` is too long, the single line is omitted, and the `title` attribute contains the full text; department uses `deptName(t, id)`.
- This line is not a link, and information appears without hover.

### 4.5 The relationship between two percentages (must be stated clearly)

| indicator | formula | Appear location | copywriting |
|---|---|---|---|
| Completion rate (by piece) | `done / total` | collapse card 24px large percentage + ring | `0%` + `This plan 0/8 is ready` |
| Overall progress (weighted) | `stats.progress` (each item is weighted by its own progress) | Expandpanel "Step-by-step progress" header | `Overall progress (weighted) 35%` |

The two do not add up or replace each other. Keep the weighted `stats.progress` in Expandpanel, and clearly mark "weighted" to prevent users from taking 0% (by piece) and 70% (weighted) as a contradiction. The `Progress` bar in the old panel is only reserved for the subtask row (`SubtaskRow`), and the one at the plan level is replaced by "step-by-step progress".

---

## 5. Compact layout (collapse card, default visible)

### 5.1 wireframe (taking a 440px viewport and card content width of approximately 340–368px as an example)

```
┌──────────────────────────────────────────────────────────┐
│ ▸ plan title (16/650, up to two lines) [In Progress] │
│                                                          │
│ ╭───╮ 0% plan 0/8 Done [1 stuck] │
│ │ 0 │ ● Currently doing · Checking task type · Engineering research and development │
│  ╰───╯                                                   │
│ ███ onto the
│ ● Done 0 ● Working on it 1 ● Stuck 0 ● Not started yet 7 │ ← 11px Legend
│ ▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮ ▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮ │ ← 6px phase step bar (3 segments)
└──────────────────────────────────────────────────────────┘
```

> When 0% and nothing is in progress: the second line becomes "● Not started yet", the entire component bar is a gray "Not started yet" segment, and the step bar is 3 dotted empty slots; there is still 24px "0%" and a thick ring track.

### 5.2 structure (HTML/React hierarchy)

```
span.dsh-wp-planviz[data-percent][data-total][data-done][data-blocked][data-zero][data-alarm]
├─ span.dsh-wp-planviz-gauge[aria-hidden="true"]
│  └─ svg.dsh-wp-planviz-ring (44×44, viewBox 0 0 44 44)
│ ├─ circle.dsh-wp-planviz-ring-track (r=18, stroke=4, no fill)
│ └─ circle.dsh-wp-planviz-ring-arc (only rendered when percent>0)
├─ span.dsh-wp-planviz-head
│  ├─ strong.dsh-wp-planviz-pct            "0%"
│ ├─ span.dsh-wp-planviz-scope "This plan 0/8 is ready"
│ └─ span.dsh-wp-planviz-alert "1 is stuck" (blocked>0 only)
│ └─ span.dsh-wp-planviz-now[data-state] (as the second line of head)
│     ├─ i.dsh-wp-planviz-now-dot
│     └─ span.dsh-wp-planviz-now-text
├─ span.dsh-wp-planviz-bar.dsh-wp-mini[aria-hidden="true"]
│  └─ span.dsh-wp-mini-fill--done|active|blocked|pending × 1..4
│ Each band has data-kind, data-count, and the width uses flex-grow=count, min-width=4px
├─ span.dsh-wp-planviz-legend
│  └─ span.dsh-wp-planviz-legend-item × 4
│     ├─ i.dsh-wp-planviz-dot
│ └─ "Done 0" / "Working on 1" / "Stuck 0" / "Not started yet 7"
└─ span.dsh-wp-stepper[aria-hidden="true"] (rendered at stages 1..12)
   └─ span.dsh-wp-stepper-seg[data-stage-id][data-tone][data-current][data-done][data-total] × N
      └─ span.dsh-wp-stepper-fill (width=stagePercent%)
```

**Why use `data-*` to carry numbers**: The existing test renderer will discard the object/function attribute (`style` object does not enter HTML), so all acceptance numbers must be written to `data-*` and visible text at the same time; use CSS for color/width, and do not rely on test to read inline style.

### 5.3 Key size and layout

| element | value | Description |
|---|---|---|
| grid within card | `44px minmax(0,1fr)`; column spacing 8px; line spacing 5px | Ring fixed to left, text retractable |
| ring | 44×44，`r=18`，`stroke-width=4`，`viewBox 0 0 44 44` | Same geometry as the group headband, visually homologous |
| large percentage | `24px / 700 / line-height 1.05 / letter-spacing -.4px / tabular-nums` | old 12px → 2x; main text color |
| counting sentences | `12px / 400 / 1.4`，`label-secondary` | Keep the original text of "This plan X/Y is ready" |
| Anomaly Badge | `12px / 650`, `padding 1px 8px`, rounded corners 999, reuse `.dsh-wp-group-alert` | Only if blocked>0 |
| current step | `12px / 400 / 1.4`, single line omitted; point 6×6 | tag + title + department |
| Constituent strip | Whole line width × 8px; four paragraphs; 2px between paragraphs; minimum paragraph 4px | old 54×5 → whole row×8 |
| Legend | `11px / 400 / 1.5`; item spacing `2px 10px`; points 6×6 | 4 items; narrowed line breaks |
| step bar | Full line width × 6px; between paragraphs 3px; rounded corners 2px | 1 segment = 1 phase |
| Added height to card | About +70~90px (single line title ~135px, double line title ~157px) | After implementation, the actual measurement of DevTools shall prevail. |

### Four visible signals for 5.4 0% (core acceptance)

1. **24px "0%"**: No longer a number in the 12px secondary color.
2. **Bold zero track**: `percent === 0` When the ring track cuts from `rgba(148,163,184,.30)` (1.27:1) to `rgba(100,116,139,.80)` (about 3.1:1), the 4px ring is clearly visible; no arc is still drawn (no arc is generated) `strokeDasharray`).
3. **The entire gray bar**: When `pending = total`, the entire bar is covered, and the segment is `idle` gray (8px high); it is not an "empty track".
4. **Dotted phase slot + current phase stroke**: Each unstarted phase is a 1px dashed slot, with the current outer stroke 1.5px.

> Any two of these four items appearing at the same time are enough to make 0% no longer "blank"; test locks at least 1–3 items.

### 5.5 Height budget and first screen geometry

Estimated based on screenshots with the same size **440×888 CSS px** (must be measured after implementation):

| area | height |
|---|---|
| panelHeader + Title/Subtitle/Refresh | ~136 |
| Top 5 bars of statistics | ~132 |
| scope note | ~32 |
| Live Group Header (44 Rings + Summary) | ~70 |
| Two plan cards (~157 each, double line header) | ~314 + 16 gap |
| group padding | ~28 |
| **Total** | **~728** |

Both cards can be seen completely within 888px of the first screen; if the actual measurement exceeds the limit, give priority to the Hide legend (11px line) instead of reducing the main character. Added downgrade rules for short screen (`max-height: 720px` and `max-width: 600px`): Hide legend and step bar, retain ring + percentage + composition bar + current step, the card is about 118px, two cards can still enter the 667px first screen (estimate, need actual measurement).

---

## 6. Complete layout (Expandpanel, "step-by-step progress")

### 6.1 wireframe

```
┌ Step-by-step progress Overall progress (weighted) 35% ┐
│ 1 in progress · 0 stuck · 7 not started yet │
│ ● Step 1: Answer directly ▬▬▬▬▬▬ 1/1 All done │
│ ● Step 2: Verify the source ▬▬▬▬▬▬ 0/3 Working on it │
│ ● Step 3: Deliver results ▬▬▬▬▬▬ 0/4 Not started yet │
└────────────────────────────────────────────────────────────────┘
```

- Location: In the Expand panel, **replace the old plan level `Progress` + `.dsh-wp-progress-meta`** (`src/client.ts:1374-1378` area), retain the original order of "Updated on", "Guide", "department" and "Steps".
- Only rendered when `open === true` (`open? h(PlanOverview...): null`), collapse state DOM does not repeatedly output a set of charts.
- Do not repeat the 44px ring in Expandpanel: the same indicator is not drawn twice on the same screen; the Expand state adds the new information "phase decomposition".

### 6.2 Specifications

| element | value |
|---|---|
| container | `padding 12px`；`border 1px solid border-l1`；`border-radius 12px`；`background bg-layer-2`；`display grid; gap 8px` |
| title row | `Step-by-step progress` 12/600 `label-secondary`; right side `Overall progress (weighted) X%` 12/400 `label-secondary` |
| Statistics line | `{active} is working · {blocked} is stuck · {pending} has not started yet` 12/400 `label-secondary` |
| phase row | `grid-template-columns: 7px minmax(0,1fr) 48px auto auto`; column spacing 8px; row height 28px; inter-line `border-top 1px border-l1` (none in the first row) |
| phase points | 7×7 dots, color = tone |
| phaseName | `13px / 600` Main text color; single line omitted; `Step N: {name}` |
| phase Articles | 48×4px track + padding; padding width = `stagePercent%`; padding color = tone |
| phase count | `12px / 400` secondary；`done/total`；tabular-nums |
| phasestatus | `11px / 400` secondary; `All done / currently doing / {n} stuck / not started yet` |
| Currentphase | `data-current="true"`: the entire line `background rgba(249,115,22,.06)`; the main color of the name; click active |
| Complete phase | Name primary; bar done blue; status "all done" |
| blockingphase | Point/bar error red; status text still uses secondary (red is only for noodles, 12px red text is not up to standard) |

### 6.3 Relation to old `Progress`

- The old block at level plan (`Progress` 8px bar + "overall progress X% / N in progress · M not started yet") was replaced by the new block.
- `Progress` component itself is reserved: the line subtask is still in use and cannot be deleted.
- The weighted value of `stats.progress` is retained in the upper right corner of the new block, and "(weighted)" is explicitly written; it is no longer mixed with the per-piece percentage using the same label.

---

## 7. Chart component specifications

### 7.1 `PlanRing` (ring chart)

| Properties | value |
|---|---|
| Size | 44×44（`viewBox 0 0 44 44`） |
| Orbit | `r=18`, `stroke=4`, `fill=none`, `stroke = var(--dsh-wp-ring-track)`; when `data-zero` is changed to `--dsh-wp-ring-track-strong` |
| arc | `r=18`，`stroke=4`，`fill=none`，`stroke=var(--dsh-wp-done-ink)`，`strokeLinecap=round`，`transform=rotate(-90 22 22)`，`strokeDasharray = arc C-arc` |
| 0% | **Do not render arcs** (do not output `strokeDasharray`), only keep tracks; this is a hard constraint of `group-summary.test.ts` |
| 100% | `arc = C`, `gap = 0`; round linecap allows slight overlap without additional processing |
| text | No text inside the ring; percentage is taken by the outer 24px text (the ring is `aria-hidden`) |
| animation | `transition: stroke-dasharray.28s ease`; `prefers-reduced-motion` under Cancel |
| null value | When `percent === null`, only the orbit is drawn, not the arc; external Show"—" |

### 7.2 Four segments constitute the bar

- The order is fixed: done → active → blocked → pending; the order is consistent with the `Donut` legend.
- Each paragraph: `flex-grow = count`, `flex-basis: 0`, `min-width: 4px` (count>0), `border-radius: 999px`, `height: 100%`, `gap: 2px`.
- The segment with count=0 is not rendered (does not occupy space); when all four segments are 0 (total=0), the entire segment is not rendered.
- 8px high, full line width; the outer layer `background: var(--dsh-wp-track)` is only exposed in the gaps between paragraphs.
- Color: done `var(--dsh-wp-done)`, active `var(--dsh-wp-active)`, blocked `var(--dsw-alias-state-error-primary)`, pending `var(--dsw-alias-state-idle-primary)`. **Keep existing `.dsh-wp-mini-fill--*` class names and colors** and do not touch the `status-colors.test.ts` lock.
- Each paragraph `data-kind` / `data-count`; outer layer `aria-hidden="true"`; the number is borne by the legend text.

### 7.3 phase step bar

| tone | Orbit | padding | extra |
|---|---|---|---|
| done | `--dsh-wp-track` | done blue, width 100% | — |
| active | `--dsh-wp-track` | active orange, width = stagePercent | If done=0, start 2px orange on the left |
| blocked | `--dsh-wp-track` | error red, width = stagePercent | `inset 0 0 0 1px error` stroke |
| pending | transparent | None | `1px dashed var(--dsh-wp-track-strong)` |

- The segment widths are equal (flex:1); each segment `min-width: 0`; phase number 1–12 renders, >12 does not render (avoid each segment <8px).
- Current phase: `outline: 1.5px solid var(--dsh-wp-active-text); outline-offset: 1px`; the entire Hide when downgrading to short screen.
- Each paragraph `title = "Step N: {name}, {done}/{total} is done"`; `aria-hidden`.

### 7.4 status legend

- 4 fixed sequences: `Done {done}`, `Doing {active}`, `Stuck {blocked}`, `Not started yet {pending}`.
- Reuse existing locale keys: `stats.done` / `stats.inProgress` / `stats.blocked` / `stats.pending`, **No new copy key**; consistent with the wording of the "State Distribution" legend at the top.
- 11px / 400 / secondary; points 6×6; numbers `tabular-nums`; `flex-wrap: wrap`, narrow screen two lines.
- The legend is not "appears on hover"; it is the only text at 0% that explains "full gray = not started yet".

### 7.5 abnormal highlighting (blocked)

Four-layer signal, All is triggered by `blocked > 0`:

1. The component bar appears with red segments (width by blocked number).
2. The `.dsh-wp-group-alert` badge appears in the header `{n} is stuck` (reusing the existing 5.16:1 mix of red).
3. Corresponding to phase block: red stroke + red fill (step bar); Expand state phase row dots/bars turn red.
4. Root node `data-alarm="true"` (for test and theme expansion).

No additional red frame is added, and the top edge of the card is not changed (the top edge is already controlled by the existing `tone`).

### 7.6 empty group (circle ③)

| item | Process |
|---|---|
| Group header summary for `total = 0` | **Does not render** The entire sentence "Unfinished 0 / Completed 0 (completion rate no data yet)" |
| `GroupRing` | **Reserved**, Show "-", `data-percent="none"` is retained; it is a "no data" symbol, not noise, and maintains the group header layout |
| Empty body | Keep "the unfinished task" / "No tasks in progress yet" |
| Group header aria-label | Continue to use `groupAriaEmpty` (existing, including group name and plan number) |
| 0% but total>0 group | The summary is as usual "Unfinished N / Completed 0 (completion rate 0%)"; the track is bold + "0%" label |

> This is a refinement of T2 Q5=5A: delete the text summary and do not delete the "-" ring. test only changes the summary sentence assertion, `data-percent="none"` and `dsh-wp-group-ring-label">—<` remain unchanged.

---

## 8. Interaction, accessibility and theme

### 8.1 interaction

- The entire card header is still the only toggle (existing `button`); the chart area is not an independent button, and no new tab stops are added.
- Click anywhere on the chart = Expand/Collapse; keyboard Enter/Space retains existing behavior.
- No new information can be seen by hovering; all `title` is just supplementary.
- The Expand/collapse animation follows the existing 160ms chevron; no new displacement animation is added to the chart.

### 8.2 Accessibility

- Ring, composition bar, step bar: `aria-hidden="true"`; the information is carried by the text in the same button.
- Button readable name (example): `planTitle 0% Thisplan 0/8 Done In progress · Check task type · Engineering research and development Done 0 In progress 1 Stuck 0 Not started yet 7 In progress`. The information is complete but too long; this is a compromise between "readable at a glance" and "complete screen reading". `aria-describedby` can be added later to simplify it (not done this time).
- Color contrast (light color theme, calculated based on `#f8fafc` base):

| Purpose | Color | Contrast | Judgment |
|---|---|---|---|
| 24px percentage | `#0f172a` | 17.06:1 | ✅ |
| 12px count/current step/legend | `#475569` | 7.24:1 | ✅ |
| 11px legend/status text | `#475569` | 7.24:1 | ✅ |
| arc/finish point | `#0284c7`（done-ink） | 3.91:1 | ✅ Graphics ≥3:1 |
| Current phase stroke | `#b3571c` (active-text 70% mixed) | 4.67:1 | ✅ |
| zero orbit | `rgba(100,116,139,.80)` → `#828fa2` | 3.14:1 | ✅ Graphics ≥3:1 |
| red badge text | 80% error mixed | 5.16:1 (actual measurement of existing annotations) | ✅ |
| done/active/pending color side | Brand color | 2.65 / 2.68 / 2.45 | Only "face", all have text labels; the caliber is available according to the project |

- Color vision impairment: All four states have text (legends, phase status words); the shape "current phase" has a stroke, and "stuck" has a red segment + badge, not just by hue.
- `prefers-reduced-motion`: Circle arc transition Cancel; no new pulse animation is added (the existing group head pulse does not move).

### 8.3 theme and token

Added 2 new token (only added to `.dsh-wp` scope):

```css
--dsh-wp-track: rgba(148,163,184,.22); /* bar/phase slot background color */
--dsh-wp-track-strong: rgba(100,116,139,.80); /* 0% zero track & dotted line phase slot, ≥3:1 */
```

- No new hexadecimal color value is added; no new gradient is added (the `linear-gradient` count in this scheme CSS is 0).
- Dark color theme is automatically adapted by `--dsw-alias-*` and `color-mix`; `--dsh-wp-track` is a neutral gray, readable in both dark and light backgrounds.

---

## 9. Code placement and construction sequence

### 9.1 placement (All is in `src/client.ts`, zero changes on the server side)

| # | Position (positioned at existing anchor point, line number will float) | Change |
|---|---|---|
| C1 | After `GroupRing` (ca:1644) | Added `PlanRing({ percent, size })`; reuses the geometry and zero arc rules of GroupRing, but does not bring labels within the ring |
| C2 | Before `SessionCard` (ca:1336) | Added `PlanLegend`, `PlanStepper`, `PlanViz`, `PlanOverview` four pure functioncomponent |
| C3 | `meta:` array of `SessionCard` (approx:1356-1361) | Replace the old three segments (scope / mini / blocked) with `meta: h(PlanViz, {...})` |
| C4 | `SessionCard` panel (approx.:1374-1378) | `Progress` + `progress-meta` replaced with `open? h(PlanOverview, {...}): null` |
| C5 | CSS block (near `.dsh-wp-mini`, about:621) | Added `.dsh-wp-planviz*`, `.dsh-wp-stepper*`, short screen media query |
| C6 | `.dsh-wp` token chunk (approx:356) | Add 2 token |
| C7 | `SessionGroup` summary (approx:1671) | `summaryText = null` when `totals.percent === null`, and `.dsh-wp-group-sub` is not rendered |
| C8 | `GroupRing` root node (approx:1614) | `data-zero={value === 0}`; CSS zero track bold |
| C9 | LOCALE two places (zh about: 18, en about: 191) | Added two new keys `vizStageTitle` and `vizWeighted` (both Chinese and English, see §9.3) |

### 9.2 construction sequence (P0 → P2)

1. **P0 (Core)**: C1 + C2 (PlanRing/PlanViz) + C3 + C5 + C6 → collapse card chart.
2. **P0**: C7 + C8 → empty group with 0% group header.
3. **P1**: C4 + PlanOverview + C9 → Expand state step-by-step progress.
4. **P1**: Short screen downgrade media query.
5. **P2**: documentation, test, version, build, restart verification (T4/Main).

### 9.3 adds locale (must have one copy in Chinese and English)

| key | zh | en |
|---|---|---|
| `vizStageTitle` | `Step-by-step progress` | `Step progress` |
| `vizWeighted` | `Overall progress (weighted)` | `Overall progress (weighted)` |

- All obtains the value through `t()`; `tests/client-locale.test.ts` will scan the `t('...')` literal in `src/client.ts`, which must exist in both languages.
- Other copywriting reuses existing keys and does not add new ones.

### 9.4 explicitly does not do the implementation

- No new instance of Chart.js is introduced, canvas is not added, and dependency is not added.
- Do not add `useEffect` / timer / subscription.
- Do not change the `serialisePlan`, `deriveAggregates`, `Stats` types.
- Do not change the top statistics bar and the charts after the two groups.

---

## 10. acceptance criteria (objectively identifiable)

> Automatic items use `npm test` / `npm run check` / `node` to assert; manual items must be attached with screenshots or DevTools readings. **Items that have not been measured cannot be marked PASS**.

| ID | Type | acceptanceitem | pass standard |
|---|---|---|---|
| A1 | automatic | 0% have visible charts | 0/8 fixture: HTML contains `data-percent="0"`, `data-zero="true"`, visible text `0%`, `this plan 0/8 is done`; the composition bar contains `data-kind="pending" data-count="8"` |
| A2 | automatic | 0% no arc drawn | 0/8 `strokeDasharray` does not appear in card slices; rings only have track circles |
| A3 | automatic | Correct proportions | 3/8 → `data-percent="38"`, text `38%`; arc exists and dasharray length > 0 |
| A4 | automatic | current step | In progress: the text contains `working on` + title + department, `data-state="active"`; fully completed: `all done`; fully to be done: `not started yet`; no details but inProgress: `working on 1` |
| A5 | automatic | unusually highlighted | blocked=1: `data-alarm="true"`, including `1 stuck`, the composition bar contains `data-kind="blocked"`, corresponding to phase `data-tone="blocked"`; blocked=0: does not include the `stuck` badge, `data-alarm="false"` |
| A6 | automatic | phase color block | 3 phase → 3 `[data-stage-id]`, the tones are done/active/pending respectively; there is exactly one `data-current="true"`; the number of stages is consistent with `session.stages.length` |
| A7 | automatic | Legend | There are exactly 4 legend items, the texts are `Done X`, `Doing X`, `Stuck X`, `Not started yet X`, the numbers are consistent with the fixture |
| A8 | automatic | Empty group | total=0: does not include `completion rate no data`; still contains `data-percent="none"` and `dsh-wp-group-ring-label">—<`; empty text exists |
| A9 | automatic | dirty data | done>total, negative numbers, NaN: values such as `NaN`/`Infinity`/`undefined`/`101%` do not appear; clamping is used |
| A10 | automatic | No newdependency | `package.json` dependencies still only have `chart.js`; `src/client.ts` has no new `require('...')` |
| A11 | automatic | type/test | `npm run check` EXIT=0; `npm test` all green (including new test and updated 2 assertions) |
| A12 | automatic | version | `package.json`, `package-lock.json`, `src/host.ts` meta.version are all `1.5.0`; `client.js`/`lib/host.js` build product contains new class name/new version |
| A13 | Manual | Above the fold | 440×888 (DPR=3 equivalent): The chart areas of both plan cards are fully visible; screenshots are compared with the design draft |
| A14 | Manual | height/no overflow | Single line title card ≤160px, double line ≤180px; no horizontal scrolling; ring + percentage + counting sentence in the same line when the card width is ≥320px (counting sentence can be changed to 1 line at most) |
| A15 | Manual | narrow screen | 320px wide sidebar: no overflow; legend can be up to 2 lines; `working' line is omitted but `title` has full text; short screen 375×667, legend/step bar Hide and two cards enter the first screen |
| A16 | Manual | Darktheme | All new text in dark color ≥4.5:1, ring/zero track ≥3:1; no "grey text on white background" remains; screenshot |
| A17 | Manual | 0% real look and feel | Comparison of screenshots with the same size: before the transformation, the bar is not visible at 0%, but after the transformation, "0%", gray full bar, and dotted line phase slot can be seen at the same time. |
| A18 | Manual | accessibility | Tab can focus on the card, Enter/Space Expand; screen reading can read 0%, 0/8, four-state count; reduce the dynamic effect and no transition in the lower ring |
| A19 | Manual | runtime | restart DSH Web + plugin loads after refreshing 1.5.0; no error in the console; no 500 in the interface; no layout jump in Expand/Collapse |
| A20 | Manual | documentation | CHANGELOG 1.5.0, design documentation, and verification records are complete; screenshot naming and date can be traced |

### 10.1 Reference command for automatic acceptance (can be directly Copy after implementation)

```bash
cd <repo>

# 1) Type checking
npm run check

# 2) Full amount of test (client.js will be built first)
npm test

# 3) Only run the newly added progress chart test (if the test script supports --test-name-pattern)
node --test tests/progress-visual.test.ts

# 4) Confirm zero changes (baseline before construction, only expected file changes after construction)
md5 -q package.json src/plan.ts src/runtime.ts
shasum -a 256 src/client.ts client.js lib/host.js

# 5) Confirm that there is no new dependency
node -e "const p=require('./package.json'); console.log(Object.keys(p.dependencies||{}))"

# 6) Confirm 1.5.0 three places version
node -e "console.log(require('./package.json').version)"
node -e "const l=require('./package-lock.json'); console.log(l.version, l.packages[''].version)"
grep -n "version: '1.5.0'" src/host.ts
```

### 10.2 assertion skeleton for automatic acceptance (newly added `tests/progress-visual.test.ts`)

Use the same React stub / `render()` as `tests/group-summary.test.ts` (this renderer discards object properties, so assertions only use `data-*` and text):

```ts
// Fixtures: 8 pieces, 3 phase, 0 completed, 1 in progress
const zero = session({
  stats: { total: 8, done: 0, blocked: 0, inProgress: 1, pending: 7, progress: 12 },
  stages: [st1(3), st2(3), st3(2)],
  statuses: [inProgress('T4')],
})
const html = await renderDashboard([zero])

assert.match(html, /data-percent="0"/)
assert.match(html, /data-zero="true"/)
assert.match(html, /This plan 0\/8 is done/)
assert.match(html, /0%/)
assert.match(html, /data-kind="pending" data-count="7"/)
assert.equal(html.includes('strokeDasharray'), false) // 0% does not draw an arc
assert.equal(html.includes('NaN'), false)

// 3/8, 1 stuck
assert.match(html, /data-percent="38"/)
assert.match(html, /data-alarm="true"/)
assert.match(html, /1 stuck/)
assert.match(html, /data-tone="blocked"/)
```

> The specific selector is subject to the final DOM; the key is that the layering of "numbers enter `data-*`, copywriting enters text, and color/width enters CSS" remains unchanged.

---

## 11. test transformation list (must be synchronized during implementation)

| File | location | Current situation | Change to |
|---|---|---|---|
| `tests/session-collapse.test.ts` | :292-300 area | Assert that collapse card digest contains `0 stuck` | Change to assert that the legend `0 is stuck`; and add `!includes('0 is stuck')` |
| `tests/group-summary.test.ts` | :189 area | Assert that the empty denominator group contains `not completed 0 / completed 0 (completion rate has no data yet)` | DeleteThis sentence asserts; retain `data-percent="none"`, `—` loop, and empty text; add `!includes('Completion rate has no data yet')` |
| `tests/group-summary.test.ts` | :133 area | At 0% the live slice does not contain `strokeDasharray` | **No changes**; the implementation must ensure that the card ring is 0% and does not output dasharray |
| `tests/status-colors.test.ts` | :14 | `.dsh-wp-mini-fill--done` use `var(--dsh-wp-done)` | **No changes**; keep class name and color |
| `tests/client-render.test.ts` | :140 | Contains `thisplan` | **No change**; the new copy still contains "This plan X/Y is ready" |
| `tests/client-locale.test.ts` | full file | Scan `t('...')` literal | The two new keys must exist in zh/en; the rest are reused |
| `tests/progress-visual.test.ts` | new file | — | Cover at least A1–A9: 0%, 38%, 100%, total=0, dirty data, phase, legend, empty group |

**Why retain "This plan

---

## 12. documentation synchronization, version and release

### 12.1 version (follow T4, without repeating its details)

- `npm version 1.5.0 --no-git-tag-version` (change `package.json` and `package-lock.json` at the same time).
- Manually change `meta.version` of `src/host.ts:328` to `1.5.0`.
- Build: `npm run build` (tsc → dist → copy to `lib/` with root `client.js`).
- **restart DSH Web + Refresh page** can make `client.js` take effect; this subtask does not have this permission and needs main agent to execute.
- Rollback: `.backups/v1.4.3-pre-progress-viz-20261028-133958.tar.gz` for T4.

### 12.2 documentation that needs to be synchronized

| documentation | Change |
|---|---|
| `docs/visual-refinement-spec.md` | §2 Added 1.5.0 Exception: card mini-bar changed from 56×4 to full row×8; other chart specifications remain unchanged |
| `CHANGELOG.md` | 1.5.0 entry: graphical progress area (ring/percent/composition bar/legend/phase bar/current step), empty group summary simplification, test and version |
| this document | After implementation, change the "budget/estimate" to the actual measured value and add the verification record link. |

---

## 13. Risks and unverified items

| risk | influence | relieve |
|---|---|---|
| The card becomes taller and the second card falls off the fold. | Violation of G7 | 440×888 budget ~728px; short screen Hide legend/step bar; adjusted after actual measurement |
| Narrow sidebar (<300px) text wraps too much | Cards are chunkier | `minmax(0,1fr)` + omitted; legend two lines; `320px` actual measurement |
| "0 stuck" Delete caused the old test to fail | CI red | The modification has been listed in §11; the same submission as test is implemented |
| 0% The ring rail is bold and eye-catching | visual overload | Only bold when `percent===0`; >0 restore light rail |
| `color-mix` compatible | No mixed colors in old browsers | The existing code has been covered by `@supports`; the new style will be used |
| ExpandpanelDuplicate chart | visual redundancy | The Expand state only adds "step-by-step progress" and no longer draws the second ring/second component bar. |
| phasenumber >12 | The step bar is unreadable | The step bar is not rendered; the Expand state phase line is still intact |
| The screenshot of runtime is inconsistent with the source code version | acceptance misjudgment | Based on the built product hash + version number after refresh; unverified items are clearly marked |

**Not verified (this design phase)**:

- Real heights of 440×888 and 375×667 (budgets are estimates and need to be measured by DevTools).
- The actual look and feel of token is added under the dark theme (deduced according to token, no screenshots are taken).
- The screenshot corresponds to the DOM level consistency between the running instance and the 1.4.3 source code (T1 has been marked as unverified).
- `npm test` is not running (this subtask only designs and does not write build products).

---

## 14. Attached: Design decision record (why not another solution)

| decision making | Choose | Plans and reasons for giving up |
|---|---|---|
| chart pattern | Inline SVG ring + CSS strip | Chart.js canvas: requires instance life cycle, canvas is unmeasured, and increases in size; it is not used for this requirement |
| 0% expression | Bold ring rail + whole gray + dotted line phase slot + 0% large characters | Only amplify the percentage: 0% is still 0%, and does not solve the "empty"; only change the color: unfriendly for color weakness |
| current step | One line of text + status point | Only in `title`: touch screen can never be seen; put Expandpanel: collapse status and still don’t know what it is doing |
| phase diagram | The collapse state is a constant-width step bar; the Expand state is line by line | The collapse state draws a Gantt chart with the name phase: insufficient width; the Expand state repeats the loop: redundant |
| Legend | 4 items resident 11px | Hover prompt: Touch screen is not available; rely on color only: not satisfied with color |
| Empty group | Delete the summary sentence and leave the `—` ring | Delete all chained items: the group header layout is unbalanced, and "—" itself is a clear no-data symbol. |
| Expand status | Only add step-by-step progress | Draw another big circle: the same indicator appears twice on the same screen, which is a waste of the first screen |
| version | 1.5.0 | 1.4.4: Added visible chart and collapse card structure, according to semantics version should be minor |

---

## 15. Next step for main agent

1. Please confirm Q1–Q3 of §1.1 with this article to the user; if Q1/Q2/Q3 is changed, adjust according to the impact column of §1.1 before construction.
2. After the user confirms, press P0 → P1 of §9.2 for construction; press §11 for test to change simultaneously.
3. After construction, main agent **restart DSH Web and Refresh page**, press §10’s A13–A19 to do manual acceptance and take screenshots.
4. Update version and documentation (§12), replacing "estimate" with actual measured value.

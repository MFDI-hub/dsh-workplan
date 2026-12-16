# T2 Clarification of Question List - dsh-workplan "Circle Progress Area" Transformation (2026-10-28)

Status: **Only problems, no source code has been changed. ** pluginversion is still `1.4.3` (`package.json:3`, `src/host.ts:328`).
upstreamBased on: T1 location report [progress-visualization-locate-20261028.md](./progress-visualization-locate-20261028.md).

**task of this document: Use 3 must-answer questions + 3 default questions to determine "how to draw" before work is allowed to start. **

---

## 0. One sentence conclusion (for decision makers)

The existing "chart moving down" decision (`CHANGELOG.md:96`: *has been revised according to user selection B*, and is implemented in the comments of `src/client.ts:1962-1966`)
This is one of the direct reasons why "the circled part is not eye-catching" today. Therefore, this time it is not just about "enlarging the words".
Rather, it is necessary to let the collapse card bring up the graphics progress on its own without destroying the task card on the first screen again.
**This requires the user to make a decision in Q3, because the two targets physically occupy the height of the first screen. **

---

## 1. Facts that have been confirmed and do not need to be asked again (avoid repeated questions)

| facts | evidence position | Problems eliminated by this |
|---|---|---|
| Circle in three places = collapse status card meta row + group header summary + empty status, **not** Chart.js chart | `src/client.ts:1356-1361`、`1671-1673`、`1698`、`1732` | There is no need to ask "Which picture did the user circle?" |
| At 0% the minibar is **completely invisible**: the track is the same as the collapse button `--dsw-alias-bg-layer-2` | Track `src/client.ts:626`; Button `src/client.ts:759` | No need to ask "Is the screen too dark/mobile phone problem?" |
| Mini bar 54×5px, percentage is only written in the `title` attribute (no hover on touch screen) | `src/client.ts:623-624`、`1358` | No need to ask "Why can't I see the numbers?" |
| The top 5 statistic bars are pure numbers, no completion rate, no graphics. | `src/client.ts:1947-1952` | See Q6 Boundary Confirmation |
| Chart.js 4.6.1 **is already dependency**, not a new addition | `package.json` dependencies | **The question "whether the introduction of new dependency is allowed" is not valid** |
| The project specification has been hard-coded "no new additions dependency" | `docs/visual-refinement-spec.md` §1 Article 3 | Same as above, only "which painting method to choose" is left, see Q4 |
| Empty group copy "Completion rate no data yet" is triggered by `total=0` | String `src/client.ts:31` (Chinese) /`:191` (English); branch `1671-1673` | No need to ask "why completed is 0/0" |

---

## 2. Blocking questions (can’t start work until these 3 questions are answered)

### Q1【Blocking·Confirmation】Circle object confirmation

Please confirm that the three red circles refer to the following three places (the screenshot is 440 CSS px wide mobile viewport, DPR 3):

| circle | Retell content | Source code |
|---|---|---|
| ① | plan card "dsh plugin multi-channel versionrelease consistency scheme..." **"This plan 0/8 is done" + "0 stuck"** in the collapse line | `src/client.ts:1356-1361` |
| ② | plan card "Check whether 1.1.9 has entered CDN pluginindex" collapse line **"This plan 0/4 is done" + "0 is stuck"** | Same as above |
| ③ | "Completed" group header **"Uncompleted 0 / Completed 0 (completion rate no data yet)"** + empty state **"Not yet completed task"** | `src/client.ts:1671-1673`、`1698`、`1732` |

- **Candidate answers**: `Q1 = Yes` / `Q1 = No, the actual circle is ____` (please describe or resend the screenshot)
- **Impact**: If you answer "No", the All landing point needs to be repositioned, and the T1/T2 conclusion will be invalid.
- **Remarks (Legacy of T1 §8.1)**: This screenshot was not sent with the task message, and the ownership is determined based on time + content matching. This is the only reason this question exists.

### Q2 [Blocking] What exactly do you want to see by "seeing it at a glance"? (This question determines graphic semantics)

**Key findings**: The completion numbers of the two plans in the screenshot are **0** (0/8, 0/4), and the top Show "2 is doing".
**In this case, enlarging the percentage to 24px is still "0%" and "0%" - still not eye-catching. **
Therefore, we must first determine what kind of information "eye-catching" refers to:

| candidate | What users see at a glance | Data source | cost |
|---|---|---|---|
| **2A Just look at the ratio** | Large percentage + ring + widened visible bar | `session.stats`，`percent = round(done/total*100)`（`src/client.ts:1347`） | The most trouble-free; however, the next screen in a 0% scene will still be "0%", and there is a high probability that it will still be judged as not eye-catching** |
| **2B only looks at "What are you doing now"** | Title of ongoing subtask / department / Step (such as "In progress: Check type · Engineering Department · Step 2/3") | `title / department / progress` of `status==='inProgress'` in `session.statuses[]` (see `src/plan.ts:1111`, `1128` for types) | When the amount of information is large and 0%, there must be content to be viewed; however, a new line of text needs to be added, and the collapse line of the card will become taller. |
| **2C Both: proportion is the main one + current step is the auxiliary one (recommended)** | Ring + large percentage + a line "Doing:..."; when there are no ongoing items, it is downgraded to "Not started yet" | read both | The largest amount of implementation, but the only solution that can simultaneously satisfy the "sense of proportion" and "0% is not blank"** |

- **Impact**: If you choose 2A, you can only change the style; if you choose 2B/2C, you must activate the rendering logic and add a new copy key (the object containing `LOCALE.zh`/`en`, e.g. `:31` and `:191` of `src/client.ts`).
- Additional facts: `stats.progress` is **weighted** progress, `done/total` is **count**, the two are not equivalent (T1 §4). Please confirm that the proportion is based on `done/total` (this is the current situation), and do not change it to `stats.progress` - otherwise "the progress bar is 70% but 0 are done" (1.4.3 is repairing this type of defect).

### Q3 Where should the [Blocking] graphics be placed? (Conflicts head-on with existing decision B and must make a decision)

**Conflict fact**: `CHANGELOG.md:96` records "task card cannot be seen on the first screen (repaired according to user selection B)",
The comment in `src/client.ts:1962-1966` states that the overview block and the two charts have been moved down after the two groups**,
The purpose is to make the first screen of opening panel directly show the "in progress" task card. Now requiring "the circled area to be eye-catching" is equivalent to requiring the chart to return to the first screen.

| candidate | practice | First screen trade-offs | Overturn decision B? |
|---|---|---|---|
| **3A only upgradecollapse head (recommended)** | 54×5px mini bar in row of card collapse → visible track + large percentage (plus inline mini-ring if necessary); chart remains behind two groups | The first screen is still the task card, but **each card has its own graphic progress**, so you can see the ratio without scrolling. | No |
| **3B Only move the overview block up** | `Donut` + `TaskBars` (`src/client.ts:1963-1965`) moved back below the statistics bar (after `1947-1952`) | The problem fixed with 1.4.2 **recurs as it is**: the first screen is occupied by the overview, and task is stuck on the second screen. | Yes |
| **3C Do both** | collapse header upgrade + add a thin global total progress bar below the statistics bar (about 40–56px high) | The first screen occupies an extra thin strip, and the task card can still be seen; both the global and single-card ratios are visible. | section (only add a thin strip) |

- **Candidated answers**: `Q3 = 3A` / `3B` / `3C`
- **Impact**: 3A changes focus on `src/client.ts:621-630` (style) + `1356-1361` (structure); 3C also needs to add a new component and adjust the rendering order of `1947-1952` and `1957-1969`.
- **Geometric constraints (measured source code)**: collapse button `min-height: 44px; gap: 10px; padding: 7px 10px` (`src/client.ts:749-760`),
  chevron + title + meta + badge have been placed in the line. **Inline rings within 32px will not support high line height**; exceeding 32px will squeeze the title (especially on narrow screens of 440px).

---

## 3. Non-blocking questions (if you don’t answer, just press "Recommendation" to execute without delaying the start of work)

### Q4 [Non-blocking] Which drawing method is used for graphics (not "can dependency be introduced")

- **4A Inline SVG (recommended)**: Reuse existing zero dependency graphic assets - `GroupRing` (`src/client.ts:1609-1644` double ring), `Donut` (`1736`), `TaskBars` (`1800`).
  Advantages: No vendor is loaded on the first screen, no CLS, SSR security, theme variables take effect automatically. Disadvantages: Limited capability for complex charts (not needed this time).
- **4B Chart.js canvas**: `GroupCharts` dynamic loading `/dsh-workplan/vendor/chart.umd.js`（`src/client.ts:1425` onwards), already has fallback strategy.
  Advantages: animations and legends are ready. Disadvantages: Multiple cards = multiple canvases, 440px narrow screen performance and first screen CLS higher risk.
- **default**: `Q4 = 4A`. To 4B, please explain the reason (`docs/visual-refinement-spec.md` §11.1 documented the "zero dependency vs Chart.js" disagreement).

### Q5 [Non-blocking] Circle ③ How to deal with the empty state

Current situation: When `total=0`, the group header still renders "Unfinished 0 / Completed 0 (completion rate has no data yet)", and there is no amount of information.

- **5A (recommended)**: When `total=0`, the summary sentence is not rendered**, only the group title + the right ring "—" + the empty state "task not yet completed" are retained.
- **5B**: Change to a minimalist "No plan", keep one line but remove 0/0 and "No data".
- **5C**: Don’t move at all (only change ①②).
- **default**: `Q5 = 5A`.
- **Determined impact (test checked)**: `tests/group-summary.test.ts:189` Hard assertion `Not completed 0 / Completed 0 (completion rate has no data yet)`,
  And `:190`’s `data-percent="none"`, `:191`’s `dsh-wp-group-ring-label">—<`. Select 5A/5B **The test** must be changed simultaneously, otherwise `npm test` will be red.

### Q6 [non-blocking] range boundary + version number

- **6A version number (recommended `1.5.0`)**: This time, new visualization component/new graphic semantics is added. According to the semantics, it is a feature.
  `1.4.4` if you think it's just a visual fix. **No matter which one must be incremented** (currently 1.4.3: `package.json:3` + `src/host.ts:328`, both places must be changed).
- **6B Top 5-square statistics bar** (`src/client.ts:1947-1952`): **default is not moved** (not circled to avoid expanding the range). To make it Show total completion rate, say "Change Statistics Bar".
- **6C Known out-of-bounds color**: `docs/visual-refinement-spec.md` §11.3 records that the 18px number for `.dsh-wp-stat--done/active` still uses `#0ea5e9`/`#f97316` (2.77/2.80:1, below 4.5:1), and `tests/status-colors.test.ts` locks these values. **The default does not change; this is a single independent item**.
- **6D Other points locked by test (to be synchronized when changed)**: `tests/status-colors.test.ts:14` Assert `.dsh-wp-mini-fill--done` using `var(--dsh-wp-done)` - If the collapse header is redone and the class name is changed, this test needs to be synchronized.

---

## 4. Minimal reply template (users only need to reply to one line)

```
Q1=Yes; Q2=2C; Q3=3A; The rest are recommended
```
Or directly: **"All press recommendation"** (= Q1 is, Q2 2C, Q3 3A, Q4 4A, Q5 5A, Q6 1.5.0 and the statistics bar is not moved).
Start work as soon as you receive this line, no need to wait any longer.

---

## 5. If "All press recommendation", the construction scope will be previewed (for preview only, not implemented)

1. `src/client.ts:621-630`: Change the visible track of the mini bar (contrast ratio ≥3:1) + increase the height to 8px; add a 32px inline ring style.
2. `src/client.ts:1356-1361`: meta is changed from "text + mini bar" to "inline ring + large percentage + minimalist count", and the percentage** is separated from the `title` attribute and becomes visible text**.
3. According to Q2=2C: Add a new line "Doing: {title} · {department}"; when there is no ongoing item, it is downgraded to "Not started yet", the value is from `statuses[].status === 'inProgress'`.
4. `src/client.ts:1671-1673` + `:1698`: The summary sentence is not rendered when the group header `total=0` (Q5=5A).
5. Copy key: Chinese `src/client.ts:31` area, English `:191` area, each new one (the old key will not be deleted to avoid other reference links being broken).
6. test: Synchronize `tests/group-summary.test.ts`, `tests/status-colors.test.ts`; add "track is visible when 0%" and "percent is visible text" assertions.
7. `package.json:3` + `src/host.ts:328` → `1.5.0`; `CHANGELOG.md` adds 1.5.0 segment at the top.
8. Backup: There is no `.git`** in the plugin directory. Use `.backups/` to fully package it before changing (there are 6 existing files, 4 of which are `.tar.gz` snapshot, the latest is `v1.4.2-pre-derived-counts-20261028-123136.tar.gz`).

---

## 6. Steps that require main agent to perform and that subtask does not have the authority to do.

1. Ask Q1–Q3 (blocked) to the user and collect answers; Q4–Q6 can only be given to default.
2. After receiving the answer, dispatch builds subtask (including changing test and building `npm run build`).
3. After building **restart DSH Web / Refresh page** make `client.js` effective (plugin is mounted with `link:`, see T1 §1).
4. Visual acceptance screenshots (this session cannot take screenshots and cannot restart).

---

## 7. Review the command

Annotated version:

```bash
cd <repo>

# 1) The source code corresponding to the three circles
sed -n '1356,1361p' src/client.ts # ①② card meta
sed -n '1671,1673p;1698p;1732p' src/client.ts # ③ Group summary + empty state

# 2) The root cause of 0% invisible: the track and button are both bg-layer-2
sed -n '621,630p;749,762p' src/client.ts

# 3) Conflict points with existing decision B
sed -n '1957,1972p' src/client.ts
grep -n "Select B" CHANGELOG.md

# 4) Copy and class name locked by test
grep -n "No data for completion rate \|data-percent" tests/group-summary.test.ts
grep -n "dsh-wp-mini-fill--done" tests/status-colors.test.ts

# 5) version number position (both locations must be moved when changing the version)
node -e "console.log(require('./package.json').version)"
grep -n "version: '1.4.3'" src/host.ts

# 6) Type checking (no product changes)
npm run check
```

No comments, can be directly Copy version:

```bash
cd <repo>
sed -n '1356,1361p' src/client.ts
sed -n '1671,1673p;1698p;1732p' src/client.ts
sed -n '621,630p;749,762p' src/client.ts
sed -n '1957,1972p' src/client.ts
grep -n "Select B" CHANGELOG.md
grep -n "No data for completion rate \|data-percent" tests/group-summary.test.ts
grep -n "dsh-wp-mini-fill--done" tests/status-colors.test.ts
node -e "console.log(require('./package.json').version)"
grep -n "version: '1.4.3'" src/host.ts
npm run check
```

---

## 8. Unverified / This subtask boundary

1. **Not visually verified**: This session cannot restart `dsh web`, cannot take screenshots, and cannot prove that the running instance corresponding to the screenshot is consistent with the `1.4.3` source code byte by byte (inherited from T1 §8.4).
2. **Build not executed/test**: `npm test` is not run in this subtask (requires `npm run build` to write the product, which is beyond the scope of "clarification only"). The assertions and conclusions of test come from **directly read the test source code**.
3. **No files changed**: Except for this clarification of documentation and the T1 report, zero source code changes; version is still 1.4.3.

---

## 9. This subtaskacceptance record (2026-10-28)

| acceptanceitem | command | result |
|---|---|---|
| Type checking does not fail for this job | `npm run check`（`tsc -p tsconfig.json --noEmit`） | **EXIT=0**, no tsc error report |
| Zero source code changes (hash is consistent with T1 record) | `shasum -a 256` | `package.json`=8f865285 ✓, `src/client.ts`=62aa22fe ✓, `client.js`=0c3ffd34 ✓, `lib/host.js`=f87b9eab ✓(`src/host.ts`=8c1bc4e9, T1 Not recorded, this time it is baseline) |
| version remains unchanged | `node -e "console.log(require('./package.json').version)"` | `1.4.3` |
| Add new file | — | Only this file `docs/progress-visualization-clarify-20261028.md` (line 198) |

> Conclusion: This subtask** only produces clarification questions, no construction**. After main agent collects the answers to Q1–Q3, dispatch can start construction.

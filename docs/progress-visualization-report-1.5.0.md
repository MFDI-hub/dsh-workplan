# dsh-workplan 1.5.0 Transformation instructions: Make the execution progress visible at a glance

> version: 1.5.0 (1.4.3 → 1.5.0, minor)
> Date: 2026-10-28 (Asia/Shanghai)
> Scope: Only improve the **display layer** (`src/client.ts` + test + version file + documentation), `plan.ts` / `runtime.ts` zero changes, the top 5-grid statistics bar and the charts after the two groups remain unchanged.
> evidence: `npm run check` exit 0; `npm test` **99 / 99 passed**; offline comparison page `docs/preview/progress-visual-1.5.0.html`; rollback snapshot `.backups/v1.4.3-progress-viz-code-20261028-142153.tar.gz` (SHA-256 `c79513f5c0279e3bb291d536fba7a631fa8018e27bc7d4fca500fbabd9e602da`).

---

## 1. Problem (three red circles in the user’s screenshot)

The circled words in the screenshot are:

1. In progress plan stuck: `This plan 0/8 is done` / `0 is stuck`
2. The second plan card: `This plan 0/4 is ready`
3. Completed group header: `Uncompleted 0 / Completed 0 (completion rate no data yet)` + `Zqx0qzx not yet completed`

The problem is not "wrong data", but "**cannot see progress**". Four causes measured before the change (All can be reviewed in the 1.4.3 source code):

| Cause | Facts about 1.4.3 |
|---|---|
| No graphics, just one line of 12px gray text | `.dsh-wp-collapse-meta` is `font-size: 12px`, `label-secondary` color |
| At 0%, the entire progress bar disappears. | `.dsh-wp-mini-fill` width = `percent%`, the width is 0 at 0%; the `--dsw-alias-bg-layer-2` used for the track is the same as the collapse button background color token**, which to the naked eye means there is no track |
| Percentages only exist in the `title` prompt | `h('span', { className: 'dsh-wp-mini', title: '0%' })`, cannot be seen without hovering |
| Mini bar too small | `54×5px`, almost invisible inside the 44px high collapse button |

Therefore, "0/8 ready" looks the same as "0/4 ready" on the screen, and the user cannot judge "whether it has moved or not" when scanning.

## 2. What has been changed (the signal is visible on the fourth layer, and the collapse status is visible)

The collapse card header (default status) is now **four layers of redundant signals**. If any layer fails, there will be another three layers:

1. **44px ring + 24px large percentage**: `0%` with 24px/700 constant number Show next to the ring, no longer hovering dependency;
2. **Four-segment composition bar (8px high, full line width)**: Done/Doing/Stuck/Not started yet. Each occupies one segment. **At 0%, the entire bar is gray "Not started yet" and will not disappear** (track `rgba(148,163,184,.22)`, 0% plan plus `data-zero="true"` Use a deeper track `rgba(100,116,139,.80)`);
3. **11px status legend**: `Done 0 · Doing 1 · Stuck 0 · Not started yet 7`, the numbers are text, readable on the screen and Copy;
4. **6px phase step bar**: Each phase has a section. The current phase has an orange stroke and `data-current="true"`; the stuck phase is stroked in the wrong color.

Add another line **What are you doing now**: `Doing · Changing the client` (if it is stuck, give priority to Show `Stuck · Title`), and answer "What is it doing now?"

After expansion, there will be one more **Step progress**: one line for each phase (7px status point + phase name + 48px thin strip + `2/3` + `doing`), currently phase orange bottom.

Group head (second place + third place red circle):

- The group ring thickens the track and enlarges the percentage (`data-zero="true"`) at 0 jobs, no longer an empty ring;
- **The 0/0 group no longer outputs the sentence "Uncompleted 0 / Completed 0 (completion rate has no data yet)"** (User choice: remove this line, leaving only clear empty state), retain `data-percent="none"` and `—` in the ring as machine-readable identifiers;
- Groups with data retain the original copy (`Unfinished 3 / Completed 1 (completion rate 25%)`), and test is still covered.

### Data mapping (All is derived from existing fields, no new interface)

```
total   = max(0, Number(stats.total) || 0)
done    = clamp(done, 0, total)
blocked = clamp(blocked, 0, total - done)
active  = clamp(stats.inProgress, 0, total - done - blocked)
pending = max(0, total - done - blocked - active)
percent = total > 0? Math.round(done / total * 100): null // null is displayed as —
```

## 3. Comparison before/after modification

Offline comparison page (same copy of CSS, same set of data fixtures, old on the left and new on the right):

```
Open the file: docs/preview/progress-visual-1.5.0.html
Regenerate: npm run preview
```

| scene | What did 1.4.3 see? | What did 1.5.0 see? |
|---|---|---|
| 0/8 Just started | `This plan 0/8 is done` + an invisible strip | `0%` Large size + The whole bar is gray + The legend is all gray + The first phase orange stroke + `Doing·Listing files` |
| 3/8 in progress | `This plan 3/8 is ready` + 54×5px strip | `38%` + blue/orange/red/grey four-segment bar + 4-item legend count + phase step bar |
| Got stuck | `1 stuck` text | Red `stuck · change client` capsule (`data-alarm="true"`) + the phase red inner stroke |
| Completed group 0 items | `Not completed 0 / Completed 0 (completion rate no data yet)` | This sentence will no longer appear; in the ring `—`, the empty copy will be retained |

## 4. How to see the effect (this step must be done)

The plug-in front end is `client.js`, **DSH is loaded on web startup and cache**, so:

```bash
# 1) restart DSH Web (press Ctrl+C in the terminal running DSH, and then restart the same command)
# 2) Browser forces Refresh http://127.0.0.1:3080 (⌘⇧R)
# 3) Open the left column "task progress" and look at the header of the collapse card
```

If you don’t want to restart, you can also look at the offline comparison page first (`docs/preview/progress-visual-1.5.0.html`, double-click to open it with a browser, no server required).

## 5. Verification records (real output, rerunable)

| Project | command | result |
|---|---|---|
| type checking | `npm run check` | exit 0 |
| Full amount test | `npm test` | `tests 99 / pass 99 / fail 0` (baseline 90 + `progress-visual` 8 + `version-sync` 1) |
| One-click verification | `npm run verify` | check + test both passed |
| Compare page regeneration | `npm run preview` | Write `docs/preview/progress-visual-1.5.0.html` and output `OK: 0/0 group no longer has "Completion rate data is not available"` |
| version consistency | `tests/version-sync.test.ts` | `package.json` = `package-lock.json` (two places) = `meta.version` of `src/host.ts` |
| version point manual review | `grep -n "1.5.0"` | 7 places: `package.json:3`, `package-lock.json:3`, `:9`, `src/host.ts:328`, `lib/host.js:297`, `dist/host.js:297`, `CHANGELOG.md:1` |

Automated acceptance item (`tests/progress-visual.test.ts`, 8 items):

1. 0/8: `data-percent="0"`, `data-zero="true"`, text contains `this plan 0/8 is done`, `data-kind="pending" data-count="7"`, **excluding** `strokeDasharray`;
2. 3/8: `data-percent="38"`, the sum of the four counts = 8;
3. Stuck: `data-alarm="true"`, text `1 stuck`, including `stuck · change client`, corresponding to phase `data-tone="blocked"`;
4. Three phase: exactly one `data-current="true"`;
5. The legend has exactly 4 items, order and count `[0,1,0,7]`;
6. collapse status ** not mounted ** Expandpanel (source code assertion `open === true? h(PlanOverview`);
7. Dirty data (negative numbers, missing fields, string numbers) does not show `NaN`/`Infinity`/`undefined`; percentages are ≤ 100;
8. The collapse card header does not contain `canvas`/`Chart.` (the chart still appears only after the two groups and does not steal the main visual focus).

## 6. version, change records and rollback

- version: `1.4.3` → **`1.5.0`** (minor: new capabilities visible to users, unchanged to external payload); the product has been rebuilt (`client.js` 138195 bytes, `lib/host.js` 14384 bytes).
- Change record: `CHANGELOG.md` top `## 1.5.0 — 2026-10-28`, including the true statement of "zero new dependency" (`chart.js@zqx1qzx` in `node_modules` is an extraneous remnant and does not participate in the construction; the runtime chart library comes from `vendor/chart.umd.js`).
- Rollback (choose one of the two, both require rebuilding):
  ```bash
  # A. git (repository has tag v1.4.3, tracking origin/main)
  git checkout --. # Discard uncommitted changes
  # B. snapshot (cover untracked files and build products)
  tar -xzf .backups/v1.4.3-progress-viz-code-20261028-142153.tar.gz -C .
  # Execute both afterwards:
  npm run build && npm run verify
  ```
  See `docs/version-upgrade-rollback-1.5.0-20261028.md` for the complete strategy.

## 7. Known limitations (truthfully stated, no concealment)

1. **No browser screenshot**: The local `qlmanage -t` was rejected by sandbox (`sandbox initialization failed: Operation not permitted`), `/Applications` only has Safari and no Chrome/Chromium, GUI `http://127.0.0.1:3080` returns HTTP 401 without credentials. Therefore, the "before/after modification" evidence is the same self-contained HTML comparison page rendered by CSS, not the screenshot of GUI; the final visual effect in GUI needs to be confirmed by the user after refreshing.
2. **Changes not submitted**: `commit` / `tag` / `npm publish` were **not executed** (authorization was not obtained). workspace is currently the complete state of 1.5.0 and can be review or rolled back at any time.
3. **Style dependencyhost token**: `--dsw-alias-*` is provided by DSH Web theme; it is replaced by 14 equivalent light color values ​​in the offline comparison page, and the comparison under the dark theme is provided by `--dsh-wp-*` own token and `state-*` Semantic colors are guaranteed, but screenshots are not taken one by one.

## 8. Document List

| File | change |
|---|---|
| `src/client.ts` | Added `PlanRing`/`PlanLegend`/`PlanSegments`/`PlanStepper`/`PlanViz`/`PlanOverview` and `planCounts`/`planStageRows`/`planNow` and other pure function; `SessionCard` received new header; group header 0/0 no longer outputs "completion rate no data yet"; group ring 0 value is bold; CSS added `.dsh-wp-planviz*`/`.dsh-wp-stepper*`/`.dsh-wp-planoverview*`/`.dsh-wp-planrow*` and 2 token; zh/en 2 copy keys each |
| `tests/progress-visual.test.ts` | Added 8 items acceptancetest |
| `tests/version-sync.test.ts` | Added version consistency test |
| `tests/group-summary.test.ts`、`tests/session-collapse.test.ts` | Synchronize new copywriting and new structural assertions |
| `scripts/render-preview.ts`、`scripts/fixtures/old-header-1.4.3.html` | Comparison page generator with the old marker fixture |
| `package.json`、`package-lock.json`、`src/host.ts`、`client.js`、`lib/host.js`、`dist/host.js` | 1.5.0 version and reconstructed products; add `preview` script |
| `CHANGELOG.md`, `README.md`, `README.md`, this article, `docs/preview/progress-visual-1.5.0.html` | Change records, instructions for use, comparisonevidence |

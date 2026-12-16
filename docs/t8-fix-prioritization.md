# T8 graded repair list (1.4.2 snapshot)

> Snapshot time: 2026-10-27 16:10 (Asia/Shanghai)
> Determination object: `plugins/dsh-workplan` source code `src/client.ts` = 107,626 B / sha256 `3202a90b...4f88`;
> Build product `client.js` = **114,677 B / sha256 `49d7725...de2d`** (rebuilt from `npm test` at 16:08, same hash as `dist/client.js`);
> version = **1.4.2** (`package.json` is consistent with `src/host.ts:328`, the version drift of 1.4.1 has been fixed);
> test = **79/79 pass** (16:08 actual measurement, 4.15 s);
> Running service = PID **75646**, started at **13:36:49**, port 3080 - **Still not restart** since host rebuild at 16:08**.
>
> Important: There are concurrent writes at 14:01 and 16:06. This list is only valid for the snapshot of the above hash. If `src/client.ts` changes again, it must be checked again.

## 1. Conclusion

- **Source code level P0 has been cleared**: The 3 P0s discovered by 1.4.1 acceptance (chart text 1.14:1, brand color small characters 2.77–2.80:1, the first screen is occupied by 4 charts) have been fixed in the 1.4.2 source code, and have probe/formula levels evidence.
- **But in the end, acceptance still cannot judge PASS**: the running service is the old host started at 13:36; which byte is running in the browser, and what is the look and feel after the repair? **There is no actual measurement**. This is the main contradiction of the whole task, except that the object is changed to 1.4.2.
- The remaining **P1 × 2 and P2 × 3** are all items that "can be used without repair, but cannot be clearly understood/excellent"; non-blocking level code defect.

## 2. Revised and verified (I independently verified and do not quote other people’s conclusions)

| Original defect | Now evidence | My review value |
|---|---|---|
| Chart legend/axis light color 1.14:1 | Pick the color and change the reading to `document.body` (`src/client.ts:1445`), `--dsw-alias-*` is indeed defined on `body` by the theme package (host CSS actually measured `body{--dsw-alias-label-primary:...}`), `documentElement` always takes the empty string | Light ink = `#0f1115`, for `#f4f6f8` ≈ **17.4:1** |
| Brand Color 18px Number / 12px Capsule 2.80, 2.77:1 | Added `--dsh-wp-done-text/active-text` = `color-mix(in srgb, brand color 70%, main text color)` (`:362-363`), the four selectors have been changed to (`:540-541`, `:692-693`) | Light color **4.85 / 4.93:1**; dark color **7.43 / 7.53:1** (calculated according to CSS Color 5 srgb mixture + WCAG formula, non-browser reading; CHANGELOG is recorded as 7.82/7.86, the difference comes from the background `#1b1c1f` vs `#232324`, both ≥4.5) |
| Focus ring 2.66:1 | `:focus-visible` changed to `--dsw-alias-label-primary` (`:398`) | ≈ **18:1** (exceeding WCAG 3:1) |
| Two sets of percentages on the same screen | The title of the chart indicates the caliber: `chartGroups` = "Proportion of quantity of two types of plan", `chartLive` = "Completion degree of ongoing plan (by work item)" (`:35-36`) | The copy already contains the denominator |
| "In progress N" caliber contradiction | Summary changed to "Unfinished {open} / Completed {done}" (`:30-31`) | Consistent with aria three-state details |
| theme Switch chart text does not change color | `MutationObserver` listens to `body[data-ds-dark-theme]` reconstruction (`:1428-1433`) | The mechanism exists, **not verified in the browser** |
| collapseno automaticExpand | Two booleans dependency `useEffect` (`:1645-1646`) | The code path is correct, **the runtime use case is not run** |
| No. 7+ plan is silently discarded | `hiddenBars` + "There are {n} ongoing plan that are not drawn into the chart" (`:37`, `:1533`) | No longer silent, downgrade is acceptable |
| The first screen is filled with charts | `GroupCharts` moved after two groups (`:1955`) | Moved, but see P1-1 |
| host version 1.4.1 ≠ package 1.4.2 | `src/host.ts:328` = `1.4.2` | Consistent; but **the running host is still the old module at 13:36** |

## 3. P0 (none in this round; the following 2 items are "P0 level acceptance risks" rather than the code defect)

**R1 running state has not been verified: the host is not restart, and the browser has not been tested. **
- Impact: What users see on the screen may still be a mixture of old host + new client; "1.4.2 has been fixed" currently only has the source code and formula evidence.
- Minimum action: restart `dsh web` (see Section 5), after hard refresh, compare the hash of `client.js` actually sent by the server.
- acceptance: served `client.js` = 114,677 B / `49d7725...`; host `meta.version` = 1.4.2; panel appears with "Unfinished N" and the bottom chart.

**R2 concurrent writes cause baseline to drift. **
- Facts: The source code was changed twice at 14:01 and 16:06 without anyone freezing it; the hash in this list only covers 16:06 snapshot.
- Impact: Any "acceptance pass" may correspond to a build that no longer exists.
- Action: Before retesting, confirm that the hash of `src/client.ts` remains unchanged for 60 seconds, and then build again.

## 4. P1 (2 items)

### P1-1 The task card may still not be visible on the first screen (the repair is only half done)
- **evidence**: `GroupCharts` has been moved behind the two groups (`:1955`), but the two cards `Donut` + `TaskBars` are still in `.dsh-wp-overview` (`:1943-1946`), and there are 5 statbar and scope note in front of them. CHANGELOG said "open panel and see two sets of task cards first". **This assertion has not been verified, and it is still not true from the DOM sequence**.
- **Quantification**: In the order of source code nodes, there are still 2 chart cards + 5 grid statistics bars + 1 line of description before the first task card; the specific pixels are unknown (no browser).
- **Minimal changes**: Move the entire `.dsh-wp-overview` block after the two groups (adjacent to `GroupCharts`), or fold it into `<details>` defaultCollapse; do not change the data structure.
- **acceptance**: 1280×800 viewport, no scrolling after refreshing, `document.querySelector('article[data-session-id]').getBoundingClientRect().top < 0.7 * innerHeight`; at the same time, the "In Progress" group header is visible on the first screen.
- **requires main agent**: modified `npm run build` + restart + hard Refresh; browser actual measurement screenshot.

### P1-2 The "Completed" group cannot be discovered after being folded (the automatic Expand has been repaired, but the default status is still hidden task)
- **evidence**: The logic of defaultcollapse is still there (`:1640` `useState(!(isDone && hasLive))`), 1.4.2 only adds two automatic Expand of "clear/card migration".
- **Impact**: When there are tasks in progress, the historical completion status is completely invisible, and users need to understand chevron before clicking on it; it is a net loss to be "clear at a glance", but it is an established trade-off in the design (§6.4 #1), not counting defect.
- **Judgment**: **Do not repair**. It is only required to confirm that there is a clickable prompt (chevron + hover background) in the group header during acceptance to avoid "hidden but unable to see clickable".
- **acceptance**: The group header `:hover` has a background change, `aria-expanded=false`, and chevron points to the right; the card appears after clicking and DOM is not uninstall.

## 5. P2 (3 items, subsequent iterations)

### P2-1 There is still a lack of visual distinction between the two groups (four out of six items in the design draft §6.4 were not met)
- **evidence**: `✓` appears **0 times** in the whole file (completed group has no check mark); `.dsh-wp-group-ring-arc` has only one type `--dsh-wp-done-ink` (`:409`), and the group in progress is also a blue ring; the two rails are still `linear-gradient` (`:391-392`, dark `:655-656`).
- **Impact**: Group distinction is still mainly based on text and collapse status, and the "exquisite" dimension stops at visible.
- **Minimum changes**: 3 lines CSS + 1 character: press `group` to change the color of the ring (use `--dsh-wp-active-text` for live); change the rail to solid color; add `✓` before the completed group title (`aria-hidden`).
- **acceptance**: 2 `stroke` values appear in the render tree; `✓` count ≥1; rail `background-image` is `none`.

### P2-2 Minimum font size 11px and lack of legend quantity
- **evidence**: Ring center percentage `font-size: 11px` (`:410`), which is the minimum font size of panel; ring chart `legend.labels` only has labels but no quantity (`:1467`).
- **Impact**: The percentage under the narrow column of 292px is too small; the legend cannot show the count of 2/4, which requires aria.
- **Minimal changes**: 11px → 12px; legend’s `generateLabels` or label copy spells the quantity (the aria count already exists and can be reused directly).
- **acceptance**: Full panel `font-size` minimum value ≥12px; legend text contains numbers.

### P2-3 `color-mix` compatibility No clues
- **evidence**: `:362-363` dependency `color-mix()`; Safari <16.2 / Chrome <111 If not supported, this statement will be invalid in the calculated value phase, and `color` will fall back to the inherited color.
- **Impact**: The old browser does not crash, but the status color is lost (the text is still readable, and the direction is safe); the user's browser version is not confirmed, so it is listed in P2.
- **Minimal change**: Add a plain `color: var(--dsw-alias-label-primary)` line before the `color-mix` declaration (same as in the selector), or `@supports not (color: color-mix(in srgb, red, blue))` branch.
- **acceptance**: The computed color of the target browser is not empty and the contrast is ≥4.5; no transparency/inheritance exception will occur in non-compliant browsers.

## 6. Actions that need to be performed by main agent (in order, all are indispensable)

1. **Freeze writing**: `shasum -a 256 plugins/dsh-workplan/src/client.ts` twice in a row (interval ≥60 s), continue only if consistent.
2. **Rebuild + test**:
   `cd <repo> && npm run build && npm test`
   Expected: **79/79 pass**; `shasum -a 256 client.js` records new value (current snapshot is `49d7725...`).
3. **restart** (required; the host module was rebuilt at 16:08 but the process is still at 13:36):
   `kill 75646`, confirm that `lsof -nP -iTCP:3080 -sTCP:LISTEN` is empty;
   Then start with the original command:
   `<npm-cache>/_npx/_npx/c8633a242642d858/node_modules/.bin/dsh --profile web --host 127.0.0.1 --port 3080 --trusted-host <your-tailnet-host> --no-open`
4. **Hard Refresh** (Cmd+Shift+R), confirm that the loaded `client.js` is 114,677 B / `49d7725...`.
5. **Running state retest** (same probe caliber):
   - `canvas` node count = 2(S3 sample);
   - Legend/scale color = `#0f1115` (light) / `#f9fafb` (dark);
   - Group header copy = "Unfinished N / Completed M (Completion rate x%)";
   - There is a completed group `aria-expanded="false"` in progress, `true` after clicking and the card DOM is still there;
   - 7 ongoing plan → The bar chart displays "Another 1 ongoing plan has not been drawn into the chart";
   - The `top` of the first `article[data-session-id]` on the first screen (P1-1 acceptance).
6. **Keep evidence**: Hash of actual dispatch bytes after restart, the above 6 readings, first screen screenshot (light + dark).

## 7. Unverified/Risk

1. No browser DOM and screenshots: All colors in this list are analytically calculated, and pixel positions and first-screen visibility are inferred.
2. The actual composition of `color-mix` in dark theme is not sampled, only formula calculations.
3. Running host version is unknown (started at 13:36), whether `/dsh-workplan/*` routing exactly matches 1.4.2 client has not been verified.
4. The risk of concurrent writes remains: this file is only responsible for `3202a90b...` snapshot.

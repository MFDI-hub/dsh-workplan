# Actual measurement of T4 contrast and font size (light color/dark color) - 1.4.1 running product

> Measurement object: **running 1.4.1 product** (`<repo>/client.js`, exactly the same as `http://127.0.0.1:3080` actual dispatch bytes SHA-256, see §2.1)
> Measurement time: 2026-10-27 13:54:54 +08:00 (script `generatedAt` = `2026-10-27T05:54:54.833Z`) Measurer: Designer departmentsubagent (T4)
> Reproduction command: `node plugins/dsh-workplan/scripts/t4-contrast.mjs` (zero dependency, read-only, no source code changes)

## 1. Conclusion (read this line first)

**33 of the 34 measurements passed WCAG AA, and 1 failed to meet the standard**: Under the light theme **Legend text and coordinate axis scale in the Chart.js canvas** Actual measurement **1.14:1** (threshold 4.5:1).
The root cause is **code defect** (the DOM node of token is used incorrectly), not the color matching intention problem: `src/client.ts:1425` uses `getComputedStyle(document.documentElement)` to read `--dsw-alias-label-primary`, and the token is in host CSS is only defined on **`body`** and never on `html`, so the empty string is always obtained and the fallback is hard-coded `#e2e8f0`. This gray is just bright enough under the dark theme (12.72:1, passed), and almost invisible under the light theme.

**Judgment at the "clear at a glance" level**: panel's own DOM text (group title, count badge, summary, legend, card subtitle) All meets the standard and has sufficient margin (minimum 5.15:1); however, **the legend and scale of the histogram card are equal to unreadable under the light theme**, and this card currently does not meet the requirement of "clear at a glance".

## 2. Methods and credibility boundaries (must read first)

### 2.1 Why is it not the browser’s `getComputedStyle` reading?

**No headless browser available** on this machine: `/Applications` only Safari, no Chrome/Chromium/Edge; no `playwright`/`puppeteer`/`electron` npm package; `~/Library/Caches/ms-playwright` is empty; `safaridriver` required `--enable` (requires approval, this sessionapproval is automatically rejected). The page is protected by a signed cookie (`GET /` → 401), and this session cannot get the session cookie.

Therefore, this time we use **analytical actual measurement**: directly analyze "the CSS and token definitions actually distributed by the server", and then use the WCAG formula to calculate. This is not "guessing the effect by reading the source code" because:

| evidence | Actual value |
|---|---|
| dispatch `client.js` Number of bytes / SHA-256 | 111,815 B/`60de4b65...946464f`, same as local build **line-by-line** |
| dispatch `/assets/index-BXV-oxvX.js` SHA-256 | `0f3fc6b857e4f8bd...` == local install package file with the same name |
| theme token Source | The `design_platform_css_default` literal in `@deepseek-ai/dsh-client-ui-theme/lib/client.js` is the same as the running process npx install |

**Method self-verification** (reverse using the historical baseline in the existing documentation/source code comments):

| Check item | Calculated value | documentation record value | Source |
|---|---|---|---|
| black/white | 21.00:1 | 21.00:1 ✅ | WCAG theoretical value |
| `#767676` / white (AA border) | 4.54:1 | 4.54:1 ✅ | WCAG theoretical value |
| Old version of small orange letters `#f97316` / white | **2.80:1** | 2.80:1 ✅ | Design draft §6.1 |
| Old version of small blue letters `#0ea5e9` / white | **2.77:1** | 2.77:1 ✅ | Design draft §6.1 |
| Complete degree circle arc `#0284c7` / `#fafafb` | 3.93:1 | 3.93:1 ✅ | `client.js:356` Comments |
| Completion degree circle arc (depth) / `#1b1c1f` | 4.15:1 | 4.16:1 (difference 0.01) | `client.js:357` Comments |
| Need to pay attention to the logo (deep) | 5.67:1 | 5.67:1 ✅ | `docs/visual-refinement-spec.md:72` |
| Attention needs to be paid to the logo (light) | 5.18:1 | 5.16:1 (difference 0.02, rounded difference) | Same as above |

**One historical value that failed to align (truthfully disclosed)**: `client.js:414` and `docs/visual-refinement-spec.md:72` both read "Pure wrong color `#ec1313` pressed on a 12% red base, only 3.70:1 (another note is 3.67:1)". This article recalculates the same formula on **pure white background** to get **3.85:1**, and recalculates according to the group card `#fafafb` to get 3.80:1. Neither of them can reproduce 3.70/3.67, and its implicit background color assumption cannot be restored. This difference **does not affect any judgment** (all three calibers are <4.5:1). The repaired 5.18:1 has also been calculated independently. It is only recorded here to avoid chasing this 0.15 as a new defect later.

### 2.2 How to determine the value of "effective composite color" for semi-transparent background

According to the source-over rules of **CSS Compositing and Blending Level 1**, calculate channel by channel in **sRGB nonlinear channel**: `C_out = C_fg·α + C_bg·(1−α)`. The browser synthesizes the sRGB color default in this space (without linearization), so the hand calculation is consistent with the browser result - this has not been reviewed in the real browser (see §6 unverified item).

Overlay chain (each layer is "the translucent color of the upper layer × the synthesized effective color of the lower layer"):

| layer | Light colortheme | Darktheme |
|---|---|---|
| panelbottom `.dsh-wp` | `--dsw-alias-bg-base` = `#ffffff` (opaque) | `#151517` (opaque) |
| Group card `.dsh-wp-group` | `rgba(148,163,184,.05)` stack panel → **`#fafafb`** | → **`#1b1c1f`** |
| Chart card `.dsh-wp-chart-card` | The most opaque end of the gradient `rgba(148,163,184,.10)` overlay panel → **`#f4f6f8`** | → **`#222327`** |
| Counting Badges (in progress) | `rgba(249,115,22,.14)` Stacking card → **`#fae7db`** | → **`#3a281e`** |
| Counting badges (completed) | `rgba(14,165,233,.14)` stacked card → **`#d9eef9`** | → **`#192f3b`** |
| Pay attention to the logo | `rgba(239,68,68,.12)` Stacking card → **`#f8e5e5`** | → **`#352123`** |
| Group header button hover | `rgba(148,163,184,.10)` Stacking card → **`#eff2f5`** | → **`#272a2e`** |

Two points must be made:

1. **`--dsw-alias-bg-elevated` and `--dsw-alias-line-1` are defined at 0 respectively in the hosttheme package** (actually measured `grep -c` is both 0). Therefore, the background color of the group card is not the "raised surface", but the 5% slate gray fallback value above; the 1px stroke is also the fallback value of `.22`. The stroke does not participate in the contrast of the text (it only presses on the border, not the text).
2. Using the most opaque end of the gradient (top `.10`) as the background of the chart card is the **most unfavorable** method; if you use the bottom `.02`, the contrast will only be higher.

### 2.3 threshold

- Text: **4.5:1** (WCAG 2.x AA). The maximum font sizes tested this time are 15px/700 and 13px/650, and **none of them have reached the "large character" threshold** (≥24px, or ≥18.66px and ≥700), so they are all judged according to 4.5:1, and **no elements enjoy the 3:1 relaxation**.
- Non-text graphics (completeness circle arc): **3:1** (WCAG 1.4.11).

## 3. Measured contrast table (34 items)

### 3.1 light theme (`body` without `data-ds-dark-theme`)

| # | element | prospects | valid background | Font size/weight | Measured ratio | threshold | Judgment |
|---|---|---|---|---|---|---|---|
| 1 | Group title `.dsh-wp-group-title` | `#0f1115` | `#fafafb` | 15px/700 | **18.15:1** | 4.5 | PASS |
| 2 | Count badge (work in progress) `.dsh-wp-group-count` | `#0f1115` | `#fae7db` | 12px/700 | **15.80:1** | 4.5 | PASS |
| 3 | Count badge (completed) `.dsh-wp-group-count` | `#0f1115` | `#d9eef9` | 12px/700 | **15.83:1** | 4.5 | PASS |
| 4 | Group header summary `.dsh-wp-group-sub` | `#61666b` | `#fafafb` | 12px/400 | **5.57:1** | 4.5 | PASS |
| 5 | Completion ring text `.dsh-wp-group-ring-label` | `#0f1115` | `#fafafb` | 11px/700 | **18.15:1** | 4.5 | PASS |
| 6 | Attention Logo `.dsh-wp-group-alert` | `#c01313` (`color-mix` 80% error color + 20% main text) | `#f8e5e5` | 12px/650 | **5.18:1** | 4.5 | PASS |
| 7 | Empty group prompt `.dsh-wp-group-empty` | `#61666b` | `#fafafb` | 13px/400 | **5.57:1** | 4.5 | PASS |
| 8 | Chart card title `.dsh-wp-chart-title` | `#61666b` | `#f4f6f8` | 12px/650 | **5.35:1** | 4.5 | PASS |
| 9 | Chart fallback legend `.dsh-wp-fallback-legend` | `#61666b` | `#f4f6f8` | 12px/400 | **5.35:1** | 4.5 | PASS |
| 10 | Chart card subtitle `.dsh-wp-section-title` | `#61666b` | `#f4f6f8` | 13px/650 | **5.35:1** | 4.5 | PASS |
| 11 | Donut chart legend `.dsh-wp-legend-item` | `#61666b` | `#f4f6f8` | 12px/400 | **5.35:1** | 4.5 | PASS |
| 12 | Donut center description `.dsh-wp-donut-center span` | `#61666b` | `#f4f6f8` | 11px/400 | **5.35:1** | 4.5 | PASS |
| 13 | **Chart legend/axis (Chart.js canvas text)** | **`#e2e8f0`** | `#f4f6f8` | 12px/400 | **1.14:1** | 4.5 | **FAIL** |
| 14 | Donut chart center percentage (24px large text) | `#0f1115` | `#f4f6f8` | 24px | **17.43:1** | 3.0 | PASS |
| 15 | Group title (group header hover state) | `#0f1115` | `#eff2f5` | 15px/700 | **16.79:1** | 4.5 | PASS |
| 16 | Group header summary (group header hover state) | `#61666b` | `#eff2f5` | 12px/400 | **5.15:1** | 4.5 | PASS |
| 17 | Completion arc `--dsh-wp-done-ink` | `#0284c7` | `#fafafb` | graphics | **3.93:1** | 3.0 | PASS |

### 3.2 dark theme (`body[data-ds-dark-theme]`)

| # | element | prospects | valid background | Font size/weight | Measured ratio | threshold | Judgment |
|---|---|---|---|---|---|---|---|
| 1 | group title | `#f9fafb` | `#1b1c1f` | 15px/700 | **16.28:1** | 4.5 | PASS |
| 2 | Counting Badges (in progress) | `#f9fafb` | `#3a281e` | 12px/700 | **13.33:1** | 4.5 | PASS |
| 3 | Counting badges (completed) | `#f9fafb` | `#192f3b` | 12px/700 | **13.24:1** | 4.5 | PASS |
| 4 | Group header summary | `#cfd3d6` | `#1b1c1f` | 12px/400 | **11.29:1** | 4.5 | PASS |
| 5 | Completion circle text | `#f9fafb` | `#1b1c1f` | 11px/700 | **16.28:1** | 4.5 | PASS |
| 6 | Pay attention to the logo | `#f37a7a` | `#352123` | 12px/650 | **5.67:1** | 4.5 | PASS |
| 7 | Empty group prompt | `#cfd3d6` | `#1b1c1f` | 13px/400 | **11.29:1** | 4.5 | PASS |
| 8 | chart card title | `#cfd3d6` | `#222327` | 12px/650 | **10.41:1** | 4.5 | PASS |
| 9 | chart fallback legend | `#cfd3d6` | `#222327` | 12px/400 | **10.41:1** | 4.5 | PASS |
| 10 | Chart card subtitle | `#cfd3d6` | `#222327` | 13px/650 | **10.41:1** | 4.5 | PASS |
| 11 | Donut chart legend | `#cfd3d6` | `#222327` | 12px/400 | **10.41:1** | 4.5 | PASS |
| 12 | Donut chart center description | `#cfd3d6` | `#222327` | 11px/400 | **10.41:1** | 4.5 | PASS |
| 13 | Chart legend/axis (canvas text) | `#e2e8f0` | `#222327` | 12px/400 | **12.72:1** | 4.5 | PASS |
| 14 | Donut chart center percentage (24px large text) | `#f9fafb` | `#222327` | 24px | **15.01:1** | 3.0 | PASS |
| 15 | Group title (hover state) | `#f9fafb` | `#272a2e` | 15px/700 | **13.83:1** | 4.5 | PASS |
| 16 | Group header summary (hover state) | `#cfd3d6` | `#272a2e` | 12px/400 | **9.59:1** | 4.5 | PASS |
| 17 | arc of completion | `#0284c7` | `#1b1c1f` | graphics | **4.15:1** | 3.0 | PASS |

> The 17th source code comment claims to be dark 4.16:1, this time it actually calculates 4.15:1 (the difference is 0.01, which is a formula constant/rounding difference), and the threshold is not affected.

## 4. Actual measurement of font size (whether to trigger "large font" relaxation)

| element | Actual measured font size/weight | Whether it is a "big character" |
|---|---|---|
| group title | 15px / 700 | No (<18.66px) |
| Count Badge/Abstract/Legend/Card Title/Logo | 11–13px | No |
| Donut chart center percentage | 24px | **Yes** (3:1) |

Conclusion: **Except for the center percentage of the donut chart, no text in panel can enjoy 3:1 relaxation** - so the judgment of 4.5:1 in §3 is valid, and "big words" cannot be used as a shield.

### The difference in font size between 4.1 and the design draft §6.2 "Size and Typesetting" (not a contrast issue, only a record)

| element | Design draft §6.2 | 1.4.1 actual measurement | difference | Suggestions |
|---|---|---|---|---|
| Group header title | 14px / 600 | **15px / 700** | +1px, +100 font weight | Acceptable (clearer), for strict alignment change back to 14/600 |
| Group head deputy | 11px / 400 | **12px / 400** | +1px | Acceptable, and 12px is more readable for Chinese |
| ring center percentage | 13px / 700 | **11px / 700** | −2px | **Low**: 11px is the minimum font size of this article, it is recommended not to be less than 12px |
| Need to process badge | 11px / 600 | **12px / 650** | +1px、+50 | acceptable |
| counting badges | 12px / 600 | **12px / 700** | +100 font weight | acceptable |

These few points only affect the "exquisite" look and design consistency, **not affecting any contrast judgment** (the larger the font size, the more advantageous). Among them, "Ring Center Percentage 11px" is the only one that skews in the unfavorable direction and is listed as **Low Priority Visual Suggestion**.

## 5. Non-compliance items and minimal repairs (requires main agent to execute)

### Only FAIL: light theme Chart.js canvas text 1.14:1

| item | content |
|---|---|
| phenomenon | The **two legend text** and **x-axis percentage scale and y-axis plan name scale** in the bar chart card are almost invisible under the light theme. |
| scope of influence | There are three places where `ink` is used in this chart: `legend.labels.color` (`client.js:1275`), `x.ticks.color` (`1292`), `y.ticks.color` (`1293`) |
| root cause | `src/client.ts:1425`: `getComputedStyle(document.documentElement).getPropertyValue('--dsw-alias-label-primary').trim() \|\| '#e2e8f0'`. `--dsw-alias-*` All is only defined on `body` (`html` does not inherit the custom attributes of child elements), so the value is always `''` and always falls back to `#e2e8f0` |
| Minimal fix (1 line) | `getComputedStyle(document.documentElement)` → `getComputedStyle(document.body)` |
| Expected after repair | Light color `#0f1115` / `#f4f6f8` = **17.43:1**; dark color `#f9fafb` / `#222327` = **15.01:1** (same SVG text size, see item 14) |
| main agent must-do restart actions | 1) `cd plugins/dsh-workplan && npm run build`; 2) `npm test`; 3) restart `dsh web` (currently listening on PID 75646, `http://127.0.0.1:3080`) so the new `client.js` takes effect with the new rev. **Otherwise, the page will still load the old bundle.** |
| acceptance way | After the repair, on the Refresh page under the light theme, the histogram legend and scale should be clear and readable; or rerun `node scripts/t4-contrast.mjs`, the 13th item should change from 1.14 to ≥4.5 (the script itself needs to change the ink value to `document.body` caliber to reflect the repair, then the item FAIL should disappear) |

### Historical issues that have been eliminated (compare 2.26–2.80 / 2.14–4.10:1 recorded by `CHANGELOG.md` 1.4.0, 2.80 / 2.77 of the design draft §6.1)

| old practice | documentation record value | This article recalculates | Current practice | reality test |
|---|---|---|---|---|
| Group title in branded orange `#f97316` | 2.80:1 | 2.80:1 | Main text color `#0f1115` | **18.15:1** |
| Group title in brand blue `#0ea5e9` | 2.77:1 | 2.77:1 | Main text color `#0f1115` | **18.15:1** |
| Logo in solid error color | 3.70 / 3.67:1 | 3.85:1 (pure white background; see §2.1 disclosure) | `color-mix` 80% error color + 20% main text | **5.18:1** |

Brand orange/blue now only appears on non-text graphics such as dots, badge bottoms, gradient fills, and arcs, which meets the requirements of the design draft that "brand colors are only used for graphics/large characters".

## 6. Unverified items (should not be regarded as passed)

1. **Not read in the real browser `getComputedStyle`**: There is no headless/automatable browser available on this machine (see §2.1), the value of All is "analytical measurement", it has been self-verified with the design draft baseline, but there is no cross-validation of browser readings.
2. **Whether the semi-transparent overlay is consistent with the browser bit by bit**: Hand calculated according to CSS Compositing L1, theoretically consistent; pixel sampling is not reviewed in real rendering.
3. **theme switching timing**: The above measurements are based on "initially light color/initially dark color" respectively; whether there are unrecalculated styles after switching themes while the page is running has not been verified.
4. **Icons/shapes etc. not color coded** (collapse chevron, dot, aria status) are outside the scope of this subtask and are not measured.

## 7. evidence file

| File | Description |
|---|---|
| `plugins/dsh-workplan/scripts/t4-contrast.mjs` | Measurement script (zerodependency, read-only, including method self-verification; if extraction fails, an error will be thrown, no guessing) |
| `plugins/dsh-workplan/docs/t4-contrast-measurement.json` | 34 structured results (element/theme/foreground/background/font size/font weight/ratio/threshold/judgment) |
| `plugins/dsh-workplan/docs/status-grouping-ia.md` §6.1 | Contrast requirements and history of design draftsbaseline |
| `plugins/dsh-workplan/src/client.ts:1425`、`client.js:1253` | The root cause location of the unique FAIL |

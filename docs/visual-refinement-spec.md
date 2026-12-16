# dsh-workplan Visual refinement specifications (constructible version)

> Applicable objects: Sidebar "task progress" panel (`dsh-workplan` 1.4.x). This article only writes **values ​​and positions**. Each item can fall into the existing DOM/class, and engineers do not need to translate it twice.
> snapshot: `src/client.ts` line 2153, modified 13:31:27, sha256 `8148e213d7fd7d5175b0a47528aa2931a9b548f5f7a31cc44d3a9757f205e0a1`. This file is being modified concurrently by another implementation Agent (13:25→13:31 The badge background color, opacity removal, group header summary, and zero dependency progress loop have been implemented successively). This article is **target state**; entries with "current status" indicate that the snapshot has not yet reached the standard, and the line number will drift with subsequent editing, subject to the selector.
> Measurement caliber: WCAG 2.x, `L=0.2126R+0.7152G+0.0722B`, translucency is calculated according to `fg·α+bg·(1−α)`. The light color group base is `#fafafb`, the card is `#ffffff`; the dark color group base is `#1b1c1f`, and the card is `#232324`.

## 0. One page quick check (all key values)

| Dimensions | value |
|---|---|
| spacing rhythm | Multiples of 4: 4 / 8 / 12 / 16 / 20 (see §2 for details) |
| character level | 11 / 12 / 14 / 16 / 24 (component title 11, metadata 12, group title 14, card title 16, ring center 24 or 11) |
| Font weight | 400 / 600 / 700, **No more 650** |
| rounded corners | 999 (capsule) / 16 (group) / 14 (cards, picture cards, ring cards) / 10 (inputs and buttons) / 4 (progress) |
| separate | Only 1px hairline; **zero shadow, zero container transparency** |
| padding | **Zero gradient** (`grep -c linear-gradient` must be 0) |
| Sideline signal color | Light orange `#ea580c` (3.41:1)/blue `#0284c7` (3.93:1); dark `#fb923c` (8.06)/`#38bdf8` (8.51) |
| text | Always `--dsw-alias-label-primary`; secondary `--secondary`(5.56:1); **Disable brand color writing 12px text** (2.77–2.80:1) |
| animation | Pulse 2.4s, chevron 160ms, progress 240ms, chart 320ms; collapse instantaneous; All has reduced-motion degradation |
| chart | Chart.js 4.6.1, the two cards are placed behind the two groups, the canvas height is 140, and the fallback state is the same height (zero CLS) |

## 1. The three items are non-negotiable

1. **Measurable**: Text ≥4.5:1, graphics/edges ≥3px ≥3:1, focus ring ≥3:1. If you can't achieve it, change the color scale, don't rely on "it looks okay".
2. **No dependencyColor**: The group is coded by four layers: "position + copy + dot/ring/check + rail"; the text of the status capsule must be the main text color, and the color is only dot and bottom.
3. **Do not disturb**: no user preferences, no pop-ups, no focus grabbing, no automatic scrolling, polling, no replaying of animations, no new additions.

## 2. Spacing and geometry (node → attribute → value)

| Node(class) | Properties | normative value | Current situation/difference |
|---|---|---|---|
| `.dsh-wp-groups` | gap | 16px | 20px → 16px, the two groups become one |
| `.dsh-wp-group` | padding / radius | 12px 12px 8px / 16px | 14 14 6 → 12 12 8 |
| `.dsh-wp-group` | border | 1px `var(--dsh-wp-line)` | Now use non-existent `--dsw-alias-line-1` to eat fallback, change to explicit token |
| `.dsh-wp-group` | background | `rgba(148,163,184,.05)` | Reserved (after synthesis #fafafb / #1b1c1f) |
| `.dsh-wp-group` | box-shadow | **none** | Current situation: Line 646 has double-layer projection → deleted; depth is only provided by hairline + background color |
| `.dsh-wp-group--done` | opacity | **BANNED** | Current status Line 651 `opacity:.97` → deleted. Container transparency will reduce the contrast of all text equally, and cause the measured value to drift with theme |
| `.dsh-wp-group::before` | guide rail | 3px, `inset:12px auto 12px 0`, rounded corners `0 3px 3px 0`, solid color `--dsh-wp-*-ink` | Current gradient (light end 2.1:1) → solid color |
| `.dsh-wp-group-head` | padding / gap | `0 4px 8px` / `8px` | Now `0 4px 6px`, fill the bottom to 8 |
| `.dsh-wp-group-head` | Layout | Two rows: row 1 = points+title+count+necessary+ring+chevron, row 2 = summary(`flex:0 0 100%`) | Implemented, reserved |
| `.dsh-wp-group-body` | gap | 8px | 10px → 8px |
| `.dsh-wp-session` | padding / radius / border | `0` / 14px / `1px var(--dsw-alias-border-l2)` | 16 padding + 16 rounded corners + l1 border → single box |
| `.dsh-wp-session` | top strip | 3px `--dsh-wp-*-ink`（done/active）、error/warn token | The current fill color is 2.77/2.80 → change to ink |
| `.dsh-wp-collapse-toggle` | padding / min-height / radius | `12px 16px` / 44px / `13px 13px 0 0` | Now 7 10; after merging with the card, 16 is required to align the title |
| `.dsh-wp-group--done .dsh-wp-collapse-toggle` | padding | `10px 16px` | Completed rows are more compact (Draft 52 → 44, lower touch limit) |
| Card detailspanel | padding | `0 16px 16px` | Remove duplicate padding after changing card to single frame |
| `.dsh-wp-pill` | Size | height 20, `padding:0 8px`, 11px/600, radius 999 | Now 26 tall / 12px → tighten |
| `.dsh-wp-chart-card` | padding / radius | `10px 12px` / 14px | 12 14 10 / 16 → Same rounded corners as the card |
| `.dsh-wp-chart-canvas` | height | 140px | 200px → 140px |
| `.dsh-wp-chart-card` | Fallback height | Same height as canvas (140) | The current fallback state is short → jump ~140px (CLS) after the image is loaded. **Must wait for height** |
| `.dsh-wp-mini` | Size | 56×4, four sections, 2px between sections | Now 54×5 monochrome → four segments |

## 3. Font

| Purpose | Font size/weight | Description |
|---|---|---|
| Group title `.dsh-wp-group-title` | 14/600 | Now 15/700; return to 4px font size, and separate the level from 16px card title |
| Card title `.dsh-wp-session-title` | 16/600 | Now 650 → 600 (only 400/600/700 is left in the font weight table) |
| Group summary `.dsh-wp-group-sub` | 12/400，line-height 1.45 | Bearing completion rate, 11px is not readable at 292px width |
| Count badges, metadata, section titles | 12/600、12/400、12/600 | Badge, time, department, etc. |
| Capsule, need to be processed, card title, legend, axis label | 11/600 or 11/400 | Legend/axes use 400 |
| Ring center `.dsh-wp-group-ring-label` | 11/700 (10/700 when ≤360px) | tabular-nums |
| all numbers | `font-variant-numeric: tabular-nums` | Already, reserved |

## 4. Group header (the structure has been determined, only the value is locked here)

DOM (`src/client.ts` c. 1649–1671): `button.dsh-wp-group-head.dsh-wp-group-head--btn[aria-expanded][aria-controls]` > points / `span[role=heading][aria-level=2]` / count / to be processed / ring / chevron/abstract. The live group uses `div.dsh-wp-group-head` (no buttons, not collapse).

- `h2` cannot be placed in `button` (content model is illegal) → Use `span[role=heading][aria-level=2]`, the visual and class remain unchanged. **Landed, reserved**.
- Ring: `44×44`, `stroke 4`, `stroke-linecap:round`, `transform:rotate(-90)`, orbit `rgba(148,163,184,.28)`, arc `--dsh-wp-*-ink`, `aria-hidden="true"`; percentage text must be repeated once in the abstract (cannot rely on rings alone). ≤360px: 36px/stroke 3.5/label 10.
- Count badge: 12/600, height 20, `padding: 0 7px`, `min-width: 22px`, `14%` semantic background + `inset 0 0 0 1px` same color 34% (measured main text background 15.76:1, achieved standard). **Badges remain pure numbers**, the unit `task` only enters aria/summary (292px content width "3 task" + ring + will wrap when processed).
- Needs processing: 11/600, height 20, `padding: 0 8px`, red 12% background, text `color-mix(80% error, 20% primary)` (actually measured 5.16/5.67:1, reached the standard, do not fall back to pure error color → 3.67:1 is unqualified).
- Abstract copy (**Completion rate must be ranked first to avoid ellipses from eating up key numbers**):
  - In progress, no stuck: `Complete {pct}% · {doing} pieces are doing / {total} pieces of work`
  - In progress, stuck: `{blocked} file stuck · Completed {pct}%`
  - Completed: `All Completed · Last Completed: {title}` or `{done}/{total} Completed · Last Completed: {title}`
  - No work items: `No work items yet`
  - Single line + `text-overflow:ellipsis` + `title` full text; ≤320px allows two lines (`-webkit-line-clamp:2`), because the current nowrap will cut off `%` under 292px.

## 5. Cards

- Single frame: `article` removes 16 padding → toggle 12/16, details panel `0 16 16`; card and toggle no longer have the double bottom and double rounded corners of "card within card".
- Completed lines: `10px 16px`, `min-height:44px`, single line of title omitted (`title` attribute with full text); do not reduce the transparency of the entire group.
- The summary line retains "This plan X/Y is done" and "N is stuck" (test assertion).
- `.dsh-wp-mini` changes four paragraphs: `done` (`--dsh-wp-done`, test locks the class and variables) / `doing` (`--dsh-wp-active`) / `blocked` (error) / `pending` (idle), the width is rounded according to the proportion of `stats`, the minimum is 2px, and the interval is 2px; the text on the right is still `X/Y Done (shape + text double encoding).
- Capsule: text `--dsw-alias-label-primary` (now done/active uses brand color 2.77/2.80:1, **unqualified**), bottom `10%` semantic color, border `1px 28%`; dot 6px uses `--dsh-wp-*-ink`.

## 6. Charts

**Position**: `GroupCharts` is moved **behind** the two groups (same level and behind `.dsh-wp-groups` in `Dashboard`). The reason can be found in Article 12 of §8: Each of the two cards is ≈246px, and they are now ranked in the front of the group. No task card can be seen within 500px of the first screen.

- Only the "proportion of two groups" ring chart is retained; the horizontal bar of "Completion of Plan in Progress" is repeated with the top `TaskBars`, and the card is deleted (if it must be retained, the canvas of both cards is 96, and the total height is ≤260).
- Card: radius 14, `1px border-l2`, `padding 10 12`, title 11/600 secondary, **no gradient bottom, no title front color block** (now there are small gradient squares in rows 656–661, shallow end 2.1:1, deleted).
- canvas：140px；`responsive:true`、`maintainAspectRatio:false`。
- Ring: `cutout:'70%'`, `borderWidth:0`, `spacing:0`, `hoverOffset:0`, `animation:{duration:320,easing:'easeOutCubic'}`.
- Color: `['--dsh-wp-active-ink','--dsh-wp-done-ink']` solid color (no gradient); `Chart.defaults.font.family = getComputedStyle(document.body).fontFamily`, size 11; `Chart.defaults.color = secondary`.
- Legend: `.dsh-wp-overview-legend` in HTML already exists. Use `generateLabels` in the chart card to spell the quantity into the label (`in progress 3`), `boxWidth:8`, `usePointStyle:true`, `pointStyle:'circle'`, `padding:8`, `color:secondary`.
- Grid: `rgba(148,163,184,.16)`; axis labels 11/400 secondary (now main text color, too heavy weight).
- theme switching: The color comes from `getComputedStyle`, which is only read during reconstruction → Use `MutationObserver` to monitor `body[data-ds-dark-theme]`, and put the theme key into the effect deps; otherwise, the legend will still be #61666b (deep bottom 2.9:1, **unqualified**) after switching to dark color.
- Fallback state (chart.js is not loaded): fixed 140px high, bar 8px high, solid color, legend 11px secondary, same height as canvas state.

## 7. Motion effects and dark colors

| animation | value | reduced-motion |
|---|---|---|
| pulse in progress | 2.4s ease-in-out infinite, halo 4px 16% → 6px 4% | Off, halo static 4px |
| collapse chevron | 160ms transform | none |
| ring arc | stroke-dasharray 280ms | none |
| Progress/Mini Bar Width | 240ms ease-out | none |
| chart | 320ms (first draw only) | `animation:false` |
| collapsehide | **Instantaneous** (`display:none`) | Natural satisfaction |

- Disallowed: entrance animations, hover displacements, shadow transitions, loop animations other than breathing, any displacement/scaling under `prefers-reduced-motion`.
- Dark: `body[data-ds-dark-theme].dsh-wp{ --dsh-wp-done-ink:#38bdf8; --dsh-wp-live-ink:#fb923c; --dsh-wp-hover:rgba(148,163,184,.12); }`; Use layer-1 (card #232324 than group bottom) #1b1c1f is bright one level, and the lower level of dark color is naturally established); the text/hair line All goes alias token, and the light color value is not written in.
- Focus: Group header `outline:2px solid var(--dsw-alias-label-primary); outline-offset:2px` (currently using `--dsh-wp-done`, 2.77:1 <3:1, **unqualified**); card toggle is brand-primary, keep it.

## 8. Differences from the design draft (docs/status-grouping-ia.md §6.4)

| # | Design draft | This specification | Reason |
|---|---|---|---|
| 1 | Group header 44px ring | **Adopted** (44 / stroke 4 / narrow and wide 36) | Has landed and zero dependency; stroke 4.5→4 is a more stable visual weight at 44px |
| 2 | Huan Xin 13/700 | 11/700 | 13px inside 44px ring will squeeze the arc; percentages are repeated in the summary |
| 3 | Group header min-height 64 | No fixed value (ring 44 + summary row ≈70) | The line height is determined by the ring. If you write 64 to death, there will be more white space. |
| 4 | Completed row min-height 52 | 44 | 44 is the lower limit of touch, consistent with toggle; the density is higher |
| 5 | counting badge layer-2 bottom | 14% semantic color + main text | Light layer-2 = `#ffffff`, the same color as the bottom of the group, the badge will disappear |
| 6 | The completed group uses layer-2 as the background layer | blue rail + ring + compact row + defaultcollapse | Same as above: both light colors theme layer-1/2 are #fff; the layer uses shape and density instead. |
| 7 | collapse animation grid-rows 220ms | Instantaneous | The group height is not OK, and the 4s polling will be jittery; the reduced-motion is naturally sufficient. Price: Slightly stiffer look and feel, made up by chevron rotation |
| 8 | Count copywriting "{n} task" | Badges are purely numeric, with units in aria/summary | 292px content width "3 task" + ring + needs to be processed and will wrap |
| 9 | Deputy 11/400 | 12/400 single line | Subline now carries completion rate, 11px is unreadable |
| 10 | Four paragraphs on card abstract | Adopted, 56×4, interval 2 | Consistent with design; group head gives way to ring |
| 11 | zerodependency chart | Chart.js 4.6.1 (the user has selected B), and give SVG fallback parameters at the same time | Conflicts with "zero dependency" in the total task description, see §11 |
| 12 | chart above group | Move after two groups | Two cards ≈500px, task cannot be seen on the first screen, which directly violates "clear at a glance" |

## 9. Difficulty and order of landing

| order | Change | difficulty | risk |
|---|---|---|---|
| 1 | Delete `.dsh-wp-group` shadow, `opacity:.97` of `--done`, All `linear-gradient`; change rails/top bars/legends to solid color ink | Low (pure CSS) | The vision becomes "flat", which is expected |
| 2 | Spacing/round corner/font scale according to §2 §3 | low | Trigger several snapshot-style test and rerun `npm test` |
| 3 | Capsule text changed to primary text color, group header focus ring changed to primary | low | None |
| 4 | Copy order of group header summary (completion rate first) + two lines narrow and wide | Low (change locale string) | Different from the implemented copywriting, it needs to be synchronized zh/en |
| 5 | Card Single Frame + Completed Compact Row + Four-Segment Mini Strip | Medium (JSX + width calculation) | `.dsh-wp-mini-fill--done` has been locked by `status-colors.test.ts`, the class cannot be renamed |
| 6 | Chart behind, canvas 140, fallback equal height, axis/legend downgraded to secondary | in | `client-render.test.ts` only asserts that the copy and `<svg>` exist, without verifying the order; it is still recommended to rerun |
| 7 | `container-type:inline-size` + `@container` two levels | in | The existing `@media (max-width:600px)` will never be triggered in the sidebar when pressing the viewport; it can only be tested after changing to container query. |
| 8 | Dark theme toggle rebuild chart | in | `MutationObserver` is required, please note that it will be disconnected when uninstalling |

## 10. acceptance (reproducible)

1. `npm test` → The existing 67 items must be passed (excluding new items).
2. CSS assertion (it is recommended to add `tests/`, the same style as `status-groups.test.ts`):
   - The degree of `linear-gradient` in `src/client.ts` is **0**; `opacity:.97` is **0**; `box-shadow: 0 1px 0` is **0**.
   - The Basic declarations at the beginning of the line only allow **1** each (as of snapshot, there are 2 each. Repeated definitions will cause the rules written later to silently overwrite the previous one): `^\.dsh-wp-group {`, `^\.dsh-wp-group-count {`, `^\.dsh-wp-group-sub {`, `^\.dsh-wp-group--live::before`, `^\.dsh-wp-chart-card {`. Currently, there are 2 actual measurements each (such as 414/654, 424/655, 385/649).
   - `.dsh-wp-pill.dsh-wp-tone-done`
   - `--dsh-wp-live-ink`.
3. Contrast (recalculated using the §0 formula, see §3/§4 for target values): group title 18.12, summary 5.56, badge 15.76, needs to be processed 5.16, card title 18.90, metadata 5.80, focus ring 18.12; dark colors correspond to 16.30 / 11.31/13.38/5.67/15.03/10.42.
4. Visual inspection (requires main agent to be executed after restarting, I cannot restart): dark switching, no animation under `prefers-reduced-motion`, 292px wide summary is not truncated, collapse/Expand does not rehang the card, 0-item group Show is empty.

## 11. Requires main agent decision / cannot be verified in this session

1. **Zerodependency vs Chart.js**: The total task description is written as "Zerodependency chart", but 1.4.0 has been dependency `chart.js@zqx1qzx`, and the user also selected B to introduce the chart library. This specification is constructed according to Chart.js, and also gives SVG fallback parameters; if you want to return to zero dependency, delete dependency and canvas, and render with the same color and size, without affecting the other values.
2. **`--dsw-alias-line-1`
3. **The out-of-bounds item has not been fixed**: The 18px number of `.dsh-wp-stat--done/active` still uses `#0ea5e9`/`#f97316`（2.77/2.80:1）。`tests/status-colors.test.ts` to lock the variable value and selector. Changing the style alone will destroy test; to fix it, you must change test and the color scale at the same time. It is recommended to use separate items.
4. **Unable to visually verify**: This session cannot restart `dsh web` or take screenshots. All "appearance" conclusions are supported by calculations of source code line numbers + WCAG; after restarting, they need to be visually checked item by item by §10.4 (it is recommended that main agent prepare a checklist).
5. **Build product**: `dist/client.js` and root `client.js` need to be regenerated by `npm run build`; this session does not execute the build/restart.

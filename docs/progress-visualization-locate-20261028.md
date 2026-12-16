# T1 positioning report — dsh-workplan "circled progress area" (2026-10-28)

Status: ** Positioning completed, no code has been changed. **
plugin root: `<repo>`, current version **1.4.3**.
On the running side: `~/.dsh/profiles/web/package.json:18` is mounted with `link:<repo>`, `:44` bundles enable; `node_modules/dsh-workplan` is a symbolic link pointing to the directory (`package.json` version is also 1.4.3).

---

## 0. evidence and premise

- User screenshot: `~/.dsh/attachments/v1/objects/84/848e3c3789bb1a6e997f5cc311b55748c183e93f158a8aae35320371a0e40228`
  JPEG 1320×2665, mtime 2026-10-28 13:34, earlier than the start of this session (13:35), the content of the screen is consistent with task's description of "drawing a circle".
  **This screenshot was not distributed with the text of subtask, and the attribution was not directly confirmed verbatim by the user** (determined by time + content matching).
- Viewport inference: 1320 / 3 = **440 CSS px** (DPR 3), hitting `@media (max-width: 600px)`, so the statistics bar has 2 columns and the plan card has a single column.
- The statistics bar in the screenshot: 2 task / 12 assigned work / 0 done / 2 in progress / 0 stuck.
- There are 3 red hand-drawn circles. For the corresponding relationship, see §2. The Chinese text in the screenshot is consistent with the structure of 1.4.3; **The built product corresponding to the screenshot has not been verified byte by byte**.

---

## 1. version and construction facts

| item | path/value |
|---|---|
| version number (package) | `package.json:3` → `1.4.3` |
| version number (within code) | `src/host.ts:328` → `version: '1.4.3'`; `lib/host.js:297` Same value |
| Type | The source code of All is TypeScript: `src/client.ts`, `src/plan.ts`, `src/runtime.ts`, `src/host.ts`, `src/watchdog.ts`, `src/globals.d.ts` |
| compile | `tsconfig.json`：`strict: true`、`target ES2022`、`module/moduleResolution NodeNext`、`rootDir src`、`outDir dist` |
| Build | `npm run build` = `tsc` → Copy `dist/client.js` to root `client.js`, `dist/{plan,runtime,host,watchdog}.js` to `lib/` |
| dependency | `chart.js ^4.6.1` (already exists, not a new candidate) |
| repository | The plugin directory** has no.git**; for backup, go to `.backups/*.tar.gz` |
| Current snapshot hash | `package.json` 8f865285…f6912e；`src/client.ts` 62aa22fe…d8937f3；`client.js` 0c3ffd34…5acd15d；`lib/host.js` f87b9eab…f6912e |

---

## 2. Circled area → Source code mapping (core conclusion)

The three circles are the meta rows of the collapse state plan card and the group header summary/empty state, not the chart itself.

| circle | Screenshot content | DOM / component | Source code location | Current form |
|---|---|---|---|---|
| ① | "This plan 0/8 is done" + "0 is stuck" under the first card "dsh plugin multi-channel versionrelease consistency scheme..." | `SessionCard` → `Collapse` collapse header `.dsh-wp-collapse-meta` | `src/client.ts:1356-1361` (scope 1357, minibar 1358-1360, blocked 1361) | 12px secondary color text + 54×5px mini bar (invisible at 0%) |
| ② | The second card "Check whether 1.1.9 has entered CDN pluginindex" under "This plan 0/4 is done" + "0 is stuck" | Same as above | Same as above | Same as above |
| ③ | "Completed" group header "Unfinished 0 / Completed 0 (completion rate no data yet)" + empty "task not yet completed" | `SessionGroup` group header summary + empty state | Summary `src/client.ts:1671-1673`, rendering 1698; empty state 1732 | 12px secondary color text (nowrap + ellipsis) + 13px empty text; 44px ring Show "—" on the right |

> The red line of circle ① reaches the last line of the title ("Do not execute release)"), but judging from the stroke range and the consistency of the two circles, the main subject is the progress meta line below the title; it is recommended that main agent repeat it to the user for confirmation**.

---

## 3. Rendering pipeline (from mounting to drawing circle elements)

1. **panel mount**: `src/client.ts:2148-2155` `ctx.slots.inject('main')` → `key: 'workplan'` → `GuardedDashboard` (registered in 2119).
2. **Data Polling**: `Dashboard` (1832) → `usePlans` (1176) → `fetchPlans` (1161-1174) requesting `GET /dsh-workplan/plans`，4s round.
3. **Top statistics bar**: `src/client.ts:1947-1952`, 5 cells **Pure numbers** (task number / work item / done / in progress / stuck); 1948-1952.
4. **Group**: `src/client.ts:1957-1959` renders `SessionGroup('live')` and `SessionGroup('done')`.
5. **Group header**: `SessionGroup` (1646-1734):
   - aggregate `groupTotals(list)` (1668 → 1574-1600);
   - Summary sentence `summaryText` (1671-1673);
   - Group head children (1687-1698): dot, title, count, alarm, **`GroupRing` (1694)**, chevron, **summary span (1698)**;
   - `groupLiveEmpty`.
6. **plan card**: `SessionCard` (1336-1409): `stats`/`percent`（1344-1347）→ `Collapse` (1349) → **meta array (1356-1361)**; after expansion, there are `Progress` (1374) and "Overall Progress X%" (1375-1378).
7. **collapse container**: `Collapse` (1088-1176): Buttons 1134-1152 are chevron, title, **meta (1145)**, badge; panel `hidden:!open` (1155-1157) - defaultcollapse, so circle meta This is the All progress information that users see at first glance.
8. **Charts (after two groups)**: `Dashboard` 1963-1966's `Donut` (1736-1799, 132px SVG) + `TaskBars` (1800-1831, 8px horizontal bar); 1969's `GroupCharts` (1425-1553, dynamic loading `Chart.js of /dsh-workplan/vendor/chart.umd.js` 4.6.1, including fallback).

**Conclusion: The 440×888 first screen in the screenshot only contains "5 grids of numbers + two lines of description + group header (including 44px ring) + plan card meta text"; the real Chart.js chart is behind the two groups and is not visible on the first screen. **

---

## 4. Current progress data structure

Key fields issued by the server `serialisePlan` (starting from `src/runtime.ts:848`) every 4s:

```ts
// src/plan.ts:1111
interface StatusEntry { subtaskId; stageId; title; department; role; status; progress; childId; startedAt; finishedAt; summary; error }
// src/plan.ts:1128
interface Stats { total; done; blocked; inProgress; pending; progress }
// src/plan.ts:1147
interface PlanSnapshot { statuses: StatusEntry[]; stats: Stats; departments: DepartmentSummary[] }
```

- planId / title / phase / degraded / error / errors / createdAt / updatedAt / createdTurn / plan / statuses / stats / heartbeatAt / resumeCount / resumeLimit / resumeAvailable / dispatchElapsedMs / departments / taskUnderstanding / contradictions / stages / risks / verification`.
- `stats` is derived from `derivePlanSnapshot(statuses)` **single-time** (cache is not available since 1.4.3, `record.stats` has been Delete); `stats.progress` is the weighted progress, `done/total` is the completion count, the two are not equivalent.
- Frontend `groupTotals` (`src/client.ts:1574-1600`) read only each session `session.stats` sum:
  `open = total - done`（1594）；`percent = total > 0 ? Math.round(done/total*100) : null`（1595）。
- Card `percent = Math.round(done/total*100)` (1347), only appears in the minibar's `title` attribute (1358) and fill width (1359).
- Empty group → `percent === null` → Go to `groupSummaryNoRate` ("Completion rate has no data yet"), that is, circle ③ copywriting source.
- `GET /dsh-workplan/plans` requires login; if not logged in, 401 will be returned `{"ok":false,"error":"Unauthorized request"}`.

---

## 5. Why “not eye-catching” – based on code facts

1. **The mini strip track has the same color as the collapse button**: `.dsh-wp-mini` track `background: var(--dsw-alias-bg-layer-2)` (`src/client.ts:626`), the background color of the collapse button is the same as `var(--dsw-alias-bg-layer-2)` (`:759`). At 0%, the fill width is 0, and the entire 54×5px track coincides with the button background → **completely invisible to the naked eye** (consistent with the screenshot).
2. **Extremely small size**: 54×5px (623-624), without any text label; the percentage is only written in `title` (1358), there is no hover on the touch screen, and it will never be seen.
3. **Text is 12px secondary color**: `.dsh-wp-collapse-meta` (783) `font-size:12px; color: label-secondary`; "This plan 0/8 is done" is straightforward text, without graphic proportions or percentages.
4. **The group summary is the same 12px secondary color and the risk of tail truncation**: `.dsh-wp-group-sub` (432) `12px; nowrap; ellipsis`, completion rate `{pct}%` just at the end of the sentence (1671-1673), the narrow screen is eaten by the ellipsis first.
5. **Group ring is too small and has no arc at 0%**: `.dsh-wp-group-ring` 44×44px, label 11px (408-412), `aria-hidden`; arc length 0 at 0%, only gray track left + "0%" /「—」。
6. **Charts are outside the first screen**: `GroupCharts` is fixed after the two groups (1967-1969), and cannot be seen on the first screen of the mobile terminal; the only graphic on the first screen is the group head ring.
7. **There is no completion rate in the top statistics bar**: 1947-1952. There are only 5 numbers, no percentages/graphics; "0 done" and "2 in progress" can only be converted by colors and numbers.
8. **Empty group summary semantic noise**: The empty "Complete" group still renders "Unfinished 0 / Completed 0 (completion rate no data yet)" (1671-1673 + 1732). Circle ③ is exactly this line - it has no information to the user but occupies the group head position.

Supplement (not the direct reason for the circle, but it affects the perception): There are still 9 places in `linear-gradient`, `.dsh-wp-group--done { opacity:.97 }` (659), which are inconsistent with the zero gradient/disabled opacity target state of `docs/visual-refinement-spec.md`.

---

## 6. Existing chart assets and dependency strategy facts

- **Chart.js 4.6.1 is already dependency**, starting from `GroupCharts` dynamic import `/dsh-workplan/vendor/chart.umd.js`（1425; canvas 1526, 1543), and has a pure HTML fallback coexistence strategy (443-445).
- **Zero dependency graphics already exist**: `GroupRing` (inline SVG double circle, 1609-1644), `Donut` (1736), `TaskBars` (1800), `Progress` (1023).
- Therefore, there is no need to add a third-party dependency** in the subsequent transformation (Chart.js or inline SVG can be used), but the "chart format/placement" is a demand decision and must be confirmed by the user (T2).

---

## 7. Review the command (you can directly type Copy)

```bash
cd <repo>

# 1) version and mounting
node -e "const p=require('./package.json');console.log(p.version,p.main)"
grep -n "version: '1.4.3'" src/host.ts lib/host.js

# 2) Circle ①: card meta (scope / mini / blocked)
sed -n '1356,1361p' src/client.ts

# 3) The mini-strip track is the same color as the button (should be --dsw-alias-bg-layer-2 in both places)
sed -n '621,630p;749,760p' src/client.ts

# 4) Circle ③: Group summary and empty state
sed -n '1671,1673p;1694,1698p;1730,1733p' src/client.ts

# 5) Chart position (after two groups)
sed -n '1957,1969p' src/client.ts

# 6) Type checking (no build artifacts produced)
npm run check

# 7) Screenshot file and time (used to review the circled area)
ls -l ~/.dsh/attachments/v1/objects/84/848e3c3789bb1a6e997f5cc311b55748c183e93f158a8aae35320371a0e40228
```

---

## 8. Not verified / awaiting user confirmation

1. **Screenshot Attribution**: Not sent with task message, matching time and content; main agent needs to repeat the three circled areas, please confirm.
2. **Chart form and position**: Inline SVG ring/bar vs multiplexed Chart.js; placed on card collapse header, group header, or top statistics bar; whether to retain plain text percentage (accessibility redundancy) - belongs to T2 Requirements for clarification.
3. **Whether the top statistics bar/overview area should be changed by the way**: The user has not circled it and cannot expand the scope without authorization.
4. **Screenshots correspond to building version**: The layout is consistent with the 1.4.3 source code, but DOM level verification is not performed on the running instance.
5. **How the changes to the running instance take effect**: plugin is mounted through link. Whether the restart DSH Web / Refresh page is required after construction is confirmed by main agent according to the running environment (this step is not within the authority of this subtask).

---

## 9. Suggested transformation points (only for T2 decision-making, this subtask has not been implemented)

- **Main drop point**: `SessionCard` collapse header meta (`src/client.ts:1356-1361`) - Add visible percentage + higher contrast/larger size progress bar or ring, at 0% the track must also be visible.
- **Last placement**: `SessionGroup` summary (1698) - Use graphical proportions to replace/accompany 12px text; empty group Hide "no data for completion rate".
- **Optional**: Move the lightweight version of the overview chart (such as each plan item) to an available position on the first screen; user confirmation is required to avoid overall rearrangement.
- **Constraints**: The percentage must have text (WCAG 1.4.1 redundant encoding); continue to use the existing CSS variable to support deep/shallow theme; do not change the server-side stats semantics; the version number must be incremented (currently 1.4.3).

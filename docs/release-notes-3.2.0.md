# dsh-workplan 3.2.0

## a word

**Things that have been registered will no longer be copied by the model, and context that can be truncated will no longer be sent in its entirety. ** No additional model calls are added, and dispatch, acceptance, and delivery rules are not changed.

## Understand at a glance before and after changes

| scene | 3.1.9 Pay per step | 3.2.0 Pay per step | Description |
|---|---:|---:|---|
| departmentRe-copy when submitting the paper phase-0 Start workevidence | About 2,838 characters (T4 realsample) | 0 (automatically incorporated by the platform) | Save output token; thin copying will not be returned anymore |
| dependency result summary | Maximum 1,200 words/entry | Maximum 800 words/entry | The complete original text is in products/session and is still readable. |
| Brother department briefing | 200 words per abstract, 2,000 words overall | 80 words each, 1,500 words in total | Goals/products are also reduced to 60/80 words each. |
| Historical lessons | Maximum 8 entries / 3,200 words | Maximum 6 entries / 2,200 words, same as theme to remove duplicates | The same rule will no longer be paid multiple times due to multiple approximate memories. |
| Global task + user anchor | The same paragraph often appears twice | When repeating, leave only one copy of the anchor point | Save approximately 500–1,200 words/task brief |
| phase-1 settlement template | 992 words (including planning/preparation examples) | 541 words (leaving only execution/verification) | Cooperate with "no duplication" |
| Visible text for main agent | No upper limit | ≤600 words, put details in product/evidence block | Prevent triplicate duplication of text, departmentSummary, and evidence blocks |

## What exactly was changed?

### 1. Submit papers without re-copying and start work evidence (the biggest output saving)

phase-0 has registered steps 1/2/3 (planning + preparation) as durable facts. 3.1.9 still requires each student to re-copy verbatim when submitting the paper. This part of the T4 real test accounts for 45% of the phases. From 3.2.0:

- artifacts / report`;
- `planning/preparation` If the list is missing, the platform will fill it in with the original registration text;
- Keep the list you wrote when submitting the paper, and the platform will do it again and consolidate it into the account;
- Settlement verification, `dsh_workplan_verify`, and communication format F3 have the same caliber;
- Old vehicles without registration evidence are still required to have all four groups in order to avoid mistaken release.

### 2. task briefstreamlining

- The dependency abstract is reduced to 800 words after removing the evidence block, with a maximum of 5 product references;
- The brother's briefing only retains "who, what status, 60 words for goals, 80 words for products, and 80 words for completion summary";
- Historical lessons are deduplicated according to the "first 30 words of hard rules for prevention", leaving only the 6 most relevant ones, totaling 2,200 words;
- When the global task is the same as the anchor point originally requested by the user, only the anchor point is retained;
- The phase-1 settlement template removes the planning/preparation example to reduce the input occupied by the example itself.

### 3. Text length limit

The visible text requirement for each departmentmain agent is ≤600 words, with details written into the product and structured evidence blocks. What main agent needs is "key conclusions + where evidence is", not a second complete report.

### 4. Unify the five contradictory statements.

There were five places in the old version that respectively suggested "reprinting" or "returning if planning is missing"; now they are unified as follows:

- **With phase-0 registration**: planning/preparation can be omitted and the platform will be automatically incorporated;
- **No registration (old plan/old replay)**: Four groups of evidence must still be complete;
- **Only write half a group planning**: Complete according to fields, and will not be accidentally returned due to empty objects or half group content;
- **Registration evidence** integrated into the platform: No longer counted in the 6,000-word submission limit to avoid "saving output" and creating new returns.

## Nothing has been changed (to avoid misunderstandings)

- It does not change how to dismantle, distribute, acceptance, and deliver;
- Do not change the toolpermission, concurrency, retry, timeout, and settlement backup mechanisms;
- No new model calls are added;
- The replay semantics of old sessions are not changed: historical lines without registration evidence are still judged according to the old rules.

## How to confirm it takes effect

1. Reload plugin (restart DSH, or disable enable in plugin management); plugin will not restart by itself.
2. When calling `dsh_workplan_status` in new session, the returned version should be `v3.2.0`.
3. Source code verification: `npx tsc -p tsconfig.json --noEmit` passed; `npm test` should be **1440 passed / 0 failed / 1 todo**.
4. Two things can be seen in the real task: the result block submitted by department can only have `execution / verification`; the text given to main agent is obviously shorter than the old version.

## Verify records

- `npx tsc -p tsconfig.json --noEmit`: passed
- `npm test`: **pass=1440 / fail=0
- Unification of version: package.json / package-lock.json (two places) / `PLUGIN_VERSION` / `meta.version` / README (Chinese and English) / `tests/fixtures/tool-surface.json`

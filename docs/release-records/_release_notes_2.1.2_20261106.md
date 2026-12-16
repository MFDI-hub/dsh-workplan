# dsh-workplan 2.1.2 release Description (Release Notes)

release date: 2026-11-06 | version number: 2.1.2 | upgrade type: patch (bug repair)

---

## One sentence explanation

Fix the problem of automatic task splitting "stability timeout being mistakenly reported as an unexpected interruption": relax the upper limit of the planner's thinking time from 2 minutes to 5 minutes, and make it clear the reason when the actual timeout occurs.

## 1. What is the problem (popular version)

When plugin receives a complex task, it will take a while to automatically "split" it into several subtask, and then assign them to each department for execution. This step has a time limit:

1. The previous limit was only **2 minutes (120 seconds)**. When the description of task was particularly long and had many requirements, the split was forcibly interrupted by a timer before the split was completed;
2. To make matters worse, the underlying large model interface mistakenly reports "timeout interrupted" as "DeepSeek Messages request aborted" (`DeepSeek Messages request aborted`). It looks like a sporadic network failure, and it is impossible to tell that the real cause is "time is up".

The result is: the complex task will fail stably every time, but the log makes people think it is an "accidental interruption", and the investigation direction will be biased.

## 2. What has been changed (only these two things)

1. Relax the upper limit of splitting time from **2 minutes (120 seconds) to 5 minutes (300 seconds)**, leaving enough splitting time for complex tasks.
2. When it is indeed interrupted by "timeout", it will no longer be falsely reported as "unexpected interruption", but a clear error report of "Planner timeout: task decomposition was not completed within the time limit" will be clearly thrown.

The changes only involve the two files `lib/runtime.js` and `src/runtime.ts` (+14/−2), and no other functions have been changed.

## 3. install

```bash
npm install dsh-workplan@2.1.2
```

(Zqx2qzx number 2.1.2 is patch upgrade, which is a bug repair level.)

---

## 4. Checklist for consistency between version number and content

| # | Check items | result | evidence |
|---|---|---|---|
| C1 | The release description title and text version number are both **2.1.2**, which is consistent with the T2 target version number. | ✅ Consistent | The title and text of this documentation, `CHANGELOG.md` top `## 2.1.2 — 2026-11-06`; T2 conclusion `2.1.2` (patch, remote 404 not occupied) |
| C2 | Only state the two verified corrections (120000→300000, add PLANNER_TIMEOUT to clearly report an error), no fictitious facts | ✅ Consistent | `git diff`: `lib/runtime.js` and `src/runtime.ts` are +7/−1 each (+14/−2 in total); both files of `PLANNER_TIMEOUT_MS` are `300000`; new `throw new PlanError('Planner timeout...','PLANNER_TIMEOUT')` |
| C3 | Scope of change stated accurately (2 documents only, +14/−2) | ✅ Consistent | `git diff --stat`: `lib/runtime.js` and `src/runtime.ts` 8 lines of changes each (+7/−1) → total 14 insertions / 2 deletions |
| C4 | The foreign language is easy to understand and there is no accumulation of internal terminology. | ✅ Pass | The full text is expressed in vernacular terms such as "split", "time limit", and "unexpected interruption". No internal identifiers such as `runPlanner`/`abortError`/`PlanError` appear directly in the text (only necessary field name descriptions are retained as code references) |

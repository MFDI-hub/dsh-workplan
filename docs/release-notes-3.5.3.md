# dsh-workplan v3.5.3

> In a word, it automatically breaks down the steps into clear steps and assigns them to multiple AIs to complete the tasks separately, verifying each step and leaving a message; you can see who is doing it, where it is done, and where it is stuck in real time on the sidebar. It is simple and saves money to the extreme, and it automatically releases the most powerful files when it is super difficult.
>
> Say one sentence: it splits work into clear steps, dispatches real department AIs, verifies every result with evidence, and tracks live progress — ultra-lean on simple work, auto-unlocking Max planning on ultra-hard tasks.

## What does this version bring (3.5.3)

1. **three-tier Intelligent planning tier (saving money but not losing wisdom)**:
   - **Simple little job**: Directly go to the 0 Token OK fast path or `low` file;
   - **Ordinary and complex task**: The planner has a medium-high quality range in the capped family (non-`qwen` is `high`, `qwen` is `medium`), no more burning for more than ten minutes just because Max is selected on the interface;
   - **Super difficult architecture / Across multiple department / In-depth research report**: Automatically release the highest level of the planner (not `qwen` `max` / `qwen` `xhigh`, respect the user's lower file selection limit), ensure that the top-level decomposition is deep and accurate enough; and fix the priority of the explicit environment variable `DSH_WORKPLAN_PLANNER_REASONING_EFFORT` in `balanced` mode.
2. **Essential acceptance and provincial Token closed-loop reinforcement**:
   - Intercept holes acceptance (such as just writing "ok/pass"), target off-topic (6-digit code or clear path is not covered) and 0 bytes/placeholder/bad JSON fake products, while exempting historical old fixtures;
   - The `Triplet` disambiguation micro-patch is forced to the `low` file, historical lessons are strictly isolated across projects, and redundant intermediate idling wake-ups are skipped when running automatically, saving a large number of duplicate tokens.
3. **Real machine panel execution renderings are online**:
   - Added "task progress" overview and actual screenshots of grouped cards to visually display the overall count, status loop, ongoing/completed card point positions and defaultcollapse interaction.

## Real machine execution renderings

![task progressOverviewpanel](https://raw.githubusercontent.com/abbaababa/dsh-workplan/main/docs/screenshots/task-progress-overview.png)

![In-progress and completed group progress cards ](https://raw.githubusercontent.com/abbaababa/dsh-workplan/main/docs/screenshots/task-progress-cards.png)

## One minuteinstall

```bash
dsh plugin --profile web add dsh-workplan@3.5.3
```

## Three official entrances

- GitHub Release: <https://github.com/abbaababa/dsh-workplan/releases/tag/v3.5.3>
- npm package homepage: <https://www.npmjs.com/package/dsh-workplan/v/3.5.3>
- Official index source repository: <https://github.com/awesome-dsh-plugin/awesome-dsh-plugin>

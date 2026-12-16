# dsh-workplan 3.2.8 release Description (2026-11-25)

## 1. Why is 3.2.8

3.2.7 repaired 49 of the 53 audit items at one time (most of P0 12 / P1 20 / P2 21), leaving 4 pure front-end Show caliber. 3.2.8 has completed them, and the audit list has been clearly dealt with by All.

## 2. What has been changed in this version?

1. **`superseded` is processed as final state**: The replaced plan will no longer enter the "in progress" statistics and will no longer lower the completion rate.
2. **Three locale bug fixes**: `t()` returns `'—'` for missing keys instead of key, the comparison of `value === key` in `deptName` / `handoffStatusText` / `levelText` never holds, unknown department was originally Show `'—'` instead of "unknown department".
3. **When opening for the first time, "No task progress yet" will no longer appear**: Loading Show "Reading task progress...".
4. **Completion rate unknown Unified Show `'—''**: The ring no longer writes `0%` to the empty plan, consistent with the card.

## 3. Verification

- Local `npm test`: **1513 cases passed / 0 failed / 0 Cancel**, exit=0.
- CI: tag `v3.2.8` → Build(22/26) → Test(22/26) → Release all green (run `45444626416`).
- GitHub Release：`https://github.com/abbaababa/dsh-workplan/releases/tag/v3.2.8`
  - Asset `dsh-workplan-3.2.8.tgz`, 2,093,032 bytes, sha256 `1b7fb7e11e975001d396957fd677c41667f44b0e63e4fae2d87410c938e6e30e`
- npm: `dsh-workplan@3.2.8`, tarball sha1 `0882964740d8c7188e00a2718b6f490e4d8115a5` (consistent with CI logs).
- index source: `https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/18582` (already points to 3.2.8).

## 4. upgrade

profile is a local link, **restart DSH will take effect**; after restarting, panelversionShow `3.2.8`.

Fallback to switch (same as 3.2.7):
- `DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS=8`
- `DSH_WORKPLAN_DELEGATE_STALL_SECONDS=120`
- `DSH_WORKPLAN_LEADER_PRE_REGISTER=0`

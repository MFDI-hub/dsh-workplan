# release record v2.2.9 (2026-11-10)

Press RELEASING.md §6 to save the file: all evidence can be rerun.

## 1. version and submission

| item | value |
|---|---|
| version | 2.2.9 (consistent everywhere: package.json / package-lock×2 / src/host.ts / CHANGELOG first paragraph; version-sync test with full green) |
| Submitted by release | `b341db9` (main has been pushed) |
| label | `v2.2.9` (pushed) |
| content | The root cause of the red-letter recurrence family: unref for the closing timer classification (exactly 3 health whitelists survive) + EVIDENCE_MISSING bounded feedback and on-disk settlement backup + anti-regression four-piece set (handle-policy guard/global test anchor/run-tests canceled===0 hard assertion/CI node22+26 dual matrix) |

## 2. Pre-release inspection (RELEASING §1)

- `npm run check` exit 0; `npm test` full exit 0 (only version-sync and two version statements on the failure side, green after synchronization).
- W5 cross-version A/B probe (before tagging): `RESULT: PASS`.
- The build is reproducible: after submission, `npm run build && git diff --exit-code -- lib client.js` = **REPRO_CLEAN**.

## 3. Channels and products

| channel | result | evidence (16:38 actual measurement) |
|---|---|---|
| GitHub | `b341db9` + tag `v2.2.9` | CI verify (node 22+26 double matrix) = **completed success** (double matrix first production demonstration) |
| GitHub Release | https://github.com/abbaababa/dsh-workplan/releases/tag/v2.2.9 | Asset `dsh-workplan-2.2.9.tgz`, sha256 `f46f6f5601ee889f5f53c5b248933443bc7bad3d12a1c54aefe6f86cb596840b` (local packaging is this value, packaging source = clean clone v2.2.9) |
| npm | `+ dsh-workplan@2.2.9` | registry `dist-tags.latest = 2.2.9` actual measurement |
| index source | PR [awesome-dsh-plugin#13893](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/13893) OPEN, tarball refers to v2.2.9 | Preface #13802 **has been merged by upstream** (mergedAt 2026-11-10T07:00:21Z, the entry was upgraded to v2.2.8 at that time); #13893 merged +upstream After CI release, index was upgraded to 2.2.9 |

## 4. Running fingerprint (§6.1)

- Actual measurement in running state (16:39, `dsh_workplan_status`): **v2.2.8｜build 54a0e5295d0aa712｜pid 822｜Start 16:19:41**.
- Disk copy (full byte algorithm): `cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16` = **`88cae5ee10476b8b`** (v2.2.9 lib, measured at 16:38).
- Judgment: **Running state ≠ disk is in expected timing** - The user process started at 16:19:41. At that time, the disk version statement was still 2.2.8 (bump occurred at 16:3x), and the correct bytes at that time were loaded; 2.2.9 lib was rebuilt after it was started. There is no "restart does not take effect" fault.
- **After the user manually restart again**, compare the running state build=`88cae5ee10476b8b`, v=`2.2.9` and it will be judged as "2.2.9 has been loaded"; before the same, the repair shall not be declared to take effect in the running state.

## 5. versionShow Q&A (user left the question at 16:26)

"It's restart but pluginversion is still Show 2.2.8, is it normal?" - Normal: ① The previous round of repair submissions did not bump version (the release is to be decided by the user), disk = 2.2.8, and the running state after restart = disk = 2.2.8. The consistency of the three indicates that the loading link is healthy; ② This round of 2.2.9 After publishing, you need to restart again to see the new version (the process will not load new bytes on the disk).

## 6. Retest command

```bash
npm view dsh-workplan@latest version # = 2.2.9 (measured)
gh run list --repo abbaababa/dsh-workplan --commit b341db9 # completed success (double matrix)
gh pr view 13893 --repo awesome-dsh-plugin/awesome-dsh-plugin --json state
curl -s https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json | grep -o '"id":"dsh-workplan"' # #13893 merged + upstream after release
cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16 # = The running state echo means 2.2.9 has been loaded
```

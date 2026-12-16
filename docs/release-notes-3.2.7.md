# dsh-workplan 3.2.7 release Description (2026-11-25)

## 1. What is fixed in this version?

What 3.2.6 fixes is the three structural reasons for "why money burns so fast" (minimum number of people, fake death and manslaughter, expert start evaluation round). What 3.2.7 repairs is **internal contradictions throughout the whole plug-in**: 6 read-only sub-ziqx3qzx reads 24 source files line by line (38,362 lines), and uses file:line to collect evidence to find 53 contradictions/conflicts/overlaps/unreasonableness. This version handles them one by one.

See the 3.2.7 entry of `CHANGELOG.md` for the complete list, divided into four categories:
1. Will directly spend more money (expert budget, single phase exemption, automatic continuation cannot be turned off, stagnation notification is misleading)
2. It will get stuck or work in vain (expert settlement does not verify five steps, handover marker hangs permanently, escalate rolls back concurrent settlement, concurrent dispatch orphan session, `{ok:false}` shows success)
3. Inconsistent caliber (version single source, enumeration, parallel words, Chinese subtitle name, `/\s/` clerical error)
4. Three things not to fix (downgrade rules, clock jitter contract, repair manuscript threshold) explained truthfully

## 2. Verification

- Local: `npm test` → **1513 Example passed / 0 failed / 0 Cancel**, exit=0 (Node v26.9.0).
- CI: tag `v3.2.7` triggers Build(22/26) → Test(22/26) → Release all green.
- GitHub Release：`https://github.com/abbaababa/dsh-workplan/releases/tag/v3.2.7`
  - Asset `dsh-workplan-3.2.7.tgz`, 2,090,002 bytes, sha256 `c7dda81de9731aa10165074e188b912cb2993867c4ce854cce8c2287a762a3a8`
- npm: `dsh-workplan@3.2.7` (latest), tarball sha1 `24b98b3e458d38d6f860ffca9fe2880be64929eb`, 163 files, with provenance.
- index source: `https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/18582`

## 3. upgrade

profile is a local link (`link:/Users/open/Documents/Stocks/plugins/dsh-workplan`); **a DSH restart is required for it to take effect**:

```bash
# After restarting, confirm version in the panel or tool results
# Expected: 3.2.7
```

Fallback switch:
- `DSH_WORKPLAN_MIN_COMPLEX_DELEGATE_MEMBERS=8` restore the old minimum number of people
- `DSH_WORKPLAN_DELEGATE_STALL_SECONDS=120` Restore the old death sentence threshold
- `DSH_WORKPLAN_LEADER_PRE_REGISTER=0` Off person in charge pre-registers (expert returns to phase-0 evaluation round)

# dsh-workplan 3.2.5 release Description (2026-11-24)

> This version is a one-time merge release** of **3.2.3 + 3.2.4 + 3.2.5. 3.2.3 and 3.2.4 have never been submitted or published separately (the remote tag ends at `v3.2.2`, npm `latest` is `3.2.2`), and their changes only exist in the form of uncommitted workspace, which cannot be disassembled and reconstructed without making up history; according to the user's decision, all content is ended with **3.2.5** A version number release, the following content of 3.2.3/3.2.4 is retained in CHANGELOG as a development record.

## a word

**Introspection on the hard red line of "subtask zero loss of attention" token**: Only delete verbatim repetitions, dead code, and interface/disk content that cannot be seen by the model; all deletions that are unique information (recent conversation background, pending brother goals) are rolled back, and 4 new cases are added to guard test to prevent recurrence in the future.

## Red line: Zero loss of attention (the most important change in this version)

- Used to infer "self-contained task" to omit the entire 1,200-word recent conversation background (−1,191 words/book) - **rolled back**. Reason: "it" is not written in task, which does not mean that the user has not changed the requirements above; the only information Delete is the loss of attention.
- The 60-word target of pending brothers (≈−64 words/piece) was omitted - **rolled back**. Reason: The goal determines whether the executor should wait for it and whether the same batch of inputs will be collected repeatedly.
- Only one copy of the repeated 66-word "Self-Check Before Submission" is kept (word-for-word repetition does not increase constraints), but a **19-word** short reminder is added after the result template (the short-term effect of retaining the "before submission" position is only 30% of the cost of the original copy).
- phase-1 no longer receives outdated process instructions from phase-0 (which directly contradicts the "first three steps have been completed, do not redo" in the continuation block); the fact that "has been completed" is still retained by the continuation block.
- Added `tests/attention-red-line.test.ts` (4 examples): the background is still injection, the pending target is still visible, there is only 1 copy of the self-check sentence and there is a reminder at the submission location, phase-1 does not have phase-0 obsolete instructions. Any future "province token" changes that touch these four items will immediately fail.

## Save token (three categories that only delete but do not lose information)

| Change | What to save | Why is it not considered loss of attention? |
|---|---|---|
| `dsh_workplan_update` Delete has two disabled parameters (`extendMs`, `criterionApproval`) | Root tool surface 10,098 → **9,622 characters** (−476/request) | In production, the criterion v2 is constant Off, and these two parameters are never reachable; what is deleted is the "description destined to be rejected" |
| Planner failed retry manuscript plus 24,000 word limit | The upper limit of verification is 60,000 characters. At worst, you will have to pay about 60,000 less input characters each time. | When the limit was exceeded, the "Complete Rules + Error List" was changed to the "Complete Rules + Error List", with more than one rule; the manuscript was still short and fixed when it was normal. |
| DeleteDuplicate self-examination copy | −67 characters/book; add 19 characters and add −48 after reminder | The same sentence appears twice verbatim; the reserved sentence is next to the specification, and the reminder sentence is in the submission position |
| phase-1 removes phase-0 residue | −115 characters/book | Completed preparation instructions, not task information; contradictory sentences Delete improve focus |
| Measurement script rewritten to measure by true visible surface | — | The old script counted the 3 tool that the root cannot see into baseline, and missed the 3 real injected ones. How much distortion has been "saved" in the past |

## Huge savings from 3.2.3 / 3.2.4 (first shipped with this version of release)

- The planner requests to dismantle system/user: static methodology into system, byte-level stability across retry, and upstream prefix cache can be hit.
- The size of plan message and result message JSON is moved into `source.durable`: the visible text no longer contains the 22KB plan JSON, and the result message is pressed into one line with ≤500 words.
- Five-step method continuation version 2,662 → 1,323 characters; person in charge task brief 11,119 → 8,676; experttask brief 5,006 → 3,678; 14 tool schema behavioral long text 22,621 → 16,124 (required/enumeration/threshold/error code All reserved). The above is the sample caliber of 3.2.3 at that time, and it cannot be directly compared with the new fixture number of 3.2.5 in the "Verification" section of this document.
- F11 department summary `sources` Just write the name of expert, and the result sentence will be automatically completed by the platform from the member settlement bank (each settlement saves about 1,000 characters of output).
- The maximum total number of all planexpert `MAX_TOTAL_EXPERTS_PER_PLAN` (default 40) and the single phaseplan exemption avoid unbounded rounds of 15×25=375 people.

## Verify

- `npm run build` (including `tsc`) passes.
- `npm test`: **1514 cases, pass=1513 / fail=0 / canceled=0 / todo=1, exit=0** (including `tests/attention-red-line.test.ts` red line gatekeeping 4 cases).
- CI: tag runs `45334519374`, Build/Test (Node 22 and 26) and Release all succeed.
- Final state measurement (number of characters not bill token): root tool surface 9,622; person in charge task brief 12,797; phase-1 continuation 11,524; experttask brief 4,813; PROMPT_SECTION 3,663; planner 5,757; weighted sample 107,092.
- version unifies 3.2.5: `package.json`, `package-lock.json` (two places), `PLUGIN_VERSION`, `meta.version`, three copies of README, `tests/fixtures/tool-surface.json`.

## upgrade

```bash
dsh plugin --profile web add dsh-workplan@3.2.5
```

Already running DSH will not automatically load new code: please manually restart DSH (or disable enable in plugin management). After restarting, calling `dsh_workplan_status` in the new session should be called `v3.2.5` in Show.

## Privacy and write scope (unchanged)

- `~/.dsh/workplan/journal/`, `~/.dsh/workplan/lessons.jsonl`, and `~/.dsh/workplan/notices.jsonl` (locations can be changed via environment variables; 0o600 files / 0o700 directories; writing symbolic links is denied).
- `reports/` in the working directory: `wp-start-evidence-<planId>-<subtask>.md` (written by plugin himself) and `wp-settlement-<planId>-<subtask>.json` (task brief requires the settlement backup written by the model, which is used for settlement when messages are lost). Exclude `reports/` in `.gitignore` without any need.

## releaseevidence (2026-11-24 backfill)

- release commit: `226b3679a091ed7b914481b0c192aca76a75917d` (the tag object `d59d7f965c6050919e7a6a0a3fd0c5dc1b7fcb48` points to this commit)
- Git tag：`v3.2.5`
- Build fingerprint: `f50f5d236f84fb66` (`cat lib/host.js lib/runtime.js lib/plan.js lib/watchdog.js | shasum -a 256 | cut -c1-16`; two consecutive `npm run build` results are consistent)
- GitHub Release：`https://github.com/abbaababa/dsh-workplan/releases/tag/v3.2.5`
  - Artifact `dsh-workplan-3.2.5.tgz`: 2,062,293 bytes, sha256 `71166781dbdf7092a5944cf22bddbfd31a20219f38f282707b3b18655d705f9b` (`gh release download` download and review consistent)
- npm: `dsh-workplan@3.2.5`, `dist-tags.latest = 3.2.5` (2026-11-24T05:41:26Z), tarball `https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-3.2.5.tgz`，sha1 `9ac73385772c4814e3e5616cbc3f59ef586b84b5`, 161 files / 2,062,293 bytes (download and review consistent); provenance Transparent log `https://search.sigstore.dev/?logIndex=4070239801`
- CI: tag runs `45334519374`, Build (22/26), Test (22/26), and Release with all success (the first run of `45333607979` failed due to the nesting problem of the sub-test of Node 22, and it turned green after repairing and submitting `226b367`)
- index source: `https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/18401`（tarball points to v3.2.5; describes tool number 11→14)

# dsh-workplan v2.2.6 External release instructions (T3 · 2026-11-09)

- tag v2.1.5 / commit 6ed12d3)
- All figures and facts in this article refer back to the existing archive evidence, and no new figures have been created; for a list of citations, see the "evidence Reference Table" at the end of the article.
- Purpose: §1 is for directly pasting the text of the GitHub Release page; §2 is for index source (awesome-dsh-plugin) PR and tarball updates; §3 is for self-test records.
- This document only describes "ready release content" and does not state whether the release action has occurred; release execution and status are produced by T4/T5/T6/T7.

---

## 1. GitHub Release text (tag: v2.2.6)

# dsh-workplan v2.2.6 — Three fixes: playback closed loop, demand serialization, decomposition progress visible

**This version contains three fixes**. The changes to All are traceable to the anchor point marker (`[2.2.6]` marker src 12 places ↔ lib 12 places one-to-one correspondence), and the merged state is unified with regression (**666/666** passed).

## 1. D-1: restart playback discards the manually modified closure field (originally 1.7.0, not introduced by 2.2.5)

Durable's `workplan-update` carries closure since 1.11.0, but the playback patch of `reconstructFromSession` never passes it to `applyStatus`: when the line stops at escalated, the change of `status=done` is rejected by "illegal closed-loop migration escalated→done", the entire update is swallowed by the naked catch, and the "waiting for instructions" line is permanently stuck after restarting. This version adds `closure: update.closure`, and changes the naked catch to `console.warn` to leave traces (fail-closed instead of fail-silent).

Red-green verification: Remove the repair and run the full amount → Exactly 1 out of 651 items failed (failure point = the judgment chain escalated→instructed→done→reported must be played back in full); restore the repair → 651/651 passed.

## 2. Cross-department demand placement change `[object Object]` (handoff serialization)

- **Phenomenon**: The cross-department requirements proposed by subagent in the form of objects are implicitly `String(object)` and converted into literals `[object Object]` when entering the database, and the department information is also lost (Empirical evidence: The four requirements T1–T4 of the main plan wp-db6de2f0 are all `request="[object Object]", department:null`).
- `mergeHandoffsFromNeeds` / `readEvidenceOptions`, `src/runtime.ts` escalate).
- **Fix**: All is changed to object-aware controlled serialization - the object requirement is placed as "department: requirement (purpose)" readable text + legal department key; the nested/circular reference is circular reference safe, undefined safe controlled JSON; the string path remains unchanged verbatim; historical damage records are loaded without errors, and the inventory is not rewritten field by field.
- **Verification**: Special project regression **10/10** (the original text of the object is consistent / nesting is controlled JSON / circular reference does not throw errors / history records are not rewritten / idempotent / full link); bad mode `String(item?? '')` **0 hits** in src and lib.

## 3. Zero prompts on the interface during task automatic decomposition (progress visibility)

- **Phenomenon**: During the tens of seconds to minutes that the task is automatically decomposed, the interface becomes unresponsive, and it is difficult to tell whether it is "working", "in retry" or "stuck". Forensic judgment: The entire decomposition process is plugin zero `session.append`, zero `records.set` - the 4-second polling and "arranging" words in the sidebar already exist, but the data has never been received (breakpoint layer = not sent, plugin layer).
- **Fix** (zero new component, zero new routing, zero push mechanism):
  1. **In progress**: Enter the decomposition and write the placeholder progress card first. "Arranging" + "Generating task decomposition..." will appear in the sidebar within 4 seconds of polling;
  2. **Retrying**: Each time retry fails, the card appends "Nth attempt failed (reason code): true reason; retry (about X seconds later), (N+1)/3 time", the chat notification can have up to 2 messages per round** (the third failure will directly lead to downgrade);
  3. **Failure with true cause**: Downgrade banner for all 3 failures, the true cause chain is truncated to ≤120 characters, and the error code (such as `ECONNREFUSED`) is retained as it is;
  4. **Waiting for info**: Clarify scene logo no longer echoes the original key name `clarify` (zh"Waiting for info"/en "Waiting for info");
  5. **User abort**: completely silent, no false "in progress" will be left, and no final progress will be lost.
- **Verification**: Special regression **5/5** (jitter retry copywriting / notification frequency hard rules / aborted silence / true cause truncation / vocabulary key); retry semantic zero change (`onProgress` read-only observation point).

## Merged state unified regression (overall decision GO, product-level failure items = 0)

- Product consistency: double-check hash before and after construction 15/15 + root client.js consistent; `npm run check` exit 0;
- Full kit **666/666** (= 661 + 5, exact count);
- Existing guards and bidirectional regression do not fall back: guard 6/6, jitter positive example 8/8 assertion, AUTH counterexample 4/4, cause chain 3/3, Cancel propagation 3/3, true fault counterexample 7/7 (1564–1678ms, in-band with the same magnitude as baseline 1.454s).

## Boundaries and known matters (registered truthfully, not packaged)

- The **production environment retest** of the two double defect repairs will be executed after the user restarts (four states: in progress/retrying/failure with true cause/information in progress); whether the chat notification can be displayed on the screen immediately during the decomposition waiting period belongs to the host running state behavior (H-1), and the sidebar card (4-second polling) is a guaranteed channel.
- The original text of the four historical damage records of wp-db6de2f0 has been extracted from the sub-session log and is **recoverable**; the existing data remains unchanged.
- **D-3 is not fixed in this version** (only memory and restart will be saved in the middle of the round and the current plan status will be lost): It belongs to the round life cycle transformation, and it is recommended that special processing be done in the next version; Mitigation: Do not restart immediately after important nodes.
- Three in-depth improvements on the host side (cause transparent transmission, maxRetries configurable, and direct streaming retry coverage) have been implemented with the release of host; the plugin side has been forward compatible and is not dependency.
- The complete list of changes between 2.1.5 → 2.2.6 can be found in [CHANGELOG.md](CHANGELOG.md).

## install

```bash
npm install dsh-workplan@2.2.6
```

---

## 2. index source registration content

index source mechanism (follow the existing conclusion): upstreamindexrepository `awesome-dsh-plugin`, file `data/plugins/abbaababa__dsh-workplan.yml`, contains only 7 keys, no version/sha256 field, version is generated by `tarball` URL Implicit; the npm package of the upstream catalog is generated regularly from the repository by the upstream CI. Submitting a PR does not mean that the npm package is updated immediately.

### 2.1 tarball line update (only 1 line is changed this time)

Old value:

```yaml
tarball: https://github.com/abbaababa/dsh-workplan/releases/download/v2.1.5/dsh-workplan-2.1.5.tgz
```

New value (version number is consistent with the frozen value):

```yaml
tarball: https://github.com/abbaababa/dsh-workplan/releases/download/v2.2.6/dsh-workplan-2.2.6.tgz
```

### 2.2 PR title and body template

Title:

```text
Update abbaababa__dsh-workplan to v2.2.6
```

Text:

```markdown
Bump dsh-workplan tarball from v2.1.5 to v2.2.6.

Release: https://github.com/abbaababa/dsh-workplan/releases/tag/v2.2.6
Highlights: replay keeps manual-adjudication closure across restart; cross-department handoff needs serialize as readable text instead of "[object Object]" (department key preserved); progress visibility during automatic task planning (planning card via 4s sidebar poll, retry notices with real cause chain, capped at 2 per round, "Waiting for info" badge).
No breaking changes.
Tests: 666/666 passing (`npm test`).
```

### 2.3 versionShort description (zh/en, for catalog and display purposes)

- zh: Three repairs: Manual modification of judgments will no longer be lost after restarting (closure replay); cross-department demand placement no longer changes `[object Object]` (readable text + department key, historical records are not rewritten); there is progress on the interface during the automatic decomposition of task (4 seconds inner column progress card, retry with true cause and at most 2 in each round) Notice, clarification logo Show "Waiting for information"). Merged state regression 666/666.
- en: Three fixes: manual-adjudication closure survives restart replay; handoff needs serialize as readable "department: need (purpose)" text with the department key preserved instead of "[object Object]" (legacy broken records load untouched); progress visibility during automatic task planning (planning card via 4s sidebar poll, retry notices with real cause chain capped at 2 per round, "Waiting for info" badge). Merged-state suite 666/666.

---

## 3. Self-inspection records (A1–A3)

- **A1 version number is consistent**: All version numbers in this article are **2.2.6** (tag v2.2.6 / npm install dsh-workplan@2.2.6 / tarball URL v2.2.6), which is consistent with the T2 frozen value; compare benchmark 2.1.5 and also with The three control records of T2 were consistent. Self-test command: `grep -n "2\.2\.6\|2\.1\.5" docs/release-records/release-notes-2.2.6-T3.md` (see the T3 report for the results).
- **A2 numbers can refer back to, not newly created**: 651 (D-1 red and green), 10/10 (serialization special), 5/5 (visibility special), 666/666, 15/15, 6/6, 8/8, 4/4, 3/3, 7/7, 1564–1678ms, 1.454s, ≤120 characters, at most 2 items, 4 Second polling, 300s window, 12 marker, four historical records - see the table below for source items.
- **A3 has no unverified closing statements**: The full text does not contain any closing words (such as declaring that the release action has been completed, declaring that the finished product is finalized); the release action status is explicitly transferred to T4–T7; the production environment re-inspection is clearly written as "to be executed by the user".

### evidence anaphora table

| Figures/Facts in the text | Source |
|---|---|
| 2.2.6 frozen / 2.1.5 releasebenchmark / 6ed12d3 / 12 places marker / 666 pending release range | `docs/release-records/version-freeze-20261109-T2.md` §1–§4 |
| D-1 651 red/green/closure patch/console.warn | CHANGELOG.md 2.2.6 entry (existing, used in this version); tests/runtime-replay.test.ts |
| `[object Object]` phenomenon / W1–W4 points / wp-db6de2f0 four / recoverable conclusions | `_t1_dualdefect_rootcause_20261108/root-cause-and-boundary-report.md` §2.2/§2.3/§2.5 |
| Serialization repair points and modifications / 10/10 / `String(item?? '')` 0 hits / `[2.2.6][T4]` anchor point | `_t4_need_serialization_fix/fix-report.md` §2/§4 |
| Visibility four-state copy / Frequency ≤2 items / ≤120 truncation / P-9 clarify / Zero new component / 4 seconds polling / 300s window / retry semantic zero change | `_t5_visibility_impl_20261108/implementation-notes.md` §1/§2/§3 |
| 666/666 / 15/15 hash / guard 6/6 / jitter 8/8 / AUTH 4/4 / cause 3/3 / Cancel 3/3 / true fault 7/7 / 1564–1678ms / baseline 1.454s / bias disclosure | `_t6_dualfix_regression_20261108/T6_dual-fix-regression-test-report.md` §1/§4/§5/§6 |
| Four states of biological environment retest / H-1 / Channel A guarantee / host three items H2 | `_t7_closure_20261108/Case closure instructions and transfer list.md` §4/§2 |
| index source mechanism (awesome-dsh-plugin/7-key YAML/tarball implicit version/CI timing) | `_t11_release_20261102/index_entry_v1.11.0.md` (existing mechanism conclusion, mechanism remains unchanged) |

### Legacy prompts (handover, non-blocking copywriting freeze)

- The three historical entries of CHANGELOG.md contain the absolute path of the local user directory (T2 sensitive preliminary screening found an item near:138/:180/:2233), which is an existing entry. Whether it is submitted for rewriting with release is determined by main agent/T4; this T3 new copy does not introduce any local absolute path.
- The GitHub Release asset name `dsh-workplan-2.2.6.tgz` is a conventional value derived according to the existing tarball naming convention (v1.11.0 isomorphism). The actual asset name is subject to T4 release script/T5 upload.

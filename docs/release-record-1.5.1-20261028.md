# dsh-workplan 1.5.1 release records (release completed; including pre-release baseline, failed branch and rollback)

- Record writing: T9 post-release verification and traces (technical documentation engineer), 2026-10-28 22:43–22:46 +08:00
- Record object: `dsh-workplan` 1.5.1, submit `fbe467b`, tag `v1.5.1`
- Status in one sentence: **release has been exposed to the outside world and verified** - the remote `main` and tag `v1.5.1` have been updated, npm `1.5.1`
  Has been release and is `dist-tags.latest`. §0 is the actual measurement result backfilled after release; starting from §1, the baselinesnapshot and plan before release are retained.
- All "actual measurements" in this article refer to the commands run by the author of this record personally (§0 is main agent on 2026-10-28 22:46–22:50 +08:00
  Actual measurement); any citation of other people's conclusions should be marked with source and availability (see §8).

## 0. Actual release results (2026-10-28 22:46–22:50 +08:00 actual measurement, backfilled after release)

| # | steps | Actual measurement results |
|---|---|---|
| 1 | `git push origin refs/heads/main:refs/heads/main` | exit 0, `db74d44..fbe467b main -> main` (fast forward) |
| 2 | `git push origin refs/tags/v1.5.1:refs/tags/v1.5.1` | exit 0，`* [new tag]  v1.5.1 -> v1.5.1` |
| 3 | `git ls-remote origin` (independent network query review) | `refs/heads/main` = `fbe467b4a632a41a2b341c090e8231071b76b26e`；`refs/tags/v1.5.1` = `120dc2cb60f6380ff624d08bbc1e3cebc753b325`，`^{}` = `fbe467b4a632…`；`rev-list --left-right --count origin/main...HEAD` = `0 0` |
| 4 | `git worktree add --detach /tmp/dsh-wp-publish-1.5.1 v1.5.1` | Clean snapshot (`git status --porcelain` is empty), `package.json` = `dsh-workplan 1.5.1`, no `private` key, `publishConfig = {"access":"public"}` |
| 5 | File-by-file comparison within snapshots (to prevent "what is sent is not the tag content") | The `git hash-object` and `git ls-tree -r v1.5.1` of the 22 files in tar are the same one by one: `checked 22 / mismatch 0`, no extra files (the other 44 repository files are correctly excluded according to the `files` whitelist) |
| 6 | `npm publish --ignore-scripts` | exit 0, `+ dsh-workplan@1.5.1`; `shasum a6f35bd1b3d2630e3a2cf9e9555b58e51b20eaba`; `integrity sha512-AmpYMx55...f0pEwUYOlgdqw==`; 22 files / 250.6 kB / unpack 843.5 kB |
| 7 | Propagation wait + direct review (`curl`, `Cache-Control: no-cache`) | 22:48:58 HTTP 404 → 22:49:20 HTTP 404 → 22:49:41 **HTTP 200**；`time['1.5.1']` = `2026-10-28T14:49:36.697Z`（22:49:36 +08:00） |
| 8 | `dist-tags` / `versions` | `latest = 1.5.1`；versions = `0.0.0-stage, 1.4.3, 1.5.0, 1.5.1` |
| 9 | Download release tgz and verify | Local `shasum` = `a6f35bd1...` (consistent with registry `dist.shasum`); 22 files; `package.json` = 1.5.1; `lib/host.js` with `version: '1.5.1'` |
| 10 | Review of the order of sections within the product | `src/client.ts`: `h(PlanOverview` at line 1769, `h(Guide` at line 1775; after compilation `client.js`: `PlanOverview@88070 < Guide@88366` → **New order** |
| 11 | Consumer install verification | Empty directory `npm i dsh-workplan@1.5.1 --prefer-online` → exit 0, install to 1.5.1, `client.js` 138 195 bytes |

**Conclusion**: Both channels are in the final state, and there is no semi-state of "the remote end has a tag but npm does not". §4 (not release reason),
§5 (release step), §6 (failure branch and rollback) are retained as historical records and rollback basis, and no longer represent the current status.

**Two pitfalls that will only be exposed in this step (tested)**:
1. **npm metadata cache**: 22:50:04 First time `npm i dsh-workplan@1.5.1` returns `ETARGET No matching version`,
   After adding `--prefer-online`, the same command is successful - the client has cached the package before release, not that the package has not been sent.
2. **tar mtime affects `shasum`**: The same content is packaged in the original working tree and `shasum` is `ecb39f0...`, in clean
   The `git worktree` snapshot is `a6f35bd1...`; the blob hashes of the 22 files are the same one by one. What is actually released is the clean snapshot.
   Therefore, `a6f35bd1...` / `sha512-AmpYMx55...` shall prevail.

## 1. Facts baseline (snapshot before release, measured on 2026-10-28 22:42–22:43 +08:00 / 14:42–14:43 UTC)

| item | Actual value | Judgment |
|---|---|---|
| working directory | `/Users/open/Documents/Stocks/plugins/dsh-workplan` | — |
| local HEAD | `fbe467b4a632a41a2b341c090e8231071b76b26e` | Ready |
| Submission time/author | `2026-10-28T22:27:53+08:00` / `abbaababa <abbaababa@users.noreply.github.com>` | — |
| local tag | `v1.5.1` (annotated, taggerdate `2026-10-28T22:28:51+08:00`, dereference = `fbe467b`) | Ready |
| branchstatus | `## main...origin/main [ahead 1]`, the working tree is clean | Local leads by 1 submission |
| Remote `refs/heads/main` | `db74d44785c2359609906396932013348022152f` (commit of 1.5.0) | Not updated |
| Remote `refs/tags/v1.5.1` | Does not exist (`git ls-remote` has no such line) | Not pushed |
| Remote `refs/tags/v1.5.0` | `d409ea92ab45ba8eac8bfc24160cef8d1c1c3804` | Control: Remote tag channel available |
| npm `dsh-workplan` latest | `1.5.0` | Notrelease |
| npm `dsh-workplan@1.5.1` | `E404 No match found for version 1.5.1` | Notrelease |
| registry direct connection `/dsh-workplan/1.5.1` | `HTTP 404` | Exclude client cache |
| registry already has version | `0.0.0-stage`, `1.4.3`, `1.5.0` | None 1.5.1 |
| registry `time.modified` | `2026-10-28T07:15:19.890Z`（= 15:15:19 +08:00） | The package has not been written during this session |
| toolversion | npm `12.0.2`，node `v26.9.0` | — |

**Conclusion**: This is a "submitted, tagged, not pushed, not yet" state, and there is no half-state that needs to be cleaned up.
(There is no such inconsistency as "the remote end has a tag but npm does not").

## 2. Product (what to send) and verification value

Packed on clean `v1.5.1` snapshot, 22 files, `size` 250 615 bytes, `unpackedSize` 843 535 bytes.

| Check type | value |
|---|---|
| npm `shasum`（SHA-1） | `ecb39f063f9aa5e5a7e318d4331a4c130876b47b` |
| `.tgz` whole file SHA-256 | `80f3cba730a1692c10efa8e8cb7d75b28dce41bcfd50554168279ac190279503` |
| npm `integrity`（SHA-512 SRI） | `sha512-kMpFNuP+vSJj7TmIjShxI1b5G0iEmpYBa6nuuHHd3+V+HU16vl1E6JIh1exz5BFa4XF2JZuD58Gf9ihqWD6VCQ==` |

**Proof of "product = tag content"** (not inference, but file-by-file comparison):

- `git diff v1.5.1 --.` is empty;
- Unpacked `git archive v1.5.1` to the 22 files listed in `/tmp/t9tag`; compare `npm pack --dry-run --json`
  Compare SHA-256 one by one: `checked 22 mismatch 0`.
- Therefore, the tag is the product itself to be released, without version drift.

**Why package from tag instead of from working tree**: `CHANGELOG.md` is in the `files` whitelist of `package.json`,
Backfill changes to this article will change tgz's shasum. So the release action must be done on a clean `v1.5.1` snapshot (§5),
Otherwise, the verification value will be invalid and the verification will not be correct after release.

**Counterexample (actual measurement, 2026-10-28 22:46)**: Repackage on the **working tree** containing this CHANGELOG backfill,
Got `shasum` = `45161555ed3f7550557ed7b1248733918f2aa25d`, `size` 251 749 B (still 22 files).
In other words, as long as the same code has this documentation, the fingerprint will change - if from this tree release, §6's `dist.integrity`
The verification will inevitably fail. This is the direct reason why §5 requires `git worktree add... v1.5.1`.

## 3. The actual route taken this time is branch

| branch | content | Have you passed this time? |
|---|---|---|
| A Normal dual channel release | `git push` commits and tags → `npm publish` → external verification after publishing | **Not executed** (requires credentials, see §4) |
| B git channel only | Only push tags, npm marked as "not applicable" | **Not applicable**: `dsh-workplan` is already a public package (1.4.3, 1.5.0 are both on npm), the channel exists and should be updated |
| C alternative delivery (offline tgz) | Use `git archive v1.5.1` to rebuild tgz and distribute it directly | **Only complete preparations**: can be reconstructed from tag, the check value has been solidified (§2); but tgz has not been handed over to any external user yet |
| D Stop at "Ready before publishing" | Fact solidification + one-time action left to main agent | **actually stays here** (this record is a product of D) |

The reason why C cannot be counted as "alternative delivery this time": the final deliverable requires the existence of npm 1.5.1 version on the distribution channel (** or the channel is clearly recorded
Not applicable and reasons **)", and this channel both exists and is applicable, but it is not yet release. Therefore, C is just a cover-up and cannot replace A.

## 4. Why does it stop at "Not ready release" before publishing (history record; 2026-10-28 22:46–22:49 release completed, see §0)

1. **permission boundary**: `npm publish` is an external write operation with write credentials; subagent permission that performs this subtask is limited to
   "Verifiable read-only verification", cannot perform write operations with credentials.
2. **Irreversibility**: Once the npm version number is release, it cannot be reused; if it is sent incorrectly, it can only be `npm deprecate` or subject to policy restrictions.
   `npm unpublish` cleanup is a "one-time irreversible action" and must be executed by main agent with credentials.
3. **Sequence Constraint**: You must first confirm "product = tag" (measured, §2) before pushing with release; otherwise it is easy to occur
   The semi-state release of "the remote end has tags but not npm" is the most difficult state to deal with.
4. **Current status does not require emergency repair**: npm side 1.5.1 does not exist at all (404), and there is no error release that needs to be corrected immediately.

Provable credential-side precondition (read-only probe): `npm whoami` → **exit 0** (this machine npm is logged in; username is not recorded).
The remote SSH is read-only and reachable (`git ls-remote` is successful); **Remote write permission is not verified** (this subtask did not attempt a write operation).

## 5. Step release (completed on 2026-10-28 22:46–22:49, the results are shown in §0; keep this section for review and rollback comparison)

Recommended order: Submit this documentation backfill first → push main → push tag → **from v1.5.1 snapshotrelease**.
There is only one key rule: `npm publish` must be run on a clean `v1.5.1` snapshot to avoid entering the documentation that was backfilled after publishing.
tgz by 1.5.1. Actual measurement supplement: the `shasum` obtained from the clean snapshot package is `a6f35bd1...`, while the original working tree package is
`ecb39f0...`, the difference only comes from the mtime recorded by tar, the contents of the 22 files are the same byte by byte (see pitfall 2 of §0).

```bash
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
# 1) Submit this release record backfill (pure documentation, does not touch lib/ client.js, CI's "Build Product Not Expired" check is not affected)
git add CHANGELOG.md docs/release-record-1.5.1-20261028.md
git commit -m "docs: record the 1.5.1 release state, checksums and rollback"

# 2) Push submission and tag (the tag points to fbe467b and will not be moved due to the documentation submission in step 1)
git push origin main
git push origin v1.5.1

# 3) release on a clean tag snapshot (to avoid backfilling documentation into the tgz of 1.5.1)
git worktree add /tmp/publish-1.5.1 v1.5.1
cd /tmp/publish-1.5.1
npm publish --access public

# 4) Finishing
cd /Users/open/Documents/Stocks/plugins/dsh-workplan
git worktree remove /tmp/publish-1.5.1
```

Optional (safer): Run a dry run before publishing to confirm that the packaging list and check value are still `ecb39f0...`:

```bash
cd /tmp/publish-1.5.1 && npm pack --dry-run --json | grep -m1 shasum
```

Note: There is no `prepare` / `prepublishOnly` script in `package.json` (only `clean`/`build`/`check`/`test`/
`verify`/`preview`), so this temporary worktree can release directly even without `node_modules`, without running `npm ci` first.

## 6. Post-release verification (external perspective, expected output hard-coded)

```bash
npm view dsh-workplan@1.5.1 version # Expect: 1.5.1
npm view dsh-workplan dist-tags --json # Expectation: {"latest":"1.5.1"}
npm view dsh-workplan@1.5.1 dist.integrity # Expectation: sha512-kMpFNuP+vSJj7...8Gf9ihqWD6VCQ==
npm view dsh-workplan@1.5.1 dist.tarball # Expectation:.../dsh-workplan-1.5.1.tgz
git ls-remote origin refs/tags/v1.5.1 # Expect: non-null (tag object SHA)
git ls-remote origin refs/heads/main # Expectation: Contains fbe467b or subsequent documentation commits
npm pack dsh-workplan@1.5.1 --dry-run # Expect: shasum ecb39f063f9aa5e5a7e318d4331a4c130876b47b
curl -s -o /dev/null -w '%{http_code}\n' https://registry.npmjs.org/dsh-workplan/1.5.1 # Expected: 200
```

Criterion: The eight All are considered "visible to the outside world" if they match; if any one does not match (especially `dist.integrity`), it will be processed as §7.

## 7. Failure branch and rollback

| phase | failure phenomenon | Dispose | Reversibility |
|---|---|---|---|
| Only local commits/tags | any subsequent suspension | `git tag -d v1.5.1` + `git reset --hard db74d44` (will lose `fbe467b`) | Fully reversible, no external effects |
| push rejected | `! [rejected] main -> main (non-fast-forward)` | First `git fetch origin`, look at `git log --oneline origin/main..HEAD`; **Disable force push to main** | Reversible |
| push successful, publish not done | The remote end has tag, npm None | First add release; if you decide not to send it, `git push origin:refs/tags/v1.5.1` delete the remote tag + `git revert fbe467b` | Reversible |
| publish 403 / OTP | `E403`、`need auth`、`one-time password` | `npm whoami` review; if 2FA is required, `npm publish --otp=<code>`; if token fails, `npm login` | version was not generated |
| publish report version already exists | `E409` / `EPUBLISHCONFLICT` | `npm view dsh-workplan@1.5.1` Confirm; if it already exists, **do not change the number and resend**, first check who sent it | No new version was generated |
| publish succeeds but latest is not pointed to | `dist-tags.latest` is still 1.5.0 | `npm dist-tag add dsh-workplan@1.5.1 latest` | Reversible |
| publish is successful but the check value does not match | `dist.integrity` ≠ above SRI | Stop immediately: It means that the release object is inconsistent with the tag; `npm deprecate` is the complete answer, and then reset according to the process. | Partially reversible |
| Already release and the user may have already been install | — | Preferred release 1.5.2 Correction + `npm deprecate dsh-workplan@1.5.1 "..."`; `npm unpublish dsh-workplan@1.5.1 --force` is restricted by npm official policy (time window, non-undoable when dependent) | Not fully revocable |

Code-side rollback (used when it has nothing to do with release): `.backups/pre-1.5.1-20261028-221343/` The next four files
(`package.json`, `package-lock.json`, `CHANGELOG.md`, `src/host.ts`), you must `npm run build` after rolling back.

## 8. Source and availability of evidence (explain item by item, do not confuse paraphrase and actual measurement)

- **T8 (external perspective verification, completed)**: The original text is complete in the context of this subtask, this record is §1's npm/registry/
  `ls-remote` All entries are consistent with it one by one, and I re-measured and reproduced it at 22:42–22:43:
  `npm view` → 1.5.0, `@1.5.1` → E404, registry direct connection 404, `versions` three items, `ls-remote` none v1.5.1,
  `main` = `db74d44`. The "Bypass cacheretry" and "`npm pack 1.5.0` control group success" recorded by T8 are not executed repeatedly.
  However, the conclusion has been independently supported by this 404 directly connected to the registry.
- **T7 (Pre-release preflight)**: The original text is not provided in the context of this subtask, only the summary (logging shasum `ecb39f0...`,
  sha256 `80f3cba...`, 22 files 250.6 kB, temporary directory deleted). **Processing method**: This time we repackaged the actual test,
  The three sets of values are completely consistent with the abstract, so they are quoted as "has been independently reproduced by this actual measurement" and are not marked as "cited from the original text of T7".
- **T5**: The original text is not provided in the context of this subtask, and **its logs are not verified**. Only its products can be reviewed indirectly:
  Submit 7 file changes of `fbe467b` (`git show --stat`), 7 identical version numbers (`package.json` 1.5.1),
  and the 99/99 test conclusion of `npm run verify` (documented in the `CHANGELOG.md` 1.5.1 "Verification" section).
- **My command for this actual run (original text and results, timestamp is 2026-10-28 +08:00)**:
  - `22:42:23` `git status --porcelain -b` → `## main...origin/main [ahead 1]` (clean)
  - `22:42:23` `git rev-parse HEAD` → `fbe467b4a632a41a2b341c090e8231071b76b26e`
  - `22:42:23` `git cat-file -t v1.5.1` → `tag`；`git rev-parse v1.5.1^{}` → `fbe467b…`
  - `22:42:23` `git ls-remote origin refs/tags/v1.5.1 refs/tags/v1.5.0 refs/heads/main`
    → Only `db74d44... refs/heads/main`, `d409ea9... refs/tags/v1.5.0`
  - `22:42:48` `npm view dsh-workplan version` → `1.5.0`
  - `22:42:48` `npm view dsh-workplan dist-tags --json` → `latest: 1.5.0`
  - `22:42:48` `npm view dsh-workplan@1.5.1 version` → `E404 No match found for version 1.5.1`
  - `22:43` `curl -o /dev/null -w '%{http_code}' https://registry.npmjs.org/dsh-workplan/1.5.1` → `404`
  - `22:43` `curl https://registry.npmjs.org/dsh-workplan` → `versions [0.0.0-stage, 1.4.3, 1.5.0]`，
    `modified 2026-10-28T07:15:19.890Z`
  - 250615 B / `shasum ecb39f0...` / `integrity sha512-kMpF...`
  - `22:43` `npm pack --pack-destination /tmp/t9pack` → sha1 `ecb39f0…`、sha256 `80f3cba…`
  - `22:43` `git archive v1.5.1` file-by-file comparison after unpacking → `checked 22 mismatch 0`
  - `22:43` `npm whoami` → exit 0 (logged in)
  - `22:43` `cat.github/workflows/verify.yml` → only `verify` job, **no publish job**,
    That is, release is a manual action and CI will not send it on behalf of you.
  - `22:45:07` `git status --porcelain` (after writing this article and backfilling with CHANGELOG) → ` M CHANGELOG.md`,
    `?? docs/release-record-1.5.1-20261028.md`
- Cleanup: `/tmp/t9pack`、`/tmp/t9tag`、`/tmp/t9tag.tar`、`/tmp/t9work` has been Delete (`ls -d /tmp/*t9*`
  No output); no `.tgz` is left in the warehouse (`git status` only displays the above two documentation changes).

## 9. Draft knowledge base entry (**not written, waiting for main agent’s decision**)

> Note: The following is a draft and no knowledge base writing interface has been called. Whether to include or merge into one article is decided by main agent.

### Draft 1 (Fact Page): release status of dsh-workplan 1.5.1

- Title: `dsh-workplan 1.5.1: published to GitHub (tag v1.5.1) and npm (latest)`
- Main points of the text: 1.5.1 is a patch version of "the positions of "step-by-step progress" and "read these three sentences first" in the Expand state plan card are swapped";
  Commit `fbe467b` (2026-10-28 22:27:53 +08:00) and annotated tag `v1.5.1` (22:28:51 +08:00);
  **2026-10-28 22:46–22:49 Completed release**: remote `main` = `fbe467b`, remote label `v1.5.1` has been built;
  npm `1.5.1` has been release(`time['1.5.1']` = `2026-10-28T14:49:36.697Z`), `dist-tags.latest` = `1.5.1`.
  The fingerprint of the finished product is shown in Draft 3 (subject to `a6f35bd1...`). The "unrelease" status before release only belongs to the historical snapshot (§1).

### Draft 2 (Decisions/Rules): release order vs. "clean snapshot" rule

- Title: `Release rule: publish from a clean version tag, never from a dirty tree`
- Main points of the text: `CHANGELOG.md` is in the `files` whitelist of `package.json`, and documentation backfill will change after any release
  `shasum` of tgz; therefore release must be executed on the clean snapshot obtained by `git worktree add... <tag>`,
  Submit documentation backfill after publishing. Sequence: commit backfill → push main → push tag → from tag release → external verification.
  Violation of this rule will result in "recorded check value ≠ published artifact", and the post-release verification will be mistakenly judged as a failure.

### Draft 3 (baseline value): 1.5.1 product fingerprint

- Title: `dsh-workplan@1.5.1 artifact fingerprints`
- Text highlights: 22 files / 250 615 B / unpacked 843 535 B.
  - **Actual release (clean `git worktree` snapshot, subject to registry `dist`)**: `shasum` (SHA-1)
    `a6f35bd1b3d2630e3a2cf9e9555b58e51b20eaba`；`integrity`
    `sha512-AmpYMx55Y0ea2tAc14C4V7t/Pxrho+9nZXZqxz7JtdPYvFRyxS+wzEIUCfATRgq5cogT22lTSf0pEwUYOlgdqw==`。
  - Original working tree packaging (the same 22 files, the content is the same byte by byte, only the tar mtime is different): `shasum ecb39f0...`,
    SHA-256 `80f3cba730a1692c10efa8e8cb7d75b28dce41bcfd50554168279ac190279503`。
  - Proof "artifact = tag content": `git hash-object` and `git ls-tree -r v1.5.1` of 22 files in tar
    Each one is the same (`checked 22 / mismatch 0`).

### Draft 4 (Experience): `npm unpublish` is not a reliable means of undoing

- Title: `npm rollback: deprecate first, unpublish is constrained`
- Main points of the text: Once version becomes release, priority is given to using `npm deprecate` to guide users; `npm unpublish --force` is subject to official policy
  Restrictions (cancellable time window, non-cancellable when there are package dependencies), and the check value written to the lockfile cannot be eliminated.
  The really reliable fix is "send 1.5.2 and deprecate 1.5.1".

## 10. To-do (give to main agent)

1. ~~Press §5 to execute `git push` + `npm publish`~~ → **Completed on 2026-10-28 22:46–22:49** (see §0 for the results).
2. ~~Press §6 to verify and backfill one by one~~ → Backfilled to §0 (including registry, tgz, consumer install three-way verification).
3. Still to be decided: whether the four drafts of §9 will be written into the knowledge base (this article has not been implemented and is a subsequent judgment of main agent).
4. Remaining optional actions: restart/reload DSH web profile and then Refresh page, visually confirm the order in the running instance
   (This time there is no service provided by release).

# Decision record: Keep v1.12.0-cc1 with the latest source code (2026-11-04)

## 1. Decision-making

| No. | decision making | Corresponding action | Definitely not to do it |
| --- | --- | --- | --- |
| 1 | Continue to fix department coverage recall in P0 order | First do P0-1 recall and reinforcement (vocabulary + ordered pair of words), then arrange P0-2 remaining anaphora analysis, P0-3 write protection, re-run MS2 20 items | Do not insert the remaining P0-2 and P0-3 in this round (cannot be completed within the 10-minute budget) |
| 2 | Keep the latest source code and the latest version | Retain tag `v1.12.0-cc1`, commit `6d4a386` and `6eda2cb`; retain `main` branch and current workspace changes | No tags, no undoing submissions, no rollbacks, no deletions, no rewriting of history |

## 2. Basis (all are read-only verifications and can be rerun)

Command and raw output (2026-11-04 13:59, directory `plugins/dsh-workplan`):

```
$ git tag -l 'v1.12.0*'
v1.12.0
v1.12.0-cc1
$ git tag -l -n1 'v1.12.0-cc1'
v1.12.0-cc1     Record release package sha256 manifest (G-15 / ALC-DEL)
$ git branch --contains 6d4a386
* main
$ git log --oneline -1 6eda2cb
6eda2cb Record release package sha256 manifest (G-15 / ALC-DEL)
$ git ls-remote --tags origin 'v1.12.0*'
7f4bf784...  refs/tags/v1.12.0
6f5bd88a...  refs/tags/v1.12.0^{}
6eda2cb9...  refs/tags/v1.12.0-cc1
```

Conclusion: The local and remote labels are consistent, both pointing to `6eda2cb`; `6d4a386` is on `main`. The reservation does not require any write operations, so no remote write commands are executed this round.

## 3. Impact

- External release caliber: `v1.12.0-cc1` is still the current external version identifier, and the description referencing it remains valid as the index source.
- Internal development: `main` continues to serve as the development mainline to host P0 fixes. Uncommitted changes are retained in workspace and do not block subsequent submissions.
- The next round of regression: take the current workspace (6 changed files + 2 new test files) as baseline, and any changes must not roll back these modifications.

## 4. Do not do anything in this round (leave it to the next round, not omit it)

1. P0-2 Remaining: Antecedent analysis of reference ("it/the one above").
2. P0-3: Evaluation carrier is write-protected.
3. MS2 All 20 reruns (you need to complete the above two items first, otherwise the rerun can only get intermediate conclusions).

## 5. Ambiguities that require user confirmation

- Does "Keep the latest source code" include Delete's old local branch or old version directory? Press "Don't Delete anything" to execute this round; if you need to clean up, please authorization alone.

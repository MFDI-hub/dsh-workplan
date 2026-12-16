# release record — 1.8.4 (2026-10-30)

> Each time release leaves a reviewable timeline: tag, commit, product hash, channel review command and output.

## Product identity

| item | value |
|---|---|
| version | 1.8.4 |
| commit | `0c8564c` (`Fix has ended shown while dispatch still running (1.8.4)`) |
| tag | `v1.8.4` |
| local products | `dsh-workplan-1.8.4.tgz`，590051 B |
| sha256 | `3b180810336030740560a8bfb249eb44b809a4fda608bc43ce28a7190e10af1b` |
| GitHub Release | https://github.com/abbaababa/dsh-workplan/releases/tag/v1.8.4 |
| npm | `dsh-workplan@1.8.4`，integrity `sha512-UnFQJPX76vgcx3dMe3/5x1BDTp22mrJd1cEndDP/wKiwOUDZBAu7V3rkACHs5nC6lwMwjixZ4Yx5qMDtVUEWbQ==` |

## Pre-release check (passed by All)

```
$ npm run check # tsc --noEmit, pass without output
$ npm test                      # ℹ tests 196  ℹ pass 196  ℹ fail 0
$ npm run build && git diff --exit-code -- lib client.js
REPRODUCIBLE: clean
```

## Channel re-inspection (actual output)

```
$ npm view dsh-workplan dist-tags --json
[ { "latest": "1.8.4" } ]

$ npm view dsh-workplan@1.8.4 version dist.tarball
version = '1.8.4'
dist.tarball = 'https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-1.8.4.tgz'

$ gh api repos/abbaababa/dsh-workplan/releases/tags/v1.8.4 \
    --jq '.tag_name, (.assets[] | {name, state, size})'
v1.8.4
{"content_type":"application/x-gtar","name":"dsh-workplan-1.8.4.tgz","size":590051,"state":"uploaded"}
```

**An item that has not been retested on this machine**: `curl -sIL` is directly connected to `release-assets.githubusercontent.com` on this machine
TLS handshake timeout (`http=000`), so "browser/package manager direct link download returns 200" can only be used when the network is reachable
Confirm on the machine. The asset status on the Release side has been certified as `uploaded` by GitHub API, and the size is consistent with the local artifact
（590051 B）。

## Effective method

`~/.dsh/profiles/web/node_modules/dsh-workplan` in the local profile is a soft link pointing to this warehouse.
Source code and `lib/`, `client.js` have been updated before release; ** Running `dsh web` (PID 27767, started at 18:42:45)
Still using the old module** loaded at startup, restart only takes effect once:

```bash
# First stop the current dsh web, and then use the same exact command to pull it up (it will interrupt the running session)
node /Users/open/.npm/_npx/bd325e168b7188a4/node_modules/.bin/dsh \
  --profile web --host 127.0.0.1 --port 3080 \
  --trusted-host openmacbook-pro-1.ts.net --no-open
```

## Offline re-inspection after release (recalculation using the real log of incident session)

```
$ T3_EXPAND=session-b83e4a75-225a-4e78-9bb2-d8cb90078278 \
  node docs/status-audit/t3-render_sidebar_state.mjs \
  ~/.dsh/sessions/--Users-open-Documents-Stocks--/session-b83e4a75-.../session.v4.jsonl.zstd
payload: {"phase":"ended","suspendedPhase":"blocked","inProgress":0,"violations":[]}
expanded: Step-by-step progress 11/15 Completed Overall progress 73% 0 In progress · 0 Not started yet 4 Stuck
badge: Ended, can continue running · Stuck
hint: Say "continue running this plan" to main agent, and it will continue from where it was blocked (completed runs will not be repeated) (can continue running 4 times)
```

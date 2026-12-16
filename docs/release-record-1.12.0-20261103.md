# dsh-workplan 1.12.0 release record (can be reviewed)

- Release time: 2026-11-03 10:00–10:17 (Asia/Shanghai)
- Releaser:main agent(abbaababa/npm open-dsh)
- version: **1.12.0** (10 declaration points are consistent, `verify_version.mjs` → `ALL_EQUAL=1.12.0`)

## 1. Submit and tag

| item | value |
|---|---|
| Submitted by release | `6f5bd88a990ead0b98a858277c535058985dd91f` |
| commit title | `Release 1.12.0: rebase T11 low-risk patches, acceptance IDs, auto-dispatch, collapsible step rows` |
| tag | `v1.12.0` (annotated, tag object `7f4bf784799170eeb182234af4dcedbc43677ed5`) |
| tag → submit | `git rev-list -n 1 v1.12.0` = `6f5bd88a990ead0b98a858277c535058985dd91f` (consistent) |
| far end | `main` has pushed `f5160ff..6f5bd88`; `git ls-remote --tags origin v1.12.0` returns `refs/tags/v1.12.0` |

Review command:

```bash
cd plugins/dsh-workplan
git rev-parse HEAD
git rev-list -n 1 v1.12.0
git ls-remote --tags origin v1.12.0
```

## 2. Clean clone gate (tag build, not native dirty tree)

In `/tmp/dsh-workplan-release-1.12.0`（`git clone --depth 1 --branch v1.12.0`) execute:

| command | result |
|---|---|
| `npm ci` | Exit 0 |
| `npm run check` | Exit 0 (`tsc -p tsconfig.json --noEmit`) |
| `npm test` | **tests 459 / pass 459 / fail 0**, exit 0 |
| `npm run build` | Exit 0 |
| `npm pack` | `dsh-workplan-1.12.0.tgz`，**983,635 B**，sha256 `ebda99d10eda30e73f7061d0c5ed22b2b428a7f05b3a838ede600477dcd3c54e` |

Package manifest 83 files; includes `lib/departments.js`, `lib/understanding.js`, `lib/replan.js`, `docs/release-notes-1.12.0.md` (5,444 B, including "10 declaration points"); `*.orig` / `*.rej` / `*.tgz` count is 0.

## 3. GitHub Release

- URL：https://github.com/abbaababa/dsh-workplan/releases/tag/v1.12.0
- Assets: `dsh-workplan-1.12.0.tgz`, state `uploaded`, **983,635 B**
- Asset digest (returned by GitHub API): `sha256:ebda99d10eda30e73f7061d0c5ed22b2b428a7f05b3a838ede600477dcd3c54e`
- Actual download review: `gh release download v1.12.0 --pattern 'dsh-workplan-1.12.0.tgz'` is successful, the disk is 983,635 B, `shasum -a 256` is completely consistent with the digest.
- Direct connection `curl https://github.com/.../download/...` returns `HTTP=000` (connection failure, not 404) on the local network; therefore, this article does not use curl 200 as evidence, instead use the above API state + actual download hash as evidence.

Review command:

```bash
gh api repos/abbaababa/dsh-workplan/releases/tags/v1.12.0 \
  --jq '{tag:.tag_name,assets:[.assets[]|{name,size,state,digest}]}'
```

## 4. npm

| item | value |
|---|---|
| `npm publish` | Success(`+dsh-workplan@1.12.0`) |
| `npm view dsh-workplan@latest version` | `1.12.0` |
| `npm view dsh-workplan@1.12.0 version` | `1.12.0` |
| tarball | `https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-1.12.0.tgz` |
| `dist.shasum` | `9be532629f357cc850e0b2fc6f3b8836daf2ac8d` |
| `dist.integrity` | `sha512-K12M8xrT19AjFA6lMy/2QvpiEC7fwVGebhBpdsZT4G/mf00MEvYQvsEtxyQXPbOIbNlZnBOA6RK+4kGHPhfS2Q==` |

install smoke test (`/tmp/dsh-wp-install-1.12`）：

```text
npm i dsh-workplan@1.12.0
installed 1.12.0
createHandoffTool appears 3 times in node_modules/dsh-workplan/lib/host.js
The package docs/release-notes-1.12.0.md contains "10 declaration points"
```

## 5. index source

- upstreamrepository: `awesome-dsh-plugin/awesome-dsh-plugin`
- Entry: `data/plugins/abbaababa__dsh-workplan.yml`, `tarball` changed to
  `https://github.com/abbaababa/dsh-workplan/releases/download/v1.12.0/dsh-workplan-1.12.0.tgz`
- PR：https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/11515
- Status: **OPEN / MERGEABLE**, diff is 1 new line + 1 line Delete (only tarball changed)
- Boundary: Merge is decided by upstream maintainer; after merge upstream CI (cron) rebuilds `dsh-plugin-catalog`, jsDelivr has cache. **You cannot write "index has taken effect" before merging. **

## 6. release decision (user reply)

| question | User selection | landing |
|---|---|---|
| Smart acceptance caliber | Fixed examples + code guardrails | release description is limited by "code-level guardrails + fixed samples" and does not claim the real model hit rate |
| Automatic dispatchdefault value | defaultOn (except plan mode) | `autoDispatch` default true; `autoDispatch:false` / `DSH_WORKPLAN_AUTO_DISPATCH=0` can be turned off |
| Screenshot red circle position | The lines of "step-by-step progress" | Consistent with implementation: defaultCollapse, click row or Enter/Space Expand |

## 7. Known limitations (not converted to revised)

- U-17: 28 of the 42 `present` defects have not been re-inspected one by one; D-01 / D-13 belongs to the high-risk patch range (the cascade repair of D-13 has been in 1.11.1).
- The understanding quality of the 20 tasks of the real model / department hit rate has not been run; 41/41 of T10 is the historical plan playback, which only proves that the old plan is not accidentally injured.
- The automatically distributed host is not drilled end-to-end separately (configuration parsing and plan messages are tested individually).
- The real browser click is not completed on the 3080 page with login status (component level 17/17 has passed).
- The current host process is still the old build of v1.11.1; restart DSH Web is required to load 1.12.0 (the plug-in is `link:` install, restart is enough, no need to re-install).
- The index PR was not merged and the catalog npm package was not rebuilt.

# 1.7.0 release record (2026-10-30)

Reviewable, one-time timeline. All values ​​come from the command output of release at that time, and the command can be rerun as is.

## version and submission

| item | value |
|---|---|
| version | `1.7.0` |
| Submit | `cb40b7a8e0af05378558fba15c629d7ffdc6f368`（`Release 1.7.0: collaboration contract, async dispatch, write guards`） |
| label | `v1.7.0`（annotated） |
| branch | `main` → `e36eeb9..cb40b7a` |
| CI | GitHub Actions `verify` on `cb40b7a` **success** |

## GitHub Release

| item | value |
|---|---|
| URL | https://github.com/abbaababa/dsh-workplan/releases/tag/v1.7.0 |
| Products | `dsh-workplan-1.7.0.tgz`, 311 709 bytes |
| Product sha256 | `85bdb32f4747bb8c13e5bb0d139b6b4c18b6487d07ef296d97c957a148e886df` |
| Availability | `curl -sIL` → **HTTP 200** |

## npm

| item | value |
|---|---|
| package | `dsh-workplan@1.7.0` (public, 24 files unpacked 1.0 MB) |
| dist-tags | `latest = 1.7.0`（`npm view dsh-workplan@latest version` → `1.7.0`） |
| shasum | `fa065c4fbdd53b97e91d7329192419139c28cad7` |
| integrity | `sha512-90e4AJ5WwbTFojqLCNdLN3ouuEBncJ5ORVskao2aDJRU4IN7fUwwwOwx9YY1vgUdnAGNudsI/21b4y09dgdAGg==` |
| tarball | https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-1.7.0.tgz |

## index source (dsh-plugin-catalog)

| item | value |
|---|---|
| upstream entry | `awesome-dsh-plugin/awesome-dsh-plugin` → `data/plugins/abbaababa__dsh-workplan.yml` |
| Change | `tarball:` changed from `v1.5.0/dsh-workplan-1.5.0.tgz` to `v1.7.0/dsh-workplan-1.7.0.tgz` |
| PR | https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/10528（fork branch `bump-dsh-workplan-1.7.0`, commit `dc2c49b`) |
| Status | **To be merged with upstream**; the npm release of catalog is triggered by upstream CI, this repository does not have permission |

Retest after merge (`s-maxage=43200`, CDN up to 12 hours):

```bash
npm view dsh-plugin-catalog@latest version
curl -s https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json | grep -o '"id":"dsh-workplan"' | head -1
```

## Local and remote consistency

```bash
git tag -l 'v1.7.0'                       # v1.7.0
git rev-parse v1.7.0^{commit}             # cb40b7a...
git status --short # Clean (except release records this submission)
npm test                                  # 180 pass / 0 fail
npm run check # passed
```

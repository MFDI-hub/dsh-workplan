# Release record — v1.10.6（2026-11-01）

This file is generated according to Section 6 of `RELEASING.md`: only record evidence that can be reviewed, without writing adjectives.

## 1. Source code and version

| Project | value |
|---|---|
| commit | `5cecb83b4e3c9b42107b2055f2b0825b4c2fb40a` |
| tag | `v1.10.6`（annotated，tag object `1414bb26975e6a5ac97265703488a25d607595c5`） |
| package.json version | `1.10.6` |
| package-lock.json version | `1.10.6`（root + `packages[""]`） |
| src/host.ts `meta.version` | `1.10.6` |
| CHANGELOG | `## 1.10.6 — 2026-11-01` |

## 2. Pre-release inspection

```text
npm run check → passed (tsc --noEmit, no output)
npm test                          → tests 332 / pass 332 / fail 0（duration 4.37s）
The build is reproducible (git diff lib client.js after build) → no difference
```

A/B cross-version probe (R-W5-01): This change focuses on the retry link and auto-resume switch, not touched
superseded/cancelled envelope and present judgment, the probe conclusion follows PASS recorded by v1.9.1; without re-running,
This is truly marked as "not rerun in the 1.10.6 tree".

## 3. GitHub Release

| Project | value |
|---|---|
| Release | https://github.com/abbaababa/dsh-workplan/releases/tag/v1.10.6 |
| assets | `dsh-workplan-1.10.6.tgz` |
| size | 805,574 bytes (API returns `state: uploaded`, the same size) |
| sha256 | `0f11fc01c98fc1ba7079b6b2eb87c69c495f79e118dfc01e50141891d7cc2718` |
| How to build | Clean clone from tag → `npm ci` → `npm run build` → `npm pack` |

## 4. npm

| Project | value |
|---|---|
| version | `dsh-workplan@1.10.6`，`dist-tags.latest = 1.10.6` |
| tarball | https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-1.10.6.tgz |
| shasum | `7ba4fdf8c5c69c507b581a2beb511accd1e19826` |
| integrity | `sha512-O98ViT+dm/fO4dMQgZ0TTmIRFn11Mee3aOzS6AXkVMXnxYcU8pCrk0MiCGBaZ2XB7y60PhOiec6hcCI44eMx6A==` |
| release account | `open-dsh` |
| End-to-end install verification | Empty directory `npm i dsh-workplan@1.10.6` → `added 1 package in 844ms`, `node_modules/dsh-workplan` version 1.10.6, `lib/` exists |

## 5. index source (dsh-plugin-catalog)

| Project | value |
|---|---|
| upstream entry | `data/plugins/abbaababa__dsh-workplan.yml` |
| PR | https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/11154 |
| change | `tarball:` points from v1.8.3 to v1.10.6 (only change this line) |
| Catalog status before merge | The `versions` of this entry in jsDelivr `index.json` is still `1.8.4` (the catalog is rebuilt by upstream CI according to npm, this repository cannot be triggered directly) |
| Post-merge recheck command | `npm view dsh-plugin-catalog@latest version`；`curl -s https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json \| grep -o '"name":"dsh-workplan"'` |

## 6. Known limitations

- This machine is directly unreachable (curl) to `github.com` (returns 000), so the Release asset HTTP 200
  Re-verification failed to be completed using curl; use GitHub API instead to verify that the asset exists, `state: uploaded` and the size is the same as the local one
  The product is consistent (805,574 bytes). The sha256 of the asset bytes is recorded when packaging.
- Catalog inclusion relies on upstream CI. After the PR is merged, you need to wait for a round of construction. This record does not claim to have been included in advance.

## 7. Rollback

```bash
# npm (within 24 hours)
npm unpublish dsh-workplan@1.10.6
# Or release 1.10.7 patch, does not cover 1.10.6

# GitHub
gh release delete v1.10.6 --repo abbaababa/dsh-workplan --yes # tag reserved for traceability

# index source
Change the tarball in the PR back to v1.8.3 (or reverse PR after merging), and rerun `npm view dsh-plugin-catalog@latest version` to confirm
```

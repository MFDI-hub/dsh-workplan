# dsh-workplan release Process Overview (T1 Deliverables)

> repository root: `plugins/dsh-workplan` (relative to workspace root; itself contains `.git`, workspace root is not git repository)
> Current version: `2.1.3` (`package.json:3`, `package-lock.json:3,9`, `meta.version` of `src/host.ts`, CHANGELOG top `## 2.1.3 — 2026-11-06`)
> All commands in this article are marked with sources: RELEASING.md chapter, package.json scripts,.github/workflows/verify.yml, or the actual measured facts of conversation (m00001) in the early stage.

---

## 1. release steps (ordered list)

### Step 0 · version number rules and four declaration points
- The version number has only four declaration points, which are asserted to be consistent by `tests/version-sync.test.ts` (`RELEASING.md:12-19`):
  1. `version` of `package.json`
  2. `version` of `package-lock.json` and `packages[""].version`
  3. `meta.version` of `src/host.ts`
  4. `## <version> — <date>` of `CHANGELOG.md`
- When changing the version, you must synchronize the changes everywhere, otherwise the version-sync assertion in CI `npm test` will fail.
- Source: RELEASING.md §0 (lines 6-19)

### Step 1 · Pre-release check (continue only if All passes)
```bash
git status --short # workspace is clean, no uncommitted changes [RELEASING.md §1:25]
npm run check                                        # = tsc --noEmit [package.json scripts:69]
npm test # = build + All use case [package.json scripts:70]
npm run build && git diff --exit-code -- lib client.js # No difference in lib/client.js after rebuilding [RELEASING.md §1:32]
```
- `npm test` will first run `npm run build` and then run the All use case; any failure will not be tagged.
- (Optional/historical probe, not merged into npm test) headless W5 cross-version A/B probe: `node scripts/w5-cross-version-check.mjs...`, requires tag `v1.8.19` and fixture, criterion `RESULT: PASS` and EXIT=0 (`RELEASING.md §1.4:41-70`). This step currently has a known deviation, and it will only be recorded as failed until it is confirmed.
- Source: RELEASING.md §1 (lines 21-35, 41-90)

### Step 2 · Submit and tag
```bash
git add -A
git commit -m "Release 2.1.3: <One sentence description>"
git tag -a v2.1.3 -m "v2.1.3 <description>"
git push origin main
git push origin v2.1.3
```
- Source: RELEASING.md §2 (lines 92-100); actual tags `v2.1.2`, `v2.1.3` already exist in repository (`git tag` actual measurement)

### Step 3 · GitHub Release + product (must bring tgz)
```bash
# Clean checkout and packaging to avoid typing local untracked files into the product
rm -rf /tmp/dsh-workplan-pack && git clone --depth 1 --branch v2.1.3 \
  git@github.com:abbaababa/dsh-workplan.git /tmp/dsh-workplan-pack
cd /tmp/dsh-workplan-pack && npm ci && npm run build && npm pack
sha256sum dsh-workplan-2.1.3.tgz                  # macOS: shasum -a 256

# Create Release and upload the product
gh release create v2.1.3 /tmp/dsh-workplan-pack/dsh-workplan-2.1.3.tgz \
  --repo abbaababa/dsh-workplan \
  --title "v2.1.3 — <Description>" \
  --notes-file docs/release-notes-2.1.3.md

# Verify that the product can be downloaded (HTTP 200, the same size)
curl -sIL -o /dev/null -w '%{http_code} %{size_download}\n' \
  https://github.com/abbaababa/dsh-workplan/releases/download/v2.1.3/dsh-workplan-2.1.3.tgz
```
- Historical lesson (1.6.0): Release must bring `assets`, otherwise index source `tarball:` points to GitHub Release will get 404.
- Source: RELEASING.md §3 (lines 102-126)
- Measured facts (early conversation m00001 + `gh release view v2.1.3`): `v2.1.3` Release has been built, including `dsh-workplan-2.1.3.tgz`, URL `https://github.com/abbaababa/dsh-workplan/releases/tag/v2.1.3`

### Step 4 · npm release
```bash
npm whoami # Must be the account that owns the release rights of the package
npm publish # Post directly after logging in; CI uses NPM_TOKEN + --provenance
npm view dsh-workplan@2.1.3 version dist.tarball # Verified release
npm view dsh-workplan@latest version # must be equal to new version
```
- Source: RELEASING.md §4 (lines 128-135)
- Measured facts (early conversation m00001): `npm view` → `version=2.1.3 latest=2.1.3`, tarball `https://registry.npmjs.org/dsh-workplan/-/dsh-workplan-2.1.3.tgz`
- Note: The local `npm view` was rejected in this environment due to sandbox EPERM cachepermission, but the RELEASING.md §4 documentation command + the previous measured output of conversation shall prevail.

### Step 5 · index source (dsh-plugin-catalog, upstream CI, non-original repositorypermission)
- Link: awesome-dsh-plugin entry → CI probe npm `dist-tags.latest` → build `docs/index.json` → release npm package `dsh-plugin-catalog` → jsDelivr → DSH plugin market.
- This repository only completes the "entry PR" (change the `tarball:` of `data/plugins/abbaaba__dsh-workplan.yml` to point to the just released Release), and the npm release of the catalog is triggered by the upstream CI.
- Source: RELEASING.md §5 (lines 137-155)

### Step 6 · Post-Publish Recording
- In `docs/release-record-<version>-<date>.md` write reviewable evidence: tag, commit, npm `shasum`, Release artifacts URL and sha256, catalog version, review command output.
- Source: RELEASING.md §6 (lines 157-161); measured `git log` top bar `7c054e9 docs: add reproducible release record for 2.1.3`

### Step 7 · Rollback
- npm: `npm unpublish dsh-workplan@<version>` (within 24h) or send `-fix` patch.
- GitHub: `gh release delete v<version>`, tag retained.
- index source: Change back to the last available `tarball` and submit a PR.
- Source: RELEASING.md §7 (lines 163-167)

---

## 2. CI (automatic verification, non-manual steps)

`.github/workflows/verify.yml` is triggered in `push: main` with `pull_request` (`verify.yml:3-6`):
1. `actions/checkout@v4`（`verify.yml:15-16`）
2. `actions/setup-node@v4`，node 22，cache npm（`verify.yml:18-22`）
3. `npm ci`（`verify.yml:24-25`）
4. `npm run verify`（`verify.yml:27-28` = `npm run check && npm test`）
5. `git diff --exit-code -- lib client.js` fails when the commit product expires (`verify.yml:30-31`)

- Measured facts (early conversation m00001): CI runs of 2.1.2 and 2.1.3 are both successful (run `42188255718`, `42192179962`).

---

## 3. Key command list (one-click script can be directly reused)

| Preface | command | function | Source |
|---|---|---|---|
| 1 | `npm run build` | Build: `rm -rf dist && tsc -p tsconfig.json && cp dist/*.js lib/ && cp dist/client.js client.js` | package.json:68 |
| 2 | `npm run check` | Type check `tsc --noEmit` | package.json:69 |
| 3 | `npm test` | build + full use cases | package.json:70 |
| 4 | `npm run verify` | `check && test` | package.json:71 |
| 5 | `git status --short` | workspace clean check before publishing | RELEASING.md:25 |
| 6 | `git diff --exit-code -- lib client.js` | There is no difference in the build product | RELEASING.md:32 |
| 7 | `git add -A && git commit -m "..." && git tag -a vX -m "..."` | Submit and comment tag | RELEASING.md:95-97 |
| 8 | `git push origin main && git push origin vX` | Push branch and tag | RELEASING.md:98-99 |
| 9 | `git clone --depth 1 --branch vX ... && npm ci && npm run build && npm pack` | Clean packaging generates tgz | RELEASING.md:109-111 |
| 10 | `gh release create vX <tgz> --repo abbaababa/dsh-workplan --title "..." --notes-file ...` | Create a Release and upload the product | RELEASING.md:115-118 |
| 11 | `curl -sIL -o /dev/null -w '%{http_code} %{size_download}\n' <release-url>` | Verification products can be downloaded | RELEASING.md:124-125 |
| 12 | `npm whoami` / `npm publish` | Login verification + release | RELEASING.md:131-132 |
| 13 | `npm view dsh-workplan@X version dist.tarball` / `npm view dsh-workplan@latest version` | Verified that release and latest are correct | RELEASING.md:133-134 |
| 14 | CI：checkout → setup-node22 → `npm ci` → `npm run verify` → `git diff --exit-code -- lib client.js` | Automatic verification upon push | verify.yml:15-31 |

---

## 4. Important tips for T2 (script engineering)
- The iron law of sequence: check → change version everywhere → build → test → submit and tag → push tag → GitHub Release (with tgz) → npm publish → verify.
- Two "non-original repositorypermission": index source catalog is triggered by upstream CI (step 5), service restart/loading new code is the responsibility of the running environment (not in the script, the user manually restart PID 9137 in the early dialogue).
- `npm publish` requires `NPM_TOKEN` or logged in account; `gh release` requires `gh` logged in and writing permission to `abbaababa/dsh-workplan`.
- The rollback command (step 7) is recommended to also include `--rollback` branch of the script.

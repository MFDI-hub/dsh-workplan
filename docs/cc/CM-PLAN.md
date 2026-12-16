# configuration management plan (ALC_CMC/CMS/DVS/LCD alignment)/Configuration Management Plan

> Object: dsh-workplan v1.12.0 ｜ Date: 2026-11-03 ｜ Author: T5 ｜ Nature: Public self-assessment documentation, does not claim CC certification.

## 0. Covered gap number

G-13 (no formal CM plan), G-16 (development environment security measures are not documented), G-18 (life cycle model is not documented in CC terms), G-19 (tool and technology, recited in the text).

## Configuration items

| Category | configurationitem | versionlogo |
|---|---|---|
| Source code | `src/*.ts` (12 files, 17,430 lines) | git commit hash |
| Build product | `lib/`、`dist/`、`dist-tests/` | With submission; `build-artifacts.test.ts` to verify consistency |
| test | `tests/*.test.ts` (65 test files) | with submission |
| documentation | `README*.md`, `SECURITY.md`, `docs/` (including the full set of `docs/cc/`) | with submission |
| releasething | npm package `dsh-workplan`, GitHub tag `vX.Y.Z` | semver, synchronized with package.json (`version-sync.test.ts` five verifications) |
| dependencyLock | `package-lock.json`（lockfileVersion 3） | with submission |

## Versioning rules

1. Semantic version; `package.json` is the only version source. `npm test` must pass version-sync before release.
2. Each releaseversion corresponds to: git tag `vX.Y.Z` + `docs/release-record-X.Y.Z-date.md` + CHANGELOG entry (see 1.12.0 example).
3. Tags correspond to commits one-to-one and can be reviewed by `git rev-parse vX.Y.Z`; currently HEAD `5fe47a1` = Release 1.12.0 verification evidence.

## 3. Life cycle model (ALC_LCD adult culture)／Lifecycle

```
Development (src + tests synchronized changes)
  → regression (npm test, currently 462 items baseline; npm run verify one-click rerun)
  → documentationRefresh (CC documentation chain, SBOM, CHANGELOG follows release notes)
  → release (RELEASING.md process: build → test → npm publish → git tag → release-record file)
  → Maintenance (SECURITY.md supports version table; vulnerabilities are reported through §3 channel, see release-notes for versiondefect correction records one by one)
```

## 4. Development environment security measures (ALC_DVS adult culture)／ Development security

- CI (`.github/workflows/verify.yml`) fixes Node version, and runs the full amount of test for each submission.
- tool and technology (ALC_TAT): zeroruntimedependency; lockfile locks All development dependencyversion; TypeScript strict compilation.
- Credentials are not stored in the database: do not submit `.env`/API key (repository rule); release credentials are only held locally by the maintainer.
- The entire commit history is retained in git and is publicly auditable.

## 5. configuration management automation level

Single-person maintenance + public git history (compare ALC_CMC.1–.2: version reference + automated CM capabilities provided by git); tracking (CMC.3+) and auditing (CMC.4+) are certification-level requirements and are truthfully disclosed as residual items and will not be claimed in this article.

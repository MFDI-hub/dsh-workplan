# T2 versionOK and release channel verification record (2026-11-06)

This file is a reproducible evidence record for T4 (operation and maintenance release) to take over.

## 1. Package information (read package.json)

| Field | value |
|---|---|
| name | `dsh-workplan` |
| current version | `2.1.1` |
| publishConfig.access | `public` |
| main | `lib/host.js` |
| repository | git+https://github.com/abbaababa/dsh-workplan.git |

## 2. Conclusion of version conflict (A2)

- There are 28 remote registries in total, including releaseversion, which already contains `2.1.1`, and the `latest` dist-tag points to `2.1.1`.
- Local `package.json` version is still `2.1.1`, conflicting with remote, **not repeatable release** (npm refuses to overwrite already releaseversion).
- "The latest corrected source code" = `PLANNER_TIMEOUT_MS` 120000 → 300000 timeout fix, which belongs to **Uncommitted workspace changes** (`git status`: `M lib/runtime.js`, `M src/runtime.ts`).
- `PLANNER_TIMEOUT_MS = 120000` (old value) in the remote 2.1.1 tarball, and `300000` locally, proving that the fix is indeed a new change after 2.1.1, and has not yet been released to release.
- **Target releaseversion number: `2.1.2`** (patch upgrade, belongs to the bug repair level and complies with the semver increment rules). `2.1.2` The remote end returns HTTP 404, not occupied.

## 3. Standardization of version number (A1)

- `2.1.2` conforms to the semver `MAJOR.MINOR.PATCH` specification (passes strict regularity).

## 4. release Channels and Vouchers (A3)

- release channel: `https://registry.npmjs.org/`
- Release tag: `latest` (default; package.json no custom dist-tag, publishConfig only access=public)
- Credentials: `~/.npmrc` has configuration `//registry.npmjs.org/:_authToken`（40 characters, prefixed with `npm_`, the value has been desensitized and will not be written to disk).
- Credential availability verification (reproducible):
  - `npm whoami --cache /tmp/t2-npmcache` → `open-dsh` (via)
  - Direct connection `GET https://registry.npmjs.org/-/whoami`（Authorization: Bearer <token>) → `{"username":"open-dsh"}` (passed)

## 5. Known environmental risks (need to be conveyed to T4)

- There is a root owner file in default npm cache directory `/Users/open/.npm/_cacache/tmp`, causing `npm whoami` (without --cache) to report `EPERM`.
- **Workaround**: Use `npm publish --cache /tmp/<writable directory>` when publishing, or first run `sudo chown -R 501:20 /Users/open/.npm` (requires elevated privileges, which the subagent lacks).

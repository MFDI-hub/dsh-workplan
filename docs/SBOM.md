# Software Bill of Materials (SBOM) — dsh-workplan v1.12.0

> **v1.12.0 Refresh record (2026-11-03, T5)**: This file has been recalculated from v1.8.0 baselineRefresh - own code to **12 files (11 TS modules + 1 type declaration) / 17,430 lines**, test refreshed to **65 test files / 462 items test** (T3 in git HEAD `5fe47a1` running `npm test`: tests 462 / pass 462 / fail 0). The §5 table is the actual measurement of v1.12.0; the supply chain fact (dependency table) has not changed and remains valid after review.

**Purpose**: Answer "What other people's codes are in this plugin". The starting point of supply chain security is also the Basic material of the ISO/IEC 15408 life cycle (ALC) category.

Generation method: `package.json` + `package-lock.json` (lockfileVersion 3) + repository file scanning.
Review: `npm ls --all`, `shasum -a 256 vendor/chart.umd.js`.

---

## 1. Conclusion first

| Project | Quantity |
|---|---|
| runtimeThird partydependency | **0** |
| Third-party files distributed with the package | **1**（Chart.js，MIT） |
| Development during construction period dependency (including transfer) | **6** |
| This warehouse's own code | 12 files (11 TS modules + 1 type declaration) / 17,430 lines |
| license | This project is MIT; all third parties are MIT or Apache-2.0, and redistribution is allowed |

**Zero runtimedependency** is one of the most important security properties of this project: installplugin does not introduce any runtimedependency trees that can be poisoned.

---

## 2. runtimedependency

```
(empty)
```

The `dependencies` field of `package.json` does not exist or is an empty object. The All capabilities required to run plugin come from the Node.js standard library and host API provided by DSH.

---

## 3. Third-party files distributed with the package

| File | component | version | license | size | SHA-256 |
|---|---|---|---|---|---|
| `vendor/chart.umd.js` | Chart.js | 4.6.1 | MIT | 210,078 bytes | `338399fb5bafe598d21cfc471b0590b61ceb321a985fade4f68499b151f67fbf` |

**Why it comes with the package instead of CDN**: Going CDN means that every time you open panel, you have to initiate a request to a third party, leaking usage behavior, and being affected by the other party's availability. Fixing with the package + verifying the hash is the simplest way to close this risk.

**Recheck**:
```bash
shasum -a 256 vendor/chart.umd.js
# Expect: 338399fb5bafe598d21cfc471b0590b61ceb321a985fade4f68499b151f67fbf
```

---

## 4. Develop dependency during the construction period (release is not included in the package)

| package | version | license | Purpose |
|---|---|---|---|
| `typescript` | 5.9.3 | Apache-2.0 | Compile TS → JS, type checking |
| `@types/node` | 22.20.5 | MIT | Node.js API type definition |
| `@types/react` | 18.3.31 | MIT | React type definition for panel code |
| `@types/prop-types` | 15.7.15 | MIT | Transfer of the superior dependency |
| `csstype` | 3.2.3 | MIT | Transfer of the superior dependency |
| `undici-types` | 6.21.0 | MIT | Passing dependency of `@types/node` |

Declaration scope (`package.json` `devDependencies`): `@types/node ^22.20.5`, `@types/react ^18.3.31`, `typescript ^5.9.3`.
The actual locking of version is subject to the above table and `package-lock.json`.

**Why the risk of development dependencies is acceptable**: They are only executed on the developer machine and CI, and do not enter the running path of the npm package. Even if it is poisoned, the impact is "the build product is contaminated", and CI's `git diff --exit-code -- lib client.js` will immediately find that the build product is inconsistent with the source code.

---

## 5. This project has its own code list

| File | Number of lines | function |
|---|---|---|
| `src/runtime.ts` | 6071 | Execution orchestration: plandispatch, child session life cycle, status writeback, HTTP routing and reinforced response headers |
| `src/plan.ts` | 3820 | plan data model, verification, statistical derivation |
| `src/client.ts` | 3367 | Browser panel rendering |
| `src/host.ts` | 1278 | plugin entrance: register routing, 9 tool, configuration and prompt rules |
| `src/understanding.ts` | 901 | Result understanding and verification assistance |
| `src/replan.ts` | 708 | Re-planning when requirements change (cancel/replace/add) |
| `src/supersede.ts` | 429 | Cross plan replacement (V1–V8 recalculation) |
| `src/auto-resume.ts` | 275 | Automatic continuation strategy |
| `src/departments.ts` | 244 | department enumeration |
| `src/watchdog.ts` | 207 | Subproxy timeout and budget monitoring |
| `src/supersede-digest.ts` | 116 | replace summary |
| `src/globals.d.ts` | 14 | host API type declaration |
| **Total** | **17,430** | |
| `tests/*.test.ts` | **65 files / 462 itemstest** | Automated verification |

(The number of lines is taken from `wc -l src/*.ts`, v1.12.0 was measured on git HEAD `5fe47a1`, 2026-11-03; the number of test is the same as the actual running result of baseline `npm test`.)

---

## 6. license compliance

| license | component | Whether commercial use/redistribution is allowed | obligation |
|---|---|---|---|
| MIT | This project, Chart.js, @types/*, csstype, undici-types | ✅ | Copyright and License Statement Retained |
| Apache-2.0 | typescript (**build phase only**) | ✅ | Reservation Statement with NOTICE (does not apply if not redistributed) |

**No redistributable Apache-2.0 code**: TypeScript is only used during build time, and the product is compiled JS, which does not contain TypeScript source code or declaration files. Therefore, the npm package only contains the MIT code.

---

## 7. Known not covered items (honest explanation)

| item | Status |
|---|---|
| SPDX/CycloneDX standard format file not generated | This file is a manually maintained Markdown version of SBOM; it is sufficient for projects with zero runtime dependencies, but is not as easy to automate auditing as a machine-readable format |
| No dependency vulnerability library comparison (CVE scan) | runtimeZero dependency makes this income extremely low; developing dependency can use `npm audit` to check it yourself |
| Exact version for unpinned development dependencies (use `^` scope) | `package-lock.json` has locked the actual version; `npm ci` will strictly follow lock install |

---

## 8. Review the command

```bash
npm ls --all # See the complete dependency tree
npm ls --omit=dev # Expect: empty (zero runtimedependency)
shasum -a 256 vendor/chart.umd.js
npm ci && npm run verify # Press lock install and run the full amount of test
```

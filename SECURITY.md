# Security Policy

> This document is the safe entrance to `dsh-workplan`: what can be done, where are the boundaries, how to report problems, and what things we don’t say**.
> This file is the security entry point for `dsh-workplan`: what it can do, where the boundary is, how to report a problem, and **what we do not claim**.

---

## The honest bottom line

**Chinese**: This plugin has made a public self-assessment according to ISO/IEC 15408 (Common Criteria, CC) **2026 version** documentation structure and evidence requirements, and has filled in the gaps that can be filled. But **CC compliance is not determined by the software itself**: it must be evaluated by a qualified laboratory according to ISO/IEC 18045 (CEM), and then a certificate issued by a national/regional certification system. **This plugin does not have a CC certificate, so we do not claim to have "passed/fully satisfied ISO/IEC 15408". ** What we claim is a fact that can be reviewed by anyone: the structure of documentation, evidence, test and the repair record All are public.

**English**: This plugin carries a public self-assessment aligned to the **2026 edition** of ISO/IEC 15408 (Common Criteria, CC) — its documentation structure and evidence expectations — and closes the gaps it could close. But **CC conformance is not something software declares about itself**: it requires evaluation by an accredited laboratory under ISO/IEC 18045 (CEM) and a certificate issued by a national scheme. **This plugin has no CC certificate, so we do not claim it "passes" or "fully satisfies ISO/IEC 15408".** What we claim is checkable: the structure, the evidence, the tests and the fix record are all public.

See [docs/cc/CC-2026-ASSESSMENT.md](docs/cc/CC-2026-ASSESSMENT.md) for the full evaluation and [docs/cc/SECURITY-TARGET.md](docs/cc/SECURITY-TARGET.md)] for the security objectives (draft ST).

---

## Supported versions

| version | Security fixes | Description |
|---|---|---|
| 1.12.x | ✅Receive | Current release line (latest: 1.12.0) |
| 1.9 – 1.11.x | ⚠️ Major issues only | It is recommended to upgrade to 1.12.x |
| ≤ 1.8.x | ❌ No more separate repairs | It is recommended to upgrade to 1.12.x |

(2026-11-03 Refresh: Support table updated from 1.8.x to 1.12.x, corresponding to T3 gap G-17.)

Only the version line pointed to by npm `latest` is maintained; for the upgrade command, see [README.md](README.md).

---

## Reporting a vulnerability

**Please do not open public issues. ** Opening an issue is equivalent to posting the attack method on the door.

- Preferred: GitHub Private Vulnerability Report <https://github.com/abbaababa/dsh-workplan/security/advisories/new>
- Alternative: Send an email to the repository maintainer's email address (see `git log -1 --format=%ae`)

Please provide in the report: version number, reproduction steps, impact, and what you think is the severity.

**Our time commitment (best effort, not legal commitment)**:

| phase | target |
|---|---|
| Confirm receipt | within 7 days |
| Preliminary judgment (whether established, severity) | within 14 days |
| Repair or mitigation options | Within 30 days (high-risk priority) |
| Public acknowledgment | After the fix is released, unless you request anonymity |

---

## Attack surface

plugin only runs in the DSH Web process, and the exposed surface has only two models routing and four models tool:

| entrance | method | who can come | Authentication |
|---|---|---|---|
| `/dsh-workplan/plans` | GET / HEAD | Browser | Go to `connection.requestRejection` of DSH, and return 401/403 if it fails. |
| `/dsh-workplan/vendor/chart.umd.js` | GET / HEAD | Browser | **No authentication**: Public static resources (MIT chart library) fixed with the package, do not contain any user data; non-GET/HEAD returns 405 |
| `dsh_workplan_dispatch` and other 4 tool | Model call | Only main agent | `dispatch` is rejected by guard in plan mode; write with `expectedRevision` optimistic lock |

**Things you don’t have (you can check with grep yourself)**:

```bash
grep -RInE "child_process|execSync|eval\(|new Function|writeFileSync|appendFileSync|mkdirSync|https?\.request" src # Should be no hit
```

- Zero third parties**runtime**dependency (`dependencies` is empty).
- Do not write to the user disk: the result is only DSH session records.
- No data is sent out: the only `fetch` is `/dsh-workplan/plans`。 that the browser requests from the same origin**
- The charting library Chart.js 4.6.1 (MIT) is distributed with the package and does not load CDN.

> **The two routes authenticate differently, as stated here**: `/dsh-workplan/plans` (the route with data) asks DSH's `connection.requestRejection` on every request; if that fails, it returns 401/403. `/dsh-workplan/vendor/chart.umd.js` (a fixed file) does **not** have that step; it is publicly readable, its content is fixed, its path is hard-coded, and it answers only GET/HEAD. This is a design choice, not a missing configuration: the chart library is down with the panel, but with one less chart, the data interface must be blocked.
>
> Review the commands (both will give observable output):
>
> ```bash
> # 1) Data interface: method restrictions + authentication calls are all there
> grep -n "requestRejection\|allow: 'GET, HEAD'" src/runtime.ts
> # 2) Static resources: only method restrictions, no requestRejection
> awk '/vendor\/chart.umd.js/,/^        },/' src/host.ts | grep -n "405\|requestRejection"
> ```

---

## 5. Threat model (simplified version)/Threat model

| Threat | scene | Existing countermeasures | evidence |
|---|---|---|---|
| Not read by authorization | Others directly access the panel interface | dependency DSH session authentication, reject if failed | `requestRejection` of `src/runtime.ts` `route()` |
| data breach | pluginSend plan content to third parties | No external requests for source code; same origin only | `grep` evidenceSee above |
| injection / Path crossing | Construct a request to read another file | routing is an exact match of `exact`, and the static file path is hard-coded | `src/host.ts` `webServer.register({kind:'exact'})` |
| Status has been tampered with | subagent or change plan status elsewhere | Writing requires `expectedRevision`, if not matched, returns `STALE_WRITE` | `dsh_workplan_update` Contract |
| resources exhausted | Super long plan / subagent that never returns | subagent Double timeout with total budget; response exceeded 2.5 MB truncated | `watchdog.ts`; `route()` truncate branch |
| supply chain | dependency was poisoned | Zero runtimedependency; the only third party file is vendored Chart.js | `package.json`、`vendor/` |
| **False Complete** | The report said it was "done" but it wasn't. | `verification`/`acceptance` classification, only `structured` can be directly accepted | system prompt contract + `workplan-evidence-contract.test.ts` |

Article 7 is the most special one of this plugin: what it defends against is not external attackers, but **AI fabricating its own progress**.

---

## Deployment guidance

| scene | Suggestions |
|---|---|
| This machine is for single use (default) | Keep default, DSH and default only listening to this machine |
| LAN/shared by multiple people | Identity authentication and access control must be done on the DSH side; this plugin** does not come with** multi-tenant isolation |
| Reverse proxy exposed to the public network | Must add TLS + authentication; the panel interface will return the plan text, which is equivalent to the session content |
| production environment | Fixed version number install, do not use floating version |

---

## Claims we do NOT make

To avoid misreading, write them down one by one:

1. ❌ This plugin **does not** have a CC certificate, nor has it passed any laboratory evaluation.
2. ❌ This plugin** is not** a product that "fully meets ISO/IEC 15408".
3. ❌ This website does not provide multi-user isolation, encrypted storage, or independent audit log services.
4. ❌ This plugin** does not replace** DSH's own identity authentication and permission system.
5. ✅ This plugin** provides** public self-assessment, ST draft, attack surface analysis and reproducible test organized according to the ISO/IEC 15408:2026 structure.

> In a word: **We have done what "can be done" and made it public evidence; we have written clearly what "can't be done" instead of packaging it as a selling point. **

---

## 8. Conclusion of special audit on data theft (2026-11-03, line-by-line source code audit)

> **SAFETY INSTRUCTIONS**
>
> We made security audit line by line from the pluginAll source code. Conclusion: **No attempt to steal files or data was found. **
> It does not read your documentation, photos, address books, clipboards and other personal files; it does not send data to any external server, only Showtaskpanel within your local machine, and related requests require logging in to authorization.
> Note: The above is the conclusion of the source code audit. The consistency of the release package and the actual behavior of runtime are still being further verified, and the results will be updated here.

<details>
<summary>Technologyevidenceindex (click Expand)</summary>

- There are only 4 file accesses, All is read-only, and the path is a constant: `src/host.ts:2,49,1238`, `src/runtime.ts:16`; `writeFile/mkdir/rm/unlink/child_process` Full source code 0 hits.
- Sensitive data (clipboard/contact/keychain/token/camera, etc.) has 0 hits in the entire source code; the environment variable only reads itself `DSH_WORKPLAN_*` switch; on the browser side, only localStorage stores the panelExpand status (`src/client.ts:2134-2161`).
- The full source code makes only one network request: `src/client.ts:1494` requests the same-origin relative path `/dsh-workplan/plans`, which is authenticated by the host (`src/runtime.ts:5495-5505`; unauthorized requests return 401). There is no external domain name, no WebSocket/third-party HTTP library, no confusion with dynamic loading, and zero runtime dependencies.
- Complete audit report: `_t1_plugin_security_locate_20261103/T1...T3` (local workspace retained).

</details>

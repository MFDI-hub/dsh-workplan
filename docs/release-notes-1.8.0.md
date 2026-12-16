## 1.8.0 — Turn "security" from an adjective into a evidence chain

> **One sentence**: This edition gives you a material that is **structured according to international safety standards, can be reviewed by anyone** with 5 commands, and **clearly tells you that it has no certificate**.
>
> **One line**: this release ships security material **structured by an international security standard, verifiable by anyone in 5 commands**, and it **tells you plainly that there is no certificate**.

---

## 🌍 Why can't you just say "via ISO/IEC 15408" casually?

ISO/IEC 15408 (**CC**, Common Criteria) is an international safety standard, the latest version of which is the **2026 version**. Its rule is a tripartite division of labor:

**The person who writes the code must submit the materials → go to the independent laboratory for testing at ISO/IEC 18045 → the national certification agency will issue a certificate. **

The certificate is issued by a third party, and the ** software cannot issue it to itself. Therefore, any statement that "this plug-in fully meets/passes ISO/IEC 15408" without **certificate number** is a false statement.

**This plugin does not have a certificate, so we do not write it like this. ** What we do is to make the materials required by CC according to the standard structure and make them public.

CC splits the work three ways: **developer supplies evidence → accredited lab evaluates → national scheme issues the certificate**. Software cannot certify itself. This plugin has no certificate, so it makes no such claim — instead it publishes the evidence, in the standard's own structure.

---

## ✅ What’s new in this version

| Material | Corresponding standards | content |
|---|---|---|
| [docs/cc/CC-2026-ASSESSMENT.md](https://github.com/abbaababa/dsh-workplan/blob/main/docs/cc/CC-2026-ASSESSMENT.md) | self-assessment | Determine by guarantee category by category (ASE/ADV/AGD/ALC/ATE/AVA), **EAL1 readiness matrix** (14 items component: 11 ready / 2 parts / 1 must rely on external laboratories), the reasons for unrepaired gaps are stated one by one |
| [docs/cc/SECURITY-TARGET.md](https://github.com/abbaababa/dsh-workplan/blob/main/docs/cc/SECURITY-TARGET.md) | Security Goal ST | Write **"Conformance claim: NONE"** in the first line; 7 threats, 3 assumptions, 3 organizational strategies, and 8 functional requirements component, which are mapped to implementation and verification commands one by one. |
| [docs/cc/AVA-VULNERABILITY-ANALYSIS.md](https://github.com/abbaababa/dsh-workplan/blob/main/docs/cc/AVA-VULNERABILITY-ANALYSIS.md) | vulnerability assessment | Exhaustive attack surface (2 read-only routing + 4 tool + 1 included file), threats→countermeasures→residual risks, 8 items defect (5 items are repaired this time, 3 items indicate the reasons for acceptance) |
| [docs/SBOM.md](https://github.com/abbaababa/dsh-workplan/blob/main/docs/SBOM.md) | Life cycle ALC | runtime **0** dependency; 6 development dependency; 1 included third-party file (Chart.js 4.6.1 MIT, attached SHA-256) |
| [SECURITY.md](https://github.com/abbaababa/dsh-workplan/blob/main/SECURITY.md) | security policy | Vulnerability private reporting channels and time limits, attack surface, deployment recommendations, **5 "We don't do/don't claim"** |
| 187 automationtest | test ATE | `npm run verify` One command rerun (1.7.1 is 183 items) |

## 🔧 Implement layer repair

- `src/runtime.ts`: Added frozen constants `HARDENING_HEADERS` (`x-content-type-options: nosniff`, `referrer-policy: no-referrer`) and `applyHardeningHeaders()`, which are uniformly applied at the `route()` entrance.
- `src/host.ts`: Chart static file routing is also applied to avoid inconsistency between the two routing policies.
- Added `tests/security-headers.test.ts` (4 items) to lock the above behavior and assert that both routing calls the hardening assistant.
- `SECURITY.md` and `docs` are added to the `files` of `package.json`, and All compliance materials can be viewed in the npm package.

## 📦 install (30 seconds, novice version)

```bash
dsh plugin --profile web add dsh-workplan@1.8.0
```

After installing **restart once DSH Web**, Refresh <http://127.0.0.1:3080> is enough.

> Node.js requires **22 or higher** (`node -v` self-check).

## 🔍 Verify it yourself (don’t trust us)

```bash
git clone https://github.com/abbaababa/dsh-workplan.git && cd dsh-workplan
npm ci
npm run verify # Expect: tests 187 / pass 187 / fail 0

# Review the item "No danger API"
grep -RInE "child_process|execSync|eval\(|new Function|writeFileSync|appendFileSync|mkdirSync|https?\.request" src || echo "0 hits (expected)"

# Check that the hardened response header is indeed effective
grep -n "HARDENING_HEADERS" src/runtime.ts
```

## ⚠️ What we don’t claim

1. No CC certificate, no laboratory testing passed.
2. It is not a product that "fully satisfies ISO/IEC 15408".
3. Multi-tenant isolation, encrypted storage, and independent audit log services are not provided.
4. It does not replace DSH's own identity authentication and permission systems.
5. Certification requires external laboratories and fees, which cannot be solved by changing the code - so the goal of this material is to be "reviewable", not to "pretend to be certified".

## upgradeInstructions

- No breaking changes, no new additions.
- After reverse proxy deployment, please still press `SECURITY.md` §6 to add TLS and authenticate yourself.

---

**English summary**: Added a public self-assessment structured on ISO/IEC 15408:2026 (CC) — class-by-class mapping, EAL1 readiness matrix, a Security Target draft whose first line says `Conformance claim: NONE`, a vulnerability analysis with an enumerated attack surface, an SBOM (zero runtime dependencies), and a security policy with a private reporting channel. Hardened HTTP responses with `nosniff` and `no-referrer`, added 4 tests (183 → 187). No certificate is claimed, and none should be implied.

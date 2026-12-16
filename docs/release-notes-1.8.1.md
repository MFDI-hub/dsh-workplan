# Self-correction release

**2026-10-30 | Patch version | No new features, no new ideas, only fixing "wrong words"**

---

## a word

After 1.8.0 was released, we did an independent review and found that **documentation has three places where it says more than the code**. Saying the wrong thing when talking about security documentation is worse than not writing documentation at all, so a separate patch version is released to correct the words, and the correction process is also made public.

> This version **does** not add any new security claims. Still no CC certificate, still not claiming "passed" or "fully satisfied".

---

## What has been changed (three items, all documentation)

| # | How to write before | actually | how to write now |
|---|---|---|---|
| 1 | Chart library routing (`/dsh-workplan/vendor/chart.umd.js`）"same as above authentication" | This routing has never called `connection.requestRejection`; a `curl` can prove it false | Clearly stated: This is **public static resource** (Chart.js 4.6.1, MIT fixed with the package, does not contain any session data), only GET/HEAD, **not authenticated**; only `/dsh-workplan/plans` with data can be authenticated. |
| 2 | Self-test covers "authentication branch, method restrictions, response truncation" | 401/403, 405, 2.5 MB in `tests/` is truncated **without** one by one branch use case | List the covered items truthfully and register the gap as a declared gap for draft security target §9 |
| 3 | `ASE_CCL.1` = ✅ in EAL1 matrix | The same documentation starts with "Conformance claim: NONE", which is contradictory. | Changed to 🟡; Total Readiness **11 items → 10 items** (10 Ready / 3 Parts / 1 Required External Lab) |

## What has been changed (one piece of code)

- `src/host.ts`: The chart library routing adds method restrictions - non-GET/HEAD returns `405` with `allow: GET, HEAD`; HEAD only returns but not the original. The path is still constant (not spliced by request URL), and there are still no disk writes, child processes, or outbound requests.

## What did you add (one test)

- `tests/security-headers.test.ts` Added 1 new item: Assert that the 405 and GET/HEAD restrictions of graph routing do exist to prevent documentation and the implementation from having different opinions again. **187 → 188 items. **

## I added something that must be said

**ISO/IEC 15408:2026 is the current international standard, but the certification system is still using the 2022 version. ** As of 2026, JISEC, Polish NASK, and EU CC certificate reporting still require **CC/CEM:2022 Release 1** (with 2025-10-15 errata v1.2). In other words: we are referring to the structure of the latest version of the standard, and the **real evaluation will be accepted first according to the 2022 version**. This is the time difference between the standard and the certification practice, not the plug-in - but not making it clear is misleading, so it is included in the self-assessment report (Gap N-07).

---

## Verify it yourself (Copy ready to use)

```bash
git clone https://github.com/abbaababa/dsh-workplan.git && cd dsh-workplan
git checkout v1.8.1
npm ci && npm run verify # Expect: tests 188 / pass 188 / fail 0

# 1) routing with data: Authentication, 405
grep -n "requestRejection\|allow: 'GET, HEAD'" src/runtime.ts

# 2) Static resource routing: 405, no requestRejection
awk '/vendor\/chart.umd.js/,/^        },/' src/host.ts | grep -n "405\|requestRejection"
```

In the output of the second command, `405` hits and `requestRejection` misses - this is exactly what documentation is saying now.

---

## English summary

**1.8.1 is a self-correction release with no new features and no new claims.**

After publishing 1.8.0 we ran an independent review and found three places where the documentation promised more than the code delivered:

1. `SECURITY.md` / `docs/cc/SECURITY-TARGET.md` claimed the vendored Chart.js route ran the same auth check as `/dsh-workplan/plans`. It never did. The docs now state the asymmetry plainly: the asset route is public, fixed, session-data-free, GET/HEAD only and **not** auth-checked; the data route is.
2. `SECURITY-TARGET.md` claimed the test suite covered the auth, method-restriction and truncation branches. It does not. The docs now list what is covered and register the gap in §9 of the Security Target draft.
3. The EAL1 matrix marked `ASE_CCL.1` as ready while the same document opens with `Conformance claim: NONE`. Corrected to partial; readiness is now **10 ready / 3 partial / 1 external-lab-only**.

One code change (the asset route now returns `405` for non-GET/HEAD with `allow: GET, HEAD`, and answers HEAD without a body) and one new test that pins it. The suite went from 187 to 188 tests.

One correction of substance: **ISO/IEC 15408:2026 is the current standard, but certification schemes still accept CC:2022 Release 1** (JISEC, NASK, and EU CC certificate reports as of 2026, including erratum v1.2 of 2025-10-15). Our material follows the 2026 structure; a real evaluation would be accepted under the 2022 edition first. That is a timing gap between standard and practice, not a plugin defect — but leaving it unsaid would mislead, so it is now recorded as gap N-07.

**Still true, unchanged:** no certificate, no lab evaluation, no EAL rating, no claim of "full compliance". What we publish is evidence anyone can re-run.

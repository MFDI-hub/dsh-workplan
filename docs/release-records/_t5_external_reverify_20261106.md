# T5 external channel back-inspection results (2026-11-06)

## A1 External channels can retrieve the target number version
- `GET https://registry.npmjs.org/dsh-workplan/2.1.2` → HTTP 200
- Return version=2.1.2, name=dsh-workplan
- `GET https://registry.npmjs.org/dsh-workplan` → dist-tags = {"latest":"2.1.2"}

## A2 The remote content is consistent with the key points of the local corrected code.
- Remote tarball local calculation shasum = ac65faefcd1065386bf66f7533e9295cffaecd5b
  (Exactly the same as registry dist.shasum)
- Remote package/package.json version = 2.1.2 (local package.json is also 2.1.2)
- Remote package/lib/runtime.js:97 = `export const PLANNER_TIMEOUT_MS = 300000;`
  local lib/runtime.js:97 = `export const PLANNER_TIMEOUT_MS = 300000;` → consistent
- Remote package/src/runtime.ts:175 = `export const PLANNER_TIMEOUT_MS = 300000`
  local src/runtime.ts:175 = `export const PLANNER_TIMEOUT_MS = 300000` → consistent

## A3 timeout signs
- None. The entire command returned within a few seconds without triggering any step timeout.

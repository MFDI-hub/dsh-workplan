# dsh-workplan v3.3.2 — DSH 0.2.3-alpha.2 comprehensive adaptation + settlement misjudgment treatment this version

This version does two things: one is to make item-by-item low-level adaptation to the destructive changes of All in DeepSeek Harness `0.2.3-alpha.2` (100% backward compatible with `0.2.2-rc.x`); the other is to fix the root cause of a settlement chain defect that will judge "evidence that has been handed over" as "evidence that has not been handed in" and freeze the entire plan. The ultimate token saving of 3.3.1 and the high-quality evidencegate system remain intact.

## 1. The root cause of settlement misjudgment (2026-11-26 session `session-ad9066eb...` / plan `wp-6cf42e5b...` actual measurement)

Accident scene: T1 sub-session closing text has been handed over `execution` / `verification` (including review), the real gap is only acceptance item A2; but the last thing written into the ledger by the platform is "Five-step evidence is incomplete: phases are missing", and T1 is blocked once, T2-T11 All "upstream blocked", 11 items 0 completed. Three levels of root causes, treating the root cause step by step:

- `failed` / `comm-format` / `partial`) will be rejected and will fall back to the bounded feedback of the message path, and will be reported according to the real gap. The strictness remains unchanged, diagnostics is no longer overridden.
- **② Disambiguation of settlement backup writing instructions**: The old prompt writes "write the same JSON (with planId/subtaskId at the top level) before sending...", which is actually understood as "write a summary JSON and count it as a backup", so the backup will never pass the settlement gate, and local recovery is in vain. Now it is clearly required: Save the copy of JSON in the final result block **as is** (there are a lot of fields, including `phases`/`acceptance`/`artifacts`/`departmentSummary`); add only `planId` and `subtaskId` at the outermost level. The platform does not adopt summary backups.
- **③ The gap prompt for successful homing is changed to the truthful copy**: When there is one less `}` at the end of the result block, `acceptance`/`artifacts` will be swallowed into `phases`; the platform has automatically returned them and read 5 acceptance, but the old prompt reads "If acceptance" "It is located after the error point and will be cut out together", which makes the subtitle session think that evidence has been cut off, and tends to rewrite the entire block (which costs token and expands the error area), and also covers up the gap that "only A2 is missing" that really needs to be filled. Now when the homing is successful, it will be truthfully stated which fields have been honed, how many acceptance have been read, and only the missing number is required.

## 2. DeepSeek Harness 0.2.3-alpha.2 deep compatibility repair

- **Fix 100% error reporting in the Kanban interface (503 Authentication service unavailable)**: `0.2.3-alpha.2` removed `connection.requestRejection(req)` and replaced it with `WebServer.register({ auth })` through `webserver/authorize` to complete the Host/Origin/Cookie/Token verification and release the released `peer: PeerScope` is passed to `handler(req, res, peer)` as the third parameter. This version explicitly declares `auth: 'required'` in `/dsh-workplan/plans` and transparently transmits `peer`, and explicitly declares `auth: 'anonymous'` in `/dsh-workplan/vendor/chart.umd.js`; `runtime.route()` is sequentially compatible with the old version `requestRejection`, the new version `PeerScope` and `connection.admit(request)` Direct adjustment, strict fail-closed when no authenticator is available or rejected; front-end `fetchPlans` explicitly comes with `credentials: 'same-origin'` to ensure stable delivery of `HttpOnly; SameSite=Strict` session Cookie.
- **Fix tool JSON Schema strict subset verification error**: `dsh-tools` now accepts only a simplified subset (keywords `type/oneOf/properties/required/additionalProperties/items/enum/const`, plus the annotations `description/title/default/examples`). Removed non-subset keywords (`minItems`/`maxItems` and `minimum`/`maximum`) from `dsh_workplan_replan.changes` and `dsh_workplan_delegate.timeNotice.declaredMinutes`; the 14 tools' `parameters`/`output.schema` and `plannerOutputSchema` all have zero violations, and the runtime hard checks on upper and lower bounds remain unchanged (0 and 10081 minutes are still discarded).
- **Adapt to `planMode` detection under preset isolation domain**: `dsh-plan-mode` is moved into the default `isolate: { planMode: true }` isolation domain of each session. `isPlanModeActive` automatically falls back to sessionpreset domain `planMode.get(agent)` and session persistent `plan/mode` events when `sessionProjections.snapshot(session, ['plan'])` is missing. Plan mode is no longer missed in cold recovery and preset switching scenarios.
- **system prompt literal protection and new Shell tool write protection**: The main session global section and the sub-session shadow section are explicitly declared `interpolate: false` to prevent the template interpolator from throwing an error due to accidental `{{...}}`; `isShellLikeToolName` extends coverage to 0.2.3 `pwsh` and `persistent_bash` are newly added to preset.

## 3. Verification and synchronization with version

- Added `tests/dsh-023-compat.test.ts`: five branches for dual-generation authentication (old `requestRejection` reject/release/throw error, new `PeerScope` release/reject, `connection.admit` three results, and fail-closed when no authenticator is present), three-layer detection for `isPlanModeActive`, zero strict-subset keyword violations across the 14 tools and the planner, `isShellLikeToolName` coverage of `pwsh`/`persistent_bash`, and static assertions for the three host contracts `interpolate: false`, `auth: 'required'/'anonymous'`, and `credentials: 'same-origin'`.
- Added `tests/workplan-332-backup-quality.test.ts`: summary backup shall not cover the better report of this time (refuse to adopt → feedback with real gap → done after supplementary report), feedback will be blocked according to the real gap after exhaustion, blocked backup will only be taken with `question`, full legal backup will still be taken at one time, the return copy shall be true, and prompt will indicate the original backup.
- Corrected three old assertions that expired with this version: the `timeNotice` boundary assertion of `delegate` was changed to "Description states 1..10080 + code hard verification", and the two version assertions were upgraded to 3.3.2.
- The full amount of regressiontest, type check and build product passed simultaneously.
- version synchronization: `package.json` / `package-lock.json` / `src/host.ts` / `CHANGELOG.md` / three copies of README / `tests/fixtures/tool-surface.json` all `3.3.2`.

## install and upgrade

```bash
dsh plugin --profile web add dsh-workplan@3.3.2
```

After installation, please **manually restart Web** (this plugin will not restart any process by itself), and then use `dsh_workplan_status` to confirm `version=3.3.2`.

## Known boundaries (truthfully stated)

- This version still does not change the strictness of "missing is never done": when evidence is incomplete, subtask still cannot be recorded as completed. The only difference is that **diagnostics is accurate and will feed back the supplementary report first**, instead of blocking and freezing downstream once.
- If plan has been corrupted due to historical defect writing (such as 11 items of All blocked), upgrade will not automatically recalculate the historical ledger; please follow the recovery instructions given by main agent and continue running `dsh_workplan_dispatch` on the original session (completed items will not be rerun).

# Functional Specification (ADV_FSP.1 alignment)/Functional Specification

> Object (TOE): dsh-workplan plugin v1.12.0 ｜ baseline: git HEAD `5fe47a1` ｜ Date: 2026-11-03 ｜ Author: T5 (documentation and compliance evidence)
> Nature: **Public self-assessment documentation**, assessment evidence issued by a non-certification agency. This plugin is not CC certified and this article does not claim any certification.
>
> TOE：dsh-workplan plugin v1.12.0 ｜ Baseline: git HEAD `5fe47a1` ｜ 2026-11-03 ｜ Nature: **public self-assessment**, not accredited-lab evidence. No CC certificate is claimed.

## 0. Covered gaps number / Covered gaps

G-08 (ADV-FSP.1 independent interface specification missing). Verification method: The names of tool come from the `name:` ​​field of `src/host.ts` one by one (L201/338/472/567/633/713/787/873/936), routing comes from `src/runtime.ts` L5516. Anyone can check with `grep -n "name: 'dsh_workplan_" src/host.ts`.

## External interface inventory

TOE externally exposed **2 class interface**: 9 Agent tool (hostinjection is called by the model) + 1 local HTTP routing (panel data source).

### 1.1 Agent tool (14)/ Agent tools

| # | tool | caller | Purpose (one sentence) | Key parameters | failure/rejection behavior |
|---|---|---|---|---|---|
| 1 | `dsh_workplan_dispatch` | main agent | dispatchplan execution (2.5.2 starts from dispatch for the first time to force main agent, two rounds of deep thinking protocol) | `planId?`, `mode: wait/async`, `deepThink{problemAnalysis, approach, approachBasis}` (required for the first time) | No plan/duplicate dispatch idempotent return; first time dispatch undelivered/unqualified after two rounds of consideration, the product is hard rejected `MAIN_DEEP_THINK_MISSING` / `MAIN_DEEP_THINK_INCOMPLETE` (subagent is not started), durable after registration Persistence, continuation/restart playback file reading is released, re-planning and new plan must be resubmitted; `complete:false` means it is not completed and must be continued. |
| 2 | `dsh_workplan_status` | main agent (read only) | Check the real-time status of each subtask | `planId?` | Read only, no side effects |
| 3 | `dsh_workplan_update` | main agent | Write back subtask status/evidence/acceptance | `subtaskId`, `status`, `verification`, `acceptance[]` | done requires structured+pass, otherwise `deliveryReady=false`; changing the judgment during execution requires `force` |
| 4 | `dsh_workplan_replan` | main agent | Replan when requirements change | `reason`, `changes[]` | The call returns `REPLAN_PLAN_RUNNING` during execution, and the changes are not lost. |
| 5 | `dsh_workplan_cancel` | main agent | Cancelplan (or transfer of responsibility) | `planId?`, `reason`, `disposition`, `supersededBy?` | supersede requires V1–V8 to be recalculated, if any one is not satisfied, `SUPERSEDE_*` is returned |
| 6 | `dsh_workplan_followup` | main agent | Reissue instructions to direct subsession | `sessionId`, `message` | Indirect sub-session will always be rejected |
| 7 | `dsh_workplan_instruct` | main agent | Issue a decision to the "To Be Instructed" subtask | `subtaskId`, `instruction` | Only lines with `closure=escalated` are accepted |
| 8 | `dsh_workplan_escalate` | subagent | subtask report for instructions when encountering obstacles | `question`, `options?`, `needs?` | After calling, subtask is set to "waiting for instructions" |
| 9 | `dsh_workplan_handoff` | main agent (root session only) | Handling cross-department requirements | `action: list/assign/resolve/close` | Non-root session rejected |
| 10 | `dsh_workplan_verify` | subagent (phase three) | Verification three phaseevidence and acceptance coverage (planning is the product of two rounds of in-depth thinking, approachBasis is required, 2.5.1) | `phases`（planning/execution/verification） | phase one/two returns `PHASE_GATE`; evidence gap returns `VERIFICATION_INCOMPLETE`; passing verification does not mean completion |
| 11 | `dsh_workplan_lessons` | Root session/subagent (read only) | View permanent lesson memory (`list` / `search` / `stats`) | `action`、`department`、`query`、`limit` | Read only, do not write plan status, do not provide write action; memory can only be written by the completion judgment after phase three replications pass. |
| 12 | `dsh_workplan_delegate` | department leadsubagent (2.3.9; 2.5.0 enhanced) | The third level dispatch: First submit the products of "two rounds of in-depth thinking" (the first round is a comprehensive, comprehensive, and in-depth review of your own task, and the second round is to clarify methods, processes, and steps based on its All results), and then split the task into simpler individual tasks and assign them to many top leaders and team members in the department. | `action: review/dispatch/status/self_effort`, `consolidation{problemAnalysis, approach, approachBasis, assignments[], taskReasoningEffort?}`, self_effort carries `reasoningEffort+complexityRationale+deepThink{problemAnalysis, approach, approachBasis}` (2.5.2 leaf execution front hard gate) | Non-department lead child session (root session / third-layer leaf) is rejected; `dispatch` returns `DELEGATE_CONSOLIDATION_MISSING` when `review` is not registered; the two-round product is missing approach/approachBasis and returns `DELEGATE_CONSOLIDATION_INCOMPLETE` (2.5.1); the division of labor table is missing expert or member and returns `DELEGATE_ROLE_MIX_REQUIRED`; The out-of-bounds reasoning level is clamped and left traces according to the model family set; `taskReasoningEffort` returns illegally `DELEGATE_TASK_EFFORT_INVALID`, if legal, the status line is written after clamping `effortOverride` (five-level whitelist disinfection + durable playback + attempt to reset without clearing), each activation of the dispatch chain goes through `resolveTaskEffort` Read it first, the subordinate tier takes the self-configuration of member self_effort as the authority (division of labor table file is only recommended; inheritance is only compatible with old plan playback); the subordinate session `maxDepth:2`, the fourth layer is hard rejected by the depth limit of host |

| 13 | `dsh_workplan_hold` | main agent (root session only) | Approval gate·Explicit press and hold: Set the undistributed plan to "No dispatch before user approval" (3.0.0 local fix; and task anchor keyword recognition are double insurance) | `planId?`, `reason` | Dispatched plan rejected; returned idempotently when held |
| 14 | `dsh_workplan_release` | main agent (root session only) | Approval gate·Release and run: dispatch immediately after the registered user approves the trace (`gateHistory`, durable playback is not lost), the semantics are the same as `dsh_workplan_dispatch` The same set of gates | `planId?`, `note`, `deepThink?`, `mode?` | Non-held plan returns `NOT_HELD`; after being lifted, if dispatch is rejected by deepThink and other gate, the gate remains lifted, and there is no need to start again if the facts are recognized. |

### 1.2 HTTP routing (1)/ HTTP route

| routing | method | Purpose | safety head | Description |
|---|---|---|---|---|
| `/dsh-workplan/plans` | GET | Returns the plan status data required by panel | `x-content-type-options: nosniff`, `referrer-policy: no-referrer` (`HARDENING_HEADERS`, see `tests/security-headers.test.ts`) | All paths other than this path will be rejected (`src/runtime.ts` L5516); read-only, no write interface |

### 1.3 host Lifecycle subscriptions (5)/Host lifecycle subscriptions

These events are the internal collaboration entrances of the plugin and DSH hosts, not the new models tool or HTTP routing.

| event | Trigger time | This plugin behavior | Boundaries and failure protection |
|---|---|---|---|
| `agent/pre-step` | Before starting the model step | Identify the real task and start background planning; allow different real task of subsequent steps to replace the old plan during in-flight planning | Non-root session, internal notification, social/status/empty resume does not start or Cancel planning; same as task deduplication |
| `agent/inbox/inserted` | followup/queue messages enter live inbox | When the end is waiting for the old plan, the old plan will be stopped when the real human task joins the queue to prevent the old results from being overwritten late. | Only recognize human messages with `source.kind=user` or omitted; same as task, status issues and internal workplan notifications are not Cancel; old plans exit silently with `superseded + AbortController` |
| `agent/created` | Before any Agent is created and published to registry | [3.1.6] subagent's `agent.ctx` registers the system-prompt section (sub-session prompt) with the same name, covering the global "main agent exclusive section", and removes the 5,354-character main agent guide from each step of department lead/expert injection; the root session does not move | Read-only `session.header` (parentSession/origin/delegationDepth) determines the role; WeakSet guarantees only one registration per Agent; any exception fail-open (retains the global segment, only overpays for token, does not affect capabilities); does not change toolpermission and any judgment logic |
| `agent/turn-stopping` | Natural ending and next-step inbox is empty | Wait for the settlement of the plan in progress, and return the success/downgrade/clarification results to main agent at once; then execute the existing unfinished and approved gates | If another plan takes over during the waiting period, the old waiter exits; after the handed-in of held plan, it still waits for user approval and does not enter repeated steer. |
| `llm/stream` | Each model streaming call (waterfall) | [3.2.9] read-only observes `usage` block, accumulates `cacheReadTokens/cacheWriteTokens` according to session, for `dsh_workplan_status` to display; transparently transmits All block, does not rewrite the request | Only call `next()` once; `DSH_WORKPLAN_CACHE_METER=0` Off; Mounting/accounting exception fail-open, does not affect model calling |

### 1.4 Interfaces that do NOT exist (negative statement)/Interfaces that do NOT exist

- No network outbound calls, no telemetry reporting (zero runtimedependency, `package.json` `dependencies` are empty).
- No authentication/account system (see ST assumption A-1: host environment has been authenticated, TOE does not authenticate itself).
- Nothing is written to layer HTTP/Deleterouting.

## 2. SFR corresponds to / SFR trace

The interface behavior corresponds to ST (`docs/cc/SECURITY-TARGET.md`) SFR: audit trace → FAU_GEN (full status change file); access control → FDP_ACC/ACF (file sandbox + presented-write-guard); domain isolation → FPT_SEP (child session isolation); session termination → FTA_SSL (responsible person/expert execution no total duration, single, idle or no receipt hard deadline; old deadline configuration with deadline Only historical playback, no timer is generated; user Cancel, real error and evidence/quality gate are still valid).

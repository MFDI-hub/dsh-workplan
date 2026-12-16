"use strict";
/**
 * Client half of dsh-workplan.
 *
 * Plain React only: no imports from DeepSeek Harness client packages. The
 * sidebar page, the inline turn card, and the two tool rows all read the same
 * same-origin host route and render defensively behind an error boundary.
 */
window.__ModuleLoader__.load({
    id: 'dsh-workplan',
    factory(require) {
        const React = require('react');
        const h = React.createElement;
        const PANEL_ID = 'workplan';
        const NS = 'dsh-workplan';
        const { useState, useEffect, useCallback, useMemo } = React;
        // [D-11] panel are collectively called "execution roles": role is still a free text field, only eliminating the caliber conflict between "responsible person" and "role".
        const LOCALE = {
            "zh": {
                "panel": "task progress",
                "groupLive": "In progress",
                "groupDone": "Completed",
                "groupEnded": "ended",
                "groupLiveHint": "It’s not over yet, it’s progressing or will soon",
                "groupDoneHint": "All completed and concluded",
                "groupCollapse": "Collapse",
                "groupExpand": "Expand",
                "groupNeeds": "Need processing",
                "groupLiveEmpty": "There is no ongoing task",
                "groupDoneEmpty": "Not yet completedtask",
                "groupEndedEmpty": "There are no completed but unfinished task",
                "groupSummary": "Unfinished {open} / Completed {done} (completion rate {pct}%)",
                "groupSummaryNoRate": "Not completed {open} / Completed {done} (completion rate no data yet)",
                "groupAria": "Group {title}, {plans} plan, a total of {total} pieces of specific work, {done} pieces have been completed, the completion rate is {pct}%. Among them, the {active} file is being processed, the {blocked} file is stuck, and the {pending} file has not been started yet.",
                "groupAriaEmpty": "Group {title}, {plans} plan, no specific work items yet.",
                "groupPlansLabel": "plan",
                "chartGroups": "planQuantity and completion status",
                "chartOpen": "Not over",
                "chartDone": "Completed",
                "chartLive": "Completeness of outstanding plans (by work item)",
                "chartMore": "There are also {n} unfinished plan that have not been drawn into the chart",
                "title": "task progress: Understand at a glance",
                "subtitle": "Explain in plain language: what to do now, who is doing it, which step to achieve, and what to do next.",
                "helpTitle": "Read these three sentences first",
                "helpWhat": "this matter",
                "helpWho": "who is doing it now",
                /* [1.8.5] It is not allowed to write "Who is working on it now" under the "completed" plan. */
                "helpWhere": "Where to stop?",
                "helpNext": "what to do next",
                "helpNobody": "Not started yet",
                "helpDone": "All done",
                "helpNextDone": "No next steps, this thing is done",
                "helpWaitActive": "Wait until this step is completed before moving on to the next one",
                "helpNoPlan": "No work scheduled yet",
                "nowRemaining": "{n} items left",
                "helpHint": "Responsible team = who will do it; specific work = one thing to be done; stuck = someone needs to handle it.",
                "handleBlocked": "Process first",
                "resumeReady": "Saying \"Continue running this plan\" to main agent will continue from where it was blocked (completed runs will not be repeated)",
                "resumeLeft": "Can still run",
                "resumeTimes": "times",
                "resumeExhausted": "The automatic continuation quota has been exhausted and main agent needs to take over directly to complete it.",
                "refresh": "Refresh",
                "updatedAt": "updated on",
                "loading": "Reading task progress...",
                "empty": "Not yet task progress",
                "emptyHint": "Send a sentence first to explain what you want to do, and the system will automatically arrange the steps and execution roles.",
                "error": "Read failed",
                "retry": "retry",
                "phase": {
                    "pending": "Not started yet",
                    "planning": "Arranging",
                    "clarify": "Waiting for information",
                    "executing": "doing",
                    "integrating": "Finishing up",
                    "done": "Completed",
                    "blocked": "stuck",
                    "paused": "When the budget is used up, you can continue running",
                    "degraded": "Arrangement failed",
                    "cancelled": "Already Cancel",
                    "superseded": "Has been taken over by plan",
                    "ended": "Ended, can continue"
                },
                "status": {
                    "pending": "Not started yet",
                    "in_progress": "doing",
                    "done": "Done",
                    "blocked": "stuck"
                },
                "handoff": {
                    "open": "To be disposed",
                    "routed": "assigned",
                    "answered": "Replied",
                    "closed": "No action required"
                },
                "handoffs": "Cross-department requirements",
                "delegates": "The third level (the world’s top expert)",
                "delegateExpert": "expert",
                "delegateMember": "expert",
                "delegateStatus": {
                    "running": "Executing",
                    "done": "Completed",
                    "failed": "failed",
                    "timeout": "timeout",
                    "rejected": "dispatchrejected",
                    "blocked": "blocked"
                },
                "delegateCompletionSummary": "Subordinate completion status: {done}/{total} completed",
                "delegateAwaitingSummary": "The subordinates' expert have all been completed and are waiting for the person in charge of the bank to verify and summarize them; the \"unfinished\" of the bank's Show only means that the summary has not been completed, but does not mean that the expert has not been completed.",
                "dept": {
                    "engineering": "Engineering R&D",
                    "research": "research analysis",
                    "design": "design",
                    "product": "Products",
                    "data": "data",
                    "qa": "Quality verification",
                    "security": "safe",
                    "devops": "Operation and maintenance",
                    "writing": "documentationWriting",
                    "operations": "Operation",
                    "legal": "Legal compliance",
                    "finance": "Finance",
                    "unknown": "Unknowndepartment"
                },
                "stats": {
                    "done": "Done",
                    "blocked": "stuck",
                    "inProgress": "doing",
                    "pending": "Not started yet",
                    "progress": "overall progress"
                },
                "steps": "Do it in several steps",
                "stepPrefix": "No.",
                "stepSuffix": "step",
                "workPrefix": "Specific work",
                "who": "Responsible for the team",
                "person": "Execution role",
                "what": "what to do",
                "how": "how to do",
                "doneWhen": "How to do it well",
                "willDeliver": "Finished delivery",
                "waitFor": "Have to wait",
                "blockedReason": "Reason for stuck",
                "pendingReason": "The reason why it’s not finished yet",
                "lastErrorNote": "Failure record of the previous round (completed, only archived)",
                "notDeliverable": "Can't deliver yet",
                "notDeliverableHint": "\"Zqx1qzx is finished\" does not mean \"can be delivered\": Delivery also requires that each line has a verifiable evidence. Here are the parts that didn’t pass.",
                "progressLabel": "Progress",
                "closureReported": "reported",
                "closureDone": "Completed · To be reported",
                "closureAssigned": "Sent · Awaiting response",
                "closureAcknowledged": "Responded · Executing",
                "closureInstructed": "Instructions given · To be executed",
                "closureEscalated": "Wait for your decision",
                "closureRunning": "Executing",
                "closureNoAck": "The instruction has not been carried out yet",
                "changePending": "Changes in requirements need to be implemented",
                "changePendingHint": "The changes you proposed during execution have been recorded, and the running task will not be overwritten midway through this round; after the end of this round, it will be re-planned according to new requirements, and the changes that have been issued will not be lost.",
                "closureReplanned": "Replanned",
                "closureReplannedTo": "Replanned → Revised {ids}",
                "more": "More details (it won’t affect understanding if you don’t read it)",
                "why": "Why is this arranged?",
                "whyHint": "Find out the most critical issues first and then solve them in order; check each step before deciding on the next step.",
                "advanced": "Professional Notes",
                "advancedHint": "The following are fields for R&D personnel, novices can skip them.",
                "noBlocked": "No stuck work",
                "analysis": "Why is this arranged?",
                "taskUnderstanding": "task Description",
                "deliverable": "The final thing to hand over",
                "successCriteria": "After it is done, it should reach",
                "constraints": "Restrictions that cannot be violated",
                "knownFacts": "Things that have been confirmed",
                "unknowns": "Things that are still uncertain",
                "assumptions": "I think so for now",
                "contradictions": "Difficulty analysis",
                "primaryContradiction": "The most critical question",
                "evidence": "Basis",
                "whyPrimary": "why it is most critical",
                "secondary": "Other questions",
                "transformation": "Under what circumstances will it change?",
                "checkpoint": "After completing this step, check first",
                "subtasks": "Specific work",
                "expandAllWork": "ExpandThis step All works",
                "collapseAllWork": "CollapseThis step All works",
                "role": "Execution role",
                "objective": "what to do",
                "method": "how to do",
                "inputs": "Required before starting",
                "outputs": "Finished delivery",
                "dependsOn": "Have to wait",
                "acceptance": "How to do it well",
                "risk": "possible problems",
                "summary": "result",
                "risks": "Issues that need attention",
                "likelihood": "possibility",
                "level": { "low": "less likely", "medium": "possible", "high": "More likely" },
                "impact": "influence",
                "mitigation": "how to avoid",
                "trigger": "What happens?",
                "verification": "How to prove that you did it right?",
                "item": "Check items",
                "practiceLoop": "Four steps to do things",
                "plan": "First plan",
                "do": "DIY",
                "check": "See the results",
                "act": "Readjust",
                "planId": "internal number",
                "degraded": "Auto-scheduling failed",
                "degradedHint": "This time department Agent was not started. Please explain the reason first and then retry after confirmation.",
                "viewHint": "Look at \"task progress\" on the left to see who is doing it.",
                "toolUpdateTitle": "Update work status",
                "toolDispatchTitle": "rearrange work",
                "toolFailed": "failed",
                "toolPreparing": "In preparation",
                "toolRunning": "doing",
                "toolDone": "Done",
                "toolArgs": "parameters",
                "noResult": "No result yet",
                "sessionCount": "task",
                "taskBreakdown": "split into",
                "subtaskCount": "specific work",
                "workItems": "Assign work",
                "overview": "Progress overview",
                "statusChart": "state distribution",
                "taskChart": "progress of each task",
                "backToTop": "back to top",
                "jumpToTask": "Jump to task details",
                "scopeAll": "Summary of the current session latest plan",
                "scopeThis": "Benplan",
                "vizStageTitle": "step by step progress",
                "vizOverall": "overall progress",
                "allPlansHint": "The above is the total of the latest plans of each country; the historical plans are not summarized here, and each card below only counts the current plan.",
                "trimNotice": "The plan data is too large, some session or details have been omitted on the server, and only a subset is currently displayed; reduce the scope or session before viewing the complete data.",
                "openHint": "Open \"task progress\" on the left to see the complete arrangement.",
                "timeNegotiation": "Execution time (no time limit)",
                "noTimeLimit": "There is no time limit for the execution of department lead and the world's top expert; the estimate is for reference only and will not affect the completion of acceptance",
                "reasoningEffort": "reasoning level",
                "estimateMinutes": "Estimated duration (information only)",
                "negotiatedCeiling": "Historical upper limit (expired)",
                "derived": "historical derivation",
                "negotiatedDeadline": "History end (expired)",
                "startedAtLabel": "start time",
                "remaining": "Remaining",
                "minutes": "minutes",
                "seconds": "seconds",
                "timeExtensions": "Historical extension records (no longer in effect)",
                "startNotice": "Construction start estimate (information only)",
                "timeWarning": "Historical time reminder",
                "pendingAdjudication": "History pending decisionmarker",
                "pendingAdjudicationHint": "This is an old record; there is currently no execution deadline, subject to actual results, acceptanceevidence, or user cancellation.",
                "noticeChannel": "preview channel",
                "noticeChannelObserved": "Delivery observed",
                "noticeChannelAwaiting": "Waiting for observation",
                "noticeChannelNotObserved": "No delivery observed",
                "reason": "Reason",
                "leaderEstimateFull": "The sum of all subordinates’ estimated work starts: {minutes} minutes ({reported}/{expected} have been reported)｜It is only used for coordination and does not constitute a time criterion",
                "leaderEstimatePartial": "The partial sum of the subordinate's start estimate: {minutes} minutes ({reported}/{expected} has been reported to {gaps})｜The partial sum of Show will be truthful if not fully reported, and it will not affect the completion of acceptance",
                "leaderEstimateOver": "Estimated total of {minutes} minutes (information only, no timeout or completion limit)",
                "leaderEstimateMissing": ", missing: {names}",
                "leaderEstimateFailed": ", submission failed: {names}",
            },
            "en": {
                "groupLive": "In progress",
                "groupDone": "Completed",
                "groupEnded": "Ended",
                "groupLiveHint": "Not finished yet — running or about to run",
                "groupDoneHint": "All work finished and wrapped up",
                "groupCollapse": "Collapse",
                "groupExpand": "Expand",
                "groupNeeds": "needs attention",
                "groupLiveEmpty": "No work in progress",
                "groupDoneEmpty": "Nothing completed yet",
                "groupEndedEmpty": "No ended-but-unfinished plans",
                "groupSummary": "Open {open} / done {done} ({pct}% complete)",
                "groupSummaryNoRate": "Open {open} / done {done} (completion rate unavailable)",
                "groupAria": "{title} group: {plans} plan(s), {total} work item(s), {done} done, {pct}% complete. Right now {active} in progress, {blocked} blocked, {pending} not started.",
                "groupAriaEmpty": "{title} group: {plans} plan(s), no work items yet.",
                "groupPlansLabel": "plan(s)",
                "chartGroups": "Plan count and completion",
                "chartOpen": "Open",
                "chartDone": "Completed",
                "chartLive": "Open plans by work item",
                "chartMore": "{n} more open plans not drawn",
                "panel": "Task progress",
                "title": "Task progress at a glance",
                "subtitle": "Plain language: what this is, who is doing it, how far along it is, and what happens next.",
                "helpTitle": "Start with these three",
                "helpWhat": "This task",
                "helpWho": "Who is doing it now",
                "helpWhere": "Where it stopped",
                "helpNext": "What happens next",
                "helpNobody": "Not started yet",
                "helpDone": "Everything is done",
                "helpNextDone": "Nothing next; this task is complete",
                "helpWaitActive": "Wait for this step to finish, then continue",
                "helpNoPlan": "No work has been scheduled yet",
                "nowRemaining": "{n} item(s) left",
                "helpHint": "Team = who does it; work item = one thing to finish; stuck = a person needs to help.",
                "handleBlocked": "Fix first",
                "resumeReady": "Tell the main agent to resume this plan; it continues from the blocked step without re-running finished work",
                "resumeLeft": "resumable",
                "resumeTimes": "times",
                "resumeExhausted": "The automatic resume budget is used up; the main agent has to finish this directly",
                "refresh": "Refresh",
                "updatedAt": "Updated",
                "loading": "Loading task progress…",
                "empty": "No task progress yet",
                "emptyHint": "Send one sentence about what you need; the system will lay out the steps and owners.",
                "error": "Could not load",
                "retry": "Retry",
                "phase": {
                    "pending": "Not started",
                    "planning": "Planning",
                    "clarify": "Waiting for info",
                    "executing": "In progress",
                    "integrating": "Wrapping up",
                    "done": "Done",
                    "blocked": "Stuck",
                    "paused": "Paused (budget spent)",
                    "degraded": "Planning failed",
                    "cancelled": "Cancelled",
                    "superseded": "Taken over by another plan",
                    "ended": "Ended (resumable)"
                },
                "status": {
                    "pending": "Not started",
                    "in_progress": "In progress",
                    "done": "Done",
                    "blocked": "Stuck"
                },
                "handoff": {
                    "open": "Open",
                    "routed": "Assigned",
                    "answered": "Answered",
                    "closed": "No action"
                },
                "handoffs": "Cross-team needs",
                "delegates": "Third tier (experts/members)",
                "delegateExpert": "expert",
                "delegateMember": "member",
                "delegateStatus": {
                    "running": "running",
                    "done": "done",
                    "failed": "failed",
                    "timeout": "timeout",
                    "rejected": "rejected",
                    "blocked": "blocked"
                },
                "delegateCompletionSummary": "Delegate completion: {done}/{total} done",
                "delegateAwaitingSummary": "All delegated experts are done; this row is waiting for the team lead to verify and summarize. “Not finished” here means the summary is not closed, not that the experts failed.",
                "dept": {
                    "engineering": "Engineering",
                    "research": "Research",
                    "design": "Design",
                    "product": "Product",
                    "data": "Data",
                    "qa": "QA",
                    "security": "Security",
                    "devops": "DevOps",
                    "writing": "Writing",
                    "operations": "Operations",
                    "legal": "Legal",
                    "finance": "Finance",
                    "unknown": "Unknown department"
                },
                "stats": {
                    "done": "Done",
                    "blocked": "Stuck",
                    "inProgress": "In progress",
                    "pending": "Not started",
                    "progress": "Overall"
                },
                "steps": "Steps",
                "stepPrefix": "Step",
                "stepSuffix": "",
                "workPrefix": "Work item",
                "who": "Team",
                "person": "Execution role",
                "what": "What to make",
                "how": "How",
                "doneWhen": "How we know it is good",
                "willDeliver": "What it delivers",
                "waitFor": "Waits for",
                "blockedReason": "Why it is stuck",
                "pendingReason": "Why it is not finished yet",
                "lastErrorNote": "Previous attempt's failure (done, kept for the record)",
                "notDeliverable": "Not deliverable yet",
                "notDeliverableHint": "All rows done does not mean deliverable: every row needs checkable evidence. The gaps are listed below.",
                "progressLabel": "Progress",
                "closureReported": "Reported back",
                "closureDone": "Done · not reported",
                "closureAssigned": "Sent · no reply yet",
                "closureAcknowledged": "Acknowledged",
                "closureInstructed": "Instruction sent",
                "closureEscalated": "Needs your call",
                "closureRunning": "Running",
                "closureNoAck": "Instruction not started yet",
                "changePending": "Change request pending",
                "changePendingHint": "Your mid-run change is recorded. This round will not rewrite running work; the plan is replanned from your new requirements as soon as this round ends, so nothing is lost.",
                "closureReplanned": "Replanned",
                "closureReplannedTo": "Replanned → revised {ids}",
                "more": "More detail (optional)",
                "why": "Why it is arranged this way",
                "whyHint": "Find the most important problem first, solve in order, and check after each step before deciding the next one.",
                "advanced": "Technical notes",
                "advancedHint": "These fields are for engineers; a non-technical reader can skip them.",
                "noBlocked": "Nothing is stuck",
                "analysis": "Why it is arranged this way",
                "taskUnderstanding": "What this task means",
                "deliverable": "What you will get",
                "successCriteria": "What good looks like",
                "constraints": "Rules we cannot break",
                "knownFacts": "Confirmed facts",
                "unknowns": "Still unknown",
                "assumptions": "Temporary assumptions",
                "contradictions": "Key difficulty",
                "primaryContradiction": "The most important problem",
                "evidence": "Evidence",
                "whyPrimary": "Why it matters most",
                "secondary": "Other problems",
                "transformation": "What could change it",
                "checkpoint": "Check before moving on",
                "subtasks": "Work items",
                "expandAllWork": "Expand all items",
                "collapseAllWork": "Collapse all items",
                "role": "Execution role",
                "objective": "What to make",
                "method": "How",
                "inputs": "Needed first",
                "outputs": "What it delivers",
                "dependsOn": "Waits for",
                "acceptance": "How we know it is good",
                "risk": "Possible problem",
                "summary": "Result",
                "risks": "Things to watch",
                "likelihood": "Likelihood",
                "level": { "low": "Unlikely", "medium": "Possible", "high": "Likely" },
                "impact": "Impact",
                "mitigation": "How to avoid",
                "trigger": "What triggers it",
                "verification": "How we prove it is right",
                "item": "Check",
                "practiceLoop": "Four working steps",
                "plan": "Plan",
                "do": "Do",
                "check": "Check",
                "act": "Adjust",
                "planId": "Internal ID",
                "degraded": "Planning failed",
                "degradedHint": "No department agents were started. Explain why, confirm, then retry.",
                "viewHint": "Open “Task progress” on the left to see who is doing what.",
                "toolUpdateTitle": "Update work status",
                "toolDispatchTitle": "Arrange the work again",
                "toolFailed": "Failed",
                "toolPreparing": "Preparing",
                "toolRunning": "Running",
                "toolDone": "Done",
                "toolArgs": "Arguments",
                "noResult": "No result yet",
                "sessionCount": "tasks",
                "taskBreakdown": "split into",
                "subtaskCount": "work items",
                "workItems": "Work items",
                "overview": "Progress overview",
                "statusChart": "Status mix",
                "taskChart": "Progress by task",
                "backToTop": "Back to top",
                "jumpToTask": "Jump to task details",
                "scopeAll": "Latest plan per live session",
                "scopeThis": "This plan",
                "vizStageTitle": "Step progress",
                "vizOverall": "Overall progress",
                "allPlansHint": "These totals cover the latest plan in each live session; older plans are not included. Each card below counts only its own plan.",
                "trimNotice": "The plan data was too large, so some sessions or details were omitted on the server; only a subset is shown. Narrow the scope to see the full data.",
                "openHint": "Open “Task progress” on the left for the full plan.",
                "timeNegotiation": "Execution time (no limit)",
                "noTimeLimit": "Department leads and domain experts have no execution time limit; estimates are informational and do not affect acceptance",
                "reasoningEffort": "Reasoning effort",
                "estimateMinutes": "Estimate (informational)",
                "negotiatedCeiling": "Historical ceiling (inactive)",
                "derived": "historical derived value",
                "negotiatedDeadline": "Historical deadline (inactive)",
                "startedAtLabel": "Started at",
                "remaining": "remaining",
                "minutes": "min",
                "seconds": "s",
                "timeExtensions": "Historical extensions (inactive)",
                "startNotice": "Start estimate (informational)",
                "timeWarning": "Historical time notice",
                "pendingAdjudication": "Historical pending-decision marker",
                "pendingAdjudicationHint": "Legacy record only; there is no execution deadline. Results, acceptance evidence, or explicit user cancellation determine completion.",
                "noticeChannel": "Notice channel",
                "noticeChannelObserved": "Delivery observed",
                "noticeChannelAwaiting": "Awaiting observation",
                "noticeChannelNotObserved": "Delivery not observed",
                "reason": "reason",
                "leaderEstimateFull": "Sum of all delegate start estimates: {minutes} min ({reported}/{expected} reported) | Coordination only, not a time criterion",
                "leaderEstimatePartial": "Partial sum of delegate start estimates: {minutes} min ({reported}/{expected} reported{gaps}) | Informational only; incomplete estimates do not affect acceptance",
                "leaderEstimateOver": "Estimate total: {minutes} min (informational; no timeout or completion limit)",
                "leaderEstimateMissing": ", missing: {names}",
                "leaderEstimateFailed": ", delivery failed: {names}",
            }
        };
        function flattenLocale(source, prefix = '', out = {}) {
            for (const [key, value] of Object.entries(source)) {
                const full = prefix ? `${prefix}.${key}` : key;
                if (value && typeof value === 'object' && !Array.isArray(value)) {
                    flattenLocale(value, full, out);
                }
                else {
                    out[full] = String(value);
                }
            }
            return out;
        }
        const CSS = `
.dsh-wp, .dsh-wp *, .dsh-wp *::before, .dsh-wp *::after { box-sizing: border-box; }
.dsh-wp {
  /* User-selected status colors: done = sky blue, in progress = orange. */
  --dsh-wp-done: #0ea5e9;
  --dsh-wp-active: #f97316;
  /* Adaptive color for text/stroke: mixed with the main text color, light color theme automatically becomes darker, dark color theme automatically becomes lighter.     The naked brand color is only 2.77 / 2.80:1 on a white background, and the 18px and 12px text are not up to standard (WCAG 4.5:1). */  /* Bottom line: Old browsers that do not support color-mix (Safari <16.2 / Chrome <111) return the main text color.     The readability is not degraded, but the hue is lost; when supported, it is overwritten by @supports below to a mixed color. */  --dsh-wp-done-text: var(--dsw-alias-label-primary);
  --dsh-wp-active-text: var(--dsw-alias-label-primary);
  /* T6 — zero-dependency completion ring: arc #0284c7 in shallow #fafafb 3.93:1 / deep #1b1c1f 4.16:1 (≥3:1 graphics contrast);     Use neutral gray for the bottom tank instead of brand color to avoid misinterpretation of "unfinished part" as status color. */  --dsh-wp-done-ink: var(--dsh-wp-done-text);
  --dsh-wp-ring-track: rgba(148,163,184,.30);
  /* 1.5.0 — Progress area graphing: neutral rails making up bars/phase slots, and 0% zero rails (≥3:1 graph contrast). */  --dsh-wp-track: rgba(148,163,184,.22);
  --dsh-wp-track-strong: rgba(100,116,139,.80);
  min-width: 0;
  width: 100%;
  height: 100%;
  max-height: 100dvh;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-y: contain;
  touch-action: pan-y;
  scrollbar-gutter: stable;
  container-type: inline-size;
  container-name: dsh-wp;
  padding: clamp(14px, 2.4vw, 24px);
  padding-bottom: calc(24px + env(safe-area-inset-bottom));
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: 14px;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}
.dsh-wp > *:not(.dsh-wp-backtop) { max-width: 1080px; margin-left: auto; margin-right: auto; }
.dsh-wp h1, .dsh-wp h2, .dsh-wp h3, .dsh-wp p { margin: 0; }
/* v1.4.0 — status grouping: in progress vs completed */
.dsh-wp-groups { display: flex; flex-direction: column; gap: 18px; }
.dsh-wp-group { border-radius: 16px; padding: 14px 14px 8px; border: 1px solid var(--dsw-alias-line-1, rgba(148,163,184,.22)); background: var(--dsw-alias-bg-elevated, rgba(148,163,184,.05)); position: relative; overflow: hidden; }
.dsh-wp-group::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 4px; }
.dsh-wp-group--live::before { background: linear-gradient(180deg, #fb923c, #f97316); }
.dsh-wp-group--done::before { background: linear-gradient(180deg, #38bdf8, #0284c7); }
.dsh-wp-group--ended::before { background: linear-gradient(180deg, #94a3b8, #64748b); }
/* T6 — There is an extra line of completion summary in the group header, the bottom padding is 10px → 6px, and both groups are still read on the same screen. */.dsh-wp-group-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 4px 6px 8px; }
.dsh-wp-group-head--btn { width: 100%; min-height: 44px; background: none; border: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; touch-action: manipulation; border-radius: 10px; -webkit-tap-highlight-color: transparent; }
.dsh-wp-group-head--btn:hover .dsh-wp-group-chevron,
.dsh-wp-group-head--btn:focus-visible .dsh-wp-group-chevron { border-color: var(--dsw-alias-label-secondary); }
.dsh-wp-group-head--btn:focus-visible { outline: 2px solid var(--dsw-alias-label-primary); outline-offset: 2px; }
/* collapse chevron: down=Expand, right=collapse (shape encoding, not dependency color) */.dsh-wp-group-chevron { flex: none; width: 7px; height: 7px; border-right: 1.5px solid var(--dsw-alias-label-tertiary, #9ca3af); border-bottom: 1.5px solid var(--dsw-alias-label-tertiary, #9ca3af); transform: rotate(45deg); transition: transform .16s ease; }
.dsh-wp-group--folded .dsh-wp-group-chevron { transform: rotate(-45deg); }
The /* collapse state no longer reduces the transparency of the subline: opacity:.75 will push the light-colored subline to 2.45:1, and the collapse prompt will be borne by the rotated chevron. */@media (prefers-reduced-motion: reduce) { .dsh-wp-group-chevron { transition: none; } }
/* T6 - Group header completion ring: one inline SVG (bottom groove circle + arc circle), zero dependency, no canvas, no third-party library.   The ring is purely decorative (aria-hidden), and the percentage also appears as text in the next line of summary, so it can be read regardless of color. */.dsh-wp-group-ring { position: relative; width: 44px; height: 44px; flex: none; margin-left: auto; display: inline-grid; place-items: center; }
.dsh-wp-group-ring svg { position: absolute; inset: 0; display: block; }
.dsh-wp-group-ring-track { stroke: var(--dsh-wp-ring-track, rgba(148,163,184,.30)); }
/* 1.5.0 — 0% does not mean "no picture": the zero track is bolded to ≥3:1 (rgba(100,116,139,.80)),   The ring is still visible; "No data yet" remains a thin track + "—", the two states are not the same thing visually. */.dsh-wp-group-ring[data-zero="true"] .dsh-wp-group-ring-track { stroke: var(--dsh-wp-track-strong); }
.dsh-wp-group-ring[data-zero="true"] .dsh-wp-group-ring-label { font-size: 12px; font-weight: 800; }
.dsh-wp-group-ring-arc { stroke: var(--dsh-wp-done-ink, #0284c7); transition: stroke-dasharray .28s ease; }
.dsh-wp-group-ring-label { position: relative; font-size: 11px; font-weight: 700; line-height: 1; letter-spacing: -.2px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary, #0f172a); }
@media (prefers-reduced-motion: reduce) { .dsh-wp-group-ring-arc { transition: none; } }
.dsh-wp-group-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
.dsh-wp-group--live .dsh-wp-group-dot { background: #f97316; box-shadow: 0 0 0 4px rgba(249,115,22,.16); animation: dsh-wp-pulse 1.8s ease-in-out infinite; }
.dsh-wp-group--done .dsh-wp-group-dot { background: #0ea5e9; box-shadow: 0 0 0 4px rgba(14,165,233,.14); }
/* [1.6.0] ended: gray dots, no pulses - "nothing is running" is not allowed to be expressed in animation. */.dsh-wp-group--ended .dsh-wp-group-dot { background: #94a3b8; box-shadow: 0 0 0 4px rgba(148,163,184,.16); }
.dsh-wp-group-title { font-size: 15px; font-weight: 700; letter-spacing: .2px; color: var(--dsw-alias-label-primary, #0f172a); }
/* design draft §6.1: orange #f97316 / white ≈2.8:1, blue #0ea5e9 / white ≈2.77:1, both are less than 4.5:1,   The 15px bold font does not count as the legal "large font size", so the main text color is always used for group headers; the brand color is only used for the "face"——   The dots, the left column of the card, and the counting badge have a 14% background color (the text is still the main text color, light/dark theme has the same origin).   The status distinction includes both text (in progress/completed) and shape (left column, collapse chevron), not dependency color. */.dsh-wp-group-count { min-width: 22px; padding: 0 7px; height: 20px; border-radius: 999px; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-primary, #0f172a); font-variant-numeric: tabular-nums; }
.dsh-wp-group--live .dsh-wp-group-count { background: rgba(249,115,22,.14); box-shadow: inset 0 0 0 1px rgba(249,115,22,.34); }
.dsh-wp-group--done .dsh-wp-group-count { background: rgba(14,165,233,.14); box-shadow: inset 0 0 0 1px rgba(14,165,233,.34); }
.dsh-wp-group--ended .dsh-wp-group-count { background: rgba(148,163,184,.16); box-shadow: inset 0 0 0 1px rgba(148,163,184,.36); }
/* WCAG AA: wrong color stack 12% behind red background, light color #ec1313 only 3.70:1; mixed with main text color 20%   Make light colors darker and dark colors lighter, both sets of theme are ≥4.5:1 (actual measurement 5.16:1 / 5.67:1). */.dsh-wp-group-alert { font-size: 12px; font-weight: 650; color: var(--dsw-alias-state-error-primary, #ef4444); color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #ef4444) 80%, var(--dsw-alias-label-primary, #0f172a) 20%); background: rgba(239,68,68,.12); padding: 1px 8px; border-radius: 999px; }
/* T6 — Group header completion summary: First give the plain text "In progress N / Completed M (completion rate x%)",   You can read the progress without clicking or looking at the color. flex-basis:100% makes it occupy an entire row -   In narrow panel (≈292px content width), only the abstract itself (ellipsis + title full text) is truncated,   The group name, counting badge, and completion ring are not squeezed out; the screen reading is done by the aria-label of the group header button to read the complete sentence. */.dsh-wp-group-sub { flex: 0 0 100%; margin-left: 0; min-width: 0; font-size: 12px; line-height: 1.45; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--dsw-alias-label-secondary, #475569); font-variant-numeric: tabular-nums; }
.dsh-wp-group-body { display: flex; flex-direction: column; gap: 10px; padding-bottom: 6px; }
.dsh-wp-group-body--folded { display: none; }
/* The completed feeling of downgrade is borne by the blue left column + group header copywriting; no longer the entire group opacity:.8——   It will press the light-colored secondary text to 3.61:1 and the third-level text to 2.64:1, directly destroying the readability of the main text. */.dsh-wp-group-empty { padding: 12px 4px 18px; font-size: 13px; color: var(--dsw-alias-label-secondary, #64748b); }
.dsh-wp-charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; margin: 2px 0 2px; }
.dsh-wp-chart-card { border-radius: 16px; padding: 12px 14px 10px; border: 1px solid var(--dsw-alias-line-1, rgba(148,163,184,.22)); background: linear-gradient(180deg, rgba(148,163,184,.10), rgba(148,163,184,.02)); min-width: 0; }
.dsh-wp-chart-title { font-size: 12px; font-weight: 650; letter-spacing: .3px; color: var(--dsw-alias-label-secondary, #cbd5e1); margin-bottom: 6px; }
.dsh-wp-chart-canvas { position: relative; height: 200px; min-width: 0; }
/* The chart does not occupy space before it is ready, and the fallback is hidden after it is ready; the two are mutually exclusive to avoid overlapping images */.dsh-wp-charts--fallback .dsh-wp-chart-canvas { display: none; }
.dsh-wp-charts--ready .dsh-wp-fallback { display: none; }
.dsh-wp-fallback { display: flex; flex-direction: column; gap: 10px; padding: 8px 2px 6px; }
.dsh-wp-fallback-bar { display: flex; height: 16px; border-radius: 999px; overflow: hidden; background: rgba(148,163,184,.18); }
.dsh-wp-fallback-live { background: linear-gradient(90deg, #fb923c, #f97316); transition: width .5s ease; }
.dsh-wp-fallback-done { background: linear-gradient(90deg, #38bdf8, #0284c7); transition: width .5s ease; }
.dsh-wp-fallback-legend { display: flex; gap: 16px; font-size: 12px; color: var(--dsw-alias-label-secondary, #cbd5e1); }
.dsh-wp-fallback-legend span { display: inline-flex; align-items: center; gap: 6px; }
.dsh-wp-fallback-key { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
.dsh-wp-fallback-key--live { background: #f97316; }
.dsh-wp-fallback-key--done { background: #0ea5e9; }
@keyframes dsh-wp-pulse { 0%,100% { box-shadow: 0 0 0 4px rgba(249,115,22,.16); } 50% { box-shadow: 0 0 0 7px rgba(249,115,22,.05); } }
@media (prefers-reduced-motion: reduce) { .dsh-wp-group--live .dsh-wp-group-dot { animation: none; } }

.dsh-wp-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  margin-bottom: 16px;
}
.dsh-wp-header > div { flex: 1 1 220px; min-width: 0; }
.dsh-wp-title { font-size: clamp(18px, 2.2vw, 23px); font-weight: 700; line-height: 1.3; letter-spacing: -0.01em; }
.dsh-wp-subtitle { margin-top: 4px; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-secondary); max-width: 72ch; }
.dsh-wp-guide {
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  padding: 12px 14px;
  margin-bottom: 14px;
}
.dsh-wp-guide-title { font-weight: 650; margin-bottom: 8px; }
.dsh-wp-guide-body {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: 10px;
  margin-top: 8px;
}
.dsh-wp-guide-row {
  min-width: 0;
  padding: 9px 11px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-wp-guide-label { color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; }
.dsh-wp-guide-value { min-width: 0; margin-top: 3px; font-size: 13.5px; line-height: 1.5; overflow-wrap: anywhere; }
.dsh-wp-guide-hint { margin-top: 8px; color: var(--dsw-alias-label-secondary); font-size: 12px; overflow-wrap: anywhere; }
.dsh-wp-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 8px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.45; }
.dsh-wp-header .dsh-wp-meta > span { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); padding: 2px 8px; border-radius: 6px; font-variant-numeric: tabular-nums; }
.dsh-wp-scope-note { margin: 8px 0 12px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; }
.dsh-wp-button {
  flex: 0 0 auto;
  min-height: 44px;
  min-width: 44px;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 140ms ease;
}
.dsh-wp-button:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-wp-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
/* [T4] Back to the top: sticky’s containing block and sticky viewport are the padding boxes of.dsh-wp.   It is pinned to the lower right corner of the panel visual area. Disable fixed (pinned to the browser viewport) and absolute   (Scroll with content). Always mount and hide with visibility to avoid changing scrollHeight. */.dsh-wp-backtop {
  position: sticky;
  bottom: 16px;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: 12px 0 0 auto;
  padding: 0;
  border-radius: 50%;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  touch-action: manipulation;
  visibility: hidden;
  box-shadow: 0 2px 8px rgba(15,23,42,.18);
}
.dsh-wp-backtop[data-visible="true"], .dsh-wp-backtop:focus-within { visibility: visible; }
.dsh-wp-backtop:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-wp-backtop:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-wp-banner {
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  border-radius: 12px;
  padding: 12px 14px;
  margin-bottom: 14px;
  overflow-wrap: anywhere;
}
.dsh-wp-banner--error { border-color: var(--dsw-alias-state-error-primary); }
.dsh-wp-banner--degraded { border-color: var(--dsw-alias-state-warn-primary); background: var(--dsw-alias-bg-layer-2); }
.dsh-wp-empty {
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 14px;
  padding: 28px 18px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.dsh-wp-statbar {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  border-radius: 14px;
  overflow: hidden;
  margin-bottom: 16px;
}
.dsh-wp-stat {
  min-width: 0;
  padding: 12px 14px;
  border-left: 1px solid var(--dsw-alias-border-l1);
}
.dsh-wp-stat:first-child { border-left: 0; }
.dsh-wp-stat-value { font-size: clamp(18px, 2.2vw, 22px); line-height: 1.25; font-weight: 700; font-variant-numeric: tabular-nums; }
.dsh-wp-stat-label { margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 500; letter-spacing: 0.01em; overflow-wrap: anywhere; }
.dsh-wp-stat--done .dsh-wp-stat-value { color: var(--dsh-wp-done-text); }
.dsh-wp-stat--active .dsh-wp-stat-value { color: var(--dsh-wp-active-text); }
.dsh-wp-stat--tasks .dsh-wp-stat-value { color: var(--dsw-alias-brand-primary); }
.dsh-wp-stat--blocked .dsh-wp-stat-value { color: var(--dsw-alias-state-error-primary); }
/* Visual overview: one status donut plus one progress bar per task. Uses only
   the live alias tokens and no chart dependency, so the page stays light. */
.dsh-wp-overview {
  display: grid;
  grid-template-columns: minmax(210px, 0.82fr) minmax(0, 1.38fr);
  gap: 14px;
  margin-bottom: 16px;
}
.dsh-wp-chart-card {
  min-width: 0;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  border-radius: 14px;
  padding: 12px 14px;
  overflow-wrap: anywhere;
}
.dsh-wp-chart-card .dsh-wp-section-title { margin-top: 0; }
.dsh-wp-donut-wrap {
  position: relative;
  width: 132px;
  max-width: 100%;
  aspect-ratio: 1;
  margin: 6px auto 10px;
}
.dsh-wp-donut { display: block; width: 100%; height: 100%; }
.dsh-wp-donut-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  pointer-events: none;
  text-align: center;
}
.dsh-wp-donut-center strong { font-size: 24px; line-height: 1.1; font-variant-numeric: tabular-nums; }
.dsh-wp-donut-center span { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsh-wp-legend { display: flex; flex-wrap: wrap; gap: 5px 12px; justify-content: center; }
.dsh-wp-legend-item { display: inline-flex; align-items: center; gap: 5px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-wp-legend-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; }
.dsh-wp-bar-row { min-width: 0; }
.dsh-wp-bar-row + .dsh-wp-bar-row { margin-top: 8px; }
.dsh-wp-bar-button {
  display: block;
  width: 100%;
  margin: 0;
  min-height: 44px;
  padding: 9px 10px;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  border-radius: 10px;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.dsh-wp-bar-button:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.dsh-wp-bar-button:active { background: var(--dsw-alias-bg-layer-2); }
.dsh-wp-bar-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-wp-session { scroll-margin-top: 72px; }
.dsh-wp-bar-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.dsh-wp-bar-title { min-width: 0; font-weight: 600; font-size: 13.5px; line-height: 1.4; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dsh-wp-bar-value { flex: 0 0 auto; color: var(--dsw-alias-label-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
.dsh-wp-bar-track {
  height: 8px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  overflow: hidden;
  margin-top: 4px;
}
.dsh-wp-bar-fill { height: 100%; border-radius: 999px; background: var(--dsh-wp-active); transition: width 240ms ease; }
.dsh-wp-bar-fill--done { background: var(--dsh-wp-done); }
.dsh-wp-bar-fill--blocked { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-bar-fill--warn { background: var(--dsw-alias-state-warn-primary); }
.dsh-wp-bar-fill--idle { background: var(--dsw-alias-state-idle-primary); }
.dsh-wp-bar-meta { display: flex; justify-content: space-between; gap: 8px; margin-top: 3px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsh-wp-mini {
  display: inline-block;
  width: 54px;
  height: 5px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  overflow: hidden;
  vertical-align: middle;
}
.dsh-wp-mini-fill { display: block; height: 100%; border-radius: 999px; background: var(--dsh-wp-active); }
.dsh-wp-mini-fill--done { background: var(--dsh-wp-done); }
.dsh-wp-mini-fill--blocked { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-mini-fill--warn { background: var(--dsw-alias-state-warn-primary); }
.dsh-wp-mini-fill--idle { background: var(--dsw-alias-state-idle-primary); }
/* ── 1.5.0 plan card progress chart (user demand: the circle must be readable at a glance)──────────────────   Four layers of signals exist at the same time. If any layer fails, the progress can still be read without any color:   ① 44px ring: graphic proportion; at 0%, the track is still thick and visible, and no arc is drawn (to avoid leaving small dots at the end of the round head).   ② 24px percentage: main text color, light background 17:1; "—" means the denominator is 0, never write NaN.   ③ The entire line consists of four segments: the width is divided according to the number of pieces; at 0%, it is a complete gray "Not started yet".      This is also the graphic explanation of "The entire gray = it hasn't even started yet".   ④ 11px status legend + one line "What are you doing now" + 6px phase step bar.   Data only comes from existing session.stats / stages / statuses: no new interfaces, no dependency, no timers. */.dsh-wp-session-collapse .dsh-wp-collapse-meta { flex: 1 1 100%; display: block; margin-top: 6px; }
.dsh-wp-planviz {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  grid-template-areas: "ring head" "bar bar" "legend legend" "step step";
  column-gap: 10px;
  row-gap: 6px;
  width: 100%;
  min-width: 0;
}
.dsh-wp-planviz-ring { grid-area: ring; position: relative; width: 44px; height: 44px; display: inline-grid; place-items: center; }
.dsh-wp-planviz-ring svg { position: absolute; inset: 0; display: block; }
.dsh-wp-planring-track { stroke: var(--dsh-wp-track); }
.dsh-wp-planring-arc { stroke: var(--dsh-wp-done-ink); transition: stroke-dasharray .28s ease; }
.dsh-wp-planviz-ring[data-zero="true"] .dsh-wp-planring-track { stroke: var(--dsh-wp-track-strong); }
.dsh-wp-planviz-head { grid-area: head; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; min-width: 0; }
.dsh-wp-planviz-pct { font-size: 24px; font-weight: 700; line-height: 1.15; letter-spacing: -.4px; color: var(--dsw-alias-label-primary, #0f172a); font-variant-numeric: tabular-nums; }
.dsh-wp-planviz-scope { min-width: 0; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary, #475569); font-variant-numeric: tabular-nums; }
.dsh-wp-planviz-alarm { font-size: 11px; font-weight: 650; padding: 1px 7px; border-radius: 999px; color: var(--dsw-alias-state-error-primary, #ef4444); color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #ef4444) 80%, var(--dsw-alias-label-primary, #0f172a) 20%); background: rgba(239,68,68,.12); }
.dsh-wp-planviz-now { flex: 1 1 100%; display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #475569); }
.dsh-wp-planviz-now-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.dsh-wp-planviz[data-state="active"] .dsh-wp-planviz-now-dot { background: var(--dsh-wp-active); }
.dsh-wp-planviz[data-state="done"] .dsh-wp-planviz-now-dot { background: var(--dsh-wp-done); }
.dsh-wp-planviz[data-state="blocked"] .dsh-wp-planviz-now-dot { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-planviz-now-text { min-width: 0; overflow-wrap: anywhere; line-height: 1.45; }
.dsh-wp-planviz-bar { grid-area: bar; display: flex; align-items: stretch; gap: 2px; height: 8px; border-radius: 999px; background: var(--dsh-wp-track); overflow: hidden; }
.dsh-wp-planviz-seg { flex: 1 1 0; min-width: 4px; height: 100%; border-radius: 999px; }
.dsh-wp-planviz-seg[data-kind="done"] { background: var(--dsh-wp-done); }
.dsh-wp-planviz-seg[data-kind="active"] { background: var(--dsh-wp-active); }
.dsh-wp-planviz-seg[data-kind="blocked"] { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-planviz-seg[data-kind="pending"] { background: var(--dsw-alias-state-idle-primary); }
.dsh-wp-planviz-legend { grid-area: legend; display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #475569); font-variant-numeric: tabular-nums; }
.dsh-wp-planviz-legend-item { display: inline-flex; align-items: center; gap: 4px; }
.dsh-wp-planviz-legend-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.dsh-wp-planviz-legend-item[data-kind="done"] .dsh-wp-planviz-legend-dot { background: var(--dsh-wp-done); }
.dsh-wp-planviz-legend-item[data-kind="active"] .dsh-wp-planviz-legend-dot { background: var(--dsh-wp-active); }
.dsh-wp-planviz-legend-item[data-kind="blocked"] .dsh-wp-planviz-legend-dot { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-stepper { grid-area: step; display: flex; gap: 3px; min-width: 0; }
.dsh-wp-stepper-seg { position: relative; flex: 1 1 0; min-width: 0; height: 6px; border-radius: 999px; background: var(--dsh-wp-track); overflow: hidden; }
.dsh-wp-stepper-seg[data-tone="pending"] { background: transparent; border: 1px dashed var(--dsh-wp-track-strong); }
.dsh-wp-stepper-seg[data-tone="blocked"] { box-shadow: inset 0 0 0 1px var(--dsw-alias-state-error-primary); }
.dsh-wp-stepper-seg[data-current="true"] { outline: 1.5px solid var(--dsh-wp-active-text); outline-offset: 1px; }
.dsh-wp-stepper-fill { display: block; height: 100%; border-radius: 999px; background: var(--dsh-wp-active); }
.dsh-wp-stepper-seg[data-tone="done"] .dsh-wp-stepper-fill { background: var(--dsh-wp-done); }
.dsh-wp-stepper-seg[data-tone="blocked"] .dsh-wp-stepper-fill { background: var(--dsw-alias-state-error-primary); }
@media (prefers-reduced-motion: reduce) { .dsh-wp-planring-arc { transition: none; } }
/* Short screen (tighter vertically): Remove the legend and phase bars first, and keep the ring + percentage + composition bar + current step. */@media (max-height: 720px) and (max-width: 600px) {
  .dsh-wp-planviz-legend, .dsh-wp-stepper { display: none; }
}
/* Expand state "step-by-step progress": replace the old plan-level progress bar, retain the weighted progress and give a step-by-step decomposition. */.dsh-wp-planoverview { margin: 12px 0 4px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-2); display: grid; gap: 8px; }
.dsh-wp-planoverview-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary, #475569); }
.dsh-wp-planoverview-title { font-size: 12px; font-weight: 650; letter-spacing: .2px; }
.dsh-wp-planoverview-stats { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; color: var(--dsw-alias-label-secondary, #475569); font-variant-numeric: tabular-nums; }
.dsh-wp-planrows { display: grid; }
/*
 * Each line of [1.12.0] "Step-by-step progress" is a clickable disclosure (defaultCollapse). *
 * The Collapse state must be consistent item by item with that before the transformation: status point, step N: name, progress bar, done/total, * Status word; only one more collapse indicator arrow. The Expand button itself is a native <button> with a touch height of 44px. * aria-expanded/aria-controls is bound by component, and the outer card of Collapse is not reused and left blank. */
.dsh-wp-planrow { display: block; min-width: 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-wp-planrow:first-child { border-top: 0; }
.dsh-wp-planrow[data-current="true"] { background: rgba(249,115,22,.06); border-radius: 8px; }
.dsh-wp-planrow-toggle {
  display: grid;
  grid-template-columns: 9px 7px minmax(0, 1fr) 56px auto auto;
  grid-template-areas: "chev dot name bar count state";
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.dsh-wp-planrow-toggle:hover { background: rgba(148,163,184,.10); }
.dsh-wp-planrow-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-wp-planrow-chevron {
  grid-area: chev;
  justify-self: center;
  width: 8px;
  height: 8px;
  border-right: 2px solid var(--dsw-alias-label-secondary, #475569);
  border-bottom: 2px solid var(--dsw-alias-label-secondary, #475569);
  transform: rotate(-45deg);
  transition: transform 160ms ease;
}
.dsh-wp-planrow[data-open="true"] .dsh-wp-planrow-chevron { transform: rotate(45deg); }
.dsh-wp-planrow-dot { grid-area: dot; width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.dsh-wp-planrow[data-tone="done"] .dsh-wp-planrow-dot { background: var(--dsh-wp-done); }
.dsh-wp-planrow[data-tone="active"] .dsh-wp-planrow-dot { background: var(--dsh-wp-active); }
.dsh-wp-planrow[data-tone="blocked"] .dsh-wp-planrow-dot { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-planrow-name { grid-area: name; min-width: 0; font-size: 13px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary, #0f172a); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-wp-planrow-bar { grid-area: bar; display: block; height: 5px; border-radius: 999px; background: var(--dsh-wp-track); overflow: hidden; }
.dsh-wp-planrow-fill { display: block; height: 100%; border-radius: 999px; background: var(--dsh-wp-active); }
.dsh-wp-planrow[data-tone="done"] .dsh-wp-planrow-fill { background: var(--dsh-wp-done); }
.dsh-wp-planrow[data-tone="blocked"] .dsh-wp-planrow-fill { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-planrow-count { grid-area: count; font-size: 12px; color: var(--dsw-alias-label-secondary, #475569); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dsh-wp-planrow-state { grid-area: state; font-size: 11px; color: var(--dsw-alias-label-secondary, #475569); white-space: nowrap; }
.dsh-wp-planrow-panel { padding: 2px 8px 12px 26px; min-width: 0; }
.dsh-wp-planrow-panel[hidden] { display: none; }
.dsh-wp-planrow-detail { display: grid; gap: 6px; font-size: 12.5px; color: var(--dsw-alias-label-secondary, #475569); overflow-wrap: anywhere; }
.dsh-wp-planrow-goal, .dsh-wp-planrow-checkpoint { line-height: 1.5; }
.dsh-wp-planrow-goal strong, .dsh-wp-planrow-checkpoint strong { color: var(--dsw-alias-label-primary, #0f172a); font-weight: 600; }
.dsh-wp-planrow-tasks { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 6px; }
.dsh-wp-planrow-task { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; min-width: 0; padding: 4px 0; border-bottom: 1px dashed rgba(148,163,184,.18); }
.dsh-wp-planrow-task:last-child { border-bottom: 0; padding-bottom: 0; }
.dsh-wp-planrow-task-dot { flex: 0 0 auto; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.dsh-wp-planrow-task[data-status="done"] .dsh-wp-planrow-task-dot { background: var(--dsh-wp-done); }
.dsh-wp-planrow-task[data-status="in_progress"] .dsh-wp-planrow-task-dot { background: var(--dsh-wp-active); }
.dsh-wp-planrow-task[data-status="blocked"] .dsh-wp-planrow-task-dot { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-planrow-task-title { min-width: 0; color: var(--dsw-alias-label-primary, #0f172a); }
.dsh-wp-planrow-task-dept { color: var(--dsw-alias-label-secondary, #475569); }
.dsh-wp-planrow-task-state { margin-left: auto; white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .dsh-wp-planrow-chevron { transition: none; } }
.dsh-wp-sessions { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: start; }
.dsh-wp-session {
  min-width: 0;
  border: 1px solid var(--dsw-alias-border-l1);
  border-top: 3px solid var(--dsh-wp-active);
  background: var(--dsw-alias-bg-layer-1);
  border-radius: 16px;
  padding: 16px;
  overflow-wrap: anywhere;
}
.dsh-wp-session.dsh-wp-tone-done { border-top-color: var(--dsh-wp-done); }
.dsh-wp-session.dsh-wp-tone-blocked { border-top-color: var(--dsw-alias-state-error-primary); }
.dsh-wp-session.dsh-wp-tone-warn { border-top-color: var(--dsw-alias-state-warn-primary); }

/* ── 1.4.1 Visual refinement: only add details, do not change the information structure ─────────────────────────────   Principles (align design draft §6.4):   1) Color is not uniquely coded: groups also include position, dot, check/chevron, copywriting and shape;   2) All numbers use tabular-nums and are aligned between columns;   3) Only decorative elements (glow, gradient, transition) participate in animation and respect reduced-motion. */.dsh-wp-group { box-shadow: 0 1px 0 rgba(255,255,255,.03) inset, 0 10px 26px -18px rgba(15,23,42,.55); }
/* Group left column: 4px vertical emphasis bar, which is "position + shape" coding, the partition can be seen regardless of dependency color */.dsh-wp-group::before { content: ''; position: absolute; left: 0; top: 14px; bottom: 14px; width: 3px; border-radius: 0 3px 3px 0; opacity: .9; }
.dsh-wp-group--live::before { background: linear-gradient(180deg, #fbbf24, #ea580c); }
.dsh-wp-group--done::before { background: linear-gradient(180deg, #7dd3fc, #0369a1); }
.dsh-wp-group--ended::before { background: linear-gradient(180deg, #cbd5e1, #94a3b8); }
.dsh-wp-group--done { opacity: .97; }
.dsh-wp-group-head--btn { transition: background-color .16s ease; }
.dsh-wp-group-head--btn:hover { background: rgba(148,163,184,.10); }
.dsh-wp-group-count { font-variant-numeric: tabular-nums; }
.dsh-wp-group-sub { font-variant-numeric: tabular-nums; }
/* chart card: a small color block on the left side of the title, echoing the color scheme of the ring chart/bar chart */.dsh-wp-chart-title { display: flex; align-items: center; gap: 7px; }
.dsh-wp-chart-title::before { content: ''; width: 9px; height: 9px; border-radius: 3px; flex: none;
  background: linear-gradient(135deg, #fbbf24, #ea580c); }
.dsh-wp-chart-card + .dsh-wp-chart-card .dsh-wp-chart-title::before,
.dsh-wp-chart-card:nth-of-type(2) .dsh-wp-chart-title::before { background: linear-gradient(135deg, #7dd3fc, #0369a1); }
@media (prefers-reduced-motion: reduce) {
  .dsh-wp-group-head--btn { transition: none; }
  .dsh-wp-charts, .dsh-wp-chart-canvas { animation: none !important; }
}
.dsh-wp-session-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; }
.dsh-wp-session-title { font-size: 16px; font-weight: 650; min-width: 0; }
.dsh-wp-pills { display: flex; flex-wrap: wrap; gap: 6px; }
.dsh-wp-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 26px;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  white-space: normal;
  overflow-wrap: anywhere;
}
.dsh-wp-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; background: var(--dsw-alias-state-idle-primary); }
.dsh-wp-tone-done .dsh-wp-dot, .dsh-wp-dot--done { background: var(--dsh-wp-done); }
.dsh-wp-tone-active .dsh-wp-dot, .dsh-wp-dot--in_progress { background: var(--dsh-wp-active); }
.dsh-wp-pill.dsh-wp-tone-done { color: var(--dsh-wp-done-text); }
.dsh-wp-pill.dsh-wp-tone-active { color: var(--dsh-wp-active-text); }
.dsh-wp-tone-blocked .dsh-wp-dot, .dsh-wp-dot--blocked { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-tone-warn .dsh-wp-dot, .dsh-wp-dot--degraded { background: var(--dsw-alias-state-warn-primary); }
.dsh-wp-progress {
  height: 8px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  overflow: hidden;
  margin: 10px 0 6px;
}
.dsh-wp-progress-fill { height: 100%; border-radius: 999px; background: var(--dsh-wp-active); transition: width 240ms ease; }
.dsh-wp-progress-fill--done { background: var(--dsh-wp-done); }
.dsh-wp-progress-fill--blocked { background: var(--dsw-alias-state-error-primary); }
.dsh-wp-progress-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-wp-departments { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.dsh-wp-section { margin-top: 14px; }
.dsh-wp-section-title { font-size: 13px; font-weight: 650; color: var(--dsw-alias-label-secondary); margin-bottom: 8px; text-transform: none; }
.dsh-wp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 8px; }
.dsh-wp-field { min-width: 0; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); border-radius: 10px; padding: 8px 10px; }
.dsh-wp-field-label { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-wp-field-value { margin-top: 2px; overflow-wrap: anywhere; }
.dsh-wp-list { margin: 0; padding-left: 18px; overflow-wrap: anywhere; }
.dsh-wp-list li + li { margin-top: 3px; }
.dsh-wp-stage {
  margin-top: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-left: 3px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  padding: 12px;
  background: var(--dsw-alias-bg-base);
  min-width: 0;
}
.dsh-wp-stage.dsh-wp-tone-done { border-left-color: var(--dsh-wp-done); }
.dsh-wp-stage.dsh-wp-tone-active { border-left-color: var(--dsh-wp-active); }
.dsh-wp-stage.dsh-wp-tone-blocked { border-left-color: var(--dsw-alias-state-error-primary); }
.dsh-wp-stage-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
.dsh-wp-stage-title { font-weight: 650; }
.dsh-wp-stage-brief {
  display: grid;
  gap: 6px;
  margin-bottom: 4px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
  font-size: 13px;
  line-height: 1.55;
}
.dsh-wp-stage-goal { color: var(--dsw-alias-label-primary); margin-top: 0; overflow-wrap: anywhere; }
.dsh-wp-checkpoint { margin-top: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; overflow-wrap: anywhere; }
.dsh-wp-subtask {
  margin-top: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-left: 3px solid var(--dsw-alias-border-l2);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  min-width: 0;
}
.dsh-wp-subtask.dsh-wp-tone-done { border-left-color: var(--dsh-wp-done); }
.dsh-wp-subtask.dsh-wp-tone-active { border-left-color: var(--dsh-wp-active); }
.dsh-wp-subtask.dsh-wp-tone-blocked { border-left-color: var(--dsw-alias-state-error-primary); }
.dsh-wp-subtask-collapse .dsh-wp-collapse-toggle {
  width: 100%;
  min-height: 46px;
  padding: 10px 12px;
  border: 0;
  border-radius: 7px 9px 9px 7px;
  background: transparent;
  -webkit-tap-highlight-color: transparent;
}
.dsh-wp-subtask-collapse .dsh-wp-collapse-toggle:hover { background: rgba(148,163,184,.10); }
.dsh-wp-subtask-collapse .dsh-wp-collapse-toggle:active { background: rgba(148,163,184,.16); }
.dsh-wp-subtask-collapse .dsh-wp-collapse-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.dsh-wp-subtask-collapse[data-open="true"] .dsh-wp-collapse-toggle { border-bottom-left-radius: 0; border-bottom-right-radius: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dsh-wp-subtask-panel { margin-top: 0; padding: 10px 12px 12px; }
.dsh-wp-subtask-panel > .dsh-wp-subtask-body:first-child { margin-top: 0; }
.dsh-wp-subtask-pct { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--dsh-wp-active-text); }
.dsh-wp-subtask-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
}
.dsh-wp-subtask-toolbar-label { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-secondary); }
.dsh-wp-subtask-bulk-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 6px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
}
.dsh-wp-subtask-bulk-btn:hover { background: rgba(148,163,184,.12); }
.dsh-wp-subtask-bulk-btn:active { background: rgba(148,163,184,.20); }
.dsh-wp-subtask-bulk-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-wp-subtask-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
.dsh-wp-subtask-title { font-weight: 600; min-width: 0; }
.dsh-wp-subtask-meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-wp-subtask-body { display: grid; gap: 8px; margin-top: 8px; font-size: 13.5px; line-height: 1.6; }
.dsh-wp-subtask-body > div { margin-top: 0; }
.dsh-wp-subtask-callout { margin-top: 8px; padding: 9px 11px; border-radius: 8px; font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
.dsh-wp-subtask-callout--summary { background: rgba(14,165,233,.06); border: 1px solid rgba(14,165,233,.20); }
.dsh-wp-subtask-callout--error { background: rgba(239,68,68,.08); border: 1px solid rgba(239,68,68,.24); }
/* [2.2.0][T3/O-2a][O-3b][O-4c] Duration negotiation information block: estimate/negotiation upper limit/extension/starting notice/warning/channel.   For display only, All is provided by the server status line and plan definition; when the field is missing, the entire block will not be rendered (no error will be reported when downgraded). */.dsh-wp-time { margin-top: 8px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--dsw-alias-line-1, rgba(148,163,184,.22)); background: rgba(148,163,184,.06); }
.dsh-wp-time-title { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-secondary, #475569); margin-bottom: 4px; }
.dsh-wp-time-row { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: var(--dsw-alias-label-primary, #0f172a); font-variant-numeric: tabular-nums; }
.dsh-wp-time-note { margin: 4px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #475569); overflow-wrap: anywhere; }
.dsh-wp-subtask-body p { margin-top: 2px; overflow-wrap: anywhere; }
.dsh-wp-error-text { color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.dsh-wp-muted { color: var(--dsw-alias-label-secondary); }
/* Reusable disclosure container: default collapsed, one 44px+toggle row, panel below. */
.dsh-wp-collapse { min-width: 0; }
.dsh-wp-collapse-head { display: flex; align-items: stretch; gap: 6px; min-width: 0; }
.dsh-wp-collapse-toggle {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 44px;
  padding: 7px 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  overflow-wrap: anywhere;
}
.dsh-wp-collapse-toggle:hover { background: var(--dsw-alias-bg-layer-1); }
.dsh-wp-chart-more { margin-top: 6px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.dsh-wp-collapse-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-wp-collapse-chevron {
  flex: 0 0 auto;
  width: 9px;
  height: 9px;
  margin-left: 2px;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(-45deg);
  transition: transform 160ms ease;
}
.dsh-wp-collapse[data-open="true"] .dsh-wp-collapse-chevron { transform: rotate(45deg); }
.dsh-wp-collapse-summary { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; min-width: 0; }
.dsh-wp-collapse-title { font-weight: 650; min-width: 0; }
.dsh-wp-collapse-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-wp-collapse-badge { display: inline-flex; flex: 0 1 auto; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; margin-left: auto; max-width: 100%; }
.dsh-wp-collapse-actions { display: flex; flex: 0 0 auto; align-items: center; gap: 6px; }
.dsh-wp-collapse-panel { margin-top: 10px; min-width: 0; }
.dsh-wp-collapse-panel[hidden] { display: none; }
/* Task card / step card wrapping: the disclosure row is the only content shown
   while collapsed, so the card keeps its tone border and padding. */
.dsh-wp-session-collapse .dsh-wp-collapse-toggle {
  display: grid;
  grid-template-columns: 11px minmax(0, 1fr) auto;
  grid-template-areas: "chev title badge" "viz viz viz";
  align-items: center;
  gap: 8px 10px;
  padding: 12px 14px;
  -webkit-tap-highlight-color: transparent;
}
.dsh-wp-session-collapse .dsh-wp-collapse-chevron { grid-area: chev; margin-left: 0; }
.dsh-wp-session-collapse .dsh-wp-collapse-summary { display: contents; }
.dsh-wp-session-collapse .dsh-wp-collapse-title { grid-area: title; font-size: 15px; line-height: 1.4; }
.dsh-wp-session-collapse .dsh-wp-collapse-badge { grid-area: badge; margin-left: 0; }
.dsh-wp-session-collapse .dsh-wp-collapse-meta { grid-area: viz; flex: initial; display: block; margin-top: 2px; }
.dsh-wp-session-updated { margin: 0 0 10px; }
.dsh-wp-stage-collapse .dsh-wp-collapse-toggle { min-height: 46px; padding: 9px 12px; -webkit-tap-highlight-color: transparent; }
.dsh-wp-stage-body > .dsh-wp-stage-goal { margin-top: 0; }
.dsh-wp-details { margin-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 10px; }
.dsh-wp-details > summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dsh-wp-details > summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-wp-turn {
  margin: 8px 0;
  border: 1px solid var(--dsw-alias-border-l1);
  border-left: 3px solid var(--dsw-alias-brand-primary);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  padding: 10px 12px;
  color: var(--dsw-alias-label-primary);
  min-width: 0;
  overflow-wrap: anywhere;
}
.dsh-wp-turn.dsh-wp-tone-done { border-left-color: var(--dsh-wp-done); }
.dsh-wp-turn.dsh-wp-tone-active { border-left-color: var(--dsh-wp-active); }
.dsh-wp-turn-title { font-weight: 650; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.dsh-wp-tool {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  padding: 8px 10px;
  margin: 6px 0;
  min-width: 0;
  overflow-wrap: anywhere;
}
.dsh-wp-tool-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-weight: 600; }
.dsh-wp-tool-body { margin-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-wp-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; overflow-wrap: anywhere; }
.dsh-wp-sidebar-icon { display: inline-flex; align-items: center; justify-content: center; width: 100%; height: 100%; color: currentColor; }
@media (max-width: 680px) {
  .dsh-wp-overview { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .dsh-wp { padding: 12px; padding-bottom: calc(20px + env(safe-area-inset-bottom)); scrollbar-gutter: auto; }
  .dsh-wp-sessions { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .dsh-wp-overview { grid-template-columns: minmax(0, 1fr); }
  .dsh-wp-statbar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dsh-wp-stat { padding: 10px 12px; }
  .dsh-wp-stat:nth-child(3),
  .dsh-wp-stat:nth-child(4),
  .dsh-wp-stat:nth-child(5) { border-top: 1px solid var(--dsw-alias-border-l1); }
  .dsh-wp-stat:nth-child(3),
  .dsh-wp-stat:nth-child(5) { border-left: 0; }
  .dsh-wp-stat:nth-child(5) { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; }
  .dsh-wp-stat:nth-child(5) .dsh-wp-stat-label { margin-top: 0; }
  .dsh-wp-session { padding: 12px; border-radius: 14px; }
  .dsh-wp-session-collapse .dsh-wp-collapse-toggle { padding: 10px 12px; gap: 8px; }
  .dsh-wp-group { padding: 12px 10px 6px; border-radius: 14px; }
  .dsh-wp-group-sub { white-space: normal; overflow: visible; text-overflow: clip; }
  .dsh-wp-guide-body { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .dsh-wp-planrow-toggle {
    grid-template-columns: 10px 8px minmax(0, 1fr) auto;
    grid-template-areas: "chev dot name state" ". bar bar count";
    gap: 5px 8px;
    padding: 8px 6px;
  }
  .dsh-wp-planrow-name { white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere; }
  .dsh-wp-planrow-panel { padding: 2px 6px 12px 18px; }
  .dsh-wp-details > summary { min-height: 44px; }
  .dsh-wp-subtask-bulk-btn { min-height: 44px; padding: 8px 14px; }
  .dsh-wp-subtask-collapse .dsh-wp-collapse-toggle { min-height: 48px; flex-wrap: wrap; align-items: flex-start; gap: 6px 8px; padding: 10px; }
  .dsh-wp-subtask-collapse .dsh-wp-collapse-chevron { margin-top: 5px; }
}
@container dsh-wp (max-width: 640px) {
  .dsh-wp-overview { grid-template-columns: minmax(0, 1fr); }
}
@container dsh-wp (max-width: 560px) {
  .dsh-wp { padding: 12px; padding-bottom: calc(20px + env(safe-area-inset-bottom)); scrollbar-gutter: auto; }
  .dsh-wp-statbar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dsh-wp-stat:nth-child(3),
  .dsh-wp-stat:nth-child(4),
  .dsh-wp-stat:nth-child(5) { border-top: 1px solid var(--dsw-alias-border-l1); }
  .dsh-wp-stat:nth-child(3),
  .dsh-wp-stat:nth-child(5) { border-left: 0; }
  .dsh-wp-stat:nth-child(5) { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; }
  .dsh-wp-stat:nth-child(5) .dsh-wp-stat-label { margin-top: 0; }
  .dsh-wp-session { padding: 12px; border-radius: 14px; }
  .dsh-wp-group-sub { white-space: normal; overflow: visible; text-overflow: clip; }
  .dsh-wp-guide-body { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .dsh-wp-planrow-toggle {
    grid-template-columns: 10px 8px minmax(0, 1fr) auto;
    grid-template-areas: "chev dot name state" ". bar bar count";
    gap: 5px 8px;
    padding: 8px 6px;
  }
  .dsh-wp-planrow-name { white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere; }
  .dsh-wp-planrow-panel { padding: 2px 6px 12px 18px; }
  .dsh-wp-subtask-bulk-btn { min-height: 44px; padding: 8px 14px; }
  .dsh-wp-subtask-collapse .dsh-wp-collapse-toggle { min-height: 48px; flex-wrap: wrap; align-items: flex-start; gap: 6px 8px; padding: 10px; }
  .dsh-wp-subtask-collapse .dsh-wp-collapse-chevron { margin-top: 5px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-wp-progress-fill { transition: none; }
  .dsh-wp-collapse-chevron { transition: none; }
}

/* themeAdaptive text color (gradient brand color → mixed with main text color).   Light color #b35616 4.93:1 / #0e79a9 4.85:1, dark color #f99c5b 7.82:1 / #55beee 7.86:1. */@supports (color: color-mix(in srgb, red, blue)) {
  .dsh-wp {
    --dsh-wp-done-text: color-mix(in srgb, var(--dsh-wp-done) 70%, var(--dsw-alias-label-primary));
    --dsh-wp-active-text: color-mix(in srgb, var(--dsh-wp-active) 70%, var(--dsw-alias-label-primary));
  }
}
`;
        function injectStyles() {
            const id = 'dsh-workplan-styles';
            const existing = document.getElementById(id);
            if (existing)
                existing.remove();
            const style = document.createElement('style');
            style.id = id;
            style.textContent = CSS;
            document.head.appendChild(style);
            return () => style.remove();
        }
        function asText(value) {
            return typeof value === 'string' ? value : '';
        }
        function clampPct(value) {
            const number = Number(value);
            return Number.isFinite(number) ? Math.max(0, Math.min(100, Math.round(number))) : 0;
        }
        /** Only limited positive numbers are accepted; 0/NaN/negative numbers are regarded as "no such field" and are used for display layer degradation. */
        function positiveNumber(value) {
            const number = Number(value);
            return Number.isFinite(number) && number > 0 ? number : null;
        }
        function formatTime(value) {
            if (!value)
                return '';
            const date = new Date(value);
            if (Number.isNaN(date.getTime()))
                return '';
            return date.toLocaleString();
        }
        function toneOfStatus(status) {
            if (status === 'done')
                return 'done';
            if (status === 'in_progress')
                return 'active';
            if (status === 'blocked')
                return 'blocked';
            return 'idle';
        }
        function phaseTone(phase) {
            if (phase === 'blocked')
                return 'blocked';
            /*
             * [1.6.0] `ended` = This round is stopped, but plan is not finished. It is neither done nor can
             * Pretend to be working (active); use neutral idle color, and where stuck is indicated by the secondary logo suspendedPhase.
             */
            if (phase === 'ended')
                return 'idle';
            if (phase === 'degraded' || phase === 'cancelled' || phase === 'paused')
                return 'warn';
            if (phase === 'integrating' || phase === 'done')
                return 'done';
            if (phase === 'executing' || phase === 'planning')
                return 'active';
            return 'idle';
        }
        /*
         * [1.6.0] The "Ended" logo should also say "where it stopped".
         *
         * It only says "It's over and you can continue", and the user doesn't know whether the budget has been used up, it's stuck, or it hasn't started at all;
         * Just say the original phase ("working on"), and it will imply that it is still running like the screenshot of the accident. Two-paragraph expression:
         * Final state + original phase, clarify two facts at once.
         */
        function phaseLabel(phase, session, t) {
            const base = t(`phase.${phase}`);
            if (phase !== 'ended')
                return base;
            const suspended = String(session?.suspendedPhase ?? '');
            if (!suspended)
                return base;
            const detail = t(`phase.${suspended}`);
            return detail && detail !== base ? `${base} · ${detail}` : base;
        }
        function allEntries(session) {
            const byId = new Map((Array.isArray(session?.statuses) ? session.statuses : []).map((item) => [item.subtaskId, item]));
            const entries = [];
            for (const stage of Array.isArray(session?.stages) ? session.stages : []) {
                for (const subtask of Array.isArray(stage?.subtasks) ? stage.subtasks : []) {
                    const item = byId.get(subtask.id);
                    if (subtask?.supersededAt || item?.closure === 'replanned')
                        continue;
                    entries.push({ stage, subtask, item });
                }
            }
            return entries;
        }
        function findEntry(session, status) {
            return allEntries(session).find((entry) => entry.item?.status === status) || null;
        }
        function deptName(t, id) {
            const key = `dept.${id}`;
            const value = t(key);
            /*
             * [1.12.0][D-09] Unknown department will no longer echo the original text.
             *
             * Illegal values (misspellings, old version, injection text) in plan/playback cannot be used as panel group titles
             * Or task line copywriting. When the language table is missing a key, unify Show "Unknowndepartment / Unknown", the original text is only
             * Leave it in the server log for auditing.
             */
            // [3.2.7][P2] t() returns '—' (not key) for missing keys, old comparisons never hold.
            return value === key || value === '—' ? t('dept.unknown') : value;
        }
        /*
         * [1.11.0] Four files of copywriting across department requirements (user m00687).
         *
         * The client only does the mapping of "status value → copywriting" and does not derive the status: the server writes open/routed/
         * answered/closed, here it is as it is Show. Unknown values return to the original text to avoid mistakenly writing the new status as
         * "Answered".
         */
        function handoffStatusText(t, status) {
            const key = `handoff.${String(status ?? '')}`;
            const value = t(key);
            // [3.2.7][P2] Same as above: count the '—' in t() as missing.
            return value === key || value === '—' ? String(status || '') : value;
        }
        function levelText(t, value) {
            const key = `level.${value}`;
            const text = t(key);
            // [3.2.7][P2] Same as above.
            return text === key || text === '—' ? String(value || '') : text;
        }
        function stageLabel(t, index) {
            return `${t('stepPrefix')} ${index + 1} ${t('stepSuffix')}`.trim();
        }
        function workLabel(t, index) {
            return `${t('workPrefix')} ${index + 1}`;
        }
        function plainError(value) {
            const raw = typeof value === 'string' ? value.trim() : '';
            if (!raw)
                return '';
            // Strip the tail internal stack [stack:...] to prevent the code path and call stack from filling up the task progress card.
            const text = raw.replace(/\s*[［\[]stack:[\s\S]*$/i, '').trim();
            if (!text)
                return '';
            // Keep the detailed diagnostics original text (>24 characters are not covered into fuzzy generalizations), and only translate very short fuzzy errors into adult language.
            if (text.length > 24)
                return text;
            if (text.includes('timeout'))
                return 'This thing took too long and the system stopped first.';
            if (text.includes('upstream') || text.includes('dependency'))
                return 'The previous work has not been completed yet, so this step cannot be started yet.';
            if (text.includes('Not started'))
                return 'The Agent responsible for this was not activated this time.';
            if (text.includes('Not completed'))
                return 'This is not done.';
            return text;
        }
        function workerText(session, t) {
            /*
             * [1.5.2] Same order as `planNow`: stuck priority.
             *
             * The old order is "Doing" first, while the "Now" in the upper right corner of the card is "Stuck" first.
             * So the same screen says "T1 is stuck now" and "Doing T2" (T5 C12).
             * Stuck requires human intervention, and both positions should report it first.
             */
            const blocked = findEntry(session, 'blocked');
            if (blocked) {
                return `${deptName(t, blocked.subtask.department)} · ${blocked.subtask.title}（${t('status.blocked')}）`;
            }
            const active = findEntry(session, 'in_progress');
            if (active) {
                return `${deptName(t, active.subtask.department)} · ${active.subtask.title}`;
            }
            const stats = session.stats || {};
            if ((stats.total ?? 0) > 0 && (stats.done ?? 0) >= (stats.total ?? 0))
                return t('helpDone');
            return t('helpNobody');
        }
        /*
         * [1.8.5] The words "who is doing it" can only be used when something is really running.
         *
         * Accident (2026-10-30 21:38): plan has "ended and can continue running·stuck", but the card still says
         * "Who is doing it now: Research and analysis · Human selfishness and interest game deduction (stuck)", the user thinks based on this
         * The subagent is still running, and the reports and status are conflicting. The same sentence should be reworded when "no one ran"
         * "Where to stop?" Change "present continuous tense" to "past tense" to leave no room for misunderstanding.
         */
        function workerLabel(session, t) {
            const active = findEntry(session, 'in_progress');
            return active ? t('helpWho') : t('helpWhere');
        }
        /*
         * A blocked card used to read "stuck" and stop there: no hint that the plan
         * is recoverable, so the only visible option was to restate the request and
         * build a fresh plan. Say out loud how to resume instead.
         */
        function resumeHint(session, t) {
            /*
             * [1.8.4] Whoever promises "continuation of running" must provide a method to continue running.
             *
             * The old implementation only gave instructions when `phase === 'blocked'`, and the logo spelled out in the ended state
             * "It's over, you can continue running·Stuck" - the same card promises to continue running, but returns an empty string
             * No operation is given. This is the third self-contradiction in the accident screenshot (T3's mutual exclusion evidence).
             * Now all logos will say "resumable" phase (blocked / paused / ended and the original phase
             * is this kind of continuation state), the same continuation instruction will always be given.
             */
            if (!session)
                return '';
            const phase = String(session.phase ?? '');
            const suspended = String(session.suspendedPhase ?? '');
            const resumable = phase === 'blocked' || phase === 'paused' || (phase === 'ended' && (suspended === '' || suspended === 'blocked' || suspended === 'paused' || suspended === 'executing' || suspended === 'planning'));
            if (!resumable)
                return '';
            if (session.resumeAvailable) {
                const limit = Number(session.resumeLimit ?? 0);
                const used = Number(session.resumeCount ?? 0);
                const left = Number.isFinite(limit) && limit > 0 ? Math.max(0, limit - used) : 0;
                const suffix = left > 0 ? `（${t('resumeLeft')} ${left} ${t('resumeTimes')}）` : '';
                return `；${t('resumeReady')}${suffix}`;
            }
            return `；${t('resumeExhausted')}`;
        }
        function nextText(session, t) {
            const blocked = findEntry(session, 'blocked');
            if (blocked)
                return `${t('handleBlocked')}：${deptName(t, blocked.subtask.department)} · ${blocked.subtask.title}${resumeHint(session, t)}`;
            /*
             * [1.5.2] "No next step" is only allowed to appear after everything is truly completed.
             *
             * If the old implementation cannot find pending, it will directly return "There is no next step, this matter has been completed", so
             *   · Single taskplan just entered in_progress (ring 0%) → the same card announced "Completed" (T5 C2);
             *   · Downgrade plan 0/0 → "Scheduling failed" and "Completed" (T5 C11).
             * Now we first judge the final state by counting, and then distinguish between "waiting for the current step" and "no plan at all".
             */
            const counts = planCounts(session.stats || {});
            if (counts.total > 0 && counts.done === counts.total)
                return t('helpDone');
            if (counts.total === 0)
                return t('helpNoPlan');
            const next = findEntry(session, 'pending') || allEntries(session).find((entry) => !entry.item);
            if (next)
                return `${deptName(t, next.subtask.department)} · ${next.subtask.title}`;
            const active = findEntry(session, 'in_progress');
            if (active)
                return `${t('helpWaitActive')}：${deptName(t, active.subtask.department)} · ${active.subtask.title}`;
            return t('helpWaitActive');
        }
        function progressText(item, t) {
            const status = item?.status || 'pending';
            if (status === 'done')
                return t('status.done');
            if (status === 'blocked')
                return t('status.blocked');
            if (status === 'in_progress')
                return t('status.in_progress');
            return t('status.pending');
        }
        function Bullets({ items }) {
            const list = (Array.isArray(items) ? items : []).filter((item) => item !== null && item !== undefined && String(item).trim() !== '');
            if (list.length === 0)
                return h('span', { className: 'dsh-wp-muted' }, '—');
            return h('ul', { className: 'dsh-wp-list' }, list.map((item, index) => h('li', { key: index }, String(item))));
        }
        function Guide({ session, t }) {
            const task = session.taskUnderstanding || {};
            const what = task.deliverable || session.title || t('panel');
            return h('section', { className: 'dsh-wp-guide', 'aria-label': t('helpTitle') }, h('div', { className: 'dsh-wp-guide-title' }, t('helpTitle')), h('div', { className: 'dsh-wp-guide-body' }, h('div', { className: 'dsh-wp-guide-row' }, h('div', { className: 'dsh-wp-guide-label' }, t('helpWhat')), h('div', { className: 'dsh-wp-guide-value' }, what)), h('div', { className: 'dsh-wp-guide-row' }, h('div', { className: 'dsh-wp-guide-label' }, workerLabel(session, t)), h('div', { className: 'dsh-wp-guide-value' }, workerText(session, t))), h('div', { className: 'dsh-wp-guide-row' }, h('div', { className: 'dsh-wp-guide-label' }, t('helpNext')), h('div', { className: 'dsh-wp-guide-value' }, nextText(session, t)))), h('div', { className: 'dsh-wp-guide-hint' }, t('helpHint')));
        }
        function Pill({ children, tone = 'idle' }) {
            return h('span', { className: `dsh-wp-pill dsh-wp-tone-${tone}` }, h('span', { className: 'dsh-wp-dot' }), children);
        }
        function Progress({ value, tone = 'active' }) {
            const pct = clampPct(value);
            return h('div', { className: 'dsh-wp-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct }, h('div', {
                className: `dsh-wp-progress-fill${tone === 'done' ? ' dsh-wp-progress-fill--done' : tone === 'blocked' ? ' dsh-wp-progress-fill--blocked' : ''}`,
                style: { width: `${pct}%` },
            }));
        }
        function List({ items, empty }) {
            if (!Array.isArray(items) || items.length === 0) {
                return h('span', { className: 'dsh-wp-muted' }, empty || '—');
            }
            return h('ul', { className: 'dsh-wp-list' }, items.map((item, index) => h('li', { key: index }, String(item))));
        }
        function Field({ label, children }) {
            return h('div', { className: 'dsh-wp-field' }, h('div', { className: 'dsh-wp-field-label' }, label), h('div', { className: 'dsh-wp-field-value' }, children));
        }
        let collapseIdSeq = 0;
        function nextCollapseId() {
            collapseIdSeq += 1;
            return `dsh-wp-collapse-${collapseIdSeq}`;
        }
        /**
         * Collapse — the one disclosure container shared by the task layer
         * (a task card) and the step layer (the "do it in several steps" list).
         *
         * Behaviour:
         * - collapsed by default (`defaultOpen` defaults to false);
         * - the summary row is a native <button>, so a click, Enter, or Space all
         *   activate the same toggle and `aria-expanded` mirrors the state;
         * - uncontrolled (`defaultOpen`) or controlled (`open` + `onOpenChange`);
         * - summary clicks/Enter/Space stop propagation, so toggling never triggers
         *   a clickable parent card; content inside the panel keeps normal bubbling,
         *   so links and buttons in the body still work;
         * - the collapsed summary keeps `title`, `meta` (e.g. "1/4 done") and
         *   `badge` (e.g. the phase pill) visible; `actions` stays outside the
         *   toggle button for extra controls.
         *
         * Usage (uncontrolled, collapsed until the user opens it):
         *   h(Collapse, {
         *     title: session.title,
         *     meta: `${stats.done}/${stats.total} ${t('stats.done')}`,
         *     badge: h(Pill, { tone }, t(`phase.${phase}`)),
         *   }, h('div', null, body))
         *
         * Usage (controlled):
         *   h(Collapse, {
         *     open: expanded,
         *     onOpenChange: setExpanded,
         *     title: stage.name,
         *   }, h('div', null, stageBody))
         */
        function Collapse(props) {
            const { title, meta, badge, actions, children, defaultOpen = false, open: openProp, onOpenChange, id, className, panelClassName, } = props || {};
            const [generatedId] = useState(() => nextCollapseId());
            const baseId = asText(id) || generatedId;
            const panelId = `${baseId}-panel`;
            const controlled = typeof openProp === 'boolean';
            const [innerOpen, setInnerOpen] = useState(defaultOpen === true);
            const open = controlled ? openProp : innerOpen;
            const toggle = useCallback(() => {
                const next = !open;
                if (!controlled)
                    setInnerOpen(next);
                if (typeof onOpenChange === 'function')
                    onOpenChange(next);
            }, [controlled, open, onOpenChange]);
            const stop = (event) => {
                if (event && typeof event.stopPropagation === 'function')
                    event.stopPropagation();
            };
            const handleClick = (event) => {
                stop(event);
                toggle();
            };
            const handleKeyDown = (event) => {
                const key = event?.key;
                // The native button already turns Enter/Space into a click; only stop
                // the key event from reaching clickable parents here.
                if (key === 'Enter' || key === ' ' || key === 'Spacebar')
                    stop(event);
            };
            const extra = asText(className);
            return h('section', {
                className: `dsh-wp-collapse${open ? ' dsh-wp-collapse--open' : ''}${extra ? ` ${extra}` : ''}`,
                'data-open': open ? 'true' : 'false',
            }, h('div', { className: 'dsh-wp-collapse-head' }, h('button', {
                type: 'button',
                className: 'dsh-wp-collapse-toggle',
                'aria-expanded': open,
                'aria-controls': panelId,
                onClick: handleClick,
                onKeyDown: handleKeyDown,
            }, h('span', { className: 'dsh-wp-collapse-chevron', 'aria-hidden': 'true' }), h('span', { className: 'dsh-wp-collapse-summary' }, h('span', { className: 'dsh-wp-collapse-title' }, title ?? ''), meta === null || meta === undefined || meta === false
                ? null
                : h('span', { className: 'dsh-wp-collapse-meta' }, meta)), badge === null || badge === undefined || badge === false
                ? null
                : h('span', { className: 'dsh-wp-collapse-badge' }, badge)), actions ? h('div', { className: 'dsh-wp-collapse-actions' }, actions) : null), h('div', {
                id: panelId,
                className: `dsh-wp-collapse-panel${asText(panelClassName) ? ` ${panelClassName}` : ''}`,
                hidden: !open,
            }, children));
        }
        async function fetchPlans(sessionId, signal) {
            const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : '';
            const response = await fetch(`/dsh-workplan/plans${query}`, {
                headers: { accept: 'application/json' },
                credentials: 'same-origin',
                cache: 'no-store',
                signal,
            });
            if (!response.ok)
                throw new Error(`HTTP ${response.status}`);
            const payload = await response.json();
            if (!payload || payload.ok !== true) {
                throw new Error(asText(payload?.error) || 'plan interface returns exception');
            }
            /*
             * [Review and Fix] Return the complete payload, no longer only return sessions: the upper limit of 2.5MB on the server side
             * (runtime.ts MAX_PLANS_RESPONSE_BYTES + trimPlansPayload) will be set when trimming
             * truncated / omittedSessions
             * Silent less Show data. Backward compatibility: callers still take.sessions (array).
             *
             * omittedDetail is hung on each session item on the server side (trimPlansPayload
             * sessions[].omittedDetail = true), and possibly at the top level; both should be looked at.
             */
            const sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
            const omittedSessions = typeof payload.omittedSessions === 'number'
                && Number.isFinite(payload.omittedSessions) ? payload.omittedSessions : 0;
            const omittedDetail = payload.omittedDetail === true
                || sessions.some((item) => item && item.omittedDetail === true);
            return { sessions, truncated: payload.truncated === true, omittedSessions, omittedDetail };
        }
        /*
         * [3.0.6][Batch 2] Kanban polling is shared by session.
         *
         * In the old implementation, each TurnCard calls usePlans(sessionId), each requesting it every 4 seconds:
         * A session has 30 cards, which means 30 requests/4s. The server has to rebuild plan without memory record every time.
         * Now the same key (''=Allsession, or specific sessionId) has only one poller + a set of subscribers,
         * It stops when the last subscriber is unloaded; new subscribers get the current snapshot immediately without repeated requests.
         */
        const planPolls = new Map();
        /* [Review and Fix] The upper limit of hanging in a single poll: when the click timeout error path is processed, the running will never be allowed to happen forever. */
        const PLAN_POLL_TIMEOUT_MS = 15000;
        function emptyPlansState() {
            return {
                loading: true,
                sessions: [],
                truncated: false,
                omittedSessions: 0,
                omittedDetail: false,
                error: null,
                updatedAt: null,
            };
        }
        function usePlans(sessionId) {
            const key = sessionId || '';
            const [state, setState] = useState(() => planPolls.get(key)?.state ?? emptyPlansState());
            useEffect(() => {
                let entry = planPolls.get(key);
                if (!entry) {
                    entry = {
                        state: emptyPlansState(),
                        listeners: new Set(),
                        timer: null,
                        controller: null,
                        running: false,
                        run: null,
                        timedOut: false,
                        onVisible: null,
                    };
                    planPolls.set(key, entry);
                }
                const listener = (next) => setState(next);
                entry.listeners.add(listener);
                setState(entry.state);
                if (!entry.run) {
                    entry.run = async () => {
                        if (entry.running)
                            return;
                        /*
                         * [Review and Fix] The background tab skips this poll: interval is retained, after returning to the foreground
                         * Natural recovery; there is also visibilitychange monitoring to immediately replenish the round (see registration below).
                         */
                        if (typeof document !== 'undefined' && document.visibilityState === 'hidden')
                            return;
                        entry.running = true;
                        entry.timedOut = false;
                        const controller = new AbortController();
                        entry.controller = controller;
                        /*
                         * [Review and Fix] 15s timeout: A hanging request will no longer allow entry.running Yongzhen,
                         * The board is permanently frozen. Uninstallation abort remains silent; timeout abort takes the wrong path:
                         * console.warn + ends this running, interval continues.
                         *
                         * Prioritize AbortSignal.timeout + AbortSignal.any (no JS side timer handle,
                         * There is no hanging/handle hygiene problem); hostruntime does not support any() and returns to manual
                         * setTimeout controller (equivalent implementation), the handle is hung on entry, finally and
                         * uninstall cleanup dual-channel cleanup - note that unref is prohibited here: this is a closing timer
                         * (tests/handle-policy.test.ts contract), unref will make the node event loop
                         * Empty ahead of time and kanban the wrong path will never be reached.
                         */
                        const anySignal = typeof AbortSignal.any === 'function'
                            && typeof AbortSignal.timeout === 'function';
                        let timeoutTimer = null;
                        const signal = anySignal
                            ? AbortSignal.any([controller.signal, AbortSignal.timeout(PLAN_POLL_TIMEOUT_MS)])
                            : (() => {
                                timeoutTimer = setTimeout(() => {
                                    entry.timedOut = true;
                                    controller.abort();
                                }, PLAN_POLL_TIMEOUT_MS);
                                return controller.signal;
                            })();
                        entry.timeoutTimer = timeoutTimer;
                        try {
                            const plansPayload = await fetchPlans(sessionId, signal);
                            if (signal.aborted)
                                return;
                            entry.state = {
                                loading: false,
                                sessions: plansPayload.sessions,
                                truncated: plansPayload.truncated === true,
                                omittedSessions: plansPayload.omittedSessions,
                                omittedDetail: plansPayload.omittedDetail === true,
                                error: null,
                                updatedAt: Date.now(),
                            };
                        }
                        catch (error) {
                            /*
                             * Quiet condition: "Active abort (uninstall/reentrant)" only. The timeout determination must be covered in both directions——
                             * The manual bottom path is set to entry.timedOut; the timeout in the AbortSignal.any path is only reflected as
                             * The combined signal is aborted but the controller is not (uninstall is just the opposite: the controller aborts first).
                             */
                            const timedOut = entry.timedOut === true
                                || (signal.aborted === true && controller.signal.aborted === false);
                            if (signal.aborted && !timedOut)
                                return;
                            if (timedOut) {
                                console.warn('[dsh-workplan] plans polling timeout (15000ms), this round has ended, the next round will continue', error);
                            }
                            entry.state = {
                                ...entry.state,
                                loading: false,
                                error: error instanceof Error ? error.message : String(error),
                            };
                        }
                        finally {
                            if (timeoutTimer !== null)
                                clearTimeout(timeoutTimer);
                            entry.timeoutTimer = null;
                            entry.running = false;
                            entry.timedOut = false;
                            entry.controller = null;
                            entry.listeners.forEach((notify) => notify(entry.state));
                        }
                    };
                    entry.run();
                    entry.timer = setInterval(() => entry.run(), 4000);
                    /*
                     * [Review and Fix] Immediately make up for one round after returning to the foreground: polling triggered by interval during the background period
                     * All is skipped. If it is not filled up, the user will switch back and wait for one cycle at most.
                     */
                    entry.onVisible = () => {
                        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
                            entry.run?.();
                        }
                    };
                    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
                        document.addEventListener('visibilitychange', entry.onVisible);
                    }
                }
                return () => {
                    entry.listeners.delete(listener);
                    if (entry.listeners.size === 0) {
                        if (entry.timer)
                            clearInterval(entry.timer);
                        if (entry.timeoutTimer)
                            clearTimeout(entry.timeoutTimer);
                        entry.controller?.abort();
                        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
                            document.removeEventListener('visibilitychange', entry.onVisible);
                        }
                        planPolls.delete(key);
                    }
                };
            }, [key, sessionId]);
            return { ...state, reload: () => planPolls.get(key)?.run?.() };
        }
        function ErrorBanner({ message, onRetry, t }) {
            return h('div', { className: 'dsh-wp-banner dsh-wp-banner--error', role: 'alert' }, h('div', { className: 'dsh-wp-section-title' }, t('error')), h('div', { className: 'dsh-wp-error-text' }, message || t('noResult')), h('button', { type: 'button', className: 'dsh-wp-button', style: { marginTop: '8px' }, onClick: onRetry }, t('retry')));
        }
        /*
         * [3.0.1] Kanban: Execution time information and historical replay.
         *
         * There is no time limit for the execution of the responsible person and expert, and the client is not allowed to Show countdown, negotiate the upper limit, or "what will happen at the end":
         *   - plan definition: estimateMinutes is for reference only; timeoutMs is a historical field and does not form a cutoff;
         *   - Status line: startedAt is only used for the execution time; deadlineAt/timeJournal/timeWarning/
         *     pendingAdjudication is only for history; timeNotice is the start of work information;
         *     noticeChannel is the child→master delivery observation;
         *     [T7] leaderEstimate (aggregation of leader duration, derived when read by the server: all members sent to express the complete equation,
         *     Otherwise, the partial sum + gap list; null/missing, the whole block will not be rendered, and the client is strictly prohibited from summing).
         *
         * The client does not deduce the state machine or make up fields: if any field is missing, Show will be missing a line; if All is missing, the entire block will not be rendered.
         * [object Object].
         */
        function TimeNegotiation({ item, subtask, t }) {
            const estimate = positiveNumber(subtask?.estimateMinutes);
            const journal = Array.isArray(item?.timeJournal) ? item.timeJournal : [];
            const extensions = journal
                .filter((entry) => entry?.action === 'extend' && positiveNumber(entry?.extendMs))
                .slice(-3);
            const notice = item?.timeNotice && typeof item.timeNotice === 'object' ? item.timeNotice : null;
            const warning = item?.timeWarning && typeof item.timeWarning === 'object' ? item.timeWarning : null;
            const channel = item?.noticeChannel && typeof item.noticeChannel === 'object' ? item.noticeChannel : null;
            const pending = item?.pendingAdjudication === true;
            /*
             * [T7][J2/J6] Aggregation of leader task duration: only render the leaderEstimate issued by the server
             * (plan.ts deriveLeaderEstimate is derived when reading, via serialisePlan→derivePlanSnapshot
             * distributed from the same source). The client is strictly prohibited from summing or deriving state machines: reported===expected only for
             * Wording choice (J1: Only when all members are sent can the complete equation be expressed). totalMinutes=0 is legal (F3
             * partial sum 0), so use ≥0 guard instead of positiveNumber; field missing/null (J8 empty
             * roster/replanned old line/out of bounds fail-closed) ⇒ Do not render this block.
             */
            const leaderEstimate = item?.leaderEstimate && typeof item.leaderEstimate === 'object' ? item.leaderEstimate : null;
            const leaderExpected = leaderEstimate && Number.isInteger(leaderEstimate.expected) && leaderEstimate.expected > 0 ? leaderEstimate.expected : null;
            const leaderReported = leaderEstimate && Number.isInteger(leaderEstimate.reported) && leaderEstimate.reported >= 0 ? leaderEstimate.reported : null;
            const leaderMinutes = leaderEstimate && Number.isFinite(Number(leaderEstimate.totalMinutes)) && Number(leaderEstimate.totalMinutes) >= 0 ? Number(leaderEstimate.totalMinutes) : null;
            const leaderShown = leaderEstimate !== null && leaderExpected !== null && leaderReported !== null && leaderMinutes !== null;
            const facts = [t('noTimeLimit')];
            if (estimate)
                facts.push(`${t('estimateMinutes')}：${estimate} ${t('minutes')}`);
            const notes = [];
            if (notice) {
                const declared = positiveNumber(notice.declaredMinutes);
                const reason = typeof notice.reason === 'string' && notice.reason
                    ? `（${t('reason')}：${notice.reason.slice(0, 80)}）`
                    : '';
                notes.push(declared
                    ? `${t('startNotice')}：${declared} ${t('minutes')}${reason}`
                    : `${t('startNotice')}${reason}`);
            }
            if (extensions.length > 0) {
                notes.push(`${t('timeExtensions')}：${extensions.map((entry) => `+${Math.round(Number(entry.extendMs) / 60000)} ${t('minutes')}`).join('；')}`);
            }
            if (warning) {
                const remaining = positiveNumber(warning.remainingMs);
                notes.push(`${t('timeWarning')}：${remaining
                    ? `${t('remaining')} ${Math.round(remaining / 1000)} ${t('seconds')}`
                    : t('pendingAdjudication')}`);
            }
            if (channel) {
                const stateText = channel.state === 'observed' ? t('noticeChannelObserved')
                    : channel.state === 'awaiting' ? t('noticeChannelAwaiting') : t('noticeChannelNotObserved');
                const reason = typeof channel.reason === 'string' && channel.reason
                    ? `（${t('reason')}：${channel.reason}）`
                    : '';
                notes.push(`${t('noticeChannel')}：${stateText}${reason}`);
            }
            if (pending)
                notes.push(`${t('pendingAdjudication')}：${t('pendingAdjudicationHint')}`);
            /*
             * [T7][J1 Plan A] Only when all members send (reported===expected) can the complete equation be expressed
             * "The person in charge's task duration = the sum of the estimated work starts of all subordinates"; otherwise, "partial sum (X/Y)" must be pressed
             * Mark and truthfully list the gaps. List join only displays splicing, not summing; value All
             * From the leaderEstimate issued by the server, the client does not do any arithmetic.
             */
            if (leaderShown) {
                const missingNames = Array.isArray(leaderEstimate.missing) ? leaderEstimate.missing.filter((name) => typeof name === 'string' && name !== '') : [];
                const failedNames = Array.isArray(leaderEstimate.failed) ? leaderEstimate.failed.filter((name) => typeof name === 'string' && name !== '') : [];
                const gaps = (missingNames.length > 0 ? fill(t('leaderEstimateMissing'), { names: missingNames.join('、') }) : '')
                    + (failedNames.length > 0 ? fill(t('leaderEstimateFailed'), { names: failedNames.join('、') }) : '');
                notes.push(leaderReported === leaderExpected
                    ? fill(t('leaderEstimateFull'), { minutes: leaderMinutes, reported: leaderReported, expected: leaderExpected })
                    : fill(t('leaderEstimatePartial'), { minutes: leaderMinutes, reported: leaderReported, expected: leaderExpected, gaps }));
                // The historical leaderEstimateOverCriterion field is no longer rendered as an alarm; the estimate does not constitute a time criterion.
            }
            return h('div', { className: 'dsh-wp-time' }, h('div', { className: 'dsh-wp-time-title' }, t('timeNegotiation')), facts.length > 0
                ? h('div', { className: 'dsh-wp-time-row' }, facts.map((fact, factIndex) => h('span', { key: String(factIndex) }, fact)))
                : null, notes.map((note, noteIndex) => h('p', { key: String(noteIndex), className: 'dsh-wp-time-note' }, note)));
        }
        function SubtaskRow({ item, subtask, index, t, open, onOpenChange }) {
            const status = item?.status ?? 'pending';
            /*
             * [1.11.0] Closed loop logo: Completed ≠ Reported; replanned rows are grayed out and point to successors.
             *
             * Here only the `closure/replacedBy` issued by `serialisePlan` is rendered, not on the client side
             * Derive any state (contract §8.3: Clients MUST NOT maintain a local state machine). In the definition of plan
             * `supersededAt` is the same fact, only for the history of "missing status line".
             */
            const closure = item?.closure ?? (subtask?.supersededAt ? 'replanned' : null);
            const replacedBy = Array.isArray(item?.replacedBy)
                ? item.replacedBy
                : (Array.isArray(subtask?.replacedBy) ? subtask.replacedBy : []);
            /*
             * [1.11.0] M9: Each gear of the closed loop must be visible in the left column.
             *
             * Only when Show is "reported/replanned", a request waiting for main agent's decision looks like this
             * Normally "blocked", neither main agent nor the user can see "it is waiting for your decision" from the progress bar.
             * The copywriting is determined by the `closure` issued by the server, and the client does not deduce the status.
             */
            const closureText = closure === 'replanned'
                ? (replacedBy.length > 0 ? fill(t('closureReplannedTo'), { ids: replacedBy.join('、') }) : t('closureReplanned'))
                : closure === 'reported' ? t('closureReported')
                    : closure === 'done' ? t('closureDone')
                        : closure === 'assigned' ? t('closureAssigned')
                            : closure === 'acknowledged' ? t('closureAcknowledged')
                                : closure === 'instructed' ? t('closureInstructed')
                                    : closure === 'escalated' ? t('closureEscalated')
                                        /*
                                         * [1.11.0] transient dump (T10 N7): status line has been in_progress,
                                         * But the closed-loop field is still pending (a line in the old payload/reconstruction). No
                                         * The logo will make this line look like "no closed-loop meaning", add one and just describe
                                         * The fact that it is "executing" does not infer whether it has been reported.
                                         */
                                        : status === 'in_progress' ? t('closureRunning')
                                            : '';
            const closureLabel = closureText;
            const closureTone = closure === 'reported' ? 'done'
                : closure === 'escalated' ? 'blocked'
                    : closure === 'replanned' ? 'idle'
                        : 'idle';
            /*
             * [1.11.0] "The instruction has been sent, but the sub-session has not been moved yet" (T10 N4).
             *
             * `instructionOverdue` is written by the 60s timer and cleared by the first progress of subsession; it describes
             * It is waiting for the fact, not failure, so the blocked color is used to remind but the status is not changed.
             */
            const instructionOverdue = item?.instructionOverdue === true;
            const tone = closure === 'replanned' ? 'idle' : toneOfStatus(status);
            const pct = clampPct(item?.progress ?? 0);
            /*
             * [2.2.7][T2/Fifth gear] UI Pill whitelist: REASONING_EFFORTS with plan.ts
             * (low / medium / high
             * host constant, here is one of the only two sources of truth - missing changes will cause the new tier to disappear silently on the task card.
             * [2.3.9][T3] The model family has narrowed its caliber: the qwen series is only low/medium/xhigh, and the rest are only
             * The **prior constraints** of low/high/max occur during plan verification (validatePlan allowedEfforts)
             * With the dispatch entry (runtime static narrowing + qwen-rule leaving traces); the plan field itself is the storage complete set
             * The fifth gear (the old plan/other model plan can be played back and displayed in this session), so Pill continues to press the fifth gear Show,
             * Deletion by family is not allowed - the legality of the family is subject to narrowing/rejection before sending, and does not rely on UI filtering.
             */
            const rawEffort = typeof item?.effortOverride === 'string' && item.effortOverride
                ? item.effortOverride
                : subtask?.reasoningEffort;
            const effort = typeof rawEffort === 'string' && ['low', 'medium', 'high', 'xhigh', 'max'].includes(rawEffort)
                ? rawEffort
                : null;
            const summaryMeta = [
                h('span', { key: 'who' }, `${t('who')}：${deptName(t, subtask.department)} · ${subtask.role}`),
                effort ? h(Pill, { key: 'effort', tone: 'idle' }, `${t('reasoningEffort')}：${effort}`) : null,
                status === 'in_progress' ? h('span', { key: 'pct', className: 'dsh-wp-subtask-pct' }, `${t('progressLabel')} ${pct}%`) : null,
            ].filter(Boolean);
            const summaryBadges = [
                closureLabel ? h(Pill, { key: 'closure', tone: closureTone }, closureLabel) : null,
                instructionOverdue ? h(Pill, { key: 'overdue', tone: 'blocked' }, t('closureNoAck')) : null,
                h(Pill, { key: 'status', tone }, progressText(item, t)),
            ].filter(Boolean);
            return h('div', { className: `dsh-wp-subtask dsh-wp-tone-${tone}` }, h(Collapse, {
                className: 'dsh-wp-subtask-collapse',
                panelClassName: 'dsh-wp-subtask-panel',
                defaultOpen: false,
                open,
                onOpenChange,
                title: `${workLabel(t, index)}：${subtask.title}`,
                meta: summaryMeta,
                badge: summaryBadges,
            }, h('div', { className: 'dsh-wp-subtask-body' }, h('p', null, h('strong', null, `${t('what')}：`), subtask.objective), h('div', null, h('strong', null, `${t('how')}：`), h(Bullets, { items: subtask.method })), h('div', null, h('strong', null, `${t('doneWhen')}：`), h(Bullets, { items: subtask.acceptance })), subtask.outputs?.length ? h('div', null, h('strong', null, `${t('willDeliver')}：`), h(Bullets, { items: subtask.outputs })) : null, 
            // [3.2.7][P2] Completed/in progress subtask should not be Show "wait for the previous work to be completed first".
            subtask.dependsOn?.length && status !== 'done' && status !== 'in_progress' ? h('p', { className: 'dsh-wp-muted' }, `${t('waitFor')}: Wait for the previous work to be completed before starting this step.`) : null), h(TimeNegotiation, { item, subtask, t }), status === 'in_progress' ? h(Progress, { value: pct, tone }) : null, status === 'in_progress' ? h('div', { className: 'dsh-wp-progress-meta' }, h('span', null, `${t('progressLabel')} ${pct}%`)) : null, 
            /*
             * [1.11.0] cross-department requirement (user m00687): the proposer, assignee, and reply must all be in
             * The progress bar is visible. Otherwise, the user can only guess from a paragraph of text in the result message "Who is handling this request?"
             * It can’t be done,” but the delivery of gate has already blocked the entire plan because of it.
             */
            Array.isArray(item?.handoffs) && item.handoffs.length
                ? h('div', { className: 'dsh-wp-subtask-body' }, h('div', null, h('strong', null, `${t('handoffs')}：`)), h('ul', { className: 'dsh-wp-muted' }, item.handoffs.map((handoff) => h('li', { key: String(handoff?.id ?? '') }, `${String(handoff?.id ?? 'H?')} ${String(handoff?.request ?? '')}`
                    + `${handoff?.department ? ` → ${deptName(t, handoff.department)}` : ''}`
                    + `｜${handoffStatusText(t, handoff?.status)}`
                    + `${handoff?.response ? `：${String(handoff.response)}` : ''}`))))
                : null, 
            /*
             * [2.3.9][T4b] The third layer dispatch billboard (user request 4/5): department lead is assigned to
             * Each subordinate of the world's top experts, their reasoning level (including traces of cross-border clamping) and real-time status
             * It must be visible to the user and main agent, otherwise "Who was assigned to the third layer and whether it was run or not" will only exist
             * The person in charge is sessionli. datasource = statusline delegates(applyStatus sanitizer +
             * durable workplan-update playback, Refresh/restart is not lost), the client does not deduce the status.
             */
            Array.isArray(item?.delegates) && item.delegates.length
                ? h('div', { className: 'dsh-wp-subtask-body' }, h('div', null, h('strong', null, `${t('delegates')}：`)), h('ul', { className: 'dsh-wp-muted' }, item.delegates.map((member, memberIndex) => h('li', { key: `${String(member?.childId ?? member?.member ?? '')}-${memberIndex}` }, `└ ${String(member?.member ?? '?')}`
                    + `（${member?.role === 'member' ? t('delegateMember') : t('delegateExpert')}）`
                    + `｜${t('reasoningEffort')}：${String(member?.effort ?? '?')}`
                    + (member?.requested && member.requested !== member.effort ? `(cross-border clamping from ${String(member.requested)}）` : '')
                    + (member?.selfEffort ? `｜Self-matching file ${String(member.selfEffort)}${member?.selfEffortRequested && member.selfEffortRequested !== member.selfEffort ? `(clamped from ${String(member.selfEffortRequested)}）` : ''}` : '｜Self-matching file, waiting for self-matching')
                    + `｜${t(`delegateStatus.${String(member?.status ?? 'running')}`)}`
                    /*
                     * [2.5.6] The third layer of closed-loop visibility: leaf's "to be instructed/given instructions/responsed"
                     * The same set of closure copywriting as the first layer (issued by the server, not deduced by the client),
                     * Questions for instructions are displayed together with the instructions marker, so the person in charge/user can see who is waiting for whom at a glance.
                     */
                    + (member?.escalation ? `｜${t('closureEscalated')}${member.escalation.question ? `：${String(member.escalation.question)}` : ''}` : '')
                    + (member?.lastInstruction ? `｜${t('closureInstructed')}` : '')
                    + (member?.closure === 'acknowledged' ? `｜${t('closureAcknowledged')}` : '')
                    + (member?.instructionOverdue ? `｜${t('closureNoAck')}` : '')
                    + (member?.summary ? `：${String(member.summary)}` : '')))))
                : null, 
            /*
             * [3.1.5] Kanban cannot just be completed by Show experts one by one; when all subordinates are done and department rows are still
             * When summarizing, you must explicitly state "expert has been completed and is waiting for the person in charge to summarize", otherwise the same panel will be
             * There are two conclusions: "completed" and "unfinished".
             */
            item?.delegateCompletion && status !== 'done'
                ? h('p', { className: 'dsh-wp-muted' }, 
                /*
                 * [T4][F2] "Only indicates that the summary has not been completed" is only true for rows that are still advancing. blocked/failed
                 * Even if expert is all done, it is not "waiting for summary" but "our bank is blocked" - only Show is true
                 * Completion number to avoid false explanations (the server-side awaitingLeaderSummary has been tightened to the same standard,
                 * Let’s do the presentation guard again here, and history payload will not reproduce the old copy).
                 */
                item.delegateCompletion.awaitingLeaderSummary && (status === 'in_progress' || status === 'pending')
                    ? t('delegateAwaitingSummary')
                    : fill(t('delegateCompletionSummary'), { done: item.delegateCompletion.done, total: item.delegateCompletion.total }))
                : null, status !== 'blocked' && item?.summary ? h('p', { className: 'dsh-wp-muted dsh-wp-subtask-callout dsh-wp-subtask-callout--summary' }, `${t('summary')}：${String(item.summary)}`) : null, 
            /*
             * [1.10.0] R-02: "Stuck reason" only belongs to unfinished lines.
             *
             * 1.9.1 unconditionally renders `item.error`, as long as a failure text remains in the history record, it will be
             * Under a row of cards with status=done, write "Cause of stuck: The budget for this round has been exhausted..." - "Completed"
             * Sharing the same screen with "stuck" is exactly the contradiction in the user's screenshot. The data layer has ensured that the done row does not
             * error (I12), here is another presentation guard: any historical payload, old cache will not reappear.
             */
            item?.error && status !== 'done'
                ? h('p', { className: 'dsh-wp-error-text dsh-wp-subtask-callout dsh-wp-subtask-callout--error' }, `${t(status === 'blocked' ? 'blockedReason' : 'pendingReason')}：${plainError(item.error)}`)
                : null, status === 'done' && item?.lastError
                ? h('p', { className: 'dsh-wp-muted' }, `${t('lastErrorNote')}：${plainError(item.lastError)}`)
                : null, h('details', { className: 'dsh-wp-details' }, h('summary', null, t('more')), h('div', { className: 'dsh-wp-grid', style: { marginTop: '8px' } }, h(Field, { label: t('person') }, subtask.role || '—'), h(Field, { label: t('inputs') }, h(Bullets, { items: subtask.inputs })), h(Field, { label: t('risk') }, subtask.risk || '—'), h(Field, { label: t('planId') }, subtask.id || '—')))));
        }
        function StageCard({ stage, statuses, index, t }) {
            const [openSubtasks, setOpenSubtasks] = useState({});
            const byId = useMemo(() => new Map((statuses || []).map((item) => [item.subtaskId, item])), [statuses]);
            const allItems = (stage.subtasks || []).map((subtask) => ({ subtask, item: byId.get(subtask.id) }));
            /*
             * Rows [1.11.0] replaced/undone by replanning are still rendered (retroactively), but do not enter the phase denominator:
             * Otherwise, "replace one item" will make phase always stop at 4/5, and the progress and total number seen by the user will be inconsistent with each other.
             * The same `supersededAt` also determines the denominator of `definedSubtaskCount`.
             */
            const items = allItems.filter(({ subtask }) => !subtask.supersededAt);
            const done = items.filter(({ item }) => item?.status === 'done').length;
            const blocked = items.filter(({ item }) => item?.status === 'blocked').length;
            const inProgress = items.some(({ item }) => item?.status === 'in_progress');
            // [1.5.2] has the same rule as `planStageRows`: done means active, no longer only
            // It is considered "doing" only when there is in_progress. The old rule allows the same phase to be "doing" in the overview line Show,
            // In phase card Show "has not started yet" (T5 C9).
            const tone = blocked > 0 ? 'blocked' : items.length > 0 && done === items.length ? 'done' : inProgress || done > 0 ? 'active' : 'idle';
            // Same tone/counts as before; only the presentation moved into the
            // collapsed summary row (done/total + state pill), so the numbers keep one
            // source: this step's own items from `statuses`.
            const stateText = blocked > 0
                ? `${blocked} ${t('stats.blocked')}`
                : items.length > 0 && done === items.length
                    ? t('helpDone')
                    : inProgress ? t('phase.executing')
                        : done > 0 ? fill(t('nowRemaining'), { n: items.length - done }) : t('phase.pending');
            const keyOf = (subtask, subIndex) => String(subtask?.id ?? `idx-${subIndex}`);
            const allOpen = allItems.length > 1
                && allItems.every(({ subtask }, subIndex) => Boolean(openSubtasks?.[keyOf(subtask, subIndex)]));
            const toggleSubtask = (key, next) => {
                setOpenSubtasks((prev) => ({ ...(prev || {}), [key]: next }));
            };
            const stopEvent = (event) => {
                if (event && typeof event.stopPropagation === 'function')
                    event.stopPropagation();
            };
            const toggleAllSubtasks = (event) => {
                stopEvent(event);
                const nextOpen = !allOpen;
                setOpenSubtasks((prev) => {
                    const next = { ...(prev || {}) };
                    allItems.forEach(({ subtask }, subIndex) => {
                        next[keyOf(subtask, subIndex)] = nextOpen;
                    });
                    return next;
                });
            };
            const handleBulkKeyDown = (event) => {
                const key = event?.key;
                if (key === 'Enter' || key === ' ' || key === 'Spacebar')
                    stopEvent(event);
            };
            return h('section', { className: `dsh-wp-stage dsh-wp-tone-${tone}` }, h(Collapse, {
                className: 'dsh-wp-stage-collapse',
                panelClassName: 'dsh-wp-stage-body',
                title: `${stageLabel(t, index)}：${stage.name}`,
                meta: `${done}/${items.length} ${t('stats.done')}`,
                badge: h(Pill, { tone }, stateText),
            }, h('div', { className: 'dsh-wp-stage-brief' }, h('div', { className: 'dsh-wp-stage-goal' }, `${t('what')}：${stage.goal}`), h('div', { className: 'dsh-wp-checkpoint' }, `${t('checkpoint')}：${stage.checkpoint}`)), allItems.length > 0
                ? h('div', { className: 'dsh-wp-subtask-toolbar' }, h('span', { className: 'dsh-wp-subtask-toolbar-label' }, `${t('subtasks')}（${allItems.length}）`), allItems.length > 1
                    ? h('button', {
                        type: 'button',
                        className: 'dsh-wp-subtask-bulk-btn',
                        onClick: toggleAllSubtasks,
                        onKeyDown: handleBulkKeyDown,
                    }, allOpen ? t('collapseAllWork') : t('expandAllWork'))
                    : null)
                : null, allItems.map(({ subtask, item }, subIndex) => {
                const key = keyOf(subtask, subIndex);
                return h(SubtaskRow, {
                    key,
                    subtask,
                    item,
                    index: subIndex,
                    t,
                    open: Boolean(openSubtasks?.[key]),
                    onOpenChange: (next) => toggleSubtask(key, next),
                });
            })));
        }
        function Analysis({ session, t }) {
            const task = session.taskUnderstanding || {};
            const contradictions = session.contradictions || {};
            const primary = contradictions.primary || {};
            return h('details', { className: 'dsh-wp-details' }, h('summary', null, t('analysis')), h('div', { className: 'dsh-wp-muted', style: { marginTop: '6px' } }, t('whyHint')), h('div', { className: 'dsh-wp-section' }, h('div', { className: 'dsh-wp-section-title' }, t('taskUnderstanding')), h('div', { className: 'dsh-wp-grid' }, h(Field, { label: t('deliverable') }, task.deliverable || '—'), h(Field, { label: t('successCriteria') }, h(List, { items: task.successCriteria, empty: '—' })), h(Field, { label: t('constraints') }, h(List, { items: task.constraints, empty: '—' })), h(Field, { label: t('knownFacts') }, h(List, { items: task.knownFacts, empty: '—' })), h(Field, { label: t('unknowns') }, h(List, { items: task.unknowns, empty: '—' })), h(Field, { label: t('assumptions') }, h(List, { items: task.assumptions, empty: '—' })))), primary.statement ? h('div', { className: 'dsh-wp-section' }, h('div', { className: 'dsh-wp-section-title' }, t('contradictions')), h(Field, { label: t('primaryContradiction') }, primary.statement), h('div', { className: 'dsh-wp-grid', style: { marginTop: '8px' } }, h(Field, { label: t('evidence') }, h(List, { items: primary.evidence, empty: '—' })), h(Field, { label: t('whyPrimary') }, primary.whyPrimary || '—'), h(Field, { label: t('secondary') }, h(List, { items: contradictions.secondary, empty: '—' })), h(Field, { label: t('transformation') }, h(List, { items: contradictions.transformationConditions, empty: '—' })))) : null, session.risks?.length ? h('div', { className: 'dsh-wp-section' }, h('div', { className: 'dsh-wp-section-title' }, t('risks')), session.risks.map((risk, index) => h('div', { className: 'dsh-wp-field', key: index, style: { marginTop: '6px' } }, h('div', { className: 'dsh-wp-field-value' }, risk.risk), h('div', { className: 'dsh-wp-field-label' }, `${t('likelihood')}: ${levelText(t, risk.likelihood)} · ${t('impact')}: ${risk.impact}`), h('div', { className: 'dsh-wp-muted' }, `${t('mitigation')}: ${risk.mitigation} · ${t('trigger')}: ${risk.trigger}`)))) : null, session.verification?.length ? h('div', { className: 'dsh-wp-section' }, h('div', { className: 'dsh-wp-section-title' }, t('verification')), session.verification.map((item, index) => h('div', { className: 'dsh-wp-field', key: index, style: { marginTop: '6px' } }, h('div', { className: 'dsh-wp-field-value' }, item.item), h('div', { className: 'dsh-wp-muted' }, `${item.method} → ${item.evidence}`)))) : null, session.practiceLoop ? h('div', { className: 'dsh-wp-section' }, h('div', { className: 'dsh-wp-section-title' }, t('practiceLoop')), h('div', { className: 'dsh-wp-grid' }, h(Field, { label: t('plan') }, session.practiceLoop.plan), h(Field, { label: t('do') }, session.practiceLoop.do), h(Field, { label: t('check') }, session.practiceLoop.check), h(Field, { label: t('act') }, session.practiceLoop.act))) : null, h('div', { className: 'dsh-wp-section dsh-wp-muted' }, t('advancedHint')), h('div', { className: 'dsh-wp-section dsh-wp-muted dsh-wp-code' }, `${t('planId')}: ${session.planId || '—'}`));
        }
        // ── 1.5.0 Progress charting: Upgrade "Done/Stuck" from a line of 12px text to a chart ──
        // Data only comes from session.stats / session.stages / session.statuses; All is pure function,
        // No side effects, no new dependency; 0/0 and dirty data converge to "-", and NaN / Infinity will never be output.
        const PLAN_RING_SIZE = 44;
        const PLAN_RING_RADIUS = 18;
        const PLAN_RING_STROKE = 4;
        const PLAN_RING_CIRCUMFERENCE = 2 * Math.PI * PLAN_RING_RADIUS;
        function planCount(value) {
            const number = Number(value);
            if (!Number.isFinite(number))
                return 0;
            return Math.max(0, Math.round(number));
        }
        /*
         * The only formula for [1.5.2] plan level percentage.
         *
         * 1.5.1 and before, there are at least three places on the same page each with `Math.round(done / total * 100)`:
         * Card ring (planCounts), group head ring (groupTotals), press bar (TaskBars / Overview Bar Chart).
         * It is just a coincidence that the three implementations have the same caliber. Any single change will cause "two percentages of the same card" to reappear.
         * Now there is only this one function, it will be called everywhere else.
         */
        function planPercent(done, total) {
            return total > 0 ? Math.round((done / total) * 100) : null;
        }
        /*
         * [1.10.0] C-11: 100% from only one source.
         *
         * `done/total` is the "number of rows", and the server's `stats.progress` is the "weighted completion degree".
         * The two are 92 and 95 respectively when 12 done + 1 blocked@95 (T3 actual measurement). The interface only displays
         * A number: the percentage of rows; but as long as the weighted caliber is a little less (or All row done is not deliverable),
         * It is not allowed to display 100 - "100%" on this page must also mean "every row is completed".
         */
        function cappedPercent(raw, stats) {
            if (raw === null)
                return null;
            const weighted = Number(stats?.progress);
            if (raw >= 100 && Number.isFinite(weighted) && weighted < 100)
                return 99;
            if (raw > 100)
                return 100;
            return raw;
        }
        // The same caliber as groupTotals: first clip to [0,total], and then let "doing/not started yet"
        // After eating the remaining amount, the sum of the four segments is always equal to the total (the constituent bars will not overflow or have negative width).
        function planCounts(stats) {
            const source = stats || {};
            const total = planCount(source.total);
            const done = Math.min(planCount(source.done), total);
            const blocked = Math.min(planCount(source.blocked), total - done);
            const active = Math.min(planCount(source.inProgress), total - done - blocked);
            const pending = Math.max(0, total - done - blocked - active);
            return { total, done, active, blocked, pending, percent: cappedPercent(planPercent(done, total), source) };
        }
        /*
         * [1.5.2] completes the second insurance of semantics: state copy must obey counting facts.
         *
         * The backend has guaranteed that "work item All done ⇒ phase=done" (`reconcilePhase`). Here’s another layer of detours,
         * Make it impossible for any historical payload, old cache or third-party organized payload to render "100% +
         * "Finishing": when the count is complete and everything is completed, it will be presented as "completed"; conversely, phase means done
         * However, when there are still unfinished items in the count, it will be downgraded according to the real count to avoid "completed work with unfinished work hanging below it".
         *
         * The original phase is not moved when the count is unknown (total=0, such as Cancel or not yet decomposition) - there are no facts at this time
         * You can overwrite it, and hard modification will erase the "In Progress/Completed" grouping basis together.
         * "Integrating" is only upgraded to done when all counting proofs are completed, otherwise the original semantics are retained (replaying the old session).
         */
        function planPhaseOf(rawPhase, counts) {
            const phase = String(rawPhase ?? 'pending');
            if (counts.total > 0) {
                if (counts.done === counts.total)
                    return 'done';
                if (phase === 'done') {
                    if (counts.blocked > 0)
                        return 'blocked';
                    if (counts.active > 0)
                        return 'executing';
                    return 'pending';
                }
            }
            return phase;
        }
        /*
         * [1.8.4] A card's phase can only have one conclusion, and the "survival fact" must have veto power.
         *
         * In the screenshot of the accident (2026-10-30 20:06:33), the same card is in the "Ended" group, but step 4 says
         * "Doing it". The root cause is in the backend (`turn/end` ends earlier than asynchronous dispatch), but the presentation layer must also be able to
         * Self-protection: The server now sends `running` together, and here is a layer of detail based on this - payload also said
         * When "Ended" and "dispatch is still running", the survival fact shall prevail, and "Ended" will never be rendered.
         * The old payload does not have a `running` field (undefined) and the behavior remains the same.
         */
        function sessionPhaseOf(session, counts) {
            const resolved = counts ?? planCounts(session?.stats || {});
            const phase = planPhaseOf(session?.phase || 'pending', resolved);
            if (phase === 'ended' && session?.running === true) {
                const suspended = String(session?.suspendedPhase ?? '');
                return suspended !== '' && suspended !== 'ended' ? suspended : 'executing';
            }
            return phase;
        }
        function planStatusMap(statuses) {
            const byId = new Map();
            for (const item of Array.isArray(statuses) ? statuses : []) {
                if (item && item.subtaskId != null)
                    byId.set(String(item.subtaskId), item);
            }
            return byId;
        }
        function planTaskEntries(stages, statuses) {
            const byId = planStatusMap(statuses);
            const entries = [];
            for (const stage of Array.isArray(stages) ? stages : []) {
                const subtasks = Array.isArray(stage?.subtasks) ? stage.subtasks : [];
                for (const subtask of subtasks) {
                    if (subtask?.id == null)
                        continue;
                    const item = byId.get(String(subtask.id));
                    if (subtask?.supersededAt || item?.closure === 'replanned')
                        continue;
                    entries.push({ title: String(subtask?.title ?? ''), status: String(item?.status ?? 'pending') });
                }
            }
            return entries;
        }
        // Current phase = the first phase with "doing"; otherwise, the first phase that has not finished All.
        function planCurrentStageId(rows) {
            const running = rows.find((row) => row.active > 0);
            if (running)
                return running.id;
            const open = rows.find((row) => row.tone !== 'done');
            return open ? open.id : null;
        }
        function planStageRows(stages, statuses) {
            const byId = planStatusMap(statuses);
            const rows = [];
            const list = Array.isArray(stages) ? stages : [];
            list.forEach((stage, index) => {
                /*
                 * The old rows replaced by [1.11.0] by replanning do not participate in the phase step bar (T10 N1).
                 *
                 * The card header `definedSubtaskCount` has excluded `supersededAt`, but here it is
                 * The All lines in the plan definition are all included in the denominator, so after re-planning, "head 100%," appears.
                 * phase Article 1/2 "Double caliber". The old row is still an audit record (rendered below by status row,
                 * grayed out), but it is no longer "work to be done", so it does not enter total/done/active/
                 * blocked four counts; if only the old lines are left in a phase, the entire segment is no longer Show.
                 */
                const allSubtasks = Array.isArray(stage?.subtasks) ? stage.subtasks : [];
                const subtasks = allSubtasks.filter((subtask) => !subtask?.supersededAt);
                if (allSubtasks.length > 0 && subtasks.length === 0)
                    return;
                let done = 0;
                let active = 0;
                let blocked = 0;
                for (const subtask of subtasks) {
                    const status = subtask?.id == null ? undefined : byId.get(String(subtask.id))?.status;
                    if (status === 'done')
                        done += 1;
                    else if (status === 'in_progress')
                        active += 1;
                    else if (status === 'blocked')
                        blocked += 1;
                }
                const total = subtasks.length;
                const tone = blocked > 0
                    ? 'blocked'
                    : total > 0 && done === total
                        ? 'done'
                        : active > 0 || done > 0 ? 'active' : 'pending';
                rows.push({
                    id: String(stage?.id ?? `stage-${index}`),
                    name: String(stage?.name ?? ''),
                    index,
                    total,
                    done,
                    active,
                    blocked,
                    tone,
                    current: false,
                });
            });
            const currentId = planCurrentStageId(rows);
            return rows.map((row) => ({ ...row, current: row.id === currentId }));
        }
        // "What are you doing now?": Stuck priority is given (needs intervention), followed by being done, and then All finished/not started yet.
        function planNow(t, counts, entries) {
            const withTitle = (label, title) => (title ? `${label} · ${title}` : label);
            if (counts.blocked > 0) {
                const blocked = entries.find((entry) => entry.status === 'blocked');
                return { state: 'blocked', text: withTitle(t('stats.blocked'), blocked?.title) };
            }
            if (counts.active > 0) {
                const active = entries.find((entry) => entry.status === 'in_progress');
                return { state: 'active', text: withTitle(t('stats.inProgress'), active?.title) };
            }
            if (counts.total > 0 && counts.done === counts.total)
                return { state: 'done', text: t('helpDone') };
            /*
             * [1.5.2] Partial completion no longer falls to "Not started yet".
             *
             * `done>0` but there is no blocked and no in_progress (the budget resets the remaining items to
             * pending, or the remaining items have not yet had their turn), the old code directly returns `stats.pending` "Not started yet",
             * Directly conflicts with "1/2 Done" and 50% on the same card (T5 C5).
             */
            if (counts.done > 0) {
                return { state: 'active', text: fill(t('nowRemaining'), { n: counts.total - counts.done }) };
            }
            return { state: 'pending', text: t('stats.pending') };
        }
        function PlanRing({ percent }) {
            const value = percent === null ? null : Math.max(0, Math.min(100, Math.round(percent)));
            // No arc is drawn at 0%: the rounded endpoint will leave a small dot at 12 o'clock that is confused with "finished".
            const arc = value === null ? 0 : (value / 100) * PLAN_RING_CIRCUMFERENCE;
            return h('span', {
                className: 'dsh-wp-planviz-ring',
                'aria-hidden': 'true',
                'data-zero': value === 0 ? 'true' : 'false',
            }, h('svg', { viewBox: `0 0 ${PLAN_RING_SIZE} ${PLAN_RING_SIZE}`, width: PLAN_RING_SIZE, height: PLAN_RING_SIZE, focusable: 'false' }, h('circle', {
                className: 'dsh-wp-planring-track',
                cx: PLAN_RING_SIZE / 2,
                cy: PLAN_RING_SIZE / 2,
                r: PLAN_RING_RADIUS,
                fill: 'none',
                strokeWidth: PLAN_RING_STROKE,
            }), value !== null && value > 0
                ? h('circle', {
                    className: 'dsh-wp-planring-arc',
                    cx: PLAN_RING_SIZE / 2,
                    cy: PLAN_RING_SIZE / 2,
                    r: PLAN_RING_RADIUS,
                    fill: 'none',
                    strokeWidth: PLAN_RING_STROKE,
                    strokeLinecap: 'round',
                    strokeDasharray: `${arc} ${PLAN_RING_CIRCUMFERENCE - arc}`,
                    transform: `rotate(-90 ${PLAN_RING_SIZE / 2} ${PLAN_RING_SIZE / 2})`,
                })
                : null));
        }
        function PlanLegend({ t, counts }) {
            const items = [
                { kind: 'done', label: t('stats.done'), count: counts.done },
                { kind: 'active', label: t('stats.inProgress'), count: counts.active },
                { kind: 'blocked', label: t('stats.blocked'), count: counts.blocked },
                { kind: 'pending', label: t('stats.pending'), count: counts.pending },
            ];
            return h('div', { className: 'dsh-wp-planviz-legend' }, items.map((item) => h('span', {
                key: item.kind,
                className: 'dsh-wp-planviz-legend-item',
                'data-kind': item.kind,
                'data-count': String(item.count),
            }, h('span', { className: 'dsh-wp-planviz-legend-dot', 'aria-hidden': 'true' }), `${item.label} ${item.count}`)));
        }
        function PlanSegments({ counts }) {
            const segments = [
                { kind: 'done', count: counts.done },
                { kind: 'active', count: counts.active },
                { kind: 'blocked', count: counts.blocked },
                { kind: 'pending', count: counts.pending },
            ];
            return h('div', {
                className: 'dsh-wp-planviz-bar',
                'aria-hidden': 'true',
                'data-total': String(counts.total),
            }, counts.total === 0
                ? null
                : segments.map((segment) => (segment.count > 0
                    ? h('span', {
                        key: segment.kind,
                        className: 'dsh-wp-planviz-seg',
                        'data-kind': segment.kind,
                        'data-count': String(segment.count),
                        style: { flexGrow: segment.count },
                    })
                    : null)));
        }
        function PlanStepper({ t, rows }) {
            if (rows.length < 1 || rows.length > 12)
                return null;
            return h('div', { className: 'dsh-wp-stepper', 'aria-hidden': 'true', 'data-stages': String(rows.length) }, rows.map((row) => {
                // [1.5.2] only counts as done. The old method counts blocked/active as "reach", so the ring is 50%
                // At this time, the phase bar is full (T5 C7) - two "completion degrees" for the same card.
                const reach = row.total > 0 ? (row.done / row.total) * 100 : 0;
                const width = row.tone === 'pending' ? 0 : reach;
                return h('span', {
                    key: row.id,
                    className: 'dsh-wp-stepper-seg',
                    'data-stage-id': row.id,
                    'data-tone': row.tone,
                    'data-current': row.current ? 'true' : 'false',
                    title: `${stageLabel(t, row.index)} ${row.done}/${row.total} ${t('stats.done')}`,
                }, h('span', {
                    className: 'dsh-wp-stepper-fill',
                    'data-width': String(Math.round(width)),
                    style: { width: `${width}%` },
                }));
            }));
        }
        function PlanViz({ t, counts, now, rows }) {
            /*
             * [1.5.2] data-state is also a reader of "completion semantics".
             *
             * The old implementation only looks at percent: 0% of pending cards and gets data-state="active".
             * And 100% of the cards are "done" even if the phase says integrating (T5 C13/C1).
             * Now the count is shared with capsules, groups, and rings: only done when all are done, and idle only when there are 0 and unfinished items.
             */
            const state = counts.percent === null
                ? 'idle'
                : counts.blocked > 0
                    ? 'blocked'
                    : counts.total > 0 && counts.done === counts.total
                        ? 'done'
                        : counts.done > 0 || counts.active > 0 ? 'active' : 'idle';
            return h('div', {
                className: 'dsh-wp-planviz',
                'data-percent': counts.percent === null ? 'none' : String(counts.percent),
                'data-alarm': counts.blocked > 0 ? 'true' : 'false',
                'data-state': state,
            }, h(PlanRing, { percent: counts.percent }), h('div', { className: 'dsh-wp-planviz-head' }, h('span', { className: 'dsh-wp-planviz-pct' }, counts.percent === null ? '—' : `${counts.percent}%`), h('span', { className: 'dsh-wp-planviz-scope' }, `${t('scopeThis')} ${counts.done}/${counts.total} ${t('stats.done')}`), counts.blocked > 0
                ? h('span', { className: 'dsh-wp-planviz-alarm' }, `${counts.blocked} ${t('stats.blocked')}`)
                : null, h('span', { className: 'dsh-wp-planviz-now', 'data-state': now.state }, h('span', { className: 'dsh-wp-planviz-now-dot', 'aria-hidden': 'true' }), h('span', { className: 'dsh-wp-planviz-now-text' }, now.text))), h(PlanSegments, { counts }), h(PlanLegend, { t, counts }), h(PlanStepper, { t, rows }));
        }
        /*
         * [1.12.0] "Step-by-step progress" Expand status of each step.
         *
         * default is not Expand; only the steps that the user clicks to open/close are written into localStorage
         * (The "expanded step id" collection is stored instead of the Boolean array, and the new step is naturally Collapse).
         * When localStorage (privacy mode, old WebView, test environment) cannot be read, it returns to the pure memory state.
         * Don't let storage failures affect interaction. Polling Refresh, re-rendering, and state playback will not change this state.
         */
        const PLANROW_STORAGE_PREFIX = 'dsh-workplan:planrow-open:v1';
        function planRowStorageKey(sessionId) {
            return `${PLANROW_STORAGE_PREFIX}:${String(sessionId ?? '')}`;
        }
        function readPlanRowOpen(sessionId) {
            try {
                const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
                if (!storage || typeof storage.getItem !== 'function')
                    return [];
                const raw = storage.getItem(planRowStorageKey(sessionId));
                if (!raw)
                    return [];
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed))
                    return [];
                return Array.from(new Set(parsed.filter((id) => typeof id === 'string' && id !== '')));
            }
            catch {
                return [];
            }
        }
        function writePlanRowOpen(sessionId, ids) {
            try {
                const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
                if (!storage || typeof storage.setItem !== 'function')
                    return;
                storage.setItem(planRowStorageKey(sessionId), JSON.stringify(ids));
            }
            catch {
                // The quota is full or the storage is disabled: the memory status is retained and does not affect this interaction.
            }
        }
        function planRowDomId(sessionId, rowId) {
            const safe = `${String(sessionId ?? '')}-${String(rowId ?? '')}`.replace(/[^A-Za-z0-9_-]+/g, '-');
            return `dsh-wp-planrow-${safe}`;
        }
        function planStepStateText(t, tone) {
            return tone === 'done'
                ? t('stats.done')
                : tone === 'active' ? t('stats.inProgress') : tone === 'blocked' ? t('stats.blocked') : t('stats.pending');
        }
        function planTaskStatus(value) {
            return value === 'done' || value === 'in_progress' || value === 'blocked' ? value : 'pending';
        }
        /*
         * The Collapse status is consistent with the screenshot one by one: status point, step N: name, progress bar, done/total, status word,
         * There is only one more collapse arrow. The Expand state puts "the step summary" (goal, checkpoint, subtask state);
         * The complete details are still borne by the phase card below to avoid two identical details when D-6 has not made a decision.
         */
        function PlanStepRow({ t, row, stage, statuses, open, onToggle, panelId, }) {
            const width = row.total > 0 ? (row.done / row.total) * 100 : 0;
            const stop = (event) => {
                if (event && typeof event.stopPropagation === 'function')
                    event.stopPropagation();
            };
            const handleClick = (event) => {
                stop(event);
                onToggle(!open);
            };
            const handleKeyDown = (event) => {
                const key = event?.key;
                // The native button has turned Enter/Space into click; this only prevents the button from bubbling to the outer card.
                if (key === 'Enter' || key === ' ' || key === 'Spacebar')
                    stop(event);
            };
            const byId = new Map();
            for (const item of Array.isArray(statuses) ? statuses : []) {
                if (item && item.subtaskId != null)
                    byId.set(String(item.subtaskId), item);
            }
            const subtasks = (Array.isArray(stage?.subtasks) ? stage.subtasks : [])
                .filter((subtask) => !subtask?.supersededAt);
            return h('section', {
                className: 'dsh-wp-planrow',
                'data-tone': row.tone,
                'data-current': row.current ? 'true' : 'false',
                'data-open': open ? 'true' : 'false',
            }, h('button', {
                type: 'button',
                className: 'dsh-wp-planrow-toggle',
                'aria-expanded': open,
                'aria-controls': panelId,
                onClick: handleClick,
                onKeyDown: handleKeyDown,
            }, h('span', { className: 'dsh-wp-planrow-chevron', 'aria-hidden': 'true' }), h('span', { className: 'dsh-wp-planrow-dot', 'aria-hidden': 'true' }), h('span', { className: 'dsh-wp-planrow-name' }, `${stageLabel(t, row.index)}：${row.name}`), h('span', { className: 'dsh-wp-planrow-bar' }, h('span', {
                className: 'dsh-wp-planrow-fill',
                'data-width': String(Math.round(width)),
                style: { width: `${width}%` },
            })), h('span', { className: 'dsh-wp-planrow-count' }, `${row.done}/${row.total}`), h('span', { className: 'dsh-wp-planrow-state' }, planStepStateText(t, row.tone))), h('div', { id: panelId, className: 'dsh-wp-planrow-panel', hidden: !open }, h('div', { className: 'dsh-wp-planrow-detail' }, stage?.goal
                ? h('div', { className: 'dsh-wp-planrow-goal' }, h('strong', null, `${t('what')}：`), String(stage.goal))
                : null, stage?.checkpoint
                ? h('div', { className: 'dsh-wp-planrow-checkpoint' }, h('strong', null, `${t('checkpoint')}：`), String(stage.checkpoint))
                : null, subtasks.length
                ? h('ul', { className: 'dsh-wp-planrow-tasks' }, subtasks.map((subtask, index) => {
                    const status = planTaskStatus(byId.get(String(subtask?.id))?.status);
                    return h('li', {
                        key: String(subtask?.id ?? index),
                        className: 'dsh-wp-planrow-task',
                        'data-status': status,
                    }, h('span', { className: 'dsh-wp-planrow-task-dot', 'aria-hidden': 'true' }), h('span', { className: 'dsh-wp-planrow-task-title' }, `${t('workPrefix')} ${index + 1}：${String(subtask?.title ?? '')}`), h('span', { className: 'dsh-wp-planrow-task-dept' }, deptName(t, subtask?.department)), h('span', { className: 'dsh-wp-planrow-task-state' }, t(`status.${status}`)));
                }))
                : null)));
        }
        // The expanded "step-by-step progress": line by line + overall progress (the same counting caliber as the ring/group head).
        function PlanOverview({ t, stats, counts, rows, stages, statuses, sessionId, openRows, onToggleRow, }) {
            const stagesById = new Map();
            for (const stage of Array.isArray(stages) ? stages : []) {
                if (stage?.id != null)
                    stagesById.set(String(stage.id), stage);
            }
            return h('div', {
                className: 'dsh-wp-planoverview',
                'data-plan-total': String(counts.total),
                'data-plan-done': String(counts.done),
            }, h('div', { className: 'dsh-wp-planoverview-head' }, h('span', { className: 'dsh-wp-planoverview-title' }, t('vizStageTitle')), h('span', null, `${counts.done}/${counts.total} ${t('stats.done')}`)), h('div', { className: 'dsh-wp-planoverview-stats' }, 
            /*
             * [1.8.4] Only one percentage caliber is allowed on a card.
             *
             * Here the previous Show weighted progress, the remaining positions of the card Show count the percentage, so the same card simultaneously
             * "73%" appears (ring, group leader, plan 11/15) and "overall progress (weighted) 80%"——
             * Both calculations are correct, but what users see is contradictory (T3 actual measurement). The display caliber is unified as
             * Counting percentage: It is the number shared by rings, group headers, and legends, and it is also a number that users can count.
             */
            h('span', null, `${t('vizOverall')} ${counts.percent === null ? '—' : `${counts.percent}%`}`), h('span', null, `${counts.active} ${t('stats.inProgress')} · ${counts.pending} ${t('stats.pending')}`), counts.blocked > 0 ? h('span', null, `${counts.blocked} ${t('stats.blocked')}`) : null), rows.length
                ? h('div', { className: 'dsh-wp-planrows' }, rows.map((row) => {
                    const panelId = `${planRowDomId(sessionId, row.id)}-panel`;
                    return h(PlanStepRow, {
                        key: row.id,
                        t,
                        row,
                        stage: stagesById.get(String(row.id)),
                        statuses,
                        open: openRows.includes(row.id),
                        onToggle: (next) => onToggleRow(row.id, next),
                        panelId,
                    });
                }))
                : null);
        }
        function SessionCard({ session, t, open, onToggle }) {
            const domId = `dsh-wp-session-${session.sessionId}`;
            /*
             * [1.12.0] controlled state: which steps of Expand are only determined here, the initial value only comes from localStorage
             * (default empty set). Do not automatically Expand according to the "current step" or progress, nor reset when the data is updated;
             * When card Collapse is expanded again, PlanOverview is remounted and the same selection is obtained.
             */
            const [openPlanRows, setOpenPlanRows] = useState(() => readPlanRowOpen(session.sessionId));
            const togglePlanRow = (rowId, next) => {
                const nextOpen = next
                    ? [...openPlanRows.filter((id) => id !== rowId), rowId]
                    : openPlanRows.filter((id) => id !== rowId);
                setOpenPlanRows(nextOpen);
                writePlanRowOpen(session.sessionId, nextOpen);
            };
            const stats = session.stats || {};
            // 1.5.0: collapse card summary = chart (ring + percentage + four-segment bar + legend + phase step bar);
            // The numbers are still only from session.stats, exactly the same caliber as the old head, without introducing a second set of stats.
            const counts = planCounts(stats);
            /*
             * The color tone of the [1.5.2] card and the capsule copy are also reconciled: as long as the count of Show is completed,
             * The capsule must be "completed" and the visual tier must also be done. The reason why the card in the screenshot is
             * "100% + finishing + staying in the ongoing group" is because these three readers each read their own fields.
             */
            const phase = sessionPhaseOf(session, counts);
            const tone = phaseTone(phase);
            const departments = Array.isArray(session.departments) ? session.departments : [];
            const statuses = Array.isArray(session.statuses) ? session.statuses : [];
            const stageRows = planStageRows(session.stages, statuses);
            const now = planNow(t, counts, planTaskEntries(session.stages, statuses));
            return h('article', { id: domId, 'data-session-id': session.sessionId, className: `dsh-wp-session dsh-wp-tone-${tone}` }, h(Collapse, {
                id: `dsh-wp-collapse-${session.sessionId}`,
                open: open === true,
                onOpenChange: onToggle,
                className: 'dsh-wp-session-collapse',
                panelClassName: 'dsh-wp-session-body',
                title: session.title || t('panel'),
                meta: h(PlanViz, { t, counts, now, rows: stageRows }),
                badge: h(Pill, { tone }, phaseLabel(phase, session, t)),
            }, session.updatedAt
                ? h('div', { className: 'dsh-wp-meta dsh-wp-session-updated' }, `${t('updatedAt')} ${formatTime(session.updatedAt)}`)
                : null, open === true ? h(PlanOverview, {
                t,
                stats,
                counts,
                rows: stageRows,
                stages: session.stages,
                statuses,
                sessionId: session.sessionId,
                openRows: openPlanRows,
                onToggleRow: togglePlanRow,
            }) : null, session.degraded ? h('div', { className: 'dsh-wp-banner dsh-wp-banner--degraded' }, h('strong', null, t('degraded')), h('div', null, plainError(session.error || '')), h('div', { className: 'dsh-wp-muted' }, t('degradedHint'))) : null, 
            /*
             * Requirement changes received during [1.11.0] execution (T10 N5).
             *
             * The server puts `changeRequest` into each copy of payload starting from 1.11.0, but the card is originally
             * Not a word Show: The user made a change and tool also responded "Recorded", but the progress bar cannot be seen.
             * Come on, I can only wait for main agent to explain it again. Here is only Show "recorded + original text +
             * "When will it take effect?" There are no unfulfilled promises.
             */
            session.changeRequest?.status === 'pending'
                ? h('div', { className: 'dsh-wp-banner dsh-wp-banner--degraded' }, h('strong', null, t('changePending')), h('div', { className: 'dsh-wp-muted' }, t('changePendingHint')), typeof session.changeRequest.text === 'string' && session.changeRequest.text
                    ? h('div', { className: 'dsh-wp-error-text' }, plainError(session.changeRequest.text))
                    : null) : null, 
            /*
             * [1.10.0] C-09: Move the delivery gate that has been delivered by the server but has never been read by anyone to the interface.
             *
             * 1.9.1’s payload always carries `deliveryReady / deliveryBlockers` (used by present
             * It’s the same judgment), but `client.ts` is not consumed anywhere. So "13/13, 100%, green",
             * And present was rejected - the fact "100% progress ≠ deliverable" is completely invisible on the interface.
             */
            session.deliveryReady === false
                ? h('div', { className: 'dsh-wp-banner dsh-wp-banner--degraded' }, h('strong', null, t('notDeliverable')), h('div', { className: 'dsh-wp-muted' }, t('notDeliverableHint')), Array.isArray(session.deliveryBlockers) && session.deliveryBlockers.length
                    ? h('ul', { className: 'dsh-wp-muted' }, session.deliveryBlockers.slice(0, 6).map((blocker, index) => h('li', { key: index }, plainError(String(blocker)))))
                    : null) : null, h(Guide, { session, t }), departments.length ? h('div', { className: 'dsh-wp-section' }, h('div', { className: 'dsh-wp-section-title' }, t('who')), h('div', { className: 'dsh-wp-departments' }, departments.map((dept) => h(Pill, { key: dept.id, tone: dept.blocked > 0 ? 'blocked' : dept.done === dept.total ? 'done' : 'active' }, `${deptName(t, dept.id)} ${dept.done}/${dept.total} ${t('stats.done')}`)))) : null, h('div', { className: 'dsh-wp-section' }, h('div', { className: 'dsh-wp-section-title' }, t('steps')), (session.stages || []).map((stage, index) => h(StageCard, {
                key: stage.id,
                stage,
                statuses: session.statuses || [],
                index,
                t,
            }))), Analysis({ session, t }), Array.isArray(session.errors) && session.errors.length
                ? h('div', { className: 'dsh-wp-section' }, h('div', { className: 'dsh-wp-section-title' }, t('error')), h('div', { className: 'dsh-wp-error-text' }, session.errors.map(plainError).join('；')))
                : null));
        }
        const CHART_URL = '/dsh-workplan/vendor/chart.umd.js';
        let chartLibPromise = null;
        function loadChartLib() {
            if (chartLibPromise)
                return chartLibPromise;
            chartLibPromise = new Promise((resolve) => {
                const scope = typeof window === 'undefined' ? null : window;
                if (!scope || !scope.document) {
                    resolve(null);
                    return;
                }
                if (scope.Chart) {
                    resolve(scope.Chart);
                    return;
                }
                const script = scope.document.createElement('script');
                script.src = CHART_URL;
                script.async = true;
                script.onload = () => resolve(scope.Chart || null);
                script.onerror = () => resolve(null);
                scope.document.head.appendChild(script);
            });
            return chartLibPromise;
        }
        function GroupCharts({ liveCount, doneCount, liveBars, hiddenBars, t }) {
            // Use "state as ref": The React compatibility layer injected by host does not guarantee useRef (actual measurement will throw
            // useRef is not a function), and useState must be available; it is updated only when the node changes.
            // Avoid ref callbacks triggering meaningless re-rendering loops.
            const [wrapEl, setWrapEl] = useState(null);
            // 'fallback' renders a pure-CSS split bar from the first paint, so the
            // card is never an empty canvas while Chart.js is still loading (or when
            // the script is unavailable, e.g. the host has not been restarted yet).
            const [chartState, setChartState] = useState('fallback');
            const barKey = JSON.stringify(liveBars || []);
            // theme switches to rebuild the chart: text color ink is only read once from the body at the moment of building the chart, otherwise it will be lost if it is not rebuilt.
            // Always use the colors of the old theme (dark text on a dark background). The theme package passes on body
            // Switch the data-ds-dark-theme attribute and just listen to it without introducing any dependency.
            const [themeTick, setThemeTick] = useState(0);
            useEffect(() => {
                if (typeof MutationObserver === 'undefined' || typeof document === 'undefined')
                    return;
                const observer = new MutationObserver(() => setThemeTick((n) => n + 1));
                observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
                return () => observer.disconnect();
            }, []);
            useEffect(() => {
                let dropped = false;
                const charts = [];
                const reduced = typeof window !== 'undefined' && window.matchMedia
                    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                loadChartLib().then((lib) => {
                    if (dropped || !lib || !wrapEl)
                        return;
                    const host = wrapEl;
                    // --dsw-alias-* is defined by the theme package on <body>. <html> will get '' when it cannot read the custom attribute.
                    // So I always go back #e2e8f0: Under the light theme, the dialogue background is only 1.14:1, and the legend and coordinate axes are almost invisible.
                    // (T4 actual measurement). After reading body, light color 17.43:1 / dark color 15.01:1.
                    const ink = getComputedStyle(document.body).getPropertyValue('--dsw-alias-label-primary').trim() || '#e2e8f0';
                    const canvasA = host.querySelector('canvas[data-chart="groups"]');
                    const canvasB = host.querySelector('canvas[data-chart="live"]');
                    try {
                        if (canvasA && (liveCount + doneCount) > 0) {
                            const ctx = canvasA.getContext('2d');
                            const liveFill = ctx.createLinearGradient(0, 0, 0, 210);
                            liveFill.addColorStop(0, '#fdba74');
                            liveFill.addColorStop(1, '#ea580c');
                            const doneFill = ctx.createLinearGradient(0, 0, 0, 210);
                            doneFill.addColorStop(0, '#7dd3fc');
                            doneFill.addColorStop(1, '#0369a1');
                            charts.push(new lib(canvasA, {
                                type: 'doughnut',
                                data: {
                                    labels: [t('chartOpen'), t('chartDone')],
                                    datasets: [{ data: [liveCount, doneCount], backgroundColor: [liveFill, doneFill], borderWidth: 0, hoverOffset: 5 }],
                                },
                                options: {
                                    responsive: true, maintainAspectRatio: false, cutout: '66%',
                                    animation: reduced ? false : { duration: 720, easing: 'easeOutQuart' },
                                    plugins: {
                                        legend: { position: 'bottom', labels: { color: ink, usePointStyle: true, pointStyle: 'circle', boxWidth: 9, boxHeight: 9, padding: 14 } },
                                        tooltip: { callbacks: { label: (item) => ` ${item.label}: ${item.parsed}` } },
                                    },
                                },
                            }));
                        }
                        if (canvasB && liveBars.length) {
                            charts.push(new lib(canvasB, {
                                type: 'bar',
                                data: {
                                    labels: liveBars.map((bar) => bar.label),
                                    datasets: [{ data: liveBars.map((bar) => bar.value), backgroundColor: 'rgba(249,115,22,.85)', borderRadius: 6, barThickness: 15 }],
                                },
                                options: {
                                    indexAxis: 'y', responsive: true, maintainAspectRatio: false,
                                    animation: reduced ? false : { duration: 720, easing: 'easeOutQuart' },
                                    scales: {
                                        x: { min: 0, max: 100, ticks: { color: ink, callback: (value) => `${value}%` }, grid: { color: 'rgba(148,163,184,.18)' } },
                                        y: { ticks: { color: ink, font: { size: 11 } }, grid: { display: false } },
                                    },
                                    plugins: { legend: { display: false }, tooltip: { callbacks: { label: (item) => ` ${item.parsed.x}% ${t('stats.done')}` } } },
                                },
                            }));
                        }
                    }
                    catch (error) {
                        /* Charts are decoration: a canvas failure must never break the panel. */
                    }
                    if (!dropped && charts.length)
                        setChartState('ready');
                });
                return () => {
                    dropped = true;
                    for (const chart of charts) {
                        try {
                            chart.destroy();
                        }
                        catch (error) { /* ignore */ }
                    }
                };
            }, [liveCount, doneCount, barKey, t, wrapEl, themeTick]);
            const sum = liveCount + doneCount;
            const livePct = sum > 0 ? (liveCount / sum) * 100 : 0;
            const donePct = sum > 0 ? (doneCount / sum) * 100 : 0;
            return h('div', {
                className: `dsh-wp-charts dsh-wp-charts--${chartState}`,
                ref: (node) => { if (node !== wrapEl)
                    setWrapEl(node); },
            }, h('div', { className: 'dsh-wp-chart-card' }, h('div', { className: 'dsh-wp-chart-title' }, t('chartGroups')), 
            // The canvas must always be in DOM: the chart can be built only after the canvas is created, and then
            // chartState is set to ready. If chartState is used to gate the canvas, it will form
            // The infinite loop of "no canvas → no drawing → not ready → no canvas" (T3 actual measurement
            // Probe output canvasNodes:0 / fallbackBars:1). Change to coexistence:
            // The fallback is visible before ready, and after ready it is CSS Hide, and the canvas is reverse Hide.
            h('div', { className: 'dsh-wp-chart-canvas' }, h('canvas', { 'data-chart': 'groups', role: 'img', 'aria-label': `${t('chartOpen')} ${liveCount} / ${t('chartDone')} ${doneCount}` })), chartState !== 'ready'
                ? h('div', { className: 'dsh-wp-fallback' }, h('div', { className: 'dsh-wp-fallback-bar', role: 'img', 'aria-label': `${t('chartOpen')} ${liveCount} / ${t('chartDone')} ${doneCount}` }, h('span', { className: 'dsh-wp-fallback-live', style: { width: `${livePct}%` } }), h('span', { className: 'dsh-wp-fallback-done', style: { width: `${donePct}%` } })), h('div', { className: 'dsh-wp-fallback-legend' }, h('span', null, h('i', { className: 'dsh-wp-fallback-key dsh-wp-fallback-key--live' }), `${t('chartOpen')} ${liveCount}`), h('span', null, h('i', { className: 'dsh-wp-fallback-key dsh-wp-fallback-key--done' }), `${t('chartDone')} ${doneCount}`)))
                : null), (liveBars || []).length
                ? h('div', { className: 'dsh-wp-chart-card' }, h('div', { className: 'dsh-wp-chart-title' }, t('chartLive')), h('div', { className: 'dsh-wp-chart-canvas' }, h('canvas', { 'data-chart': 'live', role: 'img', 'aria-label': t('chartLive') })), hiddenBars > 0 ? h('div', { className: 'dsh-wp-chart-more' }, fill(t('chartMore'), { n: hiddenBars })) : null)
                : null);
        }
        /**
         * Minimalist `{name}` interpolation: the word order is left in the locale (Chinese/English word order is different), and the code is only responsible for replacement.
         * Placeholders that are not provided are left as is - it is better to expose `{pct}` than render undefined.
         */
        function fill(template, vars) {
            return String(template).replace(/\{(\w+)\}/g, (match, key) => {
                if (!vars || !(key in vars))
                    return match;
                const value = vars[key];
                return value === null || value === undefined ? match : String(value);
            });
        }
        /**
         * Group head completion degree aggregation - this is T6's method of turning "clear at a glance" into a measurable attribute.
         *
         * Read only T1 confirmed `session.stats`, no new interfaces will be added, and the delivery format will not be changed:
         *  - total = Σ stats.total, negative numbers and non-finite values are counted as 0 (dirty data does not pollute the denominator)
         *  - done = Σ stats.done, then clip to [0, total] (dirty data done > total will not Show >100%)
         *  - open = total - done, so the sum of the two numbers "in progress N / completed M" is equal to total
         *  - percent = total > 0 ? round(done / total * 100) : null
         *    When total is 0 (subtask has not been removed, or phase is degraded), null is returned.
         *    The copywriting layer outputs "No completion rate data yet", so NaN / Infinity will never appear.
         *  - active/pending/blocked is only used for aria details and does not participate in grouping determination.
         */
        function groupTotals(list) {
            const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
            let total = 0;
            let done = 0;
            let active = 0;
            let pending = 0;
            let blocked = 0;
            for (const session of Array.isArray(list) ? list : []) {
                const stats = (session && session.stats) || {};
                total += num(stats.total);
                done += num(stats.done);
                active += num(stats.inProgress);
                pending += num(stats.pending);
                blocked += num(stats.blocked);
            }
            total = Math.max(0, total);
            done = Math.min(total, Math.max(0, done));
            return {
                total,
                done,
                open: total - done,
                percent: planPercent(done, total),
                active: Math.max(0, active),
                pending: Math.max(0, pending),
                blocked: Math.max(0, blocked),
            };
        }
        /**
         * Zero-dependency completion loop: two inline SVG circles (bottom groove + arc), no third-party libraries, no canvas.
         * Pure decoration (aria-hidden) - the percentage also appears as plain text in the summary line,
         * Therefore, color vision impairment, lack of contrast, and progress can still be read even when graphics are turned off (WCAG 1.4.1 redundant coding).
         * Arc color #0284c7: light color #fafafb on 3.93:1, dark color #1b1c1f on 4.16:1, both ≥3:1 graphic contrast.
         * 0% does not draw an arc (avoid leaving a small dot at 0 at the end of the round head), still write 0% in the center; write "—" for unknown.
         */
        function GroupRing({ percent }) {
            const size = 44;
            const radius = 18;
            const stroke = 4;
            const circumference = 2 * Math.PI * radius;
            const value = typeof percent === 'number' && Number.isFinite(percent)
                ? Math.min(100, Math.max(0, percent))
                : null;
            const arc = value === null ? 0 : (value / 100) * circumference;
            return h('span', {
                className: 'dsh-wp-group-ring',
                'aria-hidden': 'true',
                // 0% and "no data yet" must be visually distinguishable: 0% is a bold zero track (≥3:1), countless is a thin track + dash.
                'data-zero': value === 0 ? 'true' : 'false',
            }, h('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, focusable: 'false' }, h('circle', {
                className: 'dsh-wp-group-ring-track',
                cx: size / 2,
                cy: size / 2,
                r: radius,
                fill: 'none',
                strokeWidth: stroke,
            }), value !== null && value > 0
                ? h('circle', {
                    className: 'dsh-wp-group-ring-arc',
                    cx: size / 2,
                    cy: size / 2,
                    r: radius,
                    fill: 'none',
                    strokeWidth: stroke,
                    strokeLinecap: 'round',
                    strokeDasharray: `${arc} ${circumference - arc}`,
                    transform: `rotate(-90 ${size / 2} ${size / 2})`,
                })
                : null), h('span', { className: 'dsh-wp-group-ring-label' }, value === null ? '—' : `${value}%`));
        }
        function SessionGroup({ group, list, hasLive, urgent, t, openSessionId, setOpenSessionId }) {
            /*
             * [1.6.0] Three groups share a set of component: live (really running), ended (this round is stopped but not finished),
             * done (all done). `ended` is the core of the repair of this incident - it must be an **independent group**,
             * Instead of being shoved back into "in progress": the fact that session has ended cannot be expressed by the three words "in progress".
             */
            const isDone = group === 'done';
            const isEnded = group === 'ended';
            const keySuffix = isDone ? 'Done' : isEnded ? 'Ended' : 'Live';
            // Design draft §6.4 #1/#6: When the completed group has tasks in progress, defaultcollapse avoids being taken away by history task
            // The visual weight of "in progress"; when there are no tasks in progress, the empty progress bar remains empty.
            // The same goes for the "Ended" group: there are still things running Collapse, leaving only the first line of the conclusion.
            const [open, setOpen] = useState(!((isDone || isEnded) && hasLive));
            // §7.3"Do not disturb" automatic Expand: only open it once in these two situations, without repeated pop-up——
            // ① Cleared in progress (the last task is completed); ② The card that the user is holding is moved into this group.
            // dependency are all Boolean values, and polling Refresh will not be triggered repeatedly.
            const holdsOpenCard = list.some((session) => session.sessionId === openSessionId);
            useEffect(() => { if (!hasLive)
                setOpen(true); }, [hasLive]);
            useEffect(() => { if (holdsOpenCard)
                setOpen(true); }, [holdsOpenCard]);
            const collapsible = (isDone || isEnded) && list.length > 0;
            // collapse only Hide, not uninstall: `hidden` must be Boolean true, and an empty string cannot be passed——
            // React uses DOM Boolean attribute assignment for `hidden`, `el.hidden = ''` will get false,
            // Only the CSS class is blocked; then "collapse state DOM reserved + accessibility semantics" does not hold.
            const folded = collapsible && !open;
            // Stable group id: the button's aria-controls must point to real nodes,
            // After folding, the node is still in DOM, so Expand/collapse is true on both sides.
            const bodyId = `dsh-wp-group-body-${group}`;
            // T6: Group head completion summary + zero dependency progress ring. Values only come from groupTotals(list),
            // First, use plain text to give "In Progress N / Completed M (Completion Rate x%)", and you can read the progress without clicking on it or looking at the color.
            const totals = useMemo(() => groupTotals(list), [list]);
            const groupTitle = t(`group${keySuffix}`);
            const hintText = t(`group${keySuffix}Hint`);
            // User Q3: No more Show at 0/0 "Uncompleted 0 / Completed 0 (completion rate no data yet)"——
            // The ring is already "-", and the empty state in the group also indicates that there are no work items; repeating 0/0 is just noise.
            // After All is completed (100%), the entire sentence is still retained, because then "Unfinished 0" is the conclusion the user is looking for.
            const summaryText = totals.percent === null
                ? null
                : fill(t('groupSummary'), { open: totals.open, done: totals.done, pct: totals.percent });
            // Use complete sentences when reading the screen: read the count, completion rate and three-state details together to avoid hearing only a lonely number.
            const ariaText = totals.total > 0
                ? fill(t('groupAria'), {
                    title: groupTitle,
                    plans: list.length,
                    total: totals.total,
                    done: totals.done,
                    pct: totals.percent,
                    active: totals.active,
                    pending: totals.pending,
                    blocked: totals.blocked,
                })
                : fill(t('groupAriaEmpty'), { title: groupTitle, plans: list.length });
            const headChildren = [
                h('span', { key: 'dot', className: 'dsh-wp-group-dot', 'aria-hidden': 'true' }),
                // The group header is <button> in collapse state. The HTML content model does not allow h2 to be embedded in button.
                // So use span + role=heading to preserve documentation outline semantics (T2 report C2).
                h('span', { key: 'title', className: 'dsh-wp-group-title', role: 'heading', 'aria-level': 2 }, groupTitle),
                h('span', { key: 'count', className: 'dsh-wp-group-count', title: `${list.length} ${t('groupPlansLabel')}` }, list.length),
                !isDone && urgent > 0 ? h('span', { key: 'alert', className: 'dsh-wp-group-alert' }, `${t('groupNeeds')} ${urgent}`) : null,
                h(GroupRing, { key: 'ring', percent: totals.percent }),
                collapsible ? h('span', { key: 'chevron', className: 'dsh-wp-group-chevron', 'aria-hidden': 'true' }) : null,
                // The summary occupies a whole line (flex-basis:100% in CSS): narrow panel only truncates the summary itself,
                // The group name/badge/ring will not be squeezed out; the complete sentence is placed in the title, and the full sentence can be read by hovering.
                summaryText === null
                    ? null
                    : h('span', { key: 'summary', className: 'dsh-wp-group-sub', title: hintText }, summaryText),
            ];
            const head = collapsible
                ? h('button', {
                    type: 'button',
                    className: 'dsh-wp-group-head dsh-wp-group-head--btn',
                    'aria-expanded': open,
                    'aria-controls': bodyId,
                    'aria-label': `${open ? t('groupCollapse') : t('groupExpand')}。${ariaText}`,
                    onClick: () => setOpen(!open),
                }, ...headChildren)
                : h('div', { className: 'dsh-wp-group-head' }, ...headChildren);
            return h('section', {
                className: `dsh-wp-group dsh-wp-group--${group}${folded ? ' dsh-wp-group--folded' : ''}`,
                'data-group': group,
                'data-folded': folded ? 'true' : 'false',
                'data-total': String(totals.total),
                'data-done': String(totals.done),
                'data-percent': totals.percent === null ? 'none' : String(totals.percent),
            }, head, list.length
                ? h('div', {
                    id: bodyId,
                    className: `dsh-wp-group-body${folded ? ' dsh-wp-group-body--folded' : ''}`,
                    hidden: folded ? true : undefined,
                    'aria-hidden': folded ? 'true' : undefined,
                }, list.map((session) => h(SessionCard, {
                    key: session.sessionId,
                    session,
                    t,
                    open: openSessionId === session.sessionId,
                    onToggle: (next) => setOpenSessionId(next ? session.sessionId : null),
                })))
                : h('div', { className: 'dsh-wp-group-empty' }, t(`group${keySuffix}Empty`)));
        }
        function Donut({ totals, t }) {
            const total = Math.max(0, Number(totals?.total) || 0);
            const done = Math.max(0, Number(totals?.done) || 0);
            const active = Math.max(0, Number(totals?.inProgress) || 0);
            const blocked = Math.max(0, Number(totals?.blocked) || 0);
            const pending = Math.max(0, Number(totals?.pending) || 0);
            const percent = total > 0 ? Math.round((done / total) * 100) : 0;
            const radius = 42;
            const circumference = 2 * Math.PI * radius;
            const segments = [
                { key: 'done', value: done, color: 'var(--dsh-wp-done)' },
                { key: 'active', value: active, color: 'var(--dsh-wp-active)' },
                { key: 'blocked', value: blocked, color: 'var(--dsw-alias-state-error-primary)' },
                { key: 'pending', value: pending, color: 'var(--dsw-alias-state-idle-primary)' },
            ];
            let offset = 0;
            const arcs = [];
            for (const segment of segments) {
                if (total <= 0 || segment.value <= 0)
                    continue;
                const length = (segment.value / total) * circumference;
                arcs.push(h('circle', {
                    key: segment.key,
                    cx: 50,
                    cy: 50,
                    r: radius,
                    fill: 'none',
                    stroke: segment.color,
                    strokeWidth: 12,
                    strokeDasharray: `${length} ${circumference - length}`,
                    strokeDashoffset: -offset,
                    transform: 'rotate(-90 50 50)',
                }));
                offset += length;
            }
            const legend = [
                { key: 'done', label: t('stats.done'), value: done, color: 'var(--dsh-wp-done)' },
                { key: 'active', label: t('stats.inProgress'), value: active, color: 'var(--dsh-wp-active)' },
                { key: 'blocked', label: t('stats.blocked'), value: blocked, color: 'var(--dsw-alias-state-error-primary)' },
                { key: 'pending', label: t('stats.pending'), value: pending, color: 'var(--dsw-alias-state-idle-primary)' },
            ];
            return h('section', { className: 'dsh-wp-chart-card dsh-wp-donut-card' }, h('div', { className: 'dsh-wp-section-title' }, t('statusChart')), h('div', { className: 'dsh-wp-donut-wrap' }, h('svg', { className: 'dsh-wp-donut', viewBox: '0 0 100 100', role: 'img', 'aria-label': t('statusChart') }, h('circle', {
                cx: 50, cy: 50, r: radius, fill: 'none',
                stroke: 'var(--dsw-alias-bg-layer-2)', strokeWidth: 12,
            }), arcs), h('div', { className: 'dsh-wp-donut-center' }, 
            /*
             * When [3.2.7][P2] does not have any work items yet, the "completion rate" is unknown instead of 0%:
             * The same indicator of plan card Show "—", but the circle says 0%, the same fact is given in two places
             * Opposite conclusion. Unified into "—".
             */
            h('strong', null, total > 0 ? `${percent}%` : '—'), h('span', null, t('stats.done')))), h('div', { className: 'dsh-wp-legend' }, legend.map((item) => h('span', { key: item.key, className: 'dsh-wp-legend-item' }, h('i', { className: 'dsh-wp-legend-dot', style: { background: item.color } }), `${item.label} ${item.value}`))));
        }
        function TaskBars({ sessions, t, onSelect }) {
            return h('section', { className: 'dsh-wp-chart-card dsh-wp-task-bars' }, h('div', { className: 'dsh-wp-section-title' }, t('taskChart')), (Array.isArray(sessions) ? sessions : []).map((session) => {
                const stats = session.stats || {};
                const counts = planCounts(stats);
                // The same set of counts and reconciliations: the percentages, copywriting, and colors of the bar chart must not be a set of their own.
                const percent = counts.percent ?? 0;
                const phase = sessionPhaseOf(session, counts);
                const tone = phaseTone(phase);
                return h('button', {
                    key: session.sessionId,
                    type: 'button',
                    className: 'dsh-wp-bar-row dsh-wp-bar-button',
                    'aria-label': `${t('jumpToTask')} ${session.title || t('panel')}`,
                    onClick: () => { if (typeof onSelect === 'function')
                        onSelect(session.sessionId); },
                }, h('div', { className: 'dsh-wp-bar-head' }, h('span', { className: 'dsh-wp-bar-title' }, session.title || t('panel')), h('span', { className: 'dsh-wp-bar-value' }, `${counts.done}/${counts.total}`)), h('div', { className: 'dsh-wp-bar-track' }, h('div', { className: `dsh-wp-bar-fill dsh-wp-bar-fill--${tone}`, style: { width: `${percent}%` } })), h('div', { className: 'dsh-wp-bar-meta' }, h('span', null, phaseLabel(phase, session, t)), h('span', null, `${percent}%`)));
            }));
        }
        /* [T4] Return to the top Show threshold (px): scrollTop must be strictly greater than this value to Show. */
        const BACK_TOP_THRESHOLD = 200;
        function Dashboard({ t }) {
            const { sessions, error, loading, updatedAt, reload, truncated, omittedSessions, omittedDetail, } = usePlans();
            const [openSessionId, setOpenSessionId] = useState(null);
            const selectSession = useCallback((sessionId) => {
                if (!sessionId)
                    return;
                setOpenSessionId(sessionId);
                const reveal = () => {
                    const target = document.getElementById(`dsh-wp-session-${sessionId}`);
                    if (!target)
                        return;
                    if (typeof target.scrollIntoView === 'function') {
                        target.scrollIntoView({ block: 'start', behavior: 'smooth' });
                    }
                    const toggle = target.querySelector('.dsh-wp-collapse-toggle');
                    if (toggle && typeof toggle.focus === 'function') {
                        ;
                        toggle.focus({ preventScroll: true });
                    }
                };
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(() => setTimeout(reveal, 60));
                }
                else {
                    setTimeout(reveal, 60);
                }
            }, []);
            /*
             * [3.2.7][P2] superseded (has been taken over by him plan) is also the final state: it neither advances nor should
             * Adding the number of "in progress" should not lower the completion rate. The old implementation only filters canceled.
             */
            const activeSessions = useMemo(() => sessions.filter((session) => session.phase !== 'cancelled' && session.phase !== 'superseded'), [sessions]);
            const totals = useMemo(() => {
                let total = 0;
                let done = 0;
                let blocked = 0;
                let inProgress = 0;
                let pending = 0;
                for (const session of activeSessions) {
                    total += session.stats?.total ?? 0;
                    done += session.stats?.done ?? 0;
                    blocked += session.stats?.blocked ?? 0;
                    inProgress += session.stats?.inProgress ?? 0;
                    pending += session.stats?.pending ?? 0;
                }
                return { total, done, blocked, inProgress, pending };
            }, [activeSessions]);
            const groups = useMemo(() => {
                const live = [];
                const ended = [];
                const finished = [];
                const urgentPhases = ['blocked', 'degraded', 'paused'];
                /*
                 * The [1.5.2] grouping is also based on the phase after reconciliation, not the original phase in the payload.
                 *
                 * The reason why the card in the screenshot is stuck in the "In Progress" group is because it only reads `session.phase`:
                 * 14/14, 100% plan was inserted into the live group with integrating, and the group leader appeared
                 * "Unfinished 0 / Completed 14 (completion rate 100%)" is still marked "In Progress".
                 * `planPhaseOf` allows grouping, group head counting, and card capsules to share the same conclusion.
                 *
                 * [1.6.0] adds ended group: host has `turn/end` (session this round ends, there is no
                 * things are running), and those that plan has not finished yet will be entered as "Ended" and never as "In Progress".
                 * This is exactly what happened in this accident: it was still "in progress" 4 hours after it ended.
                 */
                for (const session of activeSessions) {
                    const phase = sessionPhaseOf(session);
                    if (phase === 'done')
                        finished.push(session);
                    else if (phase === 'ended')
                        ended.push(session);
                    else
                        live.push(session);
                }
                /*
                 * Design draft §3.3: blocked alone has the highest priority (0), paused/degraded comes second (1),
                 * executing(2) → integrating(3) → planning(4) → pending(5) file by file Expand.
                 * In the same file, use createdAt in reverse order, and sessionId is only used for stability - no need for updatedAt:
                 * Polling it every 4 seconds Refresh will cause the card to jump repeatedly in front of the user's eyes (§7.2 disables layout animation).
                 */
                const phaseRank = {
                    blocked: 0,
                    paused: 1,
                    degraded: 1,
                    executing: 2,
                    integrating: 3,
                    planning: 4,
                    pending: 5,
                    ended: 6,
                };
                const rank = (session) => phaseRank[sessionPhaseOf(session)] ?? 5;
                live.sort((a, b) => (rank(a) - rank(b))
                    || ((Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
                    || String(a.sessionId).localeCompare(String(b.sessionId)));
                /*
                 * [1.6.0] ended group press "most recently ended first": `endedAt` is the timestamp of host turn/end
                 * (issued by the backend), which expresses "when it stopped" more accurately than updatedAt.
                 */
                const endedAt = (session) => Number(session.endedAt) || Number(session.updatedAt) || Number(session.createdAt) || 0;
                ended.sort((a, b) => (endedAt(b) - endedAt(a))
                    || ((Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)));
                /*
                 * Completed groups press "most recently completed first" (§3.3 / C8): take subtask first
                 * The maximum value of statuses[].finishedAt (ignoring null / non-number), if missing, it will be returned
                 * updatedAt, and then return createdAt. You cannot use updatedAt directly: it will be polled at Refresh,
                 * Change "most recently completed" to "most recent Refresh".
                 */
                const toFinite = (value) => {
                    if (value === null || value === undefined)
                        return null;
                    const parsed = Number(value);
                    return Number.isFinite(parsed) ? parsed : null;
                };
                const finishedAt = (session) => {
                    let latest = null;
                    for (const item of Array.isArray(session.statuses) ? session.statuses : []) {
                        const at = toFinite(item?.finishedAt);
                        if (at !== null && (latest === null || at > latest))
                            latest = at;
                    }
                    if (latest !== null)
                        return latest;
                    return toFinite(session.updatedAt) ?? toFinite(session.createdAt) ?? 0;
                };
                finished.sort((a, b) => (finishedAt(b) - finishedAt(a))
                    || ((Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)));
                return {
                    live,
                    ended,
                    finished,
                    urgent: live.filter((session) => urgentPhases.includes(sessionPhaseOf(session))).length,
                    /*
                     * The "Ended" group of [1.6.0] also needs the "Requires Processing" corner mark: the stuck plan is still stuck after it stops.
                     * The suspendedPhase issued by the backend (formerly dispatchphase) is used for judgment, rather than the ended after being converged.
                     */
                    urgentEnded: ended.filter((session) => urgentPhases.includes(String(session.suspendedPhase ?? ''))).length,
                };
            }, [activeSessions]);
            // [1.6.0] chart caliber = unfinished plan (in progress + ended but not completed), consistent with the ring chart label.
            const liveBars = useMemo(() => [...groups.live, ...groups.ended].slice(0, 6).map((session) => {
                const raw = String(session.title || t('panel'));
                return {
                    label: raw.length > 14 ? `${raw.slice(0, 14)}…` : raw,
                    // [1.5.2] is the same percentage as the card/group header function, eliminating the second set of calibers.
                    value: cappedPercent(planPercent(planCount(session.stats?.done), planCount(session.stats?.total)), session.stats) ?? 0,
                };
            }), [groups, t]);
            /*
             * [T4] Back to the top: Use "state as ref" to get the panel root node (the host compatibility layer does not guarantee useRef,
             * See the same processing of GroupCharts), the scrolling target can only be the.dsh-wp overflow container.
             */
            const [panelEl, setPanelEl] = useState(null);
            const [showBackTop, setShowBackTop] = useState(false);
            useEffect(() => {
                const panel = panelEl;
                if (!panel || typeof panel.addEventListener !== 'function')
                    return;
                const onScroll = () => setShowBackTop(Number(panel.scrollTop) > BACK_TOP_THRESHOLD);
                // When mounting and changing content, first find the initial value: after refreshing, you must also press the Show button when it stops in the middle.
                onScroll();
                panel.addEventListener('scroll', onScroll, { passive: true });
                return () => panel.removeEventListener('scroll', onScroll);
            }, [panelEl, activeSessions.length]);
            const backToTop = useCallback((event) => {
                // Double insurance: When ref has not been backfilled, find the only scroll container from the event target upwards.
                let panel = panelEl;
                if (!panel && event && event.currentTarget && typeof event.currentTarget.closest === 'function') {
                    panel = event.currentTarget.closest('.dsh-wp');
                }
                if (!panel)
                    return;
                const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                if (typeof panel.scrollTo === 'function') {
                    try {
                        panel.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
                        return;
                    }
                    catch (error) {
                        /* The old host does not support scrollTo with parameters: direct assignment below. */
                    }
                }
                panel.scrollTop = 0;
            }, [panelEl]);
            return h('div', {
                className: 'dsh-wp',
                ref: (node) => { if (node !== panelEl)
                    setPanelEl(node); },
            }, h('header', { className: 'dsh-wp-header' }, h('div', null, h('h1', { className: 'dsh-wp-title' }, t('title')), h('p', { className: 'dsh-wp-subtitle' }, t('subtitle')), h('div', { className: 'dsh-wp-meta' }, updatedAt ? h('span', null, `${t('updatedAt')} ${formatTime(updatedAt)}`) : null, h('span', null, `${t('scopeAll')}：${activeSessions.length} ${t('sessionCount')}，${t('taskBreakdown')} ${totals.total} ${t('subtaskCount')}`))), h('button', { type: 'button', className: 'dsh-wp-button', onClick: reload, disabled: loading }, t('refresh'))), error ? h(ErrorBanner, { message: error, onRetry: reload, t }) : null, 
            /*
             * [Review and Fix] Server-side cropping prompt: payload is truncated by the upper limit of 2.5MB (truncated /
             * omittedSessions
             * No more silent Show data. Reuse the existing degraded banner style without adding CSS/dependency.
             */
            (truncated === true || Number(omittedSessions) > 0 || omittedDetail === true)
                ? h('div', {
                    className: 'dsh-wp-banner dsh-wp-banner--degraded dsh-wp-trim-notice',
                    role: 'status',
                }, t('trimNotice'))
                : null, activeSessions.length > 0 ? h('div', { className: 'dsh-wp-statbar', role: 'list' }, h('div', { className: 'dsh-wp-stat dsh-wp-stat--tasks', role: 'listitem' }, h('div', { className: 'dsh-wp-stat-value' }, activeSessions.length), h('div', { className: 'dsh-wp-stat-label' }, t('sessionCount'))), h('div', { className: 'dsh-wp-stat', role: 'listitem' }, h('div', { className: 'dsh-wp-stat-value' }, totals.total), h('div', { className: 'dsh-wp-stat-label' }, t('workItems'))), h('div', { className: 'dsh-wp-stat dsh-wp-stat--done', role: 'listitem' }, h('div', { className: 'dsh-wp-stat-value' }, totals.done), h('div', { className: 'dsh-wp-stat-label' }, t('stats.done'))), h('div', { className: 'dsh-wp-stat dsh-wp-stat--active', role: 'listitem' }, h('div', { className: 'dsh-wp-stat-value' }, totals.inProgress), h('div', { className: 'dsh-wp-stat-label' }, t('stats.inProgress'))), h('div', { className: 'dsh-wp-stat dsh-wp-stat--blocked', role: 'listitem' }, h('div', { className: 'dsh-wp-stat-value' }, totals.blocked), h('div', { className: 'dsh-wp-stat-label' }, t('stats.blocked')))) : null, activeSessions.length > 0 ? h('div', { className: 'dsh-wp-scope-note' }, t('allPlansHint')) : null, activeSessions.length === 0
                /*
                 * When [3.2.7][P2] is opened for the first time, the data has not arrived yet (loading=true, sessions is empty),
                 * The old implementation directly renders "There is no task progress yet", and the user will first see an untrue empty state.
                 * When loading and there are no errors, Show is "reading". It will say empty only when it is actually read.
                 */
                ? (loading && !error
                    ? h('div', { className: 'dsh-wp-empty' }, h('div', { style: { fontWeight: 650, marginBottom: '4px' } }, t('loading')))
                    : h('div', { className: 'dsh-wp-empty' }, h('div', { style: { fontWeight: 650, marginBottom: '4px' } }, t('empty')), h('div', null, t('emptyHint'))))
                : h('div', { className: 'dsh-wp-groups' }, 
                // [User Request] Overview block (completion rate ring + progress per task) moved up before grouping:
                // The user requires that the "progress of each task" in the red circle must be Show above the "in progress" group.
                activeSessions.length > 0 ? h('div', { className: 'dsh-wp-overview' }, h(Donut, { totals, t }), h(TaskBars, { sessions: activeSessions, t, onSelect: selectSession })) : null, 
                /*
                 * [1.6.0] Three groups of sequences: Really running → Ended (stopped halfway) → Completed.
                 * The inclusion of "Ended" in the middle is intentional: it's the one that users need to know most immediately.
                 * (Just stopped, not finished yet), you cannot slide under the history group.
                 */
                h(SessionGroup, { key: 'live', group: 'live', list: groups.live, urgent: groups.urgent, t, openSessionId, setOpenSessionId }), groups.ended.length > 0
                    ? h(SessionGroup, { key: 'ended', group: 'ended', list: groups.ended, hasLive: groups.live.length > 0, urgent: groups.urgentEnded, t, openSessionId, setOpenSessionId })
                    : null, h(SessionGroup, { key: 'done', group: 'done', list: groups.finished, hasLive: groups.live.length > 0 || groups.ended.length > 0, urgent: 0, t, openSessionId, setOpenSessionId })), 
            /*
             * [T4] Back to top button is always mounted: as the last direct child of.dsh-wp,
             * Sticky is in the lower right corner of the panel scrolling viewport; it only switches data-visible between visible and invisible, and does not add or delete nodes.
             */
            h('button', {
                type: 'button',
                className: 'dsh-wp-backtop',
                'data-visible': showBackTop ? 'true' : 'false',
                'aria-label': t('backToTop'),
                title: t('backToTop'),
                onClick: backToTop,
            }, h('span', { 'aria-hidden': 'true' }, '↑')));
        }
        function TurnCard({ sessionId, turn, t }) {
            const { sessions } = usePlans(sessionId);
            const session = sessions[0];
            if (!session)
                return null;
            const createdTurn = typeof session.createdTurn === 'number' ? session.createdTurn : null;
            const currentTurn = typeof turn?.turn === 'number' ? turn.turn : null;
            if (createdTurn !== null && currentTurn !== null) {
                if (currentTurn < createdTurn)
                    return null;
                const active = ['planning', 'executing', 'blocked'].includes(session.phase);
                if (currentTurn > createdTurn && !active)
                    return null;
            }
            /*
             * [1.5.2] Session inline card (TurnCard) also goes through the same set of reconciliations.
             *
             * If the panel card is repaired and the inline card is still rendered according to the original phase, the same plan will be
             * There is another contradiction between "the sidebar is completed / conversation is being finished".
             */
            const stats = session.stats || {};
            const phase = sessionPhaseOf(session);
            const tone = phaseTone(phase);
            return h('div', { className: `dsh-wp-turn dsh-wp-tone-${tone}` }, h('div', { className: 'dsh-wp-turn-title' }, h('span', null, session.title || t('panel')), h(Pill, { tone }, phaseLabel(phase, session, t))), h('div', { className: 'dsh-wp-muted', style: { marginTop: '6px' } }, `${workerLabel(session, t)}：${workerText(session, t)}`), h('div', { className: 'dsh-wp-muted', style: { marginTop: '2px' } }, `${t('helpNext')}：${nextText(session, t)}`), h('div', { className: 'dsh-wp-progress-meta' }, h('span', null, `${stats.done ?? 0}/${stats.total ?? 0} ${t('stats.done')} · ${stats.blocked ?? 0} ${t('stats.blocked')}`), h('span', { className: 'dsh-wp-muted' }, t('viewHint'))));
        }
        function contentText(block) {
            if (!block || !Array.isArray(block.content))
                return '';
            return block.content
                .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
                .map((item) => item.text)
                .join('\n')
                .trim();
        }
        function ToolRow({ title, argsLabel, phase, argsRaw, block, t }) {
            let args = null;
            if (typeof argsRaw === 'string' && argsRaw.trim() !== '') {
                try {
                    args = JSON.parse(argsRaw);
                }
                catch {
                    args = null;
                }
            }
            const finished = phase === 'result';
            const text = finished ? contentText(block) : '';
            /*
             * When [3.2.7][P2] tool returns {ok:false}, it also fails. You cannot just accept the isError given by host.
             * The old implementation only detects isError: business layer rejection (DELEGATE_ALREADY_RUNNING and the like) is working
             * The panel is still green "Done", and the user thinks it is successful.
             */
            const payloadFailed = (() => {
                if (block?.isError === true)
                    return true;
                if (!text)
                    return false;
                try {
                    const parsed = JSON.parse(text);
                    return parsed?.ok === false;
                }
                catch {
                    return /"ok"\s*:\s*false/.test(text);
                }
            })();
            const failed = finished && payloadFailed;
            const label = failed
                ? t('toolFailed')
                : phase === 'preparing'
                    ? t('toolPreparing')
                    : phase === 'start'
                        ? t('toolRunning')
                        : t('toolDone');
            return h('div', { className: 'dsh-wp-tool' }, h('div', { className: 'dsh-wp-tool-head' }, h('span', null, title), h(Pill, { tone: failed ? 'blocked' : finished ? 'done' : 'active' }, label)), args ? h('div', { className: 'dsh-wp-tool-body' }, `${argsLabel}: ${args.subtaskId ? `${args.subtaskId} → ${args.status || ''}` : args.planId || t('toolArgs')}`)
                : null, text ? h('div', { className: 'dsh-wp-tool-body' }, text) : null, failed && block?.error?.code
                ? h('div', { className: 'dsh-wp-error-text' }, String(block.error.code))
                : null);
        }
        function toolArgsRaw(props) {
            if (props.phase === 'start')
                return props.block?.argsRaw ?? '';
            if (props.phase === 'result')
                return props.block?.call?.argsRaw ?? '';
            return '';
        }
        function createUpdateView(t) {
            return function UpdateView(props) {
                return h(ToolRow, {
                    title: t('toolUpdateTitle'),
                    argsLabel: t('toolArgs'),
                    phase: props.phase,
                    argsRaw: toolArgsRaw(props),
                    block: props.block,
                    t,
                });
            };
        }
        function createDispatchView(t) {
            return function DispatchView(props) {
                return h(ToolRow, {
                    title: t('toolDispatchTitle'),
                    argsLabel: t('toolArgs'),
                    phase: props.phase,
                    argsRaw: toolArgsRaw(props),
                    block: props.block,
                    t,
                });
            };
        }
        function WorkplanIcon() {
            return h('span', { className: 'dsh-wp-sidebar-icon', 'aria-hidden': 'true' }, h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('rect', { x: 3, y: 4, width: 18, height: 4, rx: 1.5 }), h('rect', { x: 3, y: 10.5, width: 12, height: 4, rx: 1.5 }), h('rect', { x: 3, y: 17, width: 15, height: 4, rx: 1.5 }), h('circle', { cx: 19, cy: 19, r: 2, fill: 'currentColor', stroke: 'none' })));
        }
        class Boundary extends React.Component {
            constructor(props) {
                super(props);
                this.state = { failed: false };
            }
            static getDerivedStateFromError() {
                return { failed: true };
            }
            render() {
                if (this.state.failed) {
                    return h('div', { className: 'dsh-wp' }, h('div', { className: 'dsh-wp-banner dsh-wp-banner--error', role: 'alert' }, this.props.label || 'Task Workplan'));
                }
                return this.props.children;
            }
        }
        function guard(component, label) {
            return function Guarded(props) {
                return h(Boundary, { label }, h(component, props));
            };
        }
        const GuardedDashboard = guard(Dashboard, 'Task Workplan');
        const GuardedTurnCard = guard(TurnCard, 'Task Workplan');
        return {
            inject: ['slots', 'locale'],
            // Reusable presentational components: exported so the task layer and the
            // step layer in this bundle share one disclosure implementation, and so
            // component tests can mount them without copying markup.
            components: { Collapse },
            apply(ctx) {
                ctx.effect(() => injectStyles());
                ctx.effect(() => {
                    const zh = ctx.locale.register(NS, 'zh', flattenLocale(LOCALE.zh));
                    const en = ctx.locale.register(NS, 'en', flattenLocale(LOCALE.en));
                    return () => {
                        zh?.();
                        en?.();
                    };
                });
                const boundT = ctx.locale.bind(NS);
                const t = (key, ...args) => {
                    const value = boundT(key, ...args);
                    if (value === key && String(key).includes('.')) {
                        console.warn(`[dsh-workplan] missing locale key: ${String(key)}`);
                        return '—';
                    }
                    return value;
                };
                ctx.slots.inject('main', () => ctx.slots.register({
                    name: 'main',
                    key: PANEL_ID,
                    locale: NS,
                    inject: () => ({ t }),
                }, GuardedDashboard));
                ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
                    name: 'sidebar.panellist',
                    id: PANEL_ID,
                    order: 6,
                    label: () => t('panel'),
                    locale: NS,
                }, WorkplanIcon));
                ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
                    name: 'conversation.chat.turnTail',
                    id: 'workplan-turn',
                    order: 30,
                    locale: NS,
                    inject: (sessionId) => ({ sessionId, t }),
                }, GuardedTurnCard));
                const UpdateView = createUpdateView(t);
                const DispatchView = createDispatchView(t);
                ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
                    name: 'tool.call.toolview',
                    key: 'dsh_workplan_update',
                    locale: NS,
                }, UpdateView));
                ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
                    name: 'tool.call.toolview',
                    key: 'dsh_workplan_dispatch',
                    locale: NS,
                }, DispatchView));
            },
        };
    },
});

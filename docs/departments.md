# department Responsibilities and handover agreement

> Supporting documentation: [Collaboration contract (only entrance) ](collaboration.md). This article explains thoroughly "what each of the 12 department are responsible for, what they will give during handover, and what counts as handover"; the mechanism details and code facts shall be subject to the collaboration contract.

## 0. First clarify: what department is and what it is not

- ** is the responsibility label. ** The 12 keys in `src/plan.ts#DEPARTMENTS` determine the prompt, panel grouping and statistical caliber of the subtask.
- **Not the organization architecture. ** 1.12.0 still does not have department lead, department queue, intra-department serial, department budget; two subtask in the same department can also be parallel.
- **`role` is an execution role, not a person in charge. ** It is written by the planner as a sentence (such as "Executive Engineer") and is only used for sub-prompt and card display; there is no appointment or removal, no reporting relationship, and no permission. panel copywriting has been unified into "executive role" (the old version said "person in charge", which is a caliber drift).
- **Not a communication channel. ** department cannot directly conversation; cross-department information is conveyed through main agent, dropped into the workspace file, or written into the `needs` returned by subagent (1.11.0 will automatically register as a numbered, disposable, hand-off that will block delivery, see collaboration contract §5.3).
- ** does not represent permission. ** No department can dispatch, change the verdict, or Cancelplan; only main agent can do these.

The only criterion for selecting a department: **Whoever’s professional judgment is mainly responsible for this work should be selected. ** When in doubt, click "Who owns the product acceptance" instead of "Who can do it by hand"?

---

## 1. List of twelve department

| key | Chinese / English | Typical work | What should you look for during acceptance check? | Commondownstream |
|---|---|---|---|---|
| `engineering` | Engineering R&D / Engineering | Write code, modify architecture, fix defect, write scripts and test | Can build, can run, has testevidence; scope of changes and file list | `qa`、`security`、`devops`、`writing` |
| `research` | Research Analysis / Research | Research, compare plans, check documentation/information, give facts and sources | The conclusion has a source, distinguishes between "verified" and "speculated", and explains the timeliness. | `product`、`design`、`engineering`、`writing` |
| `design` | Design / Design | Interaction, visuals, information structure, copywriting tone, usability | Complete status (empty/error/loading/successful), boundaries and accessibility, deliverable | `engineering`、`product`、`writing` |
| `product` | Product / Product | Requirements decomposition, scope and priority, acceptance caliber, trade-offs | The goals and non-goals are clear, acceptance can be determined, and dependency and risks are clearly stated. | All |
| `data` | Data / Data | Data retrieval, cleaning, indicator definition, analysis, and reporting | Caliber and time window, sample volume, reproducible query/script | `product`、`engineering`、`finance`、`operations` |
| `qa` | Quality Verification / QA | test design, regression, acceptance execution, defect reproduction | Use cases cover change points, reproduction steps, pass/failevidence | `engineering`、`product` |
| `security` | Security / Security | Threat modeling, permission and keys, dependency and supply chain, auditing | Attack surface and mitigation, key does not fall into the database, minimum permission | `engineering`、`devops`、`legal` |
| `devops` | Operations/DevOps | CI/CD, release, rollback, monitoring, environment and configuration | Repeatable execution, rollback path, observation points, change impact | `engineering`、`qa`、`operations` |
| `writing` | documentationWriting / Writing | README, guide, CHANGELOG, external instructions, collaboration specifications | Consistent with the implementation, the steps can be followed, and the change points are covered | All (external delivery) |
| `operations` | Operations | Process, activities, customer service caliber, daily operations | Responsible person and time limit, exception handling, executable list | `product`、`finance`、`writing` |
| `legal` | Legal Compliance / Legal | Terms, Privacy, Licensing, Compliance Risks | Applicable jurisdiction and version, risk level, items requiring manual review | `product`、`security`、`writing` |
| `finance` | Finance / Finance | Cost, budget, pricing, reconciliation | Caliber and currency, assumptions, range and sensitivity | `product`、`operations`、`writing` |

> The department key must be exactly the same as `src/plan.ts#DEPARTMENTS`; to add department, you need to change the code, client Chinese and English copywriting, this article and the collaboration contract §1 at the same time. Consistency is asserted by `tests/t11-lowrisk-patches.test.ts` (code ↔ client zh/en ↔ table of this article), without relying on human memory. **Don't** write free text department names in plan.

---

## 2. Handover contract shared by all department

### 2.1 upstream Four things that must be handed over

For a subtask to be directly taken over by downstream, its result summary (≤3000 words, truncated if exceeded) must contain:

1. **What was done**: One sentence conclusion + key decisions;
2. **Where is the product**: Relative path** based on the **working directory** (recommended, to facilitate the migration of the entire directory) or **absolute path**, choose one of the two and keep only one type of the same product; you can also write and access URL. plugin currently does not do path normalization (`exists` uses cwd to parse relative refs when checking, not snapshot when writing), so mixing the two forms of the same product will cause downstream to parse out two positions. If there is no product, write "undocumented product";
3. **How to use/how to verify**: the shortest command/step for downstream reproduction or acceptance;
4. **Boundaries and Legacy**: What is not being done, known risks, and who needs to confirm it.

Just writing "completed" and "no problem" does not count as clearing up - downstream cannot get any executable information.

### What must 2.2 downstream reply to?

- When receiving: Confirm which file you are getting (identification in the path or summary);
- When completed: press §2.1 to return four things;
- When blocked: **First line** `BLOCKED: reason`, the text clearly states where the card is, what has been tried, and who needs to do what;
- When you need the cooperation of other department: write "Need main agent to convey:...", **Don't** assume that the other party can see your conversation.

### 2.3 Three forms of handover

| form | When to use | mechanism | Note |
|---|---|---|---|
| series connection | downstream depends on upstream conclusion/product | In plan, write `dependsOn: ["T1"]` | Only upstream `done` downstream will start running; downstream only sees the summary of upstream, **Be sure to write the path in the summary** |
| parallel alignment | Two things can be done at the same time, but the interfaces must be aligned | Same phase, no dependency | Each other cannot see each other; the interface must be hard-coded in advance by plan or main agent |
| conveyed by upgrade | Need another department to supplement information/make a decision | subagent writes `needs` or calls `dsh_workplan_escalate`; main agent handles with `dsh_workplan_handoff` (`assign`/`resolve`/`close`), or use `dsh_workplan_instruct` to give instructions | Starting from 1.11.0, `needs` is automatically registered as a numbered hand-off, and the delivery is blocked if it is not processed; `assign` only registers the responsibility, and when output is required, use `dsh_workplan_replan(action=add)` to create subtask |

### 2.4 Handover self-inspection checklist (go through each item before handover)

- [ ] The conclusion is in the first paragraph. The path is consistent with the real location of the product (the relative path is benchmark in the working directory; do not mix relative/absolute for the same product), and the file really exists;
- [ ] acceptance criteria has "passed/failed/not verified" one by one, and "not tested" is not written as "passed";
- [ ] downstream does not need to read my conversation to start;
- [ ] The failure signal is on the first line and starts with `BLOCKED:`;
- [ ] Did not make decisions for other people, nor concealed known risks;
- [ ] No made-up command output, files, or external facts.

---

## 3. Points of handover step by step

### 3.1 Engineering

- **Delivery**: Change file list, build/test command and results, rollback method; call examples when interfaces are involved.
- **Handover to QA**: Change points → Affected paths → Suggested use cases; don’t just “run test”.
- **Handover to operation and maintenance**: configuration items, migration steps, whether restart is needed, and observation indicators.
- **Restricted Area**: Unauthorized release, production change of configuration, and global installation of dependency are not allowed; these require main agent/user authorization.

### 3.2 research analysis (research)

- **Delivery**: Conclusion, (link/source/date), counterexamples and inconsistencies; distinguish between "official" and "second-hand opinions".
- **Handover to product/design**: Translate findings into "impact on scope/priority" instead of stacking data.
- **Restricted Area**: The Search summary must not be used as the original text; inaccessible sources are marked "Unverified".

### 3.3 design

- **Delivery**: Open draft/prototype or spec; covers empty, error, loading, success and extreme content.
- **Hand over to the project**: size/spacing/color token, interaction status, final copy; avoid "just do it as you like".
- **Handover to product**: Reasons for trade-offs and usability risks.

### 3.4 product

- **Delivery**: target, non-target, caliber, priority, policy and risk; recommended plan and reasons in case of dispute.
- **Handover to everyone**: A determinable "what is considered complete" to avoid everyone's own interpretation.
- **Restricted Area**: Do not make irreversible decisions for users; items to be confirmed must be clearly listed.

### 3.5 data (data)

- **Delivery**: Indicator definition, time window, filter conditions, query/script, results and quantities; numbers must be calibrated.
- **Handover to Engineering/Finance**: Minimal reproducible script or SQL, not just screenshots.
- **Restricted area**: Do not mix numerators and denominators of different calibers; do not hide missing values.

### 3.6 quality verification (qa)

- **Delivery**: use case list (corresponding to acceptance criteria), execution results, failure reproduction steps, environment and version.
- **Handover to the project**: One record for each failure, including expectations/actuals/logs; do not merge them into "neither works".
- **Restricted area**: Do not write "not executed" as "passed"; do not only test happy path.

### 3.7 security

- **Delivery**: Threats and attack surfaces, mitigation measures, remaining risks, items requiring manual review; minimum description of keys/permissions.
- **Handover to Engineering/Operations and Maintenance**: Executable hardening checklist and verification methods (commands/checkpoints).
- **Restricted Area**: No clear text keys are allowed in documentation, logs, or summaries; no claims of "absolute security" are allowed.

### 3.8 operation and maintenance (devops)

- **Delivery**: Repeatable release/rollback steps, environment differences, observation points, change windows and impact areas.
- **Handover to engineering/QA**: Where to look when it fails, how to roll back, and how to confirm recovery.
- **Restricted Area**: Production cannot be changed without authorization; rollback path cannot be omitted.

### 3.9 documentationWriting (writing)

- **Delivery**: Updated documentation list, coverage matrix (change point → document tier location), and code consistency check method.
- **Handover to release**: install steps must be followed; version number/link/command must be Copy; unimplemented capabilities must be marked.
- **Restricted Area**: Do not write "Planned" as "Already release"; do not write line numbers (quoted with symbols).

### 3.10 operations

- **Delivery**: process steps, responsible person, time limit, exception handling and upgrade path; the external caliber should be unified.
- **Handoff to Product/Finance**: Actionable list and cost/labor assumptions.
- **No-go areas**: No commitments to unconfirmed resources or time frames.

### 3.11 Legal Compliance (legal)

- **Delivery**: Applicable jurisdiction, terms/license, risk level, items requiring lawyer review; citations must be cited.
- **Handover to product/security/documentation**: Conclude the conclusion into a list of "what can be done/cannot be done/needs to change the method".
- **Restricted Area**: General statements must not be regarded as formal legal opinions; no OK must be marked.

### 3.12 Finance

- **Delivery**: caliber, currency, assumptions, range and sensitivity; reconciliation differences must be explained.
- **Handover to Product/Operations**: Cost structure versus alternatives, not a single number.
- **No-go zones**: Do not confuse one-time investments with recurring costs; do not omit assumptions.

---

## 4. Typical cross-department link (just copy it)

| scene | Recommended link | key handover |
|---|---|---|
| New features from idea to launch | product → design → engineering → qa → security → devops → writing | acceptance caliber → Design draft → Change list/test → Use case results → Reinforcement list → release/Rollback steps → External instructions |
| Online problem locating | qa/operations → engineering → data → writing | Reproduction steps/log → Root cause and repair → Impact data → Incident description |
| External release | engineering → qa → security → legal → writing → operations | Build product → regression result → Compliance conclusion → release material → Customer service caliber |
| data driven decision making | data → product → finance → writing | Caliber and conclusion → Suggestions on trade-offs → Cost impact → Decision record |

The link is just a suggestion: ** What really determines the order is `dependsOn`** in plan, not this table.

---

## 5. Conflict, obstruction and upgrade

1. **Two department conclusions conflict**: Do not rule in private. Each provides evidence and applicable conditions, which are summarized by main agent, and the user is asked to make a decision if necessary.
2. **The interface is not correct**: First confirm the version/path, and then determine whether upstream is unclear or downstream misunderstood; write the conclusion in the note of `update` to avoid the same mistake in the next round.
3. **upstream blocked**: downstream will be cascaded marker `blocked`, and the error text is "upstreamsubtask blocked: T1". Repair upstream first, and then continue running; do not hard-write to complete in a blocked state.
4. **Excessive actions required** (release, install service, change production, send external letters): Write "requires main agent/user execution", then stop, do not wait or idle.
5. **It is found that plan itself is wrong**: Explain to main agent what is wrong and suggest how to change it; plan is updated by main agent, subagent does not change plan by itself.

---

## 6. Impact of 1.11.0 on handover (implemented)

| change | The significance of department handover |
|---|---|
| acceptance / artifacts / needs`) | "Make it clear" changes from a verbal agreement to a parsable field; `artifacts` will do an existence check |
| `needs` list | Cross-departmentdependency can be summarized and forwarded by main agent, reducing "waiting for the other party" |
| Brother task read-only list | Parallel department can see each other's targets and boundaries (still not directly connected) |
| Run-time write protection + `revision` | The change of judgment of main agent will not be overwritten by the end of subtask; the handover conclusion is more stable |

The above capabilities have been transferred to the code and test; the handover is still performed according to the four-section summary of §2 in this article. The actual fields and status are subject to the collaboration contract §9.

---

## 7. Maintain rules

- Change the department list: synchronize `src/plan.ts#DEPARTMENTS`, `src/client.ts` Chinese and English `dept` tables, this article §1, collaboration contract §1, and run `tests/t11-lowrisk-patches.test.ts` (if inconsistent, fail).
- Change the handover field: synchronize collaboration contract §3.3/§3.4 and three return codes (see collaboration contract §8.3).
- Add a new link: first confirm whether it is just a way of writing `dependsOn` to avoid writing suggestions into hard rules.
- This article does not write the line number; for the verification command, see the collaboration contract §11.

# dsh-workplan v3.3.1 — Full process anti-deviation anchoring + phase tailoring to save Token version

This version completes the full-link anti-deviation anchoring and the second round of deep token saving optimization based on 3.3.0; the evidence chain (F1–F11, startPhases), anti-hallucination, write protection, approvalgate, and non-execution time limit contract are retained as they are.

## 1. Prevent loss of attention and deviation throughout the entire process

- **phase 0 planning visible north star anchor**: department supervisor phase 0 (`buildPhaseZeroLeaderPrompt`) with first-line expertphase 0 (lightweight `planning` context package, zero disk I/O) all carry the user's original requirements, deliverables, design and quality requirements to avoid early estimation and design.
- **phase 1 Execution and final anti-deviation reminder**: department supervisor task brief (`buildChildPrompt`) and first-line experttask brief (`buildDelegateePrompt`) are added with proximate cause anti-deviation anchor reminder at the end; the final summary of the general manager (`buildResultMessage`) comes with original requirement anchor point comparison prompt.
- **Clear internal notifications crowding out conversationcontext**: `recentConversation` automatically filters all `workplan` / `workplan-*` internal notifications and no longer squeezes real user needs out of the context window.

## 2. Ultimate Token Saving Optimization

- `dsh_workplan_instruct` (**-48.4%**).
- **Static prefix maximizes reuse of KV prefix cache**: Rearrange department supervisor task book to "general protocol and plan level static prefixes in the front, single task dynamic tail in the back", shared across department parallel supervisors >3,000 Bytes have the same prefix; expert execution period rule briefing is omitted and completed phase 0 rules and expert names ensure that the prefixes of experts in the same group are consistent.
- **Streamline prompt, tool Schema and invalid historical experience**: system prompt is reduced by 17.4%, 14 tool Schema is reduced by 15.6% in total, filtering cross-department/cross-project zero relevant historical lessons and eliminating RCR context package duplicate titles and redundant reference lists; phase 0 Skip unnecessary disk reads.

## 3. Consistency and Verification

- The full amount of regressiontest, type check and build product passed simultaneously.
- version synchronization: `package.json` / `package-lock.json` / `src/host.ts` / `CHANGELOG.md` / three copies of README / `tests/fixtures/tool-surface.json` all `3.3.1`.

## install and upgrade

```bash
dsh plugin --profile web add dsh-workplan@3.3.1
```

After installation, please manually restart DSH Web, and then use `dsh_workplan_status` to confirm `version=3.3.1`.

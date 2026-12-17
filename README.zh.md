# dsh-workplan 11.5.0

`dsh-workplan` is a general adaptive execution plugin for DeepSeek Harness that handles complex tasks. Its core architecture is "deep understanding → requirements checklist → automatic data-flow topology → fresh-start isolated sandbox → 429 in-place hot-resume finish → terminal-lane dedup merge → full-chain information-conservation final review → strict verification reconciliation".

## Core upgrades in 11.5.0

1. **Full-chain 429 in-place hot resume & no crash pass-through**: Ordinary nodes and the merge-repair channel prefer to reuse the same child session to finish in place and turn green ✓ on 429/network flapping; a merge-repair subagent that does not finish normally is always marked failed.
2. **Terminal-lane filtering + HTML dedup guard + corruption self-check**: Intermediate slices already integrated by the terminal lane are not stacked again; 0-Token checks catch duplicate HTML shells, duplicate sections, and corrupt JSON.
3. **Semantic refinement fact equivalence + conflicts routed into repair**: Token-containment refinement does not falsely report deadlock; real conflicts go through the unified merge repair before final review.
4. **Strict monotonic reconciliation contract**: After a failure/block, reconciliation may close only when a real overwrite produces a healthy file; `verify` and `report` are calibrated together to eliminate state contradictions completely.
5. **Lane renames keep acceptance paths in sync**: When preventing duplicate names or auto-assigning paths, the corresponding structured check paths are rewritten in sync, eliminating needless double-write rework.
6. **Full inheritance of 11.4.0 capabilities**: RAW anti-race wiring, the `.workplan-runs/` isolation gate, 0-Token artifact fingerprints, and stratified whole-document review.

1. **DSH-native closed-loop reconciliation & offline archive**: Turns where the main conversation has already delivered the final product are automatically reconciled and closed; old offline plans are automatically folded into the "Stalled / Historical incomplete" section, with "Archive sweep" and "One-click cleanup" support.
2. **File-grounded evidence judge**: Before judging, the QC judge actually reads excerpts of on-disk deliverables (HTML/JSON/CSV/Markdown), preventing false "send back for repair" verdicts caused by "not seeing the file contents".
3. **Cross-format 0-Token binder**: Deterministically transcodes `.csv`/`.tsv`/`.md` lane artifacts into valid `.json` at zero cost, and truly clears old gaps after repair.
4. **Monotonic incremental watermark accounting + dual-track elastic budget**: Eliminates duplicate Token billing on hot resumes; the `cacheRead` weight is tuned to `0.02x`, so 0-Token local merges are never blocked by the budget.
5. **Pre-flight synchronous safety check + no repeated questions on replan**: `budget` keeps its safety floor, `resume` performs synchronous pre-checks without idling, `replan` inherits already-answered positions, and `buildNodeBrief` carries anti-wandering Token-saving discipline.
6. **Unified real progress and precise UI enhancements**: Frontend and backend progress both include the merge stage, and an insufficient budget supports a one-click "raise the budget and continue".

## Quick start

```bash
npm install
npm run check
npm run build
npm test
```

MIT License.

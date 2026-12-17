import io, sys

path = 'src/plan.ts'
src = io.open(path, encoding='utf-8').read()

old = """  checkPlanGraph(plan, errors)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, plan }"""

new = """  const allowedEfforts = options && options.allowedEfforts ? options.allowedEfforts : null
  if (allowedEfforts !== null && Array.isArray(raw.stages)) {
    /*
     * [2.3.9][T3/llm-rules] Model-aware validation narrowing (user requirements 1/2, main-agent stance):
     * The five tiers remain the full storage set (a tier must not be removed), but when the caller passes the current model family's tier set,
     * tiers outside that set that the planner **explicitly writes** are rejected and the field is named — the error is fed back through the retry loop
     * so the planner corrects itself; this is an up-front constraint rather than silent clamping after dispatch. Missing tiers are not blocked here (by
     * readSubtasks falling back to high, the dispatch side statically narrowing with a qwen-rule downgrade recorded); calls that do not pass
     * options (replay/old paths) have zero behavior change.
     */
    for (let stageIndex = 0; stageIndex < raw.stages.length; stageIndex += 1) {
      const stage = raw.stages[stageIndex]
      if (!isRecord(stage) || !Array.isArray(stage.subtasks)) continue
      for (let subtaskIndex = 0; subtaskIndex < stage.subtasks.length; subtaskIndex += 1) {
        const subtask = stage.subtasks[subtaskIndex]
        if (!isRecord(subtask)) continue
        const effort = subtask.reasoningEffort
        if (effort !== undefined && effort !== null
          && !(typeof effort === 'string' && allowedEfforts.includes(effort))) {
          push(errors, `stages[${stageIndex}].subtasks[${subtaskIndex}].reasoningEffort`,
            `"${String(effort)}" is not in the reasoning tier set {${allowedEfforts.join(' / ')}} for the current model family (qwen family: low / medium / xhigh only; non-qwen family: low / high / max only); use a tier from the set or delete this field`)
        }
      }
    }
  }
  checkPlanGraph(plan, errors)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, plan }"""

count = src.count(old)
if count != 1:
    print('FAIL match count =', count)
    sys.exit(1)
src = src.replace(old, new, 1)
io.open(path, 'w', encoding='utf-8').write(src)
print('PATCHED plan.ts')

# Release record — dsh-workplan 2.0.3 (2026-11-05)

## 1. Change theme

Fixed the official DeepSeek Harness "`/goal` target command" that caused the automatic task decomposition to never trigger defect.

Root cause evidence chain:

1. `/goal <objective>` only writes the goal field status and does not generate `user/message` (`@deepseek-ai/dsh-command-goal` create branch).
2. The goal automatic continuation round is delivered by `@deepseek-ai/dsh-goal-round-driver` with the user message of `source.kind = 'goal'`, `round >= 1` (`renderGoalRoundPrompt` + `createUserMessage`).
3. `src/runtime.ts#humanMessages` for 2.0.2 only accepts `source.kind === 'user'` or omitted messages.
4. `src/runtime.ts#maybePlan` returns directly when `human.length === 0`.

Fix: `goalRoundPlanningTask()` accepts goal in the first round; does not jump ahead when plan exists in progress; task text takes priority from the `goals` service objective, then parses the `<goal_round>` envelope, and finally uses the original text.

## 2. version and submission

| Project | value |
|---|---|
| package.json version | 2.0.3 |
| meta.version（src/host.ts） | 2.0.3 |
| git commit | 7e25f07 |
| git tag | v2.0.3 |

## 3. Verification

- `npm run check`: Exit code 0 (tsc --noEmit).
- `npm test`: passed all 553 use cases (including 7 new `tests/goal-round-planning.test.ts`).
- `npm run build`: `lib/`, `dist/`, `client.js` are synchronized with `src/`; the version in `lib/host.js` is 2.0.3.

## 4. release channel

| channel | Status | evidence |
|---|---|---|
| npm | Already release | `npm view dsh-workplan@latest version` → 2.0.3 |
| GitHub Release | Already release | https://github.com/abbaababa/dsh-workplan/releases/tag/v2.0.3 |
| Release products | Uploaded | `dsh-workplan-2.0.3.tgz` sha256 `e6bdb13f31fde51f7a370abea5f1f734f32d35fd4b8ed7431aae21468dda50df` (local and downloaded consistent) |
| index source (awesome-dsh-plugin → dsh-plugin-catalog) | PR to be merged | https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/12316（tarball has pointed to v2.0.3; catalog npm release is triggered by upstream CI) |

## 5. Recheck command

```bash
npm view dsh-workplan@latest version
curl -sIL -o /dev/null -w '%{http_code}\n' \
  https://github.com/abbaababa/dsh-workplan/releases/download/v2.0.3/dsh-workplan-2.0.3.tgz
curl -s https://raw.githubusercontent.com/awesome-dsh-plugin/awesome-dsh-plugin/main/data/plugins/abbaababa__dsh-workplan.yml | grep tarball
```

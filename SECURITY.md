# Security Policy

## Supported Versions

| Version | Security fixes | Notes |
|---|---|---|
| 11.1.x | ✅ Accepted | Current release line |
| 11.0.x | ⚠️ Major issues only | Upgrade to 11.1.x is recommended |
| ≤ 10.x | ❌ No longer fixed individually | Upgrade to 11.1.x is recommended |

## What This Plugin Can Do

- Create plans in the user session, dispatch subagents, and read artifacts declared by the plan.
- Write to its own plan directory (default `~/.dsh/workplan/v11/`) and to task artifacts.
- Structural acceptance checks only read files; they never execute any shell command produced by the model.
- Artifact paths must be relative to the plan working directory; `..` and absolute paths are always rejected.

## Boundaries

- The plugin does not escalate privileges, bypass the host sandbox, or read files outside the plan directory.
- Subagent write scope is constrained jointly by the task brief and host auditing; an undeclared write by a read-only node is judged a failure.
- Plan files are the source of truth; a corrupt index will not cause plans to be lost.

## Reporting Issues

Please report through the repository Issues with: version number, reproduction steps, plan id, and relevant logs.
Do not paste secrets, tokens, or private user data into an Issue.

## What We Do Not Claim

This plugin has no Common Criteria certificate and does not claim "ISO/IEC 15408 certified".
It only asserts verifiable engineering facts: path constraints, read-only auditing, structural acceptance, and regression tests.

MIT License.

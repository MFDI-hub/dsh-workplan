# dsh-workplan 11.1.0 Release Notes

## In a sentence

Understand first, then break down; choose a reasoning level per subtask; acceptance is checked by the plugin reading files itself.

## Key changes

- Adaptive decomposition: 1-16 work packages, 2-8 parallel lanes, no longer a fixed 3-6 packages.
- Requirements list: every hard requirement must be covered; missing ones are deterministically added to the last lane and final acceptance.
- Five reasoning levels: low/medium/high/xhigh/max, mapped to the model's real levels; the risk floor only goes up, never down;
  rework upgrades automatically; subagents do not inherit the parent's level.
- Structured acceptance: file / contains / absent / chars / words / lines / json_keys.
- Token savings: one planning pass completes all decomposition; merging does not call the model; reviews use the low level when needed;
  subagents write to disk first and return only short JSON.
- Cleanup: removed v9/v10 legacy code, old routes, old tests, and old docs.

## Upgrade

```bash
npm install
npm run build
npm test
```

Old plans can be opened directly; new fields are filled in on load and are not written back to disk.

## Compatibility

- SCHEMA_VERSION remains 11.
- Tool names, parameter names, and dashboard routes are unchanged.

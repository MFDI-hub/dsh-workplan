# dsh-workplan 1.7.1

**Fix the problem that 1.7.0 cannot be activated** (if you upgrade to 1.7.0 and then restart DSH Web, the terminal appears
`JsonSchemaError:... elapsedMs.type must be a single type string`, taskpanel and four tool all disappear, that’s the bug).

## What you need to do after upgrading

```bash
dsh plugin --profile web add dsh-workplan@1.7.1
# Then restart DSH Web
```

If 1.7.0 has been installed badly and plugin cannot be loaded, the above command will directly overwrite it into 1.7.1; there is no need to uninstall first.

## What was fixed?

| question | Repair |
| --- | --- |
| `elapsedMs` is expressed as nullable using `type: ['number','null']`. host only accepts a single type of string, and an error will be thrown when activated. | Change to `oneOf: [{type:'number'},{type:'null'}]` |
| `progress` of `dsh_workplan_update` uses `minimum`/`maximum` which is not supported by host | Remove these two keywords and write the range into the parameter description |
| The output schema of `cancel` is inlined in the host and is easily missed. | Extracted as `cancelToolOutputSchema()`, which shares a set of verification with other schemas |

## Why wasn't it measured before?

The host's schema verification is run only during runtime, and the local `npm test` only verifies our own logic.
Now there is a new `tests/workplan-host-schema.test.ts`: recursively verify the four tools according to the keyword subset allowed by host
`parameters` and `output.schema`, and lock "nullable scalars can only use `oneOf`, and cannot write type arrays".
In addition, use host’s real `assertSupportedJsonSchema` to run each of the four tool before publishing.

## upgradeList

- 183 test passed (1.7.0 is 179, 3 new schema use cases + version synchronization assertion).
- The All collaboration capabilities of 1.7.0 remain unchanged: structured evidence contract, asynchronous dispatch, write protection, product gate, cross-department brief/needs, retry feedback.
- No breaking changes, no dependency changes (0 runtime dependencies).

See [CHANGELOG.md](https://github.com/abbaababa/dsh-workplan/blob/main/CHANGELOG.md) for complete changes.

# dsh-workplan 1.7.1 release record (2026-10-30)

The patch version only fixes the activation failure of 1.7.0 and does not change the collaboration contract.

## what did

| item | value |
| --- | --- |
| Submit | `205fa5e` Release 1.7.1: fix plugin activation by keeping tool schemas inside the host subset |
| label | `v1.7.1` (annotated, pushed) |
| Products | `dsh-workplan-1.7.1.tgz`，312421 B，sha256 `690773d0402a8a6716760657dc10392f6feb70e0617b652ec1207460271e59ec`，22 files |
| GitHub Release | https://github.com/abbaababa/dsh-workplan/releases/tag/v1.7.1 |
| npm | `dsh-workplan@1.7.1`，dist-tag `latest` |
| index source PR | https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/10528 (head branch `bump-dsh-workplan-1.7.0`, commit `b1595d2`, tarball points to v1.7.1) |

## root cause

`statusToolOutputSchema()` uses `type: ['number', 'null']` to express nullable time consumption, `dsh_workplan_update`
`progress` uses `minimum` / `maximum`. The host's `assertSupportedJsonSchema` only accepts a single type of string,
And the supported keyword subset does not contain `minimum`/`maximum`, so a `JsonSchemaError` is thrown during **activation**, and the entire plugin entry is skipped:
There is no data for panel, four toolAll disappear, and there is only one line in the terminal `dsh: warning: 1 entry did not activate`.

## Repair

1. `elapsedMs` → `oneOf: [{ type: 'number' }, { type: 'null' }]`；
2. `progress` removes `minimum`/`maximum` and moves the range into the description;
3. The `cancel` output schema is named `cancelToolOutputSchema()`, which shares export and verification with other schemas;
4. output.schema);
5. Before publishing, use host real `assertSupportedJsonSchema` to verify four tool (temporary script, do not enter dependency).

## Re-inspection order (can be copied)

```bash
# 1) Published version and products
npm view dsh-workplan@latest version dist.tarball
gh release view v1.7.1 --json assets --jq '.assets[] | "\(.name) \(.size)"'

# 2) Real install results
cd /tmp && rm -rf wp171 && mkdir wp171 && cd wp171 && npm init -y >/dev/null && npm i dsh-workplan@1.7.1
node -e "console.log(require('./node_modules/dsh-workplan/package.json').version)"
grep -n "oneOf: \[{ type: 'number' }, { type: 'null' }\]" node_modules/dsh-workplan/lib/runtime.js

# 3) The local profile has pointed to the repository build (it will take effect after restart DSH Web)
grep -c "oneOf" /Users/open/.dsh/profiles/web/node_modules/dsh-workplan/lib/runtime.js
```

## result

- `npm test` 183 passed, `npm run check` passed, `npm run build` succeeded.
- `/tmp/wp171` install 1.7.1 after version number is correct, 0 dependencies, `oneOf` fixed in the work in progress.
- `npm view dsh-workplan dist-tags` → `latest: 1.7.1`。

## rollback

`dsh plugin --profile web add dsh-workplan@1.7.0` will install version that cannot be activated, which is not recommended;
If you really need to roll back, use `@1.6.0` (all capabilities of 1.7 will disappear).

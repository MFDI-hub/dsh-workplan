In a word, it will automatically split it into small pieces and assign them to multiple AIs to complete the work separately, leaving pieces piece by piece for review at any time.

Say one sentence: it splits the work into small tasks, gives them to several AIs, checks every result and keeps the evidence so you can review anytime.

---

## What has been fixed in this version (3.5.2)

- **The inference profile you choose will no longer be secretly downgraded**: In the past, if you selected the "strongest profile" in the interface, it would be quietly changed to the "lowest profile" when you actually run it, which is a waste of money and inaccurate. No matter which large model you use now, the planning will be strictly carried out according to the file you selected.
- **The two levels of subtask are each selected according to their own difficulty level**: department lead and expertsubtask no longer inherit your tier. Simple tasks can be done quickly and complex tasks can be thought deeply.
- **tier table completion**: The commonly used four gears All are available, and the "I want to choose a high-end but do not have this gear" will no longer appear.

## How to install it (one minute)

```
dsh plugin --profile web add dsh-workplan@3.5.2
```

After installation, just submit the request normally in DSH, no additional configuration is required.

## three entrances

- GitHub Release: https://github.com/abbaababa/dsh-workplan/releases/tag/v3.5.2
- npm indexSource: https://www.npmjs.com/package/dsh-workplan/v/3.5.2
- plugin directory (index source repository): https://github.com/awesome-dsh-plugin/awesome-dsh-plugin

## integrity

This version of the zip package is built and tested by repository CI from the source code of tag `v3.5.2`. It comes with npm build source certificate (provenance), which can be reviewed.

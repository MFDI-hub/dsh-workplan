# a clearer front page

## Chinese

This version only changes documentation, not the code.

**The first sentence on the homepage now directly talks about two selling points:**

1. Security evidence press **ISO/IEC 15408:2026 (CC)** public, 5 commands to verify by yourself - it clearly states that there is no certificate, and it will never claim to be "certified";
2. install only needs **one command** and **zero third parties runtimedependency**.

I conveniently deleted the layout on the first screen: I had to scroll through a long section of standard science before I could see the selling point, but now I have finished the first 5 lines; the historical explanation of `1.5.0`/`1.4.3` collapseCollapse has not been deleted.

install:

```bash
dsh plugin --profile web add dsh-workplan@1.8.2
```

## English

Documentation only — no code changes.

**The first line of the README now states both selling points:**

1. An **ISO/IEC 15408:2026 (CC)** evidence pack you can verify with 5 commands — no certificate is claimed, and we never say "certified";
2. A **one-command install** with **zero runtime dependencies**.

The front page was also de-bloated: the selling points used to sit below a long standards explainer; now they appear in the first 5 lines, and the 1.5.0/1.4.3 history sections are collapsed (nothing deleted).

Install:

```bash
dsh plugin --profile web add dsh-workplan@1.8.2
```

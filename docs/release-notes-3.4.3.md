# dsh-workplan v3.4.3

releaseDate: 2026-11-29  
Git Tag：`v3.4.3`  
npm：`dsh-workplan@3.4.3`

## Introduction to plugin (original introduction + latest capability summary)

**DSH Workplan** is a **workflow orchestration and visual execution for complex multi-step tasks: automatically generate clear step-by-step instructions before starting, advance step by step, and automatically implement and prevent leakage items after each step is completed; **3.4.x will be further upgraded to default minimalist Token The head/worker cooperates with architecture, and in 3.4.3 comprehensively reconstructs the task progress interface, collapse interaction with mobile phone / MacBook adaptive typesetting**: the specific work items in each step defaultcollapse, just touch the hot area Expand/Collapse, mobile version and MacBook The large screen allows you to see progress, results and to-do items at a glance.

- **English Summary**: Workflow planning and step-by-step execution board for DSH with built-in stage verification, default token-saving Head + Worker delegation, collapsible concrete work items (collapsed by default), and responsive layouts tailored for both mobile phones and MacBook screens.

## v3.4.3 core improvements

1. **Specific work items for each step defaultcollapse + one click Expand/Collapse**
   - Each specific work in each card (`StageCard`) is independently executable (`SubtaskRow` + `Collapse`), **defaultAllcollapse**, only the serial number, work summary and status are retained to avoid long list swiping.
   - Retain the `44px+` touch safety hot zone, which is better with one hand on the mobile phone and accurate with MacBook mouse/trackpad clicks; when a step contains `>= 2` specific tasks, it supports one-click switching of "Expand This step All work / Collapse This step All work".
2. **Double-ended adaptive typesetting for mobile phones and MacBookupgrade**
   - Introducing container queries (`@container dsh-wp`) with up to `1080px` centered reading column, session lists switched to a clear single column layout (`.dsh-wp-sessions`).
   - Optimized `SessionCard` double-line header and `PlanViz` full-width progress bar, narrow-screen double-line step bar (`PlanStepRow`), phase summary prompt block (`.dsh-wp-stage-brief`) and subtask detail card (`.dsh-wp-subtask-callout`), so that they can be read smoothly regardless of mobile phone vertical screen or MacBook split screen.
3. **High-quality delivery and minimalist Token-saving execution mechanism (continue and consolidate 3.4.x architecture)**
   - **High quality**: phaseacceptance, failure retry and anti-early departure watchdog closed loop ensure that every step is traceable, no steps are skipped, and no steps are missed.
   - **More Token Savings**: defaultcollapseDetailed orders reduce interface and context noise, and combined with a streamlined return contract that only transmits key summaries, significantly reduce the context overhead of multiple rounds of interactions and long tasks.

## Pre-publish verification summary

- Type check and build: `npm run check && npm run build` All passes (0 errors).
- Complete test suite: `npm test` runs 1619 items of test (1616 passed, 0 failed, 0 Cancel, 3 todos).
- Packaged product: `dsh-workplan-3.4.3.tgz` (automatically packaged and uploaded by GitHub Actions `release.yml` and combined with npm Provenance release).

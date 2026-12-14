# Browser evidence gallery

[Recorded results](runs.md) · [Filtered JSON](evidence.json) · [Runner source](../../demo/run.mjs) · [CLI guide](../guide.md)

These six demonstrations use synthetic inputs and the v0.4.0 CLI. The pictures are Chromium captures. Each GIF plays a sequence of captured states with a two-second hold per frame. The marketplace captions describe the step being shown.

## Reproduce locally

Use the current repository checkout on Node.js 24. Run these commands at its root.

```sh
npm ci
npm run build
npx --no-install playwright install chromium --only-shell
npm run demo
```

The runner starts a loopback server on a free port. Each run gets an isolated copy of the two sites under `.ultra-qa`. Configured form reports go under `example/.ultra-qa`. Expected negative cases exit 1 inside the runner. An unexpected result fails the whole script. The printed output directory holds your fresh evidence.

To regenerate the tracked captures and reports, install FFmpeg with palette filters on PATH and run `npm run demo:media`. Review the resulting diff before sharing it. The public JSON includes only selected evidence fields. Paths, ports and local checkpoints stay private. Run IDs change each time. The gallery uses no Codex session.

## 1. Automatic discovery

The [statement](../../demo/narrow.html) has no test suite. The mapper discovers one rendering flow. Ultra samples desktop, narrow and a fresh desktop replay. The broken version completes all three checks but fails the narrow assertion. A coverage count alone cannot tell you whether the checks passed.

## 2. Bug detection

The [configured form](../../example/form.cjs) suppresses its confirmation in the broken variant. Click and keyboard submission both expose that single defect. Invalid input still fails native validation as expected. The working variant passes all three rounds.

## 3. Documentation audit

![Seller catalogue from missing publication through a persisted edit](marketplace.gif)

The [Obsidian-compatible note](../../demo/notes/Marketplace.md) promises three controls. The [initial application](../../demo/market.html) lets a seller filter live items. Editing is disabled and publication is missing. Export belongs to a future milestone.

1. The CLI indexes the note and source, opens the seller view and returns two discrepancies. The runner checks the filter and both gaps in the browser.
2. The runner prints the owner question and simulates approval only for this disposable fixture. The CLI rechecks the findings and produces a [plan](plan.md). The heading COMPLETE identifies the proposed action. No work has been applied at this point.
3. The runner inserts the [author-supplied reference implementation](../../demo/seller.js) and repeats the audit against the same origin. All three controls are observed.
4. Targeted Playwright assertions edit the title, reload, publish and reload again. This verifies localStorage in one browser context. Multi-user access and server persistence remain untested.

In a real engagement the [Codex skill](../../.agents/skills/ultra-tester-qa/SKILL.md) directs a subagent to report evidence to the main agent. The main agent verifies the role and outcome and asks the owner before editing. The simulated approval here grants no permission elsewhere.

[Initial view](before.png) · [Patched controls](after.png) · [Saved draft](saved.png) · [Published item](live.png)

## 4. Visual QA

The 700 px statement clips payout amounts at 375 px. The browser checks horizontal fit. The two pictures below show the same disposable file at the same emulated viewport.

| Before | After |
|---|---|
| ![Missing amounts](overflow.png) | ![Amounts inside the viewport](fixed.png) |

## 5. Improvement loop

![Statement before and after the local CSS repair](layout.gif)

The CLI previews a change in memory. The runner applies it only to the disposable statement after PREVIEW_READY, checks TARGET_REACHED and runs a separate automatic Ultra retest. This path performs a real CSS repair. Its scope is static HTML.

## 6. Multiple technologies

| Input | Checks exercised | Tested pairs |
|---|---|---|
| Static HTML and CSS | Desktop and narrow rendering, replay | 3/3 |
| JavaScript seller app over Node HTTP | Rendering and controls | 6/6 |
| [Web Component](../../demo/component.html) | Dynamic controls, disclosure and rendering | 9/9 |

The Web Component mounts into light DOM. No framework-specific test suite was supplied to these three automatic runs. The configured form and the targeted seller assertions are separate examples with authored checks.

## Expected defects and misses

| Seeded condition | Expected | Observed in v0.4.0 |
|---|---|---|
| No subscription confirmation | Fail | Detected twice for one fault |
| Missing Publish | Flag | NOT_OBSERVED |
| Disabled Edit item | Flag | DISABLED |
| Disabled Edit draft | Flag | **Missed** as PLANNED, [issue #1](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/1) |
| Export in roadmap | Defer | PLANNED |
| Overflow at 375 px | Fail | Detected and repaired |

The first audit deliberately uses “Edit draft” in both the note and the page. The second uses “Edit item” to isolate the keyword conflict. Compare the claims in the JSON for both runs. This small set of controlled cases cannot establish general accuracy.

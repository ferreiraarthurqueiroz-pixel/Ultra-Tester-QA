# Ultra Tester QA · CLI guide

[![QA](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/actions/workflows/ci.yml/badge.svg)](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/actions/workflows/ci.yml)
[Releases](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases) · [MIT license](../LICENSE) · [Report a bug](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/new/choose)

Give Ultra Tester QA a running local web app, a public HTML directory or a trusted Playwright suite. The CLI maps the interface, plans browser checks and records what passed, failed or could not be tested. Each run produces JSON evidence and a Markdown report. This independent project targets desktop Chromium and optionally uses Codex or [Claude Code](claude-code.md).

[Ten-skill plugin and persistence repair](v0.6-development.md)

## Install a release

The v0.7.0 release checks run on Windows and Linux. macOS is experimental. Pull requests and manual QA runs include macOS.

Download the package and SHA256SUMS from [GitHub Releases](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases). Compare the package hash with SHA256SUMS using `Get-FileHash` or `sha256sum`. In a trusted Node.js 24 project, run the following from the directory containing both the archive and the project’s package.json.

```sh
npm install --prefix . -D ./ultra-tester-qa-0.7.0.tgz @playwright/test@1.66.0
npx --no-install playwright install chromium --only-shell
npx --no-install ultra-qa doctor
npx --no-install ultra-qa test --project node_modules/ultra-tester-qa/example --mode ultra
```

The sample should report PASSED for three flow-round pairs. To check a local application without writing a test suite, see [running applications](#test-a-running-application). For agent integration see [Codex](#codex).

## Quickstart from source

Use Node.js 24 and npm. From the parent directory, run

```sh
git clone https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA.git
cd Ultra-Tester-QA
npm ci
npm run build
npx playwright install chromium --only-shell
node dist/cli.js doctor
node dist/cli.js scan --project example
node dist/cli.js test --project example --mode ultra
node dist/cli.js report --project example --run <UUID> --format markdown
```

Replace `<UUID>` with the returned `id`. The local HTML fixture exercises signup by click, invalid input and keyboard submission. The correct version should pass 3/3 flow-round pairs. Run `npm run benchmark` to also exercise the broken version, which suppresses confirmation. The benchmark checks expected failures, missed cases and false positives and prints one JSON line per combination. Both failures in Ultra describe the same seeded defect. Timing includes browser startup and varies by machine.

## Check documentation against a running project (experimental)

Point the CLI at the project and, optionally, the project-specific folder of an Obsidian vault. Use a trusted local server with disposable data and safe GET routes. For example, a note headed `# Marketplace` might contain `- /marketplace botão "Publicar"`. Run from a private directory outside the public site.

```sh
ultra-qa audit --project ./app --vault ./notes --focus marketplace --url http://127.0.0.1:5173/
```

The CLI reads Markdown and MDX, follows one level of unique Obsidian note links with a focus term, uses Graphify node labels to prioritize sources and checks the rendered page. The optional Graphify index belongs at `graphify-out/graph.json` inside the project. Without a URL, current UI claims stay blocked. English and Portuguese markers help identify plans, ambiguity, simple paths and quoted labels. Review the referenced lines in context. Prose, business rules, multi-step outcomes and user roles require agent review. A stale graph or different translation can mislead string matching.

Read `audit.md` and `audit.json` in the caller's `.ultra-qa/runs/<id>/`. Exit 1 flags potential discrepancies such as a missing route or disabled button. Exit 2 indicates missing evidence, limits or operational errors. Exit 0 covers observed assertions or successful plan generation. A matching button can still have a broken handler. Both skills check the cited source, intended role and outcome before requesting changes. Subagents return evidence to the main agent. Only the main agent asks the owner to approve a specific scope.

After explicit approval, repeat the command with `--run <id> --approve-gap <areaId>` using the IDs from the handoff. The CLI resamples the evidence and generates a local `plan.md` for the selected area. It rejects changed evidence or incomplete discovery. The agent expands this plan with the documented acceptance criteria and implements only authorized work. After review and browser tests repeat the original command with `--run <id>` alone to compare observations. Changed requirements need reconciliation.

Discovery samples up to 100 documents (256 KB each), 100 claims, 300 source files (512 KB each, eight million characters combined) and five pages by default. Check limits before drawing conclusions. Narrow the project or notes folder when necessary. No findings outside this sample are implied.

## Test a running application

Start a trusted development server with synthetic data. Run these commands from the built checkout, replacing the port with the application's port. Use only a server whose local GET routes are safe to visit.

```sh
node dist/cli.js scan --url http://127.0.0.1:5173/
node dist/cli.js test --url http://127.0.0.1:5173/ --mode ultra --max-pages 5
node dist/cli.js report --run <UUID>
```

For an installed package, replace `node dist/cli.js` with `npx --no-install ultra-qa`. A URL scan loads the application in Chromium and executes its JavaScript. The inventory comes from the rendered DOM. It can find controls mounted by React, Vue or other client code without framework configuration. The automatic plan follows visible local links and exercises focus, reversible checkbox and select changes, disclosure controls, tabs, native field constraints and fragment navigation. API observations summarize GET response status using hashed paths. No per-project test files are needed.

Discovery follows up to five pages by default (1–20 with --max-pages). It samples the desktop DOM first and reuses the plan for narrow and replay rounds. Canvas pages use a single browser worker. A flow is a page and check category. The denominator measures the discovered plan. An accessible menu or canvas does not establish gameplay coverage. Native validation checks use detached field copies. Hash route checks verify navigation and mounted content. Business outcomes, authentication, late-loaded content and data correctness require additional assertions.

Use HTTP on localhost, 127.0.0.1 or [::1] with an explicit non-default port and a simple public path. Keep query parameters, credentials and fragments out of the start URL. The runtime restricts browser requests to same-origin GET, excludes redirects and WebSockets, blocks service workers and caps requests at 150 per context. Some development servers depend on those features. Inspect blocked evidence and limits before interpreting failures. Use the static adapter or a dedicated local build for offline checks.

## Automatic static discovery

For a trusted static site, point the mapper at its public directory. No test files or QA config are needed.

```sh
node dist/cli.js scan --project ../site/dist
node dist/cli.js test --auto --project ../site/dist --mode ultra --workers 3
node dist/cli.js report --run <UUID>
```

Automatic reports go under the caller's working directory. Configured runs use the target directory. Without a configuration, test defaults to automatic discovery. With a configuration, use --auto to bypass suite execution.

The mapper parses HTML for scripts, images, local links, forms and controls. IDs are relative to the project. It skips hidden paths, links, common test and dependency folders. Limits are six nested levels, 5,000 entries, 50 pages, 2 MB per HTML file and 10 MB of HTML overall. Each page gets a render check plus navigation and controls when detected. Each task counts as one flow per round.

The scheduler prioritizes pages with more controls, forms, links and scripts. A score below 4 selects one worker, 4–11 selects two, and 12 or more selects three, capped by available CPUs, task count and --workers. Workers run isolated browser contexts. Standard checks desktop rendering, local resources, anchors, focus, selects and checkboxes. Ultra adds a narrow viewport with a horizontal overflow check and a fresh desktop replay. These checks cannot establish business correctness, device support or independent review.

Only use reviewed public files. The browser runs offline with local requests intercepted, service workers blocked and WebSockets closed. External resources or unsupported assets can cause incomplete results. No form submission is attempted. Dynamic routes, backend APIs and script-generated controls without static counterparts require separate coverage. Limits per task include 100 links and 30 controls.

## Codex-assisted planning

Run `node dist/cli.js test --auto --agents codex --workers 3 --project ../site/dist --mode ultra` to opt in. This requires an authenticated Codex CLI on PATH and consumes Codex usage. Browser-only execution remains the default.

The scheduler distributes eligible flows among up to three ephemeral, read-only Codex sessions. Each planner receives hashed page IDs, role names, numeric feature counts, risk weights and available checks. The CLI launches from temporary directories with user configuration ignored. It accepts one or two distinct catalog checks per assigned flow. A failed or invalid plan leaves baseline browser checks enabled and marks the run incomplete. Each session has a 90-second deadline within the automatic run's five-minute budget.

Chromium executes the selected checks in each round. The catalog covers page title, heading visibility, internal anchor targets, control label hints, keyboard range changes and immediate BRL price updates for labeled checkbox add-ons. The price check expects a single live total and records amounts in cents for up to ten checkboxes. Delayed updates, discounts and alternative pricing models require manual interpretation. Read the agents array for assignments and stage evidence for observed results. The third round replays the same plan.

## Generated scenarios and evidence review

In automatic agent-assisted runs, planners can also design up to two ordered scenarios per eligible flow. Pages with two or more checkboxes and a live region qualify. Each scenario combines two to five different checkbox indices, optionally after changing a select. Indices are zero-based in DOM order. A select index of -1 keeps the defaults. The browser checks the running sum of labeled BRL increments and restores the original state. These scenarios assume immediate additive pricing. The agent supplies indices only. Unsupported markup can yield skipped checks.

Ultra mode with `--agents codex` or `--agents claude` starts one additional ephemeral session after browser execution. It receives aggregate status, overall score and indexed observations including round, category, outcome and numeric prices. It reviews consistency and cites evidence from the run. A challenge or unavailable review prevents a passing result. A failed test retains precedence. This is a separate evidence review using the selected provider. The reviewer has no independent browser observation. The review accepts up to 500 observations and uses at most 90 seconds of the remaining automatic budget.

### Reading scores

JSON includes per-round and aggregate criteria, counts and evidence IDs. Each score is ten times the passing fraction, rounded down to one decimal. Skipped, blocked and absent checks leave their category unrated. The overall score uses the lowest measured category on complete runs. A 10 applies only to measured checks. Replays count as observations and can repeat the same issue. Confidence is limited even with repeated observations, low for a single or incomplete measurement and absent with no measurements.

Configured suites can add domain criteria with `"criteriaByFlow": {"signup": "onboarding"}` in ultra-qa.config.json. Map declared flows to lowercase IDs of up to 64 letters, digits or hyphens starting with a letter. Multiple flows may share a criterion. Unassigned evidence stays under `configured`. Automatic runs use built-in categories.

## Visual QA

Run `node dist/cli.js test --auto --project ../site/dist --visual local` to save PNG evidence alongside the run report. Visual mode defaults to Ultra. The functional round captures 1280×800 and the edge round captures 375×812. Explicit Standard mode captures only the wider viewport. The CLI captures the initial viewport of up to three pages in scheduler order. Larger sites are flagged as partially covered. Browser resizing simulates viewport widths, with no physical device coverage.

Local checks measure document width and horizontal clipping of visible headings, links, labels and buttons with hidden or clipped overflow. The latter uses a two-pixel tolerance and excludes ellipsized text. Coordinates are viewport pixels. A measured failure affects the layout score and exit status. Inspect the linked images for intentional cropping and animation effects.

Use `--visual codex` or `--visual claude` only for images approved for sharing with the selected provider. It sends the captures to an additional ephemeral session for a subjective review of hierarchy, readability, visible usability, identity and responsiveness. Generic appearance uses a percentage describing styling and conveys no authorship information. Each assessment cites files, confidence, a visible observation and a recommendation. Responsive ratings require paired widths from the same page. Visual opinions are advisory and kept outside the measured score. Missing review data prevents a passing status. This flag works independently of `--agents`.

See the [privacy guidance](../SECURITY.md) before capturing real data.

## Improvement Loop · 0.3

Use a trusted static HTML directory. Run from the same working directory for every step. A baseline audit of the site produces a JSON state on stdout and writes a comparison with screenshots in `.ultra-qa/runs/<UUID>/comparison.md`.

```sh
node dist/cli.js improve --project ./site --target 9 --iterations 3 --timeout-ms 300000
node dist/cli.js resume --project ./site --run <UUID> --preview
node dist/cli.js resume --project ./site --run <UUID> --apply
```

Use the UUID from the baseline response. Resume a plan only when its status is AWAITING_APPROVAL. Review candidate.css and comparison.md before applying PREVIEW_READY. You can also run improve with --preview directly, or --apply when you have approved writing the target. Each resume needs a fresh action flag. A completed or rejected run is terminal.

The loop uses local Chromium and the automatic Ultra checks. It prioritizes containers wider than the viewport and clipped labels or headings, then tests a CSS change in memory. A proposal must resolve a measured failure while preserving prior passing checks and coverage. The comparison also checks overflow, clipped element count and new single-letter heading wraps. The browser runs the entire suite again before approval. Only --apply can replace the source, with an original.html.bak backup in the run directory and a check for edits since the checkpoint. The verified CSS is embedded in one UTF-8 HTML page per run. Use a source directory you control. Generated build output can be overwritten by a later build.

The default budget is three proposals, two workers and five minutes of active time. The iteration limit covers proposal tests. Baseline and confirmation runs count against time. Limits support 1–10 proposals, 1–3 browser workers, up to 30 minutes and a target above 0 through 10. Every measured criterion must meet the target and all checks must pass. Current pass-ratio scoring therefore requires a clean run even at a lower threshold. Unrated criteria stay outside the target. Planning and preview use local screenshots and no Codex sessions.

Checkpoints persist after the baseline and each completed proposal. Resume reuses saved attempts and limits. An interrupted in-flight proposal can run again. Resume requires the same working directory, target directory and unchanged HTML. Restart with a new audit if dependent assets change. A separate invocation after apply can verify the installed page with `test --auto --visual local --project ./site`.

| Outcome | Meaning |
|---|---|
| AWAITING_APPROVAL | Audit found actionable layout defects. Choose preview or apply. |
| PREVIEW_READY | A verified candidate is available locally. |
| TARGET_REACHED | Confirmation passed. Check applied to see whether a write occurred. |
| REGRESSION / UNCONFIRMED | A proposal broke an existing check or failed confirmation. |
| NO_SAFE_REPAIR / STAGNATED | No eligible change remains. |
| BLOCKED / BUDGET_EXHAUSTED | Incomplete evidence or a resource limit stopped the run. |

An exit code of 0 also covers a successful planning or preview operation. Check the JSON status before treating it as an approval. Other outcomes return 1 for an outstanding failed run or 2 for operational limitations. Configured suites, Codex-generated scenarios and subjective visual ratings are outside this repair loop.

## Install in another project

Run `npm pack` here. In a trusted project, run `npm install --prefix . -D /path/to/ultra-tester-qa-0.7.0.tgz @playwright/test@1.66.0`, install Chromium as above and use `npx --no-install ultra-qa` in place of `node dist/cli.js`. Keep the test package version aligned so the runner and suites use one Playwright instance.

Use [the example configuration](../example/ultra-qa.config.json) as a template. Version 1 takes a platform of `chromium-desktop`, an array of unique flow IDs, separate project-relative spec files under `suites` and optional `timeoutMs` (1–3600000, default 300000). Use a unique title per round such as `signup/confirmation` in `test()`. Each segment starts with a lowercase letter, then lowercase letters, digits or hyphens, up to 64 characters. Use ordinary pass/fail assertions. Expected failures, skips and missing mappings prevent approval. The CLI supplies its own runner configuration, with one worker and zero retries. Start any required local server separately.

- `doctor` probes the bundled Playwright dependency and launches Chromium.
- `scan --project DIR` reads npm script names, static HTML and configured flow/suite metadata. Use `scan --url URL` for rendered routes.
- `test --project DIR --mode standard` runs functional checks by default. Ultra adds edge and verification suites. A separate spec file establishes provenance only. Independent review remains unverified.
- `report --project DIR --run UUID --format json` reads the local record. Markdown is the default format. Project defaults to the current directory.

Test exits with 0 for PASSED, 1 for observed failures, or 2 for incomplete coverage, budget exhaustion, blocked execution or invalid input. A failure takes precedence over an exhausted budget. Inspect `expired`, stage limitations and evidence for detail. A tested pair has at least one passing or failing case. This measures declared flow coverage. A failed assertion needs investigation before assigning a product defect.

Reports live under `.ultra-qa/runs/<UUID>/`. Evidence keys combine round, flow and case. Use the run ID to distinguish observations. The runner caps JSON at 16 MiB per round. Resume currently applies to improvement checkpoints. Native device testing is future work.

## Codex

Open this checkout in Codex after building and invoke `$ultra-tester-qa test the trusted bundled example in ultra mode`. To use the skill elsewhere copy the repository's `.agents/skills/ultra-tester-qa` folder into the same location in your trusted project. The skill uses the local CLI. No API key is required by the CLI itself.

See [benchmark results](../bench/RESULTS.md), [contributing](../CONTRIBUTING.md) and [security](../SECURITY.md).

## API contracts

Start a trusted local service with a public, side-effect-free GET route. Run this command in a writable directory, changing the port for each service.

~~~sh
ultra-qa api --url http://127.0.0.1:3000/api/user --require user.id:number --require user.name:string
~~~

Repeat --require for 1–64 unique dot paths. Use names with letters, digits, underscores or hyphens and zero-based array indices (items.0.id). Types are string, number, boolean, array, object and null. Extra properties are allowed. A match establishes presence and type only.

- Exit 0 PASSED requires HTTP 200 and matching UTF-8 JSON (application/json or application/*+json).
- Exit 1 FAILED covers missing or mistyped fields, malformed JSON, unexpected media types and other unexpected HTTP statuses.
- Exit 2 BLOCKED covers redirects, 401/403/407/408/429/503, transport failures, a five-second deadline, unsupported content encodings and responses over 1 MiB. Invalid arguments also exit 2 before a run starts.

Use plain HTTP on 127.0.0.1, localhost (mapped to IPv4) or [::1] with an explicit non-default port. Paths support letters, digits, underscores, slashes and hyphens. Credentials, query strings and fragments are rejected. The client sends one GET without cookies or authentication and never follows redirects.

Read .ultra-qa/runs/ID/report.json or run ultra-qa report --run ID. Field positions start at 1 in command order. For example, missing [2] means user.name is absent above. Keep your contract alongside your project for reproduction. Reports omit the URL, field names, headers and payload.

For contributors, node --test test/api.test.mjs after npm run build exercises disposable Node.js and Python 3 servers. Install Python 3 for the test suite. CLI users only need Node.js for this command.

[Português brasileiro](README.pt-BR.md) · [CLI guide](docs/guide.md) · [Examples](docs/gallery/README.md) · [Roadmap](ROADMAP.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/art/dark.png">
  <img src="docs/art/light.png" width="100%" alt="Ultra Tester QA">
</picture>

[![QA](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/actions/workflows/ci.yml/badge.svg)](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA)](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/latest)
[![License](https://img.shields.io/github/license/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-24-387e39)](package.json)
[![Playwright](https://img.shields.io/github/package-json/dependency-version/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/@playwright/test?label=Playwright)](package.json)

# Ultra Tester QA

Run browser checks against a local web app even when it has no test suite. Inspect failures, blocked checks and the evidence behind each result. Use the CLI on its own, with Codex or with Claude Code (experimental).

**[Installation, configuration and recommended workflow](docs/setup.md)** · [Codex](docs/setup.md#codex) · [Claude Code](docs/setup.md#claude-code)

## New in v0.7.0

Check a trusted local JSON endpoint with a read-only GET. The same contract works across Node.js and Python. Reports distinguish missing fields, wrong types and blocked requests. [API guide](docs/guide.md#api-contracts)

~~~sh
ultra-qa api --url http://127.0.0.1:3000/api/user --require user.id:number --require user.name:string
~~~

## v0.6.0

Ten skills for Codex and Claude Code. The scoped repair loop uses an approved preview, independent review, and browser retests that verify persistence after a server restart with the bundled Node adapter. [Plugin setup and execution evidence](docs/v0.6-development.md)

## Marketplace audit

The [sample requirements](demo/notes/Marketplace.md) say sellers can edit and publish products. Ultra Tester QA opened the catalogue in Chromium and found **two gaps**.

[![Edit item was disabled and Publish was missing. After the fix, the seller saved a new title and published the item.](docs/gallery/seller-audit.svg)](docs/gallery/README.md#3-documentation-audit)

After simulated approval, Ultra Tester QA generated a [repair plan](docs/gallery/plan.md). The demo script applied a [fix written for the example](demo/seller.js). A Playwright test confirmed that the new title and published status survived a page reload.

[Watch the demo](docs/gallery/README.md#3-documentation-audit) · [Read the results](docs/gallery/runs.md) · [Run it locally](docs/gallery/README.md)

## Why Ultra Tester QA?

A green build can coexist with a missing button. A visible button can still lose a user's changes. The CLI records what the browser observed so reviewers can tell which claims still need a test.

## Features

| Capability | Status | What you can verify |
|---|---|---|
| Automatic discovery | Available | Rendered controls, links, focus and layout on sampled pages |
| Standard and Ultra runs | Available | Functional checks, plus edge cases and a fresh replay in Ultra |
| Configured suites | Available | Project-specific Playwright assertions and criteria |
| Codex integration | Optional | Planning, evidence review and a local skill |
| Claude Code integration | Experimental · v0.5.0 | Native skill, planning, visual and evidence reviews |
| Documentation audit | Experimental | Compare Markdown claims with source hints and rendered controls |
| Layout repair | Limited | Preview and retest CSS changes on static HTML with owner approval |

## Installation and recommended workflow

**For your own project**, follow the [v0.7.0 setup guide](docs/setup.md) to verify the package, install the skills and configure permissions. Start with Standard, repeat in Ultra with local screenshots and review proposed changes before applying them.

| Assistant | Example prompt |
|---|---|
| [Codex](docs/setup.md#codex) | `$ultra-tester-qa test ./site in Ultra with local screenshots. No edits.` |
| [Claude Code](docs/setup.md#claude-code) | `/ultra-tester-qa test ./site in Ultra with local screenshots. No edits.` |

## Quick start

Use Node.js 24 and npm on Windows or Linux. macOS support is experimental. For an existing project, see [install from a release](docs/guide.md#install-a-release).

```sh
git clone https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA.git
cd Ultra-Tester-QA
npm ci
npm run build
npx --no-install playwright install chromium --only-shell
node dist/cli.js doctor
node dist/cli.js test --project example --mode ultra
```

Expect `PASSED` and three tested flow-round pairs. For a trusted local development server with safe GET routes, substitute its port below.

```sh
node dist/cli.js test --url http://127.0.0.1:5173/ --mode ultra
```

## How it works

```mermaid
flowchart TD
    A[Local URL or HTML] --> B[Project Mapper]
    B --> C[Adaptive Orchestrator]
    C --> D[Chromium checks]
    E[Configured Playwright suites] --> D
    D --> F[JSON and Markdown evidence]
    G[Notes and source] --> H[Documentation audit]
    H --> I[Role and outcome review]
    F --> I
```

Reports live in `.ultra-qa/runs/<id>/` under the caller directory for automatic checks and the target directory for configured suites. Exit 1 signals an observed failure. Exit 2 signals missing coverage or an operational problem.

## Documentation audit

Use `audit --project DIR --vault NOTES --focus marketplace --url URL` with an authorized notes folder. The tool prioritizes relevant Markdown, Obsidian links and Graphify hints. The agent verifies the intended role and outcome before requesting owner approval. [Workflow and limitations](docs/guide.md#check-documentation-against-a-running-project-experimental)

## Real examples

Run `npm run demo` from this checkout to reproduce [six demonstrations](docs/gallery/README.md), including a missed requirement caused by the label “Edit draft”. The demo simulates approval in an isolated fixture. The supplied reference patch implements the missing controls.

### Wisp Leap · Before and after

Watch two attempts side by side. The first misses the gate. The second collects all three stars and reaches the goal.

[![The same launch in the prototype and the illustrated game. Select to watch.](docs/gallery/wisp-leap.png)](https://raw.githubusercontent.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/main/docs/gallery/wisp-leap.mp4)

**[Watch the comparison · 10 seconds · MP4](https://raw.githubusercontent.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/main/docs/gallery/wisp-leap.mp4)**

The coding agent redrew the scenery and animated the character. Both versions passed all three rounds of page checks in Ultra Tester QA v0.5.0. The improvement loop found no CSS changes to apply. A separate recording script replayed identical mouse inputs and confirmed matching trajectories and scores across all 300 frames.

## Benchmarks

Run `npm run benchmark`. In the [controlled form benchmark](bench/RESULTS.md), Standard detected one missing confirmation. Ultra reproduced the same defect by keyboard. This measures one fixture.

## Claude Code and Codex

After building the project, start Claude Code and enter `/ultra-tester-qa test the trusted bundled example in ultra mode`. The [Claude Code guide](docs/claude-code.md) covers installation, opt-in model use and real comparison runs.

Open the built checkout in Codex and ask `$ultra-tester-qa test the trusted bundled example in ultra mode`. To use the [skill](.agents/skills/ultra-tester-qa/SKILL.md) elsewhere, copy its directory into the project's `.agents/skills/` and install the CLI there. [Planning and review](docs/guide.md#codex-assisted-planning)

## Roadmap

[Explore the milestones](ROADMAP.md). The next milestone expands API and service coverage. Antigravity and OpenCode are planned for **v1.0.0**.

## Contributing

[Start with a documentation issue](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/2) or [report a reproducible bug](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/new/choose). Read the [contribution guide](CONTRIBUTING.md).

## Security and privacy

Use trusted local apps, disposable data and reviewed suites. Page scripts and test files execute code. Keep reports private until redacted. Agent-assisted modes can send evidence to the selected provider. [Security guidance](SECURITY.md)

## License

[MIT](LICENSE) · Independent open-source project.

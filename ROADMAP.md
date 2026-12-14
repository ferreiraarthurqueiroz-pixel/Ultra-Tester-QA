# Public roadmap

[Milestones](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestones) · [Open issues](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues) · [Contribute](CONTRIBUTING.md)

Versions express priorities. They carry no promised delivery dates. A milestone closes when its acceptance criteria are demonstrated in reproducible runs and its limitations are documented.

| Version | Priority and intended outcome | Acceptance evidence |
|---|---|---|
| [v0.4.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/tag/v0.4.0) · Released | Browser discovery, reports and optional Codex support | [Distribution and CI](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/actions/runs/49323563494) |
| [v0.5.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/1) · Next | **Full Claude Code support alongside Codex** and more reliable documentation audits | [Claude Code parity checks](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/9), [quoted label regression](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/1) and [role examples](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/2) |
| [v0.6.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/2) · Planned | Multi-step flows and application state | [Detect a lost edit after reload](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/3) |
| [v0.7.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/3) · Planned | Broader runtime, API and service support | [Exercise the same read-only contract on two runtimes](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/4) |
| [v0.8.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/4) · Planned | Orchestration and independent review | [Reproduce and reconcile conflicting browser observations](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/5) |
| [v0.9.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/5) · Planned | History, reports and regressions | [Distinguish removed checks from fixes](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/6) |
| [v1.0.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/6) · Target | Production stability, compatibility and **Antigravity and OpenCode support** | [Verify compatibility across all four harnesses](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/7) and [qualify supported platforms](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/8) |

### What full Claude Code support means

Claude Code is the next integration priority. The v0.5.0 target covers installation, discovery, planning, specialist delegation, Standard and Ultra runs, documentation audits, visual checks, owner approvals, repair previews, evidence review and retesting. The milestone requires a clean installation and passing evidence from real Claude Code sessions on both working and broken examples.

## Current limits

- Codex is the only integrated agent harness today. Browser-only runs work independently.
- The experimental audit can mistake a quoted label for a planning marker. A visible control still needs an outcome check.
- Automatic checks sample public local paths. Login, transactions, gameplay and native devices need additional coverage.
- The CSS improvement loop targets static HTML. Human authorization is required before modifying a real project.
- Windows and Linux are release targets. macOS remains experimental while hosted capacity and compatibility are evaluated.
- The full evidence and counterexamples are in the [gallery](docs/gallery/README.md).

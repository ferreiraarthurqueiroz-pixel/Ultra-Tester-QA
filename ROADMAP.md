# Public roadmap

[Milestones](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestones) · [Open issues](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues) · [Contribute](CONTRIBUTING.md)

Versions express priorities. They carry no promised delivery dates. A milestone closes when its acceptance criteria are demonstrated in reproducible runs and its limitations are documented.

| Version | Priority and intended outcome | Acceptance evidence |
|---|---|---|
| [v0.4.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/tag/v0.4.0) · Released | Browser discovery, reports and optional Codex support | [Distribution and CI](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/actions/runs/49323563494) |
| [v0.5.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/tag/v0.5.0) · Released | **Experimental Claude Code support alongside Codex** and more reliable documentation audits | [Claude Code parity checks](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/9), [quoted label regression](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/1) and [role examples](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/2) |
| [v0.6.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/tag/v0.6.0) · Released | Ten skills, multi-step journeys, and scoped application-state repair | [Detect a lost edit after reload](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/3) |
| [v0.7.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/3) · Released | Broader runtime, API and service support | [Exercise the same read-only contract on two runtimes](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/4) |
| [v0.8.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/4) · Next | Orchestration and independent review | [Reproduce and reconcile conflicting browser observations](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/5) |
| [v0.9.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/5) · Planned | History, reports and regressions | [Distinguish removed checks from fixes](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/6) |
| [v1.0.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/6) · Target | Production stability, compatibility and **Antigravity and OpenCode support** | [Verify compatibility across all four harnesses](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/7) and [qualify supported platforms](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/8) |

### What full Claude Code support means

The [parity milestone](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/milestone/1) remains open for verification across environments. It covers installation, discovery, planning, specialist delegation, Standard and Ultra runs, documentation audits, visual checks, owner approvals, repair previews, evidence review and retesting. The milestone requires a clean installation and passing evidence from real Claude Code sessions on both working and broken examples.

## Current limits

- v0.5.0 includes [experimental Claude Code support](docs/claude-code.md). Browser-only runs work independently.
- v0.5.0 handles quoted control labels such as “Edit draft”. Ambiguous prose still requires review. A visible control still needs an outcome check.
- Automatic checks sample public local paths. Login, transactions, gameplay and native devices need additional coverage.
- The CSS improvement loop targets static HTML. Human authorization is required before modifying a real project.
- Windows and Linux are release targets. macOS remains experimental while hosted capacity and compatibility are evaluated.
- The full evidence and counterexamples are in the [gallery](docs/gallery/README.md).

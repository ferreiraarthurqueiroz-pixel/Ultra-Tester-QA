# Contributing

Use Node 24, npm ci and the browser installation in the quickstart. Run npm run lint, npm run typecheck, npm test, npm run benchmark and npm pack. Include a minimal reproduction and the expected and observed result in a PR. Keep example inputs synthetic and reports local.

The CLI owns persistence and exit codes. Project inspection validates the inventory. The executor isolates runner output and the results module normalizes evidence and renders coverage. Include both a positive and a negative case when changing runner behavior.

## Pick a task

Check the [roadmap](ROADMAP.md) and [good first issues](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22). Comment on an issue with your proposed approach before starting a broad change. Include the issue number in a focused pull request. Use `bug` for reproducible failures, `testing` for coverage, `enhancement` for new capabilities and `documentation` for guides.

## Reproduce and review

1. Run `npm ci`, `npm run build` and `npx --no-install playwright install chromium --only-shell`.
2. Run `npm run demo` to replay the [gallery](docs/gallery/README.md) without replacing published evidence. The deliberate failures are checked by the runner.
3. Describe expected behavior, observed behavior and remaining uncertainty. Include the OS, runtime and exact command. For an audit, distinguish a missing control, a blocked role and an unverified outcome.
4. Keep the English and Brazilian Portuguese quick starts aligned. Only regenerate gallery media when the demonstrated behavior changes. Inspect every screenshot and JSON field before staging.
5. Run the checks above and review the GitHub Actions matrix. Record infrastructure failures separately from test failures. Follow [SECURITY.md](SECURITY.md) when reporting sensitive findings.

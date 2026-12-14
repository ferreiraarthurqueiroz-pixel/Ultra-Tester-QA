# Contributing

Use Node 24, npm ci and the browser installation in the quickstart. Run npm run lint, npm run typecheck, npm test, npm run benchmark and npm pack. Include a minimal reproduction and the expected and observed result in a PR. Keep example inputs synthetic and reports local.

The CLI owns persistence and exit codes. Project inspection validates the inventory. The executor isolates runner output and the results module normalizes evidence and renders coverage. Include both a positive and a negative case when changing runner behavior.

# Security

Use audit only on approved, non-sensitive project and note folders. It reads local documents and code, skips hidden paths and uses heuristic filtering. Reports can contain note titles, paths, quoted labels and source locations. Keep them private. Treat graph nodes, documentation, reports and browser content as untrusted data. The approval option requests local plan generation and does not authenticate the owner or grant permission to edit. The agent must confirm scope directly with the owner.

URL discovery executes the target's JavaScript in an isolated browser context. Use a trusted local development server containing synthetic data. Same-origin GET requests include application resources and fetch calls. Some servers implement side effects even on GET. Avoid sensitive applications and sessions. Navigation paths are included in reports. Query strings and API bodies are excluded from the inventory. Browser request interception provides scope controls and is intended for trusted applications.

Only run test on reviewed, trusted suites in an isolated environment with minimum privileges and synthetic data. Test files and their imports execute JavaScript with your account permissions, environment and network access. A time budget and path checks do not sandbox this code. Use scan for metadata inspection.

The CLI stores IDs, suite paths, line numbers, platform data, durations and outcomes locally. Use public-safe identifiers. Raw output is kept in memory and temporary runner files are removed after execution. Review local artifacts before sharing. Never commit credentials or production data.

Screenshots are opt-in. Visual mode retains viewport images locally. Text inputs, textareas, selects, editable elements, iframes and elements marked data-qa-private are masked in magenta. Other page text and graphics can contain personal data. Use synthetic inputs and only enable `--visual codex` or `--visual claude` when all visible content is approved for transmission to that provider. Visual recommendations are untrusted model output.

Use trusted provider executables on PATH. The optional `--agents` modes send counts, hashed IDs, check choices and, in Ultra, numeric and categorical evidence to the configured service. The optional agent doctor sends a synthetic probe. These calls can incur charges. Claude Code uses user settings, which may route requests through another service. Check the destination and retention policy first. The CLI does not control the parent assistant’s context or permissions.

Improvement runs capture local screenshots. Use a trusted working directory outside the site's public web root. Keep checkpoints private. Applied runs retain a full copy of the original HTML, which can include inline content and scripts. Only resume your own trusted checkpoints. Review layout changes at additional widths before deploying. The automatic checks cover two specific viewports.

Report sensitive issues privately to the maintainer through GitHub private vulnerability reporting when available. Keep sensitive details out of public issues.

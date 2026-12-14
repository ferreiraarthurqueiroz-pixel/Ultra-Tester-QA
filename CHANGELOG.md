# Ultra Tester QA v0.4.0

First public release for Node.js 24 and desktop Chromium.

Windows and Linux passed the release checks. macOS remains experimental because GitHub could not allocate a runner for either of the first two builds.

- Discover pages and plan checks from a trusted local web app or static HTML directory.
- Run functional, edge and verification rounds in Ultra mode. Inspect evidence IDs, coverage and untested flows in JSON and Markdown.
- Group configured Playwright flows by project-specific criteria.
- Use the optional Codex skill for planning and evidence review.
- Compare Markdown, Obsidian notes and Graphify hints with code and rendered controls in the experimental audit.

Download the npm archive and verify its SHA-256 digest against SHA256SUMS. See the README for installation and a reproducible sample.

## Scope and limitations

Use trusted local targets with synthetic data. Automatic coverage is limited to discovered checks. Authentication, business outcomes and gameplay need additional verification. A rendered control alone cannot establish that a transaction succeeded. The isolated runtime blocks redirects, service workers and WebSockets. A local Trace Viewer trial returned HTTP 200 but failed content and viewport checks. Its cause remains unresolved.

The audit produces evidence and optional plans. Changes to a target require owner authorization. Other agent harnesses are outside this release.

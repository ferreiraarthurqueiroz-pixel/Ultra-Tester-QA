# Ultra Tester QA v0.5.0

Claude Code joins Codex as an optional QA assistant. Browser-only testing remains the default.

## What's new

- Start a guided session with the bundled `/ultra-tester-qa` Claude Code skill.
- Use `doctor --agents claude` to check connectivity. Select `--agents claude` for automatic planning and independent evidence review in Ultra mode.
- Opt in separately to screenshot review with `--visual claude`. Use `--visual local` to keep captures local.
- Validate both providers' responses against shared schemas and report unavailable reviews as incomplete.
- Audit quoted button names such as “Edit draft” without treating the label as a planning marker.

## Verification and limits

Both real CLIs detected an incorrect combined price and passed the corrected example. See the [comparison and reproduction steps](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/blob/v0.5.0/docs/claude-code.md). Claude Code support is experimental. The live comparison used a local model router on Windows. Other providers and environments may behave differently. Model calls may incur charges.

Use trusted local projects and synthetic data. Confirm permissions before sending screenshots or applying repairs. macOS remains experimental.

## Install

Download `ultra-tester-qa-0.5.0.tgz` and verify it against `SHA256SUMS`. Follow the [installation guide](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/blob/v0.5.0/docs/guide.md#install-a-release) for Node.js 24 and Chromium.

[Previous release · v0.4.0](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/tag/v0.4.0)

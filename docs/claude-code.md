# Claude Code

For the v0.6.0 plugin, see [installing the ten skills](v0.6-development.md). The agent-assisted benchmark in this guide was recorded on v0.5.0.

Use the local skill to guide a QA session or select Claude Code as the CLI planner. The CLI always runs the actual browser checks. A planner can choose catalog checks and checkbox sequences. Only recorded browser evidence counts toward measured coverage.

## Set up and remove

Use a trusted checkout with Node.js 24, Chromium and an authenticated `claude` executable on PATH. Start in the repository root after `npm ci`, `npm run build` and `npx --no-install playwright install chromium --only-shell`. Check `claude --version`. The [project skill](../.claude/skills/ultra-tester-qa/SKILL.md) lives in the [Claude Code project skills directory](https://code.claude.com/docs/en/skills). Start a new session in this directory and enter

```text
/ultra-tester-qa Run doctor, scan the trusted bundled example and test it in Ultra mode. Report the run ID and coverage. No edits.
```

Expect three passing signup flow-round pairs. Cross-check the ID with `node dist/cli.js report --project example --run UUID`. Replace UUID with the reported ID. A skill invocation can send context and command output to the parent assistant. Use synthetic data and review tool permissions.

For another trusted project, run `npm pack` in the checkout. In the target directory with its own package.json, install the local archive with `npm install --prefix . -D /path/to/ultra-tester-qa-0.6.0.tgz`. Copy only `node_modules/ultra-tester-qa/.claude/skills/ultra-tester-qa` to `.claude/skills/ultra-tester-qa` after checking for local customizations. Use the project's local `ultra-qa` binary. No global skill or permission changes are needed. To remove the integration, remove only your copied skill, restart Claude Code and run `npm uninstall --prefix . ultra-tester-qa` if the project no longer needs the CLI. Reports remain local.

### Windows troubleshooting

If a Bash tool call reports `EPERM` while creating its temporary directory, confirm that the current user can write there. In the Windows validation session, starting Claude Code with `TEMP`, `TMP` and `CLAUDE_CODE_TMPDIR` pointing to a fresh writable directory under the ignored `.ultra-qa` folder resolved the error. Use process-local settings and keep this directory outside the served site. Confirm the run ID against the saved report even when the assistant exits successfully.

## Opt in to model calls

The following commands use the configured provider and may consume quota. The probe sends a short synthetic JSON request. Without the flag, doctor only checks Chromium. For a custom model, set `ULTRA_QA_CLAUDE_MODEL` to an available model identifier in the calling environment. Otherwise the CLI uses the Claude Code default.

```sh
node dist/cli.js doctor --agents claude
node dist/cli.js test --auto --project example --agents claude --workers 1 --mode standard
node dist/cli.js test --auto --project example --agents claude --workers 2 --mode ultra --visual local
```

Use `--url http://127.0.0.1:5173/` instead of `--project example` for a trusted local development server. Use `--visual claude` only after approving the visible content for transmission. It sends masked PNGs and viewport metadata to a separate session. The adapter caps each image at 5 MB and the batch at 18 MB. Text planning alone never attaches screenshots. Configured Playwright suites run directly without provider flags. Adding `--auto` selects discovery instead of the configured suite.

The [noninteractive CLI](https://code.claude.com/docs/en/cli-reference) runs in a temporary directory with user settings, no tools, no slash commands, hooks disabled, an empty strict MCP configuration and session persistence disabled. User settings can route requests to a third party. Review [privacy and trust boundaries](../SECURITY.md) first. The adapter validates the final JSON against the same schema and evidence rules as Codex. A blocked planner, unavailable review or missing visual result prevents a pass. Browser failures keep exit 1. Incomplete runs exit 2. No automatic provider switch occurs.

## Reproduce the comparison

After building, run each authorized command separately. The first two send synthetic screenshots, feature counts and numeric evidence. The third runs the native skill with narrowly scoped Bash commands against a disposable site. They are opt-in and excluded from ordinary tests.

```sh
npm run benchmark:provider -- claude
npm run benchmark:provider -- codex
npm run benchmark:skill
```

On Windows with Node 24.19.0, Chromium 160 and Claude Code 2.1.347 connected through a local model router, the two real CLIs produced these results. This exercise does not certify a particular upstream model or account. Run IDs below identify local reports, which are excluded from Git.

| Case | Claude Code | Codex |
| --- | --- | --- |
| Ultra, two planners, three rounds | 6/6 tested, failed | 6/6 tested, failed |
| Two add-ons, small and large | R$ 21 vs 22 and 31 vs 32 | R$ 21 vs 22 and 31 vs 32 |
| Independent review | Cited failed scenarios | Cited failed scenarios |
| 1280 px and 375 px screenshots | Six ratings | Six ratings |
| Corrected Standard run, one planner | 2/2 passed | 2/2 passed |

- Claude Code runs `096ec778-05a0-4dc1-ac56-cc10659d4775` and `90d93fd2-0c65-46fd-8a6c-5d2cec5dca7c`.
- Codex runs `73562452-0147-4a70-b9ef-e1ba9f23c84f` and `5e733218-2b1f-47db-a969-d7456303f025`.

The native skill also ran the configured example (3/3). A separate session in an installation from the local archive produced a verified 3/3 report, `7626c459-507f-450e-a523-548351734e5e`. In another session it executed five scoped commands, observed a disabled “Edit draft” control, detected the narrow viewport failure and created a preview. The original HTML remained unchanged. The fixture authorized preview only.

Scores and scenario order may differ. The benchmark checks the measured price delta, restoration, coverage, evidence references and ratings. The benchmark script supplies the corrected page. An agent never receives permission to edit a real project through this benchmark.

## Role and approval checks

For a seller marketplace, record the documented role, route, control and required outcome. A disabled “Edit draft” in an anonymous view is inconclusive for sellers. With authorized synthetic data, repeat in a seller session, save a draft, reload and verify that another seller cannot edit it. Record the user role and before/after state without credentials. If access is missing, mark the result unverified. A visible button alone cannot establish persistence.

Subagents send evidence to the principal. Only the principal asks the owner to approve a scoped change. After explicit approval, repeat the audit with its original options and `--run UUID --approve-gap AREA_ID` to produce a plan. Re-audit changed inputs. For static CSS, use `improve --project DIR --preview` before requesting write access. After approval use `resume --project DIR --run UUID --apply`, review the backup and repeat the original checks. To undo a disposable experiment, verify no later edits would be lost, restore the saved original HTML and retest.

Run `npm test` for shared CLI regressions including stale approvals, backup restoration and unavailable providers. Run `npm run demo` for a synthetic seller workflow with simulated approval and retesting. These shared tests are distinct from a live assistant session.

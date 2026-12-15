---
name: ciclo-de-melhoria
description: Run bounded improvement loops for authorized layout or functional changes.
---

Capture a reproducible baseline and preserve the requirements and passing checks. For static layout use `improve --project DIR --preview` and read comparison.md. Apply via `resume` only after approval covered the proposed change. For a supported functional journey, run `repair` without approval to record the baseline. Request authorization for the named file, expected outcome and source sent to the selected provider. Use the returned run ID with `--approve`. Review the candidate and its evidence before applying it with `--apply` if explicitly authorized. Keep the original unchanged until application.

Reject regressions, stale inputs, removed criteria, blocked verification and unsupported reviewer claims. Use a fresh review call per candidate. Compare failure IDs, not just overall status. Stop at the configured attempt or time limit. Record each attempt, review, retest and remaining blocker.

For a server-backed draft journey, obtain authorization for every file listed in the contract. Verify the server restart, fresh browser context, disk read and UI outcome. Check approved changes using accepted.json and original-files.json. Report unsupported servers or data stores as blocked and keep live data outside the run.

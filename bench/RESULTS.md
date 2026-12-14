# Local benchmark · 0.4.0

Run `npm run build` and `npm run benchmark` after following the quickstart. The benchmark runs the HTML fixture once per combination on a single worker. The broken variant suppresses the output after valid submission. The expected failure set comes from the fixture behavior for each mode. Invalid email input should still be rejected in both variants.

Observed on Windows x64, Node 24.19.0, Playwright 1.66.0 and Chromium 160.0.8195.19.

| Variant | Mode | Tested flow-round pairs | Failed cases | Unexpected failures | Missed expected failures | Elapsed ms |
|---|---|---|---|---|---|---|
| Correct | Standard | 1/1 | None | 0 | 0 | 2122 |
| Correct | Ultra | 3/3 | None | 0 | 0 | 7519 |
| Broken | Standard | 1/1 | confirmation | 0 | 0 | 3650 |
| Broken | Ultra | 3/3 | confirmation, keyboard-submit | 0 | 0 | 10576 |

Both modes exposed the single seeded defect. Ultra also reproduced it with keyboard submission and exercised invalid input. These observations cover one local form, one browser and one run per variant. They cannot estimate general defect detection rates or timing stability.

---
name: descoberta-e-testes-automaticos
description: Discover a local running app or static pages and test them without an authored suite.
---

For a trusted HTTP loopback target with an explicit port, run `scan --url LOCAL --max-pages N` then `test --url LOCAL --mode standard`. Discovery executes page scripts. For files, use `scan --project DIR` then `test --project DIR --auto`. Use synthetic data and report discovery limits.

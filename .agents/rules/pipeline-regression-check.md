---
paths: "{.github/workflows/pipeline-bench.yml,packages/agent-*/**,packages/pipeline-bench/**,packages/brain-embedded/**,clients/**,api/src/application/runtime/**,agent-runtime/**,frontend/src/lib/brain/**,frontend/src/components/creation-canvas/bench/**,frontend/src/lib/browserRuntime/**,frontend/src/lib/canvas*.ts,api/scripts/**,packages/device-auth/**}"
---
The paths above mirror the `push.paths` filter in `.github/workflows/pipeline-bench.yml`; keep them in sync.

After each change to the agent pipeline or runtime, run the regression gate from the `Builderforce.ai` repository root before calling the change done.
`pnpm --dir packages/pipeline-bench bench --mode replay --runs 5` (no `--update-baseline`).

Report per-surface stage p50/p95 against the applicable `p50Ms` budget in `packages/pipeline-bench/baseline.json` (that value already includes the headroom; do not apply it again). Multiply the budget by the machine factor in the bench report first; it is 1 when the report says "not calibrated". Report new findings, breaches from the bench, and suites that did not run. Add the result to the status in `docs/specs/make.md`.

A non-zero exit, a breach, a new finding or a surface that ran nothing is a regression. Leave the item open. Mark any surface that could not run as "not verified".

Only update `baseline.json` in a separate, reviewed change that explains why the budget moved.

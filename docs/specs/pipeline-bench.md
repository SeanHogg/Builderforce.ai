# Shared agent pipeline benchmark

**26 December 2026 · [Latest main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52030767214)**

End-to-end p50 fell **17.4%** and p95 fell **25%** from the original baseline. Compared with the previous replay, p50 held steady and p95 improved by 5 ms. All 34 cases met timing budgets. **22/34 passed acceptance**, unchanged from baseline.

| End-to-end latency | First baseline `4d7ef0031` | Latest `dbb3d9853` | Change | Change (%) |
| --- | ---: | ---: | ---: | ---: |
| p50 | 11.5 ms | 9.5 ms | −2 ms | −17.4% |
| p95 | 42 ms | 31.5 ms | −10.5 ms | −25% |

## 1. Overall performance

Each run covers 34 host and prompt combinations, five executions each. Times are **p50 / p95 in milliseconds** unless marked otherwise. Replay uses recorded model responses and excludes live inference. The last three runs appear oldest first.

| Metric | Original `4d7ef0031` | [e258cad33](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51996309896) | [c57db1a03](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51997536880) | [dbb3d9853](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52030767214) |
| --- | ---: | ---: | ---: | ---: |
| End-to-end time | 11.5 / 42 | 9 / 32 | 9.5 / 36.5 | 9.5 / 31.5 |
| Pipeline overhead | — | 6.5 / 29.5 | 6.5 / 33 | 7 / 30 |
| Cloud model setup | — | 9 / 15 | 11 / 18 | 10 / 16 |
| Accepted cells | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | — | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | — | 875 | 1,275 | 954 |
| Of which `run_command` (ms) | — | 283 | 319 | 329 |
| Requests differing from first repeat | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first repeat | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first repeat | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead values are medians of the 34 case percentiles. Cloud setup pools 30 executions. Consistency compares each eligible case’s last four repeats with its first. A dash means unmeasured.

## 2. Performance by host

| Host | e258cad33 | c57db1a03 | dbb3d9853 | Latest planning |
| --- | ---: | ---: | ---: | ---: |
| VSIX | 12 / 36 | 17.5 / 43.5 | 16 / 38 | 25 / 39 |
| Web Canvas | 3 / 34 | 4 / 43 | 3 / 42 | 29 / 64 |
| Cloud | 33.5 / 45.5 | 41 / 55.5 | 35.5 / 53.5 | 64 / 102 |
| Browser worker | 5.5 / 30.5 | 5 / 39 | 6 / 35.5 | 10 / 43 |
| Workforce | 3 / 7 | 5 / 9 | 4 / 7 | 12 / 35 |
| On-prem | 11 / 15 | 12 / 17 | 10 / 21 | 10 / 28 |
| Rovr | 2 / 27 | 2 / 29 | 2 / 28 | 9 / 36 |

Each host row summarizes its own prompt mix. The planning column compares the same task across hosts. Standard replay runs VSIX signed out and Web Canvas as a guest.

### VSIX and Web Canvas

A [controlled comparison](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52030291081) measured full prompts with simulated service delays. VSIX overlapped account, Desktop and Agent Flow reads (12, 8 and 10 ms). Web cached the tool list for up to 60 seconds per endpoint and session. With a 12 ms simulated lookup, Web made one request instead of 51 including warm-ups. The first load still requires a lookup.

| Host and workload | Before | After | Faster pairs | Total time saved |
|---|---:|---:|---:|---:|
| VSIX, eight prompts | 41 / 98 | 23 / 66 | 120/120 | 2,545 ms (37.5%) |
| Web Canvas, three prompts, warm cache | 15 / 47 | 3 / 36 | 45/45 | 530 ms (47.2%) |
| VSIX planning | 52 / 57 | 33 / 35 | 15/15 | 294 ms |
| Web planning | 45 / 48 | 33 / 44 | 15/15 | 166 ms |

Each prompt ran in 15 alternating pairs after two warm-up pairs on the same runner. Planning rows are subsets. All 165 pairs matched on answer text, tool order, turn counts and verification results. These timings exclude real authentication, UI rendering and live model calls.

## 3. Pipeline phases

The seven hosts share one kernel. Six phases group the original 16 trace steps and substeps 9a–c. Reusing work and overlapping independent reads reduced execution time while preserving the individual timers and Stop handling.

| Phase | Steps and measured work | Executions per run | e258cad33 | c57db1a03 | dbb3d9853 |
| --- | --- | ---: | ---: | ---: | ---: |
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 6 | 1 / 5 | 1 / 5 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 3 | 0 / 3 | 0 / 3 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 4 / 21 | 5 / 26 | 5 / 21 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 3 / 35 | 3 / 38 | 3 / 40 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 2 | 0 / 3 | 0 / 2 |

Dispatch had the highest p95, up 2 ms from the preceding run. `run_command` used 329 of 954 dispatch milliseconds (34.5%). Turn p95 fell by 5 ms. Phase timings pool per-execution sums using nearest-rank percentiles. Phases overlap, so their times cannot be added. Context covers packing alone because direct-answer timers include settlement.

<details>
<summary>Original baseline and last three runs by step (p50 / p95 ms)</summary>

| Step | Original | e258cad33 | c57db1a03 | dbb3d9853 | Latest − first (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · Host setup | 1 / 3 | 1 / 3 | 0 / 3 | 0 / 3 | −1 / 0 |
| 2 · Route | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 0 |
| 3 · Prefetch answer | 0 / 2 | 0 / 2 | 1 / 3 | 1 / 2 | +1 / 0 |
| 4 · Memory answer | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 5 · Restore | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / +1 |
| 6 · Compose | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 0 |
| 7 · Plan work | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 8 · Context pack | 0 / 9 | 0 / 3 | 0 / 3 | 0 / 3 | 0 / −6 |
| 9 · Model request | 4 / 28 | 3 / 17 | 4 / 23 | 4 / 17 | 0 / −11 |
| 10 · Dispatch | 4 / 47 | 3 / 35 | 3 / 38 | 3 / 40 | −1 / −7 |
| 11 · Spawn | 5 / 11 | 3 / 9 | 4 / 10 | 3 / 14 | −2 / +3 |
| 12 · Ledger | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / −1 |
| 13 · Close-out | 0 / 3 | — | — | — | — |
| 14 · Store save | 0 / 2 | 0 / 1 | 0 / 2 | 0 / 1 | 0 / −1 |
| 15 · Grade | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / −1 |
| 16 · Outcome | 0 / 8 | 0 / 5 | 0 / 6 | 0 / 5 | 0 / −3 |
| ✕ · Stop | 0 / 2 | 0 / 2 | 1 / 2 | 1 / 2 | +1 / 0 |

Negative changes mean less time. Zero is measured. Close-out was absent from recent traces. The original baseline did not separately time selection, compaction and decision.

</details>

## 4. Acceptance and consistency

All 12 outstanding cases exceeded their model-turn limits.

| Task | Cases | Recorded turns | Limit |
| --- | ---: | ---: | ---: |
| Planning | 7 | 4 | 2 |
| Single edit | 3 | 6 | 4 |
| Child task | 2 | 8 | 6 |

All 136 repeated answers matched, though 44 of 88 request comparisons differed. A [diagnostic replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52028965970) traced differences to conversation keys, child-task messages, cloud ticket IDs and tool lists. It failed its timing gate and is excluded from timing comparisons. Recorded replies can hide the impact of request differences on live answers.

## 5. How to compare changes

Measure one change at a time with the same prompts, budgets and baseline. Report p50, p95, regressions, work counts, model turns and output differences. Preserve policy checks, cancellation, verification and durable resume.

## 6. Run the benchmark

- Replay recorded responses with `pnpm --dir packages/pipeline-bench bench --mode replay`.
- Check registry growth with `pnpm --dir packages/pipeline-bench bench performance`.
- Review the [drivers](../../packages/pipeline-bench/src/benchTargets.json), [host profiles](../../packages/pipeline-bench/src/surfaceProfile.json), [prompts](../../packages/pipeline-bench/src/suite) and [budgets](../../packages/pipeline-bench/baseline.json).

## 7. Open work

1. Reduce VSIX and Web planning turns and investigate VSIX child-task variation. Verify against fresh recordings when live runs resume.
2. Investigate cloud planning latency and tool-list variation. Separate command startup from verifier execution.
3. Complete the nested-scan review and measure device utilization, memory and token throughput. Paid recording and live inference remain paused.

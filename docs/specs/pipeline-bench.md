# Shared agent pipeline benchmark

**26 December 2026 · [Latest main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52043805185)**

Compared with the preceding run (9.5 / 34.5 ms), the latest replay measured **7.5 / 26 ms**. **22/34 cases passed acceptance.** All 34 met timing budgets.

| End-to-end latency | First baseline `4d7ef0031` | Latest `86b709d36` | Change | Change (%) |
| --- | ---: | ---: | ---: | ---: |
| p50 | 11.5 ms | 7.5 ms | −4 ms | −34.8% |
| p95 | 42 ms | 26 ms | −16 ms | −38.1% |

## 1. Overall performance

Each run covers 34 host and prompt combinations, five executions each. Times are **p50 / p95 in milliseconds** unless marked otherwise. Replay uses recorded model responses and excludes live inference. The last three runs appear oldest first.

| Metric | Original `4d7ef0031` | [dbb3d9853](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52030767214) | [120bfebea](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52041171643) | [86b709d36](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52043805185) |
| --- | ---: | ---: | ---: | ---: |
| End-to-end time | 11.5 / 42 | 9.5 / 31.5 | 9.5 / 34.5 | 7.5 / 26 |
| Pipeline overhead | — | 7 / 30 | 6.5 / 30.5 | 5.5 / 25 |
| Cloud model setup | — | 10 / 16 | 11 / 19 | 8 / 13 |
| Accepted cells | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | — | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | — | 954 | 1,009 | 747 |
| Of which `run_command` (ms) | — | 329 | 311 | 269 |
| Requests differing from first repeat | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first repeat | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first repeat | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead values are medians of the 34 case percentiles. Cloud setup pools 30 executions. Consistency compares each eligible case’s last four repeats with its first. A dash means unmeasured.

## 2. Performance by host

| Host | dbb3d9853 | 120bfebea | 86b709d36 | Latest planning |
| --- | ---: | ---: | ---: | ---: |
| VSIX | 16 / 38 | 13.5 / 40.5 | 10 / 31 | 14 / 31 |
| Web Canvas | 3 / 42 | 4 / 43 | 3 / 34 | 23 / 53 |
| Cloud | 35.5 / 53.5 | 42 / 61 | 29 / 41 | 53 / 83 |
| Browser worker | 6 / 35.5 | 6 / 38.5 | 4.5 / 28 | 8 / 33 |
| Workforce | 4 / 7 | 5 / 8 | 3 / 8 | 10 / 32 |
| On-prem | 10 / 21 | 12 / 24 | 8 / 18 | 8 / 23 |
| Rovr | 2 / 28 | 2 / 29 | 1 / 24 | 7 / 29 |

VSIX planning fell from 20 / 39 to 14 / 31 ms and Web planning from 32 / 66 to 23 / 53 ms. Every host improved at the median, so the run-to-run differences may include runner variation. Each host row summarizes its own prompt mix. The planning column compares the same task across hosts. Standard replay runs VSIX signed out and Web Canvas as a guest.

### Shared planning, search and verification

The [request classifier](../../packages/agent-stall/src/classifyRequest.ts) supplies one decision to the embedded planner, shipping policy and progress checks. The [scanner](../../packages/code/src/scan/text-scan.ts) owns case handling and search result formatting. Native tools can still truncate before sorting. The [verification executor](../../packages/agent-run/src/policy/verify/sandboxVerify.ts) owns script selection, deadlines and exit codes. VSIX runs targeted tests once per package and only credits files with selected tests.

| Local paired workload | Before | After | Faster pairs |
| --- | ---: | ---: | ---: |
| VSIX full verification, 5 changed files and 4 matching tests | 257.1 / 271.5 | 102.5 / 134.4 | 12/12 |
| Web search, 10 queries over 40 files | 28.1 / 58.2 | 22.1 / 53.9 | 26/30 |
| Request intent, 400 requests with four progress checks each | 14.9 / 35.5 | 3.0 / 4.7 | 30/30 |

These Windows tests alternated versions and compared results. The verifier used real Node startup with no-op commands to isolate orchestration. Manifest reads fell from 26 to 2 and launches from 5 to 2. Both versions selected the same four test paths. The Web and intent tests measured only the named operations. [Hosted verification](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52043505344) passed seven type checks and 5,926 tests, with four skipped. These figures exclude live inference.

The previous [workspace replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52040490551) measured planning on larger workspaces. VSIX fell from 31 / 35 to 20 / 23 ms and Web from 62 / 66 to 27 / 32 ms. All 40 pairs per host improved. Two-file workspaces showed no consistent gain.

## 3. Pipeline phases

The seven hosts share one kernel. Six phases group the original 16 trace steps and substeps 9a–c. Reusing work and overlapping independent reads reduced execution time while preserving the individual timers and Stop handling.

| Phase | Steps and measured work | Executions per run | dbb3d9853 | 120bfebea | 86b709d36 |
| --- | --- | ---: | ---: | ---: | ---: |
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 5 | 1 / 7 | 0 / 4 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 3 | 0 / 3 | 0 / 2 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 5 / 21 | 5 / 25 | 4 / 17 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 3 / 40 | 2 / 38 | 3 / 32 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 2 | 0 / 2 | 0 / 2 |

Dispatch p95 was 32 ms and turn p95 was 17 ms. `run_command` used 269 of 747 dispatch milliseconds. Phase timings pool per-execution sums using nearest-rank percentiles. Phases overlap, so their times cannot be added. Context covers packing alone because direct-answer timers include settlement.

<details>
<summary>Original baseline and last three runs by step (p50 / p95 ms)</summary>

| Step | Original | dbb3d9853 | 120bfebea | 86b709d36 | Latest − first (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · Host setup | 1 / 3 | 0 / 3 | 1 / 3 | 0 / 2 | −1 / −1 |
| 2 · Route | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 0 |
| 3 · Prefetch answer | 0 / 2 | 1 / 2 | 1 / 3 | 0 / 2 | 0 / 0 |
| 4 · Memory answer | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 5 · Restore | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 0 |
| 6 · Compose | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 7 · Plan work | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 0 |
| 8 · Context pack | 0 / 9 | 0 / 3 | 0 / 3 | 0 / 2 | 0 / −7 |
| 9 · Model request | 4 / 28 | 4 / 17 | 4 / 19 | 3 / 13 | −1 / −15 |
| 10 · Dispatch | 4 / 47 | 3 / 40 | 2 / 38 | 3 / 32 | −1 / −15 |
| 11 · Spawn | 5 / 11 | 3 / 14 | 4 / 17 | 3 / 11 | −2 / 0 |
| 12 · Ledger | 0 / 1 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 0 |
| 13 · Close-out | 0 / 3 | — | — | — | — |
| 14 · Store save | 0 / 2 | 0 / 1 | 0 / 2 | 0 / 1 | 0 / −1 |
| 15 · Grade | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / −1 |
| 16 · Outcome | 0 / 8 | 0 / 5 | 0 / 6 | 0 / 4 | 0 / −4 |
| ✕ · Stop | 0 / 2 | 1 / 2 | 0 / 2 | 0 / 1 | 0 / −1 |

Negative changes mean less time. Zero is measured. Close-out was absent from recent traces. The original baseline did not separately time selection, compaction and decision.

</details>

## 4. Acceptance and consistency

All 12 outstanding cases exceeded their model-turn limits.

| Task | Cases | Recorded turns | Limit |
| --- | ---: | ---: | ---: |
| Planning | 7 | 4 | 2 |
| Single edit | 3 | 6 | 4 |
| Child task | 2 | 8 | 6 |

136/136 repeated answers matched and 44/88 request comparisons differed. A [diagnostic replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52028965970) traced differences to conversation keys, child-task messages, cloud ticket IDs and tool lists. It failed its timing gate and is excluded from timing comparisons. Recorded replies can hide the impact of request differences on live answers.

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

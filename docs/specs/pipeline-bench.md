# Shared agent pipeline benchmark

**26 December 2026 · [Latest main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52050753105)**

Replay slowed from 7 / 25.5 ms to **9 / 29.5 ms**. **22/34 cases passed acceptance.** All 34 met their timing budgets.

| End-to-end latency | First baseline `4d7ef0031` | Latest `5d14bd12c` | Change | Change (%) |
| --- | ---: | ---: | ---: | ---: |
| p50 | 11.5 ms | 9 ms | −2.5 ms | −21.7% |
| p95 | 42 ms | 29.5 ms | −12.5 ms | −29.8% |

The [live comparison](#live-vsix-and-web-comparison) measured a 16.7% reduction in total time across eight executions. All four tested cases still exceeded their turn limits.

## 1. Overall performance

Each run covers 34 host and prompt combinations, five executions each. Times are **p50 / p95 in milliseconds** unless marked otherwise. Replay uses recorded model responses and excludes live inference. The last three runs appear oldest first.

| Metric | Original `4d7ef0031` | [a0362a23b](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52046799162) | [7addbbf1a](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049412169) | [5d14bd12c](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52050753105) |
| --- | ---: | ---: | ---: | ---: |
| End-to-end time | 11.5 / 42 | 9.5 / 32.5 | 7 / 25.5 | 9 / 29.5 |
| Pipeline overhead | — | 6.5 / 29 | 5.5 / 25 | 6.5 / 27.5 |
| Cloud model setup | — | 10 / 17 | 8 / 14 | 10 / 16 |
| Accepted cells | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | — | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | — | 826 | 807 | 888 |
| Of which `run_command` (ms) | — | 256 | 282 | 288 |
| Requests differing from first repeat | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first repeat | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first repeat | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead values are medians of the 34 case percentiles. Cloud setup pools 30 executions. Consistency compares each eligible case’s last four repeats with its first. A dash means unmeasured.

## 2. Performance by host

| Host | a0362a23b | 7addbbf1a | 5d14bd12c | Latest planning |
| --- | ---: | ---: | ---: | ---: |
| VSIX | 15 / 38 | 12 / 32 | 13 / 34 | 19 / 35 |
| Web Canvas | 3 / 42 | 3 / 32 | 3 / 36 | 28 / 56 |
| Cloud | 38 / 54 | 29 / 44 | 36 / 50.5 | 68 / 108 |
| Browser worker | 5.5 / 35 | 4 / 29 | 5 / 31.5 | 9 / 38 |
| Workforce | 4 / 8 | 3 / 7 | 4 / 7 | 12 / 33 |
| On-prem | 10 / 20 | 9 / 19 | 11 / 20 | 11 / 27 |
| Rovr | 2 / 29 | 2 / 23 | 2 / 25 | 9 / 34 |

Each host row summarizes its own prompt mix. The planning column compares the same task across hosts. Standard replay runs VSIX signed out and Web Canvas as a guest.

### Shared planning, search and verification

The [classifier](../../packages/agent-stall/src/classifyRequest.ts) supplies the same request verdict to planning, shipping and progress checks. The [verification executor](../../packages/agent-run/src/policy/verify/sandboxVerify.ts) selects commands and applies deadlines and exit checks. The [shared scanner](../../packages/code/src/scan/text-scan.ts) now skips line processing on simple literal misses and stops extracting lines at the match limit. Web panel matchers receive the remaining budget.

| Windows paired workload | Before | After | Faster pairs |
| --- | ---: | ---: | ---: |
| Shared scanner, ten missing-symbol queries | 120.3 / 223.3 | 7.3 / 15.0 | 30/30 |
| Shared scanner, ten queries reaching 100 hits | 1.49 / 2.73 | 0.51 / 0.91 | 30/30 |
| Shared scanner, ten anchored regex misses (`^missing`) | 44.0 / 86.9 | 40.9 / 86.6 | 25/30 |

Pairs alternated versions over 20 in-memory files of 3,000 lines each. All five query variants returned identical results across versions. These measurements isolate scanning in Web and the VSIX fallback. They exclude disk access, native ripgrep and inference.

Native ripgrep remains parallel. In 24 repeats over 300 files, sorting before truncation reduced distinct capped result sets from 24 to one but increased median no-match time from 173 to 229 ms. The experiment was excluded from production.

## 3. Pipeline phases

The seven hosts share one kernel. Six phases group the original 16 trace steps and substeps 9a–c. Reusing work and overlapping independent reads reduced execution time while preserving the individual timers and Stop handling.

| Phase | Steps and measured work | Executions per run | a0362a23b | 7addbbf1a | 5d14bd12c |
| --- | --- | ---: | ---: | ---: | ---: |
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 5 | 1 / 4 | 1 / 4 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 3 | 0 / 3 | 0 / 3 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 5 / 22 | 4 / 17 | 5 / 20 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 3 / 32 | 3 / 35 | 2 / 35 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 2 | 0 / 2 | 0 / 2 |

Dispatch p95 was 35 ms and turn p95 was 20 ms. `run_command` used 288 of 888 dispatch milliseconds. Phase timings pool per-execution sums using nearest-rank percentiles. Phases overlap, so their times cannot be added. Context covers packing alone because direct-answer timers include settlement.

<details>
<summary>Original baseline and last three runs by step (p50 / p95 ms)</summary>

| Step | Original | a0362a23b | 7addbbf1a | 5d14bd12c | Latest − first (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · Host setup | 1 / 3 | 0 / 3 | 0 / 2 | 1 / 2 | 0 / −1 |
| 2 · Route | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 0 |
| 3 · Prefetch answer | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 0 |
| 4 · Memory answer | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 5 · Restore | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / +1 |
| 6 · Compose | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 7 · Plan work | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 8 · Context pack | 0 / 9 | 0 / 3 | 0 / 3 | 0 / 3 | 0 / −6 |
| 9 · Model request | 4 / 28 | 4 / 19 | 3 / 14 | 3 / 16 | −1 / −12 |
| 10 · Dispatch | 4 / 47 | 3 / 32 | 3 / 35 | 2 / 35 | −2 / −12 |
| 11 · Spawn | 5 / 11 | 4 / 14 | 4 / 12 | 3 / 13 | −2 / +2 |
| 12 · Ledger | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 13 · Close-out | 0 / 3 | — | — | — | — |
| 14 · Store save | 0 / 2 | 0 / 2 | 0 / 1 | 0 / 1 | 0 / −1 |
| 15 · Grade | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / −1 |
| 16 · Outcome | 0 / 8 | 0 / 6 | 0 / 4 | 0 / 5 | 0 / −3 |
| ✕ · Stop | 0 / 2 | 1 / 2 | 0 / 1 | 0 / 2 | 0 / 0 |

Negative changes mean less time. Zero is measured. Close-out was absent from recent traces. The original baseline did not separately time selection, compaction and decision.

</details>

## 4. Acceptance and consistency

In replay, all 12 outstanding cases exceeded their model-turn limits.

| Task | Cases | Recorded turns | Limit |
| --- | ---: | ---: | ---: |
| Planning | 7 | 4 | 2 |
| Single edit | 3 | 6 | 4 |
| Child task | 2 | 8 | 6 |

136/136 repeated answers matched and 44/88 request comparisons differed. A [diagnostic replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52028965970) traced differences to conversation keys, child-task messages, cloud ticket IDs and tool lists. It failed its timing gate and is excluded from timing comparisons. Recorded replies can hide the impact of request differences on live answers.

### Live VSIX and Web comparison

Two runs per case before (`823d2a255`) and after (`b6b6304c0`, shipped as `5d14bd12c`) on `claude-haiku-5-5`. Each pair shows the two observations in ascending order. With two samples, these are the minimum and maximum. The comparison covers only the four failing VSIX and Web cases. [Web before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049335505) · [Web after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049856674) · [VSIX before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049348760) · [VSIX after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049864739)

| Task | Before (s) | After (s) | Turns before | Turns after | Limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| Web planning | 11.935 / 13.145 | 6.795 / 7.000 | 4 / 4 | 3 / 4 | 2 |
| VSIX planning | 9.392 / 10.354 | 8.132 / 13.630 | 4 / 5 | 4 / 4 | 2 |
| VSIX edit | 8.357 / 8.869 | 6.676 / 7.881 | 6 / 6 | 5 / 5 | 4 |
| VSIX delegation | 5.850 / 7.860 | 5.990 / 6.978 | 8 / 8 | 8 / 8 | 6 |

The shared guidance batches discovery and uses supplied paths directly. Across eight executions the summed elapsed time fell **75.762 → 63.082 seconds (−16.7%)** and model turns fell **45 → 41**. Web planning and VSIX edits improved on both observations. The slower VSIX plan took 3.276 seconds longer. Delegation still issued four file listings across two runs.

All four cases still missed acceptance. Every live answer differed in wording or content from its repeat in both versions. Both planning cases took different execution paths across repeats. VSIX edit verification agreed across repeats and the `tests-added` finding remained. There were no execution errors. Two samples per case cannot establish a reliable tail latency.

Model requests accounted for 49.785 of 50.114 seconds (99.3%) in the six latest planning and edit executions. Child requests overlap, so delegation is excluded from this ratio. [Hosted scanner checks](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049261041) passed 835 tests and three type checks across VSIX, Web and shared code.

## 5. How to compare changes

Measure one change at a time with the same prompts, budgets and baseline. Report p50, p95, regressions, work counts, model turns and output differences. Preserve policy checks, cancellation, verification and durable resume.

## 6. Run the benchmark

- Replay recorded responses with `pnpm --dir packages/pipeline-bench bench --mode replay`.
- Check registry growth with `pnpm --dir packages/pipeline-bench bench performance`.
- Review the [drivers](../../packages/pipeline-bench/src/benchTargets.json), [host profiles](../../packages/pipeline-bench/src/surfaceProfile.json), [prompts](../../packages/pipeline-bench/src/suite) and [budgets](../../packages/pipeline-bench/baseline.json).

## 7. Open work

1. Reduce repeated discovery on read-only plans. Investigate why Web planning sent about 52,700 prompt tokens per turn versus 18,700 on VSIX and why delegation repeats file lookups.
2. Investigate cloud planning latency and tool-list variation. Separate command startup from verifier execution.
3. Complete the nested-scan review and measure device utilization, memory and token throughput. The live comparison was limited to the failing VSIX and Web cases. Recordings remain unchanged.

# Shared agent pipeline benchmark

**26 December 2026 · [Latest main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52041171643)**

The median held at **9.5 ms**. The p95 rose from 31.5 to **34.5 ms**. **22/34 cases passed acceptance.** All 34 met timing budgets.

| End-to-end latency | First baseline `4d7ef0031` | Latest `120bfebea` | Change | Change (%) |
| --- | ---: | ---: | ---: | ---: |
| p50 | 11.5 ms | 9.5 ms | −2 ms | −17.4% |
| p95 | 42 ms | 34.5 ms | −7.5 ms | −17.9% |

## 1. Overall performance

Each run covers 34 host and prompt combinations, five executions each. Times are **p50 / p95 in milliseconds** unless marked otherwise. Replay uses recorded model responses and excludes live inference. The last three runs appear oldest first.

| Metric | Original `4d7ef0031` | [c57db1a03](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51997536880) | [dbb3d9853](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52030767214) | [120bfebea](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52041171643) |
| --- | ---: | ---: | ---: | ---: |
| End-to-end time | 11.5 / 42 | 9.5 / 36.5 | 9.5 / 31.5 | 9.5 / 34.5 |
| Pipeline overhead | — | 6.5 / 33 | 7 / 30 | 6.5 / 30.5 |
| Cloud model setup | — | 11 / 18 | 10 / 16 | 11 / 19 |
| Accepted cells | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | — | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | — | 1,275 | 954 | 1,009 |
| Of which `run_command` (ms) | — | 319 | 329 | 311 |
| Requests differing from first repeat | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first repeat | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first repeat | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead values are medians of the 34 case percentiles. Cloud setup pools 30 executions. Consistency compares each eligible case’s last four repeats with its first. A dash means unmeasured.

## 2. Performance by host

| Host | c57db1a03 | dbb3d9853 | 120bfebea | Latest planning |
| --- | ---: | ---: | ---: | ---: |
| VSIX | 17.5 / 43.5 | 16 / 38 | 13.5 / 40.5 | 20 / 39 |
| Web Canvas | 4 / 43 | 3 / 42 | 4 / 43 | 32 / 66 |
| Cloud | 41 / 55.5 | 35.5 / 53.5 | 42 / 61 | 80 / 119 |
| Browser worker | 5 / 39 | 6 / 35.5 | 6 / 38.5 | 10 / 47 |
| Workforce | 5 / 9 | 4 / 7 | 5 / 8 | 15 / 40 |
| On-prem | 12 / 17 | 10 / 21 | 12 / 24 | 12 / 28 |
| Rovr | 2 / 29 | 2 / 28 | 2 / 29 | 9 / 40 |

VSIX planning moved from 25 / 39 to 20 / 39 ms. Web planning moved from 29 / 64 to 32 / 66 ms. These are separate hosted runs, so the differences include runner variation. Each host row summarizes its own prompt mix. The planning column compares the same task across hosts. Standard replay runs VSIX signed out and Web Canvas as a guest.

### Shared workspace search and planning

The [paired workspace replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52040490551) compared full planning prompts on one runner. Each workload used four warm-up pairs and 40 measured pairs, alternating which version ran first. Timings include the recorded four model turns. The two larger fixtures differ by host, so compare each row with its own baseline.

| Planning workload | Before | After | Faster pairs | Total time saved |
| --- | ---: | ---: | ---: | ---: |
| VSIX, two files | 15 / 17 | 15 / 17 | 17/40 | 1.0% |
| VSIX, 80 additional files | 31 / 35 | 20 / 23 | 40/40 | 33.2% |
| Web Canvas, two files | 24 / 26 | 23 / 26 | 11/40 | 4.4% |
| Web Canvas, 1,200 additional files | 62 / 66 | 27 / 32 | 40/40 | 55.2% |

All 160 pairs matched on answer text, tool order, turn counts and verification results. The small cases showed no consistent speedup. The extra files exercise search cost with recorded replies, so these runs cannot establish live answer quality.

The [shared scanner](../../packages/code/src/scan/text-scan.ts) and [file listing](../../packages/agent-tools/src/workspaceList.ts) order directory entries before applying limits. Before the fix, a reversed insertion order selected the last two files. The [parity test](../../packages/agent-tools/src/workspaceOrder.test.ts) now selects the same first two paths on disk, in memory and in attachments. Disk reads can overlap in groups of four. Browser attachments index directory children once. Native search tools still control which results they return before shared sorting.

The [shared planner](../../packages/agent-run/src/runState.ts) extracts the request text without repeating the guard’s intent classification. In a separate 30-pair local test, 800 validation decisions took 3.28 / 5.53 ms before and 0.57 / 0.95 ms after.

### VSIX and Web catalog startup

The [catalog comparison](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52030291081) used simulated service waits. VSIX overlapped independent reads (41 / 98 → 23 / 66 ms). Web reused session-scoped tool lists for up to 60 seconds (15 / 47 → 3 / 36 ms warm). All 165 pairs matched on answers, tool order, turns and verification. The first Web lookup still pays for a read.

## 3. Pipeline phases

The seven hosts share one kernel. Six phases group the original 16 trace steps and substeps 9a–c. Reusing work and overlapping independent reads reduced execution time while preserving the individual timers and Stop handling.

| Phase | Steps and measured work | Executions per run | c57db1a03 | dbb3d9853 | 120bfebea |
| --- | --- | ---: | ---: | ---: | ---: |
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 5 | 1 / 5 | 1 / 7 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 3 | 0 / 3 | 0 / 3 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 5 / 26 | 5 / 21 | 5 / 25 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 3 / 38 | 3 / 40 | 2 / 38 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 3 | 0 / 2 | 0 / 2 |

Dispatch p95 was 38 ms and turn p95 was 25 ms. `run_command` used 311 of 1,009 dispatch milliseconds. Phase timings pool per-execution sums using nearest-rank percentiles. Phases overlap, so their times cannot be added. Context covers packing alone because direct-answer timers include settlement.

<details>
<summary>Original baseline and last three runs by step (p50 / p95 ms)</summary>

| Step | Original | c57db1a03 | dbb3d9853 | 120bfebea | Latest − first (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · Host setup | 1 / 3 | 0 / 3 | 0 / 3 | 1 / 3 | 0 / 0 |
| 2 · Route | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 0 |
| 3 · Prefetch answer | 0 / 2 | 1 / 3 | 1 / 2 | 1 / 3 | +1 / +1 |
| 4 · Memory answer | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 5 · Restore | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / +1 |
| 6 · Compose | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 0 | 0 / 0 |
| 7 · Plan work | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / +1 |
| 8 · Context pack | 0 / 9 | 0 / 3 | 0 / 3 | 0 / 3 | 0 / −6 |
| 9 · Model request | 4 / 28 | 4 / 23 | 4 / 17 | 4 / 19 | 0 / −9 |
| 10 · Dispatch | 4 / 47 | 3 / 38 | 3 / 40 | 2 / 38 | −2 / −9 |
| 11 · Spawn | 5 / 11 | 4 / 10 | 3 / 14 | 4 / 17 | −1 / +6 |
| 12 · Ledger | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 0 | 0 / −1 |
| 13 · Close-out | 0 / 3 | — | — | — | — |
| 14 · Store save | 0 / 2 | 0 / 2 | 0 / 1 | 0 / 2 | 0 / 0 |
| 15 · Grade | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 0 |
| 16 · Outcome | 0 / 8 | 0 / 6 | 0 / 5 | 0 / 6 | 0 / −2 |
| ✕ · Stop | 0 / 2 | 1 / 2 | 1 / 2 | 0 / 2 | 0 / 0 |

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

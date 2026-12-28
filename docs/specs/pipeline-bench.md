# Shared agent pipeline benchmark

## Live planning • 28 December 2026

**Average end-to-end time fell from 11.21 to 7.31 seconds per request (34.8%).** Web accounted for 12.91 of the 15.59 seconds saved across four requests.

| Host | Original runs (s) | Latest runs (s) | Time saved | Total model turns |
| --- | ---: | ---: | ---: | ---: |
| [VSIX](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049348760) | 9.392, 10.354 | 6.164, 10.907 | 13.5% | 9 → 4 |
| [Web Canvas](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049335505) | 11.935, 13.145 | 5.168, 7.002 | 51.5% | 8 → 5 |
| **Four requests combined** | **44.826** | **29.241** | **34.8%** | **17 → 9** |

Each host ran the [same read-only task](../../packages/pipeline-bench/src/suite/plan-only.json) twice on `claude-haiku-5-5`. The [latest live run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52307122341) also saved **15.4%** against the [baseline immediately before the planning changes](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52136241594) of 34.552 seconds. Two observations per host cannot establish a reliable p95.

The planner now batches independent inspections and uses the evidence to draft the plan. Unrelated authoring instructions and tool definitions stay out of the initial request. VSIX met the two-turn target twice, but its slower run took 0.553 seconds longer than the original slower run. Web took two and three turns. **Next priority** is to identify what triggered the third Web turn and measure VSIX latency over more repetitions.

## Seven-host replay

Replay uses recorded replies and excludes live inference. The [original](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996744988) and [latest](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52310689047) suites each ran 34 cases five times. Values are medians of case p50 / p95 in milliseconds.

| Metric | Original | Latest |
| --- | ---: | ---: |
| End-to-end replay | 11.5 / 42 | 9.5 / 29 |
| Pipeline overhead | 7.5 / 36.5 | 7.5 / 28 |
| Accepted cases | 22/34 | 22/34 |
| Timing budget breaches | 0 | 0 |

All 136 repeat answers matched. Seven plans, three edits and two delegations still exceeded the recorded turn limits.

<details>
<summary>Planning by host and timing by phase (p50 / p95 ms)</summary>

| Planning task | Original | Latest |
| --- | ---: | ---: |
| VSIX | 31 / 69 | 25 / 35 |
| Web Canvas | 47 / 95 | 12 / 37 |
| Cloud | 156 / 223 | 72 / 110 |
| Browser worker | 12 / 48 | 11 / 40 |
| Workforce | 14 / 45 | 14 / 38 |
| On-prem | 21 / 44 | 10 / 25 |
| Rovr | 11 / 42 | 9 / 36 |

The shared kernel groups the original 16 steps into six phases. Phase timers overlap. Context measures packing alone.

| Phase across all cases | Original | Latest |
| --- | ---: | ---: |
| Admit | 1 / 5 | 1 / 5 |
| Context | 0 / 9 | 0 / 3 |
| Model turn | 4 / 28 | 4 / 21 |
| Dispatch | 4 / 47 | 3 / 50 |
| Finish check | 0 / 1 | 0 / 1 |
| Settle | 0 / 2 | 0 / 2 |

</details>

## Reproduce

Run `pnpm --dir packages/pipeline-bench bench --mode replay` for all seven hosts. For live timing, use the [benchmark workflow](../../.github/workflows/pipeline-bench.yml) with `mode=live`, `surface=vscode,canvas`, `prompt=plan-only`, `model=claude-haiku-5-5` and `runs=2`.

In VSIX or Web, use `/improve <scope>` to inspect the code with deterministic tools, benchmark one change at a time and verify equivalent results. Repeat the same workload and compare latency, memory and output before committing.

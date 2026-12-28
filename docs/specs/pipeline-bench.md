# Shared agent pipeline benchmark

## Live planning • 28 December 2026

**Average end-to-end time fell from 11.21 to 7.31 seconds per request (34.8%).** Web accounted for 12.91 of the 15.59 seconds saved across four requests.

| Host | Original runs (s) | Latest runs (s) | Time saved | Total model turns |
| --- | ---: | ---: | ---: | ---: |
| [VSIX](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049348760) | 9.392, 10.354 | 6.164, 10.907 | 13.5% | 9 → 4 |
| [Web Canvas](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049335505) | 11.935, 13.145 | 5.168, 7.002 | 51.5% | 8 → 5 |
| **Four requests combined** | **44.826** | **29.241** | **34.8%** | **17 → 9** |

Each host ran the [same read-only task](../../packages/pipeline-bench/src/suite/plan-only.json) twice on `claude-haiku-5-5`. The [latest live run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52307122341) also saved **15.4%** against the [baseline immediately before the planning changes](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52136241594) of 34.552 seconds. Two observations per host cannot establish a reliable p95.

Batching inspections and trimming unrelated instructions reduced turns. VSIX met the two-turn target twice, yet its slower run took 0.553 s longer than the original slower run. Web took two and three turns.

**Next tests.** VSIX sent 9.9–10.0k prompt tokens per turn versus Web’s 5.2–5.5k. Time to first token varied from 1.529 to 6.311 s in VSIX and 1.553 to 1.579 s in Web. Test a smaller VSIX tool catalog on the same model and trace the third Web turn. Check that both hosts still inspect the fixture and return a plan without edits.

## Competitor check

**The same task finished sooner in Builderforce in this sample.** Codex CLI 0.172.0 (`gpt-6.2-sol`) took **25.409 and 22.061 s** (mean 23.735 s), versus **8.536 s** for VSIX and **6.085 s** for Web. Both Codex runs read the two-file fixture, used four shell calls, identified the missing CLI source and proposed `--verbose` without edits.

These are different models and machines. Codex includes Windows process startup through exit. Builderforce measures a request in an initialized CI host. Two earlier Codex attempts lacked read access and were excluded. Claude Code hit its weekly limit. Aider, Cline and OpenHands lacked a usable model key. A same-model speed ranking remains open.

<details>
<summary>Fixed reply with no inference • five Windows runs per client</summary>

Each client received the same plan from a local server. Values are medians with the full elapsed range. Compare timing only within the same boundary. Request size includes tool definitions and varies by protocol.

| Client | Timing boundary | Median ms (range) | Request (bytes) | Tool definitions | CPU (ms) | Peak RSS (MiB) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| VSIX | Warm request | 17 (15–22) | 27,803 | 12 | — | — |
| Web Canvas | Warm request | 24 (20–100) | 14,068 | 7 | — | — |
| Claude Code 2.1.358 (bare) | Process start to exit | 1,008 (253–2,307) | 2,152 | 1 | 469 | 97.2 |
| Codex CLI 0.172.0 | Process start to exit | 3,456 (2,948–12,359) | 53,782 | 9 | 1234 | 109.1 |
| Cline 3.0.77 | Process start to exit | 3,623 (1,743–7,656) | 23,020 | 25 | 4984 | 338.5 |
| Aider 0.86.2 (ask) | Process start to exit | 19,210 (12,504–49,750) | 593 | 0 | 9375 | 232.7 |
| OpenHands SDK 1.34.0 | Process start to exit | 29,315 (23,402–64,957) | 16,831 | 2 | 17156 | 263.0 |

CPU and peak memory are sampled across each process tree. Background load varied. The host suites omit these metrics. Aider retried blocked pricing lookups. OpenHands used built-in tools only. The fixed reply tests delivery, so it cannot establish plan quality or live speed.

</details>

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

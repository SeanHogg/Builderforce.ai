# Shared agent pipeline benchmark

## Live planning • 28 December 2026

**Web finished 7.1% faster at the median. VSIX’s first token arrived 24% sooner, but its median completion took 92 ms longer.**

| Host | Original two runs (s) | Before median / max (s) | Latest median / max (s) | Median change |
| --- | ---: | ---: | ---: | ---: |
| [VSIX](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049348760) | 9.392, 10.354 | [6.788 / 10.481](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52380946028) | 6.880 / 10.313 | +1.4% |
| [Web Canvas](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049335505) | 11.935, 13.145 | [6.174 / 9.606](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52379935138) | 5.734 / 6.161 | −7.1% |

Each host ran the [read-only plan](../../packages/pipeline-bench/src/suite/plan-only.json) three times before and [three times after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52381348982) on `claude-haiku-5-5`. Changes compare these two batches. The original two runs are historical context. With three samples, the reported p95 is the maximum.

| Before → latest | VSIX | Web Canvas |
| --- | ---: | ---: |
| First token, median / max (s) | 1.890 / 3.856 → 1.436 / 2.660 | 1.747 / 3.448 → 1.345 / 1.356 |
| Prompt tokens per turn, median | 9,994 → 3,097 | 5,192 → 4,111 |
| Model requests, median total (ms) | 6,770 → 6,812 | 6,165 → 5,728 |
| Tool dispatch, median total (ms) | 31 → 7 | 11 → 3 |
| Timed tool calls across three runs | 14 → 8 | 16 → 9 |
| Maximum model turns (target ≤2) | 2 → 4 | 3 → 2 |

Explicit read-only plans now share a smaller prompt and tool menu. A complete inspection leads to synthesis, while failed or truncated results call for narrower checks. Web met the two-turn limit in all three runs. VSIX missed it once. Both hosts produced different answers across repeats.

### Follow-up on redundant searches

The live runs above predate this change. Once a complete root listing shows only documentation and a full search returns no matches, the shared planner stops advertising generic listing and search. Direct reads, clarification, routing and explicitly requested tools remain available. Source files, a scoped search, incomplete results or a user correction keep discovery open.

| Scripted test | Turns | Tool calls | Median elapsed | Request bytes across turns |
| --- | ---: | ---: | ---: | ---: |
| VSIX | 4 → 2 | 5 → 3 | 251 → 91 ms | 37,529 → 14,880 |
| Web Canvas | 4 → 2 | 5 → 3 | 24 → 16 ms | 50,417 → 21,324 |

After one warmup, each host ran five times per revision. The local model stub requested two extra searches whenever search remained advertised. All ten final runs returned the same scripted plan. **Live impact remains unverified.** The original four-turn trace lacks individual calls. Check the next live report’s `repeatTimings` for searches after the first batch.

<details>
<summary>Local changes measured separately • ten runs per host after warmup</summary>

A local server requested the same listing, search and file read, then returned a fixed answer. This isolates request size and local work from inference. Columns show initial request bytes and median elapsed milliseconds.

| Change | VSIX bytes / ms | Web bytes / ms |
| --- | ---: | ---: |
| Original | 27,803 / 87 | 14,068 / 13.5 |
| Compact instructions | 12,608 / 119 | 11,131 / 15 |
| Focused menu | 7,909 / 89 | 11,131 / 15.5 |
| Evidence checks and shared classification | 7,911 / 94.5 | 11,133 / 15 |

Total request bytes over two turns fell 70% in VSIX and 20% in Web. Local elapsed time rose on both hosts. The longest VSIX dispatch grew from 70.5 to 80.5 ms at the median.

</details>

## Competitor check

In the [earlier two-run comparison](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52307122341), Codex CLI 0.172.0 (`gpt-6.2-sol`) took **25.409 and 22.061 s** (mean 23.735 s), versus **8.536 s** for VSIX and **6.085 s** for Web. Both Codex runs read the two-file fixture, used four shell calls, identified the missing CLI source and proposed `--verbose` without edits.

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

Replay uses recorded replies and excludes live inference. The [original](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996744988) and [latest](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52382273451) suites each ran 34 cases five times. Values are medians of case p50 / p95 in milliseconds.

| Metric | Original | Latest |
| --- | ---: | ---: |
| End-to-end replay | 11.5 / 42 | 8.5 / 30 |
| Pipeline overhead | 7.5 / 36.5 | 6 / 29.5 |
| Accepted cases | 22/34 | 22/34 |
| Timing budget breaches | 0 | 0 |

All 136 repeat answers matched. Seven plans, three edits and two delegations still exceeded the recorded turn limits.

<details>
<summary>Planning by host and timing by phase (p50 / p95 ms)</summary>

| Planning task | Original | Latest |
| --- | ---: | ---: |
| VSIX | 31 / 69 | 13 / 31 |
| Web Canvas | 47 / 95 | 10 / 39 |
| Cloud | 156 / 223 | 70 / 112 |
| Browser worker | 12 / 48 | 9 / 40 |
| Workforce | 14 / 45 | 15 / 37 |
| On-prem | 21 / 44 | 10 / 25 |
| Rovr | 11 / 42 | 8 / 38 |

The shared kernel groups the original 16 steps into six phases. Phase timers overlap. Context measures packing alone.

| Phase across all cases | Original | Latest |
| --- | ---: | ---: |
| Admit | 1 / 5 | 1 / 5 |
| Context | 0 / 9 | 0 / 3 |
| Model turn | 4 / 28 | 4 / 21 |
| Dispatch | 4 / 47 | 3 / 32 |
| Finish check | 0 / 1 | 0 / 1 |
| Settle | 0 / 2 | 0 / 2 |

</details>

## Reproduce

Run `pnpm --dir packages/pipeline-bench bench --mode replay` for all seven hosts. For live timing, use the [benchmark workflow](../../.github/workflows/pipeline-bench.yml) with `mode=live`, `surface=vscode,canvas`, `prompt=plan-only`, `model=claude-haiku-5-5` and `runs=3`.

In VSIX or Web, use `/improve <scope>` to inspect the code with deterministic tools, benchmark one change at a time and verify equivalent results. Repeat the same workload and compare latency, memory and output before committing.

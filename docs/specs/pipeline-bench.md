# Shared agent pipeline and benchmark

**First baseline vs. latest replay · 26 December 2026**

| End-to-end latency | First baseline `4d7ef0031` | Latest `e258cad33` | Change | Change (%) |
|---|---:|---:|---:|---:|
| Median (p50) | 11.5 ms | 9 ms | −2.5 ms | −21.7% |
| 95th percentile (p95) | 42 ms | 32 ms | −10 ms | −23.8% |

The preceding hosted replay measured 11 / 38 ms. Other hosts also ran faster, so use the paired cloud measurements in §3 to estimate the effect of the admission change. All 34 cells met timing budgets in the latest replay. **22 of 34 passed acceptance (64.7%)**. Seven planning, three single-edit and two child-task cells exceeded turn limits.

## 1. Overall performance

The original baseline and the three most recent completed main-branch replays appear below, oldest first. Times are **p50 / p95 in milliseconds**. Each replay covers 34 prompt and host combinations, called cells, with five executions each. Replay excludes live inference. A dash means unmeasured.

| Metric | Original `4d7ef0031` | [3a2dffe0c](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51990361437) | [ad42acb65](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51993068629) | [e258cad33](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51996309896) |
|---|---:|---:|---:|---:|
| End-to-end time | 11.5 / 42 | 11 / 38.5 | 11 / 38 | 9 / 32 |
| End-to-end change vs. original (p50 / p95) | Baseline | −4.3% / −8.3% | −4.3% / −9.5% | −21.7% / −23.8% |
| Pipeline overhead | — | 7.5 / 34 | 7 / 33 | 6.5 / 29.5 |
| Cloud model setup | — | 11 / 20 | 11 / 20 | 9 / 15 |
| Accepted cells | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | — | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | — | 1,014 | 1,150 | 875 |
| Of which `run_command` (ms) | — | 341 | 332 | 283 |
| Requests differing from first repeat | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first repeat | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first repeat | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead figures are medians of cell percentiles. Cloud setup pools 30 executions. Each consistency count compares the last four repeats with the first within eligible cells. Recorded replies can mask request differences, so live answer consistency remains unverified.

## 2. The 16 steps before and after

The seven hosts share one kernel. **Six phases** group the original 16 trace steps and substeps 9a–c. The reduction comes from doing less repeated work while retaining the timing detail and Stop support.

| Phase | Steps and measured work | Executions per run | 3a2dffe0c | ad42acb65 | e258cad33 |
|---|---|---:|---:|---:|---:|
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 5 | 1 / 5 | 1 / 6 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 3 | 0 / 4 | 0 / 3 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 5 / 27 | 6 / 26 | 4 / 21 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 3 / 43 | 3 / 40 | 3 / 35 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 3 | 0 / 3 | 0 / 2 |

Phase times are p50 / p95 ms. Sum component samples by repeat within each cell, then pool observed executions and take nearest-rank percentiles. Context measures packing alone because the direct-answer timers include settlement. Do not add the rows. Host operations overlap, and these measurements do not capture exclusive wall time.

<details>
<summary>Original execution timings and the last three runs by step (p50 / p95 ms)</summary>

| Step | Original | 3a2dffe0c | ad42acb65 | e258cad33 | Latest − first (ms) |
|---|---:|---:|---:|---:| ---: |
| 1 · Host setup | 1 / 3 | 1 / 3 | 1 / 3 | 1 / 3 | 0 / 0 |
| 2 · Route | 0 / 2 | 0 / 3 | 0 / 2 | 0 / 2 | 0 / 0 |
| 3 · Prefetch answer | 0 / 2 | 1 / 3 | 0 / 3 | 0 / 2 | 0 / 0 |
| 4 · Memory answer | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 5 · Restore | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 0 |
| 6 · Compose | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 7 · Plan work | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 0 |
| 8 · Context pack | 0 / 9 | 0 / 3 | 0 / 4 | 0 / 3 | 0 / −6 |
| 9 · Model request | 4 / 28 | 4 / 23 | 4 / 23 | 3 / 17 | −1 / −11 |
| 10 · Dispatch | 4 / 47 | 3 / 43 | 3 / 40 | 3 / 35 | −1 / −12 |
| 11 · Spawn | 5 / 11 | 4 / 10 | 4 / 9 | 3 / 9 | −2 / −2 |
| 12 · Ledger | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 13 · Close-out | 0 / 3 | — | — | — | — |
| 14 · Store save | 0 / 2 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / −1 |
| 15 · Grade | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 16 · Outcome | 0 / 8 | 0 / 6 | 0 / 5 | 0 / 5 | 0 / −3 |
| ✕ · Stop | 0 / 2 | 0 / 2 | 1 / 2 | 0 / 2 | 0 / 0 |

Negative changes mean less time. Zero is a measured millisecond value. Close-out was absent from the three recent traces. The original build did not separately time selection, compaction and decision.

</details>

## 3. Measured improvements

### Cloud end-to-end replay (`e258cad33`)

Cloud admission now reads the principal, grants and limits with the execution and ticket on every tick. Reopening an unchanged binding takes one statement including admission, down from six. New grants and missing limits are still persisted. The host checks the tenant and execution before using the snapshot.

Local Windows comparison against `4b856fa80` with the full cloud driver, PGlite and recorded responses. Each prompt ran in 30 alternating pairs grouped by prompt and 30 more interleaved across prompts, after two warm-up pairs per prompt in each schedule. The table pools individual end-to-end durations using nearest-rank p50 / p95 in ms. Section 1 uses medians across hosted cells.

| Prompt | Before | After | Faster pairs |
|---|---:|---:|---:|
| Greeting | 22 / 37 | 21 / 41 | 26/60 |
| Memory recall | 35 / 69 | 35 / 66 | 35/60 |
| Planning | 104 / 181 | 98 / 147 | 40/60 |
| Read only | 59 / 87 | 52 / 74 | 47/60 |
| Single edit | 122 / 184 | 108 / 157 | 43/60 |
| Stop mid-run | 41 / 64 | 39 / 58 | 38/60 |
| **All six** | **54 / 146** | **51 / 133** | **229/360** |

Total time fell from 24.713 to 22.513 seconds (8.9%). Grouped p50 / p95 fell from 58 / 166 to 52 / 142 ms and interleaved from 47 / 133 to 46 / 120 ms. Greeting p95 regressed. The interleaved planning p95 also rose from 126 to 157 ms.

Answers, tool sequences and turn counts matched in 360/360 pairs. Both versions passed all 60 edit verifications. Request hashes differed in 141 pairs. The sampled planning and edit requests contained distinct assigned ticket IDs. These replays establish no change in live model behavior.

### Workspace discovery and map consistency (`ad42acb65`)

Local Windows measurements, 20 alternating pairs after two warm-ups. Times are p50 / p95 ms. The Node workspace lists up to four directories concurrently and consumes results in breadth-first order. Other hosts remain serial unless they opt in.

| Workload | Before | After | Median change |
|---|---:|---:|---:|
| List `agent-run/src`, 158 files | 8.61 / 11.17 | 5.60 / 6.18 | −35% |
| List `agent-tools/src`, 788 files | 12.42 / 18.99 | 8.08 / 9.06 | −35% |
| List basic replay fixture, 2 files | 0.104 / 0.132 | 0.105 / 0.177 | +1% |
| Full `repo_map`, `agent-run/src` | 194.41 / 392.14 | 193.39 / 272.27 | −0.5% |
| Full `repo_map`, `agent-tools/src` | 1,158.71 / 1,701.39 | 1,201.61 / 1,492.94 | +3.7% |
| Simulated 64-file map, exact two-file byte limit | 64.04 / 80.09 | 16.27 / 32.10 | −75% |

The two larger listings improved in 20/20 pairs each. Full maps improved in only 11/20 and 9/20 pairs respectively, with identical output. The larger map's median regressed. No consistent full-map speedup was measured.

The simulation delayed reads and alternated which file finished first. Charging bytes in listing order reduced distinct outputs from two to one. Once the budget filled, reads stopped after the first 16-file batch instead of fetching all 64. Production uses a 24 MiB budget. This case measures exact exhaustion only.

### Earlier isolated changes

These comparisons isolate one change at a time. They use different workloads, so the savings cannot be added to predict end-to-end latency.

| Workload | Before | After | Improvement |
|---|---:|---:|---:|
| Setup and policy passes, 20-step continuous run | 21 | 1 | 95% fewer |
| Snapshots, 20-step non-durable run | 20 | 1 | 95% fewer |
| Full tool selections, 2,000 calls | 2,400 | 206 | 91% fewer |
| Packed transcript reads per fitting row | 4 | 1 | 75% fewer |
| Routing decisions for three request types | 6 | 3 | 50% fewer |
| Git calls to rerun a cached check after an edit | 6 | 4 | 33% fewer |
| Snapshot time for 1,000 writes, local median | 76.83 ms | 9.90 ms | 87% less time |

Snapshot time improved in all nine alternating pairs. The live run kept two path indexes instead of rebuilding 2,000. The store still received complete, independent snapshots. The measurement excludes persistence and resume.

## 4. Where the time goes now

Dispatch and model turns have the longest tails. In the latest run, `run_command` took 283 of 875 dispatch milliseconds (32%). Cloud setup took 9 / 15 ms. Historical request comparisons found 115 changed hashes and 275 requests without a recorded reference in each run. These counts measure drift from the recording separately from repeat consistency.

## 5. Acceptance criteria for every pipeline change

Measure one change at a time on the same workload. Capture work counts, p50/p95, allocations, database reads and writes, model turns, prompt tokens and cache use. Preserve policy checks, cancellation, deterministic verification and durable resume. Report regressions and missing evidence. Keep budgets and baselines fixed during comparisons.

## 6. How the benchmark works

### Hosts and prompts

VS Code, Rovr, Canvas, browser worker, cloud, on-prem and workforce share one kernel. The suite covers greeting, memory recall, reading, planning, single and multiple edits, child tasks and Stop. Host capabilities determine which combinations run. See [drivers](../../packages/pipeline-bench/src/benchTargets.json), [host profiles](../../packages/pipeline-bench/src/surfaceProfile.json) and [prompts](../../packages/pipeline-bench/src/suite).

Run `pnpm --dir packages/pipeline-bench bench --mode replay` for recorded responses and `pnpm --dir packages/pipeline-bench bench performance` for registry growth. CI checks [budgets](../../packages/pipeline-bench/baseline.json), new consistency findings and growth. Use `analyze_run_efficiency` for per-run diagnostics. Paid recording and live runs remain paused.

### Diagnostics from a live run

After the owner and children settle, use **Copy diagnostics** in Web or VS Code. Remove private content before sharing the execution path, `pipeline.acceptance`, `workflow.metrics` or JSON.

## 7. Open work

- Reach 34/34 accepted. Planning, single-edit and child tasks use 4, 6 and 8 turns against limits of 2, 4 and 6. Keep all cells and verify changes with fresh recordings when authorized.
- Identify which masked request fields vary by lane and turn. Check the cloud audit source and the five editing cells that flagged `tests-added`.
- Separate process startup from verifier execution, time cloud admission through kernel readiness, and measure durable storage separately from snapshot copying.
- Finish the nested-scan review and measure device, GPU utilization, memory and token throughput when live inference resumes.

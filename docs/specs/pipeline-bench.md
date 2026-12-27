# Shared agent pipeline and benchmark

**First baseline vs. latest replay · 26 December 2026**

| End-to-end latency | First baseline `4d7ef0031` | Latest `dbb3d9853` | Change | Change (%) |
| --- | ---: | ---: | ---: | ---: |
| p50 | 11.5 ms | 9.5 ms | −2 ms | −17.4% |
| p95 | 42 ms | 31.5 ms | −10.5 ms | −25% |

The median held at 9.5 ms versus the preceding run. The p95 fell by 5 ms. **22/34 cells passed acceptance.** The standard replay uses signed-out VSIX and guest Web Canvas. See [the paired measurements](#vsix-and-web-canvas) for the effect of overlapping VSIX startup reads and caching Web catalog data.

## 1. Overall performance

The original baseline and the three most recent completed main-branch replays appear below, oldest first. Times are **p50 / p95 in milliseconds**. Each replay covers 34 prompt and host combinations, called cells, with five executions each. Replay excludes live inference. A dash means unmeasured.

| Metric | Original `4d7ef0031` | [e258cad33](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51996309896) | [c57db1a03](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51997536880) | [dbb3d9853](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52030767214) |
| --- | ---: | ---: | ---: | ---: |
| End-to-end time | 11.5 / 42 | 9 / 32 | 9.5 / 36.5 | 9.5 / 31.5 |
| End-to-end change vs. original (p50 / p95) | Baseline | −21.7% / −23.8% | −17.4% / −13.1% | −17.4% / −25% |
| Pipeline overhead | — | 6.5 / 29.5 | 6.5 / 33 | 7 / 30 |
| Cloud model setup | — | 9 / 15 | 11 / 18 | 10 / 16 |
| Accepted cells | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | — | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | — | 875 | 1,275 | 954 |
| Of which `run_command` (ms) | — | 283 | 319 | 329 |
| Requests differing from first repeat | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first repeat | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first repeat | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead figures are medians of cell percentiles. Cloud setup pools 30 executions. Each consistency count compares the last four repeats with the first within eligible cells. Recorded replies can mask request differences, so live answer consistency remains unverified.

| Host | e258cad33 | c57db1a03 | dbb3d9853 |
| --- | ---: | ---: | ---: |
| VSIX | 12 / 36 | 17.5 / 43.5 | 16 / 38 |
| Web Canvas | 3 / 34 | 4 / 43 | 3 / 42 |
| Cloud | 33.5 / 45.5 | 41 / 55.5 | 35.5 / 53.5 |
| Browser worker | 5.5 / 30.5 | 5 / 39 | 6 / 35.5 |
| Workforce | 3 / 7 | 5 / 9 | 4 / 7 |
| On-prem | 11 / 15 | 12 / 17 | 10 / 21 |
| Rovr | 2 / 27 | 2 / 29 | 2 / 28 |

Each host row gives the median of its prompt percentiles. Hosts have different workloads. Runner variability affects comparisons between builds.

## 2. The 16 steps before and after

The seven hosts share one kernel. **Six phases** group the original 16 trace steps and substeps 9a–c. The trace retains all 16 step definitions and Stop support. The savings come from removing repeated work and overlapping independent reads.

| Phase | Steps and measured work | Executions per run | e258cad33 | c57db1a03 | dbb3d9853 |
| --- | --- | ---: | ---: | ---: | ---: |
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 6 | 1 / 5 | 1 / 5 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 3 | 0 / 3 | 0 / 3 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 4 / 21 | 5 / 26 | 5 / 21 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 3 / 35 | 3 / 38 | 3 / 40 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 2 | 0 / 3 | 0 / 2 |

Phase times are p50 / p95 ms. Sum component samples by repeat within each cell, then pool observed executions and take nearest-rank percentiles. Context measures packing alone because the direct-answer timers include settlement. Do not add the rows. Host operations overlap, and these measurements do not capture exclusive wall time.

<details>
<summary>Original execution timings and the last three runs by step (p50 / p95 ms)</summary>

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

Negative changes mean less time. Zero is a measured millisecond value. Close-out was absent from the three recent traces. The original build did not separately time selection, compaction and decision.

</details>

## 3. Measured improvements

### VSIX and Web Canvas

The [paired replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52030291081) compared the old and new catalog loaders on one hosted runner. Each prompt had two warm-up pairs and 15 measured pairs in alternating order. Times are pooled end-to-end p50 / p95 in ms, including simulated service waits and recorded model responses. The fixtures supplied no extra account tools. This measures the catalog paths inside a full prompt, excluding live inference, real authentication and UI rendering.

| Host and workload | Before | After | Faster pairs | Total time saved |
|---|---:|---:|---:|---:|
| VSIX, eight prompts | 41 / 98 | 23 / 66 | 120/120 | 2,545 ms (37.5%) |
| Web Canvas, three prompts, warm cache | 15 / 47 | 3 / 36 | 45/45 | 530 ms (47.2%) |
| VSIX planning | 52 / 57 | 33 / 35 | 15/15 | 294 ms |
| Web planning | 45 / 48 | 33 / 44 | 15/15 | 166 ms |

VSIX overlaps account, Desktop and Agent Flow reads (12, 8 and 10 ms simulated waits). Web reuses the tool list for up to 60 seconds per endpoint and session, rebuilding actions each turn. With a 12 ms simulated list call, Web made 51 reads before and one after including warm-ups. The first load still pays for a read. Changes to the server catalog can take up to a minute to appear.

All 165 pairs matched on answer text, tool sequence, model turn counts and verification results. A separate check corrected three explicit read-only planning requests while preserving four change requests. Replays use recorded model turns, so a live reduction in turns remains unverified.

### Other measured changes

| Workload | Before | After | Result |
|---|---:|---:|---|
| Cloud, six prompts, 360 alternating pairs | 54 / 146 ms | 51 / 133 ms | 8.9% less total time, 229 faster pairs, greeting p95 rose 37 → 41 ms |
| Cloud reopening an unchanged binding | 6 statements | 1 statement | Includes admission |
| Workspace listings, 158 / 788 files, median | 8.61 / 12.42 ms | 5.60 / 8.08 ms | Both faster in 20/20 pairs |
| Full map, 788 files, median | 1,159 ms | 1,202 ms | 3.7% slower, identical output |
| Simulated map at byte limit, 64 files | 2 outputs | 1 output | Listing order now decides which files fit |
| Policy passes and snapshots, 20-step non-durable run | 21 and 20 | 1 each | Repeated work removed |

Cloud and workspace measurements used local Windows runs. All 360 cloud pairs matched on answers, tool order and turns. These workloads differ, so their savings cannot be added.

## 4. Where the time goes now

Dispatch p95 rose from 38 to 40 ms while the turn phase fell from 26 to 21 ms. Planning still took 25 / 39 ms on VSIX, 29 / 64 ms on Web Canvas and 64 / 102 ms on cloud. In the latest run, `run_command` accounted for 329 of 954 dispatch milliseconds. Cloud setup took 10 / 16 ms. Against the recordings, 115 request hashes changed and 275 had no recorded reference.

A [separate diagnostic replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52028965970) traced Web Canvas, browser worker and Rovr repeat differences to conversation keys. VSIX also varied in child-task messages. Cloud requests varied in ticket identifiers and sometimes in tool lists. Conversation keys preserve chat isolation. The diagnostic run failed its timing gate and is excluded from performance comparisons.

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
- Investigate cloud tool-list variation and child-task messages. Check the cloud audit source and the five editing cells that flagged `tests-added`.
- Separate process startup from verifier execution, time cloud admission through kernel readiness, and measure durable storage separately from snapshot copying.
- Finish the nested-scan review and measure device, GPU utilization, memory and token throughput when live inference resumes.

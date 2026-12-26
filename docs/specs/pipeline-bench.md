# Shared agent pipeline and benchmark

## Results at a glance · 26 December 2026

**The original 16 numbered steps, plus substeps 9a–c, group into six execution phases.** All seven hosts share one kernel. The [latest successful replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51988617980) measured **12.5 ms p50 / 44 ms p95** (median across 34 cells), with **22/34 accepted**, no new findings and no timing breaches. The trace still exposes every step, and Stop remains available throughout. On the 20-step fixture, setup and policy composition fell from **21 passes to 1**. The run still made all 21 model requests and checked all 20 tool calls.

| Phase | Original steps | Reduction measured |
|---|---|---|
| Admit | 1, 2, 5–7, opening | VS Code checks policy first, overlaps four setup tasks and builds the catalog after directives resolve. Cloud identity binding fell from 6 statements to 5, and the separate task read from 1 to 0. |
| Context | 3, 4, 8 | A greeting avoids 3 kernel context calls and 1 Brain recall. |
| Turn | 9, 9a–c | Tail renders fell from 2 to 1. A fitting transcript with short results went from 4 packed-array reads per row to 3, then 1 (10, 100 and 1,000 rows). |
| Dispatch | 10, 11 | For 2,000 calls with whole results, full tool selections fell from 2,400 to 206. |
| Finish check | 12, 13 | A verified reply records one decision and one close-out. The two used to share a label. |
| Settle | 14–16 | A 20-step non-durable run took 1 snapshot instead of 20. Durable runs keep their checkpoints. |

### Execution time before and after

Each row compares the same workload. Times are in milliseconds. The first two rows are local paired tests. The hosted rows use eight alternating pairs on one runner per experiment. Stage totals sum the samples within a run.

| Workload | Before | After | Result |
|---|---:|---:|---|
| 20-step run, p50 / p95 | 2.44 / 3.77 | 2.18 / 3.24 | Faster in all 7 pairs |
| 20-write checkpoint run, p50 / p95 | 7.88 / 13.21 | 6.34 / 10.85 | p50 fell 19.5% |
| [First five fixes](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51869027264), sum of 34 cell p50s | 598 | 598 | No overall gain. Median cell p95 rose from 33.5 to 36.5. |
| Same experiment, context pack total | 190 | 159 | Faster in all 8 pairs |
| [Continuous kernel](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51896616805), settle total across 23 non-durable cells | 91.5 | 80.0 | Faster in all 8 pairs |
| [Cloud admission](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51966514280), model setup total across 140 samples | 642.5 | 561.5 | Faster in all 8 pairs, median paired reduction 12.7% |
| Same cloud experiment, median cell p50 / p95 | 8.5 / 33.5 | 8.5 / 33.5 | Sum of cell p50s fell from 552 to 543.5. |

**End-to-end replay.** The original build measured **11.5 / 42 ms** and the latest measured **12.5 / 44 ms**. These are separate hosted runs. Runner variation and intervening changes prevent attributing the difference to consolidation alone. Replay excludes live inference. See §3 for build history.

### Phase timings and coverage

Each hosted replay used 34 prompt and host combinations × five repeats. The columns show [before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51983543851), [after 1–2](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51987480553), [after 3](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51988050687) and [after 4–5](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51988617980). Priorities are numbered in §4. The third run was cancelled after reporting all cells. Values are p50 / p95 milliseconds for the measured work in each phase.

| Phase | Before | 1–2 | 3 | 4–5 | n | Included spans |
|---|---:|---:|---:|---:|---:|---|
| Admit | 1 / 4 | 1 / 6 | 1 / 5 | **1 / 6** | 170 | surface, route, start, compose, work, opening rows |
| Context | 0 / 3 | 0 / 3 | 0 / 4 | **0 / 4** | 135 | context_pack. The 35 greetings bypass packing. |
| Turn | 4 / 20 | 5 / 24 | 7 / 34 | **7 / 33** | 110 | tool_selection, turn_compaction, turn_decision, model_request, model_synthesis |
| Dispatch | 3 / 35 | 3 / 37 | 3 / 44 | **3 / 40** | 110 | dispatch, including nested spawn |
| Finish check | 0 / 1 | 0 / 1 | 0 / 1 | **0 / 1** | 75 | ledger, finish gate, live_children, signoff_check |
| Settle | 0 / 2 | 0 / 2 | 0 / 3 | **0 / 3** | 170 | settle, including save and grading |

To reproduce, use each artifact’s `bench-report.json`. Within each cell, sum the listed `stages[].samples` by repeat index, then pool the observed executions and take nearest-rank percentiles. Every present series had five samples. A zero is a measured millisecond value. Missing phases have no sample. The headline instead takes the median of cell percentiles.

These are component timings. The report lacks the span boundaries needed for exclusive wall time. Do not add the rows. The kernel includes dispatch and finish checks. The verified-reply wrapper includes finish checks. The two direct-answer timers wrap settlement. Delivery (`outcome`, **0 / 7 ms**) can overlap settlement. Host operations can run concurrently or outside `surface`. Cloud model setup alone measured **13 / 21 ms** over 30 executions, compared with 9 / 15 before the follow-up. Track it separately from shared admission.

**Write tracking.** One local trial of `rememberWrite` wrote each path twice without intervening reads. At 100, 1,000 and 10,000 paths, times fell from 2.85, 32.33 and 864.92 ms to 2.55, 9.51 and 82.60 ms. Consecutive writes now update an ordered set. A host read or checkpoint materializes the array, so these times exclude checkpoint costs.

**Acceptance** stayed at 22/34. All 12 misses exceed turn limits across seven planning, three single-edit and two child-task cells. Recorded model replies keep the replay repeatable. They cannot establish that a live model would produce the same answer on every host. See §4 for the consistency review.

History for each change is in `git log` and in [DONE.md](../../DONE.md#shared-agent-pipeline-and-web-workspace). This document holds only the current design, the results and the open work.

## 1. Goal

Run every Builderforce client and execution host through the same entry, policy and tool definitions. Remove repeated work from the 16-step pipeline. Measure every step and every change on the same replay workload. Gate the measurements in CI.

```mermaid
flowchart LR
  W["Web: Canvas and browser worker"] --> B["Brain startRun"]
  R["Rovr"] --> B
  V["VSIX"] --> B
  B --> O["openRun"]
  H["Cloud, on-prem and workforce hosts"] --> O
  O --> A["runAgent"] --> K["runAgentLoop"] --> T["Shared tool registry and policy"]
```

## 2. The 16 steps: before and after

The 16 step labels remain available for diagnosis.

The kernel prepares once per invocation. A durable resume remains a new invocation. VS Code checks policy before starting directives, grounding, identity and model setup. The catalog depends on directives (`clients/vscode/src/brain/hostSetup.ts`). A greeting still restores state and prepares the opening, then bypasses context packing and the model loop. A memory answer can use the pack. Both paths settle.

```mermaid
flowchart TB
  subgraph Before["Before (4d7ef0031): a 20-step run"]
    b1["1 · Six setup reads, one after another"] --> b2["2 · Route"]
    b2 --> b5["5–7 · Restore state, compose policy, plan work<br/>21 times each"]
    b5 --> b9["9 · Kernel turn<br/>rebuilds 6 per-run caches every step"]
    b9 --> b10["10 · Dispatch"] --> b14["14 · Save checkpoint<br/>and write one row per span"]
    b14 -->|next step| b5
    b14 --> b16["15–16 · Grade and deliver"]
  end
  subgraph After["Current · continuous non-durable run"]
    a1["1 · Host policy and setup"] --> a2["2 · Route"]
    a2 --> a5["5–7 · Prepare once per invocation"]
    a5 --> a34{"Greeting?"}
    a34 -->|yes| a14
    a34 -->|no| pack["8 · Pack context"]
    pack --> local{"Direct answer?"}
    local -->|yes| a14
    local -->|no| a9["9 · Kernel turn"]
    a9 --> a10["10 · Dispatch"] -->|next turn| a9
    a9 --> finish["12–13 · Finish check"] --> a14["14–16 · Settle, grade and deliver once"]
  end
```

**What runs where.** Counts use the 20-step fixture unless specified. Timings are pooled p50 / p95 milliseconds for the indicated span. Original is `4d7ef0031`, current is `c6cc939a5`. An absent span is unmeasured.

| # | Step | What it does | Runs before → after | Original | Now |
|---|---|---|---|---:|---:|
| 1 | surface (host setup) | Policy gates, directives, grounding, identity, tool catalog, model setup | 6 sequential reads → gates first, then overlapping work; setup spans across the bench 465 → 235 (−49.5%); the catalog is cached by version token | 1 / 3 | 1 / 3 |
| 2 | route | Quick or full pipeline | once → once | 0 / 2 | 0 / 2 |
| 3 | answered_prefetch | Settlement after a deterministic answer | not on every host → on all hosts through agent-run; `greeting` takes 0 model turns everywhere | 0 / 2 | 1 / 3 |
| 4 | answered_memory | Settlement after a memory answer | not on every host → on all hosts; `memory-recall` takes 0 model turns everywhere | 0 / 1 | 1 / 1 |
| 5 | start | Run id, journal, change set, state restore | 21 → 1 (−95%) | 0 / 0 | 0 / 1 |
| 6 | compose | Compose the policy modules | 21 → 1 (−95%) | 0 / 0 | 0 / 0 |
| 7 | work | Load the work ledger, plan validation | re-planned after each yield (5) → once | 0 / 0 | 0 / 1 |
| 8 | opening · context_pack | Opening rows and the context pack | once → once; a greeting is answered first and skips the pack, PreFetch and recall (kernel 3 → 0 calls, Brain preamble recall 1 → 0) | 0 / 9 | 0 / 4 |
| 9 | kernel · model_request | One model turn | 21 → 21 requests; the 6 per-run caches are no longer rebuilt each step; a retry or coder hand-off no longer re-renders the context | 4 / 28 | 5 / 28 |
| 9a–c | tool_selection · turn_compaction · turn_decision | The turn's tool menu, compaction, and model decision | newly timed | — | 1 / 5 · 0 / 2 · 0 / 2 |
| 10 | dispatch | Gate each tool call, then run it | 20 → 20 calls; the gates are unchanged | 4 / 47 | 3 / 40 |
| 11 | spawn | Start sub-agents | unchanged | 5 / 11 | 5 / 12 |
| 12 | ledger | Open-work check before finishing | unchanged | 0 / 1 | 0 / 1 |
| 13 | finish · close_out | Close-out only | Decision and close-out now have distinct labels. The finish gate and verified_reply each measured 1 / 3 ms. | 0 / 3 | Not observed |
| 14 | settle · store_save | Checkpoint write inside settlement | non-durable stores (Brain, agent reply, every on-prem store) snapshot only at the terminal settle: 20 / 200 / 1,418 → 1 / 1 / 1; durable stores and cloud unchanged; span rows: one per closed span → 0 | 0 / 2 | 0 / 1 |
| 15 | grade | Build the outcome row | trace and efficiency report computed once, at settle | 0 / 1 | 0 / 1 |
| 16 | outcome | Deliver the answer | delivers the trace once in the final payload | 0 / 8 | 0 / 7 |
| ✕ | user_stop | Stop from any step; the whole tree settles | unchanged | 0 / 2 | 0 / 2 |

Run-delta, 500 → 2,000 statements. Counted work grew 15.87× → 3.98× for unclosed fetch calls, 15.93× → 4.01× for selects and 15.94× → 3.98× for raw SQL tails. Nested rejection handlers grew 3.99× → 4.07×. All 74 rules agreed on 24,000 generated inputs.

**Removed internal work** (no separate timer, so its effect shows in the paired run totals):

| Work | Before | After |
|---|---|---|
| Rebuild route inputs and surface modules after the opening | 5 per run | removed; bound once per invocation |
| Build a fresh default state over the saved one | 5 per run | removed |
| Replace the run-state object after every step, discarding 6 identity-keyed caches | every step | one live state per invocation |
| Re-render the context on a provider retry or coder hand-off | 1 per extra request | removed |
| Write one telemetry row per closed span (cloud `timelineSink`, on-prem `persistSpan`) | 1 per span | 0 |
| Parse the trace separately for the path and the summary | 2 passes | 1 pass |

### How the 16 trace steps map to six phases

The trace preserves diagnostic detail within the six phases above. The runtime registry in `packages/agent-run/src/telemetry/workflowRegistry.ts` defines the stage and operation names. Combining labels into a single `prepare` span would hide the source of regressions without removing work. Keep the phase grouping in reports while individual timings remain useful.

**Required safeguards**
- Policy gates first, failing closed.
- Governance before every tool call.
- A durable checkpoint before the outcome on hosts that persist.
- Cancellation at every boundary.
- The cross-surface parity check.

**Earlier verification, 25 December 2026.** A2, A3, A5/A6, A7 and A8 are on main and reviewed. 16 of the tests that came with them failed in CI. All 16 were errors in the tests or in the oracle list, not in the pipeline; the repair is on main (65a14b843). Measured with harnesses on the real kernel, before = the code each fix replaced:

| Fix | Operation | Before | After | Output |
|---|---|---|---|---|
| A2 | checkpoint snapshots, 20 / 200 / 2,000 steps | 20 / 200 / 1,418 | 1 / 1 / 1 | same requests and outcome |
| A2 | rows copied, same sizes | 2,240 / 202,400 / 6,430,862 | 207 / 2,007 / 5,741 | — |
| A3 | tail renders per turn, 1 / 10 / 100 KB tail | 2 | 1 | request sha256 identical |
| A5/A6 | full tool selections, 2,000 calls | 2,400 | 206 (whole results) / 200 (oversized results) | same tools advertised and loaded |
| A5 | transcript rows read for pins, 2,000 calls | 240,800 | 200 | same pins |
| A7 | `close_out` spans in a verified-reply step | 2 | 1 + 1 `verified_reply` | same finish events |
| A8 | greeting: pack / PreFetch / recall / Brain recall | 1 / 1 / 1 / 1 | 0 / 0 / 0 / 0 | same text |
| tokenMemo | `toRunRow` per fitting turn, 100 / 1,000 / 10,000 rows | 100 / 1,000 / 10,000 | 0 | exact counts |

Local time for the same operations:

| Operation | Before | After |
|---|---:|---:|
| Tail work per turn, 1 / 10 / 100 KB | 9.2 / 13.2 / 71.6 µs | 4.8 / 6.4 / 24.5 µs |
| Tool selection, 2,000 calls, whole results | 240–303 ms | 51–68 ms |
| Tool selection, 2,000 calls, oversized results | 592–602 ms | 119–131 ms |
| Fitting turn, 1,000 / 10,000 rows | 2.53 / 28.43 ms | 1.56 / 10.96 ms |

Retained memory changed by −0.1% to +12.9%, which is within the noise of that measurement. Peak memory is `unmeasured`.

**Hosted replay, one phase at a time** (34 cells × 10 repeats per phase, each phase stacked on the one before):

| Phase added | Median cell p50 / p95 (ms) | Overhead p50 / p95 (ms) | `route` total, not changed by any phase (ms) | Budget breaches |
|---|---:|---:|---:|---:|
| Base (ab1747c12) | 6 / 25 | 5 / 23 | 126 | 0 |
| Compute telemetry | 8 / 32 | 5 / 29 | 134 | 0 |
| Context (A8) | 11 / 41 | 7 / 38 | 173 | 0 |
| Turn memos (A5/A6) | 9 / 29 | 6 / 26 | 126 | 0 |
| Turn tail (A3) | 8 / 33 | 5 / 29 | 132 | 0 |
| Dispatch | 9 / 33 | 6 / 30 | 132 | 0 |
| Finish check (A7) | 11 / 44 | 7 / 42 | 188 | 2 |
| Settle (A2), all phases | 8 / 29 | 5 / 27 | 115 | 0 |

- **Proven by counts:** `context_pack` samples fell from 340 to 270, because greetings skip the pack. The 20 `finish:close_out` samples of the verified reply became 20 `verified_reply`. Every phase made the same 82 model turns and 85 tool calls, with 0 new findings.
- **These times cannot be compared across rows.** Each phase ran on a different runner, and `route`, which no phase changed, moved as much as the changed steps. The two breaches in the finish phase did not recur in the settle phase or in the 16 paired runs below; their cause was not established.

**Paired timing, base against all five phases** (one hosted runner, 8 alternating pairs, 34 cells × 10 repeats per run, run 51869027264; median of the 8 runs):

| Measure | Base | All phases | Faster in |
|---|---:|---:|---:|
| Sum of cell p50 (ms) | 598 | 598 | 5 of 8 |
| Sum of cell p95 (ms) | 1,268 | 1,312 | 5 of 8 |
| Sum of overhead p50 (ms) | 504 | 502 | 5 of 8 |
| `context_pack` total (ms) | 190 | 159 (−16%) | 8 of 8 |
| `settle` total (ms) | 185 | 180 (−4%) | 7 of 8 |
| `tool_selection` total (ms) | 187 | 194 | 2 of 8 |
| `route` total, control (ms) | 134 | 136 | 3 of 8 |

- **Result:** the phases remove work, but not a measurable share of a replay's total time. The replay's runs are short (at most 8 turns), so savings that grow with the length of a run (the settle snapshots and the memos) barely show; the local harness table above measures those.
- **Median cell p95 rose in all 8 pairs** (33.5 → 36.5 ms). The first context-pack build is a one-time warm-up. Greetings no longer build a pack, so `cloud/memory-recall` now pays it (first build 4–5 → 9–10 ms). Greeting and memory-recall together are unchanged (107 → 106 ms).
- The phases were first written as one batch, which is why they had to be separated afterwards. `AE-G118` in [ROADMAP.md](../../ROADMAP.md) tracks making the runtime prevent that.

**Checkpoint check.** `surfaceProfile.json` declares which surfaces keep a durable checkpoint (cloud and workforce). A replay fails with a `durableStore` finding when a surface's completed `store_save` spans say otherwise. Proven by replaying two deliberately broken branches: cloud gave 6 `durableStore` findings and workforce gave 5. The older path check caught 4 of the 6 on cloud and none on workforce.

The same declaration says how a surface crosses its steps: a durable one settles and reopens the kernel once per step, any other stays in one kernel loop. The compared path leaves that crossing out, so the two kinds share one path. A surface that makes the wrong one fails with a `stepBoundary` finding: a step entered with no settle, a settle repeated with no model request in between, or a settle mid-run on a store that keeps nothing.

**A1 is built:** a run whose store keeps nothing takes all its steps in one kernel loop (`openRun.ts`). On a scripted run of 10, 50 or 200 steps, kernel entries and settles fall from one per step to one per run, with the same requests, transcript and events.

**A1 paired timing** (one hosted runner, 8 alternating pairs, 34 cells × 10 repeats per run, run 51896616805; before = main with only A1's source reverted; medians of the 8 runs, change = median of the paired changes):

| Measure | Before | A1 | Change | Faster in |
|---|---:|---:|---:|---:|
| `settle` total, the 23 non-durable cells (ms) | 91.5 | 80.0 | −12.0% | 8 of 8 |
| `settle` total, the 11 durable cells, unchanged by A1 (ms) | 133.5 | 134.5 | −4.6% | 5 of 8 |
| Sum of cell p50, non-durable (ms) | 362.5 | 357.0 | −1.2% | 5 of 8 |
| Sum of cell p50, all cells (ms) | 776.5 | 779.5 | −0.4% | 5 of 8 |
| Sum of cell p95, all cells (ms) | 1,588.5 | 1,562.0 | −1.0% | 6 of 8 |
| `route` total, control (ms) | 175 | 175 | +0.8% | 3 of 8 |

- **Noise:** the durable cells run the same code in both versions, so their −4.6% (5 of 8) shows how far a stage moves by chance here. The −12.0% is the only change that held in every pair.
- **Result:** A1 removes settle work, too little to show in a replay's total time. The replay's runs have at most 8 turns, and the saving grows with the number of steps.
- **One budget sits on its limit:** `cloud/plan-only` `host_model_setup` p50 measured 16–17 ms against 15 in 3 of 8 runs before and 6 of 8 after. A1 does not change that step or that surface. Its time follows the speed of the hosted machine: over 12 runs it was 8–10 ms on the fastest (replay total 493 ms) and 15–17 ms on the slowest (817 ms), about 2% of the total each time. The budget stays; the work inside the step is being reduced.

Measure durable checkpoints before changing persistence. Revisit the proposed `prepare` span merge last, retaining the individual measurements.

**Kernel review with the deterministic tools.** `bench performance` analysed 37 kernel files:
- 0 failed;
- 278 review findings;
- both probes passed.

The flagged nesting in `runAgentLoop` is linear in the total number of tool calls, so it is not a real O(n³). The real structural item is the per-step checkpoint copy (A2 above, and incremental checkpoints after that).

## 3. Results

**Hosted replay** runs 34 cells × 5 repeats = 170 executions across seven hosts. Model responses are recorded, so these figures exclude inference.

| Build | Median cell p50 / p95 (ms) | Overhead p50 / p95 (ms) | Breaches | New findings | Accepted |
|---|---:|---:|---:|---:|---:|
| 4d7ef0031 (original) | 11.5 / 42 | — | — | — | 22/34 |
| b4317f58f | 13.5 / 52 | — | 0 | 0 | 22/34 |
| f861b2d19 → a9c1046b5 (checkpoint consolidation) | 12.5 / 49.5 → 9.5 / 37.5 | 8 / 42.5 → 6 / 33.5 | 0 | 0 | 22/34 |
| 3704818cf (span trace in the outcome) | 9.5 / 36.5 | 6 / 31 | 0 | 0 | 22/34 |
| 5dd9d6d1a (per-span writes removed) | 9.5 / 35.5 | 7 / 31 | 0 | 0 | 22/34 |
| 55869e0ce (kernel spans added) | 12.5 / 39.5 | 9.5 / 37.5 | 0 | 0 | 22/34 |
| d856b0961 (hosted growth checks) | 12.5 / 45 | 9.5 / 40 | 0 | 0 | 22/34 |
| a97c9e5a7 (per-tool report available) | 8.5 / 29.5 | 6 / 25 | 0 | 0 | 22/34 |
| d5e49bab9 (1–2) | 9.5 / 36.5 | 6.5 / 30 | 0 | 0 | 22/34 |
| 9fd823624 (3, cancelled after report) | 14 / 47 | 9.5 / 40.5 | 1 | 0 | 22/34 |
| c6cc939a5 (4–5) | 12.5 / 44 | 8 / 37.5 | 0 | 0 | 22/34 |

The 55869e0ce row is slower in `dispatch` too, which that change did not touch, so the likely cause is runner variation. No speed-up or slowdown is claimed from it.

**Paired local measurements** were taken in one process, alternating the two versions, which isolates each change from runner noise:

| Change | Measure | Before | After |
|---|---|---:|---:|
| Checkpoint consolidation (20-write run) | elapsed p50 / p95 | 7.88 / 13.21 ms | 6.34 / 10.85 ms (−19.5% / −17.9%) |
| Repeated-work removal (20-step run, 7 pairs) | run p50 / p95 | 2.44 / 3.77 ms | 2.18 / 3.24 ms (7 of 7 pairs faster) |
| Per-span writes removed | telemetry writes per cloud run | 1 per closed span | 0 |

**Efficiency rules** (deterministic, every run, all seven hosts):
- At 5dd9d6d1a all 34 cells are measured, with 0 findings.
- Cloud and on-prem cells measure 3 of the 5 rules.
- The in-process hosts measure 2. They report no write count, so the other rules read `unmeasured`, never 0.

**Duplicates.**
- The 2026-12-22 audit took 102 duplicate groups to 0 in the eight measured directories. It was a net reduction of 476 lines across 153 files.
- The 2026-12-24 session check counted 159 → 159 repo-wide, with no group in touched files.

## 4. Where the time goes now

**Before the follow-up** (`a97c9e5a7`), dispatch was the largest measured part of the loop. Across 110 executions with a kernel, the loop recorded 1,970 ms (12 / 46 ms p50 / p95). Dispatch accounted for 814 ms, model requests 551 ms, tool selection 118 ms, compaction 36 ms and turn decisions 25 ms. Dispatch totals were 481 ms in VS Code and 215 ms on-prem. The five other hosts together took 118 ms.

### Measured follow-up · 26 December 2026

| Priority and workload | Before | After | Verification |
|---|---|---|---|
| 1 · VS Code reruns a cached check after an edit | 3 fingerprints, 6 Git calls | 2 fingerprints, 4 Git calls | Reuse the invalidating read as the pre-command snapshot. The changed check still executes and compares against a fresh post-command snapshot. Nine tests passed. |
| 2 · Construct chat, planning and closing requests | 6 calls to `nextTurn` | 3 calls | Ordinary and closing requests reuse the decision that set sampling and budget. The three roles and forced tool choice matched. 53 tests passed. No measured change to historical request hashes. |
| 3 · Cloud admission with an unresolved submitter lookup | 0 plan reads started before release | 1 plan read started before release | The two independent reads now overlap. Both versions issued one read each and kept the Free plan closed to paid models. 30 tests passed. The hosted timings below regressed. |
| 4 · Repeat consistency fixture, three runs on the same host | No repeat counts for request, answer or verification | 1 of 2 comparisons differed in each category | Interleaving child calls produced no false difference. The new report compares lane and turn hashes, exact answers and verifier results. No payloads are published. 32 tests passed. |
| 5 · 1,000 writes with a snapshot after every write | 2,000 path index builds, 76.83 ms | 2 builds, 9.90 ms | Nine alternating local pairs, faster in all nine. The store gets independent arrays and the live state keeps its indexes. 25 tests passed. |

Seven alternating local trials of the Git reads alone measured 713 → 391 ms median, faster in six pairs. This isolates Git launch cost on Windows. The recorded `node verify.mjs` command does not use the cache. In 15 standalone runs each, empty Node startup, direct verification and shell verification measured 95, 122 and 200 ms median. No speedup is claimed for that command. The independent acceptance verifier still runs outside the dispatch clock.

The checkpoint comparison used one live state with unique writes and no intervening host reads. At 100 and 500 writes, medians went from 1.77 → 0.63 ms and 26.30 → 6.02 ms. Final snapshots matched at all three sizes. Storage still receives a complete snapshot. These results exclude serialization, I/O and fresh invocations that restore state.

The [replay after priorities 1 and 2](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51987480553) measured **9.5 / 36.5 ms** against 8.5 / 29.5 previously. It stayed inside budgets with 22/34 accepted, 115 changed request hashes and 275 unrecorded requests. The first change's hosted run was cancelled. These separate runs cannot isolate either change's latency.

The [priority 3 run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51988050687) was cancelled after uploading all 34 cells. Cloud model setup over 30 executions rose from 10 / 17 to 14 / 23 ms. Memory recall missed its 15 ms p50 limit at 16 ms. Overall time rose to 14 / 47 ms. Dispatch also rose from 881 to 1,122 ms. The controlled test proves overlap, while a latency benefit remains unproven.

**Final replay (`c6cc939a5`).** All 34 cells met timing budgets. Overall p50 / p95 rose from 8.5 / 29.5 to 12.5 / 44 ms across separate runners. Dispatch rose from 814 to 994 ms in total and `run_command` from 280 to 315 ms. The measured reductions in work have yet to translate into an overall speedup.

**Repeat consistency.** Within each cell the four later repeats were compared to the first. Exact answers differed in **0/136** comparisons and verification differed in **0/20** eligible comparisons. Requests differed in **44/88** eligible comparisons across 11 cells, including all six VS Code cells using a model. Historical drift stayed at 115 changed and 275 unrecorded requests. Compare masked fields by lane and turn before changing model behavior. Replayed answers cannot prove live output parity.

### Priorities for speed and consistency

1. **Measure command startup and verification separately.** `run_command` accounted for 280 ms across 25 calls. Just ten `multi-edit-test` calls to `node verify.mjs` cost 277 ms, 34% of all dispatch time. VS Code measured 31 / 36 ms per call and on-prem 23 / 26 ms. Compare process launch, verifier execution and result handling on the same runner. Preserve isolation, cancellation and every verification. The data do not yet identify which part dominates.
2. **Measure the complete admission path.** A shared elapsed timer from policy entry to kernel readiness would capture the dependencies and parallel reads that the surface timer misses. Compare cloud setup by prompt before changing the read order. Keep the policy check first.
3. **Check request parity before claiming output parity.** Across five repeats, 115 VS Code requests differed from recorded hashes and 275 requests lacked a host-specific reference. These counts were identical in the two runs. Compare masked instructions, tool schemas, context order and sampling settings by prompt, lane and turn. Separate intentional host capabilities from accidental differences. Preserve the original recordings for comparison.
4. **Validate observable results across hosts.** The gate found no new path, tool-order or turn-count divergence. Five editing cells still flagged `tests-added` in the standards ledger. Compare final file contents, verifier outcomes and required answer facts across repeats. Review the cloud recording source too. `recordingFindings` in `consistency.ts` currently accepts a missing source stamp, leaving the declared audit-row path unverified.
5. **Keep the remaining cost visible.** Measure checkpoint copying separately from storage. `runSettle.ts` takes the snapshot before the `store_save` timer starts. Cloud’s adapter hands state to the durable cursor through the outcome, so timing its empty save callback cannot establish persistence cost. Test any incremental checkpoint against resume, interruption and full-snapshot equivalence.

`gitIgnoredMatcher` used to start `git ls-files` on every search and code-index refresh outside a repository. The filesystem check shipped in `922ea1d8f`. All 14 Git ignore tests passed, including zero spawns outside a repository and a real Git lookup inside one.

Compaction accounted for 36 ms, under 2% of the kernel total. Further compaction changes have lower priority on this workload.

**Per-tool timing.** Each JSON cell's `dispatchByTool` lists observed calls, total milliseconds and per-call p50 and p95 across repeats, highest total first. It excludes nested guard operations and missing durations. Older unlabelled dispatches still count toward stage totals.

## 5. Acceptance criteria for every pipeline change

Each criterion is measured separately and reported before and after. A change that improves one and regresses another reports both. A label or telemetry rename alone is not an optimization. Missing evidence is `unmeasured`, never a pass or a 0.

1. **Computational complexity:** the class each operation shows under the growth check below.
2. **Latency:** stage and operation p50 / p95 from the replay.
3. **Memory:** allocated bytes in the growth check, and the `MAX_TRACE_SPANS` bound.
4. **Database operations:** telemetry writes per run, and queries per request.
5. **Tokens:** prompt tokens per turn and the cache-read share.
6. **Model turns:** turns per cell against the limits.
7. **Compute use for on-device inference** (bfi in the VSIX and the desktop app, WebGPU in the browser):
   - GPU busy share, meaning GPU busy time ÷ request wall time;
   - the serving device;
   - layers offloaded out of the total;
   - peak VRAM and RAM;
   - prefill and decode tokens per second, reported separately.

   A low GPU share with high CPU means the work is not on the GPU. `bfi ps` already reports the device, VRAM and tokens per second. GPU busy time needs engine timestamp queries. Replay runs no inference, so these fields read `unmeasured` there.

**Target complexity class by operation:**

| Operation | Target | Approach |
|---|---|---|
| Key lookup, membership | O(1) average | `Map`, `Set` |
| Indexed DB lookup, sorted search | O(log n) | B-tree index, binary search |
| Process every record | O(n) | one pass |
| Sort | O(n log n) | built-in sort, once |
| Recompute unchanged input | O(1) on a hit | memoize on identity or a version token |

**Engineering targets:** zero unnecessary nested scans, zero redundant model calls, zero recomputation of unchanged state, and bounded memory.

**Growth check.** The check is `bench performance` / `measurePerformance`. Each hot operation runs at n = 100, 1,000 and 10,000. The check gates on operation counts and allocated bytes; time is reported but not gated, because millisecond ratios on shared runners are noise.

Each sample is compared with every earlier, smaller sample, not only with the smallest. For sizes a < b:

value(b) ≤ value(a) × f(b) / f(a) × 1.15

f is the operation's declared class. Integer counts get one extra unit of slack (+1).

Comparing every pair is what catches a large constant hiding quadratic growth. For example, 1,000,000 + n² passes against the smallest sample alone but fails per pair.

The check reports `unmeasured` for:
- a zero base;
- a size range under 10×;
- a missing sample.

An absolute ceiling still applies where the operation declares one.

| Class | 10× data | 100× data |
|---|---:|---:|
| O(1) | 1× | 1× |
| O(log n) | ~1.5× | ~2× |
| O(n) | 10× | 100× |
| O(n log n) | ~15× | ~200× |
| O(n²) | 100× | 10,000× |

## 6. How the benchmark works

### Hosts and prompts

`packages/pipeline-bench` is a source-only package. Each host exports one `BenchDriver` built on its real entry. The registry of drivers is data, in `src/benchTargets.json`, and the bench never imports a host.

| Host | Real entry | Prompts it skips, and why |
|---|---|---|
| vscode | `createBrainRunHost(...).start` | none |
| rovr | `launchConversationRun` → `startRun` | file-tool prompts: Rovr has no file tools |
| canvas | `runCreationCanvasAi` → `startRun` | file-tool prompts |
| browser-worker | `runOnce` → `startRun` | all but `greeting` and `plan-only`: no file tools, no memory port |
| cloud | `runCloudAgent` → `openRun`, ticked as the Durable Object ticks | `multi-edit-test` (no shell without a sandbox), `spawn-child` (a child is its own Durable Object) |
| on-prem | `runOnPremAgent` → `openRun` | `memory-recall`: memory needs a model checkpoint |
| workforce | `createEnvAgentHost().start` | edit prompts (no `edit_file`), `spawn-child` |

The eight prompts are in `src/suite/*.json`:
- `greeting`: 0 model turns.
- `memory-recall`: 0 model turns.
- `read-only`, `single-edit`, `multi-edit-test`, `plan-only`.
- `spawn-child`: spawn, ledger and child settle.
- `stop-midrun`: Stop latency for the whole tree.

Together they make 34 cells. Acceptance is judged on the outcome: the tools used, the required final text and a verify script.

### Modes

- **replay** is the default and the CI mode. Cassettes replay model responses by turn ordinal for each (prompt, vocabulary, lane, turn), so there is no network and no cost. A changed masked request hash shows as request drift.
- **record** runs live against one pinned model, using an exact-match model check. It writes cassettes only after every surface in the group ran cleanly, and it swaps them atomically.
- **live** runs end to end against real models. It is reported only, and it is paused until paid runs resume.

### Consistency check

The fingerprint of a run has four parts:
- the ordered stage path, per lane;
- the helpers engaged (prefetch, memory, deterministic finish, ranker, catalog hash, sampling per role, routing source);
- the tool-call sequence per lane;
- model turns per role.

Allowed differences between surfaces are listed as data in `surfaceProfile.json`. Any other difference is a finding. Known findings are listed in `baseline.json`, and a finding not on that list fails the build. `scripts/check-one-execution.mjs` blocks a surface that imports `openRun` directly, and a `tools` model call outside the registered transports.

### Gate (CI, replay)

`baseline.json` holds:
- per-(prompt, stage) p50 budgets: the worst surface's p50, plus 25%, plus at least 15 ms;
- maximums for model turns, tool calls and prompt tokens.

Stage times are gated on the p50, because with 5 repeats the p95 is the maximum. `.github/workflows/pipeline-bench.yml` runs the replay on every push that touches the pipeline packages or hosts. `bench --update-baseline` rewrites the baseline for review, and CI never commits it.

### Agent-callable performance checks

An agent with `static-check` can call `analyze_run_efficiency` through the shared registry. The deferred catalog offers it to the verify role. The performance mode is read-only and makes no model calls. Use it separately from the existing `trace` and `budgets` arguments.

The serialized tool schema grew from 1,691 to 3,286 bytes (+1,595 UTF-8 bytes measured with compact JSON) when advertised. Only an explicit probe builds the synthetic registries. Live accounting adds one counter for requests with complete token usage. Neither the schema size nor the deterministic checks measure live model latency.

#### Multilingual source review

The runtime and CLI share the analyzer registry. The multilingual tool schema measured **6,113 UTF-8 bytes** in compact JSON, up 547 bytes from 5,566 when advertised. The path selects a grammar and never initiates a file read. Explicit language wins. Omit both fields for the existing Babel behavior. Unknown extensions and unavailable grammars return `unmeasured`. Node hosts load Tree-sitter on demand. Other hosts can use Babel, SQL and offline diagnostics without a native parser.

Example runtime request for `analyze_run_efficiency`

```json
{"performance":{"path":"src/orders.py","language":"auto","source":"for item in items:\n    db.execute(item)","before":"db.execute(items)"}}
```

For the CLI, put the inner object in a file and use `pnpm --dir packages/pipeline-bench bench performance --input <absolute-file>`. Use explicit `language` for snippets without filenames. C# accepts `csharp`, `c#`, `.net` and `dotnet`. Other .NET languages need their own grammars. C++ handles .h by default.

Local Node measurements used the eight functions from `packages/agent-tools/src/languagePerformance.test.ts`, the SQL query from its regression test and `const found = ids.map(id => rows.includes(id))` for JS and TS. The first call analyzed source alone. The next 15 calls per language compared the same source to itself. All 11 initial calls returned review and all 165 unchanged comparisons passed. The first Rust call included shared parser startup. JS reused Babel after TS. Timing depends on host load and parser caches. The automated checks use findings and verdicts.

| Fixture in run order | Operations identified | Findings | First call ms | Median warm comparison ms |
|---|---:|---:|---:|---:|
| Rust | 3 | 2 | 2176.10 | 6.72 |
| Python | 3 | 2 | 203.51 | 6.55 |
| PHP | 3 | 2 | 27.93 | 7.07 |
| C# | 3 | 2 | 131.26 | 8.48 |
| Java | 2 | 1 | 41.08 | 4.93 |
| Go | 2 | 1 | 20.85 | 4.54 |
| C | 2 | 1 | 633.81 | 5.86 |
| C++ | 2 | 1 | 909.92 | 6.54 |
| SQL | 2 | 4 | 2.22 | 0.43 |
| TypeScript | 2 | 2 | 450.47 | 2.44 |
| JavaScript | 2 | 2 | 0.83 | 1.20 |

The finish check uses the same bounded baseline across supported filenames. New cross joins, leading wildcard searches and predicate functions also qualify for a single advisory repair. SQL token checks cover common DML syntax. Planner decisions and asymptotic costs remain unknown from SQL text. Supply PostgreSQL JSON EXPLAIN output in `performance.plan` to inspect sequential scan nodes and repeated scan loops. Planned scans may be appropriate. Only supplied actual loop counts provide execution evidence.

To review existing native reports use `performance.diagnostics` with `format` and `report`. Choose `sarif` for Roslyn CA18xx or clang-tidy performance rules, `clippy` for an array of Cargo JSON messages, `ruff` for JSON PERF diagnostics, or `phpstan` for JSON with explicit custom performance identifiers in `ruleIds`. Extra rule IDs work across formats. The runtime reads supplied diagnostics only. No match returns unmeasured because the export cannot prove rule coverage. A matched diagnostic returns review. No compilers or databases are launched.

#### Source and resource checks

The earlier JS/TS schema measured **5,566 UTF-8 bytes** using compact JSON of `analyzeRunEfficiencyTool.schema`, up 2,280 bytes from 3,286. This is the cost when advertised. The parser loads on demand. A focused runtime test for one changed file exercises two finish reads, one review request and one recheck. Complete reads seed the first four eligible files per run, up to 64,000 characters each (256,000 characters total). Baselines stay in memory and expire on restart. Unchanged runs require no additional file reads. A review may cost an extra model turn. No end-to-end model latency estimate was made.

Use these values inside the tool's `performance` property or as the entire JSON file for `bench performance --input <file>`.

| Request | Evidence |
|---|---|
| `{"source":"ids.map(id => rows.includes(id))","before":"ids.map(id => index.has(id))"}` | JS/TS syntax tree, per-scope modeled growth, operation cost, enclosing iterations and review findings. Optional before comparison matches finding counts by scope name and rule. |
| `{"membership":true}` | Fixed missed lookups with checked results. |
| `{"events":[["allocate",32],["query","byId"],["query","byId"],["free",32]],"limits":{"retainedBytes":{"max":0},"repeatedQueries":{"max":0}}}` | 32 peak tracked bytes, zero retained and one repeated query shape. Fails the repetition budget. |
| `{"baseline":[{"size":10,"dbQueries":10,"peakBytes":100}],"samples":[{"size":10,"dbQueries":1,"peakBytes":110}]}` | Fails on a 10-byte increase despite saving nine queries. Baseline metrics must be present at matching sizes. Higher cache hits are allowed. Optional limits apply as well. |

Measured membership probe results for n misses below the smallest key follow. Binary search assumes sorted rows. The Set holds n extra entries. Operation counts have different unit costs and do not predict wall time.

| Work | n = 16 | n = 64 | n = 256 |
|---|---:|---:|---:|
| Array comparisons | 256 | 4,096 | 65,536 |
| Binary search comparisons | 64 | 384 | 2,048 |
| Set inserts plus lookups | 32 | 128 | 512 |

A separate local stress check with n misses above the maximum at 100, 1,000 and 10,000 rows counted 10,000, 1,000,000 and 100,000,000 array comparisons against 200, 2,000 and 20,000 Set operations. The instrumented per-key fixture recorded n query events versus one batch event. This fixture uses no database.

Use `PerformanceMeter.record` and `.snapshot()` in controlled workloads, or supply a complete stream of up to 4,096 tuples. Count logical allocations and releases with `allocate/free` plus bytes, database calls with `query/write` plus opaque shape IDs (writes count in both totals), and confirmed full scans with `scan`. Record `op`, `hit/miss` and paired `start/end` events for operations, cache outcomes and concurrency. An absent event in a complete stream counts as zero. For partial instrumentation use samples with missing counters omitted. These counters cannot discover uninstrumented heap usage, query plans or leaks.

Static review assumes conventional collection methods and comparable traversal sizes. Unknown callees, recursion, bounds, aliasing and dynamic dispatch need separate evidence. A static pass only covers modeled rules. Review or incomplete evidence exits 2, a measured breach exits 1 and pass exits 0. On normal finish with repo read and static-check capabilities, new repeated scans, queue front operations or potential queries in loops can request one repair across the run. This is advisory. Missing baselines, unsupported or truncated files and forced stops have no automatic assurance.

**Probe the real tool registry** with `{"performance":{}}`. The equivalent command is `pnpm --dir packages/pipeline-bench bench performance`. Fixture construction is excluded. The lookup requests the last tool and a missing name, then reads the hit's name once. Filtering grants one required capability to every definition.

| Measured reads | 100 tools | 1,000 tools | 10,000 tools | Limit |
|---|---:|---:|---:|---|
| Definition names during lookup and result validation | 1 | 1 | 1 | Constant, maximum 1 |
| Requirements during capability filtering | 100 | 1,000 | 10,000 | Linear |

These are observed property reads. They can catch a new scan over those fields. They cannot prove asymptotic complexity or count internal hash-table comparisons.

**Check the calling run so far** with a maximum per counter. The tool call itself counts when dispatch starts. Model requests include retries. Tokens sum reported input and output only when usage coverage matches the request count. Partial or missing evidence yields `unmeasured`.

```json
{"performance":{"current":true,"limits":{"modelTurns":{"max":4},"toolCalls":{"max":8},"tokens":{"max":40000},"retries":{"max":0}}}}
```

**Check a measured workload** by varying only its size. This illustrative example fails the constant query budget at sizes 1,000 and 10,000.

```json
{
  "performance": {
    "samples": [
      {"size":100,"operations":100,"dbQueries":1},
      {"size":1000,"operations":1000,"dbQueries":10},
      {"size":10000,"operations":10000,"dbQueries":100}
    ],
    "limits": {"operations":{"growth":"linear"},"dbQueries":{"growth":"constant","max":1}}
  }
}
```

For CI, save the inner `performance` object as JSON and run `pnpm --dir packages/pipeline-bench bench performance --input <absolute-path>`. Exit codes are 0 for pass, 1 for a breach and 2 for invalid or unmeasured input. The result identifies the source, checks, breached sizes, allowed values and observations. A breach takes precedence over missing evidence.

Supply up to 32 distinct integer sizes ≥ 2. Choose `constant`, `log` (base 2), `linear` or `nLogN`. A growth verdict requires three or more sizes spanning at least 10×, complete measurements and positive values at every earlier size. The absolute `max` still applies to each available measurement. After sorting, tracking the lowest earlier `value / f(size)` checks all pairs in one pass. The allowed amount includes 15% tolerance plus one unit for integer counts. A growth breach identifies the limiting `baseSize`.

Standalone CLI regression check (2026-12-25). The counter path skips SQL parser loading and the full suite's drivers. Registry probes and a SQL projection both exited 0. At 100, 1,000 and 10,000 rows the linear limit for `1,000,000 + n²` rejected 101,000,000 operations against 23,000,001 allowed from base size 1,000 (exit 1). A zero base returned unmeasured (exit 2). The updated growth description brings the compact tool schema to 6,163 UTF-8 bytes (+50).

Besides the four live counters, samples accept `operations`, `dbQueries`, `dbWrites`, `telemetryWrites`, `peakBytes`, `promptBytes`, `reReads`, `compactions` and `latencyMs`. Those measurements must come from the workload or host. Supply actual query and write counts separately. For latency and peak memory, keep hardware and repetitions fixed and use the same statistic for every size. Evaluation is deterministic for fixed inputs. Use replay and `bench compare` for timing noise and cross-surface comparisons.

### Pipeline efficiency analysis (every run)

`agent-run` settles each run by analyzing the span collector the run carries. It delivers the trace and the efficiency report once, as `outcome.evidence`. They are persisted in the nullable jsonb columns `trace` and `efficiency` on `run_model_outcomes`.

| Rule | Fails when |
|---|---|
| `efficiency.cardinality-exceeded` | An operation runs more often than its declared `per` scope allows (run, turn, call or step) |
| `efficiency.undeclared-operation` | A span names an operation with no declared scope |
| `efficiency.sink-write-amplification` | More than one telemetry write per settle |
| `efficiency.orchestration-share` | Orchestration p50 exceeds the cell's budget |
| `efficiency.hotspot` | One module's self time exceeds its budget (CPU profile) |

The same rules run as the read-only agent tool `analyze_run_efficiency` and in every bench cell. A run with no trace, or a host that reports no write count, gets `unmeasured`.

### Diagnostics from a live run

Use **Copy diagnostics** in Web or VSIX after the owner and its children settle. Share the `pipeline.acceptance`, `workflow.metrics`, execution path and JSON sections, after removing private content. Both clients build the report with the same Brain report builder.

## 7. Done when

- [x] One entry, policy and tool registry on all seven hosts. The single-execution gate passes with empty allowlists.
- [x] All 34 replay cells passed the consistency and timing gates in run 51988617980. The 12 known acceptance misses remain tracked separately.
- [x] The repeated per-step work is removed. Steps 5 to 7 run once per invocation. Independent VS Code setup reads overlap after policy checks. There is no per-span database write. The trace is delivered once in the outcome.
- [x] The efficiency rules run in every settle, in the agent tool and in every bench cell, with 0 findings on all seven hosts.
- [x] The duplicate audit took 102 groups to 0 in the eight measured directories.
- [x] Each phase has measured components (§2). Exclusive wall time remains unmeasured. A4 is measured by indexed reads. The first five are measured one at a time by counts and together by paired run time; A1 is measured by both on its own.
- [ ] Reach 34/34 accepted cells. Planning, single-edit and child tasks use 4, 6 and 8 turns against limits of 2, 4 and 6 (12 known findings). The canonical recordings include separate list and read turns, a repeated edit and two child conversations respectively. Verify reductions with fresh recordings once authorized.
- [ ] Fix the next largest measured tool cost. Git discovery and per-tool `dispatch` timing are implemented.
- [ ] The nested-scan audit of the kernel's hot paths finds zero unnecessary nested scans or recomputation of unchanged state, and each fix is measured.
- [x] Hosted growth checks passed in runs 51983543851 and 51988617980. CI checks constant registry lookup, linear capability filtering and linear fitting-fold reads and allocations. At 100, 1,000 and 10,000 rows, all three local trials passed with one indexed read per row.
- [ ] Local model requests carry compute use (§5 item 7), and the bench and diagnostics report it. Replay cells read `unmeasured`.
- [ ] Run the controlled live benchmark when paid runs resume. Paid runs are paused at the user's request.

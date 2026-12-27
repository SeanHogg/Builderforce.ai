# Shared agent pipeline benchmark

**27 December 2026 · [Shared pipeline replay at `aad6fb4da`](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52079435092)**

**22 of 34 cases passed acceptance.** All 34 met timing budgets. Seven planning cases, three edits and two delegations exceeded their model-turn limits.

Replay improved **17.4% at p50 and 23.8% at p95** from the original baseline. VSIX planning fell from 31 / 69 to 18 / 39 ms and Web planning from 47 / 95 to 31 / 66 ms. Since the previous replay, overall p50 rose from 9 to 9.5 ms and p95 fell from 32.5 to 32 ms. In the [live comparison](#live-vsix-and-web), total elapsed time fell **16.7%**, but all four cases still exceeded their turn limits.

## Run a measured improvement

Use `/improve <scope>` in Web or VSIX, for example `/improve reduce cold search latency while keeping the same matches`. This opts one shared agent run into the following workflow. Normal host permissions, spend limits and verification still apply.

1. Reproduce the workload. Inspect source, rank repeated work by measured cost, and use `analyze_run_efficiency` when offered. Use `analyze_codebase` and `measure_code_size` where available. Check growth at three or more input sizes spanning at least 10×. Treat complexity as a lead, separate from elapsed time.
2. Run a fresh foreground benchmark with `run_command` before editing. For a repeatable Node workload, `node scripts/measure-improvement.mjs path/to/bench.mjs` measures seven cold processes including startup. An instrumented benchmark can instead end stdout with `BF_METRICS {"latencyMs":[12,11,13,11,12],"peakBytes":[4096]}` using actual samples. Timing arrays need at least five values. Run only trusted benchmarks.
3. Change one cause. Repeat the same command in the same directory and repository with matching metrics and sample counts. Check output equivalence and run independent tests. Report end-to-end and phase costs separately, including memory and variability where measured. Repeat for the next priority.

The shared verifier requires an observed change, at least one lower p50 or p95, no increase in either statistic for any reported metric, and a passing check after the change. Unsupported hosts and missing evidence leave the run unverified. The verifier trusts the workload's instrumentation. Small timing deltas need further repetitions before drawing conclusions.

An offline scripted agent test ran the registered analyzer and executed a local lookup fixture. Direct indexing of a dense zero-based sequence took 1,000 probes versus 500,500 for a linear search across all 1,000 keys. Results matched at sizes 0, 10, 100 and 1,000. This validates the workflow only. The pipeline timings below come from separate runs.

The complexity tool also checked the verifier itself. Refactoring reduced peak function scores from 43 to 20 in the observer and 25 to 13 in the metrics parser. Combined file scores increased from 109 to 115. The VSIX launcher now loads the workforce and source analyzers on demand.

### VSIX launcher module loading

Nine alternating pairs in fresh Chromium contexts measured the plugin import through activation on a local HTTP launcher. The baseline used the single-file build. The agent fixture declared one agent without a model relay. Neither fixture called a model. These timings exclude the rest of the page and the editor startup.

| Manifest | JavaScript before → after | Activation p50 before → after | Activation p95 before → after |
| --- | ---: | ---: | ---: |
| No agents | 1,429,305 → 1,078 B | 560.9 → 272.2 ms | 632.4 → 296.8 ms |
| One agent | 1,429,305 → 1,104,080 B | 599.0 → 599.4 ms | 668.0 → 651.9 ms |

The static entry and its dependencies fit the 614,400-byte budget. Agent activation still exceeds that amount and showed no median speedup. Chromium fetched the 317,770-byte Babel module only on the explicit parser request and successfully parsed TypeScript. Deferring engine loading until grant acceptance cut review startup from 285.8 to 135.4 ms, but increased immediate first-task p50 from 395.7 to 442.8 ms across 11 alternating pairs. We dropped that split.

### Shared workforce dispatch and retention

The VSIX launcher and Web Studio use the same browser workforce. Each Node trial ran 50 sequential uncapped assignments with one fixed relay reply each. We alternated versions for 15 pairs per pass and measured heap after forced collection with the workforce still open. Times exclude forced collection. Both builds used the same dependencies and counters.

| Per 50 assignments | Before | Current |
| --- | ---: | ---: |
| Retained heap growth, median | 792 KiB | 141 KiB (−82%) |
| Admission sizing calls | 100 | 0 |
| Event routing | 10,200 ID comparisons | 400 active lookups |
| Elapsed p50 during launcher tests | 278 ms | 237 ms |
| Elapsed p50 / p95 after launcher tests | 121 / 156 ms | 114 / 188 ms |
| Process CPU p50 during / after tests | 328 / 140 ms | 265 / 141 ms |

The host releases completed run records after dispatch consumes them. Other callers retain replay. Capped assignments still measure once on immediate admission and again after waiting. The memory reduction repeated. CPU savings varied with machine load.

### VSIX first task

Fresh Chromium contexts on the local launcher, immediate approval, one deterministic relay reply and no paid calls. Times include plugin import through visible completion, excluding the heap probe. Separate phase medians do not sum to the total.

| Phase in ms | Before p50 / p95 | Current p50 / p95 |
| --- | ---: | ---: |
| Open grant review | 498.0 / 729.8 | 484.0 / 671.9 |
| Accept to ready | 24.7 / 34.4 | 20.4 / 26.1 |
| Start to relay | 107.6 / 170.3 | 107.5 / 158.0 |
| Relay to visible result | 60.4 / 97.7 | 63.2 / 85.7 |
| Total, 21 alternating pairs | 738.8 / 996.5 | 713.9 / 876.0 |
| Earlier pass, 11 pairs during tests | 415.6 / 540.1 | 444.1 / 510.0 |

First-task p95 fell in both passes. Median changes reversed direction. JavaScript grew by 336 bytes to 1,125,408 bytes. These fixtures exclude provider latency and cover the VSIX UI only.

## Next improvements

| Priority | Evidence | Change to test | Success measure |
| --- | --- | --- | --- |
| 1. VSIX and Web planning | Model requests took 99.3% of live planning and edit time. Web planning sent about 52,700 tokens per turn versus 18,700 on VSIX. | Break down the prompt by tool definitions, workspace context and history. Remove duplicate context and batch independent lookups in the shared planner. | Reach ≤2 turns on both hosts. Reduce tokens and elapsed time while keeping plans grounded and files unchanged. |
| 2. VSIX edits | Both live edits took 5 turns. The `tests-added` finding persisted. | Trace the extra file lookup and diff call. Reuse an existing diff only when it covers the requested edit. | Reach ≤4 turns with the requested diff, passing verification and no skipped checks. |
| 3. VSIX delegation | Both runs took 8 turns. Four listings ran for two named files. Reports now follow handle order. | Trace parent and child lookups separately. Let each child resolve its assigned path once. | Reach ≤6 turns with both summaries and no duplicate listings. |
| 4. Cloud planning | Planning p95 was 108 ms, the highest of all seven hosts. | Compare setup and dispatch within the same rollout group. Report the enabled tools for each group. | Lower planning p95 and eliminate unexplained tool-list changes. |
| 5. Search and cross-host consistency | Native search returned 24 different capped result sets in 24 repeats. Sorting first increased median miss time from 173 to 229 ms. | Test stable match selection under parallel search. Compare shared search results across all seven hosts. | Return the same capped matches on every repeat without slowing misses. |

Local traces found fresh conversation keys in VSIX, Canvas, browser worker and Rovr requests. VSIX delegation also embeds chat-specific paths. Sorting completed child reports by handle removed the observed order change in five replays. Cloud edits referenced fresh assigned-work IDs. The five-run Cloud sequence exposed `update_task_state` only for the first planning tenant. Its `c3_task_state` bucket was 9, inside the 10% rollout. The other four buckets were 52, 71, 66 and 85. This reflects different tenant policies. Keep isolation keys in the raw comparison.

## Live VSIX and Web

These live measurements predate the allocation changes. The shared guidance batches independent searches and encourages direct reads of supplied paths. Across eight executions per version, elapsed time fell from **75.762 to 63.082 seconds** and model turns fell from **45 to 41**. The slower VSIX planning run took 3.276 seconds longer.

| Task | Before (s) | After (s) | Turns before | Turns after | Turn limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| Web planning | 11.935 / 13.145 | 6.795 / 7.000 | 4 / 4 | 3 / 4 | 2 |
| VSIX planning | 9.392 / 10.354 | 8.132 / 13.630 | 4 / 5 | 4 / 4 | 2 |
| VSIX edit | 8.357 / 8.869 | 6.676 / 7.881 | 6 / 6 | 5 / 5 | 4 |
| VSIX delegation | 5.850 / 7.860 | 5.990 / 6.978 | 8 / 8 | 8 / 8 | 6 |

Each pair shows two observations in ascending order on `claude-haiku-5-5`. This sample is too small to estimate p95. Answer text differed across repeats in all four cases. VSIX edit verification agreed. Model requests took 49.785 of 50.114 seconds for planning and edits. Delegation overlaps child requests and is excluded from that ratio.

[Web before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049335505) · [Web after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049856674) · [VSIX before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049348760) · [VSIX after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049864739)

## Local file discovery

The [shared walker](../../packages/agent-tools/src/workspaceList.ts) now compiles [glob filters](../../packages/code/src/walk/glob.ts) once per listing. The highest cyclomatic complexity fell from 29 to 23 in the walker and from 16 to 11 in the matcher. Combined file scores fell from 108 to 105.

| Listing over 6,400 in-memory files | Before p50 / p95 (ms) | After p50 / p95 (ms) | Faster pairs |
| --- | ---: | ---: | ---: |
| Filename | 19.20 / 22.65 | 6.74 / 9.59 | 24/24 |
| Wildcard | 20.77 / 27.50 | 5.38 / 7.77 | 24/24 |
| Missing filename | 19.71 / 37.74 | 5.73 / 10.63 | 24/24 |
| Unfiltered | 3.25 / 3.80 | 3.07 / 3.91 | 14/24 |

Windows measurements alternated versions against `dd38fe7f8` over 80 directories. All returned paths, directory order and truncation flags matched. This isolates listing cost. The live runs predate this change.

<details>
<summary>Deterministic complexity review and local timings · 27 December</summary>

The [complexity report](../../scripts/report-complexity.mjs) scores both revisions with the same analyzer. Run `node scripts/report-complexity.mjs --base dd38fe7f8 packages/agent-run/src/runAgent.ts packages/agent-tools/src/knowledge/codeComplexity.ts` from the repository root. Add `--json` for automation. The line number points to a highest-scoring function body. Scores are heuristic and do not measure elapsed time.

| Component | Peak complexity before → after | File total before → after |
| --- | ---: | ---: |
| No-tool decision | 67 → 38 | 81 → 77 |
| Run orchestration | 62 → 57 | 72 → 75 |
| Tool preflight | 57 → 35 | 66 → 62 |
| JS/TS syntax-tree analysis | 51 → 23 | 64 → 62 |
| Verdict evaluator | 44 → 27 | 58 → 63 |
| Complexity scorer | 10 → 10 | 51 → 61 |
| New report CLI | — → 8 | — → 12 |

- **Kernel.** Across 30 pairs of 200 scripted runs, median time changed from 22.2 to 21.5 ms and p95 from 34.4 to 35.8 ms. No consistent speedup.
- **Analysis.** Extracting calls and complexity from five parsed trees fell from 25.6 to 6.5 ms at the median. Results matched on 666 files. Evaluating 10,000 introduced heuristic errors fell from 19.9 to 0.75 ms. Verdicts and reasons matched on 3,000 generated cases.
- **Scoring.** The scorer handles 140,000 functions without overflowing the stack. Masking regex literals and recognizing object return types changed scores on 103 of 431 files. A synthetic 450-level Python nesting test fell from 59.65 to 0.45 ms after switching to a single indentation pass. Median scan time across the 431 files rose from 61.6 to 63.6 ms. Recompute both sides before comparing with earlier measurements.

</details>

<details>
<summary>Allocation and scaling checks · 27 December</summary>

Local comparisons used the same functions before and after each change, with `974440da5` as the starting revision. Each row shows medians of alternating before/after pairs on Windows. The first three rows use 15 pairs and isolated function bodies. The last two use 21 pairs. Memory is the change in heap used (plus array buffers for the transcript and fragment tests) during a call or batch, with garbage collection forced before each trial. It varies with garbage collection and does not measure process peak or retained memory.

| Workload | Time before → after (ms) | Temporary memory before → after (KiB) |
| --- | ---: | ---: |
| Restore 1,000 distinct messages | 9.59 → 0.42 | 344 → 145 |
| Restore 1,000 repeated messages | 21.69 → 0.35 | 263 → 89 |
| Recover a fragment among 1,000 blocks | 0.83 → 0.17 | 97 → 68 |
| Ten selections from 300 tools | 9.04 → 5.65 | 1,399 → 685 |
| Two serializations of 120 schemas | 5.76 → 4.75 | 3,224 → 2,495 |

The static scan still flags the nested transcript loop. Instrumentation counted exactly 100, 1,000 and 10,000 position visits at those input sizes, including stale duplicates. Fragment recovery appends in reverse order. The selector reuses one set and looks up only pinned tools. The lexical scorer intersects the smaller stem set and stores only matches. The serializer preserves key ordering and undefined handling. Synthetic cases exercise the affected branches, with plain message keys and forced fragment recognition. Machine load varied, so compare within each pair.

Web Canvas and Rovr benchmark drivers now release their one-shot cells after collecting spans. A second removal probe found 0 of 15 Canvas cells and 0 of 9 Rovr cells still available, down from 15 and 9. This measures benchmark retention only.

</details>

## Replay results

Replay uses recorded responses and excludes live inference. Each run covers 34 cases with five executions each. Tables show **p50 / p95 in milliseconds**, oldest to newest. A dash means unmeasured.

| Metric | [Original 4d7ef0031](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996744988) | [7f050e783](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52069798260) | [f50459322](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52070244853) | [aad6fb4da](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52079435092) |
| --- | ---: | ---: | ---: | ---: |
| End-to-end time | 11.5 / 42 | 10 / 31.5 | 9 / 32.5 | 9.5 / 32 |
| Pipeline overhead | 7.5 / 36.5 | 7.5 / 28.5 | 6.5 / 29.5 | 7.5 / 29.5 |
| Cloud model setup | 12 / 22 | 10 / 17 | 10 / 17 | 10 / 17 |
| Accepted cases | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | 1,495 | 1,010 | 830 | 882 |
| Of which `run_command` (ms) | — | 334 | 268 | 274 |
| Requests differing from first execution | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first execution | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first execution | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead values are medians of case percentiles. These CI runs include other changes and runner variation. Cloud setup pools 30 executions. Recorded replies can reproduce identical answers despite differences in requests. The first artifact lacks per-tool dispatch and repeat comparisons.

### By host

| Host | Original | 7f050e783 | f50459322 | aad6fb4da | Original planning | Latest planning |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| VSIX | 20.5 / 50.5 | 14 / 38.5 | 13 / 37.5 | 12.5 / 38.5 | 31 / 69 | 18 / 39 |
| Web Canvas | 4 / 42 | 4 / 37 | 3 / 42 | 3 / 46 | 47 / 95 | 31 / 66 |
| Cloud | 69 / 87.5 | 35 / 50 | 37 / 57.5 | 36.5 / 51.5 | 156 / 223 | 67 / 104 |
| Browser worker | 7 / 38.5 | 6.5 / 34 | 5.5 / 34.5 | 5.5 / 33.5 | 12 / 48 | 10 / 40 |
| Workforce | 6 / 8 | 5 / 8 | 4 / 7 | 4 / 8 | 14 / 45 | 13 / 35 |
| On-prem | 13 / 20 | 11 / 21 | 11 / 21 | 12 / 23 | 21 / 44 | 12 / 29 |
| Rovr | 2 / 29 | 2 / 25 | 2 / 29 | 2 / 28 | 11 / 42 | 9 / 36 |

Hosts run different prompt mixes. The planning columns compare the same task across all hosts. VSIX runs signed out and Web Canvas runs as a guest.

### By phase

The shared kernel groups the original 16 trace steps and substeps 9a–c into six phases. Timers overlap, so phase times cannot be added. Context measures packing alone because direct answers include settlement. The original recorded 170 packing samples, the latest 135.

| Phase | Steps and measured work | Latest executions | Original | 7f050e783 | f50459322 | aad6fb4da |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 5 | 1 / 4 | 1 / 4 | 1 / 6 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 9 | 0 / 3 | 0 / 3 | 0 / 3 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 4 / 28 | 5 / 21 | 5 / 22 | 5 / 22 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 4 / 47 | 3 / 42 | 3 / 32 | 3 / 35 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 |

<details>
<summary>Original baseline and last three replays by step (p50 / p95 ms)</summary>

| Step | Original | 7f050e783 | f50459322 | aad6fb4da | Latest − first (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · Host setup | 1 / 3 | 1 / 2 | 0 / 2 | 0 / 2 | −1 / −1 |
| 2 · Route | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 0 |
| 3 · Prefetch answer | 0 / 2 | 1 / 2 | 1 / 2 | 0 / 3 | 0 / +1 |
| 4 · Memory answer | 0 / 1 | 0 / 2 | 0 / 1 | 0 / 1 | 0 / 0 |
| 5 · Restore | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 0 |
| 6 · Compose | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 7 · Plan work | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 0 |
| 8 · Context pack | 0 / 9 | 0 / 3 | 0 / 3 | 0 / 3 | 0 / −6 |
| 9 · Model request | 4 / 28 | 4 / 15 | 4 / 16 | 4 / 19 | 0 / −9 |
| 10 · Dispatch | 4 / 47 | 3 / 42 | 3 / 32 | 3 / 35 | −1 / −12 |
| 11 · Spawn | 5 / 11 | 4 / 14 | 4 / 14 | 4 / 15 | −1 / +4 |
| 12 · Ledger | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / −1 |
| 13 · Close-out | 0 / 3 | — | — | — | — |
| 14 · Store save | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 15 · Grade | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / −1 |
| 16 · Outcome | 0 / 8 | 0 / 5 | 0 / 6 | 0 / 6 | 0 / −2 |
| ✕ · Stop | 0 / 2 | 1 / 2 | 1 / 2 | 1 / 2 | +1 / 0 |

Negative changes mean less time. Zero is measured. Close-out was absent from recent traces.

</details>

## Reproduce the benchmark

Run `pnpm --dir packages/pipeline-bench bench --mode replay` for the seven-host check or `pnpm --dir packages/pipeline-bench bench performance` for registry growth. Compare one change at a time with the same [drivers](../../packages/pipeline-bench/src/benchTargets.json), [profiles](../../packages/pipeline-bench/src/surfaceProfile.json), [prompts](../../packages/pipeline-bench/src/suite) and [budgets](../../packages/pipeline-bench/baseline.json). Use live comparisons to measure changes in model turns.

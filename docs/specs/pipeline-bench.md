# Shared agent pipeline benchmark

**27 December 2026, 06:05 UTC · [Latest completed main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52066211763)**

**22 of 34 cases passed acceptance.** All 34 met timing budgets. Seven planning cases, three edits and two delegations exceeded their model-turn limits.

Replay was **21.7% slower at p50 and 3.6% slower at p95** than the original baseline. Since the previous replay, p50 rose from 10 to 14 ms and p95 from 39.5 to 43.5 ms. All seven hosts had higher medians. Run both revisions in alternating order on the same runner to isolate the regression. In the [live comparison](#live-vsix-and-web), total elapsed time fell **16.7%**, but all four cases still exceeded their turn limits.

## Next improvements

| Priority | Evidence | Change to test | Success measure |
| --- | --- | --- | --- |
| 1. VSIX and Web planning | Model requests took 99.3% of live planning and edit time. Web planning sent about 52,700 tokens per turn versus 18,700 on VSIX. | Break down the prompt by tool definitions, workspace context and history. Remove duplicate context and batch independent lookups in the shared planner. | Reach ≤2 turns on both hosts. Reduce tokens and elapsed time while keeping plans grounded and files unchanged. |
| 2. VSIX edits | Both live edits took 5 turns. The `tests-added` finding persisted. | Trace the extra file lookup and diff call. Reuse an existing diff only when it covers the requested edit. | Reach ≤4 turns with the requested diff, passing verification and no skipped checks. |
| 3. VSIX delegation | Both runs took 8 turns. Four file listings ran across two requests for named files. | Trace parent and child lookups separately. Let each child resolve its assigned path once. | Reach ≤6 turns with both summaries and no duplicate listings. |
| 4. Cloud planning | Planning p95 was 145 ms, the highest of all seven hosts. | Separate model setup, tool selection and dispatch costs. Compare tool lists across identical requests. | Lower planning p95 and eliminate unexplained tool-list changes. |
| 5. Search and cross-host consistency | Native search returned 24 different capped result sets in 24 repeats. Sorting first increased median miss time from 173 to 229 ms. | Test stable match selection under parallel search. Compare shared search results across all seven hosts. | Return the same capped matches on every repeat without slowing misses. |

## Live VSIX and Web

The shared guidance batches independent searches and encourages direct reads of supplied paths. Across eight executions per version, elapsed time fell from **75.762 to 63.082 seconds** and model turns fell from **45 to 41**. The slower VSIX planning run took 3.276 seconds longer.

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

## Replay results

Replay uses recorded responses and excludes live inference. Each run covers 34 cases with five executions each. Tables show **p50 / p95 in milliseconds**, oldest to newest. A dash means unmeasured.

| Metric | Original `4d7ef0031` | [b5ffe78fc](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52063389416) | [066c7a630](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52065490240) | [974440da5](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52066211763) |
| --- | ---: | ---: | ---: | ---: |
| End-to-end time | 11.5 / 42 | 10 / 32.5 | 10 / 39.5 | 14 / 43.5 |
| Pipeline overhead | — | 7 / 32 | 7 / 34 | 9.5 / 43 |
| Cloud model setup | — | 10 / 18 | 11 / 19 | 15 / 24 |
| Accepted cases | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | — | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | — | 940 | 965 | 1,187 |
| Of which `run_command` (ms) | — | 301 | 284 | 378 |
| Requests differing from first execution | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first execution | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first execution | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead values are medians of case percentiles. Cloud setup pools 30 executions. Recorded replies can reproduce identical answers despite differences in requests.

### By host

| Host | b5ffe78fc | 066c7a630 | 974440da5 | Latest planning |
| --- | ---: | ---: | ---: | ---: |
| VSIX | 13.5 / 44.5 | 15.5 / 42 | 17 / 54.5 | 25 / 55 |
| Web Canvas | 7 / 43 | 4 / 46 | 5 / 60 | 42 / 88 |
| Cloud | 37 / 54 | 40.5 / 60 | 49.5 / 73 | 94 / 145 |
| Browser worker | 5.5 / 37.5 | 6 / 37.5 | 8.5 / 51.5 | 15 / 63 |
| Workforce | 5 / 8 | 4 / 8 | 6 / 10 | 20 / 55 |
| On-prem | 10 / 22 | 12 / 24 | 15 / 27 | 15 / 37 |
| Rovr | 2 / 29 | 2 / 31 | 3 / 39 | 13 / 56 |

Hosts run different prompt mixes. The planning column compares the same task across all hosts. VSIX runs signed out and Web Canvas runs as a guest.

### By phase

The shared kernel groups the original 16 trace steps and substeps 9a–c into six phases. Timers overlap, so phase times cannot be added. Context measures packing alone because direct answers include settlement.

| Phase | Steps and measured work | Executions per run | b5ffe78fc | 066c7a630 | 974440da5 |
| --- | --- | ---: | ---: | ---: | ---: |
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 8 | 1 / 5 | 1 / 6 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 3 | 0 / 4 | 0 / 4 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 5 / 22 | 5 / 24 | 6 / 30 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 3 / 37 | 3 / 34 | 4 / 47 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 2 | 0 / 3 | 0 / 3 |

<details>
<summary>Original baseline and last three replays by step (p50 / p95 ms)</summary>

| Step | Original | b5ffe78fc | 066c7a630 | 974440da5 | Latest − first (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · Host setup | 1 / 3 | 0 / 3 | 1 / 3 | 1 / 3 | 0 / 0 |
| 2 · Route | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 0 |
| 3 · Prefetch answer | 0 / 2 | 0 / 3 | 0 / 3 | 1 / 3 | +1 / +1 |
| 4 · Memory answer | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 2 | 0 / +1 |
| 5 · Restore | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / +1 |
| 6 · Compose | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / +1 |
| 7 · Plan work | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / +1 |
| 8 · Context pack | 0 / 9 | 0 / 3 | 0 / 4 | 0 / 4 | 0 / −5 |
| 9 · Model request | 4 / 28 | 4 / 18 | 4 / 19 | 5 / 24 | +1 / −4 |
| 10 · Dispatch | 4 / 47 | 3 / 37 | 3 / 34 | 4 / 47 | 0 / 0 |
| 11 · Spawn | 5 / 11 | 4 / 15 | 4 / 16 | 6 / 17 | +1 / +6 |
| 12 · Ledger | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 0 |
| 13 · Close-out | 0 / 3 | — | — | — | — |
| 14 · Store save | 0 / 2 | 0 / 1 | 0 / 1 | 0 / 2 | 0 / 0 |
| 15 · Grade | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 0 |
| 16 · Outcome | 0 / 8 | 0 / 5 | 0 / 6 | 0 / 8 | 0 / 0 |
| ✕ · Stop | 0 / 2 | 0 / 2 | 1 / 2 | 0 / 3 | 0 / +1 |

Negative changes mean less time. Zero is measured. Close-out was absent from recent traces.

</details>

## Reproduce the benchmark

Run `pnpm --dir packages/pipeline-bench bench --mode replay` for the seven-host check or `pnpm --dir packages/pipeline-bench bench performance` for registry growth. Compare one change at a time with the same [drivers](../../packages/pipeline-bench/src/benchTargets.json), [profiles](../../packages/pipeline-bench/src/surfaceProfile.json), [prompts](../../packages/pipeline-bench/src/suite) and [budgets](../../packages/pipeline-bench/baseline.json). Use live comparisons to measure changes in model turns.

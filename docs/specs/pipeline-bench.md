# Shared agent pipeline benchmark

**28 December 2026 · [Shared pipeline replay at `aae682830`](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52136774783)**

**22 of 34 cases passed acceptance.** All 34 met timing budgets. Seven planning cases, three edits and two delegations exceeded their model-turn limits.

Replay time fell from 11.5 / 42 ms to **7 / 25 ms** (p50 / p95), down 39.1% / 40.5% from the original baseline. VSIX planning fell from 31 / 69 to 11 / 27 ms and Web planning from 47 / 95 to 7 / 29 ms. The previous replay measured 14 / 44.5 ms overall. Runner variation affects these figures. [Live planning](#live-vsix-and-web) fell **15.4%** across four runs. Both VSIX runs met the two-turn target. One Web run exceeded it.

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
| 1. Web planning and VSIX consistency | Web used 2 / 3 turns. VSIX used 2 / 2 but elapsed time varied by 4.743 s. | Check which first-batch evidence is missing on Web and compare time to first token on both hosts. | Reach ≤2 grounded turns on both hosts with no edits and lower run-to-run variation. |
| 2. VSIX edits | Both [earlier live edits](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049864739) took 5 turns. The `tests-added` finding persisted. | Trace the extra file lookup and diff call. Reuse an existing diff only when it covers the requested edit. | Reach ≤4 turns with the requested diff, passing verification and no skipped checks. |
| 3. VSIX delegation | Both runs took 8 turns. Four listings ran for two named files. Reports now follow handle order. | Trace parent and child lookups separately. Let each child resolve its assigned path once. | Reach ≤6 turns with both summaries and no duplicate listings. |
| 4. Cloud planning | Planning p95 was 84 ms, the highest of all seven hosts. | Compare setup and dispatch within the same rollout group. Report the enabled tools for each group. | Lower planning p95 and eliminate unexplained tool-list changes. |
| 5. Search and cross-host consistency | Native search returned 24 different capped result sets in 24 repeats. Sorting first increased median miss time from 173 to 229 ms. | Test stable match selection under parallel search. Compare shared search results across all seven hosts. | Return the same capped matches on every repeat without slowing misses. |

Local traces found fresh conversation keys in VSIX, Canvas, browser worker and Rovr requests. VSIX delegation also embeds chat-specific paths. Sorting completed child reports by handle removed the observed order change in five replays. Cloud edits referenced fresh assigned-work IDs. The five-run Cloud sequence exposed `update_task_state` only for the first planning tenant. Its `c3_task_state` bucket was 9, inside the 10% rollout. The other four buckets were 52, 71, 66 and 85. This reflects different tenant policies. Keep isolation keys in the raw comparison.

## Live VSIX and Web

The [baseline](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52136241594), [smaller menu](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52136789298) and [inspection guidance](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52307122341) ran the same read-only plan on `claude-haiku-5-5` twice per host. Pairs show sorted observations for each metric. Two runs cannot establish p95.

| Host and version | Prompt tokens per turn | Model turns | End to end (s) |
| --- | ---: | ---: | ---: |
| VSIX baseline | 18,682 / 18,965 | 4 / 4 | 7.582 / 12.146 |
| VSIX smaller menu | 10,018 / 10,770 | 4 / 6 | 7.725 / 13.670 |
| VSIX + inspection guidance | 9,893 / 9,989 | 2 / 2 | 6.164 / 10.907 |
| Web baseline | 52,714 / 52,939 | 3 / 4 | 6.095 / 8.729 |
| Web smaller menu | 5,233 / 5,846 | 3 / 5 | 5.791 / 10.379 |
| Web + inspection guidance | 5,155 / 5,469 | 2 / 3 | 5.168 / 7.002 |

Fewer input tokens alone did not speed up planning. Total elapsed time rose from 34.552 to 37.565 seconds and turns rose from 15 to 18. VSIX repeated four listings in one run. The shared planner now asks for one batch of independent inspections, then a plan grounded in the evidence. It allows follow-up for a material dependency and treats missing implementation details as assumptions.

Across four live runs, elapsed time fell to **29.241 seconds** (−15.4% from baseline) and model turns fell to **9** (−40%). VSIX passed acceptance. Web exceeded the two-turn limit once. Both hosts varied in answer text and tool sequence. The live runs compare commits `54b4f689f`, `aae682830` and `d6973a380`. The replay below predates the last change.

### Planning request size

Local replay at `aae682830` measured the serialized characters in first-turn messages and tool schemas. Web dropped from 150,666 to 42,771 after removing unrelated Canvas authoring instructions, then to 13,522 with the shared menu (41 → 7 tools). VSIX dropped from 52,711 to 27,170 (29 → 12 tools). Both replays preserved the recorded tool sequence and final text.

The selector skips lexical ranking when required tools fill every slot. Over 11 batches of 50 warm selections with six required tools and one pin, median milliseconds fell from 4.42 to 0.75 at 50 tools, 19.77 to 0.84 at 200 and 129.14 to 4.07 at 1,000. At 1,000 tools, unused description reads fell from 994 to zero per selection with the same output order.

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

| Metric | [Original 4d7ef0031](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996744988) | [391dec150](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52133190157) | [54b4f689f](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52135727034) | [aae682830](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52136774783) |
| --- | ---: | ---: | ---: | ---: |
| End-to-end time | 11.5 / 42 | 9.5 / 29.5 | 14 / 44.5 | 7 / 25 |
| Pipeline overhead | 7.5 / 36.5 | 7 / 27.5 | 9.5 / 41.5 | 5 / 24 |
| Cloud model setup | 12 / 22 | 10 / 17 | 13 / 24 | 8 / 14 |
| Accepted cases | 22/34 | 22/34 | 22/34 | 22/34 |
| Budget breaches / new findings | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Dispatch total (ms) | 1,495 | 941 | 1,180 | 753 |
| Of which `run_command` (ms) | — | 301 | 361 | 250 |
| Requests differing from first execution | — | 44/88 | 44/88 | 44/88 |
| Exact answers matching first execution | — | 136/136 | 136/136 | 136/136 |
| Verifier results matching first execution | — | 20/20 | 20/20 | 20/20 |

End-to-end and overhead values are medians of case percentiles. These CI runs include other changes and runner variation. Cloud setup pools 30 executions. Recorded replies can reproduce identical answers despite differences in requests. The first artifact lacks per-tool dispatch and repeat comparisons.

### By host

| Host | Original | 391dec150 | 54b4f689f | aae682830 | Original planning | Latest planning |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| VSIX | 20.5 / 50.5 | 13 / 36 | 18 / 54 | 8 / 28.5 | 31 / 69 | 11 / 27 |
| Web Canvas | 4 / 42 | 3 / 36 | 5 / 56 | 3 / 29 | 47 / 95 | 7 / 29 |
| Cloud | 69 / 87.5 | 36 / 51.5 | 47.5 / 68 | 29 / 42 | 156 / 223 | 50 / 84 |
| Browser worker | 7 / 38.5 | 5.5 / 31.5 | 8 / 49 | 5 / 27.5 | 12 / 48 | 8 / 33 |
| Workforce | 6 / 8 | 4 / 7 | 6 / 11 | 3 / 6 | 14 / 45 | 10 / 29 |
| On-prem | 13 / 20 | 11 / 20 | 14 / 29 | 9 / 17 | 21 / 44 | 9 / 23 |
| Rovr | 2 / 29 | 2 / 24 | 3 / 40 | 2 / 23 | 11 / 42 | 7 / 29 |

Hosts run different prompt mixes. The planning columns compare the same task across all hosts. VSIX runs signed out and Web Canvas runs as a guest.

### By phase

The shared kernel groups the original 16 trace steps and substeps 9a–c into six phases. Timers overlap, so phase times cannot be added. Context measures packing alone because direct answers include settlement. The original recorded 170 packing samples, the latest 135.

| Phase | Steps and measured work | Latest executions | Original | 391dec150 | 54b4f689f | aae682830 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Admit | 1, 2, 5–7 and opening rows | 170 | 1 / 5 | 1 / 5 | 1 / 7 | 1 / 3 |
| Context | 3, 4, 8 · context pack | 135 | 0 / 9 | 0 / 3 | 0 / 4 | 0 / 2 |
| Turn | 9, 9a–c · selection, compaction, decision, requests and synthesis | 110 | 4 / 28 | 5 / 20 | 6 / 27 | 3 / 15 |
| Dispatch | 10, 11 · dispatch including spawn | 110 | 4 / 47 | 3 / 41 | 3 / 46 | 3 / 31 |
| Finish check | 12, 13 · ledger, gate, live children and sign-off | 75 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 |
| Settle | 14–16 · settle including save and grading | 170 | 0 / 2 | 1 / 2 | 1 / 3 | 0 / 2 |

<details>
<summary>Original baseline and last three replays by step (p50 / p95 ms)</summary>

| Step | Original | 391dec150 | 54b4f689f | aae682830 | Latest − first (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 · Host setup | 1 / 3 | 0 / 2 | 1 / 3 | 0 / 2 | −1 / −1 |
| 2 · Route | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 0 |
| 3 · Prefetch answer | 0 / 2 | 1 / 2 | 1 / 4 | 0 / 2 | 0 / 0 |
| 4 · Memory answer | 0 / 1 | 0 / 1 | 1 / 2 | 1 / 1 | +1 / 0 |
| 5 · Restore | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 6 · Compose | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 7 · Plan work | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / +1 |
| 8 · Context pack | 0 / 9 | 0 / 3 | 0 / 4 | 0 / 2 | 0 / −7 |
| 9 · Model request | 4 / 28 | 4 / 15 | 5 / 23 | 2 / 11 | −2 / −17 |
| 10 · Dispatch | 4 / 47 | 3 / 41 | 3 / 46 | 3 / 31 | −1 / −16 |
| 11 · Spawn | 5 / 11 | 3 / 14 | 6 / 19 | 3 / 11 | −2 / 0 |
| 12 · Ledger | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / −1 |
| 13 · Close-out | 0 / 3 | — | — | — | — |
| 14 · Store save | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 |
| 15 · Grade | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / −1 |
| 16 · Outcome | 0 / 8 | 0 / 5 | 0 / 7 | 0 / 4 | 0 / −4 |
| ✕ · Stop | 0 / 2 | 0 / 1 | 1 / 3 | 1 / 1 | +1 / −1 |

Negative changes mean less time. Zero is measured. Close-out was absent from recent traces.

</details>

## Reproduce the benchmark

Run `pnpm --dir packages/pipeline-bench bench --mode replay` for the seven-host check or `pnpm --dir packages/pipeline-bench bench performance` for registry growth. Compare one change at a time with the same [drivers](../../packages/pipeline-bench/src/benchTargets.json), [profiles](../../packages/pipeline-bench/src/surfaceProfile.json), [prompts](../../packages/pipeline-bench/src/suite) and [budgets](../../packages/pipeline-bench/baseline.json). Use live comparisons to measure changes in model turns.

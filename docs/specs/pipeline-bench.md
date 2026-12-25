# Shared agent pipeline and benchmark

## Verification on 2026-12-23

[Release at bbfefb6ae](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51448994015) passed with 57 successful jobs. [Deployed QA](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51452887978) improved to **45 passed, 22 failed, one flaky and one skipped**. The website preview passed. The offline rename reverted when a reload interrupted the write. The follow-up retains the pending title in the same tab until the device confirms the write, scoped to account, tenant and board. It discards a pending rename if the saved title has since changed. The QA session and workspace permission checks remain open.

[Release at 91cd60dea](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51438352046) passed with 57 successful jobs. [Deployed QA](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51442423101) regressed to **41 passed, 26 failed, one flaky and one skipped**. The packaged VSIX scan and graph passed under network isolation with zero attempted connections to seven denied hosts. Its optional local-model run was skipped because the runner had no local model. Canvas failures include expired sessions redirecting to login, workspace sync authorization, offline persistence and UI navigation. New replay recordings remain paused.

[Release at 02faad1be](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51427853927) passed with 57 successful jobs. [Deployed Playwright](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51432346648) recorded **43 passed, 23 failed, two flaky, one skipped**. Both starter kits opened, with failures later in the workforce and preview visibility checks. The packaged scenario reached the visualizer after creating its workspace map. The follow-up uses the explicit model-free graph scan and waits for the extension to exit before cleanup. The current comparison against 59707a6d4 found zero duplicate groups in touched files and 43 unchanged across the four measured areas (frontend, brain-ui, qa-e2e and scripts). The last pipeline replay remains b4317f58f.

[Release at a76f84430](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51414956643) passed with 57 successful jobs, including packaged VSIX isolation and web deployment. [WebContainer acceptance](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51414956283) and [run-delta reproducibility](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51414956165) passed. [Deployed QA](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51419451267) reported 43 passed, 24 failed, one flaky and one skipped. The packaged QA scenario passed network denial and then timed out waiting for a scan. A separate guest check on the deployed website created a board with API requests blocked. After the service worker and page finished loading, an offline board retained its new title across a reload. Disconnecting before load finished left some chunks unavailable. No new replay ran for this UI change.

[Release at b4317f58f](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51399664231) passed with 57 successful jobs. The [offline replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51399663987) matched paths and timing budgets in **34/34** cells across 170 executions. **22/34 (64.7%)** met all acceptance checks. The remaining 12 replay the same recorded responses. Planning took 4 turns against 2 allowed in seven cells, single edits took 6 against 4 in three, and spawning a child took 8 against 6 in two. Paid recording and live evaluation remain paused.

Median cell p50 increased from 7.5 to 13.5 ms and p95 from 28.5 to 52 ms since e52329966. No new findings or timing breaches appeared. These measurements exclude live inference. The [separate deployed QA suite](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51404232841) still reported 25 failures and 43 passes. Its result is independent of the benchmark.

[Release at e52329966](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51384147525) passed with 44 successful jobs. [Replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51384147438) completed 170 runs with 34/34 matching paths and timing budgets, **22/34 accepted**, zero new findings and zero closed findings. Median cell p50 went from 13.5 to 7.5 ms and p95 from 48 to 28.5 ms against 75e852b33. Cloud planning setup had a median of 8 ms against 15 ms allowed. [The preceding build](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51382136788) measured 16 ms on its first attempt and passed unchanged on retry. Runner variability limits speedup claims.

[Release at 75e852b33](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51297991483) passed with 44 successful jobs. [QA end-to-end](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51299851587) and [Run delta reproducibility](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51297991089) passed.

[Replay after restoring prompt parity at 75e852b33](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51297991597) passed all path and timing checks across 170 executions. **22/34 cells met acceptance.** Median cell p50 was 13.5 ms and p95 was 48 ms. Against dd5fa270e, p50 increased by 1 ms and p95 fell by 1.5 ms. The local Qwen3-4B-Q4_K_M recording attempt timed out on all three prompts before producing usable responses. Paid runs remain paused.

A GPU retry with Qwen3-1.7B-Q4_K_M returned an unanswered question containing `--verbose`, skipped the requested edit and requested an individual child. No responses were adopted. The benchmark now uses the shared question parser to keep a request for clarification from passing as an answer.

[Replay at dd5fa270e](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51295645854) ran 170 executions on seven hosts. All 34 cells matched paths and tool sequences and met timing budgets. **22/34 passed acceptance (64.7%).** The median cell p50 went from 14 to 12.5 ms and p95 from 50.5 to 49.5 ms since f0def239a. The same 12 turn-limit failures remain. Replay uses fixed responses, so it cannot measure how tool guidance affects model decisions. The separate release check caught a change to the system prompt. The follow-up restored that prompt and kept the protected snapshots unchanged.

An offline VSIX trial with GLM-4.7-Flash-UD-Q2_K_XL completed the edit and passed `node verify.mjs` in five model turns, one over budget. Planning exceeded two turns. Delegation used two individual calls instead of the required batch. The trial used longer local recording timeouts and experimental guidance. No trial responses were promoted and no acceptance thresholds changed.

## Verification on 2026-12-22

[Replay at f0def239a](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51153430150) passed the timing gate across 170 executions. The same 12 cells missed acceptance (22/34 accepted). Compared with c6b101f26, the median of cell p50s rose from 11 to 14 ms and the median of cell p95s rose from 39 to 50.5 ms. The step table includes both builds. This run shows no end-to-end speedup from the duplicate cleanup.

[Release at c6b101f26](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51118357283) passed with 44 successful jobs. [Replay on the same commit](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51118464909) confirmed **34/34 paths matched, 34/34 within timing budgets and 22/34 accepted**. Against 4d7ef0031, median cell p50 fell from 11.5 to 11 ms and median cell p95 from 42 to 39 ms. Nineteen cell medians improved and eleven tied. Four increased in ms (cloud greeting 35 to 36, cloud memory 41 to 44, on-prem greeting 1 to 2 and VSIX stop 6 to 7). At that point the v10 check against 6c91e9b11 found zero duplicates in touched files and 102 groups across the wider scope. The follow-up audit below covers all eight directories.

[Replay at 89c5d4e47](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51116629468) passed every timing budget. All 170 runs completed across 34 cells. All 34 matched paths and tool sequences. **22/34 (64.7%) passed acceptance.** Recorded planning, single-edit and child tasks still take 4/6/8 turns against limits of 2/4/6. Paid runs remain paused.

| p50 in ms | Original 4d7ef0031 | b591f3a29 attempt 2 | 89c5d4e47 | c6b101f26 | Limit |
|---|---:|---:|---:|---:|---:|
| Cloud memory setup | 12 | 16 | 10 | 12 | 15 |
| Cloud planning setup | 13 | 17 | 11 | 12 | 15 |
| VSIX child kernel | 57 | 68 | 48 | 46 | 62 |

The median of cell p50s went from 11.5 to 10 ms and the median of cell p95s from 42 to 41 ms versus the original. Of 34 medians, 27 fell, four tied and three rose. The changes reuse catalog sizes, tool names and search terms and resolve premium eligibility before reading credit balances. Replay also spends less time masking request hashes. These measurements include runner variance and benchmark overhead. They cannot establish live model latency.

**Three client surfaces use one Builderforce runtime.** Web includes the Canvas creation workspace at `/create`. Rovr is the Chrome extension. VSIX is the VS Code extension. Studio URLs redirect to Web. The seven benchmark labels identify execution hosts, including different ways to run work for the same client. The benchmark contract retains its existing `surface` field.

```mermaid
flowchart LR
  W["Web"] --> C["Canvas and browser worker"]
  R["Rovr"] --> B["Brain startRun"]
  V["VSIX"] --> B
  C --> B
  B --> O["openRun"]
  H["Cloud, on-prem and workforce hosts"] --> O
  O --> A["runAgent"]
  A --> K["runAgentLoop"]
  K --> T["Shared tool registry and policy"]
```

[Replay at 937a7f98c](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51097466124) and the [previous replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996744988) each ran 34 cells five times. All 34 matched paths and tool sequences. Both reports had zero budget breaches, failed suites or new findings. **22/34 met every target.** Twelve known turn-limit failures keep [section 10](#10-done-when) open. Paid recording and live measurement remain paused.

| End-to-end replay metric | 4d7ef0031 | 937a7f98c |
|---|---:|---:|
| Median of 34 cell p50s | 11.5 ms | 9.5 ms |
| Median of 34 cell p95s | 42 ms | 31.5 ms |
| VSIX Stop cell p50 | 6 ms | 9 ms |

Twenty-nine medians decreased, four tied and one increased. Hosted timings include runner variation. The [paired local comparison](#runtime-consolidation-on-2026-12-22) isolates the runtime changes. The [consolidation release](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51097466267) passed. [WebContainer acceptance](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51097466400) passed. The published launcher passed both local Chromium workforce cases. The earlier [hosted QA run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51000617510) failed 26 Canvas cases, two workforce cases and one VSIX case. A complete hosted QA pass remains unverified.

[Replay after the comparison tool landed at 4dfa8b626](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51101319981) passed the unchanged gate. The median of cell p50s was 12.0 ms and the median of cell p95s was 39 ms. Against 937a7f98c, four cell medians improved, eight tied and 22 increased. Prompt tokens per turn and tool call counts matched in every cell. The 12 known findings remained. These separate hosted runs do not establish a sustained end-to-end speedup. [Run Delta reproducibility](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51101320078) passed.

[Shared diagnostics replay at c2ebdddb4](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51106261226) passed all baseline gates in 170 executions. Relative to 4d7ef0031, 21 cell medians improved, ten tied and three increased. The increases were Web Canvas planning (47 to 49 ms), on-prem single edit (13 to 15 ms) and Rovr planning (11 to 12 ms). The median of cell p50s was 12 ms and the median of cell p95s was 40 ms. All 12 prior turn-limit failures remain. The full hosted QA suite was skipped for this run.

At b591f3a29 the model retry reused the rendered context. [Attempt 1](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51110535058/attempts/1) and [attempt 2](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51110535058/attempts/2) both missed three p50 budgets. Cloud memory setup took 16 and 16 ms, cloud planning setup 16 and 17 ms (both limited to 15 ms), and the VSIX child kernel 66 and 68 ms (62 ms limit). Median cell p50/p95 was 14/52 ms then 15/50.5 ms. Both attempts matched all 34 paths. Of 22 cells that passed acceptance, 21 also met timing budgets. The step table uses attempt 2.

### Duplicate implementation audit on 2026-12-22

The 102 findings were groups in the eight directories below. The first two rows compare detectors on identical source. The last two rows isolate the effect of consolidation with the same detector.

| Source | Detector | Exact | Near | Same name | Groups |
| --- | --- | ---: | ---: | ---: | ---: |
| f2004d9a0 | v10 | 34 | 63 | 5 | 102 |
| f2004d9a0 | v11 | 20 | 48 | 1 | 69 |
| After consolidation | v11 | 0 | 0 | 0 | 0 |

Of the original groups, 62 shared at least two members with a revised finding. The detector stopped flagging 40 old groups and found seven additional groups. Those changes in classification do not measure code removal. The API changes removed 1,648 lines and added 1,044 including shared helpers, a **net reduction of 604 lines**. Across all 153 code and test files the net reduction was **476 lines**. Shared implementations now handle checkout verification and payment details, connector requests, repository reads, webhook parsing, written-file validation and repeated query logic.

The detector now follows the parser through multiline argument types into function bodies. It compares imported operations and literal words inside queries and templates. Statistical matches with different body fingerprints need at least 50 body tokens and a body similarity score of at least 0.5 in addition to the existing checks. Short exact copies remain eligible. Regression tests pair distinct implementations with genuine copies, including renamed locals. Test utilities follow the shared test-file rule and remain available with tests enabled.

Scope for both sides of the run-delta `duplicatesAnalyze` comparison was `api`, `scripts` and six packages under `packages/` (`agent-run`, `agent-tools`, `brain-embedded`, `code`, `pipeline-bench`, `run-delta`). Zero means no groups detected in that scope. Short nonidentical copies can fall below the evidence threshold, and other directories were outside this comparison.

### Deterministic verification

Run `node scripts/verify-codebase.mjs` at the repository root. Set `AGENT_RUN_BASE` to the commit under review's parent for a committed change, or leave it unset for working-tree changes relative to HEAD. The slow guard writes `changes.json` from the same delta as the duplicate gate. It reports changed-code findings without exporting snippets or parameters. The command writes per-check logs, elapsed times and exit codes to a temporary directory. The whole-tree scan uses one process to preserve cross-directory matches. Inspect `coverage.json`, `summary.md` and `findings.json` together. A completed scan may contain findings.

| Area | Evidence and limits |
|---|---|
| Security | Code Shield SAST and secret rules, Run Delta security checks and local HTTP route and middleware tests. Deployed DAST remains unmeasured. |
| ISO/IEC 25010 | The registry maps security, performance and seven other characteristics. Coverage is rule-specific. An all-added tree cannot measure regressions requiring a previous version. |
| SOLID, design and enterprise patterns | Layering, dependency direction, domain boundaries, database access, shared workspace and single execution guards cover specific architectural constraints. Substitutability and overall pattern suitability still require review. |
| DRY and anti-patterns | Whole-tree exact and near duplicates plus the change gate and code signal checks. Review candidates for generated mirrors and separate contracts before deleting code. |
| Performance and best practices | Static performance rules, code metrics, API and frontend guards. Replay separately measures elapsed times. |

### Review and correction

The finish policy asks the run's code-health port to measure changed files after outstanding work settles. Run Delta supplies fresh actionable findings and, on consolidation tasks, duplicate groups. The shared `evaluate_improvement` comparison rejects regressions and missed targets. An authorized repair uses the existing edit tools, then finish checks the changed files again within the configured budget. The default ceiling is two repair prompts, or four for consolidation unless explicitly configured. Exhausting the budget gives no proof that the final edit passed.

VSIX binds the port through `codeHealthStopFor`. Cloud binds it when repository context and a baseline are available. Web and Rovr share the runtime but a missing measurement port cannot provide automatic review. External Codex and Claude Code sessions can call the same comparison explicitly. The repository's Claude Code post-edit hook checks frontend rules separately.

```sh
echo '{"remaining":1,"metrics":[{"name":"copies","before":3,"after":1,"target":0}]}' | node scripts/evaluate-improvement.mjs
```

Use counts or timings from the same workload and scope. Lower is better. The target defaults to the prior value. Exit 0 means all supplied metrics passed, 1 requests a repair, and 2 means exhausted budget, missing evidence or invalid input. The example requests another repair. The command compares supplied observations offline. It does not collect them, authorize edits or change the CI baseline. The pipeline uses host measurements for its decisions.

## 1. Goal

Run every Builderforce client and execution host through the same entry, policy and tool definitions. Measure latency, model turns, tool calls, tokens and waste per workload. Compare actual traces and enforce replay budgets.

## 2. The workflow: every step, why it exists, and what it is measured on

This extends the codemap in [docs/design/one-agent-one-kernel.html](../design/one-agent-one-kernel.html) (PRD 35: many entry
points → ONE agent `packages/agent-run` → ONE kernel `packages/agent-loop`).

This diagram follows the main branches through the shared kernel. The numbers refer to the [per-step contract](#per-step-contract). The arrows show execution order. In particular, `runAgent` builds the opening before it can settle a local answer. Labels show **c6b101f26 replay p50 / p95 in ms** for each named span. The table below compares the recorded builds and breaks down nested operations.

```mermaid
flowchart TD
  H["1 · Host setup spans<br/>surface 1 / 3 ms"] --> R["2 · Route 0 / 2 ms"]
  R --> S["5 · Start 0 / 1 ms"] --> C["6 · Compose 0 / 1 ms"]
  C --> W["7 · Load work 0 / 1 ms"] --> O["8 · Opening 0 / 0 ms<br/>Context pack 0 / 10 ms"]
  O --> Q{"Local answer?"}
  Q -->|Yes| P["3 · Prefetch 0 / 3 ms<br/>4 · Memory 0 / 1 ms"]
  Q -->|No| K["9 · Kernel 17 / 83 ms<br/>Model requests 4 / 26 ms"]
  C -->|Resumed| K
  K -->|Tool calls| D["10 · Dispatch 5 / 41 ms"]
  D -->|Delegate| B["11 · Spawn 4 / 10 ms"]
  B --> N
  D --> N{"Step result"}
  N -->|Continue| Y["14 · Yield and save<br/>Store save 0 / 1 ms"]
  Y -->|Next step| S
  N -->|Failure limit| X["9 · Final synthesis 1 / 6 ms"]
  K -->|Proposed answer| L["12 · Ledger 0 / 1 ms"]
  L -->|Open work| Y
  L -->|Clear| F["13 · Finish 0 / 1 ms"]
  P --> E
  X --> E
  F --> E["14 · Settle 0 / 2 ms"]
  E --> G["15 · Grade 0 / 1 ms"] --> A["16 · Outcome 0 / 9 ms"]
  U["Stop at any step<br/>user_stop 0 / 2 ms"] -.-> E
  classDef differs fill:#fff1dc,stroke:#a86716,color:#482905
  classDef normal fill:#e6f5f0,stroke:#197562,color:#103e35
  class X differs
  class Y normal
```

### Runtime consolidation on 2026-12-22

The seven changed runtime files went from **937 to 854 lines** (8.9% fewer). TypeScript syntax trees counted 58 function bodies before and 54 after. The count of decisions fell from 221 to 215, counting each if, ternary, loop, case, catch and logical AND, OR or nullish coalescing operator once.

```mermaid
flowchart TB
  subgraph Before["Before 6c91e9b11 · six turns"]
    A["Open run"] --> B["Rebuild routing inputs and surface modules · 6 times"]
    B --> C["Create default state · 6 times<br/>Overlay saved state · 5 times"]
    C --> D["Plan validation and bind hooks · 6 times"]
    D --> E["Execute and save · 6 times"]
    E -->|5 yields| B
    E --> F["Finish · median 1.062 ms"]
  end
  subgraph After["After a3e2fc1d2 · same six turns"]
    G["Open run and bind surface modules once"] --> H["Initialize missing state and bind checkpoint hooks · 6 times"]
    H --> I["Execute and save · 6 times<br/>Opening work planned once"]
    I -->|5 yields| H
    I --> J["Finish · median 0.997 ms"]
  end
```

| Local six-turn measurement | Before | After | Change |
|---|---:|---:|---:|
| Median batch p50 | 1.062 ms | 0.997 ms | -6.1% |
| Median batch p95 | 1.699 ms | 1.872 ms | +10.2% |
| Total across 5,000 runs | 5,588.79 ms | 5,253.08 ms | -6.0% |
| Rebuild the same context on a provider retry or coder handoff | 1 per extra request | Removed | Step 9 retains a model span for every actual request |
| Checkpoint saves | 30,000 | 30,000 | 0 |
| Route events | 5,000 | 5,000 | 0 |

A temporary Windows Vitest harness alternated both revisions in one process over five pairs of batches. Each batch warmed up 200 times and measured 1,000 calls to `openRun` with five simulated file reads and a final model reply. Every call asserted a finished result, six model turns, six saves and one route event. The median improved while the tail became slower. These measurements exclude network and model inference time.

The execution path retains each durable checkpoint. A durable host opens one invocation per alarm. An in-process host reuses its admitted policy and surface modules across turns. The runtime now emits the route alongside the start event, initializes only missing state slices and shares work planning and catalog filtering with admission sizing. The `start` span now covers state initialization and `compose` covers checkpoint hook binding. Previously they covered route policy folding and surface module construction. Compare the end-to-end clock across that boundary. The `work` span now includes specification planning.

### Live Canvas capture on 2026-12-22

A user-supplied Web capture at 23:19 UTC (Canvas client 2026.10.109, API 2026.10.107) recorded three failed turns over 6 min 27 s of active time. The first encountered a browser chunk-load error. The second made four changes. The latest made none. The session recorded 21 model failovers and two stall prompts. The capture lacks a client build ID, so these results cannot be attributed to a commit.

The latest run took approximately 125 s. Seven kernel attempts included eight model requests totaling 120.075 s (about 96% of wall time), with a maximum of 38.029 s. Google AI rejected the OpenAI `prompt_cache_key` field with HTTP 400. The second and third runs each had a tool call with invalid JSON arguments, followed by the same Google rejection. Neither malformed call executed. The table uses the latest run's `workflow.metrics` counters. Nested durations overlap. The session's tool and turn counts cover different events and should not be added to these totals.

| Stage or operation | Attempts | Failed | Total ms | Max ms |
|---|---:|---:|---:|---:|
| `surface` | 1 | 0 | 127 | 127 |
| `start` | 7 | 0 | 4 | 2 |
| `route` | 1 | 0 | 21 | 21 |
| `work` | 1 | 0 | 1 | 1 |
| `opening` | 1 | 0 | 1 | 1 |
| `opening.context_pack` | 1 | 0 | 38 | 38 |
| `compose` | 7 | 0 | 1 | 1 |
| `kernel` | 7 | 1 | 123551 | 71978 |
| `kernel.model_request` | 8 | 1 | 120075 | 38029 |
| `dispatch` | 5 | 1 | 302 | 107 |
| `dispatch.governance_check` | 5 | 0 | 133 | 41 |
| `dispatch.platform_preflight` | 5 | 0 | 204 | 54 |
| `spawn` | 0 | 0 | Not observed | Not observed |
| `ledger` | 0 | 0 | Not observed | Not observed |
| `finish` | 1 | 0 | 13 | 13 |
| `settle` | 7 | 1 | 508 | 170 |
| `settle.store_save` | 7 | 0 | 189 | 44 |
| `settle.memory_consolidate` | 1 | 0 | 35 | 35 |
| `settle.host_settle` | 1 | 1 | 25 | 25 |
| `grade` | 1 | 0 | 2 | 2 |
| `outcome` | 1 | 0 | 23 | 23 |

This is a field failure report from one workload. The controlled replay covers different prompts and excludes live inference. The capture includes 12 of 14 stages, no child spawn, no `pipeline.acceptance` verdict and no JSON appendix. It cannot certify child settlement or replace the controlled live benchmark. The fix filters the unsupported field on direct Google requests and includes the shared acceptance and JSON sections on Canvas. Verify both on a subsequent capture from a stamped build.

### Copy diagnostics from a live run

Use **Copy diagnostics** in Web or VSIX after the owner and children settle. Share the `pipeline.acceptance`, `workflow.metrics`, execution path and diagnostics JSON sections after reviewing them for private content. Record the workload and cache state separately. A capture taken during execution can have incomplete attempts.

Both clients call the Brain report builder. It validates the trace, merges duplicate live and persisted attempts by run, entry point and span ID, then derives the path and timing summary from the same attempts. In `run.workflow`, each stage and operation shows attempts, statuses, total and maximum duration, timed sample count and nearest-rank p50 and p95. The distribution describes individual finished attempts across the included run IDs. The replay table instead compares per-execution totals. Use `run.executionPath` for the elapsed time and repeated operations of each owner and child. A single timed attempt supplies both percentiles.

When a review port runs, `finish.code_health` times its call. The latest counters give the touched file count, repair rounds already spent and whether another repair was requested. A blocked attempt requested a repair. A completed call alone cannot prove every analyzer ran. These counters contain no file paths or repair text.

### Changes to measured steps

Keep every previously measured row when removing work. Mark the first build without it **Removed**, give the last observed timing and identify the replacement if any. Reserve **Not observed** for a trace without evidence and **0 ms** for an actual measurement. A missing span cannot establish removal.

| Internal work | Before | After | Timing treatment |
|---|---:|---|---|
| Rebuild route inputs and surface modules after the opening | 5 | Removed | Initial binding remains once per invocation |
| Build a new default model state over a saved model | 5 | Removed | State restoration remains in `start` |
| Wrap the event sink to announce the route | 1 | Removed | `run.started` and `run.routed` are emitted together |
| Plan validation again after each yield | 5 | Removed | Initial planning remains in `work` |
| Parse and deduplicate the trace separately for path and summary | 2 passes per report | 1 shared pass | No independent execution span |
| Checkpoint saves | 6 | 6 | Retained as `store_save` |

Each generated `bench-report.md` now lists the shared stage and operation registry alongside the historical budget keys. A budgeted key absent from the registry and the samples is **Removed**. A registered operation without samples is **Not observed**. Preserve the last measured column here when retiring a label, even after its budget is retired.

None of the 16 published step labels was retired. The removed internal operations had no independent timer. Their effect is included in the paired run totals.

### Checkpoint consolidation, 23 December 2026

**Hosted replay** compared [f861b2d19](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51477614762) with [a9c1046b5](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51478192090). Both ran all 34 cells five times, with zero timing breaches and zero new consistency findings. The median of cell p50s fell from **12.5 to 9.5 ms** (24.0%) and the median of cell p95s from **49.5 to 37.5 ms** (24.2%). Median cell overhead fell from 8 to 6 ms at p50 and 42.5 to 33.5 ms at p95. The final two columns in the step table show these CI builds. The same 12 acceptance findings and five cells with standards failures remain. These results describe replay only.

Steps 5 and 6 now run together in `prepareAgent` once per invocation. Both remain individually timed. **Removed from the in-process loop** are the repeated state restore, message validation and policy composition. A process loading a saved checkpoint must still validate external data and bind its own ports. Each tool turn still refreshes the offered schemas, enforces permissions and saves progress.

| Paired offline workload | Before | After | Change |
|---|---:|---:|---:|
| Step 5 state preparations | 21 | 1 | −95.2% |
| Step 6 policy compositions | 21 | 1 | −95.2% |
| Step 9 model requests | 21 | 21 | unchanged |
| Step 10 governance checks / dispatches | 20 / 20 | 20 / 20 | unchanged |
| Step 14 checkpoint saves | 21 | 21 | unchanged |
| Elapsed p50 | 7.879 ms | 6.339 ms | −19.5% |
| Elapsed p95 | 13.207 ms | 10.846 ms | −17.9% |

The paired test alternated execution order in one Vitest process with 30 warmups and 200 measured runs per version. Each run used 20 distinct scripted file writes and a terminal text answer, an in-memory store and a workflow event collector. The comparison isolates checkpoint changes against `5a41239d3`. Both variants shared the optimized telemetry sink outside the driver. The earlier prototype measured 12.35 → 11.36 ms p50 and 20.02 → 16.99 ms p95 under different host load. These results measure local orchestration. They do not estimate live inference latency or token savings.

The unchanged duplicate detector found **43 → 0** groups across `frontend`, `packages/brain-ui`, `qa-e2e` and `scripts`. The original 12 exact matches and 31 similar implementations now share helpers or components. The count applies to this scan scope.

The two **Local** columns below cover the same 34 cells × 5 offline replays per build. Each setup span occurred 465 → 235 times (−49.5%). Every other operation count stayed constant, including 425 governance checks, 425 dispatches and 465 saves. The raw timing data includes every restore. For logical path comparison the analyzer recognizes a successful start/compose pair only between a checkpoint save and the next kernel at the same step and run ID. A fresh process incurs this work. Four cloud comparisons originally flagged this transition. Reanalysis of the same records with the checkpoint rule found zero new path differences in both builds.

| End-to-end elapsed ms, pooled p50 / p95 | Before | After |
|---|---:|---:|
| VSIX | 159 / 1368 | 73 / 780 |
| Rovr | 15 / 241 | 12 / 140 |
| Canvas | 27 / 447 | 19 / 328 |
| Browser worker | 57 / 276 | 34 / 148 |
| Cloud | 359 / 1189 | 264 / 675 |
| On-prem | 383 / 1033 | 154 / 578 |
| Workforce | 28 / 516 | 10 / 46 |
| All 170 executions | 136 / 1226 | 44 / 722 |

Local host contention differed between batches, including another overlapping baseline job. Use the alternating paired comparison above for attribution. The full run still exceeded **42 timing budgets** (previously 52), with five cells reporting standards failures and the same 12 recorded acceptance failures. No thresholds, cassettes or paid runs changed. These local measurements supplement the CI baselines.

### Repeated-work removal, 24 December 2026

**Status: shipped in 3b072238e.** [Hosted replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51529157151) passed across 34 cells with 0 breaches, 0 new findings and the 12 known findings. Median cell p50/p95 was 9.5/37 ms against 9.5/37.5 at a9c1046b5. Overhead p50/p95 was 6.5/31.5 ms against 6/33.5. Model turns stayed at 82 and tool calls at 85. `bench compare` returned **accept**, and every timing row was within noise. Hosted cells run at most 6 steps, so removing the per-step rebuild falls within noise there. The local gain below was measured at 20 steps. [Run delta reproducibility](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51529157176) passed. In touched files, the duplicate check against 635efddd7 found **0** groups. All 51 groups that remain repo-wide are in other areas: frontend, api, model-artifact and model-studio. The single-execution gate passes. In-process hosts checkpoint after every step, and `openRun` used to replace the run state object after each one. That discarded six per-run caches keyed by object identity, and each step rebuilt them: guard sessions with the request classifier, read coverage, the knowledge recorder, finish reasons, tail tokens and turn causes. One live state object is now kept per host invocation. `checkpointSnapshot` (`runState.ts`) is the single copy handed to `store.save` when a step yields.

Two caches held state that changed decisions and were not saved, so a run resumed from JSON could act differently from an uninterrupted run. A read already answered as covered could be answered again, and the model hand-off could charge a tail of 0. Both are now kept in `RunState`. Three writers changed nested state in place after a checkpoint was saved: the CI-verified flag, the budget notices and the spec-validation slice. They now replace the object instead. Span construction no longer uses a rest spread, and per-span identifier checks remember their last value. `percentile` now has a single home, in `@builderforce/code/measure`.

| Paired local measurement (7 alternating pairs × 200 runs × 20 steps, same process) | Before | After |
|---|---:|---:|
| Median per-pair run p50 | 2.44 ms | 2.18 ms (−11%) |
| Median per-pair run p95 | 3.77 ms | 3.24 ms (−14%) |
| Total measured time | 4,791 ms | 3,776 ms (−21%) |
| Pairs faster after | — | 7 of 7 |
| Span count per run (route 1, start 1, compose 1, model_request 21, dispatch 20, settle 21, …) | identical | identical |

Logical work is unchanged; only its cost moved. Local replay on this shared machine ran about 8× slower than the hosted runner, so the hosted replay remains the comparison of record and will be added here after push. Targeted tests pass: agent-run 98 files / 742 tests, run-delta 4 / 38, code measure 11 / 53, agent-tools 1 / 3, pipeline-bench 13 / 81.

### Span trace in the final outcome, 24 December 2026

**Status: shipped in 3704818cf, with 078fbeb24 removing another session's unlanded import that the commit had picked up.** It relands e5ee05e99, reverted in e451c1bb4, with that build's Release failures fixed. Every host now collects its spans into `RunState.spans`. The terminal settle computes the trace and the efficiency report once, and the host delivers them in the run's final outcome. [Hosted replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51660963526) passed across 34 cells:

- Timing: 0 breaches, 0 new findings, the same 12 known findings and 0 closed.
- Median cell p50/p95: 9.5/36.5 ms, against 9.5/37 at 3b072238e.
- Overhead p50/p95: 6/31 ms, against 6.5/31.5.
- Model turns and tool calls per cell are unchanged.
- [Run delta reproducibility](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51660963516) passed.

| Surface | Cells | Efficiency rules measured / unmeasured | Findings |
|---|---:|---|---|
| cloud | 6 | 3 / 2 per cell | `efficiency.sink-write-amplification` in all 6 |
| on-prem | 7 | 3 / 2 per cell | `efficiency.sink-write-amplification` in all 7 |
| vscode, canvas, browser-worker, rovr, workforce | 21 | Unmeasured: the bench drivers did not pass the delivered trace to the recorder | — |

The one rule that fired was the per-span database writing the rules were built to find: the cloud's `timelineSink.workflow` and the on-prem `persistSpan` wrote one row per closed span.

**Per-span writers removed, shipped in 26fd213db and checked on 5dd9d6d1a.** The cloud `timelineSink` keeps a no-op `workflow` hook, because `collectSpans` collects only when a workflow port exists. The on-prem relay sinks no longer persist spans. The bench drivers observe closed spans through `recorder.closedSpans` instead of reading audit rows back. The five in-process hosts hand their delivered trace to the recorder: brain hosts through `getRunDeliveredTrace` and workforce through `RunOutcome.evidence`. The retired helpers (`workflowAuditRow`, `readAuditRows`, `workflowMetricsOfAuditRows`) are deleted. The user approved the protected-test edits on 2026-12-24.

[Hosted replay at 5dd9d6d1a](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51687287118):

- **First attempt:** failed one budget. Cloud planning `surface:host_model_setup` p50 was 17 ms against 15 allowed, and `host_identity_bind` rose from 3 to 5 in the same cell.
- **Unchanged retry:** passed with that cell at 12/20 ms and `host_identity_bind` at 4/4. The breach was runner variation, and no budget was changed.
- **Retry results across 34 cells:** 0 breaches, 0 new findings, the same 12 known findings, 0 closed and 0 suite failures.
- **Median cell p50/p95:** 9.5/35.5 ms, against 9.5/36.5 at 3704818cf.
- **Overhead p50/p95:** 7/31 ms, against 6/31.

| Surface | Cells | Efficiency rules measured / unmeasured | Findings |
|---|---:|---|---|
| cloud | 6 | 3 / 2 per cell | 0 |
| on-prem | 7 | 3 / 2 per cell | 0 |
| vscode, canvas, browser-worker, rovr, workforce | 21 | 2 / 3 per cell | 0 |

Before the change, `efficiency.sink-write-amplification` fired in all 13 cloud and on-prem cells. After it, the rule is measured with zero findings, and `benchDriver.deliveredTrace.test.ts` asserts zero telemetry writes per cloud run. The in-process hosts never had a per-span writer. They report no write count, so that rule and two others stay `unmeasured` there and are not counted as zero.

`bench compare --before <report> --after <report> [--remaining N]` and the sample-aware `evaluate_improvement` make this measure → decide → repeat cycle reusable. Timing rows are decided by run-delta's paired statistics, so a change within noise is not a regression. Missing data reads as `unmeasured`.

### Where the kernel time goes, 24 December 2026

The `kernel` stage was the largest cost: 2,298 ms across 110 samples at 5dd9d6d1a. `model_request` accounted for only 686 ms of that. Three per-turn operations now time the kernel's preparation of each turn: `tool_selection`, `turn_compaction` and `turn_decision` (rows 9a–9c). They shipped in 0e96c9f70 with registry rows, owners and a regression test. A second test checks that they never add into the `kernel` row.

[Hosted replay at 55869e0ce](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51710144006) is the first run with these spans. It covered 34 cells: 0 breaches, 0 new findings, the same 12 known findings and 0 efficiency findings. Totals across 110 turns:

| Kernel part | p50 ms | p95 ms | Total ms |
|---|---:|---:|---:|
| `kernel` (the whole loop, including dispatch and spawn) | 19 | 76 | 3,108 |
| `dispatch` (tool calls, inside `kernel`) | 4 | 48 | 1,541 |
| `kernel:model_request` | 4 | 24 | 793 |
| `kernel:tool_selection` | 1 | 4 | 142 |
| `kernel:turn_compaction` | 0 | 2 | 57 |
| `kernel:turn_decision` | 0 | 1 | 33 |

**What this rules out.** Compaction, the suspected cost, is 57 ms across 110 turns, so caching its token recount would save almost nothing. The largest share is tool execution (`dispatch`). Tool selection is the largest preparation step, and it costs most on vscode (45 ms) and cloud (44 ms).

**Next.** Measure inside `dispatch`, split into gate time and tool time, before changing it.

**Caveat.** This run's medians were 12.5/39.5 ms per cell, against 9.5/35.5 at 5dd9d6d1a. `dispatch` rose too, and the span change did not touch it, so the likely cause is a slower runner. That is unconfirmed: the paired `bench compare` of the two reports produced no output. So no speed-up or slowdown is claimed from this run.

### Canvas Ideas and surveys (UX-G004–UX-G007), 24 December 2026

**Canvas sends a larger system block to the shared agent.** The capture and no-data instructions in `canvasAiSystemPrompt.ts` and the experiment fields in `founderObjects.ts` reach `canvasSystemBlock` through `canvasSystemMessages`. This affects unrelated Canvas prompts too. The shared loop, routing policy and budgets are unchanged by this work. The local model store guard excludes non-WebLLM sources from the WebLLM backend. Replay does not load a local model.

On an empty local board, the assembled block grew from **90,964 to 91,664 UTF-8 bytes (+700, 0.77%)** for all three replay prompts and for “Capture an idea for a concierge service”. The latter took 0.428/0.632 ms before and 0.192/0.389 ms after to assemble (p50/p95, 50 warmups and 500 builds per version, empty snapshot and memory). This measures prompt construction only. The user request itself is separate.

| Canvas replay | End to end before → after, p50/p95 ms | Overhead before → after, p50/p95 ms | Model turns / tool calls, both | Acceptance, both |
|---|---|---|---|---|
| `greeting` | 14/205 → 10/157 | 14/205 → 10/157 | 0 / 0 | Pass |
| `memory-recall` | 18/43 → 11/18 | 18/43 → 11/18 | 0 / 0 | Pass |
| `plan-only` | 147/385 → 106/227 | 42/239 → 31/129 | 4 / 5 | Known miss, 2 turns allowed |

The local comparison used `bench --mode replay --surface canvas --runs 5` per variant (30 executions). A temporary Vitest loader supplied the pre-change Canvas sources and contract from `075e976ea` for the first run. Both used the same working-tree driver, linked runtime, prompts, grants and committed cassettes. `bench compare` returned **accept** with 3 matched cells, 49 paired stage and operation rows within noise, no unmatched rows, zero timing breaches and zero new findings. Median cell p50/p95 moved from 18/205 to 11/157 ms. Concurrent builds and the small sample preclude a speedup claim.

Planning replay reported 21,217 prompt tokens per turn in both versions. All 20 planning requests on each side lacked recorded request fingerprints. Replay reuses recorded usage, so the byte increase above is the direct measurement. Live token cost, model behavior on Ideas requests, survey transport latency and device inference remain unmeasured.

**Separate full-matrix check.** Local replay covered 170 executions across 34 cells. The initial matrix missed VS Code because its linked builds were stale. After rebuilding, the VS Code suite supplied the remaining 40 executions. Running the standard analyzer over the combined records found 22/34 accepted, 12 known acceptance misses, zero new findings and no path differences. **The local timing gate failed** with 33 budget breaches across cloud (12), on-prem (10) and VS Code (11). Canvas had none. The baseline and cassettes remain unchanged.

For context, the previous local report also lacked VS Code. Across the 26 common cells, median cell p50/p95 went from 68/192 to 45/175 ms, within noise. Breaches went from 35 to 22 on those six surfaces. Multiple runtime edits were in progress, so only the separate Canvas comparison above isolates the prompt changes. The single-execution and duplicate implementation checks passed against the starting tree, with zero duplicate groups in touched files.

### Measured time per step

For each span the bench sums repeated occurrences in each execution, then pools those totals across cells and takes nearest-rank p50 and p95. Every build column reports **p50 / p95 in milliseconds**. Counts show how many of 170 executions emitted the span in each build. All runs in this table had the same sample counts. A zero is a measured millisecond value. A missing sample is unmeasured. Nested operations overlap, so adding rows overstates elapsed time.

| Step | Span | n per build | 4d7ef0031 | 937a7f98c | 4dfa8b626 | c2ebdddb4 | b591f3a29 (2) | 89c5d4e47 | c6b101f26 | f0def239a | dd5fa270e | 75e852b33 | e52329966 | b4317f58f | Local before | Local after | f861b2d19 | a9c1046b5 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `surface` | 170 | 1 / 3 | 0 / 2 | 1 / 3 | 1 / 3 | 1 / 4 | 1 / 3 | 1 / 3 | 1 / 3 | 1 / 4 | 1 / 3 | 0 / 2 | 1 / 3 | 3 / 14 | 2 / 7 | 1 / 3 | 1 / 3 |
| 1a | `host_policy_gates` | 70 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 3 | 0 / 2 | 0 / 3 | 0 / 3 | 0 / 3 | 0 / 3 | 0 / 2 | 0 / 3 | 1 / 12 | 1 / 9 | 0 / 3 | 0 / 3 |
| 1b | `host_directives` | 40 | 1 / 8 | 1 / 6 | 1 / 6 | 1 / 8 | 1 / 11 | 1 / 8 | 1 / 7 | 1 / 9 | 1 / 9 | 1 / 9 | 0 / 5 | 1 / 10 | 5 / 44 | 3 / 17 | 1 / 9 | 1 / 6 |
| 1c | `host_grounding` | 70 | 1 / 2 | 1 / 2 | 1 / 3 | 1 / 1 | 1 / 2 | 1 / 2 | 1 / 1 | 1 / 2 | 1 / 2 | 1 / 2 | 0 / 1 | 1 / 2 | 4 / 11 | 3 / 4 | 1 / 2 | 1 / 1 |
| 1d | `host_identity_bind` | 70 | 1 / 4 | 1 / 3 | 0 / 4 | 0 / 4 | 1 / 6 | 1 / 4 | 0 / 4 | 1 / 5 | 1 / 5 | 1 / 6 | 1 / 3 | 1 / 6 | 4 / 28 | 1 / 24 | 0 / 5 | 1 / 4 |
| 1e | `host_tool_catalog` | 70 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 2 | 0 / 1 | 0 / 1 | 0 / 1 |
| 1f | `host_model_setup` | 70 | 0 / 17 | 0 / 14 | 0 / 15 | 0 / 16 | 1 / 21 | 1 / 14 | 0 / 14 | 0 / 17 | 1 / 14 | 0 / 18 | 0 / 10 | 0 / 17 | 1 / 89 | 1 / 67 | 0 / 16 | 0 / 13 |
| 2 | `route` | 170 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 3 | 0 / 2 | 0 / 2 | 0 / 3 | 0 / 2 | 0 / 2 | 0 / 1 | 0 / 2 | 1 / 7 | 0 / 4 | 0 / 2 | 0 / 2 |
| 3 | `answered_prefetch` | 35 | 0 / 2 | 0 / 1 | 0 / 2 | 0 / 2 | 1 / 3 | 0 / 2 | 0 / 3 | 0 / 3 | 1 / 3 | 0 / 2 | 1 / 2 | 1 / 3 | 1 / 14 | 1 / 5 | 1 / 3 | 0 / 2 |
| 4 | `answered_memory` | 25 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 1 / 2 | 0 / 1 | 0 / 1 | 1 / 2 | 1 / 2 | 0 / 2 | 0 / 1 | 1 / 2 | 2 / 8 | 1 / 4 | 0 / 2 | 0 / 1 |
| 5 | `start` | 170 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 |
| 5 | `host_journal` | 0 | n/a | n/a | n/a | n/a | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed |
| 5 | `host_change_set` | 0 | n/a | n/a | n/a | n/a | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed |
| 6 | `compose` | 170 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 0 |
| 7 | `work` | 170 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 |
| 8 | `opening` | 170 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 0 | 0 / 0 |
| 8 | `context_pack` | 170 | 0 / 9 | 0 / 7 | 0 / 9 | 0 / 9 | 0 / 12 | 0 / 9 | 0 / 10 | 0 / 11 | 0 / 11 | 0 / 12 | 0 / 6 | 0 / 12 | 0 / 55 | 0 / 38 | 0 / 11 | 0 / 9 |
| 9 | `kernel` | 110 | 19 / 90 | 15 / 76 | 17 / 87 | 17 / 85 | 21 / 107 | 15 / 80 | 17 / 83 | 19 / 89 | 19 / 90 | 18 / 85 | 12 / 61 | 21 / 100 | 236 / 1288 | 124 / 748 | 19 / 88 | 15 / 74 |
| 9 | `model_request` | 110 | 4 / 28 | 4 / 20 | 4 / 24 | 4 / 22 | 6 / 31 | 4 / 22 | 4 / 26 | 5 / 29 | 5 / 28 | 5 / 27 | 3 / 16 | 5 / 30 | 26 / 149 | 13 / 81 | 5 / 28 | 4 / 23 |
| 9 | `model_synthesis` | 15 | 1 / 4 | 1 / 3 | 1 / 3 | 1 / 3 | 1 / 5 | 1 / 3 | 1 / 6 | 1 / 4 | 1 / 4 | 1 / 4 | 1 / 3 | 1 / 6 | 4 / 29 | 2 / 14 | 1 / 5 | 1 / 4 |
| 10 | `dispatch` | 110 | 4 / 47 | 3 / 43 | 3 / 41 | 4 / 42 | 4 / 51 | 3 / 44 | 5 / 41 | 3 / 48 | 4 / 48 | 4 / 42 | 3 / 34 | 4 / 51 | 45 / 1404 | 24 / 763 | 5 / 46 | 4 / 36 |
| 10 | `governance_check` | 110 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 2 | 0 / 1 | 0 / 0 | 0 / 1 |
| 10 | `guard_check` | 0 | n/a | n/a | n/a | n/a | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed |
| 10 | `platform_preflight` | 110 | 1 / 6 | 1 / 6 | 1 / 6 | 1 / 6 | 1 / 7 | 0 / 2 | 0 / 3 | 1 / 3 | 1 / 3 | 1 / 3 | 0 / 2 | 1 / 3 | 3 / 14 | 2 / 9 | 1 / 3 | 0 / 3 |
| 11 | `spawn` | 10 | 5 / 11 | 4 / 10 | 4 / 9 | 4 / 10 | 6 / 12 | 5 / 12 | 4 / 10 | 6 / 11 | 6 / 12 | 5 / 12 | 4 / 7 | 6 / 12 | 21 / 376 | 11 / 134 | 5 / 11 | 5 / 9 |
| 12 | `ledger` | 65 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 |
| 13 | `finish` | 75 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 2 | 0 / 1 | 0 / 1 | 0 / 1 |
| 13 | `close_out` | 10 | 0 / 3 | 1 / 2 | 0 / 3 | 0 / 3 | 0 / 4 | 0 / 3 | 0 / 3 | 1 / 4 | 0 / 5 | 0 / 4 | 0 / 2 | 0 / 4 | 1 / 15 | 0 / 9 | 0 / 4 | 0 / 3 |
| 13 | `code_health` | 0 | Not instrumented | Not instrumented | Not instrumented | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed |
| 14 | `settle` | 170 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 2 | 0 / 3 | 0 / 2 | 0 / 2 | 0 / 3 | 1 / 3 | 0 / 2 | 0 / 1 | 0 / 3 | 1 / 9 | 1 / 5 | 0 / 3 | 0 / 2 |
| 14 | `store_save` | 170 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 3 | 0 / 2 | 0 / 1 | 0 / 1 |
| 14 | `memory_consolidate` | 170 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 2 | 0 / 1 | 0 / 1 | 0 / 1 |
| 14 | `memory_commit` | 0 | n/a | n/a | n/a | n/a | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed | Not observed |
| 14 | `host_settle` | 170 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 |
| 15 | `grade` | 170 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 2 | 0 / 1 | 0 / 1 | 0 / 1 |
| 16 | `outcome` | 170 | 0 / 8 | 0 / 6 | 0 / 8 | 0 / 8 | 0 / 11 | 0 / 8 | 0 / 9 | 0 / 10 | 0 / 9 | 0 / 10 | 0 / 5 | 0 / 11 | 0 / 45 | 0 / 31 | 0 / 10 | 0 / 8 |
| ✕ | `user_stop` | 5 | 0 / 2 | 0 / 3 | 1 / 1 | 1 / 2 | 1 / 2 | 1 / 2 | 0 / 2 | 0 / 2 | 0 / 3 | 1 / 2 | 0 / 1 | 1 / 2 | 2 / 7 | 1 / 3 | 1 / 3 | 1 / 2 |

### Which steps need to run

There are sixteen labels and several nested operations. They do not represent sixteen mandatory waits.

| Steps | Execution decision |
|---|---|
| 1 and 2 | Keep admission, identity, routing and cancellation. Overlap independent setup reads after authorization. Model setup p95 fell from 17 to 14 ms relative to the original replay. |
| 3 and 4 | Stop after a valid local answer. Memory lookup only applies when eligible. |
| 5 to 8 | Keep separate trace labels for lifecycle, composition, work and opening. They can share one preparation pass. Their zero-millisecond medians offer little evidence for removing instrumentation. |
| 9 to 11 | Invoke the kernel only when needed. Keep governance before dispatch and spawn only for delegated work. Forced synthesis is a recovery path. The child kernel now meets its original limit. |
| 12 and 13 | Keep the ledger for outstanding work. Use one review decision for prose completion and explicit finish. Avoid collecting changed paths without a review port. Reuse clean results only with a matching file stamp. |
| 14 to 16 | Keep durable settlement before publishing the outcome. Batch independent telemetry where ordering permits. Preserve grading evidence, idempotency and cancellation. |

### Per-step contract

The table records design targets. CI enforces the measured replay budgets in `baseline.json`. Model responses are replayed locally.

Live-mode model time is reported for each step and never gated.

| # | Step (span · operation) | What it does | **Why it is needed** | Shared optimized function (one copy) | Metrics recorded | Budget (replay p50) | Divergence fix → metric it must move |
|---|---|---|---|---|---|---|---|
| 1a | surface · `host_policy_gates` | Org/project policy, approval gates, spend caps | Refuse or gate a run **before** it costs anything; the same rules apply on every surface | `brainRunHost` policy port → `RunPolicy.approvalGates` | ms, gates evaluated, blocked? | 20 ms | P1: gates stay first. A refused run starts 0 other setup steps (spans after a block = 0) |
| 1b | surface · `host_directives` | Project and user rules into the prompt | The model follows house rules without spending turns discovering them | directives port | ms, directive bytes | 20 ms | P1: runs concurrently. `surface` p95 drops from the sum of six steps to gates + the slowest branch |
| 1c | surface · `host_grounding` | Workspace/board snapshot: branch, dirty files, open editors or board | Saves the exploratory "where am I" tool turns, typically 1–3 model turns | grounding port | ms, snapshot bytes | 150 ms | P1: runs concurrently. `surface` p95 (as 1b) |
| 1d | surface · `host_identity_bind` | Binds chat ↔ run row | Persistence, resume, Stop target and diagnostics all key on it | `runIdentity.ts`. **P1:** runs alongside 1a–1c and 1e–1f; its 5 s timeout no longer blocks them | ms, timed out? | 50 ms (off the critical path) | P1: off the critical path. `surface` p95 no longer tracks `host_identity_bind` ms (≤ 5 s timeout) |
| 1e | surface · `host_tool_catalog` | Builds the tool catalog: host tools + MCP | The run can only use what is advertised; a **stable order** keeps the vendor prompt cache warm | **P2:** catalog cached under a version token (MCP connection set + revision) | ms, cache hit, tools total, catalog-order hash | 10 ms hit / 300 ms miss | P2: cache. `host_tool_catalog` p95 on a hit ≤ 10 ms, `cacheHit`=1. D2: one ranker. Advertised-set findings 0; catalog-order hash equal across surfaces and turns |
| 1f | surface · `host_model_setup` | Model choice, failover policy, local-first, usage meter | The right model per role on the first try; avoids a failover mid-run | `modelRouting.resolveModelRoute`, `hostPickFallback` | ms, routing source (pin/role/auto/byo), model per role | 20 ms | D4: sampling from one table per role. Sampling-profile findings 0. D5: injected `random`. Routing-source findings 0 across repeats |
| 2 | route | Quick or full pipeline (plan/code/review phases) | Simple asks skip plan and review overhead; hard asks get them | `runStore/runRoute.ts decideRoute` | quick / full, reused decision | 5 ms | D5: route decision equal across repeats (routing-source findings 0) |
| 3 | outcome · `answered_prefetch` (gate) | Deterministic first: rule/slash → lexical head → local SLM logprob | **0 model turns, 0 tokens** for asks that need no model; prefetch volatile data otherwise | `@builderforce/prefetch runGate` via `prefetchGate.answerDeterministically` (**D3:** lifted into agent-run so every surface has it) | verdict (ANSWER/PREFETCH/LLM), tier reached, confidence, ms | 300 ms (its own budget) | D3: gate lifted into agent-run. `answered_prefetch` span present on cloud, on-prem and workforce; `greeting` = 0 model turns on every surface |
| 4 | outcome · `answered_memory` | Answers from memory when the answer can be replayed | Repeat questions cost no model call | `runMemory.lookupMemoryAnswer` (**D3:** lifted) | hit/miss, recall ms, items recalled | 2.5 s preflight budget; **P3:** overlaps 8 | D3: memory answer lifted. `memory-recall` = 0 model turns on every surface. P3: overlapped preflight. `surface` + `opening` p95 down by up to ~1.5 s on a gate miss; verdicts unchanged |
| 5 | start · `host_journal` · `host_change_set` | runId, journal, change-set capture | Durable resume after a crash, undo of edits, and the one door Stop cancels through | `openRun` + `brainRunHostPorts.gated` | ms | 50 ms | none (shared already) |
| 6 | compose | Composes policy modules: compaction, stall, steering, finish gate, guards, verify, tool selection | **One behaviour on every surface**: a surface supplies ports, never its own policy | `openRun.composeModules` and `prepareAgent` | ms, module ids (fingerprinted) | 5 ms | D6: one span reader. Module-id set identical across surfaces (compose findings 0) |
| 7 | work | Loads the run's ticket/work ledger | The finish gate knows what "done" means for this run | `runAgent` work load | ms, assigned/open | 20 ms | none (shared already) |
| 8 | opening · `context_pack` | Opening rows + context pack: recall, relevant files, prior decisions | Context up front, instead of the model reading its way there turn by turn | `buildContextPack` (one ranker, **D2**) | ms, pack bytes, items, prompt tokens of the opening | 400 ms | D2: context pack ranks with the one ranker (pack items equal across surfaces). P3: recall overlaps context gather (`opening` p95) |
| 9 | kernel · `model_request` | One model turn: prompt → completion | The reasoning itself; everything else exists to make this step **fewer, shorter and cache-hitting** | `agent-loop` kernel; one sampling table per role (**D4**); `ModelTransport` | **live:** TTFT, turn ms, in/out tokens, cache-read share, model, role. **both:** turns per role, pipeline overhead per turn (turn ms minus model ms) | overhead 30 ms/turn | D4: `ModelRequest.sampling` set per role on every transport. D1: browser worker runs this kernel (worker fingerprint = canvas, 0 findings). D5: model choice equal across repeats |
| 9a | kernel · `tool_selection` | The turn's tool menu: forced-turn ladder, surface menu, final turn, ranked tools | Times selection inside the `kernel` span | `kernelSelection.ts` | ms per turn | — (measured) | none |
| 9b | kernel · `turn_compaction` | The compaction hook, its apply and its `context.compacted` event | Times compaction inside the `kernel` span | `kernelStep.ts prepareTurn` | ms per turn | — (measured) | none |
| 9c | kernel · `turn_decision` | The turn's model decision and tail (brief, sections) | Times the decision and tail inside the `kernel` span | `kernelStep.ts prepareTurn` | ms per turn | — (measured) | none |
| 10 | dispatch · `governance_check` · `guard_check` · `platform_preflight` | Gate each tool call, then run it | Safety and approvals per call; guards stop re-reads, loops and duplicate writes, which are the main source of wasted turns | `kernelToolHooks` | per call: gate ms, tool ms, blocked?, duplicate/re-read caught | gate 20 ms/call | D1: worker tool calls pass `kernelToolHooks` (`governance_check`/`guard_check` spans present on the worker). Rule 6: no `tools` model call outside registered transports |
| 11 | spawn | Starts sub-agent runs; each child re-enters at step 5 | Parallel work on independent parts | `runTurn` spawn → child `openRun` | ms to child start, children, child p95 | 100 ms to start | none (shared already) |
| 12 | ledger | Open-work check before the run may finish | No premature "done" while tickets are still open | `workflowHooks finish.openWork` | blocked?, assigned/done/open | 10 ms | none (shared already) |
| 13 | finish · `close_out` | Deterministic finish: ship + ticket close with no model turn when possible | Avoids the final "summarize and close" model turn | `deterministicFinish.ts` (**D3:** lifted) | ms, model turns avoided | 50 ms | D3: deterministic finish on every surface. `close_out` model turns avoided > 0 on `multi-edit-test` (it runs on vscode and on-prem, §4) |
| 14 | settle · `store_save` · `memory_consolidate` · `memory_commit` · `host_settle` | Persists state, consolidates memory, host settle | Resume, learning for the next run, the chat row the person sees | `runSettle.ts` | ms per op, bytes saved | save 100 ms; consolidate 500 ms (not blocking the answer) | D6: settle spans readable on every surface through the one reader |
| 15 | grade | Builds the §8.2 outcome row | Routing learns from outcomes, diagnostics show the run | `buildOutcomeRow` | tokens, cost, turns, tool calls, compactions, fallbacks | 5 ms | D6: outcome row present on every surface |
| 16 | outcome | Answer delivered | The thing the person asked for | `runSettle` → surface render | **end-to-end ms** (prompt → answer), first visible token ms | — (reported) | All: end-to-end ms and pipeline overhead ms (§2 whole-run) must not regress after any step |
| ✕ | finish · `user_stop` | Stop from any step: abort stream, tools, children, queued turns | The person is in control; nothing keeps spending after Stop | `runSteer.stop` → `childOwnerLifecycle.stopTree` | press → every run in the tree settled, ms | 500 ms | none (Stop already unified); `user_stop` ≤ 500 ms must not regress |

### Whole-run metrics (every prompt × surface)

- End-to-end ms; pipeline overhead ms (end to end minus model time); first visible token ms.
- Model turns (total and per role); answered without a model (step 3 or 4)?
- Prompt tokens per turn and cache-read share. A falling cache share means the catalog or prompt order changed.
- Waste: re-reads, retries, aborted turns, compactions, fallbacks, guard blocks.
- Request drift vs cassette (§4 Modes).

## 3. What exists and is reused (no parallel copies)

| Need | Reused from |
|---|---|
| Stage spans, 14 stages + operation map | `packages/agent-run/src/telemetry/workflowMetrics.ts` (`measureWorkflow`, `WORKFLOW_OPERATIONS`) |
| Execution-path formatter | `brain-embedded/src/executionPath.ts` |
| Scripted model, streaming | `clients/vscode/harness/fakeGateway.ts`, `brain-embedded/src/test/brainRunHarness.ts scripted()` |
| Wire capture + volatile-field masking | `brain-embedded/src/run/parity/recorder.ts` (`copyWire`), `parity/normalise.ts` |
| Full VSIX host in-process | `clients/vscode/src/brain/brainRunHostTestKit.ts` → `createBrainRunHost` |
| Live probe | `clients/vscode/harness/probe.ts` |
| Golden task shared by all adapters | `packages/agent-run/src/conformanceTask.ts` |
| Outcome row (tokens, cache read, tool calls, compactions) | `packages/agent-run/src/telemetry/outcomeRow.ts` |

The bench **promotes** test-only pieces into the bench package where they are needed outside tests:
`fakeGateway`, `copyWire`/`normalise`, and the host test kit's port builder. Each one is **moved**, not copied. Old imports
are migrated in the same pass. Leftover copies fail the duplicate check.

## 4. Shape

`packages/pipeline-bench` is a source-only package, aliased where it is consumed, per `check-source-package-graph`.

```
packages/pipeline-bench/
  src/contract.ts        BenchDriver, BenchPrompt, BenchRun, StageSample, Fingerprint
  src/suite/*.json       the prompt sample (§5)
  src/cassette.ts        record/replay decorators: BrainStreamFn + ModelTransport
  src/fingerprint.ts     run → consistency fingerprint (§6)
  src/report.ts          per-stage aggregation (p50/p95), waste counters, markdown + JSON
  src/consistency.ts     cross-surface fingerprint comparison → divergence findings
  src/baseline.ts        budget gate vs baseline.json
  src/vocabulary.ts      a surface's tool vocabulary; which cassettes a recording may replace
  src/cli.ts             `pnpm --dir packages/pipeline-bench bench [--mode replay|live|record] [--surface …] [--prompt …] [--runs N] [--model id] [--update-baseline [--triage]]` (`--repeat N` is an alias of `--runs N`)
  src/benchTargets.json  where each surface's bench suite runs (package dir + suite file; `parity: false` = reported, not compared)
  src/surfaceProfile.json each surface's own steps, tool names and tool vocabulary (DATA)
  baseline.json          per-prompt, per-stage budgets (replay mode) + knownFindings (the findings ratchet)
  cassettes/<prompt>/<vocabulary>/<lane>/<ordinal>.json   lane `child:<n>` is stored as `child_<n>` on disk
```

**Drivers live with the surface that owns their ports.** The bench package never imports a surface.
Each surface exports one `BenchDriver` (`{ surface, start(prompt, transport, signal) → BenchRun }`) built on its real
entry. The registry is a DATA file, `src/benchTargets.json`: one row per surface naming the package dir whose OWN vitest loads the driver and the one-line suite file (`defineBenchSuite`) it filters to. The CLI spawns each row; there is no branch per surface. Adding a surface is a row there plus its suite file.

All seven benchmark hosts participate in parity checks, including the browser agent worker through the shared Brain entry. Each prompt names the surfaces it runs on (`surfaces` in `src/suite/*.json`); a surface is left out only for a capability it does not have, never to hide a path divergence.

| Benchmark host | Driver file | Real entry it drives | Vocabulary | Prompts it does not run, and why |
|---|---|---|---|---|
| vscode | `clients/vscode/src/brain/benchDriver.ts` | `createBrainRunHost(...).start` (full `runTurn` host setup + gated start) | canonical | none |
| rovr | `clients/chrome/src/host/benchDriver.ts` | `launchConversationRun` → `startRun` (Rovr's production catalog) | canonical | `read-only`, `single-edit`, `multi-edit-test`, `spawn-child`, `stop-midrun`: Rovr has no file tools |
| canvas | `frontend/src/components/creation-canvas/bench/benchDriver.ts` | `runCreationCanvasAi` → `buildCanvasBrainRequest` → `startRun` | canonical | `read-only`, `single-edit`, `multi-edit-test`, `spawn-child`, `stop-midrun`: the canvas has no file tools |
| browser-worker | `frontend/src/lib/browserRuntime/benchDriver.ts` | `runOnce` → `startRun` through the tab tool host | canonical | everything but `greeting` and `plan-only`: the worker has no file tools and no memory port |
| cloud | `api/src/application/runtime/benchDriver.ts` | `runCloudAgent` → `openCloudRunHost` → `openRun`, ticked as the Durable Object ticks it | canonical | `multi-edit-test`: no shell without a sandbox; `spawn-child`: a cloud sub-agent is its own Durable Object execution, which the bench does not host |
| on-prem | `agent-runtime/src/run/benchDriver.ts` | `runOnPremAgent` → `openOnPremRun` → `openRun` | canonical | `memory-recall`: on-prem memory is the gateway's SSM service, which needs a model checkpoint the bench host lacks |
| workforce | `packages/agent-workforce/src/benchDriver.ts` | `createEnvAgentHost().start` with the workforce's env port and context pack | **canonical** | `single-edit`, `multi-edit-test` require the unavailable `edit_file` capability; `spawn-child`: one developer agent, no delegation |

`memory-recall` runs on vscode, rovr and canvas as well as cloud and workforce: each Brain surface's driver seeds the prompt's `memory` through an in-memory memory port on its real recall path.

The matrix is 34 cells: `greeting` 7, `memory-recall` 5, `multi-edit-test` 2, `plan-only` 7, `read-only` 4, `single-edit` 3, `spawn-child` 2, `stop-midrun` 4. All 34 are parity cells after D1.

Every driver measures through the one driver kit (`src/driverKit.ts`), with these rules:
- A model turn whose request names no role is counted under the kit's one default role, `"chat"`, on both the stream and the transport path. A turn whose call threw keeps its time and its `error` (`BenchTurn.error`).
- `firstTokenMs` is the first visible model text, and `BenchRun.firstTokenSource` says which clock stamped it: `stream`, the first non-empty delta on the stream path, or `completion`, the end of the first completion carrying text on the transport path. The report keeps the clocks apart (`CellReport.firstTokenBySource`): when a cell's repeats mix clocks it gives one p50 / p95 per source, for example `120 / 180 (stream) · 300 / 310 (completion)`, and never pools the two. The cell's `firstTokenMs` is set only when every repeat used the same clock.
- `blocked` is decided per call, from that call's OWN result (`isBlockedResult`): the bench's refusal (`benchRefusal`, read by `isBenchRefusal` wherever the result carries it: the text itself, the `error` or `output` field of a result that failed (`ok` is not `true` and `exitCode`, when present, is not 0), or the JSON text of such a result, judged by the same rule; a call that succeeded and only quotes or prints the text, such as a sub-agent's report or an echoing command, is not refused), a governance gate's refusal (`{ ok: false, gate }`, a declined approval too), or the environment's Shield (`{ ok: false, refusal }`, except a `timeout`). Never by tool name, never by a mark another call left, and never from `policy.blocked` (it is emitted before dispatch, for the whole batch). A tool that runs and returns `ok:false` is not blocked. The bench's gates only return the refusal; they mark nothing.
- The VSIX native tool runner's governance refusal (`clients/vscode/src/native/nativeRunTool.ts`, `{ ok: false, error: "Blocked by a governance gate: …" }`, with no `gate`) is NOT counted blocked. It is a real divergence from the kernel's `{ ok: false, gate }`, so the bench surfaces it rather than matching a surface-specific string (`DEFER-G021`).
- There is ONE recording point: the run's event stream. `recorder.events(sink, lane)` records every `tool.dispatched` (its `tool`, `callId` and `result`), so meta tools (`tool_search`, `update_task_state`) and gate refusals are recorded like any other call. Read-coverage stubs and parked-approval results emit no `tool.dispatched` (`kernelHooks.ts`), so they are not recorded here. on-prem, workforce, vscode, rovr and canvas record there. On-prem taps it through `OnPremRunParams.decorateEvents`. The Brain surfaces tap it through `BrainRunRequest.decorateEvents`, applied in `runPrepared.ts`: canvas sets it through `CanvasAiOptions.decorateEvents`, rovr through its `prepareRun`, and vscode through the host port `BrainRunHostPorts.decorateEvents`. Every one of these seams is unset in production, and the run then binds its own sink as it is.
- The run's own calls and its sub-agents' calls are both recorded, each tagged with its run's lane: the run's own on `main`, which is left untagged, and the n-th sub-agent's on `child:<n>` (`BenchToolCall.lane`). On-prem and the VSIX host hand each child's event sink to the seam with its spawn index, and both seams map it to a lane through the kit's one `recorder.laneEvents`. On-prem numbers children in spawn order. The VSIX host numbers them in the order each one's first run reaches its model setup step, so a child stopped earlier in its setup takes no index, and a resumed child keeps its index. That one index (`runSpawnIndexes`) is read by both the child's model stream (`BrainRunHostPorts.stream`'s `run.child`) and its event seam, so a child's model lane and event lane always match. Rovr hands its seam no spawn index, so its sub-agents' calls are recorded on `main`: one stream, with no lane.
- Recording-point exceptions are declared as `recording` in `surfaceProfile.json` (`SurfaceProfile` `ToolRecording`). The browser worker records through `recorder.events` on the shared Brain run. The profile requires event recording. The cloud reads its calls back from its persisted audit rows (`auditRows`). The kit stamps the point a run actually used on `BenchRun.recording`: `events` when `recorder.events` was bound, `dispatcher` when only `recorder.wrapTool` was used. The cloud's read-back is not stamped yet.
- A transcript row with no content (an assistant row that only calls tools) reaches a transport as the empty text on every surface: every surface (the bench drivers and the cloud's model seam, `api/src/application/runtime/transportProxy.ts`) reads rows through `toRunRow`, which maps no content to the empty text.
- Consistency compares the tool-call sequence per lane: the run's own calls against the run's own, and each `child:<n>` against the same child lane, never pooled.
- Seeding (the prompt's `memory`, the fixture copy) runs in the driver's `prepare`, off the clock. The clock stops before the spans are read back.

### Modes

- **replay** is the default and the CI mode. A cassette replays model responses **by turn ordinal** for `(prompt, vocabulary, lane, turn)`, so every surface of one tool vocabulary gets the same model behaviour. The run measures only our pipeline: no network, no cost.
  - Lanes keep independent conversations apart, each with its own ordinals: `main` (the run), `summary` (a compaction summary, on the transport's `summarize` and on a Brain stream request with the utility role) and `child:<spawnIndex>` (a spawned child run, via `model.forLane`). On disk a lane name is a path segment with anything outside `[a-zA-Z0-9._-]` replaced by `_`: `child:0` is stored as `child_0`, a child's summary lane `child:0:summary` as `child_0_summary`.
  - **Tool vocabulary.** All seven benchmark hosts replay the canonical recording. The environment uses the shared catalog definitions and handlers for `list_files`, `read_file`, `write_file` and `run_command`. With both list and read grants it also supports `search_code`, `repo_map` and `semantic_search` through the same port. Only the port and the permission ledger use the dotted environment keys. Historical workforce cassettes remain on disk for audit. A model-facing rename is a consistency finding.
  - Each request's masked wire hash (`copyWire` + `normalise`, with the model pin masked in every mode) is stored next to the response.
  - If a surface's hash changes from its recorded hash, the report shows **request drift**. That signals prompt-cache stability and catches prompt-size regressions.
- **record** runs live against one pinned model and writes the cassettes. The request names the pinned `model`; the pin is held by the bench's exact-match check below, not by the gateway, and `strict` is not sent on the wire (D4 / fix 1). It is run manually or by `workflow_dispatch`, and the gateway bearer is read from `BF_EDITOR_KEY`. In CI, the workflow signs in with the existing QA account secrets (`BF_QA_EMAIL` / `BF_QA_PASSWORD`) through qa-e2e's `login()` (`pnpm --dir qa-e2e run bench:token`), and exports its 1 h workspace token as `BF_EDITOR_KEY`. The workflow's optional `workspace` input (`BF_QA_TENANT_ID`) picks the workspace the token is for; empty means the account's default. No separate editor-key repo secret is needed. Locally, any editor key in `BF_EDITOR_KEY` works.
  - The pin is held by record mode's exact-match check, not by the wire: the request names the pinned `model`, and an answer whose model is not exactly the pin, or names no model, fails the recording with both models named. Nothing is written for that turn. The bench does not need `strict` on the wire, because that check already fails on any model mismatch; Phase 0 leaves the gateway transport's request body as production sends it. Sending `strict` is a measured fix under D4 / fix 1.
  - A vocabulary's cassette of a prompt is shared by its surfaces. The agent pipeline is one pipeline, so a vocabulary with a reference surface (`surfaceProfile.json` `reference`: the VSIX for `canonical`) is recorded from that surface alone. Every other surface of the vocabulary replays it, and anything a surface asks differently shows up as request drift or a consistency finding. Selecting one of those surfaces in a record run is refused. A vocabulary with no reference, or a prompt its reference does not run, keeps the all-members rule: the cassette is replaced only when every surface of that vocabulary that runs the prompt is selected, and a selection that covers the group only in part is refused (it would wipe the other surfaces' turns and hashes). A group none of whose surfaces is selected is left alone.
  - Record mode checks each task repeat against the same acceptance rules as replay before replacing a cassette. Pending questions, missing required text or tools, failed verification and excessive turns fail the recording even when the baseline already lists the finding. Stop prompts keep the separate cancellation checks below. A refused model recording returns a nonzero exit code.
  - A recording never destroys the cassette it replaces until it has a better one. The suites record into a temporary cassette root; a (prompt, vocabulary) cassette is swapped into place only when every surface of its group (the reference surface alone, when the vocabulary has one) ran the prompt cleanly: its suite exited 0, it wrote a record for the prompt, and no run of it failed, either outright (`BenchRun.error`) or on a single turn (`BenchTurn.error`). A turn error counts even when the surface swallowed it and the run still ended ok, because a pin mismatch consumes its turn's ordinal and leaves that turn unrecorded. A compaction summary is such a turn too: the driver kit records a transport's `summarize` as a turn of the summary role (`utility`), so a pin mismatch in a summary the surface swallowed still fails the group. The one exemption is a `stop` prompt's own abort: a turn that failed with an abort, in a run whose Stop fired (`BenchRecord.stop.aborted`). A turn is an abort when its recorded error name (`BenchTurn.errorName`, the thrown value's own name, kept beside its message) is `AbortError`, whatever its message, or when its message is one of the abort messages (`Aborted`, `The operation was aborted`). Before it swaps, the staging also checks every lane of the group's staged cassette: its ordinals must run `0, 1, 2, …` with no gap, and a group that staged nothing at all is refused too, because swapping nothing in would delete the committed cassette. A refused group leaves the committed cassette byte-identical and is logged.
  - The swap never leaves a half-deleted cassette: the staged cassette is copied beside the committed one (`<dir>.new`), the committed one is renamed aside (`<dir>.old`), `.new` is renamed into place, and only then is `.old` removed. If any step fails, `.old` is restored, and the temporary root is kept, not removed, with its path logged, so the recording is not lost. If that restore fails too, the log says the committed cassette is at `<dir>.old` and must be moved back by hand, never that it is as it was; a leftover `.new`/`.old` is git-ignored and is not uploaded by the workflow's cassette artifact. Otherwise the temporary root is removed either way.
  - A Brain-path recording through the gateway transport carries the request's messages, tools, role, `maxTokens` and `sampling` (D4: `ModelRequest.sampling`, the `temperature`/`topP` the model policy decided from the one role table, `samplingFor` in `agent-run` `policy/model/sampling.ts`). Each recorded turn keeps its temperature, and the fingerprint reports it per role as `helpers.samplingByRole` (a role whose turns disagree reports every value, a finding). Image parts are not carried (a row's text only; the suite attaches no picture). A driver that hands the bench model no inner model gets the real one: the gateway transport (`@builderforce/agent-run/gateway-transport`) on the gateway's `/llm` route. `BF_BASE_URL` is the gateway ROOT (default `EDITOR_GATEWAY_BASE`, the same meaning as the VSIX `builderforce.baseUrl` setting), and calls go to `<root>/llm/v1/chat/completions`. Replay never builds it.
- **live** runs end to end against real models for real-world timings. It is reported only and never gated.

The workflow's cassette artifact (`pipeline-bench-cassettes`) is uploaded on every record run, failed or not, so a recording whose run failed only the consistency or budget gate (findings `baseline.json` does not list yet) is still delivered for review. The `update_baseline` input (default off) runs the bench with `--update-baseline --triage`: it rewrites `baseline.json` from the run (stage budgets = the worst stage p50 + headroom and at least +15 ms, turn/tool/token maximums from the p95, new findings written with an empty divergence for the coordinator to triage) and uploads it as the `pipeline-bench-baseline` artifact for review; CI never commits it. It mirrors the CLI's rule that `--update-baseline` writes replay budgets, so the workflow refuses it with any mode but `replay`. A first baseline therefore takes two dispatches: record, commit the reviewed cassettes, then replay with `update_baseline`.

## 5. Prompt sample (`src/suite/*.json`)

`{ id, prompt, fixture: <workspace dir>, surfaces: "all" | [...], accept: { tools?: string[], finalIncludes?: string[], verify?: "node verify.mjs" }, expect: { answeredBy?: "prefetch"|"memory"|"kernel", maxModelTurns? }, stop?: { afterToolCalls?, afterModelTurns? }, memory?: { key, text }[] }`. `memory` is seeded through each surface's real memory port before the run. A prompt with `stop` has its run aborted by the bench at the first model request past either threshold; it is accepted when no model request or tool execution follows the abort and the run reports stopped/cancelled, not an error.

Seed suite (8). Which surfaces run each prompt, and why the others do not, is the surfaces table in §4:

| id | Exercises |
|---|---|
| `greeting` | Prefetch gate answers with **0 model turns** |
| `memory-recall` | Memory answer, 0 model turns (vscode, rovr, canvas, cloud, workforce) |
| `read-only` | "List the files, then say hello." (the conformance task) |
| `single-edit` | One file edit + diff (vscode, cloud, on-prem) |
| `multi-edit-test` | Edits + a test run, deterministic finish (vscode, on-prem) |
| `plan-only` | Plan role and routing |
| `spawn-child` | Sub-agent spawn, ledger, child settle |
| `stop-midrun` | Stop latency: `user_stop` span, whole tree settled |

Acceptance is **outcome-based**: tools used, required final text, a verify script. Output does not have to be byte-equal.

## 6. Consistency (the unification check)

The fingerprint of one run is:

- the **ordered stage/operation path** from workflow spans, with timings stripped. Preserve the order within the owner and each child. Compare the complete set of child paths using the same canonical lane numbering as tool calls. Each child keeps the same host-operation rules as its owner. A missing child or shared stage is a finding.
- **helpers engaged**: prefetch verdict, memory-answer verdict, deterministic finish, tool-ranker id, advertised tool count and catalog-order hash, prompt-cache key stability across turns, sampling profile per role, routing decision source;
- the **tool-call sequence** (names + ordinal), per lane (§4 driver kit rules). The run's own lane is compared in order. Its sub-agents' lanes are compared as a multiset: children spawned in parallel are numbered in whatever order a surface starts them, so their per-lane sequences are sorted canonically and renumbered `child:0…` before comparison, and a `child:0`/`child:1` swap is not a finding. Known blind spot: the per-lane comparison does not see whether the owner waits for its child before its next call, because calls of different lanes are never ordered against each other;
- **model turns per role**;
- the outcome (accept pass/fail).

`consistency.ts` compares fingerprints for the same prompt across surfaces.

- **Allowed differences are DATA.** `src/surfaceProfile.json` lists each surface's own operations, for example the VSIX `host_*` setup operations.
- **Anything else is a finding:** `{surface, prompt, expected, actual, divergesAt: file:line}`. `divergesAt` comes from the operation's registered owner (§6.1). A repeat-path finding (D5) also carries `detail`, the repeat that left the path; it is report text only and not part of the finding's id. Its `expected` / `actual` (the first step where two repeats diverge) are themselves the nondeterminism being reported, so they are not part of the id either: a field whose values are run-varying by definition is listed in `consistency.ts` `VOLATILE_VALUE_FIELDS` (today only `repeatPath`), and its id is `prompt | surface | field`. A run whose `BenchRun.recording` (where the driver kit actually recorded its tool calls) differs from its surface's declared `surfaceProfile.json` `recording` (absent ⇒ `events`) is a `recording` finding, once per (prompt, surface); a run that carries no `recording` is not checked.
- **The gate is a ratchet.** `baseline.json` `knownFindings` lists the findings the Phase 0 baseline already has, each tied to the divergence or step that closes it. The bench fails on a finding that is NOT known, or on a budget breach (§7). A known finding is reported, not failed; one that no longer appears is reported as closed and leaves the baseline through `--update-baseline`, which refuses to write after any suite failed.

### 6.1 Shared execution contract

The same operation has one name and definition wherever authorized. Execution hosts retain their capability grants, storage and transports. The shared path does not grant repository access. [Completed consolidation and evidence](../../DONE.md#shared-agent-pipeline-and-web-workspace) covers the original differences and performance changes.

### 6.2 Static gate in `scripts/check-one-execution.mjs`

- **Rule 5** (no surface imports `openRun`/`startEngineRun`) now also covers `clients/chrome/src` and `clients/vscode/webview/src`.
- **New rule 6:** a model call that passes `tools` is allowed only in registered transports (`streamChatCompletion`, `gatewayModelTransport`, `channelModel`, `relayModelTransport`, `cloudLlmTurn`, `localFirstTransport`). This catches hand-written loops like D1.
- **New rule 7:** `worker/src` is scanned.
- Allowlists stay empty.

## 7. Performance

### Reported per prompt × surface × mode

- p50/p95 ms per stage and per operation;
- model turns, prompt tokens and bytes per turn, cache-read share, tool calls;
- waste: re-reads, retries, aborted turns, compactions, fallbacks;
- `user_stop` latency.

### Gate (replay mode, CI)

`baseline.json` holds budgets per `(prompt, stage)` (`p50Ms`): the worst stage p50 (median) ms across surfaces + 25% headroom (and at least +15 ms, `MIN_STAGE_SLACK_MS`, since replay stages take a few ms and CI jitter would breach a percentage-only budget), plus maximums for model turns, tool calls and prompt tokens. Stage ms are gated on the p50, not the p95, because a cell has 5 repeats: at n = 5 the nearest-rank p95 is the maximum, so a single GC or PGlite pause, or the cold first repeat, breached by 2–6× (run 50084042037) while the medians stayed stable across runs. A `per: "turn"` / `per: "call"` budget gates the p50 of each run's own ratio. The breach table names the statistic it gated on (`route p50 ms`). The report still shows p50 and p95. A regression fails the build. `pnpm --dir packages/pipeline-bench bench --update-baseline` rewrites it, and that change is reviewed in the diff.

The workflow file is `.github/workflows/pipeline-bench.yml`. A replay runs on every push to main that touches `packages/agent-*`, `pipeline-bench`, `brain-embedded`, `device-auth`, `clients/*`, `api/src/application/runtime`, `api/scripts`, `agent-runtime`, `frontend/src/lib/brain`, the canvas bench, `browserRuntime` or `canvas*.ts` (re-enabled at the Phase 0 exit, 2026-12-17, with the recorded cassettes and the triaged baseline). `workflow_dispatch` takes mode, model, surface, prompt, runs, workspace and `update_baseline`.

### Agent-callable performance checks

An agent with `static-check` can call `analyze_run_efficiency` through the shared registry. The deferred catalog offers it to the verify role. The performance mode is read-only and makes no model calls. Use it separately from the existing `trace` and `budgets` arguments.

The serialized tool schema grew from 1,691 to 3,286 bytes (+1,595 UTF-8 bytes measured with compact JSON) when advertised. Only an explicit probe builds the synthetic registries. Live accounting adds one counter for requests with complete token usage. Neither the schema size nor the deterministic checks measure live model latency.

#### Source and resource checks

The expanded schema measures **5,566 UTF-8 bytes** using compact JSON of `analyzeRunEfficiencyTool.schema`, up 2,280 bytes from 3,286. This is the cost when advertised. The parser loads on demand. A focused runtime test for one changed file exercises two finish reads, one review request and one recheck. Complete reads seed the first four eligible files per run, up to 64,000 characters each (256,000 characters total). Baselines stay in memory and expire on restart. Unchanged runs require no additional file reads. A review may cost an extra model turn. No end-to-end model latency estimate was made.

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

Supply up to 32 distinct integer sizes ≥ 2. A growth pass requires at least three sizes. After sorting, each ceiling is the smallest sample's value multiplied by `f(size) / f(smallest size)`. Choose `constant`, `log` (base 2), `linear` or `nLogN`. An absolute `max` also applies at every size. A zero baseline allows zero work only.

Besides the four live counters, samples accept `operations`, `dbQueries`, `dbWrites`, `telemetryWrites`, `peakBytes`, `promptBytes`, `reReads`, `compactions` and `latencyMs`. Those measurements must come from the workload or host. Supply actual query and write counts separately. For latency and peak memory, keep hardware and repetitions fixed and use the same statistic for every size. Evaluation is deterministic for fixed inputs. Use replay and `bench compare` for timing noise and cross-surface comparisons.

### Pipeline efficiency analysis (deterministic, every run)

**Status: built and running on all seven hosts (see the status below).** The analysis that found this session's optimizations becomes a rule set in the deterministic engine, and every run executes it, so no one has to rerun it by hand. That analysis covered span counts per step, cache rebuilds on every step, writes per persisted span, orchestration against model time, and CPU hot spots. It reuses the run-delta registry, `RuleFinding`, lineage, baseline ratchet and standards ledger. It adds no second registry, finding type or reporter.

| Rule id | Input | Fails when |
|---|---|---|
| `efficiency.cardinality-exceeded` | The run's spans, plus the declared `per` of each operation | An operation runs more often than its scope allows. A `run` operation (start, compose, work planning, opening, context pack, settle, grade, outcome) may run once. A `turn` operation may run once per model turn and a `call` operation once per tool call. This is how start and compose running on every tick showed up before a9c1046b5. |
| `efficiency.undeclared-operation` | Spans, plus the operation registry | A span names an operation that has no declared `per`. Every operation must be declared. |
| `efficiency.sink-write-amplification` | The host's count of persisted telemetry writes | A run makes more than one telemetry write per settle. The cloud measured 69 per six-step edit. |
| `efficiency.orchestration-share` | Span time minus model time | Orchestration p50 exceeds the cell's baseline budget. Budgets come only from `baseline.json`. |
| `efficiency.hotspot` | CPU profile (bench `profile` sub-command, Node only) | One module's self time exceeds its budget. The measured case was span bookkeeping at 10.5%. |

- **Where it runs:**
  - In every run. `agent-run` settles each run by analyzing the span collector it carries, the same one that delivers spans in the final payload. The findings go into that run's standards ledger, on all seven hosts.
  - As the read-only agent tool `analyze_run_efficiency`, through the shared tool registry, for a pasted diagnostics capture.
  - Per cell in `pipeline-bench`, where new findings fail the replay against the known baseline.
  - Through `bench profile` in CI.
- **Where the data lives:** the scope of each operation is a `per` field on `WORKFLOW_OPERATIONS`. It is not a second table.
- **Missing data is never a pass:** a run with no trace, or a host that reports no write count, gets `unmeasured`, not zero findings.
- **Build order:** first the span collector carried in run state (one bounded, numbers-only span list in the outcome row, with per-span writers deleted), then this rule set on top of it.
- **Status, 24 December 2026:**
  - **Built.**
    - Every host collects spans into `RunState.spans`. The cap is `MAX_TRACE_SPANS`; anything past it is counted in `spansDropped`.
    - The terminal settle computes the trace and the efficiency report once and delivers them as `outcome.evidence`.
    - The outcome row carries `trace` and `efficiency`. These are persisted in nullable jsonb columns on `run_model_outcomes` (migrations 1427 and 0041, expand only).
    - The cloud delivers the settle's own evidence via `CloudRunnerDO.cleanup` → `scoreRunOutcome`.
    - `POST /v1/run-outcome` has a 1 MiB body limit, and a client drops the evidence whole rather than exceed it.
    - The `analyze_run_efficiency` tool is offered to the verify role.
    - The bench reports `efficiencyFindings`, `efficiencyMeasured` and `efficiencyUnmeasured` per cell. At 3704818cf only the cloud and on-prem cells were measured, and each one reported `efficiency.sink-write-amplification`.
  - **Per-span writers removed** in 26fd213db, after the user approved the edits to the protected tests. At 5dd9d6d1a all 34 cells are measured, with zero findings.
- **Scope is counted per attempt, not per ideal step:**
  - A `step` operation is counted against `max(steps, invocations)`. A parked approval tick or a resumable retry repeats the step's stages without advancing it, so each pause or retry adds one allowed repeat across the run.
  - `kernel`, `start`, `compose` and `host_settle` are per invocation.
  - `kernel.model_request` is counted against turns plus retried requests (cascade failover and coder re-ask).
  - `kernel.tool_selection`, `kernel.turn_compaction` and `kernel.turn_decision` are per turn. A turn is counted when its tool selection begins, so a turn contained before its request is still counted.
  - Gate operations (`governance_check`, `guard_check`, `platform_preflight`) are counted against calls dispatched. A call that exits the gates early leaves room for one repeated gate elsewhere.
  - So the rule catches repeated work within an attempt. It can miss one duplicate per pause, retry or early exit. These are the rule's precision limits; the thresholds are unchanged.
- **Same trace on every host:**
  - Settle-phase spans of a tick that yields or pauses are dropped, and so is anything recorded between a non-terminal settle and the next tick.
  - Every save is a snapshot.
  - The in-process host keeps its per-run caches for the whole invocation. Everything they hold is saved in the checkpoint, so a durable resume rebuilds the same state.
  - A checkpoint saved before this change delivers no trace, even one paused at step 0. The analysis is then unmeasured, never a partial pass.
  - A Stop that arrives between ticks, when an alarm starts or while the run is paused, records no trace. The analysis is unmeasured, never zero.
  - After an eviction, a host that resumes from its store keeps the evicted tick's partial spans, while the cloud runner restarts from the previous cursor. Each trace is consistent on its own, but the two traces differ.

### Complexity and scaling (acceptance criteria for every pipeline change)

**Status: specified 2026-12-24.** The growth check is provided by the deterministic performance tools (`measurePerformance` in `packages/agent-tools/src/performance.ts` and the `bench performance` command), which are in progress. This section is their acceptance criteria. It is not a second suite. The nested-scan audit of the kernel hot paths is in progress. Big-O stays the first lens, but O(log n) is not the target everywhere. The target is the lowest practical class for each operation. The fastest operation is the one that is removed.

**Target class by operation:**

| Operation | Target | Approach |
|---|---|---|
| Key lookup | O(1) average | `Map` |
| Membership check | O(1) average | `Set` |
| Indexed database lookup | O(log n) | B-tree index |
| Sorted search | O(log n) | Binary search |
| Process every record | O(n) | One pass |
| Comparison sort | O(n log n) | Built-in sort, once |
| Repeated computation of unchanged input | O(1) on a cache hit | Memoization keyed on identity or a version token |

**Engineering targets:**
- O(1) average for repeated lookups.
- O(log n) for indexed searches.
- At most O(n) for routine collection processing where practical.
- Zero unnecessary nested scans.
- Zero redundant model calls.
- Zero recomputation of unchanged state.
- Bounded memory.

**Where it applies in the pipeline.** Each row is audited against the code, and the finding is recorded here when measured:

| Area | What to check | Code |
|---|---|---|
| Tool registry | Lookups by name are `Map` hits, not `Array.find` per call | the shared tool registry, `kernelSelection.ts` |
| Agent routing | Routing decisions that depend only on stable input are computed once | `turnModel.ts` `decideModel`, `pipeline-route` |
| Context assembly | The transcript updates incrementally; no per-turn rebuild of unchanged rows | `policy/compaction/fold.ts` `foldRows`, `compact.ts` `messagesTokens` (measured 57 ms over 110 turns at 55869e0ce, so low priority) |
| Memory retrieval | Retrieval is indexed and result sizes are bounded | `context_pack`, recall |
| Workflow tracing | Spans aggregate in one pass | `spanCollector.ts`, `runSettle.ts` trace and efficiency |
| State persistence | Incremental, batched writes; one telemetry write per settle (done: 0 per-span writes) | checkpoint store, `run_model_outcomes` |
| Prompt construction | Static instructions are cached, and relevant instructions load on demand | system prompt and skills assembly |
| Database access | No N+1 queries | cloud host ports |
| Model inference | Fewer tokens, redundant turns and unnecessary calls | turn limits (12 known findings), cache-read share |
| Tool execution | The largest measured cost: about 1,440 ms of the 1,541 ms `dispatch` at 55869e0ce. The gates are 97 ms. | host tool implementations (vscode 831 ms, on-prem 402 ms) |

**Scaling benchmark** (provided by `bench performance` / `measurePerformance`). It runs each hot operation at n = 100, 1,000 and 10,000 on synthetic input. For each 10× step it computes the growth ratio of two deterministic measures: operation counts (comparisons, lookups, iterations and queries, counted by the operation under test) and allocated bytes. Each benchmarked operation declares its class as registry data, one row per operation. The CI gate fails when either measured ratio exceeds the declared class's allowance. Time is reported for every size, but it is never gated, because millisecond growth ratios on shared runners are too noisy to gate on. The allowances per class:

| Class | 10× data | 100× data |
|---|---:|---:|
| O(1) | 1× | 1× |
| O(log n) | 1.5× | 2× |
| O(n) | 10× | 100× |
| O(n log n) | 15× | 200× |
| O(n²) | 100× | 10,000× |

*The growth figures are illustrative, starting from n = 100. Operation counts are exact. For allocated bytes, the gate takes the median of repeated samples. The slack for each class is recorded beside it, as the stage budgets do, and is never widened to make a run pass. A measure that is 0 at the smallest size has no growth ratio. It is reported as `unmeasured` for that operation and judged by an absolute ceiling, never as a ceiling of 0 and never as a pass. A missing sample is `unmeasured`, never a pass.*

**Acceptance for every pipeline change.** Each criterion is measured on its own and reported before and after:
1. Computational complexity: the scaling suite's class per operation.
2. Execution latency: stage and operation p50/p95 from the replay.
3. Memory: allocated bytes in the scaling suite, and the `MAX_TRACE_SPANS` bound.
4. Database operations: telemetry writes per run, and queries per request.
5. Token consumption: prompt tokens per turn and cache-read share.
6. Model turns: turns per cell against the limits.
7. Compute use for on-device inference (the bfi engine in the VSIX and the desktop app, WebGPU in the browser):
   - **GPU busy share:** GPU busy time ÷ wall time of the request.
   - **Device that served the request:** GPU or CPU.
   - **Layers offloaded:** out of the model's total.
   - **Memory:** peak VRAM and RAM.
   - **Speed:** tokens per second for prefill and decode, reported separately.

**Why compute use is a criterion.** A low GPU share alongside high CPU means the work is not on the GPU. Causes include a CPU fallback, partial offload, a host-side bottleneck between kernels, or batch-1 decode stalls. Tokens per second alone cannot tell these apart. The engine already reports the device, VRAM and RAM in use and tokens per second for each loaded model (`bfi ps`). It does not yet measure GPU busy time; that needs per-request timestamp queries in the engine. Replay cells run no inference, so these fields are reported as `unmeasured` there, never as 0%. They are measured in local live runs and in the engine's own benchmarks.

A change that improves one of these and regresses another reports both. A label or telemetry rename alone is not an optimization.

## 8. Web creation workspace

Canvas owns `/create`, `/create/<sessionId>` and `/create/build/<id>`. Middleware and offline navigation redirect retired Studio links. The Studio package supplies embedded components. There is no separate Studio client or benchmark row.

## 9. Verification procedure

### Phase 0: telemetry + baseline

Keep the current baseline and cassettes under version control. Run `node scripts/check-one-execution.mjs --enforce` and `node scripts/check-duplicate-implementations.mjs --base <starting-commit> --consolidation` for consolidation work. Review each touched duplicate. Run `pnpm --dir packages/pipeline-bench bench --mode replay --runs 5` and compare matching cells and stage samples. Keep the same prompts, grants and budgets. Report regressions separately from improvements. Record the evidence before considering any baseline change.

For VSIX diagnostics, compare settled captures with the same workspace, executor, model, prompt and cache state. The panel and child runs share the gated start, journal and change-set identity. Check the parent ID, workflow spans and count and summed duration of each operation. Local ACP calls carry `acp_turn` and `acp_outcome`. Stop cancels active work and child runs. Capture `finish.user_stop` after the children settle. Missing measurements remain unknown.

## 10. Done when

**Implementation and replay performance checks are complete.** Acceptance remains open. The timing gate and the turn limits measure different things.

- [x] All eleven implementation steps and the Studio redirect shipped. See [DONE.md](../../DONE.md#shared-agent-pipeline-and-web-workspace).
- [x] All 34 replay cells match execution paths and tool sequences. The single-execution gate passes with empty allowlists.
- [x] [Replay at b4317f58f](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51399663987) passed the existing timing budgets across seven hosts, 34 cells and 170 executions. The [step table](#measured-time-per-step) records the timings. The median cell p50 was 13.5 ms.
- [x] The [duplicate audit](#duplicate-implementation-audit-on-2026-12-22) found zero remaining groups in the eight measured directories with detector v11.
- [ ] Reach 34/34 accepted cells. The recorded planning, single-edit and child tasks used 4, 6 and 8 turns against limits of 2, 4 and 6. That leaves 12 known findings and 22/34 accepted. Keep the budgets and all cells, then verify zero findings on all seven hosts.
- [x] Record [live Canvas diagnostics](#live-canvas-capture-on-2026-12-22) and identify the provider failure.
- [x] Every host carries spans with the run and delivers them once in the final outcome payload. No host writes a row for each span. Telemetry writes per cloud run went from one per closed span (`sink-write-amplification` in all 13 cloud and on-prem cells at 3704818cf) to a measured 0 at [5dd9d6d1a](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51687287118).
- [x] The [pipeline efficiency rules](#pipeline-efficiency-analysis-deterministic-every-run) run in every run's settle step, in the `analyze_run_efficiency` tool and in every bench cell. [Replay at 5dd9d6d1a](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51687287118) reports zero findings on all seven hosts. Three rules are measured per cloud and on-prem cell and two per in-process cell; the rest are reported as `unmeasured`.
- [ ] The `bench performance` growth check runs in CI against the [complexity criteria](#complexity-and-scaling-acceptance-criteria-for-every-pipeline-change), and every benchmarked operation stays within its declared class.
- [ ] Local model requests carry compute use: GPU busy share, the device, layers offloaded, peak VRAM and RAM, and prefill and decode tokens per second. The bench and run diagnostics report these fields, and replay cells report them as `unmeasured`.
- [ ] The nested-scan audit of the pipeline hot paths finds zero unnecessary nested scans and zero recomputation of unchanged state. Each fix is measured.
- [ ] Run the controlled live benchmark when paid runs resume. Paid runs are paused at the user's request. Track the client diagnostics requirement separately in [PRD 50](make.md#remaining-acceptance-work).

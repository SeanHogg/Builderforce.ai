# Pipeline Bench: one fast, consistent agent pipeline on every surface

## Verification on 2026-12-22

**Section 10 remains open.** All eleven implementation steps landed. The acceptance criteria below still require a clean replay and the first live report. Paid recording and live runs are paused.

[Release at 4d7ef0031](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996745057) and [Run Delta reproducibility](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996745050) passed. **[Replay at 4d7ef0031](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996744988) passed the CI gate.** All 170 executions ran, with 34/34 matching paths, no new findings, no timing breaches and 22/34 accepted cells. The baseline now rejects recurrence of the three closed path differences. Timing limits and prompt criteria are unchanged. Cloud setup for planning, read-only and single edit measured 13 ms each against 15 ms. VS Code child kernel time was 57 ms against 62 ms. No causal speedup can be inferred from one green replay.

[Replay at d14b0a4f4](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50994570358) ran 170 executions. All 34 cells matched paths and tool sequences. Twelve cells missed turn limits. Three cloud model setup medians were 16 ms against 15 ms (planning, read-only and single edit). VS Code child kernel time was 70 ms against 62 ms. No suites failed. The timing gate failed.

[Release at 18ea46241](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50984245377) passed. [Offline replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50984245200) had 15 known consistency findings. Cloud planning and single-edit setup each took 16 ms against 15 ms. VS Code child kernel time took 70 ms against 62 ms. [Hosted QA](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50988313672) improved from 4 to 40 passes out of 69 cases, with 28 failures and one skip.

The new replay adapter reads the bundled price book. The earlier isolated run logged 195 catalog errors. Twelve local cloud trials after the change logged zero. Default Haiku and Sonnet selections follow the shared release list. Explicit model pins are preserved. Browser hosts mount a per-run read-only fixture through the production tool registry. A focused Canvas planning replay went from five model turns and a missing recording to four turns with a recorded answer. The acceptance limit is two.

[Post-deployment QA at 4d7ef0031](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51000617510) ran 69 cases in 22.4 minutes. It passed 39, failed 29 and skipped one. The failures comprised 26 Canvas cases, one packaged VSIX case and two workforce cases. Several Canvas cases reached login or could not locate the active session title or workspace. The [release at ba094c919](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51000962191) and [manifest acceptance](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51000962129) passed. Its [QA workflow](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51001130811) skipped Playwright because there was no new frontend deployment.

The separate workforce Playwright suite passed both cases with a local rebuild of the WebContainers launcher. The published 2026.11.71 launcher still passes an unbound browser listener to its manifest watcher. The local build passes the window as the event target. The packaged VSIX test now resolves its network helper from the ES module URL. These local results do not establish a green hosted QA run.

### Deterministic verification

Run `node scripts/verify-codebase.mjs` at the repository root. Set `AGENT_RUN_BASE` to the commit under review's parent for a committed change, or leave it unset for working-tree changes relative to HEAD. The slow guard writes `changes.json` from the same delta as the duplicate gate. It reports changed-code findings without exporting snippets or parameters. The command writes per-check logs, elapsed times and exit codes to a temporary directory. The whole-tree scan uses one process to preserve cross-directory matches. Inspect `coverage.json`, `summary.md` and `findings.json` together. A completed scan may contain findings.

| Area | Evidence and limits |
|---|---|
| Security | Code Shield SAST and secret rules, Run Delta security checks and local HTTP route and middleware tests. Deployed DAST remains unmeasured. |
| ISO/IEC 25010 | The registry maps security, performance and seven other characteristics. Coverage is rule-specific. An all-added tree cannot measure regressions requiring a previous version. |
| SOLID, design and enterprise patterns | Layering, dependency direction, domain boundaries, database access, shared workspace and single execution guards cover specific architectural constraints. Substitutability and overall pattern suitability still require review. |
| DRY and anti-patterns | Whole-tree exact and near duplicates plus the change gate and code signal checks. Review candidates for generated mirrors and separate contracts before deleting code. |
| Performance and best practices | Static performance rules, code metrics, API and frontend guards. Replay separately measures elapsed times. |

The API passed 78/78 guards, frontend 36/36, local HTTP and scanner suites 61/61 and Run Delta 537/537. Regression tests distinguish logical assignment from floating promises and zero-width assertions from nested consuming repetition. The stricter override gate is preserved. The initial partitioned scan found 398 duplicate candidates. The first cross-directory scan found 444. These scopes differ and cannot establish a trend.

The subsequent whole-tree scan completed in 335.8 seconds over 27,071 sources. It reported 24,158 candidates including 469 Code Shield results. Across the two unpartitioned scans, duplicate groups fell from 444 to 441, floating promises from 177 to 168 and regex warnings and notices from 85 to 84. File counts differed by seven. The consolidation gate against 18ea46241 measured 186 to 178 duplicate groups across its package scope and **8 to 0 in touched files**. These counts have different denominators.

Functional suitability was unmeasured in the all-added scan. It requires a real change set to check test coverage. The import graph recorded 34 runtime and 104 type cycles. Knip reported 4,580 issue records for triage. The separate full-tree jscpd invocation produced no usable report. No deployed DAST, indexed knowledge pass, OSV, Gitleaks, Semgrep or CodeQL result is claimed here.

At 4d7ef0031 all seven audit groups completed. The full scan returned 24,155 candidates over 27,108 sources in 134 seconds. The working-tree scan ran against a clean HEAD. A separate run against 18ea46241 compared 46 files and reported 81 new findings (14 errors, 49 warnings, 18 informational), 11 resolved and 66 persisting. Two performance tests missed their limits during concurrent builds. An isolated rerun passed 537/537 with unchanged thresholds.

| Error signal | Count | Review |
|---|---:|---|
| CI finish API | 7 | The cloud module now exports the shared gate, counters and types. Summary text remains part of the cloud verdict. |
| Catalog and helper exports | 5 | Two unused catalog re-exports, the private SHA helper export and two formatter/linter wrappers were removed. Direct consumers outside this repository could be affected. |
| Canvas options | 1 | The optional workspace attachment extends the options type. Existing callers can omit it. |
| Deleted test | 1 | The model-default test was renamed and updated to available models. All three role assertions remain and offline pricing has a separate test. |

### Review and correction

The shared finish policy checks outstanding work before asking the host's code-health port to measure changed files. A finding can request a bounded repair. The agent must apply that repair through its authorized tools. The local regression uses the actual finish hook, static delta, shared write tool and a scripted repair. It introduces an unhandled promise, writes a corrected implementation and companion test, verifies a clean second measurement, then verifies that unchanged files reuse the result. Hosts without a bound port cannot claim this check. A whole-tree audit belongs in CI, outside the interactive turn.

### Earlier measurements

[Main at 056fd5abb](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50972203119) passed the timing gate on its second attempt. Cloud planning setup measured 16 then 12 ms (15 ms budget) and VS Code child kernel time measured 73 then 51 ms (62 ms budget). The 15 consistency findings persisted across both attempts.

| Recorded workload | Cells | Measured model turns | Limit | End-to-end median across hosts, min to max |
|---|---:|---:|---:|---:|
| Planning | 7 | 4 | 2 | 7 to 181 ms |
| Single edit | 3 | 6 | 4 | 13 to 189 ms |
| Child summaries | 2 | 8 including children | 6 | 13 to 32 ms |

The replay workflow starts the benchmark and its children in a Linux network namespace with only loopback. The cloud adapter defers source SHA resolution until authorized repository access. A replay uses local fixtures and recorded responses. It cannot establish production model latency or prove that a task explicitly requesting remote content will succeed offline.

[Post-release QA at 056fd5abb](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50975622477) had 62 failures, four passes and three skips. Use `node .github/scripts/check-run.mjs RUN_ID` to check individual job conclusions. Add `--capture` to turn a masked failure into a fixture for the release workflow tests.

The [five-repeat verification](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50908170320) covers 34 prompt and surface combinations, 170 executions across seven surfaces. The [current main replay](https://github.com/SeanHogg/Builderforce.ai/actions/workflows/pipeline-bench.yml?query=branch%3Amain) enforces the checked-in baseline. Paid recording and live measurement are paused. The agent-run team owns this spec alongside [one-execution-path.md](one-execution-path.md).

| Measured result | Earlier replay | f1ee1f873 | Main at e40773749 |
|---|---:|---:|---:|
| Tool naming differences | 4 | 0 | 0 |
| Tool sequence differences | 3 | 1 | 0 |
| Role turn count differences | 3 | 1 | 0 |
| Path differences | 18 | 7 | 3 |
| Failed prompt targets | 12 | 11 | 12 |
| Total findings | 40 | 20 | 15 |
| Cells with no consistency findings | 11/34 | 21/34 | 22/34 (64.7%) |

**At e40773749 path parity was 31/34 (91.2%) and acceptance was 22/34 (64.7%).** Three cells failed both checks. All 34 cells are free of tool naming, sequence, role count and repeat path findings. [Shared workspace reads](../../packages/pipeline-bench/pipeline-bench-baseline.md#concurrent-workspace-reads) measured zero timing breaches. The two earlier [setup replays](../../packages/pipeline-bench/pipeline-bench-baseline.md#setup-latency-after-checkpointing) found four and zero timing breaches on identical code. Timing remains variable. The newly exposed on-prem child cost remains a failure. See the [before and after measurements](../../packages/pipeline-bench/pipeline-bench-baseline.md#shared-checkpoints) for the runs, regression checks and open criteria.

## Before and after consolidation

**Before the workspace fix at d14b0a4f4.** All seven hosts use `openRun`, one kernel and one tool catalog. The main replay found **three path differences**, all on `plan-only`. The diagram follows that prompt to the first point where the paths differ. Each host shows **end-to-end p50 / p95 in milliseconds**, earlier → main, across five repeats per replay.

```mermaid
flowchart TB
  P["Planning · 7 hosts<br/>Earlier → main<br/>p50/p95 in ms"]
  P --> K["Shared kernel on main<br/>5 calls per host"]
  K --> G{"Five consecutive<br/>tool failures?"}
  G -->|No · 4 hosts| C["settle · save checkpoint<br/>Ordinary next request"]
  G -->|Yes · 3 hosts| S["kernel:model_synthesis<br/>Ask for a final answer without tools"]
  C --> R["VS Code · 32/64 → 24/46<br/>Cloud · 219/407 → 184/271<br/>On-prem · 23/53 → 16/38<br/>Workforce · 9/32 → 12/40"]
  S --> D["Worker · 11/38 → 9/30<br/>Canvas · 45/75 → 33/57<br/>Rovr · 9/35 → 8/27"]
  R --> T["7 missed targets<br/>4 model turns each · limit 2"]
  D --> T
  classDef reference fill:#e6f5f0,stroke:#197562,color:#103e35
  classDef differs fill:#fff1dc,stroke:#a86716,color:#482905
  classDef failed fill:#fde8e8,stroke:#b33b3b,color:#601919
  class C,R reference
  class S,D differs
  class T failed
```

**What changed.** The browser worker's standalone loop, workforce-specific tool names and VS Code's batch dispatcher gave way to shared implementations. The worker, VS Code, Canvas and Rovr enter through Brain's `startRun`. Cloud, on-prem and workforce adapters call `openRun` directly. Each host now checkpoints after a continuing kernel step. The old worker `toolLoop` import only re-exports the entry and message helpers.

**Why the earlier paths split.** The three browser hosts lack repository access. Their fifth failed call triggers the shared failure guard. The synthesis operation alone measured **0/0 ms** on the browser worker, **3/3 ms** on Canvas and **1/1 ms** on Rovr. All three also exceeded the turn limit. Across the matrix, the 12 failed targets comprise seven planning, three single-edit and two child-run cells. Counting the three path findings again would overstate the number of affected cells.

**Comparison window.** The [earlier replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50759431254) already included the worker migration. The [main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50908170320) used the same 34 cells and five repeats. Matching paths rose from 16 to 31 cells. The branches above describe main only. Workforce previously attempted three planning calls and now attempts five.

**After the fix at 4d7ef0031** all seven hosts followed the same planning path. Read access is restricted to the supplied fixture. End-to-end values are p50/p95 in milliseconds. A shared path does not imply equal latency.

```mermaid
flowchart TB
  A["Planning on 7 hosts"] --> B["Shared kernel and registry<br/>5 calls per host"]
  B --> C["Ordinary settlement<br/>0 extra synthesis calls"]
  C --> D["VS Code 31/69 · Cloud 156/223<br/>On-prem 21/44 · Workforce 14/45"]
  C --> E["Worker 12/48 · Canvas 47/95<br/>Rovr 11/42"]
  D --> F["4 turns on each host · limit 2"]
  E --> F
```

## 1. Goal

Every surface takes the **same optimized path**: VSIX, Rovr (Chrome), /canvas, cloud agent, on-prem, workforce and the browser worker.
That path has the same stages and the same optimized shared functions, and it is measured and budgeted.

The goal is **performance and consistency**. Byte-identical model output is not a goal.

One shared command, `pnpm --dir packages/pipeline-bench bench`, does four things:

1. Runs a fixed **prompt sample** through every surface's real entry.
2. Reports **per-stage time, tokens, model turns, tool calls and waste**, with p50/p95 over repeats.
3. **Validates unification**. Every surface must visit the same stages and engage the same optimized helpers. A surface that skips one, carries its own copy, or falls back to a slower route fails the run, and the failure names the file where that surface diverges.
4. **Gates CI** against a per-stage budget baseline.

/studio is folded into /canvas in the same program (§8). After that the Web has one creation surface.

## 2. The workflow: every step, why it exists, and what it is measured on

This extends the codemap in [docs/design/one-agent-one-kernel.html](../design/one-agent-one-kernel.html) (PRD 35: many entry
points → ONE agent `packages/agent-run` → ONE kernel `packages/agent-loop`).

This diagram follows the main branches through the shared kernel. The numbers refer to the [per-step contract](#per-step-contract). The arrows show execution order. In particular, `runAgent` builds the opening before it can settle a local answer. Labels show **main replay p50 / p95 in ms** for each named span. The table below compares both runs and breaks down nested operations.

```mermaid
flowchart TD
  H["1 · Host setup spans<br/>surface 1 / 3 ms"] --> R["2 · Route 0 / 2 ms"]
  R --> S["5 · Start 0 / 0 ms"] --> C["6 · Compose 0 / 0 ms"]
  C --> W["7 · Load work 0 / 0 ms"] --> O["8 · Opening 0 / 0 ms<br/>Context pack 0 / 9 ms"]
  O --> Q{"Local answer?"}
  Q -->|Yes| P["3 · Prefetch 0 / 2 ms<br/>4 · Memory 0 / 1 ms"]
  Q -->|No| K["9 · Kernel 19 / 115 ms<br/>Model requests 4 / 57 ms"]
  C -->|Resumed| K
  K -->|Tool calls| D["10 · Dispatch 3 / 36 ms"]
  D -->|Delegate| B["11 · Spawn 5 / 10 ms"]
  B --> N
  D --> N{"Step result"}
  N -->|Continue| Y["14 · Yield and save<br/>Store save 0 / 1 ms"]
  Y -->|Next step| S
  N -->|Failure limit| X["9 · Final synthesis 1 / 4 ms"]
  K -->|Proposed answer| L["12 · Ledger 0 / 1 ms"]
  L -->|Open work| Y
  L -->|Clear| F["13 · Finish 0 / 1 ms"]
  P --> E
  X --> E
  F --> E["14 · Settle 0 / 2 ms"]
  E --> G["15 · Grade 0 / 1 ms"] --> A["16 · Outcome 0 / 9 ms"]
  U["Stop at any step<br/>Cloud 6 / 7 ms"] -.-> E
  classDef differs fill:#fff1dc,stroke:#a86716,color:#482905
  classDef normal fill:#e6f5f0,stroke:#197562,color:#103e35
  class X differs
  class Y normal
```

### Measured time per step

Each row pools the [earlier](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50759431254), [previous](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50908170320), [d14b0a4f4](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50994570358) and [4d7ef0031](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50996744988) samples separately. The bench sums repeated spans of the same name within each execution. The table uses the nearest-rank median and 95th percentile of those totals. **n** counts executions that emitted the span, out of 170. A zero is a recorded millisecond value. A dash means the report had no separate sample.

| Step | Span | Earlier n | Earlier p50 / p95 (ms) | Previous n | Previous p50 / p95 (ms) | d14b0a4f4 n | d14b0a4f4 p50 / p95 (ms) | 4d7ef0031 n | 4d7ef0031 p50 / p95 (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `surface` | 105 | 1 / 3 | 170 | 1 / 3 | 170 | 1 / 4 | 170 | 1 / 3 |
| 1a | `host_policy_gates` | 40 | 0 / 0 | 70 | 0 / 2 | 70 | 0 / 3 | 70 | 0 / 2 |
| 1b | `host_directives` | 40 | 1 / 2 | 40 | 1 / 9 | 40 | 1 / 11 | 40 | 1 / 8 |
| 1c | `host_grounding` | 40 | 1 / 1 | 70 | 1 / 1 | 70 | 1 / 2 | 70 | 1 / 2 |
| 1d | `host_identity_bind` | 40 | 0 / 1 | 70 | 1 / 4 | 70 | 1 / 6 | 70 | 1 / 4 |
| 1e | `host_tool_catalog` | 40 | 0 / 1 | 70 | 0 / 1 | 70 | 0 / 1 | 70 | 0 / 1 |
| 1f | `host_model_setup` | 40 | 0 / 1 | 70 | 0 / 14 | 70 | 1 / 20 | 70 | 0 / 17 |
| 2 | `route` | 170 | 0 / 2 | 170 | 0 / 2 | 170 | 0 / 2 | 170 | 0 / 2 |
| 3 | `answered_prefetch` | 35 | 1 / 3 | 35 | 0 / 2 | 35 | 1 / 3 | 35 | 0 / 2 |
| 4 | `answered_memory` | 25 | 0 / 1 | 25 | 0 / 1 | 25 | 1 / 1 | 25 | 0 / 1 |
| 5 | `start` | 170 | 0 / 0 | 170 | 0 / 0 | 170 | 0 / 0 | 170 | 0 / 0 |
| 5 | `host_journal` | — | — | — | — | 0 | n/a | 0 | n/a |
| 5 | `host_change_set` | — | — | — | — | 0 | n/a | 0 | n/a |
| 6 | `compose` | 170 | 0 / 0 | 170 | 0 / 0 | 170 | 0 / 1 | 170 | 0 / 0 |
| 7 | `work` | 170 | 0 / 0 | 170 | 0 / 0 | 170 | 0 / 0 | 170 | 0 / 0 |
| 8 | `opening` | 170 | 0 / 0 | 170 | 0 / 0 | 170 | 0 / 0 | 170 | 0 / 0 |
| 8 | `context_pack` | 170 | 0 / 8 | 170 | 0 / 9 | 170 | 0 / 12 | 170 | 0 / 9 |
| 9 | `kernel` | 110 | 22 / 137 | 110 | 19 / 115 | 110 | 22 / 113 | 110 | 19 / 90 |
| 9 | `model_request` | 110 | 6 / 63 | 110 | 4 / 57 | 110 | 6 / 32 | 110 | 4 / 28 |
| 9 | `model_synthesis` | 25 | 1 / 4 | 30 | 1 / 4 | 15 | 1 / 6 | 15 | 1 / 4 |
| 10 | `dispatch` | 110 | 1 / 45 | 110 | 3 / 36 | 110 | 4 / 55 | 110 | 4 / 47 |
| 10 | `governance_check` | 110 | 0 / 1 | 110 | 0 / 1 | 110 | 0 / 1 | 110 | 0 / 1 |
| 10 | `guard_check` | — | — | — | — | 0 | n/a | 0 | n/a |
| 10 | `platform_preflight` | 45 | 0 / 2 | 110 | 1 / 5 | 110 | 1 / 8 | 110 | 1 / 6 |
| 11 | `spawn` | 10 | 0 / 5 | 10 | 5 / 10 | 10 | 6 / 12 | 10 | 5 / 11 |
| 12 | `ledger` | 55 | 0 / 1 | 50 | 0 / 1 | 65 | 0 / 1 | 65 | 0 / 1 |
| 13 | `finish` | 65 | 0 / 1 | 60 | 0 / 1 | 75 | 0 / 1 | 75 | 0 / 1 |
| 13 | `close_out` | 10 | 0 / 4 | 10 | 0 / 3 | 10 | 0 / 4 | 10 | 0 / 3 |
| 14 | `settle` | 170 | 0 / 2 | 170 | 0 / 2 | 170 | 0 / 2 | 170 | 0 / 2 |
| 14 | `store_save` | 170 | 0 / 1 | 170 | 0 / 1 | 170 | 0 / 1 | 170 | 0 / 1 |
| 14 | `memory_consolidate` | 170 | 0 / 1 | 170 | 0 / 1 | 170 | 0 / 1 | 170 | 0 / 1 |
| 14 | `memory_commit` | — | — | — | — | 0 | n/a | 0 | n/a |
| 14 | `host_settle` | 80 | 0 / 1 | 170 | 0 / 1 | 170 | 0 / 1 | 170 | 0 / 1 |
| 15 | `grade` | 170 | 0 / 1 | 170 | 0 / 1 | 170 | 0 / 1 | 170 | 0 / 1 |
| 16 | `outcome` | 140 | 0 / 0 | 170 | 0 / 9 | 170 | 0 / 10 | 170 | 0 / 8 |
| ✕ | `user_stop` | 5 | 1 / 2 | 5 | 0 / 2 | 5 | 0 / 3 | 5 | 0 / 2 |

**Reading the timings.** Replay uses recorded model replies. Nested spans, concurrent children and host operations overlap, so adding the rows would double-count time. Steps 3 and 4 time settlement of a local answer. They do not isolate lookup latency. Step 14 includes yields and terminal settlement. Step 16 measures the outcome callback. The planning diagram above uses the separate end-to-end clock.

**Coverage changed.** The `surface` row measures only spans without an operation label. It excludes separately named setup operations. For example, model setup grew from 40 to 70 samples when cloud began reporting this operation. The change in p95 therefore mixes timing and coverage. CI enforces each cell's own budget, including per-turn and per-call normalization where configured.

**Stop latency.** The `user_stop` span covers five executions. The report also times Stop through settlement on hosts without that span. Each row uses five repeats of `stop-midrun`.

| Host | Earlier p50 / p95 (ms) | Main p50 / p95 (ms) |
|---|---:|---:|
| cloud | 8 / 9 | 6 / 7 |
| on-prem | 0 / 1 | 0 / 1 |
| vscode | 1 / 2 | 0 / 2 |
| workforce | 1 / 2 | 1 / 2 |

### Which steps need to run

There are sixteen labels and several nested operations. They do not represent sixteen mandatory waits.

| Steps | Execution decision |
|---|---|
| 1 and 2 | Keep admission, identity, routing and cancellation. Overlap independent setup reads after authorization. Optimize model setup first because three cells exceeded budget. |
| 3 and 4 | Stop after a valid local answer. Memory lookup only applies when eligible. |
| 5 to 8 | Keep separate trace labels for lifecycle, composition, work and opening. They can share one preparation pass. Their zero-millisecond medians offer little evidence for removing instrumentation. |
| 9 to 11 | Invoke the kernel only when needed. Keep governance before dispatch and spawn only for delegated work. Forced synthesis is a recovery path. Investigate child kernel time before changing limits. |
| 12 and 13 | Keep the ledger for outstanding work. Use one review decision for prose completion and explicit finish. Avoid collecting changed paths without a review port. Reuse clean results only with a matching file stamp. |
| 14 to 16 | Keep durable settlement before publishing the outcome. Batch independent telemetry where ordering permits. Preserve grading evidence, idempotency and cancellation. |

### Per-step contract

The budgets are **initial targets** for replay mode. Replay excludes model latency, so these numbers measure only the
pipeline's own overhead. The first recorded run writes the real values (measured stage p50 + 25%, see §7 "Gate") into
`baseline.json`, and those replace these targets.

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
| 6 | compose | Composes policy modules: compaction, stall, steering, finish gate, guards, verify, tool selection | **One behaviour on every surface**: a surface supplies ports, never its own policy | `openRun.composeModules` | ms, module ids (fingerprinted) | 5 ms | D6: one span reader. Module-id set identical across surfaces (compose findings 0) |
| 7 | work | Loads the run's ticket/work ledger | The finish gate knows what "done" means for this run | `runAgent` work load | ms, assigned/open | 20 ms | none (shared already) |
| 8 | opening · `context_pack` | Opening rows + context pack: recall, relevant files, prior decisions | Context up front, instead of the model reading its way there turn by turn | `buildContextPack` (one ranker, **D2**) | ms, pack bytes, items, prompt tokens of the opening | 400 ms | D2: context pack ranks with the one ranker (pack items equal across surfaces). P3: recall overlaps context gather (`opening` p95) |
| 9 | kernel · `model_request` | One model turn: prompt → completion | The reasoning itself; everything else exists to make this step **fewer, shorter and cache-hitting** | `agent-loop` kernel; one sampling table per role (**D4**); `ModelTransport` | **live:** TTFT, turn ms, in/out tokens, cache-read share, model, role. **both:** turns per role, pipeline overhead per turn (turn ms minus model ms) | overhead 30 ms/turn | D4: `ModelRequest.sampling` set per role on every transport. D1: browser worker runs this kernel (worker fingerprint = canvas, 0 findings). D5: model choice equal across repeats |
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

New package: `packages/pipeline-bench`. It is a source-only package, aliased where it is consumed, per `check-source-package-graph`.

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

All seven surfaces participate in parity checks, including the browser agent worker through the shared Brain entry. Each prompt names the surfaces it runs on (`surfaces` in `src/suite/*.json`); a surface is left out only for a capability it does not have, never to hide a path divergence.

| Surface | Driver file | Real entry it drives | Vocabulary | Prompts it does not run, and why |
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
  - **Tool vocabulary.** All seven surfaces replay the canonical recording. The environment uses the shared catalog definitions and handlers for `list_files`, `read_file`, `write_file` and `run_command`. With both list and read grants it also supports `search_code`, `repo_map` and `semantic_search` through the same port. Only the port and the permission ledger use the dotted environment keys. Historical workforce cassettes remain on disk for audit. A model-facing rename is a consistency finding.
  - Each request's masked wire hash (`copyWire` + `normalise`, with the model pin masked in every mode) is stored next to the response.
  - If a surface's hash changes from its recorded hash, the report shows **request drift**. That signals prompt-cache stability and catches prompt-size regressions.
- **record** runs live against one pinned model and writes the cassettes. The request names the pinned `model`; the pin is held by the bench's exact-match check below, not by the gateway, and `strict` is not sent on the wire (D4 / fix 1). It is run manually or by `workflow_dispatch`, and the gateway bearer is read from `BF_EDITOR_KEY`. In CI, the workflow signs in with the existing QA account secrets (`BF_QA_EMAIL` / `BF_QA_PASSWORD`) through qa-e2e's `login()` (`pnpm --dir qa-e2e run bench:token`), and exports its 1 h workspace token as `BF_EDITOR_KEY`. The workflow's optional `workspace` input (`BF_QA_TENANT_ID`) picks the workspace the token is for; empty means the account's default. No separate editor-key repo secret is needed. Locally, any editor key in `BF_EDITOR_KEY` works.
  - The pin is held by record mode's exact-match check, not by the wire: the request names the pinned `model`, and an answer whose model is not exactly the pin, or names no model, fails the recording with both models named. Nothing is written for that turn. The bench does not need `strict` on the wire, because that check already fails on any model mismatch; Phase 0 leaves the gateway transport's request body as production sends it. Sending `strict` is a measured fix under D4 / fix 1.
  - A vocabulary's cassette of a prompt is shared by its surfaces. The agent pipeline is one pipeline, so a vocabulary with a reference surface (`surfaceProfile.json` `reference`: the VSIX for `canonical`) is recorded from that surface alone. Every other surface of the vocabulary replays it, and anything a surface asks differently shows up as request drift or a consistency finding. Selecting one of those surfaces in a record run is refused. A vocabulary with no reference, or a prompt its reference does not run, keeps the all-members rule: the cassette is replaced only when every surface of that vocabulary that runs the prompt is selected, and a selection that covers the group only in part is refused (it would wipe the other surfaces' turns and hashes). A group none of whose surfaces is selected is left alone.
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

### 6.1 Known divergences to close in this program

The [D2 catalog replay](../../packages/pipeline-bench/pipeline-bench-baseline.md#d2-shared-environment-catalog) removed all four tool naming findings. Every shipped surface now uses the same catalog names and canonical vocabulary. The on-prem host now executes both children. Tool sequence and turn count differences are zero.

#### Progress and metrics (live tracker; updated after every step)

**How "% done" is counted.** Each fix moves through these stages:

| Done | Stage |
|---|---|
| 40% | Implemented, with tests |
| 60% | Duplicate gate passes (touched scope = 0) |
| 75% | Reviewed |
| 90% | Bench measured: before → after recorded |
| 100% | Committed and pushed |

**Where the numbers come from.**
- **"Before"** is the Phase 0 baseline (`pnpm --dir packages/pipeline-bench bench`, replay, p95 over repeats). It stays "pending" until Phase 0 lands.
- **"After"** is filled in by the step.
- **Dup gate** is `check-duplicate-implementations.mjs --base <step start>`, recorded as measured packages before → after and touched-scope before → after.

Program start reading (vs `afcba263d`, whole repo): measured packages **489 → 480**, touched **0 → 0**, clones 0, unused exports 0, unused files 0.

| Step | Item | % done | Status (2026-12-17) | Metrics it must move (target) | Before | After | Dup gate |
|---|---|---|---|---|---|---|---|
| 0 | **D6** one span reader; Phase 0 bench + drivers | 100% | Done 2026-12-17. Bench, drivers (7 of 7, one span reader `agent-run/src/telemetry/workflowReader.ts`) and CI reviewed and pushed. Cassettes recorded from the VSIX (the canonical reference) and the workforce on `claude-haiku-5-5` (runs 50074449890, 50079799071). A replay on all 7 surfaces wrote `baseline.json` (run 50080372798: stage budgets written as p95 + 25%, now held as p50 budgets after the first push-triggered replay (run 50084042037) breached on single outliers, see §7 "Gate"; 74 known findings triaged D2 11, D3 38, D4 20, D5 1, D7 4). The push-triggered replay gate is on again. | Every surface measured; findings triaged | pending | `baseline.json` + `pipeline-bench-baseline.md` | — |
| 1 | **D4** one sampling table | 100% | Done 2026-12-18. `c6df3f26e` (one role/sampling table `agent-run/src/policy/model/sampling.ts`, server-decided strict pin, DEFER-G033) + `06df9de8e` (bench compares sampling on shared roles). Replay run 50291313022: green, inside budget, 0 new findings | Sampling-profile consistency findings → **0** (`helpers.samplingByRole` is compared role by role, only over roles both surfaces ran: a role one surface ran and another did not is `modelTurns`' finding, not a sampling finding; `HELPER_COMPARATORS` in `consistency.ts`); no stage p95 regresses; model turns per prompt not higher | 20 D4 findings (8 turns-by-role, 12 over a turn budget); model turns p50: multi-edit-test 15, single-edit 12, spawn-child 8, plan-only 4 (vscode) | Sampling findings **0** (`helpers.samplingByRole`, all 7 surfaces). 17 D4 findings left (5 turns-by-role, 12 over a turn budget; both re-measured at D3); 3 turns-by-role closed (single-edit on-prem; plan-only canvas, rovr). Model turns p50 unchanged: multi-edit-test 15, single-edit 12, spawn-child 8, plan-only 4 (vscode). No stage budget breached | 393 → 384 (touched 9 → 0); bench fix 0 → 0 |
| 2 | **D2** one tool ranker | 100% | Done 2026-12-18. `859a13edb` (bench measures `catalogOrderStable`; branch replay 50324958428 = before) + `89234d1ca` (one ranker `agent-run/src/policy/tools/toolRanker.ts`; the Brain's `selectTools.ts` override deleted; required tools capped in catalog order on every surface). Replay 50332291135: inside budget, 0 new findings; Release 50344551490 green | Advertised-set / catalog-order findings → **0**; prompt tokens per turn ≤ before; cache-read share ≥ before. D2 is measured by: `catalogOrderStable` findings → **0** (every tool-carrying turn's advertised order agrees with one total order; compared across surfaces); prompt tokens per turn and cache-read share (before → after, as the replay reports per cell); and the count of tool rankers in code, **2 → 1**, enforced by `check-duplicate-implementations --consolidation`. The advertised set (`toolRanker`), its order hash (`catalogOrderHash`) and its count (`advertisedTools`) are reported per surface (`src/advertisedTools.ts`, first non-empty tool-carrying turn, canonical names) but not compared across surfaces, because catalogs differ by surface by design. | 11 D2 findings (7 tool-sequence, 4 tool-naming); prompt tokens/turn p95 (vscode) plan-only 21,217, single-edit 18,853, read-only 17,286; cache-read share plan-only 98.6%, read-only 49.9% | `catalogOrderStable` findings **0 → 0** (all 7 surfaces). Tool rankers in code **2 → 1**. The 11 triaged D2 findings (7 tool-sequence, 4 tool-naming) are unchanged: they are model behaviour, and replay plays back the recorded turns, so they, prompt tokens per turn and cache-read share move only when the cassettes are re-recorded (re-measured at D3). No stage budget breached | 73 → 73 (bench measurement) and 76 → 76 (fix), touched 0 |
| 3 | **P2** tool-catalog cache | 100% | [Full CI replay passed](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50660351431) (2026-12-20). | `host_tool_catalog` p95 on a hit ≤ **10 ms** (target); cache-read share ≥ before | host_tool_catalog p95 0–2 ms in replay (vscode; the only surface that emits it) | CI 39/40 hits, hit p95 0–1 ms per prompt, cold 2 ms. Cache-read share unchanged. [Replay comparison](../../packages/pipeline-bench/pipeline-bench-baseline.md#p2-tool-catalog-cache-2026-12-20) | 5 → 5, touched 0 → 0 |
| 4 | **P1** concurrent host setup | 100% | [Full CI replay passed](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50661828753) (2026-12-20). | `surface` stage p95 ≈ gates + max(branch), down from the sum; identity bind off the critical path; end-to-end ms lower | surface stage p95 (sum): vscode 3–25 ms, rovr ≤23 ms, canvas ≤17 ms; cloud, on-prem have no surface stage | Controlled setup 150 → 60 ms. VSIX surface p95 1–24 ms. End-to-end improvement unproven. [Comparison](../../packages/pipeline-bench/pipeline-bench-baseline.md#p1-concurrent-host-setup-2026-12-20) | 5 → 5, touched 0 → 0 |
| 5 | **P3** overlapped preflight | 100% | [Full CI replay passed](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50663348510) (2026-12-20). | `surface` + `opening` p95 lower by up to ~1.5 s on a gate miss; decisions unchanged (same verdicts) | surface + opening p95: vscode ≤26 ms, cloud opening 4–7 ms (replay; live gate misses not yet measured) | Controlled miss 350 → 200 ms, same replay verdicts. [Comparison](../../packages/pipeline-bench/pipeline-bench-baseline.md#p3-overlapped-preflight-2026-12-20) | 0 → 0, touched 0 → 0 |
| 6 | **D3** deterministic-first on every surface | 100% | Shared opening answers, on-prem prefetch adoption and the [close-out decision](../../packages/pipeline-bench/pipeline-bench-baseline.md#d3-shared-prefetch-and-close-out-decision) landed. [Verified local finish](../../packages/pipeline-bench/pipeline-bench-baseline.md#d3-verified-local-finish) measured in CI. | `greeting` / `memory-recall` answered with **0 model turns** on cloud, on-prem and workforce; `finish` model turns avoided > 0 on `multi-edit-test` | greeting / memory-recall answered with 0 model turns on 0 of 6 surfaces; model turns p50 greeting 7 (canvas, cloud, on-prem, rovr, vscode), 1 (workforce); memory-recall 2 / 1; 38 D3 findings | [Replay](../../packages/pipeline-bench/pipeline-bench-baseline.md#d3-opening-answers) closed 18 D3 and 2 D2 findings. Zero turns in all 11 eligible parity cells. On-prem has no memory cell. Multi-edit p50 15 → 2 VS Code and 6 → 2 on-prem. One final call avoided per run on both. No deterministic-finish helper differences remain. [Shared intake and dispatch](../../packages/pipeline-bench/pipeline-bench-baseline.md#d3-follow-up-on-2026-12-21) reduced path findings from 17 to 7. Shared checkpoints reduced them to 3. | Opening 0 → 0, consolidation 287 → 287, finish 293 → 293, touched 0 → 0 |
| 7 | **D1** browser worker onto the shared path | 100% | [Replay](../../packages/pipeline-bench/pipeline-bench-baseline.md#d1-browser-worker) measured all 34 parity cells. | Worker fingerprint = canvas fingerprint (**0 findings**), worker stage p95 ≤ canvas | Worker outside parity, greeting 1 call, planning 4 | No fingerprint differences with Canvas. Greeting 0 calls, planning 4 on both. [Main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50873745340) p95 27 / 31 ms vs Canvas 39 / 57 ms. Some individual stage p95s exceeded Canvas by 1 ms. The shared no-progress guard still applies within the 16-round ceiling. | 172 → 172, touched 0 → 0 |
| 8 | **D5** injectable `random` | 100% | [CI replay](../../packages/pipeline-bench/pipeline-bench-baseline.md#d5-routing-and-stop-order) | Routing-source findings across repeats → **0** | 1 repeat-path finding (vscode stop-midrun) | 0 repeat paths and 0 repeat route findings, 45 known overall | 107 → 107, touched 0 → 0 |
| 9 | Static gate rules 5–7 | 100% | [Replay](../../packages/pipeline-bench/pipeline-bench-baseline.md#static-rules-5-7) and seven fixture tests passed | `check-one-execution` green, allowlists empty | Four tool-carrying calls outside registered transports | Zero violations in enforced mode, including worker and both extension roots | 172 → 172, touched 0 → 0 |
| 10 | **D7** one Stop settle rule | 100% | [Replay](../../packages/pipeline-bench/pipeline-bench-baseline.md#d7-confirmed-cancellation) | stop-midrun `accepted` findings on cloud and workforce → **0**, stop ms unchanged | Both reported an error | Zero Stop acceptance findings. Follow-up p95 Stop latency 7 ms cloud and 2 ms workforce. No pre-change timer on either host. | 101 → 101, touched 0 → 0 |
| 11 | **D8** engineering standards | 100% | Implemented, reviewed and published on main. Each standard is decided by rules, review, or both. | Built-in rules, standards with a deciding mechanism, per-cell `standardsFails` | 68 built-in rules, 0 mapped standards, no bench field | 73 built-in rules, 18 mapped standards. Replay with one run per cell returned VS Code `single-edit` 1 (`tests-added`), VS Code and cloud `greeting` 0, and canvas `greeting` — (no workdir). | 387 → 387, touched 0 → 0 |

**Gate:** no fix starts until Phase 0 is **100%** (met 2026-12-17): bench and drivers reviewed and pushed, the bench run on every surface, and `baseline.json` plus `pipeline-bench-baseline.md` committed with real numbers. Investigation notes are not progress. **All 11 implementation steps have landed. Section 10 acceptance remains open.**

#### Divergences

The percentages above track delivery. The table below tracks observable behavior. A passing ratchet can still have open parity findings.

| ID | Original divergence | Shared implementation and current evidence |
|---|---|---|
| D1 | Browser worker owned a loop and prompt | The worker enters through `startRun` and `openRun`. Its fingerprint matches Canvas. Individual timing exceptions remain in the tracker. |
| D2 | Surface-specific tool selection and names | `agent-run/src/policy/tools/toolRanker.ts` supplies the scorer to `selectToolsForTurn`. All seven profiles use canonical names. `agent-tools` owns the tool definitions. Environment adapters bind capabilities and enforce grants. Four naming findings fell to zero. |
| D3 | Opening answers and finish checks depended on the host | `openRun` composes shared opening answers, prefetch and finish policies. All 12 eligible greeting and recall cells use zero model turns. All hosts use the same one-step checkpoint cycle. Four cloud differences fell to zero. The three browser planning differences closed in the five-repeat replay at d14b0a4f4. |
| D4 | Sampling and pin handling varied | The shared role policy supplies sampling to model requests and the gateway receives strict pins. No reported sampling or pinned routing differences. Operator overrides and local provider sampling retain their documented scope. |
| D5 | Unseeded exploration changed decisions | Production uses the random source and replay injects a stable source. One repeat path finding fell to zero. |
| D6 | Drivers parsed spans separately | Drivers use `createWorkflowReader` for sink, trace and audit data. The reader compares stages in order within each owner and child run. Five VS Code trials produced 15 distinct run IDs with zero reuse. |
| D7 | Cloud and workforce classified Stop as a failure | Both use `isRunCancelled`. Stop acceptance failures fell from two to zero. The cloud Stop path now matches all other participating hosts. |
| D8 | Engineering standards lacked executable coverage | The standards registry maps 18 standards to checks or review. Built-in rules increased from 68 to 73. |

A single entry and catalog do not give a host authority to access a repository, sandbox or credential. A missing capability must remain visible. The same operation must have the same definition and name wherever it is available.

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

### Optimizations

- **Known hot spots, built in this program:**
  - **P1: concurrent host setup.** `brainRunHost.runTurn` checks policy before checkout resolution or other setup. `hostSetup.ts` starts directives, grounding, the local chat lookup and model setup together. Only the directives hold the catalog. New server mappings can complete after the request opens. The first tool using that chat waits for the bounded bind if necessary.
  - **P2: tool-catalog cache.** The catalog is built per run (`host_tool_catalog`). It will be cached under a version token keyed by MCP connection set and catalog revision, and invalidated on a connection change. A stable catalog order also keeps the vendor prompt cache warm.
  - **P3: overlapped preflight.** Preflight (2.5 s budget) and prepare (1.5 s) run in series today. They will overlap, with recall and context pack fetched concurrently.
- **Further optimizations** are picked from the first measured report, in descending p95 order.

**P1–P3 design notes (investigated 2026-12-15; estimates, not measurements):**

- **P1.** The six steps are in `brainRunHost.runTurn` (~:244-270), with a `halted()` check after each.
  - Dependencies:
    - gates: none;
    - directives: `p.child`/`chatMode` only;
    - grounding: none (it feeds `runOpeningFields`);
    - identity: none;
    - catalog: needs gates, directives and repo. It uses identity only per call (`listPlatformTools(…, chatIdentity)`, `cognitionToolDefs` via `runServerChatId`).
    - model setup: none.
  - The VSIX and its bench driver share `localRunIdentity`. Existing mappings are read locally. A new chat starts with an explicit null server ID and its client ID. The live tool identity checks for a later mapping at dispatch. An unresolved chat still gets `chat_not_synced`.
  - Stop is checked after gates, before the dependent catalog and before opening the run. The host drains started branches before releasing the chat key, including on failure.
  - The Brain's `surface` span begins inside `startRun`, after editor setup. The controlled clock in `hostSetup.latency.test.ts` measures the entire host setup through request assembly. The end-to-end replay clock includes both.
- **P2.** The MCP relay entries are **already cached** (`platform/platformTools.ts:43 createMcpCatalogCache`, key :163, cleared :138/:159), so no new cache helper is needed.
  - What is rebuilt per run is the rest of `brainToolCatalog.ts`: desktop/research probes, local agents and flows (`readOrDegrade`), `routeDomainToolsLocal`, `auditToolCatalog`.
  - Cache only the per-run-independent inputs. Tool defs close over `children`, `signal`, `identity` and `projectId`, so the finished `ToolDef[]` is never cached.
  - Keep the insertion order local → cognition → platform → delegation, with a test that the order hash is stable.
  - The VSIX reports `{cacheHit, tools}` through `measureWorkflow`. A hit means all applicable cached inputs were reused. The local base lasts for the extension build. The relay caches filtered dispatch entries by gateway, workspace and credential. A changed connection or grant snapshot in the server picker invalidates the entries. The relay's 60 s TTL covers remote changes between observations.
  - Desktop and local research already memoize their probes. Each run still applies their current verdicts, reads its roster and flow, and binds its own project, identity, Stop and child controls. The signed-out replay measures local reuse. Separate relay tests cover invalidation and dispatch isolation.
  - `CellReport.catalogCache` separates completed hit and miss counts and p50/p95 timings. Hosts without a cache counter contribute to neither group.
- **P3.** `runPreamble.ts` (~:97-112) already overlaps the gate + memory pair with `gatherHostRunContext`.
  - Shipped 2026-12-20. Cache-only probes race the gate. A hit is confirmed for accounting only if the gate misses. Generation waits for the gate.
  - Bare recall overlaps context gathering. A timely hint can widen recall within the same deadline. The run keeps one preflight trace.
  - Expected saving: up to ~1.5 s on a gate miss.

## 8. /studio → /canvas consolidation

### URL

The canvas lives at `/create` (`/create/<sessionId>`, `/create/build/<id>`, `CreationSessionClient lens="canvas"`).
The existing implementation keeps `/create`. Middleware and offline navigation redirect retired `/studio` URLs through the legacy route mapping. The redirect, middleware, lens and service worker suites passed 63 tests.

### Studio-only capability moved into the canvas library (`app/create/CanvasLibraryClient.tsx`)

The behaviour is extracted and ported, then studio is deleted.

| Studio feature | Destination |
|---|---|
| Hero composer + suggestion chips (`StudioHome.tsx`) | Top of the canvas library. Components move to `components/creation-canvas/library/` |
| "Your apps" with app-only + stage filter (`useStudioApps`, `studioAppFilter`, `StudioAppFilterBar`) | Filter on `CreationLibraryPanel` |
| Recent IDE projects (`StudioRecentProjects`) | Canvas library section |
| `/studio/project/<id>` with sign-in + workspace picker | `/create/build/<id>` gains the same wrapping |
| Offline device shell `/studio/local` + SW (`public/sw.js:42-56`) | `/create/local`; `OFFLINE_CAPABLE_ROUTES=['/create']` |
| Shell routing rules (`lib/shellRouting.ts:91-96,153-159,196`) | Ported to `/create` |
| Guest-prompt surface `studio` (`api/src/domain/marketing/GuestPrompt.ts:27-31`) | Becomes `canvas` |
| `studio.builderforce.ai` (`productHosts.ts`, `wrangler.toml`, `appOrigins.ts`) | 301 to `/create`; CORS origin removed |

### Deleted after the move

- `app/studio/**`;
- `components/studio/*` that has no remaining caller;
- `StudioTopBar` and `StudioAccountControl`, since the canvas chrome is used;
- the `studio` lens row in `canvasLens.ts`.

`lib/studio/studioHost.ts` becomes `lib/canvas/canvasHost.ts`, and every importer is migrated.
`/studio` and `/studio/*` get permanent redirects in `middleware.ts`.

### References updated

- Nav: `RailTop`, `useLeaveBoardGuard`, `publicDestinations`, `FeedbackTab`.
- `packages/ide-templates/src/projectTypes.ts:77`.
- The VSIX test.
- The `studio` i18n namespace: live keys move to the canvas namespace in **all 5 locales**; the rest are deleted.
- Blog links (`/studio` → `/create`).
- QA specs (`studio-offline-acceptance` → `canvas-offline-acceptance`).
- `docs/specs/make.md`.
- Root-closure baseline.

`@seanhogg/builderforce-studio` (the library package) is unrelated and stays.

## 9. Work packages

**Order (user, 2026-12-15): measure first, then one change at a time, each validated against the baseline.**

### Phase 0: telemetry + baseline

No pipeline behaviour changes in this phase.

| WP | Scope |
|---|---|
| A | `packages/pipeline-bench`: contract, cassette, fingerprint, report, consistency, baseline, CLI, suite + fixtures, CI workflow |
| B | Drivers for the six surfaces plus the browser agent worker (its current own loop, for the D1 before-value), the shared span reader (D6), and any **measurement-only** spans a surface is missing |

**Exit criteria:**
- reviewed and pushed;
- the bench has run;
- `baseline.json` and `docs/specs/pipeline-bench-baseline.md` are committed with the per-surface × per-prompt × per-stage numbers and the list of consistency findings;
- the recorded cassettes for every prompt and vocabulary are committed, and the workflow's push trigger is re-enabled in that same commit (§7);
- the exact-match pin is proven at the first live record run: every recorded turn's answering model equals the `--model` pin, character for character. If the gateway returns dated ids (a pin `x` answered as `x-2026-…`), that run fails loudly with both names, and the pin is re-chosen as the id the gateway answers with before the run is repeated.

That report is the "before" for everything after it.

### Phase 1…n: one change per step

The order is lowest-risk and most-measurable first.

| Step | Change | Validated by (before → after on the baseline) |
|---|---|---|
| 1 | D4 one sampling table; send `strict` with a pinned model on the gateway transport (on-prem today silently falls back) | Consistency findings on sampling profile → 0; routing-source / model-per-role findings for a pinned run → 0; no stage regresses |
| 2 | D2 one tool ranker | Advertised-set and catalog-order findings → 0; prompt tokens, cache-read share |
| 3 | P2 tool-catalog cache | `host_tool_catalog` p95 (hit), cache-read share |
| 4 | P1 concurrent host setup | `surface` stage p95; end-to-end ms |
| 5 | P3 overlapped preflight | `surface` + `opening` p95; end-to-end ms |
| 6 | D3 deterministic-first layers on every surface | Model turns, answered-without-model on cloud, on-prem and workforce; `finish` model turns avoided |
| 7 | D1 browser worker onto the shared path | Worker fingerprint = canvas fingerprint; worker stage p95 |
| 8 | D5 injectable `random` | Routing-source findings across repeats → 0 |
| 9 | `check-one-execution` rules 5–7 | Static gate green with empty allowlists |

For each step:
1. Implement the change, with tests.
2. Run the static duplicate gate, `node scripts/check-duplicate-implementations.mjs --base <the step's starting commit>` (add `--consolidation` for D1/D2/D3, which are consolidations, so every surviving copy fails). Record the before → after counts. Every duplicate group in the touched scope goes back to the implementer, and the step does not continue until the touched-scope count is 0.
3. Review it.
4. Run the bench.
5. Append a before → after table to `pipeline-bench-baseline.md`, covering both the bench metrics and the duplicate counts.
6. Update `baseline.json` if the change improved the numbers.
7. Commit and push.

The next step starts only after this one has been measured. A step that regresses any stage is fixed or reverted before moving on.

### Independent of the pipeline

| WP | Scope |
|---|---|
| E | §8 studio → canvas. It does not change the run path: both lenses already use the same `startRun` |

Every step ships unit tests plus a `regression:` test per behaviour change, and existing tests stay unchanged.
Each step gets its own review and its own duplicate-implementations check (before → after, touched scope = 0).
Every step that touches `clients/vscode` bumps the VSIX version.

## 10. Done when

- `pnpm --dir packages/pipeline-bench bench` (replay) passes on the whole matrix (§4: 34 cells over 7 surfaces and 8 prompts, 34 of them parity cells), with 0 consistency findings, inside budget.
- D1–D6 and P1–P3 are closed, and `check-one-execution` rules 5–7 are enforced with empty allowlists.
- `/studio` exists only as a redirect.
- The first live-mode report is recorded.

# Pipeline Bench: one fast, consistent agent pipeline on every surface

Status: OPEN (spec 2026-12-15). Owner: agent-run. Companion: [one-execution-path.md](one-execution-path.md).

## 1. Goal

Every surface takes the **same optimized path**: VSIX, Rovr (Chrome), /canvas, cloud agent, on-prem and workforce.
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

That codemap shows **who owns what**. This section shows **the order a run executes in**, and it is the contract the bench
checks. Every step is a `workflow.stage.<id>` span from `packages/agent-run/src/telemetry/workflowMetrics.ts`. A surface that
skips a step, reorders one, or runs its own copy of one fails the consistency check (§6).

```mermaid
flowchart TD
  IN["Prompt from VSIX · Rovr · /canvas · cloud · on-prem · workforce"] --> S

  subgraph S["1 surface: host setup + Brain preamble"]
    direction TB
    S1["host_policy_gates"] --> S2["host_directives"] --> S3["host_grounding"]
    S1 -.P1 concurrent.- S4["host_identity_bind"]
    S1 -.P1 concurrent.- S5["host_tool_catalog (P2 cached)"]
    S1 -.P1 concurrent.- S6["host_model_setup"]
    S3 --> R["2 route: quick / full"]
    S4 --> R
    S5 --> R
    S6 --> R
    R --> PF{"3 prefetch gate"}
    PF -- "ANSWER" --> A1["answered_prefetch"]
    PF -- "LLM / PREFETCH" --> MEM{"4 memory answer"}
    MEM -- "hit" --> A2["answered_memory"]
  end

  MEM -- "miss" --> ST["5 start: runId · journal · change set"]
  ST --> CO["6 compose: policy modules"]
  CO --> WK["7 work: ticket ledger"]
  WK --> OP["8 opening: opening rows + context_pack"]
  OP --> K

  subgraph K["9 kernel: packages/agent-loop (repeat per turn)"]
    direction TB
    MR["model_request"] --> D{"tool calls?"}
    D -- "yes" --> DS["10 dispatch: governance_check · guard_check · platform_preflight · run tool"]
    DS --> SP{"spawn_agents?"}
    SP -- "yes" --> CH["11 spawn: child runs re-enter at 5"]
    SP -- "no" --> MR
    CH --> MR
    D -- "no: wants to finish" --> LG["12 ledger: open work?"]
    LG -- "open" --> MR
  end

  LG -- "clear" --> FI["13 finish: close_out (deterministic finish)"]
  FI --> SE["14 settle: store_save · memory_consolidate · memory_commit · host_settle"]
  SE --> GR["15 grade: outcome row"]
  GR --> OUT["16 outcome: answer to the person"]
  A1 --> OUT
  A2 --> OUT

  STOP(["user_stop: from ANY step"]) -.-> SE
```

### Per-step contract

The budgets are **initial targets** for replay mode. Replay excludes model latency, so these numbers measure only the
pipeline's own overhead. The first recorded run writes the real values (measured p95 + 25%) into `baseline.json`, and those
replace these targets.

Live-mode model time is reported for each step and never gated.

| # | Step (span · operation) | What it does | **Why it is needed** | Shared optimized function (one copy) | Metrics recorded | Budget (replay p95) | Divergence fix → metric it must move |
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
| 13 | finish · `close_out` | Deterministic finish: ship + ticket close with no model turn when possible | Avoids the final "summarize and close" model turn | `deterministicFinish.ts` (**D3:** lifted) | ms, model turns avoided | 50 ms | D3: deterministic finish on every surface. `close_out` model turns avoided > 0 on `multi-edit-test` for cloud, on-prem and workforce |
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
  src/cli.ts             `pnpm --dir packages/pipeline-bench bench [--mode replay|live|record] [--surface …] [--prompt …] [--repeat N]`
  baseline.json          per-prompt, per-stage budgets (replay mode) + knownFindings (the findings ratchet)
  cassettes/<prompt>/<lane>/<ordinal>.json
```

**Drivers live with the surface that owns their ports.** The bench package never imports a surface.
Each surface exports one `BenchDriver` (`{ surface, start(prompt, transport, signal) → BenchRun }`) built on its real
entry. A registry file, `packages/pipeline-bench/drivers.ts`, is generated by the CLI from a glob; it is DATA, not branches.

| Surface | Driver file | Real entry it drives |
|---|---|---|
| vscode | `clients/vscode/src/brain/benchDriver.ts` | `createBrainRunHost(...).run` (full `runTurn` host setup + gated start) |
| rovr | `clients/chrome/src/host/benchDriver.ts` | `rovrRunHost` ports → `startRun` |
| canvas | `frontend/src/components/creation-canvas/bench/benchDriver.ts` | `canvasBrainRequest` → `creationCanvasAi.startRun` |
| cloud | `api/src/application/runtime/benchDriver.ts` | `cloudAdapter` → `openRun` |
| on-prem | `agent-runtime/src/run/benchDriver.ts` | `openOnPremRun` → `openRun` |
| workforce | `packages/agent-workforce/src/benchDriver.ts` | `createEnvAgentHost().start` with the workforce's env port and context pack |

### Modes

- **replay** is the default and the CI mode. A cassette replays model responses **by turn ordinal** for `(prompt, lane, turn)`, so every surface gets the same model behaviour. The run measures only our pipeline: no network, no cost.
  - Lanes keep independent conversations apart, each with its own ordinals: `main` (the run), `summary` (a compaction summary, on the transport's `summarize` and on a Brain stream request with the utility role) and `child:<spawnIndex>` (a spawned child run, via `model.forLane`).
  - Each request's masked wire hash (`copyWire` + `normalise`, with the model pin masked in every mode) is stored next to the response.
  - If a surface's hash changes from its recorded hash, the report shows **request drift**. That signals prompt-cache stability and catches prompt-size regressions.
- **record** runs live against one pinned model (`model` + `modelStrict`, no `pickFallbackModel`, `pipeline.routing:'always'`) and writes the cassettes. It is run manually or by `workflow_dispatch` with `BF_EDITOR_KEY`. A driver that hands the bench model no inner model gets the real one: the gateway transport (`@builderforce/agent-run/gateway-transport`) at `BF_BASE_URL` (default `EDITOR_GATEWAY_BASE`). Replay never builds it.
- **live** runs end to end against real models for real-world timings. It is reported only and never gated.

## 5. Prompt sample (`src/suite/*.json`)

`{ id, prompt, fixture: <workspace dir>, surfaces: "all" | [...], accept: { tools?: string[], finalIncludes?: string[], verify?: "node verify.mjs" }, expect: { answeredBy?: "prefetch"|"memory"|"kernel", maxModelTurns? }, stop?: { afterToolCalls?, afterModelTurns? }, memory?: { key, text }[] }`. `memory` is seeded through each surface's real memory port before the run. A prompt with `stop` has its run aborted by the bench at the first model request past either threshold; it is accepted when no model request or tool execution follows the abort and the run reports stopped/cancelled, not an error.

Seed suite (8):

| id | Exercises |
|---|---|
| `greeting` | Prefetch gate answers with **0 model turns** |
| `memory-recall` | Memory answer, 0 model turns |
| `read-only` | "List the files, then say hello." (the conformance task) |
| `single-edit` | One file edit + diff |
| `multi-edit-test` | Edits + a test run, deterministic finish |
| `plan-only` | Plan role and routing |
| `spawn-child` | Sub-agent spawn, ledger, child settle |
| `stop-midrun` | Stop latency: `user_stop` span, whole tree settled |

Acceptance is **outcome-based**: tools used, required final text, a verify script. Output does not have to be byte-equal.

## 6. Consistency (the unification check)

The fingerprint of one run is:

- the **ordered stage/operation path** (from workflow spans, with timings stripped);
- **helpers engaged**: prefetch verdict, memory-answer verdict, deterministic finish, tool-ranker id, advertised tool count and catalog-order hash, prompt-cache key stability across turns, sampling profile per role, routing decision source;
- the **tool-call sequence** (names + ordinal);
- **model turns per role**;
- the outcome (accept pass/fail).

`consistency.ts` compares fingerprints for the same prompt across surfaces.

- **Allowed differences are DATA.** `src/surfaceProfile.json` lists each surface's own operations, for example the VSIX `host_*` setup operations.
- **Anything else is a finding:** `{surface, prompt, expected, actual, divergesAt: file:line}`. `divergesAt` comes from the operation's registered owner (§6.1). Any finding fails the bench.

### 6.1 Known divergences to close in this program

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

| Step | Item | % done | Status (2026-12-15) | Metrics it must move (target) | Before | After | Dup gate |
|---|---|---|---|---|---|---|---|
| 0 | **D6** one span reader; Phase 0 bench + drivers | 40% | Bench (A): contract, cassette and its store, stats, wire masking, driver kit and fingerprint written, with tests. Report, consistency, baseline gate, CLI, suite and CI still to write. Drivers (B): one span reader (`agent-run/src/telemetry/workflowReader.ts`, with test); drivers 7 of 7 written with tests (vscode, rovr, canvas, on-prem, workforce + `surface` span, browser worker + its first spans, cloud). Cloud runs the real `runCloudAgent` tick loop on PGlite through an optional model seam (`transportProxy.ts`, unset in production) and one shared full-schema helper (`api/src/test/pgliteSchema.ts`: the bootstrap's Drizzle DDL + the one vector→text rewrite; one migration listing now shared by `migrate.mjs` and five scripts). Drivers run inside their own package's vitest, so the bench CLI spawns each one there. Remaining: CLI + per-surface suite files + CI (A), dup gate, review, push, bench run, baseline. | Every surface reports all §2 steps it executes (0 unobserved); a per-stage p50/p95 exists for 7 surfaces × 8 prompts | — | pending | pending | 454 → 447 measured; touched files 12 → 5; Phase 0 touched-scope groups **0** (1 failing group, formatBytes, is outside Phase 0 files); clones/unused 0 → 0 (base 5a899b9b3) 
| 1 | **D4** one sampling table | 0% | Blocked: needs the Phase 0 baseline | Sampling-profile consistency findings → **0**; no stage p95 regresses; model turns per prompt not higher | pending | — | — |
| 2 | **D2** one tool ranker | 0% | Blocked: needs the Phase 0 baseline (investigation notes below) | Advertised-set / catalog-order findings → **0**; prompt tokens per turn ≤ before; cache-read share ≥ before | pending | — | — |
| 3 | **P2** tool-catalog cache | 0% | Blocked: needs the Phase 0 baseline (§7 notes) | `host_tool_catalog` p95 on a hit ≤ **10 ms** (target); cache-read share ≥ before | pending | — | — |
| 4 | **P1** concurrent host setup | 0% | Blocked: needs the Phase 0 baseline (§7 notes) | `surface` stage p95 ≈ gates + max(branch), down from the sum; identity bind off the critical path; end-to-end ms lower | pending | — | — |
| 5 | **P3** overlapped preflight | 0% | Blocked: needs the Phase 0 baseline (§7 notes) | `surface` + `opening` p95 lower by up to ~1.5 s on a gate miss; decisions unchanged (same verdicts) | pending | — | — |
| 6 | **D3** deterministic-first on every surface | 0% | Blocked: needs the Phase 0 baseline | `greeting` / `memory-recall` answered with **0 model turns** on cloud, on-prem and workforce; `finish` model turns avoided > 0 on `multi-edit-test` | pending | — | — |
| 7 | **D1** browser worker onto the shared path | 0% | Blocked: needs the Phase 0 baseline (Phase 0 measures its current loop) | Worker fingerprint = canvas fingerprint (**0 findings**); worker stage p95 ≤ canvas | pending | — | — |
| 8 | **D5** injectable `random` | 0% | Blocked: needs the Phase 0 baseline | Routing-source findings across repeats → **0** | pending | — | — |
| 9 | Static gate rules 5–7 | 0% | Blocked: needs Phase 0, then D1 | `check-one-execution` green, allowlists empty | — | — | — |

**Gate:** no fix (steps 1–9) starts until Phase 0 is **100%**: bench and drivers reviewed and pushed, the bench run on every surface, and `baseline.json` plus `pipeline-bench-baseline.md` committed with real numbers. Investigation notes are not progress. **Fixes overall: 0%.**

#### Divergences

| # | Divergence | Fix |
|---|---|---|
| D1 | Browser agent worker runs its own tool loop and prompt (`frontend/src/lib/browserRuntime/toolLoop.ts`, `runner.ts:159`, `transport.ts:67,83`) | Port it onto `startRun`/`openRun` with a worker driver. Delete `toolLoop.ts` and the bespoke prompt. |
| D2 | Tool ranking differs: the Brain uses `relevantTools` (`brain-embedded/src/selectTools.ts:65`); canvas and cloud use the default scorer | Move the one ranker into `packages/agent-run/src/policy/tools/selectTools.ts` as the default. Delete the override. |
| D3 | Deterministic-first layers run only in the Brain preamble (`prefetchGate.ts`, `runMemory.ts lookupMemoryAnswer`, `deterministicFinish.ts`). Cloud, on-prem and workforce lack them; on-prem has its own prefetch preamble | Lift them into shared `openRun` surface modules in agent-run behind ports, so every caller gets them. Delete the on-prem copy. The Brain keeps only its port implementations. |
| D4 | Sampling is scattered: Brain 0.3 hard-coded (`streamChatCompletion.ts:505`), on-prem `config.temperature`, gateway built-ins vary | One sampling table per role (`plan`/`review` 0, `code` 0.2, `chat` 0.3) in agent-run policy. `ModelRequest.sampling` carries it, and every transport sends it. `providerSampling` local runtimes are still exempt. |
| D5 | Exploration uses unseeded `Math.random` (`proxySeed.ts:108`, `learner.ts:45`, `localSuccessRouter.ts:205,234`, `difficulty-router/head.ts:192`) | Inject a `random` port. Production behaviour is unchanged; the bench pins it so routing is consistent across runs. |
| D6 | Stage sinks differ, and the workforce host records into `events.workflow` only | All drivers read spans through one `WorkflowSink` reader. No per-surface parsing. |

**D2 design notes (investigated 2026-12-15):**
- `relevantTools` (`brain-embedded/src/selectTools.ts:65`) depends only on `rankLexically`/`lexicalStems` (agent-tools) and `expandWithSynonyms` (agent-run). It can move into `packages/agent-run/src/policy/tools/`, for example as `toolRanker.ts`, and become the default in place of `scoreTool`.
- The override is injected at `brain-embedded/src/run/brainPlatformTools.ts:177` (`rank`, with `capRequired: true`) and applied at `agent-run/src/policy/tools/platform.ts:42`. Remove `rank` from `SelectToolsOptions` and `surface.ts`, delete the Brain file, and update `selectTools.testkit.ts` and `packages/agent-run/docs/retention-ledger.md:101`.
- Keep the catalog-order restore and the `backfill:false` rule.
- **Check first:** the default-scorer tests (`agent-run/test/tools/selectTools{,.pins}.test.ts`, `workCore.test.ts`) may assert the old scorer's order. They must run unchanged, so compare both rankers on those fixtures before switching.

**§6.2 sequencing:** rule 6 flags D1 until D1 is ported, so rule 6 lands after D1 (step 9 in §9).

### 6.2 Static gate: `scripts/check-one-execution.mjs` grows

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

`baseline.json` holds budgets per `(prompt, stage)`: p95 ms + 25% headroom, plus maximums for model turns, tool calls and prompt tokens. A regression fails the build. `pnpm --dir packages/pipeline-bench bench --update-baseline` rewrites it, and that change is reviewed in the diff.

The workflow file is `.github/workflows/pipeline-bench.yml`. It runs on pushes that touch `packages/agent-*`, `brain-embedded`, `clients/*`, `api/src/application/runtime`, `agent-runtime` or `frontend/src/lib/brain`.

### Optimizations

- **Known hot spots, built in this program:**
  - **P1: concurrent host setup.** `brainRunHost.runTurn` runs `policy_gates`, `directives`, `grounding`, `identity_bind`, `tool_catalog` and `model_setup` one after another. Independent steps will run concurrently. Identity bind (5 s timeout) will no longer block catalog or grounding.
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
  - Plan: gates run first, then a halt check. Directives, grounding, identity and model setup then start together, and the catalog awaits only directives.
  - Identity is passed lazily (a promise-backed `liveChatIdentity`, `brainRunHostPorts.ts:128`). It must still resolve to `chat_not_synced` on a bind timeout, matching today's degraded behaviour.
  - The halt check runs when each branch settles and again before `startRun`.
  - The orchestration is extracted to `brain/hostSetup.ts`. `brainRunHost.stopDuringSetup.test.ts` must stay unchanged, so read it first.
- **P2.** The MCP relay entries are **already cached** (`platform/platformTools.ts:43 createMcpCatalogCache`, key :163, cleared :138/:159), so no new cache helper is needed.
  - What is rebuilt per run is the rest of `brainToolCatalog.ts`: desktop/research probes, local agents and flows (`readOrDegrade`), `routeDomainToolsLocal`, `auditToolCatalog`.
  - Cache only the per-run-independent inputs. Tool defs close over `children`, `signal`, `identity` and `projectId`, so the finished `ToolDef[]` is never cached.
  - Keep the insertion order local → cognition → platform → delegation, with a test that the order hash is stable.
  - Report `{cacheHit, tools}` through `measureWorkflow`'s existing `counters` argument.
- **P3.** `runPreamble.ts` (~:97-112) already overlaps the gate + memory pair with `gatherHostRunContext`.
  - Still in series: memory answer after the gate, and recall after `host.recallHint`.
  - Plan:
    - Start the memory lookup speculatively during the gate, and discard it if the gate answers.
    - Start recall on the bare query alongside the context gather, and widen it with the hint only if the hint arrives within budget.
    - Keep the single `run.preflight` trace.
  - Expected saving: up to ~1.5 s on a gate miss.

## 8. /studio → /canvas consolidation

### URL

The canvas lives at `/create` (`/create/<sessionId>`, `/create/build/<id>`, `CreationSessionClient lens="canvas"`).
**Decision pending: keep `/create` (default) or rename the URL to `/canvas`.** Either way, /studio disappears.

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
- `baseline.json` and `docs/specs/pipeline-bench-baseline.md` are committed with the per-surface × per-prompt × per-stage numbers and the list of consistency findings.

That report is the "before" for everything after it.

### Phase 1…n: one change per step

The order is lowest-risk and most-measurable first.

| Step | Change | Validated by (before → after on the baseline) |
|---|---|---|
| 1 | D4 one sampling table | Consistency findings on sampling profile → 0; no stage regresses |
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

- `pnpm --dir packages/pipeline-bench bench` (replay) passes on all 6 surfaces × 8 prompts, with 0 consistency findings, inside budget.
- D1–D6 and P1–P3 are closed, and `check-one-execution` rules 5–7 are enforced with empty allowlists.
- `/studio` exists only as a redirect.
- The first live-mode report is recorded.

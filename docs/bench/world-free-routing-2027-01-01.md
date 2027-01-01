# Agent World device and Free routing verification

1 January 2027 • [Execution spec](../specs/web-local-execution.md) • [Browser measurements](world-bfi-local.md) • [Earlier pipeline comparison](world-routing-2027-01-01.md)

**Hold default rollout.** Use Bonsai 1.7B Q1_0 as the browser evaluation control. On one structured edit, the tested Qwen3 1.7B Q4_K_M failed strict output validation and the WebGPU backend rejected its Q6_K embedding. This result applies to those packs and that backend. It does not rank the model families for general coding.

## What the user can try

Sign in, select Hybrid, open a saved Agent World project and choose Auto. Expand the routing choice and read the disclosure. Choose This device for local model calls or allow Free fallback for that project in that browser. Existing Hybrid without this override keeps its prior account and funding behavior. A model choice, a connected account pool or an independent background task can follow a different path.

On the opted-in route, the shared host stream evaluates installed models, workload fit and recorded success. A handoff can include the system prompt, prior messages, file text and tool context. The client screens serialized requests for recognizable secrets and non-text content. This cannot identify all private information. A handoff indicator reports an attempt. The server funding header identifies a successful Free response. The local model setting alone does not prevent project synchronization or network activity by tools.

## Browser and Synapse

The [real browser worker plus WebContainers verifier](world-bfi-local.md) accepted six of six Bonsai outputs. On the first prompt after load, single-thread WASM took 57.034 s, four-thread WASM 24.396 s and AMD WebGPU 9.100 s. On an identical repeat they took 14.413 s, 7.704 s and 3.004 s respectively. The first comparison gives 6.27× for WebGPU over one CPU thread. The repeat gives 4.80×. Initialization plus load plus first completion took 29.686 s on four threads and 31.493 s on WebGPU. Device selection should consider expected session length.

An isolated BuilderForce Desktop profile activated Synapse extension 2026.11.363 and executed the composer help command. An extension-host probe then loaded the repository ESM run driver, used the packaged native engine, set the Web entry point and supplied temporary persistence with no tools. The fixture requested a JSON edit setting color to blue. Qwen also received its no-thinking directive. Each shared run settled in one call with a 32-token output limit and 512 MiB KV budget.

| Native control | Direct first / repeat | Shared run model call | Prompt / output tokens | Strict JSON |
| --- | --- | --- | --- | --- |
| Bonsai | 2.866 / 0.740 s | 111.069 s | 1,358 / 6 | Pass |
| Qwen3 | 2.200 / 1.281 s | 47.971 s | 1,358 / 10 | Fail |

Qwen returned an empty thinking block before the valid object. Stripping it passes secondary verification. Both runs reported successful completion, illustrating why the pipeline needs an independent output validator. The shared run supplied 6,422 system characters for a 106-character Bonsai user message. Test a smaller task-specific prompt that preserves policy, scope and required tools before training new weights. The host was busy and these single observations cannot establish relative throughput. The direct and shared runs used different prompts.

The desktop probe bypassed interactive edit submission. Neither probe proved an applied project diff, a rendered preview or a live Free handoff. Release still requires signed-in Web and Synapse runs with funding receipts, cancel and quota cases, and fresh-prompt paired measurements on the specified laptop tiers.

## Pipeline replay

The [100 measured pairs](world-free-pairs-2027-01-01.csv) cover five cases, with one warmup pair discarded per case. Vitest ran each pair consecutively and alternated which variant ran first. Old request builder, worker runner and worker loop sources came from `130d614a3`. Other dependencies used the working tree. The Agent World fixture retains its historical `canvas` identifier. Both drivers inject replay models, bypassing live Free selection. All 105 pairs including warmups finished without a driver error.

| Surface and case | Earlier median / p95 ms | Current median / p95 ms |
| --- | ---: | ---: |
| Agent World greeting | 15 / 34 | 13 / 20 |
| Agent World memory recall | 13 / 26 | 12 / 30 |
| Agent World planning | 49 / 62 | 48 / 146 |
| Browser worker greeting | 5 / 6 | 5 / 6 |
| Browser worker planning | 46 / 56 | 44 / 52 |
| All measured pairs | 17 / 56 | 16 / 57 |

**Timing gate remains open.** The first two measured World planning runs took 142 and 62 ms before and 232 and 146 ms after. They include replay model time of 57 and 17 ms before and 70 and 46 ms after. All remaining pairs were under 90 ms per side. With 20 observations per case, the second slowest determines nearest-rank p95. The median paired change for World planning was zero. A busy host and the bypassed model port prevent attribution to the routing code. Keep these observations in the release decision and repeat on an idle host.

**Quality stayed below target.** The repository acceptance checks passed 60 of 100 on each side. Both planning cases always took four model turns against a two-turn limit. Every paired answer, model-turn count, tool-name sequence, token usage and recorded standards verdict matched. Both sides used 200 tool calls and 3,394,640 recorded input tokens. Planning request hashes varied, so output parity does not establish identical requests. The earlier [multi-host gate](world-routing-2027-01-01.md) also remains unresolved.

## Route cost and source complexity

Compared with `130d614a3`, a Node microbenchmark alternated the old and current `worldRunStream` factories for 100 measured batches of 200 bindings and first calls per side, after five warmup batches. Each call asserted its selected destination. The current implementation used real project preference and token decoding code with a synthetic tenant token. Storage, policy, model streams and network were simulated. Values below are median and p95 of batch means in microseconds per call. These exclude engine discovery, payload screening, model computation and network time.

| Case | Earlier median / p95 | Current median / p95 |
| --- | ---: | ---: |
| Gateway denied | 5.55 / 13.78 | 5.97 / 13.55 |
| Explicit Hybrid without override | 0.87 / 2.92 | 12.62 / 33.29 |
| Project Free | unavailable | 50.49 / 169.83 |

Device-only no longer computes the Free identity snapshot. Connected Auto adds consent checks. The earlier implementation routed the Free case as ordinary Hybrid, so no equivalent baseline exists. The additional cost is measurable and small relative to generation. These data cannot rule out long-tail browser storage delays.

The repository complexity report against the same revision covered 19 production TypeScript files. Maximum cyclomatic complexity fell from 51 to 49. Total increased from 476 to 626 (+31.5%). The new Free stream, consent module and control had maxima of 8, 8 and 9. The World stream module rose from 4 to 13 and the gateway body parser from 3 to 12. The duplicate implementation gate passed. Concurrent workspace changes mean its overall counts cannot be attributed solely to this feature.

The frontend set comprised CanvasComposer, WorldAutoRouting, runCanvasGroupTurn, localFirst, worldFreeStream, worldRunStream, canvasBrainRequest and worldFreeConsent. The API set comprised gatewayCompletionProxy, LlmProxyService, proxyConfig, proxyTypes, proxyDispatcher, cors, chatBody, chatCompletionsRoutes, preDispatchGates, creditGate and guestChat. Use `node scripts/report-complexity.mjs --base 130d614a3` followed by these file paths to repeat.

## Verification boundaries

Run `node scripts/bench-world-bfi.mjs bonsai webgpu 1 1 --routing` to repeat the combined check. Chromium exercised the routing control, real browser storage, host selection, BFI worker and WebContainers verifier. Local generation returned a strict pass with zero gateway requests. The oversized follow-up sent one request to the intercepted Free endpoint. Revoking consent prevented the next handoff. A separate intercepted browser run confirmed persistence across reload. The listing, account, page adapter and remote provider are fixtures. See the [browser report](world-bfi-local.md) for the measured engine window and timings.

The benchmark's 64 MiB KV allocation produced a 512-token WebGPU window. A 1,358-token Synapse request could not fit that configuration. Production [predicts the window](../../packages/brain-embedded/src/pageEngines/bfiContext.ts) and [records the loaded value](../../packages/brain-embedded/src/pageEngines/bfiEngine.ts) with its own memory plan. Verify first-call fit and post-load reclassification under that plan before setting a default.

All 35 focused API tests, 16 routing tests and 26 group tests passed. The updated Stop suite passed 9 checks separately, including the guard against a second server-agent path. The combined composer, consent and translation suite passed 161 checks. These counts overlap the focused checks below. Source-mapped TypeScript diagnostics passed on 11 routing and group files. Workspace typechecking remained blocked by missing embedded-brain exports in the frontend build and the API's `RecordClientEvalDeps.blobs` diagnostic in `recordClientEval.ts`.

The local model catalog and store passed 123 checks. Two WebContainers verifier checks and five focused UI and consent checks passed. The UI test simulates storage. All five translation files include the nine routing labels. The server smoke tests simulated provider responses. They found a zero-attempt failure when unconfigured providers exhausted the candidate budget. The corrected endpoint selects catalogued OpenRouter Free candidates before counting attempts. Text and tool requests succeeded in simulation. With saturated providers both streamed and ordinary requests stopped at 429 after two Free attempts. The browser sends a single HTTP request for this handoff. The gateway can try more than one eligible model within that request.

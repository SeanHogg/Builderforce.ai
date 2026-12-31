# AI — Local AI Runtime

**Priority: P1.** Reduce external inference dependency. The local runtime serves autonomous execution; its objective is the cost of completing verified work, not an independent research programme.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Prompt latency and working memory

[INF-G031](../../DONE.md) records the packaged release. The editor, browser and shared agent limit recalled material to 1,200 estimated tokens including formatting. They keep whole cited memories and can skip an oversized result to fit a later one.

- On a Xeon 6975P-C with two threads, [Qwen3 0.6B Q4_K_M](https://github.com/SeanHogg/builderforce-inference/actions/runs/52829191182) time to first text for 2,050 tokens fell from 22.12 to 10.10 seconds. Prompt throughput rose from 92.68 to 202.96 tokens/s. Decode moved from 23.33 to 23.01 tokens/s. Peak memory ranges overlapped.
- On a Xeon Platinum 8573C with two threads, [Qwen3.5 0.8B Q8](https://github.com/SeanHogg/builderforce-inference/actions/runs/52823012397) reused 1,984 of 2,042 follow-up tokens with a 1 GiB prefix budget. First text took 1.28 seconds versus 41.42 seconds, at a cost of 67 MiB additional median peak memory.
- [Before](https://github.com/SeanHogg/builderforce-inference/actions/runs/52818115045) and [after](https://github.com/SeanHogg/builderforce-inference/actions/runs/52822343856) native Mamba-1 support, Qwen3.5 met two of three strict checks and SmolLM2 met none. The Mamba-130M F16 control matched all 96 greedy tokens from llama.cpp on x64. [Protocol and ranges](https://github.com/SeanHogg/builderforce-inference/blob/830913d/docs/design/prompt-state.md).

[Incremental CPU generation](https://github.com/SeanHogg/builderforce-memory/blob/1aa7f62/packages/memory/README.md#incremental-cpu-completions) requires a verified checkpoint, tokenizer and project scope. The session discards state after each completion. This leaves project evidence and the default model selection unchanged.

### Prompt and decode comparisons

[Seven rounds at exactly 512 tokens](https://github.com/SeanHogg/builderforce-inference/actions/runs/52893997800) measured prompt processing separately from [five rounds of decode](https://github.com/SeanHogg/builderforce-inference/actions/runs/52901277278). For Qwen3 1.7B Q4_K_M on a two-thread Intel Xeon 6975P-C, medians in tokens/s were as follows. The jobs ran on separate machines of that CPU type. Each row compares engines within one job.

| Workload | BFI .33 | llama.cpp binary | llama.cpp source | ik_llama.cpp |
| --- | ---: | ---: | ---: | ---: |
| Read 512 prompt tokens | 259.88 | 185.19 | 201.67 | 209.13 |
| Decode 128 fixed tokens | 25.44 | 16.20 | 16.61 | 10.47 |

The [decode method](https://github.com/SeanHogg/builderforce-inference/blob/830913d/docs/bench/tg-llama-bench-method.md) starts with an empty cache and omits sampling. BFI .33 measured 25.19–25.85 tokens/s. The next candidate at 4e4afb2 measured 24.68–25.59, so these data establish no decode gain between revisions. Qwen3 4B was absent from the decode run.

## Full-size mixture-of-experts models

The [BFI 2026.12.33 design notes](https://github.com/SeanHogg/builderforce-inference/blob/830913d/docs/design/moe.md) record full-size runs of Qwen3 30B-A3B and GLM 4.5 Air. The native editor passes the local path and expert memory setting to BFI for supported models. Browser engines cannot page from a native path. The CLI also handles DeepSeek V2 Lite, which remains outside the editor's supported families.

On Windows with a Ryzen 7 7735HS, the [Windows CI build](https://github.com/SeanHogg/builderforce-inference/actions/runs/52893451704) at 830913d ran the complete [DeepSeek V2 Lite Chat Q4_K_M file](https://huggingface.co/mradermacher/DeepSeek-V2-Lite-Chat-GGUF/tree/9ee9f1f8f39f673e1022e176d586aef4228f630d) (SHA-256 `5d33e5f045c7a03351c319aafc8afdad94b69d07bb68f36dc9bb5af340b343a4`). With CPU defaults, greedy raw completion and prefix caching off, both settings returned “Paris” and the same list from 1 through 10.

| Expert memory | Load (s) | First token after load (s) | Decode (tokens/s) | Engine resident bytes |
| --- | ---: | ---: | ---: | ---: |
| All | 11.865 | 1.782 | 6.477 | 11,426,625,536 |
| 2 GiB | 1.106 | 3.794 | 2.728 | 3,074,390,016 |

These are single observations on a 26-token prompt and 30-token completion, in table order. File system cache state was uncontrolled. Resident bytes count held weights and the prefix cache, which was disabled. They exclude live KV, scratch space and the rest of the process. Matching answers do not establish bitwise parity. To reproduce, set `BFI_EXPERT_MEMORY` to `all` or `2GiB` and use `bfi run <file> <prompt> --raw --metrics-json --prefix-cache-mb 0`. Use this prompt with a blank line before the assistant marker.

```text
User: List the numbers from 1 to 10 separated by commas. Give only the numbers.

Assistant:
```

## Routing tiers

Tier 0 deterministic tools (search, AST, rules, cached results) → Tier 1 local models (extraction, routine edits, summaries) → Tier 2 frontier models (complex reasoning, review, escalation). Verification and outcome scoring decide future routing.

Training proprietary models must not delay reliable autonomous execution.


Completed entries and their acceptance evidence are in [DONE.md](../../DONE.md#engineering-program-entries-december-8-2026).

## Entries

### AI-02 — Shared inference provider contract

```yaml roadmap
id: AI-02
program: local-ai-runtime
priority: P0
status: in-progress
arc: make
source: PRD-05
dependencies:
  - AI-01
objective: Shared inference provider contract.
acceptance:
  - Browser and IDE invoke one provider contract for streaming, cancellation, availability, model identity and typed failures. Contract tests use two providers interchangeably.
  - The model catalog serves actual provider/model availability and the UI handles unavailable providers and capabilities through that contract.
evidence:
  - Local inference passed 174 tests in 16 files, and the Brain page engines passed 109 in 16. Browser and IDE parity against a common provider catalog still needs evidence.
blocker: null
```

**Design.** Extend the existing local inference provider and common model catalog seams. Maintain host-specific adapters for device/runtime details and expose metadata from the shared model catalog.

### AI-03 — ONNX runtime integration

```yaml roadmap
id: AI-03
program: local-ai-runtime
priority: P1
status: in-progress
arc: make
source: PRD-05
dependencies: []
objective: ONNX runtime integration.
acceptance:
  - The production ONNX path runs a pinned model and matches golden output within the versioned numerical tolerance on WASM and available WebGPU devices.
  - Cancellation and initialization failure dispose the session. Unsupported operators return a typed error and an explicitly configured fallback is exercised.
evidence:
  - The Studio ONNX configuration suite passed 7 tests. The pinned-model output comparison on real ONNX devices remains open.
blocker: null
```

**Design.** Use Studio's ONNX engine configuration and model catalog fingerprints. Keep model/session initialization behind the provider port so selection and resource disposal are testable.

### AI-04 — WebLLM and Transformers.js integration

```yaml roadmap
id: AI-04
program: local-ai-runtime
priority: P1
status: in-progress
arc: make
source: PRD-05
dependencies: []
objective: WebLLM and Transformers.js integration.
acceptance:
  - A pinned WebLLM text model and a pinned Transformers.js embedding fixture run via the shared provider contract. Their results identify the selected engine and model revision.
  - Cancellation stops further streaming and releases the active inference slot on each engine. Unavailable models report a typed error.
evidence:
  - The Brain page engine suite passed 109 tests in 16 files, including the WebLLM adapter. The shared production Transformers.js embedding path and pinned model runs still need evidence.
blocker: null
```

**Design.** Adapt the existing WebLLM and Transformers.js engines to the shared local inference provider and reuse the pinned manifest and cache owner from AI-07.

### AI-05 — CPU inference optimization

```yaml roadmap
id: AI-05
program: local-ai-runtime
priority: P1
status: in-progress
arc: make
source: PRD-05
dependencies: []
objective: CPU inference optimization.
acceptance:
  - A fixed CPU-only fixture matches the reference output within its recorded tolerance while meeting the latency and memory thresholds fixed before measurement.
  - The baseline and candidate run on the same host. Report thread configuration, cold start, throughput and peak memory, including the low-memory profile.
evidence:
  - The Brain page engine suite passed 109 tests in 16 files, including CPU backend planning. There is no same-host CPU performance comparison against a pinned reference model in this wave.
blocker: null
```

**Design.** Keep CPU/WASM execution behind the same provider port, negotiate SIMD and threads at device initialization, and select a bounded runtime profile based on host capability.

### AI-06 — Local-first task routing

```yaml roadmap
id: AI-06
program: local-ai-runtime
priority: P1
status: in-progress
arc: make
source: PRD-05
dependencies: []
objective: Local-first task routing.
acceptance:
  - A policy matrix proves deterministic tasks use tools, eligible tasks select the local route, and frontier fallback follows explicit data policy and remaining cost.
  - An unavailable device or exhausted budget produces the configured escalate or stop decision. Every decision records route and reason.
evidence:
  - The shared model router passed 36 tests in 4 files and Local Inference passed 174 tests in 16. The full tool-to-local-to-frontier policy matrix and verified fallback cost remain open.
blocker: null
```

**Design.** Run eligibility, tool and location policy before scoring candidates in the shared model router. Consume local availability from AI-02 and verified outcomes from AE-22.

### AI-07 — Model download and caching

```yaml roadmap
id: AI-07
program: local-ai-runtime
priority: P1
status: in-progress
arc: make
source: PRD-05
dependencies: []
objective: Model download and caching.
acceptance:
  - An interrupted shard download resumes from verified data. Corrupt content fails digest verification and cannot load as a ready model.
  - The same revision restarts offline from cache. Eviction removes only inactive content and invalidates the affected inventory.
evidence:
  - The Brain page engines passed 109 tests in 16 files, including Hugging Face and local model cache fixtures. The shared download stream now rejects short and oversized replacements before commit. Memory, IndexedDB and Cache Storage adapter tests preserve the prior revision in both cases. Local Inference passed all 180 tests and its typecheck. Pinned digest verification, resumable download, offline restart and active-model eviction still need acceptance evidence.
blocker: null
```

**Design.** Use the model catalog's revision and shard digest as cache identity, persist a download journal, and publish a completed revision atomically after verification.

### AI-10 — Parallel model execution

```yaml roadmap
id: AI-10
program: local-ai-runtime
priority: P2
status: blocked
arc: make
source: PRD-05
dependencies: []
objective: Parallel model execution.
acceptance:
  - Two independent model requests run under one authorized budget and produce distinguishable model results. Cancellation or one provider failing releases its capacity.
  - Duplicate dispatch requests do not double-charge spend, and the configured concurrency and memory ceilings hold in a load fixture.
evidence:
  - The browser engine queue deliberately serializes resident models. Concurrent admission has no verified resource-budget contract.
blocker: WC-18 must provide enforceable resource limits before admitting concurrent model work.
```

**Design.** Admit calls through a bounded scheduler with per-call cancellation and idempotent spend IDs. Stream each response independently and let existing verification consume results.

### AI-11 — LoRA and model adaptation

```yaml roadmap
id: AI-11
program: local-ai-runtime
priority: P2
status: in-progress
arc: make
source: PRD-05
dependencies: []
objective: LoRA and model adaptation.
acceptance:
  - A pinned dataset over an approved base revision produces a versioned LoRA adapter. Reloading the adapter in supported inference reproduces the held-out result within tolerance.
  - Cancel and resume preserve the latest intact checkpoint and record consumed resources.
evidence:
  - The browser LoRA trainer passed 12 tests in 1 file. A real pinned-base training and inference reload round trip remains open.
blocker: null
```

**Design.** Reuse the browser trainer and artifact validation ports. Store adapter, base fingerprint, hyperparameters and checkpoint digest as durable run data.

### AI-12 — Agent-generated model evaluations

```yaml roadmap
id: AI-12
program: local-ai-runtime
priority: P1
status: blocked
arc: make
source: PRD-05
dependencies: []
objective: Agent-generated model evaluations.
acceptance:
  - An agent-generated evaluation draft contains expected outcomes, fixtures and rubric version and can be replayed by the approved isolated evaluator.
  - A review step rejects duplicate, leaked, unsafe or nondeterministic samples before the draft enters the scored suite.
evidence:
  - The isolated evaluation draft-to-suite flow has no acceptance run.
blocker: AVR-14 must supply the approved evaluator, held-out reference suite and promotion rules.
```

**Design.** Allow generation into a draft dataset schema, validate provenance and split separation, then require reviewer promotion before immutable suite publication.

### AI-13 — Model portability and Hugging Face export

```yaml roadmap
id: AI-13
program: local-ai-runtime
priority: P2
status: blocked
arc: make
source: PRD-05
dependencies: []
objective: Model portability and Hugging Face export.
acceptance:
  - An approved base-model adapter exports weights and config with their digests, license and provenance. A standard offline consumer reloads it and reproduces the fixture output.
  - Missing rights, incompatible format or required files return a typed failure without publishing a partial export.
evidence:
  - No authorized model export and reload have been verified.
blocker: Identify a redistributable base revision and an approved adapter artifact and license before export compatibility is verified.
```

**Design.** Use a Hugging Face-compatible artifact manifest and standard adapter serialization. Validate the bundle locally and keep external publication behind explicit authorization.

### AI-14 — Cost-per-successful-task optimization

```yaml roadmap
id: AI-14
program: local-ai-runtime
priority: P0
status: planned
arc: make
source: PRD-05
dependencies: []
objective: Cost-per-successful-task optimization.
design: Join inference spend to independently graded outcomes and use a versioned offline benchmark before updating routing weights.
acceptance:
  - Compare two routing policies on the same workload and budget. Report cost per verified success and show that a cheaper policy with more failures cannot pass the quality floor.
evidence:
  - CI acceptance results
blocker: null
```

### AI-15 — Native CPU kernels (ik_llama.cpp techniques ported into bfi)

```yaml roadmap
id: AI-15
program: local-ai-runtime
priority: P1
status: in-progress
arc: run
source: user-2026-12-22
dependencies: []
objective: Make bfi's native CPU decode and prefill competitive with ik_llama.cpp by porting its techniques (not its code) into builderforce-inference.
acceptance:
  - Compare prompt reading and generation on the same quiet CPU with identical thread counts, exact prompt lengths and speculative decoding disabled. Measure speculative decoding separately on Qwen3 4B.
  - Check the original December 23 kernel targets on current hardware, including Q1_0 bandwidth relative to Q4_K, repacking cost, single-token attention against 25dfd57, logits copying and ARM without dot-product instructions.
  - Recheck the q8_0 KV cache against the greedy quality floor and measure f16 widening on x86.
  - Require separate measurements on a real workload before drawing conclusions about end-to-end speed.
evidence:
  - The December 23 builds measured about 3 GB/s for Q1_0 against 19 GB/s for Q4_K and scored 5/20 with the q8_0 KV cache. See builderforce-inference docs/bench/cpu-kernels-phase3-2026-12-23.md, cpu-decode-2026-12-23.md and workload-agent-loop-2026-12-23.md.
  - Run 52046840864 measured the December 26 release on x64 and ARM64. INF-G026 tracks the remaining checks.
```

**Design.** Kernels are selected once per process into a table of function pointers per SIMD level (data, not branches). The scalar code stays the reference that every SIMD path is tested against. Speed claims are reported only as measured bench-kernel before → after numbers.

#### CPU comparison for the December 30 release

[Full results](../bench/bfi-2026-12-30.md) separate exact prompt counts from fixed-token generation, load time and peak memory. The [release](https://github.com/SeanHogg/builderforce-inference/actions/runs/52718575125) keeps the existing CPU buffer strategy. [Releasing attention rows earlier](https://github.com/SeanHogg/builderforce-inference/actions/runs/52717203295) preserved prompt logits in 112 observations but slowed 1.7B on both CPUs.

The [Radeon experiment](https://github.com/SeanHogg/builderforce-inference/blob/42bd52ed0b4d52a4416700a4137ebf23a18ddb3e/docs/bench/windows-gpu-prefill-2026-12-30.md) completed the 122-token 4B control after limiting submissions to eight tokens. Sharing packed weights reduced median time to first text on all three sizes in local trials. Median 4B decode fell from 1.21 to 1.18 tokens/s, so automatic selection stays on CPU.

#### CPU comparison for the December 29 release

[Seven interleaved rounds](https://github.com/SeanHogg/builderforce-inference/actions/runs/52460420500) compared BFI d5184d39 with 194ced52, llama.cpp b13628 and ik_llama.cpp 4b410dc. Each pair below gives median prompt reading / fixed-token decode in tokens per second. The December 29 build read 513 tokens with the 512 setting. The references read 512. The fixed-token comparison used 128 decode steps from an empty cache without speculation. Compare within each job only. Overlapping ranges do not establish a win.

**AMD EPYC 9V45 96-Core Processor, 2 threads**

| Model | BFI Dec 26 | BFI Dec 29 | llama.cpp official | llama.cpp source | ik_llama.cpp |
|---|---:|---:|---:|---:|---:|
| Qwen3-0.6B-Q4\_K\_M | 822.84 / 103.88 | 827.47 / 104.85 | 463.40 / 84.84 | 465.24 / 88.02 | 844.48 / 93.43 |
| Qwen3-0.6B-Q8\_0 | 898.40 / 70.52 | 906.62 / 70.49 | 312.42 / 58.34 | 314.29 / 58.36 | 893.60 / 65.06 |
| Qwen3-1.7B-Q4\_K\_M | 336.26 / 40.29 | 334.66 / 40.03 | 168.98 / 35.90 | 181.32 / 37.60 | 342.18 / 38.52 |
| Qwen3-4B-Q4\_K\_M | 134.62 / 18.29 | 133.84 / 17.38 | 64.62 / 16.41 | 69.64 / 17.42 | 135.72 / 17.28 |
| Bonsai-1.7B-Q1\_0 | 390.57 / 61.24 | 385.50 / 60.43 | 63.20 / 40.53 | 62.50 / 39.91 | 103.30 / 57.35 |

At the 512 setting, Qwen3 0.6B Q4\_K\_M median load time went from 270 to 246 ms and median peak process memory from 834 to 813 MiB.

**Neoverse-N2, 4 threads**

| Model | BFI Dec 26 | BFI Dec 29 | llama.cpp official | llama.cpp source | ik_llama.cpp |
|---|---:|---:|---:|---:|---:|
| Qwen3-0.6B-Q4\_K\_M | 458.52 / 106.75 | 463.32 / 110.18 | 143.85 / 80.57 | 138.93 / 79.90 | 296.34 / 61.75 |
| Qwen3-0.6B-Q8\_0 | 465.50 / 95.17 | 470.22 / 95.35 | 168.58 / 81.42 | 160.21 / 79.63 | 320.80 / 79.35 |
| Qwen3-1.7B-Q4\_K\_M | 192.57 / 44.22 | 191.21 / 45.56 | 78.83 / 34.29 | 77.54 / 34.44 | 115.60 / 24.31 |
| Qwen3-4B-Q4\_K\_M | 74.10 / 20.47 | 73.80 / 20.46 | 30.56 / 16.66 | 30.17 / 16.44 | 44.86 / 10.94 |
| Bonsai-1.7B-Q1\_0 | 201.52 / 45.96 | 200.93 / 46.06 | 101.40 / 35.38 | 91.98 / 34.63 | 78.50 / 31.82 |

At the 512 setting, Qwen3 0.6B Q4\_K\_M median load time went from 251 to 218 ms and median peak process memory from 833 to 811 MiB.

**Exactly 512 prompt tokens.** [The prompt-only comparison](https://github.com/SeanHogg/builderforce-inference/actions/runs/52455988771) used seven clean rounds per model and engine with each engine’s own synthetic input. On the EPYC 7763 with two threads, BFI and official llama.cpp measured 83.81 and 62.95 tokens/s on Qwen3 1.7B Q4_K_M and 32.65 and 24.32 on 4B. For 0.6B Q8_0, BFI measured 130.04 against 138.08 for official llama.cpp and 182.43 for ik_llama.cpp. On Neoverse N2 with four threads, BFI and official llama.cpp measured 191.81 and 77.97 on 1.7B and 74.26 and 30.59 on 4B. The ranges were separate in those comparisons. These measurements do not establish a general generation multiplier.

#### CPU comparison for the December 26 release

[Run 52046840864](https://github.com/SeanHogg/builderforce-inference/actions/runs/52046840864) compared bfi `194ced52`, official and source builds of llama.cpp b13628 and ik_llama.cpp `4b410dc` without speculative decoding. Each job retained all 210 main samples across six builds, five models and seven interleaved rounds. With `--pp 512`, bfi read **513 tokens** on every model. The references read **512**.

Each cell gives bfi median tokens/s for **prompt reading / generation / fixed-token decode**. Generation includes greedy sampling. The last measure uses 128 fixed-token steps from an empty cache, matching the llama-bench method.

| Model | Xeon 6975P-C, x64, 2 threads | Neoverse N2, ARM64, 4 threads |
|---|---:|---:|
| Qwen3 0.6B Q4_K_M | 554.44 / 65.14 / 65.77 | 463.31 / 107.75 / 107.16 |
| Qwen3 0.6B Q8_0 | 623.97 / 49.69 / 49.64 | 472.90 / 97.11 / 96.70 |
| Qwen3 1.7B Q4_K_M | 251.46 / 25.03 / 25.21 | 190.23 / 44.61 / 44.62 |
| Qwen3 4B Q4_K_M | 103.50 / 11.26 / 11.28 | 74.00 / 20.19 / 20.19 |
| Bonsai 1.7B Q1_0 | 332.99 / 51.32 / 51.53 | 200.65 / 45.75 / 45.97 |

On the Xeon, Qwen3 0.6B Q8_0 fixed-token decode overlapped both llama.cpp builds. The ranges in tokens/s were 48.24–50.44 for bfi, 45.78–48.55 for the official build and 44.48–49.23 for the source build.

In the separate 2,048-token setting on that Xeon, ik_llama.cpp read prompts faster on Qwen3 0.6B. For Q4_K_M its range was 338.9–345.1 tokens/s against bfi’s 311.4–319.6. For Q8_0 it was 379.5–386.0 against 328.4–346.5. The older bfi baseline `cd67a87` lacked `--metrics-json`, so only its length sweep is missing.

**Exactly 512 prompt tokens.** [Run 52056710316](https://github.com/SeanHogg/builderforce-inference/actions/runs/52056710316) measured prompt reading alone with each engine’s own synthetic input. Both jobs retained 140 of 140 samples. The x64 runner was a Xeon Platinum 8573C with two threads. On Qwen3 1.7B Q4_K_M, bfi recorded a median of 162.46 tokens/s (160.25–164.35) against ik_llama.cpp’s 168.78 (168.44–170.01). On the four-thread Neoverse N2 the same model measured 194.97 (191.58–197.45) and 115.83 (114.84–116.49), respectively. The 6975P-C generation timings above belong to the earlier run.

**Separate Node addon experiments.** Both used Bonsai 1.7B Q1_0, two CPU threads, a 125-token prompt and five alternating pairs without prefix reuse or speculative decoding. Neither change was in `194ced52`.

- [Run 52051926275](https://github.com/SeanHogg/builderforce-inference/actions/runs/52051926275) tested `af60334` on a Xeon 6975P-C with 32 output tokens. Skipping 31 unused output projections reduced median time to first text from 4,240 to 4,134 ms. The timing ranges were separate and decode rates overlapped.
- [Run 52052750382](https://github.com/SeanHogg/builderforce-inference/actions/runs/52052750382) tested `fd7ceb3` against `af60334` on an EPYC 9V74 with 64 output tokens. Both builds forced the AVX2 Q1 kernel. Median decode rose from 26.09 (25.73–26.70) to 28.66 (28.57–28.84) tokens/s. Median time to first text went from 4,099.50 to 4,108.76 ms with overlapping ranges. Normal CPU dispatch remains a separate check.

### AI-16 — Ship Synapse and bfi to users

```yaml roadmap
id: AI-16
program: local-ai-runtime
priority: P1
status: in-progress
arc: run
source: user-2026-12-23
dependencies:
  - AI-15
objective: Anyone can download Synapse, the desktop app, pick an AI project type and run a model fitted to their machine offline and unmetered; developers can also install the bfi CLI and server on its own. Synapse is the primary channel, the CLI the secondary one.
acceptance:
  - Installers are signed and notarized (COM-G038) and Synapse updates itself (COM-G039).
  - `@seanhogg/bfi-node` and `@seanhogg/bfi-web` are on npm (COM-G040); the extension is on Open VSX (REL-G013).
  - bfi loads at least the Llama, Gemma, Mistral and Phi GGUF families besides qwen3/qwen35 (COM-G042), each with a greedy-equivalence test against llama.cpp output.
evidence:
  - 2026-12-23: tags `bfi-v2026.12.23` and `synapse-v2026.12.23` pushed at builderforce-inference d238ad6 after a passing Synapse verify run (51481381671) and Release dry run (51482412122).
  - 2026-12-24: both releases public, downloads live, launch post and release note live, macOS bf-teach-helper shipping (INF-G024); see DONE.md.
```

#### Engine 2026.12.26

The [CLI release](https://github.com/SeanHogg/builderforce-inference/releases/tag/bfi-v2026.12.26) and npm packages `@seanhogg/bfi-node` and `@seanhogg/bfi-web` came from engine commit `194ced52`. [Windows and Linux checks](https://github.com/SeanHogg/builderforce-inference/actions/runs/52046626863) verified the public downloads. App commit `1dfc5191` adopted those builds.

[Release probe 52047687293](https://github.com/SeanHogg/builderforce-inference/actions/runs/52047687293) passed with the Linux x64 CLI, Node addons for Windows x64, Linux x64, macOS x64 and macOS ARM64, and both single-threaded and threaded WebAssembly. The seven fixtures were `Qwen3-0.6B-Q8_0`, `Qwen3.5-0.8B-Q8_0`, `SmolLM2-135M-Instruct-Q8_0`, `gemma-3-270m-it-Q8_0`, `Phi-3-mini-4k-instruct-q4`, `Bonsai-1.7B-Q1_0` and `Ternary-Bonsai-2-2B-PTQ1_0`.

The [Marketplace job](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049412109/job/160943434264) published editor extension 2026.11.337. Open VSX accepted the submission. Its public download was still pending at the time of the run. The API and editor now recognize all five CPU families. Before downloading a named tenant model, the editor checks the installed engine’s supported families, including the base family for adapters. Older engines without family lists retain the Qwen3-only fallback. OWN-G031 tracks the remaining checks in packaged apps, including Synapse, the desktop app.

The Node addon and browser share a CPU loader for Mamba-1, Qwen3, Qwen3.5 and Bonsai 2 (`qwen35`), Llama and Mistral (`llama`), Gemma 3 and Phi-3. Since 2026.12.33 the Node addon also loads the mixture-of-experts families `qwen3moe` and `glm4moe` on the CPU, with experts read from disk when they do not fit in memory. WebGPU remains limited to `qwen3`. The CPU engine accepts compatible LoRA adapters for Qwen3, Qwen3.5, Llama, Gemma 3 and Phi-3. The server returns HTTP 422 when it rejects an adapter. The candidate passed the [family checks](https://github.com/SeanHogg/builderforce-inference/actions/runs/51994156488) and [LoRA checks](https://github.com/SeanHogg/builderforce-inference/actions/runs/51994160132). COM-G042 tracks remaining adapter cases.

The engine's `scripts/family-check.mjs` compares greedy answers from the Node addon and Chrome with `bfi serve`. Native parity against llama.cpp is a separate check. [Run 51971038960](https://github.com/SeanHogg/builderforce-inference/actions/runs/51971038960) also probed whether the template put the offered tool's name and description in the prompt. These results apply to the files and prompts tested.

| Template probe | Fixtures |
|---|---|
| Rendered the offered tool | Qwen3, Qwen3.5, Bonsai 2 |
| Tool absent in the probes | `llama`, `llama-spm`, `gemma3`, `phi3` |
| No chat template in the file | `llama-mistral` |

**Chat behaviour.** Accepted conversations render unchanged. When the template explicitly refuses a conversation, the engine folds turns once, preserves text order and tool calls, and retries within the original limits. A successful retry adds `prompt_folded: true` beside `usage`. A second refusal returns HTTP 400 `prompt_refused` with the first reason.

#### Search quality and index migration

[Qwen3-Embedding parity](https://github.com/SeanHogg/builderforce-inference/actions/runs/51986781574) covered 28 texts with the 0.6B Q8_0 model. Against llama.cpp, minimum cosine was 0.999251 and mean cosine was 0.999638. The distance from the float reference was 1.01 times llama.cpp’s distance, or 1.06 excluding the empty text. The Node addon matched the native engine at a minimum cosine of 1.000000. The browser reached 0.999366, below the 0.9999 sharing threshold. Keep native `r3` and browser `r3-web` indexes separate.

[Retrieval checks](https://github.com/SeanHogg/builderforce-inference/actions/runs/51988788604) covered 1,172 chunks and 300 questions. Keyword search placed the expected answer in the first ten results for 232 questions. With plain vector queries, bfi and llama.cpp each did so for 263 questions. With a query instruction, the counts were 266 for bfi and 265 for llama.cpp. OWN-G040 tracks validation on new questions.

A separate input-length scan (`cut.md`) found that 4 of 6,624 chunks exceeded the 1,024-token limit including the end token.

[The Bonsai check](https://github.com/SeanHogg/builderforce-inference/actions/runs/51986434660) compared 28 texts against `6205b6c`. The minimum cosine was 0.99990944 on x64 and 0.99985919 on ARM64. Both needed 0.9999 to retain `r2`. Memory 2026.10.114 separates native `r4` and browser `r4-web`. Rebuild from text, preserve the old store for rollback and use text search until replacement vectors match the engine. Keep the native addon’s 1,024-token Bonsai index separate from hosts using the model context limit.

**Native search default in the next app release.** The editor extension and the on-prem agent’s local provider now select Qwen3-Embedding 0.6B Q8_0 first. The browser keeps Bonsai and the API keeps its hosted provider. A user-supplied GGUF keeps its own file identity and the general embedding recipe. This change is separate from the 2026.11.337 extension release.

The native hosts check `embeddingModels["qwen3-embedding-0.6b"]` for revision `r3` before offering or starting a download. The catalogue pins the 639,150,592-byte GGUF to a repository revision and SHA-256 digest. The editor extension asks once per session. The agent can attempt one download per process unless `BUILDERFORCE_EMBED_MODEL_DOWNLOAD=0`. A missing or refused local model leaves text search available and logs the reason.

The native index rebuilds from the latest available Bonsai text in a separate Qwen store. It preserves the older store for rollback and never relabels Bonsai vectors. Verify the packaged clients on a cold start, with an interrupted rebuild and after rollback. Check the file size, digest and `cut_tokens` on the released hosts at the shared 1,024-token limit including the end token (OWN-G052 and OWN-G053).

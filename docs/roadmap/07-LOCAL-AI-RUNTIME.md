# AI — Local AI Runtime

**Priority: P1.** Reduce external inference dependency. The local runtime serves autonomous execution; its objective is the cost of completing verified work, not an independent research programme.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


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
  - A quiet-machine re-run of the three-engine comparison (bfi, llama.cpp b13628, ik_llama.cpp 4b410dc), pp512 and tg128 on Qwen3-0.6B Q4_K_M, Q8_0 and Bonsai-1.7B Q1_0, plus the physical-core thread default and spec-decode on Qwen3-4B. Every run so far was on a machine loaded at 8–100 % by other sessions.
  - Decode parity confirmed on that quiet machine. In loaded interleaved rounds, bfi's tg128 median is at or above both engines on all three models (Q4_K_M 18.5, Q8_0 12.2, Bonsai 11.1 tok/s), but the references ran far below their own quiet baselines.
  - Prefill (pp512) reaches parity with ik_llama.cpp. Q4_K_M is at about 86 % of llama.cpp and 96 % of ik; Q8_0 matches llama.cpp but is about 54 % of ik. The remaining gap is mostly outside the matmuls (attention, rope, norms, element-wise).
  - A load-time row-interleaved repack is decided on measured data: the per-call repack is at most 17–27 % of a pp512 call (an upper bound under load). Isolate it on a quiet machine first.
  - Q1_0 matmul at one token reaches K-quant bandwidth (about 3 GB/s today against about 19 GB/s for Q4_K). This is Bonsai's decode gap.
  - KV cache follow-ups:
    - q8_0 KV passes the greedy floor (5/20 today, as llama.cpp's q8_0 cache does); a per-head f32 scale or Q8_1-style sums may recover it.
    - f16 KV gets an F16C widening path on x86.
  - `Engine::masked` stops copying the logits once per token.
  - In-model `attention_cached` at one token is no slower than 25dfd57. It is about 1.7 % slower in 16–18 of 45 rounds, inside the identical-code spread; the forward pass is not slower (24/45, median 0.996).
  - The NEON `vmull` table (ARM without dotprod) is timed on hardware without dotprod. The CI ARM runner has dotprod, so only the sdot table was measured.
  - A workload-level advantage over both engines is shown, or the claim is dropped. Today bfi does not have one: llama.cpp and ik_llama.cpp have prefix reuse and speculative decoding too, and are faster in absolute terms.
evidence:
  - Phases 1, 2 and 3 shipped; see DONE.md. The measurements are in builderforce-inference `docs/bench/cpu-kernels-phase3-2026-12-23.md`, `cpu-decode-2026-12-23.md` and `workload-agent-loop-2026-12-23.md`.
```

**Design.** Kernels are selected once per process into a table of function pointers per SIMD level (data, not branches). The scalar code stays the reference that every SIMD path is tested against. Speed claims are reported only as measured bench-kernel before → after numbers.

**Next comparison.** Evaluate the combined CPU changes after the kernel checks. Compare bfi, llama.cpp and ik_llama.cpp in the same CI job, with speculative decoding off. Keep 512-token prompts for the 1.7B and 4B models. Report CPU, thread count, prompt reading and generation together. Require separate min–max ranges for a speed claim. Earlier measurements above describe the December 23 builds.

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

The Node addon and browser share a CPU loader for Qwen3, Qwen3.5 and Bonsai 2 (`qwen35`), Llama and Mistral (`llama`), Gemma 3 and Phi-3. WebGPU remains limited to `qwen3`. The CPU engine accepts compatible LoRA adapters for Qwen3, Qwen3.5, Llama, Gemma 3 and Phi-3. The server returns HTTP 422 when it rejects an adapter. The candidate passed the [family checks](https://github.com/SeanHogg/builderforce-inference/actions/runs/51994156488) and [LoRA checks](https://github.com/SeanHogg/builderforce-inference/actions/runs/51994160132). COM-G042 tracks remaining adapter cases.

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

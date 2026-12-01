# AI — Local AI Runtime

**Priority: P1.** Reduce external inference dependency. The local runtime serves autonomous execution; its objective is the cost of completing verified work, not an independent research programme.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Routing tiers

Tier 0 deterministic tools (search, AST, rules, cached results) → Tier 1 local models (extraction, routine edits, summaries) → Tier 2 frontier models (complex reasoning, review, escalation). Verification and outcome scoring decide future routing.

Training proprietary models must not delay reliable autonomous execution.


## Entries

### AI-01 — Real browser WebGPU inference acceptance

```yaml roadmap
id: AI-01
program: local-ai-runtime
priority: P0
status: done
arc: make
source: PRD-05
dependencies: []
objective: Real browser WebGPU inference acceptance.
acceptance:
  - A supported Chromium profile acquires a real WebGPU adapter and streams an answer from pinned local model weights with inference networking disabled after download.
  - Capture adapter, model digest, time to first token, throughput and peak resident memory in the run artifact. A browser without WebGPU receives the documented CPU option or a capability error.
evidence:
  - Chromium 156 on AMD RDNA-2 streamed eight chunks offline from digest-verified Bonsai weights. The no-GPU control returned webgpu_unavailable and offered CPU. Timing, memory, protocol and model revision are in docs/roadmap/evidence/ai-01-webgpu-2026-11-30.json.
blocker: null
```

**Design.** Drive the production browser engine via a browser harness with existing local model setup. Assert device selection and instrument lifecycle stages separately from download.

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

### AI-08 — Prefix and semantic caching

```yaml roadmap
id: AI-08
program: local-ai-runtime
priority: P1
status: done
arc: make
source: PRD-05
dependencies: []
objective: Prefix and semantic caching.
acceptance:
  - The gateway marks the stable prompt prefix on supported providers and respects caller-managed cache markers. It keeps per-turn context out of that prefix.
  - An eligible paraphrase is served before model dispatch and reported as a response-cache hit. Requests with a different tenant, principal, project, authorization role, model tier, embedding revision, stable instruction prefix or knowledge revision cannot reuse the hit.
  - Misses and stale entries continue through normal inference and accounting. Both semantic and exact cache records carry expiry.
evidence:
  - The gateway semantic cache, semantic chat cache, prompt caching, and proxy completion cache suites passed 44 tests in 4 files. Coverage includes stable prefix placement, scoped and fresh semantic hits before dispatch, expiration and fallback.
blocker: null
```

**Design.** Keep a provider-owned exact prefix key and a scoped semantic lookup in the existing cache layer. Tie semantic hits to model, policy and context revision and track hit quality.

### AI-09 — Context compression

```yaml roadmap
id: AI-09
program: local-ai-runtime
priority: P1
status: done
arc: make
source: PRD-05
dependencies: []
objective: Context compression.
acceptance:
  - A long task fits its context budget after compression while preserving quoted requirements, evidence pointers and unresolved blockers on a held-out fixture.
  - A compression failure preserves the original transcript and returns a typed budget outcome where the request still exceeds limits.
evidence:
  - All 86 shared compaction tests in 10 files passed. A held-out 20-round investigation fit a 2,000-token budget with the quoted brief, evidence reference and pending approval intact. An oversized protected request returned the original rows and a typed budget outcome through the shared hook.
blocker: null
```

**Design.** Reuse the existing context compaction pipeline with durable source references, token counts and explicit protected facts. Validate the compressed transcript before replacement.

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

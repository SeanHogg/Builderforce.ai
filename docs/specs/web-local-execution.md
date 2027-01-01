# BuilderForce Web | Local model execution by default

Implementation started • 1 January 2027 • Make and Platform • Companion to [Own Model](own-model.md) and the [shared pipeline](pipeline-bench.md)

## Implementation status

The [routing benchmark](../bench/world-routing-2027-01-01.md) records timing, quality and complexity against the starting revision. The no-regression gate remains open.

### VS Code and Agent World

Both surfaces use the [shared warmup coordinator](../../packages/brain-embedded/src/pageEngines/prewarm.ts) and [Free handoff](../../packages/brain-embedded/src/freeAutoStream.ts). Keep model selection, workload fit, output validation and retry rules in the shared runtime. The editor supplies its own settings, workspace identity, authenticated transport and model cache.

On composer focus the editor gives its native worker first access to cached Bonsai 1.7B Q1_0. Auto skips speculative loading when more than one pack qualifies. An explicit Bonsai selection removes the ambiguity. WebGPU in the webview requires an explicit release from the host. Warmup never downloads weights or includes user input. Count remaining cold startup time against latency when the user submits immediately.

For signed-in Hybrid Auto with local-first enabled, the application setting `builderforce.localModels.freeOnlyFallback` opts into a single eligible text handoff. It defaults to off. Local only, explicit picks and BYO retain their own routing. The Free route checks permission again before sending and requires confirmation of free-only funding. A deployment without that endpoint must fail closed. Disabling this option restores the existing Hybrid policy. Choose Local only to prohibit remote inference.

Measure an installed build with [the worker benchmark](../../clients/vscode/scripts/bench-bfi-worker.mjs). Record cold, prewarm, first content and complete answer separately. The [installed VS Code results](../bench/vsix-bfi-2027-01-01.md) cover worker execution only. End-to-end measurements must also include dispatch, context assembly, tools and rendering.

### Browser execution

Agent World owns the information and components the agent works with. Its existing request builder retains its internal filename and protocol identifiers for compatibility. [World run routing](../../frontend/src/lib/brain/worldRunStream.ts) binds gateway permission at request construction and checks for revocation between calls. A device-only model step rejects strict remote picks, account pools and local HTTP servers. This guard covers the bound stream. Independent children, auxiliary calls, tool network access and workspace synchronization still need separate verification.

The production [browser worker transport](../../frontend/src/lib/browserRuntime/transport.ts) uses the shared model stream for prose and code proposals. Unassigned work leaves model selection open to local routing.

**Implemented scope.** In a signed-in Agent World project with Hybrid explicitly selected and the model set to Auto, expand the [routing control](../../frontend/src/components/creation-canvas/WorldAutoRouting.tsx). Choose This device or allow Free fallback. The browser remembers the choice per tenant, user and project. With Free enabled, workload fit, local availability and pre-output failure determine handoff. The [Free stream](../../frontend/src/lib/brain/worldFreeStream.ts) sends the model request to `POST /llm/v1/free/chat/completions` and requires the `x-builderforce-funding: free-only` response header. Missing support, quota exhaustion or denied consent must never trigger paid retry. Existing Hybrid without a project override retains its original funding policy. The rest of this document describes the target rollout.

Keep Bonsai as the browser control pending qualification. The [WebContainers measurements](../bench/world-bfi-local.md) show that the tested Qwen pack cannot run on the tested AMD WebGPU backend. See the [integration checks](../bench/world-free-routing-2027-01-01.md) for Synapse, regression evidence and remaining release gates.

## Decision

Make **Auto · Device first + BuilderForce Free** the recommended Web experience. Execute routine work locally and automatically offload difficult requests to BuilderForce Free when authorized. Before enabling automatic escalation, explain what may leave the device and obtain a remembered workspace choice. Until enabled, ask at the first escalation. Keep **This device only** available with a hard zero-remote guarantee. No automatic route may spend credits, use connected provider accounts or start a paid run.

**Build a BuilderForce evaluation suite and release profile first.** Benchmark existing weights through the production pipeline. Train a small BuilderForce variant only if repeated failures survive prompt and tool improvements. Defer pretraining from scratch. The largest immediate risk is feeding a laptop model the full agent request and expecting it to use dozens of tools reliably.

Target **10× faster local execution** on the selected default pack. Track local completion rate, Free escalation rate, end-to-end success and device coverage separately. A refusal counts against coverage. A deterministic answer with no model counts separately. Never count a cloud result as a local success or speedup.

## What the user experiences

1. A guest or member opens Agent World. The composer shows Auto, whether Free escalation is authorized and the workspace's sync state separately. Offer This device only alongside Auto. The user can type immediately. A deterministic action can finish without installing weights. Keep unsent text and attachments local during setup.
2. On the first model task, probe the worker, available backends, storage and cached files. Recommend one fitting pack with download size, estimated working memory, supported tasks and expected backend. Offer install, import from disk, manage space or cancel. Explain what a download contacts. Never put the prompt in the download request.
3. Show transfer, verification, loading and a short local readiness check. Resume an interrupted transfer only against the same immutable file. Cancel leaves the draft intact. Once ready, continue the submitted task once if its session and permissions are still current. Otherwise restore the draft.
4. Show the actual executor, CPU or WebGPU for local calls, progress, Stop and existing approvals. For escalation, show why, what will be sent and the free allowance status. Stream the Free model's result through the same run. Record each change of executor. Distinguish a saved local draft from changes synchronized to a team project.
5. On return, reuse verified weights. A warmed local workspace can run with the network disconnected. If storage was evicted, show the missing file and offer reinstall or import. The existing Agents tab manages packs, updates, rollback and deletion. Deletion unloads the worker and clears associated model caches without deleting projects.

**Example.** On an 8 GB laptop without WebGPU, a guest asks the agent in Agent World to rename a button and change its color. Use the selected node and allowed edit schema. Validate the proposed edit, apply through the existing approval path, read back the node and offer undo. If the user next asks to publish, explain the network requirement and keep the local edit. Never send the conversation to a hosted planner to finish publishing.

## Review of the current implementation

Source snapshot `Builderforce.ai` at `852632695`, sibling `builderforce-inference` at `770b4c1`. The [vendored Web build](../../packages/bfi-web/SOURCE.json) is 2026.12.35 at `a094dd95` for both binaries. Qualify that exact build. Sibling HEAD alone cannot establish what users run.

| Area | Current implementation | Change needed |
|---|---|---|
| Unified agent | [Conversation launch](../../packages/brain-embedded/src/launchConversationRun.ts) and [Agent World](../../frontend/src/lib/creationCanvasAi.ts) converge on `startRun`. Agent World supplies tools, persistence and delivery steps. [Agent Flow](../../frontend/src/lib/agentFlow/webAgentFlowTurn.ts) coordinates children and reviewer choices. | Keep one driver, event stream, tool dispatcher, approval system and stop lifecycle. Carry the execution constraint through continuation, repair, review and child requests. |
| Web routing | [Runtime](../../frontend/src/lib/brain/runtime.ts) loads [the Web stream](../../frontend/src/lib/brain/localFirst.ts) lazily. [Host stream](../../packages/brain-embedded/src/hostModelStream.ts) skips cloud construction in Local only and can strip off-device picks. Its Web fetch wrapper passes unrecognized requests to the host transport. | Bind the allowed execution locations before prompt assembly. Enforce them again at dispatch. Surface conflicting strict pins. Restrict transport to verified in-page routes. |
| Defaults | [Shared policy](../../packages/local-first/src/inferenceMode.ts) defaults to Hybrid. An undecided guest loses gateway and connected grants, while [Web platform mode](../../frontend/src/lib/localFirst/webInferenceMode.ts) reports Local only for that guest. Local only locks sync, external tools and model downloads too. | Give the picker, request gate and stream one resolved Web default. Keep explicit privacy settings intact. Do not change defaults for VSIX, Rovr or native hosts. |
| Browser queue | [Worker turn](../../frontend/src/lib/browserRuntime/workerRun.ts) uses the shared driver. [Runner](../../frontend/src/lib/browserRuntime/runner.ts) uses prose when tools are absent or unsupported. [Transport](../../frontend/src/lib/browserRuntime/transport.ts) has a direct gateway completion alongside its shared stream. Claim and report are server operations. | Route prose through the same constrained stream. Reject unsupported required tools. Disable queue polling in strict Local only. Treat a connected queue as connected even when its model runs here. |
| BFI Web | [Page engines](../../frontend/src/lib/brain/localFirst.ts) start a [dedicated worker](../../frontend/src/lib/brain/bfi.worker.ts). Rust `crates/bfi-web` wraps shared `bfi-engine`. [Bindings](../../packages/bfi-web/bfi_web.d.ts) expose streamed loading, adapter merge, prefix cache, tool calls and cancellation. [Backend advisor](../../packages/brain-embedded/src/pageEngines/bfiBackendAdvisor.ts) already compares fitting backends. | Reuse these ports. Verify each artifact on each backend. Track actual backend, memory pressure and end-to-end latency. Avoid a second scheduler or inference server. |
| Browser CPU | [Middleware](../../frontend/src/middleware.ts) isolates board documents on Create and Media. Soft navigation may retain a non-isolated document. The worker also ships a single-thread build. | Probe actual isolation and worker startup. Test ordinary chat, direct board loads and soft navigation separately. Audit preview, login, embeds and assets before broadening isolation. |
| Training | [Executor registry](../../packages/model-artifact/src/training.ts) enables browser Evermind training and notebook jobs. BFI local training is disabled. [Model Studio](../../packages/model-studio/README.md) compares base and adapter. | Add a Web deployment target, export validation and browser qualification. A finished training job alone cannot activate a model. |

The [seven-surface replay](../bench/pipeline-20261231-ca621ebf/seven-surfaces.md) records **21,217 prompt tokens per turn across four turns** for plan-only on the historical board and browser worker fixtures, with 99% recorded cache reads. This is a stress fixture. It cannot predict a cold browser's cache hits or speed. The [native CPU benchmark](../bench/bfi-2026-12-30.md) supplies artifact sizes and server CPU comparisons. Neither establishes laptop task quality or WebGPU throughput.

## Complexity routing and Free API contract

Use the existing workload profile, model fit, local-success predictor and host stream. Add a shared decision before expensive prefill and at verified step boundaries. The classifier itself must run locally. Do not send a prompt to the cloud to decide if it belongs there.

1. **Resolve permission first.** Strict device mode, offline operation, tenant policy, sensitive material without a safe subset and explicit local pins forbid offload. Auto authorization is separate from sync and account login. A grant covers only eligible calls in this workspace. A new grant after submission requires explicit continuation with a fresh policy snapshot.
2. **Predict fit.** After bounded retrieval, compare rendered tokens plus output reserve with the actual window, required modalities and tools with the qualified pack, and estimated latency with the task budget. Estimate time from remaining load, uncached input divided by measured prefill rate, expected output divided by decode rate and likely tool rounds. Prefer local for unknown predictors when the task fits. Do not infer difficulty from message length alone.
3. **Route.** Use deterministic actions first. For Auto, escalate before local generation when a required capability is absent, essential context cannot fit, or a calibrated local success estimate falls below 80% or expected duration exceeds 15 s for chat or 60 s for edits. These are initial tuning values. Calibrate by device and task on held-out traces. An uninstalled pack gets setup first. If the cloud cannot solve the missing capability either, ask for clarification or decline.
4. **Recover once.** After one local repair fails schema validation, verification fails again or a step stalls, allow one handoff per work unit. Include only the task, necessary redacted excerpts, relevant schemas and verified receipts. Exclude credentials, unrelated history and private memory. Preserve the run ID and cancellation. Never replay committed mutations or blend partial answers. Mark partial text superseded. Keep tool execution, approval and verification in the browser. Route the next independent request locally again.
5. **Enforce Free on the server.** Extend the existing chat completion contract with a proposed server-enforced free-only funding constraint. [Free-first ranking](../../api/src/application/llm/freeTier.ts) can include allowance vendors, tenant accounts and metered fallbacks. Restrict candidates and every retry to BuilderForce-funded, zero-user-charge models within reserved free quota. Reject incompatible pins, paid twins, direct providers and BYO. Verify guest/session eligibility, reserve quota atomically by idempotency key, account actual usage once, release unused reservations and return served model, funding receipt and remaining allowance. Never retry on an older gateway that ignores the constraint.
6. **Fail closed.** For revoked consent, no quota, 429, timeout, offline or no capable free model, retain progress and offer a narrower local task or retry later. Do not bounce between engines. Log reason, estimated versus actual time, outcome, quota and provider class without prompt content. Track unnecessary escalations and local failures on a paired synthetic set.

Example escalation test: ask for a cross-file change requiring more essential evidence than the laptop window can hold. With a grant, expect exactly one Free handoff before local decode, local application of the proposed patch and a WebContainers test run. Without a grant expect a disclosure and no request. Under strict mode expect local decomposition or a bounded refusal.

## Execution contract

Use two independent decisions. The first constrains every model invocation. The second controls workspace I/O. Expose their consequences together at the composer.

| User choice | Allowed model execution | Workspace behavior |
|---|---|---|
| Auto with authorized Free escalation | Local first, BuilderForce Free only for eligible handoffs | Scoped inference permission. No implicit project sync, publication or provider access. |
| This device, local workspace | In-page engines only, BFI preferred | Existing Local only restrictions. Local journal and local tools. No queue, remote recall, telemetry or sync. |
| This device, connected workspace | Same in-page restriction | Only authorized workspace reads, sync and clearly disclosed connected actions. Synced content leaves the device. Block endpoints that launch server AI. |
| Explicit Hybrid or Specific | Existing routing and funding rules | Existing account and workspace grants. Show that remote inference is possible before submitting. |

**Migration.** Keep a stored explicit Local only selection strict. Honor explicit Hybrid and Specific choices with visible labeling. For unset or corrupt choices, show Auto with local execution until Free is authorized, including after login. Keep authorized project connectivity independent of model selection. Do not silently turn on sync for local work or upload local history on mode change. Where a legacy choice has ambiguous provenance, require fresh confirmation before remote inference. Resolve tenant restrictions first. If the intersection is empty, block with the reason.

**Implementation boundary.** Extend the shared policy resolver with a Web host default and an execution constraint. Keep `chosen` truthful. Derive one effective result for `useWebInferenceMode`, `webPlatformMode`, `webInferencePolicyFor`, platform boot and stream creation. Retain Local only's locked capabilities. For connected workspaces impose the browser restriction independently of connected grants. Never give a browser-constrained run a gateway, direct provider, BYO pool, loopback server or remote executor.

1. Resolve once at submission. Attach the allowed locations, workspace grants, model pin and policy revision to the shared run request. Children inherit an equal or narrower set. On resume, intersect with current grants. Revocation cancels prohibited work. Another tab, login or a wider setting cannot expand a running task.
2. Before collecting context, classify each required capability. Cover planning, generation, embeddings, reranking, summarization, title generation, memory, moderation where required, reviewer, fallback and background jobs. Use a local implementation, a disclosed deterministic equivalent such as lexical search, or return unavailable. Skip optional enhancements visibly in diagnostics. Block missing mandatory checks. Filter tools and validate at execution too, including tools that internally call another model.
3. Resolve the local step of Auto only against verified page engines. An identifier starting with `local/` alone proves nothing about execution location. Reject strict remote pins and unavailable local pins with a repick action. Try another fitting installed local target only before output or side effects commit. The separate Free handoff decision above is the sole path out of this local step. If independent review requires another model and none is eligible, mark it pending. Never present a self-check as independent review.
4. Route the queue's no-tool and unsupported-tool branches through the same policy. A prose response cannot satisfy a required edit. A remote-only dispatch must be declined before claiming when metadata permits, otherwise report a typed incompatibility without sending the task to another model.
5. Record per-call purpose, parent, artifact digest, engine, backend, finish reason and measured timings locally. Reconcile attempted and served calls at settlement. Reject unknown destinations before sending bytes. Suppress predictor federation and remote diagnostics for device runs. Keep prompts, tool payloads and traces out of analytics. Test network behavior independently of these records.

**Failure semantics.** Missing weights, incompatible backend, quota exhaustion, context overflow, lost GPU, worker crash, malformed tool output and policy denial need distinct recovery actions. On GPU loss release allocations, reassess CPU fit and retry once before commit. After commit retain partial output and tool receipts. Resume from the last verified step only on user action. Stop propagates to descendants and the worker, with termination on timeout. Never replay a mutation to recover a stream.

## BFI laptop profile

### Provision and fit

- Extend the [existing store facade](../../frontend/src/lib/brain/localModelStore.ts) and [catalog](../../packages/local-inference/src/catalog.ts). Keep first paint lazy. Use a versioned pack manifest referencing the existing model artifact and file digests, tokenizer/template revision, supported operations, backend qualification, context presets, license, build compatibility and evaluation report. Require immutable pins for every recommended file. The benchmark enforces the tested file digests. The production 1.7B catalog still needs a pin and cache migration tests. The verified 248,302,272-byte file is at revision 210a9e99f79cb184909d49595906526eb2b3dd9a.
- Keep install outside agent execution. A user gesture authorizes only the selected manifest's files from approved origins, bounded by size and time, with redirects checked, no workspace credentials or prompt, and no persistent network grant. Respect administrator download restrictions. Offer offline file import under strict policy. Stage, verify byte counts and digests, smoke-test, then atomically switch the active version. Retain the previous verified version when space permits. Lock concurrent installs across tabs.
- Precache the necessary app shell, worker chunks, WASM variants, tokenizer and local tools for offline reopening. Version these together. Test a reload with network disabled. Until this passes, label only the loaded session as offline-capable. Explain browser storage eviction and site-data deletion.
- Read `support().backends` on the shipped worker. Match actual family, quantization, template, tool support and buffer limits. Use [fit](../../packages/local-inference/src/fit.ts), the existing KV planner and [generated CPU limits](../../packages/local-inference/src/bfiLimits.generated.ts). CPU planning currently caps WASM at 4 GiB and half reported device RAM, budgets 512 MiB for KV and 256 MiB for working space. These limits cannot guarantee a successful allocation.
- Budget peak weight staging, packed tensors, scratch, KV, prefix cache, adapters, Agent World and browser overhead. Count integrated graphics against shared memory. Check largest GPU buffer and storage binding separately. Measure peak during load as well as generation. Unknown RAM gets a conservative trial. Serialize large models and child runs by default. Release idle engines and shrink caches before reducing context or changing models.
- Benchmark CPU single-thread, isolated threaded WASM and integrated WebGPU where available. Use the advisor for ties. Compare time to a valid result, including prefill and tool round trips. Cache local observations by artifact, engine version and backend. Invalidate on changes or repeated failures. Avoid requiring a GPU to install or run.

### Make the shared pipeline fit

Start with a proposed 4,096-token window for constrained hardware. Reserve 768 for generation and 256 for template and estimation margin. Fit the remaining 3,072 into instructions and policy (640), active request and recent state (768), relevant tool schemas (640), and retrieved evidence or tool results (1,024). Rebalance unused portions. Verify the rendered request with the serving tokenizer before dispatch. Try 8,192 only after measured fit. Preserve mandatory policy, exact user constraints and pending approvals. Ask to narrow the task if these cannot fit.

Use existing workload profiling, context packing, window sources and tool selection. Keep the stable prefix first. Load only relevant schemas, request bounded file ranges or selected Agent World components, and retain references to larger results. Keep secrets and tenant data isolated across cache keys and clear them on account changes. Reuse prefix pages only on verified matches. Measure misses as well as hits.

For small models, default to a single sequential actor, short outputs and one validated operation at a time. Parse against the actual schema, reject malformed arguments before execution, allow one bounded repair and stop repeated identical failures. Never coerce malformed arguments to an executable empty object. Verify edits with deterministic readback or tests. Keep long builds, large repositories, image understanding and independent multi-model review unavailable until each passes its own suite. Show the supported subset before submission.

## Should BuilderForce train a Web model?

### Separate the native coding target from the Web default

The sibling repository's `builderforce-inference/docs/bfi-capability-assessment-2026-12-31.md` prioritizes Qwen4-35B-A3B, then GLM-5.3-Flash, for native coding on a 64 GB reference PC. It records Qwen3.8-27B Q8_0 as a header-fit baseline only. The assessment reports no verified coding tasks per hour for any of those candidates. Keep that priority for native engineering. The smallest listed Qwen4 file is 21.9 GB and uses an unsupported quantization. Its 3B active parameters do not describe its storage or residency requirements. None of those three artifacts fits the current Web WASM plan.

For Web, measure **verified local tasks per wall-clock hour** on a fixed queue, including failed attempts, retries, verification and timeouts. Report coding, Agent World edits and chat separately. Exclude remote completions from the local numerator and count escalations against local coverage. Also report end-to-end Auto throughput separately. Pin thinking settings, output limits, model digest, template and hardware. Rank passing packs by verified throughput within the device budget, using download size to break ties.

### Browser candidates

Run a controlled bake-off. File sizes below come from the repository benchmark and exclude runtime memory. Candidate names describe experiments, with no claim of browser compatibility until tested.

| Candidate | Approximate download | Question |
|---|---:|---|
| Bonsai 1.7B Q1_0 | 248 MB | Can the smallest existing catalog option handle the required tool steps? |
| Qwen3 0.6B Q4_K_M | 397 MB | Does a smaller dense model improve CPU latency or structured output? |
| Qwen3 0.6B Q8_0 | 639 MB | Does the higher precision variant improve verified throughput enough to justify the extra download? |
| Bonsai 4B Q1_0 | 572 MB | Does the existing pinned pack improve task success enough to cover decode cost? |
| Qwen3 1.7B Q4_K_M | 1,107 MB | Is this a stronger deployable base for supervised tuning on integrated graphics and CPU? |

Use identical tasks and tool permissions, each model's supported template, fixed generation budgets and recorded seeds. Compare the current request against compact requests on the same weights. Log overflows as failures. Check actual Web backend support before adding experimental GGUFs to the picker. Select the highest verified throughput among qualified packs per device class, breaking ties by download size. If no candidate passes, ship a narrower labeled capability set or keep the rollout gated.

### Own Model path

1. Classify failures into runtime, missing evidence, prompt overflow, tool protocol, reasoning and verification. Fix the first three in software. If tool selection, argument construction, concise planning or stopping remain weak, trial LoRA on the best compatible trainable base. Keep changing facts in knowledge packs. Do not train on unreviewed customer chats.
2. In Model Studio create a Web agent dataset from licensed examples, synthetic fixtures and explicitly contributed, reviewed traces. Include correct tool calls, denied actions, no-tool answers, clarification, recovery and verified final responses. Remove secrets and identifiers. Split by project and task family before augmentation, deduplicate across splits and seal a final unseen set. Record consent, license, dataset digest, split and lineage.
3. Pin original trainable weights and tokenizer. Use the notebook executor for PEFT experiments, with separate consent for any dataset transfer or compute cost. Browser Evermind training remains a separate experiment. A GGUF is a deployment artifact. Do not advertise Qwen training on the user's CPU through BFI. Offer local inference independently of all training services.
4. Compare base, tuned full-precision result and exported quantized candidate. Prefer a merged, requantized GGUF for first release. Also measure base plus adapter if the Web loader accepts the exact pair and the load peak fits. Verify template, stop tokens, tool parsing, digest, redistribution rights and output quality after conversion. Bind the approved artifact to an on-device picker entry through the existing artifact registry. Never let a tenant model identifier imply gateway permission.
5. Promote only if the tuned package meets all device gates and improves held-out end-to-end completion by at least 5 percentage points over its matched quantized base, with a positive lower bound on a paired 95% confidence interval and no regression in mandatory safety cases. Otherwise keep the base. Re-run this comparison for each retrain. Version the release, keep opt-in updates and allow local rollback. Never activate a training result automatically.

Consider distillation only with permitted teacher outputs and a demonstrated quality gap. Revisit training from scratch only if existing architectures fail a measured memory or latency requirement after quantization and tuning, and a prototype demonstrates a credible gain with costed data, compute and BFI kernel support.

## Measuring and delivering 10×

**Interactive latency target.** Show the model's first visible content in under 5,000 ms from submission. For short structured tasks also require a complete valid result in under 5,000 ms. Do not count a loading message, a hidden reasoning token or an invalid partial edit. Report model time, submission-to-visible time, cold starts, preload work and validation separately. The [five-second measurements](../bench/world-bfi-five-seconds.md) cover worker generation. The full Agent World submission target remains open.

Keep **Bonsai 1.7B Q1_0 as the Web control**. No default has qualified. The tested **Qwen3 1.7B Q4_K_M** failed WebGPU loading and strict CPU output checks. Evaluate Bonsai 4B next and reconsider Qwen with a supported quantization and template. Require a verified non-thinking template and validate complete outputs before comparing speed. The [small Qwen3 probe](../bench/web-local-2027-01-01.md) shows why reducing parameter count alone is insufficient. Establish the winning pack's own unoptimized baseline first. Save the exact digest, template, engine and request fixtures. Do not change weights between the baseline and the speedup claim.

**Primary metric.** For each hardware tier divide baseline median elapsed time by optimized median elapsed time on the same fixed mix of successful local tasks, from submission through verified result, including planning, prefill, decode, tool execution and repairs. Require at least 10.0× on each advertised tier and no p95 regression. Freeze tasks and validators before optimization. Run interleaved paired trials on AC power under comparable thermal and background load. Include timeouts and invalid results at the full task deadline in the fixed cohort and publish completion rates. A previously passing task that fails after optimization blocks promotion. Report cold, warmed with fresh prompts, and repeated-prefix results separately. The primary cohort uses warmed weights with fresh prompts.

**Engine control.** Also measure uncached 512-token prefill and fixed 128-token decode, first content token, tokens/s and peak memory on identical inputs. Report engine gains independently from reductions in tokens or calls. No remote execution, answer caches, no-model paths, dropped difficult cases or relaxed validation count toward 10×.

| Experiment in order | Compare and retain only measured wins |
|---|---|
| 1. Instrument | Split queue, load, tokenization, prefill, decode, worker transfers, tool and verification time. Use the dominant measured cost to choose the next experiment. |
| 2. Reduce work | Compact tool schemas and retrieved evidence, cap unnecessary reasoning and output, constrain structured responses and eliminate redundant planner calls. Verify task success after each change. |
| 3. Reuse | Hold one worker and model warm. Compare bounded prefix caching and incremental tool context against cold prefill. Exercise invalidation after edits and account changes. |
| 4. Accelerate | Sweep 1, 2, 4 and 8 WASM threads under isolation and real integrated WebGPU. Record throttling, memory contention and UI impact alongside speed. Profile Rust kernels only after separating host overhead. Trial speculative decoding only if measured acceptance and memory justify it. |
| 5. Decide | Run the combined configuration end to end. Never multiply isolated gains. Publish the achieved ratio and remaining gap. If decode dominates, compare alternate weights in the separate model selection study. |

### WebContainers baseline and Synapse acceptance

1. **WebContainers** provides a reproducible project, commands and independent verifier. Boot the sibling repository's validation harness, seed a disposable app with a failing test and run the test before any model call. Run BFI in the browser worker alongside the container. Pass proposed edits through the real tool host and run the same test in the container. Require a passing exit, correct diff and preview readback. A host worker smoke test alone does not prove inference inside the container process or production tool wiring.
2. **BuilderForce Web** runs the same project through the Agent World composer. Trace the shared run, worker, tools, approvals and final diff. Include one easy local task, one over-budget task with authorized Free execution and a local verification step, an exhausted allowance, offline mode, strict mode, Stop during handoff and a failed local repair. Confirm zero paid attempts from gateway receipts.
3. **Synapse** opens the fixture in an isolated profile with the packaged extension. Repeat through the actual composer, verify the selected model and execution location from run events, launch the WebContainers preview, check the diff and rerun tests. Exercise the same Free handoff and denial cases. Compare routing reasons and outcomes across hosts. Record version mismatches. Native BFI timing is a control only and cannot substitute for browser measurements.

## Acceptance and rollout

These are proposed launch gates. See the [initial WebContainers and Synapse probe](../bench/web-local-2027-01-01.md) for preliminary evidence. Freeze thresholds before the final evaluation and publish failures alongside passes.

| Gate | Evidence required |
|---|---|
| Locality and funding | Strict mode and local Auto steps make zero remote model requests, including failures, auxiliary calls and children. Strict offline runs after setup complete with networking disabled and zero attempted egress. Auto handoffs require consent, an eligible reason and a Free receipt. Race concurrent requests at the quota boundary and verify zero paid, BYO or duplicate charges. |
| Coverage and correctness | At least 200 held-out tasks across chat, local recall, Agent World components, bounded code edits and multi-step tools, at least 40 per group. At least 90% verified completion overall and 85% per advertised group on each supported tier. Count timeouts, refusals and invalid actions as failures. Track first-pass schema validity separately. Zero unauthorized mutations, duplicate writes or fabricated successful edits in the mandatory negative suite. |
| Responsiveness | For 512 input and 128 generated tokens, warm p95 first token at most 8 s on CPU and 4 s on integrated GPU. Median decode at least 5 and 10 tokens/s respectively. Cached cold start to first token at most 30 s p95. Stop acknowledged within 500 ms p95 and no subsequent tool effects. Record full task p50/p95 independently, targeting p95 under 90 s for the example Agent World edit. |
| Stability | No tab crash, out-of-memory termination or silent fallback over 30 consecutive representative turns per configuration. Measure peak process and GPU memory, storage, cache reuse, UI stalls and sustained throughput. Repeat with Agent World open, a competing tab and battery power. Record unavailable counters explicitly. |
| Recovery | Exercise denied downloads, insufficient quota, corrupted files, stale manifests, eviction, disabled WebGPU, isolation loss, GPU reset, worker death, offline reload, cancellation during tools, tenant change, conflicting pins and sign-in mid-run. Verify the draft, tool receipts and policy survive correctly. |

Use physical 8 GB CPU-only or GPU-disabled laptops and 16 GB integrated-GPU laptops. Include Intel and AMD Windows devices and Apple silicon, Chromium and at least one non-Chromium browser. Record OS, browser build, actual adapter, isolation, threads, power state, model digest and engine build. Run at least 30 cold and 30 warm timing samples per supported configuration. Separate download, initialization, prefill, decode and tool time. Extend the existing replay harness with real worker runs and network capture. Keep replay for deterministic pipeline regressions. Publish a support matrix and raw redacted results under `docs/bench`.

### Delivery sequence

| Order | Owner and deliverable | Exit condition |
|---|---|---|
| 1 | Web, agent runtime, gateway and QA trace all model calls, implement Auto and the free-only contract and fix queue prose, strict pins and child inheritance. | Unit matrix for stored modes, session changes and overrides. Strict-mode spies throw on cloud construction. Auto passes network capture and server funding tests. |
| 2 | Web and BFI deliver install/import, verified activation, backend fit, cancellation, recovery and offline assets. | Guest and member complete a real offline turn after reload on CPU and integrated GPU. Attach evidence to roadmap AI-G021 and check OWN-G061 against the Web picker. |
| 3 | Agent runtime and QA add compact context, tool validation and the live device benchmark. | Publish the candidate comparison, 10× paired results and WebContainers, Web and Synapse acceptance traces. Keep rollout gated until the performance and quality targets pass. |
| 4 | Model Studio and BFI qualify a tuned variant only if step 3 justifies it. | Reproducible dataset-to-Web release, comparison and rollback, or a documented decision to retain stock weights. |
| 5 | Product and Web enable the default by qualified cohort, then expand. | All advertised tiers pass. Localize new states in every catalog and test registry keys. Validate existing explicit modes and connected project behavior. |

Roll back a bad pack to a verified prior release. If no release qualifies, disable the affected capability, retain drafts and offer recovery. A rollout flag must never silently move device users to cloud execution.

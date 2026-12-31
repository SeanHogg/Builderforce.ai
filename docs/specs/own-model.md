# Own Model — one pipeline from enterprise knowledge to a model agents use

Status: design of the END STATE (2026-12-23). Closes `OWN-G001`–`OWN-G012` in the
[gap register](../../ROADMAP.md#consolidated-gap-register) and serves roadmap AI-11, AI-12 and AI-13.

## 1. The rule

An enterprise owns its knowledge and turns it into its own model of **any** kind:
Evermind, GGUF, ONNX, a LoRA adapter over any base, or a Hugging Face bundle (decision
of 2026-12-23). There is **one** pipeline:

```
knowledge ─▶ dataset ─▶ train ─▶ artifact ─▶ eval ─▶ register ─▶ serve ─▶ route
```

Format, training method and executor are **registry data**. They are never a separate
pipeline and never a branch in a host. The Web, the VSIX, Synapse (which ships the VSIX
unchanged), the `bfi` CLI and agent-runtime all call the same functions. A host only binds
ports: storage, engine and UI mount.

## 2. Contract package — `@builderforce/model-artifact` (new, source-only, pure)

This package is the one vocabulary every stage shares. It does no I/O. Its only dependency is
`@builderforce/code/hash` (the streaming sha256 behind the digest rule).

| Export | Shape | Replaces |
|---|---|---|
| `ArtifactFormat` + `ARTIFACT_FORMATS` (registry data) | `evermind \| gguf \| onnx \| safetensors \| lora-adapter \| hf-bundle`. Each entry gives `ext`, `magic` validator id, `runsOn: EngineId[]`, `trainable` and `mergeableInto` | `ExportFormat` (memory-engine), `LocalModelFormat` + `ENGINE_BY_FORMAT` (local-inference). Both derive from this registry |
| `EngineId` | `evermind-cloud \| evermind-browser \| bfi \| onnx-web` | the ad-hoc engine strings |
| `ArtifactManifest` | `{ id, tenantId, format, architecture, base?: {artifactId? \| hfRepo, revision, fingerprint}, adapterOf?, files: [{path, sha256, bytes, digestAlg?: 'sha256' \| 'sha256-parts-32MiB'}], license, provenance: {jobId?, datasetId?, datasetDigest?}, metrics?: EvalSummary, traceId?: string }`. `traceId` is the §4a journey trace (32 hex), stamped by the API when the artifact is registered (`manifestWithTrace`; a manifest that has one keeps it). A host that rebuilds a row from the stored `tenant/<id>/manifest.json` records its download and serve spans on it; a manifest without one (written before the field) gets a fresh trace at the span | `trainedModelRef`, `r2_artifact_key`, the ad-hoc `.evermind` R2 layout |
| `TrainMethod` + `TRAIN_METHODS` | `rag-index \| lora \| cpt \| full` (data: `needs: 'instruction' \| 'corpus'`, `produces: ArtifactFormat[]`) | the implicit LoRA-only job |
| `TrainExecutor` + `TRAIN_EXECUTORS` | `browser-webgpu \| notebook \| bfi-local` (data: which `format × method` it supports) | the "cloud offload" stub |
| `DatasetRow` | `{ instruction, input?, output, group? }` (JSONL), plus `CorpusRow { text, group? }` for CPT | `SftRecord {prompt,completion}`. The API dataset export converts to `DatasetRow` |
| `splitOf(row, seed, evalRatio)` | deterministic `'train' \| 'eval'` from `group` (else a row hash). Rows that share a group never straddle the split | nothing (there is no split today) |
| `ModelRef` grammar: `parseModelRef` / `formatModelRef` | ONE spelling for a published model: `tenant_model:<slug>`. The parser still **reads** `project_evermind:<id>`, `evermind/<ref>` and `evermind/project/…` for one release (expand/contract) and normalises them | four spellings; the duplicated `PROJECT_EVERMIND_MODEL_PREFIX` |
| `EvalSummary` | `{ suite: 'held-out', rows, metrics: {exact?, rougeL?, perplexity?, judge?}, scored: boolean, engine: EngineId, artifactDigest }` | eval columns that hold a fake neutral 0.5 |

## 3. Storage (3NF) — `api` agents domain

- **New `model_artifacts`** table, one row per artifact. Columns: tenant, format,
  architecture, base_artifact_id (self FK), base_hf_repo, base_revision, base_fingerprint,
  adapter_of (self FK), r2_prefix, manifest jsonb (files + digests), license,
  source_job_id, source_dataset_id, dataset_digest and created_at. An artifact is
  immutable once written.
- **New `model_evals`** table, one row per (artifact, dataset, engine) run: the
  `EvalSummary` columns. Nothing writes eval scores onto the job any more.
- **`tenant_models.artifact_id`** (FK) replaces `trained_model_ref`. A tenant model is the
  named, routable registration of one artifact, plus prompt and params. **Project
  Evermind** becomes a `tenant_models` row with `live = true` whose artifact moves forward
  on each merge. Its learning loop is unchanged; only its identity joins the registry.
- **`ide_training_jobs`** gains `method`, `executor`, `base_artifact_id` and
  `output_artifact_id`. `r2_artifact_key` and the `eval_*` columns are contracted away in
  the second push.
- **`ide_agents.r2_artifact_key`** gives way to `ide_agents.tenant_model_id`. A workforce
  agent runs a registered model; it never holds a raw adapter key.
- **Migrations** are expand/contract across two pushes
  ([[migrations-expand-contract]]). Push 1 adds the new tables and columns and backfills
  them from `trained_model_ref`, `r2_artifact_key` and `project_evermind`. Push 2 drops the
  old columns.

## 4. Stages — owner, entry, contract

| Stage | Owner (one function) | Entry points (all hosts) |
|---|---|---|
| Knowledge → dataset | `api/application/dataset/buildDataset.ts`: sources are `knowledge-pack` (BFKP facts/scopes → Q/A rows), `run-traces` (today's SFT/DPO export) and `canvas-import`/`generate` (today's). Writes an `ide_datasets` row (JSONL of `DatasetRow`) with digest and split seed | `POST /api/ide/datasets/build`; Studio "Build dataset" in Web, VSIX and Synapse; `bfi`-free |
| Train | `TrainJob` port. The executor is chosen from `TRAIN_EXECUTORS` by `format × method` | **browser-webgpu**: the existing `browserLoRATrainer` (Evermind LoRA, CPT and full rungs). **notebook**: a generated Kaggle/Colab `.ipynb` (PEFT LoRA/CPT over an HF base, then merge, then GGUF/ONNX export, then upload with a job token). **bfi-local**: reserved; the registry row is present but disabled until `bfi train` exists |
| Artifact upload | `api/application/modelArtifacts/storeArtifact.ts`: validates each file with the format's magic validator (safetensors header, GGUF magic + arch, ONNX proto, EVM1), computes digests, writes R2 + `model_artifacts` | `POST /api/models/artifacts` (multipart, or job token from a notebook) |
| Eval | `evaluateArtifact(artifact, dataset.eval split, engine)`. It **loads the artifact** through the serving adapter for the format. Deterministic metrics come first; a judge is optional; `scored:false` when nothing could score it (never 0.5) | Cloud: the Evermind engine in the Worker. Client: bfi-web/VSIX bfi for GGUF and adapters, posting `EvalSummary` with a transcript digest. Notebook: the same, posted with the job token. A posted eval is a **claim**: the server checks that its `artifactDigest` names the stored bytes, which says which artifact the client says it scored, NOT that it loaded or scored them. It is stored `source: 'client'` (the Worker's own evals are `source: 'server'`) |
| Register | `tenantModelService.registerArtifact` → a `tenant_models` row. The promotion gate is `passesPromotionGate` (moved from `variantEval.ts`) over `model_evals`. Only promotable evals count (`evalIsPromotable`): a server eval always, a client eval only for a format no server engine can evaluate (`acceptsClientEval` / `CLIENT_EVAL_FORMATS` in `model-artifact`), so a client claim never decides a format the server scores | Studio "Publish"; `POST /api/tenant-models` |
| Serve | `SERVE_ADAPTERS[format]` → engine. evermind → `evermindRuntime` (cloud) or brain-embedded Evermind (browser). gguf → bfi. The family (`general.architecture`) is checked up front, before any download: `qwen3`, `qwen35`, `llama`, `phi3`, `gemma3`, and the mixture-of-experts `qwen3moe` and `glm4moe` load on the CPU, and only `qwen3` on WebGPU (`LOADABLE_GGUF_ARCHITECTURES` in `model-artifact`, or the engine's own list, `support().backends.*.architectures`); any other, and an adapter over a mixture-of-experts base, gets the typed refusal `architecture_unsupported`, and an artifact that records no family is not refused. The family stored is the one in the file's header; what an upload declares counts only when the header names none. An adapter is judged by its base's family. The family says nothing about size: a mixture-of-experts file larger than memory runs only on the native engine (desktop and editor), which reads its experts from disk, and in a browser the fit refuses it for memory (`memory_insufficient`). On-prem `bfi serve` is a separate engine and does **not** apply this check: its own build decides which families it loads, which may be more than the app's engine does, so refusing for it up front could refuse a model it can serve. When it refuses a model, the run falls back to the gateway with a warning, or fails when the model is pinned. Upload, storage and eval take every family. lora-adapter → base + adapter on **bfi (new adapter loading)** or merge into Evermind. onnx → onnx-web (AI-03). safetensors/hf-bundle → convert in the notebook to gguf/onnx | Gateway (`tenant_model:` expansion), VSIX/Synapse local engine, `bfi serve` |
| Route | Tenant models project into the `CatalogView` (`model-catalog`) as tier rows with residency `cloud` or `local`. They also project into the local-inference catalog as a **`tenant` source** (download from `GET /api/models/artifacts/:id/files/*`). `model-router` may pick a promoted tenant model for a role. `bfi-serve` is a `local_runtime` BYO provider in `model-catalog/providers.ts` | modelRouting (VSIX), agent-run policy, gateway |

## 4a. Performance metrics at every stage (user, 2026-12-23)

Every stage records what it cost, so the pipeline can be evaluated for both performance
and execution. It reuses the existing span store; there is no new metrics table.

- **One trace per journey.** A `trace_id` (32 hex) is minted when a dataset is built and
  copied onto the training job, the artifact and every eval. Each serve or route span of
  that artifact carries the same id. One query, `GET /api/telemetry/spans?traceId=`,
  returns the whole journey.
- **Store:** `telemetry_spans`, which already holds W3C trace spans (`kind`, `duration_ms`,
  tokens, cost, `error`), gains `attributes jsonb` (expand migration). Its span `kind` is
  `own_model.<stage>`.
- **Contract (`model-artifact`):** `OWN_MODEL_STAGES` registry data. Each stage row lists
  its required metric keys. `startStage(stage, traceId, clock)` returns
  `finish(metrics, error?)`, which builds an `OwnModelSpan`: the existing ingest body plus
  `attributes`. It is pure, takes an injected clock, and is the same on every host. A
  stage that fails still emits its span, with `error` set. A catch reports; it never
  skips.
- **Writers:** the API writes in-process through one `ownModelSpanSink` port. Clients
  (the web, the VSIX and Synapse, notebooks, agent-runtime) post batches to the existing
  `POST /api/telemetry/spans`, which now accepts `attributes`. The `bfi` CLI prints the
  same keys as JSON (`--metrics-json`).

| Stage (`kind`) | Required metrics (`attributes`) |
|---|---|
| `own_model.dataset` | source, sourceItems, rows, trainRows, evalRows, bytes, rowsPerSec |
| `own_model.train` | method, executor, format, base, device (webgpu adapter / cpu / gpu), steps, epochs, tokens, tokensPerSec, wallMs, peakMemoryBytes, finalLoss, cancelled |
| `own_model.artifact` | format, files, bytes, validateMs, digestMs, uploadMs |
| `own_model.eval` | engine, rows, scored, loadMs, latencyP50Ms, latencyP95Ms, tokensPerSec, metric values |
| `own_model.register` | format, live, promotionPassed |
| `own_model.download` | host (vsix / web / agent-runtime / bfi), files, bytes, digestAlg, outcome (`verified` / `failed`, with `error`). One span per download, covering every file in it |
| `own_model.serve` | engine, host (cloud / vsix / web / bfi), loadMs, firstTokenMs, decodeTokensPerSec, residentBytes, cacheHit |
| `own_model.route` | role, candidates, chosen, reason, decisionMs |

- **Read side:** the Studio shows a per-journey timeline (stage bars, the metrics, a
  comparison with the previous artifact of the same tenant model). `pipeline-bench` reads
  the same spans for its p50/p95 budgets.
- **Checks:** a contract test verifies that every stage has a metric schema and that every
  stage emits a span on success and on failure. There is a `regression:` test per stage
  owner that it emits.

## 5. Host wiring (what changes per surface)

- **Model store:** ONE directory owned by local-inference `modelStore`:
  `~/.builderforce/models` (the `bfi` default, overridable with `BFI_MODELS_DIR`). The
  VSIX `hostBfi/runtime.ts` stops using `globalStorage/local-models/bfi` and migrates
  existing files once.
- **Studio UI:** the AI Training, Finetune, Benchmark/Eval and Export panels move into one
  package, `packages/model-studio` (UP-G006). It is a container plus hooks plus a typed
  client, mounted in the web workspace and the VSIX webview, and so in Synapse too. The
  frontend copies are deleted.
- **Project types:** `ai-existing`, `ai-scratch` and `ai-knowledge-pack` open the Studio
  in-editor in the VSIX/Synapse and on the web canvas (a `canvasStarter`). `openWeb` is
  no longer used. The training worker loads through the same `blob:` wrapper as `bfiWorker`.
- **VSIX "Train Private Model":** becomes a Studio dataset source (Teach recordings → a
  `DatasetRow` set) feeding the same pipeline. The `builderforce.agents.modelFile` setting
  and its dead path are deleted.
- **Run context:** `ContextPack.recall` is filled from BFKP on every host through one
  `recallSource` port. `agent_knowledge_chunks` folds into BFKP (a scope per agent).
- **agent-runtime:** on-prem ticket runs use the local-first transport. The Ollama and
  node-llama-cpp dispatch in `embedded-runner` is deleted in favour of bfi (INF-G014).
- **bfi (Rust):** adapter loading (PEFT safetensors LoRA over a qwen3 base, applied at
  load; the engine also registers qwen35, but real files of it do not load yet). `bfi ls`/`serve` read `ArtifactManifest` sidecars, so `/v1/models` shows a
  tenant model's provenance. `PRD-native-engine.md` §4, §6 and §7 are rewritten to match.

## 6. Deleted

The `worker/` datasets, training and agents copy. The `/training` link in `platformActions`.
`teachProjectEvermindFromText`. The fake eval prompt in `ideRoutes.ts`. The 0.5 fallback.
The duplicate `PROJECT_EVERMIND_MODEL_PREFIX`. `trained_model_ref`, `r2_artifact_key` and
the eval columns on the job (push 2). The VSIX `modelFile` setting.

## 7. Checks that prove it done

- A **contract test** in `model-artifact`: every format has a validator, an engine and at
  least one serve adapter.
- A **round-trip regression test per format**: fixture dataset → train (browser trainer
  on a tiny Evermind; a fixture artifact for gguf/onnx/adapter) → `storeArtifact` →
  `evaluateArtifact` loads it → `registerArtifact` → resolve `tenant_model:` → serve
  adapter picked.
- **`splitOf` tests:** determinism, group integrity, ratio.
- **Eval regression:** the evaluator refuses to score without loading the artifact, and
  returns `scored:false`, not 0.5.
- **Duplicate check:** `node scripts/check-duplicate-implementations.mjs --base a5273c4c3`.
  The touched scope must reach 0.
- **Guard:** one ref parser. A grep guard bans the literal `project_evermind:` outside
  `model-artifact`.

## 8. Phases (each one is a shippable commit)

1. Contract package, storage expand migration, artifact store/registry use cases, and
   unified ref parsing.
2. Dataset builder (knowledge-pack source), the `DatasetRow` conversion, and the split.
3. Real eval (`evaluateArtifact`, `model_evals`, promotion gate).
4. Serving: one model store, a tenant source in the local catalog, the bfi-serve BYO
   provider, CatalogView projection, gateway adapter resolution, and the LoRA path via a
   registered model.
5. Train executors: notebook export, CPT/full rungs, upload by job token.
6. `model-studio` package and in-editor project types; VSIX Train Private Model folded in.
7. bfi adapter loading and manifest sidecars (Rust); PRD rewrite.
8. Run-context recall, on-prem local-first, OWN-G012 deletions, and the contract migration
   (push 2).

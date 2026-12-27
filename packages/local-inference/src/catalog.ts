/**
 * The models a PAGE engine can offer — one row per model, as DATA.
 *
 * An HTTP runtime tells the probe what it serves; a page engine serves only what the page
 * has downloaded, and what it COULD download has to be written down somewhere. This is
 * that list. The picker renders it, `localModelFit` checks it against the device, the
 * download manager reads its `source`, and each engine's probe reports the rows it finds
 * in its cache — so adding a model is one row here, never a branch in a host.
 *
 * Sizes and windows are the publishers' own: the Bonsai rows from the GGUF files on
 * Hugging Face (`prism-ml/Bonsai-<N>-gguf`, `siblings[].size`) and their model cards. The
 * WebLLM rows are GENERATED from the installed `@mlc-ai/web-llm`'s `prebuiltAppConfig`
 * (`scripts/gen-webllm-catalog.mjs` → `webllmCatalog.generated.ts`, held by a guard), so
 * a library bump is a regenerate, never a hand-edited row.
 * `tools` is true ONLY where the engine honours `tools`: every model on `bfi` (it
 * grammar-constrains the call), and on WebLLM only the builds its
 * `functionCallingModelIds` lists.
 */

import { artifactFormat, type ArtifactFormat, type EngineId } from '@builderforce/model-artifact';
import type { LocalModelUse, WebLlmCatalogEntry } from './catalogEntry.js';
import { formatLocalModelRef } from './ref.js';
import type { LocalRuntimeId } from './runtimes.js';
import { WEBLLM_CATALOG } from './webllmCatalog.generated.js';

export { LOCAL_MODEL_USES, type LocalModelUse } from './catalogEntry.js';

/** Weight file format: the single-file `ArtifactFormat`s a local engine loads. The engine is not
 *  stored on the row — {@link ENGINE_BY_FORMAT} names it. */
export type LocalModelFormat = Extract<ArtifactFormat, 'gguf' | 'onnx'>;

const LOCAL_MODEL_FORMATS: readonly LocalModelFormat[] = ['gguf', 'onnx'];

/** The page/host engine name each artifact engine is known by here. */
const LOCAL_ENGINE_BY_ENGINE_ID: Partial<Record<EngineId, 'bfi' | 'onnx'>> = { bfi: 'bfi', 'onnx-web': 'onnx' };

/** The local engine the shared artifact registry says serves `format` (its first local `runsOn`). */
function localEngineOf(format: LocalModelFormat): 'bfi' | 'onnx' {
  const engine = artifactFormat(format).runsOn.map((id) => LOCAL_ENGINE_BY_ENGINE_ID[id]).find((name) => name !== undefined);
  if (!engine) throw new Error(`local-inference: the artifact registry gives ${format} no local engine`);
  return engine;
}

/** One file-backed catalog row: the id the picker and the router share, plus its format. */
export interface LocalModelEntry {
  id: string;
  format: LocalModelFormat;
  file: string;
}

/** gguf stays on bfi; onnx goes to the ONNX engine. Derived from `ARTIFACT_FORMATS`
 *  (`@builderforce/model-artifact`), so the upload store, serving and this picker cannot disagree. */
export const ENGINE_BY_FORMAT: Record<LocalModelFormat, 'bfi' | 'onnx'> = Object.fromEntries(
  LOCAL_MODEL_FORMATS.map((format) => [format, localEngineOf(format)]),
) as Record<LocalModelFormat, 'bfi' | 'onnx'>;

/** The one published file a row stands for: what a download fetches and is checked against. */
export interface HfFilePin {
  /** The repo commit it is fetched from, in place of `main`. */
  revision: string;
  /** Its sha256. A host's file store opens no other file as this model (agent-tools `pinnedFile.ts`). */
  sha256: string;
  /** The row had no pin when people downloaded it: another file already on disk is still opened, and reported. Never a new download. */
  keepsOther?: true;
}

/** Where a model's weights come from — the download manager's whole instruction. */
export type LocalModelSource =
  /** One file the host streams from `https://huggingface.co/<repo>/resolve/<revision>/<file>`
   *  into its own cache (the `bfi` engine loads it from there); `main` without a `pin`. */
  | { kind: 'hf-file'; repo: string; file: string; pin?: HfFilePin }
  /** A WebLLM prebuilt — WebLLM downloads and caches it itself. */
  | { kind: 'webllm'; modelId: string }
  /** A model the TENANT trained and registered (`model_artifacts`): the host streams each
   *  of `files` (artifact-relative paths; the first is the one the engine loads) from
   *  `GET /api/models/artifacts/<artifactId>/files/<path>` with its own authenticated API
   *  client, into `tenant/<artifactId>/` in the machine store. Rows are built at runtime
   *  by `tenantCatalogRows`, never written into `LOCAL_MODEL_CATALOG`. `traceId` is the
   *  artifact's journey trace (own-model spec section 4a): the host's `own_model.serve`
   *  span carries it. `adapterOf` marks a LoRA adapter (`tenantAdapterBase.ts`): the base
   *  artifact id when the base is one of the tenant's GGUF artifacts, else the base row's
   *  ref (a catalog `hf-file` GGUF). `baseRef` is the local ref of the base row the engine
   *  loads the adapter over; `architecture` / `baseArchitecture` are the two sides' declared
   *  architectures, when known. */
  | {
      kind: 'tenant';
      artifactId: string;
      files: string[];
      traceId?: string;
      /** The workspace that owns the artifact, on a row rebuilt from its stored manifest: one machine store holds every workspace's. */
      tenantId?: number;
      adapterOf?: string;
      baseRef?: string;
      architecture?: string;
      baseArchitecture?: string;
    }
  /** The browser's own built-in model (Gemini Nano / Phi-4-mini): the browser downloads
   *  and caches it, and it cannot be removed from here. Not in `LOCAL_MODEL_CATALOG` —
   *  the vendor is only known at runtime — so the page-engine store builds the row. */
  | { kind: 'browser' };

export interface LocalCatalogModel {
  /** The full `local/<runtime>/<model>` ref. */
  ref: string;
  /** File format for a GGUF or ONNX row. Absent on WebLLM prebuilts. */
  format?: LocalModelFormat;
  runtime: LocalRuntimeId;
  /** The bare id the engine knows. */
  model: string;
  /** Picker label — a model name, so not localized. */
  label: string;
  /** Model family, for grouping (`bonsai`, `qwen3`, `llama-3.2`, `hermes-3`). */
  family: string;
  /** Parameter count. */
  params: number;
  /** Download size in bytes (what the picker shows and Cache Storage will hold). */
  bytes: number;
  /** The window the model was TRAINED for. What an engine actually serves can be
   *  smaller — `bfi` sizes its KV cache to the device (see `kv`). */
  contextTokens: number;
  /** The attention shape `bfi` sizes its KV cache from (`BfiEngine.contextFor`), so a
   *  probe reports the context the device will SERVE, not the trained one. */
  kv?: { layers: number; kvHeads: number; headDim: number };
  /** May take a TOOL turn on this engine. */
  tools: boolean;
  /** What the model is for — a picker groups by it, the engines filter on it. */
  uses: readonly LocalModelUse[];
  /** On the curated short list a picker shows before "All models". */
  recommended: boolean;
  source: LocalModelSource;
  requires: {
    /** Needs the WebGPU `shader-f16` feature. */
    f16?: boolean;
    /** The largest single GPU buffer binding the model needs. */
    minBufferBytes: number;
    /** GPU memory the engine reports the model needs (weights + KV + workspace). WebGPU
     *  exposes no VRAM figure, so `localModelFit` treats it as advisory. */
    vramBytes?: number;
    /** May run on the engine's CPU backend (no GPU) on a device with at least this much
     *  RAM. Absent = WebGPU only. */
    cpu?: { minDeviceMemoryBytes: number };
    /** The GGUF family (`general.architecture`) the engine must be able to load; a LoRA
     *  adapter's is its base's. Absent = unknown, never refused (`localArchitectureRefusal`). */
    architecture?: string;
  };
}

const MIB = 1024 * 1024;
/** WebGPU's default `maxStorageBufferBindingSize` — every adapter grants at least this. */
const WEBGPU_DEFAULT_BINDING_BYTES = 128 * MIB;
/** What WebLLM asks for when a model is not `low_resource_required`. */
const WEBLLM_FULL_BINDING_BYTES = 1024 * MIB;

const GIB = 1024 * MIB;

/** A 1-bit Bonsai GGUF on `bfi`. Its largest packed tensor (the token embedding,
 *  151,669 × hidden at 18 bytes per 128 weights) is under 90 MB even at 8B, so the
 *  WebGPU default binding holds every tensor. Q1_0 scales are f16 but decoded in-shader,
 *  so `shader-f16` is not required. Without WebGPU, `bfi` runs it on the CPU on a device
 *  with `cpuMinMemory` of RAM (packed weights + its KV cache live in wasm memory). */
function bonsai(
  size: string,
  params: number,
  bytes: number,
  contextTokens: number,
  layers: number,
  cpuMinMemory: number,
  pin?: HfFilePin,
): LocalCatalogModel {
  const model = `bonsai-${size.toLowerCase()}-q1_0`;
  return {
    ref: formatLocalModelRef('bfi', model),
    format: 'gguf',
    runtime: 'bfi',
    model,
    label: `Bonsai ${size} (1-bit)`,
    family: 'bonsai',
    params,
    bytes,
    contextTokens,
    kv: { layers, kvHeads: 8, headDim: 128 },
    tools: true,
    uses: ['chat'],
    recommended: true,
    source: { kind: 'hf-file', repo: `prism-ml/Bonsai-${size}-gguf`, file: `Bonsai-${size}-Q1_0.gguf`, ...(pin ? { pin } : {}) },
    requires: { minBufferBytes: WEBGPU_DEFAULT_BINDING_BYTES, cpu: { minDeviceMemoryBytes: cpuMinMemory } },
  };
}

/** Qwen3-Embedding 0.6B: vectors for the knowledge index, never a chat model. Its id is the declared embedder's
 *  (`QWEN3_EMBEDDING` in memory). Shape from the publisher's `config.json`; the largest tensor is the token
 *  embedding, 151,669 × 1,024 at 34 bytes per 32 weights. */
const QWEN3_EMBEDDING: LocalCatalogModel = {
  ref: formatLocalModelRef('bfi', 'qwen3-embedding-0.6b-q8_0'),
  format: 'gguf',
  runtime: 'bfi',
  model: 'qwen3-embedding-0.6b-q8_0',
  label: 'Qwen3-Embedding 0.6B (Q8_0)',
  family: 'qwen3-embedding',
  params: 600_000_000,
  bytes: 639_150_592,
  contextTokens: 32_768,
  kv: { layers: 28, kvHeads: 8, headDim: 128 },
  tools: false,
  uses: ['embedding'],
  recommended: false,
  source: {
    kind: 'hf-file',
    repo: 'Qwen/Qwen3-Embedding-0.6B-GGUF',
    file: 'Qwen3-Embedding-0.6B-Q8_0.gguf',
    pin: { revision: '370f27d7550e0def9b39c1f16d3fbaa13aa67728', sha256: '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439' },
  },
  requires: { minBufferBytes: 165_015_872, cpu: { minDeviceMemoryBytes: 4 * GIB }, architecture: 'qwen3' },
};

/** The Bonsai 4B file of today: the knowledge index's default embedder. */
const BONSAI_4B_PIN: HfFilePin = {
  revision: '78f2c2bacd0904ffaba24b4873ed975e5818354a',
  sha256: '4524b3f997f0f06444e568d1f26e2efd69effa3218c7ad3047432fb171e42168',
  keepsOther: true,
};

/** 4-bit ONNX Bonsai builds. The engine is {@link ENGINE_BY_FORMAT}, not the GGUF provisioner. */
const ONNX_BONSAI: ReadonlyArray<{ size: string; params: number; bytes: number; file: string }> = [
  { size: '1.7B', params: 1_700_000_000, bytes: 900_000_000, file: 'Bonsai-1.7B-q4-ONNX' },
  { size: '4B', params: 4_000_000_000, bytes: 2_200_000_000, file: 'Bonsai-4B-q4f16-ONNX' },
  { size: '8B', params: 8_190_000_000, bytes: 4_400_000_000, file: 'Bonsai-8B-q4f16-ONNX' },
];

function onnxBonsai(row: (typeof ONNX_BONSAI)[number]): LocalCatalogModel {
  const model = row.file;
  return {
    ref: formatLocalModelRef('webllm', model),
    format: 'onnx',
    runtime: 'webllm',
    model,
    label: `Bonsai ${row.size} (ONNX q4)`,
    family: 'bonsai',
    params: row.params,
    bytes: row.bytes,
    contextTokens: 32_768,
    tools: false,
    uses: ['chat'],
    recommended: false,
    source: { kind: 'hf-file', repo: 'prism-ml/Bonsai-ONNX', file: row.file },
    requires: { minBufferBytes: WEBGPU_DEFAULT_BINDING_BYTES },
  };
}

/** The engine a catalog row runs on. GGUF stays on bfi. ONNX does not. */
export function localEngineFor(row: { format?: LocalModelFormat; runtime: string }): 'bfi' | 'onnx' | string {
  return row.format ? ENGINE_BY_FORMAT[row.format] : row.runtime;
}

/**
 * MK-49-ONNX: the ONNX Bonsai rows, held OUT of {@link LOCAL_MODEL_CATALOG} until the ONNX engine
 * is a registered page runtime. No runtime in `LOCAL_RUNTIMES` loads an ONNX graph today — WebLLM
 * serves only its MLC prebuilts and `bfi` only GGUF — so offering these to the picker would hand
 * a download no engine can run. The routing work (`localEngineFor`) reads them from here.
 */
export const ONNX_BONSAI_CATALOG: readonly LocalCatalogModel[] = ONNX_BONSAI.map(onnxBonsai);

/** A WebLLM prebuilt, from its generated entry (`webllmCatalog.generated.ts`). A row not
 *  `low_resource_required` asks for WebLLM's full 1 GiB binding; a build stating its own
 *  buffer need (`buffer_size_required_bytes`) asks for at least that. */
function webllm(entry: WebLlmCatalogEntry): LocalCatalogModel {
  const binding = entry.lowResource ? WEBGPU_DEFAULT_BINDING_BYTES : WEBLLM_FULL_BINDING_BYTES;
  return {
    ref: formatLocalModelRef('webllm', entry.modelId),
    runtime: 'webllm',
    model: entry.modelId,
    label: entry.label,
    family: entry.family,
    params: entry.params,
    bytes: entry.bytes,
    contextTokens: entry.contextTokens,
    tools: entry.tools,
    uses: entry.uses,
    recommended: entry.recommended,
    source: { kind: 'webllm', modelId: entry.modelId },
    requires: {
      ...(entry.f16 ? { f16: true } : {}),
      minBufferBytes: Math.max(binding, entry.bufferBytes ?? 0),
      vramBytes: entry.vramBytes,
    },
  };
}

/** Every model a page engine offers, smallest-first within each engine. */
export const LOCAL_MODEL_CATALOG: readonly LocalCatalogModel[] = [
  // CPU floors: the device RAM a row needs to run without a GPU. An unreported RAM reads
  // as 2 GiB on a phone or tablet (Rust `kv_plan`), so there only 1.7B is offered, and as
  // 8 GiB on a desktop (`assumedDeviceMemoryBytes`); 4B needs 4 GiB, 8B 8 GiB — and every
  // row must also fit `cpuMemoryCeiling` (half the RAM, wasm32's cap).
  bonsai('1.7B', 1_700_000_000, 248_302_272, 32_768, 28, 2 * GIB),
  bonsai('4B', 4_000_000_000, 572_270_624, 32_768, 36, 4 * GIB, BONSAI_4B_PIN),
  bonsai('8B', 8_190_000_000, 1_158_654_496, 65_536, 36, 8 * GIB),
  QWEN3_EMBEDDING,
  ...WEBLLM_CATALOG.map(webllm),
];

/**
 * May this row take a CHAT turn? Embedding builds feed the on-device embedder, never the
 * composer; vision-only builds wait until chat carries image input (PRD 34 §4). Both stay
 * in the catalog as data — `localCatalogModel` still finds them.
 */
export function isLocalChatModel(row: Pick<LocalCatalogModel, 'uses'>): boolean {
  return row.uses.some((use) => use !== 'vision' && use !== 'embedding');
}

/** The catalog row for a ref, or undefined. */
export function localCatalogModel(ref: string): LocalCatalogModel | undefined {
  return LOCAL_MODEL_CATALOG.find((m) => m.ref === ref);
}

/** The CHAT rows one engine offers — what its probe may serve a turn from. */
export function localCatalogFor(runtime: LocalRuntimeId): LocalCatalogModel[] {
  return LOCAL_MODEL_CATALOG.filter((m) => m.runtime === runtime && isLocalChatModel(m));
}

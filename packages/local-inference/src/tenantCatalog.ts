/**
 * The tenant's OWN models as local catalog rows (own-model spec section 4, "Route").
 *
 * A model the tenant trained and registered is an artifact (`model_artifacts`). Where its
 * format runs on a local engine it projects into the local catalog as a `tenant` source:
 * the host's file store downloads it from `GET /api/models/artifacts/:id/files/<path>` with
 * its own authenticated API client, into `tenant/<artifactId>/` in the machine store, and
 * the engine serves it like any other row. Only formats whose engine is local are rows
 * here: `gguf` runs on `bfi`; `onnx` runs on the ONNX engine (`localEngineFor`) and, as
 * the ONNX Bonsai rows do, sits under the `webllm` page runtime until that engine is a
 * registered runtime of its own. A LoRA adapter whose base resolves (`tenantAdapterBase.ts`,
 * bfi's order) is a `bfi` row the engine loads over that base. Every other format (evermind,
 * safetensors, hf-bundle) is served in the cloud or converted first, so it has no local row.
 *
 * A GGUF of a family `bfi` cannot load is still a row, so the person sees the model and why it does
 * not run: its `requires.architecture` makes the fit refuse it (`architecture_unsupported`).
 *
 * Pure: the artifact listing comes in, rows come out. The listing shape is structural so
 * this package keeps no dependency on the API.
 */

// The ONE artifact-path rule (a listing or stored manifest cannot steer a download or read outside
// `tenant/<artifactId>/`); re-exported for the store hosts that import it from here.
import { artifactFormat, isSafeArtifactPath, isTraceId, primaryArtifactFile, type ArtifactDigestAlg, type ArtifactManifest } from '@builderforce/model-artifact';
export { isSafeArtifactPath };
import { ENGINE_BY_FORMAT, LOCAL_MODEL_CATALOG, type LocalCatalogModel, type LocalModelFormat } from './catalog.js';
import { canonicalLocalModelRef, formatLocalModelRef, isSafeArtifactId, parseLocalModelRef, tenantModelId } from './ref.js';
// The artifact-id rule lives beside the ref grammar (bfi's `tenant/<id>` maps through it); re-exported here for its hosts.
export { isSafeArtifactId };
import type { LocalRuntimeId } from './runtimes.js';
import { catalogGgufOfHubRepo, resolveTenantAdapterBase, TENANT_ADAPTER_WEIGHTS_FILE } from './tenantAdapterBase.js';

/** One file of an artifact, as the artifact manifest lists it. */
export interface TenantArtifactFile {
  /** Artifact-relative path (`model.gguf`, `onnx/model.onnx`). */
  path: string;
  bytes: number;
  sha256?: string;
  /** How `sha256` was computed (`ArtifactFile.digestAlg`); absent on manifests written before it existed. */
  digestAlg?: ArtifactDigestAlg;
}

/** The part of an artifact listing a local row needs. */
export interface TenantArtifactListing {
  id: string;
  /** The artifact format (`gguf`, `onnx`, `evermind`, `lora-adapter`, ...). */
  format: string;
  /** The display name the tenant gave the registered model; falls back to the id. */
  label?: string;
  /** Model family / architecture (`qwen3`), for grouping and, for a `gguf`, whether the engine can load it. */
  architecture?: string;
  files: readonly TenantArtifactFile[];
  /** Parameter count, when the manifest records it. */
  params?: number;
  /** The trained context window, when the manifest records it. */
  contextTokens?: number;
  /** The artifact's journey trace id (32 hex), copied onto the row's source for the serve span. */
  traceId?: string;
  /** The workspace that owns it, when the listing is not one workspace's own (the manifests of a machine store). */
  tenantId?: number;
  /** For a `lora-adapter`: the artifact it applies over (the manifest's `adapterOf`); wins over `baseArtifactId`. */
  adapterOf?: string;
  /** For a `lora-adapter`: the id of the base artifact it adapts (the listing's `baseArtifactId`). */
  baseArtifactId?: string;
  /** For a `lora-adapter` with no base artifact: the hub repo of its base (`base.hfRepo`). */
  baseHfRepo?: string;
}

/** The adapter format, and the extension its weights ship in. */
const ADAPTER_FORMAT = 'lora-adapter';
const ADAPTER_EXT = '.safetensors';

/** Whether a row is a LoRA adapter: `bfi` loads it over its base row (`source.baseRef`). */
export function isTenantAdapterRow(row: Pick<LocalCatalogModel, 'source'>): boolean {
  return row.source.kind === 'tenant' && row.source.adapterOf !== undefined;
}

/** The download route, relative to the API base. */
export const TENANT_FILES_PATH = '/api/models/artifacts';

/** The authenticated path one artifact file downloads from. */
export function tenantFilePath(artifactId: string, file: string): string {
  return `${TENANT_FILES_PATH}/${encodeURIComponent(artifactId)}/files/${file.split('/').map(encodeURIComponent).join('/')}`;
}

/** The local ref a tenant artifact of `format` gets, or undefined when the format has no local engine. */
export function tenantModelRef(artifactId: string, format: string): string | undefined {
  const local = localFormat(format);
  return local ? formatLocalModelRef(local.runtime, tenantModelId(artifactId)) : undefined;
}

/** bfi's store name of a tenant artifact (`manifest.rs` `tenant_model_name`): `tenant/<artifactId>`. */
const BFI_TENANT_NAME = /^tenant\/([^/]+)$/;
/** A hub repo id, `<owner>/<repo>`: one slash, no whitespace. */
const HUB_REPO_ID = /^[^/\s]+\/[^/\s]+$/;

/**
 * THE one mapping of a model name `bfi` reports (an `adapter_base_missing: <base ref>` refusal) to the local ref this
 * host downloads by, or undefined when no download here can fetch it:
 *  - a `local/<runtime>/<model>` ref (this host's own refusal) is already one; its runtime spelling is canonicalised;
 *  - `tenant/<artifactId>` is that artifact's GGUF row ({@link tenantModelRef}, the runtime from the format mapping;
 *    an unsafe id maps to nothing);
 *  - a hub repo id (`Qwen/Qwen3-0.6B`) is the static catalog GGUF row pulled from it or its `-GGUF` twin
 *    (`catalogGgufOfHubRepo`, the same match the adapter's base resolution uses); a repo no row pulls is undefined.
 * It lives here, not beside the ref grammar, so `ref.ts` depends on no catalog or adapter-base resolution.
 */
export function localRefOfBfiModel(name: string, catalog: readonly LocalCatalogModel[]): string | undefined {
  if (parseLocalModelRef(name)) return canonicalLocalModelRef(name);
  const tenant = BFI_TENANT_NAME.exec(name);
  if (tenant) return isSafeArtifactId(tenant[1]) ? tenantModelRef(tenant[1], 'gguf') : undefined;
  return HUB_REPO_ID.test(name) ? catalogGgufOfHubRepo(name, catalog)?.ref : undefined;
}

/** Formats with a local engine: which runtime row hosts them. */
const HOST_BY_ENGINE = {
  bfi: { runtime: 'bfi', tools: true },
  onnx: { runtime: 'webllm', tools: false },
} satisfies Record<(typeof ENGINE_BY_FORMAT)[LocalModelFormat], { runtime: LocalRuntimeId; tools: boolean }>;

function localFormat(format: string) {
  if (!Object.hasOwn(ENGINE_BY_FORMAT, format)) return undefined;
  const id = format as LocalModelFormat;
  return artifactFormat(id).ext ? HOST_BY_ENGINE[ENGINE_BY_FORMAT[id]] : undefined;
}

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;
/** WebGPU's default `maxStorageBufferBindingSize`, as the catalog's own rows assume. */
const WEBGPU_DEFAULT_BINDING_BYTES = 128 * MIB;
/** A context window when the manifest records none. */
const DEFAULT_CONTEXT_TOKENS = 32_768;

/** The artifact's files when every one stays inside its folder, else null. */
function safeFiles(artifact: TenantArtifactListing): readonly TenantArtifactFile[] | null {
  if (!isSafeArtifactId(artifact.id)) return null;
  return artifact.files.every((f) => isSafeArtifactPath(f.path)) ? artifact.files : null;
}

const totalBytes = (files: readonly TenantArtifactFile[]): number => files.reduce((sum, f) => sum + Math.max(0, f.bytes), 0);

/** One artifact's row (a format with a local engine), or null when it has no local engine or no loadable file. */
function tenantRow(artifact: TenantArtifactListing): LocalCatalogModel | null {
  const format = artifact.format as LocalModelFormat;
  const local = localFormat(format);
  const files = safeFiles(artifact);
  if (!local || !files) return null;
  const primary = primaryArtifactFile(format, files);
  if (!primary) return null;
  const bytes = totalBytes(files);
  const model = tenantModelId(artifact.id);
  return {
    ref: formatLocalModelRef(local.runtime, model),
    format,
    runtime: local.runtime,
    model,
    label: artifact.label?.trim() || artifact.id,
    family: artifact.architecture ?? 'tenant',
    params: artifact.params ?? 0,
    bytes,
    contextTokens: artifact.contextTokens ?? DEFAULT_CONTEXT_TOKENS,
    tools: local.tools,
    uses: ['chat'],
    recommended: false,
    // The loadable file first: the store opens `files[0]`.
    source: {
      kind: 'tenant',
      artifactId: artifact.id,
      files: [primary.path, ...files.filter((f) => f !== primary).map((f) => f.path)],
      // Only a real 32-hex trace id rides on: anything else would orphan the serve span's journey.
      ...(isTraceId(artifact.traceId) ? { traceId: artifact.traceId } : {}),
      ...(artifact.tenantId !== undefined ? { tenantId: artifact.tenantId } : {}),
    },
    requires: {
      minBufferBytes: WEBGPU_DEFAULT_BINDING_BYTES,
      // The CPU backend holds the weights and a KV cache in RAM: twice the weights, never under 2 GiB.
      // This is the estimate the fit goes by BEFORE the download (and where the engine cannot read
      // the file); once the file is on disk the engine's header-derived plan
      // (`LocalCpuSupport.fitReports`, `BfiEngine.fit`) decides instead.
      ...(local.runtime === 'bfi' ? { cpu: { minDeviceMemoryBytes: Math.max(2 * GIB, 2 * bytes) } } : {}),
      // The fit refuses a family bfi cannot load. An adapter's row spreads its base's `requires`, so it is judged by the base.
      ...(local.runtime === 'bfi' && artifact.architecture ? { architecture: artifact.architecture } : {}),
    },
  };
}

/** Where a listing problem that costs an artifact its row is reported by default. */
const reportListingProblem = (line: string): void => console.warn(line);

/**
 * The adapter's weights among its files, whatever their listing order: `adapter_model.safetensors` at the
 * root, else the ONE file of that name in a folder (a PEFT bundle), else the ONE safetensors file. Several
 * candidates (a training run's `checkpoint-*` folders) are ambiguous: the reason comes back instead of a
 * file, for a guess would load another checkpoint without a word. Null when no safetensors file is listed.
 */
function adapterWeights(files: readonly TenantArtifactFile[]): TenantArtifactFile | { ambiguous: string } | null {
  const named: TenantArtifactFile[] = [];
  const tensors: TenantArtifactFile[] = [];
  for (const file of files) {
    if (file.path === TENANT_ADAPTER_WEIGHTS_FILE) return file;
    if (file.path.endsWith(`/${TENANT_ADAPTER_WEIGHTS_FILE}`)) named.push(file);
    if (file.path.toLowerCase().endsWith(ADAPTER_EXT)) tensors.push(file);
  }
  const candidates = named.length > 0 ? named : tensors;
  if (candidates.length > 1) return { ambiguous: `lists ${candidates.length} possible weights files (${candidates[0]!.path}, ${candidates[1]!.path}) and no root ${TENANT_ADAPTER_WEIGHTS_FILE}` };
  return candidates[0] ?? null;
}

/**
 * A LoRA adapter's row: a `bfi` row loaded over its base (`resolveTenantAdapterBase`, bfi's
 * order), or null when it has no base or no weights of its own ({@link adapterWeights}, an
 * ambiguous listing reported; the config is read at open). The
 * base's shape (window, KV shape, params, requirements) is the row's; `bytes` is what the
 * engine holds, base plus adapter, as bfi sizes it. `adapterOf` is the base artifact id for a
 * tenant base, the base row's ref for a catalog base. `rowOf` is the base listing's own row.
 */
function adapterRow(
  artifact: TenantArtifactListing,
  byId: ReadonlyMap<string, TenantArtifactListing>,
  rowOf: (listing: TenantArtifactListing) => LocalCatalogModel | null,
  report: (line: string) => void,
): LocalCatalogModel | null {
  const files = safeFiles(artifact);
  const weights = files && adapterWeights(files);
  if (!files || !weights) return null;
  if ('ambiguous' in weights) {
    report(`[local-inference] adapter ${artifact.id} ${weights.ambiguous}; it has no local row`);
    return null;
  }
  const resolved = resolveTenantAdapterBase(artifact, byId, LOCAL_MODEL_CATALOG);
  const base = resolved?.kind === 'tenant' ? rowOf(resolved.listing) : resolved?.row;
  if (!resolved || !base) return null;
  const adapterBytes = totalBytes(files);
  const model = tenantModelId(artifact.id);
  const baseCpu = base.requires.cpu;
  const baseArchitecture = resolved.kind === 'tenant' ? resolved.listing.architecture : undefined;
  return {
    ref: formatLocalModelRef('bfi', model),
    format: 'gguf',
    runtime: 'bfi',
    model,
    label: artifact.label?.trim() || artifact.id,
    family: artifact.architecture ?? base.family,
    params: artifact.params ?? base.params,
    bytes: base.bytes + adapterBytes,
    contextTokens: artifact.contextTokens ?? base.contextTokens,
    ...(base.kv ? { kv: base.kv } : {}),
    tools: true,
    uses: ['chat'],
    recommended: false,
    // The weights first: the store opens `files[0]` as the adapter stream.
    source: {
      kind: 'tenant',
      artifactId: artifact.id,
      files: [weights.path, ...files.filter((f) => f !== weights).map((f) => f.path)],
      // Only a real 32-hex trace id rides on: anything else would orphan the serve span's journey.
      ...(isTraceId(artifact.traceId) ? { traceId: artifact.traceId } : {}),
      ...(artifact.tenantId !== undefined ? { tenantId: artifact.tenantId } : {}),
      adapterOf: resolved.kind === 'tenant' ? resolved.listing.id : base.ref,
      baseRef: base.ref,
      ...(artifact.architecture ? { architecture: artifact.architecture } : {}),
      ...(baseArchitecture ? { baseArchitecture } : {}),
    },
    requires: {
      ...base.requires,
      // The base's estimate and twice the adapter's bytes: the pre-download figure. Once the
      // files are on disk the engine's fit report of the base's file with this adapter (its F32
      // merge growth counted) decides instead (`LocalCpuSupport.fitReports`).
      ...(baseCpu ? { cpu: { minDeviceMemoryBytes: baseCpu.minDeviceMemoryBytes + 2 * adapterBytes } } : {}),
    },
  };
}

/**
 * The tenant's artifacts as local catalog rows: only formats a local engine runs, in listing order.
 * `report` hears why an adapter with ambiguous weights has no row.
 */
export function tenantCatalogRows(artifacts: readonly TenantArtifactListing[], report: (line: string) => void = reportListingProblem): LocalCatalogModel[] {
  const byId = new Map(artifacts.map((a) => [a.id, a]));
  // Each listing's row is built once, however many adapters load over it.
  const built = new Map<TenantArtifactListing, LocalCatalogModel | null>();
  const rowOf = (listing: TenantArtifactListing): LocalCatalogModel | null => {
    const known = built.get(listing);
    if (known !== undefined) return known;
    const row = tenantRow(listing);
    built.set(listing, row);
    return row;
  };
  return artifacts
    .map((a) => (a.format === ADAPTER_FORMAT ? adapterRow(a, byId, rowOf, report) : rowOf(a)))
    .filter((row): row is LocalCatalogModel => row !== null);
}

/**
 * The rows of the artifacts a machine store HOLDS, from their `manifest.json` sidecars (the §2
 * `ArtifactManifest`, the one file `bfi ls` / `bfi serve` read too) — the ONE derivation of a
 * stored tenant row. The manifest's journey trace (`traceId`) rides onto the row, so a download
 * or serve span of a row rebuilt from disk joins the artifact's journey (`tenantRowTraceId`); a
 * legacy manifest without one gets a trace minted at the span. The manifest carries no display
 * name, parameter count or trained window, so the row computes them as an unlabelled listing
 * does: the label is the artifact id, the window the default. An adapter resolves its base
 * among the same manifests (or the catalog), in bfi's order.
 */
export function tenantRowsOfManifests(manifests: readonly ArtifactManifest[], report?: (line: string) => void): LocalCatalogModel[] {
  return tenantCatalogRows(
    manifests.map((m) => ({
      id: m.id,
      format: m.format,
      files: m.files,
      tenantId: m.tenantId,
      ...(isTraceId(m.traceId) ? { traceId: m.traceId } : {}),
      ...(m.architecture ? { architecture: m.architecture } : {}),
      ...(m.adapterOf ? { adapterOf: m.adapterOf } : {}),
      ...(m.base?.artifactId ? { baseArtifactId: m.base.artifactId } : {}),
      ...(m.base?.hfRepo ? { baseHfRepo: m.base.hfRepo } : {}),
    })),
    report,
  );
}

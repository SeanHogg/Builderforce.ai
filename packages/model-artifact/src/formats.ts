/**
 * Artifact formats and the engines that serve them — REGISTRY DATA, never a branch in a host.
 *
 * Every stage of the Own Model pipeline (docs/specs/own-model.md) reads this one table:
 * the upload store picks the magic validator from `validatorId`, serving picks an engine
 * from `runsOn`, an eval names an engine from `evalOn` (serving engines plus eval-only ones,
 * such as the notebook PyTorch), the train picker reads `trainable`, and the merge step reads
 * `mergeableInto`. Adding a format is one row here; the contract test holds every row to a
 * validator and an engine (directly, or through what it converts or merges into).
 */

/** The weight formats an enterprise can own. */
export type ArtifactFormat = 'evermind' | 'gguf' | 'onnx' | 'safetensors' | 'lora-adapter' | 'hf-bundle';

/**
 * The engines that load an artifact. `bfi` is the local GGUF engine (Synapse, VSIX, `bfi serve`).
 * `torch-notebook` is the PyTorch runtime of a generated training notebook: it EVALUATES the
 * weights it just trained (safetensors, a PEFT adapter, an HF bundle) but never serves them, so it
 * appears only in a format's `evalOn`, never in `runsOn`.
 */
export type EngineId = 'evermind-cloud' | 'evermind-browser' | 'bfi' | 'onnx-web' | 'torch-notebook';

export const ENGINE_IDS: readonly EngineId[] = ['evermind-cloud', 'evermind-browser', 'bfi', 'onnx-web', 'torch-notebook'];

/**
 * Which pure validator checks a file of this format. A bundle (`per-file`) is a directory
 * whose files are each checked by the validator their extension names.
 */
export type ValidatorId = 'evermind' | 'gguf' | 'onnx' | 'safetensors' | 'lora-safetensors' | 'json' | 'per-file';

/**
 * A file that may ride beside a single-file artifact's primary (an Evermind `tokenizer.json`),
 * matched by exact base `name` or by `ext`, and checked by its own validator.
 */
export interface ArtifactSidecar {
  name?: string;
  ext?: string;
  validatorId: Exclude<ValidatorId, 'per-file'>;
}

export interface ArtifactFormatEntry {
  id: ArtifactFormat;
  /** File extension of a single-file artifact's PRIMARY file; `null` for a directory bundle. */
  ext: string | null;
  /** The primary file's validator (`per-file` for a bundle: each member by its extension). */
  validatorId: ValidatorId;
  /** Files allowed beside the primary of a single-file artifact. Anything else is refused. */
  sidecars: readonly ArtifactSidecar[];
  /** Engines that SERVE the artifact as it is. */
  runsOn: readonly EngineId[];
  /**
   * Engines that can EVALUATE the artifact as it is: every serving engine, plus an eval-only
   * runtime (the notebook's PyTorch) for weights that are scored before their serving export.
   * Always a superset of `runsOn` (the contract test holds it).
   */
  evalOn: readonly EngineId[];
  /** A train method can produce it. */
  trainable: boolean;
  /** Formats it can be merged INTO (an adapter folded into its base). */
  mergeableInto: readonly ArtifactFormat[];
  /** Formats it is converted to before serving (the notebook's export step). An extension of
   *  the spec table: safetensors and hf-bundle have no engine of their own, so serving them
   *  means a conversion, and the contract test needs to see where they go. */
  convertsTo: readonly ArtifactFormat[];
  /** Files a bundle must contain; empty for a single-file artifact. */
  requiredFiles: readonly string[];
  /** The engine opens the required members in one directory. */
  colocated?: boolean;
  /**
   * A bundle member checked by a validator stricter than its extension's, by lowercase base name
   * (a LoRA adapter's weights must hold LoRA A/B tensors, not just be safetensors).
   */
  memberValidators?: Readonly<Record<string, Exclude<ValidatorId, 'per-file'>>>;
}

export const ARTIFACT_FORMATS: readonly ArtifactFormatEntry[] = [
  {
    id: 'evermind',
    ext: '.evermind',
    validatorId: 'evermind',
    // The BPE tokenizer an Evermind package is trained with travels beside it.
    sidecars: [{ name: 'tokenizer.json', validatorId: 'json' }],
    runsOn: ['evermind-cloud', 'evermind-browser'],
    evalOn: ['evermind-cloud', 'evermind-browser'],
    trainable: true,
    mergeableInto: [],
    convertsTo: [],
    requiredFiles: [],
  },
  {
    id: 'gguf',
    ext: '.gguf',
    validatorId: 'gguf',
    sidecars: [],
    runsOn: ['bfi'],
    evalOn: ['bfi'],
    trainable: false,
    mergeableInto: [],
    convertsTo: [],
    requiredFiles: [],
  },
  {
    id: 'onnx',
    ext: '.onnx',
    validatorId: 'onnx',
    sidecars: [],
    runsOn: ['onnx-web'],
    evalOn: ['onnx-web'],
    trainable: false,
    mergeableInto: [],
    convertsTo: [],
    requiredFiles: [],
  },
  {
    id: 'safetensors',
    ext: '.safetensors',
    validatorId: 'safetensors',
    sidecars: [],
    runsOn: [],
    // Scored in the notebook PyTorch before its GGUF / ONNX export.
    evalOn: ['torch-notebook'],
    trainable: true,
    mergeableInto: [],
    convertsTo: ['gguf', 'onnx'],
    requiredFiles: [],
  },
  {
    // A PEFT adapter: applied over its base on bfi at load, or merged into an Evermind head.
    id: 'lora-adapter',
    ext: null,
    validatorId: 'per-file',
    sidecars: [],
    runsOn: ['bfi'],
    evalOn: ['bfi', 'torch-notebook'],
    trainable: true,
    mergeableInto: ['evermind', 'safetensors', 'hf-bundle'],
    convertsTo: [],
    colocated: true,
    requiredFiles: ['adapter_config.json', 'adapter_model.safetensors'],
    memberValidators: { 'adapter_model.safetensors': 'lora-safetensors' },
  },
  {
    id: 'hf-bundle',
    ext: null,
    validatorId: 'per-file',
    sidecars: [],
    runsOn: [],
    evalOn: ['torch-notebook'],
    trainable: true,
    mergeableInto: [],
    convertsTo: ['gguf', 'onnx'],
    requiredFiles: ['config.json'],
  },
];

export const ARTIFACT_FORMAT_IDS: readonly ArtifactFormat[] = ARTIFACT_FORMATS.map((entry) => entry.id);

const BY_ID = new Map<ArtifactFormat, ArtifactFormatEntry>(ARTIFACT_FORMATS.map((entry) => [entry.id, entry]));

export function isArtifactFormat(value: unknown): value is ArtifactFormat {
  return typeof value === 'string' && BY_ID.has(value as ArtifactFormat);
}

/** The registry row for `format`. Every `ArtifactFormat` has one, so this never misses. */
export function artifactFormat(format: ArtifactFormat): ArtifactFormatEntry {
  const entry = BY_ID.get(format);
  if (!entry) throw new Error(`model-artifact: unknown format ${String(format)}`);
  return entry;
}

/**
 * The engines that run INSIDE the API (the Worker): an eval on one of these was loaded and scored
 * by the server itself, never posted by a client.
 */
export const SERVER_EVAL_ENGINES: readonly EngineId[] = ['evermind-cloud'];

/**
 * Whether a CLIENT-posted eval may stand for an artifact of `format` in the promotion gate: only
 * when no server engine can evaluate the format (`evalOn` names none of {@link SERVER_EVAL_ENGINES}).
 * A format the server can score is promoted on the server's own eval, never on a client's claim.
 */
export function acceptsClientEval(format: ArtifactFormat): boolean {
  return !artifactFormat(format).evalOn.some((engine) => SERVER_EVAL_ENGINES.includes(engine));
}

/** Every format whose client evals the promotion gate reads (registry data, for a query filter). */
export const CLIENT_EVAL_FORMATS: readonly ArtifactFormat[] = ARTIFACT_FORMATS.filter((entry) => acceptsClientEval(entry.id)).map((entry) => entry.id);

/**
 * The engines that can serve `format`, directly or after one conversion / merge step.
 * Used by the contract test and by a host that asks "can anything here run this?".
 */
export function reachableEngines(format: ArtifactFormat): EngineId[] {
  const entry = artifactFormat(format);
  const engines = new Set<EngineId>(entry.runsOn);
  for (const next of [...entry.convertsTo, ...entry.mergeableInto]) {
    for (const engine of artifactFormat(next).runsOn) engines.add(engine);
  }
  return [...engines];
}

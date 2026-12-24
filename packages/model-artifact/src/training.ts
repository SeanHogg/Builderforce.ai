/**
 * Train methods and executors — registry DATA. Which executor trains which format with
 * which method is a row here, never a branch in a host; `pickExecutor` is the whole rule.
 */
import type { ArtifactFormat } from './formats.js';

export type TrainMethod = 'rag-index' | 'lora' | 'cpt' | 'full';

export interface TrainMethodEntry {
  id: TrainMethod;
  /** The dataset shape it consumes: Q/A rows, or raw corpus text. */
  needs: 'instruction' | 'corpus';
  /** Formats its output can take. A RAG index trains no weights, so it produces none. */
  produces: readonly ArtifactFormat[];
}

export const TRAIN_METHODS: readonly TrainMethodEntry[] = [
  { id: 'rag-index', needs: 'corpus', produces: [] },
  { id: 'lora', needs: 'instruction', produces: ['lora-adapter', 'evermind'] },
  { id: 'cpt', needs: 'corpus', produces: ['evermind', 'safetensors', 'hf-bundle'] },
  { id: 'full', needs: 'instruction', produces: ['evermind', 'safetensors', 'hf-bundle'] },
];

export type TrainExecutorId = 'browser-webgpu' | 'notebook' | 'bfi-local';

export interface TrainExecutor {
  id: TrainExecutorId;
  /** `false` keeps the row in the registry without offering it (bfi-local until `bfi train` exists). */
  enabled: boolean;
  /** The `format × method` pairs it can run. */
  supports: ReadonlyArray<{ format: ArtifactFormat; method: TrainMethod }>;
}

export const TRAIN_EXECUTORS: readonly TrainExecutor[] = [
  {
    // The existing browserLoRATrainer over a tiny Evermind, plus its CPT and full rungs.
    id: 'browser-webgpu',
    enabled: true,
    supports: [
      { format: 'evermind', method: 'lora' },
      { format: 'evermind', method: 'cpt' },
      { format: 'evermind', method: 'full' },
    ],
  },
  {
    // A generated Kaggle/Colab notebook: PEFT LoRA/CPT over an HF base, merge, export, upload.
    id: 'notebook',
    enabled: true,
    supports: [
      { format: 'lora-adapter', method: 'lora' },
      { format: 'safetensors', method: 'cpt' },
      { format: 'hf-bundle', method: 'cpt' },
      { format: 'safetensors', method: 'full' },
      { format: 'hf-bundle', method: 'full' },
    ],
  },
  {
    id: 'bfi-local',
    enabled: false,
    supports: [
      { format: 'lora-adapter', method: 'lora' },
      { format: 'evermind', method: 'lora' },
    ],
  },
];

export type ExecutorPick =
  | { ok: true; executor: TrainExecutor }
  | { ok: false; reason: 'method-cannot-produce-format' | 'no-executor' | 'executor-disabled' };

/**
 * The first ENABLED executor that runs `method` into `format`. The refusal says why, so a
 * Studio can tell "not possible" apart from "possible, but not on this release".
 */
export function pickExecutor(
  format: ArtifactFormat,
  method: TrainMethod,
  /** The registry to pick from; a parameter only so the refusal paths are testable. */
  executors: readonly TrainExecutor[] = TRAIN_EXECUTORS,
): ExecutorPick {
  const methodEntry = TRAIN_METHODS.find((entry) => entry.id === method);
  if (!methodEntry || !methodEntry.produces.includes(format)) return { ok: false, reason: 'method-cannot-produce-format' };
  const capable = executors.filter((executor) =>
    executor.supports.some((pair) => pair.format === format && pair.method === method),
  );
  if (capable.length === 0) return { ok: false, reason: 'no-executor' };
  const enabled = capable.find((executor) => executor.enabled);
  return enabled ? { ok: true, executor: enabled } : { ok: false, reason: 'executor-disabled' };
}

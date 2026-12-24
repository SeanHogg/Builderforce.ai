/**
 * The browser trainer's rungs — registry DATA, not a second trainer. Each train method the
 * `browser-webgpu` executor runs (docs/specs/own-model.md §4 Train row) is one row here:
 * which dataset shape it reads and which weights it trains. The worker loop in
 * {@link ./loraEngineTrainer} is the same for every rung; only these two answers differ.
 */

import { parseCorpusJsonl, parseDatasetJsonl, type TrainMethod } from '@builderforce/model-artifact';

/** The methods that train weights in the browser (a RAG index trains none). */
export type BrowserTrainMethod = Exclude<TrainMethod, 'rag-index'>;

export interface BrowserRung {
  /** The dataset shape it reads: Q/A `DatasetRow`s, or raw `CorpusRow` text. */
  data: 'instruction' | 'corpus';
  /** `adapter`: only a LoRA A/B over the frozen base. `all`: every base parameter. */
  trainable: 'adapter' | 'all';
}

export const BROWSER_RUNGS: Readonly<Record<BrowserTrainMethod, BrowserRung>> = {
  lora: { data: 'instruction', trainable: 'adapter' },
  cpt: { data: 'corpus', trainable: 'all' },
  full: { data: 'instruction', trainable: 'all' },
};

export const DEFAULT_BROWSER_METHOD: BrowserTrainMethod = 'lora';

export function isBrowserTrainMethod(value: unknown): value is BrowserTrainMethod {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(BROWSER_RUNGS, value);
}

/** The rung for `method`; an absent method is the adapter rung (every job before Phase 5). */
export function browserRung(method: BrowserTrainMethod | undefined): BrowserRung {
  return BROWSER_RUNGS[method ?? DEFAULT_BROWSER_METHOD];
}

export interface TrainingTexts {
  texts: string[];
  /** 1-based line numbers that were not a valid row for this rung, with why. */
  errors: Array<{ line: number; reason: string }>;
}

/**
 * The dataset JSONL → the texts the trainer tokenizes. Instruction rungs read `DatasetRow`
 * (instruction, input and output joined, as the trainer always has); the corpus rung reads
 * `CorpusRow.text`. Bad lines come back as errors, never silently dropped.
 */
export function trainingTextsFromJsonl(jsonl: string, method: BrowserTrainMethod | undefined): TrainingTexts {
  if (browserRung(method).data === 'corpus') {
    const { rows, errors } = parseCorpusJsonl(jsonl);
    return { texts: rows.map((row) => row.text.trim()).filter(Boolean), errors };
  }
  const { rows, errors } = parseDatasetJsonl(jsonl);
  return {
    texts: rows.map((row) => [row.instruction, row.input, row.output].filter(Boolean).join('\n').trim()).filter(Boolean),
    errors,
  };
}

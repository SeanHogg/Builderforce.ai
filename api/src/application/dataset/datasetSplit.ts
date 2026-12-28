/**
 * Read ONE side of a dataset's deterministic split (docs/specs/own-model.md §2 `splitOf`).
 *
 * Eval reads only the `eval` side, recomputed from the seed and ratio the dataset was built
 * with (its R2 manifest, else the defaults in `datasetLayout`), so a model is never scored on
 * a row it trained on and every host agrees which rows are held out.
 */
import { parseCorpusJsonl, parseDatasetJsonl, splitOf, type CorpusRow, type DatasetRow, type Split } from '@builderforce/model-artifact';
import type { DatasetBlobStore, DatasetManifest, DatasetRecord, DatasetRepository, DatasetShape } from './datasetPorts';
import { datasetManifestKey, datasetSplitParams, parseDatasetManifest } from './datasetLayout';
import type { DatasetSplitCache } from './datasetSplitCache';

export interface DatasetSplitDeps {
  datasets: Pick<DatasetRepository, 'findForTenant'>;
  blobs: Pick<DatasetBlobStore, 'getText' | 'exists'>;
  /** Splits already computed over `blobs`; without one, every read computes its own. */
  splits?: DatasetSplitCache;
}

/** One side of a dataset, as its two stored files determine it. Shared between reads: never mutate it. */
export interface ComputedSplit {
  manifest: DatasetManifest | null;
  seed: string;
  evalRatio: number;
  /** What the JSONL holds (its manifest's `shape`; `instruction` when it has none). */
  shape: DatasetShape;
  /** The instruction rows on the requested side, in file order (empty for a corpus dataset). */
  rows: readonly DatasetRow[];
  /** The CPT corpus rows on the requested side, in file order (empty for an instruction dataset). */
  corpus: readonly CorpusRow[];
  /** Lines that were not a valid row of the dataset's shape (reported, never silently dropped). */
  invalidLines: number;
}

export type DatasetSplitRead =
  | ({ ok: true; dataset: DatasetRecord } & ComputedSplit)
  | { ok: false; code: 'dataset_not_found' | 'dataset_not_ready' | 'dataset_file_missing' };

type DatasetSplitRefusal = Extract<DatasetSplitRead, { ok: false }>;

export type EvalRowCount = { ok: true; dataset: DatasetRecord; evalRows: number } | DatasetSplitRefusal;

export async function readDatasetSplit(deps: DatasetSplitDeps, tenantId: number, datasetId: string, side: Split): Promise<DatasetSplitRead> {
  const found = await readyDataset(deps, tenantId, datasetId);
  return found.ok ? readSide(deps, found.dataset, side) : found;
}

/**
 * How many rows a dataset holds out, without reading them: the `evalRows` its build counted into the
 * manifest, with the split it wrote, once the JSONL is known to be there. A dataset whose manifest lacks the field (or that has none) is counted
 * the long way, from its split: one read of the JSONL, kept in `splits` like any other.
 */
export async function readEvalRowCount(deps: DatasetSplitDeps, tenantId: number, datasetId: string): Promise<EvalRowCount> {
  const found = await readyDataset(deps, tenantId, datasetId);
  if (!found.ok) return found;
  const { dataset } = found;
  const inMemory = deps.splits?.get(dataset.r2Key, 'eval') !== undefined;
  const manifestText = inMemory ? undefined : await deps.blobs.getText(datasetManifestKey(dataset.r2Key));
  const recorded = parseDatasetManifest(manifestText ?? null)?.evalRows;
  if (typeof recorded === 'number' && Number.isInteger(recorded) && recorded >= 0) {
    // A manifest outlives a JSONL that was deleted: the count stands only for rows that are still there.
    return (await deps.blobs.exists(dataset.r2Key)) ? { ok: true, dataset, evalRows: recorded } : { ok: false, code: 'dataset_file_missing' };
  }
  const split = await readSide(deps, dataset, 'eval', manifestText);
  // A CPT (corpus) dataset's held-out side is its corpus rows; an instruction dataset's, its Q/A rows. The other is empty.
  return split.ok ? { ok: true, dataset, evalRows: split.rows.length + split.corpus.length } : split;
}

async function readyDataset(deps: DatasetSplitDeps, tenantId: number, datasetId: string): Promise<{ ok: true; dataset: DatasetRecord } | DatasetSplitRefusal> {
  const dataset = await deps.datasets.findForTenant(tenantId, datasetId);
  if (!dataset) return { ok: false, code: 'dataset_not_found' };
  if (dataset.status !== 'ready' || !dataset.r2Key) return { ok: false, code: 'dataset_not_ready' };
  return { ok: true, dataset };
}

/** One snapshot for a comparison that must bind both sides. Compact the private parsed array
 * in place and retain only the scored prefix of the holdout, preserving file order. */
export async function readInstructionPair(deps: DatasetSplitDeps, tenantId: number, datasetId: string, limit: number) {
  const found = await readyDataset(deps, tenantId, datasetId);
  if (!found.ok) return null;
  const { dataset } = found;
  const [text, manifestText] = await Promise.all([
    deps.blobs.getText(dataset.r2Key), deps.blobs.getText(datasetManifestKey(dataset.r2Key)),
  ]);
  const manifest = parseDatasetManifest(manifestText);
  if (text === null || manifest?.shape === 'corpus') return null;
  const { seed, evalRatio } = datasetSplitParams(dataset.id, manifest);
  const { rows, errors } = parseDatasetJsonl(text);
  if (errors.length) return null;
  const held: DatasetRow[] = [];
  let trainCount = 0;
  let evalCount = 0;
  for (const row of rows) {
    if (splitOf(row, seed, evalRatio) === 'train') rows[trainCount++] = row;
    else {
      evalCount++;
      if (held.length < limit) held.push(row);
    }
  }
  if (manifest?.evalRows !== undefined && manifest.evalRows !== evalCount) return null;
  rows.length = trainCount;
  return { train: rows, held };
}

/** One side of a ready dataset; `storedManifest` is its manifest's text when the caller has read it already. */
async function readSide(deps: DatasetSplitDeps, dataset: DatasetRecord, side: Split, storedManifest?: string | null): Promise<DatasetSplitRead> {
  const known = deps.splits?.get(dataset.r2Key, side);
  if (known) return { ok: true, dataset, ...known };

  const [text, manifestText] = await Promise.all([
    deps.blobs.getText(dataset.r2Key),
    storedManifest === undefined ? deps.blobs.getText(datasetManifestKey(dataset.r2Key)) : storedManifest,
  ]);
  if (text === null) return { ok: false, code: 'dataset_file_missing' };
  const { split, total } = computeSplit(dataset.id, text, manifestText, side);
  const kept = split.rows.length + split.corpus.length;
  deps.splits?.keep(dataset.r2Key, side, split, total === 0 ? 0 : (text.length * kept) / total);
  return { ok: true, dataset, ...split };
}

/** Parse the whole file, keep `side`; `total` is how many valid rows both sides hold. */
function computeSplit(datasetId: string, text: string, manifestText: string | null, side: Split): { split: ComputedSplit; total: number } {
  const manifest = parseDatasetManifest(manifestText);
  const { seed, evalRatio } = datasetSplitParams(datasetId, manifest);
  const shape: DatasetShape = manifest?.shape === 'corpus' ? 'corpus' : 'instruction';
  const onSide = (row: DatasetRow | CorpusRow): boolean => splitOf(row, seed, evalRatio) === side;
  if (shape === 'corpus') {
    // A CPT dataset (method `cpt`) holds raw text: eval scores it by perplexity, not by Q/A.
    const parsed = parseCorpusJsonl(text);
    return { split: { manifest, seed, evalRatio, shape, rows: [], corpus: parsed.rows.filter(onSide), invalidLines: parsed.errors.length }, total: parsed.rows.length };
  }
  const parsed = parseDatasetJsonl(text);
  return { split: { manifest, seed, evalRatio, shape, rows: parsed.rows.filter(onSide), corpus: [], invalidLines: parsed.errors.length }, total: parsed.rows.length };
}

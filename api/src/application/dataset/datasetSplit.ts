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
  blobs: Pick<DatasetBlobStore, 'getText'>;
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

export async function readDatasetSplit(deps: DatasetSplitDeps, tenantId: number, datasetId: string, side: Split): Promise<DatasetSplitRead> {
  const dataset = await deps.datasets.findForTenant(tenantId, datasetId);
  if (!dataset) return { ok: false, code: 'dataset_not_found' };
  if (dataset.status !== 'ready' || !dataset.r2Key) return { ok: false, code: 'dataset_not_ready' };
  const known = deps.splits?.get(dataset.r2Key, side);
  if (known) return { ok: true, dataset, ...known };

  const [text, manifestText] = await Promise.all([
    deps.blobs.getText(dataset.r2Key),
    deps.blobs.getText(datasetManifestKey(dataset.r2Key)),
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

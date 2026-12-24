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

export interface DatasetSplitDeps {
  datasets: Pick<DatasetRepository, 'findForTenant'>;
  blobs: Pick<DatasetBlobStore, 'getText'>;
}

export type DatasetSplitRead =
  | {
      ok: true;
      dataset: DatasetRecord;
      manifest: DatasetManifest | null;
      seed: string;
      evalRatio: number;
      /** What the JSONL holds (its manifest's `shape`; `instruction` when it has none). */
      shape: DatasetShape;
      /** The instruction rows on the requested side, in file order (empty for a corpus dataset). */
      rows: DatasetRow[];
      /** The CPT corpus rows on the requested side, in file order (empty for an instruction dataset). */
      corpus: CorpusRow[];
      /** Lines that were not a valid row of the dataset's shape (reported, never silently dropped). */
      invalidLines: number;
    }
  | { ok: false; code: 'dataset_not_found' | 'dataset_not_ready' | 'dataset_file_missing' };

export async function readDatasetSplit(deps: DatasetSplitDeps, tenantId: number, datasetId: string, side: Split): Promise<DatasetSplitRead> {
  const dataset = await deps.datasets.findForTenant(tenantId, datasetId);
  if (!dataset) return { ok: false, code: 'dataset_not_found' };
  if (dataset.status !== 'ready' || !dataset.r2Key) return { ok: false, code: 'dataset_not_ready' };
  const [text, manifestText] = await Promise.all([
    deps.blobs.getText(dataset.r2Key),
    deps.blobs.getText(datasetManifestKey(dataset.r2Key)),
  ]);
  if (text === null) return { ok: false, code: 'dataset_file_missing' };
  const manifest = parseDatasetManifest(manifestText);
  const { seed, evalRatio } = datasetSplitParams(dataset.id, manifest);
  const shape: DatasetShape = manifest?.shape === 'corpus' ? 'corpus' : 'instruction';
  if (shape === 'corpus') {
    // A CPT dataset (method `cpt`) holds raw text: eval scores it by perplexity, not by Q/A.
    const parsed = parseCorpusJsonl(text);
    const corpus = parsed.rows.filter((row) => splitOf(row, seed, evalRatio) === side);
    return { ok: true, dataset, manifest, seed, evalRatio, shape, rows: [], corpus, invalidLines: parsed.errors.length };
  }
  const parsed = parseDatasetJsonl(text);
  const rows = parsed.rows.filter((row) => splitOf(row, seed, evalRatio) === side);
  return { ok: true, dataset, manifest, seed, evalRatio, shape, rows, corpus: [], invalidLines: parsed.errors.length };
}

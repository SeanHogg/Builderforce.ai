/**
 * Where a dataset lives in R2 and how it is split (docs/specs/own-model.md §2–§4).
 *
 * The JSONL key is the existing ide dataset layout, `datasets/<projectId>/<id>.jsonl`
 * (relative to the IDE prefix, exactly as `ide_datasets.r2_key` has always stored it); the
 * manifest sits beside it. A dataset written before manifests existed splits on the defaults
 * below, so its held-out set is still deterministic.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { DatasetManifest } from './datasetPorts';

/** The share of rows held out for eval when a build does not say. */
export const DEFAULT_EVAL_RATIO = 0.1;

export function datasetJsonlKey(projectId: number, datasetId: string): string {
  return `datasets/${String(projectId)}/${datasetId}.jsonl`;
}

export function datasetManifestKey(jsonlKey: string): string {
  return jsonlKey.replace(/\.jsonl$/, '') + '.manifest.json';
}

/** The split a dataset was built with: its manifest, else the dataset id as seed and the default ratio. */
export function datasetSplitParams(datasetId: string, manifest: Pick<DatasetManifest, 'seed' | 'evalRatio'> | null): { seed: string; evalRatio: number } {
  if (manifest && typeof manifest.seed === 'string' && manifest.seed && Number.isFinite(manifest.evalRatio)) {
    return { seed: manifest.seed, evalRatio: manifest.evalRatio };
  }
  return { seed: datasetId, evalRatio: DEFAULT_EVAL_RATIO };
}

/** The manifest JSON as stored, or null when absent or unreadable (the caller falls back to the defaults). */
export function parseDatasetManifest(text: string | null): DatasetManifest | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<DatasetManifest>;
    if (!value || typeof value !== 'object' || value.version !== 1 || typeof value.seed !== 'string') return null;
    return value as DatasetManifest;
  } catch (err) {
    // A corrupt manifest must not make the dataset unusable: report it, then split on the defaults.
    reportCaughtError(err, { source: 'dataset.datasetLayout', operation: 'parseDatasetManifest', level: 'warning' });
    return null;
  }
}

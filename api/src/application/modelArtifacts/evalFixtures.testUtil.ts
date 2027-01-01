/**
 * Eval fixtures shared by the evaluateArtifact / recordClientEval / promotion tests: one stored
 * artifact and one ready dataset whose manifest fixes the split seed and ratio.
 */
import { artifactDigest as packageArtifactDigest, splitOf, toDatasetJsonl, type ArtifactFormat, type DatasetRow } from '@builderforce/model-artifact';
import { sha256Bytes, sha256Hex } from '../../domain/shared/hash';
import { FakeArtifactRepository } from './modelArtifactFakes.testUtil';

/** The package's artifact digest with the api's sha256 — what the use cases compute. */
export const artifactDigest = (manifest: Parameters<typeof packageArtifactDigest>[0]) => packageArtifactDigest(manifest, sha256Bytes);
import { FakeDatasetBlobs, FakeDatasetRepository } from '../dataset/datasetFakes.testUtil';
import { datasetManifestKey } from '../dataset/datasetLayout';

export const EVAL_TRACE = 'abcdefabcdefabcdefabcdefabcdefab';
export const EVAL_SEED = 'seed-1';
export const EVAL_RATIO = 0.3;
export const EVAL_FILES = [{ path: 'model.evermind', sha256: 'aa', bytes: 8 }];

/** 40 rows, `question N` → `answer N`. */
export const EVAL_DATASET_ROWS: DatasetRow[] = Array.from({ length: 40 }, (_, i) => ({ instruction: `question ${i}`, output: `answer ${i}` }));
export const EVAL_SPLIT_ROWS = EVAL_DATASET_ROWS.filter((r) => splitOf(r, EVAL_SEED, EVAL_RATIO) === 'eval');
export const TRAIN_SPLIT_ROWS = EVAL_DATASET_ROWS.filter((r) => splitOf(r, EVAL_SEED, EVAL_RATIO) === 'train');

export async function seedEvalArtifact(artifacts: FakeArtifactRepository, id: string, format: ArtifactFormat = 'evermind', tenantId = 7): Promise<void> {
  await artifacts.insert({
    id, tenantId, format, architecture: null, baseArtifactId: null, baseHfRepo: null, baseRevision: null,
    baseFingerprint: null, adapterOf: null, r2Prefix: `models/${tenantId}/${id}`,
    manifest: { id, tenantId, format, architecture: '', files: EVAL_FILES, license: '', provenance: {} },
    license: null, sourceJobId: null, sourceDatasetId: null, datasetDigest: null, traceId: EVAL_TRACE, createdBy: null,
  });
}

/** Dataset `ds-1` on project 3 of tenant 7, with its JSONL and manifest (seed, ratio AND the JSONL digest) in the blob fake. */
export async function seedEvalDataset(): Promise<{ datasets: FakeDatasetRepository; blobs: FakeDatasetBlobs; digest: string }> {
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  const blobs = new FakeDatasetBlobs();
  const key = 'datasets/3/ds-1.jsonl';
  await datasets.insert({
    id: 'ds-1', projectId: 3, name: 'd', description: null, capabilityPrompt: 'c', r2Key: key,
    exampleCount: EVAL_DATASET_ROWS.length, status: 'ready', classifications: null, usePolicy: null, sourceSessionId: null, sourceObjectId: null, traceId: EVAL_TRACE,
  });
  const jsonl = toDatasetJsonl(EVAL_DATASET_ROWS);
  await blobs.putText(key, jsonl, 'application/jsonl');
  const digest = await sha256Hex(jsonl);
  await blobs.putText(datasetManifestKey(key), JSON.stringify({ version: 1, seed: EVAL_SEED, evalRatio: EVAL_RATIO, digest }), 'application/json');
  return { datasets, blobs, digest };
}

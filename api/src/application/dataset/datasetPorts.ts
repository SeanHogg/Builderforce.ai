/**
 * The Own Model dataset seams (docs/specs/own-model.md §4, Knowledge → dataset): the
 * `ide_datasets` record a built dataset becomes, its R2 manifest, and the two ports the
 * dataset use cases depend on — the `ide_datasets` repository
 * (`infrastructure/dataset/ideDatasetDbRepository.ts`) and the text blob store the JSONL lives
 * in (`infrastructure/dataset/r2DatasetBlobStore.ts`). Types only — no behaviour lives here.
 */
import type { ColumnClassification, DatasetUsePolicy } from '@builderforce/creation-canvas-contract';

export type DatasetStatus = 'generating' | 'ready' | 'error';

/** One `ide_datasets` row, as the use cases see it. */
export interface DatasetRecord {
  id: string;
  projectId: number;
  name: string;
  description: string | null;
  capabilityPrompt: string;
  /** The JSONL key, relative to the IDE prefix (`datasets/<projectId>/<id>.jsonl`); '' while generating. */
  r2Key: string;
  exampleCount: number;
  status: string;
  classifications: ColumnClassification[] | null;
  usePolicy: DatasetUsePolicy | null;
  sourceSessionId: string | null;
  sourceObjectId: string | null;
  /** The Own Model journey trace (§4a), minted when the dataset is built. */
  traceId: string | null;
}

export type NewDatasetRecord = DatasetRecord;

export type DatasetPatch = Partial<Pick<DatasetRecord, 'r2Key' | 'exampleCount' | 'status' | 'traceId'>>;

export interface DatasetRepository {
  insert(record: NewDatasetRecord): Promise<void>;
  update(id: string, patch: DatasetPatch): Promise<void>;
  /** Tenant-scoped through the dataset's project: another tenant's id reads as absent. */
  findForTenant(tenantId: number, id: string): Promise<DatasetRecord | null>;
}

export interface DatasetBlobStore {
  putText(key: string, text: string, contentType: string): Promise<void>;
  getText(key: string): Promise<string | null>;
  /** Is the object there? Its body is not read. */
  exists(key: string): Promise<boolean>;
}

/** What the JSONL holds: `DatasetRow` (instruction tuning) or `CorpusRow` (continued pre-training). */
export type DatasetShape = 'instruction' | 'corpus';

/**
 * The manifest written beside the JSONL (`<id>.manifest.json`): the split seed and ratio
 * every host recomputes the held-out set from, the JSONL digest, and the journey trace.
 * Kept in R2 rather than in new columns, so the split needs no migration.
 */
export interface DatasetManifest {
  version: 1;
  datasetId: string;
  source: string;
  shape: DatasetShape;
  rows: number;
  trainRows: number;
  evalRows: number;
  seed: string;
  evalRatio: number;
  /** sha256 hex of the JSONL bytes. */
  digest: string;
  bytes: number;
  traceId: string;
}

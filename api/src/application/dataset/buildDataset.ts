/**
 * buildDataset — the ONE way a training dataset is made (docs/specs/own-model.md §4,
 * Knowledge → dataset). Every source — the project knowledge, scored run traces, a canvas
 * import, a generated set — comes through here, chosen from the source registry by id:
 *
 *   1. the source adapter collects `DatasetRow`s (and its own corpus text for CPT);
 *   2. the rows are serialised as JSONL of the shape the train method needs
 *      (`TRAIN_METHODS[method].needs`), digested (sha256) and split (`splitOf`, seed + ratio);
 *   3. the JSONL goes to R2 at the ide dataset layout, with a manifest beside it holding the
 *      seed, ratio, counts, digest and trace;
 *   4. the `ide_datasets` row records it `ready` with its example count and the journey trace.
 *
 * A source that reserves its row (`generate`) has the row inserted as `generating` first and
 * marked `error` on failure; any other source writes its row only once its rows exist.
 * The governance gate (`evaluateTrainingDataset`) still runs at `POST /training`, over the
 * classification and policy this row records.
 *
 * Every call emits ONE `own_model.dataset` span (§4a) on the trace it mints — on failure too.
 */
import { TRAIN_METHODS, splitOf, startStage, toCorpusJsonl, toDatasetJsonl, type CorpusRow, type DatasetRow, type TrainMethod } from '@builderforce/model-artifact';
import { sha256HexBytes } from '../../domain/shared/hash';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from '../modelArtifacts/ownModelSpanSink';
import type { DatasetBlobStore, DatasetManifest, DatasetRepository, DatasetShape } from './datasetPorts';
import { DEFAULT_EVAL_RATIO, datasetJsonlKey, datasetManifestKey } from './datasetLayout';
import { DATASET_SOURCES, datasetSource } from './sources';
import type { DatasetSourceEntry, DatasetSourceInput, DatasetSourceMeta, DatasetSourcePorts } from './sources/datasetSource';

export interface BuildDatasetDeps {
  datasets: DatasetRepository;
  blobs: DatasetBlobStore;
  sources: DatasetSourcePorts;
  spans?: OwnModelSpanSink;
  /** Injected for tests; default the registry, crypto.randomUUID, Date.now and a random trace. */
  registry?: readonly DatasetSourceEntry[];
  newId?: () => string;
  newTraceId?: () => string;
  clock?: () => number;
}

export interface BuildDatasetInput {
  tenantId: number;
  projectId: number;
  source: string;
  name?: string | null;
  method?: TrainMethod;
  options?: Record<string, unknown>;
  /** Share of rows held out for eval; default {@link DEFAULT_EVAL_RATIO}. */
  evalRatio?: number;
  /** Split seed; default the dataset id. */
  seed?: string | null;
}

export interface BuildDatasetHooks {
  /** Progress from a long-running source (the generate route streams it). */
  onStatus?: (message: string) => void;
}

export type BuildDatasetFailureCode = 'unknown_source' | 'invalid_options' | 'invalid_group' | 'empty' | 'source_failed' | 'storage_failed';

export type BuildDatasetResult =
  | { ok: true; datasetId: string; traceId: string; manifest: DatasetManifest }
  | { ok: false; code: BuildDatasetFailureCode; error: string; traceId: string; datasetId?: string };

const SOURCE = 'dataset.buildDataset';
const JSONL = 'application/jsonl';

/** Raw text for a corpus method when the source had none of its own. */
function corpusFromRows(rows: readonly DatasetRow[]): CorpusRow[] {
  return rows.map((r) => ({ text: [r.instruction, r.input ?? '', r.output].filter(Boolean).join('\n'), ...(r.group !== undefined ? { group: r.group } : {}) }));
}

function clampRatio(ratio: number | undefined): number {
  return typeof ratio === 'number' && Number.isFinite(ratio) ? Math.min(Math.max(ratio, 0), 0.5) : DEFAULT_EVAL_RATIO;
}

export async function buildDataset(deps: BuildDatasetDeps, input: BuildDatasetInput, hooks: BuildDatasetHooks = {}): Promise<BuildDatasetResult> {
  const clock = deps.clock ?? wallClock;
  const traceId = (deps.newTraceId ?? newOwnModelTraceId)();
  const timer = startStage('dataset', traceId, clock);
  const startedAt = clock();
  const metrics = { source: input.source, sourceItems: 0, rows: 0, trainRows: 0, evalRows: 0, bytes: 0, rowsPerSec: 0 };
  let reservedId: string | null = null;

  const fail = async (code: BuildDatasetFailureCode, error: string): Promise<BuildDatasetResult> => {
    if (reservedId) {
      try {
        await deps.datasets.update(reservedId, { status: 'error' });
      } catch (err) {
        reportCaughtError(err, { source: SOURCE, operation: 'markError', context: { datasetId: reservedId } });
      }
    }
    await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics, `${code}: ${error}`));
    return { ok: false, code, error, traceId, ...(reservedId ? { datasetId: reservedId } : {}) };
  };

  const entry = datasetSource(input.source, deps.registry ?? DATASET_SOURCES);
  if (!entry) return fail('unknown_source', `unknown dataset source: ${input.source}`);
  const method: TrainMethod = input.method ?? 'lora';
  const methodEntry = TRAIN_METHODS.find((m) => m.id === method);
  if (!methodEntry) return fail('invalid_options', `unknown train method: ${String(method)}`);

  const id = (deps.newId ?? (() => crypto.randomUUID()))();
  const sourceInput: DatasetSourceInput = {
    tenantId: input.tenantId,
    projectId: input.projectId,
    name: input.name ?? null,
    method,
    options: input.options ?? {},
    ...(hooks.onStatus ? { onStatus: hooks.onStatus } : {}),
  };
  const rowFields = (meta: DatasetSourceMeta) => ({
    name: meta.name,
    description: meta.description ?? null,
    capabilityPrompt: meta.capabilityPrompt,
    classifications: meta.classifications ?? null,
    usePolicy: meta.usePolicy ?? null,
    sourceSessionId: meta.sourceSessionId ?? null,
    sourceObjectId: meta.sourceObjectId ?? null,
  });

  try {
    if (entry.reservesRow) {
      const meta = entry.reserveMeta?.(sourceInput) ?? { name: input.name?.trim() || input.source, capabilityPrompt: '' };
      await deps.datasets.insert({ id, projectId: input.projectId, ...rowFields(meta), r2Key: '', exampleCount: 0, status: 'generating', traceId });
      reservedId = id;
    }

    const collected = await entry.collect(sourceInput, deps.sources);
    if (!collected.ok) return fail(collected.code, collected.error);
    metrics.sourceItems = collected.sourceItems;

    const shape: DatasetShape = methodEntry.needs === 'corpus' ? 'corpus' : 'instruction';
    const records: Array<DatasetRow | CorpusRow> = shape === 'corpus' ? (collected.corpus ?? corpusFromRows(collected.rows)) : collected.rows;
    if (records.length === 0) return fail('empty', 'the source produced no rows');
    const jsonl = shape === 'corpus' ? toCorpusJsonl(records as CorpusRow[]) : toDatasetJsonl(records as DatasetRow[]);
    const bytes = new TextEncoder().encode(jsonl);
    const seed = input.seed?.trim() || id;
    const evalRatio = clampRatio(input.evalRatio);
    const evalRows = records.filter((r) => splitOf(r, seed, evalRatio) === 'eval').length;

    metrics.rows = records.length;
    metrics.evalRows = evalRows;
    metrics.trainRows = records.length - evalRows;
    metrics.bytes = bytes.byteLength;

    const r2Key = datasetJsonlKey(input.projectId, id);
    const manifest: DatasetManifest = {
      version: 1,
      datasetId: id,
      source: entry.id,
      shape,
      rows: records.length,
      trainRows: metrics.trainRows,
      evalRows,
      seed,
      evalRatio,
      digest: await sha256HexBytes(bytes),
      bytes: bytes.byteLength,
      traceId,
    };
    await deps.blobs.putText(r2Key, jsonl, JSONL);
    await deps.blobs.putText(datasetManifestKey(r2Key), JSON.stringify(manifest), 'application/json');

    if (reservedId) {
      await deps.datasets.update(id, { r2Key, exampleCount: records.length, status: 'ready', traceId });
    } else {
      await deps.datasets.insert({ id, projectId: input.projectId, ...rowFields(collected.meta), r2Key, exampleCount: records.length, status: 'ready', traceId });
    }

    const elapsedSec = Math.max(clock() - startedAt, 1) / 1000;
    metrics.rowsPerSec = Math.round((records.length / elapsedSec) * 100) / 100;
    await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics));
    return { ok: true, datasetId: id, traceId, manifest };
  } catch (err) {
    reportCaughtError(err, { source: SOURCE, operation: 'build', context: { tenantId: input.tenantId, projectId: input.projectId, source: input.source } });
    return fail('storage_failed', err instanceof Error && err.message ? err.message : 'the dataset could not be stored');
  }
}

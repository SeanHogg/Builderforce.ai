/**
 * The `own_model.artifact` span of a chunked-upload step that FAILED before (or outside) the one
 * registration path (`intakeArtifact`, which records its own). Every refusal of init / part /
 * complete / drop is visible on the journey's trace (docs/specs/own-model.md §4a), never only as an
 * HTTP status. The span carries the stage's required metrics (zeroed — nothing was stored) plus
 * `operation`, and `error` = `<code>: <reason>`.
 *
 * ONE journey, ONE trace: the trace is the upload's own (`UploadSessionRecord.traceId`, fixed at
 * init), so this module never mints one per span. Only a request naming no upload the caller
 * can see has no journey to join; {@link orphanUploadTrace} is that one case.
 */
import { startStage } from '@builderforce/model-artifact';
import type { StoreArtifactDeps } from '../artifactIntake';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock } from '../ownModelSpanSink';

export type ChunkedOperation = 'init' | 'uploadPart' | 'complete' | 'abort' | 'dropSession';

export interface ChunkedFailure {
  tenantId: number;
  /** The upload's journey trace. */
  traceId: string;
  format: string | null;
  operation: ChunkedOperation;
  code: string;
  reason: string;
}

/** The trace of a refusal for an upload id the caller cannot see: it belongs to no journey. */
export function orphanUploadTrace(): string {
  return newOwnModelTraceId();
}

export async function chunkedFailureSpan(deps: Pick<StoreArtifactDeps, 'spans' | 'clock'>, failure: ChunkedFailure): Promise<void> {
  const timer = startStage('artifact', failure.traceId, deps.clock ?? wallClock);
  const metrics = { format: failure.format ?? '', files: 0, bytes: 0, validateMs: 0, digestMs: 0, uploadMs: 0, operation: failure.operation };
  await emitOwnModelSpan(deps.spans, failure.tenantId, timer.finish(metrics, `${failure.code}: ${failure.reason}`));
}

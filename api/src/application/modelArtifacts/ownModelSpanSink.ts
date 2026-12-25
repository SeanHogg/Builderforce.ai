/**
 * The ONE way the API records an Own Model stage span in-process (docs/specs/own-model.md §4a).
 * Clients post the same `OwnModelSpan` to `POST /api/telemetry/spans`; the API writes it through
 * this port (implemented in `infrastructure/modelArtifacts/ownModelSpanDbSink.ts`), so both
 * land as the same `telemetry_spans` row (`application/telemetry/telemetrySpanRow.ts`).
 *
 * Recording a metric must never fail the stage it measures, nor slow it: {@link emitOwnModelSpan}
 * REPORTS a failed write, and inside a request hands the write to `waitUntil` instead of holding
 * the response for it.
 */
import { mintTraceId, type OwnModelSpan } from '@builderforce/model-artifact';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { deferPastResponse } from '../shared/requestScope';

export interface OwnModelSpanSink {
  write(tenantId: number, span: OwnModelSpan): Promise<void>;
}

/** The wall clock every API stage timer runs on (injected in tests). */
export const wallClock = (): number => Date.now();

/**
 * A fresh journey trace id when the caller has none: 16 bytes from `crypto.getRandomValues` (a trace
 * id names a journey other tenants must not guess; `Math.random` is not a CSPRNG), fed one byte per
 * draw to the package's `mintTraceId` (`byte / 256` → `floor(·*256)` returns the byte exactly).
 */
export function newOwnModelTraceId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let i = 0;
  return mintTraceId(() => bytes[i++]! / 256);
}

/**
 * Record `span`. In a request the write finishes past the response and this resolves at once; with
 * no invocation to attach to (a test, a non-Worker caller) it is awaited, so it is never lost.
 */
export async function emitOwnModelSpan(sink: OwnModelSpanSink | undefined, tenantId: number, span: OwnModelSpan): Promise<void> {
  if (!sink) return;
  const write = writeReported(sink, tenantId, span);
  if (!deferPastResponse(write)) await write;
}

async function writeReported(sink: OwnModelSpanSink, tenantId: number, span: OwnModelSpan): Promise<void> {
  try {
    await sink.write(tenantId, span);
  } catch (err) {
    reportCaughtError(err, { source: 'modelArtifacts.ownModelSpanSink', operation: 'write', context: { tenantId, kind: span.kind }, level: 'warning' });
  }
}

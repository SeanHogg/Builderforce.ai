/**
 * Which own-model weights a caller may load in the Worker, and where a cloud serve's metrics go
 * (docs/specs/own-model.md §4 Serve, §4a `own_model.serve`).
 *
 * The Evermind vendor loads whatever R2 prefix an `evermind/<ref>` model names. A ref therefore
 * has to be checked against the CALLER's tenant before any byte is read: a prefix is the
 * caller's when its layout names the tenant (`models/<t>/`, `evermind-models/<t>/`, the
 * tenant's project Evermind versions — `isTenantEvermindRef`), or when `model_artifacts`
 * holds a row for exactly that prefix under the caller's tenant (a legacy prefix whose path
 * carries no tenant id). Anything else is refused, typed, by the vendor.
 *
 * Pure: the artifact lookup, the span sink, the background runner and the clock are injected
 * (`infrastructure/modelArtifacts/ownModelRefScopeBinding.ts` binds them for the gateway).
 */
import { startStage, type MetricValue } from '@builderforce/model-artifact';
import { isTenantEvermindRef, normaliseArtifactPath } from './artifactLayout';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from './ownModelSpanSink';
import { reportCaughtError } from '../observability/caughtErrorReporter';

/** What one cloud serve of an own model measured (the `own_model.serve` required keys). */
export interface OwnModelServeMetrics {
  /** The `EngineId` that ran it (`evermind-cloud`). */
  engine: string;
  /** Wall time to have the weights resident (0 on a warm isolate). */
  loadMs: number;
  /** Request start to the first token the caller receives (the whole generation for a non-streaming engine). */
  firstTokenMs: number;
  decodeTokensPerSec: number;
  /** The weights were already resident in this isolate. */
  cacheHit: boolean;
  /** Bytes of the resident model, when the engine knows them. */
  residentBytes?: number;
  outputTokens?: number;
}

/** Finishes one serve span: on success with the metrics, on failure with the error too. */
export type FinishOwnModelServe = (metrics: Partial<OwnModelServeMetrics> & Pick<OwnModelServeMetrics, 'engine'>, error?: unknown) => void;

export interface OwnModelRefScope {
  /** Whether the caller's tenant owns the weights at `ref` (an R2 prefix). */
  owns(ref: string): Promise<boolean>;
  /** Start timing a serve of `ref`; the returned finisher records it in the background. */
  beginServe?(ref: string, model: string): FinishOwnModelServe;
}

/** The artifact row stored at exactly `r2Prefix` for `tenantId`, or null. */
export type FindArtifactByPrefix = (tenantId: number, r2Prefix: string) => Promise<{ traceId: string | null } | null>;

export interface OwnModelRefScopeDeps {
  /** The caller's tenant; null (an internal, tenant-less proxy) owns no own-model weights. */
  tenantId: number | null;
  findByPrefix?: FindArtifactByPrefix;
  spans?: OwnModelSpanSink;
  /** Keeps a span write alive past the response (`deferPastResponse`); absent ⇒ it simply runs. */
  defer?: (task: Promise<unknown>) => boolean;
  clock?: () => number;
}

/** The `own_model.serve` span's host for a serve in the Worker. */
export const CLOUD_SERVE_HOST = 'cloud';

export function ownModelRefScope(deps: OwnModelRefScopeDeps): OwnModelRefScope {
  const { tenantId, findByPrefix } = deps;
  const clock = deps.clock ?? wallClock;

  const owns = async (ref: string): Promise<boolean> => {
    if (tenantId == null) return false;
    if (isTenantEvermindRef(tenantId, ref)) return true;
    if (!findByPrefix || normaliseArtifactPath(ref) !== ref) return false;
    return (await findByPrefix(tenantId, ref)) !== null;
  };

  const traceOf = async (ref: string): Promise<string> => {
    if (tenantId == null || !findByPrefix) return newOwnModelTraceId();
    try {
      const artifact = await findByPrefix(tenantId, ref);
      return artifact?.traceId || newOwnModelTraceId();
    } catch (err) {
      // The span is still written, on a fresh trace: a failed lookup must not lose the metric.
      reportCaughtError(err, { source: 'modelArtifacts.ownModelRefScope', operation: 'traceOf', context: { tenantId }, level: 'warning' });
      return newOwnModelTraceId();
    }
  };

  const beginServe = (ref: string, model: string): FinishOwnModelServe => {
    // The trace id is read when the span is written (off the response path); the timer starts now.
    const timer = startStage('serve', '', clock);
    return (metrics, error) => {
      if (tenantId == null || !deps.spans) return;
      const attributes: Record<string, MetricValue> = { host: CLOUD_SERVE_HOST };
      for (const [key, value] of Object.entries(metrics)) {
        if (value !== undefined && key !== 'outputTokens') attributes[key] = value;
      }
      const span = timer.finish(attributes, error, {
        model,
        ...(metrics.outputTokens !== undefined ? { outputTokens: metrics.outputTokens } : {}),
      });
      const write = traceOf(ref).then((traceId) => emitOwnModelSpan(deps.spans, tenantId, { ...span, traceId }));
      deps.defer?.(write);
    };
  };

  return { owns, beginServe };
}

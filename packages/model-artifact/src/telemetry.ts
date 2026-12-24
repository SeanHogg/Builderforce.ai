/**
 * Performance metrics at every Own Model stage (docs/specs/own-model.md §4a).
 *
 * Each stage emits ONE span on the existing span store (`telemetry_spans`, kind
 * `own_model.<stage>`), keyed by one trace id minted when the dataset is built, so a single
 * `GET /api/telemetry/spans?traceId=` returns the whole journey. The required metric keys
 * per stage are registry data here, so every host (API, web, VSIX/Synapse, notebook, bfi)
 * records the same keys. Pure: the clock and the random source are injected.
 */

export type OwnModelStage = 'dataset' | 'train' | 'artifact' | 'eval' | 'register' | 'download' | 'serve' | 'route';

export interface OwnModelStageEntry {
  id: OwnModelStage;
  /** The span `kind` this stage writes. */
  kind: `own_model.${OwnModelStage}`;
  /** Attribute keys every span of this stage must carry. Extra keys (eval metric values) are allowed. */
  requiredMetrics: readonly string[];
}

export const OWN_MODEL_STAGES: readonly OwnModelStageEntry[] = [
  {
    id: 'dataset',
    kind: 'own_model.dataset',
    requiredMetrics: ['source', 'sourceItems', 'rows', 'trainRows', 'evalRows', 'bytes', 'rowsPerSec'],
  },
  {
    id: 'train',
    kind: 'own_model.train',
    requiredMetrics: [
      'method', 'executor', 'format', 'base', 'device', 'steps', 'epochs', 'tokens',
      'tokensPerSec', 'wallMs', 'peakMemoryBytes', 'finalLoss', 'cancelled',
    ],
  },
  {
    id: 'artifact',
    kind: 'own_model.artifact',
    requiredMetrics: ['format', 'files', 'bytes', 'validateMs', 'digestMs', 'uploadMs'],
  },
  {
    // The metric values themselves (exact, rougeL, …) ride along as extra keys.
    id: 'eval',
    kind: 'own_model.eval',
    requiredMetrics: ['engine', 'rows', 'scored', 'loadMs', 'latencyP50Ms', 'latencyP95Ms', 'tokensPerSec'],
  },
  {
    id: 'register',
    kind: 'own_model.register',
    requiredMetrics: ['format', 'live', 'promotionPassed'],
  },
  {
    // A host bringing the artifact's files onto the machine, each verified against its digest
    // (`digestStream.ts`). `outcome` is `verified` or `failed`; a failed download carries `error`.
    id: 'download',
    kind: 'own_model.download',
    requiredMetrics: ['host', 'files', 'bytes', 'digestAlg', 'outcome'],
  },
  {
    id: 'serve',
    kind: 'own_model.serve',
    requiredMetrics: ['engine', 'host', 'loadMs', 'firstTokenMs', 'decodeTokensPerSec', 'residentBytes', 'cacheHit'],
  },
  {
    id: 'route',
    kind: 'own_model.route',
    requiredMetrics: ['role', 'candidates', 'chosen', 'reason', 'decisionMs'],
  },
];

export type MetricValue = number | string | boolean;

/** The `POST /api/telemetry/spans` ingest body (telemetryRoutes `SpanBody`) plus `attributes`. */
export interface OwnModelSpan {
  kind: string;
  traceId: string;
  workflowId?: string;
  taskId?: string;
  description?: string;
  ts: string;
  durationMs: number;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  error?: string;
  attributes: Record<string, MetricValue>;
}

/** Optional span fields a stage owner may set alongside its metrics. */
export type OwnModelSpanExtras = Pick<
  OwnModelSpan,
  'workflowId' | 'taskId' | 'description' | 'model' | 'inputTokens' | 'outputTokens' | 'estimatedCostUsd'
>;

const STAGE_BY_ID = new Map<OwnModelStage, OwnModelStageEntry>(OWN_MODEL_STAGES.map((entry) => [entry.id, entry]));

export function ownModelStage(stage: OwnModelStage): OwnModelStageEntry {
  const entry = STAGE_BY_ID.get(stage);
  if (!entry) throw new Error(`model-artifact: unknown stage ${String(stage)}`);
  return entry;
}

/** A W3C trace id: 32 lowercase hex characters from an injected `[0, 1)` random source. */
export function mintTraceId(random: () => number): string {
  let out = '';
  for (let i = 0; i < 16; i++) out += Math.floor(random() * 256).toString(16).padStart(2, '0');
  return out;
}

/**
 * The ONE fresh W3C trace id every host mints when it has none: 32 lowercase hex characters from
 * the platform's crypto random source (`crypto.getRandomValues`, browser and Node alike) — never
 * `Math.random`. The only impure function here; {@link mintTraceId} stays the injectable form.
 */
export function randomTraceId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The attribute that lists required keys a span was finished without. */
export const MISSING_METRICS_ATTRIBUTE = 'missingMetrics';

export interface StageTimer {
  /**
   * Build the stage's span. A failed stage still finishes (pass `error`); missing required
   * keys are LISTED in `missingMetrics`, never thrown, so a failure mid-stage is still recorded.
   */
  finish(metrics: Record<string, MetricValue>, error?: unknown, extras?: OwnModelSpanExtras): OwnModelSpan;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return typeof error === 'string' ? error : String(error);
}

/** What every `own_model.download` span reports besides its outcome. */
export interface DownloadSpanMetrics {
  /** Who downloaded (`vsix`, `web`, `agent-runtime`, ...). */
  host: string;
  files: number;
  bytes: number;
  /** The files' digest algorithm(s) (`digestAlgSummary`), `unknown` before any was resolved. */
  digestAlg: string;
}

/** Finish a `download` stage: `outcome` is `verified`, or `failed` with the error. */
export function finishDownloadStage(timer: StageTimer, metrics: DownloadSpanMetrics, error?: unknown, extras?: OwnModelSpanExtras): OwnModelSpan {
  return timer.finish({ ...metrics, outcome: error === undefined ? 'verified' : 'failed' }, error, extras);
}

/** Where a download's span goes: the artifact's journey trace, and the host's poster. */
export interface DownloadSpanSink {
  traceId: string;
  post(span: OwnModelSpan): void;
  /** Milliseconds; default `Date.now`. */
  clock?: () => number;
}

/**
 * Run `work` (a download) and, with a `sink`, record its `own_model.download` span — verified, or
 * failed with the error, which is rethrown. `metrics` is read when the download ends, so it
 * reports what was resolved by then (the digest algorithm, the files).
 */
export async function withDownloadSpan<T>(
  sink: DownloadSpanSink | undefined,
  metrics: () => DownloadSpanMetrics,
  work: () => Promise<T>,
  extras?: OwnModelSpanExtras,
): Promise<T> {
  const timer = sink ? startStage('download', sink.traceId, sink.clock ?? (() => Date.now())) : undefined;
  const finish = (error?: unknown): void => {
    if (sink && timer) sink.post(finishDownloadStage(timer, metrics(), error, extras));
  };
  let result: T;
  try {
    result = await work();
  } catch (error) {
    finish(error);
    throw error;
  }
  finish();
  return result;
}

/** Start timing `stage` on `clock` (milliseconds). */
export function startStage(stage: OwnModelStage, traceId: string, clock: () => number): StageTimer {
  const entry = ownModelStage(stage);
  const startedAt = clock();
  return {
    finish(metrics, error, extras) {
      const durationMs = Math.max(0, clock() - startedAt);
      const missing = entry.requiredMetrics.filter((key) => !(key in metrics));
      const attributes: Record<string, MetricValue> = { ...metrics };
      if (missing.length > 0) attributes[MISSING_METRICS_ATTRIBUTE] = missing.join(',');
      return {
        ...extras,
        kind: entry.kind,
        traceId,
        ts: new Date(startedAt).toISOString(),
        durationMs,
        ...(error !== undefined ? { error: errorText(error) } : {}),
        attributes,
      };
    },
  };
}

/**
 * Model artifact calls (docs/specs/own-model.md §4): the tenant's artifacts, a held-out eval, the
 * register/publish onto a tenant model slug and a file download, plus the journey spans (§4a) the
 * pipeline timeline reads. The routes are `api/src/presentation/routes/modelArtifactRoutes.ts` and
 * `telemetryRoutes.ts`.
 */
import {
  cancelBodyThenThrow,
  createArtifactDigestVerifier,
  digestAlgSummary,
  expectedArtifactDigest,
  verifyingTransform,
  withDownloadSpan,
  type ArtifactFile,
  type DownloadSpanSink,
  type ArtifactFormat,
  type ArtifactManifest,
  type EvaluationRecord,
  type ExpectedArtifactDigest,
  type MetricValue,
  type OwnModelSpan,
} from '@builderforce/model-artifact';
import { Sha256 } from '@seanhogg/builderforce-memory/retrieval';
import { refusingRole } from '../studioError';
import { JSON_HEADERS, type StudioTransport } from './transport';

const SPANS_PATH = '/api/telemetry/spans';

/** `artifactView` (api `artifactReads.ts`). */
export interface ModelArtifactView {
  id: string;
  format: ArtifactFormat;
  architecture: string | null;
  baseArtifactId: string | null;
  baseHfRepo: string | null;
  adapterOf: string | null;
  license: string | null;
  sourceJobId: string | null;
  sourceDatasetId: string | null;
  traceId: string | null;
  manifest: ArtifactManifest;
  createdAt: string;
}

/** `evaluationBody` (api `modelEvalHttp.ts`): a scored eval, an unscored one, or the engines a client may use. */
export interface ArtifactEvaluation {
  status?: string;
  scored?: boolean;
  score?: number | null;
  engines?: string[];
  traceId?: string;
  [key: string]: unknown;
}

export interface RegisterArtifactResult {
  model: { slug: string; [key: string]: unknown };
  artifactId: string;
  promotion?: { promote: boolean; [key: string]: unknown };
}

/** What the client measured while it ran (`POST /api/models/artifacts/:id/evals`' `timing`). */
export interface ClientEvalTiming {
  loadMs?: number;
  latencyP50Ms?: number;
  latencyP95Ms?: number;
  tokensPerSec?: number;
}

/**
 * The body of the client-eval route (`POST /api/models/artifacts/:id/evals`): the summary of the
 * held-out run a client scored itself, the digest of the transcript it came from, and optional
 * per-row scores and timing. The server checks the artifact digest, the engine and the row count
 * before recording (`recordClientEval`).
 */
export interface ClientEvalPost {
  datasetId: string;
  summary: {
    rows: number;
    metrics: { exact?: number; rougeL?: number; perplexity?: number; judge?: number };
    /** `false` when nothing could score the artifact. There is no neutral fallback score. */
    scored: boolean;
    engine: string;
    artifactDigest: string;
  };
  transcriptDigest: string;
  rowScores?: number[];
  timing?: ClientEvalTiming;
  /**
   * The run's full immutable record (`@builderforce/model-artifact`), when the client kept one.
   * Additive: a server build that does not know it strips it (the body's zod schema drops unknown
   * fields), so an older API still records the summary.
   */
  record?: EvaluationRecord;
}

/** The route's 201 answer. */
export interface ClientEvalRecorded {
  evalId?: string;
  traceId?: string;
}

/** One `telemetry_spans` row as `GET /api/telemetry/spans` answers it. */
export interface TelemetrySpanRow {
  id?: string | number;
  traceId: string;
  kind: string;
  ts: string;
  durationMs: number | null;
  error: string | null;
  description?: string | null;
  attributes: Record<string, MetricValue> | null;
}

/**
 * A downloaded artifact file (`artifactFile`'s response) handed to `save` as a stream verified
 * against its manifest entry WHILE it flows — the entry's own digest with its own algorithm
 * (absent = `sha256`), else the response's `x-artifact-sha256` with its `x-artifact-digest-alg`.
 * A file that does not match ERRORS the stream at its end, so `save` rejects with a coded
 * `ArtifactDigestError` and a destination that commits only a cleanly closed stream (a
 * File System Access writable, the editor's part file) keeps nothing. Never buffered here. With
 * `span`, records the `own_model.download` span; `resolved` receives the file's resolved digest
 * (an export that records ONE span for all its files reads its `digestAlg` from it).
 */
export async function saveVerifiedArtifact<T>(
  res: Response,
  file: ArtifactFile,
  save: (verified: ReadableStream<Uint8Array>) => Promise<T>,
  span?: DownloadSpanSink,
  resolved?: ExpectedArtifactDigest[],
): Promise<T> {
  let expected: ExpectedArtifactDigest | undefined;
  const metrics = () => ({ host: 'studio', files: 1, bytes: file.bytes, digestAlg: digestAlgSummary(expected ? [expected] : []) });
  return withDownloadSpan(span, metrics, async () => {
    const body = res.body;
    if (!body) throw new Error(`download_failed: HTTP ${res.status}`);
    let digest: ExpectedArtifactDigest;
    try {
      digest = expectedArtifactDigest(file, res.headers);
    } catch (e) {
      // No digest to verify against: nothing will read the body, so it is released first.
      return cancelBodyThenThrow(res, e);
    }
    expected = digest;
    resolved?.push(digest);
    return save(body.pipeThrough(verifyingTransform(createArtifactDigestVerifier(digest, () => new Sha256()))));
  });
}

export function createArtifactsApi(transport: StudioTransport) {
  return {
    /** One Own Model span to the span ingest (`POST /api/telemetry/spans`, which takes a batch). */
    async postOwnModelSpan(span: OwnModelSpan): Promise<void> {
      await transport.json(SPANS_PATH, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify([span]) });
    },

    async listArtifacts(): Promise<ModelArtifactView[]> {
      return (await transport.json<{ artifacts?: ModelArtifactView[] }>('/api/models/artifacts')).artifacts ?? [];
    },

    evaluateArtifact(artifactId: string, datasetId: string, judge = false): Promise<ArtifactEvaluation> {
      // A Viewer is refused (403): told as `roleRequired`, the same localized sentence on every host.
      return refusingRole(transport.json<ArtifactEvaluation>(`/api/models/artifacts/${encodeURIComponent(artifactId)}/evaluate`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ datasetId, ...(judge ? { judge } : {}) }),
      }));
    },

    /**
     * Record an eval a CLIENT ran (`POST /api/models/artifacts/:id/evals`): the local evaluator's
     * summary of its held-out run. A Developer action (the server's requireRole), told as
     * `roleRequired` like every other write here.
     */
    postArtifactEval(artifactId: string, body: ClientEvalPost): Promise<ClientEvalRecorded> {
      return refusingRole(transport.json<ClientEvalRecorded>(`/api/models/artifacts/${encodeURIComponent(artifactId)}/evals`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify(body),
      }));
    },

    /** Point tenant model `slug` at the artifact; with a dataset the promotion gate's verdict is recorded. */
    registerArtifact(slug: string, artifactId: string, datasetId?: string): Promise<RegisterArtifactResult> {
      // A Developer action, like evaluate: a Viewer's 403 is told as `roleRequired`.
      return refusingRole(transport.json<RegisterArtifactResult>(`/api/tenant-models/${encodeURIComponent(slug)}/artifact`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ artifactId, ...(datasetId ? { datasetId } : {}) }),
      }));
    },

    /** One manifest-listed file, as the raw response: save it only through `saveVerifiedArtifact`. */
    artifactFile(artifactId: string, path: string): Promise<Response> {
      const encoded = path.split('/').map(encodeURIComponent).join('/');
      return transport.stream(`/api/models/artifacts/${encodeURIComponent(artifactId)}/files/${encoded}`);
    },

    /** Every span of one Own Model journey. */
    async journeySpans(traceId: string): Promise<TelemetrySpanRow[]> {
      const body = await transport.json<{ spans?: TelemetrySpanRow[] }>(`/api/telemetry/spans?traceId=${encodeURIComponent(traceId)}&limit=500`);
      return body.spans ?? [];
    },
  };
}

export type ArtifactsApi = ReturnType<typeof createArtifactsApi>;

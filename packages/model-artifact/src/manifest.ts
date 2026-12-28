/**
 * The artifact manifest and the eval summary — the records every stage after training
 * reads (docs/specs/own-model.md §2). They replace `trainedModelRef`, `r2_artifact_key`, the
 * ad-hoc `.evermind` R2 layout, and the eval columns that held a fake neutral 0.5.
 */
import type { ArtifactFormat, EngineId } from './formats.js';

/** Where an adapter or fine-tune started from: a registered artifact, or a pinned Hugging Face repo. */
export type ArtifactBase =
  | { artifactId: string; hfRepo?: undefined; revision: string; fingerprint: string }
  | { artifactId?: undefined; hfRepo: string; revision: string; fingerprint: string };

/**
 * How a file's `sha256` field was computed (`digest.ts`):
 *   - `sha256`             sha256 of the file's bytes (every single-request upload);
 *   - `sha256-parts-32MiB` sha256 over the ordered raw 32-byte sha256 digests of the file's fixed
 *                          32 MiB parts (the last may be short) — a chunked upload's digest, computed
 *                          in O(parts) at complete from the parts verified on arrival.
 */
export type ArtifactDigestAlg = 'sha256' | 'sha256-parts-32MiB';

export interface ArtifactFile {
  /** Path inside the artifact (a bundle member's relative path, or the single file's name). */
  path: string;
  /** Lowercase hex, computed by {@link ArtifactFile.digestAlg}. */
  sha256: string;
  bytes: number;
  /** Absent = `'sha256'` (every manifest written before the field existed). */
  digestAlg?: ArtifactDigestAlg;
}

/** Who ran an eval: an engine inside the API (`server`), or a client that posted its summary. */
export type EvalSource = 'server' | 'client';

export interface ArtifactProvenance {
  jobId?: string;
  datasetId?: string;
  datasetDigest?: string;
  /** A comparison is required before this adapter can be promoted. */
  optimization?: true;
}

export interface EvalMetrics {
  exact?: number;
  rougeL?: number;
  perplexity?: number;
  judge?: number;
}

export interface EvalSummary {
  suite: 'held-out';
  rows: number;
  metrics: EvalMetrics;
  /** `false` when nothing could score the artifact. There is no neutral fallback score. */
  scored: boolean;
  engine: EngineId;
  artifactDigest: string;
}

/** One immutable artifact. */
export interface ArtifactManifest {
  id: string;
  tenantId: number;
  format: ArtifactFormat;
  architecture: string;
  base?: ArtifactBase;
  /** The artifact this adapter applies over. */
  adapterOf?: string;
  files: ArtifactFile[];
  license: string;
  provenance: ArtifactProvenance;
  metrics?: EvalSummary;
  /**
   * The Own Model journey trace (§4a, 32 lowercase hex) the artifact was built on. A host that
   * rebuilds the artifact's row from its stored manifest (`tenant/<id>/manifest.json`) records
   * its download and serve spans on this trace instead of minting a new one. Absent on a
   * manifest written before the field existed.
   */
  traceId?: string;
}

/** A W3C trace id: 32 lowercase hex characters. */
const TRACE_ID = /^[0-9a-f]{32}$/;

/** Whether `value` is a W3C trace id (32 lowercase hex), the only `traceId` a manifest may carry. */
export function isTraceId(value: unknown): value is string {
  return typeof value === 'string' && TRACE_ID.test(value);
}

/**
 * THE one trace-selection rule of a download span: the manifest's own valid `traceId` (the
 * artifact's journey, as the API recorded it) wins, else `fallback` when it is a valid trace id
 * (a listing's, a row's); undefined when neither is — the caller then mints one.
 */
export function downloadTraceOf(manifest: Pick<ArtifactManifest, 'traceId'> | null | undefined, fallback: string | null | undefined): string | undefined {
  const own = manifest?.traceId;
  if (isTraceId(own)) return own;
  return isTraceId(fallback) ? fallback : undefined;
}

/**
 * `manifest` stamped with its journey `traceId`. A manifest is immutable: one that already
 * carries a trace keeps it, and an absent or malformed `traceId` leaves the manifest as it is.
 */
export function manifestWithTrace(manifest: ArtifactManifest, traceId: string | null | undefined): ArtifactManifest {
  if (manifest.traceId !== undefined || !isTraceId(traceId)) return manifest;
  return { ...manifest, traceId };
}

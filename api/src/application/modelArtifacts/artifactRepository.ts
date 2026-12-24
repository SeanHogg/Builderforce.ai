/**
 * The Own Model artifact seams (docs/specs/own-model.md §3–§4): the record a stored artifact
 * becomes, and the two ports the use cases depend on — the `model_artifacts` repository
 * (implemented in `infrastructure/modelArtifacts/artifactDbRepository.ts`) and the blob store
 * the files live in (`infrastructure/modelArtifacts/r2ArtifactBlobStore.ts`).
 * Types only — no behaviour lives here.
 */
import type { ArtifactFormat, ArtifactManifest } from '@builderforce/model-artifact';

/** One `model_artifacts` row, as the use cases see it. */
export interface ArtifactRecord {
  id: string;
  tenantId: number;
  format: ArtifactFormat;
  architecture: string | null;
  baseArtifactId: string | null;
  baseHfRepo: string | null;
  baseRevision: string | null;
  baseFingerprint: string | null;
  adapterOf: string | null;
  /** The R2 prefix every file lives under (`<r2Prefix>/<path>`), no trailing slash. */
  r2Prefix: string;
  manifest: ArtifactManifest;
  license: string | null;
  sourceJobId: string | null;
  sourceDatasetId: string | null;
  datasetDigest: string | null;
  /** The Own Model journey trace (§4a); every span of this artifact carries it. */
  traceId: string | null;
  createdBy: string | null;
  createdAt: Date;
}

/** What `storeArtifact` inserts. The id is chosen by the use case so the R2 prefix can name it. */
export type NewArtifactRecord = Omit<ArtifactRecord, 'createdAt'>;

export interface ArtifactRepository {
  insert(record: NewArtifactRecord): Promise<ArtifactRecord>;
  /** Tenant-scoped: another tenant's id reads as absent. */
  findById(tenantId: number, id: string): Promise<ArtifactRecord | null>;
  /** The artifact stored under `r2Prefix` for this tenant (a legacy ref → its backfilled row). */
  findByPrefix(tenantId: number, r2Prefix: string): Promise<ArtifactRecord | null>;
  /** Newest first. */
  listForTenant(tenantId: number, limit: number): Promise<ArtifactRecord[]>;
  /** Removes the row only (the caller removes the files). Used to compensate a failed publish. */
  delete(tenantId: number, id: string): Promise<boolean>;
}

/** A readable stored file. */
export interface ArtifactBlob {
  body: ReadableStream<Uint8Array>;
  size: number;
  contentType: string | null;
}

export interface ArtifactBlobStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<ArtifactBlob | null>;
  delete(keys: readonly string[]): Promise<void>;
}

/** One uploaded part of a multipart upload, as the store acknowledged it. */
export interface ArtifactUploadedPart {
  partNumber: number;
  etag: string;
}

/** A stored part and the sha256 (lowercase hex) of exactly the bytes that were stored. */
export interface ArtifactStoredPart extends ArtifactUploadedPart {
  sha256: string;
}

/**
 * Multipart writes for a file too large for one request (the chunked upload door,
 * `chunkedUpload/`): R2's `createMultipartUpload` / `resumeMultipartUpload` in production.
 * Every part but the last must be the same size (and at least 5 MiB, R2's floor).
 *
 * `uploadPart` STREAMS `body` (exactly `bytes` long — fewer or more is a failure) to storage while
 * hashing the same bytes, so a 32 MiB part is never held whole in the isolate. The file's digest is
 * then `sha256-parts-32MiB` over the parts' digests (`compositePartDigest`, the package) — no
 * read-back of the completed object.
 */
export interface ArtifactMultipartStore {
  create(key: string, contentType: string): Promise<{ uploadId: string }>;
  uploadPart(key: string, uploadId: string, partNumber: number, body: ReadableStream<Uint8Array>, bytes: number): Promise<ArtifactStoredPart>;
  complete(key: string, uploadId: string, parts: readonly ArtifactUploadedPart[]): Promise<void>;
  abort(key: string, uploadId: string): Promise<void>;
}

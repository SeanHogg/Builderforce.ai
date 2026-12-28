/**
 * The chunked artifact upload's seams (docs/specs/own-model.md §4, Artifact upload): the session
 * record an in-flight upload is (`model_artifact_uploads` + `model_artifact_upload_parts`,
 * migration 1425; the complete claim, 1426), the repository port the use cases in this folder depend on
 * (`infrastructure/modelArtifacts/uploadSessionDbRepository.ts`), and the one dependency bag
 * they share. Types only — no behaviour lives here.
 */
import type { ArtifactBase, ArtifactFormat } from '@builderforce/model-artifact';
import type { ArtifactMultipartStore, ArtifactRecord, NewArtifactRecord } from '../artifactRepository';
import type { StoreArtifactDeps } from '../artifactIntake';
import type { StoreJobArtifactDeps } from '../../training/storeJobArtifact';

/** One declared file of an upload: one R2 multipart upload. Fixed when the upload opens. */
export interface UploadSessionFile {
  /** Normalised path inside the artifact. */
  path: string;
  /** Declared size; the parts must add up to it exactly. */
  bytes: number;
  /** `models/<tenantId>/<artifactId>/<path>`. */
  key: string;
  multipartUploadId: string;
  contentType: string;
  /** Fixed at init so retries of complete cannot remove the comparison requirement. */
  optimization?: true;
}

export interface UploadSessionRecord {
  id: string;
  tenantId: number;
  /** The id the completed artifact gets (its R2 prefix names it). */
  artifactId: string;
  format: ArtifactFormat;
  /** The notebook job whose token opened it, or null for a person's session. */
  jobId: string | null;
  files: UploadSessionFile[];
  architecture: string | null;
  license: string | null;
  adapterOf: string | null;
  base: ArtifactBase | null;
  /** The upload's ONE journey trace: the caller's, the job's, or minted at init. Every span of it reuses this. */
  traceId: string;
  createdBy: string | null;
  createdAt: Date;
  /** Set while a complete holds the claim (migration 1426); null otherwise. */
  completingAt: Date | null;
}

export type NewUploadSessionRecord = Omit<UploadSessionRecord, 'createdAt' | 'completingAt'>;

/** One uploaded part, as complete lists it (no header bytes: those are read one file at a time). */
export interface UploadPartRecord {
  uploadId: string;
  path: string;
  partNumber: number;
  etag: string;
  /** sha256 of THIS part's bytes, computed as they streamed to storage; the file's `sha256-parts-32MiB` digest is composed from these. */
  sha256: string;
  bytes: number;
}

/** The owner of one storage slot, from admission through persistence. */
export interface PartWriter extends Pick<UploadPartRecord, 'uploadId' | 'path' | 'partNumber'> {
  tenantId: number;
  writerId: string;
}

/** A part as it is stored. */
export interface NewUploadPartRecord extends UploadPartRecord {
  /** Part 1 only: the file's first bytes, for the format validator at complete. */
  header: Uint8Array | null;
}

/** Which sessions the stale sweep may drop (see `listStale`). */
export interface StaleUploadCutoffs {
  /** No part arrived since (and the session opened before) this instant. */
  idleBefore: Date;
  /** A complete claim older than this is a crashed complete: the session is stale too. */
  claimStaleBefore: Date;
}

export interface UploadSessionRepository {
  insert(record: NewUploadSessionRecord): Promise<void>;
  /** Tenant-scoped: another tenant's upload id reads as absent. */
  findForTenant(tenantId: number, id: string): Promise<UploadSessionRecord | null>;
  /**
   * Commit the reserved slot and stamp last_part_at under the parent row lock in one
   * statement. A different writer token, live completion claim or missing upload returns false.
   */
  putPart(part: NewUploadPartRecord & PartWriter, claimStaleBefore: Date): Promise<boolean>;
  /** Hide any earlier ETag before touching R2. Different slots may stream in parallel. */
  reservePart(writer: PartWriter, staleBefore: Date): Promise<boolean>;
  /**
   * The writer fence, asked before a part's last bytes reach R2 (`PartBody`): true only while the slot is
   * still this writer's and no live claim holds the upload, and in the same statement the reservation
   * starts again from now, so nobody can take the slot over while R2 stores the part.
   */
  renewPart(writer: PartWriter, claimStaleBefore: Date): Promise<boolean>;
  /** Give the slot up, only while it is still this writer's (a retry then need not wait for it to go stale). */
  abandonPart(writer: PartWriter): Promise<void>;
  /** Every part of the upload, WITHOUT header bytes. */
  listParts(uploadId: string, tenantId: number): Promise<UploadPartRecord[]>;
  /** One file's kept header (its part 1), or null when part 1 kept none. */
  readHeader(uploadId: string, path: string, tenantId: number): Promise<Uint8Array | null>;
  /**
   * THE claim on an upload, taken ATOMICALLY (`UPDATE … SET completing_at = $now WHERE id AND
   * tenant_id AND (completing_at IS NULL OR completing_at < claimStaleBefore) RETURNING
   * completing_at`, migration 1426) by every step that ends the upload — complete, abort and the
   * stale sweep alike: exactly one of any number of concurrent callers gets it. The loser must not
   * touch the upload (no compensation, no drop). A claim older than `claimStaleBefore` belonged to
   * a step that crashed, so it may be taken again. Returns the claim's stamp (hand it to
   * `releaseClaim`), or null when another caller holds the upload.
   */
  claimComplete(tenantId: number, id: string, claimStaleBefore: Date, now: Date): Promise<Date | null>;
  /**
   * The stale sweep's claim: {@link claimComplete}'s, AND the upload is still idle (the session row's
   * `coalesce(last_part_at, created_at)` older than `cutoffs.idleBefore`) — judged in the SAME
   * statement on the row the claim writes, so an upload revived by a part after `listStale` named it,
   * or while the claim runs, is never claimed (and so never dropped).
   */
  claimStale(tenantId: number, id: string, cutoffs: StaleUploadCutoffs, now: Date): Promise<Date | null>;
  /**
   * Give the claim back (a complete that stopped short of a terminal outcome) — only while it is
   * still THIS claim (`WHERE completing_at = claimedAt`): a claim that went stale and was taken by
   * another caller is never cleared from under it.
   */
  releaseClaim(id: string, claimedAt: Date, tenantId: number): Promise<void>;
  /**
   * True while the caller's claim is still the upload's (`completing_at = claimedAt`). A complete checks it
   * before it touches a file, so a holder whose stale claim was retaken never registers.
   */
  holdsClaim(id: string, claimedAt: Date, tenantId: number): Promise<boolean>;
  /**
   * Register the upload's artifact and consume the session in ONE statement: the `model_artifacts` row
   * is inserted only if this statement removed the session under the caller's claim
   * (`completing_at = claimedAt`). Null when it removed nothing (the claim was retaken, or the session
   * is retired or gone): then no row was written. An insert that THROWS leaves the session in place.
   */
  registerArtifact(id: string, claimedAt: Date, record: NewArtifactRecord): Promise<ArtifactRecord | null>;
  /**
   * End the upload without an artifact: turn the caller's claim into the retired one
   * (`UPLOAD_RETIRED_AT`) ONLY while it is still the upload's. From then on nothing can be registered
   * from it, so its bytes may be removed, and the row stays until they are. Retiring a retired upload
   * again succeeds. `registered`: an artifact already names `r2Prefix` (a session left behind by a
   * release that registered and dropped in two steps), so the bytes are that artifact's and must
   * stay. Null when the claim was retaken or the session is gone.
   */
  retire(id: string, claimedAt: Date, r2Prefix: string, tenantId: number): Promise<{ registered: boolean } | null>;
  /**
   * Removes the session and its parts ONLY while the caller's claim is still the upload's
   * (`WHERE id = $id AND completing_at = $claimedAt`). False when it matched nothing: the claim went stale
   * and another caller retook it (the upload is theirs), or the session is already gone.
   */
  delete(id: string, claimedAt: Date, tenantId: number): Promise<boolean>;
  /**
   * This tenant's abandoned sessions, oldest first (CANDIDATES: the sweep still claims each before
   * dropping it): no live claim, or retired by a request cut off before it removed the bytes; and the
   * session's `coalesce(last_part_at, created_at)` older than `cutoffs.idleBefore`.
   */
  listStale(tenantId: number, cutoffs: StaleUploadCutoffs, limit: number): Promise<UploadSessionRecord[]>;
}

/** Who is acting on an upload: only the opener's kind may continue it. */
export interface UploadCaller {
  tenantId: number;
  /** The job a job token names; null for a person's session. */
  jobId: string | null;
}

/** What every chunked-upload use case is bound to (`chunkedUploadServices`). */
export interface ChunkedUploadDeps {
  sessions: UploadSessionRepository;
  multipart: ArtifactMultipartStore;
  /** The ONE registration path's ports (artifactIntake). */
  store: StoreArtifactDeps;
  /** The job-side rules, for an upload a job token opened. */
  jobArtifacts: Pick<StoreJobArtifactDeps, 'jobs' | 'datasets'>;
  /** Injected for tests; default crypto.randomUUID / the wall clock. */
  newId?: () => string;
  now?: () => Date;
}

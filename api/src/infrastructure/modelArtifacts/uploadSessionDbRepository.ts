/**
 * Drizzle implementation of the `UploadSessionRepository` port: the chunked artifact upload's
 * `model_artifact_uploads` / `model_artifact_upload_parts` (migrations 1425, 1426). Every read of a
 * session is tenant-scoped, and so is the claim. The claim, its release and the part insert are
 * each ONE statement, proven on PGlite (`uploadSessionDbRepository.pglite.test.ts`).
 */
import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { artifactBaseOf, type ArtifactFormat } from '@builderforce/model-artifact';
import type { Db } from '../database/connection';
import { base64ToBytes, bytesToBase64 } from '../../domain/shared/bytes';
import { isUuid } from '../../domain/shared/uuid';
import { modelArtifactUploadParts, modelArtifactUploads } from '../database/schema';
import { rowsOf } from '../database/resultRows';
import type {
  NewUploadPartRecord,
  NewUploadSessionRecord,
  StaleUploadCutoffs,
  UploadPartRecord,
  UploadSessionFile,
  UploadSessionRecord,
  UploadSessionRepository,
} from '../../application/modelArtifacts/chunkedUpload/uploadSessionPorts';

type Row = typeof modelArtifactUploads.$inferSelect;

function recordOf(row: Row): UploadSessionRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    artifactId: row.artifactId,
    format: row.format as ArtifactFormat,
    jobId: row.jobId,
    files: (row.files ?? []) as UploadSessionFile[],
    architecture: row.architecture,
    license: row.license,
    adapterOf: row.adapterOf,
    base: artifactBaseOf(row),
    traceId: row.traceId ?? sessionTraceFallback(row.id),
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    completingAt: row.completingAt,
  };
}

/**
 * A session with no stored trace (init always writes one; the column is nullable) still has ONE
 * journey: the upload id's 32 hex digits, stable for every span of that upload.
 */
export function sessionTraceFallback(uploadId: string): string {
  return uploadId.replace(/-/g, '').toLowerCase();
}

export class UploadSessionDbRepository implements UploadSessionRepository {
  constructor(private readonly db: Db) {}

  async insert(record: NewUploadSessionRecord): Promise<void> {
    await this.db.insert(modelArtifactUploads).values({
      id: record.id,
      tenantId: record.tenantId,
      artifactId: record.artifactId,
      format: record.format,
      jobId: record.jobId,
      files: record.files,
      architecture: record.architecture,
      license: record.license,
      adapterOf: record.adapterOf,
      baseArtifactId: record.base?.artifactId ?? null,
      baseHfRepo: record.base?.hfRepo ?? null,
      baseRevision: record.base?.revision ?? null,
      baseFingerprint: record.base?.fingerprint ?? null,
      traceId: record.traceId,
      createdBy: record.createdBy,
    });
  }

  async findForTenant(tenantId: number, id: string): Promise<UploadSessionRecord | null> {
    const [row] = await this.db
      .select()
      .from(modelArtifactUploads)
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.tenantId, tenantId)))
      .limit(1);
    return row ? recordOf(row) : null;
  }

  async putPart(part: NewUploadPartRecord): Promise<boolean> {
    if (!isUuid(part.uploadId)) return false;
    const headerB64 = part.header ? bytesToBase64(part.header) : null;
    // ONE statement: the part lands only while no claim holds the upload. `FOR SHARE` locks the
    // session row, so a concurrent claim either waits for this insert or, having committed first,
    // makes the re-checked `completing_at IS NULL` false and nothing is inserted.
    const result = await this.db.execute(sql`
      INSERT INTO model_artifact_upload_parts (upload_id, file_path, part_number, etag, sha256, bytes, header_b64)
      SELECT u.id, ${part.path}::text, ${part.partNumber}::integer, ${part.etag}::text, ${part.sha256}::varchar(64), ${part.bytes}::bigint, ${headerB64}::text
        FROM model_artifact_uploads u
       WHERE u.id = ${part.uploadId}::uuid AND u.completing_at IS NULL
         FOR SHARE OF u
      ON CONFLICT (upload_id, file_path, part_number) DO UPDATE
        -- A re-sent part is activity too: the stale sweep reads the newest part's time.
        SET etag = EXCLUDED.etag, sha256 = EXCLUDED.sha256, bytes = EXCLUDED.bytes, header_b64 = EXCLUDED.header_b64, created_at = now()
      RETURNING upload_id
    `);
    return rowsOf(result).length > 0;
  }

  async listParts(uploadId: string): Promise<UploadPartRecord[]> {
    // Never `header_b64`: headers are read one file at a time (`readHeader`).
    const rows = await this.db
      .select({
        uploadId: modelArtifactUploadParts.uploadId,
        filePath: modelArtifactUploadParts.filePath,
        partNumber: modelArtifactUploadParts.partNumber,
        etag: modelArtifactUploadParts.etag,
        sha256: modelArtifactUploadParts.sha256,
        bytes: modelArtifactUploadParts.bytes,
      })
      .from(modelArtifactUploadParts)
      .where(eq(modelArtifactUploadParts.uploadId, uploadId))
      .orderBy(asc(modelArtifactUploadParts.filePath), asc(modelArtifactUploadParts.partNumber));
    return rows.map((r) => ({
      uploadId: r.uploadId,
      path: r.filePath,
      partNumber: r.partNumber,
      etag: r.etag,
      sha256: r.sha256,
      bytes: Number(r.bytes),
    }));
  }

  async readHeader(uploadId: string, path: string): Promise<Uint8Array | null> {
    const [row] = await this.db
      .select({ headerB64: modelArtifactUploadParts.headerB64 })
      .from(modelArtifactUploadParts)
      .where(and(eq(modelArtifactUploadParts.uploadId, uploadId), eq(modelArtifactUploadParts.filePath, path), eq(modelArtifactUploadParts.partNumber, 1)))
      .limit(1);
    return row?.headerB64 ? base64ToBytes(row.headerB64) : null;
  }

  async claimComplete(tenantId: number, id: string, claimStaleBefore: Date, now: Date): Promise<Date | null> {
    if (!isUuid(id)) return null;
    const free = or(isNull(modelArtifactUploads.completingAt), lt(modelArtifactUploads.completingAt, claimStaleBefore));
    const claimed = await this.db
      .update(modelArtifactUploads)
      .set({ completingAt: now })
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.tenantId, tenantId), free))
      .returning({ completingAt: modelArtifactUploads.completingAt });
    // The stamp AS STORED, so `releaseClaim`'s equality test compares like with like.
    return claimed.length === 1 ? claimed[0]!.completingAt : null;
  }

  async releaseClaim(id: string, claimedAt: Date): Promise<void> {
    await this.db
      .update(modelArtifactUploads)
      .set({ completingAt: null })
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.completingAt, claimedAt)));
  }

  async delete(id: string): Promise<void> {
    // The parts go with it (ON DELETE CASCADE).
    await this.db.delete(modelArtifactUploads).where(eq(modelArtifactUploads.id, id));
  }

  async listStale(tenantId: number, cutoffs: StaleUploadCutoffs, limit: number): Promise<UploadSessionRecord[]> {
    // Last activity = the newest part's time, or the session's own with no parts yet.
    const lastActivity = sql`coalesce((SELECT max(${modelArtifactUploadParts.createdAt}) FROM ${modelArtifactUploadParts} WHERE ${modelArtifactUploadParts.uploadId} = ${modelArtifactUploads.id}), ${modelArtifactUploads.createdAt})`;
    const rows = await this.db
      .select()
      .from(modelArtifactUploads)
      .where(and(
        eq(modelArtifactUploads.tenantId, tenantId),
        // A live complete holds the session; only a stale (crashed) claim may be swept.
        or(isNull(modelArtifactUploads.completingAt), lt(modelArtifactUploads.completingAt, cutoffs.claimStaleBefore)),
        sql`${lastActivity} < ${cutoffs.idleBefore}`,
      ))
      .orderBy(asc(modelArtifactUploads.createdAt))
      .limit(limit);
    return rows.map(recordOf);
  }
}

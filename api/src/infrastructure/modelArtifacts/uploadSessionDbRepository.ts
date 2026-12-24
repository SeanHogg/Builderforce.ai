/**
 * Drizzle implementation of the `UploadSessionRepository` port: the chunked artifact upload's
 * `model_artifact_uploads` / `model_artifact_upload_parts` (migrations 1425, 1426). Every read of a
 * session is tenant-scoped, and so is the claim. The claim, its release and the part insert (which
 * also stamps the session's `last_part_at`) are each ONE statement, proven on PGlite
 * (`uploadSessionDbRepository.pglite.test.ts`).
 */
import { and, asc, eq, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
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

/**
 * THE "no live claim holds the upload" predicate: unclaimed, or claimed before `claimStaleBefore`
 * (a crashed step's claim — `claimStaleBefore` / COMPLETE_CLAIM_STALE_MS in chunkedUploadPolicy.ts are
 * the one source of that rule). The part insert, every claim and the stale listing test this one SQL.
 */
function claimFree(claimStaleBefore: Date) {
  return or(isNull(modelArtifactUploads.completingAt), lt(modelArtifactUploads.completingAt, claimStaleBefore));
}

/**
 * Last activity, read from the SESSION ROW: `last_part_at` (stamped by `putPart` in the same
 * statement as the part), or the session's own time with no part yet. Never a subquery over the
 * parts: a claim's re-check sees only the row it updates, so idleness must live on that row.
 */
const lastActivity = sql`coalesce(${modelArtifactUploads.lastPartAt}, ${modelArtifactUploads.createdAt})`;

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

  async putPart(part: NewUploadPartRecord, claimStaleBefore: Date): Promise<boolean> {
    if (!isUuid(part.uploadId)) return false;
    const headerB64 = part.header ? bytesToBase64(part.header) : null;
    // ONE statement: the part lands only while no LIVE claim holds the upload (`claimFree`, the same
    // predicate the claim takes — a crashed step's stale claim does not block it, as `uploadPart`'s
    // up-front check says), AND it stamps the session row's `last_part_at`. Because the part WRITES
    // the session row, a concurrent claim (complete or stale sweep) serialises on that row in both
    // orders: if the claim commits first, the locked re-read here sees `completing_at` and inserts
    // nothing; if this commits first, the claim's re-check sees the fresh `last_part_at` and the
    // sweep claims nothing. `FOR NO KEY UPDATE` (not `FOR SHARE`) so two parts of one upload queue
    // on the row instead of deadlocking on a share → exclusive upgrade.
    const result = await this.db.execute(sql`
      WITH ins AS (
        INSERT INTO model_artifact_upload_parts (upload_id, file_path, part_number, etag, sha256, bytes, header_b64)
        SELECT ${modelArtifactUploads.id}, ${part.path}::text, ${part.partNumber}::integer, ${part.etag}::text, ${part.sha256}::varchar(64), ${part.bytes}::bigint, ${headerB64}::text
          FROM ${modelArtifactUploads}
         WHERE ${modelArtifactUploads.id} = ${part.uploadId}::uuid AND ${claimFree(claimStaleBefore)}
           FOR NO KEY UPDATE OF ${modelArtifactUploads}
        ON CONFLICT (upload_id, file_path, part_number) DO UPDATE
          SET etag = EXCLUDED.etag, sha256 = EXCLUDED.sha256, bytes = EXCLUDED.bytes, header_b64 = EXCLUDED.header_b64, created_at = now()
        RETURNING upload_id
      )
      -- A re-sent part is activity too: the stale sweep reads the session row's last_part_at.
      UPDATE model_artifact_uploads SET last_part_at = now()
       WHERE id IN (SELECT upload_id FROM ins)
      RETURNING id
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
    return this.claimWhere(tenantId, id, now, claimFree(claimStaleBefore));
  }

  async claimStale(tenantId: number, id: string, cutoffs: StaleUploadCutoffs, now: Date): Promise<Date | null> {
    // ONE statement judges idleness AND claims, from the session row alone (`lastActivity`): a part
    // committed since `listStale` read the session — or while this UPDATE waits on the row it locked —
    // has stamped `last_part_at` on that very row, so the re-checked predicate is false and the sweep
    // claims (and so drops) nothing.
    return this.claimWhere(tenantId, id, now, and(claimFree(cutoffs.claimStaleBefore), sql`${lastActivity} < ${cutoffs.idleBefore}`));
  }

  private async claimWhere(tenantId: number, id: string, now: Date, condition: SQL | undefined): Promise<Date | null> {
    if (!isUuid(id)) return null;
    const claimed = await this.db
      .update(modelArtifactUploads)
      .set({ completingAt: now })
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.tenantId, tenantId), condition))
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

  async holdsClaim(id: string, claimedAt: Date): Promise<boolean> {
    const [row] = await this.db
      .select({ id: modelArtifactUploads.id })
      .from(modelArtifactUploads)
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.completingAt, claimedAt)))
      .limit(1);
    return !!row;
  }

  async delete(id: string, claimedAt: Date): Promise<boolean> {
    // Fenced on the caller's claim, like `releaseClaim`: a retaken stale claim is never deleted from under
    // its new holder. The parts go with the row (ON DELETE CASCADE).
    const deleted = await this.db
      .delete(modelArtifactUploads)
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.completingAt, claimedAt)))
      .returning({ id: modelArtifactUploads.id });
    return deleted.length > 0;
  }

  async listStale(tenantId: number, cutoffs: StaleUploadCutoffs, limit: number): Promise<UploadSessionRecord[]> {
    const rows = await this.db
      .select()
      .from(modelArtifactUploads)
      .where(and(
        eq(modelArtifactUploads.tenantId, tenantId),
        // A live complete holds the session; only a stale (crashed) claim may be swept.
        claimFree(cutoffs.claimStaleBefore),
        sql`${lastActivity} < ${cutoffs.idleBefore}`,
      ))
      .orderBy(asc(modelArtifactUploads.createdAt))
      .limit(limit);
    return rows.map(recordOf);
  }
}

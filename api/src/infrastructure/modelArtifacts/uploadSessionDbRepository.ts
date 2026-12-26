/**
 * Drizzle implementation of the `UploadSessionRepository` port: the chunked artifact upload's
 * `model_artifact_uploads` / `model_artifact_upload_parts` (migrations 1425, 1426, 1430). Every read of a
 * session is tenant-scoped, and so is the claim. The claim, its release, the part commit (which
 * also stamps the session's `last_part_at`) and the registration (which consumes the session and
 * inserts the `model_artifacts` row) are each ONE statement, proven on PGlite
 * (`uploadSessionDbRepository.pglite.test.ts`, `uploadSessionRegister.pglite.test.ts`).
 */
import { and, asc, eq, exists, getTableColumns, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { artifactBaseOf, type ArtifactFormat } from '@builderforce/model-artifact';
import type { Db } from '../database/connection';
import { base64ToBytes, bytesToBase64 } from '../../domain/shared/bytes';
import { isUuid } from '../../domain/shared/uuid';
import { modelArtifactUploadParts, modelArtifactUploads, modelArtifacts } from '../database/schema';
import { rowsOf } from '../database/resultRows';
import { artifactRecordOf, artifactValuesOf } from './artifactDbRepository';
import type { ArtifactRecord, NewArtifactRecord } from '../../application/modelArtifacts/artifactRepository';
import { UPLOAD_RETIRED_AT } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadPolicy';
import type {
  NewUploadPartRecord,
  PartWriter,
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
 * Last activity, read from the SESSION ROW: `last_part_at` (stamped by `reservePart` and `putPart` in the same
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

  async reservePart(writer: PartWriter, staleBefore: Date): Promise<boolean> {
    const { uploadId, tenantId, path, partNumber, writerId } = writer;
    if (!isUuid(uploadId)) return false;
    // Lock parent before child, just as putPart does. Completion claims this same
    // parent before reading the parts, so it cannot assemble a superseded ETag.
    const result = await this.db.execute(sql`
      WITH reserved AS (
        INSERT INTO model_artifact_upload_parts (upload_id, file_path, part_number, writer_id, etag, sha256, bytes)
        SELECT id, ${path}::text, ${partNumber}::integer, ${writerId}::uuid, '', '', 0
          FROM model_artifact_uploads
         WHERE id = ${uploadId}::uuid AND tenant_id = ${tenantId} AND ${claimFree(staleBefore)}
         FOR NO KEY UPDATE
        ON CONFLICT (upload_id, file_path, part_number) DO UPDATE
          SET writer_id = EXCLUDED.writer_id, created_at = now(), header_b64 = NULL, etag = '', sha256 = '', bytes = 0
        WHERE model_artifact_upload_parts.writer_id IS NULL OR model_artifact_upload_parts.created_at < ${staleBefore}
        RETURNING upload_id
      )
      -- A resumed upload is active as soon as it reserves a slot, before R2 finishes.
      UPDATE model_artifact_uploads SET last_part_at = clock_timestamp()
       WHERE tenant_id = ${tenantId} AND id IN (SELECT upload_id FROM reserved)
      RETURNING id
    `);
    return rowsOf(result).length === 1;
  }

  async renewPart(writer: PartWriter, claimStaleBefore: Date): Promise<boolean> {
    if (!isUuid(writer.uploadId)) return false;
    // A takeover and this UPDATE meet on the part row's lock, and each re-tests it: either the takeover
    // sees the renewed time and is refused, or this sees the new writer and matches nothing.
    const result = await this.db.execute(sql`
      UPDATE model_artifact_upload_parts p SET created_at = now()
        FROM model_artifact_uploads
       WHERE model_artifact_uploads.id = p.upload_id AND model_artifact_uploads.id = ${writer.uploadId}::uuid
         AND model_artifact_uploads.tenant_id = ${writer.tenantId} AND ${claimFree(claimStaleBefore)}
         AND p.file_path = ${writer.path} AND p.part_number = ${writer.partNumber} AND p.writer_id = ${writer.writerId}::uuid
      RETURNING p.upload_id
    `);
    return rowsOf(result).length === 1;
  }

  async abandonPart(writer: PartWriter): Promise<void> {
    await this.db.execute(sql`
      DELETE FROM model_artifact_upload_parts p USING model_artifact_uploads u
       WHERE u.id = p.upload_id AND u.tenant_id = ${writer.tenantId} AND u.id = ${writer.uploadId}::uuid
         AND p.file_path = ${writer.path} AND p.part_number = ${writer.partNumber} AND p.writer_id = ${writer.writerId}::uuid
    `);
  }

  async putPart(part: NewUploadPartRecord & PartWriter, claimStaleBefore: Date): Promise<boolean> {
    if (!isUuid(part.uploadId)) return false;
    const headerB64 = part.header ? bytesToBase64(part.header) : null;
    const result = await this.db.execute(sql`
      WITH owned AS (
        SELECT id FROM model_artifact_uploads
         WHERE id = ${part.uploadId}::uuid AND tenant_id = ${part.tenantId} AND ${claimFree(claimStaleBefore)}
         FOR NO KEY UPDATE
      ), landed AS (
        UPDATE model_artifact_upload_parts p
           SET etag = ${part.etag}, sha256 = ${part.sha256}, bytes = ${part.bytes},
               header_b64 = ${headerB64}, created_at = now(), writer_id = NULL
          FROM owned
         WHERE p.upload_id = owned.id AND p.file_path = ${part.path} AND p.part_number = ${part.partNumber}
           AND p.writer_id = ${part.writerId}::uuid
        RETURNING p.upload_id
      )
      UPDATE model_artifact_uploads SET last_part_at = clock_timestamp()
       WHERE tenant_id = ${part.tenantId} AND id IN (SELECT upload_id FROM landed)
      RETURNING id
    `);
    return rowsOf(result).length === 1;
  }

  async listParts(uploadId: string, tenantId: number): Promise<UploadPartRecord[]> {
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
      .innerJoin(modelArtifactUploads, eq(modelArtifactUploads.id, modelArtifactUploadParts.uploadId))
      .where(and(eq(modelArtifactUploads.tenantId, tenantId), isNull(modelArtifactUploadParts.writerId), eq(modelArtifactUploadParts.uploadId, uploadId)))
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

  async readHeader(uploadId: string, path: string, tenantId: number): Promise<Uint8Array | null> {
    const [row] = await this.db
      .select({ headerB64: modelArtifactUploadParts.headerB64 })
      .from(modelArtifactUploadParts)
      .innerJoin(modelArtifactUploads, eq(modelArtifactUploads.id, modelArtifactUploadParts.uploadId))
      .where(and(eq(modelArtifactUploads.tenantId, tenantId), isNull(modelArtifactUploadParts.writerId), eq(modelArtifactUploadParts.uploadId, uploadId), eq(modelArtifactUploadParts.filePath, path), eq(modelArtifactUploadParts.partNumber, 1)))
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

  async releaseClaim(id: string, claimedAt: Date, tenantId: number): Promise<void> {
    await this.db
      .update(modelArtifactUploads)
      .set({ completingAt: null })
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.tenantId, tenantId), eq(modelArtifactUploads.completingAt, claimedAt)));
  }

  async holdsClaim(id: string, claimedAt: Date, tenantId: number): Promise<boolean> {
    const [row] = await this.db
      .select({ id: modelArtifactUploads.id })
      .from(modelArtifactUploads)
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.tenantId, tenantId), eq(modelArtifactUploads.completingAt, claimedAt)))
      .limit(1);
    return !!row;
  }

  async registerArtifact(id: string, claimedAt: Date, record: NewArtifactRecord): Promise<ArtifactRecord | null> {
    // ONE statement: the DELETE locks the session row and re-tests the claim on it, and the INSERT takes its
    // one row from what the DELETE removed. A retaken, retired or missing session therefore inserts nothing,
    // and an insert that fails rolls the DELETE back with it.
    const consumed = this.db.$with('consumed').as(
      this.db
        .delete(modelArtifactUploads)
        .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.tenantId, record.tenantId), eq(modelArtifactUploads.completingAt, claimedAt)))
        .returning({ id: modelArtifactUploads.id }),
    );
    const { createdAt: _createdAt, ...columns } = getTableColumns(modelArtifacts);
    const values = artifactValuesOf(record);
    // `insert … select` names every column in the table's order; `created_at` is the last.
    const selected = (Object.keys(columns) as Array<keyof typeof columns>).map((key) => sql`${sql.param(values[key], columns[key])}`);
    const [row] = await this.db
      .with(consumed)
      .insert(modelArtifacts)
      .select(sql`select ${sql.join([...selected, sql`now()`], sql`, `)} from ${consumed}`)
      .returning();
    return row ? artifactRecordOf(row) : null;
  }

  async retire(id: string, claimedAt: Date, r2Prefix: string, tenantId: number): Promise<{ registered: boolean } | null> {
    const named = this.db
      .select({ id: modelArtifacts.id })
      .from(modelArtifacts)
      .where(and(eq(modelArtifacts.tenantId, tenantId), eq(modelArtifacts.r2Prefix, r2Prefix)));
    const [row] = await this.db
      .update(modelArtifactUploads)
      .set({ completingAt: UPLOAD_RETIRED_AT })
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.tenantId, tenantId), eq(modelArtifactUploads.completingAt, claimedAt)))
      .returning({ registered: sql<boolean>`${exists(named)}` });
    return row ?? null;
  }

  async delete(id: string, claimedAt: Date, tenantId: number): Promise<boolean> {
    // Fenced on the caller's claim, like `releaseClaim`: a retaken stale claim is never deleted from under
    // its new holder. The parts go with the row (ON DELETE CASCADE).
    const deleted = await this.db
      .delete(modelArtifactUploads)
      .where(and(eq(modelArtifactUploads.id, id), eq(modelArtifactUploads.tenantId, tenantId), eq(modelArtifactUploads.completingAt, claimedAt)))
      .returning({ id: modelArtifactUploads.id });
    return deleted.length > 0;
  }

  async listStale(tenantId: number, cutoffs: StaleUploadCutoffs, limit: number): Promise<UploadSessionRecord[]> {
    const rows = await this.db
      .select()
      .from(modelArtifactUploads)
      .where(and(
        eq(modelArtifactUploads.tenantId, tenantId),
        // A live complete holds the session; only a stale (crashed) claim, or a retired upload, may be swept.
        or(claimFree(cutoffs.claimStaleBefore), eq(modelArtifactUploads.completingAt, UPLOAD_RETIRED_AT)),
        // Idle since then means opened before then: this bound stops the index scan short of the newer sessions.
        lt(modelArtifactUploads.createdAt, cutoffs.idleBefore),
        sql`${lastActivity} < ${cutoffs.idleBefore}`,
      ))
      .orderBy(asc(modelArtifactUploads.createdAt))
      .limit(limit);
    return rows.map(recordOf);
  }
}

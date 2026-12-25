/**
 * Drizzle implementation of the `ArtifactRepository` port: every query against
 * `model_artifacts` (migration 1422). Every read and delete is tenant-scoped.
 *
 * 3NF: the row's columns are the single source of everything but the file list; the stored
 * `manifest` jsonb is only that list, and the manifest a read returns is derived from the
 * columns (`artifactManifestColumns.ts`, the one mapping).
 *
 * An id is a uuid column: a string that is not a uuid can match no row, so it reads as absent
 * here instead of reaching Postgres as an invalid-input 500.
 */
import { and, eq, type SQL } from 'drizzle-orm';
import type { ArtifactFormat } from '@builderforce/model-artifact';
import type { Db } from '../database/connection';
import { modelArtifacts } from '../database/schema';
import { isUuid } from '../../domain/shared/uuid';
import { findOneMapped, latestRowsForTenant } from '../repositories/rowLookup';
import type { ArtifactRecord, ArtifactRepository, NewArtifactRecord } from '../../application/modelArtifacts/artifactRepository';
import { manifestFromColumns, storedManifestOf } from './artifactManifestColumns';

type Row = typeof modelArtifacts.$inferSelect;

/** The columns a new artifact is inserted with (`created_at` is the database's). Both inserts use it. */
export function artifactValuesOf(record: NewArtifactRecord) {
  return { ...record, manifest: storedManifestOf(record.manifest) };
}

export function artifactRecordOf(row: Row): ArtifactRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    format: row.format as ArtifactFormat,
    architecture: row.architecture,
    baseArtifactId: row.baseArtifactId,
    baseHfRepo: row.baseHfRepo,
    baseRevision: row.baseRevision,
    baseFingerprint: row.baseFingerprint,
    adapterOf: row.adapterOf,
    r2Prefix: row.r2Prefix,
    manifest: manifestFromColumns(row),
    license: row.license,
    sourceJobId: row.sourceJobId,
    sourceDatasetId: row.sourceDatasetId,
    datasetDigest: row.datasetDigest,
    traceId: row.traceId,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

export class ArtifactDbRepository implements ArtifactRepository {
  constructor(private readonly db: Db) {}

  async insert(record: NewArtifactRecord): Promise<ArtifactRecord> {
    const [row] = await this.db.insert(modelArtifacts).values(artifactValuesOf(record)).returning();
    if (!row) throw new Error('model_artifacts insert returned no row');
    return artifactRecordOf(row);
  }

  /** The tenant's one artifact matching `match`, or null. */
  private findOne(tenantId: number, match: SQL): Promise<ArtifactRecord | null> {
    return findOneMapped(this.db, modelArtifacts, and(eq(modelArtifacts.tenantId, tenantId), match)!, artifactRecordOf);
  }

  async findById(tenantId: number, id: string): Promise<ArtifactRecord | null> {
    if (!isUuid(id)) return null;
    return this.findOne(tenantId, eq(modelArtifacts.id, id));
  }

  async findByPrefix(tenantId: number, r2Prefix: string): Promise<ArtifactRecord | null> {
    return this.findOne(tenantId, eq(modelArtifacts.r2Prefix, r2Prefix));
  }

  async listForTenant(tenantId: number, limit: number): Promise<ArtifactRecord[]> {
    return latestRowsForTenant(this.db, modelArtifacts, tenantId, limit, artifactRecordOf);
  }

  async delete(tenantId: number, id: string): Promise<boolean> {
    if (!isUuid(id)) return false;
    const rows = await this.db
      .delete(modelArtifacts)
      .where(and(eq(modelArtifacts.tenantId, tenantId), eq(modelArtifacts.id, id)))
      .returning({ id: modelArtifacts.id });
    return rows.length > 0;
  }
}

/**
 * Drizzle implementation of the `DatasetRepository` port: every query the dataset use cases
 * run against `ide_datasets`. Tenancy is through the dataset's project (`projects.tenant_id`).
 */
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../database/connection';
import { ideDatasets, projects } from '../database/schema';
import type { DatasetPatch, DatasetRecord, DatasetRepository, NewDatasetRecord } from '../../application/dataset/datasetPorts';

export class IdeDatasetDbRepository implements DatasetRepository {
  constructor(private readonly db: Db) {}

  async insert(record: NewDatasetRecord): Promise<void> {
    await this.db.insert(ideDatasets).values({
      id: record.id,
      projectId: record.projectId,
      name: record.name,
      description: record.description,
      capabilityPrompt: record.capabilityPrompt,
      r2Key: record.r2Key,
      exampleCount: record.exampleCount,
      status: record.status,
      classifications: record.classifications ?? undefined,
      usePolicy: record.usePolicy ?? undefined,
      sourceSessionId: record.sourceSessionId,
      sourceObjectId: record.sourceObjectId,
      traceId: record.traceId,
    });
  }

  async update(id: string, patch: DatasetPatch): Promise<void> {
    await this.db
      .update(ideDatasets)
      .set({ ...patch, updatedAt: sql`NOW()` })
      .where(eq(ideDatasets.id, id));
  }

  async findForTenant(tenantId: number, id: string): Promise<DatasetRecord | null> {
    const [row] = await this.db
      .select({
        id: ideDatasets.id,
        projectId: ideDatasets.projectId,
        name: ideDatasets.name,
        description: ideDatasets.description,
        capabilityPrompt: ideDatasets.capabilityPrompt,
        r2Key: ideDatasets.r2Key,
        exampleCount: ideDatasets.exampleCount,
        status: ideDatasets.status,
        classifications: ideDatasets.classifications,
        usePolicy: ideDatasets.usePolicy,
        sourceSessionId: ideDatasets.sourceSessionId,
        sourceObjectId: ideDatasets.sourceObjectId,
        traceId: ideDatasets.traceId,
      })
      .from(ideDatasets)
      .innerJoin(projects, eq(projects.id, ideDatasets.projectId))
      .where(and(eq(ideDatasets.id, id), eq(projects.tenantId, tenantId)))
      .limit(1);
    return row ? { ...row, projectId: Number(row.projectId) } : null;
  }
}

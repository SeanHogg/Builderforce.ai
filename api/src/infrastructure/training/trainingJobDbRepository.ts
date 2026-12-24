/**
 * Drizzle implementation of the `TrainingJobRepository` port: every query the training use
 * cases run against `ide_training_jobs` / `ide_training_logs`. Tenancy is through the job's
 * project (`projects.tenant_id`), so another tenant's job id reads as absent.
 */
import { and, eq, sql } from 'drizzle-orm';
import { isArtifactFormat, type TrainExecutorId, type TrainMethod } from '@builderforce/model-artifact';
import type { Db } from '../database/connection';
import { ideTrainingJobs, ideTrainingLogs, projects } from '../database/schema';
import type {
  NewTrainingJobRecord,
  TrainingJobPatch,
  TrainingJobRecord,
  TrainingJobRepository,
} from '../../application/training/trainingJobPorts';

export class TrainingJobDbRepository implements TrainingJobRepository {
  constructor(private readonly db: Db) {}

  async insert(record: NewTrainingJobRecord): Promise<void> {
    await this.db.insert(ideTrainingJobs).values({
      id: record.id,
      projectId: record.projectId,
      datasetId: record.datasetId,
      baseModel: record.baseModel,
      loraRank: record.loraRank,
      epochs: record.epochs,
      batchSize: record.batchSize,
      learningRate: record.learningRate,
      method: record.method,
      executor: record.executor,
      baseArtifactId: record.baseArtifactId,
      outputFormat: record.outputFormat,
      traceId: record.traceId,
    });
  }

  async findForTenant(tenantId: number, id: string): Promise<TrainingJobRecord | null> {
    const [row] = await this.db
      .select({
        id: ideTrainingJobs.id,
        projectId: ideTrainingJobs.projectId,
        datasetId: ideTrainingJobs.datasetId,
        baseModel: ideTrainingJobs.baseModel,
        loraRank: ideTrainingJobs.loraRank,
        epochs: ideTrainingJobs.epochs,
        batchSize: ideTrainingJobs.batchSize,
        learningRate: ideTrainingJobs.learningRate,
        status: ideTrainingJobs.status,
        method: ideTrainingJobs.method,
        executor: ideTrainingJobs.executor,
        baseArtifactId: ideTrainingJobs.baseArtifactId,
        outputFormat: ideTrainingJobs.outputFormat,
        outputArtifactId: ideTrainingJobs.outputArtifactId,
        traceId: ideTrainingJobs.traceId,
        errorMessage: ideTrainingJobs.errorMessage,
      })
      .from(ideTrainingJobs)
      .innerJoin(projects, eq(projects.id, ideTrainingJobs.projectId))
      .where(and(eq(ideTrainingJobs.id, id), eq(projects.tenantId, tenantId)))
      .limit(1);
    if (!row) return null;
    return {
      ...row,
      projectId: Number(row.projectId),
      method: row.method as TrainMethod,
      executor: row.executor as TrainExecutorId,
      // An unknown stored value reads as "not recorded", so the registry default applies.
      outputFormat: isArtifactFormat(row.outputFormat) ? row.outputFormat : null,
    };
  }

  async update(id: string, patch: TrainingJobPatch): Promise<void> {
    // An absent key leaves its column alone.
    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== null));
    await this.db
      .update(ideTrainingJobs)
      .set({ ...set, updatedAt: sql`NOW()` })
      .where(eq(ideTrainingJobs.id, id));
  }

  async appendLog(jobId: string, message: string): Promise<void> {
    await this.db.insert(ideTrainingLogs).values({ id: crypto.randomUUID(), jobId, message });
  }
}

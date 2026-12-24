/**
 * In-memory fakes of the training-job ports, shared by the application/training tests.
 */
import type { NewTrainingJobRecord, TrainingJobPatch, TrainingJobRecord, TrainingJobRepository } from './trainingJobPorts';

export const JOB_TRACE = 'feedfacefeedfacefeedfacefeedface';

export class FakeTrainingJobs implements TrainingJobRepository {
  readonly rows = new Map<string, TrainingJobRecord>();
  /** project id → tenant id. */
  readonly projectTenant = new Map<number, number>([[3, 7]]);
  readonly logs: Array<{ jobId: string; message: string }> = [];
  readonly patches: Array<{ id: string; patch: TrainingJobPatch }> = [];

  async insert(record: NewTrainingJobRecord): Promise<void> {
    this.rows.set(record.id, { ...record, status: 'pending', outputArtifactId: null, errorMessage: null });
  }
  async findForTenant(tenantId: number, id: string): Promise<TrainingJobRecord | null> {
    const row = this.rows.get(id);
    return row && this.projectTenant.get(row.projectId) === tenantId ? { ...row } : null;
  }
  async update(id: string, patch: TrainingJobPatch): Promise<void> {
    this.patches.push({ id, patch });
    const row = this.rows.get(id);
    if (!row) return;
    this.rows.set(id, {
      ...row,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.errorMessage !== undefined ? { errorMessage: patch.errorMessage } : {}),
      ...(patch.outputArtifactId !== undefined ? { outputArtifactId: patch.outputArtifactId } : {}),
    });
  }
  async appendLog(jobId: string, message: string): Promise<void> {
    this.logs.push({ jobId, message });
  }

  /** Seed one job on project 3 (tenant 7). */
  seed(overrides: Partial<TrainingJobRecord> = {}): TrainingJobRecord {
    const row: TrainingJobRecord = {
      id: 'job-1',
      projectId: 3,
      datasetId: 'ds-1',
      baseModel: 'evermind-tiny',
      loraRank: 8,
      epochs: 3,
      batchSize: 4,
      learningRate: 0.0002,
      status: 'pending',
      method: 'lora',
      executor: 'browser-webgpu',
      baseArtifactId: null,
      outputFormat: null,
      outputArtifactId: null,
      traceId: JOB_TRACE,
      errorMessage: null,
      ...overrides,
    };
    this.rows.set(row.id, row);
    return row;
  }
}

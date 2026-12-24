/**
 * The read side of an IDE dataset as the HTTP surface serves it: the snake_case wire projection
 * (`GET /api/ide/datasets/:id`) and the two reads every dataset route makes. Routes call these;
 * they never select from `ide_datasets` themselves.
 */
import { desc, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { ideDatasets } from '../../infrastructure/database/schema';

/**
 * `SELECT *` projection that keeps the raw snake_case keys these endpoints expose.
 * Timestamp columns stay typed so JSON serialization uses the API-wide ISO-8601 UTC contract.
 */
const DATASET_VIEW = {
  id: ideDatasets.id,
  project_id: ideDatasets.projectId,
  name: ideDatasets.name,
  description: ideDatasets.description,
  capability_prompt: ideDatasets.capabilityPrompt,
  r2_key: ideDatasets.r2Key,
  example_count: ideDatasets.exampleCount,
  status: ideDatasets.status,
  // GOVERNANCE (0936). Served so the IDE surface can show what a corpus is allowed to be
  // BEFORE somebody presses train, rather than discovering it in a 403.
  classifications: ideDatasets.classifications,
  use_policy: ideDatasets.usePolicy,
  source_session_id: ideDatasets.sourceSessionId,
  source_object_id: ideDatasets.sourceObjectId,
  /** The Own Model journey trace (§4a): `GET /api/telemetry/spans?traceId=` returns the journey. */
  trace_id: ideDatasets.traceId,
  created_at: ideDatasets.createdAt,
  updated_at: ideDatasets.updatedAt,
};

/** A project's datasets, newest first. The caller checks the project is the tenant's. */
export function datasetViewsForProject(db: Db, projectId: number, limit: number) {
  return db
    .select(DATASET_VIEW)
    .from(ideDatasets)
    .where(eq(ideDatasets.projectId, projectId))
    .orderBy(desc(ideDatasets.createdAt))
    .limit(limit);
}

export type DatasetView = Awaited<ReturnType<typeof datasetViewsForProject>>[number];

/** One dataset's wire view by id, or null. Not tenant-scoped: the caller checks the project. */
export async function datasetViewById(db: Db, id: string): Promise<DatasetView | null> {
  const [row] = await db.select(DATASET_VIEW).from(ideDatasets).where(eq(ideDatasets.id, id));
  return row ?? null;
}

/**
 * Reads of a training job's log lines (`ide_training_logs`), as the raw snake_case rows the IDE
 * clients read. A trainer writes thousands of lines per job and a watcher polls every second, so the
 * tail costs the lines that are NEW: it seeks past its cursor on `idx_ide_training_logs_job_created`.
 */
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { ideTrainingLogs } from '../../infrastructure/database/schema';

export const trainingLogRow = {
  id: ideTrainingLogs.id,
  job_id: ideTrainingLogs.jobId,
  epoch: ideTrainingLogs.epoch,
  step: ideTrainingLogs.step,
  loss: ideTrainingLogs.loss,
  message: ideTrainingLogs.message,
  created_at: ideTrainingLogs.createdAt,
};

/** A job's first `limit` log lines, oldest first. */
export function readTrainingLogs(db: Db, jobId: string, limit: number) {
  return db
    .select(trainingLogRow)
    .from(ideTrainingLogs)
    .where(eq(ideTrainingLogs.jobId, jobId))
    .orderBy(asc(ideTrainingLogs.createdAt))
    .limit(limit);
}

/**
 * The last line a tail delivered. `createdAt` is Postgres' own text: a JS `Date` keeps milliseconds
 * where the column keeps microseconds, so a `Date` cursor sorts BEFORE the line it came from and
 * delivers it again on every poll. `id` separates lines written in the same microsecond.
 */
export interface TrainingLogCursor {
  createdAt: string;
  id: string;
}

/** Up to `limit` log lines after `after` (from the start when null), oldest first, and the next cursor. */
export async function readTrainingLogsAfter(db: Db, jobId: string, after: TrainingLogCursor | null, limit: number) {
  const { createdAt, id } = ideTrainingLogs;
  const read = await db
    .select({ row: trainingLogRow, at: sql<string>`${createdAt}::text` })
    .from(ideTrainingLogs)
    .where(and(
      eq(ideTrainingLogs.jobId, jobId),
      after ? sql`(${createdAt}, ${id}) > (${after.createdAt}::timestamptz, ${after.id})` : undefined,
    ))
    .orderBy(asc(createdAt), asc(id))
    .limit(limit);
  const last = read[read.length - 1];
  return { rows: read.map((r) => r.row), cursor: last ? { createdAt: last.at, id: last.row.id } : after };
}

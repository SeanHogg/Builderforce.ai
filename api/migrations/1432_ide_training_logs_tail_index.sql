-- 1432 · ide_training_logs: a log read stops at the lines it returns.
--
-- A trainer writes thousands of lines per job, and the log stream (application/training/trainingLogReads.ts) asks every
-- 1-8 s for the lines after its cursor, oldest first. With an index on job_id alone each poll read and sorted every line
-- of the job to return the few new ones. The new index starts with job_id, so it also serves what
-- idx_ide_training_logs_job_id served (the ON DELETE CASCADE from ide_training_jobs), which is dropped.
--
-- Plans at 100, 1 000 and 10 000 lines are asserted in application/training/trainingLogReads.growth.pglite.test.ts.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS idx_ide_training_logs_job_created ON ide_training_logs (job_id, created_at);
DROP INDEX IF EXISTS idx_ide_training_logs_job_id;

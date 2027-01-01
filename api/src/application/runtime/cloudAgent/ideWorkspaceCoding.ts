/**
 * Ticket 3089 runtime half — cloud/board durable + container runs write the
 * IDE workspace when no git repo is bound.
 *
 * Create-time routing lives in `ensureProjectCodingTarget`. Host dispatch already
 * uses `taskWorkspaceTarget`. The remaining hole was the cloud tool loop: when
 * `resolveTicketRepoContext` missed, `write_file` told the model to dump the
 * deliverable in its summary. Scratch-repo-at-create is rejected (Brain tenants
 * have no git provider). This module resolves the R2 working-tree substitute and
 * lists it (`cloudPrepareDirectives.ts` words it for the prompt); the file tools over it are the shared coding
 * provider on `ide/r2WorkspaceFs.ts` (wired in `ideWorkspaceProvider.ts`).
 */
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { ensureProjectCodingTarget } from '../../project/ensureProjectCodingTarget';
import { resolveTaskWorkspaceTarget } from '../../ide/taskWorkspaceTarget';
import { listWorkspaceFiles } from '../../ide/workspaceStore';

/** The R2 workspace a repo-less cloud run writes into. */
export interface IdeWorkspaceRun {
  bucket: R2Bucket;
  projectId: number;
  projectName: string;
}

/**
 * Resolve the IDE workspace for a cloud/board run, or null when there is no
 * R2 bucket / no task. Best-effort binds `ide_projects` for older Brain
 * projects that skipped create-time routing (idempotent).
 */
export async function resolveIdeWorkspaceForRun(
  env: Env,
  db: Db,
  tenantId: number,
  taskId: number,
): Promise<IdeWorkspaceRun | null> {
  const bucket = env.UPLOADS;
  if (!bucket) return null;
  const target = await resolveTaskWorkspaceTarget(db, tenantId, taskId);
  if (!target) return null;
  await ensureProjectCodingTarget(db, tenantId, { id: target.projectId }).catch((error) => {
    reportCaughtError(error, {
      source: 'application/runtime/cloudAgent/ideWorkspaceCoding.ts',
      operation: 'ensureProjectCodingTarget',
    });
  });
  return { bucket, projectId: target.projectId, projectName: target.projectName };
}

/** Compact listing the prompt shows so a wrong/empty workspace is visible before any LLM spend. */
export async function snapshotIdeWorkspace(run: IdeWorkspaceRun): Promise<{
  ide: { projectId: number; projectName: string };
  topLevel: string[];
  fileCount: number;
  truncated: boolean;
}> {
  const entries = await listWorkspaceFiles(run.bucket, run.projectId);
  const unique = [...new Set(entries.map((e) => {
    const i = e.path.indexOf('/');
    return i === -1 ? e.path : `${e.path.slice(0, i)}/`;
  }))].sort();
  return {
    ide: { projectId: run.projectId, projectName: run.projectName },
    topLevel: unique.slice(0, 40),
    fileCount: entries.length,
    truncated: unique.length > 40,
  };
}

import { eq, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { executionRollbacks, projectRepositories, pullRequests } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { mergeabilityRecord, stampExecutionPrMergeability } from '../runtime/prMergeability';
import { getLivePullRequestMergeability, type PrCoords } from './getPullRequestDetail';
import { isResolveError, resolveRepoCredential } from './resolveRepoCredential';

export async function refreshPrExecutionMergeability(
  db: Db, tenantId: number, prId: string, coords: PrCoords,
  verdict?: { mergeable: boolean | null; mergeableState: string | null },
): Promise<void> {
  const runs = await db.selectDistinct({ executionId: executionRollbacks.executionId })
    .from(executionRollbacks)
    .where(scopedToTenant(executionRollbacks, tenantId, eq(executionRollbacks.prRowId, prId), isNotNull(executionRollbacks.executionId)));
  if (!runs.length) return;
  const record = mergeabilityRecord(verdict ?? await getLivePullRequestMergeability(coords));
  await Promise.all(runs.flatMap(({ executionId }) => executionId == null ? [] : [stampExecutionPrMergeability(db, tenantId, executionId, record)]));
}

/** GitHub PR edits and pushes can change mergeability after a cloud run has landed. */
export async function refreshGitHubPrExecutionMergeability(
  env: Env, db: Db, repoFullName: string, number: number,
): Promise<void> {
  const rows = await db.select({ id: pullRequests.id, tenantId: pullRequests.tenantId, repoId: projectRepositories.id })
    .from(pullRequests)
    .innerJoin(projectRepositories, eq(projectRepositories.id, pullRequests.repoId))
    .where(sql`${pullRequests.number} = ${number}
      and ${pullRequests.tenantId} = ${projectRepositories.tenantId}
      and ${projectRepositories.provider} like 'github%'
      and lower(${projectRepositories.owner} || '/' || ${projectRepositories.repo}) = ${repoFullName.toLowerCase()}
      and (${projectRepositories.host} is null or lower(${projectRepositories.host}) = 'github.com')`);
  for (const row of rows) {
    const resolved = await resolveRepoCredential(db, integrationCredentialSecret(env), row.tenantId, row.repoId);
    if (isResolveError(resolved)) continue;
    await refreshPrExecutionMergeability(db, row.tenantId, row.id, { ...resolved.repo, token: resolved.token, number });
  }
}

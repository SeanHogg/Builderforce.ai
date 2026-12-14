/**
 * knowledgeRepoGraph — {@link RepoGraphPort} over the cloud repo map (PRD 38 §4.5, code
 * pack on web hosts): the project's linked (default) repository is a knowledge root whose
 * code structure the server already holds per commit (`cloudRepoMap.ts`, R2 by sha), so a
 * web host gets the code pack's references without uploading the repository.
 *
 * Root id: `rootIdFor({ host: 'cloud', repoId })` — the PRD's `${host}:${repoId}` for the
 * repository root. The map is built from the repository's default branch.
 */
import { rootIdFor } from '@builderforce/agent-tools';
import { historyOf } from '@builderforce/agent-tools/knowledge';
import { sourceOf } from '../repos/readRepoContents';
import { loadCloudHistory } from './cloudHistoryPort';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { commitShaFor, loadCloudRepoGraph, type CloudRepoMapDeps } from '../repos/cloudRepoMap';
import type { RepoReadContext } from '../repos/readRepoContents';
import { resolveDefaultRepoForProject } from '../repos/resolveDefaultRepo';
import { isResolveError, resolveRepoCredential } from '../repos/resolveRepoCredential';
import type { LinkedRepoRoot, RepoGraphPort } from './knowledgePorts';

export const linkedRepoRootId = (repoId: string): string => rootIdFor({ host: 'cloud', repoId, folderId: repoId });

/** The project's linked (default) repository as a readable context, or null when none/no credential. */
export interface LinkedRepoRead {
  repoId: string;
  rootId: string;
  /** The context every repo read goes through: credential + default branch. */
  read: RepoReadContext;
}

/**
 * The ONE resolution of a project's linked repository to a credentialed read context —
 * shared by the repo-map port below and the dossier's history / file-text port.
 */
export async function resolveLinkedRepoRead(db: Db, env: Env, tenantId: number, projectId: number): Promise<LinkedRepoRead | null> {
  const ref = await resolveDefaultRepoForProject(db, tenantId, projectId);
  if (!ref) return null;
  const cred = await resolveRepoCredential(db, integrationCredentialSecret(env), tenantId, ref.repoId);
  if (isResolveError(cred)) return null;
  return {
    repoId: ref.repoId,
    rootId: linkedRepoRootId(ref.repoId),
    read: {
      provider: cred.repo.provider, host: cred.repo.host, owner: cred.repo.owner, repo: cred.repo.repo,
      token: cred.token, ref: (cred.repo.defaultBranch ?? 'main').trim(),
    },
  };
}

export function cloudRepoGraphPort(env: Env, db: Db, tenantId: number, projectId: number): RepoGraphPort {
  let linked: Promise<LinkedRepoRoot | null> | null = null;
  const resolve = async (): Promise<LinkedRepoRoot | null> => {
    const found = await resolveLinkedRepoRead(db, env, tenantId, projectId);
    if (!found) return null;
    const deps: CloudRepoMapDeps = { env, tenantId, projectId, repo: found.read };
    return {
      rootId: found.rootId,
      async sha() {
        const r = await commitShaFor(deps);
        return r.ok ? r.sha : null;
      },
      async graph() {
        const r = await loadCloudRepoGraph(deps);
        return r.ok ? { graph: r.graph.graph.toJSON() } : null;
      },
    };
  };
  return { linked: () => (linked ??= resolve()) };
}

/** Only the authenticated project's linked root can supply a git timeline. */
export async function linkedWorldHistory(db: Db, env: Env, tenantId: number, projectId: number, rootId: string) {
  const linked = await resolveLinkedRepoRead(db, env, tenantId, projectId);
  if (!linked || linked.rootId !== rootId) return [];
  const history = await loadCloudHistory({ cacheEnv: env, repo: linked.read, source: sourceOf(linked.read), limit: 20 });
  if (!history) throw new Error('Linked repository history is unavailable');
  return historyOf(history.flatMap(c => c.sha ? [{
    sha: c.sha, at: c.at, title: c.subject ?? c.sha, paths: c.paths,
    ...(c.author ? { author: c.author.name } : {}),
    ...(c.agentIds ? { agentIds: c.agentIds } : {}),
  }] : []), rootId);
}

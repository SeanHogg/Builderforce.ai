/**
 * Deploy-target registry (DEP-G001).
 *
 * Each entry declares *whether* a project can deploy to that target right now and,
 * if not, a stable decline code the UI localizes. Availability is a pure function of
 * {@link DeployFacts}, which are loaded once per request so no target performs its
 * own I/O (no N+1). Distinct from the frontend's run-target ids.
 */
import type { Env } from '../../env';
import { getRepoStatus } from '../ide/repoBridge';

export type DeployTargetId = 'static-r2' | 'github-actions' | 'cloudflare-workers';
export type DeployDeclineCode = 'storageNotConfigured' | 'noRepoBound' | 'repoNotGithub';

/** Facts loaded once per request, so no target does its own I/O (no N+1). */
export interface DeployFacts {
  hasStorage: boolean;
  repo: { id: string; provider: string } | null;
}

export type DeployAvailability =
  | { id: DeployTargetId; available: true }
  | { id: DeployTargetId; available: false; reason: DeployDeclineCode };

interface DeployTarget {
  id: DeployTargetId;
  availability(f: DeployFacts): DeployAvailability;
}

const ok = (id: DeployTargetId): DeployAvailability => ({ id, available: true });
const decline = (id: DeployTargetId, reason: DeployDeclineCode): DeployAvailability => ({ id, available: false, reason });

/** Targets that ship through GitHub Actions need a bound GitHub repository. */
const requiresGithubRepo = (id: DeployTargetId) => (f: DeployFacts): DeployAvailability => {
  if (!f.repo) return decline(id, 'noRepoBound');
  if (f.repo.provider !== 'github') return decline(id, 'repoNotGithub');
  return ok(id);
};

export const DEPLOY_TARGETS: readonly DeployTarget[] = [
  {
    id: 'static-r2',
    availability: (f) => (f.hasStorage ? ok('static-r2') : decline('static-r2', 'storageNotConfigured')),
  },
  { id: 'github-actions', availability: requiresGithubRepo('github-actions') },
  // Workers deploys run from the same GitHub Actions workflow.
  { id: 'cloudflare-workers', availability: requiresGithubRepo('cloudflare-workers') },
];

/** Pure: evaluate every registered target against already-loaded facts. */
export function evaluateDeployTargets(facts: DeployFacts): DeployAvailability[] {
  return DEPLOY_TARGETS.map((t) => t.availability(facts));
}

export async function loadDeployFacts(env: Env, tenantId: number, projectId: number): Promise<DeployFacts> {
  const status = await getRepoStatus(env, tenantId, projectId);
  return {
    hasStorage: !!env.UPLOADS,
    repo: status.repoId ? { id: status.repoId, provider: status.provider ?? '' } : null,
  };
}

export async function listDeployTargets(env: Env, tenantId: number, projectId: number): Promise<DeployAvailability[]> {
  return evaluateDeployTargets(await loadDeployFacts(env, tenantId, projectId));
}

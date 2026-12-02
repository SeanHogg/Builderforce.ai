/**
 * deployRuns — the project's deploy pipelines as the operator sees them: the
 * recent GitHub Actions runs of the static-site workflow and the backend-Worker
 * workflow (with live step progress for whatever is in flight), plus the Worker's
 * own release history, and a rollback that redeploys one of those releases.
 *
 * The Worker history is `deployment_events` rows of environment
 * {@link WORKER_DEPLOY_ENVIRONMENT}, written by `recordWorkerDeployment` when the
 * generated workflow reports back over OIDC. That history is ALSO the rollback
 * allow-list: only a commit this project has actually deployed can be redeployed,
 * so the endpoint can never be used to push an arbitrary ref to production.
 *
 * Reading never throws for "can't ask": no repo, a non-GitHub provider or a
 * missing credential is a `reason` the UI renders, with the release history still
 * returned (it lives in our database, not the provider's).
 */
import { desc, eq, isNotNull } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { deploymentEvents } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { resolveRepoAuth, type ResolvedRepoAuth } from '../repos/githubClient';
import { resolveDefaultRepoForProject } from '../repos/resolveDefaultRepo';
import { readActionsRunSteps, readLatestActionsRun, type GithubRun } from '../repos/repoDelivery';
import { dispatchWorkflow } from '../runtime/githubActionsDispatch';
import { DEPLOY_WORKFLOW_PATH } from '../ide/deployWorkflow';
import { WORKER_DEPLOY_WORKFLOW_PATH } from '../backend/adapters/githubWorker';
import { WORKER_DEPLOY_ENVIRONMENT } from '../backend';

export interface DeployRunStep { name: string; status: string; conclusion: string | null; number: number }
export interface DeployRun {
  workflow: 'site' | 'worker';
  id: number | null;
  status: string;
  conclusion: string | null;
  sha: string | null;
  createdAt: string | null;
  htmlUrl: string | null;
  steps?: DeployRunStep[];
}
export interface WorkerRelease { sha: string; deployedAt: string }
export interface DeployRunsResult { provider: string | null; reason?: string; runs: DeployRun[]; workerReleases: WorkerRelease[] }

export type RedeployWorkerResult =
  | { ok: true }
  | { ok: false; status: 404 | 409 | 502; error: string; code?: string };

/** Runs listed per workflow — enough history to spot the last green deploy. */
const RUNS_PER_WORKFLOW = 10;
/** Worker releases offered for rollback. */
const WORKER_RELEASE_LIMIT = 20;

const WORKFLOWS: ReadonlyArray<{ workflow: DeployRun['workflow']; path: string }> = [
  { workflow: 'site', path: DEPLOY_WORKFLOW_PATH },
  { workflow: 'worker', path: WORKER_DEPLOY_WORKFLOW_PATH },
];

/** The dispatch / runs endpoints key a workflow on its file name, not its path. */
const workflowFile = (path: string): string => path.split('/').pop() as string;

/** The Worker's recorded deploys, newest first — ONE query. */
async function loadWorkerReleases(db: Db, tenantId: number, projectId: number): Promise<WorkerRelease[]> {
  const rows = await db
    .select({ sha: deploymentEvents.externalRef, deployedAt: deploymentEvents.deployedAt })
    .from(deploymentEvents)
    .where(scopedToTenant(
      deploymentEvents,
      tenantId,
      eq(deploymentEvents.projectId, projectId),
      eq(deploymentEvents.environment, WORKER_DEPLOY_ENVIRONMENT),
      isNotNull(deploymentEvents.externalRef),
    ))
    .orderBy(desc(deploymentEvents.deployedAt))
    .limit(WORKER_RELEASE_LIMIT);
  return rows.flatMap((r) => (r.sha ? [{ sha: r.sha, deployedAt: new Date(r.deployedAt).toISOString() }] : []));
}

/** Resolve the project's default repo to a GitHub credential, or say why not. */
async function resolveGithubDeployAuth(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<{ ok: true; auth: ResolvedRepoAuth } | { ok: false; provider: string | null; reason: string; detail: string }> {
  const repo = await resolveDefaultRepoForProject(db, tenantId, projectId);
  if (!repo) return { ok: false, provider: null, reason: 'no_repo', detail: 'no repository linked to this project' };
  if (repo.provider !== 'github') {
    return { ok: false, provider: repo.provider, reason: 'provider_unsupported', detail: `provider '${repo.provider}' has no Actions` };
  }
  const auth = await resolveRepoAuth(env, db, integrationCredentialSecret(env), tenantId, repo.repoId);
  if (!auth.ok) return { ok: false, provider: repo.provider, reason: 'no_credential', detail: auth.error };
  return { ok: true, auth: auth.auth };
}

function toDeployRun(workflow: DeployRun['workflow'], run: GithubRun): DeployRun {
  return {
    workflow,
    id: run.id ?? null,
    status: run.status ?? 'unknown',
    conclusion: run.conclusion ?? null,
    sha: run.head_sha ?? null,
    createdAt: run.created_at ?? null,
    htmlUrl: run.html_url ?? null,
  };
}

/** Attach live step progress to a run that is still going. A failed read leaves it step-less. */
async function withSteps(auth: ResolvedRepoAuth, run: DeployRun): Promise<DeployRun> {
  if (run.status === 'completed' || run.id == null) return run;
  const res = await readActionsRunSteps({ auth }, auth.coords, run.id);
  if (!res.ok) return run;
  const steps = (res.data.jobs ?? []).flatMap((job) => job.steps ?? []).map((s) => ({
    name: s.name, status: s.status, conclusion: s.conclusion ?? null, number: s.number,
  }));
  return { ...run, steps };
}

/**
 * Recent runs of both deploy workflows + the Worker release history.
 *
 * Provider calls: two runs listings in parallel, then at most two jobs reads (the
 * newest run of each workflow, only while it is in flight), also in parallel.
 */
export async function listDeployRuns(env: Env, db: Db, tenantId: number, projectId: number): Promise<DeployRunsResult> {
  const [resolved, workerReleases] = await Promise.all([
    resolveGithubDeployAuth(env, db, tenantId, projectId),
    loadWorkerReleases(db, tenantId, projectId),
  ]);
  if (!resolved.ok) return { provider: resolved.provider, reason: resolved.reason, runs: [], workerReleases };

  const { auth } = resolved;
  const listings = await Promise.all(WORKFLOWS.map(({ path }) =>
    readLatestActionsRun({ auth }, auth.coords, { workflow: workflowFile(path), perPage: RUNS_PER_WORKFLOW })));

  // A 404 is "this workflow was never enabled" — an empty list, not a fault. Any
  // other failure is surfaced as the reason so the UI does not claim "no deploys".
  let reason: string | undefined;
  const perWorkflow = WORKFLOWS.map(({ workflow }, i) => {
    const res = listings[i]!;
    if (!res.ok) {
      if (res.status !== 404) reason ??= res.code;
      return [];
    }
    return (res.data.workflow_runs ?? []).map((run) => toDeployRun(workflow, run));
  });

  // Steps only for the NEWEST run of each workflow — the one a deploy is watched on.
  const withNewestSteps = await Promise.all(perWorkflow.map(async (runs) => {
    const [newest, ...rest] = runs;
    return newest ? [await withSteps(auth, newest), ...rest] : runs;
  }));

  const runs = withNewestSteps.flat().sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  return { provider: 'github', ...(reason ? { reason } : {}), runs, workerReleases };
}

/**
 * Redeploy the backend Worker at a previously deployed commit (rollback).
 * The commit must be one this project's Worker has actually deployed.
 */
export async function redeployWorker(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  sha: string,
): Promise<RedeployWorkerResult> {
  const [recorded] = await db
    .select({ id: deploymentEvents.id })
    .from(deploymentEvents)
    .where(scopedToTenant(
      deploymentEvents,
      tenantId,
      eq(deploymentEvents.projectId, projectId),
      eq(deploymentEvents.environment, WORKER_DEPLOY_ENVIRONMENT),
      eq(deploymentEvents.externalRef, sha),
    ))
    .limit(1);
  if (!recorded) return { ok: false, status: 404, error: 'not a recorded deploy' };

  const resolved = await resolveGithubDeployAuth(env, db, tenantId, projectId);
  if (!resolved.ok) return { ok: false, status: 409, error: resolved.detail, code: resolved.reason };

  const branch = resolved.auth.repo.defaultBranch?.trim() || 'main';
  const res = await dispatchWorkflow(resolved.auth, WORKER_DEPLOY_WORKFLOW_PATH, branch, { ref: sha });
  if (res.ok) return { ok: true };
  if (res.code === 'workflow_missing' || res.code === 'workflow_outdated') {
    return { ok: false, status: 409, error: res.reason, code: res.code };
  }
  return { ok: false, status: 502, error: res.reason, code: res.code };
}

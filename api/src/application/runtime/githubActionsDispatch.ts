import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * githubActionsDispatch — queue an agent run onto a repo's GitHub Actions runners.
 *
 * This is the outbound half of the Actions surface; the inbound half is
 * presentation/routes/githubActionsRoutes.ts. See that file's header for why the
 * surface exists and why its trust model is OIDC rather than a shared secret.
 *
 * The container surface can PROVE liveness before committing a run to it
 * (probeContainerHealth hits a live process). Nothing equivalent exists here: an
 * Actions runner does not exist until GitHub schedules one, so the only
 * meaningful pre-flight is "can this run be QUEUED" — i.e. the repo is a GitHub
 * repo, we hold a credential that can dispatch, and the agent workflow is
 * actually present on the default branch. That is what {@link githubActionsAvailable}
 * answers, and it is why chooseCloudExecutor takes an availability flag for this
 * surface instead of a health flag.
 */
import { and, eq } from 'drizzle-orm';
import { githubRequest, repoPath, resolveRepoAuth, type ResolvedRepoAuth } from '../repos/githubClient';
import { resolveDefaultRepoForTask } from '../repos/resolveDefaultRepo';
import { AGENT_WORKFLOW_PATH, AGENT_WORKFLOW_REVISION, renderAgentWorkflow } from './githubActionsWorkflow';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { projectRepositories } from '../../infrastructure/database/schema';
import { resolveAppBaseUrl } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

export type ActionsDispatchResult =
  | { ok: true; queued: true }
  | { ok: false; code: string; reason: string };

/**
 * Is the agent workflow present in this repo?
 *
 * Cached: this is consulted on the dispatch hot path, the answer changes only
 * when someone (re-)enables the surface, and a miss costs a GitHub subrequest
 * inside a Worker with a tight budget. Invalidated by {@link ensureAgentWorkflow}
 * on write, so enabling the surface takes effect immediately rather than after
 * a TTL.
 */
export async function githubActionsAvailable(
  env: Env,
  db: Db,
  tenantId: number,
  repoId: string,
): Promise<boolean> {
  return getOrSetCached(
    env,
    workflowPresenceKey(tenantId, repoId),
    async () => {
      const auth = await resolveRepoAuth(env, db, integrationCredentialSecret(env), tenantId, repoId);
      if (!auth.ok || auth.auth.repo.provider !== 'github') return false;

      const res = await githubRequest<{ path: string }>({
        auth: auth.auth,
        path: repoPath(auth.auth.coords, `/contents/${AGENT_WORKFLOW_PATH}`),
      });
      return res.ok;
    },
    { kvTtlSeconds: 300, l1TtlMs: 60_000 },
  ).catch(() => false);
}

function workflowPresenceKey(tenantId: number, repoId: string): string {
  return `gh-actions-workflow:t:${tenantId}:r:${repoId}`;
}

/**
 * Write (or refresh) the agent workflow into the repo's default branch.
 *
 * NOTE ON PERMISSIONS — this is the step most likely to fail in the field.
 * Committing a file under `.github/workflows/` requires the `workflow` scope on
 * a user PAT, or `workflows: write` on the GitHub App installation. Both are
 * separate from ordinary `contents` write, and a credential that can push code
 * perfectly well will still be refused here. The 403 is surfaced verbatim rather
 * than being flattened into a generic failure, because "add the workflow scope"
 * is the only useful thing the operator can be told.
 */
export async function ensureAgentWorkflow(
  env: Env,
  db: Db,
  tenantId: number,
  repoId: string,
): Promise<{ ok: true; created: boolean } | { ok: false; code: string; reason: string }> {
  const auth = await resolveRepoAuth(env, db, integrationCredentialSecret(env), tenantId, repoId);
  if (!auth.ok) return { ok: false, code: 'unresolved', reason: auth.error };
  if (auth.auth.repo.provider !== 'github') {
    return { ok: false, code: 'unsupported', reason: `provider '${auth.auth.repo.provider}' has no Actions` };
  }

  const content = renderAgentWorkflow({ apiOrigin: resolveAppBaseUrl(env) });

  // Fetch the existing file's blob SHA — the contents API needs it to update
  // rather than reject with a 409. Absence simply means "create".
  const existing = await githubRequest<{ sha: string; content: string }>({
    auth: auth.auth,
    path: repoPath(auth.auth.coords, `/contents/${AGENT_WORKFLOW_PATH}`),
  });

  const put = await githubRequest<{ content: unknown }>({
    auth: auth.auth,
    path: repoPath(auth.auth.coords, `/contents/${AGENT_WORKFLOW_PATH}`),
    method: 'PUT',
    body: {
      message: 'chore: add Builderforce agent workflow',
      content: btoa(unescape(encodeURIComponent(content))),
      ...(existing.ok && existing.data?.sha ? { sha: existing.data.sha } : {}),
      ...(auth.auth.repo.defaultBranch ? { branch: auth.auth.repo.defaultBranch } : {}),
    },
  });

  if (!put.ok) return { ok: false, code: put.code, reason: put.reason };

  // Record WHICH revision this repo now carries, and take it off the refresh
  // queue. Every writer of the workflow file goes through here — the enable
  // button, the seeded template, and the refresh sweep — so this is the single
  // place the fact can be stamped, and the sweep does not need its own commit
  // path to keep the bookkeeping honest.
  await db
    .update(projectRepositories)
    .set({
      agentWorkflowRevision: AGENT_WORKFLOW_REVISION,
      agentWorkflowRefreshDue: null,
      agentWorkflowRefreshAttempts: 0,
      updatedAt: new Date(),
    })
    .where(and(eq(projectRepositories.id, repoId), eq(projectRepositories.tenantId, tenantId)))
    .catch((error) => reportCaughtError(error, { source: "application/runtime/githubActionsDispatch.ts", operation: "ensureAgentWorkflow", context: { logMessage: '[github-actions-dispatch] workflow revision stamp failed', details: { tenantId, repoId, error } } }));

  // The presence cache would otherwise keep saying "absent" for up to 5 minutes
  // after the operator enabled the surface.
  await invalidateCached(env, workflowPresenceKey(tenantId, repoId))
    .catch((error) => reportCaughtError(error, { source: "application/runtime/githubActionsDispatch.ts", operation: "ensureAgentWorkflow", context: { logMessage: '[github-actions-dispatch] workflow-presence cache invalidation failed', details: { tenantId, repoId, error } } }));
  return { ok: true, created: !existing.ok };
}

/**
 * Fire the workflow for one execution.
 *
 * `workflow_dispatch` returns 204 with no body: it means "accepted into the
 * queue", NOT "a runner started" and certainly not "the run succeeded". Nothing
 * downstream should treat a successful dispatch as progress — the run only
 * becomes real when the runner's first heartbeat arrives, which is precisely why
 * this surface needs its own (much larger) orphan-reaper ceiling. See
 * CLOUD_GITHUB_ACTIONS_SILENCE_MS in orphanReasons.ts.
 */
export async function dispatchGithubActionsRun(
  env: Env,
  db: Db,
  args: { tenantId: number; taskId: number; executionId: number; ref?: string },
): Promise<ActionsDispatchResult> {
  const defaultRepo = await resolveDefaultRepoForTask(db, args.tenantId, args.taskId);
  if (!defaultRepo) return { ok: false, code: 'no_repo', reason: 'no repository linked to this task' };

  const auth = await resolveRepoAuth(env, db, integrationCredentialSecret(env), args.tenantId, defaultRepo.repoId);
  if (!auth.ok) return { ok: false, code: 'unresolved', reason: auth.error };
  if (auth.auth.repo.provider !== 'github') {
    return { ok: false, code: 'unsupported', reason: `provider '${auth.auth.repo.provider}' has no Actions` };
  }

  const ref = args.ref ?? auth.auth.repo.defaultBranch ?? 'main';

  const res = await dispatchWorkflow(auth.auth, AGENT_WORKFLOW_PATH, ref, { execution_id: String(args.executionId) });
  if (!res.ok) {
    // "run ensureAgentWorkflow" is the fix for a missing agent workflow; the
    // generic wording from dispatchWorkflow does not suggest it.
    if (res.code === 'workflow_missing') {
      return { ok: false, code: res.code, reason: `${res.reason} — enable the GitHub Actions surface for this repo first` };
    }
    return res;
  }

  return { ok: true, queued: true };
}

export type WorkflowDispatchResult = { ok: true } | { ok: false; code: string; reason: string };

/**
 * Fire `workflow_dispatch` on one workflow file — THE dispatch call, shared by the
 * agent surface and the Worker redeploy. `inputs` are strings on the wire
 * regardless of declared type; the runner parses.
 *
 *   404 → `workflow_missing`: GitHub does not distinguish "no repo" from "no such
 *         workflow on `ref`", and the latter is what it almost always means.
 *   422 → `workflow_outdated`: the file exists but does not declare an input we
 *         sent (or has no `workflow_dispatch` trigger) — an older revision.
 */
export async function dispatchWorkflow(
  auth: ResolvedRepoAuth,
  workflowPath: string,
  ref: string,
  inputs: Record<string, string>,
): Promise<WorkflowDispatchResult> {
  const workflowFile = workflowPath.split('/').pop() as string;
  const res = await githubRequest<undefined>({
    auth,
    path: repoPath(auth.coords, `/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`),
    method: 'POST',
    body: { ref, inputs },
  });
  if (res.ok) return { ok: true };
  if (res.status === 404) {
    return { ok: false, code: 'workflow_missing', reason: `${workflowPath} not found on '${ref}'` };
  }
  if (res.status === 422) {
    return { ok: false, code: 'workflow_outdated', reason: 're-run Enable deploys to update the workflow' };
  }
  return { ok: false, code: res.code, reason: res.reason };
}

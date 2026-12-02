/**
 * deployRuns — the deploy-runs read and the Worker rollback.
 *
 * GitHub is faked at `githubRequest` (keyed by path) so the shared readers
 * (`readLatestActionsRun`, `readActionsRunSteps`) and `dispatchWorkflow` run for
 * real: what is asserted is the calls the use case makes, not a mock of itself.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const gh = vi.hoisted(() => ({
  githubRequest: vi.fn(),
  resolveRepoAuth: vi.fn(),
  resolveDefaultRepoForProject: vi.fn(),
}));

// No `importOriginal` here: loading the real client pulls in (through a cycle)
// the very modules under test, which would then bind the REAL `githubRequest`.
vi.mock('../repos/githubClient', () => ({
  githubRequest: gh.githubRequest,
  resolveRepoAuth: gh.resolveRepoAuth,
  repoPath: (coords: { owner: string; repo: string }, suffix: string) =>
    `/repos/${encodeURIComponent(coords.owner)}/${encodeURIComponent(coords.repo)}${suffix}`,
}));
vi.mock('../repos/resolveDefaultRepo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../repos/resolveDefaultRepo')>()),
  resolveDefaultRepoForProject: gh.resolveDefaultRepoForProject,
}));
vi.mock('../integrations/integrationCredentialSecret', () => ({ integrationCredentialSecret: () => 'secret' }));

const { listDeployRuns, redeployWorker } = await import('./deployRuns');

const env = {} as Env;
const TENANT = 7;
const PROJECT = 42;
const SHA = 'b'.repeat(40);

const auth = {
  coords: { host: null, owner: 'acme', repo: 'app' },
  token: 't',
  authKind: 'user_token' as const,
  repo: { id: 'repo-1', provider: 'github', projectId: PROJECT, defaultBranch: 'main', segmentId: null },
};

const ok = <T>(data: T) => ({ ok: true, status: 200, data, headers: new Headers() });
const fail = (status: number, code = 'provider_error') => ({ ok: false, status, code, reason: `HTTP ${status}` });

const run = (id: number, status: string, createdAt: string, conclusion: string | null = null) => ({
  id, status, conclusion, head_sha: `${id}`.padStart(40, '0'), created_at: createdAt,
  html_url: `https://github.com/acme/app/actions/runs/${id}`, head_branch: 'main', updated_at: createdAt,
});

/** Route the fake GitHub by path. */
function github(routes: { site?: unknown; worker?: unknown; jobs?: Record<number, unknown>; dispatch?: unknown }) {
  gh.githubRequest.mockImplementation(async ({ path }: { path: string }) => {
    if (path.includes('/builderforce-deploy.yml/runs')) return routes.site ?? ok({ workflow_runs: [] });
    if (path.includes('/builderforce-worker-deploy.yml/runs')) return routes.worker ?? ok({ workflow_runs: [] });
    const jobs = /\/actions\/runs\/(\d+)\/jobs/.exec(path);
    if (jobs) return routes.jobs?.[Number(jobs[1])] ?? fail(404, 'not_found');
    if (path.endsWith('/dispatches')) return routes.dispatch ?? { ok: true, status: 204, data: undefined, headers: new Headers() };
    throw new Error(`unexpected GitHub call ${path}`);
  });
}

const githubPaths = () => gh.githubRequest.mock.calls.map(([args]) => (args as { path: string }).path);

beforeEach(() => {
  gh.githubRequest.mockReset();
  gh.resolveRepoAuth.mockReset().mockResolvedValue({ ok: true, auth });
  gh.resolveDefaultRepoForProject.mockReset().mockResolvedValue({
    repoId: 'repo-1', provider: 'github', owner: 'acme', repo: 'app', defaultBranch: 'main',
  });
});

describe('listDeployRuns', () => {
  it('reads both workflows (10 runs each) and the Worker history in one query', async () => {
    github({
      site: ok({ workflow_runs: [run(11, 'completed', '2026-12-01T10:00:00Z', 'success')] }),
      worker: ok({ workflow_runs: [run(21, 'completed', '2026-12-01T11:00:00Z', 'failure')] }),
    });
    const db = fakeDb([[{ sha: SHA, deployedAt: new Date('2026-12-01T09:00:00Z') }, { sha: null, deployedAt: new Date() }]]);

    const result = await listDeployRuns(env, db as unknown as Db, TENANT, PROJECT);

    const paths = githubPaths();
    expect(paths.filter((p) => p.includes('/runs?'))).toHaveLength(2);
    expect(paths.every((p) => !p.includes('/jobs'))).toBe(true); // nothing in flight
    expect(paths.filter((p) => p.includes('/runs?')).every((p) => p.includes('per_page=10'))).toBe(true);
    expect(db.calls).toHaveLength(1);
    expect(result).toEqual({
      provider: 'github',
      runs: [
        expect.objectContaining({ workflow: 'worker', id: 21, status: 'completed', conclusion: 'failure' }),
        expect.objectContaining({ workflow: 'site', id: 11, status: 'completed', conclusion: 'success' }),
      ],
      workerReleases: [{ sha: SHA, deployedAt: '2026-12-01T09:00:00.000Z' }],
    });
  });

  it('fetches steps only for the newest run of a workflow that is still in flight', async () => {
    github({
      site: ok({ workflow_runs: [run(12, 'in_progress', '2026-12-02T10:00:00Z'), run(13, 'in_progress', '2026-12-01T10:00:00Z')] }),
      worker: ok({ workflow_runs: [run(22, 'completed', '2026-12-02T09:00:00Z', 'success')] }),
      jobs: {
        12: ok({ jobs: [
          { name: 'build', status: 'completed', conclusion: 'success', steps: [{ name: 'Checkout', status: 'completed', conclusion: 'success', number: 1 }] },
          { name: 'deploy', status: 'in_progress', conclusion: null, steps: [{ name: 'Publish', status: 'in_progress', conclusion: null, number: 1 }] },
        ] }),
      },
    });

    const result = await listDeployRuns(env, fakeDb([[]]) as unknown as Db, TENANT, PROJECT);

    const jobReads = githubPaths().filter((p) => p.includes('/jobs'));
    expect(jobReads).toEqual(['/repos/acme/app/actions/runs/12/jobs']);
    const newest = result.runs.find((r) => r.id === 12);
    expect(newest?.steps).toEqual([
      { name: 'Checkout', status: 'completed', conclusion: 'success', number: 1 },
      { name: 'Publish', status: 'in_progress', conclusion: null, number: 1 },
    ]);
    expect(result.runs.find((r) => r.id === 13)?.steps).toBeUndefined();
  });

  it('treats a workflow that was never enabled (404) as no runs, not a fault', async () => {
    github({ site: fail(404, 'not_found'), worker: ok({ workflow_runs: [] }) });
    const result = await listDeployRuns(env, fakeDb([[]]) as unknown as Db, TENANT, PROJECT);
    expect(result).toEqual({ provider: 'github', runs: [], workerReleases: [] });
  });

  it('answers a non-GitHub repo with a reason and the release history, never a throw', async () => {
    gh.resolveDefaultRepoForProject.mockResolvedValue({ repoId: 'r', provider: 'gitlab', owner: 'a', repo: 'b', defaultBranch: 'main' });
    const result = await listDeployRuns(env, fakeDb([[{ sha: SHA, deployedAt: new Date('2026-12-01T09:00:00Z') }]]) as unknown as Db, TENANT, PROJECT);
    expect(result).toEqual({
      provider: 'gitlab', reason: 'provider_unsupported', runs: [],
      workerReleases: [{ sha: SHA, deployedAt: '2026-12-01T09:00:00.000Z' }],
    });
    expect(gh.githubRequest).not.toHaveBeenCalled();
  });

  it('answers a project with no repo with reason no_repo', async () => {
    gh.resolveDefaultRepoForProject.mockResolvedValue(null);
    const result = await listDeployRuns(env, fakeDb([[]]) as unknown as Db, TENANT, PROJECT);
    expect(result).toEqual({ provider: null, reason: 'no_repo', runs: [], workerReleases: [] });
  });
});

describe('redeployWorker', () => {
  it('refuses a SHA that is not a recorded Worker deploy with 404 and dispatches nothing', async () => {
    github({});
    const result = await redeployWorker(env, fakeDb([[]]) as unknown as Db, TENANT, PROJECT, SHA);
    expect(result).toEqual({ ok: false, status: 404, error: 'not a recorded deploy' });
    expect(gh.githubRequest).not.toHaveBeenCalled();
  });

  it('dispatches the Worker workflow on the default branch with the SHA as ref', async () => {
    github({});
    const result = await redeployWorker(env, fakeDb([[{ id: 1 }]]) as unknown as Db, TENANT, PROJECT, SHA);
    expect(result).toEqual({ ok: true });
    expect(gh.githubRequest).toHaveBeenCalledWith(expect.objectContaining({
      path: '/repos/acme/app/actions/workflows/builderforce-worker-deploy.yml/dispatches',
      method: 'POST',
      body: { ref: 'main', inputs: { ref: SHA } },
    }));
  });

  it('maps a 422 (workflow predates the ref input) to 409 workflow_outdated', async () => {
    github({ dispatch: fail(422, 'provider_error') });
    const result = await redeployWorker(env, fakeDb([[{ id: 1 }]]) as unknown as Db, TENANT, PROJECT, SHA);
    expect(result).toEqual({
      ok: false, status: 409, code: 'workflow_outdated', error: 're-run Enable deploys to update the workflow',
    });
  });

  it('maps a missing workflow (404) to 409 workflow_missing', async () => {
    github({ dispatch: fail(404, 'not_found') });
    const result = await redeployWorker(env, fakeDb([[{ id: 1 }]]) as unknown as Db, TENANT, PROJECT, SHA);
    expect(result).toMatchObject({ ok: false, status: 409, code: 'workflow_missing' });
  });
});

/**
 * dispatchWorkflow — THE `workflow_dispatch` call — and the agent surface's use
 * of it. GitHub is faked at `githubRequest`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { ResolvedRepoAuth } from '../repos/githubClient';

const gh = vi.hoisted(() => ({ githubRequest: vi.fn(), resolveRepoAuth: vi.fn(), resolveDefaultRepoForTask: vi.fn() }));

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
  resolveDefaultRepoForTask: gh.resolveDefaultRepoForTask,
}));
vi.mock('../integrations/integrationCredentialSecret', () => ({ integrationCredentialSecret: () => 'secret' }));

const { dispatchWorkflow, dispatchGithubActionsRun } = await import('./githubActionsDispatch');
const { AGENT_WORKFLOW_PATH } = await import('./githubActionsWorkflow');

const auth: ResolvedRepoAuth = {
  coords: { host: null, owner: 'acme', repo: 'app' },
  token: 't',
  authKind: 'user_token',
  repo: { id: 'repo-1', provider: 'github', projectId: 1, defaultBranch: 'main', segmentId: null },
};

const respond = (status: number, code = 'provider_error') => (status < 300
  ? { ok: true, status, data: undefined, headers: new Headers() }
  : { ok: false, status, code, reason: `HTTP ${status}` });

beforeEach(() => {
  gh.githubRequest.mockReset();
  gh.resolveRepoAuth.mockReset().mockResolvedValue({ ok: true, auth });
  gh.resolveDefaultRepoForTask.mockReset().mockResolvedValue({ repoId: 'repo-1', provider: 'github', owner: 'acme', repo: 'app', defaultBranch: 'main' });
});

describe('dispatchWorkflow', () => {
  it('POSTs ref + inputs to the workflow file’s dispatch endpoint', async () => {
    gh.githubRequest.mockResolvedValue(respond(204));
    await expect(dispatchWorkflow(auth, '.github/workflows/deploy.yml', 'main', { ref: 'abc' })).resolves.toEqual({ ok: true });
    expect(gh.githubRequest).toHaveBeenCalledWith(expect.objectContaining({
      path: '/repos/acme/app/actions/workflows/deploy.yml/dispatches',
      method: 'POST',
      body: { ref: 'main', inputs: { ref: 'abc' } },
    }));
  });

  it('reads a 404 as the workflow missing on the ref', async () => {
    gh.githubRequest.mockResolvedValue(respond(404, 'not_found'));
    await expect(dispatchWorkflow(auth, '.github/workflows/deploy.yml', 'main', {}))
      .resolves.toMatchObject({ ok: false, code: 'workflow_missing' });
  });

  it('reads a 422 as an outdated workflow that must be re-enabled', async () => {
    gh.githubRequest.mockResolvedValue(respond(422));
    await expect(dispatchWorkflow(auth, '.github/workflows/deploy.yml', 'main', { ref: 'abc' })).resolves.toEqual({
      ok: false, code: 'workflow_outdated', reason: 're-run Enable deploys to update the workflow',
    });
  });

  it('passes any other failure through with the client’s code', async () => {
    gh.githubRequest.mockResolvedValue(respond(403, 'unauthorized'));
    await expect(dispatchWorkflow(auth, '.github/workflows/deploy.yml', 'main', {}))
      .resolves.toEqual({ ok: false, code: 'unauthorized', reason: 'HTTP 403' });
  });
});

describe('dispatchGithubActionsRun', () => {
  const args = { tenantId: 1, taskId: 2, executionId: 3 };

  it('queues the agent workflow with the execution id as a string input', async () => {
    gh.githubRequest.mockResolvedValue(respond(204));
    await expect(dispatchGithubActionsRun({} as Env, {} as Db, args)).resolves.toEqual({ ok: true, queued: true });
    expect(gh.githubRequest).toHaveBeenCalledWith(expect.objectContaining({
      path: `/repos/acme/app/actions/workflows/${AGENT_WORKFLOW_PATH.split('/').pop()}/dispatches`,
      body: { ref: 'main', inputs: { execution_id: '3' } },
    }));
  });

  it('tells the operator to enable the surface when the agent workflow is missing', async () => {
    gh.githubRequest.mockResolvedValue(respond(404, 'not_found'));
    const result = await dispatchGithubActionsRun({} as Env, {} as Db, args);
    expect(result).toMatchObject({ ok: false, code: 'workflow_missing' });
    expect(result.ok ? '' : result.reason).toContain('enable the GitHub Actions surface for this repo first');
  });
});

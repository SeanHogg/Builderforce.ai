/**
 * The repo bridge's writes are Developer actions on the server (requireRole(DEVELOPER) on
 * /api/ide/projects/:id/import|commit|create-repo|enable-deploys). Each control reads the ONE
 * web gate (`useDeveloperGate`): DISABLED for a viewer with `common.requiresDeveloperRole` as its
 * title — never hidden — and enabled for a developer.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const perm = vi.hoisted(() => ({ role: 'viewer' as string | undefined }));
const repo = vi.hoisted(() => ({ status: vi.fn(), import: vi.fn(), commit: vi.fn(), createRepo: vi.fn(), enableDeploys: vi.fn() }));

vi.mock('next-intl', () => {
  const translators: Record<string, (key: string) => string> = {};
  const make = (namespace: string) => {
    const t = ((key: string) => `${namespace}.${key}`) as ((key: string) => string) & { rich: (key: string) => string };
    t.rich = (key: string) => `${namespace}.${key}`;
    return t;
  };
  return { useTranslations: (namespace: string) => translators[namespace] ??= make(namespace) };
});
vi.mock('@/lib/rbac', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/rbac')>();
  return {
    ...real,
    usePermission: (cap: keyof typeof real.CAPABILITIES) => ({
      allowed: real.hasMinRole(perm.role, real.CAPABILITIES[cap]), role: perm.role, required: real.CAPABILITIES[cap],
    }),
  };
});
vi.mock('@/lib/ideRepoApi', () => ({ ideRepoApi: repo }));
vi.mock('@/lib/builderforceApi', () => ({ integrationsApi: { list: vi.fn(async () => []) } }));
vi.mock('@/hooks/usePanelTask', () => ({
  usePanelTask: () => ({ busy: false, error: null, run: async <T,>(action: () => Promise<T>) => action() }),
}));
vi.mock('@/components/confirmContext', () => ({ useConfirm: () => vi.fn(async () => true) }));

const { RepoSyncControl } = await import('./RepoSyncControl');
const { GitHubDeployPanel } = await import('./GitHubDeployPanel');

const ROLE_HINT = 'common.requiresDeveloperRole';
const linked = { linked: true, repoId: 9, owner: 'acme', repo: 'site', provider: 'github', lastSyncedRef: null };

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
  for (const fn of Object.values(repo)) fn.mockReset();
  perm.role = 'viewer';
});

describe('RepoSyncControl', () => {
  it('regression: a viewer sees Import and Commit disabled with the role hint, and nothing is sent', async () => {
    repo.status.mockResolvedValue(linked);
    render(<RepoSyncControl projectId={4} />);
    await waitFor(() => expect(button('repoSync.import')).toBeInTheDocument());
    for (const name of ['repoSync.import', 'repoSync.commit']) {
      expect(button(name).disabled).toBe(true);
      expect(button(name).title).toBe(ROLE_HINT);
      fireEvent.click(button(name));
    }
    expect(repo.import).not.toHaveBeenCalled();
    expect(repo.commit).not.toHaveBeenCalled();
  });

  it('regression: a developer sees Import and Commit enabled with no role hint', async () => {
    perm.role = 'developer';
    repo.status.mockResolvedValue(linked);
    render(<RepoSyncControl projectId={4} />);
    await waitFor(() => expect(button('repoSync.import')).toBeInTheDocument());
    for (const name of ['repoSync.import', 'repoSync.commit']) {
      expect(button(name).disabled).toBe(false);
      expect(button(name).title).toBe('');
    }
  });

  it('regression: a viewer sees Create repo disabled with the role hint; a developer does not', async () => {
    repo.status.mockResolvedValue({ linked: false });
    const { unmount } = render(<RepoSyncControl projectId={4} />);
    await waitFor(() => expect(button('repoSync.createRepo')).toBeInTheDocument());
    expect(button('repoSync.createRepo').disabled).toBe(true);
    expect(button('repoSync.createRepo').title).toBe(ROLE_HINT);
    unmount();

    perm.role = 'developer';
    render(<RepoSyncControl projectId={4} />);
    await waitFor(() => expect(button('repoSync.createRepo')).toBeInTheDocument());
    expect(button('repoSync.createRepo').disabled).toBe(false);
  });
});

describe('GitHubDeployPanel', () => {
  it('regression: a viewer sees Enable deploys disabled with the role hint, and nothing is sent', async () => {
    repo.status.mockResolvedValue(linked);
    render(<GitHubDeployPanel projectId={4} />);
    await waitFor(() => expect(button('ide.deploy.enable')).toBeInTheDocument());
    expect(button('ide.deploy.enable').disabled).toBe(true);
    expect(button('ide.deploy.enable').title).toBe(ROLE_HINT);
    fireEvent.click(button('ide.deploy.enable'));
    expect(repo.enableDeploys).not.toHaveBeenCalled();
  });

  it('regression: a developer sees Enable deploys enabled', async () => {
    perm.role = 'developer';
    repo.status.mockResolvedValue(linked);
    render(<GitHubDeployPanel projectId={4} />);
    await waitFor(() => expect(button('ide.deploy.enable')).toBeInTheDocument());
    expect(button('ide.deploy.enable').disabled).toBe(false);
    expect(button('ide.deploy.enable').title).toBe('');
  });
});

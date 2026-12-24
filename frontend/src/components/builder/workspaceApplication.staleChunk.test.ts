import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import type { WorkspaceApplicationModules } from './workspaceApplication';

const recovery = vi.hoisted(() => ({ recovered: [] as unknown[] }));

// The ONE chunk recovery, observed: the real predicate decides, the reload itself is not run in a test.
vi.mock('@/lib/chunkErrorRecovery', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chunkErrorRecovery')>();
  return {
    ...actual,
    recoverIfChunkLoadError: (error: unknown) => {
      if (!actual.isChunkLoadError(error)) return false;
      recovery.recovered.push(error);
      return true;
    },
  };
});

const { createWorkspaceApplication } = await import('./workspaceApplication');

const store = { id: 51, kind: 'local', write: vi.fn(async () => undefined) } as unknown as WorkspaceFileStore;
const chunk = () => Object.assign(new Error('Loading chunk 70246 failed.'), { name: 'ChunkLoadError' });
/** Loaders that fail the way a tab older than the deploy does. */
const staleModules: WorkspaceApplicationModules = {
  runTargets: async () => { throw chunk(); },
  manifest: async () => { throw chunk(); },
};

beforeEach(() => { recovery.recovered = []; });

describe('createWorkspaceApplication on a stale tab', () => {
  it('regression: a stale chunk loading the run targets declines as staleClient and goes to chunk recovery', async () => {
    const changed = vi.fn();
    const application = createWorkspaceApplication(store, changed, { modules: staleModules });
    expect(await application.start()).toEqual({ ok: false, code: 'staleClient', detail: 'Loading chunk 70246 failed.', declined: [] });
    expect(recovery.recovered).toHaveLength(1);
    expect(changed).not.toHaveBeenCalled();
  });

  it('regression: a stale chunk loading the manifest parser declines writeManifest as staleClient, writing nothing', async () => {
    const application = createWorkspaceApplication(store, () => undefined, { modules: staleModules });
    expect(await application.writeManifest('{"version":1}')).toEqual({ ok: false, code: 'staleClient', detail: 'Loading chunk 70246 failed.' });
    expect(recovery.recovered).toHaveLength(1);
    expect(store.write).not.toHaveBeenCalled();
  });

  it('any other load failure still rejects (it is not a stale tab)', async () => {
    const broken: WorkspaceApplicationModules = { runTargets: async () => { throw new Error('boom'); }, manifest: async () => { throw new Error('boom'); } };
    const application = createWorkspaceApplication(store, () => undefined, { modules: broken });
    await expect(application.start()).rejects.toThrow('boom');
    expect(recovery.recovered).toEqual([]);
  });
});

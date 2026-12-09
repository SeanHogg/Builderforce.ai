import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));

// The REAL classes: the dispatch maps a refused write by `instanceof WriteRefusedError`.
import { TargetExistsError, WriteRefusedError } from '@builderforce/composer-commands';
import { createStoreWorkspacePort } from './composerWorkspacePort';
import type { WorkspaceFileStore } from './workspaceFileStore';

function fakeStore(initial: Record<string, string>) {
  const files = new Map(Object.entries(initial));
  const store = {
    id: 9,
    kind: 'server' as const,
    list: vi.fn(async () => [...files.keys()].map((path) => ({ path, content: '', type: 'file' as const }))),
    read: vi.fn(async (path: string) => files.get(path) ?? ''),
    write: vi.fn(async (path: string, content: string) => { files.set(path, content); }),
    remove: vi.fn(async (path: string) => { files.delete(path); }),
    search: vi.fn(),
  } as unknown as WorkspaceFileStore;
  return { store, files };
}

const confirm = vi.fn(async () => true);

describe('createStoreWorkspacePort: move containment', () => {
  it('regression: a move TO a path above the project is refused with the real WriteRefusedError, and nothing moves', async () => {
    const { store, files } = fakeStore({ 'a.json': '1' });
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    const error = await port.move('/a.json', '/../evil.json').catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(WriteRefusedError);
    expect((error as WriteRefusedError).refusals).toEqual([{ file: '/../evil.json', reason: 'outside-folder' }]);
    expect(store.write).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
    expect([...files.keys()]).toEqual(['a.json']);
  });

  it('regression: a move FROM a path above the project is refused too (nothing is read out of the project)', async () => {
    const { store } = fakeStore({ 'a.json': '1' });
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    const error = await port.move('/a/../../secret', '/ok.json').catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(WriteRefusedError);
    expect(store.read).not.toHaveBeenCalled();
  });

  it('an existing target is still the typed TargetExistsError, not a refusal', async () => {
    const { store } = fakeStore({ 'a.json': '1', 'b.json': '2' });
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    await expect(port.move('/a.json', '/b.json')).rejects.toBeInstanceOf(TargetExistsError);
  });
});

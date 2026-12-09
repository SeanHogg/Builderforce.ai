import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.fn();
vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: (...args: unknown[]) => notify(...args) }));

// The REAL error classes (`@builderforce/composer-commands`): the dispatch words a refused write by `instanceof`, so a
// look-alike mock would pass here and fail in the page.
import { TargetExistsError, WriteRefusedError } from '@builderforce/composer-commands';
import { createStoreWorkspacePort, NOTIFY_QUIET_MS, storePath, WEB_WORKSPACE_ROOT } from './composerWorkspacePort';
import type { WorkspaceFileStore } from './workspaceFileStore';

function fakeStore(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const list = vi.fn(async () => [...files.keys()].map((path) => ({ path, content: '', type: 'file' as const })));
  const store = {
    id: 7,
    kind: 'server' as const,
    list,
    read: vi.fn(async (path: string) => { const text = files.get(path); if (text === undefined) throw new Error('missing'); return text; }),
    write: vi.fn(async (path: string, content: string) => { files.set(path, content); }),
    remove: vi.fn(async (path: string) => { files.delete(path); }),
    search: vi.fn(),
  } as unknown as WorkspaceFileStore;
  return { store, files, list };
}

const confirm = vi.fn(async () => true);

beforeEach(() => { vi.useFakeTimers(); notify.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe('storePath', () => {
  it('spells a path the way the store does: forward slashes, no leading or trailing slash', () => {
    expect(storePath('/a/b/')).toBe('a/b');
    expect(storePath('\\a\\b.ts')).toBe('a/b.ts');
    expect(storePath('//a')).toBe('a');
    expect(storePath('/')).toBe('');
  });
});

describe('createStoreWorkspacePort', () => {
  it('has ONE folder: the project, rooted at /', async () => {
    const { store } = fakeStore();
    const port = createStoreWorkspacePort({ store, name: 'My app', confirm });
    expect(port.folders()).toEqual([{ name: 'My app', path: WEB_WORKSPACE_ROOT }]);
    await expect(port.pickFolder('where')).resolves.toEqual({ name: 'My app', path: WEB_WORKSPACE_ROOT });
    expect(port.remoteName()).toBeUndefined();
  });

  it('lists the store ONCE for a run, however many paths it is asked about', async () => {
    const { store, list } = fakeStore({ 'src/a.ts': 'a', 'package.json': '{}' });
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    await port.exists('/src/a.ts');
    await port.stat('/package.json');
    await port.listDir('/');
    await port.readText('/src/a.ts');
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('answers exists / stat / listDir from the project-relative paths', async () => {
    const { store } = fakeStore({ 'src/a.ts': 'a', 'src/lib/b.ts': 'b', 'package.json': '{}' });
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    await expect(port.exists('/src/a.ts')).resolves.toBe(true);
    await expect(port.exists('/nope.ts')).resolves.toBe(false);
    await expect(port.stat('/src')).resolves.toBe('directory');
    await expect(port.stat('/src/a.ts')).resolves.toBe('file');
    await expect(port.stat('/missing')).resolves.toBeUndefined();
    expect((await port.listDir('/')).sort()).toEqual(['package.json', 'src']);
    expect((await port.listDir('/src')).sort()).toEqual(['a.ts', 'lib']);
    expect(await port.listDir('/empty')).toEqual([]);
  });

  it('reads a file that exists and answers undefined for one that does not', async () => {
    const { store } = fakeStore({ 'a.txt': 'hello' });
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    await expect(port.readText('/a.txt')).resolves.toBe('hello');
    await expect(port.readText('/b.txt')).resolves.toBeUndefined();
  });

  it('writes through the store, keeps its listing current, and tells the editor ONCE after a burst', async () => {
    const { store } = fakeStore();
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    await port.writeText('/src/a.ts', 'a');
    await port.writeText('/src/b.ts', 'b');
    expect(store.write).toHaveBeenCalledWith('src/a.ts', 'a');
    await expect(port.exists('/src/b.ts')).resolves.toBe(true);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(NOTIFY_QUIET_MS + 1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(7, ['src/a.ts', 'src/b.ts']);
  });

  it('refuses a path that leads above the project, before and at write time', async () => {
    const { store } = fakeStore();
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    await expect(port.checkWrites(['/ok/a.ts', '/../evil.ts'])).resolves.toEqual([{ file: '/../evil.ts', reason: 'outside-folder' }]);
    await expect(port.writeText('/../evil.ts', 'x')).rejects.toMatchObject({ name: 'WriteRefusedError', refusals: [{ file: '/../evil.ts', reason: 'outside-folder' }] });
    expect(store.write).not.toHaveBeenCalled();
  });

  it('never replaces a file when moving: an existing target rejects and nothing moves', async () => {
    const { store, files } = fakeStore({ 'a.json': '1', 'b.json': '2' });
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    await expect(port.move('/a.json', '/b.json')).rejects.toThrow(/already exists/);
    expect([...files.keys()].sort()).toEqual(['a.json', 'b.json']);
    await port.move('/a.json', '/c/a.json');
    expect([...files.keys()].sort()).toEqual(['b.json', 'c/a.json']);
  });

  it('a failed listing is reported to the caller and asked again next time, not cached', async () => {
    const { store, list } = fakeStore({ 'a.txt': 'a' });
    list.mockRejectedValueOnce(new Error('offline'));
    const port = createStoreWorkspacePort({ store, name: 'p', confirm });
    await expect(port.exists('/a.txt')).rejects.toThrow('offline');
    await expect(port.exists('/a.txt')).resolves.toBe(true);
  });
});

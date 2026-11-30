import { describe, expect, it } from 'vitest';
import { createFsAccessDirectorySource, type FsDirectoryHandleLike, type FsFileHandleLike } from './fsAccessDirectorySource';

const file = (name: string): FsFileHandleLike => ({
  kind: 'file', name,
  getFile: async () => ({ size: 1, lastModified: 1, text: async () => name, arrayBuffer: async () => new ArrayBuffer(0) }),
});
const dir = (name: string, ...entries: Array<FsFileHandleLike | FsDirectoryHandleLike>): FsDirectoryHandleLike => ({
  kind: 'directory', name, values: async function* () { yield* entries; },
});

async function walked(handle: FsDirectoryHandleLike) {
  const source = createFsAccessDirectorySource(handle, 'rovr');
  const listed: string[] = [];
  for await (const entry of source.list()) listed.push(entry.path);
  return { listed, skipped: source.skippedFolders() };
}

describe('the File System Access walker shares the ONE knowledge walker', () => {
  it('regression: does not list the host\'s .builderforce/ state, only its two review inputs', async () => {
    const root = dir('app',
      file('a.ts'),
      dir('.builderforce', file('ignore'), file('partitions.json'), file('snapshot.json'), dir('index', file('i.bin'))));
    expect((await walked(root)).listed).toEqual(['.builderforce/ignore', '.builderforce/partitions.json', 'a.ts']);
  });

  it('regression: reports a .worktrees folder (and the other name-rule folders) in skippedFolders()', async () => {
    const root = dir('app', file('a.ts'), dir('.worktrees', dir('w', file('z.ts'))), dir('data.local', file('q.ts')), dir('_foo_src', file('m.rs')));
    const { listed, skipped } = await walked(root);
    expect(listed).toEqual(['a.ts']);
    expect(skipped.sort((a, b) => (a.path < b.path ? -1 : 1))).toEqual([
      { path: '.worktrees', reason: 'worktrees' },
      { path: '_foo_src', reason: 'vendored-src' },
      { path: 'data.local', reason: 'local-state' },
    ]);
  });

  it('regression: lists in sorted order however the handle yields its entries', async () => {
    const root = dir('app', file('z.ts'), dir('b', file('y.ts'), file('x.ts')), file('c.ts'), dir('a', file('m.ts')));
    expect((await walked(root)).listed).toEqual(['a/m.ts', 'b/x.ts', 'b/y.ts', 'c.ts', 'z.ts']);
  });

  it('regression: an unreadable folder is skipped, not a failed listing', async () => {
    const locked: FsDirectoryHandleLike = { kind: 'directory', name: 'locked', values: async function* () { throw new Error('NotAllowedError'); } };
    expect((await walked(dir('app', file('a.ts'), locked, dir('ok', file('k.ts'))))).listed).toEqual(['a.ts', 'ok/k.ts']);
  });
});

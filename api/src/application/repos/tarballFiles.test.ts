import { describe, expect, it, vi } from 'vitest';
import type { TarEntry } from './tarStream';

const hoisted = vi.hoisted(() => ({ entries: [] as Array<{ path: string; type: 'file' | 'directory' | 'other'; size: number }> }));

vi.mock('./tarStream', () => ({
  readTarEntries: async function* () {
    for (const e of hoisted.entries) yield { ...e, read: async () => new TextEncoder().encode(e.path) } satisfies TarEntry;
  },
}));

const { stripArchiveRoot, tarballFiles } = await import('./tarballFiles');

describe('stripArchiveRoot', () => {
  it('drops GitHub archive root directory', () => {
    expect(stripArchiveRoot('owner-repo-abc1234/src/a.ts')).toBe('src/a.ts');
    expect(stripArchiveRoot('owner-repo-abc1234/package.json')).toBe('package.json');
  });

  it('is empty for the root entry itself', () => {
    expect(stripArchiveRoot('owner-repo-abc1234')).toBe('');
    expect(stripArchiveRoot('owner-repo-abc1234/')).toBe('');
  });
});

describe('tarballFiles', () => {
  it('yields only regular files, with the archive root stripped, and keeps their bytes readable', async () => {
    hoisted.entries = [
      { path: 'o-r-abc/', type: 'directory', size: 0 },
      { path: 'o-r-abc/src/a.ts', type: 'file', size: 10 },
      { path: 'o-r-abc/link', type: 'other', size: 0 },
      { path: 'o-r-abc/package.json', type: 'file', size: 2 },
    ];
    const seen: string[] = [];
    for await (const entry of tarballFiles(new ReadableStream<Uint8Array>())) {
      seen.push(entry.path);
      expect(new TextDecoder().decode(await entry.read())).toBe(`o-r-abc/${entry.path}`);
    }
    expect(seen).toEqual(['src/a.ts', 'package.json']);
  });

  it('skips a file that is the archive root with no name', async () => {
    hoisted.entries = [{ path: 'orphan', type: 'file', size: 1 }];
    const seen: string[] = [];
    for await (const entry of tarballFiles(new ReadableStream<Uint8Array>())) seen.push(entry.path);
    expect(seen).toEqual([]);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { collectDetectionFiles, DETECTION_FILE_LIMITS } from '@builderforce/composer-commands';
import { fakeWorkspaceStore } from './fakeWorkspaceStore.test-util';
import { storeDetectionSource } from './workspaceManifest';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));

const detect = async (files: Record<string, string>, limits = DETECTION_FILE_LIMITS) => {
  const { store } = fakeWorkspaceStore(files);
  const report = vi.fn();
  const files_ = await collectDetectionFiles(await storeDetectionSource(store, limits), report, { limits });
  return { files: files_, report, store };
};

describe('storeDetectionSource', () => {
  it('regression: detection reads source files under the shared selection, not every file in the store', async () => {
    const { files } = await detect({
      'package.json': '{}',
      'src/app.ts': 'x',
      'node_modules/dep/index.js': 'x',
      'dist/out.js': 'x',
      '.builderforce/hooks/h.sh': 'x',
      '.builderforce/builderforce.json': '{"version":1}',
    });
    expect([...files.keys()].sort()).toEqual(['.builderforce/builderforce.json', 'package.json', 'src/app.ts']);
  });

  it('regression: it never even fetches what the selection excludes', async () => {
    const { store } = fakeWorkspaceStore({ 'package.json': '{}', 'node_modules/dep/index.js': 'x', 'dist/out.js': 'x' });
    const read = vi.spyOn(store, 'read');
    await collectDetectionFiles(await storeDetectionSource(store), vi.fn());
    expect(read.mock.calls.map((call) => call[0])).toEqual(['package.json']);
  });

  it('regression: nothing is read until the selection asks, and files beyond the file cap are never read', async () => {
    const { store } = fakeWorkspaceStore({ 'a.txt': '1', 'b.txt': '2', 'c.txt': '3', 'd.txt': '4' });
    const read = vi.spyOn(store, 'read');
    const limits = { maxFiles: 2, maxFileBytes: 10, maxTotalBytes: 100 };
    const source = await storeDetectionSource(store, limits);
    expect(read).not.toHaveBeenCalled();
    const files = await collectDetectionFiles(source, vi.fn(), { limits });
    expect([...files.keys()]).toEqual(['a.txt', 'b.txt']);
    expect(read.mock.calls.map((call) => call[0])).toEqual(['a.txt', 'b.txt']);
  });

  it('regression: once the total byte cap is spent no further file is read', async () => {
    const { store } = fakeWorkspaceStore({ 'a.txt': 'x'.repeat(8), 'b.txt': 'y'.repeat(8), 'c.txt': 'z' });
    const read = vi.spyOn(store, 'read');
    const limits = { maxFiles: 100, maxFileBytes: 10, maxTotalBytes: 8 };
    const files = await collectDetectionFiles(await storeDetectionSource(store, limits), vi.fn(), { limits });
    expect([...files.keys()]).toEqual(['a.txt']);
    expect(read.mock.calls.map((call) => call[0])).toEqual(['a.txt']);
  });

  it('skips binary files and files over the per-file cap, and stops at the file cap', async () => {
    const { files } = await detect({ 'a.txt': '1', 'bin.dat': 'a\u0000b', 'big.txt': 'x'.repeat(50), 'c.txt': '3', 'd.txt': '4' }, { maxFiles: 2, maxFileBytes: 10, maxTotalBytes: 100 });
    expect([...files.keys()]).toEqual(['a.txt', 'c.txt']);
  });

  it('reports a file that could not be read instead of dropping it silently', async () => {
    const { store } = fakeWorkspaceStore({ 'a.txt': '1', 'b.txt': '2' });
    vi.spyOn(store, 'read').mockImplementation(async (path) => { if (path === 'b.txt') throw new Error('boom'); return '1'; });
    const report = vi.fn();
    await collectDetectionFiles(await storeDetectionSource(store), report);
    expect(report).toHaveBeenCalledWith(expect.any(Error), 'b.txt');
  });
});

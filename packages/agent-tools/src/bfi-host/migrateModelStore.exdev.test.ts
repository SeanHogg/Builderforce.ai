import { existsSync, mkdtempSync, promises as fsp, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { migrateModelStore } from './migrateModelStore.js';

/**
 * A store on another volume: `rename` fails with EXDEV, so the file is copied. The copy goes
 * through the store's own part file and is renamed into place only once complete, so a copy cut
 * short is never a model a probe reads as ready.
 */
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bf-migrate-exdev-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const exdev = () => Object.assign(new Error('cross-device link'), { code: 'EXDEV' });

/** `rename` out of `from` fails with EXDEV (another volume); a rename inside the store works. */
function crossVolume(from: string): void {
  const rename = fsp.rename.bind(fsp);
  vi.spyOn(fsp, 'rename').mockImplementation(async (source, target) => {
    if (String(source).startsWith(from)) throw exdev();
    return rename(source, target);
  });
}

describe('migrateModelStore across volumes', () => {
  it('regression: the EXDEV copy lands in a part file and is renamed into place', async () => {
    const from = tempDir();
    const to = tempDir();
    writeFileSync(path.join(from, 'a.gguf'), 'weights');
    crossVolume(from);
    const copy = vi.spyOn(fsp, 'copyFile');
    expect(await migrateModelStore(from, to, vi.fn())).toEqual({ moved: ['a.gguf'], skipped: [], failed: [] });
    expect(String(copy.mock.calls[0]![1])).toMatch(/a\.gguf\.part-\d+-[0-9a-f]+$/);
    expect(readFileSync(path.join(to, 'a.gguf'), 'utf8')).toBe('weights');
    expect(readdirSync(to)).toEqual(['a.gguf']);
    expect(existsSync(path.join(from, 'a.gguf'))).toBe(false);
  });

  it('regression: a copy that fails leaves no model and no part file, and keeps the original', async () => {
    const from = tempDir();
    const to = tempDir();
    writeFileSync(path.join(from, 'a.gguf'), 'weights');
    crossVolume(from);
    vi.spyOn(fsp, 'copyFile').mockImplementation(async (_source, dest) => {
      writeFileSync(String(dest), 'wei');
      throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    });
    const report = vi.fn();
    expect(await migrateModelStore(from, to, report)).toEqual({ moved: [], skipped: [], failed: ['a.gguf'] });
    expect(readdirSync(to)).toEqual([]);
    expect(existsSync(path.join(from, 'a.gguf'))).toBe(true);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

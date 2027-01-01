import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { migrateModelStore, seedModelStore } from './migrateModelStore.js';

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bf-migrate-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('migrateModelStore — the old private folder into the machine store', () => {
  it('moves every model file, leaves part files, and creates the store', async () => {
    const from = tempDir();
    const to = path.join(tempDir(), 'models');
    writeFileSync(path.join(from, 'Bonsai-4B-Q1_0.gguf'), 'weights');
    writeFileSync(path.join(from, 'Bonsai-4B-Q1_0.gguf.part-123-abcd'), 'half');
    const report = vi.fn();
    const result = await migrateModelStore(from, to, report);
    expect(result).toEqual({ moved: ['Bonsai-4B-Q1_0.gguf'], skipped: [], failed: [] });
    expect(readFileSync(path.join(to, 'Bonsai-4B-Q1_0.gguf'), 'utf8')).toBe('weights');
    expect(existsSync(path.join(from, 'Bonsai-4B-Q1_0.gguf'))).toBe(false);
    expect(existsSync(path.join(to, 'Bonsai-4B-Q1_0.gguf.part-123-abcd'))).toBe(false);
    expect(report).not.toHaveBeenCalled();
  });

  it('is idempotent: a second run moves nothing, and a file already in the store is never overwritten', async () => {
    const from = tempDir();
    const to = tempDir();
    writeFileSync(path.join(from, 'a.gguf'), 'old copy');
    writeFileSync(path.join(to, 'a.gguf'), 'store copy');
    const report = vi.fn();
    expect(await migrateModelStore(from, to, report)).toEqual({ moved: [], skipped: ['a.gguf'], failed: [] });
    expect(readFileSync(path.join(to, 'a.gguf'), 'utf8')).toBe('store copy');
    expect(await migrateModelStore(from, to, report)).toEqual({ moved: [], skipped: ['a.gguf'], failed: [] });
    expect(report).not.toHaveBeenCalled();
  });

  it('a missing old folder is nothing to do, not a failure', async () => {
    const report = vi.fn();
    expect(await migrateModelStore(path.join(tempDir(), 'never'), tempDir(), report)).toEqual({ moved: [], skipped: [], failed: [] });
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: a store that cannot be created is REPORTED, never silently skipped', async () => {
    const from = tempDir();
    writeFileSync(path.join(from, 'a.gguf'), 'x');
    // A FILE where the store directory should be: mkdir fails.
    const blocker = path.join(tempDir(), 'blocked');
    writeFileSync(blocker, '');
    const report = vi.fn();
    const result = await migrateModelStore(from, path.join(blocker, 'models'), report);
    expect(result.failed).toEqual(['a.gguf']);
    expect(report).toHaveBeenCalledTimes(1);
    expect(String((report.mock.calls[0]![0] as Error).message)).toMatch(/^model_store_migration_failed:/);
    expect(existsSync(path.join(from, 'a.gguf'))).toBe(true);
  });

  it('the same folder is never migrated onto itself', async () => {
    const dir = tempDir();
    mkdirSync(path.join(dir, 'x'));
    writeFileSync(path.join(dir, 'a.gguf'), 'x');
    expect(await migrateModelStore(dir, dir, vi.fn())).toEqual({ moved: [], skipped: [], failed: [] });
  });
});

describe('seedModelStore — the models an installer ships', () => {
  const memory = () => { const files = new Set<string>(); return { has: (f: string) => files.has(f), add: (f: string) => void files.add(f) }; };

  it('copies each model once, leaves the shipped file, and does not bring back one the person removed', async () => {
    const from = tempDir();
    const to = path.join(tempDir(), 'models');
    writeFileSync(path.join(from, 'a.gguf'), 'weights');
    writeFileSync(path.join(from, 'LICENSE'), 'licence');
    const seeded = memory();
    const report = vi.fn();
    expect(await seedModelStore(from, to, seeded, report)).toEqual(['a.gguf']);
    expect(readFileSync(path.join(to, 'a.gguf'), 'utf8')).toBe('weights');
    expect(existsSync(path.join(from, 'a.gguf'))).toBe(true);
    expect(existsSync(path.join(to, 'LICENSE'))).toBe(false);
    rmSync(path.join(to, 'a.gguf'));
    expect(await seedModelStore(from, to, seeded, report)).toEqual([]);
    expect(existsSync(path.join(to, 'a.gguf'))).toBe(false);
    expect(report).not.toHaveBeenCalled();
  });

  it('keeps the file already in the store, and reports nothing when none ship', async () => {
    const from = tempDir();
    const to = tempDir();
    writeFileSync(path.join(from, 'a.gguf'), 'shipped');
    writeFileSync(path.join(to, 'a.gguf'), 'mine');
    const report = vi.fn();
    expect(await seedModelStore(from, to, memory(), report)).toEqual([]);
    expect(readFileSync(path.join(to, 'a.gguf'), 'utf8')).toBe('mine');
    expect(await seedModelStore(path.join(from, 'none'), to, memory(), report)).toEqual([]);
    expect(report).not.toHaveBeenCalled();
  });

  it('reports a copy that failed and tries it again at the next start', async () => {
    const from = tempDir();
    writeFileSync(path.join(from, 'a.gguf'), 'weights');
    const blocked = path.join(tempDir(), 'file');
    writeFileSync(blocked, '');
    const seeded = memory();
    const report = vi.fn();
    expect(await seedModelStore(from, blocked, seeded, report)).toEqual([]);
    expect(report).toHaveBeenCalledTimes(1);
    expect(seeded.has('a.gguf')).toBe(false);
  });
});

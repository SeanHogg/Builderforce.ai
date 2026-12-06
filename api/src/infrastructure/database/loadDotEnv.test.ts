import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadDotEnv } from '../../../scripts/lib/loadDotEnv.mjs';

const KEYS = ['BF_TEST_ABSENT', 'BF_TEST_SET', 'BF_TEST_EMPTY'];

describe('loadDotEnv', () => {
  let dir: string;
  let file: string;
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
    for (const k of KEYS) delete process.env[k];
    dir = mkdtempSync(join(tmpdir(), 'loaddotenv-'));
    file = join(dir, '.env');
    writeFileSync(file, 'BF_TEST_ABSENT=from-file\nBF_TEST_SET=from-file\nBF_TEST_EMPTY=from-file\n');
  });

  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads a key that is absent from the environment', () => {
    loadDotEnv(file);
    expect(process.env.BF_TEST_ABSENT).toBe('from-file');
  });

  it('keeps a key that is already set', () => {
    process.env.BF_TEST_SET = 'from-env';
    loadDotEnv(file);
    expect(process.env.BF_TEST_SET).toBe('from-env');
  });

  it("regression: a key explicitly set to '' stays '' instead of being overwritten by the file", () => {
    process.env.BF_TEST_EMPTY = '';
    loadDotEnv(file);
    expect(process.env.BF_TEST_EMPTY).toBe('');
  });

  it('does not throw when the file is missing', () => {
    expect(() => loadDotEnv(join(dir, 'missing.env'))).not.toThrow();
  });
});

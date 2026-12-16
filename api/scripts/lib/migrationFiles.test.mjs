/** The one migration listing (`migrationFiles.mjs`): plain node:test, registered in checks.manifest.mjs. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { migrationFiles } from './migrationFiles.mjs';

test('regression: lists only .sql files, in full-filename order (a lettered file after its number, numbers zero-padded)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'migration-files-'));
  try {
    for (const name of ['0010_b.sql', '0002_a.sql', '0068a_late.sql', '0068_first.sql', 'README.md', '0003_c.sql.bak']) writeFileSync(join(dir, name), '');
    assert.deepEqual(migrationFiles(dir), ['0002_a.sql', '0010_b.sql', '0068_first.sql', '0068a_late.sql']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the primary track lists in ascending order with no duplicates', () => {
  const files = migrationFiles(new URL('../../migrations/', import.meta.url));
  assert.ok(files.length > 0);
  assert.deepEqual(files, [...new Set(files)].sort());
});

test('a missing directory throws, so a runner can say so', () => {
  assert.throws(() => migrationFiles(join(tmpdir(), 'no-such-migrations-dir-for-test')));
});

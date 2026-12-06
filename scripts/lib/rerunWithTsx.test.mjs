/** `findTsxRoot` (plain node:test): the first candidate whose node_modules holds tsx. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findTsxRoot, tsxCandidates } from './rerunWithTsx.mjs';

const withDirs = (fn) => {
  const root = mkdtempSync(join(tmpdir(), 'rerun-tsx-'));
  try {
    const a = join(root, 'a');
    const b = join(root, 'b');
    mkdirSync(a);
    mkdirSync(join(b, 'node_modules', 'tsx'), { recursive: true });
    writeFileSync(join(b, 'node_modules', 'tsx', 'package.json'), '{}');
    fn({ a, b });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('finds the first candidate that has tsx installed', () => {
  withDirs(({ a, b }) => assert.equal(findTsxRoot([a, b]), b));
});

test('is undefined when no candidate has tsx (the caller fails, never passes)', () => {
  withDirs(({ a }) => assert.equal(findTsxRoot([a]), undefined));
});

test('regression: packages/code is searched before agent-runtime (CI api jobs install packages/code, not agent-runtime)', () => {
  assert.deepEqual(tsxCandidates('/repo', '/repo/api'), ['/repo/api', join('/repo', 'packages', 'code'), join('/repo', 'agent-runtime')]);
});

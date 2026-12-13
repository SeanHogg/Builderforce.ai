/** The shared walker behind every guard (plain node:test; registered in frontend/scripts/checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { collectSourceFiles } from './collectSourceFiles.mjs';

function withTree(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'collect-source-'));
  try {
    for (const name of files) {
      const full = join(root, name);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, '');
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const rels = (root, found) => found.map((f) => relative(root, f).split(sep).join('/')).sort();

test('defaults to every .ts and .tsx file, recursively', () => {
  withTree(['a.ts', 'b.tsx', 'c.js', 'c.css', 'deep/d.ts', 'deep/er/e.tsx', 'deep/f.json'], (root) => {
    assert.deepEqual(rels(root, collectSourceFiles(root)), ['a.ts', 'b.tsx', 'deep/d.ts', 'deep/er/e.tsx']);
  });
});

test('returns absolute paths', () => {
  withTree(['a.ts'], (root) => {
    assert.deepEqual(collectSourceFiles(root), [join(root, 'a.ts')]);
  });
});

test('match takes a RegExp or a name predicate', () => {
  withTree(['a.mjs', 'b.js', 'c.wasm', 'x/d.test.ts', 'x/e.ts'], (root) => {
    assert.deepEqual(rels(root, collectSourceFiles(root, { match: /\.(m?js|wasm)$/ })), ['a.mjs', 'b.js', 'c.wasm']);
    assert.deepEqual(rels(root, collectSourceFiles(root, { match: (n) => /\.ts$/.test(n) && !/\.test\.ts$/.test(n) })), ['x/e.ts']);
  });
});

test('skipDirs are never descended into, at any depth', () => {
  withTree(['a.ts', 'node_modules/b.ts', 'x/node_modules/c.ts', '.next/d.ts', 'x/e.ts'], (root) => {
    assert.deepEqual(rels(root, collectSourceFiles(root, { skipDirs: ['node_modules', '.next'] })), ['a.ts', 'x/e.ts']);
  });
});

test('regression: a missing dir throws by default and is [] with missingOk', () => {
  withTree(['a.ts'], (root) => {
    const gone = join(root, 'nope');
    assert.throws(() => collectSourceFiles(gone));
    assert.deepEqual(collectSourceFiles(gone, { missingOk: true }), []);
  });
});

test('skip is a predicate on directory names, alongside skipDirs', () => {
  withTree(['a.ts', 'gen-1/b.ts', 'node_modules/c.ts', 'x/d.ts'], (root) => {
    const found = collectSourceFiles(root, { skipDirs: ['node_modules'], skip: (name) => name.startsWith('gen-') });
    assert.deepEqual(rels(root, found), ['a.ts', 'x/d.ts']);
  });
});

test('allowFile: a file as dir gives [file] when match accepts it, [] when not; without it, it throws', () => {
  withTree(['a.ts', 'b.json'], (root) => {
    assert.deepEqual(collectSourceFiles(join(root, 'a.ts'), { allowFile: true }), [join(root, 'a.ts')]);
    assert.deepEqual(collectSourceFiles(join(root, 'b.json'), { allowFile: true }), []);
    assert.throws(() => collectSourceFiles(join(root, 'a.ts')));
  });
});

test('regression: moduleImports behaviour (missingOk + allowFile + skip names) keeps its file set', () => {
  withTree(['a.mts', 'node_modules/b.ts', 'x/c.jsx', 'x/d.md'], (root) => {
    const opts = { match: /\.[cm]?[jt]sx?$/, skipDirs: new Set(['node_modules']), missingOk: true, allowFile: true };
    assert.deepEqual(rels(root, collectSourceFiles(root, opts)), ['a.mts', 'x/c.jsx']);
    assert.deepEqual(collectSourceFiles(join(root, 'gone'), opts), []);
    assert.deepEqual(collectSourceFiles(join(root, 'x', 'c.jsx'), opts), [join(root, 'x', 'c.jsx')]);
  });
});

test('regression: drizzle schema selection is .ts minus .test.ts', () => {
  withTree(['schema.ts', 'schema.test.ts', 'sub/finopsTables.ts', 'sub/x.tsx', 'sub/y.sql'], (root) => {
    const match = (n) => n.endsWith('.ts') && !n.endsWith('.test.ts');
    assert.deepEqual(rels(root, collectSourceFiles(root, { match })), ['schema.ts', 'sub/finopsTables.ts']);
  });
});

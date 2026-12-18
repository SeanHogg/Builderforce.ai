import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { SKIP_DIRS, shouldSkipDir } from './skipDirs.mjs';

test('the shared skip list holds the original dirs', () => {
  for (const dir of ['node_modules', 'dist', 'out', 'build', '.next', '.git', '.vscode-test', 'coverage', '.claude', '.builderforce']) {
    assert.ok(SKIP_DIRS.has(dir), dir);
  }
});

test('regression: other ecosystems unambiguous cache dirs are skipped by name', () => {
  for (const dir of ['__pycache__', '.wrangler', '.turbo']) {
    assert.ok(SKIP_DIRS.has(dir), dir);
    assert.equal(shouldSkipDir(dir, tmpdir()), true, dir);
  }
});

test('regression: ambiguous names are not in the by-name list', () => {
  for (const dir of ['target', 'venv', '.venv', 'vendor']) assert.equal(SKIP_DIRS.has(dir), false, dir);
});

function withTree(build, run) {
  const root = mkdtempSync(join(tmpdir(), 'skipdirs-'));
  try {
    build(root);
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('regression: vendor is never skipped — tracked vendored source stays visible to every guard', () => {
  withTree((root) => mkdirSync(join(root, 'vendor')), (root) => {
    assert.equal(shouldSkipDir('vendor', root), false);
  });
});

test('regression: target is skipped only beside a Cargo.toml', () => {
  withTree((root) => {
    mkdirSync(join(root, 'rust', 'target'), { recursive: true });
    writeFileSync(join(root, 'rust', 'Cargo.toml'), '');
    mkdirSync(join(root, 'app', 'target'), { recursive: true });
  }, (root) => {
    assert.equal(shouldSkipDir('target', join(root, 'rust')), true);
    assert.equal(shouldSkipDir('target', join(root, 'app')), false);
    assert.equal(shouldSkipDir('target'), false);
  });
});

test('regression: venv and .venv are skipped only when they hold pyvenv.cfg', () => {
  withTree((root) => {
    mkdirSync(join(root, 'venv'));
    writeFileSync(join(root, 'venv', 'pyvenv.cfg'), '');
    mkdirSync(join(root, '.venv'));
    writeFileSync(join(root, '.venv', 'pyvenv.cfg'), '');
    mkdirSync(join(root, 'real', 'venv'), { recursive: true });
    mkdirSync(join(root, 'real', '.venv'), { recursive: true });
  }, (root) => {
    assert.equal(shouldSkipDir('venv', root), true);
    assert.equal(shouldSkipDir('.venv', root), true);
    assert.equal(shouldSkipDir('venv', join(root, 'real')), false);
    assert.equal(shouldSkipDir('.venv', join(root, 'real')), false);
  });
});

test('regression: collectSourceFiles passes the parent path to `skip`, so the marker rules walk correctly', () => {
  withTree((root) => {
    mkdirSync(join(root, 'vendor'));
    writeFileSync(join(root, 'vendor', 'kept.ts'), '');
    mkdirSync(join(root, 'target'));
    writeFileSync(join(root, 'target', 'kept2.ts'), '');
    mkdirSync(join(root, 'rust', 'target'), { recursive: true });
    writeFileSync(join(root, 'rust', 'Cargo.toml'), '');
    writeFileSync(join(root, 'rust', 'target', 'dropped.ts'), '');
    mkdirSync(join(root, 'node_modules'));
    writeFileSync(join(root, 'node_modules', 'dropped2.ts'), '');
  }, (root) => {
    const rel = (files) => files.map((f) => f.slice(root.length + 1).replaceAll('\\', '/'));
    assert.deepEqual(rel(collectSourceFiles(root, { skip: shouldSkipDir, sorted: true })), ['target/kept2.ts', 'vendor/kept.ts']);
    // The shared SKIP_DIRS carries the same rules, so every consumer that passes it as `skipDirs` gets them.
    assert.deepEqual(rel(collectSourceFiles(root, { skipDirs: SKIP_DIRS, sorted: true })), ['target/kept2.ts', 'vendor/kept.ts']);
  });
});

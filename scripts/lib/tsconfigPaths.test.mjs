/** `extends` handling in tsconfigPaths.mjs (plain node:test; registered in frontend/scripts/checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { readTsconfig, resolveThroughPaths } from './tsconfigPaths.mjs';

function withTree(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'tsconfig-paths-'));
  try {
    for (const [name, body] of Object.entries(files)) {
      const full = join(root, name);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, body);
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const rootConfig = JSON.stringify({
  compilerOptions: { paths: { '@x/a': ['../pkg/src/index.ts'] } },
  include: ['src/**/*.ts'],
});

test('regression: an inherited paths target resolves to the same file as the declaring config', () => {
  withTree(
    {
      'root/tsconfig.json': rootConfig,
      'root/child/tsconfig.json': JSON.stringify({ extends: '../tsconfig.json' }),
    },
    (tmp) => {
      const rootDir = join(tmp, 'root');
      const childDir = join(rootDir, 'child');
      const fromRoot = resolveThroughPaths(readTsconfig(join(rootDir, 'tsconfig.json')).compilerOptions.paths, rootDir, '@x/a');
      const fromChild = resolveThroughPaths(readTsconfig(join(childDir, 'tsconfig.json')).compilerOptions.paths, childDir, '@x/a');
      assert.equal(fromChild, fromRoot);
      assert.equal(fromChild, join(tmp, 'pkg', 'src', 'index.ts'));
    },
  );
});

test('regression: a two-level extends chain rebases at each level', () => {
  withTree(
    {
      'root/tsconfig.json': rootConfig,
      'root/mid/tsconfig.json': JSON.stringify({ extends: '../tsconfig.json' }),
      'root/mid/leaf/tsconfig.json': JSON.stringify({ extends: '../tsconfig.json' }),
    },
    (tmp) => {
      const leafDir = join(tmp, 'root', 'mid', 'leaf');
      const config = readTsconfig(join(leafDir, 'tsconfig.json'));
      assert.equal(resolveThroughPaths(config.compilerOptions.paths, leafDir, '@x/a'), join(tmp, 'pkg', 'src', 'index.ts'));
    },
  );
});

test('regression: inherited include is rebased onto the child dir', () => {
  withTree(
    {
      'root/tsconfig.json': rootConfig,
      'root/child/tsconfig.json': JSON.stringify({ extends: '../tsconfig.json' }),
    },
    (tmp) => {
      const config = readTsconfig(join(tmp, 'root', 'child', 'tsconfig.json'));
      assert.deepEqual(config.include, ['../src/**/*.ts']);
    },
  );
});

test('a child that declares its own paths and include keeps them untouched', () => {
  withTree(
    {
      'root/tsconfig.json': rootConfig,
      'root/child/tsconfig.json': JSON.stringify({
        extends: '../tsconfig.json',
        compilerOptions: { paths: { '@x/b': ['./b.ts'] } },
        include: ['**/*.ts'],
      }),
    },
    (tmp) => {
      const config = readTsconfig(join(tmp, 'root', 'child', 'tsconfig.json'));
      assert.deepEqual(config.compilerOptions.paths, { '@x/b': ['./b.ts'] });
      assert.deepEqual(config.include, ['**/*.ts']);
    },
  );
});

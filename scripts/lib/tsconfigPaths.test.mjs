/** `extends` handling in tsconfigPaths.mjs (plain node:test; registered in frontend/scripts/checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { toPosix } from './moduleImports.mjs';
import { findTsconfigProjects, readTsconfig, resolveThroughPaths } from './tsconfigPaths.mjs';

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

test('regression: a tsconfig that cannot be parsed is reported by name, never dropped in silence', () => {
  withTree({ 'good/tsconfig.json': rootConfig, 'bad/tsconfig.json': '{ nope' }, (tmp) => {
    const bad = join(tmp, 'bad', 'tsconfig.json');
    assert.throws(() => findTsconfigProjects(tmp), (error) => error.message.includes(bad));

    const unreadable = [];
    const found = findTsconfigProjects(tmp, { onUnreadable: (file) => unreadable.push(file) });
    assert.deepEqual(unreadable, [bad]);
    assert.deepEqual(found.map((project) => project.relative), ['good/tsconfig.json']);
  });
});

/** Which config each unusable project was refused for, and why. */
function refusals(root) {
  const refused = {};
  findTsconfigProjects(root, { onUnreadable: (file, error) => (refused[toPosix(relative(root, file))] = [toPosix(relative(root, error.file)), error.reason]) });
  return refused;
}

test('regression: a broken parent is the file at fault, not the config that extends it', () => {
  const extending = (parent) => JSON.stringify({ extends: parent });
  withTree({ 'base.json': '{ nope', 'mid/tsconfig.json': extending('../base.json'), 'leaf/tsconfig.json': extending('../mid/tsconfig.json') }, (tmp) => {
    const refused = refusals(tmp);
    assert.deepEqual(Object.keys(refused).sort(), ['leaf/tsconfig.json', 'mid/tsconfig.json']);
    for (const [atFault, reason] of Object.values(refused)) {
      assert.equal(atFault, 'base.json');
      assert.match(reason, /^is not valid JSON: /);
    }
    assert.throws(() => findTsconfigProjects(tmp), (error) => error.message.includes(join(tmp, 'base.json')));
  });
});

test('regression: a config that cannot be read is not reported as bad JSON', () => {
  // `base.json` exists and is a directory, which fails the read on every platform.
  withTree({ 'base.json/x': '', 'app/tsconfig.json': JSON.stringify({ extends: '../base.json' }), 'nil/tsconfig.json': 'null' }, (tmp) => {
    const refused = refusals(tmp);
    assert.equal(refused['app/tsconfig.json'][0], 'base.json');
    assert.match(refused['app/tsconfig.json'][1], /^could not be read: EISDIR/);
    assert.deepEqual(refused['nil/tsconfig.json'], ['nil/tsconfig.json', 'does not hold a JSON object']);
    assert.throws(() => readTsconfig(join(tmp, 'gone.json')), (error) => /^could not be read: ENOENT/.test(error.reason));
  });
});

test('regression: a config saved with a byte order mark is read', () => {
  withTree({ 'app/tsconfig.json': `\uFEFF${rootConfig}` }, (tmp) => {
    assert.deepEqual(findTsconfigProjects(tmp).map((project) => project.paths), [{ '@x/a': ['../pkg/src/index.ts'] }]);
  });
});

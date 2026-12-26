/** `extends` handling in tsconfigPaths.mjs (plain node:test; registered in frontend/scripts/checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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

/** `readTsconfig` of `app/tsconfig.json`, its files named relative to the tree. */
function readApp(tmp) {
  const names = (files) => files.map((file) => toPosix(relative(realpathSync(tmp), file)));
  const config = readTsconfig(join(realpathSync(tmp), 'app', 'tsconfig.json'));
  return { ...config, configFiles: names(config.configFiles), missingConfigs: names(config.missingConfigs) };
}

const paths = (target) => ({ compilerOptions: { paths: { '@x/a': [target] } } });

test('regression: of several extended configs the later one wins, and each one\'s paths stay relative to itself', () => {
  withTree({
    'app/tsconfig.json': JSON.stringify({ extends: ['../one/base', '../two/base.json'], compilerOptions: { target: 'own' } }),
    'one/base.json': JSON.stringify({ ...paths('./one.ts'), include: ['src'] }),
    'two/base.json': JSON.stringify({ compilerOptions: { ...paths('./two.ts').compilerOptions, target: 'two' } }),
  }, (tmp) => {
    const config = readApp(tmp);
    assert.deepEqual(config.compilerOptions, { paths: { '@x/a': ['../two/two.ts'] }, target: 'own' });
    assert.deepEqual(config.include, ['../one/src'], 'what the later one does not say comes from the earlier');
    assert.deepEqual(config.configFiles, ['app/tsconfig.json', 'one/base.json', 'two/base.json']);
  });
});

test('regression: a config two extended ones share counts for each of them', () => {
  const extending = (more) => JSON.stringify({ extends: './base.json', ...more });
  withTree({
    'app/tsconfig.json': JSON.stringify({ extends: ['./one.json', './two.json'] }),
    'app/one.json': extending(paths('./one.ts')),
    'app/two.json': extending({}),
    'app/base.json': JSON.stringify(paths('./base.ts')),
  }, (tmp) => {
    const config = readApp(tmp);
    assert.deepEqual(config.compilerOptions.paths, { '@x/a': ['./base.ts'] }, 'two.json has it from base.json, and comes last');
    assert.equal(config.configFiles.filter((file) => file === 'app/base.json').length, 1);
  });
});

test('regression: a config in a package is found as tsc finds it, from the config that extends it', () => {
  withTree({
    'app/tsconfig.json': JSON.stringify({
      extends: ['@scope/base', 'field', 'plain/configs/strict', 'plain/configs/strict.json', 'exporting/configs/strict'],
    }),
    'node_modules/@scope/base/package.json': '{}',
    'node_modules/@scope/base/tsconfig.json': JSON.stringify({ extends: 'nested/tsconfig.json', ...paths('./types.d.ts') }),
    'node_modules/@scope/base/node_modules/nested/package.json': '{}',
    'node_modules/@scope/base/node_modules/nested/tsconfig.json': '{}',
    'node_modules/field/package.json': JSON.stringify({ main: 'index.js', tsconfig: './shared.json' }),
    'node_modules/field/index.js': '',
    'node_modules/field/shared.json': '{}',
    'node_modules/plain/package.json': '{}',
    'node_modules/plain/configs/strict.js': '',
    'node_modules/plain/configs/strict.json': '{}',
    'node_modules/exporting/package.json': JSON.stringify({ exports: { './configs/*': './internal/*.json' } }),
    'node_modules/exporting/internal/strict.json': '{}',
  }, (tmp) => {
    const config = readApp(tmp);
    assert.deepEqual(config.configFiles, [
      'app/tsconfig.json', 'node_modules/@scope/base/tsconfig.json', 'node_modules/@scope/base/node_modules/nested/tsconfig.json',
      'node_modules/field/shared.json', 'node_modules/plain/configs/strict.json', 'node_modules/exporting/internal/strict.json',
    ]);
    assert.deepEqual(config.compilerOptions.paths, { '@x/a': ['../node_modules/@scope/base/types.d.ts'] });
    assert.deepEqual(config.unresolvedExtends, []);
  });
});

test('regression: an extended config that is not there is named, whichever config extends it', () => {
  withTree({
    'app/tsconfig.json': JSON.stringify({ extends: ['./gone', './mid.json'] }),
    'app/mid.json': JSON.stringify({ extends: ['../gone.json', 'no-such-package/tsconfig.json', 'hidden/secret.json', 'hidden/open'] }),
    'node_modules/hidden/package.json': JSON.stringify({ exports: { './open.json': './open.json' } }),
    'node_modules/hidden/secret.json': '{}',
    'node_modules/hidden/open.json': '{}', // exported with its extension only, and tsc adds none to an exported path
  }, (tmp) => {
    const config = readApp(tmp);
    assert.deepEqual(config.missingConfigs, ['app/gone', 'app/gone.json', 'gone.json']);
    assert.deepEqual(config.unresolvedExtends.map(({ file, spec }) => [toPosix(relative(realpathSync(tmp), file)), spec]), [
      ['app/mid.json', 'no-such-package/tsconfig.json'], ['app/mid.json', 'hidden/secret.json'], ['app/mid.json', 'hidden/open'],
    ]);
  });
});

test('regression: a directory of the extended name is not where the missing config would be', () => {
  withTree({ 'app/tsconfig.json': JSON.stringify({ extends: './configs' }), 'app/configs/readme': '' }, (tmp) => {
    assert.deepEqual(readApp(tmp).missingConfigs, ['app/configs.json']);
  });
});

test('regression: a package manifest that cannot be read leaves the config unresolved, with the reason, and is reported', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  withTree({
    'app/tsconfig.json': JSON.stringify({ extends: 'half/tsconfig.json', ...paths('./own.ts') }),
    'node_modules/half/package.json': '{ "name": "ha',
    'node_modules/half/tsconfig.json': '{}',
  }, (tmp) => {
    const [unresolved, ...others] = readApp(tmp).unresolvedExtends;
    assert.deepEqual(others, []);
    assert.equal(unresolved.spec, 'half/tsconfig.json');
    assert.match(unresolved.reason, /half[\\/]package\.json is not valid JSON: /);

    assert.deepEqual(findTsconfigProjects(tmp).map((project) => project.paths), [paths('./own.ts').compilerOptions.paths]);
    assert.equal(errors.mock.callCount(), 1);
    assert.match(errors.mock.calls[0].arguments[0], /app[\\/]tsconfig\.json extends "half\/tsconfig\.json".*package\.json is not valid JSON: /);
  });
});

test('a manifest of the repo itself that cannot be read still throws, though node_modules links to it', () => {
  withTree({
    'app/tsconfig.json': JSON.stringify({ extends: 'own/tsconfig.json' }),
    'packages/own/package.json': '{ nope',
    'packages/own/tsconfig.json': '{}',
    'node_modules/readme': '',
  }, (tmp) => {
    symlinkSync(join(tmp, 'packages', 'own'), join(tmp, 'node_modules', 'own'), 'junction');
    assert.throws(() => readTsconfig(join(tmp, 'app', 'tsconfig.json')), (error) => /^is not valid JSON: /.test(error.reason));
  });
});

test('configs that extend each other end the chain', () => {
  withTree({ 'app/tsconfig.json': JSON.stringify({ extends: './b.json' }), 'app/b.json': JSON.stringify({ extends: './tsconfig.json', ...paths('./b.ts') }) }, (tmp) => {
    assert.deepEqual(readTsconfig(join(tmp, 'app', 'tsconfig.json')).compilerOptions.paths, { '@x/a': ['./b.ts'] });
  });
});

test('regression: a config saved with a byte order mark is read', () => {
  withTree({ 'app/tsconfig.json': `\uFEFF${rootConfig}` }, (tmp) => {
    assert.deepEqual(findTsconfigProjects(tmp).map((project) => project.paths), [{ '@x/a': ['../pkg/src/index.ts'] }]);
  });
});

test('regression: a missing relative extends reports both the parent and declaring config', (t) => {
  const diagnostics = t.mock.method(console, 'error', () => {});
  withTree({
    'app/tsconfig.json': JSON.stringify({ extends: './mid.json' }),
    'app/mid.json': JSON.stringify({ extends: '../absent' }),
  }, (tmp) => {
    const config = readApp(tmp);
    assert.deepEqual(config.missingConfigs, ['absent', 'absent.json']);
    assert.equal(diagnostics.mock.calls.length, 1);
    assert.match(diagnostics.mock.calls[0].arguments[0], /mid\.json extends "\.\.\/absent", which cannot be found/);
  });
});

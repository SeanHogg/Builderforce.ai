/** What counts as an input of a linked package's dist (plain node:test): every package whose source its build can reach. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readManifest } from '../linkedPackages.mjs';
import { readSourcePackages } from '../sourcePackages.mjs';
import { createInputReader } from './linkedBuildInputs.mjs';
import { planBuilds } from './linkedBuildPlan.mjs';
import { createSourceReader } from './linkedBuildSources.mjs';
import { listWorkspacePackages } from './workspacePackages.mjs';

const repo = fileURLToPath(new URL('../..', import.meta.url));

/** The root of a workspace of `files` (path → text, or an object written as JSON). */
function workspaceOf(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'linked-sources-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [file, content] of Object.entries({ 'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n", ...files })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return root;
}

/** The inputs of the package `built` in a workspace of `files`. */
function inputsOf(t, files) {
  const root = workspaceOf(t, files);
  const dir = join(root, 'packages', 'built');
  return [...createSourceReader(root)(dir, readManifest(dir)).files].map((file) => relative(root, file).split(sep).join('/'));
}

const built = { name: 'built', main: 'dist/index.js', scripts: { build: 'tsup' } };
const shared = (name) => ({
  [`packages/${name}/package.json`]: { name: `@builderforce/${name}`, exports: { '.': './src/index.ts' } },
  [`packages/${name}/src/index.ts`]: name,
});

test('regression: a package reached only by a tsconfig path is an input, and so is what that one reaches', (t) => {
  const inputs = inputsOf(t, {
    'packages/built/package.json': built,
    'packages/built/tsconfig.json': { compilerOptions: { paths: { '@builderforce/a': ['../a/src/index.ts'], x: ['./node_modules/x/index.d.ts'] } } },
    ...shared('a'),
    'packages/a/tsconfig.json': { compilerOptions: { paths: { '@builderforce/b/*': ['../b/src/*'] } } },
    ...shared('b'),
    ...shared('unrelated'),
  });
  assert.ok(inputs.includes('packages/a/src/index.ts'));
  assert.ok(inputs.includes('packages/b/src/index.ts'));
  assert.ok(!inputs.includes('packages/unrelated/src/index.ts'));
});

test('regression: a build config that takes the source alias map has every source-only package as an input, whatever the package is called', (t) => {
  const inputs = inputsOf(t, {
    'packages/built/package.json': built,
    'packages/built/tsup.config.ts': 'const aliases = sourcePackageAliasMap(root);',
    ...shared('undeclared'),
  });
  assert.ok(inputs.includes('packages/undeclared/src/index.ts'));
});

test('regression: generated code at a package root and the scripts beside a build are inputs', (t) => {
  const inputs = inputsOf(t, {
    'packages/built/package.json': { ...built, dependencies: { generated: 'workspace:*' } },
    'packages/built/scripts/emit.mjs': '',
    'packages/generated/package.json': { name: 'generated', main: './glue.js', types: './glue.d.ts' },
    'packages/generated/glue.js': '',
    'packages/generated/glue.d.ts': '',
  });
  for (const file of ['packages/built/scripts/emit.mjs', 'packages/generated/glue.js', 'packages/generated/glue.d.ts']) assert.ok(inputs.includes(file), file);
});

test('regression: every config a tsconfig extends is an input, and the paths it inherits are followed', (t) => {
  const inputs = inputsOf(t, {
    'packages/built/package.json': built,
    'packages/built/tsconfig.json': { extends: '../../config/browser' },
    'config/browser.json': { extends: './base.json' },
    'config/base.json': { compilerOptions: { paths: { '@builderforce/a': ['../packages/a/src/index.ts'] } } },
    ...shared('a'),
  });
  for (const file of ['config/browser.json', 'config/base.json', 'packages/a/src/index.ts']) assert.ok(inputs.includes(file), file);
});

/** A workspace whose package `built` extends `parent`, and a function giving its digest as the files are now. */
function extending(t, parent, files = {}) {
  const root = workspaceOf(t, { 'packages/built/package.json': built, 'packages/built/tsconfig.json': { extends: parent }, ...files });
  const digest = () => createInputReader(root).digest(join(root, 'packages', 'built'), built);
  return { digest, write: (file, text) => writeFileSync(join(root, file), text) };
}

test('regression: an edit to any config of an extends array changes the digest', (t) => {
  const { digest, write } = extending(t, ['../../one.json', '../../two.json'], { 'one.json': {}, 'two.json': {} });
  const digests = [digest()];
  for (const file of ['one.json', 'two.json']) {
    write(file, '{ "compilerOptions": {} }');
    digests.push(digest());
  }
  assert.equal(new Set(digests).size, 3);
});

test('regression: an edit to a config extended from a package changes the digest', (t) => {
  const file = 'node_modules/@tsconfig/x/tsconfig.json';
  const { digest, write } = extending(t, '@tsconfig/x/tsconfig.json', { 'node_modules/@tsconfig/x/package.json': {}, [file]: {} });
  const before = digest();
  write(file, '{ "compilerOptions": {} }');
  assert.notEqual(digest(), before);
});

test('regression: an extended config that is missing changes the digest once it is there', (t) => {
  for (const parent of ['../../later.json', '../../later', ['../../later.json', '../../there.json']]) {
    const { digest, write } = extending(t, parent, { 'there.json': {} });
    const before = digest();
    assert.equal(digest(), before);
    write('later.json', '{}');
    assert.notEqual(digest(), before, String(parent));
  }
});

test('regression: a directory of the extended name does not stop the digest, and the config created beside it changes it', (t) => {
  const { digest, write } = extending(t, '../../configs', { 'configs/readme': '' });
  const before = digest();
  write('configs.json', '{}');
  assert.notEqual(digest(), before);
});

test('regression: a missing extended config is an input before it exists', (t) => {
  const inputs = inputsOf(t, { 'packages/built/package.json': built, 'packages/built/tsconfig.json': { extends: '../../later.json' } });
  assert.ok(inputs.includes('later.json'));
});

test('regression: an extended package that cannot be found is reported once, and changes the digest once installed', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { digest, write } = extending(t, 'late-package/tsconfig.json', { 'node_modules/late-package/readme': '' });
  const before = digest();
  assert.equal(digest(), before);
  assert.equal(errors.mock.callCount(), 1);
  assert.match(errors.mock.calls[0].arguments[0], /packages[\\/]built[\\/]tsconfig\.json extends "late-package\/tsconfig\.json", which cannot be found/);
  write('node_modules/late-package/package.json', '{}');
  write('node_modules/late-package/tsconfig.json', '{}');
  assert.notEqual(digest(), before);
});

test('regression: a tsconfig path to another drive ends the search for its package', (t) => {
  // Only Windows has drives; elsewhere this is a missing file in the package. A process of its own: an endless loop cannot be timed out here.
  const root = workspaceOf(t, {
    'packages/built/package.json': built,
    'packages/built/tsconfig.json': { compilerOptions: { paths: { x: ['Z:/linked-build-test/x.ts'] } } },
  });
  const code = `
    const { createSourceReader } = await import(${JSON.stringify(new URL('./linkedBuildSources.mjs', import.meta.url).href)});
    const { files } = createSourceReader(process.argv[1])(process.argv[2], { name: 'built' });
    console.log(files.size);`;
  const args = ['--input-type=module', '-e', code, root, join(root, 'packages', 'built')];
  const { stdout, stderr, signal } = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 60_000 });
  assert.equal(signal, null, 'it ended by itself');
  assert.equal(stdout.trim(), '2', stderr);
});

test('regression: what a build script of the repo imports is an input of every build', (t) => {
  const root = workspaceOf(t, {
    'packages/built/package.json': built,
    'scripts/check-browser-dist.mjs': "import { join } from 'node:path';\nimport {\n  a,\n} from './lib/a.mjs';\n",
    'scripts/lib/a.mjs': "export * from './b.mjs';\n",
    'scripts/lib/b.mjs': "import './a.mjs';\n",
    'scripts/lib/other.mjs': '',
  });
  const { states } = createInputReader(root).snapshot(join(root, 'packages', 'built'), built);
  for (const file of ['scripts/check-browser-dist.mjs', 'scripts/lib/a.mjs', 'scripts/lib/b.mjs']) assert.ok(states.has(file), file);
  assert.ok(!states.has('scripts/lib/other.mjs'));
});

test('regression: a built package reached only through a source-only one is built before the package that bundles it', (t) => {
  const root = workspaceOf(t, {
    'packages/built/package.json': built,
    'packages/built/tsconfig.json': { compilerOptions: { paths: { '@builderforce/a': ['../a/src/index.ts'] } } },
    ...shared('a'),
    'packages/a/package.json': { name: '@builderforce/a', exports: { '.': './src/index.ts' }, dependencies: { under: 'workspace:*' } },
    'packages/under/package.json': { ...built, name: 'under' },
  });
  const consumer = { root: join(root, 'app'), manifest: { dependencies: { built: `link:${join(root, 'packages', 'built')}` } } };
  mkdirSync(consumer.root);
  const levels = planBuilds([consumer], { includeRoots: false, reader: createInputReader(root) });
  assert.deepEqual(levels.map((level) => level.map((job) => job.name)), [['under'], ['built']]);
  assert.deepEqual(levels[1][0].links.map((link) => link.name), ['under']);
});

test('regression: no built package of this repo imports a source-only package that is not among its inputs', () => {
  const entries = new Map(readSourcePackages(repo).map(({ specifier, entry }) => [specifier, entry]));
  const sourcesOf = createSourceReader(repo);
  const packages = listWorkspacePackages(repo).filter(({ dir, manifest }) => dir.startsWith('packages/') && manifest.scripts?.build && /^(\.\/)?dist\//.test(manifest.main ?? ''));
  assert.ok(packages.length >= 5, 'the built packages were found');
  const missed = [];
  const imports = new Map(); // the packages share most of their files: each is read once
  const importsOf = (file) => {
    if (!imports.has(file)) {
      const code = /[\\/]src[\\/].*\.[cm]?[jt]sx?$/.test(file) ? readFileSync(file, 'utf8') : '';
      const specifiers = [...code.matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map(([, specifier]) => specifier);
      imports.set(file, specifiers.filter((specifier) => entries.has(specifier)));
    }
    return imports.get(file);
  };
  for (const { dir, manifest } of packages) {
    const { files } = sourcesOf(join(repo, dir), manifest);
    for (const file of files) {
      for (const specifier of importsOf(file)) {
        if (!files.has(entries.get(specifier))) missed.push(`${dir}: ${specifier} (${relative(repo, file)})`);
      }
    }
  }
  assert.deepEqual(missed, []);
});

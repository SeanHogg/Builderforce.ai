/** The rule modules of check-source-package-graph.mjs, each on a repo of a few files (plain node:test). */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createDirLister } from './dirLister.mjs';
import { packageCycles, undeclaredExternals } from './sourceGraphPackageRules.mjs';
import { projectFindings } from './sourceGraphProjectRules.mjs';
import { discoverProjects, governedSpecifiers } from './sourceGraphProjects.mjs';
import { publishedTypeFindings } from './sourceGraphPublishedTypes.mjs';
import { emittedSidecars } from './sourceGraphSidecars.mjs';
import { handWrittenAliases } from './sourceGraphToolchains.mjs';

/** A temp directory holding `files` (name → text); always removed. */
async function withFiles(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'source-graph-'));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    return await run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** A graph of one package, `@builderforce/a`, at `packages/a`. */
function graphOf(root, { manifest = {}, externals = [], cycles = [] } = {}) {
  const dir = join(root, 'packages', 'a');
  const name = '@builderforce/a';
  const node = { name, dir, srcDir: join(dir, 'src'), relative: 'packages/a', manifest, externals, edges: new Set() };
  return {
    nodes: [node],
    bySpecifier: new Map([[name, node]]),
    entryBySpecifier: new Map([[name, join(dir, 'src', 'index.ts')]]),
    externalsBySpecifier: new Map([[name, externals]]),
    closure: (specifiers) => new Set(specifiers),
    cycles: () => cycles,
  };
}

const projectAt = (root, paths, imported = []) => ({
  file: join(root, 'app', 'tsconfig.json'),
  relative: 'app/tsconfig.json',
  dir: join(root, 'app'),
  paths,
  sources: [join(root, 'app', 'src')],
  declaredHere: [],
  linked: new Set(),
  imported,
});

const rulesOf = (findings) => findings.map((finding) => finding.rule);

test('undeclaredExternals names an import the package does not declare, and only that one', () => {
  const site = (specifier) => ({ specifier, relative: 'packages/a/src/x.ts', line: 3, isTest: false });
  const graph = graphOf('/r', { manifest: { dependencies: { zod: '1' } }, externals: [site('zod'), site('missing')] });
  const findings = undeclaredExternals(graph);
  assert.deepEqual(rulesOf(findings), ['declared externals']);
  assert.match(findings[0].detail, /^packages\/a\/src\/x\.ts:3 imports 'missing'/);
});

test('packageCycles reports each cycle as a path', () => {
  const [finding] = packageCycles(graphOf('/r', { cycles: [['a', 'b', 'a']] }));
  assert.match(finding.detail, /a → b → a/);
});

test('governedSpecifiers governs the whole @builderforce scope, and a package outside it by name', () => {
  const { families, governs } = governedSpecifiers({ nodes: [{ name: '@builderforce/a' }, { name: '@builderforce/b' }, { name: '@webdit/torch' }] });
  assert.deepEqual(families, ['@builderforce/', '@webdit/torch']);
  assert.equal(governs('@builderforce/gone'), true);
  assert.equal(governs('@webdit/torch/nn'), true);
  assert.equal(governs('@webdit/torchvision'), false);
});

test('discoverProjects reads each tsconfig project and reports one nobody can read', async () => {
  await withFiles({ 'app/tsconfig.json': '{ "include": ["src"] }', 'app/src/a.ts': '', 'bad/tsconfig.json': '{ "include": [' }, async (root) => {
    const scanner = { reachOutside: async () => [], scan: async () => [{ specifier: '@builderforce/a' }, { specifier: '@builderforce/none' }] };
    const { projects, findings } = await discoverProjects({ repoRoot: root, graph: graphOf(root), lister: createDirLister(), scanner, families: [] });
    assert.deepEqual(projects.map((project) => [project.relative, project.imported]), [['app/tsconfig.json', ['@builderforce/a']]]);
    assert.deepEqual(rulesOf(findings), ['every project is read']);
    assert.match(findings[0].detail, /^bad\/tsconfig\.json was not checked/);
  });
});

test('projectFindings: a missing path, a stale path, and a right one', async () => {
  await withFiles({ 'packages/a/src/index.ts': '', 'app/src/a.ts': '' }, (root) => {
    const run = { repoRoot: root, graph: graphOf(root), governs: (key) => key.startsWith('@builderforce/') };
    const check = (paths) => projectFindings(projectAt(root, paths, ['@builderforce/a']), run);
    const [missing] = check({});
    assert.equal(missing.rule, 'direct imports resolve');
    assert.match(missing.remedy, /\["\.\.\/packages\/a\/src\/index\.ts"\]/);
    const right = { '@builderforce/a': ['../packages/a/src/index.ts'] };
    assert.deepEqual(check(right), []);
    assert.deepEqual(rulesOf(check({ ...right, '@builderforce/gone': ['./gone.ts'] })), ['no stale path']);
  });
});

test('regression: emittedSidecars finds an ignored .js beside its source and does not enter a folder git does not know', async () => {
  const files = { 'packages/a/src/x.ts': '', 'packages/a/src/x.js': '', 'packages/a/src/alone.js': '', 'packages/a/src/scratch/y.ts': '', 'packages/a/src/scratch/y.js': '' };
  await withFiles(files, (root) => {
    const known = (path) => !path.endsWith('.js') && !path.includes('scratch');
    const run = { repoRoot: root, graph: graphOf(root), projects: [], lister: createDirLister({ keeps: known }) };
    const [finding, ...others] = emittedSidecars({ ...run, known });
    assert.deepEqual(others, []);
    assert.match(finding.detail, /^1 compiler output\(s\) under packages\/a\/src .*: packages\/a\/src\/x\.js\.$/);
    assert.match(emittedSidecars(run)[0].detail, /^2 compiler output/, 'without git every directory is entered');
  });
});

test('handWrittenAliases names a config that types a package out, not one that derives the set or only comments on it', async () => {
  const files = {
    'typed/vite.config.ts': "export default { alias: { '@builderforce/a': 'x' } };",
    'derived/vite.config.ts': "import { sourcePackageAliases } from '../scripts/sourcePackages.mjs';\nconst only = '@builderforce/a';",
    'comment/vite.config.ts': "// '@builderforce/a'\nexport default {};",
    'typed/other.ts': "const name = '@builderforce/a';",
  };
  await withFiles(files, (root) => {
    const findings = handWrittenAliases({ repoRoot: root, lister: createDirLister() });
    assert.deepEqual(findings.map((finding) => finding.detail.split(' ')[0]), ['typed/vite.config.ts']);
  });
});

test('publishedTypeFindings reads the emitted declarations, and lists a package that is not built', async () => {
  const manifest = JSON.stringify({ name: 'app', types: './dist/index.d.ts', devDependencies: { '@builderforce/a': 'link:../packages/a' } });
  await withFiles({ 'app/package.json': manifest }, (root) => {
    const run = { repoRoot: root, graph: graphOf(root), projects: [projectAt(root, {})] };
    assert.deepEqual(publishedTypeFindings(run), { findings: [], unbuilt: ['app'] });
    mkdirSync(join(root, 'app', 'dist'));
    writeFileSync(join(root, 'app', 'dist', 'index.d.ts'), "export { x } from '@builderforce/a';\n");
    const { findings, unbuilt } = publishedTypeFindings(run);
    assert.deepEqual(unbuilt, []);
    assert.deepEqual(rulesOf(findings), ['published surface is self-contained']);
  });
});

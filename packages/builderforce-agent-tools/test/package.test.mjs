/** Checks the BUILT package: what a consumer installs, not the source it is bundled from. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { staticBuiltinImports, staticImports } from '../../../scripts/lib/distImports.mjs';
import { publishedEntries } from '../entries.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(root, 'dist');
const readManifest = (dir) => JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
const manifest = readManifest(root);
const source = readManifest(path.resolve(root, '../agent-tools'));
const code = readManifest(path.resolve(root, '../code'));

/** Import through the manifest's own `exports`, as a consumer does. */
const importEntry = (subpath) => import(manifest.name + subpath.slice(1));

function temporaryDir(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'agent-tools-package-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('the manifest publishes every public subpath of the source package', () => {
  const entries = publishedEntries(source.exports);
  assert.deepEqual(Object.keys(manifest.exports).sort(), entries.map(({ subpath }) => subpath).sort());
  for (const { subpath, name, target } of entries) {
    const conditions = { import: `./dist/${name}.mjs` };
    if (target.endsWith('.ts')) conditions.types = `./dist/${name}.d.ts`;
    assert.deepEqual(manifest.exports[subpath], conditions, subpath);
  }
});

test('every declared entry exists in the package build', () => {
  const files = new Set(readdirSync(dist));
  for (const conditions of Object.values(manifest.exports)) {
    for (const file of Object.values(conditions)) assert.ok(files.has(path.basename(file)), file);
  }
});

test('the package is public and released in step with its source', () => {
  assert.equal(manifest.name, '@seanhogg/builderforce-agent-tools');
  assert.equal(manifest.private, undefined);
  assert.equal(manifest.version, source.version);
});

test('every runtime dependency of the bundled sources is declared with the same range', () => {
  for (const [name, range] of Object.entries({ ...source.dependencies, ...code.dependencies })) {
    assert.equal(manifest.dependencies[name], range, name);
  }
});

test('no built file imports a private or undeclared package', () => {
  // CI runs this guard before the build, when it can only read the manifest.
  const guard = path.resolve(root, '../../scripts/check-publishable-deps.mjs');
  const { status, stderr } = spawnSync(process.execPath, [guard, root], { encoding: 'utf8' });
  assert.equal(status, 0, stderr);
});

test('the package root and its static chunks import no Node builtin', async () => {
  const seen = new Set();
  async function check(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const text = await readFile(file, 'utf8');
    assert.deepEqual(staticBuiltinImports(text), [], path.basename(file));
    const chunks = staticImports(text).filter((name) => name.startsWith('.'));
    await Promise.all(chunks.map((name) => check(path.resolve(path.dirname(file), name))));
  }
  await check(path.join(root, manifest.exports['.'].import));
});

test('every export can be imported', async () => {
  await Promise.all(Object.keys(manifest.exports).map(async (subpath) => {
    assert.ok(await importEntry(subpath), subpath);
  }));
});

test('the scanner entry holds its self-spawning probe, not a chunk shared with other entries', () => {
  assert.match(readFileSync(path.join(dist, 'node-scan.mjs'), 'utf8'), /--probe/);
});

test("loadParser uses the package's own oxc-parser outside this repository", async (t) => {
  const { loadParser } = await importEntry('./node-scan');
  const project = temporaryDir(t);
  const api = path.join(project, 'api');
  mkdirSync(api);
  // A package self-reference in the scanned tree must never supply the scanner's parser.
  writeFileSync(path.join(api, 'package.json'), JSON.stringify({ name: 'oxc-parser', exports: './parser.cjs' }));
  writeFileSync(path.join(api, 'parser.cjs'), 'exports.parseSync = () => ({ program: { body: [] } });');
  const parsed = loadParser(project)('sample.ts', 'export const total: number = 1;');
  assert.equal(parsed.program.body.length, 1);
  assert.deepEqual(parsed.errors, []);
});

test('the installed JS/TS grammars load', async () => {
  const { removeExportFromSource } = await importEntry('./node-symbols');
  // Rejects as `unparsed` when the grammar cannot load.
  const { source: edited } = await removeExportFromSource('sample.ts', 'export const total = 1;\n', 'total');
  assert.doesNotMatch(edited, /export/);
});

test('the vendored grammars ship and load', async (t) => {
  await Promise.all(['rust', 'swift'].map((language) =>
    access(path.join(root, 'vendor', `tree-sitter-${language}`, `tree-sitter-${language}.wasm`))));
  const workspace = temporaryDir(t);
  // An attribute on the same line hides the function from the regex fallback: only the grammar finds it.
  writeFileSync(path.join(workspace, 'cart.rs'), '#[inline] fn cart_total() -> i32 { 1 }\n');
  const { searchWorkspaceCodeIndex } = await importEntry('./node-code-index');
  const { results } = await searchWorkspaceCodeIndex({
    root: workspace,
    files: { listFiles: async () => ({ ok: true, paths: ['cart.rs'] }) },
    query: 'cart_total',
    extension: 'rs', // An extension search stays in memory: no index file is written.
    limit: 1,
    lexicalOnly: true,
  });
  assert.equal(results[0]?.symbol, 'cart_total');
});

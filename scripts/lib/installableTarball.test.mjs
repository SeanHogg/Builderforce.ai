/**
 * The rules that keep an uninstallable package off npm, pinned. Run with plain `node --test`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installedDependencies, resolvedByRegistry, uninstalledImports, unresolvedDependencies } from './installableTarball.mjs';

const onNpm = (...queries) => async (query) => queries.includes(query);

test('regression: a dependency npm does not have fails, by name (2026.10.27 and .28 could not be installed)', async () => {
  const manifest = { dependencies: { '@seanhogg/builderforce-brain-embedded': '^2026.10.98', chalk: '^5.6.2' } };
  const problems = await unresolvedDependencies(manifest, onNpm('chalk@^5.6.2'));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^dependencies\["@seanhogg\/builderforce-brain-embedded"\] = "\^2026\.10\.98": npm has no such version/);
});

test('every field an install resolves is asked, devDependencies are not', async () => {
  const manifest = { dependencies: { a: '1' }, optionalDependencies: { b: '2' }, peerDependencies: { c: '3' }, devDependencies: { d: 'workspace:*' } };
  assert.deepEqual(installedDependencies(manifest).map(({ query }) => query), ['a@1', 'b@2', 'c@3']);
  assert.deepEqual(await unresolvedDependencies(manifest, onNpm('a@1', 'b@2', 'c@3')), []);
});

test('an alias is asked by its target; a local or git specifier is refused without asking', async () => {
  const manifest = { dependencies: { ts: 'npm:@typescript/typescript6@^6.0.2', local: 'workspace:*', git: 'github:a/b', short: 'a/b' } };
  assert.deepEqual(installedDependencies(manifest).map(({ query }) => query), ['@typescript/typescript6@^6.0.2', null, null, null]);
  const problems = await unresolvedDependencies(manifest, async () => true);
  assert.deepEqual(problems.map((line) => line.includes('is not a registry version')), [true, true, true]);
});

test('no answer from the registry is reported as that, never as a pass or as missing', async () => {
  assert.equal(resolvedByRegistry({ status: 1, stdout: '{"error":{"code":"E404"}}' }), false);
  assert.equal(resolvedByRegistry({ status: 1, stdout: '{"error":{"code":"ETARGET"}}' }), false);
  assert.equal(resolvedByRegistry({ status: 0, stdout: '' }), false);
  assert.equal(resolvedByRegistry({ status: 0, stdout: '"1.0.0"\n' }), true);
  assert.equal(resolvedByRegistry({ status: 1, stdout: '{"error":{"code":"ECONNRESET"}}' }), null);
  assert.equal(resolvedByRegistry({ status: null, stdout: '' }), null);
  const [problem] = await unresolvedDependencies({ dependencies: { a: '1' } }, async () => null);
  assert.match(problem, /could not be checked/);
});

test('a package that is imported but not installed fails; installed ones and ink\'s debugger do not', () => {
  const manifest = { dependencies: { chalk: '1' }, optionalDependencies: { keyring: '1' }, devDependencies: { hidden: '1' } };
  const built = [
    { file: 'dist/a.js', specifiers: ['chalk', 'keyring', './b.js', 'node:fs'] },
    { file: 'dist/b.js', specifiers: ['hidden/sub', 'react-devtools-core', 'fs'] },
    { file: 'dist/c.js', specifiers: ['hidden'] },
  ];
  assert.deepEqual(uninstalledImports(manifest, built), ['dist/b.js imports hidden, which is neither bundled nor a dependency']);
});

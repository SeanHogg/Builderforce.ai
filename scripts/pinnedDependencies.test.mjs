/**
 * Where a project states a pin (`pinnedDependencies.mjs`), pinned. Plain node:test; run by api's `npm run check`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { declaredPins, lockedVersions, statesOverride } from './pinnedDependencies.mjs';

test('regression: single root pnpm workspace (2026-12-16) — the root workspace states a pin in pnpm-workspace.yaml', () => {
  const workspace = { overrides: { sharp: '0.35.5', 'vite@>=8 <8.3.3': '^8.3.3' } };
  assert.equal(statesOverride({ name: 'root' }, 'sharp', workspace), true);
  assert.equal(statesOverride({ name: 'root' }, 'sharp'), false, 'a manifest alone states nothing');
  assert.deepEqual(declaredPins({ name: 'root' }, 'sharp', workspace), [{ where: 'pnpm-workspace.yaml overrides', value: '0.35.5' }]);
});

test('a manifest pin and an npm override are still read', () => {
  const manifest = { dependencies: { sharp: '0.35.5' }, overrides: { sharp: '$sharp' } };
  assert.deepEqual(declaredPins(manifest, 'sharp'), [
    { where: 'dependencies', value: '0.35.5' },
    { where: 'overrides', value: '0.35.5' },
  ]);
  assert.equal(statesOverride(manifest, 'sharp'), true);
});

test('a stray member pnpm.overrides is reported by value', () => {
  assert.deepEqual(declaredPins({ pnpm: { overrides: { sharp: '0.34.0' } } }, 'sharp'), [{ where: 'pnpm.overrides', value: '0.34.0' }]);
});

test('reads every locked version of a package from a pnpm v9 lockfile', () => {
  const lock = "packages:\n\n  sharp@0.35.5:\n    resolution: {}\n\nsnapshots:\n\n  sharp@0.35.5(@types/node@25.5.0):\n    dependencies: {}\n";
  assert.deepEqual([...lockedVersions(lock, 'pnpm-lock.yaml', 'sharp')], ['0.35.5']);
});

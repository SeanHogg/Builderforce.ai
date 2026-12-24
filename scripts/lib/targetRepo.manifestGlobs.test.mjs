import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCOPE_MANIFEST_GLOBS } from '../../packages/code/src/walk/ecosystems.ts';
import { manifestPathspecs } from './targetRepo.mjs';

test('regression: the pattern-manifest pathspecs come from the ecosystem registry, not a hand-appended *.csproj', () => {
  assert.deepEqual(manifestPathspecs(['go.mod']), [':(glob)**/go.mod', ...SCOPE_MANIFEST_GLOBS.map((glob) => `:(glob)**/${glob}`)]);
  assert.ok(SCOPE_MANIFEST_GLOBS.includes('*.csproj'));
});

test('an explicit glob list replaces the registry default', () => {
  assert.deepEqual(manifestPathspecs(['go.mod'], ['*.fsproj']), [':(glob)**/go.mod', ':(glob)**/*.fsproj']);
  assert.deepEqual(manifestPathspecs(['go.mod'], []), [':(glob)**/go.mod']);
});

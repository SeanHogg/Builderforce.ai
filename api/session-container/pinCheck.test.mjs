/**
 * The container runs ONE runtime version. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runtimePinProblem } from './pinCheck.mjs';

test('regression: a plugin bundled from one runtime release and a container pinned to another is refused', () => {
  assert.match(runtimePinProblem({ installed: '2026.11.67', pinned: '2026.11.65' }), /2026\.11\.67.*2026\.11\.65/);
});

test('the same release is fine; a missing pin or install is named', () => {
  assert.equal(runtimePinProblem({ installed: '2026.11.67', pinned: '2026.11.67' }), null);
  assert.match(runtimePinProblem({ installed: '2026.11.67', pinned: undefined }), /does not pin/);
  assert.match(runtimePinProblem({ installed: undefined, pinned: '2026.11.67' }), /no installed/);
});

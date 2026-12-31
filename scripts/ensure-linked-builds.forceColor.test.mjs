/**
 * `scripts/ensure-linked-builds.mjs` started by a process that forces colour on its children, as a Playwright worker does.
 *   node --test scripts/ensure-linked-builds.forceColor.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkedBuildWorkspace } from './lib/linkedBuildWorkspace.test-util.mjs';

test('regression: FORCE_COLOR does not stop a build at the process id its launcher prints', { timeout: 300_000 }, async (t) => {
  // This file is a process of its own under `node --test`; the workspace passes its environment to the script it runs.
  delete process.env.NO_COLOR;
  process.env.FORCE_COLOR = '1';
  const world = await linkedBuildWorkspace(t);
  const done = await world.run().exited;
  assert.equal(done.status, 0, done.output);
  assert.deepEqual(world.builds, { base: 1, ui: 1 });
});

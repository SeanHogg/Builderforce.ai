/**
 * WC-G023 — the plugin config carries the due agents the page directs. Plain `node --test`.
 * (The direction itself, `runDueAgents`, is `packages/agent-workforce/src/dueRun.ts`, tested in `dueRun.test.ts`.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pluginConfig } from './workforceRun.mjs';

test('the plugin config carries the due agents, the project and the unsupported names', () => {
  const config = pluginConfig({ sessionDue: false, dueObjectIds: ['o1'], dueAgents: [{ objectId: 'o1', agentId: 'a', brief: 'b' }], unsupportedObjects: ['n'], projectId: 4 });
  assert.equal(config.autostart, false);
  assert.deepEqual(config.dueAgents, [{ objectId: 'o1', agentId: 'a', brief: 'b' }]);
  assert.deepEqual(config.unsupportedObjects, ['n']);
  assert.equal(config.projectId, 4);
});

test('regression: the container has no copy of the due-agent direction — the plugin uses agent-workforce\'s runDueAgents', async () => {
  const plugin = await readFile(new URL('./plugin/agentsPlugin.mjs', import.meta.url), 'utf8');
  assert.match(plugin, /runDueAgents/);
  assert.doesNotMatch(plugin, /dueAgentsRun|directDueAgents/);
});

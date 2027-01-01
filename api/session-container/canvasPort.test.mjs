/**
 * WC-G022 — a cloud run's agents reach the board's canvas tools: the plugin config names the board, and the agents plugin
 * hands the workforce a canvas port over the host relay. Plain `node --test`.
 * (The port and its HTTP client are `packages/agent-workforce/src/browser.ts` / `canvasToolHttp.ts`, tested there.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pluginConfig } from './workforceRun.mjs';
import { canvasToolPinProblem, gatewayPlatformFetch } from './modelRelay.mjs';

const canvasCall = (sessionId) => ({ path: '/api/workforce/canvas-tool', method: 'POST', body: JSON.stringify({ sessionId, tool: 'canvas.objects.delete', agent: { id: 'a' } }) });

test('regression: the host pins canvas tools to the run\'s own board — another board of the tenant is refused', () => {
  assert.equal(canvasToolPinProblem(canvasCall('board-1'), 'board-1'), null);
  assert.match(canvasToolPinProblem(canvasCall('board-2'), 'board-1'), /own board/);
  assert.match(canvasToolPinProblem(canvasCall('board-1'), undefined), /own board/);
  assert.match(canvasToolPinProblem({ path: '/api/workforce/canvas-tool', body: 'nope' }, 'board-1'), /not valid JSON/);
  // Other platform paths are not canvas calls.
  assert.equal(canvasToolPinProblem({ path: '/api/workforce/memory?scope=a&agent=b' }, 'board-1'), null);
});

test('regression: gatewayPlatformFetch refuses a foreign-board canvas call before reaching the API, and relays the run\'s own', async () => {
  const seen = [];
  const platformFetch = gatewayPlatformFetch({
    apiBaseUrl: 'https://api.example.com', tenantToken: 'T', boardSessionId: 'board-1',
    fetchImpl: async (url) => { seen.push(url); return {}; },
    readJsonResponse: async () => ({ status: 200, body: { ok: true } }),
  });
  await assert.rejects(() => platformFetch(canvasCall('board-2')), /own board/);
  assert.deepEqual(seen, []);
  assert.deepEqual(await platformFetch(canvasCall('board-1')), { status: 200, body: { ok: true } });
  assert.deepEqual(seen, ['https://api.example.com/api/workforce/canvas-tool']);
});

test('regression: the page\'s canvas calls are relayed only for agents its manifest declares', () => {
  const as = (agent) => ({ path: '/api/workforce/canvas-tool', body: JSON.stringify({ sessionId: 'board-1', agent }) });
  const declared = ['a', 'manifest:a'];
  assert.equal(canvasToolPinProblem(as({ id: 'a' }), 'board-1', declared), null);
  assert.equal(canvasToolPinProblem(as({ id: 'manifest:a' }), 'board-1', declared), null);
  for (const agent of [{ id: 'seat:finance' }, { id: 'agent-1', runId: 4 }, undefined]) assert.match(canvasToolPinProblem(as(agent), 'board-1', declared), /manifest declares/);
  assert.match(canvasToolPinProblem(as({ id: 'a' }), 'board-1', []), /manifest declares/);
});

test('regression: the plugin config carries boardSessionId so the canvas port knows the board', () => {
  assert.equal(pluginConfig({ sessionId: 'board-1' }).boardSessionId, 'board-1');
  assert.equal('boardSessionId' in pluginConfig({}), false);
});

test('regression: the agents plugin passes a canvas port (relayCanvasPort over the host relay) to the workforce services', async () => {
  const plugin = await readFile(new URL('./plugin/agentsPlugin.mjs', import.meta.url), 'utf8');
  assert.match(plugin, /relayCanvasPort\(context\.hostRelay, context\.config\?\.boardSessionId\)/);
  assert.match(plugin, /canvas: relayCanvasPort/);
});

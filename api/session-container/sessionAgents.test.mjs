/**
 * The session's assigned agents in a container run. The host itself is agent-workforce's (`headlessSessionAgents.test.ts`);
 * this covers when the container runs it, with whose authority, and what the run then reports. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withSessionAgents, WRAP_UP_MS } from './sessionAgents.mjs';
import { createWorkforceChannel } from './workforceChannel.mjs';
import { runWorkforceSession } from './workforceRun.mjs';

const PLAYED = { status: 'succeeded', detail: 'the workforce finished 1 assignment' };

/** Stands in for the bundled host: reads the agents through the transport it is given, as the real one does first. */
function fakeHost(outcome = { ran: 1, failures: [] }) {
  const calls = [];
  return {
    calls,
    async runHeadlessSessionAgents(deps) {
      calls.push(deps);
      await deps.fetchJson(`/api/creation-sessions/${deps.sessionId}/agents`, { method: 'GET' });
      return outcome;
    },
    foldDueWork: (played, work) => (work.failures.length > 0
      ? { status: 'failed', detail: `${played.detail}; ${work.failures.join('; ')}` }
      : { status: played.status, detail: `${played.detail}; ${work.ran} ${work.noun} ${work.verb}` }),
  };
}

const wake = (host, overrides = {}) => ({
  sessionId: 's-9', sessionDue: undefined, runId: 'r1', platformFetch: async () => ({ status: 200, body: { agents: [] } }),
  deadline: Date.now() + 10 * 60_000, loadHost: async () => host, log: () => {}, ...overrides,
});

test('regression: a scheduled workforce run also runs the session\'s assigned agents, as the schedule\'s owner, before the app goes down', async () => {
  const host = fakeHost();
  const requests = [];
  const order = [];
  const lines = [];
  let plugins;
  const outcome = await runWorkforceSession({
    runId: 'r1', maxRunMs: 300_000, session: { webToken: 'WEB.SECRET', tenantToken: 'TENANT.SECRET' },
    workforce: { projectId: 9, sessionId: 's-9', files: { 'builderforce.json': '{"agents":{"a":{}}}' }, apiBaseUrl: 'https://api.example.test' },
  }, createWorkforceChannel(), {
    createLauncher: async (options) => { plugins = options.plugins; return { url: 'https://localhost:4443/', close: async () => { order.push('down'); } }; },
    launchBrowser: async () => ({
      newContext: async () => ({ route: async () => {}, newPage: async () => ({ goto: async () => {}, evaluate: async (_fn, arg) => (typeof arg === 'string' ? PLAYED : []) }) }),
      close: async () => {},
    }),
    readPlugin: async () => '',
    readJsonResponse: async () => async (response) => ({ status: response.status, body: null }),
    loadSessionAgentHost: async () => host,
    fetch: async (url, init) => { requests.push({ url, authorization: init.headers.Authorization }); order.push('agents'); return { ok: true, status: 200 }; },
    log: (line) => lines.push(line),
  });
  assert.deepEqual(requests, [{ url: 'https://api.example.test/api/creation-sessions/s-9/agents', authorization: 'Bearer TENANT.SECRET' }]);
  assert.deepEqual(order, ['agents', 'down']);
  assert.equal(host.calls[0].runtimeId, 'container:r1');
  assert.deepEqual(outcome, { status: 'succeeded', detail: 'the workforce finished 1 assignment; 1 agent ran' });
  assert.ok(!JSON.stringify([outcome, lines, plugins]).includes('SECRET'));
});

test('a wake for single objects, a workforce that failed, or a run with no board runs no agents', async () => {
  const host = fakeHost();
  assert.equal(await withSessionAgents(PLAYED, wake(host, { sessionDue: false })), PLAYED);
  assert.equal(await withSessionAgents(PLAYED, wake(host, { sessionId: undefined })), PLAYED);
  const failed = { status: 'failed', detail: 'no' };
  assert.equal(await withSessionAgents(failed, wake(host)), failed);
  assert.equal(host.calls.length, 0);
});

test('an agent that failed fails the run by name, and agents that could not run at all say why', async () => {
  assert.deepEqual(await withSessionAgents(PLAYED, wake(fakeHost({ ran: 0, failures: ['Scout: no model'] }))), { status: 'failed', detail: `${PLAYED.detail}; Scout: no model` });
  const unreachable = await withSessionAgents(PLAYED, wake(fakeHost(), { platformFetch: async () => { throw new Error('offline'); } }));
  assert.equal(unreachable.status, 'failed');
  assert.match(unreachable.detail, /agents could not run: offline/);
});

test('the agents stop early enough to be finished, and no request outlives the run', async () => {
  const host = fakeHost();
  let signal;
  await withSessionAgents(PLAYED, wake(host, { deadline: Date.now() + WRAP_UP_MS + 5_000, platformFetch: async (_request, given) => { signal = given; return { status: 200, body: null }; } }));
  assert.ok(host.calls[0].workMs > 0 && host.calls[0].workMs <= 5_000);
  assert.ok(signal instanceof AbortSignal);
  await withSessionAgents(PLAYED, wake(host, { deadline: Date.now() - 1 }));
  assert.ok(host.calls[1].workMs < 0);
});

test('regression: the image carries the module and the build makes its bundle', async () => {
  assert.match(await readFile(new URL('./Dockerfile', import.meta.url), 'utf8'), /^COPY server\.mjs .*\bsessionAgents\.mjs /m);
  assert.match(await readFile(new URL('./buildPlugin.mjs', import.meta.url), 'utf8'), /entryPoints: \[SESSION_AGENTS_ENTRY\], outfile: SESSION_AGENTS_OUT, platform: 'node'/);
});

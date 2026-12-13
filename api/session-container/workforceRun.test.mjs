/**
 * WC-G019 — the container boots the runtime's OWN launcher (not the board URL) and binds the workforce channel.
 * Every dependency is injected: no Chromium, no launcher. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { createWorkforceChannel } from './workforceChannel.mjs';
import { BROWSER_ARGS, confineToLoopback, isLoopbackUrl, LOOPBACK_ONLY_RULES, PLUGIN_ID, runWorkforceSession } from './workforceRun.mjs';

const BODY = {
  runId: 'r1',
  sessionUrl: 'https://builderforce.ai/create/s1?play=scheduled&run=r1',
  maxRunMs: 5_000,
  session: { webToken: 'WEB.SECRET', tenantToken: 'TENANT.SECRET', appBaseUrl: 'https://builderforce.ai' },
  workforce: { projectId: 9, files: { 'builderforce.json': '{"agents":{"a":{}}}' }, apiBaseUrl: 'https://api.builderforce.ai' },
};

function fakeDeps(overrides = {}) {
  const trace = { launcherOptions: null, gotos: [], closed: [], evaluated: [], projectFiles: null, routes: [], contextOptions: null };
  const page = {
    goto: async (url) => { trace.gotos.push(url); },
    evaluate: async (fn, arg) => {
      trace.evaluated.push(arg);
      // The poll reads the result global (a string key); a tool call passes [tool, args, host].
      return Array.isArray(arg) ? { ok: true, result: { called: arg[0] } } : { status: 'succeeded', detail: 'the workforce finished 1 assignment' };
    },
  };
  const deps = {
    createLauncher: async (options) => {
      trace.launcherOptions = options;
      trace.projectFiles = await readdir(options.projectDir);
      return { url: 'https://localhost:4443/#token=t', close: async () => { trace.closed.push('launcher'); } };
    },
    launchBrowser: async () => ({ newContext: async (options) => { trace.contextOptions = options; return { route: async (pattern, handler) => { trace.routes.push({ pattern, handler }); }, newPage: async () => page }; }, close: async () => { trace.closed.push('browser'); } }),
    readPlugin: async () => 'export const activate = () => {};',
    readJsonResponse: async () => async (response) => ({ status: response.status, body: null }),
    log: () => {},
    ...overrides,
  };
  return { deps, trace };
}

test('regression: the container loads the runtime\'s own launcher URL, never the production board URL', async () => {
  const { deps, trace } = fakeDeps();
  const outcome = await runWorkforceSession(BODY, createWorkforceChannel(), deps);
  assert.deepEqual(trace.gotos, ['https://localhost:4443/#token=t']);
  assert.ok(!trace.gotos.some((url) => url.includes('/create/')));
  assert.equal(outcome.status, 'succeeded');
  assert.deepEqual(trace.projectFiles, ['builderforce.json']);
});

test('regression: the cloud launcher authorises workforce state for the run project', async () => {
  const { deps, trace } = fakeDeps();
  await runWorkforceSession(BODY, createWorkforceChannel(), deps);
  assert.equal(trace.launcherOptions.workforceStateApplicationId, String(BODY.workforce.projectId));
});

test('the launcher gets the agents plugin autostarted and a model relay; the page never holds the tenant token', async () => {
  const { deps, trace } = fakeDeps();
  await runWorkforceSession(BODY, createWorkforceChannel(), deps);
  const options = trace.launcherOptions;
  assert.equal(options.plugins[0].id, PLUGIN_ID);
  assert.equal(options.plugins[0].config.autostart, true);
  assert.equal(typeof options.forwardAi, 'function');
  assert.ok(!JSON.stringify(options.plugins).includes('TENANT.SECRET'));
});

test('the channel is attached while the run is live (a call reaches the page) and detached after', async () => {
  const channel = createWorkforceChannel();
  let during = null;
  const { deps } = fakeDeps({
    launchBrowser: async () => ({
      newContext: async () => ({
        route: async () => {},
        newPage: async () => ({
          goto: async () => {},
          evaluate: async (fn, arg) => {
            if (Array.isArray(arg)) return { ok: true, result: { tool: arg[0] } };
            during = await channel.answer(JSON.stringify({ tool: 'runtime.workforce_status', args: {} }));
            return { status: 'succeeded' };
          },
        }),
      }),
      close: async () => {},
    }),
  });
  await runWorkforceSession(BODY, channel, deps);
  assert.deepEqual(during, { status: 200, payload: { ok: true, result: { tool: 'runtime.workforce_status' } } });
  assert.equal(channel.attached(), false);
});

test('everything is torn down even when the page never loads, and the failure says why', async () => {
  const closed = [];
  const { deps } = fakeDeps({
    createLauncher: async () => ({ url: 'https://localhost:4443/#token=t', close: async () => { closed.push('launcher'); } }),
    launchBrowser: async () => ({
      newContext: async () => ({ route: async () => {}, newPage: async () => ({ goto: async () => { throw new Error('net::ERR_CONNECTION_REFUSED'); }, evaluate: async () => null }) }),
      close: async () => { closed.push('browser'); },
    }),
  });
  await assert.rejects(runWorkforceSession(BODY, createWorkforceChannel(), deps), /ERR_CONNECTION_REFUSED/);
  assert.deepEqual(closed.sort(), ['browser', 'launcher']);
});

test('a plugin bundle that was never built fails the run with the reason, before any browser starts', async () => {
  let browserStarted = false;
  const { deps } = fakeDeps({ readPlugin: async () => { throw new Error("ENOENT: plugins/agents.js"); }, launchBrowser: async () => { browserStarted = true; } });
  await assert.rejects(runWorkforceSession(BODY, createWorkforceChannel(), deps), /agents\.js/);
  assert.equal(browserStarted, false);
});

test('regression: a cloud workforce message posts to the session chat without a tab — the Node side posts what the page queued, after the run reports', async () => {
  const posts = [];
  const entry = { id: 'workforce:w:1:1', kind: 'report', agentId: 'a', output: 'All done', authorRef: 'manifest:a' };
  let drained = false;
  const { deps } = fakeDeps({
    fetch: async (url, init) => { posts.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 201 }; },
    launchBrowser: async () => ({
      newContext: async () => ({
        route: async () => {},
        newPage: async () => ({
          goto: async () => {},
          // The result poll gets a report at once; the chat drain gets the queued entry once.
          evaluate: async (fn, arg) => {
            if (Array.isArray(arg)) return { ok: true, result: {} };
            if (typeof arg === 'string') return { status: 'succeeded' };
            if (!drained) { drained = true; return [entry]; }
            return [];
          },
        }),
      }),
      close: async () => {},
    }),
  });
  const body = { ...BODY, workforce: { ...BODY.workforce, sessionId: 's-9' } };
  await runWorkforceSession(body, createWorkforceChannel(), deps);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, 'https://api.builderforce.ai/api/creation-sessions/s-9/timeline/batch');
  assert.equal(posts[0].body.messages[0].body, 'All done');
  assert.equal(posts[0].body.messages[0].metadata.authoredBy.ref, 'manifest:a');
});

test('regression: Chromium also routes everything but loopback to a dead proxy, so IP-literal and service-worker fetches cannot escape', () => {
  assert.ok(BROWSER_ARGS.includes('--proxy-server=127.0.0.1:9'));
  assert.ok(BROWSER_ARGS.includes('--proxy-bypass-list=localhost;*.localhost;127.0.0.1'));
  assert.ok(BROWSER_ARGS.some((arg) => arg.startsWith('--host-resolver-rules=')));
});

test('isLoopbackUrl admits only loopback origins and inert schemes', () => {
  for (const ok of ['https://localhost:4443/#token=t', 'https://abc.localhost:4443/x', 'https://127.0.0.1:1/', 'data:text/plain,hi', 'blob:https://localhost/1']) assert.equal(isLoopbackUrl(ok), true, ok);
  for (const bad of ['https://api.builderforce.ai/llm', 'https://evil.com/?x=localhost', 'https://localhost.evil.com/', 'not a url']) assert.equal(isLoopbackUrl(bad), false, bad);
  assert.match(LOOPBACK_ONLY_RULES, /^MAP \* ~NOTFOUND/);
});

test('regression: ignoring certificate errors is confined — the context aborts every non-loopback request and logs the host only', async () => {
  const { deps, trace } = fakeDeps();
  await runWorkforceSession(BODY, createWorkforceChannel(), deps);
  assert.equal(trace.contextOptions.ignoreHTTPSErrors, true);
  assert.equal(trace.routes.length, 1);
  const lines = [];
  const decisions = [];
  const routeFor = (url) => ({ request: () => ({ url: () => url }), continue: () => decisions.push(['continue', url]), abort: (reason) => decisions.push(['abort', reason]) });
  await confineToLoopback({ route: async (_pattern, handler) => { await handler(routeFor('https://localhost:4443/a')); await handler(routeFor('https://api.builderforce.ai/llm?secret=1')); } }, (line) => lines.push(line));
  assert.deepEqual(decisions, [['continue', 'https://localhost:4443/a'], ['abort', 'blockedbyclient']]);
  assert.deepEqual(lines, ['[session-runner] blocked a non-loopback request to api.builderforce.ai']);
});

/**
 * Run a session's workforce INSIDE the container (WC-G019) — the runtime booted here, not the production board.
 *
 *   1. the run body's project files are written to a temp directory;
 *   2. the installed runtime's OWN launcher (`createLocalLauncher`, the library behind `bfwc-launch`, pinned in
 *      package.json) serves that directory, with the container's `agents` plugin (`plugin/agentsPlugin.mjs`, built to
 *      `plugins/agents.js`) and the model relay (`modelRelay.mjs`: the API's metered gateway, the run's tenant session
 *      attached host-side — the page never holds a token);
 *   3. a headless Chromium loads the launcher URL; the plugin runs the workforce (`createWorkforceRuntime`);
 *   4. `workforceChannel` binds the page's `runtime.call`, so `POST /workforce/call` reaches the live workforce;
 *   5. the plugin reports (`__BF_SCHEDULED_RUN__`) or the ceiling passes; after a success the session's assigned agents run
 *      on this side (`sessionAgents.mjs`) while the app is up; then everything is torn down.
 *
 * The session tokens never leave this file's callers: they reach only the model relay, never a log line or the page.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gatewayForwardAi, gatewayPlatformFetch } from './modelRelay.mjs';
import { writeProjectFiles } from './projectFiles.mjs';
import { pollForResult } from './runResult.mjs';
import { createChatPublisher, startChatFlush } from './chatPublisher.mjs';
import { withSessionAgents } from './sessionAgents.mjs';

const DEFAULT_MAX_RUN_MS = 15 * 60_000;
export const PLUGIN_ID = 'agents';
const HOST_GLOBAL = '__BF_WORKFORCE__';
const PLUGIN_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'plugins', 'agents.js');

/**
 * The launcher serves https from its own local CA, which this container's browser must accept — so certificate errors
 * are ignored, and that is made safe by CONFINING the browser to loopback: Chromium resolves every non-loopback host to
 * nothing (`--host-resolver-rules`, which also binds service-worker and sub-resource requests), and the context aborts any
 * request that is not to a loopback origin (`confineToLoopback`). The model relay and the API are reached by the launcher
 * (Node, `modelRelay.mjs`) with full TLS verification, never by the page.
 */
export const LOOPBACK_ONLY_RULES = 'MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE *.localhost , EXCLUDE 127.0.0.1';

/**
 * Chromium's launch arguments. Beyond the host-resolver rule, every non-loopback request is sent to a proxy that is not
 * there (`127.0.0.1:9`, the discard port), with loopback bypassing it — so an IP-literal address, which a host-resolver
 * rule never sees, and a service worker's fetch, which the context's route does not see, still cannot leave loopback.
 */
export const BROWSER_ARGS = [
  `--host-resolver-rules=${LOOPBACK_ONLY_RULES}`,
  '--proxy-server=127.0.0.1:9',
  '--proxy-bypass-list=localhost;*.localhost;127.0.0.1',
];

/** Whether `url` is on a loopback origin (`localhost`, `*.localhost`, `127.0.0.1`) — or is not a network URL at all (`data:`, `blob:`). */
export function isLoopbackUrl(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol === 'data:' || parsed.protocol === 'blob:' || parsed.protocol === 'about:') return true;
  const host = parsed.hostname;
  return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1';
}

/** Abort every request of `context` that leaves loopback, saying which host (never the URL's query). */
export async function confineToLoopback(context, log) {
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (isLoopbackUrl(url)) return route.continue();
    log(`[session-runner] blocked a non-loopback request to ${new URL(url).host}`);
    return route.abort('blockedbyclient');
  });
}

// The heavy imports load on first use, so the module (and its tests, which inject every dependency) loads without them.
const defaultDeps = {
  createLauncher: async (options) => (await import('@seanhogg/builderforce-webcontainers/launcher/server')).createLocalLauncher(options),
  launchBrowser: async () => (await import('playwright')).chromium.launch({ headless: true, args: BROWSER_ARGS }),
  readPlugin: () => readFile(PLUGIN_FILE, 'utf8'),
  // agent-workforce's `readJsonResponse`, as the build bundles it for Node (`plugin/readJson.entry.mjs`).
  readJsonResponse: async () => (await import('./plugins/readJson.mjs')).readJsonResponse,
  // The host of the session's assigned agents, bundled the same way (`plugin/sessionAgents.entry.mjs`).
  loadSessionAgentHost: () => import('./plugins/sessionAgents.mjs'),
  log: (line) => console.log(line),
};

/** The call the channel binds: the page's `runtime.call`, or a `not-launched` refusal while the plugin is still starting. */
export function pageWorkforceCall(page) {
  return (tool, args) => page.evaluate(
    ([toolName, toolArgs, host]) => {
      const held = globalThis[host];
      return held
        ? held.call(toolName, toolArgs)
        : { ok: false, refusal: { code: 'not-launched', detail: 'The workforce host is still starting.' } };
    },
    [tool, args, HOST_GLOBAL],
  );
}

/** The agents plugin's config: autostart, plus the wake's scope when it carries one (each key only when present). */
export function pluginConfig({ approvedGrants, dueObjectIds, sessionDue, dueAgents, unsupportedObjects, projectId, runId, sessionId }) {
  const objectsOnly = sessionDue === false;
  return {
    // Names this run's grant-review chat entries (one review per run is said once).
    ...(runId ? { runId } : {}),
    // A wake for objects only does NOT start the whole team on its objectives: the plugin directs exactly `dueAgents`.
    autostart: !objectsOnly,
    ...(approvedGrants ? { approvedGrants } : {}),
    ...(Array.isArray(dueObjectIds) && dueObjectIds.length > 0 ? { dueObjectIds } : {}),
    ...(objectsOnly ? { sessionDue: false } : {}),
    ...(Array.isArray(dueAgents) && dueAgents.length > 0 ? { dueAgents } : {}),
    ...(Array.isArray(unsupportedObjects) && unsupportedObjects.length > 0 ? { unsupportedObjects } : {}),
    ...(projectId !== undefined ? { projectId } : {}),
    // The board the agents' granted `canvas.*` tools run on (WC-G022): the plugin's canvas port names it on every call.
    ...(sessionId ? { boardSessionId: sessionId } : {}),
  };
}

export async function runWorkforceSession(body, channel, deps = defaultDeps) {
  const maxRunMs = Number.isFinite(body.maxRunMs) && body.maxRunMs > 0 ? body.maxRunMs : DEFAULT_MAX_RUN_MS;
  const deadline = Date.now() + maxRunMs;
  const { files, apiBaseUrl, approvedGrants, dueObjectIds, sessionDue, dueAgents, unsupportedObjects, projectId, sessionId } = body.workforce;
  const dir = await mkdtemp(path.join(tmpdir(), 'bf-session-'));
  let stopChat;
  let launcher;
  let browser;
  let detach;
  try {
    await writeProjectFiles(path.join(dir, 'project'), files);
    const module = await deps.readPlugin();
    const platform = { apiBaseUrl, tenantToken: body.session.tenantToken, readJsonResponse: await deps.readJsonResponse(), boardSessionId: sessionId, fetchImpl: deps.fetch };
    launcher = await deps.createLauncher({
      projectDir: path.join(dir, 'project'),
      tls: { storeDir: path.join(dir, 'ca') },
      forwardAi: gatewayForwardAi({ apiBaseUrl, tenantToken: body.session.tenantToken }),
      workforceStateApplicationId: projectId == null ? undefined : String(projectId),
      // The page acts only as agents its manifest declares; a body that names none lets it act as none.
      platformFetch: gatewayPlatformFetch({ ...platform, agentRefs: body.workforce.agentRefs ?? [] }),
      // The owner's pre-approved grant set (WC-G020) and the due objects (WC-G023) reach the plugin as config: grants and
      // object ids are data, never a credential, so they may sit in the page (the tenant token never does).
      plugins: [{ id: PLUGIN_ID, module, config: pluginConfig({ approvedGrants, dueObjectIds, sessionDue, dueAgents, unsupportedObjects, projectId, runId: body.runId, sessionId }) }],
      // A page's error report or an unanswered request: the message only (never a token — the relay's errors carry a status).
      onError: (error) => deps.log(`[session-runner] launcher: ${String(error instanceof Error ? error.message : error).slice(0, 300)}`),
    });
    browser = await deps.launchBrowser();
    // The launcher's local CA is not trusted by the browser: certificate errors are ignored, but only for a context that
    // cannot leave loopback (`confineToLoopback`, `LOOPBACK_ONLY_RULES`).
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await confineToLoopback(context, deps.log);
    const page = await context.newPage();
    detach = channel.attach(pageWorkforceCall(page));
    // The workforce's chat: the page queues entries, this posts them to the session's timeline (no tab needed).
    if (sessionId) {
      stopChat = startChatFlush(page, createChatPublisher({ apiBaseUrl, sessionId, tenantToken: body.session.tenantToken, fetchImpl: deps.fetch, log: deps.log }), { log: deps.log, everyMs: deps.chatFlushMs });
    }
    await page.goto(launcher.url, { waitUntil: 'domcontentloaded', timeout: Math.min(60_000, maxRunMs) });
    const outcome = await pollForResult(page, deadline, { ceilingDetail: 'the run passed its ceiling before the workforce reported' });
    // The report an agent settled with just before the run ended still reaches the chat.
    await stopChat?.();
    stopChat = undefined;
    // Before the teardown below: these agents work in the app this run has up.
    return await withSessionAgents(outcome, { sessionId, sessionDue, runId: body.runId, platformFetch: gatewayPlatformFetch(platform), deadline, loadHost: deps.loadSessionAgentHost, log: deps.log });
  } finally {
    await stopChat?.().catch((error) => deps.log(`[session-runner] chat flush: ${String(error instanceof Error ? error.message : error).slice(0, 200)}`));
    detach?.();
    await browser?.close().catch((error) => deps.log(`[session-runner] browser close: ${String(error instanceof Error ? error.message : error).slice(0, 200)}`));
    await launcher?.close().catch((error) => deps.log(`[session-runner] launcher close: ${String(error instanceof Error ? error.message : error).slice(0, 200)}`));
    await rm(dir, { recursive: true, force: true }).catch((error) => deps.log(`[session-runner] cleanup: ${String(error instanceof Error ? error.message : error).slice(0, 200)}`));
  }
}

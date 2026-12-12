/**
 * BuilderForce Session Runner — the one-shot process behind SessionContainerDO (Agent World
 * phase F). The session's alarm (`SessionScheduleDO` → `sessionContainerRunHost`) proxies ONE
 * `POST /run` here:
 *
 *   { runId, sessionUrl, maxRunMs, session: { webToken, tenantToken, user, tenant, appBaseUrl, ttlSeconds } }
 *
 * A headless Chromium loads the board (`/create/<id>?play=scheduled&run=<runId>`) signed in
 * with the run-scoped session (written for the app origin only), the board runs its Play and
 * the runtime scheduler fires its due work once, and the board reports by setting
 * `window.__BF_SCHEDULED_RUN__ = { status: 'succeeded' | 'failed', detail? }`. The server answers
 * `{ status, detail }` and EXITS, so the container stops and ManagedContainerDO records its
 * minutes. The run's ceiling (`maxRunMs`) is enforced here too.
 *
 * The session tokens are NEVER logged: only the run id and outcome are.
 */
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { runBodyProblem, sessionStorageState } from './sessionState.mjs';

const PORT = Number(process.env.PORT || 8080);
const DEFAULT_MAX_RUN_MS = 15 * 60_000;
const POLL_MS = 2_000;
const RESULT_GLOBAL = '__BF_SCHEDULED_RUN__';

async function runSession(body) {
  const maxRunMs = Number.isFinite(body.maxRunMs) && body.maxRunMs > 0 ? body.maxRunMs : DEFAULT_MAX_RUN_MS;
  const deadline = Date.now() + maxRunMs;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ storageState: sessionStorageState(body.session) });
    const page = await context.newPage();
    await page.goto(body.sessionUrl, { waitUntil: 'domcontentloaded', timeout: Math.min(60_000, maxRunMs) });
    while (Date.now() < deadline) {
      const result = await page.evaluate((key) => globalThis[key] ?? null, RESULT_GLOBAL).catch(() => null);
      if (result && (result.status === 'succeeded' || result.status === 'failed')) {
        return { status: result.status, detail: typeof result.detail === 'string' ? result.detail.slice(0, 300) : undefined };
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    return { status: 'failed', detail: 'the run passed its ceiling before the board reported' };
  } finally {
    await browser.close().catch(() => {});
  }
}

let running = false;

const server = createServer((req, res) => {
  const reply = (status, payload) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  };
  if (req.method === 'GET' && req.url === '/health') return reply(200, { ok: true });
  if (req.method !== 'POST' || req.url !== '/run') return reply(404, { error: 'not found' });
  if (running) return reply(409, { status: 'failed', detail: 'a run is already in progress' });
  running = true;
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', async () => {
    let body = null;
    try { body = JSON.parse(raw); } catch { /* answered below */ }
    const problem = runBodyProblem(body);
    if (problem) {
      reply(400, { status: 'failed', detail: problem });
      return exitSoon();
    }
    console.log(`[session-runner] run ${body.runId} started`);
    let outcome;
    try {
      outcome = await runSession(body);
    } catch (error) {
      outcome = { status: 'failed', detail: String(error instanceof Error ? error.message : error).slice(0, 300) };
    }
    console.log(`[session-runner] run ${body.runId} ${outcome.status}`);
    reply(200, outcome);
    exitSoon();
  });
});

/** One run per container: exit once the answer is flushed, so the container stops billing. */
function exitSoon() {
  setTimeout(() => process.exit(0), 500);
}

server.listen(PORT, () => console.log(`[session-runner] listening on :${PORT}`));

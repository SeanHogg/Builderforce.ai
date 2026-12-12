/**
 * BuilderForce Session Runner — the one-shot process behind SessionContainerDO (Agent World
 * phase F). The session's alarm (`SessionScheduleDO` → `sessionContainerRunHost`) proxies ONE
 * `POST /run` here:
 *
 *   { runId, sessionUrl, maxRunMs, session: { webToken, tenantToken, user, tenant, appBaseUrl, ttlSeconds },
 *     workforce?: { projectId, files, apiBaseUrl } }
 *
 * Two ways to run, one answer `{ status, detail }`:
 *  - WITH `workforce` (the session's app declares agents, WC-G019): the installed runtime boots HERE — its own launcher
 *    page over the run's project files, a headless Chromium, `createWorkforceRuntime` in the page (`workforceRun.mjs`) —
 *    and the API is only the model relay. `POST /workforce/call` reaches that live workforce (the cloud
 *    `runtime.workforce_*` tools, proxied by SessionContainerDO). Nothing loads the production board.
 *  - WITHOUT it: a headless Chromium loads the board (`/create/<id>?play=scheduled&run=<runId>`) signed in with the
 *    run-scoped session (written for the app origin only) and the board runs its Play.
 * Either way the page reports by setting `window.__BF_SCHEDULED_RUN__ = { status: 'succeeded' | 'failed', detail? }`;
 * the server answers and EXITS, so the container stops and ManagedContainerDO records its minutes. The run's ceiling
 * (`maxRunMs`) is enforced here too.
 *
 * The session tokens are NEVER logged: only the run id and outcome are.
 */
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { runBodyProblem, sessionStorageState, workforceBodyProblem } from './sessionState.mjs';
import { pollForResult } from './runResult.mjs';
import { createWorkforceChannel } from './workforceChannel.mjs';
import { runWorkforceSession } from './workforceRun.mjs';

const PORT = Number(process.env.PORT || 8080);
const DEFAULT_MAX_RUN_MS = 15 * 60_000;

const channel = createWorkforceChannel();

async function runBoardSession(body) {
  const maxRunMs = Number.isFinite(body.maxRunMs) && body.maxRunMs > 0 ? body.maxRunMs : DEFAULT_MAX_RUN_MS;
  const deadline = Date.now() + maxRunMs;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ storageState: sessionStorageState(body.session) });
    const page = await context.newPage();
    await page.goto(body.sessionUrl, { waitUntil: 'domcontentloaded', timeout: Math.min(60_000, maxRunMs) });
    return await pollForResult(page, deadline, { ceilingDetail: 'the run passed its ceiling before the board reported' });
  } finally {
    await browser.close().catch(() => {});
  }
}

let running = false;

const readBody = (req) => new Promise((resolve) => {
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => resolve(raw));
});

const server = createServer((req, res) => {
  const reply = (status, payload) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  };
  if (req.method === 'GET' && req.url === '/health') return reply(200, { ok: true });
  if (req.method === 'POST' && req.url === '/workforce/call') {
    // Not gated on `running`: it is the question ABOUT the run in progress.
    readBody(req).then((raw) => channel.answer(raw)).then(({ status, payload }) => reply(status, payload));
    return;
  }
  if (req.method !== 'POST' || req.url !== '/run') return reply(404, { error: 'not found' });
  if (running) return reply(409, { status: 'failed', detail: 'a run is already in progress' });
  running = true;
  readBody(req).then(async (raw) => {
    let body = null;
    try { body = JSON.parse(raw); } catch { /* answered below */ }
    const problem = runBodyProblem(body) ?? (body?.workforce ? workforceBodyProblem(body) : null);
    if (problem) {
      reply(400, { status: 'failed', detail: problem });
      return exitSoon();
    }
    console.log(`[session-runner] run ${body.runId} started${body.workforce ? ' (workforce in the container)' : ''}`);
    let outcome;
    try {
      outcome = body.workforce ? await runWorkforceSession(body, channel) : await runBoardSession(body);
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

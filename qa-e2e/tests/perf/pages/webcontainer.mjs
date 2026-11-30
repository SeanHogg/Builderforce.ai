/**
 * Harness page: boots the REAL Builderforce WebContainers runtime (`startPreviewRuntime`,
 * the call `frontend/src/lib/browserRuntime/previewRuntime.ts` makes) against the preview
 * relay, and measures start-up and a Next.js dev server's first page.
 * Exposes `window.perfWebContainer` (contract: tests/perf/lib/pageApi.ts).
 *
 * The relay is the one the app uses (BF_PERF_RELAY_URL); the preview is therefore served
 * from the relay's origin, as in production, and `npm install` reaches the package CDN.
 */
import { startPreviewRuntime } from '@seanhogg/builderforce-webcontainers';

const READY_MARKER = 'bf-perf-ready';
const READY_TIMEOUT_MS = 60_000;
const INSTALL_TIMEOUT_MS = 10 * 60_000;
const FIRST_PAGE_TIMEOUT_MS = 5 * 60_000;

const STATIC_PROJECT = {
  'index.html': `<!doctype html><html><head><title>perf</title></head><body><h1>perf</h1><script>console.log('${READY_MARKER}')</script></body></html>`,
};

/** The smallest Next.js app (pages router, no JSX so no extra transform is in the measurement). */
const NEXT_PROJECT = {
  'package.json': JSON.stringify({
    name: 'perf-next',
    private: true,
    scripts: { dev: 'next dev' },
    dependencies: { next: '14.2.15', react: '18.3.1', 'react-dom': '18.3.1' },
  }),
  pages: {
    // CommonJS, not `import ... from 'react'`: the module server rewrites a bare import even inside a string
    // (to a /@fs/ URL), which Next cannot resolve and answers 500.
    'index.js': "const React = require('react');\nmodule.exports = function Home() { return React.createElement('h1', null, 'perf'); };\n",
  },
};

const randomId = () => `perf${Math.random().toString(36).slice(2, 10)}`;

const withTimeout = (promise, ms, what) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`${what} did not finish within ${ms} ms`)), ms)),
]);

async function boot(relayUrl, warmWorker) {
  const start = performance.now();
  const runtime = await startPreviewRuntime({ relayUrl, id: randomId(), attribution: false, node: { warmWorker } });
  return { runtime, bootMs: performance.now() - start };
}

async function coldStart({ relayUrl }) {
  const t0 = performance.now();
  const { runtime, bootMs } = await boot(relayUrl, true);
  const ready = new Promise((resolve) => {
    const stop = runtime.onPreviewConsole((message) => {
      if (String(message.text).includes(READY_MARKER)) { stop(); resolve(); }
    });
  });
  runtime.writeTree(STATIC_PROJECT);
  const frame = document.createElement('iframe');
  frame.src = runtime.url;
  document.body.append(frame);
  await withTimeout(ready, READY_TIMEOUT_MS, 'the preview');
  return { bootMs, readyMs: performance.now() - t0 };
}

async function nextFirstPage({ relayUrl, warmWorker }) {
  const { runtime, bootMs } = await boot(relayUrl, warmWorker);
  runtime.writeTree(NEXT_PROJECT);

  const installStart = performance.now();
  const install = runtime.run('npm', ['install']);
  const installCode = await withTimeout(install.wait(), INSTALL_TIMEOUT_MS, 'npm install');
  if (installCode !== 0) throw new Error(`npm install exited ${installCode}`);
  const installMs = performance.now() - installStart;

  const listening = new Promise((resolve) => {
    const stop = runtime.onServerListening((server) => { stop(); resolve(server); });
  });
  const devStart = performance.now();
  const dev = runtime.run('npm', ['run', 'dev']);
  (async()=>{const r=dev.combinedOutput.getReader();for(;;){const {value,done}=await r.read();if(done)return;console.log('DEVOUT '+value);}})();
  const server = await withTimeout(listening, FIRST_PAGE_TIMEOUT_MS, 'next dev listening');

  // The first page: poll the dev server from inside the runtime until it answers 200 (Next compiles on first request).
  const deadline = devStart + FIRST_PAGE_TIMEOUT_MS;
  let status = 0;
  while (performance.now() < deadline) {
    const response = await runtime.request(server.port, { url: '/' });
    status = response?.status ?? 0;
    if (status && status!==200) console.log('RESP '+status+' '+new TextDecoder().decode(response.body).slice(0,1500));
    if (status === 200) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const firstPageMs = performance.now() - devStart;
  dev.kill();
  if (status !== 200) throw new Error(`next dev answered ${status || 'nothing'} for / within ${FIRST_PAGE_TIMEOUT_MS} ms`);
  return { bootMs, installMs, firstPageMs, status };
}

async function dbgStatic({ relayUrl }) {
  const { runtime } = await boot(relayUrl, true);
  runtime.writeTree(STATIC_PROJECT);
  const t = performance.now();
  const r = await Promise.race([runtime.server.handle('/', ''), new Promise((res) => setTimeout(() => res('TIMEOUT'), 20000))]);
  return { ms: performance.now() - t, r: r === 'TIMEOUT' ? r : { status: r.status, headers: r.headers, body: String(r.body).slice(0, 300) }, url: runtime.url, root: runtime.root, profile: runtime.profile() };
}
async function dbgBoot({ relayUrl }) {
  const { runtime } = await boot(relayUrl, true);
  runtime.writeTree(STATIC_PROJECT);
  const frame = document.createElement('iframe');
  frame.src = runtime.url;
  document.body.append(frame);
  window.__rt = runtime;
  return { runtime: 'ok', url: runtime.url };
}
window.perfWebContainer = { coldStart, nextFirstPage, dbgStatic, dbgBoot };
window.perfReady = true;

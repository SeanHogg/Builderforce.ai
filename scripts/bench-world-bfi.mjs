/** Offline BFI browser probe. See docs/bench/world-bfi-local.md for prerequisites and interpretation. */
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { cpus, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const wc = resolve(repo, '../builderforce-webcontainers');
const { chromium } = createRequire(join(wc, 'package.json'))('@playwright/test');
const bfi = join(repo, 'packages/bfi-web');
const version = JSON.parse(readFileSync(join(bfi, 'SOURCE.json'), 'utf8'));
const models = { bonsai: 'Bonsai-1.7B-Q1_0.gguf', qwen: 'Qwen3-1.7B-Q4_K_M.gguf' };
const prompt = 'Change the selected button color from red to blue. Reply only with a JSON object with one key "color".';
const log = record => console.log(JSON.stringify(record));

function serverFor(model, filename) {
  const files = new Map([
    ['/harness.js', join(wc, 'validation/.build/harness.js')],
    ['/esbuild.wasm', join(wc, 'packages/browser/node_modules/esbuild-wasm/esbuild.wasm')],
    ['/__bfwc/process-worker.js', join(wc, 'packages/browser/dist/process-worker.js')],
    ['/__bfwc/sw.js', join(wc, 'packages/browser/dist/sw.js')],
    ['/probe.mjs', join(repo, 'scripts/bench-world-bfi-worker.mjs')],
    ['/' + model, filename],
  ]);
  for (const name of Object.keys(version.files)) files.set('/' + name, join(bfi, name));
  return createServer((req, res) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Service-Worker-Allowed', '/');
    if (req.url === '/') {
      res.setHeader('Content-Type', 'text/html');
      return res.end('<script>window.__BF={isolated:true}</script><script type="module" src="/harness.js"></script>');
    }
    const file = files.get(req.url.split('?')[0]);
    if (!file) return res.writeHead(404).end();
    const type = file.endsWith('.wasm') ? 'application/wasm' : file.endsWith('.gguf') ? 'application/octet-stream' : 'text/javascript';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': statSync(file).size });
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

async function runProbe(page, config) {
  return page.evaluate(async options => {
    const worker = new Worker('/probe.mjs', { type: 'module' });
    const outputs = [];
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('BFI worker timeout')), 900_000);
        worker.onmessage = ({ data }) => {
          window.record(data);
          if (data.event === 'completion') outputs.push(data);
          if (data.event === 'failed') reject(new Error(data.error));
          if (data.event === 'done') {
            clearTimeout(timeout);
            resolve();
          }
        };
        worker.onerror = event => reject(new Error(event.message));
        worker.postMessage(options);
      });
    } finally {
      worker.terminate();
    }
    // The result stays data. No generated program is executed.
    bf.rts.world.writeTree({ 'answers.json': JSON.stringify(outputs) });
    return bf.run('world', 'node', ['verify.cjs']);
  }, config);
}

const verifier = `
const answers = JSON.parse(require('node:fs').readFileSync('answers.json', 'utf8'));
const valid = text => {
  try {
    const patch = JSON.parse(text);
    return Object.keys(patch).length === 1 && patch.color === 'blue';
  } catch { return false; }
};
const results = answers.map(({ output, finish }) => ({
  strict: finish === 'stop' && valid(output),
  emptyThinkRemoved: finish === 'stop' && valid(String(output).replace(/^\\s*<think>\\s*<\\/think>\\s*/, '')),
}));
console.log(JSON.stringify(results));
if (!results.every(row => row.strict)) process.exit(1);
`;

async function main() {
  const [model = 'bonsai', backend = 'cpu', count = '1', repeats = '2'] = process.argv.slice(2);
  const threads = Number(count), rounds = Number(repeats);
  if (!Object.hasOwn(models, model) || !['cpu', 'webgpu'].includes(backend) ||
      ![1, 2, 4, 8].includes(threads) || !Number.isSafeInteger(rounds) || rounds < 1) {
    throw new Error('Expected [bonsai|qwen] [cpu|webgpu] [1|2|4|8] [rounds]');
  }
  const filename = join(homedir(), '.builderforce/models', models[model]);
  const sha = createHash('sha256');
  for await (const chunk of createReadStream(filename)) sha.update(chunk);
  const server = serverFor(model, filename);
  const channel = backend === 'webgpu' ? 'chromium' : undefined;
  const browser = await chromium.launch({ channel, headless: true, args: ['--disable-background-networking'] });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage();
    await page.route(/^https?:/, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    page.on('requestfailed', req => log({ event: 'blocked', url: req.url().slice(0, 95) }));
    await page.exposeFunction('record', log);
    await page.goto(origin);
    const device = await page.evaluate(async verify => {
      const transformer = await bf.web.createEsbuildWasmTransformer({ wasmURL: '/esbuild.wasm' });
      const profile = await bf.boot('world', { transformer, files: { 'index.html': '<button>Test</button>', 'verify.cjs': verify } });
      if (!profile.supported) throw new Error(profile.reason);
      const adapter = await navigator.gpu?.requestAdapter();
      const gpu = adapter ? { vendor: adapter.info.vendor, architecture: adapter.info.architecture,
        fallback: adapter.info.isFallbackAdapter } : null;
      return { crossOriginIsolated, gpu, webContainers: profile.supported };
    }, verifier);
    const config = { model, backend, threads, rounds, prompt: prompt + (model === 'qwen' ? ' /no_think' : '') };
    log({ event: 'start', ...config, device, chromium: browser.version(), cpu: cpus()[0].model,
      channel: channel ?? 'headless-shell', bfi: version.version, sha256: sha.digest('hex'), bytes: statSync(filename).size });
    if (backend === 'webgpu' && (!device.gpu || device.gpu.fallback)) throw new Error('Hardware WebGPU unavailable');
    const check = await runProbe(page, config);
    log({ event: 'verification', ...check });
    if (check.code !== 0 || check.timedOut) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

await main();

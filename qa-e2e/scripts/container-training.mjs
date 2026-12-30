/** Browser acceptance with the actual bundled worker and its production policy. */
import { EvermindModelPackage } from '../../frontend/node_modules/@seanhogg/builderforce-memory-engine/dist/index.js';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { prepareSynapseTraining } from './synapse-training.mjs';
import { securityHeaderRules } from '../../frontend/scripts/securityHeaders.cjs';

const synapse = process.argv.includes('--synapse');

async function prepareWebTraining(page, bridge) {
  const asset = '/workers/model-training.js';
  const worker = readFileSync(new URL('../../frontend/public' + asset, import.meta.url));
  const rule = securityHeaderRules({ isDev: false }).find(r => r.source === asset);
  assert(rule);
  const server = createServer((req, res) => {
    if (bridge) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
      if (req.url === '/bridge.js') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(bridge);
    }
    if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Worker acceptance</title>');
    if (req.url !== asset) return res.writeHead(404).end();
    for (const { key, value } of rule.headers) res.setHeader(key, value);
    res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(worker);
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    await page.goto('http://127.0.0.1:' + server.address().port);
    return { asset, wrapper: null, close: () => server.close() };
  } catch (error) {
    server.close();
    throw error;
  }
}

// Exercise the same owner bridge that the web and editor pages use. Resolve
// its source-only contract directly so this fixture needs no React UI.
async function checkIsolatedTraining() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const { outputFiles } = await build({
    absWorkingDir: root, entryPoints: ['frontend/src/lib/modelStudio/containerTraining.ts'],
    alias: { '@builderforce/model-studio': './packages/model-studio/src/engine/containerTypes.ts' },
    bundle: true, write: false, format: 'esm', platform: 'browser', tsconfigRaw: {},
  });
  // The flag asks Chromium to collect now. The memory reading still comes
  // from the browser. Neither the flag nor the isolation headers ship.
  const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--enable-blink-features=MeasureMemory,ForceEagerMeasureMemory'],
  });
  let target;
  try {
    const page = await browser.newPage();
    target = await prepareWebTraining(page, outputFiles[0].contents);
    const result = await page.evaluate(async () => {
      if (!crossOriginIsolated || typeof performance.measureUserAgentSpecificMemory !== 'function') {
        throw Error('Isolated Chromium has no memory measurement API');
      }
      const { runContainerTraining } = await import('/bridge.js');
      // Exercise a sustained run so an asynchronous measurement can finish
      // before the real worker returns. Training itself never awaits the probe.
      const train = Array.from({ length: 96 }, (_, i) => ({ instruction: 'Deploy ' + i, output: 'use blue' }));
      const held = { instruction: 'Deploy a new service', output: 'use blue' };
      const { report } = await runContainerTraining({ train, eval: [held], epochs: 4 }, undefined,
        AbortSignal.timeout(120_000));
      if (report.sampledPeakAgentBytes === undefined) {
        // Diagnose browser availability separately. Never substitute this
        // post-run reading for a missing measurement during training.
        const diagnostic = await Promise.race([
          performance.measureUserAgentSpecificMemory().then(m => m.bytes + ' bytes', e => e.name),
          new Promise(resolve => setTimeout(() => resolve('timed out'), 30_000)),
        ]);
        throw Error('No sample during ' + report.training.wallMs + ' ms training. Independent probe ' + diagnostic);
      }
      return { sample: report.sampledPeakAgentBytes, steps: report.training.steps,
        peaks: [report.baseline, report.retrieval, report.candidate].map(arm => arm.peakBytes) };
    });
    assert(result.steps > 0);
    assert(Number.isSafeInteger(result.sample) && result.sample > 0, 'expected a whole-agent memory reading during training');
    assert(result.peaks.every(value => value === undefined), 'the owner reading must never qualify a model for promotion');
    console.log('Isolated training sampledPeakAgentBytes', result.sample);
  } finally {
    target?.close();
    await browser.close();
  }
}

const browser = await chromium.launch();
let target;
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error(e.message));
  page.on('console', msg => console.log(msg.text().slice(0, 200)));
  target = await (synapse ? prepareSynapseTraining(page) : prepareWebTraining(page));
  const result = await page.evaluate(async ({ asset, wrapper }) => {
    const create = wrapper ? (await import(wrapper)).resourceModuleWorker : url => new Worker(url);
    const train = [
      { instruction: 'Deploy alpha', output: 'use blue' },
      { instruction: 'Deploy beta', output: 'use green' },
      { instruction: 'Deploy gamma', output: 'use yellow' },
    ];
    async function run(base, overlap = false) {
      const local = create(asset, 'model-studio-container');
      let timer;
      try {
        const held = overlap ? train[0] : { instruction: 'Deploy', input: 'alpha again', output: 'blue' };
        return await new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(Error('training timeout')), 120000);
          local.onerror = event => reject(Error(event.message));
          local.onmessage = event => resolve(event.data);
          local.postMessage({ request: { train, eval: [held], epochs: 1 }, base });
        });
      } finally {
        clearTimeout(timer);
        local.terminate();
      }
    }
    const first = await run();
    if (first.type !== 'result') throw Error('WebContainer training failed');
    const { report, model, base, adapter } = first.result;
    const next = await run(model);
    const denied = await run(undefined, true);
    return { report, bytes: [base, model, adapter].map(b => b.byteLength), packages: [base, model].map(bytes => [...new Uint8Array(bytes)]),
      imported: next.result?.report.baseKind, denied: denied.type };
  }, { asset: target.asset, wrapper: target.wrapper });
  assert.equal(result.imported, 'imported');
  assert.equal(result.denied, 'error');
  const [initial, trained] = result.packages.map(bytes =>
    EvermindModelPackage.fromBlob(Uint8Array.from(bytes).buffer).loadLM().parameters());
  delete result.packages;
  assert(result.bytes.every(n => n > 0));
  assert.notDeepEqual(trained[0].data, initial[0].data, 'embedding weights must change');
  assert.deepEqual(trained.slice(1), initial.slice(1), 'frozen parameters must match');
  assert(result.report.training.steps > 0 && Number.isFinite(result.report.training.finalLoss));
  const sample = result.report.sampledPeakAgentBytes;
  assert(sample === undefined || (Number.isSafeInteger(sample) && sample > 0));
  for (const arm of ['baseline', 'retrieval', 'candidate']) {
    const m = result.report[arm];
    assert.equal(m.peakBytes, undefined, 'worker cannot measure per-arm high-water marks');
    assert(m.loadMs > 0 && m.tokensPerSec > 0 && m.latencyMs > 0 && m.rougeL >= 0 && m.rougeL <= 1);
  }
  console.log(JSON.stringify(result));
} finally {
  target?.close?.();
  await browser.close();
}

if (process.argv.includes('--isolated')) await checkIsolatedTraining();

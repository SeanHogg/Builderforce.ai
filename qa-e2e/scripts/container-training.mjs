/** Browser acceptance with the actual bundled worker and its production policy. */
import { EvermindModelPackage } from '../../frontend/node_modules/@seanhogg/builderforce-memory-engine/dist/index.js';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { prepareSynapseTraining } from './synapse-training.mjs';
import { securityHeaderRules } from '../../frontend/scripts/securityHeaders.cjs';

const synapse = process.argv.includes('--synapse');

async function prepareWebTraining(page) {
  const asset = '/workers/model-training.js';
  const worker = readFileSync(new URL('../../frontend/public' + asset, import.meta.url));
  const rule = securityHeaderRules({ isDev: false }).find(r => r.source === asset);
  assert(rule);
  const server = createServer((req, res) => {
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

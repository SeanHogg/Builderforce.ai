/** Exercise the packaged worker locally. Pass an installed extension's out directory and optionally --cold. */
import { Worker } from 'node:worker_threads';
import { resolve, join } from 'node:path';
import { homedir, totalmem } from 'node:os';
import { addonFileName, loadBfiNode } from '@seanhogg/bfi-node';
import { BFI_PREWARM_REF, bfiPrewarmRequest } from '@seanhogg/builderforce-brain-embedded';

const out = resolve(process.argv[2] || 'out');
const modelDir = resolve(process.env.BFI_MODELS_DIR || join(homedir(), '.builderforce', 'models'));
const model = BFI_PREWARM_REF.split('/').at(-1);
const nativePath = join(out, addonFileName());
const cold = process.argv.includes('--cold');
const startup = performance.now();
// Match hostBfi/runtime.ts. Windows needs the addon held by the parent while the worker exits.
loadBfiNode(nativePath);
const start = performance.now();
const worker = new Worker(join(out, 'bfiHostWorker.js'), {
  workerData: { nativePath, modelDir, deviceMemoryBytes: totalmem(), wasmPath: join(out, 'bfi_web_bg.wasm') },
});

async function measure(id, body, expected, t = performance.now()) {
  let text = '', chunks = 0, backend, native, finish, ttftMs, timer;
  try {
    await new Promise((done, fail) => {
      timer = setTimeout(() => fail(Error('Timeout ' + id)), 180000);
      worker.once('error', fail);
      worker.once('exit', code => fail(Error('Worker exited ' + code)));
      worker.on('message', m => {
        if (m.type === 'hostBfi.activity' && m.backend) ({ backend, native } = m);
        if (m.type === 'engineWorker.fatal') return fail(Error(m.message));
        if (m.id !== id) return;
        if (m.type === 'pageEngine.error') return fail(Error(m.code + ' ' + m.message));
        if (m.type === 'pageEngine.end') return done();
        if (m.type !== 'pageEngine.chunk') return;
        chunks++;
        const choice = m.chunk?.choices?.[0];
        if (choice?.delta?.content) {
          ttftMs ??= Math.round(performance.now() - t);
          text += choice.delta.content;
        }
        if (choice?.finish_reason) finish = choice.finish_reason;
      });
      worker.postMessage({ type: 'pageEngine.chat', id, runtime: 'bfi', body });
    });
  } finally {
    clearTimeout(timer);
    for (const event of ['message', 'error', 'exit']) worker.removeAllListeners(event);
  }
  const ms = Math.round(performance.now() - t);
  let valid = chunks === 0;
  if (expected) {
    const parsed = JSON.parse(text);
    valid = !!native && finish === 'stop' && parsed.city === expected && Object.keys(parsed).length === 1;
  }
  console.log(JSON.stringify({ id, model, ms, sinceSpawnMs: Math.round(performance.now() - start),
    ttftMs, native, backend, finish, text, valid, underFiveSeconds: expected ? ms < 5000 : undefined }));
  if (!valid) process.exitCode = 1;
}

try {
  if (!cold) await measure('hostBfi.prewarm', bfiPrewarmRequest(model, true), undefined, startup);
  for (const [index, city] of ['Paris', 'London'].entries()) {
    await measure(city, {
      model, messages: [
        { role: 'system', content: 'Return one minified JSON object. No prose or markdown. Use this shape: {"city":"..."}\nExtract the city name.' },
        { role: 'user', content: 'I live in ' + city + '.' },
      ],
      temperature: 0, max_tokens: 24, stream: true, response_format: { type: 'json_object' },
    }, city, cold && index === 0 ? startup : undefined);
  }
} finally {
  await worker.terminate();
}

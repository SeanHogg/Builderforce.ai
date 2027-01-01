/** Dedicated browser worker for the local Agent World model probe. */
const now = () => performance.now();
const elapsed = start => Math.round(now() - start);

async function complete(engine, prompt) {
  let firstContentMs = null;
  const start = now();
  const response = JSON.parse(await engine.chat(JSON.stringify({
    messages: [{ role: 'user', content: prompt }],
    stream: true, temperature: 0, max_tokens: 24,
  }), chunk => {
    if (JSON.parse(chunk).choices?.[0]?.delta?.content) firstContentMs ??= elapsed(start);
  }, new AbortController().signal));
  const choice = response.choices[0];
  return {
    ms: elapsed(start), firstContentMs, output: choice.message.content,
    finish: choice.finish_reason, usage: response.usage,
  };
}

async function benchmark({ model, threads, backend, prompt, rounds }) {
  const start = now();
  const bfi = await import(threads > 1 ? '/threads/bfi_web.js' : '/bfi_web.js');
  await bfi.default();
  if (threads > 1) await bfi.initThreadPool(threads);
  const engine = await bfi.BfiEngine.create({ backend });
  const initMs = elapsed(start);
  try {
    const loading = now();
    const file = await fetch('/' + model);
    if (!file.ok) throw new Error('Missing local model');
    const info = await engine.load(file.body, Number(file.headers.get('content-length')), () => {}, {
      kvBudgetBytes: 64 * 1024 ** 2, prefixCacheBudgetBytes: 32 * 1024 ** 2,
    });
    postMessage({ event: 'loaded', initMs, loadMs: elapsed(loading), info });
    for (let round = 0; round < rounds; round++) {
      postMessage({ event: 'completion', round, ...await complete(engine, prompt) });
    }
  } finally {
    engine.unload();
  }
}

onmessage = ({ data }) => benchmark(data).then(
  () => postMessage({ event: 'done' }),
  error => postMessage({ event: 'failed', error: String(error) }),
);

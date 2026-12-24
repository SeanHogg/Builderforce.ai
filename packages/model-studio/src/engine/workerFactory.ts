/**
 * The ONE place the browser training worker is constructed by URL (the web host's
 * `engines.trainingWorker`).
 *
 * `new Worker(new URL(…, import.meta.url))` is the form webpack, Turbopack and Vite
 * recognise and emit as a worker chunk. Webpack emits that chunk's LOADER statically,
 * whatever runtime guard surrounds the call, so a server bundle that reached it would carry
 * a browser chunk loader (`document.baseURI`) into the edge runtime and `next build` would
 * die collecting page data. Keeping the expression in this module alone lets a server build
 * swap it for `workerFactory.stub.ts` (frontend `next.config.js`) while browser bundles keep
 * the real worker. The VS Code webview does not use this: it wraps the same bundled worker
 * in its same-origin `blob:` module (`resourceModuleWorker`).
 */
export function createTrainingWorker(): Worker {
  return new Worker(new URL('./training.worker.ts', import.meta.url), { type: 'module', name: 'browser-lora-training' });
}

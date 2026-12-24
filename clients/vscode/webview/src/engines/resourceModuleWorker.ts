/**
 * A module worker for a script on the webview's RESOURCE origin. A webview page may not
 * construct a Worker from another origin's URL, so the worker is a same-origin `blob:`
 * module (the shell's `worker-src blob:`) that imports the real one — whose own imports
 * and `import.meta.url` then resolve against the resource origin, as the page's do. A
 * blob worker inherits the page's CSP, so the shell's `script-src` (the resource origin,
 * `'wasm-unsafe-eval'`) and `connect-src` govern it too.
 *
 * The ONE wrapper every webview worker goes through: `bfi` (`pageEngines.ts`) and the Model
 * Studio's browser training worker (`screens/ModelStudioScreen.tsx`).
 */
export function resourceModuleWorker(url: string, name: string): Worker {
  const absolute = new URL(url, import.meta.url).href;
  const blob = URL.createObjectURL(new Blob([`import ${JSON.stringify(absolute)};`], { type: 'text/javascript' }));
  const worker = new Worker(blob, { type: 'module', name });
  // Revoked once the worker has surely fetched it — never before its script loads.
  setTimeout(() => URL.revokeObjectURL(blob), BLOB_WORKER_REVOKE_MS);
  return worker;
}

/** How long a blob worker's wrapper URL outlives the `new Worker` that fetches it. */
export const BLOB_WORKER_REVOKE_MS = 60_000;

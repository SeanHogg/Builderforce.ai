/**
 * Server / edge stand-in for `workerFactory.ts` (aliased in by the frontend's webpack config
 * for `isServer` builds). A server has no Web Worker, and the real module's
 * `new URL(…, import.meta.url)` would emit a browser chunk loader into the server bundle.
 */
export function createTrainingWorker(): Worker {
  throw new Error('The training worker runs only in a browser.');
}

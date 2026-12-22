/**
 * THE chunk-load / stale-asset predicate (webpack AND Turbopack) — one definition, read by the
 * Brain triage (`brain-embedded/src/clientBuildStaleCause.ts`: "CLIENT BUILD OUT OF DATE") and by
 * the web app's crash recovery (`frontend/src/lib/chunkErrorRecovery.ts` delegates here), so "is
 * this a stale build?" cannot get two answers. It lives in this source-only, dependency-free
 * package because both read it from source: the crash boundary must not pull the Brain core in
 * to answer one question, and no published `dist` has to catch up first.
 *
 * Each shape is a page holding a module graph from an EARLIER build than the server now serves:
 *   - webpack: `ChunkLoadError` / `Loading chunk 466 failed` / `Loading CSS chunk 12 failed`, and the
 *     `466.undefined.js` stale-runtime signature (the runtime has no hash for that chunk id);
 *   - native ESM / workers: `Failed to fetch dynamically imported module`, `importScripts`;
 *   - Turbopack: `Failed to load chunk /_next/static/chunks/…`, and `the module factory is not
 *     available. It might have been deleted in an HMR update.`
 * Case-insensitive; an error's `name` of `ChunkLoadError` counts on its own.
 */

const CHUNK_LOAD_PATTERNS: readonly RegExp[] = [
  /Loading chunk [\w-]+ failed/i,
  /Failed to load chunk\b/i,
  /Loading CSS chunk/i,
  /ChunkLoadError/i,
  /\.undefined\.js/i,
  /importScripts|Failed to fetch dynamically imported module/i,
  /module factory is not available/i,
  /deleted in an HMR update/i,
];

/** True when a message (a string) is a chunk-load / stale-asset failure. */
export function isChunkLoadErrorMessage(message: string): boolean {
  return CHUNK_LOAD_PATTERNS.some((pattern) => pattern.test(message));
}

/** True when `err` (an Error, an `{ name, message }`, or a string) is a chunk-load / stale-asset failure. */
export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'string') return isChunkLoadErrorMessage(err);
  const name = (err as { name?: unknown }).name;
  if (name === 'ChunkLoadError') return true;
  const message = (err as { message?: unknown }).message;
  return isChunkLoadErrorMessage(typeof message === 'string' ? message : String(err));
}

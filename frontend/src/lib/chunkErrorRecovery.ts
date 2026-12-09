/**
 * Recovery for bundler chunk-load / stale-asset crashes (webpack AND Turbopack).
 *
 * Symptom A (webpack): `Loading chunk 466 failed. (missing: .../466.undefined.js)`.
 * The literal `undefined` where the content-hash belongs means the webpack runtime
 * currently in memory has NO hash-map entry for that chunk id — i.e. the loaded
 * `webpack-*.js` runtime and the page bundle requesting the chunk are from
 * DIFFERENT builds. Our cache-first service worker (public/sw.js) can serve a
 * stale runtime across a deploy, which produces exactly this skew.
 *
 * Symptom B (Turbopack): `Module [project]/…/x.ts was instantiated because it was
 * required from …, but the module factory is not available. It might have been
 * deleted in an HMR update.` Same class of failure, different runtime: the page
 * holds a module graph from an EARLIER build that still references a module the
 * current build no longer emits (typically because the file was deleted while the
 * dev server was running). The page is skewed against the server, not broken —
 * so the same purge-and-reload cure applies.
 *
 * Symptom C (Turbopack async loader): `Failed to load chunk /_next/static/chunks/
 * …js from module [project]/…`. The runtime requested a content-addressed chunk
 * that the dev server no longer has, so this is another page/server graph skew.
 *
 * The reliable cure is to drop the stale caches + service worker and hard-reload
 * onto the current build. A time-window guard prevents an infinite reload loop
 * when the reload doesn't fix it (genuinely broken deploy) — after one attempt
 * within the window we stop auto-reloading and surface a manual retry instead.
 */

import { readSession, writeSession } from './storage';
import { recordedFailure, reportRenderCrash } from './reportError';

const RELOAD_AT_KEY = 'bf-chunk-reload-at';
/** How long a just-happened auto-reload suppresses another one (loop guard). */
const RELOAD_WINDOW_MS = 30_000;
/** How long the cache/SW purge may run before the reload happens regardless. */
const PURGE_TIMEOUT_MS = 3000;

/** True when `err` is a webpack/Turbopack chunk-load / stale-asset failure. */
export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const name = (err as { name?: string }).name;
  if (name === 'ChunkLoadError') return true;
  const message = String((err as { message?: string }).message ?? err);
  return (
    /Loading chunk [\w-]+ failed/i.test(message) ||
    /Failed to load chunk\b/i.test(message) ||
    /Loading CSS chunk/i.test(message) ||
    /ChunkLoadError/i.test(message) ||
    // `NN.undefined.js` / a hashed chunk that 404'd — the stale-runtime signature.
    /\.undefined\.js/i.test(message) ||
    /importScripts|Failed to fetch dynamically imported module/i.test(message) ||
    // Turbopack: the loaded module graph references a module the current build
    // no longer emits (file deleted/moved while the page was open).
    /module factory is not available/i.test(message) ||
    /deleted in an HMR update/i.test(message)
  );
}

/**
 * True when an auto-recovery reload already fired within the loop-guard window.
 * The boundary uses this to decide "recovering" (auto-reload) vs "failed"
 * (show manual retry) without needing to clear a flag on success — the window
 * naturally lapses, so a genuinely-new chunk error minutes later still heals.
 */
export function chunkRecoveryAlreadyAttempted(): boolean {
  const at = Number(readSession(RELOAD_AT_KEY));
  return at > 0 && Date.now() - at < RELOAD_WINDOW_MS;
}

/** Purge the SW caches + registrations so the next load fetches fresh JS. */
async function purgeStaleAssets(): Promise<void> {
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch (error) {
    recordedFailure('Clearing stale browser caches', undefined)(error);
  }
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch (error) {
    recordedFailure('Unregistering a stale service worker', undefined)(error);
  }
}

/**
 * Recover from a chunk-load error: purge stale caches/SW, then hard-reload onto
 * the current build. No-ops if a reload already fired inside the loop-guard
 * window, unless `force` (a user explicitly clicking "Reload").
 */
export async function recoverFromChunkError(force = false): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!force && chunkRecoveryAlreadyAttempted()) return;
  writeSession(RELOAD_AT_KEY, String(Date.now()));
  // The purge is best effort: a stalled Cache Storage (the very thing that can cause
  // the chunk failure) must never keep the page from reloading.
  await withinBound(purgeStaleAssets(), PURGE_TIMEOUT_MS);
  window.location.reload();
}

/** Resolves when `work` settles or after `ms`, whichever comes first. */
function withinBound(work: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void work.finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * What a React boundary does with a caught error: if it is a chunk-load failure, REPORT it
 * (a self-healing crash is otherwise invisible) and start the loop-guarded recovery, and
 * answer true; if it is anything else answer false so the boundary can re-throw it to the
 * generic boundary above. Shared by `ChunkErrorBoundary` and `LoadFailureBoundary`.
 */
export function reportAndRecoverFromChunkCrash(
  error: Error,
  boundary: string,
  componentStack: string | null | undefined,
): boolean {
  if (!isChunkLoadError(error)) return false;
  reportRenderCrash(error, { boundary, componentStack: componentStack ?? null });
  void recoverFromChunkError();
  return true;
}

/**
 * Install a window-level listener that heals async chunk errors surfaced as
 * unhandled promise rejections (router prefetch, event-handler imports) — those
 * never reach a React error boundary. Returns a cleanup fn. Loop-guarded via
 * recoverFromChunkError, so at most one auto-reload per window.
 */
export function installChunkErrorRecovery(): () => void {
  if (typeof window === 'undefined') return () => {};
  const onRejection = (e: PromiseRejectionEvent) => {
    if (isChunkLoadError(e.reason)) void recoverFromChunkError();
  };
  const onError = (e: ErrorEvent) => {
    if (isChunkLoadError(e.error ?? e.message)) void recoverFromChunkError();
  };
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('error', onError);
  return () => {
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('error', onError);
  };
}

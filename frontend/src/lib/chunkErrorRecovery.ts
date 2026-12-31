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
 *
 * With NO NETWORK a chunk that was never downloaded fails in exactly the same words, and there the cure is the harm: the
 * caches and the worker are the only copy of the app. So nothing is purged, and nothing reloads by itself, unless this
 * origin answers right now (`isOriginReachable`).
 */

import { isChunkLoadError } from '@builderforce/diagnostics-report';
import { readSession, removeSession, writeSession } from './storage';
import { recordedFailure, reportRenderCrash } from './reportError';
import { APP_BUILD_ID, APP_VERSION } from './buildVersion';
import { isOriginReachable } from './originReachability';

const RELOAD_AT_KEY = 'bf-chunk-reload-at';
/**
 * Per-incident guard: `bf-chunk-reload:<chunk URL | build>` is written BEFORE the one auto-reload for that incident, so
 * the same missing chunk (or, with no URL, the same build) can never reload the tab twice in a session — however much
 * time passes. A second hit shows the "new version" notice instead ({@link onNewVersionNotice}).
 */
const RELOAD_GUARD_PREFIX = 'bf-chunk-reload:';
/** How long a just-happened auto-reload suppresses another one (loop guard). */
const RELOAD_WINDOW_MS = 30_000;
/** How long the cache/SW purge may run before the reload happens regardless. */
const PURGE_TIMEOUT_MS = 3000;

/**
 * True when `err` is a webpack/Turbopack chunk-load / stale-asset failure. THE predicate lives in
 * `@builderforce/diagnostics-report` (source-only, so this boundary pulls in nothing heavy), where the
 * Brain triage's "CLIENT BUILD OUT OF DATE" cause reads it too — the crash recovery and the
 * diagnostics report can never disagree about what a stale build looks like.
 */
export { isChunkLoadError };

/**
 * True when an auto-recovery reload already fired within the loop-guard window.
 * The boundary uses this to decide "recovering" (auto-reload) vs "failed"
 * (show manual retry) without needing to clear a flag on success — the window
 * naturally lapses, so a genuinely-new chunk error minutes later still heals.
 */
export function chunkRecoveryAlreadyAttempted(err?: unknown): boolean {
  const at = Number(readSession(RELOAD_AT_KEY));
  if (at > 0 && Date.now() - at < RELOAD_WINDOW_MS) return true;
  // Given the error: its incident's one auto-reload is spent too, however long ago (see RELOAD_GUARD_PREFIX).
  return err !== undefined && readSession(RELOAD_GUARD_PREFIX + chunkErrorKey(err)) !== null;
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

/** A chunk URL in a bundler's message: `https://…/_next/static/chunks/53615.90a1a127762d241f.js`, or a bare `/_next/static/…` path. */
const CHUNK_URL = /(?:https?:\/\/[^\s()'"]+|\/_next\/static\/[^\s()'"]+)\.(?:m?js|css)\b/i;

/**
 * What identifies one chunk-load incident, for the reload guard: the failing chunk's URL when the message names one,
 * else this build (`build:<id|version>`) — so the guard holds for the incident, never for "any chunk error ever".
 */
export function chunkErrorKey(err: unknown): string {
  const message = err == null ? '' : String((err as { message?: string }).message ?? err);
  const url = CHUNK_URL.exec(message)?.[0];
  return url ?? `build:${APP_BUILD_ID ?? APP_VERSION}`;
}

type NoticeListener = () => void;
const noticeListeners = new Set<NoticeListener>();
let noticeRaised = false;
/** The purge and reload under way, from just before the purge until `location.reload()` is called (see {@link recoverFromChunkError}). */
let reloadInFlight: Promise<ChunkRecoveryOutcome> | null = null;
/** A person asked for the reload under way: unsaved work no longer holds it. */
let reloadForced = false;

/** Announce "a new version is available — reload to continue": the root notice ({@link ChunkErrorRecovery}) shows it. */
export function raiseNewVersionNotice(): void {
  noticeRaised = true;
  noticeListeners.forEach((listener) => listener());
}

/** Subscribe to the new-version notice; told at once when it was already raised. Returns the unsubscribe. */
export function onNewVersionNotice(listener: NoticeListener): () => void {
  noticeListeners.add(listener);
  if (noticeRaised) listener();
  return () => { noticeListeners.delete(listener); };
}

const reloadHolds = new Set<() => boolean>();

/**
 * Hold the AUTOMATIC reload while `unsaved()` answers true (a board whose latest edit is not yet saved, a save in
 * flight): the recovery raises the "new version" notice instead, so the person reloads when their work is safe. Their own
 * Reload click is never held. Returns the release.
 */
export function holdChunkReloadWhile(unsaved: () => boolean): () => void {
  reloadHolds.add(unsaved);
  return () => { reloadHolds.delete(unsaved); };
}

/** True when some surface has work a reload would lose. A hold that throws holds (losing work is the worse mistake). */
function reloadHeld(): boolean {
  for (const unsaved of reloadHolds) {
    try {
      if (unsaved()) return true;
    } catch (error) {
      recordedFailure('Checking for unsaved work before a chunk-recovery reload', undefined)(error);
      return true;
    }
  }
  return false;
}

/**
 * What a recovery did: reloaded the tab, raised the notice instead, left everything as it is because this origin cannot
 * be reached (`offline`), left the decision to a caller that may not reload because it can be (`reachable`), or did
 * nothing (no window).
 */
export type ChunkRecoveryOutcome = 'reloading' | 'notice' | 'offline' | 'reachable' | 'none';

/**
 * Recover from a chunk-load error: purge stale caches/SW, then hard-reload onto the current build — ONCE per incident.
 * The incident's guard (`bf-chunk-reload:<chunk URL | build>`, sessionStorage) is written BEFORE the reload, so it can
 * never loop: when that guard is already spent, a reload fired inside the time window, or the guard cannot be written
 * (no sessionStorage), it raises the non-blocking "new version available" notice instead. `force` (a person clicking
 * "Reload") always reloads. Nothing else is persisted.
 *
 * When this origin cannot be reached the failure is handed to the reporter (best effort: reports are not queued, so one
 * made with no network is lost) and nothing is touched: no purge, no automatic reload, no
 * notice (no new version is known), and neither the incident's guard nor the time window is spent, so the same chunk
 * still recovers once the network is back. A forced reload then reloads from the offline copy, without the purge.
 *
 * `mayReload: false` is a failure the page works without: it never spends the incident's reload, and with the origin
 * reachable it ends in `reachable`, so the caller tries again or raises the notice.
 */
export async function recoverFromChunkError(force = false, error?: unknown, mayReload = true): Promise<ChunkRecoveryOutcome> {
  if (typeof window === 'undefined') return 'none';
  // A reload is already on its way (the purge is running): a second failing chunk of the same stale build is part of
  // the same reload, not a reason to raise the notice over the page that is about to go.
  if (reloadInFlight) return joinReload(reloadInFlight, force);
  const guard = RELOAD_GUARD_PREFIX + chunkErrorKey(error);
  // Claimed at once; given back when this incident does not reload after all, or the page is left before the probe answers.
  let claimed = !force && mayReload && !chunkRecoveryAlreadyAttempted(error ?? null) && writeSession(guard, String(Date.now()));
  const release = () => {
    if (claimed) removeSession(guard);
    claimed = false;
  };
  let left = false;
  const onPageHide = () => {
    left ||= claimed;
    release();
  };
  window.addEventListener('pagehide', onPageHide);
  const reachable = await isOriginReachable();
  window.removeEventListener('pagehide', onPageHide);
  // Left and restored from the back/forward cache: the one reload was given back, never spent, so claim it again.
  if (left && !chunkRecoveryAlreadyAttempted(error ?? null)) claimed = writeSession(guard, String(Date.now()));
  // A sibling failure that shared the probe has started the reload meanwhile: this one did not spend its own.
  if (reloadInFlight) {
    release();
    return joinReload(reloadInFlight, force);
  }
  if (!reachable) {
    release();
    recordedFailure('Loading part of the app while its origin is unreachable', undefined)(error ?? 'reload requested');
    if (!force) return 'offline';
    window.location.reload();
    return 'reloading';
  }
  if (!mayReload) return 'reachable';
  // Unsaved work is read after the probe (it may have appeared meanwhile), and a held reload does not spend the guard.
  if (!force && (!claimed || reloadHeld())) {
    release();
    raiseNewVersionNotice();
    return 'notice';
  }
  reloadForced = force;
  // Held across the purge (the window in which sibling chunk errors arrive); the navigation itself takes over after.
  reloadInFlight = purgeAndReload(release).finally(() => { reloadInFlight = null; });
  return reloadInFlight;
}

async function purgeAndReload(release: () => void): Promise<ChunkRecoveryOutcome> {
  // The purge is best effort: a stalled Cache Storage (the very thing that can cause
  // the chunk failure) must never keep the page from reloading.
  await withinBound(purgeStaleAssets(), PURGE_TIMEOUT_MS);
  // An edit made during the purge holds the reload too. The caches and the worker are already gone by now: the open
  // page runs on from memory, and there is no offline copy until a later load registers the worker again.
  if (!reloadForced && reloadHeld()) {
    release();
    raiseNewVersionNotice();
    return 'notice';
  }
  writeSession(RELOAD_AT_KEY, String(Date.now()));
  window.location.reload();
  return 'reloading';
}

/** A call that finds a reload under way: a sibling failure is told so at once, a person's Reload makes sure it happens. */
function joinReload(underWay: Promise<ChunkRecoveryOutcome>, force: boolean): Promise<ChunkRecoveryOutcome> | 'reloading' {
  if (!force) return 'reloading';
  reloadForced = true;
  return underWay;
}

/**
 * For a surface that shows what a recovery did: a sibling's `reloading` is only a promise while the purge runs (unsaved
 * work can still hold it), so this waits for how it ended.
 */
export async function settledRecovery(outcome: ChunkRecoveryOutcome): Promise<ChunkRecoveryOutcome> {
  return outcome === 'reloading' && reloadInFlight ? reloadInFlight : outcome;
}

/**
 * For a catch that swallows its error (a Brain turn's failure path, which never reaches the window listeners): when it
 * is a chunk-load failure, start the guarded recovery (which leaves the app alone while offline) and answer true. The
 * caller still records the failure as it does.
 */
export function recoverIfChunkLoadError(error: unknown): boolean {
  if (!isChunkLoadError(error)) return false;
  void recoverFromChunkError(false, error);
  return true;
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
 * generic boundary above. `onOutcome` hears what the recovery did, so the boundary shows
 * that instead of guessing. `mayReload` is {@link recoverFromChunkError}'s.
 */
export function reportAndRecoverFromChunkCrash(
  error: Error,
  boundary: string,
  componentStack: string | null | undefined,
  onOutcome?: (outcome: ChunkRecoveryOutcome) => void,
  mayReload = true,
): boolean {
  if (!isChunkLoadError(error)) return false;
  reportRenderCrash(error, { boundary, componentStack: componentStack ?? null });
  void recoverFromChunkError(false, error, mayReload).then(settledRecovery).then(onOutcome);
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
    recoverIfChunkLoadError(e.reason);
  };
  const onError = (e: ErrorEvent) => {
    recoverIfChunkLoadError(e.error ?? e.message);
  };
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('error', onError);
  return () => {
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('error', onError);
  };
}

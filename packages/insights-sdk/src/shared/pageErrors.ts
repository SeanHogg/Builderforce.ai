/**
 * ONE `error` + ONE `unhandledrejection` listener per window, however many
 * modules want page errors. The error client and the replay recorder each used
 * to register their own pair and parse the events differently; both now
 * subscribe here and receive the same normalized shape.
 *
 * Ref-counted: the first subscriber installs the pair, the last one out removes
 * it. `pagehide` is NOT handled here — each module flushes its own queue.
 */

export interface PageError {
  /** Human message: the event's message, or the reason's message / string / JSON. */
  message: string;
  /** The Error's stack when there is one. */
  stack?: string;
  /** What to report: the thrown value, the rejection reason, or a synthesized Error. */
  error: unknown;
  /** Script URL for a window `error` event. */
  filename?: string;
}

export type PageErrorHandler = (error: PageError) => void;

interface Hub {
  /** Shape version, so a future bundle can recognise (or refuse) a hub an older bundle left. */
  version: 1;
  handlers: Set<PageErrorHandler>;
  remove: () => void;
}

/**
 * Where the hub lives. Each built bundle (errors, replay, the CDN recorder) carries its
 * own copy of this module, so a module-scope map would give every bundle its own hub and
 * its own listener pair. The window is the one thing they share; the WeakMap is only the
 * fallback for a window object that cannot take the property.
 */
const HUB_KEY = Symbol.for('builderforce.insights.pageErrors');
const HUB_VERSION = 1;
const fallbackHubs = new WeakMap<object, Hub>();

function getHub(win: Window): Hub | undefined {
  const shared = (win as unknown as Record<symbol, Hub | undefined>)[HUB_KEY];
  if (shared && shared.version === HUB_VERSION) return shared;
  return fallbackHubs.get(win);
}

function setHub(win: Window, hub: Hub | undefined): void {
  if (hub === undefined) {
    fallbackHubs.delete(win);
    try {
      delete (win as unknown as Record<symbol, Hub | undefined>)[HUB_KEY];
    } catch {
      /* non-configurable: nothing to clear */
    }
    return;
  }
  if (Object.isExtensible(win)) {
    try {
      Object.defineProperty(win, HUB_KEY, { value: hub, configurable: true, enumerable: false, writable: true });
      return;
    } catch {
      /* fall through to the per-module map */
    }
  }
  fallbackHubs.set(win, hub);
}

function reasonText(reason: unknown): { message: string; stack?: string } {
  if (reason instanceof Error) return { message: reason.message || reason.name, stack: reason.stack };
  if (typeof reason === 'string') return { message: reason };
  try {
    return { message: JSON.stringify(reason) ?? String(reason) };
  } catch {
    return { message: String(reason) };
  }
}

/** Normalize a window `error` event. */
export function fromErrorEvent(ev: ErrorEvent): PageError {
  const err = ev.error instanceof Error ? ev.error : null;
  return {
    message: ev.message || (err ? err.message : 'Error'),
    stack: err?.stack,
    error: ev.error ?? new Error(ev.message),
    filename: ev.filename || undefined,
  };
}

/** Normalize an `unhandledrejection` event. */
export function fromRejectionEvent(ev: PromiseRejectionEvent): PageError {
  const { message, stack } = reasonText(ev.reason);
  return { message, stack, error: ev.reason ?? new Error('Unhandled promise rejection') };
}

function install(target: Window): Hub {
  const handlers = new Set<PageErrorHandler>();
  const dispatch = (error: PageError): void => {
    for (const handler of [...handlers]) {
      try {
        handler(error);
      } catch (failure) {
        // One subscriber failing must not starve the others — and must not throw back
        // into the page's own error path, which would re-enter this listener.
        if (typeof console !== 'undefined') console.warn('builderforce-insights: page-error subscriber failed', failure);
      }
    }
  };
  const onError = (ev: ErrorEvent): void => dispatch(fromErrorEvent(ev));
  const onRejection = (ev: PromiseRejectionEvent): void => dispatch(fromRejectionEvent(ev));
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return {
    version: HUB_VERSION,
    handlers,
    remove: () => {
      target.removeEventListener('error', onError);
      target.removeEventListener('unhandledrejection', onRejection);
    },
  };
}

/** Subscribe to page errors; returns the unsubscribe. A no-op outside a browser. */
export function subscribePageErrors(handler: PageErrorHandler, target?: Window): () => void {
  const win = target ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win) return () => {};
  let hub = getHub(win);
  if (!hub) {
    hub = install(win);
    setHub(win, hub);
  }
  const mine = hub;
  mine.handlers.add(handler);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    mine.handlers.delete(handler);
    if (mine.handlers.size === 0) {
      mine.remove();
      if (getHub(win) === mine) setHub(win, undefined);
    }
  };
}

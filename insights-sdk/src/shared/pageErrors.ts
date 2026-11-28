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
  handlers: Set<PageErrorHandler>;
  remove: () => void;
}

const hubs = new WeakMap<object, Hub>();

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
  let hub = hubs.get(win);
  if (!hub) {
    hub = install(win);
    hubs.set(win, hub);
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
      if (hubs.get(win) === mine) hubs.delete(win);
    }
  };
}

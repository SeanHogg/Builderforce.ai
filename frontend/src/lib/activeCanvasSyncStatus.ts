/**
 * "Is the canvas on screen saved somewhere else too" — reported by the canvas,
 * read by the session rail.
 *
 * The two are siblings under the app shell, not parent and child (`SessionList`
 * mounts in `Sidebar`, the canvas mounts as page content), so there is no prop
 * path between them. This is a notification store in the same shape as
 * `workspaceFileEvents.ts`: the browser tab holds at most one live canvas, so
 * the only state worth keeping is that one pair, not a history of past values.
 */

export type CanvasSyncState = 'connecting' | 'online' | 'reconnecting' | 'offline';

interface ActiveCanvasSync {
  sessionId: string;
  state: CanvasSyncState;
}

type Listener = () => void;

let current: ActiveCanvasSync | null = null;
const listeners = new Set<Listener>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** The canvas on screen reports its connection. `undefined` when it has none to report (a local-only board). */
export function setActiveCanvasSync(sessionId: string, state: CanvasSyncState | undefined): void {
  const next = state ? { sessionId, state } : null;
  if (current?.sessionId === next?.sessionId && current?.state === next?.state) return;
  current = next;
  notify();
}

/** Clear on unmount so a closed canvas cannot leave a stale status behind for the next one. */
export function clearActiveCanvasSync(sessionId: string): void {
  if (current?.sessionId !== sessionId) return;
  current = null;
  notify();
}

/** The reported state for `sessionId`, or `undefined` when it is not the live canvas. */
export function getActiveCanvasSync(sessionId: string | null): CanvasSyncState | undefined {
  return current && current.sessionId === sessionId ? current.state : undefined;
}

export function subscribeActiveCanvasSync(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * What waits for each session the server does not hold yet (why not: `canvas/awaitingServer`). A session nobody named here is held.
 * In this module because the API client asks it, which every page loads first.
 */
const waiting = new Map<string, Array<() => void>>();

/** The open board's word on its session. What waited is sent, in the order it was written, once it is held. */
export function noteSessionHeld(sessionId: string, held: boolean): void {
  const queued = waiting.get(sessionId);
  if (!held) {
    if (!queued) waiting.set(sessionId, []);
    return;
  }
  waiting.delete(sessionId);
  queued?.forEach((send) => send());
}

export const isSessionHeld = (sessionId: string): boolean => !waiting.has(sessionId);

/** Runs `send` now, or once the server holds the session. Settles as `send` does. */
export function whenSessionHeld<T>(sessionId: string, send: () => Promise<T>): Promise<T> {
  const queued = waiting.get(sessionId);
  if (!queued) return send();
  return new Promise<T>((resolve, reject) => { queued.push(() => { send().then(resolve, reject); }); });
}

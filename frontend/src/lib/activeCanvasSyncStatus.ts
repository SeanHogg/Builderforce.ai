/**
 * "Is the canvas on screen saved somewhere else too" — reported by the canvas,
 * read by the session rail.
 *
 * The two are siblings under the app shell, not parent and child (`OpenSessionRow`
 * mounts in `Sidebar`, the canvas mounts as page content), so there is no prop
 * path between them. This is a notification store in the same shape as
 * `workspaceFileEvents.ts`: the browser tab holds at most one live canvas, so
 * the only state worth keeping is that one pair, not a history of past values.
 */

import { getStoredTenantToken, onSessionCleared } from './auth';
import { decodeTokenClaims } from './tokenClaims';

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
const waiting = new Map<string, Array<{ send: () => void; cancel: () => void }>>();

/**
 * A write that waited was not sent: its person signed out, or somebody else, or another workspace, is here now. Whatever waited for it
 * ends, and nobody is told: it is not a failure, and not the business of whoever is here. The reporters leave it out.
 */
export class SessionChangedError extends Error {
  constructor() {
    super('The signed-in session changed before this was sent');
    this.name = 'SessionChangedError';
  }
}

/** Who a request made now would be from: the person and the workspace its token names. */
function requestIdentity(): string {
  const { sub, tid } = decodeTokenClaims(getStoredTenantToken());
  return JSON.stringify([sub, tid]);
}

/** Signed out: what waited was that person's. The sessions are still not held. */
const dropWaiting = (): void => { for (const queued of waiting.values()) queued.splice(0).forEach(({ cancel }) => cancel()); };

/** The open board's word on its session. What waited is sent, in the order it was written, once it is held. */
export function noteSessionHeld(sessionId: string, held: boolean): void {
  const queued = waiting.get(sessionId);
  if (!held) {
    if (!queued) waiting.set(sessionId, []);
    return;
  }
  waiting.delete(sessionId);
  queued?.forEach(({ send }) => send());
}

export const isSessionHeld = (sessionId: string): boolean => !waiting.has(sessionId);

/**
 * Runs `send` now, and settles as it does, or keeps it until the server holds the session. One that is kept settles only when the
 * session is held or the person signs out, and neither may come: nothing a person sees as busy may wait for it (`isSessionHeld`). It is
 * sent only as the person, and in the workspace, it was written by; otherwise it is dropped and rejects with {@link SessionChangedError}.
 */
export function whenSessionHeld<T>(sessionId: string, send: () => Promise<T>): Promise<T> {
  const queued = waiting.get(sessionId);
  if (!queued) return send();
  // The same function each time, so it is registered once.
  onSessionCleared(dropWaiting);
  const writtenBy = requestIdentity();
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(new SessionChangedError());
    queued.push({ cancel, send: () => { if (requestIdentity() === writtenBy) send().then(resolve, reject); else cancel(); } });
  });
}

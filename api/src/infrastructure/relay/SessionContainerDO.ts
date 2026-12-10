/**
 * SessionContainerDO — the headless web container a SCHEDULED Creation Session runs in
 * (image at `api/session-container`: the `bfwc-launch` runtime plus a headless Chromium that
 * loads the board with a run-scoped session and runs its Play).
 *
 * Started by `sessionContainerRunHost` when a session's alarm fires (`SessionScheduleDO`), one
 * instance per session (`idFromName('session-schedule:<sessionId>')`), so its running time is
 * recorded by {@link ManagedContainerDO} as a `container_minutes` spend against the session's
 * workspace (`runtime/containerMinutes.ts` resolves the tenant from the instance name). The
 * server exits when the run ends, so the container stops and the span closes.
 *
 * Internet stays on: the browser loads the app and the app reaches the API.
 */
import { ManagedContainerDO } from './ManagedContainerDO';

/** The instance-name prefix `containerMinutes` reads the session (and so the tenant) from. */
export const SESSION_CONTAINER_PREFIX = 'session-schedule:';

export class SessionContainerDO extends ManagedContainerDO {
  protected readonly containerKind = 'session-schedule';

  /** A scheduled run is one-shot; nothing reuses a warm browser, so idle billing is cut short. */
  sleepAfter = '1m';
}

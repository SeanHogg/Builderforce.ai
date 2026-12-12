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
import { workforceGateAnswer } from './sessionContainerWorkforceGate';

/** The instance-name prefix `containerMinutes` reads the session (and so the tenant) from. */
export const SESSION_CONTAINER_PREFIX = 'session-schedule:';

export class SessionContainerDO extends ManagedContainerDO {
  protected readonly containerKind = 'session-schedule';

  /** A scheduled run is one-shot; nothing reuses a warm browser, so idle billing is cut short. */
  sleepAfter = '1m';

  /**
   * `/run` starts the container and holds for the run; `/workforce/*` (the cloud `runtime.workforce_*` tools, proxied
   * to the container's live workforce) only ever reaches a RUNNING container — never the request that starts one.
   */
  override async fetch(request: Request): Promise<Response> {
    const refused = workforceGateAnswer(new URL(request.url).pathname, this.ctx.container?.running === true);
    return refused ?? super.fetch(request);
  }
}

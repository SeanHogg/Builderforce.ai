/**
 * WHEN a server board may be read in over the one on screen — the rules, apart from the hook that
 * owns the React state, so they are tested without a canvas.
 *
 * A refresh is announced by the room or the presence poll whenever the server revision moves, and
 * every push this tab makes moves it. While this tab has something in flight (a commit running or
 * queued, an unsaved screen) the board on screen is newer than any snapshot, so the refresh waits.
 * It is deferred, never dropped: the store-follow effect calls `flushIfIdle`, and the presence poll
 * (which asks again while the revision is not committed) re-requests it.
 *
 * What does NOT make a refresh wait: unsent or HELD journal events (conflicts, refusals, events
 * waiting on a dependency can be held for days). Those are safe to read in over — the read-in is
 * monotonic and never overwrites a row with a pending event — and waiting on them would starve both
 * collaborator updates and the capture of server conflicts, which only a reconcile produces.
 */

/** Nothing of this tab is in flight. A viewer never saves, so only a running write counts for it. */
export function isScreenIdle(input: { busy: boolean; canEdit: boolean; screenIsSaved: () => boolean }): boolean {
  return !input.busy && (!input.canEdit || input.screenIsSaved());
}

/**
 * What a refresh that ran reports back. `refused` is a refresh that passed the gate while idle and then
 * found a write in flight when it came to replace the screen: it did NOT happen, so the gate keeps it
 * for the next idle moment instead of losing it. Anything else (nothing to show, shown) is done.
 */
export const REFRESH_REFUSED = 'refused' as const;
export type RefreshResult = typeof REFRESH_REFUSED | void;

export interface RefreshGateDeps {
  isIdle: () => boolean;
  run: (notice: string) => Promise<RefreshResult>;
  onError: (error: unknown) => void;
}

export interface RefreshGate {
  /** Run the refresh now when idle; otherwise remember it. Resolves true when it ran. */
  request(notice: string): Promise<boolean>;
  /** Run a remembered refresh when the tab has gone idle. Returns whether one was started. */
  flushIfIdle(): boolean;
  /** The notice of the refresh waiting, if any. */
  deferred(): string | null;
}

export function createRefreshGate({ isIdle, run, onError }: RefreshGateDeps): RefreshGate {
  let waiting: string | null = null;
  /** Keep a refused refresh for the next idle moment (a newer request already waiting is the newer one, and stays). */
  const requeueIfRefused = (notice: string, result: RefreshResult): boolean => {
    if (result !== REFRESH_REFUSED) return false;
    if (waiting === null) waiting = notice;
    return true;
  };
  return {
    async request(notice) {
      if (!isIdle()) {
        waiting = notice;
        return false;
      }
      waiting = null;
      return !requeueIfRefused(notice, await run(notice));
    },
    flushIfIdle() {
      if (waiting === null || !isIdle()) return false;
      const notice = waiting;
      waiting = null;
      void run(notice).then((result) => { requeueIfRefused(notice, result); }).catch(onError);
      return true;
    },
    deferred: () => waiting,
  };
}

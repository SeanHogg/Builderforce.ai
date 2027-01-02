/**
 * A session that was merged into another one is opened there. The read of a board learns it from the server's answer and says it here;
 * the page whose board it is goes on to the other session. Nothing is kept: after the merge is taken back the same address opens the
 * session itself again.
 */
import { useEffect } from 'react';

const followers = new Set<(from: string, into: string) => void>();

/** The server says that `from` was merged into `into`, which this person may open. */
export function noteSessionMerged(from: string, into: string): void {
  for (const follow of [...followers]) follow(from, into);
}

/** `go` is called with the session that `sessionId` was merged into, while its board is the one on screen. Keep `go` between renders. */
export function useFollowMergedSession(sessionId: string, onScreen: boolean, go: (into: string) => void): void {
  useEffect(() => {
    if (!onScreen) return undefined;
    const follow = (from: string, into: string): void => { if (from === sessionId) go(into); };
    followers.add(follow);
    return () => { followers.delete(follow); };
  }, [go, onScreen, sessionId]);
}

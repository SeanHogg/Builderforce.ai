import { isSignedOutFailure } from '@/lib/apiClient';
import { recordedFailure } from '@/lib/reportError';
import { useEffect } from 'react';
import { getTeamRoster, type TeamRosterMember } from '@/lib/kernel/kernelApi';
import { useSessionState } from '@/lib/useSessionState';
import { clientCacheEpoch, getOrSetClientCached, invalidateClientCache, readClientCached } from '@/infrastructure/http/readThrough';

/**
 * The ONE client read of the team roster (PRD 21 §4.1).
 *
 * Every consumer — the footer, a presence pile, an assignee picker — asks this
 * rather than calling the endpoint itself, so N consumers mounting in the same
 * commit cost ONE request instead of N. The in-flight promise is shared and the
 * resolved value is held until something invalidates it, which is the client half
 * of the same read-through rule the api keeps with `getOrSetCached`.
 *
 * The endpoint answers for a visitor with no workspace too — the always-on seats,
 * locked — so the footer is present and honest on an anonymous canvas rather than
 * absent. A held team is therefore ONE SESSION'S: the client cache drops it when
 * another workspace or person takes over, and a surface that stands through that
 * shows nobody until the new session's own answer is there. Nothing here asks who is
 * signed in: the canvas renders this in an editor and in an embed, with no
 * `AuthProvider` above it, and the cache follows the session in both.
 */

const CACHE_KEY = 'team-roster';
/** One list for every render with nobody on it, so what is memoised on the members is not rebuilt. */
const NOBODY: TeamRosterMember[] = [];

const subscribers = new Set<(members: TeamRosterMember[]) => void>();

/** The workspace's team outside a component: what {@link useTeamRoster} holds, or a read. Rejects when it cannot be read. */
export function readTeamRoster(): Promise<TeamRosterMember[]> {
  const epoch = clientCacheEpoch();
  return getOrSetClientCached(CACHE_KEY, () => getTeamRoster())
    .then((members) => {
      // Asked for in a session that is over, it is for whoever asked and for nobody else.
      if (epoch === clientCacheEpoch()) for (const notify of subscribers) notify(members);
      return members;
    });
}

/** Drop the held roster and read the current one again. Call after any write that changes who is on the team —
 *  the api invalidates its own key, and this is the client side of that. */
export function invalidateTeamRoster(): void {
  invalidateClientCache(CACHE_KEY);
  void readTeamRoster().catch(recordedFailure('Refreshing the team roster', undefined));
}

export interface TeamRosterReading {
  members: TeamRosterMember[];
  loading: boolean;
  /** The last read failed: `members` is not the team. */
  failed: boolean;
}

/** What the last read in one session said. `members` undefined: it has not been read. */
interface Answer {
  members: TeamRosterMember[] | undefined;
  failed: boolean;
}

const NOT_READ: Answer = { members: undefined, failed: false };
const notRead = (): Answer => NOT_READ;

/** With `read` false nothing is asked: no members, and nothing on its way. */
export function useTeamRoster(read = true): TeamRosterReading {
  const [answer, setAnswer] = useSessionState(notRead);

  useEffect(() => {
    if (!read) return undefined;
    let live = true;
    const notify = (members: TeamRosterMember[]) => {
      setAnswer((was) => (was.members === members && !was.failed ? was : { members, failed: false }));
    };
    subscribers.add(notify);
    // A roster that cannot be read leaves the footer empty rather than broken:
    // the shell must not fail because one panel's data did not arrive.
    readTeamRoster().catch((error: unknown) => {
      recordedFailure('Reading the team roster', undefined)(error);
      if (!live) return;
      // Nobody is signed in where the host answers for the platform (the editor): an empty team, not one that could not be read.
      setAnswer((was) => (isSignedOutFailure(error) ? { members: NOBODY, failed: false } : { members: was.members, failed: true }));
    });
    return () => { live = false; subscribers.delete(notify); };
  }, [read, setAnswer]);

  const { failed } = answer;
  const members = answer.members ?? readClientCached<TeamRosterMember[]>(CACHE_KEY);
  return { members: members ?? NOBODY, loading: read && members === undefined && !failed, failed: read && failed };
}

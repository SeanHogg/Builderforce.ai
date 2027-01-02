import { useMemo, type ReactNode } from 'react';
import { canMerge, isManaged, startSessionMerge } from '@builderforce/knowledge-graph-view';
import { LibraryInWorldContext, type LibraryInWorld } from '@/components/creation-sessions/libraryInWorld';
import { useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { readShownWorld } from '@/lib/canvas/worldSessionsStore';

const changedInList = (): void => readShownWorld(true);

/** What the page's own list of sessions does through the World it stands in (`SessionManagement`). */
export function LibraryInWorldProvider({ children }: { children: ReactNode }) {
  const sessions = useWorldSessions(null);
  const world = useMemo<LibraryInWorld | null>(() => {
    if (!sessions || !isManaged(sessions)) return null;
    const { list, listReads, manage: { desk } } = sessions, byId = new Map(list.map((session) => [session.id, session]));
    return {
      shown: JSON.stringify(list.map(({ id, title }) => [id, title])),
      start: () => desk.start({ kind: 'name' }),
      has: (id) => byId.has(id),
      details: (id) => desk.start({ kind: 'details', id, section: 'objects' }),
      mergeTwo: (first, second) => {
        const both = [byId.get(first), byId.get(second)];
        if (!both.every((session) => session && canMerge(session))) return false;
        // One that may not be merged just now is refused with its reason, in the World.
        startSessionMerge(sessions, first, second);
        return true;
      },
      listReads,
      changed: changedInList,
    };
  }, [sessions]);
  return <LibraryInWorldContext.Provider value={world}>{children}</LibraryInWorldContext.Provider>;
}

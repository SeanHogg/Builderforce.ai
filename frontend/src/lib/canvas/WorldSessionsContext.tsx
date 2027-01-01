/*
 * No `'use client'`: imported only from inside the stage's and the World page's client boundaries.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { laySessions, type SetAreaOutcome, type WorldSessionEntry, type WorldSessions } from '@builderforce/knowledge-graph-view';
import type { BoardExtent, WorldSessionRow, WorldSessionsResponse } from '@builderforce/creation-canvas-contract';
import { useAuth } from '@/lib/AuthContext';
import { ApiRequestError } from '@/lib/apiClient';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { canvasLensSessionPath } from '@/lib/canvasLens';
import { recordedFailure } from '@/lib/reportError';
import { useSessionName } from '@/lib/useSessionName';

/**
 * THE SESSIONS ON THE ONE WORLD'S GROUND, for every World the app draws: read once here, laid out by the one placement rule
 * (`laySessions`), and entered by going to the session's own address. Which one is entered is the World's own to say: each World
 * mounted here is of another board.
 */
export interface SessionsOnGround extends Omit<WorldSessions, 'entered' | 'list'> {
  list: readonly (WorldSessionEntry & { extent: BoardExtent | null })[];
}

const Context = createContext<SessionsOnGround | null>(null);

const NOTHING: WorldSessionsResponse = { sessions: [], taken: [] };
/** The last answer, for whose it is: the next World of the same person starts from it instead of from bare ground. */
let last: { whose: string; answer: WorldSessionsResponse } | null = null;

/** A board on the stage the list does not have: a draft on this device, or one the workspace has not accepted yet. It comes last. */
const unlisted = (id: string): WorldSessionRow => ({
  id, title: '', createdAt: '9999', worldArea: null, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: false,
});

const blockerOf = (details: unknown): { id: string; title: string } | null => {
  const blocking = (details as { blocking?: { id?: unknown; title?: unknown } | null } | undefined)?.blocking;
  return typeof blocking?.id === 'string' ? { id: blocking.id, title: String(blocking.title ?? '') } : null;
};

/** `here`: the boards mounted now. They stand on the ground whether or not the workspace lists them. Keep it between renders. */
export function WorldSessionsProvider({ here, children }: { here: readonly string[]; children: ReactNode }) {
  const router = useRouter();
  const nameOf = useSessionName();
  const { isAuthenticated, user, tenant } = useAuth();
  const whose = isAuthenticated && tenant ? `${user?.id ?? ''}:${tenant.id}` : null;
  const [read, setRead] = useState(last);
  const answer = whose === null ? NOTHING : read?.whose === whose ? read.answer : null;

  const reload = useCallback(async () => {
    if (whose === null) return;
    const fresh = await creationSessionsApi.world().catch(recordedFailure('Reading the sessions on the ground', null));
    if (fresh) last = { whose, answer: fresh };
    // A list that cannot be read still leaves the boards that are open standing.
    setRead((now) => (fresh ? last : now?.whose === whose ? now : { whose, answer: NOTHING }));
  }, [whose]);
  const open = here.join(' ');
  useEffect(() => { void reload(); }, [reload, open]);

  const list = useMemo(() => {
    if (!answer) return null;
    const listed = new Set(answer.sessions.map(({ id }) => id));
    const rows = [...answer.sessions, ...here.filter((id) => !listed.has(id)).map(unlisted)];
    return laySessions(rows, answer.taken).map((row) => ({ ...row, title: nameOf(row.title) }));
  }, [answer, here, nameOf]);

  const enter = useCallback((id: string) => { router.push(canvasLensSessionPath('canvas', id)); }, [router]);
  const setArea = useCallback<WorldSessions['setArea']>(async (id, area): Promise<SetAreaOutcome> => {
    try {
      const { worldArea } = await creationSessionsApi.setWorldArea(id, area);
      setRead((now) => {
        if (!now) return now;
        last = { ...now, answer: { ...now.answer, sessions: now.answer.sessions.map((row) => (row.id === id ? { ...row, worldArea } : row)) } };
        return last;
      });
      return { ok: true };
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) {
        // Somebody moved theirs there first: the ground is read again, so it shows what is in the way.
        void reload();
        return { ok: false, reason: 'overlap', by: blockerOf(error.details) };
      }
      return recordedFailure<SetAreaOutcome>('Moving a session on the ground', { ok: false, reason: 'failed' })(error);
    }
  }, [reload]);

  const value = useMemo<SessionsOnGround | null>(() => list && { list, taken: answer?.taken ?? [], enter, setArea }, [answer, enter, list, setArea]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The sessions as the World of this board shows them; no board: the whole World. Null while they are not read, and away from both. */
export function useWorldSessions(entered: string | null): WorldSessions | null {
  const sessions = useContext(Context);
  return useMemo(() => sessions && { ...sessions, entered }, [entered, sessions]);
}

/** A session's entry with the box round its objects. */
export function useSessionOnGround(id: string | undefined): SessionsOnGround['list'][number] | undefined {
  return useContext(Context)?.list.find((session) => session.id === id);
}

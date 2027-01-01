/*
 * No `'use client'`: imported only from inside the stage's and the World page's client boundaries.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  fitBoard, groundRefusal, laySessions, sessionObstacles, standsOnGround,
  type BoardCorner, type BoardFit, type SetAreaOutcome, type WorldSessionEntry, type WorldSessions,
} from '@builderforce/knowledge-graph-view';
import { isPlacedArea, type BoardExtent, type SessionArea, type WorldSessionRow, type WorldSessionsResponse } from '@builderforce/creation-canvas-contract';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { useOptionalAuth } from '@/lib/AuthContext';
import { ApiRequestError } from '@/lib/apiClient';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { updateLocalCreationSession } from '@/lib/pendingWork';
import { recordedFailure } from '@/lib/reportError';
import { useSessionName } from '@/lib/useSessionName';
import { canvasBoardHref } from './canvasHost';
import { useDraftSessions } from './useDraftSessions';
import { NO_SESSIONS, followWorldSessions, noteBoardFit, noteListed, noteWorldArea, readWorldSessions, subscribeWorldSessions, worldSessionsState } from './worldSessionsStore';

/** A session of the ground. */
export type GroundSession = WorldSessionEntry & {
  /** What of the board stands at its area's first corner. */
  corner: BoardCorner;
  /** What its open board was measured to need; absent until it was. */
  size?: { w: number; h: number };
};

/**
 * THE SESSIONS ON THE ONE WORLD'S GROUND, for every World the app draws: the workspace's (`worldSessionsStore`) and this device's
 * drafts, laid out by the one placement rule (`laySessions`), and entered by going to the session's own address. Which one is entered
 * is the World's own to say: each World mounted here is of another board.
 */
export interface SessionsOnGround extends Omit<WorldSessions, 'entered' | 'list'> {
  list: readonly GroundSession[];
  /** An open board says how large it really is, so that its area holds all of it. `loaded`: it has all its objects now, so none means none. */
  measure(id: string, extent: BoardExtent | null, loaded: boolean): void;
}

/** Undefined: this World has no sessions. Null: they are not read yet. */
const Context = createContext<SessionsOnGround | null | undefined>(undefined);

/** A board on the stage that neither list has: one the workspace has not accepted yet. It comes last. */
const unlisted = (id: string): WorldSessionRow => ({
  id, title: '', createdAt: '9999', worldArea: null, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: false,
});

const blockerOf = (details: unknown): { id: string; title: string } | null => {
  const blocking = (details as { blocking?: { id?: unknown; title?: unknown } | null } | undefined)?.blocking;
  return typeof blocking?.id === 'string' ? { id: blocking.id, title: String(blocking.title ?? '') } : null;
};

/** Why an area may not stand here, as the workspace would answer it: it does not know the drafts, and a draft does not ask it. */
function refusedHere(area: SessionArea | null, others: readonly WorldSessionRow[], taken: WorldSessionsResponse['taken']): SetAreaOutcome | null {
  if (!isPlacedArea(area)) return null;
  const standing = others.flatMap(({ id, title, worldArea }) => (isPlacedArea(worldArea) ? [{ id, title, area: worldArea }] : []));
  const refusal = groundRefusal(area, sessionObstacles(standing, taken));
  if (!refusal) return null;
  if (refusal.reason !== 'taken') return { ok: false, reason: 'failed' };
  const { id, name } = refusal.by;
  return { ok: false, reason: 'overlap', by: name === null ? null : { id, title: name } };
}

const sameFit = (a: BoardFit | undefined, b: BoardFit): boolean => a !== undefined && JSON.stringify(a) === JSON.stringify(b);

/**
 * `here`: the boards mounted now. They stand on the ground whether or not a list has them, and get theirs first. Keep it between
 * renders. `showing`: what of the ground is looked at, null while none is. It is read again when that changes and when the window is back.
 */
export function WorldSessionsProvider({ here, showing, children }: { here: readonly string[]; showing: string | null; children: ReactNode }) {
  const router = useRouter();
  const nameOf = useSessionName();
  const online = useBrowserOnline();
  const auth = useOptionalAuth();
  const drafts = useDraftSessions();
  const whose = auth?.isAuthenticated && auth.tenant ? `${auth.user?.id ?? ''}:${auth.tenant.id}` : null;
  const ground = useSyncExternalStore(subscribeWorldSessions, worldSessionsState, worldSessionsState);
  const { fits, listed: firstListed } = ground;
  const answer = whose === null ? NO_SESSIONS : ground.whose === whose ? ground.answer : null;

  useEffect(() => (whose === null || showing === null ? undefined : followWorldSessions(whose)), [showing, whose]);

  // The workspace's copy of a draft it took in wins.
  const kept = useMemo(() => {
    if (!answer || !drafts) return null;
    const listed = new Set(answer.sessions.map(({ id }) => id));
    return drafts.filter(({ id }) => !listed.has(id));
  }, [answer, drafts]);
  const rows = useMemo(() => answer && kept && [...answer.sessions, ...kept], [answer, kept]);
  useEffect(() => { if (rows) noteListed(rows); }, [rows]);
  const list = useMemo<SessionsOnGround['list'] | null>(() => {
    if (!answer || !rows) return null;
    const listed = new Set(rows.map(({ id }) => id));
    const all = [...rows, ...here.filter((id) => !listed.has(id)).map(unlisted)].map((row) => {
      const fit = fits.get(row.id), first = firstListed.get(row.id);
      return {
        ...row, title: nameOf(row.title), corner: fit ? fit.corner : row.extent,
        ...(first && { listed: first }), ...(fit && { size: fit.size, ...(fit.spot && { spot: fit.spot }) }),
      };
    });
    return laySessions(all, answer.taken, new Set(here));
  }, [answer, firstListed, fits, here, nameOf, rows]);

  const measure = useCallback((id: string, extent: BoardExtent | null, loaded: boolean) => {
    const row = list?.find((session) => session.id === id), held = fits.get(id);
    // A board that is listed with objects and shows none is still being opened, until it says it has loaded: then it was emptied.
    if (!list || !row || (!held && !extent && !loaded && row.objectCount > 0)) return;
    const others = list.flatMap((session) => (session.id !== id && standsOnGround(session) ? [{ id: session.id, title: session.title, area: session.stand.area }] : []));
    const fit = fitBoard({
      stand: row.stand, corner: row.corner, extent, held,
      mayStand: (area) => groundRefusal(area, sessionObstacles(others, answer?.taken)) === null,
    });
    if (!sameFit(held, fit)) noteBoardFit(id, fit);
  }, [answer, fits, list]);

  const enter = useCallback((id: string) => { router.push(canvasBoardHref(id, online)); }, [online, router]);
  const setArea = useCallback<WorldSessions['setArea']>(async (id, area): Promise<SetAreaOutcome> => {
    const draft = kept?.some((row) => row.id === id);
    const refused = refusedHere(area, [...(draft ? answer?.sessions ?? [] : []), ...(kept ?? [])].filter((row) => row.id !== id), draft ? answer?.taken ?? [] : []);
    if (refused) return refused;
    try {
      if (draft) {
        // The draft's own record holds it, and the list of drafts follows that record. An answer means this device has no such draft.
        return await updateLocalCreationSession(id, { worldArea: area }) ? { ok: false, reason: 'failed' } : { ok: true };
      }
      const { worldArea } = await creationSessionsApi.setWorldArea(id, area);
      if (whose !== null) noteWorldArea(whose, id, worldArea);
      return { ok: true };
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) {
        // Somebody moved theirs there first: the ground is read again, so it shows what is in the way.
        if (whose !== null) void readWorldSessions(whose);
        return { ok: false, reason: 'overlap', by: blockerOf(error.details) };
      }
      return recordedFailure<SetAreaOutcome>('Moving a session on the ground', { ok: false, reason: 'failed' })(error);
    }
  }, [answer, kept, whose]);

  const value = useMemo<SessionsOnGround | null>(() => list && { list, taken: answer?.taken ?? [], enter, setArea, measure }, [answer, enter, list, measure, setArea]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The sessions as the World of this board shows them; no board: the whole World. Null while they are not read, and away from both. */
export function useWorldSessions(entered: string | null): WorldSessions | null {
  const sessions = useContext(Context);
  return useMemo(() => (sessions ? { ...sessions, entered } : null), [entered, sessions]);
}

/**
 * The session of an open board whose objects lie in `extent` (keep it between renders), which it tells how large it is. `known`: where
 * the board stands will not change by itself any more. Without sessions there is nothing to wait for.
 */
export function useOpenSession(id: string | undefined, extent: BoardExtent | null, loaded: boolean): { session: GroundSession | undefined; known: boolean } {
  const sessions = useContext(Context);
  const measure = sessions?.measure;
  useEffect(() => { if (id !== undefined) measure?.(id, extent, loaded); }, [extent, id, loaded, measure]);
  const session = sessions?.list.find((entry) => entry.id === id);
  return { session, known: sessions === undefined || id === undefined || (sessions !== null && (!session || session.size !== undefined)) };
}

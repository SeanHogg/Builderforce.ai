/*
 * No `'use client'`: imported only from inside the stage's and the World page's client boundaries.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  fitBoard, groundRefusal, laySessions, sessionObstacles, standsOnGround,
  type BoardCorner, type BoardFit, type HeldGround, type SetAreaOutcome, type WorldSessionEntry, type WorldSessions,
} from '@builderforce/knowledge-graph-view';
import {
  fixedSites, givenBoardName, isPlacedArea, sitesAsLaid,
  type BoardExtent, type FixedSite, type SessionArea, type SessionMark, type WorldSessionRow, type WorldSessionsResponse,
} from '@builderforce/creation-canvas-contract';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { useOptionalAuth } from '@/lib/AuthContext';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { subscribeAreaCarried, updateLocalCreationSession } from '@/lib/pendingWork';
import { recordedFailure } from '@/lib/reportError';
import { useSessionName } from '@/lib/useSessionName';
import { useViewerSession } from '@/lib/viewerSession';
import { openedBoardHref } from '@/lib/openedBoardHref';
import { forgetBoardPlace } from './boardPlaceAsked';
import { CANVAS_ROUTE, canvasBoardHref } from './canvasHost';
import { groundAnswer } from './groundAnswer';
import { askForSessionChat, forgetSessionChat } from './sessionChatAsked';
import { noteSessionHues } from './sessionHues';
import { useDraftSessions } from './useDraftSessions';
import { useWorldLayout } from './useWorldLayout';
import { forgetSessionTool } from './worldAsked';
import { manageSessions } from './worldSessionManagement';
import {
  NO_SESSIONS, followWorldSessions, marksNow, noteBoardFit, noteBoardMarks, noteListed, noteSeats, noteWorldArea, openSeats, readWorldSessions, subscribeWorldSessions, worldSessionsState,
} from './worldSessionsStore';

/** A session of the ground. */
export type GroundSession = WorldSessionEntry & Pick<WorldSessionRow, 'createdAt'> & {
  /** Where the placement rule put it, for the next time it is asked. */
  held?: HeldGround;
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
  /**
   * An open board says how large it really is, so that its area holds all of it, and what stands on it (`marks`), which the list has
   * only later. `loaded`: it has all its objects now, so none means none. `revision`: of the board that is shown, where it is known.
   */
  measure(id: string, extent: BoardExtent | null, loaded: boolean, marks?: readonly SessionMark[], revision?: number): void;
  /** Another number: this is the answer the page's own list asked for (`WorldSessionsState`). */
  listReads: number;
  /** The workspace's could not be read: what is here is this device's own. */
  unreadable?: boolean;
}

/** Undefined: this World has no sessions. Null: they are not read yet. */
const Context = createContext<SessionsOnGround | null | undefined>(undefined);

let shownNow: SessionsOnGround | null = null;
/**
 * As the World that is looked at has them now, for a step that is taken back when the World it was done in is gone already. Null while
 * they are not read, and while no World is on show.
 */
export const sessionsOnGround = (): SessionsOnGround | null => shownNow;

/** A board on the stage that neither list has: one the workspace has not accepted yet. It comes last. */
const unlisted = (id: string): WorldSessionRow => ({
  id, title: '', createdAt: '9999', worldArea: null, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: false,
});

/**
 * Why an area may not stand here, as the workspace would answer it: it does not know the drafts, and a draft does not ask it. `others`
 * are in the way where they are drawn, and only when somebody placed them.
 */
function refusedHere(
  area: SessionArea | null, others: readonly GroundSession[], taken: WorldSessionsResponse['taken'], sites: readonly FixedSite[],
): SetAreaOutcome | null {
  if (!isPlacedArea(area)) return null;
  const standing = others.flatMap(({ id, title, stand }) => (stand.on === 'ground' && !stand.auto ? [{ id, title, area: stand.area }] : []));
  const refusal = groundRefusal(area, sessionObstacles(standing, taken, sites));
  if (!refusal) return null;
  if (refusal.reason !== 'taken') return { ok: false, reason: refusal.reason };
  const { id, name, site } = refusal.by;
  if (site) return { ok: false, reason: 'site', id, site };
  return { ok: false, reason: 'overlap', by: name === null ? null : { id, title: name } };
}

const sameFit = (a: BoardFit | undefined, b: BoardFit): boolean => a !== undefined && JSON.stringify(a) === JSON.stringify(b);

/**
 * `here`: the boards mounted now. They stand on the ground whether or not a list has them, and get theirs first. Keep it between
 * renders. `showing`: what of the ground is looked at, null while none is. It is read again when that changes and when the window is back.
 * The sessions stand round the towns as the workspace laid them (`useWorldLayout`), so they wait until that is known.
 */
export function WorldSessionsProvider({ here, showing, children }: {
  here: readonly string[]; showing: string | null; children: ReactNode;
}) {
  const router = useRouter();
  const nameOf = useSessionName();
  const online = useBrowserOnline();
  const auth = useOptionalAuth();
  const viewer = useViewerSession();
  const drafts = useDraftSessions();
  // Without the web's own sign-in (the editor), they are of the workspace the host handed over.
  const whose = auth ? auth.isAuthenticated && auth.tenant ? `${auth.user?.id ?? ''}:${auth.tenant.id}` : null
    : viewer.tenantId !== null ? `${viewer.user?.id ?? ''}:${viewer.tenantId}` : null;
  const layout = useWorldLayout(whose, showing !== null);
  const sites = useMemo(() => layout && sitesAsLaid(fixedSites(), layout), [layout]);
  const ground = useSyncExternalStore(subscribeWorldSessions, worldSessionsState, worldSessionsState);
  const { fits, boards, listed: firstListed, listReads, answers } = ground;
  const answer = whose === null ? NO_SESSIONS : ground.whose === whose ? ground.answer : null;
  const unreadable = whose !== null && ground.whose === whose && ground.unreadable;
  const seats = ground.seats?.whose === whose ? ground.seats : null;

  useEffect(() => openSeats(whose), [whose]);
  // A draft's place that the workspace took over is its answer's to tell.
  useEffect(() => (whose === null ? undefined : subscribeAreaCarried(() => { void readWorldSessions(whose); })), [whose]);

  useEffect(() => (whose === null || showing === null ? undefined : followWorldSessions(whose)), [showing, whose]);

  // The workspace's copy of a draft it took in wins.
  const kept = useMemo(() => {
    if (!answer || !drafts) return null;
    const listed = new Set(answer.sessions.map(({ id }) => id));
    return drafts.filter(({ id }) => !listed.has(id)).map((row) => ({ ...row, onDevice: true }));
  }, [answer, drafts]);
  const rows = useMemo(() => answer && kept && [...answer.sessions, ...kept], [answer, kept]);
  useEffect(() => { if (rows) noteListed(rows); }, [rows]);
  const laid = useMemo<SessionsOnGround['list'] | null>(() => {
    if (!answer || !rows || !seats || !sites) return null;
    const listed = new Set(rows.map(({ id }) => id));
    const all = [...rows, ...here.filter((id) => !listed.has(id)).map(unlisted)].map((row) => {
      const fit = fits.get(row.id), first = firstListed.get(row.id), held = seats.at.get(row.id);
      return {
        ...row, title: nameOf(row.title), ...(givenBoardName(row.title) === undefined && { unnamed: true }), corner: fit ? fit.corner : row.extent,
        ...(held && { held }), ...(first && { listed: first }), ...(fit && { size: fit.size, ...(fit.spot && { spot: fit.spot }) }),
      };
    });
    return laySessions(all, answer.taken, new Set(here), sites);
  }, [answer, firstListed, fits, here, nameOf, rows, seats, sites]);
  useEffect(() => { if (laid && seats) noteSeats(seats, laid); }, [laid, seats]);
  useEffect(() => { if (laid) noteSessionHues(new Map(laid.flatMap(({ id, stand }) => (stand.on === 'ground' ? [[id, stand.area.hue] as const] : [])))); }, [laid]);
  // The answer a session is listed by: a draft's is this device's own.
  const listedBy = useCallback(({ onDevice }: Pick<GroundSession, 'onDevice'>): unknown => (onDevice ? drafts : answers), [answers, drafts]);
  // By itself: what changes on a board lays nothing out again.
  const list = useMemo(() => laid?.map((session) => {
    const marks = marksNow(boards.get(session.id), session, listedBy(session));
    return !marks || marks === session.marks ? session : { ...session, marks };
  }) ?? null, [boards, laid, listedBy]);

  const measure = useCallback<SessionsOnGround['measure']>((id, extent, loaded, marks, revision) => {
    const row = laid?.find((session) => session.id === id), held = fits.get(id);
    if (row && marks && loaded) noteBoardMarks(id, { marks, revision, from: listedBy(row) });
    // A board that is listed with objects and shows none is still being opened, until it says it has loaded: then it was emptied.
    if (!laid || !sites || !row || (!held && !extent && !loaded && row.objectCount > 0)) return;
    const others = laid.flatMap((session) => (session.id !== id && standsOnGround(session) ? [{ id: session.id, title: session.title, area: session.stand.area }] : []));
    const fit = fitBoard({
      stand: row.stand, corner: row.corner, extent, held,
      mayStand: (area) => groundRefusal(area, sessionObstacles(others, answer?.taken, sites)) === null,
    });
    if (!sameFit(held, fit)) noteBoardFit(id, fit);
  }, [answer, fits, laid, listedBy, sites]);

  const goTo = useCallback((id: string) => { router.push(canvasBoardHref(id, online)); }, [online, router]);
  const enter = useCallback((id: string) => { forgetSessionChat(); forgetBoardPlace(); forgetSessionTool(); goTo(id); }, [goTo]);
  const setArea = useCallback<WorldSessions['setArea']>(async (id, area): Promise<SetAreaOutcome> => {
    if (!sites) return { ok: false, reason: 'failed' };
    const draft = kept?.some((row) => row.id === id);
    const refused = refusedHere(area, (list ?? []).filter((row) => row.id !== id && (draft || row.onDevice)), draft ? answer?.taken ?? [] : [], sites);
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
      const inTheWay = groundAnswer(error);
      if (inTheWay) {
        // Somebody moved something there first: the ground is read again, so it shows what is in the way.
        if (whose !== null) void readWorldSessions(whose);
        return inTheWay;
      }
      return recordedFailure<SetAreaOutcome>('Moving a session on the ground', { ok: false, reason: 'failed' })(error);
    }
  }, [answer, kept, list, sites, whose]);

  const draftIds = useMemo(() => new Set(kept?.map(({ id }) => id)), [kept]);
  const manage = useMemo(() => manageSessions({
    whose,
    isDraft: (id) => draftIds.has(id),
    left: (id) => { if (id === showing) router.push(CANVAS_ROUTE); },
    openChat: (id) => { askForSessionChat(id); if (id !== showing) goTo(id); },
    openObject: (sessionId, objectId) => { forgetSessionChat(); router.push(openedBoardHref({ sessionId, objectId })); },
  }), [draftIds, goTo, router, showing, whose]);

  const value = useMemo<SessionsOnGround | null>(() => list && sites && { list, taken: answer?.taken ?? [], sites, enter, setArea, measure, manage, listReads, ...(unreadable && { unreadable }) }, [answer, enter, list, listReads, manage, measure, setArea, sites, unreadable]);
  const looked = showing === null ? null : value;
  useLayoutEffect(() => {
    if (!looked) return undefined;
    shownNow = looked;
    return () => { if (shownNow === looked) shownNow = null; };
  }, [looked]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The sessions as the World of this board shows them; no board: the whole World. Null while they are not read, and away from both. */
export function useWorldSessions(entered: string | null): (SessionsOnGround & Pick<WorldSessions, 'entered'>) | null {
  const sessions = useContext(Context);
  return useMemo(() => (sessions ? { ...sessions, entered } : null), [entered, sessions]);
}

/**
 * The session of an open board whose objects lie in `extent` and stand as `marks` at `revision` (keep them between renders), which it
 * tells of them. `known`: where the board stands will not change by itself any more. Without sessions there is nothing to wait for.
 */
export function useOpenSession(
  id: string | undefined, extent: BoardExtent | null, loaded: boolean, marks?: readonly SessionMark[], revision?: number,
): { session: GroundSession | undefined; known: boolean } {
  const sessions = useContext(Context);
  const measure = sessions?.measure;
  useEffect(() => { if (id !== undefined) measure?.(id, extent, loaded, marks, revision); }, [extent, id, loaded, marks, measure, revision]);
  const session = sessions?.list.find((entry) => entry.id === id);
  return { session, known: sessions === undefined || id === undefined || (sessions !== null && (!session || session.size !== undefined)) };
}

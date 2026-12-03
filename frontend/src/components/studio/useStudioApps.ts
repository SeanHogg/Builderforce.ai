// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useEffect, useMemo, useState } from 'react';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { useAuth } from '@/lib/AuthContext';
import { creationSessionsApi, type CreationSessionSummary } from '@/lib/builderforceApi';
import { listLocalCreationSessions, listWorkspaceBoards, readLocalCreationSession } from '@/lib/pendingWork';
import { sessionHasApp } from '@/lib/canvasSessionApp';
import { readChosenCanvasPhase, type CanvasPhase } from '@/lib/canvasPhases';
import { frontierPhase, readinessSignals, type ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { reportBackgroundFailure } from '@/lib/reportError';
import { studioBoardHref, studioSessionPath } from '@/lib/studio/studioHost';
import type { StudioCard } from './StudioCardList';

/** One page of the visitor's boards is plenty to find a dozen apps in. */
const SERVER_PAGE = 50;

/** A server board's tile says it holds an app: a `build` object in its preview. */
export function summaryHasApp(session: Pick<CreationSessionSummary, 'preview'>): boolean {
  const preview = session.preview;
  return !!preview && (!!preview.kinds?.includes('build') || !!preview.objects?.some((object) => object.kind === 'build'));
}

/**
 * The arc stage an app board is at — the SAME answer the canvas gives (`useCanvasSurfaceState`):
 * the stage someone chose for the board, else its frontier computed from what is on it. A server
 * board's objects are not held here, so without a chosen stage it is still being made (`make`:
 * it has an app, and nothing says it has gone live).
 */
export function appStageOf(sessionId: string, nodes?: readonly ReadinessNode[]): CanvasPhase {
  return readChosenCanvasPhase(sessionId) ?? (nodes ? frontierPhase(readinessSignals(nodes)) : 'make');
}

/**
 * The boards this device holds that have an app — a guest's included, and a workspace's own, so the
 * list is whole offline. Read from the replica.
 */
async function localStudioCards(): Promise<StudioCard[]> {
  const entries = [...(await listLocalCreationSessions()), ...(await listWorkspaceBoards())];
  const cards: StudioCard[] = [];
  for (const entry of entries) {
    const snapshot = await readLocalCreationSession(entry.sessionId);
    if (snapshot && sessionHasApp(snapshot.nodes)) {
      cards.push({ key: entry.sessionId, href: studioSessionPath(entry.sessionId), title: entry.title, updatedAt: entry.updatedAt, availableOffline: true, stage: appStageOf(entry.sessionId, snapshot.nodes) });
    }
  }
  return cards;
}

/**
 * The visitor's APPS — every board with an app on it, opened through the Studio lens.
 *
 * What "Build it" makes is a canvas session (`startCreationSession`), so this is where
 * those land: the boards this device holds, and a workspace's boards from the
 * server once the stored session is known. Each opens at `/studio/<sessionId>`, the same
 * board the canvas shows, so the home is a way back in and not only a way to start.
 */
export function useStudioApps(): StudioCard[] {
  const { authReady, hasTenant } = useAuth();
  const [cards, setCards] = useState<StudioCard[]>([]);
  const online = useBrowserOnline();

  useEffect(() => {
    if (!authReady) return undefined;
    let cancelled = false;
    // The device's own boards first (they are there offline); the server's list adds the rest.
    const localRead = localStudioCards().catch((error: unknown) => {
      void reportBackgroundFailure({ title: 'StudioAppsLocalFailed', message: error instanceof Error ? error.message : String(error), level: 'warning' });
      return [] as StudioCard[];
    });
    void localRead.then((local) => { if (!cancelled) setCards(local); });
    if (!hasTenant) return () => { cancelled = true; };
    creationSessionsApi.list('active', null, { offset: 0, limit: SERVER_PAGE })
      .then(async ({ sessions }) => {
        const local = await localRead;
        if (cancelled) return;
        const held = new Set(local.map((card) => card.key));
        const server = sessions.filter(summaryHasApp).filter((session) => !held.has(session.id)).map((session) => ({
          key: session.id, href: studioSessionPath(session.id), title: session.title, updatedAt: session.lastActivityAt, stage: appStageOf(session.id),
        }));
        setCards([...local, ...server]);
      })
      // The device's own apps still stand; the miss is reported, not swallowed.
      .catch((error: unknown) => void reportBackgroundFailure({
        title: 'StudioAppsListFailed',
        message: error instanceof Error ? error.message : String(error),
        level: 'warning',
      }));
    return () => { cancelled = true; };
  }, [authReady, hasTenant]);

  // A board held on this device opens from its replica while offline (the device shell), its server page otherwise.
  return useMemo(() => cards.map((card) => (card.availableOffline ? { ...card, href: studioBoardHref(card.key, online) } : card)), [cards, online]);
}

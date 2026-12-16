// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useEffect, useMemo, useState } from 'react';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { useViewerSession } from '@/lib/viewerSession';
import { listLocalCreationSessions, listWorkspaceBoards, readHeldBoardNodes, type LocalCreationEntry } from '@/lib/pendingWork';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { reportBackgroundFailure } from '@/lib/reportError';
import { canvasBoardHref } from '@/lib/canvas/canvasHost';
import type { CanvasCard } from './CanvasCardList';
import { appStageOf } from './canvasAppFilter';
import { reportHeldBoardReadFailure } from './useHeldBoardNodes';

/**
 * One card per board this device holds — every board, app or not — staged from its own objects
 * (`appStageOf`). A board whose objects could not be read is still listed (it is still there), at
 * its chosen stage or `make`.
 */
export function deviceBoardCards(entries: readonly LocalCreationEntry[], nodes: ReadonlyMap<string, readonly ReadinessNode[]>): CanvasCard[] {
  return entries.map((entry) => ({
    key: entry.sessionId,
    href: canvasBoardHref(entry.sessionId, true),
    title: entry.title,
    updatedAt: entry.updatedAt,
    availableOffline: true,
    stage: appStageOf(entry.sessionId, nodes.get(entry.sessionId)),
  }));
}

/** The device's board list — the same two replica lists the rail reads (`useRecentBoards`). */
async function readDeviceBoardCards(): Promise<CanvasCard[]> {
  const [pending, workspace] = await Promise.all([listLocalCreationSessions(), listWorkspaceBoards()]);
  const entries = [...pending, ...workspace];
  // One objects-only read for every held board; a board that fails to read is reported alone.
  const { nodes, failed } = await readHeldBoardNodes(entries.map((entry) => entry.sessionId));
  for (const failure of failed) reportHeldBoardReadFailure(failure.boardId, failure.error);
  return deviceBoardCards(entries, nodes);
}

/**
 * The boards this device holds — a guest's, a no-workspace account's and the workspace's own — so the
 * list is whole with no workspace and with no network. Each opens from the device shell while offline.
 * The canvas library shows it only where the workspace library cannot list boards, so it never asks
 * the server.
 */
export function useDeviceBoardCards(): CanvasCard[] {
  // The canvas tree has no AuthProvider in every host: the viewer session answers either way.
  const { ready: authReady } = useViewerSession();
  const [cards, setCards] = useState<CanvasCard[]>([]);
  const online = useBrowserOnline();

  useEffect(() => {
    if (!authReady) return undefined;
    let cancelled = false;
    readDeviceBoardCards()
      .then((next) => { if (!cancelled) setCards(next); })
      .catch((error: unknown) => void reportBackgroundFailure({ title: 'CanvasDeviceBoardsFailed', message: error instanceof Error ? error.message : String(error), level: 'warning' }));
    return () => { cancelled = true; };
  }, [authReady]);

  // A board held on this device opens from its replica while offline (the device shell), its server page otherwise.
  return useMemo(() => cards.map((card) => ({ ...card, href: canvasBoardHref(card.key, online) })), [cards, online]);
}

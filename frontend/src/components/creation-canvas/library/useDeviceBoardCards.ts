// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { useViewerSession } from '@/lib/viewerSession';
import { listPendingDrafts, listWorkspaceBoards, readHeldBoardNodes, subscribeDraftBound, type LocalCreationEntry } from '@/lib/pendingWork';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { followDeviceRead, keepEqual } from '@/lib/localFirst/followDeviceRead';
import { reportBackgroundFailure } from '@/lib/reportError';
import { canvasBoardHref } from '@/lib/canvas/canvasHost';
import type { CanvasCard } from './CanvasCardList';
import { appStageOf } from './canvasAppFilter';
import { reportHeldBoardReadFailure } from './useHeldBoardNodes';

/**
 * One card per board this device holds — every board, app or not — staged from its own objects
 * (`appStageOf`). A board whose objects could not be read is still listed (it is still there), at
 * its chosen stage or `make`. A board in `pendingIds` was never saved to a workspace (`pendingSave`).
 */
export function deviceBoardCards(entries: readonly LocalCreationEntry[], nodes: ReadonlyMap<string, readonly ReadinessNode[]>, pendingIds?: ReadonlySet<string>): CanvasCard[] {
  return entries.map((entry) => ({
    key: entry.sessionId,
    href: canvasBoardHref(entry.sessionId, true),
    title: entry.title,
    updatedAt: entry.updatedAt,
    availableOffline: true,
    stage: appStageOf(entry.sessionId, nodes.get(entry.sessionId)),
    pendingSave: pendingIds?.has(entry.sessionId) ?? false,
    folder: entry.folder ?? null,
  }));
}

interface DeviceBoards { cards: CanvasCard[]; pending: LocalCreationEntry[] }
type BoardScope = 'device' | 'pending';

/** The device's board list — the same two replica lists the rail reads (`useRecentBoards`). */
async function readDeviceBoardCards(scope: BoardScope): Promise<DeviceBoards> {
  const [drafts, workspace] = await Promise.all([listPendingDrafts(), scope === 'device' ? listWorkspaceBoards() : []]);
  // A bind can commit between the two reads. The workspace copy wins.
  const saved = new Set(workspace.map((board) => board.sessionId));
  const pending = drafts.filter((draft) => !saved.has(draft.sessionId));
  const pendingIds = new Set(pending.map((draft) => draft.sessionId));
  if (scope === 'pending') return { cards: deviceBoardCards(pending, new Map(), pendingIds), pending };
  const entries = [...pending, ...workspace];
  const { nodes, failed } = await readHeldBoardNodes(entries.map((entry) => entry.sessionId));
  // Report a failed batch once, keeping a representative cause.
  const [first] = failed;
  if (first) reportHeldBoardReadFailure(first.boardId, first.error);
  return { cards: deviceBoardCards(entries, nodes, pendingIds), pending };
}

const EMPTY: DeviceBoards = { cards: [], pending: [] };

/**
 * The boards this device holds — a guest's, a no-workspace account's and the workspace's own — so the
 * list is whole with no workspace and with no network. Each opens from the device shell while offline.
 * The canvas library shows it only where the workspace library cannot list boards, so it never asks
 * the server. It follows the replica: a rename the rail finishes after this list was read shows here too.
 */
export function useDeviceBoards(scope: BoardScope = 'device'): DeviceBoards & { refresh: () => void; failed: boolean } {
  const t = useTranslations('creationCanvas');
  // The canvas tree has no AuthProvider in every host: the viewer session answers either way.
  const { ready: authReady, tenantId } = useViewerSession();
  const [result, setResult] = useState<{ tenantId: typeof tenantId; boards: DeviceBoards } | null>(null);
  const boards = authReady && result && result.tenantId === tenantId ? result.boards : EMPTY;
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const online = useBrowserOnline();
  /** Re-read the replicas — after a rename, move, merge or delete of a board held here. */
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    if (!authReady) return undefined;
    let cancelled = false;
    // A claim can finish before or after the initial read. Never restore stale local actions.
    const bound = new Set<string>();
    const reconcile = (next: DeviceBoards): DeviceBoards => {
      if (!bound.size) return next;
      return {
        pending: next.pending.filter((draft) => !bound.has(draft.sessionId)),
        cards: scope === 'pending'
          ? next.cards.filter((card) => !bound.has(card.key))
          : next.cards.map((card) => bound.has(card.key) ? { ...card, pendingSave: false } : card),
      };
    };
    const unsubscribe = subscribeDraftBound((id) => {
      bound.add(id);
      setResult((previous) => previous && { ...previous, boards: reconcile(previous.boards) });
    });
    const follow = followDeviceRead(() => readDeviceBoardCards(scope)
      .then((next) => {
        if (cancelled) return;
        setFailed(false);
        setResult((previous) => keepEqual(previous, { tenantId, boards: reconcile(next) }));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setResult(null);
        setFailed(true);
        void reportBackgroundFailure({ title: 'CanvasDeviceBoardsFailed', message: error instanceof Error ? error.message : String(error), level: 'warning' });
      }));
    return () => { cancelled = true; unsubscribe(); follow.stop(); };
  }, [authReady, tenantId, revision, scope]);

  // A board held on this device opens from its replica while offline (the device shell), its server page otherwise.
  const cards = useMemo(() => boards.cards.map((card) => ({ ...card, title: card.title || t('untitledSession'), href: canvasBoardHref(card.key, online) })), [boards.cards, online, t]);
  const pending = useMemo(() => boards.pending.map((draft) => ({ ...draft, title: draft.title || t('untitledSession') })), [boards.pending, t]);
  return { cards, pending, refresh, failed };
}

/** Just the cards of {@link useDeviceBoards}. */
export function useDeviceBoardCards(): CanvasCard[] {
  return useDeviceBoards().cards;
}

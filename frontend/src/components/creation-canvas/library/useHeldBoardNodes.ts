// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useEffect, useMemo, useRef, useState } from 'react';
import { readHeldBoardNodes } from '@/lib/pendingWork';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import type { CanvasPhase } from '@/lib/canvasPhases';
import { reportBackgroundFailure } from '@/lib/reportError';
import { heldAppStageOf, narrowByAppStage, type CanvasAppFilter } from './canvasAppFilter';

const NONE: ReadonlyMap<string, readonly ReadinessNode[]> = new Map();

/** Report one board whose objects could not be read; the other boards are unaffected. */
export function reportHeldBoardReadFailure(boardId: string, error: unknown): void {
  void reportBackgroundFailure({
    title: 'HeldBoardNodesFailed',
    message: `${boardId}: ${error instanceof Error ? error.message : String(error)}`,
    level: 'warning',
  });
}

/**
 * The objects of every listed board this device HOLDS, keyed by session id — so a library row's
 * app stage is read from what is on the board (`heldAppStageOf`), the same answer the canvas and
 * the "Your apps" grid give.
 *
 * One bulk, objects-only read (`readHeldBoardNodes`) per change, and only for ids not read before:
 * paging in more rows reads the new rows only. A board the device does not hold is remembered as
 * absent (its stage falls back to the chosen one, else `make`). A board whose read fails is
 * reported once, on its own, and stages like an absent one; every other board still stages. When
 * the whole read fails, every id is reported and read again on the next change of `sessionIds`.
 * Off (`enabled` false) it reads nothing.
 *
 * A board read once is not read forever: the hook follows the replica's own change notification
 * (`store.subscribe`, the one every board surface follows) and forgets each board a commit touched
 * (`boardsTouchedBy`), so that board alone is read again and its stage follows its objects.
 */
export function useHeldBoardNodes(sessionIds: readonly string[], enabled: boolean): ReadonlyMap<string, readonly ReadinessNode[]> {
  /** Every id read so far: its objects, or null when this device does not hold it. */
  const seen = useRef(new Map<string, readonly ReadinessNode[] | null>());
  const [held, setHeld] = useState<ReadonlyMap<string, readonly ReadinessNode[]>>(NONE);
  /** Bumped when a store change made some `seen` ids stale (they were dropped from `seen`). */
  const [staled, setStaled] = useState(0);
  const unread = useMemo(
    () => (enabled ? [...new Set(sessionIds)].filter((id) => !seen.current.has(id)).sort() : []),
    // `held` changes after each read, which is when `seen` has grown; `staled` when it shrank.
    [enabled, sessionIds, held, staled],
  );
  const key = unread.join('\n');
  // The runtime exists once the first read booted it: follow it from then on.
  const hasRead = held !== NONE;

  useEffect(() => {
    if (!enabled || !hasRead) return undefined;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void Promise.all([
      import('@/lib/localFirst/studioRuntime'),
      import('@/domains/canvas/infrastructure/localFirst/boardObjectsRead'),
    ])
      .then(async ([{ bootedStudioRuntime }, { boardsTouchedBy }]) => {
        const runtime = await bootedStudioRuntime();
        if (cancelled || !runtime) return;
        unsubscribe = runtime.store.subscribe((change) => {
          const touched = boardsTouchedBy(change, seen.current);
          if (!touched.length) return;
          for (const id of touched) seen.current.delete(id);
          setStaled((count) => count + 1);
        });
      })
      .catch((error: unknown) => reportHeldBoardReadFailure('(change notification)', error));
    return () => { cancelled = true; unsubscribe?.(); };
  }, [enabled, hasRead]);

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    const ids = key.split('\n');
    readHeldBoardNodes(ids)
      .then(({ nodes, failed }) => {
        for (const failure of failed) reportHeldBoardReadFailure(failure.boardId, failure.error);
        // A failed board is remembered as unstaged, like one not held: re-reading it on the state
        // change below would loop on a record that stays unreadable.
        for (const id of ids) seen.current.set(id, nodes.get(id) ?? null);
        if (cancelled) return;
        const next = new Map<string, readonly ReadinessNode[]>();
        for (const [id, boardNodes] of seen.current) if (boardNodes) next.set(id, boardNodes);
        setHeld(next);
      })
      .catch((error: unknown) => { for (const id of ids) reportHeldBoardReadFailure(id, error); });
    return () => { cancelled = true; };
  }, [key]);

  return enabled ? held : NONE;
}

/**
 * Library rows narrowed to an app stage, each board this device holds staged from its own objects
 * (a running app reads Live) — the way the canvas and the device list stage it — and every other
 * board from the frontier its server row reported (`frontier`). `all` reads nothing.
 */
export function useRowsAtAppStage<T extends { sessionId: string | null; frontier?: CanvasPhase | null }>(rows: readonly T[], stage: CanvasAppFilter): T[] {
  const ids = useMemo(() => rows.flatMap((row) => (row.sessionId ? [row.sessionId] : [])), [rows]);
  const held = useHeldBoardNodes(ids, stage !== 'all');
  return useMemo(() => narrowByAppStage(rows, stage, heldAppStageOf(held)), [rows, stage, held]);
}

/*
 * No `'use client'`: a hook, imported only by `WorldSessionsContext.tsx`.
 */
import { useEffect, useState } from 'react';
import { boardExtentOf, readSessionArea, sessionMarksOf, storedObjectBox, type WorldSessionRow } from '@builderforce/creation-canvas-contract';
import { persistedGraphFromBoard } from '@/domains/canvas/domain/canvasBoard';
import { followDeviceRead, keepEqual } from '@/lib/localFirst/followDeviceRead';
import { clearPutAwayDrafts, listPendingDrafts, readHeldBoardNodes, reportStudioFailure } from '@/lib/pendingWork';

/** This device's drafts as the workspace lists its own sessions: the same row, so the one rule lays both. */
async function readDrafts(): Promise<WorldSessionRow[]> {
  const drafts = await listPendingDrafts();
  const { nodes, failed } = await readHeldBoardNodes(drafts.map(({ sessionId }) => sessionId));
  // A draft whose objects cannot be read still stands, as an empty one.
  const [first] = failed;
  if (first) void reportStudioFailure('useDraftSessions.objects', first.error);
  return drafts.map(({ sessionId, title, createdAt, updatedAt, worldArea }) => {
    const { objects } = persistedGraphFromBoard({ nodes: nodes.get(sessionId) ?? [], edges: [] }), marks = sessionMarksOf(objects);
    return {
      id: sessionId, title, createdAt: createdAt ?? updatedAt, worldArea: readSessionArea(worldArea),
      objectCount: objects.length, extent: boardExtentOf(objects.map(storedObjectBox)), ...(marks.length > 0 && { marks }),
      needsYou: 0, running: false, canEdit: true,
    };
  });
}

/** The drafts only this device has, a guest's and a signed-in person's alike, kept current. Null until they are read. */
export function useDraftSessions(): readonly WorldSessionRow[] | null {
  const [drafts, setDrafts] = useState<readonly WorldSessionRow[] | null>(null);
  useEffect(() => {
    let current = true;
    void clearPutAwayDrafts();
    const follow = followDeviceRead(() => readDrafts()
      .then((next) => { if (current) setDrafts((previous) => keepEqual(previous, next)); })
      .catch((error: unknown) => {
        if (current) setDrafts((previous) => previous ?? []);
        void reportStudioFailure('useDraftSessions', error);
      }));
    return () => { current = false; follow.stop(); };
  }, []);
  return drafts;
}

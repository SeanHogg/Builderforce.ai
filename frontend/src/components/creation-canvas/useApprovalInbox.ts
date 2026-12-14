import { useLayoutEffect, useMemo, useRef } from 'react';
import { approvalInboxOf, reviewPendingChanges, type ApprovalInboxItem, type ReviewVerdict } from '@/lib/canvas/approvalInbox';
import { pendingApprovals, type Actor } from '@/lib/canvasApprovalGate';
import { useCanvasBoardBridge } from './canvasBoardBridge';

export function useApprovalInbox() {
  const board = useCanvasBoardBridge();
  const objects = board?.objects;
  const items = useMemo(() => (objects ? approvalInboxOf(objects) : []), [objects]);
  const viewer = board?.viewer ?? null;
  const reviewer = useMemo<Actor | null>(
    () => (viewer ? { kind: 'human', ref: viewer.userId, name: viewer.displayName } : null),
    [viewer],
  );
  const current = useRef({ board, reviewer });
  useLayoutEffect(() => { current.current = { board, reviewer }; }, [board, reviewer]);
  const decide = (item: ApprovalInboxItem, verdict: ReviewVerdict) => {
    const { board, reviewer } = current.current;
    const object = board?.objects.find(candidate => candidate.id === item.objectId);
    if (!board?.edits || !reviewer || !object) return;
    const ids = new Set(pendingApprovals(object.data).map(change => change.id));
    if (ids.size !== item.pending.length || item.pending.some(change => !ids.has(change.id))) return;
    const outcome = reviewPendingChanges(object.data, reviewer, new Date().toISOString(), verdict);
    if (outcome.ok) board.edits.patch(item.objectId, outcome.patch);
    return outcome;
  };
  return { board, items, reviewer, decide };
}

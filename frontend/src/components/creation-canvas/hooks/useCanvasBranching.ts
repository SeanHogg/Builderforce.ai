/** Branching a board and reviewing the merge back into its parent. */
import { canvasSessionPath } from '@/lib/canvas/canvasHost';
import { useCallback } from 'react';
import { UNNAMED_SESSION, givenBoardName } from '@builderforce/creation-canvas-contract';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { canvasNavigate } from '@/lib/canvasHost';
import { faultText } from '@/lib/apiClient';
import { flowFromSession } from '../canvasBoardLoad';
import type { MergeItem } from '../canvasBoardTypes';
import { declareChosenRooms, defaultMergeChoice } from '../mergeRooms';
import { persistedGraphFromBoard } from '@/domains/canvas/domain/canvasBoard';
import { useCanvasBranchingSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/** `awaitingText` says why the server cannot be asked about the session, when it cannot (`useAwaitingServerText`). */
export function useCanvasBranching(awaitingText: string | null = null) {
  const { branchParentId, mergeReview, setMergeReview } = useCanvasBranchingSlice();
  const { title } = useCanvasViewSlice();
  const { t } = useCanvasI18nSlice();
  const { nodes, edges } = useCanvasGraph();
  const { setNotice } = useCanvasNoticeWriters();
  const { sessionId, persistence, requireAccount } = useCanvasSessionFacts();
  const createBranch = useCallback(() => {
    if (persistence !== 'server') { requireAccount('branch', 'Create an account to branch this canvas', 'Branches need durable version history so you can compare and merge safely without losing your local work.'); return; }
    if (awaitingText) { setNotice(awaitingText); return; }
    setNotice(t('noticeCreatingBranch'));
    const given = givenBoardName(title);
    // A branch of a board nobody named is unnamed too, so each person reads the default in their own language.
    void creationSessionsApi.branch(sessionId, given === undefined ? UNNAMED_SESSION : `${given} — branch`).then(async ({ session }) => {
      canvasNavigate(canvasSessionPath(session.id));
    }).catch((error) => setNotice(faultText(error, t('noticeCreateBranchFailed'))));
  }, [awaitingText, persistence, requireAccount, sessionId, setNotice, t, title]);

  const prepareMerge = useCallback(() => {
    if (!branchParentId || persistence !== 'server') return;
    setNotice(t('noticeComparingBranch'));
    void creationSessionsApi.get(branchParentId).then((detail) => {
      const parent = flowFromSession(detail);
      const unused = new Set(parent.nodes.map((node) => node.id));
      const items = nodes.map((source, index): MergeItem => {
        const target = parent.nodes.find((candidate) => unused.has(candidate.id) && candidate.data.kind === source.data.kind && ((source.data.resourceId && candidate.data.resourceId === source.data.resourceId) || candidate.data.title === source.data.title)) ?? null;
        if (target) unused.delete(target.id);
        return { key: `${source.data.kind}:${source.data.resourceId || source.data.title}:${index}`, source, target, choice: defaultMergeChoice({ source, target }) };
      });
      setMergeReview({ parentId: branchParentId, parentRevision: detail.session.canvasRevision, parentNodes: parent.nodes, parentEdges: parent.edges, items });
      setNotice(t('noticeDecisionsReady', { count: items.length }));
    }).catch((error) => setNotice(faultText(error, t('noticeCompareBranchFailed'))));
  }, [branchParentId, nodes, persistence, setMergeReview, setNotice, t]);

  const applyMerge = useCallback(() => {
    if (!mergeReview) return;
    const consumedTargets = new Set(mergeReview.items.map((item) => item.target?.id).filter((id): id is string => !!id));
    const idMap = new Map<string, string>();
    const merged = mergeReview.items.map((item) => {
      const id = item.target?.id ?? crypto.randomUUID(); idMap.set(item.source.id, id);
      return item.choice === 'parent' && item.target ? item.target : { ...item.source, id };
    });
    mergeReview.parentNodes.filter((node) => !consumedTargets.has(node.id)).forEach((node) => merged.push(node));
    const branchEdges = edges.filter((edge) => idMap.has(edge.source) && idMap.has(edge.target)).map((edge) => ({ ...edge, id: crypto.randomUUID(), source: idMap.get(edge.source)!, target: idMap.get(edge.target)! }));
    const parentOnly = new Set(merged.filter((node) => !consumedTargets.has(node.id)).map((node) => node.id));
    const retainedEdges = mergeReview.parentEdges.filter((edge) => parentOnly.has(edge.source) || parentOnly.has(edge.target));
    const graph = persistedGraphFromBoard({ nodes: merged, edges: [...retainedEdges, ...branchEdges] });
    setNotice(t('noticeApplyingMerge'));
    void creationSessionsApi.saveGraph(mergeReview.parentId, { ...graph, objects: declareChosenRooms(mergeReview.items, graph.objects),expectedRevision: mergeReview.parentRevision }).then(() => { canvasNavigate(canvasSessionPath(mergeReview.parentId)); })
      .catch((error) => setNotice(error?.code === 'OBJECT_LOCKED' ? t('noticeObjectLocked') : faultText(error, t('noticeMergeFailed'))));
  }, [edges, mergeReview, setNotice, t]);
  return { createBranch, prepareMerge, applyMerge };
}

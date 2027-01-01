/** Résumé objects — tailor, detach, and manage share links. */
import { type RefObject, useCallback } from 'react';
import type { CreationNodeData } from '../types';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasSelection, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/**
 * The board, the session, the scope and the translator are read from context; only the turn door (`startCanvasTurnRef`, a sibling hook's
 * result) is carried, and why the server cannot be asked about the session, when it cannot (`useAwaitingServerText`).
 */
export function useCanvasResumeShares({ startCanvasTurnRef, awaitingText = null }: { startCanvasTurnRef: RefObject<(text?: string) => void>; awaitingText?: string | null }) {
  const { setScopeMode } = useCanvasViewSlice();
  const { t } = useCanvasI18nSlice();
  const { setNodes } = useCanvasGraph();
  const { setNotice } = useCanvasNoticeWriters();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { persistence, sessionId } = useCanvasSessionFacts();
  const tailorResumeFromNode = useCallback((nodeId: string, request: string) => {
    setSelectedId(nodeId);
    setSelectedIds([nodeId]);
    setScopeMode('selection');
    // Selection/scope are React state. Start the turn after that state commits so
    // the Recruiter receives the intended résumé, not the previous canvas scope.
    window.setTimeout(() => startCanvasTurnRef.current(`Target Canvas resume object ID: ${nodeId}\n\n${request}`), 0);
  }, [setScopeMode, setSelectedId, setSelectedIds, startCanvasTurnRef]);
  const detachResumeFromNode = useCallback((nodeId: string, detachedData: Partial<CreationNodeData>) => {
    const detachedId = crypto.randomUUID();
    setNodes((current) => {
      const source = current.find((node) => node.id === nodeId);
      if (!source) return current;
      return [...current, { ...source, id: detachedId, selected: true, position: { x: source.position.x + 64, y: source.position.y + 64 }, data: { ...source.data, ...detachedData } }];
    });
    setSelectedId(detachedId);
    setSelectedIds([detachedId]);
  }, [setNodes, setSelectedId, setSelectedIds]);
  const createResumeShare = useCallback(async (nodeId: string, kind: 'view' | 'embed') => {
    if (persistence !== 'server') throw new Error(t('resumeShareSaveFirst'));
    if (awaitingText) throw new Error(awaitingText);
    const share = await creationSessionsApi.resumeShares.create(sessionId, nodeId);
    const path = kind === 'embed' ? share.embedPath : share.viewPath;
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    setNotice(t(kind === 'embed' ? 'resumeEmbedCopied' : 'resumeLinkCopied'));
  }, [awaitingText, persistence, sessionId, setNotice, t]);
  const listResumeShares = useCallback((nodeId: string) => persistence === 'server' && !awaitingText
    ? creationSessionsApi.resumeShares.list(sessionId, nodeId).then((result) => result.shares)
    : Promise.resolve([]), [awaitingText, persistence, sessionId]);
  const revokeResumeShare = useCallback(async (nodeId: string, shareId: string) => {
    await creationSessionsApi.resumeShares.revoke(sessionId, nodeId, shareId);
    setNotice(t('resumeShareRevoked'));
  }, [sessionId, setNotice, t]);
  return { tailorResumeFromNode, detachResumeFromNode, createResumeShare, listResumeShares, revokeResumeShare };
}

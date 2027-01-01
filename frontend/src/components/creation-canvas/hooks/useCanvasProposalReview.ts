/** Reviewing what a turn proposed — auto-apply, apply, reject. */
import { useCallback, useEffect } from 'react';
import type { CreationFlowNode } from '../CreationNode';
import { executeModelComparison } from '@/lib/modelComparison';
import type { ProposedCanvasChange } from '@/domains/canvas/domain/canvasChange';
import { persistCanonicalProjectPrd } from '../canvasProjectSync';
import { canvasPlacementFlags } from '@/domains/canvas/domain/canvasObject';
import { associateBrainWithArtifacts } from '@/domains/canvas/domain/canvasBoard';
import { provenanceTargets } from '@/domains/canvas/domain/canvasProvenance';
import { leadsToRoom } from '@/lib/canvas/roomCreations';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasRefsSlice, useCanvasSelection, useCanvasSurfaceSlice, useCanvasTurnSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useBoardCamera } from '../boardCamera';
import { frameCanvasCards } from '../frameCanvasCards';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDockSlice, useSessionProposalsSlice, useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasComposerRuntime, useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import { useLatestCallback } from '@/hooks/useLatestCallback';
import { useOneWindowPrompt } from './useOneWindowPrompt';

/** The board, the session, the host and the proposal queue are read from context; only the turn starter (`evaluateCanvas`, a sibling hook's result) is carried. */
export function useCanvasProposalReview({ evaluateCanvas }: { evaluateCanvas: (promptOverride?: string) => void }) {
  const { initialFocusId, initialPrompt } = useCanvasHost();
  const { stage } = useCanvasSync();
  const { entryApp } = useCanvasLensScope();
  // A lens is creating the board's app (pending and not failed): the FIRST turn waits for it, so it starts on a board that has a build to write into.
  const entryAppPending = entryApp.pending;
  const { setAutoApplyMode } = useCanvasComposerRuntime();
  const { comparisonModelIds, setSurface } = useCanvasSurfaceSlice();
  const { describeTurnError, thinking } = useCanvasTurnSlice();
  const { hydratedRef, initialPromptSubmittedRef, modelComparisonStartedRef } = useCanvasRefsSlice();
  const { timeline } = useSessionTimelineSlice();
  const { proposedChanges, setProposedChanges, acceptedProposalIds, setAcceptedProposalIds, autoApplyPending, setAutoApplyPending, setPendingBrainActions } = useSessionProposalsSlice();
  const { t } = useCanvasI18nSlice();
  const { nodes, setNodes, setEdges } = useCanvasGraph();
  const { selectedId, setSelectedId } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { layoutViewportRef } = useCanvasFlowRefs();
  const camera = useBoardCamera();
  const { sessionId, persistence } = useCanvasSessionFacts();
  // A World its host draws has no chat to show a turn in: it starts none by itself. The session's chat does.
  const inHostWorld = useHostWorldPorts() !== null;
  const sendOnce = useOneWindowPrompt(sessionId);
  const { phoneViewport } = useCanvasViewSlice();
  const { setBrainDock } = useSessionDockSlice();
  /** The prompt a board was started with: its chat opens beside it to show the answer. Not stored, so the next board opens as the person
   *  left it, and never on a phone, where the chat would cover the board. */
  const sendFirstPrompt = useLatestCallback((request: string) => {
    if (!phoneViewport) setBrainDock((current) => (current.open ? current : { ...current, open: true }));
    evaluateCanvas(request);
  });
  useEffect(() => {
    if (inHostWorld || !hydratedRef.current || modelComparisonStartedRef.current || comparisonModelIds.length < 2) return;
    const initial = timeline.find((message) => message.clientMessageId.startsWith('initial:') || message.clientMessageId.startsWith('claim:'));
    if (!initial?.body.trim()) return;
    const completed = nodes.filter((node) => node.data.comparisonPrompt === initial.body && node.data.comparisonState === 'completed');
    if (comparisonModelIds.every((model) => completed.some((node) => node.data.comparisonModel === model))) {
      modelComparisonStartedRef.current = true;
      return;
    }

    modelComparisonStartedRef.current = true;
    initialPromptSubmittedRef.current = true;
    const promptId = `comparison-prompt:${sessionId}`;
    const resultIds = new Map(comparisonModelIds.map((model, index) => [model, `comparison-result:${index}:${sessionId}`]));
    const promptNode: CreationFlowNode = {
      id: promptId,
      type: 'creation',
      position: { x: 100, y: 180 },
      data: {
        kind: 'chat',
        title: t('comparison.promptTitle'),
        subtitle: initial.body,
        status: t('comparison.sharedPrompt'),
        comparisonPrompt: initial.body,
      },
    };
    const resultNodes: CreationFlowNode[] = comparisonModelIds.map((model, index) => ({
      id: resultIds.get(model)!,
      type: 'creation',
      position: { x: 620, y: 60 + index * 280 },
      data: {
        kind: 'document',
        title: model,
        subtitle: t('comparison.responseFrom', { model }),
        status: t('comparison.executing'),
        model,
        comparisonModel: model,
        comparisonPrompt: initial.body,
        comparisonState: 'running',
        markdown: t('comparison.executingWith', { model }),
      },
    }));
    setNodes([promptNode, ...resultNodes]);
    setEdges(comparisonModelIds.map((model) => ({
      id: `comparison-edge:${resultIds.get(model)}`,
      source: promptId,
      target: resultIds.get(model)!,
      type: 'smoothstep',
      label: t('comparison.executesWith', { model }),
      animated: true,
    })));
    setNotice(t('comparison.runningCount', { count: comparisonModelIds.length }));

    void Promise.all(comparisonModelIds.map(async (model) => {
      try {
        const output = await executeModelComparison({ prompt: initial.body, model, persistence });
        setNodes((current) => current.map((node) => node.id === resultIds.get(model) ? {
          ...node,
          data: {
            ...node.data,
            status: t('comparison.completed'),
            comparisonState: 'completed',
            markdown: output || t('comparison.emptyOutput'),
          },
        } : node));
      } catch (error) {
        setNodes((current) => current.map((node) => node.id === resultIds.get(model) ? {
          ...node,
          data: {
            ...node.data,
            status: t('comparison.failed'),
            comparisonState: 'failed',
            markdown: describeTurnError(error, 'noticeBrainFailed'),
          },
        } : node));
      }
    })).then(() => {
      setNotice(t('comparison.finished'));
    });
  }, [comparisonModelIds, describeTurnError, hydratedRef, inHostWorld, initialPromptSubmittedRef, modelComparisonStartedRef, nodes, persistence, sessionId, setEdges, setNodes, setNotice, t, timeline]);

  useEffect(() => {
    if (inHostWorld || comparisonModelIds.length >= 2) return;
    if (!hydratedRef.current || initialPromptSubmittedRef.current || thinking || entryAppPending) return;
    const initial = timeline.find((message) => message.clientMessageId.startsWith('initial:') || message.clientMessageId.startsWith('claim:'));
    if (!initial || timeline.some((message) => message.messageRole === 'assistant')) return;
    initialPromptSubmittedRef.current = true;
    // Sent as an override and NOT copied into the composer: the turn lands in the
    // transcript as the first message, and a box still holding the same sentence read
    // as a prompt nobody had sent (the override path never clears the composer).
    sendOnce(initial.clientMessageId, () => sendFirstPrompt(initial.body));
  }, [comparisonModelIds.length, entryAppPending, thinking, timeline, sendFirstPrompt, hydratedRef, inHostWorld, initialPromptSubmittedRef, sendOnce]);

  useEffect(() => {
    const request = initialPrompt?.trim();
    if (inHostWorld || !request || !hydratedRef.current || initialPromptSubmittedRef.current || thinking || entryAppPending) return;
    if (initialFocusId && selectedId !== initialFocusId) return;
    initialPromptSubmittedRef.current = true;
    // Same as above: the entry prompt is sent, not left standing in the composer.
    sendOnce(`entry:${request}`, () => sendFirstPrompt(request));
  }, [entryAppPending, sendFirstPrompt, hydratedRef, inHostWorld, sendOnce, initialFocusId, initialPrompt, initialPromptSubmittedRef, selectedId, thinking]);

  const applyProposedChanges = useCallback(async () => {
    const selected = proposedChanges.filter((change) => acceptedProposalIds.has(change.id));
    const additions = selected.filter((change): change is Extract<ProposedCanvasChange, { type: 'object.add' }> => change.type === 'object.add');
    const updates = selected.filter((change): change is Extract<ProposedCanvasChange, { type: 'object.update' }> => change.type === 'object.update');
    const deletions = selected.filter((change): change is Extract<ProposedCanvasChange, { type: 'object.delete' }> => change.type === 'object.delete');
    const layouts = selected.filter((change): change is Extract<ProposedCanvasChange, { type: 'object.layout' }> => change.type === 'object.layout');
    const actions = selected.filter((change): change is Extract<ProposedCanvasChange, { type: 'object.action' }> => change.type === 'object.action');
    const connectionAdditions = selected.filter((change): change is Extract<ProposedCanvasChange, { type: 'connection.add' }> => change.type === 'connection.add');
    const connectionUpdates = selected.filter((change): change is Extract<ProposedCanvasChange, { type: 'connection.update' }> => change.type === 'connection.update');
    const connectionDeletions = selected.filter((change): change is Extract<ProposedCanvasChange, { type: 'connection.delete' }> => change.type === 'connection.delete');
    const deletedObjectIds = new Set(deletions.map((change) => change.objectId));
    const deletedConnectionIds = new Set(connectionDeletions.map((change) => change.connectionId));
    let materializedAdditions = additions;
    const canonicalPrds = additions.filter((change) => change.node.data.kind === 'prd' && change.node.data.canonicalPrdPending === true);
    if (canonicalPrds.length) {
      setNotice(t('noticeSavingPrd'));
      try {
        materializedAdditions = await Promise.all(additions.map(async (change) => {
          if (!canonicalPrds.includes(change)) return change;
          return { ...change, node: await persistCanonicalProjectPrd(change.node) };
        }));
      } catch (error) {
        setNotice(error instanceof Error ? t('noticePrdNotSavedReason', { reason: error.message }) : t('noticePrdNotSaved'));
        return;
      }
    }
    setNodes((current) => {
      const next = [...current, ...materializedAdditions.map((change) => change.node)];
      return next
        .filter((node) => !deletedObjectIds.has(node.id))
        .map((node) => updates.reduce((value, change) => value.id === change.objectId ? { ...value, data: { ...value.data, ...change.patch } } : value, node))
        .map((node) => layouts.reduce((value, change) => {
          if (value.id !== change.objectId) return value;
          const locked = change.locked ?? value.data.placementLocked === true;
          return {
            ...value,
            ...(change.position ? { position: change.position } : {}),
            ...(change.hidden != null ? { hidden: change.hidden } : {}),
            ...canvasPlacementFlags(locked),
            style: { ...value.style, ...(change.width != null ? { width: change.width } : {}), ...(change.height != null ? { height: change.height } : {}) },
            data: { ...value.data, ...(change.hidden != null ? { placementHidden: change.hidden } : {}), ...(change.locked != null ? { placementLocked: change.locked } : {}) },
          };
        }, node));
    });
    setEdges((current) => {
      const reviewed = [...current, ...connectionAdditions.map((change) => change.edge)]
        .filter((edge) => !deletedConnectionIds.has(edge.id) && !deletedObjectIds.has(edge.source) && !deletedObjectIds.has(edge.target))
        .map((edge) => connectionUpdates.reduce((value, change) => value.id === change.connectionId ? { ...value, ...(change.patch.label != null ? { label: change.patch.label } : {}), data: { ...value.data, ...(change.patch.kind ? { connectionKind: change.patch.kind } : {}) } } : value, edge));
      const brain = nodes.find((node) => node.data.kind === 'chat');
      const changedArtifactIds = [...materializedAdditions.map((change) => change.node.id), ...updates.map((change) => change.objectId), ...layouts.map((change) => change.objectId), ...actions.map((change) => change.objectId)];
      return brain && changedArtifactIds.length ? associateBrainWithArtifacts(reviewed, brain.id, provenanceTargets(changedArtifactIds, connectionAdditions.map((change) => change.edge)), 'Changed with Brain') : reviewed;
    });
    // What the turn deleted leaves the selection by itself (`useBoardSelection`).
    if (materializedAdditions.length) setSelectedId(materializedAdditions[materializedAdditions.length - 1]!.node.id);
    // A 3D creation stands in the ROOM — that is where it is walked round and opened
    // from — and a room design IS the room, so a turn that made either takes the
    // reader there, on every device.
    if (materializedAdditions.some((change) => leadsToRoom(change.node.data.kind))) setSurface('room');
    if (layoutViewportRef.current().narrow && materializedAdditions.length) {
      const brainId = nodes.find((node) => node.data.kind === 'chat')?.id;
      const focusIds = [brainId, ...materializedAdditions.map((change) => change.node.id)].filter((id): id is string => !!id);
      frameCanvasCards(camera, focusIds);
    }
    if (actions.length) setPendingBrainActions((current) => [...current, ...actions.filter((change) => !deletedObjectIds.has(change.objectId)).map(({ objectId, action }) => ({ objectId, action }))]);
    setProposedChanges([]);
    setAcceptedProposalIds(new Set());
    setNotice(canonicalPrds.length ? t('noticePrdsSavedChangesApplied', { prds: canonicalPrds.length, count: selected.length }) : t('noticeReviewedChangesApplied', { count: selected.length }));
    trackActivity('creation_change_set_applied', { sessionId, metadata: { clientSurface: canvasSurface(), commandCount: selected.length } });
  }, [acceptedProposalIds, camera, layoutViewportRef, nodes, proposedChanges, sessionId, setAcceptedProposalIds, setEdges, setNodes, setNotice, setPendingBrainActions, setProposedChanges, setSelectedId, setSurface, t]);

  useEffect(() => {
    if (!autoApplyPending || !proposedChanges.length || acceptedProposalIds.size !== proposedChanges.length) return;
    setAutoApplyPending(false);
    void applyProposedChanges();
  }, [acceptedProposalIds.size, applyProposedChanges, autoApplyPending, proposedChanges.length, setAutoApplyPending]);

  const applyAndEnableAutoApply = useCallback(() => {
    setAutoApplyMode(true);
    void applyProposedChanges();
  }, [applyProposedChanges, setAutoApplyMode]);

  const rejectProposedChanges = useCallback(() => {
    setProposedChanges([]);
    setAcceptedProposalIds(new Set());
    stage.reset();
    setAutoApplyPending(false);
    setNotice(t('noticeChangesRejected'));
  }, [setAcceptedProposalIds, setAutoApplyPending, setNotice, setProposedChanges, stage, t]);
  return { rejectProposedChanges, applyAndEnableAutoApply, applyProposedChanges };
}

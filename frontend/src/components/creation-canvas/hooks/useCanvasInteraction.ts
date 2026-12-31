/** Connection, selection, node-drag and viewport interaction on the board (the pen and the cursor are `useCanvasDrawingPointer`). */
import { useCoarsePointer } from '@/lib/useCoarsePointer';
import { useCallback, useEffect, useMemo } from 'react';
import { canvasInteractionProps } from '../canvasPointerMode';
import { flowConnectionProps } from '@/lib/flowConnection';
import { addEdge, type Connection, type NodeMouseHandler } from '@xyflow/react';
import { outletForHandle } from '@/domains/workflow/domain/stepOutlets';
import { stepConfigOf, stepKindOf } from '@/domains/workflow/domain/flowStepObject';
import { type ConnectionStyle, edgeVisuals } from '@/lib/canvasConnectionStyle';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { recordedFailure } from '@/lib/reportError';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { activeBoardSession } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { writeBrainDockPreferences } from '../brainDockPreferences';
import type { CreationFlowNode } from '../CreationNode';
import { useCanvasDrawingSlice, useCanvasGraph, useCanvasPanelsSlice, useCanvasRefsSlice, useCanvasSelection, useCanvasTurnSlice } from '../canvasBoardSlices';
import { useCanvasRoom, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDockSlice, useSessionMetricsSlice, useSessionPanelsSlice } from '../chrome/canvasSessionSlices';
import { useCanvasDrawingPointer } from './useCanvasDrawingPointer';

/** A failed outcome record never blocks the connection, but it is reported. */
const reportOutcomeFailure = recordedFailure('Recording the connection reuse outcome', undefined);

export function useCanvasInteraction() {
  const { nodes, onNodesChange, setEdges } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { sessionId, persistence } = useCanvasSessionFacts();
  const { persistSnapshot, presenceLive, sendPresence } = useCanvasRoom();
  const { currentSnapshot, framedBoardRef } = useCanvasSync();
  const { canvasGesture, connectionKind, connectionStyle, setConnectionStyleState, drawingMode } = useCanvasDrawingSlice();
  const { guestLimit } = useCanvasTurnSlice();
  const { openNodeInspector, openNodePanel, setInspectorFocus } = useCanvasPanelsSlice();
  const { hydratedRef, viewportRef } = useCanvasRefsSlice();
  const { setBrainDock } = useSessionDockSlice();
  const { setHistoryOpen } = useSessionPanelsSlice();
  const { setOutcomeMetricsOpen } = useSessionMetricsSlice();
  // What a primary drag on empty board does, and how forgiving the board is about a
  // pointer that wanders. `panAndSelectConflict` is the invariant `canvasInteractionProps`
  // guarantees, not a React Flow prop, so it is dropped before the rest is spread.
  const coarsePointer = useCoarsePointer();
  // Memoized as the REST object itself: a rest-spread at render level is a new object every render, which changed the
  // `interaction` group on every Brain stream tick and re-rendered the board flow that reads it.
  const interactionProps = useMemo(() => {
    const { panAndSelectConflict: _panAndSelectConflict, ...rest } = canvasInteractionProps({ gesture: canvasGesture, pointer: coarsePointer ? 'coarse' : 'fine', drawing: drawingMode });
    return rest;
  }, [canvasGesture, coarsePointer, drawingMode]);

  // How a drawn connection is accepted. Shared with the workflow builder, because
  // "released on the wrong side of the card and nothing happened" is one bug, not two.
  const connectionProps = useMemo(() => flowConnectionProps(coarsePointer ? 'coarse' : 'fine'), [coarsePointer]);

  const onConnect = useCallback((connection: Connection) => {
    // An arm drawn out of a step that DECIDES is labeled with the outlet it left, not
    // with the board's connection kind: that label is what the executor prunes on
    // (`WorkflowDefEdge.label`), and it is what the arrow has to READ as, because
    // "reference" on the arm out of a switch case tells nobody which case it is.
    const from = nodes.find((node) => node.id === connection.source);
    const outlet = from?.data.kind === 'flowStep'
      ? outletForHandle(stepKindOf(from.data), stepConfigOf(from.data), connection.sourceHandle)
      : null;
    setEdges((current) => addEdge({ ...connection, id: crypto.randomUUID(), ...edgeVisuals(connectionStyle), data: { connectionKind, connectionStyle }, label: outlet?.name || connectionKind }, current));
    trackActivity('creation_connection_added', { sessionId, metadata: { clientSurface: canvasSurface(), connectionKind } });
    const source = nodes.find((node) => node.id === connection.source);
    const target = nodes.find((node) => node.id === connection.target);
    if (persistence === 'server' && source && target && source.data.kind !== 'chat' && target.data.kind !== 'chat') {
      const correlationId = crypto.randomUUID();
      const metadata = { sourceKind: source.data.kind, targetKind: target.data.kind, connectionKind };
      void creationSessionsApi.recordOutcome(sessionId, { correlationId, action: 'output.reuse', phase: 'started', artifactId: source.id, metadata }).catch(reportOutcomeFailure);
      void creationSessionsApi.recordOutcome(sessionId, { correlationId, action: 'output.reuse', phase: 'reused', artifactId: source.id, metricKey: 'outputs_reused', metricValue: 1, unit: 'count', metadata }).catch(reportOutcomeFailure);
    }
  }, [connectionKind, connectionStyle, nodes, persistence, sessionId, setEdges]);

  /**
   * Choose the connector style — and RESTYLE what is selected.
   *
   * A style control that only armed the next draw would be unusable on a diagram that
   * already exists: the way a person restyles an arrow is to select it and pick, which
   * is what every drawing tool has taught them. So one press does both, and the same
   * `edgeVisuals` translation runs for the new edge and the existing ones — three call
   * sites computing that themselves would be three edges that look different while
   * claiming one style.
   */
  const setConnectionStyle = useCallback((patch: Partial<ConnectionStyle>) => {
    setConnectionStyleState((current) => {
      const next = { ...current, ...patch };
      setEdges((edges) => {
        if (!edges.some((edge) => edge.selected)) return edges;
        return edges.map((edge) => (edge.selected
          ? { ...edge, ...edgeVisuals(next), data: { ...(edge.data ?? {}), connectionStyle: next } }
          : edge));
      });
      return next;
    });
  }, [setConnectionStyleState, setEdges]);

  /** Selecting the Brain Object reveals the dock instead of a second transcript. */
  const openBrainDock = useCallback(() => setBrainDock((current) => {
    if (current.open) return current;
    const next = { ...current, open: true };
    writeBrainDockPreferences(next);
    return next;
  }), [setBrainDock]);

  /**
   * A guest wall is the answer to something they just asked, and the answer — the
   * refusal and the account that clears it — lives on the Brain surface. Reveal it,
   * or a visitor with Brain closed gets a one-line notice and no way forward.
   */
  useEffect(() => { if (guestLimit) openBrainDock(); }, [guestLimit, openBrainDock]);

  const onNodeClick: NodeMouseHandler<CreationFlowNode> = useCallback((event, node) => {
    setHistoryOpen(false); setOutcomeMetricsOpen(false);
    setInspectorFocus(null); setSelectedId(node.id); if (!node.selected) setSelectedIds([node.id]);
    if (node.data.kind === 'chat') openBrainDock();
    // Selecting a card opens the panel ANCHORED to it, SHORT. Everything else about the
    // object is one press away in the same panel, which is the whole reason the short
    // reading can afford to be short.
    //
    // `resume` opens it WIDE instead. The card now shows only the rendered document (no
    // fields left to put in a compact panel at all — see `ResumeInspectorSection`), so
    // the short reading would open on every click with nothing in it but the control
    // that widens it.
    if (node.data.kind === 'resume') { openNodeInspector(node.id, null, event.currentTarget instanceof Element ? event.currentTarget.getBoundingClientRect() : undefined); return; }
    if (node.data.kind !== 'chat' && event.currentTarget instanceof Element) {
      openNodePanel(node.id, 'config', event.currentTarget.getBoundingClientRect());
    }
  }, [openBrainDock, openNodeInspector, openNodePanel, setHistoryOpen, setInspectorFocus, setOutcomeMetricsOpen, setSelectedId, setSelectedIds]);
  /**
   * Node changes, plus the annotations that have to come along.
   *
   * A mark drawn ON a card is a separate node (only `data` survives the graph
   * round trip, so React Flow's own parenting cannot be used — see the note
   * where `annotatesId` is written). Without this, dragging a document left its
   * highlighting behind on the board, which is worse than not being able to
   * highlight it at all. The delta is taken from the position change itself, so
   * one drag moves the pair by exactly the same amount.
   */
  const onCanvasNodesChange = useCallback((changes: Parameters<typeof onNodesChange>[0]) => {
    const moves = changes.flatMap((change) => change.type === 'position' && change.position ? [{ id: change.id, position: change.position }] : []);
    if (!moves.length) { onNodesChange(changes); return; }
    // Anything React Flow is ALREADY moving. A selected card inside a frame that is
    // being dragged gets its own position change from the library, and adding a
    // follower for it would apply the delta twice — the card would drift out of the
    // section at double speed, which is worse than not carrying it at all.
    const alreadyMoving = new Set(moves.map((move) => move.id));
    const followers = moves.flatMap((move) => {
      const source = nodes.find((node) => node.id === move.id);
      if (!source) return [];
      const dx = move.position.x - source.position.x;
      const dy = move.position.y - source.position.y;
      if (!dx && !dy) return [];
      // An annotation follows the object it marks up; a FRAME carries everything
      // inside it. Both are "this moved, so did that", which is why they are resolved
      // in one pass — a frame full of annotated cards must not move its members and
      // leave their marks behind.
      const carried = source.data.kind === 'frame' ? new Set(framedBoardRef.current.memberIdsOf(move.id)) : null;
      return nodes
        .filter((node) => !alreadyMoving.has(node.id)
          && ((node.data.kind === 'drawing' && node.data.annotatesId === move.id) || carried?.has(node.id)))
        .map((node) => ({ id: node.id, type: 'position' as const, position: { x: node.position.x + dx, y: node.position.y + dy } }));
    });
    onNodesChange(followers.length ? [...changes, ...followers] : changes);
  }, [framedBoardRef, nodes, onNodesChange]);
  // XYFlow subscribes to this callback through its Zustand store. An inline
  // callback is a new subscription every render; immediately writing a fresh
  // `[]` back to React from that subscription can create an update-depth loop
  // on a newly hydrated local Session. Keep the subscriber stable and preserve
  // state identity when the semantic selection did not change.
  const onSelectionChange = useCallback(({ nodes: chosen }: { nodes: CreationFlowNode[] }) => {
    const ids = chosen.map((node) => node.id);
    setSelectedIds((current) => current.length === ids.length && current.every((id, index) => id === ids[index]) ? current : ids);
    const nextId = ids.length === 1 ? ids[0]! : null;
    setSelectedId((current) => current === nextId ? current : nextId);
  }, [setSelectedId, setSelectedIds]);
  const clearSelection = useCallback(() => {
    setSelectedId((current) => current == null ? current : null);
    setSelectedIds((current) => current.length ? [] : current);
  }, [setSelectedId, setSelectedIds]);
  const onViewportChange = useCallback((_event: MouseEvent | TouchEvent | null, viewport: { x: number; y: number; zoom: number }) => {
    viewportRef.current = viewport;
    // A follower is watching this pan happen, not reading about it eight seconds later.
    if (presenceLive) sendPresence({ viewport });
    if (!hydratedRef.current) return;
    if (persistence !== 'local') {
      // The camera is this device's own (never journaled), so a viewer's is kept too. No open session: nothing to keep it on yet.
      activeBoardSession(sessionId)?.keepViewport(viewport)
        .catch((error: unknown) => reportLocalFirstFailure('useCanvasInteraction.viewport', error));
      return;
    }
    const snapshot = currentSnapshot(viewport);
    persistSnapshot(snapshot);
  }, [currentSnapshot, hydratedRef, persistSnapshot, persistence, presenceLive, sendPresence, sessionId, viewportRef]);
  const pointer = useCanvasDrawingPointer();
  return { openBrainDock, setConnectionStyle, ...pointer, onCanvasNodesChange, onConnect, connectionProps, onNodeClick, onSelectionChange, clearSelection, onViewportChange, interactionProps };
}

/** What the World's ground changes on the board: connections, positions and the kept view (the pen and the cursor are `useCanvasDrawingPointer`). */
import { useCallback, useEffect } from 'react';
import { addEdge, sameEnds, type Connection } from '@/domains/canvas/domain/boardGraph';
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
import type { BoardViewport } from '../boardCamera';
import { carriedNodesOf } from '../canvasCarriedNodes';
import { useCanvasDrawingSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasRefsSlice, useCanvasSelection, useCanvasTurnSlice } from '../canvasBoardSlices';
import { creationObjectName } from '../creationObjectRegistry';
import { useCanvasRoom, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useCanvasDrawingPointer } from './useCanvasDrawingPointer';

/** A failed outcome record never blocks the connection, but it is reported. */
const reportOutcomeFailure = recordedFailure('Recording the connection reuse outcome', undefined);

export function useCanvasInteraction() {
  const { nodes, onNodesChange, edges, setEdges } = useCanvasGraph();
  const { t } = useCanvasI18nSlice();
  const { setNotice } = useCanvasNoticeWriters();
  const { selectedIds } = useCanvasSelection();
  const { sessionId, persistence } = useCanvasSessionFacts();
  const { persistSnapshot, presenceLive, sendPresence } = useCanvasRoom();
  const { currentSnapshot, framedBoardRef, lockBlocked: connectLocked, heldByOthers: connectHeld } = useCanvasSync();
  const { connectionKind, connectionStyle, setConnectionStyleState } = useCanvasDrawingSlice();
  const { guestLimit, modelRefusal } = useCanvasTurnSlice();
  const { hydratedRef, viewportRef } = useCanvasRefsSlice();
  const { setBrainDock } = useSessionDockSlice();

  const onConnect = useCallback((connection: Connection) => {
    if (connectHeld?.has(connection.source) || connectHeld?.has(connection.target)) { setNotice(t('noticeObjectLocked')); return; }
    // An arm drawn out of a step that DECIDES is labeled with the outlet it left, not
    // with the board's connection kind: that label is what the executor prunes on
    // (`WorkflowDefEdge.label`), and it is what the arrow has to READ as, because
    // "reference" on the arm out of a switch case tells nobody which case it is.
    const from = nodes.find((node) => node.id === connection.source);
    if (edges.some((edge) => sameEnds(edge, connection))) {
      const nameOf = (id: string) => { const node = nodes.find((one) => one.id === id); return node ? creationObjectName(node.data) : id; };
      setNotice(t('worldBar.connected', { from: nameOf(connection.source), to: nameOf(connection.target) }));
      return;
    }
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
  }, [connectHeld, connectionKind, connectionStyle, edges, nodes, persistence, sessionId, setEdges, setNotice, t]);

  const removeConnection = useCallback((id: string) => setEdges((current) => current.filter((edge) => edge.id !== id)), [setEdges]);

  /**
   * Choose the connector style — and RESTYLE the connections between the selected objects.
   *
   * A style control that only armed the next draw would be unusable on a diagram that already exists. So one press does both, and
   * the same `edgeVisuals` translation runs for the new edge and the existing ones.
   */
  const setConnectionStyle = useCallback((patch: Partial<ConnectionStyle>) => {
    const next = { ...connectionStyle, ...patch };
    setConnectionStyleState(next);
    const chosen = new Set(selectedIds);
    const between = (edge: { source: string; target: string }) => chosen.has(edge.source) && chosen.has(edge.target);
    setEdges((edges) => (edges.some(between)
      ? edges.map((edge) => (between(edge) ? { ...edge, ...edgeVisuals(next), data: { ...edge.data, connectionStyle: next } } : edge))
      : edges));
  }, [connectionStyle, selectedIds, setConnectionStyleState, setEdges]);

  /** Selecting the Brain Object reveals the dock instead of a second transcript. */
  const revealBrainDock = useCallback(() => setBrainDock((current) => {
    if (current.open) return current;
    const next = { ...current, open: true };
    writeBrainDockPreferences(next);
    return next;
  }), [setBrainDock]);
  // In a World its host draws there is no dock: what the person opens is the host's chat, and nothing opens it by itself.
  const askHost = useHostWorldPorts()?.askBrain;
  const openBrainDock = useCallback(() => { if (askHost) askHost(); else revealBrainDock(); }, [askHost, revealBrainDock]);

  // The actions to resolve a guest limit or model refusal live beside the conversation.
  useEffect(() => { if (guestLimit || modelRefusal) revealBrainDock(); }, [guestLimit, modelRefusal, revealBrainDock]);

  /**
   * Node changes, plus the annotations that have to come along.
   *
   * A mark drawn ON a card is a separate node that names it (`annotatesId`). Without this, moving a document left its
   * highlighting behind, which is worse than not being able to highlight it at all. The delta is taken from the position
   * change itself, so one move takes the pair by exactly the same amount.
   */
  const onCanvasNodesChange = useCallback((changes: Parameters<typeof onNodesChange>[0]) => {
    // A frame made larger from its left side gets another corner and another size at once: what is in it stays where it is.
    // Only a resize says `resizing` (`cardResizeChange`); a size that was merely measured does not, and the frame is then only moved.
    const resized = new Set(changes.flatMap((change) => change.type === 'dimensions' && change.resizing !== undefined ? [change.id] : []));
    const moves = changes.flatMap((change) => change.type === 'position' && change.position && !resized.has(change.id) ? [{ id: change.id, position: change.position }] : []);
    if (!moves.length) { onNodesChange(changes); return; }
    // What moves by itself is never carried as well: a selected card inside a selected frame would move twice as far.
    const alreadyMoving = new Set(moves.map((move) => move.id));
    const standing = new Map(nodes.map((node) => [node.id, node]));
    const carriedBy = carriedNodesOf(nodes, framedBoardRef.current.memberIdsOf);
    const followers = moves.flatMap((move) => {
      const source = standing.get(move.id);
      if (!source) return [];
      const dx = move.position.x - source.position.x;
      const dy = move.position.y - source.position.y;
      if (!dx && !dy) return [];
      return carriedBy(move.id).filter((id) => !alreadyMoving.has(id)).map((id) => {
        const { position } = standing.get(id)!;
        return { id, type: 'position' as const, position: { x: position.x + dx, y: position.y + dy } };
      });
    });
    onNodesChange(followers.length ? [...changes, ...followers] : changes);
  }, [framedBoardRef, nodes, onNodesChange]);
  const onViewportChange = useCallback((viewport: BoardViewport) => {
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
  return { openBrainDock, revealBrainDock, setConnectionStyle, removeConnection, ...pointer, onCanvasNodesChange, onConnect, connectLocked, connectHeld, onViewportChange };
}

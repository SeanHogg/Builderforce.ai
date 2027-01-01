/** The board as it is DRAWN — critical-path styling, live readings, framing, and the camera's zoom controls. */
import { useCallback, useMemo } from 'react';
import { analyzeDependencies, type DependencyAnalysis } from '@builderforce/creation-canvas-contract';
import { useFramedBoard } from '../useFramedBoard';
import { useCanvasFocusSlice, useCanvasGraph, useCanvasTurnSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useBoardCamera } from '../boardCamera';
import { useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { useCanvasSync } from '../canvasRuntimeContext';

export function useCanvasRenderedBoard() {
  const { framedBoardRef } = useCanvasSync();
  const { nodes, edges } = useCanvasGraph();
  const camera = useBoardCamera();
  const { activeAgentIds } = useCanvasTurnSlice();
  const { evermindLiveByNodeId, showHidden } = useCanvasViewSlice();
  const { frameFocus } = useCanvasFocusSlice();
  const { timeline } = useSessionTimelineSlice();
  /**
   * The board-level half of the `blocks` edge (see its doc comment in
   * `CREATION_CONNECTION_KINDS`): the same `analyzeDependencies` primitive the PMO
   * initiative layer runs (`portfolioRollup.ts#computeDependencyAnalysis`), applied to
   * this board's own `task` nodes joined by `blocks` edges. `done` is the only closed
   * status in the task vocabulary (`TaskInspectorSection`'s own status list) — nothing
   * else in that list is ever treated as terminal elsewhere in the product. Weight is
   * `storyPoints` when a task carries one, so the critical path ranks by estimated
   * effort rather than by card count, same reasoning the PMO layer's own weight has.
   */
  const taskDependencyAnalysis = useMemo<DependencyAnalysis>(() => analyzeDependencies(
    nodes.filter((node) => node.data.kind === 'task').map((node) => ({
      id: node.id, status: typeof node.data.status === 'string' ? node.data.status : null,
      weight: typeof node.data.storyPoints === 'number' && node.data.storyPoints > 0 ? node.data.storyPoints : 1,
    })),
    edges.filter((edge) => edge.data?.connectionKind === 'blocks').map((edge) => ({ fromId: edge.source, toId: edge.target })),
    (status) => status !== 'done',
  ), [nodes, edges]);
  const criticalPathTaskIds = useMemo(() => new Set(taskDependencyAnalysis.criticalPath), [taskDependencyAnalysis]);
  const renderedNodes = useMemo(() => nodes.map((node) => {
    const attachedEvermind = node.data.kind === 'evermind' && typeof node.data.resourceId === 'string' && /^evermind:\d+$/.test(node.data.resourceId);
    const live = evermindLiveByNodeId[node.id];
    const liveNode = attachedEvermind ? { ...node, data: { ...node.data, ...(live ?? { evermindLoading: true, status: 'Syncing project…' }) } } : node;
    const agentRef = liveNode.data.kind === 'agent' ? liveNode.data.resourceId?.match(/^agent:(.+)$/)?.[1] : undefined;
    const latestAgentReply = liveNode.data.kind === 'agent' ? [...timeline].reverse().find((message) => {
      const author = message.metadata?.authoredBy;
      return author?.kind === 'agent' && (author.ref === agentRef || author.ref === liveNode.id || author.name === liveNode.data.title);
    }) : undefined;
    const withCollaboration = liveNode.data.kind === 'agent' && (activeAgentIds.has(liveNode.id) || latestAgentReply)
      ? { ...liveNode, data: { ...liveNode.data, ...(activeAgentIds.has(liveNode.id) ? { collaborationState: 'thinking' } : {}), ...(latestAgentReply ? { collaborationReply: latestAgentReply.body, collaborationReplyAt: latestAgentReply.createdAt } : {}) } }
      : liveNode;
    const hasDatasetConnection = ['chart', 'dashboard', 'report'].includes(withCollaboration.data.kind) && edges.some((edge) => {
      const otherId = edge.source === withCollaboration.id ? edge.target : edge.target === withCollaboration.id ? edge.source : null;
      return otherId != null && nodes.some((candidate) => candidate.id === otherId && ['dataset', 'table', 'spreadsheet'].includes(candidate.data.kind));
    });
    const withLiveData = hasDatasetConnection && /connect a dataset/i.test(String(withCollaboration.data.status || ''))
      ? { ...withCollaboration, data: { ...withCollaboration.data, status: 'Dataset connected' } }
      : withCollaboration;
    // `taskDependencyAnalysis`'s board-wide read, folded onto the one task it is
    // about — the card's own render never recomputes the graph, it just reads the
    // verdict already computed once above, same as `activeAgentIds`/`hasDatasetConnection`.
    const withBlockedFlag = withLiveData.data.kind === 'task' && taskDependencyAnalysis.isBlocked[withLiveData.id]
      ? { ...withLiveData, data: { ...withLiveData.data, isBlocked: true } }
      : withLiveData;
    return withBlockedFlag.data.placementHidden === true ? { ...withBlockedFlag, hidden: !showHidden, style: showHidden ? { ...withBlockedFlag.style, opacity: .42 } : withBlockedFlag.style } : withBlockedFlag;
  }), [activeAgentIds, edges, evermindLiveByNodeId, nodes, showHidden, taskDependencyAnalysis, timeline]);
  /** Paints `taskDependencyAnalysis`'s critical path: the `blocks` connections between two critical-path tasks get a heavier, accented line. */
  const renderedEdges = useMemo(() => edges.map((edge) => edge.data?.connectionKind === 'blocks' && criticalPathTaskIds.has(edge.source) && criticalPathTaskIds.has(edge.target)
    ? { ...edge, animated: true, style: { ...edge.style, stroke: 'var(--error-text)', strokeWidth: 3 } }
    : edge), [edges, criticalPathTaskIds]);
  /**
   * Frames, applied. Collapsed sections hide what they hold (and their connections
   * re-point at the chip), and a focused frame shows only its own section — the
   * canvas within a canvas. See `useFramedBoard`.
   */
  const framedBoard = useFramedBoard(renderedNodes, renderedEdges, frameFocus);
  // eslint-disable-next-line react-hooks/refs
  framedBoardRef.current = framedBoard;
  const zoomInAction = useCallback(() => { camera()?.zoomIn(); }, [camera]);
  const zoomOutAction = useCallback(() => { camera()?.zoomOut(); }, [camera]);
  const fitViewAction = useCallback(() => { camera()?.fit(); }, [camera]);
  return { zoomInAction, zoomOutAction, fitViewAction, framedBoard };
}

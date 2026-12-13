import { canvasNodeMessages, canvasNodeSettingsPanel } from '@/lib/canvasNodeAffordances';
import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';
import { useCanvasSites } from '../canvasSites';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { CanvasNodePanel } from '../CanvasNodePanel';
import { emptyShellProblem } from '../creationObjectAuthorship';
import { Inspector } from '../inspector/CanvasInspector';
import { CanvasInspectorProvider } from '../inspector/inspectorContext';

/**
 * The anchored panel's two widths. They live here because the ANCHOR has to be clamped against whichever one is in play (a card
 * near the right edge must not open a 560px panel off the screen), and the same two numbers are declared in `.anchoredPanel` /
 * `.anchoredPanel[data-expanded='true']`. There is no third width and no drag-resize.
 */
const NODE_PANEL_WIDTH = 300;
const NODE_PANEL_WIDE_WIDTH = 560;

/**
 * THE object panel — config, schedule, messages or persona short, or the object's whole inspector wide, from one shell anchored to
 * one card. There is no second surface: the panel widens in place, so what you are editing is never in question. The wide body is
 * passed as CHILDREN rather than built inside the panel, and the inspector's actions come from the sites context, so nothing is
 * forwarded by props.
 */
export function CanvasInspectorRegion() {
  const { canEdit } = useCanvasSessionFacts();
  const { nodes } = useCanvasBoard();
  const { nodePanel, setNodePanel, anchorFrom, presentMode, setInspectorFocus, setSurface } = useCanvasBoardState();
  const { lockBlocked, updateNodeData } = useCanvasRuntime();
  const { inspectorValue } = useCanvasSites();
  if (!nodePanel || presentMode) return null;
  const target = nodes.find((node) => node.id === nodePanel.nodeId);
  if (!target) return null;
  // `chat` has its own surface and no inspector at all — it must never open wide.
  const expanded = nodePanel.expanded && target.data.kind !== 'chat';
  const panel = nodePanel.panel ?? canvasNodeSettingsPanel(target.data.kind);
  // The anchor is DERIVED, not frozen when the panel opened: the clamp depends on which of the two widths is showing, and the width
  // changes while it is open. A panel opened without a box draws at the fallback for one frame, until the layout effect measures the card.
  const width = expanded ? NODE_PANEL_WIDE_WIDTH : NODE_PANEL_WIDTH;
  const anchor = nodePanel.box
    ? anchorFrom(nodePanel.box, width)
    : { x: Math.max(12, window.innerWidth - width - 24), y: 96 };
  return <CanvasNodePanel
    panel={panel}
    nodeId={nodePanel.nodeId}
    data={target.data}
    anchor={anchor}
    messages={canvasNodeMessages(target.data, { emptyShell: emptyShellProblem(target.data.kind, target.data as Record<string, unknown>) !== null })}
    editable={canEdit && !lockBlocked}
    onChange={(patch) => updateNodeData(nodePanel.nodeId, patch)}
    onClose={() => { setNodePanel(null); setInspectorFocus(null); }}
    expanded={expanded}
    onToggleExpanded={() => setNodePanel((current) => (current ? { ...current, expanded: !current.expanded } : current))}
    onOpenSurface={(surface) => setSurface(surface, nodePanel.nodeId)}
  >{expanded ? <CanvasInspectorProvider value={inspectorValue}><Inspector node={target} /></CanvasInspectorProvider> : null}</CanvasNodePanel>;
}

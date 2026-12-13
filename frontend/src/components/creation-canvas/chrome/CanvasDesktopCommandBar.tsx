import { canvasChromeShows } from '@/lib/canvasChrome';
import { CanvasCommandBar } from '../CanvasCommandBar';
import { CanvasHostActions } from '../CanvasHostActions';
import { TwilioCanvasSetup } from '../TwilioCanvasSetup';
import type { CreationFlowNode } from '../CreationNode';
import { useCanvasGraph, useCanvasPromptSlice, useCanvasSelection, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from './canvasSessionContext';
import { useCanvasHandlers } from './useCanvasSessionActionHandlers';
import { CanvasBoardMenu } from './CanvasBoardMenu';

/** Some step on the board sends through Twilio, so the vendor setup prompt belongs on the bar. */
export function boardUsesTwilio(nodes: readonly CreationFlowNode[]): boolean {
  return nodes.some((node) => (
    Array.isArray(node.data.steps) && node.data.steps.some((step) => {
      if (!step || typeof step !== 'object' || Array.isArray(step)) return false;
      const connector = (step as Record<string, unknown>).connector;
      return typeof connector === 'string' && (connector === 'twilio' || connector.startsWith('twilio-'));
    })
  ));
}

export function CanvasDesktopCommandBar() {
  const { notify, canEdit } = useCanvasSessionFacts();
  const { nodes } = useCanvasGraph();
  const { selectedNode } = useCanvasSelection();
  const { surface, barCollapsed: collapsed, setBarCollapsed: setCollapsed } = useCanvasSurfaceSlice();
  const { twilioPromptSelected } = useCanvasPromptSlice();
  const { lockBlocked } = useCanvasSync();
  const { addHostCapture } = useCanvasActionGroup('intake');
  const handlers = useCanvasHandlers();
  return <CanvasCommandBar
        surface={surface}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(!collapsed)}
        handlers={handlers}
        boardMenu={<CanvasBoardMenu />}
        extras={canvasChromeShows('actions', collapsed) ? <>
          <TwilioCanvasSetup active={twilioPromptSelected || boardUsesTwilio(nodes)} />
          {/* Editor-only capture actions. Renders nothing on the web — it asks the
              host port whether an editor is present rather than being told. */}
          <CanvasHostActions
            selectedNode={selectedNode ?? null}
            disabled={!canEdit || lockBlocked}
            onCapture={addHostCapture}
            onError={notify}
          />
        </> : undefined}
      />;
}

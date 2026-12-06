import type { ReactNode } from 'react';
import { canvasChromeShows } from '@/lib/canvasChrome';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import type { CanvasSessionActionId } from '@/lib/canvasSessionActions';
import type { CanvasHostCapture } from '@/lib/canvasHost';
import { CanvasCommandBar } from '../CanvasCommandBar';
import type { CanvasSessionActionHandler } from '../CanvasSessionActions';
import { CanvasHostActions } from '../CanvasHostActions';
import { TwilioCanvasSetup } from '../TwilioCanvasSetup';
import type { CreationFlowNode } from '../CreationNode';
import { useCanvasSessionFacts } from './canvasSessionContext';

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

export interface CanvasDesktopCommandBarProps {
  surface: CanvasSurfaceId;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  handlers: Record<CanvasSessionActionId, CanvasSessionActionHandler>;
  boardMenu: ReactNode;
  canvasUsesTwilio: boolean;
  selectedNode: CreationFlowNode | null;
  /** The role or the object lock forbids a capture. */
  captureDisabled: boolean;
  onCapture: (capture: CanvasHostCapture) => void;
}

export function CanvasDesktopCommandBar({
  surface, collapsed, setCollapsed, handlers, boardMenu, canvasUsesTwilio, selectedNode, captureDisabled, onCapture,
}: CanvasDesktopCommandBarProps) {
  const { notify } = useCanvasSessionFacts();
  return <CanvasCommandBar
        surface={surface}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(!collapsed)}
        handlers={handlers}
        boardMenu={boardMenu}
        extras={canvasChromeShows('actions', collapsed) ? <>
          <TwilioCanvasSetup active={canvasUsesTwilio} />
          {/* Editor-only capture actions. Renders nothing on the web — it asks the
              host port whether an editor is present rather than being told. */}
          <CanvasHostActions
            selectedNode={selectedNode ?? null}
            disabled={captureDisabled}
            onCapture={onCapture}
            onError={notify}
          />
        </> : undefined}
      />;
}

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
  /** A phone draws no command bar at all — see below. */
  phoneViewport: boolean;
  hostRef: (node: HTMLElement | null) => void;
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

/**
 * THE bar. Everything you can do to what you are looking at, in one floating card
 * — including whatever the SURFACE contributed, so an app's Run, its readings and
 * the address it is running at land here rather than in a second toolbar of their
 * own. See `CanvasCommandBar` for why one bar and why the bottom.
 *
 * NOT DRAWN ON A PHONE AT ALL, and the distinction from `display:none` is
 * load-bearing: a hidden box measures zero from the TOP of the viewport rather
 * than zero height, so `--canvas-command-bar-space` would push the composer most
 * of a screen up — and its ••• sheet and invite panel would each exist twice in
 * one document. The composer's "+" opens the same registry instead.
 */
export function CanvasDesktopCommandBar({
  phoneViewport, hostRef, surface, collapsed, setCollapsed, handlers, boardMenu, canvasUsesTwilio, selectedNode, captureDisabled, onCapture,
}: CanvasDesktopCommandBarProps) {
  const { notify } = useCanvasSessionFacts();
  if (phoneViewport) return null;
  return <CanvasCommandBar
        // Its measured height becomes the band the prompt floats above. See the ref's
        // declaration: this used to be a literal that the App surface's own controls
        // overran, which is how the bar came to be drawn on top of the prompt.
        hostRef={hostRef}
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

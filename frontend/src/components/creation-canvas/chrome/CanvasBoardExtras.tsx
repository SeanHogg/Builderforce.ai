import { CanvasHostActions } from '../CanvasHostActions';
import { TwilioCanvasSetup } from '../TwilioCanvasSetup';
import type { CreationFlowNode } from '../CreationNode';
import { useCanvasGraph, useCanvasPromptSlice, useCanvasSelection } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from './canvasSessionContext';

/** Some step on the board sends through Twilio, so the vendor setup prompt belongs with the board's commands. */
export function boardUsesTwilio(nodes: readonly CreationFlowNode[]): boolean {
  return nodes.some((node) => (
    Array.isArray(node.data.steps) && node.data.steps.some((step) => {
      if (!step || typeof step !== 'object' || Array.isArray(step)) return false;
      const connector = (step as Record<string, unknown>).connector;
      return typeof connector === 'string' && (connector === 'twilio' || connector.startsWith('twilio-'));
    })
  ));
}

/**
 * The commands a board has only sometimes: setting up Twilio, where a step sends through it, and an editor host's captures. The web
 * has no editor host, so there the captures draw nothing. In the command bar of a surface drawn on its own, and in the World's Tools.
 */
export function CanvasBoardExtras() {
  const { notify, canEdit } = useCanvasSessionFacts();
  const { nodes } = useCanvasGraph();
  const { selectedNode } = useCanvasSelection();
  const { twilioPromptSelected } = useCanvasPromptSlice();
  const { lockBlocked } = useCanvasSync();
  const { addHostCapture } = useCanvasActionGroup('intake');
  return <>
    <TwilioCanvasSetup active={twilioPromptSelected || boardUsesTwilio(nodes)} />
    <CanvasHostActions selectedNode={selectedNode ?? null} disabled={!canEdit || lockBlocked} onCapture={addHostCapture} onError={notify} />
  </>;
}

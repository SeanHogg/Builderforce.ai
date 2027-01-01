import { TwilioCanvasSetup } from '../TwilioCanvasSetup';
import type { CreationFlowNode } from '../CreationNode';
import { useCanvasGraph, useCanvasPromptSlice } from '../canvasBoardSlices';

/** Some step on the board sends through Twilio. */
export function boardUsesTwilio(nodes: readonly CreationFlowNode[]): boolean {
  return nodes.some((node) => (
    Array.isArray(node.data.steps) && node.data.steps.some((step) => {
      if (!step || typeof step !== 'object' || Array.isArray(step)) return false;
      const connector = (step as Record<string, unknown>).connector;
      return typeof connector === 'string' && (connector === 'twilio' || connector.startsWith('twilio-'));
    })
  ));
}

/** Setting up Twilio, while the prompt chosen or a step on the board sends through it: a notice, so nobody has to look for it. */
export function CanvasTwilioNotice() {
  const { nodes } = useCanvasGraph();
  const { twilioPromptSelected } = useCanvasPromptSlice();
  return <TwilioCanvasSetup active={twilioPromptSelected || boardUsesTwilio(nodes)} />;
}

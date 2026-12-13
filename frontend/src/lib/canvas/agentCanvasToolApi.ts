/**
 * The canvas agent tools served by the API (WC-G022): `POST /api/workforce/canvas-tool`, through the workforce's ONE shared
 * client (`createCanvasToolHttpClient`) over the page's ONE authenticated transport (`platformFetchJson`).
 *
 * The in-tab host (`agentCanvasTools.ts`) runs a canvas tool when this tab has the canvas open. When it does not — a
 * workforce launched from the dashboard, a headless run — the call goes here instead, and the API applies it to the
 * board's persisted graph and tells any open tab (`canvas.changed`). A refusal comes back as data, exactly the in-tab
 * outcome shape, so the agent's model reads why; a transport failure is reported and returned as `unavailable`.
 */
import { createCanvasToolHttpClient, type CanvasToolOutcome } from '@builderforce/agent-workforce';
import { platformFetchJson } from '@/lib/workforce/platformMemory';

export type AgentCanvasApiOutcome = CanvasToolOutcome;

/**
 * Run one canvas tool on board `sessionId` through the API, as manifest agent `agent`. Only the agent's id is sent: the API
 * reads its grants and autonomy from the board's stored manifest, so nothing the client claims about them is trusted.
 */
export function callAgentCanvasToolApi(input: {
  sessionId: string;
  agent: { id: string; name?: string };
  tool: string;
  args: Record<string, unknown>;
}): Promise<AgentCanvasApiOutcome> {
  return createCanvasToolHttpClient({ fetchJson: platformFetchJson }).call(input);
}

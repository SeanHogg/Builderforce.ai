/**
 * Typed client for the canvas agent tools served by the API (WC-G022): `POST /api/creation-sessions/:id/agent-canvas-tool`.
 *
 * The in-tab host (`agentCanvasTools.ts`) runs a canvas tool when this tab has the canvas open. When it does not — a
 * workforce launched from the dashboard, a headless run — the call goes here instead, and the API applies it to the
 * board's persisted graph and tells any open tab (`canvas.changed`). A refusal comes back as data, exactly the in-tab
 * outcome shape, so the agent's model reads why; a transport failure is reported and returned as `unavailable`.
 */
import type { CanvasAgentToolRefusalCode } from '@builderforce/creation-canvas-contract';
import { apiRequest } from '@/lib/apiClient';

export type AgentCanvasApiOutcome =
  | { ok: true; result: unknown }
  | { ok: false; code: CanvasAgentToolRefusalCode | 'not_found' | 'conflict' | 'unsupported' | 'rejected_by_gate'; reason: string };

interface AgentCanvasApiResponse {
  ok: boolean;
  result?: unknown;
  code?: Extract<AgentCanvasApiOutcome, { ok: false }>['code'];
  reason?: string;
}

/**
 * Run one canvas tool on board `sessionId` through the API, as manifest agent `agent`. Only the agent's id is sent: the API
 * reads its grants and autonomy from the board's stored manifest, so nothing the client claims about them is trusted.
 */
export async function callAgentCanvasToolApi(input: {
  sessionId: string;
  agent: { id: string; name?: string };
  tool: string;
  args: Record<string, unknown>;
}): Promise<AgentCanvasApiOutcome> {
  try {
    const response = await apiRequest<AgentCanvasApiResponse>(`/api/creation-sessions/${encodeURIComponent(input.sessionId)}/agent-canvas-tool`, {
      method: 'POST',
      body: JSON.stringify({ tool: input.tool, arguments: input.args, agent: input.agent }),
      // A board the person cannot open is the agent's answer, not a system fault to toast.
      expectedErrors: [404],
    });
    return response.ok
      ? { ok: true, result: response.result }
      : { ok: false, code: response.code ?? 'unavailable', reason: response.reason ?? 'The canvas call was refused.' };
  } catch (error) {
    // error-logging: `apiRequest` has already reported the failure to the global error surface (reportAndThrow); the agent is
    // told it could not reach the board, which is what its model needs to answer the person.
    return { ok: false, code: 'unavailable', reason: `The canvas API could not be reached (${error instanceof Error ? error.message : String(error)}). Nothing changed.` };
  }
}

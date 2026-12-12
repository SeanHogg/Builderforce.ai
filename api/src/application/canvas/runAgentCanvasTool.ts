/**
 * RUN ONE CANVAS AGENT TOOL ON A BOARD'S PERSISTED GRAPH (WC-G022).
 *
 * The canvas tools an agent is granted (`canvas.objects.add` …, `@builderforce/creation-canvas-contract`) used to run only
 * inside a browser tab that had the canvas open. This is the same vocabulary served from the API: it loads the board,
 * applies the call with the contract's pure reducer (`applyCanvasBoardTool` — the one owner of what each tool means on a
 * stored graph), and writes the result through `rewriteBoardGraph` (the one server-side board rewrite: revision race,
 * snapshot, and the `canvas.changed` room broadcast that makes an open tab adopt the change live).
 *
 * Authorization is the caller's, in two layers this module does not re-decide: tenant + board (the board must be
 * readable in `tenantId`; `rewriteBoardGraph` scopes by tenant) and board role (the route requires `editor` for a write).
 * What it DOES decide is the agent's manifest grant: when the call names an agent, `decideCanvasAgentToolCall` gates it
 * exactly as the in-tab host does, so an ungranted tool is refused as data here too.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import {
  canvasAgentToolOf,
  decideCanvasAgentToolCall,
  applyCanvasBoardTool,
  type CanvasAgentToolRefusalCode,
} from '@builderforce/creation-canvas-contract';
import { rewriteBoardGraph } from './rewriteBoardGraph';

/** The agent a call is attributed to, with the tool keys its manifest grants it. */
export interface AgentCanvasToolCaller {
  id: string;
  tools: readonly string[];
  name?: string;
}

export interface RunAgentCanvasToolInput {
  tenantId: number;
  sessionId: string;
  /** The person (or key owner) behind the call; null for a machine key. */
  userId: string | null;
  /** Manifest key (`canvas.objects.add`) or function name (`canvas_objects_add`). */
  tool: string;
  args: unknown;
  /** Present for an agent's call: gated by its grants. Absent: a person/MCP client, gated by their board role alone. */
  agent?: AgentCanvasToolCaller;
  /** The workforce's grant review state; defaults to accepted. */
  grantsAccepted?: boolean;
}

export type AgentCanvasToolRunResult =
  | { status: 'ok'; revision: number; written: boolean; result: Record<string, unknown> }
  | { status: 'refused'; code: CanvasAgentToolRefusalCode | 'not_found' | 'conflict'; reason: string };

/** Whether `tool` writes the board (a read needs only a viewer role). Unknown names are not writes. */
export function agentCanvasToolMutates(tool: string): boolean {
  return canvasAgentToolOf(tool)?.mutates ?? false;
}

export async function runAgentCanvasTool(db: Db, env: Env, input: RunAgentCanvasToolInput): Promise<AgentCanvasToolRunResult> {
  const spec = canvasAgentToolOf(input.tool);
  if (!spec) return { status: 'refused', code: 'not_canvas_tool', reason: `\`${input.tool}\` is not a canvas tool.` };
  if (input.agent) {
    const decision = decideCanvasAgentToolCall(input.agent, input.tool, input.grantsAccepted ?? true);
    if (!decision.allowed) return { status: 'refused', code: decision.code, reason: decision.reason };
  }
  const author = input.agent
    ? { ref: `manifest:${input.agent.id}`, name: input.agent.name || input.agent.id }
    : { ref: input.userId ?? 'mcp', name: input.userId ?? 'MCP client' };

  const outcome = await rewriteBoardGraph<Record<string, unknown>>(db, env, {
    sessionId: input.sessionId,
    tenantId: input.tenantId,
    actor: { type: 'agent', ref: author.ref, userId: null },
    eventType: 'canvas.agent_tool',
    operation: `agentCanvasTool:${spec.key}`,
    edit: (graph) => {
      const applied = applyCanvasBoardTool(graph, spec.key, input.args, author);
      if ('unchanged' in applied) return { unchanged: applied.result };
      return {
        graph: { objects: applied.graph.objects, connections: applied.graph.connections },
        eventPayload: { tool: spec.key, authoredBy: author },
        result: applied.result,
      };
    },
  });

  switch (outcome.status) {
    case 'missing': return { status: 'refused', code: 'not_found', reason: 'That canvas board is not available in this workspace.' };
    case 'conflict': return { status: 'refused', code: 'conflict', reason: 'The board changed while this call ran. Nothing changed; read the board and try again.' };
    case 'unchanged': return { status: 'ok', revision: outcome.revision, written: false, result: outcome.result };
    case 'written': return { status: 'ok', revision: outcome.revision, written: true, result: outcome.result };
  }
}

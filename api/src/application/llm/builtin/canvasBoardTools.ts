/**
 * canvas.* built-in tools — the canvas agent tools (`CANVAS_AGENT_TOOLS`) served from the platform MCP server (WC-G022).
 *
 * One row per tool of the contract's catalog, generated from it (never a second id list); the argument schema is the
 * contract's (`CANVAS_BOARD_TOOL_SCHEMAS`) plus the `sessionId` of the board — a hosted MCP client has no "open tab",
 * so the board is named per call. Each call runs `runAgentCanvasTool`: tenant-scoped, applied to the persisted graph,
 * broadcast to open tabs. A refusal is returned as data so the model reads why. When the SERVER knows an agent is calling (a cloud
 * run, an agent's chat reply) it is passed on, so what that agent was given in the session limits it here too.
 */
import { CANVAS_AGENT_TOOLS, CANVAS_BOARD_TOOL_SCHEMAS } from '@builderforce/creation-canvas-contract';
import type { BuiltinTool } from '../builtinToolContext';
import { runAgentCanvasTool } from '../../canvas/runAgentCanvasTool';

const SESSION_ID = { type: 'string', description: 'The canvas board (creation session) id to act on.' } as const;

function parametersOf(key: string): Record<string, unknown> {
  const schema = CANVAS_BOARD_TOOL_SCHEMAS[key] ?? { type: 'object', properties: {} };
  const properties = (schema.properties ?? {}) as Record<string, unknown>;
  const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
  return { ...schema, properties: { sessionId: SESSION_ID, ...properties }, required: ['sessionId', ...required] };
}

export const CANVAS_BOARD_TOOLS: BuiltinTool[] = CANVAS_AGENT_TOOLS.map((spec): BuiltinTool => ({
  tool: spec.key,
  mutates: spec.mutates,
  description: `${spec.description} Pass sessionId, the canvas board to act on.`,
  parameters: parametersOf(spec.key),
  run: async (ctx, a) => {
    if (!ctx.env) throw new Error('Canvas tools require the platform environment.');
    const { sessionId, ...args } = a;
    if (typeof sessionId !== 'string' || !sessionId) return { ok: false, code: 'invalid_arguments', reason: 'sessionId is required.' };
    const outcome = await runAgentCanvasTool(ctx.db, ctx.env, {
      tenantId: ctx.tenantId, sessionId, userId: ctx.userId ?? null, tool: spec.key, args,
      ...(ctx.agentRef ? { actingAgentRef: ctx.agentRef } : {}),
    });
    return outcome.status === 'refused'
      ? { ok: false, code: outcome.code, reason: outcome.reason, ...(outcome.approvalId ? { approvalId: outcome.approvalId } : {}) }
      : { ...outcome.result, revision: outcome.revision };
  },
}));

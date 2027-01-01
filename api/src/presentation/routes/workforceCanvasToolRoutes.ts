/**
 * The canvas agent tools over HTTP (WC-G022) — a board's persisted graph, no open tab required.
 *
 *   POST /api/workforce/canvas-tool                      run one `canvas.*` tool on a board   [viewer to read, editor to write — checked by the use case]
 *   POST /api/creation-sessions/:id/agent-canvas-tool    COMPAT ALIAS of the same handler (see below)
 *
 * ONE route for every headless caller: the browser's workforce port (no tab holds the canvas) and a cloud session container
 * (through the host relay, which allowlists this exact path — so the board id is in the body, never the path). The platform
 * MCP server serves the same use case (`runAgentCanvasTool`) as the `canvas.*` built-in tools. A refusal is data in a 200
 * (`{ ok:false, code, reason }`), like the in-tab host's, so an agent's model reads why; only an unreadable board is a 404
 * and a bad body a 400.
 *
 * The `agent` is REQUIRED: a call that names no agent would skip the stored-manifest grant check and the rule that an agent's
 * removal needs a person, and a launcher page could then write as the signed-in user. A person's own canvas edits use the
 * normal canvas routes.
 *
 * COMPAT ALIAS: the old per-board path `/api/creation-sessions/:id/agent-canvas-tool` is still served (the board id from the
 * `:id` param) because the tracked VS Code webview bundle and every installed VSIX still POST to it. It runs the SAME handler
 * and is removed once installed clients have moved to `/api/workforce/canvas-tool`. It is mounted ahead of the broad canvas
 * router so that router's `/:id` catch-alls cannot shadow it.
 */
import { Hono, type Context } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import { parseBody, z } from './requestBody';
import { runCanvasToolInRun } from '../../application/canvas/agents/runs/canvasToolInRun';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { isUuid } from '../../domain/shared/uuid';

const AgentToolShape = z.object({
  tool: z.string().min(1).max(120),
  arguments: z.record(z.string(), z.unknown()).optional(),
  // Only WHO is calling (required). What the agent may do is read from its session assignment and the stored manifest, never from the request.
  agent: z.object({
    id: z.string().min(1).max(120),
    name: z.string().max(160).optional(),
    /** The session-agent run this call is part of (the brief's `canvasTool.agent`): it must be running, and the call is recorded in it. */
    runId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  }),
});
const AgentToolBody = AgentToolShape.extend({ sessionId: z.string().refine((id): boolean => isUuid(id)) });

type AgentToolInput = z.infer<typeof AgentToolShape>;

/** THE handler: both paths end here. */
export async function handleAgentCanvasTool(c: Context<HonoEnv>, db: Db, sessionId: string, body: AgentToolInput) {
  // The board-role check, the agent's assignment, the manifest grant and the autonomy rule are the use case's (shared with the MCP built-in).
  const outcome = await runCanvasToolInRun(db, c.env as Env, {
    tenantId: c.get('tenantId') as number,
    sessionId,
    userId: c.get('userId') as string,
    tool: body.tool,
    args: body.arguments ?? {},
    agent: body.agent,
  });
  if (outcome.status === 'refused' && outcome.code === 'not_found') return c.json({ error: 'Board not found' }, 404);
  if (outcome.status === 'refused') {
    return c.json({ ok: false, code: outcome.code, reason: outcome.reason, ...(outcome.approvalId ? { approvalId: outcome.approvalId } : {}) });
  }
  return c.json({ ok: true, result: outcome.result, revision: outcome.revision, written: outcome.written });
}

export function createWorkforceCanvasToolRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);
  router.post('/', async (c) => {
    const body = await parseBody(c, AgentToolBody);
    return handleAgentCanvasTool(c, db, body.sessionId, body);
  });
  return router;
}

/** COMPAT ALIAS (removed once installed clients have moved): the old per-board path, the SAME handler. */
export function createLegacyCanvasToolRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);
  router.post('/:id/agent-canvas-tool', async (c) => {
    const sessionId = c.req.param('id') ?? '';
    if (!isUuid(sessionId)) return c.json({ error: 'Board not found' }, 404);
    return handleAgentCanvasTool(c, db, sessionId, await parseBody(c, AgentToolShape));
  });
  return router;
}

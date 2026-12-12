/**
 * The canvas agent tools over HTTP (WC-G022) — a board's persisted graph, no open tab required.
 *
 *   POST /api/creation-sessions/:id/agent-canvas-tool   run one `canvas.*` tool on this board   [viewer to read, editor to write]
 *
 * The browser's workforce port calls this when no tab holds the canvas; the platform MCP server serves the same use case
 * (`runAgentCanvasTool`) as the `canvas.*` built-in tools. Mounted ahead of the broad canvas router so its `/:id`
 * catch-alls cannot shadow it. A refusal is data in a 200 (`{ ok:false, code, reason }`), like the in-tab host's, so an
 * agent's model reads why; only an unreadable board is a 404 and a bad body a 400.
 */
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import { parseBody, z } from './requestBody';
import { requireSessionRole } from '../../application/creation/sessionAccess';
import { agentCanvasToolMutates, runAgentCanvasTool } from '../../application/canvas/runAgentCanvasTool';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const AgentToolBody = z.object({
  tool: z.string().min(1).max(120),
  arguments: z.record(z.string(), z.unknown()).optional(),
  agent: z.object({
    id: z.string().min(1).max(120),
    tools: z.array(z.string().max(120)).max(200),
    name: z.string().max(160).optional(),
  }).optional(),
  grantsAccepted: z.boolean().optional(),
});

export function createCreationSessionAgentToolRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  router.post('/:id/agent-canvas-tool', async (c) => {
    const sessionId = c.req.param('id') ?? '';
    if (!UUID_RE.test(sessionId)) return c.json({ error: 'Board not found' }, 404);
    const body = await parseBody(c, AgentToolBody);
    const tenantId = c.get('tenantId') as number;
    const userId = c.get('userId') as string;
    const access = await requireSessionRole(db, sessionId, tenantId, userId, agentCanvasToolMutates(body.tool) ? 'editor' : 'viewer', c.env as Env);
    if (!access) return c.json({ error: 'Board not found' }, 404);
    const outcome = await runAgentCanvasTool(db, c.env as Env, {
      tenantId: access.session.tenantId,
      sessionId,
      userId,
      tool: body.tool,
      args: body.arguments ?? {},
      ...(body.agent ? { agent: body.agent } : {}),
      ...(body.grantsAccepted === undefined ? {} : { grantsAccepted: body.grantsAccepted }),
    });
    if (outcome.status === 'refused') return c.json({ ok: false, code: outcome.code, reason: outcome.reason });
    return c.json({ ok: true, result: outcome.result, revision: outcome.revision, written: outcome.written });
  });

  return router;
}

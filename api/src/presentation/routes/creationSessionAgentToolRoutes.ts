/**
 * The canvas agent tools over HTTP (WC-G022) — a board's persisted graph, no open tab required.
 *
 *   POST /api/creation-sessions/:id/agent-canvas-tool   run one `canvas.*` tool on this board   [viewer to read, editor to write — checked by the use case]
 *
 * The browser's workforce port calls this when no tab holds the canvas; the platform MCP server serves the same use case
 * (`runAgentCanvasTool`) as the `canvas.*` built-in tools. Mounted ahead of the broad canvas router so its `/:id`
 * catch-alls cannot shadow it. A refusal is data in a 200 (`{ ok:false, code, reason }`), like the in-tab host's, so an
 * agent's model reads why; only an unreadable board is a 404 and a bad body a 400.
 */
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import { parseBody, z } from './requestBody';
import { runAgentCanvasTool } from '../../application/canvas/runAgentCanvasTool';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { CREATION_UUID_RE } from '../../application/creation/creationGraphWriter';
const AgentToolBody = z.object({
  tool: z.string().min(1).max(120),
  arguments: z.record(z.string(), z.unknown()).optional(),
  // Only WHO is calling. The agent's grants and autonomy are read from the stored manifest, never from the request.
  agent: z.object({
    id: z.string().min(1).max(120),
    name: z.string().max(160).optional(),
  }).optional(),
});

export function createCreationSessionAgentToolRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  router.post('/:id/agent-canvas-tool', async (c) => {
    const sessionId = c.req.param('id') ?? '';
    if (!CREATION_UUID_RE.test(sessionId)) return c.json({ error: 'Board not found' }, 404);
    const body = await parseBody(c, AgentToolBody);
    // The board-role check, the manifest grant and the autonomy rule are the use case's (shared with the MCP built-in).
    const outcome = await runAgentCanvasTool(db, c.env as Env, {
      tenantId: c.get('tenantId') as number,
      sessionId,
      userId: c.get('userId') as string,
      tool: body.tool,
      args: body.arguments ?? {},
      ...(body.agent ? { agent: body.agent } : {}),
    });
    if (outcome.status === 'refused' && outcome.code === 'not_found') return c.json({ error: 'Board not found' }, 404);
    if (outcome.status === 'refused') return c.json({ ok: false, code: outcome.code, reason: outcome.reason });
    return c.json({ ok: true, result: outcome.result, revision: outcome.revision, written: outcome.written });
  });

  return router;
}

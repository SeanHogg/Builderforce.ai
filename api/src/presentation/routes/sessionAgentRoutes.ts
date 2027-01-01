/**
 * The agents assigned to a creation session: what each does there, on which model, and what it may touch.
 *
 *   GET    /:id/agents                  → { agents }   [viewer]
 *   PUT    /:id/agents                  → { agent }    [editor]  create or update ONE agent's assignment; a field left out keeps what is stored;
 *                                                                with `onlyIfNew`, 409 `already_assigned` when the agent is in the session
 *   DELETE /:id/agents?agentRef=<ref>   → { removed }  [editor]
 *
 * Saving changes what an agent may do to the board, so it takes the role that may change the board itself. Enforcement is not
 * here: every canvas call is checked against the saved row (`application/canvas/runAgentCanvasTool.ts`).
 * Mounted ahead of the broad canvas router so its `/:id` catch-alls cannot shadow it.
 */
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import { parseBody, z } from './requestBody';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { requireRouteSession, SESSION_NOT_EDITABLE } from './sessionRouteAccess';
import { SessionAgentAccessSchema } from '../../application/canvas/agents/sessionAgentAccess';
import { SESSION_AGENT_KINDS, SESSION_AGENT_REF_MAX } from '../../application/canvas/agents/sessionAgentIdentity';
import { listSessionAgents, removeSessionAgent, saveSessionAgent } from '../../application/canvas/agents/sessionAgentAssignments';

/** The route takes the shape the enforcement reads: one schema, so nothing can be saved that would later be refused as unreadable. */
const SaveAgentBody = z.object({
  agentKind: z.enum(SESSION_AGENT_KINDS),
  agentRef: z.string().min(1).max(SESSION_AGENT_REF_MAX),
  name: z.string().trim().min(1).max(255).nullish(),
  instructions: z.string().max(20_000).optional(),
  model: z.string().trim().min(1).max(120).nullable().optional(),
  access: SessionAgentAccessSchema.omit({ acceptance: true }).optional(),
  acceptance: SessionAgentAccessSchema.shape.acceptance.optional(),
  onlyIfNew: z.boolean().optional(),
});

export function createSessionAgentRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  router.get('/:id/agents', async (c) => {
    const access = await requireRouteSession(db, c, 'viewer');
    if (!access || access.session.status === 'deleted') return c.json({ error: 'Session not found' }, 404);
    return c.json({ agents: await listSessionAgents(db, c.env as Env, access.session.tenantId, access.session.id) });
  });

  router.put('/:id/agents', async (c) => {
    const access = await requireRouteSession(db, c, 'editor');
    if (!access || access.session.status === 'deleted') return c.json(SESSION_NOT_EDITABLE, 404);
    const body = await parseBody(c, SaveAgentBody);
    const agent = await saveSessionAgent(db, c.env as Env, { tenantId: access.session.tenantId, sessionId: access.session.id }, { ...body, savedBy: c.get('userId') as string });
    return c.json({ agent });
  });

  router.delete('/:id/agents', async (c) => {
    const access = await requireRouteSession(db, c, 'editor');
    if (!access || access.session.status === 'deleted') return c.json(SESSION_NOT_EDITABLE, 404);
    const agentRef = c.req.query('agentRef');
    if (!agentRef) return c.json({ error: 'agentRef is required' }, 400);
    const removed = await removeSessionAgent(db, c.env as Env, { tenantId: access.session.tenantId, sessionId: access.session.id }, agentRef);
    return removed ? c.json({ removed: agentRef }) : c.json({ error: 'This agent is not assigned to the session' }, 404);
  });

  return router;
}

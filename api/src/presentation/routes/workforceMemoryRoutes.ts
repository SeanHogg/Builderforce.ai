/**
 * Workforce agent memory routes — /api/workforce/memory (WC-G021)
 *
 * A manifest agent's OWN memory (`agent_memory`, scope `agent`), keyed by the authenticated tenant + the workspace scope
 * (project/session) + the manifest agent id. Tenant JWT, like the team-memory routes. The routes depend on the
 * application port, never on a table; the server qualifies the agent ref (`workforceAgentRef`), the client never does.
 *
 * GET    /api/workforce/memory?scope=&agent=&q=&limit=   – recall for `q`, or the agent's recent facts when `q` is absent
 * POST   /api/workforce/memory                           – remember one fact { scope, agent, title, body, kind? }
 * DELETE /api/workforce/memory?scope=&agent=&id=         – forget one fact by id
 */
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import type { Env, HonoEnv } from '../../env';
import type { WorkforceAgentMemoryPort } from '../../application/memory/workforceAgentMemory';
import { parseBody, parseQuery, z, zLimit, zNonEmptyString } from './requestBody';

const zScope = z.string().trim().min(1).max(128);
const zAgent = z.string().trim().min(1).max(128);

const WhoQuery = z.object({ scope: zScope, agent: zAgent });
const ReadQuery = WhoQuery.extend({ q: z.string().trim().optional(), limit: zLimit(5, 20) });
const ForgetQuery = WhoQuery.extend({ id: zNonEmptyString });
const RememberBody = z.object({
  scope: zScope,
  agent: zAgent,
  title: zNonEmptyString.max(255),
  body: zNonEmptyString.max(8000),
  kind: z.string().trim().max(32).optional(),
});

export function createWorkforceMemoryRoutes(memoryFor: (env: Env, tenantId: number) => WorkforceAgentMemoryPort): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  router.get('/', async (c) => {
    const query = parseQuery(c, ReadQuery);
    const memory = memoryFor(c.env as Env, c.get('tenantId') as number);
    const who = { scope: query.scope, agentId: query.agent };
    const entries = query.q ? await memory.recall(who, query.q, query.limit) : await memory.list(who, query.limit);
    return c.json({ entries });
  });

  router.post('/', async (c) => {
    const body = await parseBody(c, RememberBody);
    const memory = memoryFor(c.env as Env, c.get('tenantId') as number);
    const stored = await memory.remember({ scope: body.scope, agentId: body.agent }, { title: body.title, body: body.body, ...(body.kind ? { kind: body.kind } : {}) });
    return c.json(stored, 201);
  });

  router.delete('/', async (c) => {
    const query = parseQuery(c, ForgetQuery);
    const memory = memoryFor(c.env as Env, c.get('tenantId') as number);
    const deleted = await memory.forget({ scope: query.scope, agentId: query.agent }, query.id);
    return c.json({ deleted });
  });

  return router;
}

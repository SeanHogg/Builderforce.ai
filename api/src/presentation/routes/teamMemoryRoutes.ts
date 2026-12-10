/**
 * Team memory routes – /api/teams/memory (P4-5)
 *
 * Cross-agentHost memory sharing mesh: BuilderForce Agents instances push activity summaries
 * here so all agentHosts in a tenant can recall what peer agentHosts have been working on.
 *
 * Backed by the converged memory store (`agent_memory`, migration 0442 — the old
 * `team_memory` table was dropped by 1131). The write is `memoryService.remember`,
 * which bumps the tenant's memory version; the read is `teamMemoryFeed`, cached on
 * that same version. Both responses are the published `TeamMemoryEntry` contract.
 *
 * POST /api/teams/memory         – store a memory entry (agentHost API key or tenant JWT); with `agentRef`, as that
 *                                   agent's OWN memory (`agent` scope) — the agent must belong to the authenticated workspace
 * GET  /api/teams/memory         – retrieve recent entries (tenant JWT)
 * GET  /api/teams/memory/recall  – one agent's recall: its own memory, then the workspace's (tenant JWT)
 */

import { InternalError } from '../../domain/shared/errors';
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import { verifyAgentHostApiKey } from '../../infrastructure/auth/agentHostAuth';
import type { Env, HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { TeamMemoryEntry } from '../../openapi/schema';
import { recall, remember } from '../../application/memory/memoryService';
import { listTeamMemoryEntries, teamMemoryKey } from '../../application/memory/teamMemoryFeed';
import { agentInTenant } from '../../application/agent/agentInTenant';
import { limitParam } from './queryParams';
import { parseBody, parseQuery, z, zLimit, zNonEmptyString } from './requestBody';

/** A registered agent's id (`ide_agents.id`). */
const zAgentRef = z.string().trim().min(1).max(64);

/** One run summary from an agent host. The handler answers its own required-field messages. */
const TeamMemoryBody = z.object({
  agentHostId: z.string().nullish(),
  runId: z.string().nullish(),
  summary: z.string().nullish(),
  tags: z.array(z.string()).nullish(),
  timestamp: z.string().nullish(),
  /** Keep the summary as THIS agent's own memory (it must be an agent of the authenticated workspace). */
  agentRef: zAgentRef.nullish(),
});

/** One agent's recall: its own memory, then the workspace's. */
const AgentRecallQuery = z.object({
  agentRef: zAgentRef,
  q: zNonEmptyString,
  limit: zLimit(5, 20),
});

const AGENT_NOT_FOUND = 'agent not found';

export function createTeamMemoryRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // ── POST /api/teams/memory ────────────────────────────────────────────────
  // AgentHost-auth (Authorization: Bearer <key> + X-AgentHost-Id header) or tenant JWT.
  router.post('/', async (c) => {
    let tenantId: number | null = null;
    let resolvedAgentHostIdStr: string | null = null;

    // Try agentHost-auth first
    const authHeader = c.req.header('Authorization');
    const agentHostIdHeader = c.req.header('X-AgentHost-Id');
    if (authHeader?.startsWith('Bearer ') && agentHostIdHeader) {
      const key = authHeader.slice(7);
      const id = Number(agentHostIdHeader);
      if (Number.isFinite(id) && id > 0) {
        const agentHost = await verifyAgentHostApiKey(db, id, key, c.env);
        if (agentHost) {
          tenantId = agentHost.tenantId;
          resolvedAgentHostIdStr = String(agentHost.id);
        }
      }
    }

    // Fall back to tenant JWT
    if (!tenantId) {
      await authMiddleware(c as unknown as Parameters<typeof authMiddleware>[0], async () => {});
      const tid = (c as unknown as { get: (k: string) => unknown }).get('tenantId');
      if (typeof tid === 'number') tenantId = tid;
    }

    if (!tenantId) return c.text('Unauthorized', 401);

    const body = await parseBody(c, TeamMemoryBody);

    if (!body.runId?.trim()) return c.json({ error: 'runId is required' }, 400);
    if (!body.summary?.trim()) return c.json({ error: 'summary is required' }, 400);

    const agentHostId = resolvedAgentHostIdStr ?? body.agentHostId ?? '';
    if (!agentHostId) return c.json({ error: 'agentHostId is required when not using agentHost API key auth' }, 400);

    const runId = body.runId.trim();
    const summary = body.summary.trim();
    const tags = Array.isArray(body.tags) ? body.tags : [];
    // An agent's own memory only for an agent of THIS (authenticated) workspace; another workspace's agent is not found.
    const agentRef = body.agentRef ?? null;
    if (agentRef && !(await agentInTenant(db, tenantId, agentRef))) return c.json({ error: AGENT_NOT_FOUND }, 404);
    const stored = await remember(c.env, db, { tenantId, origin: 'on-prem', ...(agentRef ? { agentId: agentRef } : {}) }, {
      key: teamMemoryKey(agentHostId, runId), content: summary, tags, scope: agentRef ? 'agent' : 'tenant',
    });
    if (!stored.ok) throw new InternalError(stored.error ?? 'Failed to store team memory');
    const entry: TeamMemoryEntry = { tenantId, agentHostId, runId, summary, tags, timestamp: new Date().toISOString() };
    return c.json(entry, 201);
  });

  // ── GET /api/teams/memory ─────────────────────────────────────────────────
  // Tenant JWT required. Returns recent entries, newest first.
  router.use('*', authMiddleware);

  router.get('/', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const limit = limitParam(c.req.query('limit'), 20, 100);
    const entries: TeamMemoryEntry[] = await listTeamMemoryEntries(c.env as Env, db, tenantId, limit);
    return c.json({ entries, total: entries.length });
  });

  // ── GET /api/teams/memory/recall?agentRef=&q=&limit= ────────────────────
  // Tenant JWT required. One agent's recall: its own memory (narrowest), then the workspace's.
  router.get('/recall', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const query = parseQuery(c, AgentRecallQuery);
    if (!(await agentInTenant(db, tenantId, query.agentRef))) return c.json({ error: AGENT_NOT_FOUND }, 404);
    const recalled = await recall(c.env as Env, db, { tenantId, agentId: query.agentRef }, query.q, query.limit);
    if (!recalled.ok) throw new InternalError(recalled.error ?? 'Failed to recall agent memory');
    return c.json({ entries: recalled.entries ?? [] });
  });

  return router;
}

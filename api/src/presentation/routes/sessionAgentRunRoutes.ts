/**
 * The runs of a session's agents. The agent itself runs in the caller's browser (the project's WebContainer); these routes hold
 * the record, the brief, what the runtime reports and the verdict (`application/canvas/agents/runs`).
 *
 *   POST /:id/agent-runs                    { agentRef, runtime?: { id } } → 201 { run, brief }     [runner]
 *   GET  /:id/agent-runs                    → { runs }                                              [viewer]
 *   GET  /:id/agent-runs/:runId             → { run }  with its steps                               [viewer]
 *   POST /:id/agent-runs/:runId/events      { events, delivered? } → { status, accepted, controls } [runner, its starter]
 *   POST /:id/agent-runs/:runId/finish      { outcome, models, summary?, error? } → { run }         [runner, its starter]
 *   POST /:id/agent-runs/:runId/control     { action: 'cancel' } → { run } | { action: 'steer', message } → 202 { control }   [runner]
 *   POST /:id/agent-runs/:runId/review      → { run }                                               [runner]
 *
 * A refusal is `{ error, code }`: 404 for an unknown run, 403 when it is someone else's to report, otherwise 409.
 * A scheduled run starts only agents whose last author may run agents here (`runs/scheduledStart.ts`, 409 `author_may_not_run`).
 * The reads are not cached: they are the live state of a run a person is watching.
 * Mounted ahead of the broad canvas router so its `/:id` catch-alls cannot shadow it.
 */
import { Hono, type Context } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import { parseBody, z } from './requestBody';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { requireRouteSession, SESSION_NOT_EDITABLE } from './sessionRouteAccess';
import type { SessionRole } from '../../application/creation/sessionAccess';
import { HOST_STEP_TYPES } from '../../application/canvas/agents/runs/sessionAgentRunModel';
import { sessionAgentRunsFor, sessionRefOf } from '../../application/canvas/agents/runs/sessionAgentRunsFor';
import type { RunRefusal, RunRefusalCode, SessionAgentRuns, SessionRef } from '../../application/canvas/agents/runs/sessionAgentRuns';
import { SESSION_AGENT_REF_MAX } from '../../application/canvas/agents/sessionAgentIdentity';

const StartBody = z.object({
  agentRef: z.string().min(1).max(SESSION_AGENT_REF_MAX),
  /** The runtime the host has ready. Without one nothing can run, and the answer says so. */
  runtime: z.object({ id: z.string().min(1).max(120) }).optional(),
});

const EventsBody = z.object({
  events: z.array(z.object({
    eventId: z.string().min(1).max(120),
    type: z.enum(HOST_STEP_TYPES),
    title: z.string().trim().min(1).max(500),
    detail: z.string().max(20_000).optional(),
    tool: z.string().min(1).max(120).optional(),
    objectIds: z.array(z.uuid()).max(50).optional(),
    ok: z.boolean().optional(),
  })).max(100),
  /** Ids of the control messages the host has given the agent. */
  delivered: z.array(z.number().int().positive()).max(100).optional(),
});

const FinishBody = z.object({
  outcome: z.enum(['succeeded', 'failed']),
  /** Every model that did the work, as served. Without it no reviewer can be shown to be a different one. */
  models: z.array(z.string().trim().min(1).max(200)).max(20),
  summary: z.string().trim().max(4_000).optional(),
  error: z.string().trim().max(2_000).optional(),
});

const ControlBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('cancel') }),
  z.object({ action: z.literal('steer'), message: z.string().trim().min(1).max(4_000) }),
]);

const REFUSAL_STATUS: Partial<Record<RunRefusalCode, 403 | 404>> = { not_found: 404, not_assigned: 404, not_yours: 403 };

interface RunCall { runs: SessionAgentRuns; ref: SessionRef; userId: string }

export function createSessionAgentRunRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  /** The session and the use cases, when the caller's board role is at least `minimum`; null is the one 404. */
  const callOf = async (c: Context<HonoEnv>, minimum: SessionRole): Promise<RunCall | null> => {
    const access = await requireRouteSession(db, c, minimum);
    const ref = access && access.session.status !== 'deleted' ? await sessionRefOf(db, access.session) : null;
    const userId = c.get('userId') as string;
    return ref && { runs: sessionAgentRunsFor(db, c.env as Env, { userId, tokenJti: c.get('tokenJti') ?? null }), ref, userId };
  };
  /** A path segment that is not a run id names no run. */
  const runIdOf = (c: Context<HonoEnv>): number => {
    const raw = c.req.param('runId') ?? '';
    return /^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : 0;
  };
  const refused = (c: Context<HonoEnv>, { code, error }: RunRefusal) => c.json({ error, code }, REFUSAL_STATUS[code] ?? 409);

  router.post('/:id/agent-runs', async (c) => {
    const call = await callOf(c, 'runner');
    if (!call) return c.json(SESSION_NOT_EDITABLE, 404);
    const body = await parseBody(c, StartBody);
    const started = await call.runs.start(call.ref, { agentRef: body.agentRef, userId: call.userId, runtimeId: body.runtime?.id });
    return started.ok ? c.json({ run: started.run, brief: started.brief }, 201) : refused(c, started);
  });

  router.get('/:id/agent-runs', async (c) => {
    const call = await callOf(c, 'viewer');
    if (!call) return c.json({ error: 'Session not found' }, 404);
    return c.json({ runs: await call.runs.list(call.ref) });
  });

  router.get('/:id/agent-runs/:runId', async (c) => {
    const call = await callOf(c, 'viewer');
    if (!call) return c.json({ error: 'Session not found' }, 404);
    const found = await call.runs.detail(call.ref, runIdOf(c));
    return found.ok ? c.json({ run: found.run }) : refused(c, found);
  });

  router.post('/:id/agent-runs/:runId/events', async (c) => {
    const call = await callOf(c, 'runner');
    if (!call) return c.json(SESSION_NOT_EDITABLE, 404);
    const body = await parseBody(c, EventsBody);
    const reported = await call.runs.report(call.ref, runIdOf(c), call.userId, body.events, body.delivered ?? []);
    return reported.ok ? c.json({ status: reported.status, accepted: reported.accepted, controls: reported.controls }) : refused(c, reported);
  });

  router.post('/:id/agent-runs/:runId/finish', async (c) => {
    const call = await callOf(c, 'runner');
    if (!call) return c.json(SESSION_NOT_EDITABLE, 404);
    const finished = await call.runs.finish(call.ref, runIdOf(c), call.userId, await parseBody(c, FinishBody));
    return finished.ok ? c.json({ run: finished.run }) : refused(c, finished);
  });

  router.post('/:id/agent-runs/:runId/control', async (c) => {
    const call = await callOf(c, 'runner');
    if (!call) return c.json(SESSION_NOT_EDITABLE, 404);
    const body = await parseBody(c, ControlBody);
    if (body.action === 'cancel') {
      const cancelled = await call.runs.cancel(call.ref, runIdOf(c));
      return cancelled.ok ? c.json({ run: cancelled.run }) : refused(c, cancelled);
    }
    const steered = await call.runs.steer(call.ref, runIdOf(c), call.userId, body.message);
    return steered.ok ? c.json({ control: steered.control }, 202) : refused(c, steered);
  });

  router.post('/:id/agent-runs/:runId/review', async (c) => {
    const call = await callOf(c, 'runner');
    if (!call) return c.json(SESSION_NOT_EDITABLE, 404);
    const reviewed = await call.runs.review(call.ref, runIdOf(c), call.userId);
    return reviewed.ok ? c.json({ run: reviewed.run }) : refused(c, reviewed);
  });

  return router;
}

/**
 * A Creation Session's schedule — Session settings → "Run on a schedule" (paid).
 *
 *   GET /:id/schedule → the schedule, its next fire, the last run, and whether the plan
 *                       includes scheduled runs (`entitled`; Free shows the upgrade path)
 *   PUT /:id/schedule → save it and arm (or disarm) the session's alarm
 *   GET /:id/schedule/cursors → the runtime scheduler's last fire per trigger (`{ cursors }`)
 *   PUT /:id/schedule/cursors → replace them — the cloud schedule host's store
 *                               (frontend `lib/runTarget/cloudScheduleHost.ts`)
 *
 * Mounted on `/api/creation-sessions` ahead of the broad canvas router (its `/:id` catch-alls),
 * in its own module for the same reason the invite-link routes are: a schedule is its own
 * reason to change. Turning a schedule ON needs the `scheduledRuns` plan feature (402 with the
 * upgrade body otherwise) and the `runner` board role — a schedule spends the workspace's
 * compute. Turning it off never needs either entitlement, only the role. The cursors are the
 * scheduler's own state, read and written by the scheduled run (which acts as the schedule's
 * owner), so both need the `runner` role too.
 *
 * The view also carries `declaredGrants` (what the session's app declares NOW, read from its manifest through the one
 * manifest port, with its fingerprint) and the stored `grantApproval`. A PUT that approves grants must carry the
 * fingerprint of the set currently declared, else 409 `grants_changed` (WC-G020).
 */
import { Hono, type Context } from 'hono';
import { isLocalId } from '@builderforce/local-first';
import { authMiddleware } from '../middleware/authMiddleware';
import { requireFeature, tenantHasFeature } from '../middleware/featureGate';
import { parseBody, z } from './requestBody';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { sessionManifestSourceFor } from '../../application/workspace/manifestSource';
import { grantReadFor, resolveSessionAccess, SESSION_ROLE_RANK, type SessionRole } from '../../application/creation/sessionAccess';
import { SCHEDULE_INTERVALS, scheduleProblem, type SessionSchedule } from '../../application/schedule/sessionSchedule';
import { approveGrants } from '@builderforce/agent-workforce/grant-approval';
import { declaredGrantsOf } from '../../application/schedule/declaredGrants';
import {
  loadObjectSchedules, objectScheduleZone, readGrantApproval, readScheduleCursors, saveScheduleCursors, saveSessionSchedule, sessionScheduleView,
  SCHEDULE_CURSOR_KEY_MAX, SCHEDULE_CURSORS_MAX,
} from '../../application/schedule/sessionScheduleStore';
import { armSessionSchedule } from '../../application/schedule/armSessionSchedule';

const HH_MM = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/);

/** What the owner approves for unattended runs: the grant set the UI showed, and its fingerprint (null revokes; absent keeps). */
const GrantApprovalBody = z.object({ grants: z.record(z.string(), z.unknown()), fingerprint: z.string().min(1).max(64) });

const ScheduleBody = z.object({
  schedule: z.object({
    enabled: z.boolean(),
    everyMinutes: z.number().int().refine((value) => (SCHEDULE_INTERVALS as readonly number[]).includes(value)),
    fromHour: HH_MM.optional(),
    toHour: HH_MM.optional(),
    weekdaysOnly: z.boolean().optional(),
    cron: z.string().trim().min(1).max(120).optional(),
    timezone: z.string().min(1).max(64),
  }),
  grantApproval: GrantApprovalBody.nullable().optional(),
});

const CursorsBody = z.object({
  cursors: z.record(z.string().min(1).max(SCHEDULE_CURSOR_KEY_MAX), z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))
    .refine((cursors) => Object.keys(cursors).length <= SCHEDULE_CURSORS_MAX, { message: `At most ${SCHEDULE_CURSORS_MAX} cursors` }),
});

export function createSessionScheduleRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  const sessionFor = async (c: Context<HonoEnv>, minimum: SessionRole) => {
    const sessionId = c.req.param('id') ?? '';
    if (!isLocalId(sessionId)) return null;
    const access = await resolveSessionAccess(db, sessionId, c.get('tenantId') as number, c.get('userId') as string, c.env as Env, grantReadFor(minimum));
    if (!access || SESSION_ROLE_RANK[access.role as SessionRole] < SESSION_ROLE_RANK[minimum]) return null;
    return access.session;
  };

  /** The grants the session's app declares NOW (cached by the manifest's content hash), read through the one manifest port. */
  const declaredFor = (c: Context<HonoEnv>, session: { tenantId: number; id: string }) => {
    const env = c.env as Env;
    return declaredGrantsOf(env, sessionManifestSourceFor(db, env), session.tenantId, session.id);
  };

  router.get('/:id/schedule', async (c) => {
    const session = await sessionFor(c, 'viewer');
    if (!session) return c.json({ error: 'Session not found' }, 404);
    const entitled = await tenantHasFeature(c.env as Env, session.tenantId, c.get('userId') as string, 'scheduledRuns');
    const objects = await loadObjectSchedules(db, session.id, objectScheduleZone(sessionScheduleView(session).schedule));
    return c.json({ ...sessionScheduleView(session, objects), entitled, declaredGrants: await declaredFor(c, session) });
  });

  router.put('/:id/schedule', async (c) => {
    const session = await sessionFor(c, 'runner');
    if (!session) return c.json({ error: 'Session not found or you cannot schedule it' }, 404);
    const { schedule, grantApproval } = await parseBody(c, ScheduleBody);
    const next = schedule as SessionSchedule;
    if (next.enabled) {
      const gate = await requireFeature(c, 'scheduledRuns');
      if (gate) return gate;
    }
    const problem = scheduleProblem(next);
    if (problem) return c.json({ error: 'Invalid schedule', code: problem }, 400);
    // undefined keeps the stored approval; null revokes it; a request is validated and stamped here (the one grant model).
    let approval: ReturnType<typeof readGrantApproval> | undefined;
    const declared = await declaredFor(c, session);
    const userId = c.get('userId') as string;
    if (grantApproval) {
      // Nothing the server can read to approve against (no app, no manifest, unreadable): never store the client's copy.
      if (!declared) return c.json({ error: 'The app\'s grants are not known, so none can be approved', code: 'grants_unknown' }, 409);
      // What the owner approved must be what the app declares NOW: a manifest edited since the settings were shown is refused.
      if (grantApproval.fingerprint !== declared.fingerprint) {
        return c.json({ error: 'The app\'s grants changed since they were shown', code: 'grants_changed', declaredGrants: declared }, 409);
      }
      // The approval stores the SERVER's grant set (the client only vouched for its fingerprint).
      approval = approveGrants(declared.grants, userId, new Date());
    } else if (grantApproval === null) {
      approval = null;
    } else if (session.scheduleSetBy && session.scheduleSetBy !== userId) {
      // Another member now owns the schedule: the previous owner's approval does not carry over to them.
      approval = null;
    }
    await saveSessionSchedule(db, { tenantId: session.tenantId, sessionId: session.id, schedule: next, setBy: userId, grantApproval: approval });
    const armed = await armSessionSchedule(c.env as Env, session.id);
    const objects = await loadObjectSchedules(db, session.id, objectScheduleZone(next));
    return c.json({
      ...sessionScheduleView({
        schedule: next,
        scheduleNextRunAt: armed.nextRunAt ? new Date(armed.nextRunAt) : null,
        scheduleLastRun: session.scheduleLastRun,
        scheduleGrantApproval: approval === undefined ? session.scheduleGrantApproval : approval,
      }, objects),
      // An enabled schedule passed the gate above; a disabled one may be saved on any plan.
      entitled: next.enabled || await tenantHasFeature(c.env as Env, session.tenantId, userId, 'scheduledRuns'),
      armed: armed.armed,
      declaredGrants: declared,
    });
  });

  router.get('/:id/schedule/cursors', async (c) => {
    const session = await sessionFor(c, 'runner');
    if (!session) return c.json({ error: 'Session not found or you cannot run it' }, 404);
    return c.json({ cursors: readScheduleCursors(session.scheduleCursors) });
  });

  router.put('/:id/schedule/cursors', async (c) => {
    const session = await sessionFor(c, 'runner');
    if (!session) return c.json({ error: 'Session not found or you cannot run it' }, 404);
    const { cursors } = await parseBody(c, CursorsBody);
    await saveScheduleCursors(db, { tenantId: session.tenantId, sessionId: session.id }, cursors);
    return c.json({ cursors });
  });

  return router;
}

import { InternalError } from '../../domain/shared/errors';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
/**
 * Ceremonies — /api/agile/ceremonies.
 *
 * Two concerns:
 *  1. The live multiplayer transport (WebSocket relay via CeremonyRoomDO, keyed
 *     `ceremony:<projectId>`) — clients exchange presence/cursor frames and relay
 *     a `changed` signal after a mutation so peers re-fetch. Task/sprint/epic
 *     mutations stay on the existing task + agile REST routes.
 *  2. Tracked sessions — an officially-started, timed standup/planning with
 *     per-participant turn durations (persisted in ceremony_sessions /
 *     ceremony_participants).
 *  3. Schedules — the cadence layer (migration 0349). A ceremony no longer needs a
 *     human to click "start": the frequent cron sweep (application/ceremony/
 *     runDueCeremonies) opens a session with its roster pre-seeded for every due
 *     `ceremony_schedules` row. Cadence is a 5-field cron + IANA timezone, the same
 *     representation qa_schedules / workflow_triggers use.
 *
 * Completing a session server-side dispatches the project's agent-owned work via
 * the canonical lane-entry gate (bounded). That dispatch used to run in the
 * browser, which made it depend on a tab staying open.
 *
 * Per-member scorecards / capacity are NOT served here — they live in the member
 * metrics system (`GET /api/members/metrics`, `GET /api/members/profiles`); the
 * ceremony UI consumes those directly (no duplicate aggregation).
 *
 * Session mutations are MANAGER+; the facilitator's client broadcasts `changed`
 * over the room so peers re-fetch (no server-side room coupling).
 */
import { Hono, type Context } from 'hono';
import { and, desc, eq, lt, ne } from 'drizzle-orm';
import type { Env, HonoEnv } from '../../env';
import { triggerOperation } from '../../application/operations/triggerOperation';
import type { Db } from '../../infrastructure/database/connection';
import { requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import { scope } from './requestScope';
import { ceremonySessions, ceremonyParticipants, ceremonySchedules, boards, meetings } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { computeCeremonyRollup } from '../../application/insights/ceremonyRollup';
import {
  concludeCeremonySession, recordCeremonyPresence, CEREMONY_TARGET_TYPE,
} from '../../application/ceremony/concludeCeremony';
import { ensureCeremonyMeeting } from '../../application/ceremony/ceremonyMeeting';
import { signalPendingWork } from '../../application/operations/workIndicators';
import { syncCeremonyMinutesToCanvas } from '../../application/ceremony/ceremonyMinutesToCanvas';
import { getActivityLog, recordActivity, resolveActorFromContext } from '../../application/activity/activityLog';
import { isValidCron } from '../../domain/workflowSchedule';
import { nextRunOrNull } from '../../application/workflow/safeNextCronTime';
import { relayToRoom } from './realtimeRelay';
import { broadcastCeremonyChanged, ceremonyRoomName } from '../../infrastructure/relay/broadcastRoom';
import { daysParam, limitParam } from './queryParams';
import { parseBody, parseOptionalBody, z } from './requestBody';

/** Cache key for a project's ceremony schedules list. */
function schedulesCacheKey(tenantId: number, segmentId: string, projectId: number): string {
  return `ceremony-schedules:t:${tenantId}:s:${segmentId}:p:${projectId}`;
}

/** The ceremony kinds that exist — mirrors ceremonySessions.kind exactly. Retros
 *  are a separate subsystem (retrospectives) and are deliberately not modelled here. */
const CEREMONY_KINDS = new Set(['standup', 'planning']);

/** A seated participant. Loose on purpose: a schedule stores its roster as a JSON
 *  document, and a stored document never loses keys on the way in. */
const CeremonyParticipant = z.looseObject({ kind: z.string(), ref: z.string(), name: z.string() });

/** `projectId` stays optional so the handler's own "projectId is required" wins. */
const StartSessionBody = z.object({
  projectId: z.number().nullish(),
  kind: z.string().nullish(),
  participants: z.array(CeremonyParticipant).nullish(),
});

const AdvanceTurnBody = z.object({ currentTurn: z.number() });

/** `attendance` stays optional so the handler's own verdict message wins. */
const AttendanceCorrectionBody = z.object({
  attendance: z.string().nullish(),
  note: z.string().nullish(),
});

/** `projectId` / `cron` / `kind` stay loose so the handler's own messages win. */
const CreateScheduleBody = z.object({
  projectId: z.number().nullish(),
  kind: z.string().nullish(),
  cron: z.string().nullish(),
  timezone: z.string().nullish(),
  enabled: z.boolean().nullish(),
  turnMode: z.string().nullish(),
  turnSeconds: z.number().nullish(),
  participantScope: z.string().nullish(),
  participants: z.array(CeremonyParticipant).nullish(),
  maxParticipants: z.number().nullish(),
  autoDispatch: z.boolean().nullish(),
});

/** Every key present is written, so only the two clearable columns admit `null`. */
const PatchScheduleBody = z.object({
  kind: z.string().optional(),
  cron: z.string().optional(),
  timezone: z.string().optional(),
  enabled: z.boolean().optional(),
  turnMode: z.string().nullish(),
  turnSeconds: z.number().nullish(),
  participantScope: z.string().optional(),
  participants: z.array(CeremonyParticipant).optional(),
  maxParticipants: z.number().optional(),
  autoDispatch: z.boolean().optional(),
});

/** Verdicts a human may assert (0366). 'unknown' is excluded on purpose: it means "this
 *  session has not concluded yet", which is a fact about the session, not a correction
 *  anyone can make about a person. */
const CORRECTABLE_VERDICTS = new Set(['present', 'absent', 'excused']);

export function createCeremonyRoutes(db: Db): Hono<HonoEnv> {
  const r = new Hono<HonoEnv>();

  // Live channel: clients hold this WebSocket for presence + relayed updates.
  //
  // TWO THINGS THE ROUTE MUST ASSERT, because the DO cannot:
  //
  //  1. WHO. A Durable Object sees a socket, never a session — it has no JWT and no
  //     secret to verify one against, so "re-verify per frame" is not a thing it can
  //     do. What it CAN stop doing is trusting the client: the seat identity used to be
  //     whatever the browser put in its `join` frame, so anyone who could open the
  //     socket could sit at the table as anyone. The route already authenticated this
  //     request, so it stamps the identity through the relay headers
  //     (`relayIdentityFromHeaders`) — stripped-then-set, so a forged header cannot
  //     survive the hop — and the DO uses that over the join frame from then on.
  //  2. WHICH TENANT. `ceremony:<projectId>` is an enumerable integer with no tenant
  //     prefix, so two tenants' project 11 shared one relay room. Qualified the same
  //     way `projectRoomName` is, and for the same reason.
  r.get('/rooms/:id/ws', (c) => relayToRoom(
    c,
    c.env?.CEREMONY_ROOM,
    ceremonyRoomName(c.get('tenantId') as number, c.req.param('id')),
    {
      ref: `u:${(c.get('userId') as string | undefined) ?? 'anon'}`,
      kind: 'human',
    },
  ));

  // ── Tenant-wide ceremonies rollup ("insights everywhere") ───────────────────
  // Cadence + engagement across ALL projects' standups/plannings — the per-project
  // sessions read can't answer "are we running ceremonies, and who dominates?".
  // Manager-gated (an ops/EM view); short TTL over the hot sessions tables.
  r.get('/rollup', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId } = scope(c);
    const days = daysParam(c.req.query('days'), 30);
    const env = c.env as Env;
    const key = `agile:ceremonies-rollup:t:${tenantId}:d:${days}`;
    return c.json(await getOrSetCached(env, key, () => computeCeremonyRollup(db, tenantId, days), { kvTtlSeconds: 60, l1TtlMs: 15_000 }));
  });

  // ── Sessions ───────────────────────────────────────────────────────────────

  /**
   * Hydrate a session + its participants (ordered) for the response.
   *
   * `meetingRoomKey` is resolved SERVER-SIDE from the companion meeting (0366) rather
   * than derived on the client. The round table used to synthesise its own relay key
   * (`ceremony-<projectId>`) that nothing persisted and that was shared by every
   * consecutive standup on a board; sending the stored key means the ceremony and the
   * meeting surface join literally the same room, with one column deciding which.
   */
  async function hydrate(tenantId: number, segmentId: string, sessionId: string) {
    const [session] = await db.select().from(ceremonySessions)
      .where(and(eq(ceremonySessions.id, sessionId), eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId)));
    if (!session) return null;
    const participants = await db.select().from(ceremonyParticipants)
      .where(scopedToTenant(ceremonyParticipants, tenantId, eq(ceremonyParticipants.sessionId, sessionId)));
    participants.sort((a, b) => a.turnOrder - b.turnOrder);

    let meetingRoomKey: string | null = null;
    if (session.meetingId) {
      const [m] = await db.select({ roomKey: meetings.roomKey })
        .from(meetings).where(scopedToTenant(meetings, tenantId, eq(meetings.id, session.meetingId))).limit(1);
      meetingRoomKey = m?.roomKey ?? null;
    }

    // The board's default per-member WIP cap (migration 1084), for the round table's
    // POWER METER. Resolved server-side like `meetingRoomKey`, and for the same reason:
    // the client used a hardcoded `DEFAULT_CAP = 8`, so the meter that says "this person
    // is overloaded" measured against a number nobody chose and nobody could change.
    const [boardRow] = await db
      .select({ defaultMemberWipCap: boards.defaultMemberWipCap })
      .from(boards)
      .where(scopedToTenant(boards, tenantId, eq(boards.projectId, session.projectId)))
      .limit(1);

    return {
      session: { ...session, meetingRoomKey, defaultMemberWipCap: boardRow?.defaultMemberWipCap ?? null },
      participants,
    };
  }

  /**
   * Hydrate a session AFTER a mutation, and push the room's `changed` signal.
   *
   * The `changed` frame used to be sent by the CLIENT that made the mutation, relayed
   * verbatim by the DO. That made the refresh fan-out depend on the mutating client being
   * connected and choosing to send it — a session started by the AI Manager, advanced by
   * a schedule, or mutated from a second tab reached nobody — and it let any connected
   * client fabricate one. The DO now DROPS a client-sent `changed`, so every real one is
   * produced here, on the server, from the mutation that caused it.
   *
   * Best-effort: the relay push never fails the mutation.
   */
  async function hydrateChanged(c: Context<HonoEnv>, tenantId: number, segmentId: string, sessionId: string) {
    const out = await hydrate(tenantId, segmentId, sessionId);
    const projectId = out?.session?.projectId;
    if (projectId != null) {
      c.executionCtx.waitUntil(
        broadcastCeremonyChanged((c.env as Env).CEREMONY_ROOM, tenantId, projectId),
      );
    }
    return out;
  }

  /** Add `elapsedMs` to the participant currently in `turnOrder` of a session. */
  async function accrueTurn(sessionId: string, turnOrder: number, elapsedMs: number) {
    if (elapsedMs <= 0) return;
    const [p] = await db.select().from(ceremonyParticipants)
      .where(and(eq(ceremonyParticipants.sessionId, sessionId), eq(ceremonyParticipants.turnOrder, turnOrder)));
    if (!p) return;
    await db.update(ceremonyParticipants)
      .set({ durationMs: p.durationMs + elapsedMs, updatedAt: new Date() })
      .where(eq(ceremonyParticipants.id, p.id));
  }

  // GET /sessions?projectId=&kind= — the active session for a board+kind (or null).
  r.get('/sessions', async (c) => {
    const { tenantId, segmentId } = scope(c);
    const projectId = Number(c.req.query('projectId'));
    const kind = c.req.query('kind') ?? 'standup';
    if (!projectId) return c.json({ error: 'projectId is required' }, 400);
    const [active] = await db.select().from(ceremonySessions).where(and(
      eq(ceremonySessions.tenantId, tenantId),
      eq(ceremonySessions.segmentId, segmentId),
      eq(ceremonySessions.projectId, projectId),
      eq(ceremonySessions.kind, kind),
      eq(ceremonySessions.status, 'active'),
    ));
    if (!active) return c.json({ session: null });
    return c.json(await hydrate(tenantId, segmentId, active.id));
  });

  // POST /sessions — start (or return the existing active) session.
  r.post('/sessions', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const body = await parseBody(c, StartSessionBody);
    const kind = body.kind ?? 'standup';
    if (!body.projectId) return c.json({ error: 'projectId is required' }, 400);

    // One live session per board+kind blocks the next: close the ones nobody closed first (lazy `ceremonies-reap`, throttled by the operation).
    await triggerOperation(c.env as Env, undefined, 'ceremonies-reap', 'lazy');

    // Idempotent start: return the existing live session for this board+kind.
    const [existing] = await db.select().from(ceremonySessions).where(and(
      eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId),
      eq(ceremonySessions.projectId, body.projectId), eq(ceremonySessions.kind, kind),
      eq(ceremonySessions.status, 'active'),
    ));
    if (existing) return c.json(await hydrateChanged(c, tenantId, segmentId, existing.id));

    // Snapshot the board's standup turn settings onto the session.
    const [board] = await db.select({ mode: boards.standupTurnMode, seconds: boards.standupTurnSeconds })
      .from(boards).where(and(eq(boards.tenantId, tenantId), eq(boards.projectId, body.projectId)));
    const now = new Date();
    const isStandup = kind === 'standup';

    const [session] = await db.insert(ceremonySessions).values({
      tenantId, segmentId,
      projectId: body.projectId,
      kind,
      status: 'active',
      facilitatorId: c.get('userId') ?? null,
      turnMode: board?.mode ?? 'facilitator',
      turnSeconds: board?.seconds ?? 90,
      currentTurn: isStandup ? 0 : null,
      turnStartedAt: isStandup ? now : null,
      startedAt: now,
    }).returning();
    if (!session) throw new InternalError('Failed to create session');

    const parts = (body.participants ?? []).filter((p) => p.ref);
    if (parts.length > 0) {
      await db.insert(ceremonyParticipants).values(parts.map((p, i) => ({
        tenantId, segmentId,
        sessionId: session.id,
        memberKind: p.kind,
        memberRef: p.ref,
        memberName: p.name,
        turnOrder: i,
        // Everyone seated at the start is EXPECTED; ad-hoc joiners are seated with
        // required=false by the presence writer, so they can never read as no-shows.
        required: true,
      })));
    }

    // The companion meeting (0366) — this ceremony's calendar entry + media room. Seeded
    // after the roster so the meeting's guest list matches. Best-effort: a ceremony
    // without its shell still records attendance perfectly well.
    await ensureCeremonyMeeting(db, c.env as Env, session).catch((err) => {
      reportCaughtError(err, { source: "presentation/routes/ceremonyRoutes.ts", operation: "createCeremonyRoutes", context: { logMessage: `[ceremony:start] companion meeting failed session=${session.id}`, details: err } });
    });

    return c.json(await hydrateChanged(c, tenantId, segmentId, session.id), 201);
  });

  // PATCH /sessions/:id/turn — advance the speaker, accruing the outgoing turn.
  r.patch('/sessions/:id/turn', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const body = await parseBody(c, AdvanceTurnBody);
    const [session] = await db.select().from(ceremonySessions)
      .where(and(eq(ceremonySessions.id, id), eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId)));
    if (!session) return c.json({ error: 'Not found' }, 404);

    const now = new Date();
    if (session.currentTurn != null && session.turnStartedAt) {
      await accrueTurn(id, session.currentTurn, now.getTime() - session.turnStartedAt.getTime());
    }
    await db.update(ceremonySessions)
      .set({ currentTurn: body.currentTurn, turnStartedAt: now, updatedAt: now })
      .where(scopedToTenant(ceremonySessions, tenantId, eq(ceremonySessions.id, id)));
    return c.json(await hydrateChanged(c, tenantId, segmentId, id));
  });

  /**
   * POST /sessions/:id/turn/pause — STOP THE CLOCK on the current speaker.
   *
   * Turn time accrued on wall-clock unconditionally: `turnStartedAt` was set when the
   * speaker took the floor and the elapsed span was banked when the floor moved. So a
   * standup that broke off for ten minutes — a demo, an interruption, someone fetching a
   * laptop — charged all ten of them to whoever happened to be speaking, and the
   * per-member turn durations that feed the ceremony rollup were simply wrong.
   *
   * PAUSE = bank what has elapsed and clear `turnStartedAt`. RESUME = restart it. That
   * makes `currentTurn != null && turnStartedAt == null` the paused state, derived from
   * columns that already exist rather than a new one: `concludeCeremony` already skips
   * accrual when `turnStartedAt` is null, so a session concluded while paused banks
   * exactly what it should and nothing more.
   */
  r.post('/sessions/:id/turn/pause', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const [session] = await db.select().from(ceremonySessions)
      .where(and(eq(ceremonySessions.id, id), eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId)));
    if (!session) return c.json({ error: 'Not found' }, 404);
    // Already paused (or nobody holds the floor) — idempotent, so a double-click or a
    // retried request cannot bank the same span twice.
    if (session.currentTurn == null || !session.turnStartedAt) {
      return c.json(await hydrate(tenantId, segmentId, id));
    }
    const now = new Date();
    await accrueTurn(id, session.currentTurn, now.getTime() - session.turnStartedAt.getTime());
    await db.update(ceremonySessions)
      .set({ turnStartedAt: null, updatedAt: now })
      .where(scopedToTenant(ceremonySessions, tenantId, eq(ceremonySessions.id, id)));
    return c.json(await hydrateChanged(c, tenantId, segmentId, id));
  });

  /** POST /sessions/:id/turn/resume — restart the clock on the current speaker. */
  r.post('/sessions/:id/turn/resume', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const [session] = await db.select().from(ceremonySessions)
      .where(and(eq(ceremonySessions.id, id), eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId)));
    if (!session) return c.json({ error: 'Not found' }, 404);
    // Not paused — nothing to resume, and restarting a running clock would DISCARD the
    // span accrued so far rather than adding to it.
    if (session.currentTurn == null || session.turnStartedAt) {
      return c.json(await hydrate(tenantId, segmentId, id));
    }
    const now = new Date();
    await db.update(ceremonySessions)
      .set({ turnStartedAt: now, updatedAt: now })
      .where(scopedToTenant(ceremonySessions, tenantId, eq(ceremonySessions.id, id)));
    return c.json(await hydrateChanged(c, tenantId, segmentId, id));
  });

  // POST /sessions/:id/attendance — "I am in the room right now".
  //
  // MEMBER-level on purpose, unlike every other session mutation: recording your own
  // presence is not an act of facilitation, and gating it on MANAGER would mean only
  // managers were ever marked present — turning the attendance record into a record of
  // who holds a role. The heartbeat can only ever write the CALLER's own identity;
  // there is no body field for whose presence to record.
  r.post('/sessions/:id/attendance', async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const userId = c.get('userId');
    if (!userId) return c.json({ error: 'Not authenticated' }, 401);

    const [session] = await db.select().from(ceremonySessions).where(and(
      eq(ceremonySessions.id, id), eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId),
    ));
    if (!session) return c.json({ error: 'Not found' }, 404);
    // A concluded session's attendance is settled; a late beat must not reopen it.
    if (session.status !== 'active') return c.json({ recorded: false, reason: 'session_closed' });

    const actor = await resolveActorFromContext(c.env as Env, db, c);
    await recordCeremonyPresence(db, {
      tenantId,
      segmentId,
      sessionId: id,
      memberKind: 'human',
      memberRef: userId,
      memberName: actor.name,
    });
    return c.json({ recorded: true });
  });

  // PATCH /sessions/:id/participants/:participantId/attendance — CORRECT a verdict.
  //
  // Attendance is derived from a presence heartbeat, and a derived-only record that
  // cannot be corrected is a record that quietly becomes untrue: someone who dialled in
  // from a phone, or whose browser never connected, was marked 'absent' with no recourse
  // — and 'absent' is an input to the rules that hand their work to an agent.
  //
  // The correction is stored with `attendance_source='manual'`, which is what makes it
  // DURABLE: `concludeCeremonySession` skips manual rows entirely, so a re-conclude or a
  // late heartbeat can refresh every inferred verdict without ever silently overwriting
  // a human's. Allowed on a CONCLUDED session too — most corrections are noticed after
  // the fact, and refusing them there would leave the wrong record permanent.
  r.patch('/sessions/:id/participants/:participantId/attendance', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const participantId = c.req.param('participantId');
    const body = await parseOptionalBody(c, AttendanceCorrectionBody);

    if (!body.attendance || !CORRECTABLE_VERDICTS.has(body.attendance)) {
      return c.json({ error: 'attendance must be present, absent or excused' }, 400);
    }

    const [session] = await db.select().from(ceremonySessions).where(and(
      eq(ceremonySessions.id, id), eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId),
    ));
    if (!session) return c.json({ error: 'Not found' }, 404);

    // Scoped by sessionId as well as id: a participant row id from another tenant's
    // session must not be addressable just because the session in the path is ours.
    const [participant] = await db.select().from(ceremonyParticipants).where(scopedToTenant(ceremonyParticipants, tenantId, eq(ceremonyParticipants.id, participantId), eq(ceremonyParticipants.sessionId, id)));
    if (!participant) return c.json({ error: 'Not found' }, 404);

    const now = new Date();
    const userId = c.get('userId') ?? null;
    await db.update(ceremonyParticipants).set({
      attendance: body.attendance,
      attendanceSource: 'manual',
      attendanceNote: body.note?.trim().slice(0, 280) || null,
      attendanceSetBy: userId,
      attendanceSetAt: now,
      updatedAt: now,
    }).where(scopedToTenant(ceremonyParticipants, tenantId, eq(ceremonyParticipants.id, participantId)));

    // Re-derive the session's denormalised counters from the corrected roster. The
    // history LIST renders from these alone, so a correction that did not update them
    // would show "1 of 4 attended" next to a detail panel listing three people present.
    const roster = await db.select({
      memberKind: ceremonyParticipants.memberKind,
      required: ceremonyParticipants.required,
      attendance: ceremonyParticipants.attendance,
    }).from(ceremonyParticipants).where(scopedToTenant(ceremonyParticipants, tenantId, eq(ceremonyParticipants.sessionId, id)));
    const humans = roster.filter((p) => p.memberKind === 'human');
    await db.update(ceremonySessions).set({
      humansExpected: humans.filter((p) => p.required).length,
      humansPresent: humans.filter((p) => p.attendance === 'present').length,
      updatedAt: now,
    }).where(scopedToTenant(ceremonySessions, tenantId, eq(ceremonySessions.id, id)));

    await recordActivity(c.env as Env, db, {
      tenantId,
      segmentId,
      projectId: session.projectId,
      actor: await resolveActorFromContext(c.env as Env, db, c),
      verb: 'ceremony.attendance.corrected',
      targetType: CEREMONY_TARGET_TYPE,
      targetId: id,
      targetLabel: participant.memberName,
      summary:
        `Attendance for ${participant.memberName} corrected from ${participant.attendance} to ` +
        `${body.attendance}${body.note ? ` — ${body.note.trim().slice(0, 120)}` : ''}.`,
      metadata: {
        participantId,
        memberKind: participant.memberKind,
        memberRef: participant.memberRef,
        from: participant.attendance,
        fromSource: participant.attendanceSource,
        to: body.attendance,
        note: body.note?.trim().slice(0, 280) ?? null,
      },
    }).catch((error) => { /* the timeline is best-effort — never fail the correction */ 
      reportCaughtError(error, { source: "presentation/routes/ceremonyRoutes.ts", operation: "createCeremonyRoutes" });
    });

    return c.json(await hydrateChanged(c, tenantId, segmentId, id));
  });

  // POST /sessions/:id/complete — end the session.
  //
  // Delegates ENTIRELY to concludeCeremonySession, the one path a ceremony ends by
  // (the cron reaper uses the same one). Attendance resolution, the unattended-ceremony
  // gate, agent reassignment, the schedule's autoDispatch opt-out and the bounded
  // dispatch all live there, so a session a human closed and one the manager closed
  // differ only in what is recorded about who closed it — never in what happened.
  r.post('/sessions/:id/complete', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const [session] = await db.select().from(ceremonySessions)
      .where(and(eq(ceremonySessions.id, id), eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId)));
    if (!session) return c.json({ error: 'Not found' }, 404);

    await concludeCeremonySession(c.env as Env, db, session, {
      concludedBy: 'human',
      actor: await resolveActorFromContext(c.env as Env, db, c),
    });

    return c.json(await hydrateChanged(c, tenantId, segmentId, id));
  });

  // POST /sessions/:id/minutes/canvas — write a concluded ceremony's minutes back onto
  // every board holding its card (the stand-up card's "Pull minutes onto the board").
  // The SAME use case that runs automatically when minutes are written or the ceremony
  // concludes — this is the on-demand door to it, not a second implementation. Any
  // member: generating minutes is member-level, and so is putting them where the team is.
  r.post('/sessions/:id/minutes/canvas', async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const [session] = await db.select({ id: ceremonySessions.id }).from(ceremonySessions)
      .where(and(eq(ceremonySessions.id, id), eq(ceremonySessions.tenantId, tenantId), eq(ceremonySessions.segmentId, segmentId)));
    if (!session) return c.json({ error: 'Not found' }, 404);
    return c.json(await syncCeremonyMinutesToCanvas(db, c.env as Env, { tenantId, ceremonyId: session.id }));
  });

  // GET /sessions/history?projectId=&kind=&limit=&before= — the ceremonies that HAVE run.
  //
  // The gap this closes: GET /sessions only ever returned the ACTIVE session, so a
  // completed ceremony was written to the database and then unreadable except in the
  // tenant-wide rollup's aggregates. "When did we last run a standup, and who missed
  // it?" had no answer anywhere in the product.
  //
  // Renders entirely from the denormalised counters on the session row (0365) — no
  // per-session participant fan-out — so a page of 20 is one query. Keyset-paginated on
  // startedAt, matching the activity timeline's cursor shape.
  r.get('/sessions/history', async (c) => {
    const { tenantId, segmentId } = scope(c);
    const projectId = Number(c.req.query('projectId'));
    if (!projectId) return c.json({ error: 'projectId is required' }, 400);
    const kind = c.req.query('kind');
    const limit = limitParam(c.req.query('limit'), 20, 50);
    const before = c.req.query('before');
    const beforeDate = before ? new Date(before) : null;

    const rows = await db.select({
      id: ceremonySessions.id,
      kind: ceremonySessions.kind,
      status: ceremonySessions.status,
      facilitatorId: ceremonySessions.facilitatorId,
      startedAt: ceremonySessions.startedAt,
      endedAt: ceremonySessions.endedAt,
      scheduleId: ceremonySessions.scheduleId,
      concludedBy: ceremonySessions.concludedBy,
      closeReason: ceremonySessions.closeReason,
      humansExpected: ceremonySessions.humansExpected,
      humansPresent: ceremonySessions.humansPresent,
      reassignedCount: ceremonySessions.reassignedCount,
      dispatchedCount: ceremonySessions.dispatchedCount,
    })
      .from(ceremonySessions)
      .where(and(
        eq(ceremonySessions.tenantId, tenantId),
        eq(ceremonySessions.segmentId, segmentId),
        eq(ceremonySessions.projectId, projectId),
        // History is what has ALREADY run; the live session has its own endpoint.
        ne(ceremonySessions.status, 'active'),
        ...(kind && CEREMONY_KINDS.has(kind) ? [eq(ceremonySessions.kind, kind)] : []),
        ...(beforeDate && !Number.isNaN(beforeDate.getTime()) ? [lt(ceremonySessions.startedAt, beforeDate)] : []),
      ))
      .orderBy(desc(ceremonySessions.startedAt))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const sessions = rows.slice(0, limit);
    const last = sessions[sessions.length - 1];
    return c.json({
      sessions,
      nextCursor: hasMore && last ? last.startedAt.toISOString() : null,
    });
  });

  // GET /sessions/:id — one session in full: the roster WITH attendance verdicts, plus
  // the journal of what the ceremony did (reassignments, the close itself), read from
  // `activity_log` — the one canonical audit store, not a ceremony-specific event table.
  //
  // Registered AFTER '/sessions/history' so the literal segment is never swallowed by
  // this param route.
  r.get('/sessions/:id', async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const detail = await hydrate(tenantId, segmentId, id);
    if (!detail) return c.json({ error: 'Not found' }, 404);

    const journal = await getActivityLog(c.env as Env, db, tenantId, {
      targetType: CEREMONY_TARGET_TYPE,
      targetId: id,
      limit: 100,
    }).catch(() => ({ events: [], nextCursor: null }));

    return c.json({ ...detail, journal: journal.events });
  });

  // ── Schedules ──────────────────────────────────────────────────────────────
  // The cadence layer: the frequent cron sweep (runDueCeremonies) opens a session
  // with its roster pre-seeded for every due row. Cadence is a 5-field cron + IANA
  // timezone — the SAME representation as qa_schedules / workflow_triggers.
  // Reads are member-level; writes are MANAGER+.

  r.get('/schedules', async (c) => {
    const { tenantId, segmentId } = scope(c);
    const projectId = Number(c.req.query('projectId'));
    if (!projectId) return c.json({ error: 'projectId is required' }, 400);
    const env = c.env as Env;
    const schedules = await getOrSetCached(
      env,
      schedulesCacheKey(tenantId, segmentId, projectId),
      () => db.select().from(ceremonySchedules).where(and(
        eq(ceremonySchedules.tenantId, tenantId),
        eq(ceremonySchedules.segmentId, segmentId),
        eq(ceremonySchedules.projectId, projectId),
      )).orderBy(desc(ceremonySchedules.updatedAt)),
      { kvTtlSeconds: 120, l1TtlMs: 15_000 },
    );
    return c.json({ schedules });
  });

  r.post('/schedules', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const body = await parseOptionalBody(c, CreateScheduleBody);
    if (!body.projectId) return c.json({ error: 'projectId is required' }, 400);
    if (!body.cron || !isValidCron(body.cron)) return c.json({ error: 'A valid cron expression is required' }, 400);
    const kind = body.kind ?? 'standup';
    if (!CEREMONY_KINDS.has(kind)) return c.json({ error: 'kind must be standup or planning' }, 400);

    const timezone = body.timezone ?? 'UTC';
    const enabled = body.enabled ?? true;
    const [schedule] = await db.insert(ceremonySchedules).values({
      tenantId, segmentId, projectId: body.projectId, kind,
      cron: body.cron, timezone, enabled,
      turnMode: body.turnMode ?? null,
      turnSeconds: body.turnSeconds ?? null,
      participantScope: body.participantScope === 'roster' ? 'roster' : 'members',
      participants: JSON.stringify(body.participants ?? []),
      maxParticipants: Math.min(Math.max(1, body.maxParticipants ?? 25), 100),
      autoDispatch: body.autoDispatch ?? false,
      // Arm at create time — the sweep treats an unarmed row as NOT due, so this is
      // the first-poll guard: a new schedule fires at its first real cadence instant.
      nextRunAt: enabled ? nextRunOrNull(body.cron, timezone) : null,
      createdBy: c.get('userId') ?? null,
      updatedAt: new Date(),
    }).returning();
    if (!schedule) throw new InternalError('Failed to create schedule');
    // An armed schedule is work for the `ceremonies` sweep, whose tick is KV-gated: the cron's next-due
    // stamp was published by the last active tick and cannot know about this row, so signal.
    if (enabled) await signalPendingWork(c.env as Env);
    await invalidateCached(c.env as Env, schedulesCacheKey(tenantId, segmentId, body.projectId)).catch((error) => {
      reportCaughtError(error, { source: "presentation/routes/ceremonyRoutes.ts", operation: "createCeremonyRoutes" });
    });
    return c.json({ schedule }, 201);
  });

  r.patch('/schedules/:id', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const id = c.req.param('id');
    const body = await parseOptionalBody(c, PatchScheduleBody);
    if (body.cron !== undefined && !isValidCron(body.cron)) return c.json({ error: 'Invalid cron expression' }, 400);
    if (body.kind !== undefined && !CEREMONY_KINDS.has(body.kind)) return c.json({ error: 'kind must be standup or planning' }, 400);

    const [existing] = await db.select().from(ceremonySchedules).where(and(
      eq(ceremonySchedules.id, id), eq(ceremonySchedules.tenantId, tenantId), eq(ceremonySchedules.segmentId, segmentId),
    ));
    if (!existing) return c.json({ error: 'Not found' }, 404);

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ['kind', 'cron', 'timezone', 'enabled', 'turnMode', 'turnSeconds', 'autoDispatch'] as const) {
      if (body[k] !== undefined) patch[k] = body[k];
    }
    if (body.participantScope !== undefined) patch.participantScope = body.participantScope === 'roster' ? 'roster' : 'members';
    if (body.participants !== undefined) patch.participants = JSON.stringify(body.participants);
    if (body.maxParticipants !== undefined) patch.maxParticipants = Math.min(Math.max(1, body.maxParticipants), 100);

    // Re-arm when the cadence changes or the row is (re)enabled; disarm on disable
    // so a paused schedule can't fire the instant it is re-enabled.
    const enabled = body.enabled ?? existing.enabled;
    if (!enabled) {
      patch.nextRunAt = null;
    } else if (body.cron !== undefined || body.timezone !== undefined || body.enabled === true) {
      patch.nextRunAt = nextRunOrNull(body.cron ?? existing.cron, body.timezone ?? existing.timezone);
    }

    const [schedule] = await db.update(ceremonySchedules).set(patch)
      .where(and(eq(ceremonySchedules.id, id), eq(ceremonySchedules.tenantId, tenantId)))
      .returning();
    if (!schedule) return c.json({ error: 'Not found' }, 404);
    // Re-armed (enabled, or its cadence changed): same reason as on create.
    if (patch.nextRunAt != null) await signalPendingWork(c.env as Env);
    await invalidateCached(c.env as Env, schedulesCacheKey(tenantId, segmentId, existing.projectId)).catch((error) => {
      reportCaughtError(error, { source: "presentation/routes/ceremonyRoutes.ts", operation: "createCeremonyRoutes" });
    });
    return c.json({ schedule });
  });

  r.delete('/schedules/:id', requireRole(TenantRole.MANAGER), async (c) => {
    const { tenantId, segmentId } = scope(c);
    const [schedule] = await db.delete(ceremonySchedules)
      .where(and(eq(ceremonySchedules.id, c.req.param('id')), eq(ceremonySchedules.tenantId, tenantId), eq(ceremonySchedules.segmentId, segmentId)))
      .returning({ projectId: ceremonySchedules.projectId });
    if (!schedule) return c.json({ error: 'Not found' }, 404);
    await invalidateCached(c.env as Env, schedulesCacheKey(tenantId, segmentId, schedule.projectId)).catch((error) => {
      reportCaughtError(error, { source: "presentation/routes/ceremonyRoutes.ts", operation: "createCeremonyRoutes" });
    });
    return c.json({ deleted: true });
  });

  return r;
}

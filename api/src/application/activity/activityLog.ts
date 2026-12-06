import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Unified activity / audit log — the ONE canonical write + read path for "who did
 * what, to what, when" across the whole workforce (team members, external talent /
 * hires, AI agents, and the platform itself).
 *
 * WRITE: `recordActivity(env, db, input)` — a best-effort, never-throws emitter
 * called from every mutation site. A mutation must never fail because its audit
 * write did, so failures are swallowed; on success it bumps the read cache so the
 * timeline reflects the new event immediately.
 *
 * ACTOR: polymorphic `(type, ref)` following the existing (kind, ref) convention.
 * `resolveActorFromContext` turns a request's JWT identity into an ActorIdentity,
 * classifying a tenant member as 'human' and an engaged external freelancer as
 * 'hire' (cached — membership/identity changes rarely). Agent-initiated mutations
 * pass an explicit actor via the `*Actor` constructors.
 *
 * READ: `getActivityLog(env, db, tenantId, filter)` — THE read: version-token
 * cached, keyset- (or offset-) paginated, with actor/target/verb/event-type/
 * project/object/domain filters. Every activity and audit feed over this table
 * is a filter on it (see "Read path" below).
 */
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { activityLog, agentHosts, freelancerEngagements, ideAgents, objects, tenantMembers, users } from '../../infrastructure/database/schema';
import { bumpCacheVersion, getCacheVersion, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { siblingDatabase } from '../../infrastructure/database/connection';
import { boundedIntParam } from '../../domain/shared/boundedInt';
import { triggerOperation } from '../operations/triggerOperation';

/**
 * WHO acted. `visitor` is an ANONYMOUS one — no user row, no tenant, an opaque
 * browser-minted id in `ref` — and it is a member of this union rather than a
 * table of its own: the consolidated data model maps the retired `demo_events`
 * onto the `event_log` primitive, so a visitor's navigation is the same fact as
 * every other actor's, recorded by the same writer (migration 1111).
 *
 * `learner` is the same argument for the LRS (1112): an xAPI statement names its
 * actor with an email or an account pair the platform usually has no user row
 * for, so a learner is identified by a digest of that identifier rather than by
 * a key into `users`.
 */
export type ActorType = 'human' | 'hire' | 'cloud_agent' | 'host_agent' | 'system' | 'visitor' | 'learner';

export interface ActorIdentity {
  type: ActorType;
  /** Id into the per-type table (users.id / ide_agents.id / agent_hosts.id); null for system. */
  ref: string | null;
  name: string;
  /** freelancer_engagements.id when the actor is an external hire. */
  engagementId?: string | null;
}

export interface ActivityInput {
  /** null only for platform-global events (e.g. a pre-tenant login/registration). */
  tenantId: number | null;
  /** Stable producer key. UNIQUE in the database, so a writer that can be retried
   *  — an outbox projection, an xAPI statement id — gets idempotency from the
   *  index instead of from a read-then-write race. */
  eventKey?: string | null;
  segmentId?: string | null;
  projectId?: number | null;
  actor: ActorIdentity;
  /** Free-form action verb, e.g. 'task.created', 'comment.added', 'deploy.recorded'. */
  verb: string;
  targetType?: string | null;
  targetId?: string | number | null;
  targetLabel?: string | null;
  /**
   * The `objects` row this event belongs to.
   *
   * `activity_log.object_id` has existed since PRD 20 §6.3 — "the registry
   * reference, what makes `/api/objects/:id/activity` ONE endpoint instead of one
   * per subsystem" — and no writer set it, so that endpoint answered empty for
   * every event this function has ever appended. Passing it is optional because
   * plenty of events (a login, a cron sweep) belong to no object; leaving it
   * unsettable was the drift.
   */
  objectId?: string | null;
  summary?: string | null;
  metadata?: Record<string, unknown> | null;
  occurredAt?: Date;
}

/** The system/platform actor (cron sweeps, webhooks, automated maintenance). */
export const SYSTEM_ACTOR: ActorIdentity = { type: 'system', ref: null, name: 'System' };
/** Build an on-prem (host) agent actor. */
export function hostAgentActor(agentHostId: number | string, name: string): ActorIdentity {
  return { type: 'host_agent', ref: String(agentHostId), name };
}
/** Build a cloud agent actor (ide_agents.id value-ref). */
export function cloudAgentActor(agentRef: string, name: string): ActorIdentity {
  return { type: 'cloud_agent', ref: agentRef, name };
}

// ── Model provenance on an activity row ─────────────────────────────────────

/**
 * The subset of an activity row's free-form `metadata` that answers "WHICH MODEL
 * served this agent turn". Written by every LLM-backed emit site (the Brain
 * addressed-agent loop, the gateway default-agent turn) and read verbatim by the
 * audit timeline's model chip — so the key names here are the wire contract with
 * `AuditTrailPanel`.
 *
 * NOTE: activity rows are best-effort (see {@link recordActivity}) — this is an
 * OBSERVABILITY signal, never a billing one. `llm_usage_log` stays the single
 * source of truth for metering.
 */
export interface ModelActivityMetadata extends Record<string, unknown> {
  /** Emit site, e.g. 'brain-chat' | 'gateway' | 'mcp'. */
  via?: string;
  /** The model the proxy actually routed to (ProxyResult.resolvedModel). */
  model?: string;
  /** Resolved vendor id, e.g. 'anthropic' | 'openai' | 'googleai'. */
  vendor?: string;
  /** Which account served it — mirrors ReplyProvenance.account ('own' | 'shared' | 'shared_byo_unused'). */
  account?: string;
  /** True when the tenant's OWN connected credential paid for the turn. */
  byoFunded?: boolean;
  /** Set when the project's own Evermind generated the reply. */
  evermind?: { version: number };
}

/**
 * Build the model-provenance `metadata` payload for an activity row. ONE builder
 * shared by every LLM emit site so the audit chip reads identical keys wherever
 * the turn was served from. Nullish/empty fields are omitted rather than written
 * as nulls, keeping the stored jsonb small and the chip's presence checks simple.
 */
export function buildModelActivityMetadata(args: {
  via: string;
  model?: string | null;
  vendor?: string | null;
  account?: string | null;
  byoFunded?: boolean | null;
  evermind?: { version: number } | null;
  /** Extra emit-site-specific keys (e.g. `{ tool }`, `{ chatId }`). */
  extra?: Record<string, unknown>;
}): ModelActivityMetadata {
  const model = args.model?.trim() || undefined;
  const vendor = args.vendor?.trim() || undefined;
  const account = args.account?.trim() || undefined;
  return {
    via: args.via,
    ...(model ? { model } : {}),
    ...(vendor ? { vendor } : {}),
    ...(account ? { account } : {}),
    ...(args.byoFunded == null ? {} : { byoFunded: args.byoFunded }),
    ...(args.evermind ? { evermind: args.evermind } : {}),
    ...(args.extra ?? {}),
  };
}

export function activityLogVersionKey(tenantId: number | null): string {
  return `activity-log:tenant:${tenantId ?? 'global'}`;
}

/**
 * WHICH DATABASE HOLDS `activity_log` — the single answer, for every reader and
 * every writer.
 *
 * The relation exists on both Neon endpoints, and the audit trail is whichever one
 * `NEON_TRANSACTIONAL_DATABASE_URL` names, falling back to the caller's `db` when the
 * split is not configured (local, tests, a pre-split deployment).
 *
 * WHY THIS IS A FUNCTION AND NOT A TERNARY AT EACH SITE. It used to be the latter, and
 * three writers that build their rows correctly never got one: `EntityService`,
 * `demoSeedService` and the LRS all inserted into the caller's `db`, i.e. PRIMARY, while
 * {@link listActivityLog} read from the transactional endpoint. 85k audit rows landed on
 * a database no activity surface queries — invisible, and growing. A write that reaches
 * a different database than the read is not a degraded log line, it is a silently
 * incomplete audit trail, so the choice belongs in ONE place that every site calls.
 */
export function activityDatabase(env: Env | undefined, db: Db): Db {
  return siblingDatabase(env, db, 'operational');
}

/**
 * Emit one activity/audit event. Best-effort: never throws — a mutation must not
 * fail because its audit write did. Bumps the read cache so the timeline reflects
 * the new event on the next read.
 */
export async function recordActivity(env: Env | undefined, db: Db, input: ActivityInput): Promise<void> {
  try {
    await activityDatabase(env, db).insert(activityLog).values(toActivityRow(input));
    await bumpCacheVersion(env as Env, activityLogVersionKey(input.tenantId));
    // An audit write is when audit events reach a collector: the event half of `otel-audit-export` (batched by its `minIntervalMs`).
    if (env) void triggerOperation(env, undefined, 'otel-audit-export');
  } catch (error) {
    // Best-effort — audit failures must not break the mutation, but they must be
    // diagnosable. Never include the free-form metadata because it may contain
    // tenant-sensitive content.
    reportCaughtError(error, { source: "application/activity/activityLog.ts", operation: "recordActivity", context: { logMessage: '[activity-log] append failed', details: {
      tenantId: input.tenantId,
      projectId: input.projectId ?? null,
      verb: input.verb,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      actorType: input.actor.type,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
  }
}

/**
 * The ActivityInput → row projection.
 *
 * Exported, and shared by three writers with three different error contracts:
 * the two below are best-effort (an audit failure must not break a mutation),
 * while the LRS inserts these rows itself because a statement POST that silently
 * lost a statement is a conformance failure, not a degraded log line. What must
 * NOT differ between them is the projection, so there is one.
 */
export function toActivityRow(input: ActivityInput): typeof activityLog.$inferInsert {
  return {
    tenantId: input.tenantId ?? null,
    eventKey: input.eventKey ?? null,
    segmentId: input.segmentId ?? null,
    projectId: input.projectId ?? null,
    actorType: input.actor.type,
    actorRef: input.actor.ref ?? null,
    actorName: input.actor.name ? input.actor.name.slice(0, 255) : null,
    engagementId: input.actor.engagementId ?? null,
    verb: input.verb,
    targetType: input.targetType ?? null,
    targetId: input.targetId != null ? String(input.targetId).slice(0, 64) : null,
    targetLabel: input.targetLabel ? input.targetLabel.slice(0, 300) : null,
    objectId: input.objectId ?? null,
    summary: input.summary ?? null,
    metadata: (input.metadata ?? null) as Record<string, unknown> | null,
    occurredAt: input.occurredAt ?? new Date(),
  };
}

/**
 * Append MANY events as one statement.
 *
 * The single-row emitter is right for a mutation site, and wrong for a stream:
 * an anonymous visitor's batch flushes up to forty events on page-hide, and
 * forty inserts plus forty cache bumps is an N+1 on the platform's busiest
 * unauthenticated path. One insert, then one version bump per distinct tenant.
 *
 * Best-effort on the same terms as {@link recordActivity} — and more so here,
 * because the unload path has nobody left to report a failure to.
 */
export async function recordActivityBatch(env: Env | undefined, db: Db, inputs: ActivityInput[]): Promise<void> {
  if (inputs.length === 0) return;
  try {
    await activityDatabase(env, db).insert(activityLog).values(inputs.map(toActivityRow));
    const tenants = new Set(inputs.map((i) => i.tenantId ?? null));
    await Promise.all([...tenants].map((t) => bumpCacheVersion(env as Env, activityLogVersionKey(t))));
  } catch (error) {
    reportCaughtError(error, { source: "application/activity/activityLog.ts", operation: "recordActivityBatch", context: { logMessage: '[activity-log] batch append failed', details: {
      count: inputs.length,
      verb: inputs[0]?.verb ?? null,
      actorType: inputs[0]?.actor.type ?? null,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
  }
}

/**
 * Resolve the human/hire acting in this request into an ActorIdentity. Falls back
 * to the system actor for unauthenticated / agentHost-token paths (no user id).
 */
export async function resolveActorFromContext(env: Env | undefined, db: Db, c: Context<HonoEnv>): Promise<ActorIdentity> {
  const userId = c.get('userId') as string | undefined;
  const tenantId = c.get('tenantId') as number | undefined;
  if (!userId || !tenantId) return SYSTEM_ACTOR;
  return resolveHumanActor(env, db, tenantId, userId);
}

/**
 * Classify + name a user acting in a tenant: a tenant member is 'human'; an
 * external freelancer engaged in this tenant is 'hire' (with the engagement id).
 * Cached (300s) — membership and display names change rarely.
 */
export async function resolveHumanActor(env: Env | undefined, db: Db, tenantId: number, userId: string): Promise<ActorIdentity> {
  return getOrSetCached(env as Env, `actor:tenant:${tenantId}:user:${userId}`, async (): Promise<ActorIdentity> => {
    const [u] = await db
      .select({ displayName: users.displayName, username: users.username, email: users.email, accountType: users.accountType })
      .from(users).where(eq(users.id, userId)).limit(1);
    const name = u?.displayName || u?.username || u?.email || 'Unknown';

    const [member] = await db
      .select({ id: tenantMembers.id })
      .from(tenantMembers)
      .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, userId), eq(tenantMembers.isActive, true)))
      .limit(1);
    if (member) return { type: 'human', ref: userId, name, engagementId: null };

    const [eng] = await db
      .select({ id: freelancerEngagements.id })
      .from(freelancerEngagements)
      .where(and(
        eq(freelancerEngagements.tenantId, tenantId),
        eq(freelancerEngagements.freelancerUserId, userId),
        inArray(freelancerEngagements.status, ['active', 'interviewing', 'invited']),
      ))
      .orderBy(desc(freelancerEngagements.createdAt)).limit(1);
    if (eng) return { type: 'hire', ref: userId, name, engagementId: eng.id };

    // Not a member and no engagement (e.g. owner acting before a membership
    // backfill) — classify by the global account type.
    return { type: u?.accountType === 'freelancer' ? 'hire' : 'human', ref: userId, name, engagementId: null };
  }, { kvTtlSeconds: 300 });
}

/**
 * Resolve an opaque authorship ref (work_deltas.createdBy, an agent self-ref,
 * etc.) into an ActorIdentity of ANY kind — tries user (human/hire), then cloud
 * agent (ide_agents), then on-prem host agent (agent_hosts). Cached (300s). Used
 * where the writer only knows a bare ref, not the request context.
 */
export async function resolveActorByRef(env: Env, db: Db, tenantId: number, ref: string | null | undefined): Promise<ActorIdentity> {
  if (!ref) return SYSTEM_ACTOR;
  return getOrSetCached(env, `actor-ref:tenant:${tenantId}:${ref}`, async (): Promise<ActorIdentity> => {
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, ref)).limit(1);
    if (u) return resolveHumanActor(env, db, tenantId, ref);

    const [ca] = await db
      .select({ name: ideAgents.name })
      .from(ideAgents).where(and(eq(ideAgents.tenantId, tenantId), eq(ideAgents.id, ref))).limit(1);
    if (ca) return { type: 'cloud_agent', ref, name: ca.name ?? ref };

    if (/^\d+$/.test(ref)) {
      const [ha] = await db
        .select({ name: agentHosts.name })
        .from(agentHosts).where(and(eq(agentHosts.tenantId, tenantId), eq(agentHosts.id, Number(ref)))).limit(1);
      if (ha) return hostAgentActor(ref, ha.name ?? ref);
    }
    // Unknown ref shape → treat as an agent self-ref (its own label).
    return { type: 'cloud_agent', ref, name: ref };
  }, { kvTtlSeconds: 300 });
}

// ── Read path ───────────────────────────────────────────────────────────────
//
// THE read of `activity_log`. Every activity / audit feed in the api is a filter
// over this one function:
//
//   GET /api/activity/log                   tenant timeline (actor/target/verb/project)
//   GET /api/audit/events                   AuditService → AuditRepository (eventType,
//   GET /api/audit/users/:userId/activity     resourceType, user; offset paging)
//   GET /api/objects/:id/activity           ObjectRegistry  (objectId)
//   GET /api/<domain>/activity              DomainService   (domain)
//   the ceremony journal                    (targetType + targetId)
//
// Those used to be four separate queries with four cache policies, and two of
// them (object + domain) read the CALLER's database while every writer appends
// to `activityDatabase` — the exact split the note on that function describes,
// so those two feeds could only ever show rows a pre-split writer had left on
// the primary. One query, one database, one version-token cache.
//
// DISTINCT, deliberately not folded in here: `admin_audit_log` (the superadmin
// forensic trail — application/audit/adminAuditLog.ts), `manager_actions` (the
// manager's decision ledger, with its own decision schema), `activity_events`
// (ingested repo commits/PRs per contributor — a signal table, not an audit
// trail) and a canvas session's own event stream + comments.

export interface ActivityLogFilter {
  actorType?: string;
  actorRef?: string;
  targetType?: string;
  targetId?: string;
  projectId?: number;
  verb?: string;
  /**
   * The legacy audit event-type spelling: the verb with its dots underscored
   * ('user.login' ↔ 'user_login'). Compared in that form on the SQL side so a
   * verb with two dots still matches exactly.
   */
  eventType?: string;
  /** The `objects` row the events belong to (one object's trail). */
  objectId?: string;
  /** Every event on an object in this seat/domain (a seat's landing timeline). */
  domain?: string;
  /** Keyset cursor: return rows with id < beforeId (id is monotonic). */
  beforeId?: number;
  /** Offset paging, for the audit readers that have always paged by offset. */
  offset?: number;
  limit?: number;
}

export interface ActivityLogRow {
  id: number;
  actorType: string;
  actorRef: string | null;
  actorName: string | null;
  engagementId: string | null;
  verb: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  summary: string | null;
  projectId: number | null;
  occurredAt: string;
  metadata: unknown;
  /** The registry object the event belongs to, with its kind and title so a
   *  timeline can name it without a second read. */
  objectId: string | null;
  objectKind: string | null;
  objectTitle: string | null;
}

export interface ActivityLogPage {
  events: ActivityLogRow[];
  nextCursor: number | null;
}

/** Default and ceiling for one page of any activity feed. */
const ACTIVITY_PAGE_DEFAULT = 50;
// 500 is the largest page any feed has ever served (`/api/audit/events`); a
// consolidated read must not shrink an existing contract.
const ACTIVITY_PAGE_MAX = 500;

function activityPageSize(limit: number | undefined): number {
  return boundedIntParam(limit, { def: ACTIVITY_PAGE_DEFAULT, min: 1, max: ACTIVITY_PAGE_MAX });
}

async function queryActivityLog(db: Db, coreDb: Db, tenantId: number, filter: ActivityLogFilter, limit: number): Promise<ActivityLogPage> {
  const conds = [eq(activityLog.tenantId, tenantId)];
  if (filter.actorType) conds.push(eq(activityLog.actorType, filter.actorType));
  if (filter.actorRef) conds.push(eq(activityLog.actorRef, filter.actorRef));
  if (filter.targetType) conds.push(eq(activityLog.targetType, filter.targetType));
  if (filter.targetId) conds.push(eq(activityLog.targetId, filter.targetId));
  if (filter.projectId != null) conds.push(eq(activityLog.projectId, filter.projectId));
  if (filter.verb) conds.push(eq(activityLog.verb, filter.verb));
  if (filter.eventType) conds.push(sql`replace(${activityLog.verb}, '.', '_') = ${filter.eventType}`);
  if (filter.objectId) conds.push(eq(activityLog.objectId, filter.objectId));
  if (filter.beforeId != null) conds.push(lt(activityLog.id, filter.beforeId));

  // `objects` lives on the CORE database while `activity_log` is read from the
  // operational sibling (see `activityDatabase`), so the two can never be joined in
  // SQL — a join there fails with `relation "objects" does not exist` whenever the
  // split is configured. The domain filter is resolved to object ids, and each row's
  // kind/title is attached in a second read against the core database.
  if (filter.domain) {
    const inDomain = await coreDb
      .select({ id: objects.id })
      .from(objects)
      .where(and(eq(objects.tenantId, tenantId), eq(objects.domain, filter.domain)));
    if (inDomain.length === 0) return { events: [], nextCursor: null };
    conds.push(inArray(activityLog.objectId, inDomain.map((o) => o.id)));
  }

  const rows = await db
    .select({
      id: activityLog.id,
      actorType: activityLog.actorType,
      actorRef: activityLog.actorRef,
      actorName: activityLog.actorName,
      engagementId: activityLog.engagementId,
      verb: activityLog.verb,
      targetType: activityLog.targetType,
      targetId: activityLog.targetId,
      targetLabel: activityLog.targetLabel,
      summary: activityLog.summary,
      projectId: activityLog.projectId,
      occurredAt: activityLog.occurredAt,
      metadata: activityLog.metadata,
      objectId: activityLog.objectId,
    })
    .from(activityLog)
    .where(and(...conds))
    .orderBy(desc(activityLog.id))
    .limit(limit + 1)
    .offset(filter.offset ?? 0);

  const hasMore = rows.length > limit;
  const objectIds = [...new Set(rows.slice(0, limit).map((r) => r.objectId).filter((id): id is string => !!id))];
  const objectById = new Map<string, { kind: string | null; title: string | null }>();
  if (objectIds.length > 0) {
    const found = await coreDb
      .select({ id: objects.id, kind: objects.kind, title: objects.title })
      .from(objects)
      .where(inArray(objects.id, objectIds));
    for (const o of found) objectById.set(o.id, { kind: o.kind, title: o.title });
  }
  const events: ActivityLogRow[] = rows.slice(0, limit).map((r) => ({
    id: Number(r.id),
    actorType: r.actorType,
    actorRef: r.actorRef,
    actorName: r.actorName,
    engagementId: r.engagementId,
    verb: r.verb,
    targetType: r.targetType,
    targetId: r.targetId,
    targetLabel: r.targetLabel,
    summary: r.summary,
    projectId: r.projectId,
    occurredAt: (r.occurredAt as Date).toISOString(),
    metadata: r.metadata,
    objectId: r.objectId ?? null,
    objectKind: (r.objectId && objectById.get(r.objectId)?.kind) || null,
    objectTitle: (r.objectId && objectById.get(r.objectId)?.title) || null,
  }));
  const last = events[events.length - 1];
  return { events, nextCursor: hasMore && last ? last.id : null };
}

/**
 * Read the tenant's activity/audit timeline — THE activity read (see the block
 * above for every feed served through it). Version-token cached (the filter
 * keyspace is unbounded) with a 120s KV backstop; the version bumps on every
 * `recordActivity` write so a new event shows on the next read, on every feed.
 */
export async function getActivityLog(env: Env, db: Db, tenantId: number, filter: ActivityLogFilter): Promise<ActivityLogPage> {
  // A read also projects lifecycle rows a direct SQL writer left in the outbox: the lazy half of `execution-lifecycle-outbox` (throttled by the operation).
  void triggerOperation(env, undefined, 'execution-lifecycle-outbox', 'lazy');
  const limit = activityPageSize(filter.limit);
  const version = await getCacheVersion(env, activityLogVersionKey(tenantId));
  const key = `activity-log:list:tenant:${tenantId}:v:${version}:${JSON.stringify({ ...filter, limit })}`;
  return getOrSetCached(env, key, () => queryActivityLog(activityDatabase(env, db), db, tenantId, filter, limit), { kvTtlSeconds: 120 });
}

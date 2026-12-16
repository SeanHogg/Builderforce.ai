/**
 * Tenant scoping — the structural form of the platform's most important invariant.
 *
 * 261 of the 318 tables carry a `tenant_id`, and "every query against them filters
 * by the caller's tenant" is the rule that keeps one customer's data out of
 * another's. Today that rule is re-typed by hand at ~1,100 call sites as
 * `and(eq(table.tenantId, tenantId), …)`. Every one of those is a chance to forget
 * it, and forgetting it is silent: the query still compiles, still returns rows,
 * and returns SOMEONE ELSE'S rows. (One such omission is already on record — the
 * cross-tenant write on `POST /api/agent-hosts/:id/file-change`.)
 *
 * {@link scopedToTenant} makes the predicate a thing you CALL rather than a thing
 * you remember:
 *
 *   db.select().from(tasks).where(scopedToTenant(tasks, tenantId, eq(tasks.id, id)))
 *
 * Two properties matter:
 *
 *   1. The type parameter only accepts a table that actually HAS a `tenantId`
 *      column, so pointing it at the wrong table is a compile error rather than a
 *      silently-unfiltered query.
 *   2. It is greppable. `npm run check:tenant-scope` parses every Drizzle
 *      statement, and a query against a tenant-owned table with neither this
 *      helper nor an explicit tenant predicate fails the build.
 *
 * For the segmented tier (`segment_id`, the isolation level below the tenant) use
 * {@link scopedToSegment}, which adds the segment predicate on top.
 */

import { and, eq, isNull, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from './connection';
import { projects, tasks } from './schema';

/** Any table in the schema that is owned by a tenant. */
export interface TenantOwnedTable {
  tenantId: PgColumn;
}

/** A tenant-owned table that is further partitioned into segments. */
export interface SegmentOwnedTable extends TenantOwnedTable {
  segmentId: PgColumn;
}

/**
 * The tenant predicate for `table`, ANDed with any additional conditions.
 *
 * Pass it straight to `.where()`. `undefined` conditions are dropped, so callers
 * can inline optional filters without building an array first:
 *
 *   .where(scopedToTenant(tasks, tenantId, status ? eq(tasks.status, status) : undefined))
 *
 * The return type is non-optional `SQL` — unlike a bare `and(...)`, which is
 * `SQL | undefined` and therefore assignable to `.where()` even when every
 * condition dropped out. There is always at least the tenant predicate here, so
 * this can never degrade to an unfiltered query.
 */
export function scopedToTenant(
  table: TenantOwnedTable,
  tenantId: number,
  ...conditions: Array<SQL | undefined>
): SQL {
  // `and` returns SQL | undefined only when it receives no defined conditions;
  // the tenant predicate is always present, so the assertion is total.
  return and(eq(table.tenantId, tenantId), ...conditions) as SQL;
}

/**
 * First row of `table` matching `predicate` inside `tenantId`, or `null`.
 *
 * The "select one row by id, tenant-scoped" shape that was hand-written at dozens
 * of sites: `select().from(t).where(scopedToTenant(t, tenantId, …)).limit(1)` then
 * `row ?? null`. The tenant predicate is applied here, so a caller cannot omit it.
 */
export async function firstInTenant<T extends TenantOwnedTable & PgTable>(
  db: Db,
  table: T,
  tenantId: number,
  predicate: SQL,
  ...moreConditions: Array<SQL | undefined>
): Promise<T['$inferSelect'] | null> {
  const [row] = await db
    .select()
    .from(table as PgTable)
    .where(scopedToTenant(table, tenantId, predicate, ...moreConditions))
    .limit(1);
  return (row as T['$inferSelect'] | undefined) ?? null;
}

/**
 * Delete the row of `table` whose `idCol` equals `id` inside `tenantId`.
 * Returns true when a row was deleted; callers keep throwing their own 404.
 * `idCol` is typed as THIS table's own `id` column, so a column of another
 * table (or a non-key column of this one) cannot be passed by mistake.
 */
export async function deleteInTenant<T extends TenantOwnedTable & PgTable & { id: PgColumn }>(
  db: Db,
  table: T,
  tenantId: number,
  idCol: T['id'],
  id: string | number,
): Promise<boolean> {
  const deleted = await db
    .delete(table)
    .where(scopedToTenant(table, tenantId, eq(idCol, id)))
    .returning({ id: idCol });
  return deleted.length > 0;
}

/**
 * The tenant predicate for a table whose `tenant_id` is NULLABLE, where a NULL
 * means "no tenant" rather than "any tenant".
 *
 * A handful of tables record something a signed-out or pre-tenant actor did — a
 * rating pressed on a marketing surface, for instance. Their `tenant_id` is
 * nullable, and the correct predicate is `tenant_id IS NULL` for that population
 * and `tenant_id = $1` for everyone else. Written inline that is a ternary, and a
 * ternary is both easy to get backwards and invisible to `check-tenant-scope` —
 * which reads the statement, not the variable it was assigned from.
 *
 * So it is a primitive. `tenantId: null` selects exactly the untenanted rows; it
 * NEVER widens to every tenant, which is the failure a hand-written version
 * produces by dropping the clause entirely. A genuine cross-tenant read is
 * {@link acrossTenants}, and it has to name its reason.
 */
export function scopedToNullableTenant(
  table: TenantOwnedTable,
  tenantId: number | null,
  ...conditions: Array<SQL | undefined>
): SQL {
  const owner = tenantId === null ? isNull(table.tenantId) : eq(table.tenantId, tenantId);
  return and(owner, ...conditions) as SQL;
}

/**
 * The reasons a read against a tenant-owned table may legitimately cross tenants.
 *
 * A CLOSED set, because "this one is special" is exactly the sentence that
 * precedes a leak. Each value names a mechanism that supplies access control of
 * its own, which is the only thing that makes the absent tenant predicate safe:
 *
 *   `public_catalogue` — the row is published FOR strangers. `catalog_items` is
 *     the case: its `tenant_id` is nullable precisely because a public listing is
 *     platform-facing, and filtering the marketplace by the shopper's own tenant
 *     would mean nobody could buy anything they had not already published.
 *     The access predicate is `visibility = 'public'`.
 *   `share_token` — the TOKEN is the credential and carries no session, so the row
 *     it resolves to reports the tenant rather than the caller asserting one.
 *   `platform_admin` — a superadmin surface that is cross-tenant by definition and
 *     is gated before the query is reached.
 *   `platform_aggregate` — the read PROJECTS AWAY tenancy: it is a GROUP BY over
 *     non-tenant dimensions returning counts and averages only, so no returned row
 *     can identify a tenant or expose a tenant's content. The global learned-routing
 *     blob is the case — "which model scores best for SQL work, platform-wide" is a
 *     statement about MODELS, and every tenant's router legitimately reads it.
 *     The access control is the projection itself: use this ONLY when the select
 *     list contains no tenant-owned column, and never to fetch rows.
 *   `scheduled_sweep` — a cron sweep, which HAS no caller and therefore no tenant
 *     to filter by: it is the platform acting on its own schedule over every
 *     tenant's rows, which is what a sweep IS. The access control is that it is
 *     unreachable from a request at all — it runs from an operation or from the
 *     superadmin force-run, and both are gated before this code is entered.
 *     Declared here rather than filed in the frozen baseline for the reason this
 *     helper exists at all: several sweeps sit in that baseline today for a
 *     decision nobody disagrees with, which makes the debt number report work
 *     that is not owed and then dares the next reader to pay it down by breaking
 *     a feature. A sweep still has to name what it acts ON — the predicate is
 *     what separates "every expired request" from "every request".
 *   `global_uniqueness` — a NAMESPACE check, where the namespace is the whole
 *     deployment: a project key, a hosting subdomain. Asking "is this taken?"
 *     within one tenant is not a narrower question, it is the WRONG one — it
 *     answers "free" for a name another tenant already holds, and the caller then
 *     either trips the unique constraint or, worse, points a second site at a name
 *     someone else is already serving on. The read returns no tenant content: the
 *     answer is a boolean about a name, and the access predicate is the name
 *     itself. Use it ONLY where the uniqueness constraint is genuinely global —
 *     if the column is unique per tenant, `scopedToTenant` is both correct and
 *     the tighter answer.
 *   `subject_own_rows` — the row is ABOUT the caller, and the caller belongs to no
 *     tenant. This is the freelance marketplace's shape and it is not an exception
 *     to the model, it is a second axis of it: a for-hire account works for many
 *     client workspaces and is a member of none, so "my engagements", "my proposals",
 *     "my milestones" are questions whose answer legitimately spans every tenant that
 *     has ever hired them. Filtering by tenant is not the tighter answer here — there
 *     is no tenant on the web JWT to filter BY, and asking the caller to supply one
 *     would be an IDOR wearing a parameter.
 *
 *     The access control is the predicate itself, and it is strictly STRONGER than a
 *     tenant filter: `<subject_column> = <the authenticated caller>` returns rows for
 *     exactly one person, where a tenant filter returns rows for everyone in a
 *     workspace. Use it ONLY where the subject column is compared against an identity
 *     the server established (a verified `userId` from the web JWT) — never against a
 *     value from the request body, a query parameter or a path segment, which is the
 *     one way this reason becomes the leak the closed set exists to prevent.
 *
 *     Several such reads sit in the frozen baseline today (`freelancerRoutes.ts`,
 *     `jobRoutes.ts`) for a decision nobody disagrees with, which is the same thing
 *     `scheduled_sweep` was added to stop: debt that reports work which is not owed,
 *     then dares the next reader to pay it down by breaking a feature.
 *
 *   `session_credential` — the row IS the credential, and a credential is not a
 *     tenant's property. `auth_tokens` and `auth_user_sessions` are addressed by
 *     the token's own `jti` or by the `user_id` it was minted for; the `tenant_id`
 *     on a token records which workspace it was minted UNDER and is nullable, so it
 *     describes the token rather than gating it.
 *
 *     Tenant-filtering these reads is not the tighter answer, it is the WRONG one,
 *     and it fails open in the direction that matters. A person belongs to several
 *     workspaces and holds ONE session across all of them, so "sign out everywhere"
 *     or an admin force-logout that stopped at one tenant would leave live tokens
 *     behind — a revoke that reports success and does not revoke. That is the
 *     security failure; the missing tenant predicate is what prevents it.
 *
 *     The access control is the predicate itself and it is strictly STRONGER than a
 *     tenant filter: `jti = <the presented token>` names one row, and `user_id =
 *     <the subject>` names one person's rows, where a tenant filter names an entire
 *     workspace's. Use it ONLY on the credential tables, and ONLY where the subject
 *     is established by the SERVER — the verified `jti` off the presented token, or
 *     a `userId` the calling route has already authorized the actor to act on
 *     (`authRoutes` for self, `adminRoutes`/`tenantRoutes` behind their role gates).
 *     A revoke MAY still narrow to one workspace's tokens, and `revokeSessionTokens`
 *     takes an optional `tenantId` for exactly that; it is a narrowing, not the gate.
 */
export type CrossTenantReason =
  | 'public_catalogue'
  | 'share_token'
  | 'platform_admin'
  | 'platform_aggregate'
  | 'scheduled_sweep'
  | 'global_uniqueness'
  | 'subject_own_rows'
  | 'session_credential';

/**
 * A DECLARED cross-tenant read.
 *
 * The tenant-scope guard exists to catch the query that FORGOT its tenant. A
 * handful of reads have no tenant to filter by, and until now the only way to say
 * so was to add a line to the frozen-debt baseline — which files a deliberate
 * decision in the same drawer as an accident, and makes the debt number go up when
 * nothing was owed.
 *
 * This is the other answer: state the reason, in the statement, in a form the guard
 * and a reviewer both read. It is greppable (`acrossTenants(` finds every one), it
 * is typed against tables that actually have a `tenantId` so it cannot be pointed
 * at the wrong one, and — the property that matters — it REFUSES to build a
 * predicate out of nothing. A cross-tenant read still has to say what governs it;
 * dropping the tenant filter is allowed, dropping all access control is not.
 */
export function acrossTenants(
  _table: TenantOwnedTable,
  _reason: CrossTenantReason,
  ...conditions: Array<SQL | undefined>
): SQL {
  const present = conditions.filter((condition): condition is SQL => condition !== undefined);
  if (present.length === 0) {
    // Unlike `scopedToTenant`, there is no always-present predicate to fall back
    // on here, so an empty call would silently return the whole table across every
    // tenant on the deployment. That is the one outcome this helper exists to make
    // impossible, and a thrown error at the call site beats it reaching a customer.
    throw new Error('acrossTenants: a cross-tenant read must still carry an access predicate');
  }
  return and(...present) as SQL;
}

/**
 * The tenant AND segment predicate for `table`.
 *
 * Use on the segmented tier, where a tenant is subdivided into end-client
 * segments and a tenant-only filter would still leak across them.
 */
export function scopedToSegment(
  table: SegmentOwnedTable,
  tenantId: number,
  segmentId: string,
  ...conditions: Array<SQL | undefined>
): SQL {
  return and(eq(table.tenantId, tenantId), eq(table.segmentId, segmentId), ...conditions) as SQL;
}

// ---------------------------------------------------------------------------
// Derived scope — tables that inherit tenancy through a parent
// ---------------------------------------------------------------------------

/**
 * `tasks` carries no `tenant_id`: a task belongs to a project, and the PROJECT
 * carries the tenant. Every caller that needs "is this task mine?" therefore has
 * to write the same `innerJoin(projects, eq(projects.id, tasks.projectId))` plus
 * `eq(projects.tenantId, tenantId)` — which appears by hand at a dozen sites, and
 * is simply MISSING wherever a task id arrives from an untrusted body.
 *
 * This is that check, once.
 *
 * Returns the task's `projectId` when the task exists and belongs to `tenantId`,
 * and `null` otherwise — so callers can use the project id they almost always
 * need next instead of re-reading it.
 */
export async function taskProjectIfInTenant(
  db: Db,
  taskId: number,
  tenantId: number,
): Promise<number | null> {
  if (!Number.isFinite(taskId)) return null;
  const [row] = await db
    .select({ projectId: tasks.projectId })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.id, taskId), eq(projects.tenantId, tenantId)))
    .limit(1);
  return row?.projectId ?? null;
}

/** Predicate form of {@link taskProjectIfInTenant} for call sites that only gate. */
export async function taskInTenant(db: Db, taskId: number, tenantId: number): Promise<boolean> {
  return (await taskProjectIfInTenant(db, taskId, tenantId)) !== null;
}

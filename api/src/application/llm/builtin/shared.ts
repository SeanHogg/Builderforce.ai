/**
 * Helpers the built-in tool domains share (cache bumps, list projections, scope guards, sales and migration
 * support). Extracted verbatim from `builtinMcpService.ts`; each domain module imports what it uses.
 */

import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { and, eq } from 'drizzle-orm';
import { snippet } from '../listProjection';
import { buildTransactionalDatabase, type Db } from '../../../infrastructure/database/connection';
import { clampErrorLogLimit, type ErrorLogFilters } from '../../observability/errorLogQuery';
import { getEffectiveManagerPolicy } from '../../manager/ManagerService';
import { BUILTIN_ROLES } from '../../kanban/roleCatalog';
import { parseJsonObject } from '../../../domain/shared/json';
import {
  specStatusEnum,
  portfolios,
  initiatives,
  objectives,
  roadmapItems,
  salesAssociateSettings,
  users,
  integrationCredentials,
} from '../../../infrastructure/database/schema';
import { MigrationService } from '../../migration/MigrationService';
import { createMigrationStore } from '../../migration/migrationStore';
import { buildMigrationProviderFactory } from '../../migration/buildProviderFactory';
import { invalidateProjectsList } from '../../project/projectsListCache';
import { pmoVersionKey } from '../../pmo/pmoCacheKeys';
import { bumpCacheVersion } from '../../../infrastructure/cache/readThroughCache';
import { type RoadmapWriteScope } from '../../delivery/roadmapWrite';
import { waitUntilOf } from '../../shared/requestScope';
import { resolveIsSuperadmin } from '../../../infrastructure/auth/superadminFlag';
import { num, str, type Json } from '../builtinToolSchema';
import { replayRoute, requireEnv, type BuiltinCtx } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';

/** Best-effort invalidation after a strategy write (portfolio / initiative /
 *  objective / key-result). Bumps BOTH caches these rows feed:
 *   - the tenant PMO version token → orphans the (version-keyed) `pmo.tree` +
 *     `pmo.rollup` caches, so a structure/OKR change is visible on the next read
 *     (without this, an MCP-created portfolio never appeared in the tree — its
 *     cache is version-keyed with no TTL, and only the HTTP CRUD path bumped it);
 *   - the projects-list cache the Project 360 reads (linked-goal count / Direction).
 *  No-op when the caller didn't thread the Worker env. */
export async function bumpPmo(ctx: BuiltinCtx): Promise<void> {
  if (!ctx.env) return;
  await bumpCacheVersion(ctx.env, pmoVersionKey(ctx.tenantId)).catch((error) => {
    reportCaughtError(error, { source: "application/llm/builtinMcpService.ts", operation: "bumpPmo" });
  });
  await invalidateProjectsList(ctx.env, ctx.tenantId).catch((error) => {
    reportCaughtError(error, { source: "application/llm/builtinMcpService.ts", operation: "bumpPmo" });
  });
}

/** Guard a legal-document WRITE: the rows are platform-global, so only a verified
 *  platform superadmin may change them (a tenant-scoped caller must not be able to
 *  rewrite every tenant's Terms/Privacy). Reads stay open (public info). */
export async function assertLegalWrite(ctx: BuiltinCtx): Promise<void> {
  if (!ctx.env) throw new Error('Legal documents can only be changed with the platform environment available.');
  const ok = await resolveIsSuperadmin(ctx.env, ctx.userId);
  if (!ok) throw new Error('Legal documents are platform-global — only a platform superadmin may change them.');
}

/** Guard an `errors.*` READ. api_error_log is a cross-tenant platform stream:
 *  its messages, stacks and context carry other tenants' identifiers, so it is
 *  superadmin-only in every direction — same rule the /admin Logs page enforces.
 *  Returns the OPERATIONAL database, which is where persistCaughtError writes
 *  (ctx.db is the primary one and holds no error rows). */
export async function errorLogDb(ctx: BuiltinCtx): Promise<Db> {
  if (!ctx.env) throw new Error('The platform error log requires the worker environment and is unavailable in this context.');
  const ok = await resolveIsSuperadmin(ctx.env, ctx.userId);
  if (!ok) throw new Error('The platform error log spans every tenant — only a platform superadmin may read it.');
  return buildTransactionalDatabase(ctx.env);
}

/** Shared filter parsing for the `errors.*` tools, so list and summary cannot
 *  interpret the same argument differently. */
export function errorLogFilters(a: Json): ErrorLogFilters {
  return {
    q: a.q != null ? str(a.q) : undefined,
    source: a.source != null ? str(a.source) : undefined,
    operation: a.operation != null ? str(a.operation) : undefined,
    path: a.path != null ? str(a.path) : undefined,
    handled: typeof a.handled === 'boolean' ? a.handled : undefined,
    tenantId: a.tenantId != null ? idArg(a.tenantId, 'tenantId') : undefined,
    sinceHours: a.sinceHours != null ? num(a.sinceHours) : undefined,
    limit: clampErrorLogLimit(a.limit),
  };
}

/** A Brain roadmap write's post-write step — the ONE `afterRoadmapWrite` the REST roadmap
 *  tracker runs too (cache keys + `roadmap.published` on a transition into shipped). */
export function roadmapWriteScope(ctx: BuiltinCtx, segmentId: string): RoadmapWriteScope {
  return { db: ctx.db, env: ctx.env, tenantId: ctx.tenantId, segmentId, waitUntil: waitUntilOf(ctx.executionCtx) };
}

/** The stored row an update tool is about to change (tenant + segment scoped), or null — so a
 *  status the write leaves as it was passes through untouched (`parseTicketStatus`'s `current`). */
export async function storedRow(
  ctx: BuiltinCtx,
  table: typeof roadmapItems | typeof portfolios | typeof initiatives | typeof objectives,
  id: string,
  segmentId: string,
): Promise<Record<string, unknown> | null> {
  const [row] = await ctx.db.select().from(table as typeof roadmapItems)
    .where(and(eq((table as typeof roadmapItems).id, id), eq((table as typeof roadmapItems).tenantId, ctx.tenantId), eq((table as typeof roadmapItems).segmentId, segmentId)))
    .limit(1);
  return (row as Record<string, unknown> | undefined) ?? null;
}

/** The stored `status` of `row`, for `parseTicketStatus`'s unchanged-value rule. */
export const storedStatus = (row: Record<string, unknown> | null): string | null => (typeof row?.status === 'string' ? row.status : null);

/**
 * PRD 48 §4.6 — a "merge into main" grant is a PERSON's explicit action in the web UI, never an
 * agent tool's: a Brain run calls these tools with the person's own token, so a model (or a prompt
 * injection) could otherwise grant a merge. The dispatch tools carry no grant field; this tells
 * the model where the person grants one instead.
 */
export const MERGE_GRANT_NOT_HERE = 'This tool never grants a merge into main. If the person asks for a run\'s pull request to merge into main when it is done, tell them to use "Merge into main when done" (with a reason) on the run control in the web app.';
/** An agent's delivery roles, as the board's role catalog names them. */
export const ROLE_KEYS_PARAM = { type: 'array', items: { type: 'string', enum: BUILTIN_ROLES.map((r) => r.key) } } as const;

/**
 * The spec lifecycle, read off the COLUMN. `specs.patch` advertises these as its
 * `status` enum and rejects anything else before the write, so a model can neither guess
 * a value nor learn about the mistake from a Postgres error wrapped in a 502 — which is
 * how `"shipped"` (a roadmap status; specs do not have one) reached the database and
 * killed a turn on VS Code chat #115, 2026-09-20.
 */
export const SPEC_STATUSES = specStatusEnum.enumValues;
/** Coerce an ISO date string arg to a Date for a timestamp column (undefined when absent/invalid). */
export const dt = (v: unknown): Date | undefined => {
  if (v == null || str(v) === '') return undefined;
  const d = new Date(str(v));
  return Number.isNaN(d.getTime()) ? undefined : d;
};
/** Parse the `tenants.settings` JSON-as-text blob into a mutable object (embed lives at .embed). */
export const parseTenantSettings = (raw: string | null | undefined): Json => parseJsonObject<Json>(raw);

// List projections (page size, snippet) live in listProjection.ts; the task list's own
// projection + progress loader moved with tasks.list into taskBulkToolCatalog.ts.

/** Project a full project row to the identity + status fields a planner needs. */
export const PROJECT_LIST_FIELDS = ['id', 'key', 'name', 'status', 'modality', 'template'] as const;
export function compactProject(plain: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of PROJECT_LIST_FIELDS) if (plain[f] !== undefined) out[f] = plain[f];
  const s = snippet(plain.description);
  if (s) out.descriptionSnippet = s;
  return out;
}

/** Project a full spec/PRD row to identity + status, dropping the huge `prd` /
 *  `archSpec` / `taskList` bodies (a single PRD can be tens of KB — listing 200 of
 *  them in full is what blew the Brain's context window). The model gets the goal +
 *  a short PRD snippet here and reads the full document with specs.get on demand. */
export const SPEC_LIST_FIELDS = ['id', 'projectId', 'goal', 'status', 'kind', 'createdAt', 'updatedAt'] as const;
export function compactSpec(plain: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of SPEC_LIST_FIELDS) if (plain[f] !== undefined) out[f] = plain[f];
  const s = snippet(plain.prd);
  if (s) out.prdSnippet = s;
  return out;
}

/** Project a workflow-definition row to identity fields, dropping the serialized
 *  `definition` graph JSON (unbounded — nodes+edges of a visual workflow). The model
 *  reads the full graph with workflow_definitions.get when it actually needs it. */
export const WORKFLOW_DEF_LIST_FIELDS = ['id', 'name', 'projectId', 'runTargetRuntime', 'executionScope', 'createdAt', 'updatedAt'] as const;
export function compactWorkflowDef(plain: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of WORKFLOW_DEF_LIST_FIELDS) if (plain[f] !== undefined) out[f] = plain[f];
  const s = snippet(plain.description);
  if (s) out.descriptionSnippet = s;
  return out;
}

/** Wrap a projected page in the standard `{ items, total, returned, truncated }`
 *  envelope so the model can see there's more and re-query with a tighter filter. */
export function listEnvelope<T>(key: string, all: T[], limit: number): Record<string, unknown> {
  const page = all.slice(0, limit);
  return { [key]: page, total: all.length, returned: page.length, truncated: all.length > page.length };
}

// Strategy-tier + library list projections — same "identity/status + a description
// snippet, drop the heavy body" rule as the compactors above, so listing 200+ of them
// stays inside the Brain's context budget. Full detail is one `*.get` away.
export const WORKFLOW_LIST_FIELDS = ['id', 'projectId', 'workflowDefinitionId', 'workflowType', 'status', 'runtime', 'createdAt', 'completedAt', 'updatedAt'] as const;
export const PORTFOLIO_LIST_FIELDS = ['id', 'name', 'status', 'ownerUserId', 'targetDate', 'costClass', 'updatedAt'] as const;
export const INITIATIVE_LIST_FIELDS = ['id', 'portfolioId', 'name', 'status', 'ownerUserId', 'startDate', 'targetDate', 'costClass', 'updatedAt'] as const;
export const OBJECTIVE_LIST_FIELDS = ['id', 'portfolioId', 'initiativeId', 'projectId', 'title', 'status', 'period', 'startDate', 'endDate', 'ownerUserId', 'updatedAt'] as const;
export const KEY_RESULT_LIST_FIELDS = ['id', 'objectiveId', 'title', 'metricType', 'currentValue', 'targetValue', 'unit', 'status'] as const;
export const PROMPT_LIST_FIELDS = ['id', 'slug', 'title', 'category', 'visibility', 'authorName', 'currentVersion', 'usageCount', 'starCount', 'isFeatured', 'updatedAt'] as const;

/** Project `fields` off a plain row, and (when `descFrom` is set) attach a bounded
 *  description snippet from that column. The shared body of the six compactors below. */
export function compactRow(plain: Record<string, unknown>, fields: readonly string[], descFrom?: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) if (plain[f] !== undefined) out[f] = plain[f];
  if (descFrom) { const s = snippet(plain[descFrom]); if (s) out.descriptionSnippet = s; }
  return out;
}

/** Roll a per-model status array (from LlmProxyService.status()) into vendor counts +
 *  only the actionable (unavailable / cooling-down) models by name. The full ~40-entry
 *  array is what bloats a diagnostic tool result in the run trace — it stays behind
 *  `verbose:true`. */
export function summarizeModelStatuses(arr: Array<Record<string, unknown>>): Record<string, unknown> {
  const byVendor: Record<string, { total: number; available: number; keyBound: number }> = {};
  let available = 0, keyBound = 0;
  for (const m of arr) {
    const v = String(m.vendor ?? 'unknown');
    const b = (byVendor[v] ??= { total: 0, available: 0, keyBound: 0 });
    b.total++;
    if (m.available) { b.available++; available++; }
    if (m.keyBound) { b.keyBound++; keyBound++; }
  }
  return {
    total: arr.length, available, keyBound, byVendor,
    cooldowns: arr.filter((m) => m.available !== true || m.cooldownUntil != null)
      .map((m) => ({ model: m.model, vendor: m.vendor, cooldownUntil: m.cooldownUntil ?? null })),
  };
}

export const SALES_STAGES = new Set(['new', 'contacted', 'qualified', 'meeting', 'proposal', 'won', 'lost']);
export const SALES_CAMPAIGN_STATUSES = new Set(['draft', 'scheduled', 'active', 'complete']);
export async function salesOwner(ctx: BuiltinCtx, requested: unknown): Promise<string> {
  if (!ctx.userId) throw new Error('Sales tools require a signed-in user.');
  const ownerId = str(requested).trim() || ctx.userId;
  const [viewer] = await ctx.db.select({ accountType: users.accountType, isSuperadmin: users.isSuperadmin }).from(users).where(eq(users.id, ctx.userId)).limit(1);
  if (!viewer) throw new Error('User not found.');
  if (ownerId !== ctx.userId && !viewer.isSuperadmin) throw new Error('Only a superadmin can operate another associate’s pipeline.');
  if (ownerId === ctx.userId && viewer.accountType !== 'sales') throw new Error('Pass associateUserId to operate a sales associate pipeline.');
  if (ownerId !== ctx.userId) {
    const [target] = await ctx.db.select({ accountType: users.accountType }).from(users).where(eq(users.id, ownerId)).limit(1);
    if (target?.accountType !== 'sales') throw new Error('Sales associate not found.');
  }
  return ownerId;
}

export function salesText(value: unknown, max: number): string { return str(value).trim().slice(0, max); }
export async function salesSettings(ctx: BuiltinCtx, ownerUserId: string) {
  const referralCode = `BF${crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
  const salesCode = `BS${crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
  const [created] = await ctx.db.insert(salesAssociateSettings).values({ ownerUserId, referralCode, salesCode }).onConflictDoNothing({ target: salesAssociateSettings.ownerUserId }).returning();
  if (created) return created;
  const [existing] = await ctx.db.select().from(salesAssociateSettings).where(eq(salesAssociateSettings.ownerUserId, ownerUserId)).limit(1);
  return existing;
}

/** Failed lookup ≡ no such user — never insert a dangling `assigned_user_id`. */
export async function userRowExists(db: BuiltinCtx['db'], id: string): Promise<boolean> {
  try {
    const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, id)).limit(1);
    return Boolean(row);
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/builtinMcpService.ts', operation: 'userRowExists' });
    return false;
  }
}

export async function readManagerRefOrNull(
  db: BuiltinCtx['db'],
  tenantId: number,
  projectId: number,
  env: BuiltinCtx['env'],
): Promise<string | null> {
  try {
    return (await getEffectiveManagerPolicy(db, tenantId, projectId, env)).managerRef ?? null;
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/builtinMcpService.ts', operation: 'readManagerRefOrNull' });
    return null;
  }
}

/** A migration run's service and the provider factory its stored credential builds; throws when either is missing. */
export async function migrationRunProvider(ctx: BuiltinCtx, runId: string) {
  const env = requireEnv(ctx);
  const svc = new MigrationService(createMigrationStore(ctx.db, ctx.env));
  const detail = await svc.getDetail(runId, ctx.tenantId);
  if (!detail) throw new Error('Migration run not found');
  const factory = await buildMigrationProviderFactory(ctx.db, env, ctx.tenantId, detail.run.provider, detail.run.credentialId);
  if (!factory) throw new Error('Could not load integration credentials');
  return { svc, factory };
}

/** Persist an integration credential's connectivity-test result. */
export async function markTested(ctx: BuiltinCtx, credentialId: string, ok: boolean): Promise<void> {
  await ctx.db.update(integrationCredentials).set({ lastTestedAt: new Date(), lastTestOk: ok, updatedAt: new Date() }).where(and(eq(integrationCredentials.id, credentialId), eq(integrationCredentials.tenantId, ctx.tenantId)));
}

/**
 * Assert a project belongs to the caller's tenant.
 *
 * The manager/diagnostic tools below call the APPLICATION layer directly rather than
 * replaying an HTTP route (the routes are MANAGER-gated, and the caller answering for
 * itself carries no role) — which means they also skip the route's own ownership check.
 * This puts it back: without it a projectId is an unvalidated caller-supplied number
 * against tables that are scoped by project, not by tenant.
 */
export async function assertProjectInTenant(ctx: BuiltinCtx, projectId: number): Promise<void> {
  await ctx.projects.getProject(projectId, ctx.tenantId); // throws Forbidden/NotFound on mismatch
}

/**
 * The ONE manager-config write for tools: replays the Manager tab's own
 * `PUT /api/manager/:projectId`, which owns the manager-role gate, the tenant project
 * check, the policy normalizers, the roster role sync and the stall-census
 * invalidation. Writing the row directly would skip every one of them.
 */
export function putManagerConfig(ctx: BuiltinCtx, projectId: unknown, patch: Json): Promise<unknown> {
  return replayRoute(ctx, 'PUT', `/api/manager/${idArg(projectId, 'projectId')}`, patch);
}

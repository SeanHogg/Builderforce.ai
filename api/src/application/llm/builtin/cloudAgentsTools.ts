/**
 * cloudAgents built-in tools — the `cloudAgents` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { reportedFallback } from '../../observability/caughtErrorReporter';
import { and, eq, desc, getTableColumns, sql, type SQL } from 'drizzle-orm';
import { invalidateSkillAssignmentCaches } from '../../skills/skillAssignmentCache';
import { assertSkillAssignable } from '../../marketplace/skillEntitlement';
import { clampLimit } from '../listProjection';
import { parseDeliveryRoleKeys } from '../../kanban/roleCatalog';
import { bumpAgentRosterVersion } from '../../agent/agentPersonaBrief';
import { invalidateHostCronJobs } from '../../agentHost/hostCronCache';
import { cronJobs, ideAgents, marketplaceSkills, artifactAssignments } from '../../../infrastructure/database/schema';
import { publicAgentScope } from '../../marketplace/publicAgentScope';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { B, N, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { PATCH_BOOL, patchStr, touchedPatch } from '../builtinToolPatch';
import { updateSegmentRow } from '../builtinSegmentScope';
import { segmentTool, deleteTool } from './toolFactories';
import { ROLE_KEYS_PARAM } from './shared';

export const CLOUD_AGENTS_TOOLS: BuiltinTool[] = [
  // ---- Cron jobs (write) — agentHost-owned schedules. The host association + sync live in the
  //       /api/agent-hosts/:id/cron route; here we persist the tenant-scoped cron_jobs row directly
  //       (segment-scoped). agentHostId is required (cron_jobs.agentHostId is NOT NULL). ----
  {
    tool: 'cron.create', mutates: true,
    description: 'Create a cron job (name + cron schedule) on an agent host.',
    parameters: obj({ agentHostId: N, name: S, schedule: S, taskId: N, projectId: N, enabled: B }, ['agentHostId', 'name', 'schedule']),
    run: async (ctx, a) => {
      const name = str(a.name).trim(); if (!name) throw new Error('name is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const [row] = await ctx.db.insert(cronJobs).values({
        tenantId: ctx.tenantId, segmentId: seg, agentHostId: idArg(a.agentHostId, 'agentHostId'), name, schedule: str(a.schedule),
        taskId: a.taskId != null ? idArg(a.taskId, 'taskId') : null,
        projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null,
        ...(typeof a.enabled === 'boolean' ? { enabled: a.enabled } : {}),
      }).returning();
      if (ctx.env && row) await invalidateHostCronJobs(ctx.env, row.agentHostId);
      return row;
    },
  },
  segmentTool({
    tool: 'cron.update', mutates: true,
    description: 'Update a cron job (name/schedule/enabled).',
    parameters: obj({ jobId: S, name: S, schedule: S, enabled: B }, ['jobId']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { name: patchStr, schedule: patchStr, enabled: PATCH_BOOL });
      const row = await updateSegmentRow(ctx, cronJobs, seg, str(a.jobId), patch, 'cron job');
      if (ctx.env) await invalidateHostCronJobs(ctx.env, row.agentHostId);
      return row;
    },
  }),
  segmentTool({ tool: 'cron.delete', mutates: true, description: 'Delete a cron job by id.', parameters: obj({ jobId: S }, ['jobId']), run: async (ctx, a, seg) => { const rows = await ctx.db.delete(cronJobs).where(and(eq(cronJobs.id, str(a.jobId)), eq(cronJobs.tenantId, ctx.tenantId), eq(cronJobs.segmentId, seg))).returning({ id: cronJobs.id, agentHostId: cronJobs.agentHostId }); if (ctx.env && rows[0]) await invalidateHostCronJobs(ctx.env, rows[0].agentHostId); return { deleted: rows.length > 0 ? str(a.jobId) : null }; } }),

  // ---- Cloud agents (CRUD) — `ide_agents` rows with project_id NULL. Tenant-scoped (NO
  //       segment_id; id is a client-generated UUID stored as text). create/update/delete
  //       are tenant-owned writes; list_mine/list_purchased read this tenant's view. ----
  { tool: 'cloud_agents.list_mine', mutates: false, description: "The workspace's own cloud agents (any publish state).", parameters: obj({}), run: (ctx) => ctx.db.select().from(ideAgents).where(eq(ideAgents.tenantId, ctx.tenantId)).orderBy(desc(ideAgents.createdAt)).limit(200) },
  { tool: 'cloud_agents.list_purchased', mutates: false, description: 'Cloud agents this workspace acquired from the marketplace.', parameters: obj({}), run: async (ctx) => (await ctx.db.execute(sql`SELECT a.* FROM ide_agents a JOIN agent_purchases p ON p.agent_id = a.id WHERE p.tenant_id = ${ctx.tenantId} AND p.unhired_at IS NULL AND a.status = 'active' ORDER BY p.created_at DESC LIMIT 200`)).rows },
  {
    tool: 'cloud_agents.create', mutates: true,
    description: 'Create (hire) a workspace agent. Give it the delivery roles it should fill with roleKeys (e.g. ["developer"] for a Developer who takes code slices, ["qa-tester"] for QA) — that is what lets spawn_agent/spawn_agents run a slice AS it. The engine is always the current agent version (no selection).',
    parameters: obj({ name: S, title: S, bio: S, skills: { type: 'array', items: S }, roleKeys: ROLE_KEYS_PARAM, baseModel: S, published: B }, ['name']),
    run: async (ctx, a) => {
      const name = str(a.name).trim(); if (!name) throw new Error('name is required');
      const roleKeys = parseDeliveryRoleKeys(a.roleKeys);
      const [row] = await ctx.db.insert(ideAgents).values({
        id: crypto.randomUUID(), tenantId: ctx.tenantId, projectId: null, name,
        title: a.title != null ? str(a.title) : name,
        bio: a.bio != null ? str(a.bio) : '',
        skills: JSON.stringify(Array.isArray(a.skills) ? a.skills : []),
        baseModel: a.baseModel != null ? str(a.baseModel) : 'builderforce-default',
        ...(roleKeys?.length ? { roleKeys } : {}),
        ...(typeof a.published === 'boolean' ? { published: a.published } : {}),
      }).returning();
      if (ctx.env) await bumpAgentRosterVersion(ctx.env, ctx.tenantId).catch(reportedFallback(undefined, { source: 'application/llm/builtin/cloudAgentsTools.ts', operation: 'bumpAgentRosterVersion' }));
      return row;
    },
  },
  {
    tool: 'cloud_agents.update', mutates: true,
    description: 'Update a cloud agent (metadata, delivery roleKeys, or publish status).',
    parameters: obj({ agentId: S, name: S, title: S, bio: S, roleKeys: ROLE_KEYS_PARAM, published: B, status: S }, ['agentId']),
    run: async (ctx, a) => {
      const patch = touchedPatch(a, { name: patchStr, title: patchStr, bio: patchStr, published: PATCH_BOOL, status: patchStr });
      const roleKeys = parseDeliveryRoleKeys(a.roleKeys);
      if (roleKeys) patch.roleKeys = roleKeys;
      const [row] = await ctx.db.update(ideAgents).set(patch).where(and(eq(ideAgents.id, str(a.agentId)), eq(ideAgents.tenantId, ctx.tenantId))).returning();
      if (!row) throw new Error('agent not found');
      if (ctx.env) await bumpAgentRosterVersion(ctx.env, ctx.tenantId).catch(reportedFallback(undefined, { source: 'application/llm/builtin/cloudAgentsTools.ts', operation: 'bumpAgentRosterVersion' }));
      return row;
    },
  },
  deleteTool({ tool: 'cloud_agents.delete', description: 'Delete a cloud agent.', table: ideAgents, scope: 'tenant', idKey: 'agentId' }),

  // ---- Marketplace: published agents + skills (PUBLIC, world-readable registries) ----
  // agents_published is the cross-tenant marketplace view of ide_agents. It is
  // intentionally NOT tenant-scoped — it is the same public registry for everyone, and
  // it reads through `publicAgentScope` so it stays byte-for-byte the registry
  // GET /api/workforce/agents serves (demo fixtures excluded, not merely
  // published+active). hire SKIPPED (purchase/billing flow).
  { tool: 'agents_published.list', mutates: false, description: 'List published workforce agents (the public marketplace registry).', parameters: obj({}), run: (ctx) => ctx.db.select({ ...getTableColumns(ideAgents), tenantId: ideAgents.tenantId }).from(ideAgents).where(publicAgentScope()).orderBy(desc(ideAgents.hireCount)).limit(200) },
  { tool: 'agents_published.get', mutates: false, description: 'Get a published marketplace agent by id.', parameters: obj({ agentId: S }, ['agentId']), run: async (ctx, a) => (await ctx.db.select({ ...getTableColumns(ideAgents), tenantId: ideAgents.tenantId }).from(ideAgents).where(publicAgentScope(eq(ideAgents.id, str(a.agentId)))).limit(1))[0] ?? null },
  // skills_marketplace is the public published-skills catalog (no tenant column).
  { tool: 'skills_marketplace.list', mutates: false, description: 'Browse published marketplace skills (public).', parameters: obj({ category: S, q: S, limit: N }), run: (ctx, a) => ctx.db.select().from(marketplaceSkills).where(a.category != null ? and(eq(marketplaceSkills.published, true), eq(marketplaceSkills.category, str(a.category))) : eq(marketplaceSkills.published, true)).orderBy(desc(marketplaceSkills.downloads)).limit(clampLimit(a.limit)) },

  // ---- Artifact assignments (skill/persona → scope; 'content' retired in 0982). Tenant-scoped (NO segment_id);
  //       composite PK (tenantId, artifactType, artifactSlug, scope, scopeId). ----
  { tool: 'artifact_assignments.list', mutates: false, description: 'List artifacts (skill/persona) assigned to a scope.', parameters: obj({ scope: S, scopeId: N, artifactType: { type: 'string', enum: ['skill', 'persona', 'agent'] } }, ['scope', 'scopeId']), run: (ctx, a) => { const conds: SQL[] = [eq(artifactAssignments.tenantId, ctx.tenantId), eq(artifactAssignments.scope, str(a.scope) as never), eq(artifactAssignments.scopeId, idArg(a.scopeId, 'scopeId'))]; if (a.artifactType != null) conds.push(eq(artifactAssignments.artifactType, str(a.artifactType) as never)); return ctx.db.select().from(artifactAssignments).where(and(...conds)).limit(200); } },
  {
    tool: 'artifact_assignments.assign', mutates: true,
    description: 'Attach a skill or persona artifact to a scope.',
    parameters: obj({ artifactType: { type: 'string', enum: ['skill', 'persona', 'agent'] }, artifactSlug: S, scope: S, scopeId: N, config: S }, ['artifactType', 'artifactSlug', 'scope', 'scopeId']),
    run: async (ctx, a) => {
      // A paid skill needs a purchase, not just an assignment — throws a 402 the gateway relays.
      await assertSkillAssignable(ctx.db, ctx.tenantId, str(a.artifactType), str(a.artifactSlug));
      const [row] = await ctx.db.insert(artifactAssignments).values({ tenantId: ctx.tenantId, artifactType: str(a.artifactType) as never, artifactSlug: str(a.artifactSlug), scope: str(a.scope) as never, scopeId: idArg(a.scopeId, 'scopeId'), config: a.config != null ? str(a.config) : null }).onConflictDoUpdate({ target: [artifactAssignments.tenantId, artifactAssignments.artifactType, artifactAssignments.artifactSlug, artifactAssignments.scope, artifactAssignments.scopeId], set: { config: a.config != null ? str(a.config) : null } }).returning();
      if (str(a.artifactType) === 'skill') await invalidateSkillAssignmentCaches(ctx.env, ctx.tenantId);
      return row;
    },
  },
  { tool: 'artifact_assignments.unassign', mutates: true, description: 'Detach an artifact from a scope.', parameters: obj({ artifactType: { type: 'string', enum: ['skill', 'persona', 'agent'] }, artifactSlug: S, scope: S, scopeId: N }, ['artifactType', 'artifactSlug', 'scope', 'scopeId']), run: async (ctx, a) => { const rows = await ctx.db.delete(artifactAssignments).where(and(eq(artifactAssignments.tenantId, ctx.tenantId), eq(artifactAssignments.artifactType, str(a.artifactType) as never), eq(artifactAssignments.artifactSlug, str(a.artifactSlug)), eq(artifactAssignments.scope, str(a.scope) as never), eq(artifactAssignments.scopeId, idArg(a.scopeId, 'scopeId')))).returning({ slug: artifactAssignments.artifactSlug }); if (str(a.artifactType) === 'skill') await invalidateSkillAssignmentCaches(ctx.env, ctx.tenantId); return { deleted: rows.length > 0 ? str(a.artifactSlug) : null }; } },
];

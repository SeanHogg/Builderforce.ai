/**
 * repos built-in tools — the `repos` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq, desc, sql } from 'drizzle-orm';
import { clampLimit } from '../listProjection';
import { projectRepositories, pullRequests, chatSessions, chatMessages, tenants } from '../../../infrastructure/database/schema';
import { getPullRequestDiffSummary } from '../../repos/getPullRequestDiffSummary';
import { B, N, num, obj, S, str, type Json } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { PATCH_BOOL, patchStr, touchedPatch } from '../builtinToolPatch';
import { updateSegmentRow } from '../builtinSegmentScope';
import { segmentTool, deleteTool } from './toolFactories';
import { parseTenantSettings } from './shared';

export const REPOS_TOOLS: BuiltinTool[] = [
  // ---- Repos (project_repositories) + pull_requests. Both segment-scoped. These are plain
  //       table rows (the git/provider calls happen on separate routes). ----
  segmentTool({ tool: 'repos.list', mutates: false, description: 'List git repositories linked to a project.', parameters: obj({ projectId: N }, ['projectId']), run: async (ctx, a, seg) => { return ctx.db.select().from(projectRepositories).where(and(eq(projectRepositories.tenantId, ctx.tenantId), eq(projectRepositories.segmentId, seg), eq(projectRepositories.projectId, idArg(a.projectId, 'projectId')))).orderBy(desc(projectRepositories.createdAt)).limit(200); } }),
  segmentTool({ tool: 'repos.list_pull_requests', mutates: false, description: 'List pull requests for a project.', parameters: obj({ projectId: N }, ['projectId']), run: async (ctx, a, seg) => { return ctx.db.select().from(pullRequests).where(and(eq(pullRequests.tenantId, ctx.tenantId), eq(pullRequests.segmentId, seg), eq(pullRequests.projectId, idArg(a.projectId, 'projectId')))).orderBy(desc(pullRequests.createdAt)).limit(200); } }),
  {
    tool: 'repos.pull_request_diff_summary', mutates: false,
    description: 'Summarize a task or pull request diff by file category (code, test, docs, config, migration, asset, other), including per-file additions/deletions, category totals, and docsOnly/codeChanged flags. Prefer taskId; the platform resolves its recorded PR or branch changes.',
    parameters: obj({ taskId: N, prNumber: N, projectId: N }),
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('pull-request diff summary needs the platform environment');
      return getPullRequestDiffSummary(ctx.db, ctx.env, {
        tenantId: ctx.tenantId,
        ...(a.taskId != null ? { taskId: idArg(a.taskId, 'taskId') } : {}),
        ...(a.prNumber != null ? { prNumber: num(a.prNumber) } : {}),
        ...(a.projectId != null ? { projectId: idArg(a.projectId, 'projectId') } : {}),
      });
    },
  },
  segmentTool({
    tool: 'repos.add', mutates: true,
    description: 'Link a git repository to a project (a plain catalog row). provider: github|gitlab|bitbucket. Pass credentialId to bind an access key.',
    parameters: obj({ projectId: N, provider: S, owner: S, repo: S, defaultBranch: S, isDefault: B, credentialId: S }, ['projectId', 'provider', 'owner', 'repo']),
    run: async (ctx, a, seg) => {
      await ctx.projects.getProject(idArg(a.projectId, 'projectId'), ctx.tenantId); // tenant-ownership guard
      const [row] = await ctx.db.insert(projectRepositories).values({ tenantId: ctx.tenantId, segmentId: seg, projectId: idArg(a.projectId, 'projectId'), provider: str(a.provider), owner: str(a.owner), repo: str(a.repo), defaultBranch: a.defaultBranch != null ? str(a.defaultBranch) : null, ...(typeof a.isDefault === 'boolean' ? { isDefault: a.isDefault } : {}), credentialId: a.credentialId != null ? str(a.credentialId) : null }).returning();
      return row;
    },
  }),
  segmentTool({
    tool: 'repos.update', mutates: true,
    description: 'Update a linked repository (defaultBranch/isDefault/credentialId).',
    parameters: obj({ id: S, defaultBranch: S, isDefault: B, credentialId: S }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { defaultBranch: patchStr, isDefault: PATCH_BOOL, credentialId: patchStr });
      return updateSegmentRow(ctx, projectRepositories, seg, str(a.id), patch, 'repository');
    },
  }),
  segmentTool({
    tool: 'repos.set_default', mutates: true,
    description: 'Mark a repository as the project default (clears the flag on the project’s other repos).',
    parameters: obj({ id: S }, ['id']),
    run: async (ctx, a, seg) => {
      const [repo] = await ctx.db.select({ id: projectRepositories.id, projectId: projectRepositories.projectId }).from(projectRepositories).where(and(eq(projectRepositories.id, str(a.id)), eq(projectRepositories.tenantId, ctx.tenantId), eq(projectRepositories.segmentId, seg))).limit(1);
      if (!repo) throw new Error('repository not found');
      await ctx.db.update(projectRepositories).set({ isDefault: false, updatedAt: new Date() }).where(and(eq(projectRepositories.tenantId, ctx.tenantId), eq(projectRepositories.segmentId, seg), eq(projectRepositories.projectId, repo.projectId)));
      const [row] = await ctx.db.update(projectRepositories).set({ isDefault: true, updatedAt: new Date() }).where(and(eq(projectRepositories.id, repo.id), eq(projectRepositories.tenantId, ctx.tenantId), eq(projectRepositories.segmentId, seg))).returning();
      return row;
    },
  }),
  deleteTool({ tool: 'repos.remove', description: 'Unlink a repository.', table: projectRepositories }),

  // ---- Chat sessions (agent-host messaging) — chat_sessions + chat_messages. Segment-scoped.
  //       provider_keys.list / my_sessions / channels / embed are handled below or SKIPPED. ----
  segmentTool({ tool: 'chat_sessions.list', mutates: false, description: 'List chat sessions on an agent host.', parameters: obj({ agentHostId: N }, ['agentHostId']), run: async (ctx, a, seg) => { return ctx.db.select().from(chatSessions).where(and(eq(chatSessions.tenantId, ctx.tenantId), eq(chatSessions.segmentId, seg), eq(chatSessions.agentHostId, idArg(a.agentHostId, 'agentHostId')))).orderBy(desc(chatSessions.startedAt)).limit(200); } }),
  segmentTool({ tool: 'chat_sessions.list_all', mutates: false, description: 'Recent chat sessions across the workspace.', parameters: obj({ limit: N }), run: async (ctx, a, seg) => { return ctx.db.select().from(chatSessions).where(and(eq(chatSessions.tenantId, ctx.tenantId), eq(chatSessions.segmentId, seg))).orderBy(desc(chatSessions.startedAt)).limit(clampLimit(a.limit)); } }),
  segmentTool({ tool: 'chat_sessions.get_messages', mutates: false, description: 'Messages in a chat session (verified via the tenant+segment-scoped parent session).', parameters: obj({ sessionId: N, limit: N }, ['sessionId']), run: async (ctx, a, seg) => { const [session] = await ctx.db.select({ id: chatSessions.id }).from(chatSessions).where(and(eq(chatSessions.id, idArg(a.sessionId, 'sessionId')), eq(chatSessions.tenantId, ctx.tenantId), eq(chatSessions.segmentId, seg))).limit(1); if (!session) return []; return ctx.db.select().from(chatMessages).where(and(eq(chatMessages.sessionId, session.id), eq(chatMessages.tenantId, ctx.tenantId), eq(chatMessages.segmentId, seg))).orderBy(chatMessages.seq).limit(clampLimit(a.limit)); } }),

  // ---- Provider keys (read only — which LLM providers are configured; NEVER returns the
  //       secret key material). Backed by the raw-SQL tenant_llm_provider_keys table. ----
  { tool: 'provider_keys.list', mutates: false, description: 'Which LLM providers the workspace has a key configured for (no secrets returned).', parameters: obj({}), run: async (ctx) => (await ctx.db.execute(sql`SELECT provider, auth_type FROM tenant_llm_provider_keys WHERE tenant_id = ${ctx.tenantId}`)).rows },

  // ---- Embed config — stored on tenants.settings.embed (JSON-as-text). Read + write the
  //       embed slice only, leaving the rest of the settings blob untouched. ----
  { tool: 'embed.get_config', mutates: false, description: 'Get the workspace embed configuration (enabled + capabilities).', parameters: obj({}), run: async (ctx) => { const [row] = await ctx.db.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1); const settings = parseTenantSettings(row?.settings); const embed = (settings.embed ?? {}) as Json; return { enabled: embed.enabled === true, capabilities: Array.isArray(embed.capabilities) ? embed.capabilities : [] }; } },
  {
    tool: 'embed.set_config', mutates: true,
    description: 'Enable/disable embed + set capabilities. capabilities is a subset of product|agile|security.',
    parameters: obj({ enabled: B, capabilities: { type: 'array', items: { type: 'string', enum: ['product', 'agile', 'security'] } }, consentAcknowledged: B }, ['enabled', 'capabilities']),
    run: async (ctx, a) => {
      const [row] = await ctx.db.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
      if (!row) throw new Error('tenant not found');
      const settings = parseTenantSettings(row.settings);
      const enabled = a.enabled === true;
      const capabilities = (Array.isArray(a.capabilities) ? a.capabilities : []).map(str).filter((c) => ['product', 'agile', 'security'].includes(c));
      settings.embed = { ...(typeof settings.embed === 'object' && settings.embed != null ? settings.embed : {}), enabled, capabilities, ...(a.consentAcknowledged === true ? { consentedAt: new Date().toISOString() } : {}) };
      await ctx.db.update(tenants).set({ settings: JSON.stringify(settings), updatedAt: new Date() }).where(eq(tenants.id, ctx.tenantId));
      return { enabled, capabilities };
    },
  },
];

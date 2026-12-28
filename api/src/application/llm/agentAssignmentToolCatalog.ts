import { agentAssignmentToolCatalog as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * The AGENT-ASSIGNMENT tools — `project_agents.*` and `agent_assignments.*`, spread into
 * `builtinMcpService`'s `CATALOG`.
 *
 * Every tool runs through THE assignment use case (`AgentAssignmentService`), the same calls
 * `/api/agent-assignments` makes, so a tool write bumps the same cache token and cleans up
 * the same per-agent capabilities and schedules. Who may write which scope is
 * `agentAssignmentPolicy` — the rule the REST router applies — so project staffing and
 * workspace identities need MANAGER+ here too.
 *
 * `project_agents.*` keeps its delivery-surface name (`toolSurfaces` DELIVERY_DOMAINS);
 * since migration 1265 it is the `scope = 'project'` slice of `agent_assignments`.
 * `chat` is not reachable from these tools: chat invites go through the chat tools, which
 * check the caller can open the chat.
 */
import { AgentAssignmentService } from '../agent/AgentAssignmentService';
import { ROUTABLE_SCOPES, type AssignmentScope } from '../agent/agentAssignmentModel';
import { assertAssignmentWrite } from '../agent/agentAssignmentPolicy';
import type { BuiltinCtx, BuiltinTool } from './builtinToolContext';

import { num, str, type Json } from './builtinToolSchema';

const service = (ctx: BuiltinCtx) => new AgentAssignmentService(ctx.db, ctx.env);

function routableScope(raw: unknown): AssignmentScope {
  const scope = str(raw) as AssignmentScope;
  if (!ROUTABLE_SCOPES.includes(scope)) throw new Error(`scope must be one of: ${ROUTABLE_SCOPES.join(', ')}`);
  return scope;
}

/** THE assignment write gate (`assertAssignmentWrite`), with the tool caller's role. */
const requireWriteScope = (ctx: BuiltinCtx, scope: AssignmentScope): void => assertAssignmentWrite(ctx.role, scope);

export const AGENT_ASSIGNMENT_TOOLS: BuiltinTool[] = [
  {
    ...definitions['project_agents.list'],
    run: async (ctx, a) => {
      await ctx.projects.getProject(num(a.projectId), ctx.tenantId); // tenant-ownership guard
      return service(ctx).listForProject(ctx.tenantId, num(a.projectId));
    },
  },
  {
    ...definitions['project_agents.add'],
    run: async (ctx, a) => {
      requireWriteScope(ctx, 'project');
      await ctx.projects.getProject(num(a.projectId), ctx.tenantId); // tenant-ownership guard
      return service(ctx).assign(ctx.tenantId, {
        agentKind: str(a.agentKind), agentRef: str(a.agentRef), scope: 'project', scopeId: String(num(a.projectId)),
        name: str(a.name), ...(a.role != null ? { role: str(a.role) } : {}),
      });
    },
  },
  {
    ...definitions['project_agents.remove'],
    run: async (ctx, a) => {
      requireWriteScope(ctx, 'project');
      const svc = service(ctx);
      const row = await svc.find(ctx.tenantId, str(a.id));
      if (!row) return { deleted: null };
      const removed = await svc.unassign(ctx.tenantId, row.id, { scope: 'project' });
      return { deleted: removed ? row.id : null };
    },
  },
  {
    ...definitions['agent_assignments.list'],
    run: async (ctx, a) => {
      const scope = routableScope(a.scope);
      if (scope === 'project' && a.scopeId != null) await ctx.projects.getProject(num(a.scopeId), ctx.tenantId);
      return service(ctx).list(ctx.tenantId, scope, a.scopeId != null ? str(a.scopeId) : undefined);
    },
  },
  {
    ...definitions['agent_assignments.assign'],
    run: async (ctx, a) => {
      const scope = routableScope(a.scope);
      requireWriteScope(ctx, scope);
      if (scope === 'workspace' && a.scopeId != null) throw new Error('a workspace identity is tenant-wide; omit scopeId');
      if (scope === 'project') await ctx.projects.getProject(num(a.scopeId), ctx.tenantId); // tenant-ownership guard
      return service(ctx).assign(ctx.tenantId, {
        agentKind: str(a.agentKind), agentRef: str(a.agentRef), scope,
        scopeId: a.scopeId != null ? str(a.scopeId) : null, ...(a.role != null ? { role: str(a.role) } : {}),
      });
    },
  },
  {
    ...definitions['agent_assignments.remove'],
    run: async (ctx, a) => {
      const svc = service(ctx);
      const row = await svc.find(ctx.tenantId, str(a.id));
      if (!row || !ROUTABLE_SCOPES.includes(row.scope)) return { deleted: null };
      requireWriteScope(ctx, row.scope);
      const removed = await svc.unassign(ctx.tenantId, row.id, { scope: ROUTABLE_SCOPES });
      return { deleted: removed ? row.id : null };
    },
  },
];

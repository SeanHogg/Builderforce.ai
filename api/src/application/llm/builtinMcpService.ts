/**
 * First-party (built-in) MCP server — exposes the platform's OWN capabilities
 * (projects, tasks, …) as MCP tools through the same gateway endpoints that
 * relay external tenant MCP servers (`GET /v1/mcp/tools`, `POST /v1/mcp/call`).
 *
 * Unlike {@link mcpExtensionService} (which proxies a customer's remote server),
 * these tools run IN-PROCESS against the application services, scoped to the
 * caller's tenant. That makes platform actions callable from the browser Brain,
 * external MCP clients, and the agent-runtime alike — the server-side twin of
 * the frontend's `platformActions` manifest.
 *
 * Catalog scope: projects + tasks (CRUD), companies (investor pack — list/get/
 * create + project consolidation via assign_company/unassign_company),
 * specs/workflows/prompts/approvals/agents/boards/cron (read or simple CRUD),
 * and the full strategy tier — portfolios, initiatives, OKR objectives + key
 * results + lineage links (CRUD, segment-scoped). The dispatch + advertise
 * wiring is the reusable part; adding a
 * domain is one `CATALOG` entry. Remaining web-Brain domains still to port (so
 * the web Brain can drop its client-side manifest) are tracked in the ROADMAP
 * Consolidated Gap Register.
 */

import { toOpenAI } from '@seanhogg/builderforce-mcp';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { createBuiltinRegistry } from '@builderforce/agent-tools/builtin';
import { type ToolSchema } from '@builderforce/agent-tools';
import { advertisedName, BUILTIN_EXTENSION_ID } from './toolNaming';
import { CAREER_TOOLS } from './careerToolCatalog';
import { DELIVERY_TOOLS } from './deliveryToolCatalog';
import { CHAT_DIAGNOSTICS_TOOLS } from './chatDiagnosticsToolCatalog';
import { REPLAY_TOOLS } from './replayToolCatalog';
import { AGENT_PERSONA_TOOLS } from './agentPersonaToolCatalog';
import { APP_BLUEPRINT_TOOLS } from './appBlueprintToolCatalog';
import { APP_MANIFEST_TOOLS } from './appManifestToolCatalog';
import { SITE_DEPLOY_TOOLS } from './siteDeployToolCatalog';
import { createRuntimeAgentsTools } from './runtimeAgentsToolCatalog';
import { RUNTIME_PREVIEW_TOOLS } from './runtimeToolCatalog';
import { SKILL_LIBRARY_TOOLS } from './skillLibraryToolCatalog';
import { AGENT_ASSIGNMENT_TOOLS } from './agentAssignmentToolCatalog';
import { TASK_CENSUS_TOOLS } from './taskCensusToolCatalog';
import { DEPLOY_STATUS_TOOLS } from './deployStatusToolCatalog';
import { TASK_TOOLS_WITH_OWN_INVALIDATION } from './taskBulkToolCatalog';
import { bumpTaskTreeVersion } from '../task/afterTaskBulkWrite';
import { ROADMAP_ALIGNMENT_TOOLS } from './roadmapAlignmentToolCatalog';
import { type Db } from '../../infrastructure/database/connection';
import { ProjectService } from '../project/ProjectService';
import { bumpTenantProjectCount } from '../tenant/tenantResourceCounts';
import { r2ProjectStoragePurge } from '../ide/projectStorage';
import { TaskService } from '../task/TaskService';
import { ProjectRepository } from '../../infrastructure/repositories/ProjectRepository';
import { TaskRepository } from '../../infrastructure/repositories/TaskRepository';
import { TenantRole } from '../../domain/shared/types';
import { type McpToolEntry } from './mcpExtensionService';
import { type Env } from '../../env';
import { invalidateProjectsList } from '../project/projectsListCache';
import { bumpTicketSearchVersion } from '../../infrastructure/cache/readThroughCache';
import { linkCreatedWorkItemToChat } from '../brain/createdWorkItemChatLink';
import { type FactOriginCost } from './projectFactsStore';
import { type BuiltinCtx, type BuiltinTool } from './builtinToolContext';
import { type RouteReplay } from './routeReplay';
import { assertMayRunBuiltinTool } from './builtinToolAuthority';
import { prepareBuiltinToolArgs } from './builtinToolArgs';
import { MAILBOX_TOOLS } from './builtin/mailboxTools';
import { SOCIAL_ADS_TOOLS } from './builtin/socialAdsTools';
import { taskCreatedHook } from '../task/taskCreationHook';

import { emitBuiltinToolActivity } from './builtin/activityEmit';
import { CREATIVE_TOOLS } from './builtin/creativeTools';
import { COMPLIANCE_TOOLS } from './builtin/complianceTools';
import { SESSION_TOOLS } from './builtin/sessionTools';
import { CANVAS_BOARD_TOOLS } from './builtin/canvasBoardTools';
import { SALES_TOOLS } from './builtin/salesTools';
import { PROJECTS_TOOLS } from './builtin/projectsTools';
import { TASKS_TOOLS } from './builtin/tasksTools';
import { DELTA_TOOLS } from './builtin/deltaTools';
import { SECURITY_TOOLS } from './builtin/securityTools';
import { INCIDENT_TOOLS } from './builtin/incidentTools';
import { SPECS_TOOLS } from './builtin/specsTools';
import { ROADMAP_TOOLS } from './builtin/roadmapTools';
import { LEGAL_TOOLS } from './builtin/legalTools';
import { STRATEGY_TOOLS } from './builtin/strategyTools';
import { LIBRARY_TOOLS } from './builtin/libraryTools';
import { SPECS_WRITE_TOOLS } from './builtin/specsWriteTools';
import { APPROVALS_TOOLS } from './builtin/approvalsTools';
import { CHATS_TOOLS } from './builtin/chatsTools';
import { DASHBOARDS_TOOLS } from './builtin/dashboardsTools';
import { ALERTS_TOOLS } from './builtin/alertsTools';
import { CLOUD_AGENTS_TOOLS } from './builtin/cloudAgentsTools';
import { AGILE_TOOLS } from './builtin/agileTools';
import { REPOS_TOOLS } from './builtin/reposTools';
import { BOARDS_TOOLS } from './builtin/boardsTools';
import { INTEGRATIONS_TOOLS } from './builtin/integrationsTools';
import { WEB_TOOLS } from './builtin/webTools';
import { EXECUTION_TOOLS } from './builtin/executionTools';
import { PLATFORM_TOOLS } from './builtin/platformTools';
import { MANAGER_TOOLS } from './builtin/managerTools';
import { ADMIN_TOOLS } from './builtin/adminTools';

/** Sentinel extensionId the gateway routes to this in-process catalog. Defined in
 *  {@link ./toolNaming} beside `advertisedName` — the two answer the same question
 *  ("how is a platform tool addressed?") and a caller that needs one usually needs
 *  the other, without importing this module's whole dependency graph. */
export { BUILTIN_EXTENSION_ID } from './toolNaming';

// The caller context, route replay and catalog-row shape now live in their own
// module so a domain can declare its own CATALOG rows without a cycle back to
// this file. Re-exported here so every existing importer is unaffected.
export type { BuiltinCtx, BuiltinTool } from './builtinToolContext';
export { replayRoute, resolveReplayAuth, ReplayRouteError } from './builtinToolContext';

const registry = createBuiltinRegistry<BuiltinCtx>({
  CREATIVE_TOOLS,
  COMPLIANCE_TOOLS,
  SESSION_TOOLS,
  CANVAS_BOARD_TOOLS,
  SALES_TOOLS,
  PROJECTS_TOOLS,
  TASKS_TOOLS,
  DELTA_TOOLS,
  SECURITY_TOOLS,
  INCIDENT_TOOLS,
  SPECS_TOOLS,
  ROADMAP_TOOLS,
  LEGAL_TOOLS,
  STRATEGY_TOOLS,
  LIBRARY_TOOLS,
  SPECS_WRITE_TOOLS,
  APPROVALS_TOOLS,
  CHATS_TOOLS,
  DASHBOARDS_TOOLS,
  ALERTS_TOOLS,
  CLOUD_AGENTS_TOOLS,
  AGILE_TOOLS,
  REPOS_TOOLS,
  BOARDS_TOOLS,
  MAILBOX_TOOLS,
  SOCIAL_ADS_TOOLS,
  INTEGRATIONS_TOOLS,
  WEB_TOOLS,
  EXECUTION_TOOLS,
  PLATFORM_TOOLS,
  MANAGER_TOOLS,
  ADMIN_TOOLS,
  CAREER_TOOLS,
  DELIVERY_TOOLS,
  CHAT_DIAGNOSTICS_TOOLS,
  REPLAY_TOOLS,
  AGENT_PERSONA_TOOLS,
  APP_BLUEPRINT_TOOLS,
  APP_MANIFEST_TOOLS,
  SITE_DEPLOY_TOOLS,
  RUNTIME_PREVIEW_TOOLS,
  SKILL_LIBRARY_TOOLS,
  AGENT_ASSIGNMENT_TOOLS,
  TASK_CENSUS_TOOLS,
  DEPLOY_STATUS_TOOLS,
  ROADMAP_ALIGNMENT_TOOLS,
  createRuntimeAgentsTools,
});

/** Flat, gateway-safe advertised name: `builtin_projects_list` (no dots). */
/**
 * Re-exported so existing importers keep working. The definition moved to
 * {@link ../llm/toolNaming} so a PROMPT BUILDER can name a tool correctly without
 * importing this module — the weight of which is why two prompts hand-typed the catalog
 * id instead and silently asked models to call tools they had never been given.
 */
export { advertisedName };

function buildCtx(
  db: Db,
  tenantId: number,
  opts?: { env?: Env; userId?: string | null; agentRef?: string | null; hostChatId?: number | null; role?: TenantRole | null; authToken?: string | null; executionCtx?: ExecutionContext; executionId?: number | null; origin?: FactOriginCost | null; replay?: RouteReplay },
): BuiltinCtx {
  const projectRepo = new ProjectRepository(db, opts?.env);
  const taskRepo = new TaskRepository(db);
  return {
    db,
    tenantId,
    projects: new ProjectService(
      projectRepo,
      undefined,
      opts?.env ? r2ProjectStoragePurge(opts.env) : null,
      (tid) => bumpTenantProjectCount(opts?.env, tid),
    ),
    // Creation attribution for tickets minted through MCP (`tasks.create`,
    // `tickets.from_delta`). This is also what canonicalizes `target_type` to `'task'`:
    // the MCP writer used to record `'tasks'`, so the lifecycle ledger read one shape and
    // silently missed the other (103 plural rows against 8 singular).
    tasks: new TaskService(taskRepo, projectRepo, undefined, undefined, undefined, undefined, undefined, taskCreatedHook(db, opts?.env)),
    env: opts?.env,
    userId: opts?.userId ?? null,
    agentRef: opts?.agentRef ?? null,
    hostChatId: opts?.hostChatId ?? null,
    role: opts?.role ?? undefined,
    authToken: opts?.authToken ?? null,
    executionCtx: opts?.executionCtx,
    executionId: opts?.executionId ?? null,
    origin: opts?.origin ?? null,
    replay: opts?.replay,
  };
}

/** Advertise the built-in platform tools (static metadata; no DB hit). */
export function listBuiltinTools(): McpToolEntry[] {
  return registry.list(BUILTIN_EXTENSION_ID);
}

/**
 * The two curated agent allowlists moved to {@link ./cloudAgentToolset} — pure id
 * lists that anything reading a tool SURFACE needs without dragging in this whole
 * module (the same carve-out {@link ./toolNaming} got, for the same reason).
 * Re-exported here so every existing importer keeps its import.
 */
export { CLOUD_AGENT_PLATFORM_TOOLS, CHAT_SCOPED_AGENT_TOOLS } from './cloudAgentToolset';

export const resolveCloudAgentPlatformTool = registry.resolveCloudAgentPlatformTool;
export const builtinToolMutates = registry.mutates;

function platformSchema(entry: BuiltinTool): ToolSchema {
  return toOpenAI({
    ...entry, name: advertisedName(entry.tool), parameters: entry.parameters as ToolSchema['function']['parameters'],
  });
}

let platformSchemas: ToolSchema[] | undefined;
export function cloudAgentPlatformToolSchemas(originatingChatId?: number): ToolSchema[] {
  platformSchemas ??= registry.platform.map(platformSchema);
  return originatingChatId != null && registry.originatingChat
    ? [...platformSchemas, platformSchema(registry.originatingChat)] : platformSchemas;
}

/** Run one built-in tool in-process, tenant-scoped. Throws on unknown tool. */
export async function callBuiltinTool(
  db: Db,
  /** `hostChatId`: the chat the HOST put this call in (server state — never read from `arguments`). */
  args: { tenantId: number; tool: string; arguments: unknown; env?: Env; userId?: string | null; agentRef?: string | null; hostChatId?: number | null; role: TenantRole | null; authToken?: string | null; executionCtx?: ExecutionContext; executionId?: number | null; origin?: FactOriginCost | null; replay?: RouteReplay },
): Promise<unknown> {
  const { entry, execute } = registry.prepare(args.tool, args.arguments,
    (tool, mutates) => assertMayRunBuiltinTool(tool, mutates, args.role), prepareBuiltinToolArgs);
  const ctx = buildCtx(db, args.tenantId, { env: args.env, userId: args.userId, agentRef: args.agentRef, hostChatId: args.hostChatId, role: args.role, authToken: args.authToken, executionCtx: args.executionCtx, executionId: args.executionId, origin: args.origin, replay: args.replay });
  // A mapped create links its item to the host-stamped chat in the same call (see createdWorkItemChatLink).
  const result = await linkCreatedWorkItemToChat(db, args, await execute(ctx));
  // A dry run (tasks.archive_where by default) changed nothing: no audit, no invalidation.
  const dryRun = (result as { dryRun?: unknown } | null)?.dryRun === true;
  // Unified audit stream: record any mutating tool run (best-effort, off the result).
  if (entry.mutates && args.env && !dryRun) {
    const emit = emitBuiltinToolActivity(args.env, db, args.tenantId, args.userId, args.tool, result);
    if (args.executionCtx?.waitUntil) args.executionCtx.waitUntil(emit); else await emit.catch((error) => {
      reportCaughtError(error, { source: "application/llm/builtinMcpService.ts", operation: "callBuiltinTool" });
    });
    // task/spec/from-delta writes change what the chat↔ticket link picker can find but
    // (unlike the pmo/roadmap/project tools) don't route through invalidateProjectsList /
    // bumpPmo / afterRoadmapWrite — so orphan the typeahead cache here for those.
    if (args.tool.startsWith('tasks.') || args.tool.startsWith('specs.') || args.tool === 'tickets.from_delta') {
      const bump = bumpTicketSearchVersion(args.env, args.tenantId);
      if (args.executionCtx?.waitUntil) args.executionCtx.waitUntil(bump); else await bump.catch((error) => {
        reportCaughtError(error, { source: "application/llm/builtinMcpService.ts", operation: "callBuiltinTool" });
      });
    }
    // A tasks.* write also changes the board task-tree + projects-list reads, which the
    // HTTP task routes invalidate (bumpTreeVersion + invalidateProjectsList). Mirror that
    // here so an MCP task write doesn't leave those caches on their KV TTL. Best-effort.
    // The bulk archive tools run the fuller `afterTaskBulkWrite` themselves.
    if (args.tool.startsWith('tasks.') && !TASK_TOOLS_WITH_OWN_INVALIDATION.has(args.tool)) {
      const projectId = typeof (result as { projectId?: unknown } | null)?.projectId === 'number'
        ? (result as { projectId: number }).projectId : null;
      const jobs: Promise<unknown>[] = [invalidateProjectsList(args.env, args.tenantId).catch((error) => {
        reportCaughtError(error, { source: "application/llm/builtinMcpService.ts", operation: "jobs" });
      })];
      if (projectId != null) jobs.push(bumpTaskTreeVersion(args.env, projectId, "application/llm/builtinMcpService.ts"));
      const all = Promise.all(jobs);
      if (args.executionCtx?.waitUntil) args.executionCtx.waitUntil(all); else await all;
    }
  }
  return result;
}

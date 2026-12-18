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
import { resolveAdvertisedToolName, type ToolSchema } from '@builderforce/agent-tools';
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
import { CLOUD_AGENT_PLATFORM_TOOLS } from './cloudAgentToolset';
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

const CATALOG: BuiltinTool[] = [
  ...CREATIVE_TOOLS,
  ...COMPLIANCE_TOOLS,
  ...SESSION_TOOLS,
  // ---- canvas.*: the canvas agent tools on a board's persisted graph (WC-G022) — generated from the contract's catalog ----
  ...CANVAS_BOARD_TOOLS,
  ...SALES_TOOLS,
  ...PROJECTS_TOOLS,
  ...TASKS_TOOLS,
  ...DELTA_TOOLS,
  ...SECURITY_TOOLS,
  ...INCIDENT_TOOLS,
  ...SPECS_TOOLS,
  ...ROADMAP_TOOLS,
  ...LEGAL_TOOLS,
  ...STRATEGY_TOOLS,
  ...LIBRARY_TOOLS,
  ...SPECS_WRITE_TOOLS,
  ...APPROVALS_TOOLS,
  ...CHATS_TOOLS,
  ...DASHBOARDS_TOOLS,
  ...ALERTS_TOOLS,
  ...CLOUD_AGENTS_TOOLS,
  ...AGILE_TOOLS,
  ...REPOS_TOOLS,
  ...BOARDS_TOOLS,
  // ---- CONNECTED MAILBOXES + EMAIL MARKETING / SOCIAL / PAID ADS / MEASUREMENT (builtin/*) ----
  ...MAILBOX_TOOLS,
  ...SOCIAL_ADS_TOOLS,
  ...INTEGRATIONS_TOOLS,
  ...WEB_TOOLS,
  ...EXECUTION_TOOLS,
  ...PLATFORM_TOOLS,
  ...MANAGER_TOOLS,
  ...ADMIN_TOOLS,
  // ---- Career: the résumé/job/listing surface (PRD 18 §1.2) ----------------
  //
  // Declared in their own module and spread here. Two reasons: the domain is large
  // enough to earn a file, and the guest boundary is DERIVED from which half of that
  // file a row sits in rather than maintained as a second hand-written allowlist.
  // These are the `recruiter.*` / `hr.*` rows the PRD specified, plus the seeker half
  // of the marketplace (`jobs.search`, `proposals.submit|mine|withdraw`) whose routes
  // have existed all along with no tool in front of them.
  ...CAREER_TOOLS,
  ...DELIVERY_TOOLS,
  // ---- Why the LAST run did not finish (1178) -----------------------------
  // The read side of the persisted chat diagnostics. Its own module for the same
  // reason as the two above; the row replays the brain route so it inherits that
  // route's access check rather than re-deciding who may read a chat.
  ...CHAT_DIAGNOSTICS_TOOLS,
  // ---- Insights: chat with your site's visits (PRD 33 S4c) -----------------
  // Read-only, over the same services the Insights screen reads. Its own module like
  // the rows above; advertised only to a workspace holding Insights
  // (`builtinToolEntitlements.ts`), and each run re-checks it.
  ...REPLAY_TOOLS,
  // ---- Who a teammate IS, for delegating AS them ---------------------------
  // Pairs with `spawn_agent { as_agent }`: a model checks what an agent brings
  // before handing it a slice, and a wrong name comes back with the right ones.
  ...AGENT_PERSONA_TOOLS,
  // ---- App Blueprint detection and management -------------------------------
  // Tools for detecting, reading, and overriding project blueprints. These enable
  // the agent to understand the project's structure (framework, databases, services).
  ...APP_BLUEPRINT_TOOLS,
  // ---- App manifest v1: schema + validate (docs/specs/make.md "W11 contract — the app manifest ai resource" §8) ----
  ...APP_MANIFEST_TOOLS,
  // ---- site.*: publish, releases, rollback, deploy runs over MCP/REST (UP-G009 deploy slice) ----
  ...SITE_DEPLOY_TOOLS,
  // ---- runtime.agents.*: list/start/steer/cancel/status of manifest-declared agents (W12). The key set is read lazily: it includes these very tools. ----
  ...createRuntimeAgentsTools({ catalogKeys: () => new Set(CATALOG.map((t) => t.tool)) }),
  // ---- Run loop: see the running app (PRD 31 §W1 item 8) ---------------------
  // `runtime.*` — status, URL, logs, restart, screenshot, verify. ONE definition per tool
  // (creation-canvas-contract `RUNTIME_TOOLS`); this is the container executor, the
  // browser run answers the same names in the user's tab.
  ...RUNTIME_PREVIEW_TOOLS,
  // ---- Agent Skills: load a reviewed procedure on demand (agentskills.io) -----
  // The progressive-disclosure loader every catalog consumer shares — Brain (web, VS
  // Code, Rovr), canvas, Studio, external MCP clients and cloud runs. Its description
  // carries the workspace's catalog, rewritten per tenant by the gateway.
  ...SKILL_LIBRARY_TOOLS,
  // ---- Agent assignments: project staffing, workspace identities, every scope ----
  // Through THE assignment use case and its role policy (agentAssignmentToolCatalog.ts).
  ...AGENT_ASSIGNMENT_TOOLS,
  // ---- Ticket census: counts by status/type/group in one call (taskCensusToolCatalog.ts) ----
  ...TASK_CENSUS_TOOLS,
  ...DEPLOY_STATUS_TOOLS,
  ...ROADMAP_ALIGNMENT_TOOLS,
];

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
  return CATALOG.map((t) => ({
    extensionId: BUILTIN_EXTENSION_ID,
    tool: t.tool,
    name: advertisedName(t.tool),
    description: t.description,
    parameters: t.parameters,
    mutates: t.mutates,
  }));
}

/**
 * The two curated agent allowlists moved to {@link ./cloudAgentToolset} — pure id
 * lists that anything reading a tool SURFACE needs without dragging in this whole
 * module (the same carve-out {@link ./toolNaming} got, for the same reason).
 * Re-exported here so every existing importer keeps its import.
 */
export { CLOUD_AGENT_PLATFORM_TOOLS, CHAT_SCOPED_AGENT_TOOLS } from './cloudAgentToolset';

const CLOUD_AGENT_PLATFORM_SET: ReadonlySet<string> = new Set(CLOUD_AGENT_PLATFORM_TOOLS);
const ORIGINATING_CHAT_TOOL = 'chats.post_to_brain';

let _cloudAgentPlatformSchemas: ToolSchema[] | undefined;
/** OpenAI-shape tool schemas for the curated cloud-agent platform subset, named with
 *  the gateway-safe `builtin_*` prefix (dots are invalid in tool-call names). Concats
 *  directly onto CLOUD_AGENT_TOOLS in the cloud loop. Memoized (static metadata). */
export function cloudAgentPlatformToolSchemas(originatingChatId?: number): ToolSchema[] {
  if (!_cloudAgentPlatformSchemas) {
    _cloudAgentPlatformSchemas = CATALOG
      .filter((t) => CLOUD_AGENT_PLATFORM_SET.has(t.tool))
      .map((t) => toOpenAI({
        ...t, name: advertisedName(t.tool), parameters: t.parameters as ToolSchema['function']['parameters'],
      }));
  }
  if (originatingChatId == null) return _cloudAgentPlatformSchemas;
  const entry = CATALOG.find((tool) => tool.tool === ORIGINATING_CHAT_TOOL);
  if (!entry) return _cloudAgentPlatformSchemas;
  return [..._cloudAgentPlatformSchemas, toOpenAI({
    ...entry, name: advertisedName(entry.tool), parameters: entry.parameters as ToolSchema['function']['parameters'],
  })];
}

let _cloudAgentPlatformNameMap: Map<string, string> | undefined;
/** Reverse an advertised `builtin_*` name to its dotted CATALOG id — but ONLY for the
 *  curated subset (undefined otherwise), so the cloud agent can never reach an off-list
 *  platform tool even if the model hallucinates one. Memoized. */
export function resolveCloudAgentPlatformTool(advertised: string, originatingChatId?: number): string | undefined {
  if (originatingChatId != null && advertised === advertisedName(ORIGINATING_CHAT_TOOL)) return ORIGINATING_CHAT_TOOL;
  if (!_cloudAgentPlatformNameMap) {
    _cloudAgentPlatformNameMap = new Map(CLOUD_AGENT_PLATFORM_TOOLS.map((t) => [advertisedName(t), t]));
  }
  // A renamed tool's old advertised name (`builtin_knowledge_search`) still reaches it — the shared alias tier.
  const known = resolveAdvertisedToolName(advertised, _cloudAgentPlatformNameMap.keys());
  return known === null ? undefined : _cloudAgentPlatformNameMap.get(known);
}

/**
 * Whether a builtin tool (by its dotted catalog id) writes, as the catalog declares it. `undefined` for an id the catalog does
 * not know. The cloud run hands this to the governance class gates as the surface's declaration, so a read-only builtin is not
 * withheld by a mutate gate.
 */
export function builtinToolMutates(tool: string): boolean | undefined {
  return CATALOG.find((t) => t.tool === tool)?.mutates;
}

/** A catalog entry reached by a renamed tool's OLD id (`knowledge.search` → `docs.search`), via the shared alias tier. */
function findRenamedCatalogEntry(tool: string): (typeof CATALOG)[number] | undefined {
  const byAdvertised = new Map(CATALOG.map((t) => [advertisedName(t.tool), t]));
  const known = resolveAdvertisedToolName(tool, byAdvertised.keys());
  return known === null ? undefined : byAdvertised.get(known);
}

/** Run one built-in tool in-process, tenant-scoped. Throws on unknown tool. */
export async function callBuiltinTool(
  db: Db,
  /** `hostChatId`: the chat the HOST put this call in (server state — never read from `arguments`). */
  args: { tenantId: number; tool: string; arguments: unknown; env?: Env; userId?: string | null; agentRef?: string | null; hostChatId?: number | null; role: TenantRole | null; authToken?: string | null; executionCtx?: ExecutionContext; executionId?: number | null; origin?: FactOriginCost | null; replay?: RouteReplay },
): Promise<unknown> {
  const entry = CATALOG.find((t) => t.tool === args.tool) ?? findRenamedCatalogEntry(args.tool);
  if (!entry) throw new Error(`Unknown built-in tool '${args.tool}'`);
  // Direct-write rows never pass a route gate — refuse a sub-developer caller here.
  assertMayRunBuiltinTool(entry.tool, entry.mutates, args.role);
  // Coerced to the declared schema; a missing required argument is a 400 the model can correct.
  const toolArgs = prepareBuiltinToolArgs(entry.tool, entry.parameters, args.arguments);
  const ctx = buildCtx(db, args.tenantId, { env: args.env, userId: args.userId, agentRef: args.agentRef, hostChatId: args.hostChatId, role: args.role, authToken: args.authToken, executionCtx: args.executionCtx, executionId: args.executionId, origin: args.origin, replay: args.replay });
  // A mapped create links its item to the host-stamped chat in the same call (see createdWorkItemChatLink).
  const result = await linkCreatedWorkItemToChat(db, args, await entry.run(ctx, toolArgs));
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

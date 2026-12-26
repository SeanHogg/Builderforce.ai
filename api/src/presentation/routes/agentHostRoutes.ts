import { statusResponse } from '../middleware/errorResponse';
import { InternalError } from '../../domain/shared/errors';
import { integrationCredentialSecret } from '../../application/integrations/integrationCredentialSecret';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
/**
 * BuilderForce Agents instance routes – /api/agent-hosts
 *
 * BuilderForce Agents instances are registered machines owned by a tenant.
 * Each instance authenticates with its own API key (not a user credential).
 * One agentHost = one tenant. Users manage their mesh from the web UI.
 *
 * All routes require a tenant-scoped JWT (authMiddleware).
 */
import { Hono, type Context } from 'hono';
import { eq, and, isNull, desc } from 'drizzle-orm';
import { readToolAuditEvents } from '../../application/runtime/toolAuditRead';
import { effectiveSkillsForHost } from '../../application/skills/skillAssignmentPort';
import { listPlatformPersonas } from '../../application/persona/platformPersonaCatalog';
import { invalidateAgentHostDirectory, listAgentHostDirectory } from '../../application/agentHost/agentHostDirectory';
import { invalidateTenantPlan } from '../../application/tenant/tenantPlanCache';
import { authMiddleware, isManager, requireRole } from '../middleware/authMiddleware';
import {
  agentHosts,
  agentHostProjects,
  agentHostDirectories,
  agentHostDirectoryFiles,
  agentHostSyncHistory,
  chatSessions,
  cronJobs,
  projects,
  tenants,
  executions,
  marketplaceSkills,
} from '../../infrastructure/database/schema';
import { agentHostUsageTotals, listAgentHostUsageSnapshots } from '../../application/agentHost/agentHostUsage';
import { findActiveProjectSpec, listTaskSpecs } from '../../application/prd/specStore';
import { cascadeAgentHostDelete } from '../../application/shared/siblingCascade';
import { generateApiKey, hashSecret } from '../../infrastructure/auth/HashService';
import { invalidateAgentHostKeyCache } from '../../infrastructure/auth/keyResolutionCache';
import { cachedHostCronJobs, invalidateHostCronJobs } from '../../application/agentHost/hostCronCache';
import { verifyAgentHostKey } from '../../infrastructure/auth/agentHostKeyLookup';
import { verifyJwt } from '../../infrastructure/auth/JwtService';
import { resolveArtifacts } from '../../application/artifact/resolveArtifacts';
import { makeSwimlaneCoordinator } from '../../application/swimlane/makeCoordinator';
import { resolveDefaultRepoForTask } from '../../application/repos/resolveDefaultRepo';
import {
  applyTaskWorkspaceChanges,
  readTaskWorkspaceTree,
  resolveTaskWorkspaceTarget,
  workspaceProjectInTenant,
} from '../../application/ide/taskWorkspaceTarget';
import { openDispatchPullRequest } from '../../application/repos/openDispatchPullRequest';
import { openTaskPullRequest } from '../../application/repos/openTaskPullRequest';
import { GIT_PROXY_SUBPATHS, handleGitProxyRequest } from './gitProxyHandler';
import { hostOrTenantAuth } from '../middleware/hostOrTenantAuth';
import {
  createChannel,
  deleteChannel,
  listChannels,
  recordChannelStatus,
  updateChannel,
} from '../../application/agentHost/agentHostChannels';
import { agentDispatches } from '../../infrastructure/database/schema';
import { taskInTenant } from '../../infrastructure/database/tenantScope';
import { isAgentHostOnline } from '../../domain/agentHost/onlineStatus';
import { invalidateOnlineAgentHost } from '../../application/llm/hostEgress';
import { requestApproval } from '../../application/approval/requestApproval';
import { legacyAliasNotice } from '../middleware/legacyAlias';
import type { HonoEnv, Env } from '../../env';
import { runShipPayloadForTask } from '../../application/manager/taskShipPolicy';
import { invalidateProjectGovernance } from '../../application/runtime/runContextSource';
import type { Db } from '../../infrastructure/database/connection';
import type { AgentHostRelayDO } from '../../infrastructure/relay/AgentHostRelayDO';
import type { AgentHostService } from '../../application/agentHost/AgentHostService';
import { classifyContextFiles, normalizeMachineProfile } from './agentHostAssignmentContext';
import { ExecutionStatus, TenantRole } from '../../domain/shared/types';
import { buildPlanLimitsGuard } from '../middleware/planLimitsGuard';
import { planLimitRefusal } from '../middleware/planLimitRefusal';
import { bumpTenantAgentHostCount } from '../../application/tenant/tenantResourceCounts';
import { resolveScheduledAgentBinding } from '../../application/agentHost/scheduledAgentBinding';
import {
  heartbeatPayloadFingerprint,
  heartbeatPayloadChanged,
  readHeartbeatState,
  rememberHeartbeatWrite,
} from '../../application/agentHost/heartbeatThrottle';
import { recordHostPresence } from '../../application/agentHost/agentHostPresence';
import { limitParam } from './queryParams';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { loadProjectInTenant } from '../../application/project/projectOwnership';
import { isTerminalExecutionStatus } from '../../domain/shared/terminalStatus';
import { sha256Hex } from '../../domain/shared/hash';
import { INVALID_JSON_ERROR } from '../../domain/shared/json';
import { verifyHmacHex } from '../../infrastructure/crypto/webhookHmac';
import { excluded } from '../../infrastructure/database/upsert';
import { parseBody, parseOptionalBody } from './requestBody';
import {
  AgentHostLimitsBody,
  AgentHostStatusBody,
  ApprovalRequestBody,
  ChannelStatusBody,
  CreateChannelBody,
  CreateCronJobBody,
  DeclaredCapabilitiesBody,
  DirectorySyncBody,
  ExecutionStateBody,
  HeartbeatBody,
  PresenceBody,
  HostDispatchResultBody,
  PersonasBody,
  ProjectContextBody,
  PullRequestBody,
  RegisterAgentHostBody,
  RelayResultPayload,
  UpdateChannelBody,
  UpdateCronJobBody,
  WorkspaceChangeBody,
  isRootBodyIssue,
  nullWhenNoJsonObject,
} from './agentHostRoutes.schemas';
import { reportExecutionState } from '../../application/runtime/reportExecutionState';
import { forwardedHostFrame } from '../../application/runtime/forwardedHostFrame';
import { buildRuntimeService } from '../../buildRuntimeService';
import { registerLateSteerRoute } from './agentHostLateSteerRoute';
import { registerHostTelemetryRoutes } from './agentHostTelemetryRoutes';

// Extend HonoEnv bindings type to include the Durable Object
type AgentHostHonoEnv = HonoEnv & {
  Bindings: HonoEnv['Bindings'] & {
    AGENT_HOST_RELAY: DurableObjectNamespace<AgentHostRelayDO>;
  };
};

export function createAgentHostRoutes(db: Db, agentHostService: AgentHostService): Hono<AgentHostHonoEnv> {
  const router = new Hono<AgentHostHonoEnv>();

  const buildAssignmentContext = async (agentHostId: number, tenantId: number, projectId?: number) => {
    const [agentHostRow] = await db
      .select({
        id: agentHosts.id,
        name: agentHosts.name,
        slug: agentHosts.slug,
        tenantId: agentHosts.tenantId,
        machineName: agentHosts.machineName,
        machineIp: agentHosts.machineIp,
        rootInstallDirectory: agentHosts.rootInstallDirectory,
        workspaceDirectory: agentHosts.workspaceDirectory,
        gatewayPort: agentHosts.gatewayPort,
        relayPort: agentHosts.relayPort,
        tunnelUrl: agentHosts.tunnelUrl,
        tunnelStatus: agentHosts.tunnelStatus,
        networkMetadata: agentHosts.networkMetadata,
        lastSeenAt: agentHosts.lastSeenAt,
        connectedAt: agentHosts.connectedAt,
        updatedAt: agentHosts.updatedAt,
      })
      .from(agentHosts)
      .where(and(eq(agentHosts.id, agentHostId), eq(agentHosts.tenantId, tenantId)))
      .limit(1);

    if (!agentHostRow) return null;

    const assignedProjects = await db
      .select({
        id: projects.id,
        key: projects.key,
        name: projects.name,
        description: projects.description,
        status: projects.status,
        rootWorkingDirectory: projects.rootWorkingDirectory,
        updatedAt: projects.updatedAt,
      })
      .from(agentHostProjects)
      .innerJoin(projects, eq(projects.id, agentHostProjects.projectId))
      .where(and(eq(agentHostProjects.tenantId, tenantId), eq(agentHostProjects.agentHostId, agentHostId)))
      .orderBy(desc(projects.updatedAt));

    const primaryProject = projectId != null
      ? assignedProjects.find((project) => project.id === projectId) ?? assignedProjects[0] ?? null
      : assignedProjects[0] ?? null;

    let contextHints = {
      manifestFiles: [] as string[],
      prdFiles: [] as string[],
      taskFiles: [] as string[],
      memoryFiles: [] as string[],
    };
    let directoryPath: string | null = null;

    if (primaryProject) {
      const [latestDirectory] = await db
        .select({ id: agentHostDirectories.id, absPath: agentHostDirectories.absPath })
        .from(agentHostDirectories)
        .where(
          and(
            eq(agentHostDirectories.tenantId, tenantId),
            eq(agentHostDirectories.agentHostId, agentHostId),
            eq(agentHostDirectories.projectId, primaryProject.id),
          ),
        )
        .orderBy(desc(agentHostDirectories.updatedAt))
        .limit(1);

      if (latestDirectory) {
        directoryPath = latestDirectory.absPath;
        const files = await db
          .select({ relPath: agentHostDirectoryFiles.relPath })
          .from(agentHostDirectoryFiles)
          .where(
            and(
              eq(agentHostDirectoryFiles.tenantId, tenantId),
              eq(agentHostDirectoryFiles.agentHostId, agentHostId),
              eq(agentHostDirectoryFiles.directoryId, latestDirectory.id),
            ),
          );
        contextHints = classifyContextFiles(files.map((file) => file.relPath));
      }
    }

    let parsedNetworkMetadata: Record<string, unknown> | null = null;
    if (agentHostRow.networkMetadata) {
      try {
        parsedNetworkMetadata = JSON.parse(agentHostRow.networkMetadata) as Record<string, unknown>;
      } catch {
        parsedNetworkMetadata = null;
      }
    }

    return {
      agentHost: {
        id: agentHostRow.id,
        slug: agentHostRow.slug,
        name: agentHostRow.name,
        tenantId: agentHostRow.tenantId,
        lastSeenAt: agentHostRow.lastSeenAt,
        connectedAt: agentHostRow.connectedAt,
        updatedAt: agentHostRow.updatedAt,
        machineProfile: {
          machineName: agentHostRow.machineName,
          machineIp: agentHostRow.machineIp,
          rootInstallDirectory: agentHostRow.rootInstallDirectory,
          workspaceDirectory: agentHostRow.workspaceDirectory,
          gatewayPort: agentHostRow.gatewayPort,
          relayPort: agentHostRow.relayPort,
          tunnelUrl: agentHostRow.tunnelUrl,
          tunnelStatus: agentHostRow.tunnelStatus,
          networkMetadata: parsedNetworkMetadata,
        },
      },
      projects: assignedProjects,
      primaryProject: primaryProject
        ? {
            ...primaryProject,
            directoryPath,
            contextHints,
          }
        : null,
      syncedAt: new Date().toISOString(),
    };
  };

  const hashPath = (value: string): Promise<string> => sha256Hex(value.trim().toLowerCase());

  // Hash → shared key-resolution cache → id must match: a host poll costs no database
  // read (see infrastructure/auth/agentHostKeyLookup). The request context is passed
  // explicitly — its `env` carries the cache bindings.
  const verifyAgentHostApiKey = (c: Context<AgentHostHonoEnv>, id: number, key?: string) =>
    verifyAgentHostKey(c.env, db, id, key);

  /**
   * Extract the agentHost API key from the request.
   * Prefers the Authorization: Bearer header; falls back to the legacy ?key= query
   * parameter so existing agentHosts continue working during the migration window.
   */
  const extractAgentHostKey = (c: Context<AgentHostHonoEnv>): string | undefined =>
    c.req.header('Authorization')?.replace(/^Bearer\s+/i, '') ??
    c.req.query('key');

  /**
   * Extract the source agentHost ID for endpoints that identify the caller.
   * Prefers the X-AgentHost-From header; falls back to the legacy ?from= query param.
   */
  const extractFromId = (c: Context<AgentHostHonoEnv>): number => {
    const raw = c.req.header('X-AgentHost-From') ?? c.req.query('from') ?? '';
    return Number(raw);
  };

  /**
   * Verify an HMAC-SHA256 payload signature sent as X-AgentHost-Signature: sha256=<hex>.
   * Uses the Web Crypto API (available in Cloudflare Workers).
   * Returns true if the signature is absent (backward compat) or matches.
   * Returns false only when a signature is present but invalid.
   */
  const verifyAgentHostSignature = async (
    rawKey: string,
    body: string,
    sigHeader: string | undefined,
  ): Promise<boolean> => {
    if (!sigHeader) return true; // no signature sent — skip verification (backward compat)
    return verifyHmacHex(body, sigHeader, rawKey, 'sha256=');
  };

  // GET /api/agent-hosts/fleet?from=<agentHostId>&key=<apiKey>
  // AgentHost-authenticated endpoint: returns all agentHosts in the same tenant.
  // Used by the agent_host_fleet agent tool for peer discovery without a user JWT.
  // NOTE: registered before /:id routes so "/fleet" is not captured by the param.
  router.get('/fleet', async (c) => {
    const fromId = extractFromId(c);
    const key    = extractAgentHostKey(c);

    if (Number.isNaN(fromId) || fromId <= 0) {
      return c.json({ error: 'from parameter or X-AgentHost-From header (source agentHost id) is required' }, 400);
    }

    const sourceAgentHost = await verifyAgentHostApiKey(c, fromId, key);
    if (!sourceAgentHost) return c.text('Unauthorized', 401);

    const agentHosts = await agentHostService.listAgentHostsForTenant(Number(sourceAgentHost.tenantId));
    const fleet = agentHosts.map((agentHost) => ({
      id:                   agentHost.id,
      name:                 agentHost.name,
      slug:                 agentHost.slug,
      online:               isAgentHostOnline(agentHost),
      connectedAt:          agentHost.connectedAt,
      lastSeenAt:           agentHost.lastSeenAt,
      capabilities:         agentHost.capabilities ?? [],
      declaredCapabilities: agentHost.declaredCapabilities ?? [],
    }));

    return c.json({ fleet });
  });

  // GET /api/agent-hosts/fleet/route?requires=<cap1,cap2>&token=<jwt>
  // P2-3: Capability routing — returns the best-matching online agentHost for the
  // given required capabilities (tenant JWT auth).
  // NOTE: registered before /:id routes so "/fleet/route" is not captured.
  router.get('/fleet/route', authMiddleware, async (c) => {
    const requires = (c.req.query('requires') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const tenantId = (c as unknown as { get: (k: string) => unknown }).get('tenantId') as number;

    const agentHosts = await agentHostService.listAgentHostsForTenant(tenantId);

    const score = (agentHost: (typeof agentHosts)[number]): number => {
      const caps = new Set([
        ...(agentHost.capabilities ?? []),
        ...(agentHost.declaredCapabilities ?? []),
      ]);
      const online = isAgentHostOnline(agentHost) ? 1 : 0;
      const matched = requires.filter((r) => caps.has(r)).length;
      const total = requires.length || 1;
      return online * 0.5 + (matched / total) * 0.5;
    };

    const scored = agentHosts.map((agentHost) => ({ agentHost, score: score(agentHost) })).sort((a, b) => b.score - a.score);

    if (scored.length === 0) return c.json({ error: 'No agentHosts available' }, 404);

    const best = scored[0]!.agentHost;
    return c.json({
      agentHostId: best.id,
      name:   best.name,
      score:  Math.round(score(best) * 100) / 100,
      online: isAgentHostOnline(best),
    });
  });

  // GET /api/agent-hosts – THE tenant host list (canonical for the legacy
  // /api/tenants/:id/agentHosts and /api/projects/:id/agentHosts aliases).
  // Optional query params:
  //  - status=online|offline  (canonical liveness rule, not connectedAt alone)
  //  - projectId=<id>         (only hosts linked to that project)
  // Rows carry capabilities, project links and a capability summary.
  router.get('/', authMiddleware, async (c) => {
    const projectId = Number(c.req.query('projectId'));
    const agentHosts = await listAgentHostDirectory(db, {
      tenantId: c.get('tenantId') as number,
      status: c.req.query('status'),
      projectId: c.req.query('projectId') != null && Number.isFinite(projectId) ? projectId : null,
      env: c.env,
    }, agentHostService);
    return c.json({ agentHosts });
  });

  // POST /api/agent-hosts – register a new BuilderForce Agents instance
  // Returns the plaintext API key once – it is never stored in plaintext.
  router.post('/', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const userId   = c.get('userId') as string;
    const body     = await parseBody(c, RegisterAgentHostBody);
    const name     = body.name?.trim();

    if (!name) {
      return c.json({ error: 'name is required' }, 400);
    }

    const guard = buildPlanLimitsGuard(db, c.env as Env);
    const limitErr = await guard.checkAgentHostLimit(tenantId);
    if (limitErr) return planLimitRefusal(c, limitErr);

    const slug    = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    // BuilderForce Agent key. Legacy already-issued `clk_*` keys still authenticate
    // (see llmRoutes + HashService), but new agents are minted as `bfa_*`.
    const rawKey  = generateApiKey('bfa');
    const keyHash = await hashSecret(rawKey);
    const machineProfile = normalizeMachineProfile(body.machineProfile);

    const [inserted] = await db
      .insert(agentHosts)
      .values({
        tenantId,
        name,
        slug,
        apiKeyHash:   keyHash,
        registeredBy: userId,
        ...(machineProfile?.machineName ? { machineName: machineProfile.machineName } : {}),
        ...(machineProfile?.machineIp ? { machineIp: machineProfile.machineIp } : {}),
        ...(machineProfile?.rootInstallDirectory ? { rootInstallDirectory: machineProfile.rootInstallDirectory } : {}),
        ...(machineProfile?.workspaceDirectory ? { workspaceDirectory: machineProfile.workspaceDirectory } : {}),
        ...(machineProfile?.gatewayPort != null ? { gatewayPort: machineProfile.gatewayPort } : {}),
        ...(machineProfile?.relayPort != null ? { relayPort: machineProfile.relayPort } : {}),
        ...(machineProfile?.tunnelUrl ? { tunnelUrl: machineProfile.tunnelUrl } : {}),
        ...(machineProfile?.tunnelStatus ? { tunnelStatus: machineProfile.tunnelStatus } : {}),
        ...(machineProfile?.networkMetadata ? { networkMetadata: JSON.stringify(machineProfile.networkMetadata) } : {}),
      })
      .returning({
        id:        agentHosts.id,
        name:      agentHosts.name,
        slug:      agentHosts.slug,
        status:    agentHosts.status,
        createdAt: agentHosts.createdAt,
      });

    if (!inserted) {
      throw new InternalError('Failed to register agentHost');
    }
    // The plan-limit check above reads a cached count; a new row must re-count.
    await bumpTenantAgentHostCount(c.env, tenantId);
    await invalidateAgentHostDirectory(c.env, tenantId);

    // The default host takes the workspace's work that names no host, so choosing it is a manager's
    // act, as `PUT /tenants/:id/default-agentHost` requires. Anyone else's host is only registered.
    if (isManager(c)) {
      await db
        .update(tenants)
        .set({
          defaultAgentHostId: inserted.id,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(tenants.id, tenantId),
            isNull(tenants.defaultAgentHostId),
          ),
        );
      await invalidateTenantPlan(c.env, tenantId);
    }

    return c.json({
      agentHost:   inserted,
      apiKey: rawKey,
      note:   'Save this API key — it will not be shown again. Paste it into your BuilderForce Agents config.',
    }, 201);
  });

  // DELETE /api/agent-hosts/:id – deactivate / remove a agentHost
  router.delete('/:id', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const id       = Number(c.req.param('id'));
    const [deleted] = await db
      .delete(agentHosts)
      .where(and(eq(agentHosts.id, id), eq(agentHosts.tenantId, tenantId)))
      .returning({ apiKeyHash: agentHosts.apiKeyHash });
    // Cache lives 365 days; explicit invalidation is what makes deletion take effect.
    // (Raw delete — not routed through the repo/service, so it invalidates here.)
    if (deleted) {
      await invalidateAgentHostKeyCache(c.env, deleted.apiKeyHash);
      await bumpTenantAgentHostCount(c.env, tenantId);
      await invalidateAgentHostDirectory(c.env, tenantId);
      await invalidateOnlineAgentHost(c.env, tenantId);
      // Its telemetry lives on the run-telemetry database, beyond the FK cascade.
      await cascadeAgentHostDelete(db, tenantId, id);
    }
    return c.body(null, 204);
  });

  // PATCH /api/agent-hosts/:id/status – lifecycle status transition (manager+)
  router.patch('/:id/status', authMiddleware, requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));
    const body = await parseBody(c, AgentHostStatusBody);

    if (!body.status || !['active', 'inactive', 'suspended'].includes(body.status)) {
      return c.json({ error: 'status must be one of: active, inactive, suspended' }, 400);
    }

    // setStatus self-invalidates the long-TTL clk_* auth cache at the mutation,
    // so the deactivated key stops working immediately without a route-level call.
    const updated = await agentHostService.setStatus(agentHostId, tenantId, body.status, c.env);
    if (!updated) return c.json({ error: 'AgentHost not found' }, 404);

    // Non-active agentHosts should not appear as connected — including to the cached
    // egress-host lookup, which would otherwise keep routing to a host just suspended.
    if (body.status !== 'active') {
      await db
        .update(agentHosts)
        .set({ connected: false, connectedAt: null })
        .where(and(eq(agentHosts.id, agentHostId), eq(agentHosts.tenantId, tenantId)));
      await invalidateOnlineAgentHost(c.env, tenantId);
    }
    await invalidateAgentHostDirectory(c.env, tenantId);

    return c.json({
      agentHost: {
        id: updated.id,
        tenantId: updated.tenantId,
        name: updated.name,
        slug: updated.slug,
        status: body.status,
        connectedAt: body.status === 'active' ? updated.connectedAt : null,
        lastSeenAt: updated.lastSeenAt,
        createdAt: updated.createdAt,
      },
    });
  });

  // PATCH /api/agent-hosts/:id/limits – set per-agentHost token budget (manager+)
  // Allows managers to cap individual AgentHost token spend per day.
  // Set tokenDailyLimit to null to remove the per-agentHost cap (plan-level limit applies).
  router.patch('/:id/limits', authMiddleware, requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));
    const body = await parseBody(c, AgentHostLimitsBody);

    const limit = body.tokenDailyLimit === undefined ? undefined : body.tokenDailyLimit;
    if (limit !== null && limit !== undefined && (typeof limit !== 'number' || limit < 0 || !Number.isInteger(limit))) {
      return c.json({ error: 'tokenDailyLimit must be a non-negative integer or null' }, 400);
    }

    const [updated] = await db
      .update(agentHosts)
      .set({
        tokenDailyLimit: limit === undefined ? undefined : limit,
        updatedAt: new Date(),
      })
      .where(and(eq(agentHosts.id, agentHostId), eq(agentHosts.tenantId, tenantId)))
      .returning({
        id:              agentHosts.id,
        tokenDailyLimit: agentHosts.tokenDailyLimit,
        apiKeyHash:      agentHosts.apiKeyHash,
      });

    if (!updated) return c.json({ error: 'AgentHost not found' }, 404);

    // tokenDailyLimit is part of the cached value — invalidate so the new cap
    // takes effect on the very next request rather than waiting for TTL.
    // (Raw update — not routed through the repo/service, so it invalidates here.)
    await invalidateAgentHostKeyCache(c.env, updated.apiKeyHash);

    return c.json({ agentHostId: updated.id, tokenDailyLimit: updated.tokenDailyLimit });
  });

  // GET /api/agent-hosts/:id/projects – list projects associated with this agentHost
  router.get('/:id/projects', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const id = Number(c.req.param('id'));

    const rows = await db
      .select({
        id: projects.id,
        key: projects.key,
        name: projects.name,
        description: projects.description,
        status: projects.status,
        createdAt: projects.createdAt,
      })
      .from(agentHostProjects)
      .innerJoin(projects, eq(projects.id, agentHostProjects.projectId))
      .where(
        and(
          eq(agentHostProjects.tenantId, tenantId),
          eq(agentHostProjects.agentHostId, id),
        ),
      );

    return c.json({ projects: rows });
  });

  // GET /api/agent-hosts/:id/nodes – list paired nodes for a agentHost
  // Current implementation models one primary node (the agentHost instance itself).
  router.get('/:id/nodes', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));

    const [agentHost] = await db
      .select({
        id: agentHosts.id,
        name: agentHosts.name,
        connected: agentHosts.connected,
        connectedAt: agentHosts.connectedAt,
        lastSeenAt: agentHosts.lastSeenAt,
      })
      .from(agentHosts)
      .where(
        and(
          eq(agentHosts.id, agentHostId),
          eq(agentHosts.tenantId, tenantId),
        ),
      );

    if (!agentHost) return c.json([], 200);

    return c.json([
      {
        id: String(agentHost.id),
        name: agentHost.name,
        capabilities: ['chat', 'tasks', 'relay'],
        connectedAt: agentHost.connectedAt,
        lastSeenAt: agentHost.lastSeenAt,
        status: isAgentHostOnline(agentHost) ? 'connected' : 'disconnected',
      },
    ]);
  });

  // DELETE /api/agent-hosts/:id/nodes/:nodeId – unpair a node
  // For now, unpairing primary node marks agentHost as inactive/disconnected.
  router.delete('/:id/nodes/:nodeId', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));
    const nodeId = Number(c.req.param('nodeId'));

    if (Number.isNaN(agentHostId) || Number.isNaN(nodeId) || agentHostId !== nodeId) {
      return c.json({ error: 'Node not found' }, 404);
    }

    // deactivate() self-invalidates the long-TTL clk_* auth cache at the mutation.
    await agentHostService.deactivate(agentHostId, tenantId, c.env);
    await db
      .update(agentHosts)
      .set({
        connected: false,
        connectedAt: null,
      })
      .where(
        and(
          eq(agentHosts.id, agentHostId),
          eq(agentHosts.tenantId, tenantId),
        ),
      );
    await invalidateAgentHostDirectory(c.env, tenantId);

    return c.body(null, 204);
  });

  // PUT /api/agent-hosts/:id/projects/:projectId – associate project with agentHost
  router.put('/:id/projects/:projectId', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));
    const projectId = Number(c.req.param('projectId'));

    const project = await loadProjectInTenant(db, tenantId, projectId, { id: projects.id });
    if (!project) return c.json({ error: 'Project not found in tenant' }, 404);

    await db
      .insert(agentHostProjects)
      .values({ tenantId, agentHostId, projectId, role: 'default' })
      .onConflictDoUpdate({
        target: [agentHostProjects.tenantId, agentHostProjects.agentHostId, agentHostProjects.projectId],
        set: { updatedAt: new Date() },
      });
    await invalidateAgentHostDirectory(c.env, tenantId);

    const assignmentContext = await buildAssignmentContext(agentHostId, tenantId, projectId);
    return c.json({ ok: true, assignmentContext });
  });

  // GET /api/agent-hosts/:id/assignment-context – agentHost-authenticated assignment and context handshake payload
  router.get('/:id/assignment-context', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key = extractAgentHostKey(c);
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const assignmentContext = await buildAssignmentContext(agentHostId, Number(agentHost.tenantId));
    if (!assignmentContext) {
      return c.json({ error: 'AgentHost not found' }, 404);
    }

    return c.json(assignmentContext);
  });

  // DELETE /api/agent-hosts/:id/projects/:projectId – unassociate project from agentHost
  router.delete('/:id/projects/:projectId', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));
    const projectId = Number(c.req.param('projectId'));

    await db
      .delete(agentHostProjects)
      .where(
        and(
          eq(agentHostProjects.tenantId, tenantId),
          eq(agentHostProjects.agentHostId, agentHostId),
          eq(agentHostProjects.projectId, projectId),
        ),
      );
    await invalidateAgentHostDirectory(c.env, tenantId);

    return c.body(null, 204);
  });

  // GET /api/agent-hosts/:id/directories – list synced directory manifest entries
  router.get('/:id/directories', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));

    const rows = await db
      .select({
        id: agentHostDirectories.id,
        projectId: agentHostDirectories.projectId,
        absPath: agentHostDirectories.absPath,
        status: agentHostDirectories.status,
        errorMessage: agentHostDirectories.errorMessage,
        metadata: agentHostDirectories.metadata,
        lastSeenAt: agentHostDirectories.lastSeenAt,
        lastSyncedAt: agentHostDirectories.lastSyncedAt,
        updatedAt: agentHostDirectories.updatedAt,
      })
      .from(agentHostDirectories)
      .where(
        and(
          eq(agentHostDirectories.tenantId, tenantId),
          eq(agentHostDirectories.agentHostId, agentHostId),
        ),
      );

    return c.json({ directories: rows });
  });

  // GET /api/agent-hosts/:id/directories/:directoryId/files – list synced files
  router.get('/:id/directories/:directoryId/files', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));
    const directoryId = Number(c.req.param('directoryId'));

    const files = await db
      .select({
        relPath: agentHostDirectoryFiles.relPath,
        contentHash: agentHostDirectoryFiles.contentHash,
        sizeBytes: agentHostDirectoryFiles.sizeBytes,
        updatedAt: agentHostDirectoryFiles.updatedAt,
      })
      .from(agentHostDirectoryFiles)
      .where(
        and(
          eq(agentHostDirectoryFiles.tenantId, tenantId),
          eq(agentHostDirectoryFiles.agentHostId, agentHostId),
          eq(agentHostDirectoryFiles.directoryId, directoryId),
        ),
      );

    return c.json({ files });
  });

  // GET /api/agent-hosts/:id/directories/:directoryId/files/content?path=...
  router.get('/:id/directories/:directoryId/files/content', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));
    const directoryId = Number(c.req.param('directoryId'));
    const relPath = c.req.query('path')?.trim();
    if (!relPath) return c.json({ error: 'path is required' }, 400);

    const [file] = await db
      .select({
        relPath: agentHostDirectoryFiles.relPath,
        content: agentHostDirectoryFiles.content,
        contentHash: agentHostDirectoryFiles.contentHash,
        updatedAt: agentHostDirectoryFiles.updatedAt,
      })
      .from(agentHostDirectoryFiles)
      .where(
        and(
          eq(agentHostDirectoryFiles.tenantId, tenantId),
          eq(agentHostDirectoryFiles.agentHostId, agentHostId),
          eq(agentHostDirectoryFiles.directoryId, directoryId),
          eq(agentHostDirectoryFiles.relPath, relPath),
        ),
      );

    if (!file) return c.json({ error: 'File not found' }, 404);
    return c.json(file);
  });

  // PUT /api/agent-hosts/:id/directories/sync – startup/full/delta sync from local gateway
  // Authentication: API key via ?key= query param.
  router.put('/:id/directories/sync', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key = extractAgentHostKey(c);
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const body = await parseBody(c, DirectorySyncBody);

    const absPath = body.absPath?.trim();
    if (!absPath) return c.json({ error: 'absPath is required' }, 400);

    if (body.projectId != null) {
      const project = await loadProjectInTenant(db, agentHost.tenantId, body.projectId, { id: projects.id });

      if (!project) {
        return c.json({ error: 'project not found in tenant' }, 404);
      }

      const [projectMapping] = await db
        .select({ agentHostId: agentHostProjects.agentHostId })
        .from(agentHostProjects)
        .where(and(
          eq(agentHostProjects.tenantId, agentHost.tenantId),
          eq(agentHostProjects.agentHostId, agentHostId),
          eq(agentHostProjects.projectId, body.projectId),
        ))
        .limit(1);

      if (!projectMapping) {
        const [tenant] = await db
          .select({ defaultAgentHostId: tenants.defaultAgentHostId })
          .from(tenants)
          .where(eq(tenants.id, agentHost.tenantId))
          .limit(1);

        if (tenant?.defaultAgentHostId !== agentHostId) {
          return c.json({
            ok: true,
            skipped: true,
            reason: 'project_wip_no_project_or_default_agent_host_assignment',
          }, 202);
        }
      }
    }

    const pathHash = await hashPath(absPath);
    const [directory] = await db
      .insert(agentHostDirectories)
      .values({
        tenantId: agentHost.tenantId,
        agentHostId,
        projectId: body.projectId ?? null,
        absPath,
        pathHash,
        status: body.status ?? 'pending',
        metadata: body.metadata ? JSON.stringify(body.metadata) : null,
        errorMessage: body.errorMessage ?? null,
        lastSeenAt: new Date(),
        lastSyncedAt: body.status === 'synced' ? new Date() : null,
      })
      .onConflictDoUpdate({
        target: [agentHostDirectories.tenantId, agentHostDirectories.agentHostId, agentHostDirectories.pathHash],
        set: {
          projectId: body.projectId ?? null,
          absPath,
          status: body.status ?? 'pending',
          metadata: body.metadata ? JSON.stringify(body.metadata) : null,
          errorMessage: body.errorMessage ?? null,
          lastSeenAt: new Date(),
          lastSyncedAt: body.status === 'synced' ? new Date() : agentHostDirectories.lastSyncedAt,
          updatedAt: new Date(),
        },
      })
      .returning({ id: agentHostDirectories.id });

    if (!directory) {
      throw new InternalError('Unable to persist directory manifest entry');
    }

    if (body.files?.length) {
      const fileRows = body.files
        .filter((file): file is typeof file & { relPath: string } => !!file.relPath?.trim())
        .map((file) => ({
          tenantId: agentHost.tenantId,
          agentHostId,
          directoryId: directory.id,
          relPath: file.relPath,
          contentHash: file.contentHash ?? '',
          sizeBytes: file.sizeBytes ?? (file.content ? file.content.length : 0),
          content: file.content ?? null,
          updatedAt: new Date(),
        }));

      // ONE multi-row upsert for the manifest, not one round trip per file.
      if (fileRows.length) {
        await db
          .insert(agentHostDirectoryFiles)
          .values(fileRows)
          .onConflictDoUpdate({
            target: [agentHostDirectoryFiles.directoryId, agentHostDirectoryFiles.relPath],
            set: {
              contentHash: excluded(agentHostDirectoryFiles.contentHash),
              sizeBytes: excluded(agentHostDirectoryFiles.sizeBytes),
              content: excluded(agentHostDirectoryFiles.content),
              updatedAt: excluded(agentHostDirectoryFiles.updatedAt),
            },
          });
      }
    }

    // Record sync history entry
    const triggeredBy = (body.metadata as Record<string, string> | undefined)?.triggeredBy ?? 'startup';
    const fileCount = body.files?.length ?? 0;
    const bytesTotal = body.files?.reduce((sum, f) => sum + (f.sizeBytes ?? (f.content?.length ?? 0)), 0) ?? 0;
    await db.insert(agentHostSyncHistory).values({
      tenantId: agentHost.tenantId,
      agentHostId,
      directoryId: directory.id,
      triggeredBy,
      fileCount,
      bytesTotal,
      status: 'success',
    });

    return c.json({ ok: true, directoryId: directory.id });
  });

  // GET /api/agent-hosts/:id/sync-history – recent sync history (JWT auth)
  router.get('/:id/sync-history', authMiddleware, async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const tenantId = (c as unknown as { get: (k: string) => unknown }).get('tenantId') as number;

    const rows = await db
      .select({
        id:          agentHostSyncHistory.id,
        triggeredBy: agentHostSyncHistory.triggeredBy,
        fileCount:   agentHostSyncHistory.fileCount,
        bytesTotal:  agentHostSyncHistory.bytesTotal,
        status:      agentHostSyncHistory.status,
        errorMsg:    agentHostSyncHistory.errorMsg,
        createdAt:   agentHostSyncHistory.createdAt,
      })
      .from(agentHostSyncHistory)
      .where(and(
        eq(agentHostSyncHistory.agentHostId, agentHostId),
        eq(agentHostSyncHistory.tenantId, tenantId),
      ))
      .orderBy(desc(agentHostSyncHistory.createdAt))
      .limit(20);

    return c.json({ history: rows });
  });

  // GET /api/agent-hosts/:id/executions – history of executions run by this agentHost
  router.get('/:id/executions', authMiddleware, async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const tenantId = c.get('tenantId') as number;
    const limit = limitParam(c.req.query('limit'), 50, 200);

    // Ensure the agentHost belongs to this tenant
    const agentHost = await agentHostService.getAgentHostForTenant(agentHostId, tenantId);
    if (!agentHost) return c.json({ error: 'AgentHost not found' }, 404);

    const rows = await db
      .select({
        id:          executions.id,
        taskId:      executions.taskId,
        agentId:     executions.agentId,
        agentHostId:      executions.agentHostId,
        tenantId:    executions.tenantId,
        submittedBy: executions.submittedBy,
        sessionId:   executions.sessionId,
        status:      executions.status,
        payload:     executions.payload,
        result:      executions.result,
        errorMessage: executions.errorMessage,
        startedAt:   executions.startedAt,
        completedAt: executions.completedAt,
        createdAt:   executions.createdAt,
        updatedAt:   executions.updatedAt,
      })
      .from(executions)
      .where(and(eq(executions.agentHostId, agentHostId), eq(executions.tenantId, tenantId)))
      .orderBy(desc(executions.createdAt))
      .limit(limit);

    return c.json({ agentHostId, executions: rows });
  });

  // GET /api/agent-hosts/:id/skills – merged skill assignments (tenant + agentHost)
  // Accepts agentHost API key (Bearer or ?key=) OR tenant JWT.
  router.get('/:id/skills', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    let tenantId: number;

    const agentHostFromKey = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (agentHostFromKey) {
      tenantId = agentHostFromKey.tenantId;
    } else {
      await authMiddleware(c as unknown as Parameters<typeof authMiddleware>[0], async () => {});
      const tid = (c as unknown as { get: (k: string) => unknown }).get('tenantId');
      if (!tid) return c.text('Unauthorized', 401);
      tenantId = tid as number;
    }

    // Ensure agentHost belongs to this tenant
    const agentHost = await agentHostService.getAgentHostForTenant(agentHostId, tenantId);
    if (!agentHost) return c.json({ error: 'AgentHost not found' }, 404);

    const skills = (await effectiveSkillsForHost(db, tenantId, agentHostId)).map((row) => ({
      skill_id: row.skillSlug,
      name: row.skillName ?? row.skillSlug,
      description: row.skillDesc ?? null,
      metadata: {
        iconUrl: row.skillIcon ?? null,
        version: row.skillVer ?? null,
        source: row.source,
      },
    }));

    return c.json({ agentHostId, skills });
  });

  // GET /api/agent-hosts/:id/sessions – list chat sessions for this agentHost
  router.get('/:id/sessions', authMiddleware, async (c) => {
    const agentHostId  = Number(c.req.param('id'));
    const tenantId = c.get('tenantId') as number;
    const limit = limitParam(c.req.query('limit'), 50, 100);

    const rows = await db
      .select({
        id:         chatSessions.id,
        sessionKey: chatSessions.sessionKey,
        startedAt:  chatSessions.startedAt,
        endedAt:    chatSessions.endedAt,
        msgCount:   chatSessions.msgCount,
        lastMsgAt:  chatSessions.lastMsgAt,
      })
      .from(chatSessions)
      .where(and(
        eq(chatSessions.agentHostId, agentHostId),
        eq(chatSessions.tenantId, tenantId),
      ))
      .orderBy(desc(chatSessions.lastMsgAt))
      .limit(limit);

    return c.json({ sessions: rows });
  });

  // GET /api/agent-hosts/:id/cron – list cron jobs for this agentHost
  // Accepts agentHost API key (Bearer or ?key=) OR tenant JWT.
  router.get('/:id/cron', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    let tenantId: number;

    const agentHostFromKey = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (agentHostFromKey) {
      tenantId = agentHostFromKey.tenantId;
    } else {
      await authMiddleware(c as unknown as Parameters<typeof authMiddleware>[0], async () => {});
      const tid = (c as unknown as { get: (k: string) => unknown }).get('tenantId');
      if (!tid) return c.text('Unauthorized', 401);
      tenantId = tid as number;
    }

    const projectIdParam = c.req.query('projectId');
    // projectAgentId: a numeric id → that attached agent's schedules; 'none' →
    // project-wide schedules only (NULL); absent → no agent filter (all).
    const projectAgentIdParam = c.req.query('projectAgentId');

    const conditions = [eq(cronJobs.tenantId, tenantId), eq(cronJobs.agentHostId, agentHostId)];
    if (projectIdParam) conditions.push(eq(cronJobs.projectId, Number(projectIdParam)));
    if (projectAgentIdParam === 'none') conditions.push(isNull(cronJobs.projectAgentId));
    else if (projectAgentIdParam) conditions.push(eq(cronJobs.projectAgentId, Number(projectAgentIdParam)));

    const rows = await cachedHostCronJobs(
      c.env,
      { tenantId, agentHostId, projectId: projectIdParam, projectAgentId: projectAgentIdParam },
      () => db
        .select()
        .from(cronJobs)
        .where(and(...conditions))
        .orderBy(desc(cronJobs.createdAt)).limit(LIST_ROW_CAP),
    );
    return c.json({ jobs: rows });
  });

  // POST /api/agent-hosts/:id/cron – create a cron job
  router.post('/:id/cron', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId   = Number(c.req.param('id'));
    const body = await parseBody(c, CreateCronJobBody);
    const name = body.name?.trim();
    const schedule = body.schedule?.trim();
    if (!name || !schedule) {
      return c.json({ error: 'name and schedule are required' }, 400);
    }
    // RECONCILE THE THREE "assign an agent" NOTIONS before persisting. The executing
    // HOST, the project ATTACHMENT and the per-agent `project_agent_id` were independent
    // columns nothing cross-checked, so a schedule could name an agent attached to a
    // different project, or a host that cannot reach the project at all, and save
    // cleanly — surfacing later as a schedule that ran as nobody, with nothing pointing
    // at the configuration that caused it. See `agentHost/scheduledAgentBinding.ts`.
    const binding = await resolveScheduledAgentBinding(db, {
      tenantId,
      agentHostId,
      projectId: body.projectId ?? null,
      projectAgentId: body.projectAgentId ?? null,
    });
    if (!binding.ok) return c.json({ error: binding.detail, problem: binding.problem }, 400);

    const insertData = {
      tenantId,
      agentHostId,
      name,
      schedule,
      taskId: body.taskId ?? null,
      projectId: body.projectId ?? null,
      projectAgentId: binding.projectAgentId,
      enabled: body.enabled ?? true,
      ...(body.id ? { id: body.id } : {}),
    };

    const [inserted] = await db.insert(cronJobs).values(insertData).returning();
    await invalidateHostCronJobs(c.env, agentHostId);
    return c.json(inserted, 201);
  });

  // PATCH /api/agent-hosts/:id/cron/:jobId – update a cron job
  // Accepts agentHost API key (Bearer or ?key=) OR tenant JWT so the cron poller
  // can patch lastRunAt / lastStatus after each job fires.
  router.patch('/:id/cron/:jobId', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    let tenantId: number;

    const agentHostFromKey = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (agentHostFromKey) {
      tenantId = agentHostFromKey.tenantId;
    } else {
      await authMiddleware(c as unknown as Parameters<typeof authMiddleware>[0], async () => {});
      const tid = (c as unknown as { get: (k: string) => unknown }).get('tenantId');
      if (!tid) return c.text('Unauthorized', 401);
      tenantId = tid as number;
    }
    const jobId    = c.req.param('jobId');
    const body = await parseBody(c, UpdateCronJobBody);

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (body.name != null)       updates.name = body.name.trim();
    if (body.schedule != null)   updates.schedule = body.schedule.trim();
    if (body.taskId !== undefined)   updates.taskId = body.taskId;
    if (body.projectId !== undefined) updates.projectId = body.projectId;
    if (body.enabled !== undefined) updates.enabled = body.enabled;
    // RE-RECONCILE whenever this patch touches either half of the pairing. Editing the
    // project alone used to be enough to orphan an already-set `project_agent_id` — the
    // agent stayed pinned to a project the schedule no longer belonged to. The current
    // row supplies whichever half the body omits, so a partial patch is still judged
    // against the whole triple. `lastRunAt`/`lastStatus` patches (the poller's own
    // callback) touch neither and skip this entirely.
    if (body.projectId !== undefined || body.projectAgentId !== undefined) {
      const [current] = await db
        .select({ projectId: cronJobs.projectId, projectAgentId: cronJobs.projectAgentId })
        .from(cronJobs)
        .where(and(eq(cronJobs.id, jobId), eq(cronJobs.tenantId, tenantId), eq(cronJobs.agentHostId, agentHostId)))
        .limit(1);
      if (!current) return c.json({ error: 'Not found' }, 404);
      const binding = await resolveScheduledAgentBinding(db, {
        tenantId,
        agentHostId,
        projectId: body.projectId !== undefined ? body.projectId ?? null : current.projectId,
        projectAgentId: body.projectAgentId !== undefined ? body.projectAgentId ?? null : current.projectAgentId,
      });
      if (!binding.ok) return c.json({ error: binding.detail, problem: binding.problem }, 400);
      updates.projectAgentId = binding.projectAgentId;
    }
    if (body.lastRunAt != null)  updates.lastRunAt = new Date(body.lastRunAt);
    if (body.nextRunAt != null)  updates.nextRunAt = new Date(body.nextRunAt);
    if (body.lastStatus != null) updates.lastStatus = body.lastStatus;

    const [updated] = await db
      .update(cronJobs)
      .set(updates)
      .where(and(eq(cronJobs.id, jobId), eq(cronJobs.tenantId, tenantId), eq(cronJobs.agentHostId, agentHostId)))
      .returning();
    if (!updated) return c.json({ error: 'Not found' }, 404);
    await invalidateHostCronJobs(c.env, agentHostId);
    return c.json(updated);
  });

  // DELETE /api/agent-hosts/:id/cron/:jobId – delete a cron job
  router.delete('/:id/cron/:jobId', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const agentHostId   = Number(c.req.param('id'));
    const jobId    = c.req.param('jobId');
    await db.delete(cronJobs).where(and(eq(cronJobs.id, jobId), eq(cronJobs.tenantId, tenantId), eq(cronJobs.agentHostId, agentHostId)));
    await invalidateHostCronJobs(c.env, agentHostId);
    return c.body(null, 204);
  });

  // ---- CHANNELS: where this host speaks -----------------------------------
  // Backed by `agent_host_channels` (migration 0943). This used to answer a
  // hardcoded `{ channels: [] }` while the panel shipped a full CRUD surface
  // against it, so the list was permanently empty and the writes 404'd.
  //
  // A channel's config is a SECRET (a bot token, a webhook URL). It is sealed by
  // the application port and never projected back — the read model says only
  // whether one is present.
  router.get('/:id/channels', authMiddleware, async (c) => {
    const channels = await listChannels(
      db, c.env as Env, c.get('tenantId') as number, Number(c.req.param('id')),
    );
    return c.json({ channels });
  });

  router.post('/:id/channels', authMiddleware, async (c) => {
    const body = await parseBody(c, CreateChannelBody).catch(nullWhenNoJsonObject);
    if (!body) return c.json({ error: 'A JSON body is required' }, 400);
    const channel = await createChannel(
      db, c.env as Env, c.get('tenantId') as number, Number(c.req.param('id')), body,
      (c.get('segmentId') as string | undefined) ?? null,
    );
    return c.json(channel, 201);
  });

  router.patch('/:id/channels/:channelId', authMiddleware, async (c) => {
    const body = await parseBody(c, UpdateChannelBody).catch(nullWhenNoJsonObject);
    if (!body) return c.json({ error: 'A JSON body is required' }, 400);
    const channel = await updateChannel(
      db, c.env as Env, c.get('tenantId') as number,
      Number(c.req.param('id')), c.req.param('channelId'), body,
    );
    return c.json(channel);
  });

  router.delete('/:id/channels/:channelId', authMiddleware, async (c) => {
    await deleteChannel(
      db, c.env as Env, c.get('tenantId') as number,
      Number(c.req.param('id')), c.req.param('channelId'),
    );
    return c.body(null, 204);
  });

  // -------------------------------------------------------------------------
  // PATCH /api/agent-hosts/:id/capabilities – update declared capabilities (SPA)
  // P2-3: Allows portal users to configure desired capabilities per agentHost.
  // -------------------------------------------------------------------------
  router.patch('/:id/capabilities', authMiddleware, async (c) => {
    const tenantId = (c as unknown as { get: (k: string) => unknown }).get('tenantId') as number;
    const agentHostId = Number(c.req.param('id'));

    const body = await parseBody(c, DeclaredCapabilitiesBody);
    if (!Array.isArray(body.declaredCapabilities)) {
      return c.json({ error: 'declaredCapabilities must be an array' }, 400);
    }

    const caps = body.declaredCapabilities.filter((v) => typeof v === 'string');
    await db
      .update(agentHosts)
      .set({ declaredCapabilities: JSON.stringify(caps) })
      .where(and(eq(agentHosts.id, agentHostId), eq(agentHosts.tenantId, tenantId)));
    await invalidateAgentHostDirectory(c.env, tenantId);

    return c.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // PATCH /api/agent-hosts/:id/heartbeat – agentHost keepalive and capability report
  // Called periodically by the runtime's RelayHeartbeat via HTTP alongside the WS.
  // Authentication: API key via ?key= query param (same as upstream WS).
  // Never writes liveness (the relay DO owns presence, see agentHostPresence): the row is
  // written only when the reported capabilities / machine profile changed.
  // -------------------------------------------------------------------------
  router.patch('/:id/heartbeat', async (c) => {
    const id  = Number(c.req.param('id'));
    const key = extractAgentHostKey(c);

    const agentHost = await verifyAgentHostApiKey(c, id, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    // Accept optional capabilities array from request body. The body is OPTIONAL: an
    // absent/unparseable one is still a keepalive (logged, never refused). Both fields
    // are type-guarded below, so no field-level shape can fail.
    const body = await parseBody(c, HeartbeatBody).catch((error: unknown) => {
      if (!isRootBodyIssue(error)) throw error;
      reportCaughtError(error, { source: "presentation/routes/agentHostRoutes.ts", operation: "createAgentHostRoutes", level: 'warning', context: { logMessage: '[agent-host] optional request body could not be parsed', details: {
        agentHostId: id,
        error: `${error.name}: ${error.message}`,
      } } });
      return HeartbeatBody.parse({});
    });
    let capabilitiesJson: string | undefined;
    if (Array.isArray(body.capabilities)) {
      const caps = body.capabilities.filter((v) => typeof v === 'string');
      capabilitiesJson = JSON.stringify(caps);
    }
    const machineProfile = normalizeMachineProfile(body.machineProfile);

    const fingerprint = heartbeatPayloadFingerprint(capabilitiesJson, machineProfile);
    // Liveness is the relay DO's (recordHostPresence, once per attach/detach): a beat NEVER
    // writes `last_seen_at`. It writes only a payload that differs from what was last stored,
    // decided from the cached last-write record, so a routine beat costs no read and no write.
    const lastState = await readHeartbeatState(c.env, id);
    if (!heartbeatPayloadChanged(lastState, fingerprint)) {
      return c.json({ ok: true });
    }

    await db
      .update(agentHosts)
      .set({
        ...(capabilitiesJson !== undefined ? { capabilities: capabilitiesJson } : {}),
        ...(machineProfile?.machineName ? { machineName: machineProfile.machineName } : {}),
        ...(machineProfile?.machineIp ? { machineIp: machineProfile.machineIp } : {}),
        ...(machineProfile?.rootInstallDirectory ? { rootInstallDirectory: machineProfile.rootInstallDirectory } : {}),
        ...(machineProfile?.workspaceDirectory ? { workspaceDirectory: machineProfile.workspaceDirectory } : {}),
        ...(machineProfile?.gatewayPort != null ? { gatewayPort: machineProfile.gatewayPort } : {}),
        ...(machineProfile?.relayPort != null ? { relayPort: machineProfile.relayPort } : {}),
        ...(machineProfile?.tunnelUrl ? { tunnelUrl: machineProfile.tunnelUrl } : {}),
        ...(machineProfile?.tunnelStatus ? { tunnelStatus: machineProfile.tunnelStatus } : {}),
        ...(machineProfile?.networkMetadata ? { networkMetadata: JSON.stringify(machineProfile.networkMetadata) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(agentHosts.id, id));
    await rememberHeartbeatWrite(c.env, id, fingerprint, lastState);
    // New capabilities / profile are what the cached directory lists.
    await invalidateAgentHostDirectory(c.env, Number(agentHost.tenantId));

    return c.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/status – connection status (tenant JWT; scoped to the caller's tenant)
  // -------------------------------------------------------------------------
  router.get('/:id/status', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const id = Number(c.req.param('id'));
    const [row] = await db
      .select({ connected: agentHosts.connected, connectedAt: agentHosts.connectedAt, lastSeenAt: agentHosts.lastSeenAt })
      .from(agentHosts)
      .where(and(eq(agentHosts.id, id), eq(agentHosts.tenantId, tenantId)));
    if (!row) return c.json({ error: 'not found' }, 404);
    return c.json({ connected: isAgentHostOnline(row), connectedAt: row.connectedAt });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/ws – browser client connects to agentHost relay
  // Requires tenant JWT (passed via ?token= since WS upgrades can't set headers
  // in all browsers)
  // -------------------------------------------------------------------------
  router.get('/:id/ws', async (c) => {
    const id  = Number(c.req.param('id'));
    const env = c.env;

    if (!env.AGENT_HOST_RELAY) return c.text('AGENT_HOST_RELAY binding not configured', 503);

    // The browser connects via WebSocket and cannot reliably set Authorization headers,
    // so we accept the JWT via ?token= as used by the UI.
    const token = c.req.header('Authorization')?.startsWith('Bearer ')
      ? c.req.header('Authorization')?.slice(7)
      : c.req.query('token');
    if (!token) return c.text('Unauthorized', 401);

    // Verify tenant JWT and ensure it matches the agentHost's tenant.
    let payload;
    try {
      payload = await verifyJwt(token, c.env.JWT_SECRET);
    } catch {
      return c.text('Unauthorized', 401);
    }

    const [agentHost] = await db
      .select({ id: agentHosts.id, tenantId: agentHosts.tenantId })
      .from(agentHosts)
      .where(eq(agentHosts.id, id));
    if (!agentHost) return c.text('Not found', 404);
    if (payload.tid !== agentHost.tenantId) return c.text('Unauthorized', 401);

    const stub = env.AGENT_HOST_RELAY.get(env.AGENT_HOST_RELAY.idFromName(String(id)));
    const url  = new URL(c.req.url);
    url.searchParams.set('role', 'client');
    return stub.fetch(new Request(url.toString(), c.req.raw));
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/upstream – BuilderForce Agents instance connects (API key auth)
  // Accepts Authorization: Bearer <key> header (preferred) or legacy ?key= param.
  // -------------------------------------------------------------------------
  router.get('/:id/upstream', async (c) => {
    const id  = Number(c.req.param('id'));
    const env = c.env;
    const key = extractAgentHostKey(c);

    if (!env.AGENT_HOST_RELAY) return c.text('AGENT_HOST_RELAY binding not configured', 503);
    if (!key) return c.text('Unauthorized', 401);

    const agentHost = await verifyAgentHostApiKey(c, id, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    // Presence is the relay DO's: it holds this socket, so it reports the attach and the
    // detach itself (`POST /:id/presence`, one write each). Nothing is stamped here.
    const stub = env.AGENT_HOST_RELAY.get(env.AGENT_HOST_RELAY.idFromName(String(id)));
    const url  = new URL(c.req.url);
    url.searchParams.set('role', 'upstream');
    // Strip the legacy ?key= from the DO URL and pass auth via header so the
    // API key is never logged in relay access logs.
    url.searchParams.delete('key');
    const doHeaders = new Headers(c.req.raw.headers);
    doHeaders.set('Authorization', `Bearer ${key}`);
    return stub.fetch(new Request(url.toString(), { ...c.req.raw, headers: doHeaders }));
  });

  // -------------------------------------------------------------------------
  // POST /api/agent-hosts/:id/presence   (host key auth, called by the relay DO)
  //
  // The relay's one report per attach and per detach: stamps `connected` and
  // `last_seen_at` once (application/agentHost/agentHostPresence). Tenant comes from the
  // VERIFIED HOST KEY, never from the body.
  // -------------------------------------------------------------------------
  router.post('/:id/presence', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (!agentHost) return c.text('Unauthorized', 401);
    const body = await parseBody(c, PresenceBody);
    await recordHostPresence(db, c.env as Env, { id: agentHostId, tenantId: Number(agentHost.tenantId) }, body.connected);
    return c.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // POST /api/agent-hosts/:id/forward?from=<sourceAgentHostId>&key=<sourceAgentHostApiKey>
  // AgentHost-to-agentHost task delegation: source agentHost dispatches a payload to target
  // agentHost via the AgentHostRelayDO dispatch mechanism.
  // The source agentHost authenticates with its OWN API key (not the target's key).
  // Both agentHosts must belong to the same tenant.
  // Accepts optional correlationId for remote task result tracking (P0-1).
  // A host dispatch frame (`task.assign` / `task.broadcast`) is refused with 403
  // `dispatch_frame_not_forwardable`: only the server dispatches a run.
  // -------------------------------------------------------------------------
  router.post('/:id/forward', async (c) => {
    const targetId = Number(c.req.param('id'));
    const fromId   = extractFromId(c);
    const key      = extractAgentHostKey(c);
    const env      = c.env;

    if (!env.AGENT_HOST_RELAY) return c.text('AGENT_HOST_RELAY binding not configured', 503);

    if (Number.isNaN(fromId) || fromId <= 0) {
      return c.json({ error: 'from parameter or X-AgentHost-From header (source agentHost id) is required' }, 400);
    }

    // Authenticate the calling (source) agentHost
    const sourceAgentHost = await verifyAgentHostApiKey(c, fromId, key);
    if (!sourceAgentHost) return c.text('Unauthorized', 401);

    // Ensure target is in same tenant
    const [targetAgentHost] = await db
      .select({ id: agentHosts.id, connectedAt: agentHosts.connectedAt })
      .from(agentHosts)
      .where(and(
        eq(agentHosts.id, targetId),
        eq(agentHosts.tenantId, sourceAgentHost.tenantId),
      ));

    if (!targetAgentHost) return c.json({ error: 'Target agentHost not found in tenant' }, 404);

    // Read body as text so we can verify the HMAC signature before parsing.
    // X-AgentHost-Signature: sha256=<hex> — signed by the source agentHost using its raw API key.
    // If absent (older agentHosts), we skip verification for backward compat.
    let rawBody: string;
    try {
      rawBody = await c.req.text();
    } catch {
      return c.json({ error: 'invalid_body' }, 400);
    }

    const sigOk = await verifyAgentHostSignature(key ?? '', rawBody, c.req.header('X-AgentHost-Signature'));
    if (!sigOk) return c.json({ error: 'signature_mismatch' }, 401);

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return c.json({ error: INVALID_JSON_ERROR }, 400);
    }

    // Preserve correlationId from the request body for result tracking (P0-1)
    const correlationId = typeof payload.correlationId === 'string' ? payload.correlationId : undefined;

    // Only the server dispatches a run: a host dispatch frame (`task.assign` / `task.broadcast`) is refused here, never delivered.
    const forwarded = forwardedHostFrame(payload);
    if (!forwarded.ok) return c.json({ ok: false, delivered: false, correlationId, error: forwarded.reason }, 403);
    // Inject fromAgentHostId so the target knows where to send the remote.result
    const enrichedPayload = { ...forwarded.frame, fromAgentHostId: fromId };

    // Forward to target agentHost via AgentHostRelayDO /dispatch endpoint
    const stub = env.AGENT_HOST_RELAY.get(env.AGENT_HOST_RELAY.idFromName(String(targetId)));
    const result = await stub.fetch(new Request('https://internal/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(enrichedPayload),
    }));

    if (!result.ok) {
      const body = await result.json<{ ok: boolean; delivered: boolean; error?: string }>();
      const status = result.status === 409 ? 409 : 502;
      return statusResponse(c, { ok: false, delivered: false, correlationId, error: body.error ?? 'dispatch_failed' }, status, { source: 'presentation/routes/agentHostRoutes.ts', operation: 'dispatchRelay' });
    }

    return c.json({ ok: true, delivered: true, correlationId });
  });

  // -------------------------------------------------------------------------
  // POST /api/agent-hosts/:id/relay-result?key=<agentHostApiKey>
  // P0-1: Target agentHost posts a remote.result frame; this endpoint forwards it
  // to the source agentHost's relay WebSocket so its pending promise can resolve.
  // Authentication: the TARGET agentHost's API key (the one that executed the task).
  // -------------------------------------------------------------------------
  router.post('/:id/relay-result', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key    = extractAgentHostKey(c);
    const env    = c.env;

    if (!env.AGENT_HOST_RELAY) return c.text('AGENT_HOST_RELAY binding not configured', 503);

    const agentHost = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    let payload: unknown;
    try {
      payload = await parseBody(c, RelayResultPayload);
    } catch (error) {
      // The frame is relayed verbatim, so the one failure is an unparseable body —
      // answered in this endpoint's own invalid-JSON envelope, as before.
      if (isRootBodyIssue(error)) return c.json({ error: INVALID_JSON_ERROR }, 400);
      throw error;
    }

    // Dispatch the remote.result into the SOURCE agentHost's relay (identified by agentHostId param)
    const stub = env.AGENT_HOST_RELAY.get(env.AGENT_HOST_RELAY.idFromName(String(agentHostId)));
    const result = await stub.fetch(new Request('https://internal/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }));

    return result;
  });

  // -------------------------------------------------------------------------
  // POST /api/agent-hosts/:id/dispatch-result   (agentHost API key auth)
  // The headless-cloud result writeback: a deployed agentHost reports a swimlane
  // dispatch's terminal status here, and the SwimlaneCoordinator advances the
  // ticket (or routes it to needs_attention) — the agentHost analogue of the
  // browser's tenant-JWT /api/agent-runtime/:dispatchId/result. dispatchId is the
  // correlation id; tenant scope comes from the authenticated host (a host can
  // only report results for its own tenant's dispatches).
  // -------------------------------------------------------------------------
  router.post('/:id/dispatch-result', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key = extractAgentHostKey(c);
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const body = await parseBody(c, HostDispatchResultBody);
    if (!body.dispatchId) return c.json({ error: 'dispatchId is required' }, 400);
    if (!isTerminalExecutionStatus(body.status)) {
      return c.json({ error: 'status must be completed | failed | cancelled' }, 400);
    }

    // ONE factory (makeCoordinator.ts). This site used to pass `undefined` for the
    // workflow runner — so a lane's `run_workflow` action was skipped for every
    // host-reported dispatch result, which is the main settle path on a staffed board.
    const coordinator = makeSwimlaneCoordinator(db, c.env);
    try {
      await coordinator.reportDispatchResult(body.dispatchId, agentHost.tenantId, {
        status: body.status,
        output: body.output ?? null,
        error: body.error ?? null,
      });
    } catch {
      return c.json({ error: 'Dispatch not found' }, 404);
    }
    return c.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/dispatch/:dispatchId   (agentHost API key auth)
  // A deployed agentHost fetches the full detail for a dispatch it received over
  // the relay (the relay frame carries only the dispatchId — secrets never ride
  // the relay). Returns the task input + the repo coordinates and the host-authed
  // git-proxy path the runtime clones/pushes through (so the git token stays
  // server-side, mirroring the browser security boundary).
  // -------------------------------------------------------------------------
  router.get('/:id/dispatch/:dispatchId', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key = extractAgentHostKey(c);
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const dispatchId = c.req.param('dispatchId');
    const [d] = await db
      .select({
        id: agentDispatches.id,
        role: agentDispatches.role,
        model: agentDispatches.model,
        input: agentDispatches.input,
        taskId: agentDispatches.taskId,
        ticketRunId: agentDispatches.ticketRunId,
      })
      .from(agentDispatches)
      .where(and(eq(agentDispatches.id, dispatchId), eq(agentDispatches.tenantId, agentHost.tenantId)))
      .limit(1);
    if (!d) return c.json({ error: 'Dispatch not found' }, 404);

    const repo = await resolveDefaultRepoForTask(db, agentHost.tenantId, d.taskId);
    // NO REPO ⇒ hand the runtime the project's IDE workspace (R2) as its working
    // tree instead of letting it degrade to reasoning-only. See the decision note
    // in application/ide/taskWorkspaceTarget.ts: a Brain-created project has no
    // connected repo AND usually no connected provider to create one through, but
    // it always has this workspace — the same tree the IDE and the in-browser runtime
    // preview build against. Only when BOTH are absent does the runtime fall back
    // to prose, and it then says so.
    const workspace = repo || d.taskId == null
      ? null
      : await resolveTaskWorkspaceTarget(db, agentHost.tenantId, d.taskId).catch(() => null);
    // The run's SHIP POLICY (PRD 48 §4.4): the project's settings through the same mapper the cloud
    // prompt uses, plus the ONE directive text — the host puts it in its system prompt verbatim.
    const ship = d.taskId == null ? null : await runShipPayloadForTask(db, agentHost.tenantId, d.taskId, c.env as Env);
    return c.json({
      dispatch: {
        dispatchId: d.id,
        role: d.role,
        model: d.model,
        input: d.input,
        taskId: d.taskId,
        ticketRunId: d.ticketRunId,
        repo: repo
          ? { ...repo, gitProxyPath: `/api/agent-hosts/${agentHostId}/git-proxy/${repo.repoId}` }
          : null,
        workspace: workspace
          ? {
              projectId: workspace.projectId,
              projectName: workspace.projectName,
              filesPath: `/api/agent-hosts/${agentHostId}/workspace/${workspace.projectId}/files`,
            }
          : null,
        shipPolicy: ship?.shipPolicy ?? null,
        shipDirective: ship?.shipDirective ?? null,
      },
    });
  });

  // -------------------------------------------------------------------------
  // Workspace working tree for a REPO-LESS dispatch   (agentHost API key auth)
  //
  //   GET  /api/agent-hosts/:id/workspace/:projectId/files   → the whole tree
  //   POST /api/agent-hosts/:id/workspace/:projectId/files   → apply writes/deletes
  //
  // The R2 analogue of the git-proxy above: the host never touches the bucket, and
  // the tenant boundary is re-proved here from the host's own key rather than
  // trusted from the request. All object access goes through the ONE workspace
  // access layer (application/ide/workspaceStore, via taskWorkspaceTarget), so the
  // path and content contracts an agent write must satisfy are exactly the ones
  // the IDE editor satisfies.
  // -------------------------------------------------------------------------
  router.get('/:id/workspace/:projectId/files', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (!agentHost) return c.text('Unauthorized', 401);
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId)) return c.json({ error: 'Invalid projectId' }, 400);
    const bucket = (c.env as { UPLOADS?: R2Bucket }).UPLOADS;
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await workspaceProjectInTenant(db, agentHost.tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const tree = await readTaskWorkspaceTree(bucket, projectId);
    return c.json({ files: tree.files, truncated: tree.truncated });
  });

  router.post('/:id/workspace/:projectId/files', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (!agentHost) return c.text('Unauthorized', 401);
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId)) return c.json({ error: 'Invalid projectId' }, 400);
    const bucket = (c.env as { UPLOADS?: R2Bucket }).UPLOADS;
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await workspaceProjectInTenant(db, agentHost.tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const body = await parseOptionalBody(c, WorkspaceChangeBody);
    // `taskId` arrives in the BODY, so re-prove it belongs to this host's tenant
    // before anything is attributed to it (same rule as /file-change below).
    const taskId = Number(body.taskId);
    const ownedTask = Number.isFinite(taskId) && taskId > 0
      ? await taskInTenant(db, taskId, agentHost.tenantId)
      : false;
    // Traceability: hang the workspace changes off this host's latest execution for
    // the task, so the ticket's Changes tab shows an R2 run exactly like a git run.
    // No execution ⇒ the files still land; only the attribution rows are skipped.
    const [execution] = ownedTask
      ? await db
          .select({ id: executions.id })
          .from(executions)
          .where(and(
            eq(executions.taskId, taskId),
            eq(executions.tenantId, agentHost.tenantId),
            eq(executions.agentHostId, agentHostId),
          ))
          .orderBy(desc(executions.id))
          .limit(1)
      : [];
    const applied = await applyTaskWorkspaceChanges(db, bucket, {
      tenantId: agentHost.tenantId,
      taskId: ownedTask ? taskId : 0,
      projectId,
      executionId: execution?.id ?? null,
      agent: (body.agent ?? 'agent').slice(0, 120),
      changes: { writes: body.writes ?? [], deletes: body.deletes ?? [] },
    });
    return c.json(applied);
  });

  // -------------------------------------------------------------------------
  // /api/agent-hosts/:id/git-proxy/:repoId/...   (agentHost API key auth)
  // The headless analogue of /api/git-proxy: a deployed agentHost runs git
  // smart-HTTP against these, and the credential is injected SERVER-SIDE. The
  // token never reaches the agentHost — identical boundary to the browser proxy,
  // and literally the same handler (handleGitProxyRequest); only the door differs.
  // -------------------------------------------------------------------------
  const hostGitProxy = async (
    c: Context<AgentHostHonoEnv>,
    repoId: string,
    subPath: string,
    method: 'GET' | 'POST',
  ): Promise<Response> => {
    const agentHostId = Number(c.req.param('id'));
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (!agentHost) return c.text('Unauthorized', 401);
    return handleGitProxyRequest(
      c as unknown as Context<HonoEnv>,
      db,
      Number(agentHost.tenantId),
      repoId,
      subPath,
      method,
    );
  };

  for (const { subPath, method } of GIT_PROXY_SUBPATHS) {
    const path = `/:id/git-proxy/:repoId/${subPath}`;
    const handler = (c: Context<AgentHostHonoEnv>) =>
      hostGitProxy(c, c.req.param('repoId')!, subPath, method);
    if (method === 'GET') router.get(path, handler);
    else router.post(path, handler);
  }

  // -------------------------------------------------------------------------
  // POST /api/agent-hosts/:id/dispatch/:dispatchId/pull-request   (host key auth)
  // Headless analogue of the browser's PR-open: after a deployed agentHost pushes
  // its branch through the host git-proxy, it opens the PR here. Shared logic with
  // the tenant-JWT route via openDispatchPullRequest (token stays server-side).
  // -------------------------------------------------------------------------
  router.post('/:id/dispatch/:dispatchId/pull-request', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key = extractAgentHostKey(c);
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const dispatchId = c.req.param('dispatchId');
    const body = await parseBody(c, PullRequestBody);
    const env = c.env as { INTEGRATION_ENCRYPTION_SECRET?: string; JWT_SECRET?: string };
    const secret = integrationCredentialSecret(env);

    const result = await openDispatchPullRequest(db, secret, agentHost.tenantId, dispatchId, body);
    if (!result.ok) return statusResponse(c, { error: result.error }, result.status, { source: 'presentation/routes/agentHostRoutes.ts', operation: 'openDispatchPullRequest' });
    return c.json({ ok: true, url: result.url, number: result.number });
  });

  // -------------------------------------------------------------------------
  // POST /api/agent-hosts/:id/channel-status   (host key auth)
  //
  // The host's own verdict on a channel it brought up. Reported rather than asked
  // for, because "credentials are stored" and "the adapter actually connected" are
  // different facts and only the host knows the second — a registry that showed a
  // channel as configured while it failed to authenticate is worse than one that
  // shows nothing.
  //
  // Tenant comes from the VERIFIED HOST KEY, never from the body, so a host key for
  // one workspace cannot stamp a status onto another's channel.
  // -------------------------------------------------------------------------
  router.post('/:id/channel-status', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (!agentHost) return c.text('Unauthorized', 401);

    const body = await parseOptionalBody(c, ChannelStatusBody);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!body.platform || !name || !body.status) {
      return c.json({ error: 'platform, name and status are required' }, 400);
    }
    await recordChannelStatus(db, c.env as Env, agentHost.tenantId, agentHostId, {
      platform: body.platform,
      name,
      status: body.status,
      error: body.error ?? null,
    });
    return c.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // POST /api/agent-hosts/:id/tasks/:taskId/pull-request   (host key auth)
  // Ticket finalize: after the host pushes the shared task-workspace branch, it
  // opens the PR here. Same server-side credential flow as the dispatch PR route.
  // -------------------------------------------------------------------------
  router.post('/:id/tasks/:taskId/pull-request', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (!agentHost) return c.text('Unauthorized', 401);

    const taskId = Number(c.req.param('taskId'));
    if (!Number.isFinite(taskId)) return c.json({ error: 'invalid taskId' }, 400);
    const body = await parseBody(c, PullRequestBody);
    const env = c.env as { INTEGRATION_ENCRYPTION_SECRET?: string; JWT_SECRET?: string };
    const secret = integrationCredentialSecret(env);

    const result = await openTaskPullRequest(db, secret, agentHost.tenantId, taskId, body, c.env);
    if (!result.ok) return statusResponse(c, { error: result.error }, result.status, { source: 'presentation/routes/agentHostRoutes.ts', operation: 'openTaskPullRequest' });
    // `merged: false` stays on the wire for hosts that read it: a PR this route opens never
    // merges here — the project's merge sweep decides that (PRD 48 §4.3).
    return c.json({ ok: true, url: result.url, number: result.number, merged: false });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/usage?limit=<n>
  // Tenant JWT auth: returns recent usage snapshots for this agentHost (newest first).
  // Consumed by the portal usageApi.list() to render the usage tab.
  // -------------------------------------------------------------------------
  router.get('/:id/usage', authMiddleware, async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const tenantId = c.get('tenantId') as number;
    const limit = limitParam(c.req.query('limit'), 50, 200);

    // Ensure the agentHost belongs to this tenant
    const agentHost = await agentHostService.getAgentHostForTenant(agentHostId, tenantId);
    if (!agentHost) return c.json({ error: 'AgentHost not found' }, 404);

    const snapshots = await listAgentHostUsageSnapshots(db, tenantId, agentHostId, limit);

    return c.json({ snapshots });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/tool-audit?runId=&sessionKey=&limit=
  // Returns tool audit events for a agentHost, filterable by runId or sessionKey.
  // -------------------------------------------------------------------------
  router.get('/:id/tool-audit', authMiddleware, async (c) => {
    const agentHostId   = Number(c.req.param('id'));
    const tenantId = (c as unknown as { get: (k: string) => unknown }).get('tenantId') as number;
    const runId    = c.req.query('runId');
    const sessKey  = c.req.query('sessionKey');
    const limit    = limitParam(c.req.query('limit'), 200, 500);
    // Optional per-execution scope: a V2/host run stamps `execution_id` on every
    // tool-audit row, so scoping to it isolates ONE run's Logs/Timeline instead of
    // showing every event the host ever emitted (parity with the cloud read).
    const execRaw = Number(c.req.query('executionId'));
    const executionId = Number.isFinite(execRaw) && execRaw > 0 ? execRaw : null;

    // ONE read for host and cloud tool-audit (toolAuditRead.ts); this door only
    // names the host. Oldest-first, which the host Log tab renders.
    const rows = await readToolAuditEvents(db, tenantId, { kind: 'agentHost', agentHostId, runId, sessionKey: sessKey }, { limit, order: 'oldest', executionId });
    return c.json({ events: rows });
  });

  // -------------------------------------------------------------------------
  // POST /api/agent-hosts/:id/approval-request?key=<agentHostApiKey>
  // P3-3: AgentHost creates a pending approval for a destructive/high-risk action.
  // -------------------------------------------------------------------------
  // Kept for deployed agent hosts; the canonical door is POST /api/approvals?agentHostId=&key=.
  router.post('/:id/approval-request', legacyAliasNotice('/api/approvals'), async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key    = extractAgentHostKey(c);
    const env    = c.env;

    const agentHost = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const body = await parseBody(c, ApprovalRequestBody);
    // Thin adapter over the ONE request use case (`POST /api/approvals` is the
    // canonical door): this path used to insert on its own and so skipped the
    // auto-approval rules, the `task.execution` forgery guard and the notifications.
    const result = await requestApproval(db, env, {
      tenantId:    agentHost.tenantId,
      agentHostId,
      callerUserId: null,
      requestedBy: body.requestedBy,
      kind:        body.kind,
      actionType:  body.actionType,
      description: body.description,
      metadata:    body.metadata,
      expiresAt:   body.expiresAt,
    });
    if (!result.ok) return c.json({ error: result.error }, result.httpStatus);
    return c.json({ ok: true, approvalId: result.approvalId, status: result.status }, 201);
  });

  // -------------------------------------------------------------------------
  // PATCH /api/agent-hosts/:id/executions/:eid/state
  // AgentHost callback: running → completed / failed / cancelled after a task.assign
  // dispatch. An ADAPTER: it proves the host key and that the run was dispatched to
  // THIS host, then applies the ONE execution-state use case the tenant-JWT door uses
  // (reportExecutionState.ts) — so a host-run report syncs the ticket lane, streams
  // live and records its insight exactly like any other run. Late/duplicate reports
  // are acknowledged with the run as it stands, never resurrecting a cancelled run.
  // -------------------------------------------------------------------------
  router.patch('/:id/executions/:eid/state', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const executionId = Number(c.req.param('eid'));

    const agentHost = await verifyAgentHostApiKey(c, agentHostId, extractAgentHostKey(c));
    if (!agentHost) return c.text('Unauthorized', 401);

    const body = await parseBody(c, ExecutionStateBody);

    const [owned] = await db
      .select({ tenantId: executions.tenantId })
      .from(executions)
      .where(and(eq(executions.id, executionId), eq(executions.agentHostId, agentHostId), eq(executions.tenantId, Number(agentHost.tenantId))))
      .limit(1);
    if (!owned) return c.json({ error: 'Execution not found' }, 404);

    const env = c.env as unknown as Env;
    const execution = await reportExecutionState(
      { env, db, runtimeService: buildRuntimeService(env, db), waitUntil: (task) => c.executionCtx.waitUntil(task), tolerateLate: true },
      { executionId, tenantId: owned.tenantId, status: body.status as ExecutionStatus, result: body.result, errorMessage: body.errorMessage, blocker: body.blocker },
    );
    return c.json(execution.toPlain());
  });

  // POST /api/agent-hosts/:id/late-steers — steers a host could not deliver because
  // the run had already taken its last turn (see agentHostLateSteerRoute.ts).
  registerLateSteerRoute(router, { db, verifyAgentHostApiKey, extractAgentHostKey });

  // POST /:id/tool-audit · /:id/usage-snapshot · /:id/file-change — host telemetry,
  // one event or a batch (see agentHostTelemetryRoutes.ts).
  registerHostTelemetryRoutes(router, { db, verifyAgentHostApiKey, extractAgentHostKey });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/spec
  // AgentHost-auth: returns the active (approved or in_progress) spec for this
  // agentHost's primary project. Used by BuilderForce Agents to pull planning context.
  // -------------------------------------------------------------------------
  router.get('/:id/spec', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key    = extractAgentHostKey(c);
    const agentHost   = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const [assignment] = await db
      .select({ projectId: agentHostProjects.projectId })
      .from(agentHostProjects)
      .where(and(eq(agentHostProjects.agentHostId, agentHostId), eq(agentHostProjects.tenantId, Number(agentHost.tenantId))))
      .limit(1);

    if (!assignment) return c.json({ spec: null });

    const spec = await findActiveProjectSpec(db, Number(agentHost.tenantId), assignment.projectId);
    return c.json({ spec: spec ?? null });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/tasks/:taskId/specs
  // AgentHost-auth: returns the PRD(s) linked to a specific task (primary first),
  // so the executing agent reads the TASK's PRDs, not just the project default.
  // -------------------------------------------------------------------------
  router.get('/:id/tasks/:taskId/specs', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const taskId = Number(c.req.param('taskId'));
    const key = extractAgentHostKey(c);
    const agentHost = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const rows = await listTaskSpecs(db, Number(agentHost.tenantId), taskId);

    return c.json({ specs: rows });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/platform-personas
  // AgentHost-auth: returns all active admin-managed platform personas.
  // -------------------------------------------------------------------------
  router.get('/:id/platform-personas', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key    = extractAgentHostKey(c);
    const agentHost   = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    // Same active catalogue as /api/v1/personas — one cached read.
    return c.json({ personas: await listPlatformPersonas(c.env as Env, db, 'active') });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/quota
  // AgentHost-auth: returns token usage totals for this agentHost over the last 30 days.
  // -------------------------------------------------------------------------
  router.get('/:id/quota', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key    = extractAgentHostKey(c);
    const agentHost   = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const { inputTokens: totalInput, outputTokens: totalOutput } =
      await agentHostUsageTotals(db, Number(agentHost.tenantId), agentHostId, since);
    return c.json({
      period:            '30d',
      since:             since.toISOString(),
      totalInputTokens:  totalInput,
      totalOutputTokens: totalOutput,
      totalTokens:       totalInput + totalOutput,
    });
  });

  // -------------------------------------------------------------------------
  // PATCH /api/agent-hosts/:id/project-context
  // AgentHost-auth: push local project governance/architecture context to the
  // project record in Builderforce so the portal and other agentHosts can read it.
  // -------------------------------------------------------------------------
  router.patch('/:id/project-context', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key    = extractAgentHostKey(c);
    const agentHost   = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const body = await parseBody(c, ProjectContextBody);

    let projectId = body.projectId;
    if (!projectId) {
      const [assignment] = await db
        .select({ projectId: agentHostProjects.projectId })
        .from(agentHostProjects)
        .where(and(eq(agentHostProjects.agentHostId, agentHostId), eq(agentHostProjects.tenantId, Number(agentHost.tenantId))))
        .limit(1);
      projectId = assignment?.projectId;
    }

    if (!projectId) return c.json({ error: 'No project assigned to this agentHost' }, 404);
    if (!body.governance) return c.json({ error: 'governance field is required' }, 400);

    await db
      .update(projects)
      .set({ governance: body.governance, updatedAt: new Date() })
      .where(and(eq(projects.id, projectId), eq(projects.tenantId, Number(agentHost.tenantId))));

    // Project rules bind the next agent RUN, and the run-context assembler caches them.
    // Invalidate on write so a rules push from a host takes effect on the very next run
    // rather than after a TTL.
    await invalidateProjectGovernance(c.env as Env, Number(agentHost.tenantId));

    return c.json({ ok: true, projectId });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/artifacts/resolve
  // AgentHost-auth: resolve effective artifact set for this agentHost's context.
  // Query params: taskId?, projectId?
  // -------------------------------------------------------------------------
  router.get('/:id/artifacts/resolve', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key    = extractAgentHostKey(c);
    const agentHost   = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const taskIdP    = c.req.query('taskId');
    const projectIdP = c.req.query('projectId');

    // Default to agentHost's primary project if no projectId given
    let projectId = projectIdP ? Number(projectIdP) : undefined;
    if (!projectId) {
      const [assignment] = await db
        .select({ projectId: agentHostProjects.projectId })
        .from(agentHostProjects)
        .where(and(eq(agentHostProjects.agentHostId, agentHostId), eq(agentHostProjects.tenantId, Number(agentHost.tenantId))))
        .limit(1);
      projectId = assignment?.projectId;
    }

    const resolved = await resolveArtifacts(db, {
      tenantId:  Number(agentHost.tenantId),
      taskId:    taskIdP ? Number(taskIdP) : undefined,
      agentHostId,
      projectId,
    });
    return c.json(resolved);
  });

  // -------------------------------------------------------------------------
  // PUT /api/agent-hosts/:id/personas
  // AgentHost-auth: register this agentHost's local custom role definitions so the
  // portal can display what agent personas are available.
  // -------------------------------------------------------------------------
  router.put('/:id/personas', async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const key    = extractAgentHostKey(c);
    const agentHost   = await verifyAgentHostApiKey(c, agentHostId, key);
    if (!agentHost) return c.text('Unauthorized', 401);

    const body = await parseBody(c, PersonasBody);
    if (!Array.isArray(body.personas)) {
      return c.json({ error: 'personas must be an array' }, 400);
    }

    await db
      .update(agentHosts)
      .set({ localPersonas: JSON.stringify(body.personas), updatedAt: new Date() })
      .where(eq(agentHosts.id, agentHostId));

    return c.json({ ok: true, count: body.personas.length });
  });

  // -------------------------------------------------------------------------
  // GET /api/agent-hosts/:id/context-bundle (P4-2)
  // Returns the last-synced .builderforce/ files for the specified agentHost so peer
  // agentHosts can hydrate remote context before dispatching tasks.
  // Auth: agentHost API key (Authorization: Bearer <key>) or tenant JWT, via the
  // shared dual-auth middleware. It previously read `tenantId` off a context no
  // middleware had populated on this router, so the advertised tenant-JWT door
  // 401'd every portal caller — only the host key ever worked.
  // -------------------------------------------------------------------------
  router.get('/:id/context-bundle', hostOrTenantAuth(db, 'id'), async (c) => {
    const agentHostId = Number(c.req.param('id'));
    const tenantId = c.get('tenantId') as number;

    // Look up the agentHost and verify tenant ownership
    const [agentHost] = await db
      .select({ id: agentHosts.id, tenantId: agentHosts.tenantId, updatedAt: agentHosts.updatedAt })
      .from(agentHosts)
      .where(and(eq(agentHosts.id, agentHostId), eq(agentHosts.tenantId, tenantId)));
    if (!agentHost) return c.json({ error: 'AgentHost not found' }, 404);

    // Find the latest directory sync for this agentHost
    const [latestDir] = await db
      .select({ id: agentHostDirectories.id, lastSyncedAt: agentHostDirectories.lastSyncedAt })
      .from(agentHostDirectories)
      .where(and(eq(agentHostDirectories.agentHostId, agentHostId), eq(agentHostDirectories.tenantId, tenantId)))
      .orderBy(desc(agentHostDirectories.updatedAt))
      .limit(1);

    if (!latestDir) {
      return c.json({ agentHostId, files: [], syncedAt: null });
    }

    // Fetch all files from the latest directory sync
    const files = await db
      .select({
        relPath:     agentHostDirectoryFiles.relPath,
        content:     agentHostDirectoryFiles.content,
        contentHash: agentHostDirectoryFiles.contentHash,
      })
      .from(agentHostDirectoryFiles)
      .where(
        and(
          eq(agentHostDirectoryFiles.directoryId, latestDir.id),
          eq(agentHostDirectoryFiles.tenantId, tenantId),
          eq(agentHostDirectoryFiles.agentHostId, agentHostId),
        ),
      );

    const bundle = files.map((f) => ({
      path:    f.relPath,
      content: f.content ?? '',
      sha256:  f.contentHash,
    }));

    return c.json({
      agentHostId,
      files: bundle,
      syncedAt: latestDir.lastSyncedAt?.toISOString() ?? null,
    });
  });

  return router;
}

/**
 * The per-request object graph the route groups share: repositories and application services built
 * once from `env`, then handed to every `mount*Routes` group (see `routeMountGroups.ts`).
 *
 * Layer order (outermost → innermost): Presentation → Application → Domain ← Infrastructure.
 * This module sits OUTSIDE the presentation layer, which is why it may name repositories — the
 * route files it feeds stay free of `src/infrastructure`.
 */
import type { Hono } from 'hono';
import type { Env, HonoEnv } from '../env';
import { buildDatabase, type Db } from '../infrastructure/database/connection';
import { ProjectRepository } from '../infrastructure/repositories/ProjectRepository';
import { TaskRepository } from '../infrastructure/repositories/TaskRepository';
import { TenantRepository } from '../infrastructure/repositories/TenantRepository';
import { UserRepository } from '../infrastructure/repositories/UserRepository';
import { AuditRepository } from '../infrastructure/repositories/AuditRepository';
import { ProjectService } from '../application/project/ProjectService';
import { bumpTenantProjectCount } from '../application/tenant/tenantResourceCounts';
import { r2ProjectStoragePurge } from '../application/ide/projectStorage';
import { TaskService } from '../application/task/TaskService';
import { llmEpicDecomposer } from '../application/task/EpicDecomposer';
import { TenantService } from '../application/tenant/TenantService';
import { AuthService } from '../application/auth/AuthService';
import { buildRuntimeService } from '../buildRuntimeService';
import type { RuntimeService } from '../application/runtime/RuntimeService';
import { recommendTopAssignee } from '../application/metrics/assigneeRecommender';
import { addDependency } from '../application/task/taskDependencies';
import { loadSchedulingContext } from '../application/planning/schedulingContext';
import { recordPlanVerdict } from '../application/planning/planVerdictStore';
import { asProjectId } from '../domain/shared/types';
import { bumpCacheVersion } from '../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../application/observability/caughtErrorReporter';
import { taskCreatedHook } from '../application/task/taskCreationHook';
import { AuditService } from '../application/audit/AuditService';
import { AgentHostService } from '../application/agentHost/AgentHostService';
import { AgentHostRepository } from '../infrastructure/repositories/AgentHostRepository';
import { ToolService } from '../application/tools/ToolService';
import { AuditRunner } from '../application/tools/AuditRunner';
import { GuestChatService } from '../application/guest/GuestChatService';
import { GuestPromptService } from '../application/marketing/GuestPromptService';
import { PlatformBroadcastService } from '../application/marketing/PlatformBroadcastService';
import { MarketingService } from '../application/marketing/MarketingService';
import { BrainService } from '../application/brain/BrainService';
import { buildPaymentProvider } from '../infrastructure/payment';

/** Everything a route group may need; each group destructures only what it mounts. */
export interface AppServices {
  env: Env;
  db: Db;
  auditRepo: AuditRepository;
  paymentProvider: ReturnType<typeof buildPaymentProvider>;
  projectService: ProjectService;
  taskService: TaskService;
  tenantService: TenantService;
  toolService: ToolService;
  auditRunner: AuditRunner;
  marketingService: MarketingService;
  guestChatService: GuestChatService;
  guestPromptService: GuestPromptService;
  platformBroadcastService: PlatformBroadcastService;
  authService: AuthService;
  runtimeService: RuntimeService;
  auditService: AuditService;
  agentHostService: AgentHostService;
  brainService: BrainService;
}

/** What one `mount*Routes` group receives: the shared services plus the app it mounts onto. */
export interface RouteMountContext extends AppServices {
  app: Hono<HonoEnv>;
}

/** Builds the repositories and application services for one Worker request. */
export function buildAppServices(env: Env): AppServices {
  const db = buildDatabase(env);

  // --- Infrastructure ---
  const projectRepo = new ProjectRepository(db, env);
  const taskRepo = new TaskRepository(db);
  const tenantRepo = new TenantRepository(db);
  const userRepo = new UserRepository(db);
  const auditRepo = new AuditRepository(db, env);
  const agentHostRepo = new AgentHostRepository(db);

  // --- Payments (Stripe only; missing secrets fail per-route, never at boot) ---
  const paymentProvider = buildPaymentProvider(env);

  // --- Application ---
  const projectService = new ProjectService(projectRepo, taskRepo, r2ProjectStoragePurge(env),
    (tenantId) => bumpTenantProjectCount(env, tenantId));
  const taskService = new TaskService(taskRepo, projectRepo, llmEpicDecomposer(env),
    (projectId, roleKey) => recommendTopAssignee(env, db, projectId, roleKey ? { roleKey } : {}),
    // Epic fan-out records its planned SEQUENCE as real precedence edges, through the
    // same validated writer (DAG guard, same-project check) the REST/MCP paths use —
    // a decomposition's order is data, not a detail of the plan that produced it.
    async (projectId, predecessorTaskId, successorTaskId) => {
      const project = await projectRepo.findById(asProjectId(projectId));
      if (!project) return;
      const result = await addDependency(db, project.tenantId as number, successorTaskId, predecessorTaskId);
      if (result.ok) await bumpCacheVersion(env, `task-deps-version:project:${projectId}`).catch((error) => {
        reportCaughtError(error, { source: "index.ts", operation: "taskService" });
      });
    },
    // The scheduler is a PURE function, so the constraints it cannot fetch — the
    // tenant's working calendar, each owner's capacity, the sprint cadence — are
    // loaded here and passed in. Without them a fan-out modelled an infinitely
    // available workforce on a permanent Mon-Fri week.
    async (projectId) => {
      const project = await projectRepo.findById(asProjectId(projectId));
      if (!project) return null;
      return loadSchedulingContext(env, db, project.tenantId as number, projectId);
    },
    // …and where the plan VERDICT lands. `decomposeEpic` always computed whether the
    // plan had to be compressed to fit the Epic's window, which children overrun it
    // and which sit in a cycle — and dropped all of it, so the one surface a PM
    // could have acted on never saw it.
    async (projectId, epicTaskId, verdict, source) => {
      const project = await projectRepo.findById(asProjectId(projectId));
      if (!project) return;
      await recordPlanVerdict(env, db, {
        tenantId: project.tenantId as number, projectId, taskId: epicTaskId, verdict, source,
      });
    },
    // CREATION ATTRIBUTION — the one emitter every ticket-minting writer inherits by
    // passing through this service. 722 of 821 tickets (88%) carried no `task.created`
    // row before it, so "who opened this — the AI Manager or a person?" was unanswerable
    // for the overwhelming majority. See `activity/taskCreated.ts`.
    taskCreatedHook(db, env));
  const tenantService = new TenantService(tenantRepo, paymentProvider, env);
  const toolService = new ToolService(db);
  const auditRunner = new AuditRunner(db, toolService, taskService);
  const marketingService = new MarketingService(db);
  const guestChatService = new GuestChatService(db);
  const guestPromptService = new GuestPromptService(db);
  const platformBroadcastService = new PlatformBroadcastService(db);
  const authService = new AuthService(userRepo, tenantRepo, auditRepo, env.JWT_SECRET, env);
  // RuntimeService.update is the single canonical execution-status transition;
  // its full wiring (self-heal, lane sync, autonomous chaining, audit) lives in
  // buildRuntimeService so the durable CloudRunnerDO shares the EXACT same instance
  // behavior instead of open-coding raw status writes.
  // (Execution live-event sinks are registered by buildRuntimeService — the factory EVERY
  // execution-driving entry point goes through, not just this one.)
  const runtimeService = buildRuntimeService(env, db);
  const auditService = new AuditService(auditRepo);
  const agentHostService = new AgentHostService(agentHostRepo);
  const brainService = new BrainService(db);

  return {
    env, db, auditRepo, paymentProvider, projectService, taskService, tenantService, toolService,
    auditRunner, marketingService, guestChatService, guestPromptService, platformBroadcastService,
    authService, runtimeService, auditService, agentHostService, brainService,
  };
}

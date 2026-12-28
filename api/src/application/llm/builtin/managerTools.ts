import { managerTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * manager built-in tools — the `manager` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { reportedFallback } from '../../observability/caughtErrorReporter';
import { SHIP_MODES } from '@builderforce/agent-tools/run-guards';
import { B, N, num, obj, S } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { routeReplayTool } from './toolFactories';
import { assertProjectInTenant, putManagerConfig } from './shared';

export const MANAGER_TOOLS: BuiltinTool[] = [
  // ---- AUTONOMY DIAGNOSTICS (read-only) ----
  //
  // These exist so the system can DIAGNOSE ITSELF. The wiring audit found real, total
  // failures — an empty sign-off ledger, a 40,580-to-10 branch-sync livelock, run
  // attribution silently no-opping — that were invisible on the throughput charts and
  // went unnoticed until inspected by hand. Exposing them only over HTTP meant the very
  // agents capable of fixing the wiring (the VS Code agent, a Brain chat, the AI Manager)
  // could not see it. So they are MCP tools: an agent asked "why is nothing completing?"
  // can now read the failing invariant, its measured numbers and its remedy, and act.
  //
  // Deliberately `mutates: false` — diagnosis must never be able to change the thing it
  // measures. The remedies are separate, already-audited tools (kanban.signoff,
  // kanban.assess_resource, tasks.update, …).
  //
  // WHY THESE TWO CALL THE APPLICATION LAYER DIRECTLY instead of `replayRoute`: the HTTP
  // lenses are MANAGER-gated for human UI exposure, and an unattended agent carries no
  // MANAGER role by construction — replaying would 403 exactly the caller this is for.
  // The reads are tenant-scoped and side-effect-free, so calling the cached application
  // function keeps RBAC meaningful for humans without making self-diagnosis impossible.
  {
    ...definitions['autonomy.wiring_audit'],
    run: async (ctx) => {
      if (!ctx.env) throw new Error('the wiring audit needs the platform environment');
      const { getAutonomyWiringAudit } = await import('../../activity/autonomyWiringAudit');
      return getAutonomyWiringAudit(ctx.env, ctx.db, { tenantId: ctx.tenantId });
    },
  },
  {
    ...definitions['autonomy.summary'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('the autonomy summary needs the platform environment');
      const { getAutonomySummary } = await import('../../activity/ticketLifecycleLedger');
      return getAutonomySummary(ctx.env, ctx.db, {
        tenantId: ctx.tenantId,
        projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null,
        windowDays: a.days != null ? num(a.days) : undefined,
      });
    },
  },
  {
    ...definitions['manager.stalled_tickets'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('the stall register needs the platform environment');
      const { getStallRegister } = await import('../../manager/stallWatch');
      return getStallRegister(ctx.env, ctx.db, {
        tenantId: ctx.tenantId,
        projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null,
      });
    },
  },
  // ---- THE MANAGER'S ACCOUNTABILITY SURFACE ----------------------------------
  //
  // A human on the Manager page can now ask the manager, in its own chat, "what did
  // you get done today?" and "why didn't you?". An agent that cannot READ its own
  // record can only apologise, so these four tools are what turn that conversation
  // from plausible narration into an answer with numbers behind it:
  //
  //   manager.digest   — WHAT happened today (and yesterday, to make a zero legible)
  //   manager.census   — WHAT is stuck, across EVERY ticket (the register is a sample)
  //   manager.decisions— WHAT the manager itself decided, verbatim, newest first
  //   manager.policy   — WHAT IT IS ALLOWED TO DO, and whether autonomy is paused
  //
  // `manager.policy` is the load-bearing one. The single most common honest answer to
  // "why did nothing merge?" is "because merge authority is withheld from me" or
  // "because this workspace is out of tokens and the cron sweep is skipping" — facts
  // that live in the effective policy and the token gate, not in the ticket data. Without
  // it the manager is accountable for outcomes it was never permitted to produce.
  //
  // All four are `mutates: false`, for the reason the diagnostics above are: an account
  // of what happened must never be able to change what happened. And all four call the
  // application layer rather than replaying the HTTP route, because those routes are
  // MANAGER-gated for humans while the manager answering for itself carries no role.
  {
    ...definitions['manager.digest'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('the digest needs the platform environment');
      const projectId = idArg(a.projectId, 'projectId');
      await assertProjectInTenant(ctx, projectId);
      const { getDailyDigest } = await import('../../manager/dailyDigest');
      const { getManagerConfigRow } = await import('../../manager/ManagerService');
      const config = await getManagerConfigRow(ctx.db, ctx.tenantId, projectId).catch(reportedFallback(null, { source: 'application/llm/builtin/managerTools.ts', operation: 'dailyDigestManagerConfig' }));
      return getDailyDigest(ctx.env, ctx.db, {
        tenantId: ctx.tenantId, projectId,
        tzOffsetMinutes: a.tzOffsetMinutes != null ? num(a.tzOffsetMinutes) : 0,
        lastRunAt: config?.lastRunAt ?? null,
      });
    },
  },
  {
    ...definitions['manager.census'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('the stall census needs the platform environment');
      const projectId = idArg(a.projectId, 'projectId');
      await assertProjectInTenant(ctx, projectId);
      const { getStallCensus } = await import('../../manager/stallCensus');
      const { listSystemicFindings } = await import('../../manager/systemicDiagnosis');
      const [census, findings] = await Promise.all([
        getStallCensus(ctx.env, ctx.db, { tenantId: ctx.tenantId, projectId }),
        listSystemicFindings(ctx.db, { tenantId: ctx.tenantId, projectId }),
      ]);
      return { ...census, findings };
    },
  },
  {
    ...definitions['manager.decisions'],
    run: async (ctx, a) => {
      const projectId = idArg(a.projectId, 'projectId');
      await assertProjectInTenant(ctx, projectId);
      const { listManagerActions } = await import('../../manager/ManagerService');
      const limit = a.limit != null ? Math.min(200, Math.max(1, num(a.limit))) : 50;
      return { actions: await listManagerActions(ctx.db, ctx.tenantId, projectId, limit) };
    },
  },
  {
    ...definitions['manager.policy'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('the manager policy needs the platform environment');
      const projectId = idArg(a.projectId, 'projectId');
      await assertProjectInTenant(ctx, projectId);
      const { getProjectManagerState, getManagerConfigRow } = await import('../../manager/ManagerService');
      const { listManagerDirectives } = await import('../../manager/managerDirectives');
      const { getTenantTokenAvailability } = await import('../tenantTokenAvailability');
      const { shipPoliciesOf } = await import('../../manager/shipPolicyOf');
      const [{ policy, managed }, config, directives, tokens] = await Promise.all([
        getProjectManagerState(ctx.db, ctx.tenantId, projectId, ctx.env),
        getManagerConfigRow(ctx.db, ctx.tenantId, projectId).catch(reportedFallback(null, { source: 'application/llm/builtin/managerTools.ts', operation: 'managerStateConfig' })),
        listManagerDirectives(ctx.db, ctx.tenantId, projectId, 50).catch(reportedFallback([], { source: 'application/llm/builtin/managerTools.ts', operation: 'managerStateDirectives' })),
        getTenantTokenAvailability(ctx.db, ctx.tenantId, undefined, ctx.env).catch(reportedFallback(null, { source: 'application/llm/builtin/managerTools.ts', operation: 'managerStateTokenAvailability' })),
      ]);
      return {
        policy,
        // PRD 48: what a run on this project does with finished work — `local` (VS Code, from
        // shipMode) and `cloud` (always a PR; the merge sweep merges) — the SAME mapper the
        // Manager tab and the cloud prompt use.
        shipPolicy: shipPoliciesOf(policy, managed),
        lastRunAt: config?.lastRunAt ?? null,
        directives: directives.filter((d) => d.status === 'active'),
        autonomy: {
          // Fail OPEN (unknown ⇒ has budget) — the same contract the cron sweep uses,
          // so this never invents a pause the machinery is not actually applying.
          tokenBlocked: tokens ? !tokens.hasTokens : false,
          reason: tokens?.reason ?? null,
          effectivePlan: tokens?.effectivePlan ?? null,
        },
      };
    },
  },
  // ---- AI Manager: switch + tune — the SAME validated write as the Manager tab ----
  // All three replay PUT /api/manager/:projectId (see putManagerConfig), so the manager-
  // role gate, the policy normalizers, tri-state inherit (null), the roster role sync and
  // the stall-census invalidation apply exactly as when a human flips the tab.
  {
    ...definitions['manager.enable'],
    run: (ctx, a) => putManagerConfig(ctx, a.projectId, { enabled: true }),
  },
  {
    ...definitions['manager.disable'],
    run: (ctx, a) => putManagerConfig(ctx, a.projectId, { enabled: false }),
  },
  {
    ...definitions['manager.configure'],
    description: 'CONFIGURE THE AI MANAGER for a project. Pass only the settings to change; omitted settings keep their stored value. '
      + 'managerRef: who manages — "u:<userId>" for a person, "c:<agentRef>" for a cloud agent, "" for the system service. '
      + 'prMergePolicy: "immediate" | "on_green" | "queue". managerType: a manager type id (e.g. "general"). '
      + 'allowAutoMerge, allowUnattendedCeremonies, allowAgentReassignment, allowAutoStaffLanes, agentReassignIdleHours and agentReassignMaxPerSession also accept null = inherit the workspace default. '
      + 'canary: PRD 23 canary mode (default false) - when true, auto-merge and auto-close are disabled for this project and the sweeps journal what they would have merged/closed. '
      + 'coordinationRequiresManager: whether kanban.coordinate / assess_resource / assign_participant / remove_participant / materialize_work_items need the manager role on this project (default false — any developer or agent may coordinate). '
      + 'shipMode: the project\'s standing SHIP POLICY — what a VS Code agent run does with finished work: "leave_uncommitted" | "commit" | "commit_push" | "pull_request" (null = inherit the workspace default; built-in default "commit"). '
      + 'When the person states a standing rule about shipping, set it ONCE here instead of asking every run: "from now on commit and push" → shipMode: "commit_push"; "just commit, don\'t push" → "commit"; "open a PR" → "pull_request"; "don\'t commit anything" → "leave_uncommitted". Every later run on the project follows it. '
      + 'Cloud runs always open a pull request; whether it merges is allowAutoMerge + prMergePolicy + requireSignoffToComplete, merged by the project\'s merge sweep — never by the run. '
      + 'Read the current values with manager.policy first.',
    parameters: obj({
      projectId: N,
      enabled: B,
      managerRef: S,
      prMergePolicy: S,
      autoAssign: B,
      autoBusinessValue: B,
      autoPrioritize: B,
      autoSchedule: B,
      managerType: S,
      requireSignoffToComplete: B,
      allowAutoMerge: B,
      allowUnattendedCeremonies: B,
      allowAgentReassignment: B,
      agentReassignIdleHours: N,
      agentReassignMaxPerSession: N,
      allowAutoStaffLanes: B,
      coordinationRequiresManager: B,
      canary: B,
      shipMode: { type: 'string', enum: [...SHIP_MODES] },
    }, ['projectId']),
    run: (ctx, a) => {
      const { projectId, ...patch } = a;
      return putManagerConfig(ctx, projectId, patch);
    },
  },
  routeReplayTool({
    ...definitions['tickets.lifecycle'],
    method: 'GET', path: (a) => `/api/tasks/${idArg(a.taskId, 'taskId')}/lifecycle`,
  }),
];

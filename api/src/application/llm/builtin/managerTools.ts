/**
 * manager built-in tools — the `manager` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { reportedFallback } from '../../observability/caughtErrorReporter';
import { SHIP_MODES } from '@builderforce/run-guards';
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
    tool: 'autonomy.wiring_audit', mutates: false,
    description: 'DIAGNOSE THE AUTONOMY MACHINERY for this workspace: "can work actually complete on its own?", as opposed to "did it". Asserts mechanism invariants and returns each as pass/fail/unknown with the numbers it judged on and a concrete remedy — is the sign-off loop closed (has ANY role ever signed off), are required slots satisfiable, do PR merges converge (a huge sync-to-merge ratio is a livelock), do completed runs advance the participation manifest, does every gating lane have a resolvable approver, do in-review tickets have the deliverable their type implies, does autonomy reach a terminal lane, is there exactly one board per project, were autonomous merges verified by a green build. `canCompleteAutonomously: false` means at least one CRITICAL invariant is violated, so work CANNOT finish unattended regardless of how healthy throughput looks. Start here when tickets are stuck, when nothing reaches Done, or before trusting any autonomy metric. `unknown` means the check could not be evaluated — it is NOT a pass.',
    parameters: obj({}, []),
    run: async (ctx) => {
      if (!ctx.env) throw new Error('the wiring audit needs the platform environment');
      const { getAutonomyWiringAudit } = await import('../../activity/autonomyWiringAudit');
      return getAutonomyWiringAudit(ctx.env, ctx.db, { tenantId: ctx.tenantId });
    },
  },
  {
    tool: 'autonomy.summary', mutates: false,
    description: 'AUTONOMY OUTCOMES for the workspace over a window (default 30 days), bucketed by WHO opened each ticket (agent / human / system / manager_card / unknown): how many were created, ever got a run dispatched, were moved a lane by autonomy, reached a terminal lane, and reached it with ZERO human lane moves (fullyAutonomous). Also returns the stall-gate ranking — which gate (no_agent, human_gate, run_cap_exhausted, cooldown_active, …) is holding the most tickets — plus the autonomous-vs-human lane-hop split. Retroactive: it reads history already recorded, so it reports on past tickets too. Pair it with autonomy.wiring_audit — this says WHETHER autonomy worked, that says WHETHER IT CAN.',
    parameters: obj({ days: N, projectId: N }, []),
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
    tool: 'manager.stalled_tickets', mutates: false,
    description: 'THE STUCK-TICKET REGISTER the AI Manager maintains: which tickets have STOPPED MOVING right now, the diagnosed cause of each (never_started, unassigned, capability_gap, human_gate, failure_breaker, missing_deliverable, build_failed, awaiting_signoff, pr_conflict, pr_unreconciled, merge_withheld, blocked), the remedy the manager applied, and — the load-bearing field — how many consecutive attempts of that remedy FAILED to move the ticket. A row whose remedy is "escalate_human" is one the manager has given up on: its own fix provably did not work, so a person is needed. `byCause` ranks what is holding up the most work. Use this to answer "what is stuck and what is being done about it?", and prefer it over counting tickets yourself — the register already grades whether each fix worked. Pair with autonomy.wiring_audit (can autonomy work at all) and tickets.lifecycle (why THIS one ticket is stuck).',
    parameters: obj({ projectId: N }, []),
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
    tool: 'manager.digest', mutates: false,
    description: 'WHAT YOU AND THE TEAM ACCOMPLISHED TODAY for one project — the answer to "what got done?" and the evidence for "why not?". Returns, for the reader\'s local day AND the day before it (so a zero is legible as quiet vs stopped): tickets finished and opened, pull requests merged and opened, agent runs completed and failed, forward/backward lane moves split by human vs agent, the manager\'s own passes and decisions by type, the concrete tickets that closed with their owners, the top contributors (people and agents, counted separately — finished tickets, completed runs and lane moves are different units and must NOT be summed), and what has been escalated to a human. Pass `tzOffsetMinutes` (minutes to ADD to UTC, i.e. -getTimezoneOffset()) so "today" is the reader\'s day; omit it and the window is UTC. Use this FIRST when asked what happened today, and quote its numbers rather than counting tickets yourself.',
    parameters: obj({ projectId: N, tzOffsetMinutes: N }, ['projectId']),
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
    tool: 'manager.census', mutates: false,
    description: 'THE FULL-COVERAGE STALL CENSUS for one project: every non-terminal ticket classified by what is holding it up, plus the SYSTEMIC findings the manager raised (a cause it judged one platform defect wearing many costumes, with the ticket it filed). Prefer this over manager.stalled_tickets when asked "what is holding work up?" — that register is bounded by what deep triage has had budget to diagnose, so its own cause ranking is a SAMPLE: measured on one workspace, 755 tickets were stalled while the register held 44 rows and named the wrong top cause. `deepDiagnosed` states how much of the census has been confirmed in depth; never present the rest as certain.',
    parameters: obj({ projectId: N }, ['projectId']),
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
    tool: 'manager.decisions', mutates: false,
    description: 'THE MANAGER\'S OWN DECISION FEED for one project, newest first — every action it journalled (prioritize, schedule, assign, score_value, dispatch, sync_pr, merge_pr, merge_failed, pr_conflict, merge_blocked, flag, coordinate, triage, escalate, systemic) with the ticket it was about and the reason it recorded. This is the manager\'s work log: cite it when accounting for what you did, and read it before claiming a decision you cannot point at. An EMPTY feed for a period is itself the answer — it means no pass ran or every pass was a no-op.',
    parameters: obj({ projectId: N, limit: N }, ['projectId']),
    run: async (ctx, a) => {
      const projectId = idArg(a.projectId, 'projectId');
      await assertProjectInTenant(ctx, projectId);
      const { listManagerActions } = await import('../../manager/ManagerService');
      const limit = a.limit != null ? Math.min(200, Math.max(1, num(a.limit))) : 50;
      return { actions: await listManagerActions(ctx.db, ctx.tenantId, projectId, limit) };
    },
  },
  {
    tool: 'manager.policy', mutates: false,
    description: 'WHAT THE AI MANAGER IS PERMITTED TO DO on one project, and whether its autonomy is running at all. Returns the effective three-tier policy (managing enabled? auto-score value / auto-rank / auto-schedule / auto-assign? PR merge policy and whether merge authority is GRANTED or WITHHELD? does completion require a human sign-off?), the project\'s SHIP POLICY (`shipPolicy.local` = what a VS Code run does with finished work, from shipMode; `shipPolicy.cloud` = a cloud run opens a PR and when the merge sweep merges it), who is designated as the manager and its type, the standing coaching directives it must honor, and the workspace autonomy health (`tokenBlocked` = the cron sweeps and the autonomous executor are SKIPPING this workspace because its token budget is exhausted, so only a manual "Run manager now" does anything). Read this BEFORE explaining an outcome: the honest answer to "why did nothing merge / nothing get assigned / nothing run?" is very often a permission that was withheld or an autonomy that was paused, not a failure to try.',
    parameters: obj({ projectId: N }, ['projectId']),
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
    tool: 'manager.enable', mutates: true,
    description: 'ENABLE THE AI MANAGER for a project so it can autonomously dispatch agents, assign tickets, and manage the board. This is the switch that turns on agent execution — while it is off, no autonomous runs are dispatched regardless of ticket state. To turn it off use manager.disable; to tune it use manager.configure.',
    parameters: obj({ projectId: N }, ['projectId']),
    run: (ctx, a) => putManagerConfig(ctx, a.projectId, { enabled: true }),
  },
  {
    tool: 'manager.disable', mutates: true,
    description: 'DISABLE THE AI MANAGER for a project, stopping all autonomous agent dispatch, auto-assignment, and board management.',
    parameters: obj({ projectId: N }, ['projectId']),
    run: (ctx, a) => putManagerConfig(ctx, a.projectId, { enabled: false }),
  },
  {
    tool: 'manager.configure', mutates: true,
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
    tool: 'tickets.lifecycle', mutates: false,
    description: 'THE CHAIN OF CUSTODY for ONE ticket: every lifecycle event in order — created, auto-run decision (dispatched or the exact gate that declined it), run started/completed/failed, each lane move with who moved it — where every event names the source table it was read from, so it is evidence rather than narration. Plus a verdict: autonomous vs human lane hops, runs dispatched/completed/failed, whether it reached a terminal lane, whether it is stalled and the LIVE gate holding it right now. Use this to answer "why is THIS ticket stuck?" and to tell an agent-driven ticket from a human-driven one.',
    parameters: obj({ taskId: N }, ['taskId']),
    method: 'GET', path: (a) => `/api/tasks/${idArg(a.taskId, 'taskId')}/lifecycle`,
  }),
];

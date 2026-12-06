/**
 * Group `agents` — work that starts agent runs.
 *
 * The `manual` entries `dispatch` (they spend model tokens on tenants' own plans), so the Operations
 * page confirms before running one. The `event` entries are run by the write that creates the work
 * (a ticket entering a runnable lane, a workflow settling, an audit finding saving).
 */
import type { OperationDef } from '../operationRegistry';
import { counted, described, tally } from '../operationResult';
import { AuditRunner } from '../../tools/AuditRunner';
import { ToolService } from '../../tools/ToolService';
import { TaskService } from '../../task/TaskService';
import { TaskRepository } from '../../../infrastructure/repositories/TaskRepository';
import { ProjectRepository } from '../../../infrastructure/repositories/ProjectRepository';
import { runAgentBenchmarkSweep } from '../../eval/agentBenchmarkSweep';
import { runValidatorReviewSweep } from '../../validation/validationDispatch';
import { runSecurityAuditSweep } from '../../security/securityDispatch';
import { describeSpecialistSweep, runSpecialistEvalSweep } from '../../llm/specialists/evalSweep';
import { runWebScanSweep } from '../../security/webSecurityScan';
import { runAutonomousExecutionSweep } from '../../runtime/autonomousExecutionSweep';
import { runDeferredDispatchSweep } from '../../runtime/deferredDispatchSweep';
import { dispatchCloudRunForTask } from '../../runtime/dispatchCloudRun';
import { runManagerSweep } from '../../manager/runManagerSweep';
import { runParkedWorkflowSweep } from '../../swimlane/resumeParkedWorkflows';
import { MINUTE_MS } from '../../../domain/shared/time';
import { BATCH_SIZES } from '../batchSizes';

const LANE_ENTRY = 'api/src/application/swimlane/laneEntryTrigger.ts';
const RUN_SETTLE = 'api/src/buildRuntimeService.ts';

export const AGENTS_OPERATIONS: readonly OperationDef[] = [
  {
    key: 'agent-benchmark', group: 'agents', mode: 'manual', dispatches: true,
    // It spends model tokens on the tenant's own plan, so it declares that.
    description: "Run each workspace's fixed benchmark set so agent quality is a series, not an anecdote.",
    run: async ({ env, db }) => tally(await runAgentBenchmarkSweep(env, db), ['tenants', 'attempts']),
  },
  {
    key: 'validator', group: 'agents', mode: 'manual', dispatches: true,
    description: "Re-review each tenant's Done items against the codebase; gaps become GAP tasks.",
    run: async ({ env, db }) => tally(await runValidatorReviewSweep(env, db), ['tenantsWithValidator', 'dispatched']),
  },
  {
    key: 'security', group: 'agents', mode: 'manual', dispatches: true,
    description: 'Dispatch a SOC 2 audit per tenant that has a Security agent; findings become restricted tasks.',
    run: async ({ env, db }) => tally(await runSecurityAuditSweep(env, db), ['tenantsWithSecurityAgent', 'dispatched']),
  },
  {
    key: 'specialist-evals', group: 'agents', mode: 'manual', dispatches: true,
    // Cost lever E2: re-score every specialist candidate on its job's held-out eval set against the
    // frontier reference; admit at >= 0.9 of frontier, revoke on drift. Spends gateway tokens.
    description: 'Specialist admissions: score small models per narrow job against frontier references, admit at frontier parity, revoke on drift.',
    run: async ({ env, db }) => described(describeSpecialistSweep(await runSpecialistEvalSweep(env, db))),
  },
  {
    key: 'webscan', group: 'agents', mode: 'manual',
    description: 'Re-scan every project with a website target so posture drift is caught unprompted.',
    run: async ({ env, db }) => tally(await runWebScanSweep(env, db), ['projectsWithTarget', 'scanned', 'findingsFiled', 'skippedOverCap']),
  },

  // ── event: the write that creates the work runs it ────────────────────────────────────────
  {
    key: 'auto-exec', group: 'agents', mode: 'event', triggeredBy: LANE_ENTRY, dispatches: true, minIntervalMs: MINUTE_MS,
    description: 'Start every agent-owned non-terminal ticket that has no live run (token-gated); run at lane entry and at run settle.',
    batchSize: BATCH_SIZES['auto-exec'],
    run: async ({ env, budget, batchSize }) => {
      const r = await runAutonomousExecutionSweep(env, budget, { batchSize });
      return counted({
        dispatched: r.dispatched, candidates: r.candidates, tokenBlockedTenants: r.tokenBlockedTenants,
        pendingUnderBlocked: r.pendingUnderBlockedTenants, upgradeEmails: r.upgradeEmailsSent,
      });
    },
  },
  {
    key: 'deferred-dispatch', group: 'agents', mode: 'event', triggeredBy: RUN_SETTLE, dispatches: true, minIntervalMs: MINUTE_MS,
    description: "Claim the parked one-shot dispatches (CI auto-fix, incident, security, validation) that admission deferred, re-dispatch each with exponential backoff while it stays deferred, and abandon one that is refused for good or older than six hours (running its dispatcher's own cleanup).",
    batchSize: BATCH_SIZES['deferred-dispatch'],
    run: async ({ env, budget, batchSize }) => tally(await runDeferredDispatchSweep(env, budget, dispatchCloudRunForTask, { batchSize }), ['claimed', 'started', 'stillDeferred', 'abandoned']),
  },
  {
    key: 'manager', group: 'agents', mode: 'event', triggeredBy: LANE_ENTRY, dispatches: true, minIntervalMs: 5 * MINUTE_MS,
    batchSize: BATCH_SIZES['manager'],
    description: 'AI Manager pass: score + rank the backlog, assign unowned work, triage stalls (PR conduct and merge are their own operations).',
    run: async ({ env, budget, batchSize }) => {
      const r = await runManagerSweep(env, budget, { batchSize });
      return counted({
        projects: r.projects, managed: r.managed, notReached: r.notReached, scored: r.scored, ranked: r.ranked,
        assigned: r.assigned, prsMerged: r.prsMerged, dispatched: r.dispatched, remediated: r.remediated,
        remediationDeferred: r.remediationDeferred, tokenBlocked: r.tokenBlockedTenants,
      });
    },
  },
  {
    key: 'wf-gate', group: 'agents', mode: 'event', triggeredBy: 'api/src/application/workflow/cloudExecutor.ts',
    description: 'Resume tickets parked on a run_workflow lane action whose workflow has settled (run at workflow settle).',
    run: async ({ env }) => tally(await runParkedWorkflowSweep(env), ['parked', 'resumed', 'errors']),
  },
  {
    key: 'audit-remediation', group: 'agents', mode: 'event', triggeredBy: 'api/src/application/tools/AuditRunner.ts',
    description: 'Retry saved audit findings until their remediation tickets and report are persisted (run at audit save).',
    run: async ({ env, db }) => {
      const runner = new AuditRunner(db, new ToolService(db), new TaskService(new TaskRepository(db), new ProjectRepository(db)));
      return counted({ completed: await runner.retryPending(env) });
    },
  },
];

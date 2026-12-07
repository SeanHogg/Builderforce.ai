/**
 * The Operations application port — what the superadmin routes call, so a route never reads KV,
 * the registry or `operation_runs` itself.
 *
 *   buildOperationsOverview  the page: indicators and every operation's last run, all from KV (never Neon)
 *   setOperationEnabled      the per-operation switch
 *   runOperationAsAdmin      one operation run, refusing a dispatching one without confirmation
 *   recordOperationAudit     the operator-trail row for a switch change or a run
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { writeAdminAudit, type AdminAuditOpts } from '../../infrastructure/audit/adminAudit';
import type {
  OperationRunResult,
  OperationsOverview,
  OperationTrigger,
  OperationView,
} from '@builderforce/operations-contract';
import { cronSweepEnabled, readCronControls, writeCronControl } from '../runtime/cronControls';
import { findOperation, OPERATION_GROUPS, OPERATIONS, type OperationDef } from './operationRegistry';
import { invalidateLastRuns } from './operationRunsRepository';
import { readLastRunSummaries } from './lastRunSummaries';
import { runOperation } from './runOperation';
import { readDueIndicator, readScheduleStall, readWorkWaitingSince } from './workIndicators';

function viewOf(
  def: OperationDef,
  env: Env,
  controls: Readonly<Record<string, boolean>>,
  lastRun: OperationView['lastRun'],
  nowMs: number,
): OperationView {
  const staleAfterMs = def.staleAfterMs ?? null;
  const lastMs = lastRun ? Date.parse(lastRun.startedAt) : null;
  return {
    key: def.key,
    group: def.group,
    mode: def.mode,
    after: def.after ?? null,
    skipIfAfterFailed: Boolean(def.skipIfAfterFailed),
    dispatches: Boolean(def.dispatches),
    available: def.available ? def.available(env) : true,
    enabled: cronSweepEnabled(controls, def.key),
    staleAfterMs,
    stale: staleAfterMs !== null && (lastMs === null || nowMs - lastMs > staleAfterMs),
    lastRun,
  };
}

async function readViews(env: Env, nowMs: number): Promise<OperationView[]> {
  const [controls, lastRuns] = await Promise.all([readCronControls(env), readLastRunSummaries(env)]);
  return OPERATIONS.map((def) => viewOf(def, env, controls, lastRuns.get(def.key) ?? null, nowMs));
}

/** The whole page from KV: opening it does not wake Neon (§4). */
export async function buildOperationsOverview(env: Env, nowMs: number = Date.now()): Promise<OperationsOverview> {
  const [views, waiting, due, stalled] = await Promise.all([
    readViews(env, nowMs),
    readWorkWaitingSince(env),
    readDueIndicator(env),
    readScheduleStall(env),
  ]);
  return {
    indicators: { workWaitingSince: waiting, ...due, stalled },
    groups: OPERATION_GROUPS.map((group) => ({ group, operations: views.filter((view) => view.group === group) })),
  };
}

/** Flip one switch. `null` = unknown key. Throws when the switch cannot be persisted (KV unbound). */
export async function setOperationEnabled(env: Env, key: string, enabled: boolean): Promise<OperationView | null> {
  const def = findOperation(key);
  if (!def) return null;
  const controls = await writeCronControl(env, key, enabled);
  const lastRuns = await readLastRunSummaries(env);
  return viewOf(def, env, controls, lastRuns.get(key) ?? null, Date.now());
}

export type AdminRunOutcome =
  | { kind: 'unknown' }
  | { kind: 'confirm_required' }
  | { kind: 'ran'; result: OperationRunResult };

export interface AdminRunInput {
  actorUserId: string | null;
  trigger?: Extract<OperationTrigger, 'manual' | 'group'>;
  confirm?: boolean;
}

export async function runOperationAsAdmin(env: Env, db: Db, key: string, input: AdminRunInput): Promise<AdminRunOutcome> {
  const def = findOperation(key);
  if (!def) return { kind: 'unknown' };
  if (def.dispatches && input.confirm !== true) return { kind: 'confirm_required' };
  const { detail: _detail, ...result } = await runOperation(def, {
    env, db, actorUserId: input.actorUserId, trigger: input.trigger ?? 'manual',
  });
  await invalidateLastRuns(env);
  return { kind: 'ran', result };
}

/** One `admin_audit_log` row for an Operations action, so the route never reaches the audit writer itself. */
export function recordOperationAudit(db: Db, event: string, actorId: string | null, opts: AdminAuditOpts): Promise<void> {
  return writeAdminAudit(db, event, actorId, opts);
}

/**
 * The schedule kinds `dueSchedules` serves — DATA, one entry per time-driven table.
 * Adding a scheduled surface is a new entry here (the cron gate's probe list is
 * derived from this registry), not a new select/update pair in a sweep.
 *
 * ORDER IS LOAD-BEARING: the cron gate publishes one probe column per kind, in this
 * order, and its stall test feeds them positionally. Append, never reorder.
 */
import { inArray } from 'drizzle-orm';
import { ceremonySchedules, qaSchedules, reportSchedules, workflowTriggers } from '../../infrastructure/database/schema';
import { DAY_MS } from '../../domain/shared/time';
import type { DueScheduleKind } from './dueSchedules';

/** `schedule` + `rss` triggers; a NULL next run is never due, and a malformed cron disarms the row. */
export const WORKFLOW_TRIGGER_SCHEDULES = {
  name: 'workflow_triggers',
  table: workflowTriggers,
  id: workflowTriggers.id,
  tenantId: workflowTriggers.tenantId,
  enabled: workflowTriggers.enabled,
  nextRunAt: workflowTriggers.nextRunAt,
  unarmedIsDue: false,
  where: inArray(workflowTriggers.triggerType, ['schedule', 'rss']),
  limit: 200,
  disable: {},
  invalidCron: 'disarm',
  unsatisfiableRetryMs: null,
} satisfies DueScheduleKind<typeof workflowTriggers>;

/** Ceremonies: armed at create/enable time; a bad cron retries in a day rather than wedging the row. */
export const CEREMONY_SCHEDULES = {
  name: 'ceremony_schedules',
  table: ceremonySchedules,
  id: ceremonySchedules.id,
  tenantId: ceremonySchedules.tenantId,
  enabled: ceremonySchedules.enabled,
  nextRunAt: ceremonySchedules.nextRunAt,
  unarmedIsDue: false,
  limit: 25,
  disable: {},
  invalidCron: { retryMs: DAY_MS },
  unsatisfiableRetryMs: DAY_MS,
} satisfies DueScheduleKind<typeof ceremonySchedules>;

/** Report digests: a NULL next run is due (first send); their cadence is not a cron, so cron policy is moot. */
export const REPORT_SCHEDULES = {
  name: 'report_schedules',
  table: reportSchedules,
  id: reportSchedules.id,
  tenantId: reportSchedules.tenantId,
  enabled: reportSchedules.isEnabled,
  nextRunAt: reportSchedules.nextRunAt,
  unarmedIsDue: true,
  limit: 200,
  disable: { isEnabled: false },
  invalidCron: 'disarm',
  unsatisfiableRetryMs: null,
} satisfies DueScheduleKind<typeof reportSchedules>;

/** QA exploration: a NULL next run is due, so a malformed cron DISABLES the row instead of leaving it due forever. */
export const QA_SCHEDULES = {
  name: 'qa_schedules',
  table: qaSchedules,
  id: qaSchedules.id,
  tenantId: qaSchedules.tenantId,
  enabled: qaSchedules.enabled,
  nextRunAt: qaSchedules.nextRunAt,
  unarmedIsDue: true,
  limit: 25,
  disable: { enabled: false },
  invalidCron: 'disarm',
  unsatisfiableRetryMs: DAY_MS,
} satisfies DueScheduleKind<typeof qaSchedules>;

/** Every kind, in cron-gate probe order. */
export const DUE_SCHEDULE_KINDS: readonly DueScheduleKind[] = [
  WORKFLOW_TRIGGER_SCHEDULES,
  CEREMONY_SCHEDULES,
  REPORT_SCHEDULES,
  QA_SCHEDULES,
];

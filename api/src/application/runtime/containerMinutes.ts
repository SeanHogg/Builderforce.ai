import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessions, executions, qaExplorations, stageSandboxRuns } from '../../infrastructure/database/schema';
import type { Env } from '../../env';
import { accountLedger } from '../kernel/accountLedger';
import { CONTAINER_MINUTES } from '../kernel/denominations';
import { workspaceAccount } from '../kernel/ledgerAccount';
import { containerMinutesGate } from '../credits/containerMinutesGate';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { ContainerSpan } from './containerSpan';
import { SESSION_SCHEDULE_PREFIX } from '../schedule/sessionScheduleInstance';

/**
 * Container time, as a ledger spend.
 *
 * A Cloudflare Container bills by the minute it runs, and a Container Durable Object is
 * told exactly twice — `onStart` and `onStop`. The relay layer turns that pair into a
 * {@link ContainerSpan}; this module writes it as one `container_minutes` spend against
 * the workspace that owns the run. The plan's allowance and the credit overage are read
 * from that ledger; nothing here prices a minute.
 *
 * The container does not know its tenant: it is named for the run it serves
 * (`exec:<executionId>`, `qa-exec:<id>`, `stage-sandbox:<id>`). The tenant is resolved from
 * that run's own row, by the instance-name prefix, so no dispatcher has to stamp it. A span
 * whose instance names no run (a web scan, a managed host, a media render) belongs to no
 * workspace's allowance and is not recorded.
 */

/** How a run's tenant is found from the part of the instance name after its prefix. */
type TenantLookup = (db: Db, ref: string) => Promise<number | null>;

const firstTenant = (rows: Array<{ tenantId: number }>): number | null => rows[0]?.tenantId ?? null;

/** Instance-name prefix → the run row that owns the container. Data, so a new container kind is one entry. */
const TENANT_OF_INSTANCE: Record<string, TenantLookup> = {
  'exec:': async (db, ref) => {
    const id = Number(ref);
    if (!Number.isInteger(id)) return null;
    return firstTenant(await db.select({ tenantId: executions.tenantId }).from(executions).where(eq(executions.id, id)).limit(1));
  },
  'qa-exec:': async (db, ref) =>
    firstTenant(await db.select({ tenantId: qaExplorations.tenantId }).from(qaExplorations).where(eq(qaExplorations.id, ref)).limit(1)),
  'stage-sandbox:': async (db, ref) =>
    firstTenant(await db.select({ tenantId: stageSandboxRuns.tenantId }).from(stageSandboxRuns).where(eq(stageSandboxRuns.id, ref)).limit(1)),
  // A scheduled Creation Session's run container (`SessionContainerDO`, Agent World phase F).
  [SESSION_SCHEDULE_PREFIX]: async (db, ref) =>
    firstTenant(await db.select({ tenantId: creationSessions.tenantId }).from(creationSessions).where(eq(creationSessions.id, ref)).limit(1)),
};

/** The workspace a container instance runs for, or null when its name does not say. */
export async function tenantOfContainerInstance(db: Db, instance: string | null): Promise<number | null> {
  if (!instance) return null;
  for (const [prefix, lookup] of Object.entries(TENANT_OF_INSTANCE)) {
    if (instance.startsWith(prefix)) return lookup(db, instance.slice(prefix.length));
  }
  return null;
}

const containerLedger = accountLedger(CONTAINER_MINUTES, 'container-minutes');

/**
 * Record a span as a `container_minutes` spend. Idempotent: the reference is the instance
 * and its start instant, so a redelivered `onStop` cannot bill twice. Returns false when the
 * span belongs to no workspace or was already recorded.
 */
export async function recordContainerMinutes(db: Db, env: Env, span: ContainerSpan): Promise<boolean> {
  const tenantId = await tenantOfContainerInstance(db, span.instance);
  if (tenantId === null) return false;
  const spanReference = `container:${span.instance}:${span.startedAtMs}`;
  const recorded = await containerLedger.debit(db, env, workspaceAccount(tenantId), {
    tenantId,
    amount: span.minutes,
    reference: spanReference,
    memo: `${span.kind} container, ${span.minutes} min`,
    metadata: { kind: span.kind, instance: span.instance, startedAtMs: span.startedAtMs, stoppedAtMs: span.stoppedAtMs },
  });
  if (recorded) await settleOverage(db, env, tenantId, span.minutes, spanReference);
  return recorded;
}

/**
 * Minutes past the plan allowance cost credits: charge the recorded span's overage under
 * the span's own reference (so a redelivery cannot charge twice). A failure is reported, not
 * thrown: the span is already recorded, and the overage is recoverable from the ledger.
 */
async function settleOverage(db: Db, env: Env, tenantId: number, minutes: number, spanReference: string): Promise<void> {
  try {
    await containerMinutesGate.settleSpan(db, env, { tenantId, minutes, spanReference });
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/runtime/containerMinutes.ts', operation: 'settleOverage', context: { tenantId, spanReference },
    });
  }
}

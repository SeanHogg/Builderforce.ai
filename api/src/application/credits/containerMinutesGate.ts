/**
 * THE CONTAINER-MINUTES GATE — the allowance a shell run draws on, and the credits it costs
 * past it.
 *
 * A container's running time is recorded by the relay layer as `container_minutes` spends on
 * the workspace account (`runtime/containerMinutes.ts`); nothing there prices a minute. This
 * port reads that ledger: the plan allowance is `containerMinutesMonthlyPerSeat` x seats, the
 * usage is the month's recorded spends, and minutes past the allowance debit credits through
 * `chargeFor` (never a price of its own). A run is refused with 402
 * `container_minutes_exhausted` only when the allowance is used AND the credits cannot cover
 * the next minute.
 *
 * The decision is {@link containerMinutesStatus}, pure; the port reads the facts around it.
 */
import { and, eq, gte, sql } from 'drizzle-orm';
import type { PlanLimitRefusalInput } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { ledgerEntries, tenants } from '../../infrastructure/database/schema';
import { resolveContainerMinutesMonthly } from '../../domain/tenant/PlanLimits';
import { UNLIMITED } from '../../domain/tenant/limitResolver';
import { effectivePlanOf, loadTenantPlanRow } from '../tenant/tenantPlanSnapshot';
import { tenantHasLimitsExemptMember } from '../llm/tenantTokenAvailability';
import { utcMonthStart } from '../llm/tokenUsage';
import { CONTAINER_MINUTES } from '../kernel/denominations';
import { workspaceAccount } from '../kernel/ledgerAccount';
import { chargeFor, creditsOf, type ChargeLine } from '../pricing/chargeFor';
import { creditsForContainerMinutes } from '../pricing/apiPriceCard';
import { aiCreditsWallet } from './creditLedger';
import { containerMinutesExhausted } from './creditRefusals';

export interface ContainerMinutesStatus {
  /** Minutes the plan includes this month; -1 = unlimited. */
  allowance: number;
  /** Minutes recorded this month. */
  used: number;
  /** Minutes past the allowance (0 while inside it). */
  overageMinutes: number;
  /** The allowance is used and the credits cannot pay for the next minute. */
  blocked: boolean;
}

/** Pure: where a workspace stands against its allowance, given what its credits can cover. */
export function containerMinutesStatus(input: { allowance: number; used: number; creditBalance: number }): ContainerMinutesStatus {
  if (input.allowance === UNLIMITED) return { allowance: UNLIMITED, used: input.used, overageMinutes: 0, blocked: false };
  const overageMinutes = Math.max(0, input.used - input.allowance);
  const insideAllowance = input.used < input.allowance;
  const blocked = !insideAllowance && input.creditBalance < creditsForContainerMinutes(1);
  return { allowance: input.allowance, used: input.used, overageMinutes, blocked };
}

/** Minutes this workspace's containers have run since `since`, from the recorded spends. */
export async function usedContainerMinutes(db: Db, tenantId: number, since: Date): Promise<number> {
  const account = workspaceAccount(tenantId);
  const [row] = await db
    .select({ total: sql<string>`coalesce(-sum(${ledgerEntries.amount}), 0)` })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, tenantId),
      eq(ledgerEntries.accountKind, account.kind),
      eq(ledgerEntries.accountRef, account.ref),
      eq(ledgerEntries.denomination, CONTAINER_MINUTES),
      eq(ledgerEntries.entryKind, 'spend'),
      gte(ledgerEntries.occurredAt, since),
    ));
  return Math.max(0, Math.round(Number(row?.total ?? 0)));
}

/** The seats a tenant pays for; at least one. */
async function seatsOf(db: Db, tenantId: number): Promise<number> {
  const [row] = await db.select({ seats: tenants.seatCount }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return Math.max(1, row?.seats ?? 1);
}

/** The port a shell-run dispatcher and the span recorder depend on. */
export interface ContainerMinutesGate {
  /** A refusal when no shell run may start, or null. Workspaces operated by a usage-limits-exempt member (by default, a superadmin) are never gated. */
  check(db: Db, env: Env, tenantId: number): Promise<PlanLimitRefusalInput | null>;
  /**
   * Charge the credits for the part of a recorded span that fell past the allowance.
   * Idempotent on `spanReference`; returns the lines written (empty inside the allowance).
   */
  settleSpan(db: Db, env: Env, input: { tenantId: number; minutes: number; spanReference: string }): Promise<ChargeLine[]>;
}

async function readFacts(db: Db, env: Env, tenantId: number) {
  const row = await loadTenantPlanRow(env, tenantId, db);
  const plan = effectivePlanOf(row);
  const allowance = resolveContainerMinutesMonthly({
    effectivePlan: plan,
    limitsEffectiveFrom: row?.limitsEffectiveFrom ?? null,
    tenantUsageOverride: row?.tenantUsageOverride ?? null,
    seats: await seatsOf(db, tenantId),
  });
  return { plan, allowance };
}

export const containerMinutesGate: ContainerMinutesGate = {
  async check(db, env, tenantId) {
    if (await tenantHasLimitsExemptMember(db, tenantId, env)) return null;
    const { plan, allowance } = await readFacts(db, env, tenantId);
    if (allowance === UNLIMITED) return null;
    const used = await usedContainerMinutes(db, tenantId, utcMonthStart());
    const status = containerMinutesStatus({ allowance, used, creditBalance: await aiCreditsWallet.balance(db, env, tenantId) });
    return status.blocked ? containerMinutesExhausted(plan, { used, limit: allowance }) : null;
  },

  async settleSpan(db, env, { tenantId, minutes, spanReference }) {
    const { plan, allowance } = await readFacts(db, env, tenantId);
    if (allowance === UNLIMITED) return [];
    // The span is already recorded, so `usedAfter` includes it: the minutes past the
    // allowance that THIS span contributed are what it adds beyond the line it crossed.
    const usedAfter = await usedContainerMinutes(db, tenantId, utcMonthStart());
    const overageMinutes = Math.min(minutes, Math.max(0, usedAfter - allowance));
    const lines = chargeFor({ kind: 'container_minutes', surface: 'app', overageMinutes }, { plan });
    const credits = creditsOf(lines);
    if (credits > 0) {
      await aiCreditsWallet.debit(db, env, {
        tenantId,
        amount: credits,
        reference: `${spanReference}:credits`,
        memo: 'AI credits: container minutes',
        metadata: { reason: 'container_minutes', overageMinutes },
      });
    }
    return lines;
  },
};

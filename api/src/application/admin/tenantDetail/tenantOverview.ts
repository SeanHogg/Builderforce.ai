/**
 * THE WORKSPACE OVERVIEW and its TEAMS — the drawer's first and last tabs.
 *
 * The overview reads the plan through the directory's own projection (`tenantBillingState`), the
 * wallets through each prepaid product's own wallet (one balance per distinct wallet, so the plan
 * allowance and bought credits — one wallet — show once), and storage through the cap the guard
 * enforces (`tenantStorageStatus`), so nothing here re-derives a rule.
 */
import { asc, eq, inArray } from 'drizzle-orm';
import { TENANT_WALLET_KINDS, type TenantOverview, type TenantTeams, type TenantWalletKind } from '@builderforce/operations-contract';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { teamMembers, teams, tenants } from '../../../infrastructure/database/schema';
import { PREPAID_PACK_PRODUCTS } from '../../billing/prepaidPackProducts';
import { tenantStorageStatus } from '../../storage/tenantStorageCap';
import { tenantBillingState } from '../adminTenantBilling';
import { listTenantRecipients } from '../../tenant/tenantRecipients';
import { loadTenantPaymentIdentity } from './tenantPaymentIdentity';

const iso = (value: Date | string | null): string | null => (value == null ? null : new Date(value).toISOString());
const isWalletKind = (kind: string): kind is TenantWalletKind => (TENANT_WALLET_KINDS as readonly string[]).includes(kind);

/** One product per distinct wallet, in the contract's order (two products sharing a wallet show once). */
const WALLET_PRODUCTS = TENANT_WALLET_KINDS
  .map((kind) => PREPAID_PACK_PRODUCTS.find((product) => product.kind === kind))
  .filter((product): product is NonNullable<typeof product> => Boolean(product && isWalletKind(product.kind)))
  .filter((product, index, all) => all.findIndex((other) => other.wallet === product.wallet) === index);

export async function loadTenantOverview(env: Env, db: Db, tenantId: number): Promise<TenantOverview | null> {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!tenant) return null;
  const [identity, owners, storage, wallets] = await Promise.all([
    loadTenantPaymentIdentity(db, tenantId),
    listTenantRecipients(db, tenantId, ['owner']),
    tenantStorageStatus(db, tenantId, env),
    Promise.all(WALLET_PRODUCTS.map(async (product) => ({
      kind: product.kind as TenantWalletKind,
      balance: await product.wallet.balance(db, env, tenantId),
    }))),
  ]);
  const state = tenantBillingState(tenant);
  return {
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      status: tenant.status,
      plan: tenant.plan,
      effectivePlan: state.effectivePlan,
      isPaid: state.isPaid,
      isTrialing: state.isTrialing,
      billingStatus: tenant.billingStatus,
      billingCycle: tenant.billingCycle ?? null,
      seatCount: tenant.seatCount ?? null,
      trialEndsAt: state.trialEndsAt,
      billingEmail: tenant.billingEmail ?? null,
    },
    legacyLimits: {
      onLegacyLimits: state.legacyLimits,
      limitsEffectiveFrom: iso(tenant.limitsEffectiveFrom),
      tokenDailyLimitOverride: tenant.tenantUsageOverride ?? null,
      premiumOverride: tenant.premiumOverride,
    },
    stripe: { customerIds: identity?.customerIds ?? [], subscriptionId: tenant.externalSubscriptionId ?? null },
    wallets,
    storage: storage ? { usedBytes: storage.usedBytes, capBytes: storage.capBytes } : null,
    owners: owners.map((owner) => ({ userId: owner.userId, email: owner.email, displayName: owner.displayName ?? null })),
  };
}

/** The workspace's teams with their members, in TWO statements (no N+1). */
export async function loadTenantTeams(db: Db, tenantId: number): Promise<TenantTeams> {
  const rows = await db
    .select({ id: teams.id, name: teams.name, description: teams.description, archivedAt: teams.archivedAt })
    .from(teams).where(eq(teams.tenantId, tenantId)).orderBy(asc(teams.name));
  if (rows.length === 0) return { teams: [] };
  const members = await db
    .select({
      id: teamMembers.id, teamId: teamMembers.teamId, kind: teamMembers.memberKind,
      ref: teamMembers.memberRef, name: teamMembers.memberName, addedAt: teamMembers.addedAt,
    })
    .from(teamMembers)
    .where(inArray(teamMembers.teamId, rows.map((row) => row.id)))
    .orderBy(asc(teamMembers.memberName));
  return {
    teams: rows.map((team) => ({
      id: team.id,
      name: team.name,
      description: team.description ?? null,
      archivedAt: iso(team.archivedAt),
      members: members
        .filter((member) => member.teamId === team.id)
        .map((member) => ({ id: member.id, kind: String(member.kind), ref: member.ref, name: member.name, addedAt: iso(member.addedAt) as string })),
    })),
  };
}

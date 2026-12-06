/**
 * The Spawn account at a glance — what the website's account page and the desktop
 * app's header both show: may this person build, and with how many credits.
 *
 * Age, membership and balance are each read through their own cached reader. The
 * recent-activity list is a bounded (20-row), indexed read of one ledger account,
 * served fresh on purpose: it is the receipt a player checks right after a build or
 * a purchase, and a cached receipt that lags the balance above it reads as an error.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import {
  MIN_BUILD_CREDITS, SPAWN_CREDIT_PACKS, SPAWN_MIN_AGE, SPAWN_PLAN, SPAWN_TRIAL_CREDITS, SPAWN_TRIAL_DAYS, TYPICAL_BUILD_CREDITS,
} from './spawnCatalog';
import { spawnAgeStatus, type SpawnAgeStatus } from './spawnAge';
import { getSpawnMembership, membershipCanBuild, type SpawnMembershipStatus } from './spawnMembership';
import { personHadTrial, spawnTrialView, type SpawnTrialView } from './spawnTrial';
import { aiCreditsWallet } from '../credits/creditLedger';
import type { PrepaidStatementRow } from '../kernel/prepaidBalance';

interface SpawnAccountView {
  age: SpawnAgeStatus;
  minAge: number;
  membership: SpawnMembershipStatus;
  monthlyCents: number;
  balance: number;
  /** True when every gate is open: the builder will accept a request. */
  canBuild: boolean;
  /** Does the membership open the builder — paid, or a trial inside its week? The one
   *  answer both clients read, so neither re-derives which statuses count. */
  membershipOpen: boolean;
  trial: SpawnTrialView;
  /** The free trial's length and credits — public, so the landing page can say them. */
  trialDays: number;
  trialCredits: number;
  packs: Array<{ id: string; cents: number; credits: number; estimatedBuilds: number }>;
  activity: PrepaidStatementRow[];
}

/** The price list alone — public, for the landing page. */
export function spawnPriceList(): Pick<SpawnAccountView, 'minAge' | 'monthlyCents' | 'packs' | 'trialDays' | 'trialCredits'> {
  return {
    minAge: SPAWN_MIN_AGE,
    monthlyCents: SPAWN_PLAN.monthlyCents,
    trialDays: SPAWN_TRIAL_DAYS,
    trialCredits: SPAWN_TRIAL_CREDITS,
    packs: SPAWN_CREDIT_PACKS.map((pack) => ({ ...pack, estimatedBuilds: Math.floor(pack.credits / TYPICAL_BUILD_CREDITS) })),
  };
}

export async function spawnAccount(
  db: Db,
  env: Env,
  input: { tenantId: number; userId: string },
): Promise<SpawnAccountView> {
  const [age, membership, balance, activity, personUsed] = await Promise.all([
    spawnAgeStatus(db, env, input.userId),
    getSpawnMembership(db, env, input.tenantId),
    aiCreditsWallet.balance(db, env, input.tenantId),
    aiCreditsWallet.statement(db, input.tenantId, 20),
    personHadTrial(db, env, input.userId),
  ]);
  return {
    ...spawnPriceList(),
    age,
    membership: membership.status,
    balance,
    canBuild: age === 'ok' && membershipCanBuild(membership.status) && balance >= MIN_BUILD_CREDITS,
    membershipOpen: membershipCanBuild(membership.status),
    trial: spawnTrialView(membership, personUsed),
    activity,
  };
}

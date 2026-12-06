/**
 * SPAWN'S PRICE LIST — what a membership costs and what each credit pack buys.
 *
 * Spawn (`spawn.builderforce.ai`) is the Roblox game builder for players 13 and up.
 * A membership is $1.99 a month and opens the builder; the building itself is paid
 * from the prepaid AI-credit wallet topped up in four fixed packs. Packs, not an amount
 * field, for the reason `commsPacks.ts` gives: a free-text amount is a price the
 * buyer sets, and fixed packs make `assertCovers` a real check. The pack flow itself is
 * `billing/prepaidPacks.ts`; `spawnPacks.ts` is this catalog as its Spawn entry.
 *
 * Credits are Builderforce's one AI-credit unit, the same wallet every paid call spends from
 * (`credits/creditLedger.ts`): a build spends what its usage row costs, debited by the shared
 * usage writer. Packs carry no bonus, so the number shown is the number granted.
 */

export const SPAWN_PLAN = {
  /** US cents charged each month. */
  monthlyCents: 199,
  currency: 'USD',
} as const;

/** Roblox's own minimum for an account that chats; Spawn keeps the same line, and
 *  it is the COPPA line — nobody younger may hold an account that stores their work. */
export const SPAWN_MIN_AGE = 13;

interface SpawnCreditPack {
  id: string;
  /** US cents charged. */
  cents: number;
  /** AI credits granted. */
  credits: number;
}

export const SPAWN_CREDIT_PACKS: readonly SpawnCreditPack[] = [
  { id: 'spawn-10', cents: 1000, credits: 1_000 },
  { id: 'spawn-20', cents: 2000, credits: 2_000 },
  { id: 'spawn-50', cents: 5000, credits: 5_000 },
  { id: 'spawn-100', cents: 10000, credits: 10_000 },
];

export function spawnCreditPack(id: string): SpawnCreditPack | null {
  return SPAWN_CREDIT_PACKS.find((pack) => pack.id === id) ?? null;
}

/**
 * What a typical build costs in credits — shown as "about N builds" next to a pack, never
 * charged. A documented constant (a ~12k-token build on the coding pool), not a usage-ledger
 * read: no per-use-case median query exists, and a display estimate does not justify one.
 */
export const TYPICAL_BUILD_CREDITS = 8;

/**
 * The least a wallet must hold to start a build. A build's cost is only known once the
 * model has answered, so this is the floor below which a build would very likely overdraw
 * rather than a price.
 */
export const MIN_BUILD_CREDITS = 3;

/**
 * The free trial: one per person, no card. SEVEN days — the 2025 paywall benchmarks
 * (Superwall/RevenueCat/Adapty) put 7-day trials at the top (5.2% vs 3.1% for 3-day),
 * 84% of 3-day cancellations land on day 0–1, and Spawn's buyer is a parent the
 * player has to reach: a week always contains a weekend.
 */
export const SPAWN_TRIAL_DAYS = 7;

/** The trial's credits: a small fixed grant, its own constant (not a plan allowance). */
export const SPAWN_TRIAL_CREDITS = 150;

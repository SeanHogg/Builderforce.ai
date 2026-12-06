/**
 * EXPIRY AND FIFO CONSUMPTION for a prepaid balance — pure, no database.
 *
 * A balance that never expires is a SUM. One that does is not: a spend eats grants
 * oldest-expiring first, and a grant whose `expiresAt` has passed contributes
 * nothing even if it was never fully spent. This is the ONE implementation; session
 * replay used to carry its own copy of it.
 *
 * Rows are the ledger's own movements for one account and denomination, with hold
 * rows already removed (holds are not grants or spends — `ledgerHolds.ts`).
 * A positive amount is a grant (it may carry `expiresAt`); a negative amount is a
 * spend or a refund clawback.
 *
 * Time matters for spends: a spend at time `t` can only consume a grant still live
 * at `t`. A spend that finds nothing live to eat becomes a DEFICIT that the next
 * grant absorbs — so with no expiry anywhere the result equals the plain SUM.
 */

export interface ExpiryRow {
  amount: number;
  occurredAt: Date;
  expiresAt: Date | null;
  reference: string | null;
  /** Tie-break for rows sharing an instant; ledger insertion order. */
  id?: number;
}

interface GrantState {
  reference: string | null;
  remaining: number;
  expiresAt: number;
}

export interface FifoResult {
  /** Live (unexpired) remainder across grants, minus any unabsorbed deficit. */
  balance: number;
  grants: readonly GrantState[];
}

const NEVER = Number.POSITIVE_INFINITY;

function chronological(rows: readonly ExpiryRow[]): ExpiryRow[] {
  return rows.slice().sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || (a.id ?? 0) - (b.id ?? 0));
}

/** Consume `need` from the grants live at `at`, oldest-expiring first; returns what was left unmet. */
function consume(grants: GrantState[], need: number, at: number): number {
  const live = grants
    .filter((grant) => grant.remaining > 0 && grant.expiresAt > at)
    .sort((a, b) => a.expiresAt - b.expiresAt);
  let left = need;
  for (const grant of live) {
    if (left <= 0) break;
    const take = Math.min(grant.remaining, left);
    grant.remaining -= take;
    left -= take;
  }
  return left;
}

/** Replay the movements chronologically. Pure; `now` decides what has lapsed. */
export function fifoBalance(rows: readonly ExpiryRow[], now: Date): FifoResult {
  const grants: GrantState[] = [];
  let deficit = 0;

  for (const row of chronological(rows)) {
    if (row.amount > 0) {
      let remaining = row.amount;
      const absorbed = Math.min(deficit, remaining);
      deficit -= absorbed;
      remaining -= absorbed;
      grants.push({ reference: row.reference, remaining, expiresAt: row.expiresAt ? row.expiresAt.getTime() : NEVER });
    } else if (row.amount < 0) {
      deficit += consume(grants, -row.amount, row.occurredAt.getTime());
    }
  }

  const nowMs = now.getTime();
  const live = grants.reduce((sum, grant) => sum + (grant.expiresAt > nowMs ? grant.remaining : 0), 0);
  return { balance: live - deficit, grants };
}

/** The spendable balance at `now`. */
export function spendableBalance(rows: readonly ExpiryRow[], now: Date): number {
  return fifoBalance(rows, now).balance;
}

/**
 * Unused remainder of ONE grant (a pack refund claws this back, not the whole wallet).
 * Zero once the grant has expired. Conservative: every spend is consumed FIFO across
 * every grant first, then this grant's leftover is read — a refund never claws back
 * units a later pack replaced.
 */
export function remainingOfGrant(rows: readonly ExpiryRow[], grantReference: string, now: Date): number {
  const own = rows.find((row) => row.amount > 0 && row.reference === grantReference);
  if (!own) return 0;
  if (own.expiresAt && own.expiresAt.getTime() <= now.getTime()) return 0;
  return Math.max(0, fifoBalance(rows, now).grants.find((grant) => grant.reference === grantReference)?.remaining ?? 0);
}

/** `from` plus `months` calendar months in UTC (the pack lifetime rule). */
export function addUtcMonths(from: Date, months: number): Date {
  const out = new Date(from.getTime());
  out.setUTCMonth(out.getUTCMonth() + months);
  return out;
}

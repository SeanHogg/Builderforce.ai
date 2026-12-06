/**
 * THE MONTHLY API STATEMENT — pure arithmetic over the month's ledger movements: opening balance,
 * top-ups, refunds and chargebacks, debits by reason, closing balance. No I/O (the repository reads
 * the rows; the mailer sends the result), so the figures are unit-testable and the page and the email
 * cannot disagree: both are THIS function's output.
 *
 * Hold rows are not movements (they are a reservation, released or settled into spend rows) and never
 * reach here. The closing balance is opening + every movement of the month.
 */

/** One bucket of the month's movements: an entry kind (and, for spends, the charge reason) with its signed total. */
export interface StatementMovement {
  /** `grant` | `spend` | `refund` | … — the ledger's `entry_kind`. */
  entryKind: string;
  /** A spend's charge reason (`tokens`, `request_fee`, …); null when the debit carried none. */
  reason: string | null;
  /** Signed whole cents: grants positive, spends and refunds negative. */
  cents: number;
}

export interface ApiStatement {
  /** `YYYY-MM` (UTC). */
  month: string;
  openingCents: number;
  topUpsCents: number;
  /** Negative (or zero): money that went back to the buyer. */
  refundsCents: number;
  /** Positive cents per reason, largest first. */
  debits: Array<{ reason: string; amountCents: number }>;
  closingCents: number;
}

/** Reason shown for a debit that recorded none. */
export const UNSPECIFIED_DEBIT_REASON = 'other';

export function composeStatement(month: string, openingCents: number, movements: readonly StatementMovement[]): ApiStatement {
  let topUps = 0;
  let refunds = 0;
  const debitByReason = new Map<string, number>();
  for (const movement of movements) {
    if (movement.entryKind === 'grant') topUps += movement.cents;
    else if (movement.entryKind === 'refund') refunds += movement.cents;
    else if (movement.entryKind === 'spend') {
      const reason = movement.reason ?? UNSPECIFIED_DEBIT_REASON;
      debitByReason.set(reason, (debitByReason.get(reason) ?? 0) - movement.cents);
    } else {
      // An adjustment or any other kind still moves the balance; it is shown with the top-ups when it adds
      // and with the refunds when it takes away, so the closing balance always adds up.
      if (movement.cents >= 0) topUps += movement.cents;
      else refunds += movement.cents;
    }
  }
  const debits = [...debitByReason.entries()]
    .map(([reason, amountCents]) => ({ reason, amountCents }))
    .sort((a, b) => b.amountCents - a.amountCents || a.reason.localeCompare(b.reason));
  const debitTotal = debits.reduce((sum, debit) => sum + debit.amountCents, 0);
  return {
    month,
    openingCents,
    topUpsCents: topUps,
    refundsCents: refunds,
    debits,
    closingCents: openingCents + topUps + refunds - debitTotal,
  };
}

/** True when the month moved nothing and opened empty: there is nothing to state. */
export function isEmptyStatement(statement: ApiStatement): boolean {
  return statement.openingCents === 0 && statement.topUpsCents === 0 && statement.refundsCents === 0 && statement.debits.length === 0;
}

/** `YYYY-MM` of the UTC month containing `date`. */
export const statementMonthOf = (date: Date): string => date.toISOString().slice(0, 7);

/** The UTC month before `date`'s, as `YYYY-MM`. */
export function previousStatementMonth(date: Date): string {
  return statementMonthOf(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1)));
}

/** `[start, end)` of a `YYYY-MM` month in UTC. Null when the text is not a month. */
export function statementMonthBounds(month: string): { start: Date; end: Date } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const index = Number(match[2]) - 1;
  return { start: new Date(Date.UTC(year, index, 1)), end: new Date(Date.UTC(year, index + 1, 1)) };
}

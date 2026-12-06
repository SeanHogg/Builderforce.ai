import { describe, expect, it } from 'vitest';
import {
  composeStatement, isEmptyStatement, previousStatementMonth, statementMonthBounds,
} from './apiStatement';

describe('composeStatement', () => {
  it('adds opening, top-ups, refunds and debits by reason up to the closing balance', () => {
    const statement = composeStatement('2026-11', 1_000, [
      { entryKind: 'grant', reason: null, cents: 2_500 },
      { entryKind: 'spend', reason: 'tokens', cents: -800 },
      { entryKind: 'spend', reason: 'request_fee', cents: -120 },
      { entryKind: 'spend', reason: null, cents: -30 },
      { entryKind: 'refund', reason: null, cents: -500 },
    ]);
    expect(statement).toEqual({
      month: '2026-11',
      openingCents: 1_000,
      topUpsCents: 2_500,
      refundsCents: -500,
      debits: [{ reason: 'tokens', amountCents: 800 }, { reason: 'request_fee', amountCents: 120 }, { reason: 'other', amountCents: 30 }],
      closingCents: 1_000 + 2_500 - 500 - 950,
    });
  });

  it('shows a closing balance below zero after a refund of spent money', () => {
    expect(composeStatement('2026-11', 0, [
      { entryKind: 'grant', reason: null, cents: 1_000 },
      { entryKind: 'spend', reason: 'tokens', cents: -900 },
      { entryKind: 'refund', reason: null, cents: -1_000 },
    ]).closingCents).toBe(-900);
  });

  it('detects a month with nothing to state', () => {
    expect(isEmptyStatement(composeStatement('2026-10', 0, []))).toBe(true);
    expect(isEmptyStatement(composeStatement('2026-10', 5, []))).toBe(false);
  });
});

describe('statement months', () => {
  it('names the previous month across a year boundary and bounds a month in UTC', () => {
    expect(previousStatementMonth(new Date('2027-01-15T00:00:00Z'))).toBe('2026-12');
    expect(statementMonthBounds('2026-02')).toEqual({ start: new Date('2026-02-01T00:00:00Z'), end: new Date('2026-03-01T00:00:00Z') });
    expect(statementMonthBounds('2026-13')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { addUtcMonths, fifoBalance, remainingOfGrant, spendableBalance, type ExpiryRow } from './ledgerExpiry';

const at = (iso: string) => new Date(iso);

function grant(reference: string, amount: number, occurredAt: string, expiresAt: string | null): ExpiryRow {
  return { amount, reference, occurredAt: at(occurredAt), expiresAt: expiresAt ? at(expiresAt) : null };
}

function spend(amount: number, occurredAt: string, reference = 'spend'): ExpiryRow {
  return { amount: -amount, reference, occurredAt: at(occurredAt), expiresAt: null };
}

describe('ledgerExpiry — FIFO consumption', () => {
  it('counts unexpired leftover after the oldest grants are spent first', () => {
    const rows = [
      grant('replay-pack:a', 10, '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
      grant('replay-pack:b', 5, '2026-02-01T00:00:00Z', '2027-02-01T00:00:00Z'),
      spend(8, '2026-03-01T00:00:00Z'),
    ];
    const now = at('2026-06-01T00:00:00Z');
    expect(spendableBalance(rows, now)).toBe(7);
    expect(remainingOfGrant(rows, 'replay-pack:a', now)).toBe(2);
    expect(remainingOfGrant(rows, 'replay-pack:b', now)).toBe(5);
  });

  it('consumes the OLDEST-EXPIRING grant first, not the oldest-created', () => {
    const rows = [
      grant('late', 10, '2026-01-01T00:00:00Z', '2028-01-01T00:00:00Z'),
      grant('soon', 10, '2026-02-01T00:00:00Z', '2026-12-01T00:00:00Z'),
      spend(6, '2026-03-01T00:00:00Z'),
    ];
    const now = at('2026-06-01T00:00:00Z');
    expect(remainingOfGrant(rows, 'soon', now)).toBe(4);
    expect(remainingOfGrant(rows, 'late', now)).toBe(10);
  });

  it('spends a never-expiring grant last', () => {
    const rows = [
      grant('forever', 10, '2026-01-01T00:00:00Z', null),
      grant('dated', 10, '2026-02-01T00:00:00Z', '2027-02-01T00:00:00Z'),
      spend(10, '2026-03-01T00:00:00Z'),
    ];
    const now = at('2026-06-01T00:00:00Z');
    expect(remainingOfGrant(rows, 'dated', now)).toBe(0);
    expect(remainingOfGrant(rows, 'forever', now)).toBe(10);
  });

  it('with no expiry anywhere it equals the plain sum, including an overdraft', () => {
    const rows = [grant('g', 10, '2026-01-01T00:00:00Z', null), spend(4, '2026-02-01T00:00:00Z')];
    expect(spendableBalance(rows, at('2026-06-01T00:00:00Z'))).toBe(6);
    expect(spendableBalance([...rows, spend(9, '2026-03-01T00:00:00Z')], at('2026-06-01T00:00:00Z'))).toBe(-3);
  });

  it('a later grant absorbs an earlier unmet spend', () => {
    const rows = [spend(4, '2026-01-01T00:00:00Z'), grant('g', 10, '2026-02-01T00:00:00Z', null)];
    expect(spendableBalance(rows, at('2026-06-01T00:00:00Z'))).toBe(6);
  });
});

describe('ledgerExpiry — expired remainder', () => {
  it('drops a grant whose expiry has passed, even if unspent', () => {
    const rows = [
      grant('replay-pack:old', 100, '2025-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      grant('replay-pack:new', 4, '2026-02-01T00:00:00Z', '2027-02-01T00:00:00Z'),
    ];
    const now = at('2026-06-01T00:00:00Z');
    expect(spendableBalance(rows, now)).toBe(4);
    expect(remainingOfGrant(rows, 'replay-pack:old', now)).toBe(0);
  });

  it('a spend can only consume a grant that was still live when it was made', () => {
    // 100 expired on Jan 1; the Feb 1 spend of 50 must come from the live 100, not the lapsed one.
    const rows = [
      grant('lapsed', 100, '2025-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      grant('live', 100, '2025-06-01T00:00:00Z', '2027-01-01T00:00:00Z'),
      spend(50, '2026-02-01T00:00:00Z'),
    ];
    expect(spendableBalance(rows, at('2026-06-01T00:00:00Z'))).toBe(50);
  });

  it('does not claw back more than a grant still holds after spends', () => {
    const rows = [grant('replay-pack:a', 10, '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z'), spend(10, '2026-03-01T00:00:00Z')];
    const now = at('2026-06-01T00:00:00Z');
    expect(remainingOfGrant(rows, 'replay-pack:a', now)).toBe(0);
    expect(spendableBalance(rows, now)).toBe(0);
  });

  it('the same history read at two instants shows the lapse', () => {
    const rows = [grant('g', 10, '2026-01-01T00:00:00Z', '2026-07-01T00:00:00Z')];
    expect(fifoBalance(rows, at('2026-06-30T23:59:59Z')).balance).toBe(10);
    expect(fifoBalance(rows, at('2026-07-01T00:00:00Z')).balance).toBe(0);
  });

  it('knows nothing of a grant it was not given', () => {
    expect(remainingOfGrant([], 'nope', at('2026-06-01T00:00:00Z'))).toBe(0);
  });
});

describe('addUtcMonths', () => {
  it('adds calendar months in UTC', () => {
    expect(addUtcMonths(at('2026-01-15T12:00:00Z'), 12).toISOString()).toBe('2027-01-15T12:00:00.000Z');
  });
});

import { describe, expect, it } from 'vitest';
import { listPayoutRecords, paidOutCents, payoutBalance } from './payoutLedger';
import type { Db } from '../../infrastructure/database/connection';

const WORKSPACE = { kind: 'tenant', ref: '7' } as never;

describe('payoutBalance', () => {
  it('is earned minus paid', () => {
    expect(payoutBalance(1000, 400)).toEqual({ earnedCents: 1000, paidCents: 400, availableCents: 600 });
  });
  it('floors available at zero when more has been paid than earned', () => {
    expect(payoutBalance(100, 400).availableCents).toBe(0);
  });
});

describe('cross-workspace reads', () => {
  it('regression: a non-person account refuses a read across every workspace', async () => {
    await expect(listPayoutRecords({} as Db, null, WORKSPACE)).rejects.toThrow(/belongs to one workspace/);
    await expect(paidOutCents({} as Db, null, WORKSPACE)).rejects.toThrow(/belongs to one workspace/);
  });
});

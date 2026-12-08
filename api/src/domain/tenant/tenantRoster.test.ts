import { describe, expect, it } from 'vitest';
import { TenantRole } from '../shared/types';
import { SEAT_KIND } from './SeatKind';
import { rosterWith } from './tenantRoster';
import { validatedProPayment, validatedTeamsPayment } from './subscriptionActivation';

const joined = new Date('2026-01-01');
const member = (userId: string, isActive = true) => ({ userId, role: TenantRole.OWNER, isActive, joinedAt: joined, seatKind: SEAT_KIND.SEAT });

describe('rosterWith', () => {
  it('appends a person with no row', () => {
    expect(rosterWith([member('a')], member('b'))).toHaveLength(2);
  });

  it('regression: reactivates a removed member in place, keeping joinedAt, instead of adding a duplicate row', () => {
    const later = new Date('2026-06-01');
    const out = rosterWith([member('a', false)], { ...member('a'), role: TenantRole.MANAGER, joinedAt: later });
    expect(out).toEqual([{ userId: 'a', role: TenantRole.MANAGER, isActive: true, joinedAt: joined, seatKind: SEAT_KIND.SEAT }]);
  });
});

describe('subscription activation payment', () => {
  const base = { billingEmail: '  Pay@Example.COM ', billingPaymentBrand: ' ', billingPaymentLast4: '' };

  it('normalises email and defaults the brand to card', () => {
    expect(validatedProPayment(base)).toEqual({ billingEmail: 'pay@example.com', billingPaymentBrand: 'card', billingPaymentLast4: '' });
  });

  it('rejects a blank email and a malformed last4 for Pro', () => {
    expect(() => validatedProPayment({ ...base, billingEmail: ' ' })).toThrow('billingEmail is required for Pro plan');
    expect(() => validatedProPayment({ ...base, billingPaymentLast4: '12a4' })).toThrow('billingPaymentLast4 must be 4 digits');
  });

  it('rejects a blank email and zero seats for Teams', () => {
    expect(() => validatedTeamsPayment({ ...base, billingEmail: '', seats: 3 })).toThrow('billingEmail is required for Teams plan');
    expect(() => validatedTeamsPayment({ ...base, seats: 0 })).toThrow('Teams plan requires at least 1 seat');
  });
});

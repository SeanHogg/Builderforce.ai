import { describe, expect, it } from 'vitest';
import { planGrantRevocation } from './planCreditReversal';

const grantedAt = new Date('2026-12-01T00:00:00.000Z');
const periodEnd = new Date('2026-12-31T00:00:00.000Z');

describe('planGrantRevocation (a FULLY refunded period invoice)', () => {
  it('revokes the share of the grant for the time left, pro rata', () => {
    expect(planGrantRevocation({ grantedCredits: 600, unspentCredits: 600, grantedAt, periodEnd, now: new Date('2026-12-21T00:00:00.000Z') })).toBe(200);
  });
  it('never takes more than is unspent: used credits are not clawed into a negative balance', () => {
    expect(planGrantRevocation({ grantedCredits: 600, unspentCredits: 50, grantedAt, periodEnd, now: new Date('2026-12-06T00:00:00.000Z') })).toBe(50);
  });
  it('revokes nothing once the period has ended', () => {
    expect(planGrantRevocation({ grantedCredits: 600, unspentCredits: 600, grantedAt, periodEnd, now: periodEnd })).toBe(0);
  });
});

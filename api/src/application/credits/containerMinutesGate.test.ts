import { describe, expect, it } from 'vitest';
import { containerMinutesStatus } from './containerMinutesGate';
import { creditsForContainerMinutes } from '../pricing/apiPriceCard';
import { containerMinutesExhausted } from './creditRefusals';

describe('containerMinutesStatus', () => {
  it('inside the allowance nothing is overage and nothing is blocked, with or without credits', () => {
    expect(containerMinutesStatus({ allowance: 500, used: 100, creditBalance: 0 }))
      .toEqual({ allowance: 500, used: 100, overageMinutes: 0, blocked: false });
  });

  it('past the allowance the overage is the excess, and credits keep the run alive', () => {
    const status = containerMinutesStatus({ allowance: 500, used: 520, creditBalance: creditsForContainerMinutes(1) });
    expect(status).toMatchObject({ overageMinutes: 20, blocked: false });
  });

  it('allowance used AND credits at zero blocks the run', () => {
    expect(containerMinutesStatus({ allowance: 500, used: 500, creditBalance: 0 }).blocked).toBe(true);
  });

  it('Free has no allowance, so it is blocked until it holds credits', () => {
    expect(containerMinutesStatus({ allowance: 0, used: 0, creditBalance: 0 }).blocked).toBe(true);
    expect(containerMinutesStatus({ allowance: 0, used: 0, creditBalance: 5 }).blocked).toBe(false);
  });

  it('an unlimited allowance is never blocked', () => {
    expect(containerMinutesStatus({ allowance: -1, used: 99_999, creditBalance: 0 }))
      .toEqual({ allowance: -1, used: 99_999, overageMinutes: 0, blocked: false });
  });

  it('the refusal carries the minutes unit and the buy-credits door', () => {
    expect(containerMinutesExhausted('pro', { used: 500, limit: 500 })).toMatchObject({
      code: 'container_minutes_exhausted', unit: 'minutes', used: 500, limit: 500,
      actions: expect.arrayContaining(['buy_credits']),
    });
  });
});

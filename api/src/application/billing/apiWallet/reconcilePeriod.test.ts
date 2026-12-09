import { describe, expect, it } from 'vitest';
import { describeReconcileRun, reconcilePeriod } from './reconcilePeriod';
import { isWithinActivityWindow } from './openRouterSpend';
import type { ReconcileReport } from './reconcileApiBilling';

const report = (vendorExports: ReconcileReport['vendorExports']): ReconcileReport => ({
  providers: [], unbilledRowIds: [], from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z', rows: 0, truncated: false, vendorExports,
});

describe('reconcilePeriod', () => {
  it('regression: mid-month reconciles completed days only, inside the OpenRouter window', () => {
    const now = new Date('2026-12-09T12:00:00Z');
    const period = reconcilePeriod(now);
    expect(period).toEqual({ from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-09T00:00:00Z') });
    expect(isWithinActivityWindow(period, now)).toBe(true);
  });

  it('on the 1st reconciles the previous full month', () => {
    const now = new Date('2026-12-01T08:00:00Z');
    expect(reconcilePeriod(now)).toEqual({ from: new Date('2026-11-01T00:00:00Z'), to: new Date('2026-12-01T00:00:00Z') });
  });

  it('on 1 January the previous month is December of the previous year', () => {
    expect(reconcilePeriod(new Date('2027-01-01T00:00:00Z'))).toEqual({ from: new Date('2026-12-01T00:00:00Z'), to: new Date('2027-01-01T00:00:00Z') });
  });

  it('regression: a previous month starting more than 30 days back is outside the window, and the summary says so', () => {
    const now = new Date('2026-12-01T08:00:00Z'); // Nov 1 is 30 days back from Dec 1: still inside
    expect(isWithinActivityWindow(reconcilePeriod(now), now)).toBe(true);
    const longNow = new Date('2027-01-01T08:00:00Z'); // Dec 1 is 31 days back: outside
    const period = reconcilePeriod(longNow);
    expect(isWithinActivityWindow(period, longNow)).toBe(false);
    expect(describeReconcileRun(report([{ source: 'openrouter', status: 'unavailable' }]), period, longNow))
      .toContain('vendor export outside the 30-day window');
  });

  it('does not blame the window when the period is inside it', () => {
    const now = new Date('2026-12-09T12:00:00Z');
    expect(describeReconcileRun(report([{ source: 'openrouter', status: 'unavailable' }]), reconcilePeriod(now), now))
      .not.toContain('30-day window');
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';

const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => reportCaughtError(...a) }));

import { safeNextCronTime, nextRunOrNull } from './safeNextCronTime';

const after = new Date('2026-01-01T08:00:00Z');

describe('safeNextCronTime', () => {
  beforeEach(() => reportCaughtError.mockClear());

  it('returns the next instant for a valid cron and reports nothing', () => {
    const r = safeNextCronTime('0 9 * * *', after, 'UTC');
    expect(r).toEqual({ next: new Date('2026-01-01T09:00:00Z') });
    expect(reportCaughtError).not.toHaveBeenCalled();
  });

  it('returns next: null (not invalid) for a well-formed but unsatisfiable cron', () => {
    const r = safeNextCronTime('0 0 31 2 *', after, 'UTC');
    expect(r).toEqual({ next: null });
  });

  it('returns an invalid marker and reports a malformed cron instead of throwing', () => {
    const r = safeNextCronTime('not a cron', after, 'UTC', 'test/source');
    expect('invalid' in r).toBe(true);
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]?.[1]).toMatchObject({ source: 'test/source' });
  });

  it('nextRunOrNull maps invalid to null', () => {
    expect(nextRunOrNull('1 2 3', 'UTC')).toBeNull();
    expect(nextRunOrNull('*/5 * * * *', 'UTC')).toBeInstanceOf(Date);
  });
});

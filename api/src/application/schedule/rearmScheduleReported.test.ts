import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ report: vi.fn(), rearm: vi.fn() }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('./dueSchedules', () => ({ rearmSchedule: mocks.rearm }));

import { rearmScheduleReported } from './rearmScheduleReported';

const REPORT = { source: 'application/x/runDueThings.ts', operation: 'runDueThings' };
const input = { now: new Date(0), armed: { nextRunAt: new Date(1), invalid: false } };

beforeEach(() => {
  mocks.report.mockReset();
  mocks.rearm.mockReset();
});

describe('rearmScheduleReported', () => {
  it('advances the watermark through rearmSchedule and reports nothing', async () => {
    mocks.rearm.mockResolvedValue(undefined);
    await rearmScheduleReported({} as never, {} as never, { id: 's1', tenantId: 3 }, input, REPORT);
    expect(mocks.rearm).toHaveBeenCalledWith({}, {}, { id: 's1', tenantId: 3 }, input);
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it('regression: a failed watermark write is reported with the row id and never thrown', async () => {
    mocks.rearm.mockRejectedValue(new Error('rearm failed'));
    await expect(rearmScheduleReported({} as never, {} as never, { id: 's1', tenantId: 3 }, input, REPORT)).resolves.toBeUndefined();
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({ ...REPORT, context: { logMessage: 'watermark update failed', details: { id: 's1' } } });
  });
});

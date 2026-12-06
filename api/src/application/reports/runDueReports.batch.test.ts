import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  selectDue: vi.fn(),
  rearm: vi.fn(async () => undefined),
  sendTx: vi.fn(async () => undefined),
  report: vi.fn(),
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('../schedule/dueSchedules', () => ({ selectDue: mocks.selectDue, rearmSchedule: mocks.rearm }));
vi.mock('../email/sendEmail', () => ({ sendTransactionalEmail: mocks.sendTx }));
vi.mock('../../infrastructure/email/EmailService', () => ({ sendReportEmail: vi.fn() }));

import { runDueReports } from './runDueReports';

const schedule = (id: string) => ({
  id, reportType: 'weekly', tenantId: 1, segmentId: null, subjectKind: null, subjectRef: null,
  recipients: '["a@x.test"]', schedule: 'daily', deliveryHour: 8,
});

beforeEach(() => {
  mocks.selectDue.mockReset();
  mocks.rearm.mockClear();
  mocks.sendTx.mockClear();
  mocks.report.mockClear();
});

describe('runDueReports per-row isolation', () => {
  it('regression: runDueReports isolates a throwing generator, reports it, advances EVERY watermark and delivers the rest', async () => {
    mocks.selectDue.mockResolvedValue([schedule('s1'), schedule('s2')]);
    const generate = vi.fn()
      .mockRejectedValueOnce(new Error('generator blew up'))
      .mockResolvedValueOnce({ subject: 's', report: {} });

    const r = await runDueReports({} as never, generate, {} as never);

    expect(r).toEqual({ processed: 2 });
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/reports/runDueReports.ts',
      operation: 'runDueReports',
      context: { logMessage: 'generate/send failed', details: 's1' },
    });
    // The failing schedule is still re-armed (no retry storm); the healthy one is delivered.
    expect(mocks.rearm).toHaveBeenCalledTimes(2);
    expect(mocks.sendTx).toHaveBeenCalledTimes(1);
  });

  it('regression: runDueReports reports a failed watermark update without stopping the sweep', async () => {
    mocks.selectDue.mockResolvedValue([schedule('s1'), schedule('s2')]);
    mocks.rearm.mockRejectedValueOnce(new Error('rearm failed'));
    const generate = vi.fn(async () => ({ subject: 's', report: {} }));

    await runDueReports({} as never, generate, {} as never);

    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({ context: { logMessage: 'watermark update failed' } });
    expect(generate).toHaveBeenCalledTimes(2);
  });
});

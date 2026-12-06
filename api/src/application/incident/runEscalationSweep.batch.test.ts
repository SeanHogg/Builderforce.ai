import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCronKv } from '../runtime/__fixtures__/fakeCronKv';

const mocks = vi.hoisted(() => ({ evaluate: vi.fn(), report: vi.fn() }));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('./EscalationService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./EscalationService')>()),
  EscalationService: class { evaluateIncident = (...a: unknown[]) => mocks.evaluate(...a); },
}));

import { runEscalationSweep } from './runEscalationSweep';

const dbWith = (incidents: Array<Record<string, unknown>>) => ({
  select: () => ({ from: () => ({ where: () => ({ limit: async () => incidents }) }) }),
}) as never;

beforeEach(() => {
  mocks.evaluate.mockReset();
  mocks.report.mockClear();
});

describe('runEscalationSweep per-row isolation', () => {
  it('regression: runEscalationSweep isolates a throwing incident, reports it, and still escalates the rest', async () => {
    const { env } = fakeCronKv();
    mocks.evaluate
      .mockRejectedValueOnce(new Error('evaluate blew up'))
      .mockResolvedValueOnce({ escalated: true, nextLevelDueAtMs: null });

    const r = await runEscalationSweep(env, dbWith([{ id: 'i1', tenantId: 1 }, { id: 'i2', tenantId: 1 }]));

    expect(r).toMatchObject({ openIncidents: 2, escalated: 1 });
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/incident/runEscalationSweep.ts',
      operation: 'runEscalationSweep',
      context: { logMessage: 'incident', details: 'i1' },
    });
  });
});

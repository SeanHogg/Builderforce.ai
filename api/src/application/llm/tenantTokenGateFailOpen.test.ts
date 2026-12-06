import { describe, it, expect, vi } from 'vitest';

const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => reportCaughtError(...a) }));

import { checkTenantTokenGate, tenantMayRunAutonomously } from './tenantTokenAvailability';
import type { Db } from '../../infrastructure/database/connection';

const brokenDb = { select: () => { throw new Error('db down'); } } as unknown as Db;

describe('token gates fail open and report', () => {
  it('regression: checkTenantTokenGate returns null (open) and reports a gate outage', async () => {
    reportCaughtError.mockClear();
    expect(await checkTenantTokenGate(brokenDb, 1)).toBeNull();
    expect(reportCaughtError).toHaveBeenCalled();
  });

  it('regression: tenantMayRunAutonomously allows the run and reports a gate outage', async () => {
    reportCaughtError.mockClear();
    const r = await tenantMayRunAutonomously(brokenDb, 1);
    expect(r.allowed).toBe(true);
    expect(reportCaughtError).toHaveBeenCalled();
  });
});

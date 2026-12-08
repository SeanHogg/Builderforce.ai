import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAccountBrainPreferences = vi.fn();
const reportCaughtError = vi.fn();
vi.mock('../../../application/brain/accountBrainPreferences', () => ({
  getAccountBrainPreferences: (...args: unknown[]) => getAccountBrainPreferences(...args),
}));
vi.mock('../../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('../../../application/observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => reportCaughtError(...a) }));

import { requestByoRotation } from './requestByoRotation';
import type { RequestDbContext } from '../../../application/shared/dbHandle';

const c = { env: {} } as unknown as RequestDbContext;
const access = { tenantId: 7, userId: 'u-1' } as never;
const source = 'test';

beforeEach(() => { getAccountBrainPreferences.mockReset(); reportCaughtError.mockReset(); });

describe('requestByoRotation (PRD 51 D3 at the gateway)', () => {
  it('regression: a byo_pool turn with auto-select OFF may not rotate across accounts', async () => {
    getAccountBrainPreferences.mockResolvedValue({ autoSelectOnFailover: false });
    expect(await requestByoRotation(c, access, { requested: 'byo_pool', source })).toEqual({ byoNoRotation: true });
  });

  it('regression: the default preference (field absent) is off, so no rotation', async () => {
    getAccountBrainPreferences.mockResolvedValue({});
    expect(await requestByoRotation(c, access, { requested: 'byo_pool', source })).toEqual({ byoNoRotation: true });
  });

  it('a byo_pool turn with auto-select ON rotates as before', async () => {
    getAccountBrainPreferences.mockResolvedValue({ autoSelectOnFailover: true });
    expect(await requestByoRotation(c, access, { requested: 'byo_pool', source })).toEqual({});
  });

  it('a turn that did not choose the pool is untouched, and the preference is never read', async () => {
    expect(await requestByoRotation(c, access, { requested: 'auto', source })).toEqual({});
    expect(await requestByoRotation(c, access, { source })).toEqual({});
    expect(getAccountBrainPreferences).not.toHaveBeenCalled();
  });

  it('a caller with no person behind it keeps its rotation and reads nothing', async () => {
    expect(await requestByoRotation(c, { tenantId: 7, userId: null } as never, { requested: 'byo_pool', source })).toEqual({});
    expect(getAccountBrainPreferences).not.toHaveBeenCalled();
  });

  it('a failed preference read falls to the default (no rotation) and is reported, never fatal', async () => {
    getAccountBrainPreferences.mockRejectedValue(new Error('db down'));
    expect(await requestByoRotation(c, access, { requested: 'byo_pool', source })).toEqual({ byoNoRotation: true });
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'readAutoSelectOnFailoverPreference' }));
  });
});

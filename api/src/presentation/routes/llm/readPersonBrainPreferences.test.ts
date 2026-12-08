import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAccountBrainPreferences = vi.fn();
const reportCaughtError = vi.fn();
vi.mock('../../../application/brain/accountBrainPreferences', () => ({
  getAccountBrainPreferences: (...args: unknown[]) => getAccountBrainPreferences(...args),
}));
vi.mock('../../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('../../../application/observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => reportCaughtError(...a) }));

import { readPersonBrainPreferences } from './readPersonBrainPreferences';
import type { RequestDbContext } from '../../../application/shared/dbHandle';

const c = { env: {} } as unknown as RequestDbContext;

beforeEach(() => { getAccountBrainPreferences.mockReset(); reportCaughtError.mockReset(); });

describe('readPersonBrainPreferences', () => {
  it('returns the stored preferences for a person', async () => {
    getAccountBrainPreferences.mockResolvedValue({ cloudOrder: 'free_first' });
    expect(await readPersonBrainPreferences(c, { tenantId: 7, userId: 'u-1' } as never, 'test', 'op')).toEqual({ cloudOrder: 'free_first' });
  });

  it('no person: undefined and nothing read', async () => {
    expect(await readPersonBrainPreferences(c, { tenantId: 7, userId: null } as never, 'test', 'op')).toBeUndefined();
    expect(getAccountBrainPreferences).not.toHaveBeenCalled();
  });

  it('regression: a failed read is reported with its source and operation, then answers undefined', async () => {
    getAccountBrainPreferences.mockRejectedValue(new Error('db down'));
    expect(await readPersonBrainPreferences(c, { tenantId: 7, userId: 'u-1' } as never, 'src', 'readThing')).toBeUndefined();
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), { source: 'src', operation: 'readThing' });
  });
});

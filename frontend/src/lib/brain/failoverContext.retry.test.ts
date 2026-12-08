import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loadLlmModels: vi.fn(),
  getPreferences: vi.fn(),
  recorded: vi.fn(),
  recordedFailure: vi.fn(),
}));

vi.mock('@/lib/useLlmModels', () => ({ loadLlmModels: mocks.loadLlmModels }));
vi.mock('@/lib/accountBrainPreferencesApi', () => ({ accountBrainPreferencesApi: { get: mocks.getPreferences } }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string, fallback: unknown) => { mocks.recordedFailure(what, fallback); return mocks.recorded; } }));

import { resetWebFailoverContext, webFailoverPolicy } from './failoverContext';

const lists = { fundingSurface: { byo: { models: [] } } };

beforeEach(() => {
  resetWebFailoverContext();
  mocks.loadLlmModels.mockReset();
  mocks.getPreferences.mockReset();
  mocks.recorded.mockReset();
  mocks.recordedFailure.mockReset();
  mocks.getPreferences.mockResolvedValue({ preferences: {} });
});

describe('webFailoverPolicy when the model surface cannot be read', () => {
  it('regression: a failed read is not cached forever - the next call reads again and succeeds', async () => {
    mocks.loadLlmModels.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(lists);
    await webFailoverPolicy({});
    await expect(webFailoverPolicy({})).resolves.toMatchObject({ mode: 'internal' });
    expect(mocks.loadLlmModels).toHaveBeenCalledTimes(2);
  });

  it('regression: the failed read is reported and the call is served by the default (internal) policy', async () => {
    const failure = new Error('offline');
    mocks.loadLlmModels.mockRejectedValueOnce(failure);
    await expect(webFailoverPolicy({})).resolves.toEqual({ mode: 'internal', candidates: [], notify: false });
    expect(mocks.recorded).toHaveBeenCalledWith(failure);
  });

  it('regression: an unreadable preference is recorded, and the default (off, empty) stands', async () => {
    mocks.loadLlmModels.mockResolvedValue(lists);
    mocks.getPreferences.mockRejectedValue(new Error('401'));
    await expect(webFailoverPolicy({})).resolves.toMatchObject({ mode: 'internal' });
    expect(mocks.recordedFailure).toHaveBeenCalledWith('Reading the failover preference', expect.objectContaining({ autoSelectOnFailover: false }));
  });
});

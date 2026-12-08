import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loadLlmModels: vi.fn(),
  getPreferences: vi.fn(),
  recorded: vi.fn(),
}));

vi.mock('@/lib/useLlmModels', () => ({ loadLlmModels: mocks.loadLlmModels }));
vi.mock('@/lib/accountBrainPreferencesApi', () => ({ accountBrainPreferencesApi: { get: mocks.getPreferences } }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (_what: string, fallback: unknown) => (error: unknown) => { mocks.recorded(error); return fallback; } }));

import { resetWebFailoverContext, webFailoverPolicy } from './failoverContext';

const lists = { fundingSurface: { byo: { models: [] } } };

beforeEach(() => {
  resetWebFailoverContext();
  mocks.loadLlmModels.mockReset();
  mocks.getPreferences.mockReset();
  mocks.recorded.mockReset();
  mocks.loadLlmModels.mockResolvedValue(lists);
});

describe('webFailoverPolicy preference read', () => {
  it('regression: a failed preference read is not cached as the default for the page lifetime', async () => {
    mocks.getPreferences.mockRejectedValueOnce(new Error('503')).mockResolvedValue({ preferences: {} });
    await webFailoverPolicy({});
    await webFailoverPolicy({});
    expect(mocks.getPreferences).toHaveBeenCalledTimes(2);
  });

  it('a successful preference read is cached', async () => {
    mocks.getPreferences.mockResolvedValue({ preferences: {} });
    await webFailoverPolicy({});
    await webFailoverPolicy({});
    expect(mocks.getPreferences).toHaveBeenCalledTimes(1);
  });
});

describe('webFailoverPolicy with an unreadable model surface', () => {
  it('regression: a picked model gets an UNVERIFIED none (so the banner is not "failover is off")', async () => {
    mocks.loadLlmModels.mockReset();
    mocks.loadLlmModels.mockRejectedValue(new Error('offline'));
    mocks.getPreferences.mockResolvedValue({ preferences: {} });
    await expect(webFailoverPolicy({ model: 'or/x' })).resolves.toEqual({ mode: 'none', candidates: [], notify: false, unverified: true });
  });
});

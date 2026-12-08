import { beforeEach, describe, expect, it, vi } from 'vitest';

const recorded = vi.fn();
vi.mock('@/lib/useLlmModels', () => ({ loadLlmModels: () => Promise.reject(new Error('models down')) }));
vi.mock('@/lib/accountBrainPreferencesApi', () => ({ accountBrainPreferencesApi: { get: () => Promise.resolve({ preferences: {} }) } }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => (error: unknown) => { recorded(error); return undefined; } }));

import { resetWebFailoverContext, webFailoverPolicy } from './failoverContext';

describe('webFailoverPolicy when the model surface cannot be read', () => {
  beforeEach(() => { resetWebFailoverContext(); recorded.mockClear(); });

  it('regression: a specific pick (maybe the person\'s own account) STOPS - it never fails over silently', async () => {
    expect(await webFailoverPolicy({ model: 'openai/gpt-x' })).toEqual({ mode: 'none', candidates: [], notify: false, unverified: true });
    expect(recorded).toHaveBeenCalled();
  });

  it('an unpinned Auto turn keeps the platform default (internal, silent)', async () => {
    expect(await webFailoverPolicy({})).toMatchObject({ mode: 'internal', notify: false });
  });
});

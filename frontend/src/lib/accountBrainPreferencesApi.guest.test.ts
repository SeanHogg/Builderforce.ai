import { beforeEach, expect, it, vi } from 'vitest';
import { accountBrainPreferencesApi } from './accountBrainPreferencesApi';
import { apiRequest, isSignedOutFailure } from './apiClient';
import { getStoredTenantToken } from './auth';

vi.mock('./auth', async (original) => ({ ...await original<typeof import('./auth')>(), getStoredTenantToken: vi.fn() }));
vi.mock('./apiClient', async (original) => ({ ...await original<typeof import('./apiClient')>(), apiRequest: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

it('keeps a guest on local defaults without a refused background request', async () => {
  vi.mocked(getStoredTenantToken).mockReturnValue(null);
  await expect(accountBrainPreferencesApi.get().catch(isSignedOutFailure)).resolves.toBe(true);
  await expect(accountBrainPreferencesApi.update({ thinking: true }).catch(isSignedOutFailure)).resolves.toBe(true);
  expect(apiRequest).not.toHaveBeenCalled();
});

it('uses the normal transport once a workspace or embed token exists', async () => {
  vi.mocked(getStoredTenantToken).mockReturnValue('session');
  await accountBrainPreferencesApi.get();
  expect(apiRequest).toHaveBeenCalledWith('/api/account/brain-preferences', {});
});

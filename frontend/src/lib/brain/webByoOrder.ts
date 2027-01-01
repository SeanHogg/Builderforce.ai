import { createByoPreference } from '@seanhogg/builderforce-brain-embedded';
import { accountBrainPreferencesApi } from '../accountBrainPreferencesApi';
import { emulatedTenantId } from '../apiClient';
import { getStoredTenant, getStoredUser } from '../auth';
import { readLocalJson, writeLocalJson } from '../storage';

export const webByoOrder = createByoPreference({
  scope() {
    const tenant = getStoredTenant()?.id;
    const user = getStoredUser()?.id;
    return tenant && user && !emulatedTenantId() ? tenant + ':' + user : undefined;
  },
  read: readLocalJson,
  async write(key, value) {
    if (!writeLocalJson(key, value)) throw new Error('BYO preference storage unavailable');
  },
  send: (byoVendors) => accountBrainPreferencesApi.update({ byoVendors }),
  unreachable: (error) => !navigator.onLine || error instanceof TypeError || Number((error as { status?: number })?.status) >= 500,
});

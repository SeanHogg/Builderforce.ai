import {
  changedPreferences, createByoPreference, parseFailoverSettings, type FailoverSettings,
} from '@seanhogg/builderforce-brain-embedded';
import type { Session } from '../auth/session';
import type { ApiClient } from '../api/apiClient';

// Reserved setting value, decoded before model resolution. Never sent as a model.
export const POOL_PICK = 'builderforce:byo_pool';

export function createPoolPreference(session: Session, api: ApiClient) {
  const path = '/api/account/brain-preferences';
  const put = (json: Partial<FailoverSettings>) => api.request(path, { method: 'PUT', json, asScope: session.scope()! });
  const order = createByoPreference({
    scope: () => session.scope() && session.userId() ? session.scope() + ':' + session.userId() : undefined,
    read(key) {
      try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
    },
    async write(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
    send: (byoVendors) => put({ byoVendors }),
    unreachable(error) {
      const status = (error as { status?: number })?.status;
      return !status || status >= 500;
    },
  });
  let current: { scope: string; settings: FailoverSettings } | undefined;
  function read() {
    const defaults = current && current.scope === order.scope() ? current.settings : parseFailoverSettings(null);
    return { ...defaults, byoVendors: order.cached() };
  }
  return {
    read,
    async load() {
      const before = current;
      const request = order.beginRead();
      const scope = request.id;
      if (!scope) return read();
      const response = await api.request<{ preferences: unknown }>(path);
      const settings = parseFailoverSettings(response.preferences);
      await order.refresh(request, settings.byoVendors);
      if (scope === order.scope() && before === current) current = { scope, settings };
      return read();
    },
    async save(settings: FailoverSettings) {
      const scope = order.scope();
      if (!scope) return;
      const { byoVendors, ...patch } = changedPreferences<FailoverSettings>(read(), settings);
      if (byoVendors) await order.save(byoVendors);
      if (scope !== order.scope()) return;
      if (Object.keys(patch).length) await put(patch);
      if (scope === order.scope()) current = { scope, settings };
    },
  };
}

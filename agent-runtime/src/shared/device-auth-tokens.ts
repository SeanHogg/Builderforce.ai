import {
  type DeviceAuthEntry,
  type DeviceAuthStore,
  normalizeDeviceAuthRole,
  normalizeDeviceAuthScopes,
} from "./device-auth.js";

/** Where a device-auth store lives. `read` returns null for a missing or invalid store. */
export type DeviceAuthStorage = {
  read: () => DeviceAuthStore | null;
  write: (store: DeviceAuthStore) => void;
};

/** Per-role device token operations over one storage. A store of another device is never read or extended. */
export function createDeviceAuthTokens(storage: DeviceAuthStorage) {
  const tokensOf = (deviceId: string): DeviceAuthStore["tokens"] | null => {
    const store = storage.read();
    return store && store.deviceId === deviceId ? store.tokens : null;
  };

  return {
    load(params: { deviceId: string; role: string }): DeviceAuthEntry | null {
      const entry = tokensOf(params.deviceId)?.[normalizeDeviceAuthRole(params.role)];
      return entry && typeof entry.token === "string" ? entry : null;
    },

    save(params: {
      deviceId: string;
      role: string;
      token: string;
      scopes?: string[];
    }): DeviceAuthEntry {
      const role = normalizeDeviceAuthRole(params.role);
      const entry: DeviceAuthEntry = {
        token: params.token,
        role,
        scopes: normalizeDeviceAuthScopes(params.scopes),
        updatedAtMs: Date.now(),
      };
      storage.write({
        version: 1,
        deviceId: params.deviceId,
        tokens: { ...tokensOf(params.deviceId), [role]: entry },
      });
      return entry;
    },

    clear(params: { deviceId: string; role: string }): void {
      const tokens = tokensOf(params.deviceId);
      const role = normalizeDeviceAuthRole(params.role);
      if (!tokens?.[role]) {
        return;
      }
      const remaining = { ...tokens };
      delete remaining[role];
      storage.write({ version: 1, deviceId: params.deviceId, tokens: remaining });
    },
  };
}

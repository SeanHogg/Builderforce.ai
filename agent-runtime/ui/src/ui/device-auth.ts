import type { DeviceAuthStore } from "../../../src/shared/device-auth.js";
import { createDeviceAuthTokens } from "../../../src/shared/device-auth-tokens.js";

const STORAGE_KEY = "builderforce.device.auth.v1";

function readStore(): DeviceAuthStore | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as DeviceAuthStore;
    if (!parsed || parsed.version !== 1) {
      return null;
    }
    if (!parsed.deviceId || typeof parsed.deviceId !== "string") {
      return null;
    }
    if (!parsed.tokens || typeof parsed.tokens !== "object") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStore(store: DeviceAuthStore) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // best-effort
  }
}

export const {
  load: loadDeviceAuthToken,
  save: storeDeviceAuthToken,
  clear: clearDeviceAuthToken,
} = createDeviceAuthTokens({ read: readStore, write: writeStore });

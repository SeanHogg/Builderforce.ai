import { getBrowserJson, postBrowserJson } from "./client-actions-request.js";
import type { BrowserActionOk, BrowserActionTargetOk } from "./client-actions-types.js";

export async function browserCookies(
  baseUrl: string | undefined,
  opts: { targetId?: string; profile?: string } = {},
): Promise<{ ok: true; targetId: string; cookies: unknown[] }> {
  return await getBrowserJson(baseUrl, "/cookies", {
    targetId: opts.targetId,
    profile: opts.profile,
  });
}

export async function browserCookiesSet(
  baseUrl: string | undefined,
  opts: {
    cookie: Record<string, unknown>;
    targetId?: string;
    profile?: string;
  },
): Promise<BrowserActionTargetOk> {
  const { targetId, cookie, profile } = opts;
  return await postBrowserJson(baseUrl, "/cookies/set", { targetId, cookie }, { profile });
}

export async function browserCookiesClear(
  baseUrl: string | undefined,
  opts: { targetId?: string; profile?: string } = {},
): Promise<BrowserActionTargetOk> {
  const { targetId, profile } = opts;
  return await postBrowserJson(baseUrl, "/cookies/clear", { targetId }, { profile });
}

export async function browserStorageGet(
  baseUrl: string | undefined,
  opts: {
    kind: "local" | "session";
    key?: string;
    targetId?: string;
    profile?: string;
  },
): Promise<{ ok: true; targetId: string; values: Record<string, string> }> {
  return await getBrowserJson(baseUrl, `/storage/${opts.kind}`, {
    targetId: opts.targetId,
    key: opts.key,
    profile: opts.profile,
  });
}

export async function browserStorageSet(
  baseUrl: string | undefined,
  opts: {
    kind: "local" | "session";
    key: string;
    value: string;
    targetId?: string;
    profile?: string;
  },
): Promise<BrowserActionTargetOk> {
  const { targetId, key, value, profile } = opts;
  return await postBrowserJson(
    baseUrl,
    `/storage/${opts.kind}/set`,
    { targetId, key, value },
    { profile },
  );
}

export async function browserStorageClear(
  baseUrl: string | undefined,
  opts: { kind: "local" | "session"; targetId?: string; profile?: string },
): Promise<BrowserActionTargetOk> {
  const { kind, targetId, profile } = opts;
  return await postBrowserJson(baseUrl, `/storage/${kind}/clear`, { targetId }, { profile });
}

export async function browserSetOffline(
  baseUrl: string | undefined,
  opts: { offline: boolean; targetId?: string; profile?: string },
): Promise<BrowserActionTargetOk> {
  const { targetId, offline, profile } = opts;
  return await postBrowserJson(baseUrl, "/set/offline", { targetId, offline }, { profile });
}

export async function browserSetHeaders(
  baseUrl: string | undefined,
  opts: {
    headers: Record<string, string>;
    targetId?: string;
    profile?: string;
  },
): Promise<BrowserActionTargetOk> {
  const { targetId, headers, profile } = opts;
  return await postBrowserJson(baseUrl, "/set/headers", { targetId, headers }, { profile });
}

export async function browserSetHttpCredentials(
  baseUrl: string | undefined,
  opts: {
    username?: string;
    password?: string;
    clear?: boolean;
    targetId?: string;
    profile?: string;
  } = {},
): Promise<BrowserActionTargetOk> {
  const { targetId, username, password, clear, profile } = opts;
  return await postBrowserJson(
    baseUrl,
    "/set/credentials",
    { targetId, username, password, clear },
    { profile },
  );
}

export async function browserSetGeolocation(
  baseUrl: string | undefined,
  opts: {
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    origin?: string;
    clear?: boolean;
    targetId?: string;
    profile?: string;
  } = {},
): Promise<BrowserActionTargetOk> {
  const { targetId, latitude, longitude, accuracy, origin, clear, profile } = opts;
  return await postBrowserJson(
    baseUrl,
    "/set/geolocation",
    { targetId, latitude, longitude, accuracy, origin, clear },
    { profile },
  );
}

export async function browserSetMedia(
  baseUrl: string | undefined,
  opts: {
    colorScheme: "dark" | "light" | "no-preference" | "none";
    targetId?: string;
    profile?: string;
  },
): Promise<BrowserActionTargetOk> {
  const { targetId, colorScheme, profile } = opts;
  return await postBrowserJson(baseUrl, "/set/media", { targetId, colorScheme }, { profile });
}

export async function browserSetTimezone(
  baseUrl: string | undefined,
  opts: { timezoneId: string; targetId?: string; profile?: string },
): Promise<BrowserActionTargetOk> {
  const { targetId, timezoneId, profile } = opts;
  return await postBrowserJson(baseUrl, "/set/timezone", { targetId, timezoneId }, { profile });
}

export async function browserSetLocale(
  baseUrl: string | undefined,
  opts: { locale: string; targetId?: string; profile?: string },
): Promise<BrowserActionTargetOk> {
  const { targetId, locale, profile } = opts;
  return await postBrowserJson(baseUrl, "/set/locale", { targetId, locale }, { profile });
}

export async function browserSetDevice(
  baseUrl: string | undefined,
  opts: { name: string; targetId?: string; profile?: string },
): Promise<BrowserActionTargetOk> {
  const { targetId, name, profile } = opts;
  return await postBrowserJson(baseUrl, "/set/device", { targetId, name }, { profile });
}

export async function browserClearPermissions(
  baseUrl: string | undefined,
  opts: { targetId?: string; profile?: string } = {},
): Promise<BrowserActionOk> {
  const { targetId, profile } = opts;
  return await postBrowserJson(baseUrl, "/set/geolocation", { targetId, clear: true }, { profile });
}

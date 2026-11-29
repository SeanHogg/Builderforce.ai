import { BUILDERFORCE_API_ORIGIN, BUILDERFORCE_URL_ENV, resolvePlatformBaseUrl } from "@builderforce/device-auth";
import { readRuntimeEnvVar } from "./env-file.js";

export const DEFAULT_BUILDERFORCE_API_URL = BUILDERFORCE_API_ORIGIN;

export function builderforceAuthHeaders(token: string, agentHostId?: string | number) {
  const headers: Record<string, string> & { Authorization: string } = { Authorization: `Bearer ${token}` };
  if (agentHostId !== undefined) headers["X-AgentHost-Id"] = String(agentHostId);
  return headers;
}

export function builderforceApiBase(explicit?: string): string {
  return resolvePlatformBaseUrl(explicit?.trim() || readRuntimeEnvVar(BUILDERFORCE_URL_ENV), DEFAULT_BUILDERFORCE_API_URL);
}

export function builderforceRegistryBase(explicit?: string): string {
  return resolvePlatformBaseUrl(explicit?.trim() || readRuntimeEnvVar("BUILDERFORCE_AGENTS_LINK_URL"), DEFAULT_BUILDERFORCE_API_URL);
}

export function requestBuilderforce(
  path: `/api/${string}`,
  token: string,
  init: RequestInit = {},
  apiBase?: string,
): Promise<Response> {
  return fetchBuilderforce(`${builderforceApiBase(apiBase)}${path}`, init, token);
}

/** Caller headers as a plain record (own casing kept for record input). */
function plainHeaders(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {};
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  return { ...headers };
}

/**
 * Send to the platform with the caller's token attached once. Headers go out as a plain
 * record (`Authorization` canonical), so callers and tests can read them without a
 * `Headers` round-trip; any caller-supplied authorization is replaced, whatever its case.
 */
export function fetchBuilderforce(url: string, init: RequestInit, token?: string | null): Promise<Response> {
  const headers = plainHeaders(init.headers);
  if (token) {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === "authorization") delete headers[key];
    }
    Object.assign(headers, builderforceAuthHeaders(token));
  }
  return fetch(url, { ...init, headers });
}

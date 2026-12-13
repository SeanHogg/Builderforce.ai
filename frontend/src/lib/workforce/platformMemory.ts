/**
 * The web host's connection of a workforce's agents to the platform's agent-scoped memory (WC-G021): the page's ONE
 * authenticated API transport (`apiRequestStream`: the session's token, its renewal, its sign-out handling) as the
 * workforce's `FetchJson`, and the memory client built on it. Signed out, there is no client: each agent's memory stays
 * the host store's.
 */
import { createAgentMemoryHttpClient, readJsonResponse, type AgentMemoryClient, type FetchJson } from '@builderforce/agent-workforce';
import { apiRequestStream } from '@/lib/apiClient';
import { getStoredTenantToken } from '@/lib/auth';
import { TRANSPORT_FAILURE_STATUS } from '@/lib/errors/transportFailure';

/**
 * A failed memory call is the workforce's to report (the connected adapter emits a `runtime.error` and falls back to the host
 * store), so the transport must not toast or file a second report for it: every failure status, and a transport failure, is expected here.
 */
export const MEMORY_EXPECTED_ERRORS: number[] = [TRANSPORT_FAILURE_STATUS, 400, 401, 403, 404, 408, 409, 422, 429, 500, 502, 503, 504];

/** The page's authenticated transport as the workforce's `FetchJson`; an empty body answers `null`, a body that is not JSON THROWS (`readJsonResponse`), so the adapter reports it. */
export const platformFetchJson: FetchJson = async (path, init = {}) => {
  const { headers: _headers, body, method, signal } = init;
  const res = await apiRequestStream(path, { method, expectedErrors: MEMORY_EXPECTED_ERRORS, ...(typeof body === 'string' ? { body } : {}), ...(signal ? { signal } : {}) });
  return readJsonResponse(res);
};

/** Authenticated workforce transport, available only on a signed-in page. */
export function signedInWorkforceFetch(fetchJson = platformFetchJson): FetchJson | undefined {
  return getStoredTenantToken() ? fetchJson : undefined;
}

/** The platform memory client for a signed-in page; `undefined` when signed out. */
export function platformAgentMemory(fetchJson: FetchJson = platformFetchJson): AgentMemoryClient | undefined {
  const transport = signedInWorkforceFetch(fetchJson);
  return transport && createAgentMemoryHttpClient({ fetchJson: transport });
}

/**
 * The `memory` / `memoryScope` host-service fields for a run: the client when signed in, qualified by the PLATFORM project.
 * A run with no platform project (a local workspace, whose id the platform would refuse with a 403) gets the client but no
 * scope, so the engine reports that its agents' memory stays on this device.
 */
export function platformMemoryServices(platformProjectId: string | undefined, fetchJson?: FetchJson): { memory?: AgentMemoryClient; memoryScope?: string } {
  const memory = platformAgentMemory(fetchJson);
  return memory ? { memory, ...(platformProjectId ? { memoryScope: platformProjectId } : {}) } : {};
}

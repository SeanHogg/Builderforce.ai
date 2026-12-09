/**
 * Which Stage Sandbox endpoints the sandbox container's token may call (AUTH-G024):
 * claim its own run and report that run's result — nothing else.
 *
 *   GET   /:runId/claim    :runId must be the token's run
 *   PATCH /:runId          :runId must be the token's run
 */

import type { Env } from '../../env';
import { mintContainerRunToken, STAGE_SANDBOX_TOKEN_TYPE, type ContainerRunRequest } from '../auth/containerRunTokens';

/** Mint the 1h token the Stage Sandbox container calls the API with, bound to one run. */
export function mintStageSandboxRunToken(env: Env, input: { tenantId: number; runId: string }): Promise<string> {
  return mintContainerRunToken(env, STAGE_SANDBOX_TOKEN_TYPE, input);
}

// Anchored to the mount (`/api/stage-sandbox-runs`, deliberately outside `/api/creation-listings` so
// no listing slug can shadow it), so a look-alike path never matches.
// Run STATE (a terminal run reports nothing more) is enforced where the row is written:
// `claimStageSandboxRun` only flips `queued`, `completeStageSandboxRun` only a `running` row.
const CLAIM = /^\/api\/stage-sandbox-runs\/([^/]+)\/claim$/;
const REPORT = /^\/api\/stage-sandbox-runs\/([^/]+)$/;

export async function authorizeStageSandboxRequest(req: ContainerRunRequest): Promise<boolean> {
  const { method, path, claims } = req;
  if (method === 'GET') return CLAIM.exec(path)?.[1] === claims.rid;
  if (method === 'PATCH') return REPORT.exec(path)?.[1] === claims.rid;
  return false;
}

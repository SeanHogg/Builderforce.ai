/**
 * dispatchStageSandbox — launch the disposable Stage Sandbox container for one
 * queued run. Sibling of application/qa/dispatchQaRunner.ts, same shape: mint a
 * short-lived run-scoped token, proxy `POST /run` to the container's DO, and
 * degrade cleanly (return false, never throw) when the STAGE_SANDBOX_CONTAINER
 * binding isn't provisioned — every non-Containers deploy and local dev must
 * behave exactly as it did before this feature existed.
 */

import type { Env } from '../../env';
import { mintStageSandboxRunToken } from './stageSandboxRunnerScope';

// The container's token is a 1h capability token bound to ONE run and its tenant
// (`stageSandboxRunnerScope`, AUTH-G024) — it can claim that run and report its result,
// nothing else, and is not a user session. `stageSandboxRoutes` admits it as VIEWER.

export interface StageSandboxDispatchArgs {
  runId: string;
  tenantId: number;
  projectId?: number | null;
}

export async function dispatchStageSandbox(env: Env, args: StageSandboxDispatchArgs): Promise<boolean> {
  const ns = env.STAGE_SANDBOX_CONTAINER;
  if (!ns) return false; // binding not provisioned — the run row is marked 'error' by the caller.

  const agentToken = await mintStageSandboxRunToken(env, { tenantId: args.tenantId, runId: args.runId });
  const apiBaseUrl = env.INTERNAL_API_BASE_URL ?? 'https://api.builderforce.ai';

  const stub = ns.get(ns.idFromName(`stage-sandbox:${args.runId}`));
  const res = await stub.fetch('https://stage-sandbox/run', {
    method: 'POST',
    body: JSON.stringify({ runId: args.runId, agentToken, apiBaseUrl }),
  });
  return res.ok;
}

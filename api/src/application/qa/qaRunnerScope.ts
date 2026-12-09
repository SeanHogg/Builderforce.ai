/**
 * Which QA endpoints a QA-runner token may call, and for which exploration (AUTH-G024).
 *
 * The runner container (`api/qa-container/server.mjs`) makes exactly these calls with the
 * token `mintQaRunnerToken` mints for ONE exploration; this is the whole of its authority.
 * Everything is also tenant-scoped by the handlers (they read `tenantId` from the token's
 * `xt`), so an exploration id from another tenant resolves to nothing.
 *
 *   POST  /explorations/claim              body.explorationId must be the token's run   (queued | running)
 *   POST  /explorations/:id/screenshot     :id must be the token's run                  (running)
 *   POST  /explorations/:id/findings       :id must be the token's run                  (running)
 *   PATCH /explorations/:id                :id must be the token's run                  (running)
 *   GET   /credentials/:id/secret          :id must be the credential of the token's run (running)
 *
 * RUN STATE IS REVOCATION. The token is a bearer credential with a fixed expiry and no
 * ledger row, so the one thing that can end it early is the run it names: once the run is
 * terminal (passed / failed / error) the token reaches nothing, and a run that was never
 * claimed cannot write. The exploration is loaded ONCE per request, tenant-scoped by `xt`.
 *
 * Paths are anchored to the mount (`/api/qa/...`), so a look-alike path elsewhere never
 * matches.
 */

import { and, eq } from 'drizzle-orm';
import type { Env } from '../../env';
import { qaExplorations } from '../../infrastructure/database/schema';
import { mintContainerRunToken, QA_RUNNER_TOKEN_TYPE, type ContainerRunRequest } from '../auth/containerRunTokens';

/**
 * The token's lifetime. The explorer's worst case is a plan of up to 100 heat zones (the
 * `heatBudget` ceiling, ~4 steps each) at the runner's 8 s per-step timeout, plus login and
 * up to 12 screenshots: ~55 minutes. One hour left no margin, so the run could outlive its
 * own token and fail its final report; 90 minutes covers the worst case with headroom and
 * is no longer than that needs.
 */
export const QA_RUNNER_TOKEN_TTL_SECONDS = 90 * 60;

/** Mint the token the QA runner container calls the API with, bound to one exploration. */
export function mintQaRunnerToken(env: Env, input: { tenantId: number; explorationId: string }): Promise<string> {
  return mintContainerRunToken(env, QA_RUNNER_TOKEN_TYPE, {
    tenantId: input.tenantId,
    runId: input.explorationId,
    ttlSeconds: QA_RUNNER_TOKEN_TTL_SECONDS,
  });
}

const CLAIM = /^\/api\/qa\/explorations\/claim$/;
const EXPLORATION_WRITE = /^\/api\/qa\/explorations\/([^/]+)\/(?:screenshot|findings)$/;
const EXPLORATION_PATCH = /^\/api\/qa\/explorations\/([^/]+)$/;
const CREDENTIAL_SECRET = /^\/api\/qa\/credentials\/([^/]+)\/secret$/;

const CLAIMABLE = ['queued', 'running'];
const ACTIVE = ['running'];

export async function authorizeQaRunnerRequest(req: ContainerRunRequest): Promise<boolean> {
  const { method, path, claims } = req;

  const claim = method === 'POST' && CLAIM.test(path);
  const write = method === 'POST' ? EXPLORATION_WRITE.exec(path)?.[1] : undefined;
  const patch = method === 'PATCH' ? EXPLORATION_PATCH.exec(path)?.[1] : undefined;
  const credentialId = method === 'GET' ? CREDENTIAL_SECRET.exec(path)?.[1] : undefined;

  if (claim) {
    const body = await req.readJson();
    if ((body as { explorationId?: unknown } | null)?.explorationId !== claims.rid) return false;
  } else if (write !== undefined) {
    if (write !== claims.rid) return false;
  } else if (patch !== undefined) {
    if (patch !== claims.rid) return false;
  } else if (!credentialId) {
    return false;
  }

  const [run] = await req.db.select({ status: qaExplorations.status, credentialId: qaExplorations.credentialId })
    .from(qaExplorations)
    .where(and(eq(qaExplorations.id, claims.rid), eq(qaExplorations.tenantId, claims.xt)))
    .limit(1);

  // The persona the run was planned with — never any other credential in the tenant.
  if (credentialId) return !!run && run.credentialId === credentialId && ACTIVE.includes(run.status);
  // No such run in this tenant: let the handler answer (404 / "nothing to claim"); it reads
  // only through the token's tenant, so there is nothing to reach.
  if (!run) return true;
  return (claim ? CLAIMABLE : ACTIVE).includes(run.status);
}

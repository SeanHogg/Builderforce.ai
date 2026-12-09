/**
 * The least-privilege session a SELF-TEST exploration drives the Builderforce app with
 * (AUTH-G025).
 *
 * A self-test run has no persona credential and no project: it explores the Builderforce
 * app itself. It used to be handed the runner's own capability token as the SPA's session —
 * a credential written into browser storage on whatever site the run navigated to. It now
 * gets a REAL session for the tenant's QA agent (`qaAgentIdentity`): a web token and a
 * tenant token for a VIEWER-role `service` member, both minted through the ordinary
 * primitives (so they are ledgered, revocable and expire), named for the exploration.
 * The web session id is stored on the exploration so the terminal PATCH revokes exactly
 * this session (`revokeQaAgentSession`).
 *
 * The runner token never leaves the container; the browser only ever sees these.
 */

import { eq } from 'drizzle-orm';
import { resolveAppBaseUrl, type Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { qaExplorations, tenants, users } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { decodeJwtPayload } from '../../infrastructure/auth/JwtService';
import { mintWebSessionToken } from '../../infrastructure/auth/webSessionToken';
import { mintTenantSessionToken } from '../../infrastructure/auth/tenantSessionToken';
import { writeAdminAudit } from '../../infrastructure/audit/adminAudit';
import { TenantRole } from '../../domain/shared/types';
import { revokeSessionTokens } from '../auth/sessionRevocation';
import { ensureQaAgentMember, qaAgentEmail } from './qaAgentIdentity';
import { QA_RUNNER_TOKEN_TTL_SECONDS } from './qaRunnerScope';

/** What the container writes into the app's own storage — and nothing else. */
export interface QaSelfTestSession {
  webToken: string;
  tenantToken: string;
  user: { id: string; email: string };
  tenant: { id: number; name: string };
  /** The origin the session is valid for (the container writes storage for this origin only). */
  appBaseUrl: string;
  /** How long the session lasts; the container expires its cookies with it. */
  ttlSeconds: number;
}

/** A self-test is an exploration with no persona credential and no project. */
export function isSelfTestExploration(exploration: { credentialId: string | null; projectId: number | null }): boolean {
  return exploration.credentialId === null && exploration.projectId === null;
}

/**
 * Mint the QA agent's session for a self-test exploration that has JUST been claimed, or
 * null when the exploration is not a self-test. The caller guarantees "just claimed" (the
 * queued → running transition) so a re-claim never mints a second session.
 *
 * The session lasts {@link QA_RUNNER_TOKEN_TTL_SECONDS} (90 minutes) and no longer: a run
 * outliving its runner token could not report its result anyway, so the session is capped by
 * the runner-token TTL and both die together.
 */
export async function issueQaSelfTestSession(
  db: Db,
  env: Env,
  input: { tenantId: number; exploration: { id: string; credentialId: string | null; projectId: number | null } },
): Promise<QaSelfTestSession | null> {
  const { tenantId, exploration } = input;
  if (!isSelfTestExploration(exploration)) return null;

  const agent = await ensureQaAgentMember(db, env, tenantId);
  const sessionName = `QA self-test ${exploration.id}`;
  const web = await mintWebSessionToken(db, env.JWT_SECRET, {
    userId: agent.id,
    email: agent.email,
    username: agent.id,
    sessionName,
    expiresIn: QA_RUNNER_TOKEN_TTL_SECONDS,
  });
  const sessionId = decodeJwtPayload<{ sid?: string }>(web.token).sid;
  if (!sessionId) throw new Error('QA agent web session carried no session id');
  const tenantSession = await mintTenantSessionToken(db, env.JWT_SECRET, {
    userId: agent.id,
    tenantId,
    role: TenantRole.VIEWER,
    expiresIn: QA_RUNNER_TOKEN_TTL_SECONDS,
    sessionId,
  });

  await db.update(qaExplorations).set({ agentSessionId: sessionId })
    .where(scopedToTenant(qaExplorations, tenantId, eq(qaExplorations.id, exploration.id)));
  await writeAdminAudit(db, 'QA_AGENT_SESSION_ISSUED', null, {
    tenantId,
    metadata: { explorationId: exploration.id, sessionId },
  });

  const [tenant] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return {
    webToken: web.token,
    tenantToken: tenantSession.token,
    user: { id: agent.id, email: agent.email },
    tenant: { id: tenantId, name: tenant?.name ?? '' },
    appBaseUrl: resolveAppBaseUrl(env),
    ttlSeconds: QA_RUNNER_TOKEN_TTL_SECONDS,
  };
}

/** Revoke the self-test session of a finished exploration (a no-op when it never had one). */
export async function revokeQaAgentSession(
  db: Db,
  env: Env,
  input: { tenantId: number; agentSessionId: string | null | undefined },
): Promise<void> {
  if (!input.agentSessionId) return;
  // The revoker names the session's owner too (the revoke gate is server-established
  // `userId` + `sessionId`); the owner is always this tenant's QA agent.
  const [agent] = await db.select({ id: users.id }).from(users).where(eq(users.email, qaAgentEmail(input.tenantId))).limit(1);
  if (!agent) return;
  await revokeSessionTokens(db, env, { userId: agent.id, sessionId: input.agentSessionId });
}

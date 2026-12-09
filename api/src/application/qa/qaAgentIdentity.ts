/**
 * THE identity a self-test exploration drives the Builderforce app as (AUTH-G025).
 *
 * A self-test run (no persona credential, no project) used to inject the runner's own
 * capability token into the browser as if it were a user session — a credential in
 * storage on whatever site the run navigated to. It now signs in as a real, least-
 * privilege MEMBER of the tenant under test: one passwordless `users` row per tenant
 * (`qa-agent-t<tenantId>@qa-agent.invalid`, an address that can never resolve or be
 * mailed) seated as a VIEWER with the `service` seat kind, so it costs no seat, is
 * never listed as a teammate, and holds a session that is revocable like any other.
 *
 * Same shape as the canvas guest (`creation/canvasGuestAccount.ts`): a real account,
 * minted without a password, so no endpoint has to learn a second credential kind.
 */

import { and, eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tenantMembers, users } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { SEAT_KIND } from '../../domain/tenant/SeatKind';
import { QA_AGENT_ACCOUNT_TYPE } from '../../domain/tenant/serviceAccount';
import { TenantRole } from '../../domain/shared/types';
import { membershipChanged } from '../tenant/membershipChanged';

/** `.invalid` is reserved (RFC 2606): the address can never be mailed or collide with a real one. */
const QA_AGENT_EMAIL_DOMAIN = 'qa-agent.invalid';

export const qaAgentEmail = (tenantId: number): string => `qa-agent-t${tenantId}@${QA_AGENT_EMAIL_DOMAIN}`;

export interface QaAgentMember {
  id: string;
  email: string;
}

/**
 * The row owning the QA agent's address is NOT the passwordless machine account (someone
 * registered it first, or it was given a password). Minting a session for it would hand the
 * runner a real person's identity, so the claim must fail rather than proceed.
 */
export class QaAgentIdentityConflictError extends Error {
  constructor(readonly tenantId: number) {
    super(`The QA agent address for tenant ${tenantId} is owned by an account that is not the passwordless QA agent`);
    this.name = 'QaAgentIdentityConflictError';
  }
}

/**
 * The tenant's QA agent user + its `service` VIEWER membership, created on first use and
 * returned unchanged afterwards (idempotent on the unique email and on (tenant, user)).
 * A deactivated or mis-seated membership is restored to exactly the least-privilege shape
 * (VIEWER, `service` seat, active), never left at a role someone widened it to.
 * Throws {@link QaAgentIdentityConflictError} if the address is owned by anything but the
 * passwordless `qa_agent` account.
 */
export async function ensureQaAgentMember(db: Db, env: Env, tenantId: number): Promise<QaAgentMember> {
  const email = qaAgentEmail(tenantId);
  await db.insert(users).values({
    id: crypto.randomUUID(),
    email,
    displayName: 'QA agent',
    accountType: QA_AGENT_ACCOUNT_TYPE,
    // Stamped so the one-time account-type onboarding gate never traps a machine identity.
    accountTypeSelectedAt: new Date(),
  }).onConflictDoNothing();
  const [user] = await db
    .select({ id: users.id, accountType: users.accountType, passwordHash: users.passwordHash })
    .from(users).where(eq(users.email, email)).limit(1);
  if (!user) throw new Error(`QA agent user for tenant ${tenantId} could not be resolved`);
  if (user.accountType !== QA_AGENT_ACCOUNT_TYPE || user.passwordHash != null) throw new QaAgentIdentityConflictError(tenantId);

  const [member] = await db
    .select({ id: tenantMembers.id, isActive: tenantMembers.isActive, seatKind: tenantMembers.seatKind, role: tenantMembers.role })
    .from(tenantMembers)
    .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, user.id)))
    .limit(1);

  if (!member) {
    await db.insert(tenantMembers).values({
      tenantId,
      userId: user.id,
      role: TenantRole.VIEWER,
      isActive: true,
      joinedAt: new Date(),
      seatKind: SEAT_KIND.SERVICE,
    }).onConflictDoNothing();
    await membershipChanged(env, tenantId, [user.id], 'grant');
  } else if (!member.isActive || member.seatKind !== SEAT_KIND.SERVICE || member.role !== TenantRole.VIEWER) {
    await db.update(tenantMembers).set({ isActive: true, seatKind: SEAT_KIND.SERVICE, role: TenantRole.VIEWER })
      .where(scopedToTenant(tenantMembers, tenantId, eq(tenantMembers.id, member.id)));
    await membershipChanged(env, tenantId, [user.id], 'grant');
  }
  return { id: user.id, email };
}

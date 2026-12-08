/** A practice's brand and the clients it holds on retainer. */

import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { agencyBrandings, agencyClients } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { recordActivity, type ActorIdentity } from '../activity/activityLog';
import { CLIENT_STATUSES, PracticeError, isClientStatus, requireRef, type ClientStatus } from './practiceTypes';

// ── Branding ────────────────────────────────────────────────────────────────

/** Create or replace one practice's brand. Keyed on (tenant, agency_ref), so a
 *  workspace running two labels keeps them apart. */
export async function setBranding(
  db: Db,
  tenantId: number,
  input: { agencyRef: string; name: string; logoArtifactId?: string | null; theme?: unknown; tagline?: string | null; website?: string | null },
) {
  const agencyRef = requireRef(input.agencyRef, 'agencyRef');
  const values = {
    tenantId,
    agencyRef,
    name: input.name.trim().slice(0, 200),
    logoArtifactId: input.logoArtifactId ?? null,
    theme: input.theme ?? null,
    tagline: input.tagline ?? null,
    website: input.website ?? null,
  };

  const [existing] = await db
    .select({ id: agencyBrandings.id })
    .from(agencyBrandings)
    .where(scopedToTenant(agencyBrandings, tenantId, eq(agencyBrandings.agencyRef, agencyRef)))
    .limit(1);

  const [row] = existing
    ? await db.update(agencyBrandings).set({ ...values, updatedAt: new Date() })
      .where(scopedToTenant(agencyBrandings, tenantId, eq(agencyBrandings.id, existing.id))).returning()
    : await db.insert(agencyBrandings).values(values).returning();
  if (!row) throw new PracticeError('could not save the branding');
  return row;
}

export async function branding(db: Db, tenantId: number, agencyRef: string) {
  const [row] = await db
    .select()
    .from(agencyBrandings)
    .where(scopedToTenant(agencyBrandings, tenantId, eq(agencyBrandings.agencyRef, requireRef(agencyRef, 'agencyRef'))))
    .limit(1);
  return row ?? null;
}

export async function listPractices(db: Db, tenantId: number) {
  return db
    .select()
    .from(agencyBrandings)
    .where(scopedToTenant(agencyBrandings, tenantId))
    .orderBy(asc(agencyBrandings.name));
}

// ── Clients ─────────────────────────────────────────────────────────────────

export async function listClients(db: Db, tenantId: number, agencyRef: string, status?: ClientStatus) {
  if (status !== undefined && !isClientStatus(status)) {
    throw new PracticeError(`status must be one of: ${CLIENT_STATUSES.join(', ')}`);
  }
  return db
    .select()
    .from(agencyClients)
    .where(scopedToTenant(agencyClients, tenantId, and(
      eq(agencyClients.agencyRef, requireRef(agencyRef, 'agencyRef')),
      ...(status ? [eq(agencyClients.status, status)] : []),
    )))
    .orderBy(desc(agencyClients.retainerCents), asc(agencyClients.clientName));
}

export async function addClient(
  db: Db,
  env: Env,
  tenantId: number,
  actor: ActorIdentity,
  input: { agencyRef: string; clientName: string; companyRef?: string | null; retainerCents?: number | null; currency?: string; startedAt?: Date | null },
) {
  const [row] = await db
    .insert(agencyClients)
    .values({
      tenantId,
      agencyRef: requireRef(input.agencyRef, 'agencyRef'),
      clientName: input.clientName.trim().slice(0, 255),
      companyRef: input.companyRef ?? null,
      retainerCents: input.retainerCents ?? null,
      currency: input.currency ?? 'USD',
      status: 'active',
      startedAt: input.startedAt ?? new Date(),
    })
    .returning();
  if (!row) throw new PracticeError('could not add the client');

  await recordActivity(env, db, {
    tenantId, actor, verb: 'agency_client.added',
    targetType: 'agency_client', targetId: String(row.id),
    metadata: { clientName: row.clientName, retainerCents: row.retainerCents },
  });
  return row;
}

/** End or pause a client. `ended_at` is stamped by the transition rather than
 *  supplied, so a client cannot be `ended` with no end date. */
export async function setClientStatus(
  db: Db,
  tenantId: number,
  id: number,
  status: ClientStatus,
) {
  if (!isClientStatus(status)) throw new PracticeError(`status must be one of: ${CLIENT_STATUSES.join(', ')}`);
  const [row] = await db
    .update(agencyClients)
    .set({
      status,
      ...(status === 'ended' ? { endedAt: new Date() } : {}),
      updatedAt: new Date(),
    })
    .where(scopedToTenant(agencyClients, tenantId, eq(agencyClients.id, id)))
    .returning();
  if (!row) throw new PracticeError('client not found', 404);
  return row;
}

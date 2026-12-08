/** Consultations a practice delivers, and the retainer-vs-delivered question they answer. */

import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { agencyClients, consultantConsultations } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { recordActivity, type ActorIdentity } from '../activity/activityLog';
import { CONSULTATION_STATUSES, PracticeError, isConsultationStatus, requireRef, type ConsultationStatus } from './practiceTypes';

export async function recordConsultation(
  db: Db,
  tenantId: number,
  input: {
    consultantRef: string;
    clientRef?: string | null;
    reservationId?: number | null;
    topic?: string | null;
    durationMin?: number | null;
    rateCents?: number | null;
    currency?: string;
  },
) {
  const [row] = await db
    .insert(consultantConsultations)
    .values({
      tenantId,
      consultantRef: requireRef(input.consultantRef, 'consultantRef'),
      clientRef: input.clientRef ?? null,
      // Null when the session happened outside the booking product — see the
      // agencyPractice.ts module docstring.
      reservationId: input.reservationId ?? null,
      topic: input.topic ?? null,
      durationMin: input.durationMin ?? null,
      rateCents: input.rateCents ?? null,
      currency: input.currency ?? 'USD',
      status: 'scheduled',
    })
    .returning();
  if (!row) throw new PracticeError('could not record the consultation');
  return row;
}

export async function setConsultationStatus(
  db: Db,
  env: Env,
  tenantId: number,
  actor: ActorIdentity,
  id: number,
  status: ConsultationStatus,
  recordingArtifactId?: string | null,
) {
  if (!isConsultationStatus(status)) {
    throw new PracticeError(`status must be one of: ${CONSULTATION_STATUSES.join(', ')}`);
  }
  const [row] = await db
    .update(consultantConsultations)
    .set({
      status,
      ...(recordingArtifactId !== undefined ? { recordingArtifactId } : {}),
      updatedAt: new Date(),
    })
    .where(scopedToTenant(consultantConsultations, tenantId, eq(consultantConsultations.id, id)))
    .returning();
  if (!row) throw new PracticeError('consultation not found', 404);

  await recordActivity(env, db, {
    tenantId, actor, verb: `consultation.${status}`,
    targetType: 'consultation', targetId: String(id),
    metadata: { consultantRef: row.consultantRef, durationMin: row.durationMin },
  });
  return row;
}

export async function consultationsFor(db: Db, tenantId: number, consultantRef: string) {
  return db
    .select()
    .from(consultantConsultations)
    .where(scopedToTenant(consultantConsultations, tenantId, eq(consultantConsultations.consultantRef, requireRef(consultantRef, 'consultantRef'))))
    .orderBy(desc(consultantConsultations.createdAt));
}

/**
 * Is this client worth it?
 *
 * Reports the contractual retainer and the DELIVERED value side by side rather
 * than as one margin, because they are measured differently: the retainer is
 * agreed, the delivered figure is observed from consultations that actually
 * happened. Only `delivered` consultations count — billing for a no-show is a
 * decision a practice makes deliberately, not a default a rollup should assume.
 */
export async function clientEconomics(db: Db, tenantId: number, agencyRef: string) {
  const clients = await db
    .select()
    .from(agencyClients)
    .where(scopedToTenant(agencyClients, tenantId, eq(agencyClients.agencyRef, requireRef(agencyRef, 'agencyRef'))));

  const delivered = await db
    .select({
      clientRef: consultantConsultations.clientRef,
      sessions: sql<number>`count(*)::int`,
      minutes: sql<number>`coalesce(sum(${consultantConsultations.durationMin}), 0)::int`,
      deliveredCents: sql<number>`coalesce(sum(
        ${consultantConsultations.rateCents} * ${consultantConsultations.durationMin} / 60.0
      ), 0)::int`,
    })
    .from(consultantConsultations)
    .where(scopedToTenant(consultantConsultations, tenantId, eq(consultantConsultations.status, 'delivered')))
    .groupBy(consultantConsultations.clientRef);

  const byClient = new Map(delivered.map((d) => [d.clientRef, d]));

  return clients.map((c) => {
    const work = c.companyRef ? byClient.get(c.companyRef) : undefined;
    const deliveredCents = work?.deliveredCents ?? 0;
    return {
      id: c.id,
      clientName: c.clientName,
      status: c.status,
      currency: c.currency,
      retainerCents: c.retainerCents,
      deliveredCents,
      sessions: work?.sessions ?? 0,
      minutes: work?.minutes ?? 0,
      // Null rather than a number when there is no retainer to compare against —
      // a client with no retainer is not infinitely profitable.
      utilisation: c.retainerCents ? deliveredCents / c.retainerCents : null,
    };
  });
}

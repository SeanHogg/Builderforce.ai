/**
 * The superadmin newsletter console's reads and writes (`/api/admin/newsletter/*`):
 * subscribers, templates and engagement events. Rows leave here with their
 * timestamps already as ISO strings, the one shape every newsletter response uses.
 */
import { and, desc, eq, ilike, sql } from 'drizzle-orm';
import { InternalError } from '../../domain/shared/errors';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import type { Db } from '../../infrastructure/database/connection';
import {
  newsletterEvents,
  newsletterSubscribers,
  newsletterTemplates,
  users,
} from '../../infrastructure/database/schema';

type SubscriberStatus = 'subscribed' | 'unsubscribed' | 'suppressed';
type EventInsert = typeof newsletterEvents.$inferInsert;
type TemplateInsert = typeof newsletterTemplates.$inferInsert;

const iso = (value: Date | null): string | null => value?.toISOString() ?? null;

/** A row's timestamps as ISO strings (null when unset). */
export function withIsoTimestamps<T extends { createdAt: Date | null; updatedAt: Date | null }>(row: T) {
  return { ...row, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
}

export async function listNewsletterSubscribers(db: Db, filter: { status?: string; q?: string; limit: number }) {
  const filters = [
    filter.status ? eq(newsletterSubscribers.status, filter.status as SubscriberStatus) : null,
    filter.q ? ilike(newsletterSubscribers.email, `%${filter.q}%`) : null,
  ].filter(Boolean) as Array<ReturnType<typeof eq>>;

  const rows = await db
    .select({
      id: newsletterSubscribers.id,
      userId: newsletterSubscribers.userId,
      email: newsletterSubscribers.email,
      firstName: newsletterSubscribers.firstName,
      lastName: newsletterSubscribers.lastName,
      source: newsletterSubscribers.source,
      status: newsletterSubscribers.status,
      subscribedAt: newsletterSubscribers.subscribedAt,
      unsubscribedAt: newsletterSubscribers.unsubscribedAt,
      unsubscribeReason: newsletterSubscribers.unsubscribeReason,
      lastCommunicationAt: newsletterSubscribers.lastCommunicationAt,
      createdAt: newsletterSubscribers.createdAt,
      updatedAt: newsletterSubscribers.updatedAt,
      userDisplayName: users.displayName,
      userUsername: users.username,
    })
    .from(newsletterSubscribers)
    .leftJoin(users, eq(newsletterSubscribers.userId, users.id))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(newsletterSubscribers.updatedAt))
    .limit(filter.limit);

  return rows.map((row) => ({
    ...withIsoTimestamps(row),
    subscribedAt: iso(row.subscribedAt),
    unsubscribedAt: iso(row.unsubscribedAt),
    lastCommunicationAt: iso(row.lastCommunicationAt),
  }));
}

export async function listNewsletterTemplates(db: Db) {
  const templates = await db
    .select({
      id: newsletterTemplates.id,
      name: newsletterTemplates.name,
      slug: newsletterTemplates.slug,
      subject: newsletterTemplates.subject,
      preheader: newsletterTemplates.preheader,
      bodyMarkdown: newsletterTemplates.bodyMarkdown,
      isActive: newsletterTemplates.isActive,
      createdAt: newsletterTemplates.createdAt,
      updatedAt: newsletterTemplates.updatedAt,
    })
    .from(newsletterTemplates)
    .orderBy(desc(newsletterTemplates.updatedAt)).limit(LIST_ROW_CAP);
  return templates.map(withIsoTimestamps);
}

export interface NewsletterTemplateInput {
  name: string;
  slug: string;
  subject: string;
  preheader: string | null;
  bodyMarkdown: string;
  isActive: boolean;
}

/** Create a template; `null` when its slug is already taken. */
export async function createNewsletterTemplate(db: Db, input: NewsletterTemplateInput, actorUserId: string) {
  const [existing] = await db
    .select({ id: newsletterTemplates.id })
    .from(newsletterTemplates)
    .where(eq(newsletterTemplates.slug, input.slug))
    .limit(1);
  if (existing) return null;

  const [created] = await db
    .insert(newsletterTemplates)
    .values({ ...input, createdBy: actorUserId, updatedBy: actorUserId })
    .returning();
  if (!created) throw new InternalError('Failed to create template');
  return withIsoTimestamps(created);
}

export interface NewsletterTemplatePatch {
  name?: unknown;
  slug?: unknown;
  subject?: unknown;
  preheader?: unknown;
  bodyMarkdown?: unknown;
  isActive?: unknown;
}

/** Apply a partial edit (strings trimmed, a null preheader clears it); `null` when the template does not exist. */
export async function patchNewsletterTemplate(db: Db, templateId: number, fields: NewsletterTemplatePatch, actorUserId: string) {
  const patch: Partial<TemplateInsert> = { updatedBy: actorUserId, updatedAt: new Date() };

  if (typeof fields.name === 'string') patch.name = fields.name.trim();
  if (typeof fields.slug === 'string') patch.slug = fields.slug.trim();
  if (typeof fields.subject === 'string') patch.subject = fields.subject.trim();
  if (typeof fields.preheader === 'string') patch.preheader = fields.preheader.trim();
  if (fields.preheader === null) patch.preheader = null;
  if (typeof fields.bodyMarkdown === 'string') patch.bodyMarkdown = fields.bodyMarkdown.trim();
  if (typeof fields.isActive === 'boolean') patch.isActive = fields.isActive;

  const [updated] = await db
    .update(newsletterTemplates)
    .set(patch)
    .where(eq(newsletterTemplates.id, templateId))
    .returning();
  return updated ? withIsoTimestamps(updated) : null;
}

export async function listNewsletterEvents(db: Db, limit: number) {
  const rows = await db
    .select({
      id: newsletterEvents.id,
      eventType: newsletterEvents.eventType,
      metadata: newsletterEvents.metadata,
      createdAt: newsletterEvents.createdAt,
      subscriberId: newsletterSubscribers.id,
      email: newsletterSubscribers.email,
      templateId: newsletterTemplates.id,
      templateName: newsletterTemplates.name,
      templateSlug: newsletterTemplates.slug,
    })
    .from(newsletterEvents)
    .innerJoin(newsletterSubscribers, eq(newsletterEvents.subscriberId, newsletterSubscribers.id))
    .leftJoin(newsletterTemplates, eq(newsletterEvents.templateId, newsletterTemplates.id))
    .orderBy(desc(newsletterEvents.createdAt))
    .limit(limit);
  return rows.map((row) => ({ ...row, createdAt: iso(row.createdAt) }));
}

/**
 * Record an engagement event for the subscriber with this (normalized) email; a
 * sent template also stamps the subscriber's last communication. `false` when
 * no such subscriber exists.
 */
export async function recordNewsletterEvent(
  db: Db,
  input: { email: string; eventType: EventInsert['eventType']; templateId?: number | null; metadata?: EventInsert['metadata'] | null },
): Promise<boolean> {
  const [subscriber] = await db
    .select({ id: newsletterSubscribers.id })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, input.email))
    .limit(1);
  if (!subscriber) return false;

  await db.insert(newsletterEvents).values({
    subscriberId: subscriber.id,
    templateId: input.templateId ?? null,
    eventType: input.eventType,
    metadata: input.metadata ?? null,
  });

  if (input.eventType === 'template_sent') {
    await db
      .update(newsletterSubscribers)
      .set({ lastCommunicationAt: sql`now()`, updatedAt: sql`now()` })
      .where(eq(newsletterSubscribers.id, subscriber.id));
  }
  return true;
}

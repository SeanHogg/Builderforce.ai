/** What a practice sells besides time: published knowledge documents and card decks. */

import { asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { cardDecks, consultantKnowledgeDocs } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { recordActivity, type ActorIdentity } from '../activity/activityLog';
import { registerObject } from '../kernel/ObjectRegistry';
import { DECK_VISIBILITY, PracticeError, isDeckVisibility, requireRef, type DeckVisibility } from './practiceTypes';

/** A document a consultant publishes. Registered into the kernel so it is
 *  addressable, shareable and discussable like every other object. */
export async function publishKnowledgeDoc(
  db: Db,
  env: Env,
  tenantId: number,
  actor: ActorIdentity,
  input: { consultantRef: string; title: string; summary?: string | null; artifactId?: string | null },
) {
  const title = input.title.trim().slice(0, 300);
  if (!title) throw new PracticeError('title is required');

  const [row] = await db
    .insert(consultantKnowledgeDocs)
    .values({
      tenantId,
      consultantRef: requireRef(input.consultantRef, 'consultantRef'),
      title,
      summary: input.summary ?? null,
      artifactId: input.artifactId ?? null,
    })
    .returning();
  if (!row) throw new PracticeError('could not publish the document');

  await registerObject(db, env, {
    tenantId, kind: 'knowledge_doc', refId: row.id, domain: 'commerce', title,
  });
  return row;
}

export async function knowledgeDocsFor(db: Db, tenantId: number, consultantRef: string) {
  return db
    .select()
    .from(consultantKnowledgeDocs)
    .where(scopedToTenant(consultantKnowledgeDocs, tenantId, eq(consultantKnowledgeDocs.consultantRef, requireRef(consultantRef, 'consultantRef'))))
    .orderBy(desc(consultantKnowledgeDocs.createdAt));
}

/**
 * A sellable deck of cards.
 *
 * In `commerce` and carrying `price_cents`, so this is a marketplace PRODUCT —
 * not planning-poker estimation cards, which are `poker_sessions` in canvas and
 * belong to Builderforce under §2 row 8. The two share a word and nothing else.
 *
 * `card_count` is derived from `cards` on write rather than trusted from the
 * caller: a count that disagrees with the array is a listing that lies about what
 * a buyer gets.
 */
export async function saveDeck(
  db: Db,
  env: Env,
  tenantId: number,
  actor: ActorIdentity,
  input: { id?: number; slug: string; name: string; description?: string | null; cards: unknown[]; priceCents?: number; currency?: string; visibility?: DeckVisibility },
) {
  const visibility = input.visibility ?? 'private';
  if (!isDeckVisibility(visibility)) {
    throw new PracticeError(`visibility must be one of: ${DECK_VISIBILITY.join(', ')}`);
  }
  if ((input.priceCents ?? 0) > 0 && visibility === 'private') {
    throw new PracticeError('a priced deck must be unlisted or public, or nobody can buy it');
  }

  const values = {
    tenantId,
    slug: input.slug.trim().toLowerCase().slice(0, 160),
    name: input.name.trim().slice(0, 200),
    description: input.description ?? null,
    cards: input.cards,
    cardCount: input.cards.length,
    priceCents: input.priceCents ?? 0,
    currency: input.currency ?? 'USD',
    visibility,
  };

  const [row] = input.id
    ? await db.update(cardDecks).set({ ...values, updatedAt: new Date() })
      .where(scopedToTenant(cardDecks, tenantId, eq(cardDecks.id, input.id))).returning()
    : await db.insert(cardDecks).values(values).returning();
  if (!row) throw new PracticeError('deck not found', 404);

  if (!input.id) {
    await registerObject(db, env, {
      tenantId, kind: 'card_deck', refId: row.id, domain: 'commerce', title: values.name,
    });
    await recordActivity(env, db, {
      tenantId, actor, verb: 'card_deck.created',
      targetType: 'card_deck', targetId: String(row.id),
      metadata: { name: values.name, cardCount: values.cardCount, priceCents: values.priceCents },
    });
  }
  return row;
}

export async function listDecks(db: Db, tenantId: number, visibility?: DeckVisibility) {
  return db
    .select()
    .from(cardDecks)
    .where(scopedToTenant(cardDecks, tenantId, visibility ? eq(cardDecks.visibility, visibility) : undefined))
    .orderBy(asc(cardDecks.name));
}

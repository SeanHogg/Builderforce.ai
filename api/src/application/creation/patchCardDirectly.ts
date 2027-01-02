/**
 * The server writes its answer onto ONE card of a board (a call that was read, a quote that was accepted): the card, the board's
 * revision, the event that says so, and last the refresh of what the lists tell of the board.
 */
import { eq } from 'drizzle-orm';
import { asJsonRecord } from '../../domain/shared/json';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionObjects, creationSessions } from '../../infrastructure/database/schema';
import type { StorageGuardOptions } from '../storage/tenantStorageCap';
import { boardRevisionBump, boardWrittenDirectly, type WrittenBoard } from './boardWrittenDirectly';
import { appendCreationEvent, type CreationEventInput } from './creationEventWriter';

export interface CardPatch {
  card: { id: string; content: unknown };
  /** Merged over the card's content. */
  patch: Record<string, unknown>;
  /** The person who wrote it; null for a system's or a visitor's write, so it is not put down to whoever edited the card last. */
  updatedBy: string | null;
  event: Pick<CreationEventInput, 'actorType' | 'actorRef' | 'eventType' | 'payload'>;
  guard?: StorageGuardOptions;
  /** What else must be recorded, before the refresh. */
  record?: () => Promise<void>;
}

export async function patchCardDirectly(db: Db, env: Env, board: WrittenBoard, input: CardPatch): Promise<void> {
  const { card, patch, updatedBy, event, guard, record } = input;
  await db.update(creationSessionObjects)
    .set({ content: { ...asJsonRecord(card.content), ...patch }, updatedAt: new Date(), updatedBy })
    .where(eq(creationSessionObjects.id, card.id));
  const [session] = await boardRevisionBump(db, board).returning({ revision: creationSessions.canvasRevision });
  try {
    await appendCreationEvent(db, board.tenantId, {
      ...event, sessionId: board.sessionId, revision: session?.revision ?? 0, objectId: card.id,
    }, guard);
    await record?.();
  } finally {
    // The card is written whether or not the rest was.
    await boardWrittenDirectly(db, env, board);
  }
}

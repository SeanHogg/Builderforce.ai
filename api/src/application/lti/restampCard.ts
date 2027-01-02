/** A repeated launch says again what the LMS knows about a card. Only what differs from the stored card is a write of the board. */
import { and, eq } from 'drizzle-orm';
import { asJsonRecord } from '../../domain/shared/json';
import { stableStringify } from '../../domain/shared/stableStringify';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionObjects } from '../../infrastructure/database/schema';
import { boardRevisionBump, type WrittenBoard } from '../creation/boardWrittenDirectly';

/** Stores `contentOf(stored)` with a new board revision when it says something else. Answers whether it wrote. */
export async function restampCard(
  db: Db,
  board: WrittenBoard,
  objectId: string,
  contentOf: (stored: Record<string, unknown>) => Record<string, unknown>,
): Promise<boolean> {
  const card = and(eq(creationSessionObjects.id, objectId), eq(creationSessionObjects.sessionId, board.sessionId));
  const [row] = await db.select({ content: creationSessionObjects.content }).from(creationSessionObjects).where(card).limit(1);
  if (!row) return false;
  const content = contentOf(asJsonRecord(row.content));
  if (stableStringify(content) === stableStringify(row.content)) return false;
  await db.batch([
    // The LMS launch re-stamped it: not the last person who edited the card (the sync projection attributes by `updatedBy`).
    db.update(creationSessionObjects).set({ content, updatedAt: new Date(), updatedBy: null }).where(card),
    boardRevisionBump(db, board),
  ]);
  return true;
}

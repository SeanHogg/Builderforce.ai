/**
 * THE transcript append — one message onto a board's timeline.
 *
 * The timeline is append-only and keyed by `(session, clientMessageId)`, so a retry of the
 * same message is a no-op that answers the row already there. The board's activity clock
 * moves with it. `POST /:id/timeline` and the sync importer for a canvas transcript message
 * both write through here.
 */

import { and, desc, eq, sql } from 'drizzle-orm';
import { inTransaction, type Db, type Tx } from '../../infrastructure/database/connection';
import { creationSessionTimeline, creationSessions } from '../../infrastructure/database/schema';

export interface TimelineAppend {
  sessionId: string;
  tenantId: number;
  clientMessageId: string;
  role: string;
  body: string;
  metadata: Record<string, unknown>;
  createdBy: string;
  /**
   * When the message was written, if the writer knows (a device's own clock, clamped); default now.
   * A claim: the message is stored after the last one the board already holds.
   */
  createdAt?: Date;
}

/**
 * `claimed`, or one millisecond after the board's last message when that is later, so every message has
 * its own time and a transcript sorted by time keeps its order. A millisecond, because the column holds
 * microseconds while clients read and sort by ISO milliseconds: a smaller step would be cut off.
 * "Last" is by id, which the (session, id) index answers in one read; the latest TIME has no index and
 * would read the whole transcript for every message.
 */
function afterLastMessage(db: Db, sessionId: string, claimed: Date) {
  const last = db.select({ createdAt: creationSessionTimeline.createdAt }).from(creationSessionTimeline)
    .where(eq(creationSessionTimeline.sessionId, sessionId)).orderBy(desc(creationSessionTimeline.id)).limit(1);
  // GREATEST skips a null, so the first message of a board keeps its claimed time.
  return sql`GREATEST(${sql.param(claimed, creationSessionTimeline.createdAt)}::timestamp, (${last}) + interval '1 millisecond')`;
}

/**
 * Append one message, or answer the one already held under its `clientMessageId`. `differs` says the held
 * message is not this one (another role or body): nothing was written, and the caller decides what to answer.
 */
export const appendTimelineMessage = (db: Db, input: TimelineAppend) => inTransaction(db, (tx) => appendIn(tx, input));

/** The session's row is locked first: a message takes its place, which is its id, after whatever changes the transcript now. */
async function appendIn(tx: Tx, input: TimelineAppend) {
  const db = tx as unknown as Db;
  await db.select({ id: creationSessions.id }).from(creationSessions)
    .where(and(eq(creationSessions.id, input.sessionId), eq(creationSessions.tenantId, input.tenantId)))
    .for('update');
  const [inserted] = await db.insert(creationSessionTimeline).values({
    sessionId: input.sessionId,
    clientMessageId: input.clientMessageId,
    messageRole: input.role,
    body: input.body,
    metadata: input.metadata,
    createdBy: input.createdBy,
    ...(input.createdAt ? { createdAt: afterLastMessage(db, input.sessionId, input.createdAt) } : {}),
  }).onConflictDoNothing({ target: [creationSessionTimeline.sessionId, creationSessionTimeline.clientMessageId] }).returning();
  if (!inserted) {
    const [held] = await db.select().from(creationSessionTimeline).where(and(
      eq(creationSessionTimeline.sessionId, input.sessionId), eq(creationSessionTimeline.clientMessageId, input.clientMessageId),
    )).limit(1);
    return { message: held, inserted: false, differs: Boolean(held && (held.messageRole !== input.role || held.body !== input.body)) };
  }
  await db.update(creationSessions).set({ lastActivityAt: new Date(), updatedAt: new Date(), updatedBy: input.createdBy }).where(and(
    eq(creationSessions.id, input.sessionId), eq(creationSessions.tenantId, input.tenantId),
  ));
  return { message: inserted, inserted: true, differs: false };
}

/** The most messages one batch appends — a chatty workforce's flush, not a transcript import. */
export const TIMELINE_BATCH_MAX = 50;

/**
 * Append several messages in order, all or none — each as {@link appendTimelineMessage} does, so each is idempotent on its
 * `clientMessageId` and a retried batch answers the rows already there. Returns the highest timeline id written or found
 * (what ONE room broadcast announces) and how many rows were new.
 */
export async function appendTimelineBatch(db: Db, inputs: readonly TimelineAppend[]): Promise<{ lastId: number; inserted: number; messages: number }> {
  if (inputs.length === 0) return { lastId: 0, inserted: 0, messages: 0 };
  return inTransaction(db, async (tx) => {
    let lastId = 0;
    let inserted = 0;
    for (const input of inputs.slice(0, TIMELINE_BATCH_MAX)) {
      const result = await appendIn(tx, input);
      if (result.inserted) inserted += 1;
      lastId = Math.max(lastId, result.message?.id ?? 0);
    }
    return { lastId, inserted, messages: Math.min(inputs.length, TIMELINE_BATCH_MAX) };
  });
}

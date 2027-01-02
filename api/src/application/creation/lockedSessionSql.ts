import { sql, type SQL } from 'drizzle-orm';
import { creationSessions } from '../../infrastructure/database/schema';

/**
 * The session's id, its row locked until the transaction ends: for the first statement of a batch that writes a board's rows. Every
 * change of a board locks the session row before any of those, so that two changes wait for each other. Read before the statement
 * touches its own rows, because it compares them with this.
 */
export const lockedSessionId = (sessionId: string): SQL<string> =>
  sql<string>`(SELECT ${creationSessions.id} FROM ${creationSessions} WHERE ${creationSessions.id} = ${sessionId} FOR UPDATE)`;
